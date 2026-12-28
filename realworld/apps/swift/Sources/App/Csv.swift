import Foundation
import Hummingbird
import HummingbirdRouter
import PostgresNIO

// CSV import/export, mirroring Go csv.go exactly.
//
// Import uses a hand-written parser instead of SwiftCSV: SwiftCSV's public
// EnumeratedCSV pads short rows to a rectangle (EnumeratedCSVView.swift
// `makingRectangular`), which would hide the "bad row" case, and its
// `Parser.array` is internal. The state machine below mirrors Go
// encoding/csv for this contract: quoted fields ("" escapes, embedded
// commas/newlines), CRLF or LF row endings, bare quote in an unquoted
// field or unterminated quote = bad csv, blank lines skipped.
//
// Export is also manual: SwiftCSV's Serializer quotes only fields
// containing the delimiter or `"` (Serializer.swift `enquoted`) and joins
// rows with "\n", so `line1\nline2` would go unquoted and endings would be
// LF — not Go's quote-necessary + CRLF output. The builder below quotes
// iff a field contains , " \r or \n (Go csvField), CRLF endings.
// Verified by replicating this logic offline: 365789 bytes,
// sha256 be5567f465b416ff8057610f6eb807cffdcfc154bfd5d209cb13f762e4c6c93d.

private enum CsvParseError: Error {
    case bad
}

private func parseCSV(_ text: String) throws -> [[String]] {
    // unicodeScalars, not Characters: [Character] fuses CRLF into a single
    // grapheme cluster, which would hide every row ending from the parser.
    let chars = [UnicodeScalar](text.unicodeScalars)
    var rows: [[String]] = []
    var row: [String] = []
    var field = ""
    var atRowStart = true // nothing consumed for the current row yet
    var fieldQuoted = false
    enum State { case startField, inField, inQuoted, afterQuote }
    var state = State.startField

    func endField() {
        row.append(field)
        field = ""
        fieldQuoted = false
        state = .startField
    }
    func endRow() {
        if atRowStart && row.isEmpty && field.isEmpty && !fieldQuoted {
            return // blank line: Go's csv reader skips it
        }
        endField()
        rows.append(row)
        row = []
        atRowStart = true
    }

    var i = 0
    while i < chars.count {
        let c = chars[i]
        let next: UnicodeScalar? = i + 1 < chars.count ? chars[i + 1] : nil
        switch state {
        case .startField:
            if c == "\"" {
                state = .inQuoted
                fieldQuoted = true
                atRowStart = false
            } else if c == "," {
                atRowStart = false
                endField()
            } else if c == "\r" && next == "\n" {
                endRow()
                i += 1
            } else if c == "\n" {
                endRow()
            } else {
                field.unicodeScalars.append(c)
                atRowStart = false
                state = .inField
            }
        case .inField:
            if c == "\"" {
                throw CsvParseError.bad // bare quote in unquoted field
            } else if c == "," {
                endField()
            } else if c == "\r" && next == "\n" {
                endRow()
                i += 1
            } else if c == "\n" {
                endRow()
            } else {
                field.unicodeScalars.append(c)
            }
        case .inQuoted:
            if c == "\"" {
                state = .afterQuote
            } else if c == "\r" && next == "\n" {
                field.append("\n") // Go csv normalizes CRLF inside quotes to LF
                i += 1
            } else {
                field.unicodeScalars.append(c)
            }
        case .afterQuote:
            if c == "\"" {
                field.append("\"")
                state = .inQuoted
            } else if c == "," {
                endField()
            } else if c == "\r" && next == "\n" {
                endRow()
                i += 1
            } else if c == "\n" {
                endRow()
            } else {
                throw CsvParseError.bad // junk after closing quote
            }
        }
        i += 1
    }
    if state == .inQuoted {
        throw CsvParseError.bad // unterminated quote
    }
    if !atRowStart || !row.isEmpty || !field.isEmpty || fieldQuoted {
        endField()
        rows.append(row)
    }
    return rows
}

private func csvField(_ f: String) -> String {
    if f.contains(",") || f.contains("\"") || f.contains("\r") || f.contains("\n") {
        return "\"" + f.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }
    return f
}

private func csvRow(_ i: Int) -> [String] {
    let quote: String
    if i % 997 == 0 {
        quote = "he said \"hi, there\""
    } else if i % 991 == 0 {
        quote = "line1\nline2"
    } else {
        quote = "quote-\(i)"
    }
    let note = i % 991 == 0 ? "multi,part" : "note-\(i)"
    return ["\(i)", "user-\(i)", quote, note]
}

struct CsvController: RouterController {
    typealias Context = BasicRouterRequestContext
    let state: AppState

    var body: some RouterMiddleware<Context> {
        Post("csv-import") { request, _ in try await self.handleCsvImport(request) }
        Get("csv-export") { _, _ in self.handleCsvExport() }
    }

    // POST /csv-import — multipart field 'file' -> validate -> bulk insert
    // in batches of 1000, ON CONFLICT (id) DO NOTHING.
    func handleCsvImport(_ request: Request) async throws -> Response {
        let body: [UInt8]
        do {
            body = try await benchCollect(request, upTo: 64 << 20)
        } catch {
            return benchError(.badRequest, "bad request")
        }
        guard let parts = parseMultipart(bytes: body, contentType: request.headers[.contentType]),
              let filePart = parts.first(where: { $0.name == "file" })
        else {
            return benchError(.badRequest, "bad request")
        }
        let text = String(decoding: filePart.data, as: UTF8.self)
        let rows: [[String]]
        do {
            rows = try parseCSV(text)
        } catch {
            return benchError(.badRequest, "bad csv")
        }
        if rows.isEmpty {
            return benchError(.badRequest, "bad request")
        }
        let hdr = rows[0]
        if hdr.count != 4 || hdr[0] != "id" || hdr[1] != "name" || hdr[2] != "quote" || hdr[3] != "note" {
            return benchError(.badRequest, "bad header")
        }
        var checksum: Int64 = 0
        var dataRows: [(id: Int64, name: String, quote: String, note: String)] = []
        dataRows.reserveCapacity(max(rows.count - 1, 0))
        for rec in rows.dropFirst() {
            if rec.count != 4 {
                return benchError(.badRequest, "bad row")
            }
            guard let id = Int64(rec[0]) else {
                return benchError(.badRequest, "bad row")
            }
            checksum += id
            dataRows.append((id, rec[1], rec[2], rec[3]))
        }

        do {
            for batchStart in stride(from: 0, to: dataRows.count, by: 1000) {
                let batch = dataRows[batchStart..<min(batchStart + 1000, dataRows.count)]
                var binds = PostgresBindings(capacity: batch.count * 4)
                var sql = "INSERT INTO csv_items(id, name, quote, note) VALUES "
                var param = 0
                for (idx, r) in batch.enumerated() {
                    if idx > 0 { sql += "," }
                    param += 1
                    let p1 = param; param += 1
                    let p2 = param; param += 1
                    let p3 = param; param += 1
                    let p4 = param
                    sql += "($\(p1),$\(p2),$\(p3),$\(p4))"
                    try binds.append(r.id)
                    try binds.append(r.name)
                    try binds.append(r.quote)
                    try binds.append(r.note)
                }
                sql += " ON CONFLICT (id) DO NOTHING"
                let sequence = try await state.postgres.query(PostgresQuery(unsafeSQL: sql, binds: binds))
                for try await _ in sequence {}
            }
        } catch {
            return benchError(.internalServerError, "db error")
        }
        return benchRawJSON(.ok, "{\"rows\":\(dataRows.count),\"checksum\":\(checksum)}\n")
    }

    // GET /csv-export — rows i=1..10000 exactly like Go csvRow/csvField, CRLF endings.
    func handleCsvExport() -> Response {
        var out = "id,name,quote,note\r\n"
        out.reserveCapacity(365_789)
        for i in 1...10_000 {
            let row = csvRow(i)
            for (j, f) in row.enumerated() {
                if j > 0 { out += "," }
                out += csvField(f)
            }
            out += "\r\n"
        }
        return benchBinary(.ok, "text/csv; charset=utf-8", [UInt8](out.utf8))
    }
}
