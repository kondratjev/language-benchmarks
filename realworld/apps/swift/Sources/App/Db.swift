import Foundation
import Hummingbird
import HummingbirdRouter
import Logging
import PostgresNIO

/// JSON response with Go `writeRaw`/`writeJSON` content type. Callers append
/// "\n" themselves where Go used `writeJSON` (json.Encoder adds it).
func dbResponse(_ status: HTTPResponse.Status, _ body: String) -> Response {
    Response(
        status: status,
        headers: [.contentType: "application/json"],
        body: .init(byteBuffer: ByteBuffer(string: body))
    )
}

func dbError(_ status: HTTPResponse.Status, _ message: String) -> Response {
    dbResponse(status, "{\"error\":\"\(message)\"}")
}

/// Go encoding/json-compatible string escaping (HTML escaping on, raw UTF-8
/// otherwise, U+2028/U+2029 escaped).
func jsonString(_ value: String) -> String {
    var out = "\""
    for scalar in value.unicodeScalars {
        switch scalar {
        case "\"": out += "\\\""
        case "\\": out += "\\\\"
        case "\n": out += "\\n"
        case "\r": out += "\\r"
        case "\t": out += "\\t"
        case "<": out += "\\u003c"
        case ">": out += "\\u003e"
        case "&": out += "\\u0026"
        case "\u{2028}": out += "\\u2028"
        case "\u{2029}": out += "\\u2029"
        default:
            if scalar.value < 0x20 {
                let hex = String(scalar.value, radix: 16)
                out += "\\u" + String(repeating: "0", count: 4 - hex.count) + hex
            } else {
                out.unicodeScalars.append(scalar)
            }
        }
    }
    out += "\""
    return out
}

func collectBodyData(_ request: Request) async throws -> Data {
    var buffer = try await request.body.collect(upTo: 1 << 20)
    let count = buffer.readableBytes
    guard count > 0 else { return Data() }
    return Data(buffer.readBytes(length: count) ?? [])
}

private struct DbMissingRow: Error {}

private struct LinkRequest: Decodable {
    let url: String
}

private struct BatchRequest: Decodable {
    let count: Int
}

private struct TransferRequest: Decodable {
    let from: Int
    let to: Int
    let amount: Int64
}

private enum TransferOutcome {
    case ok
    case insufficient
}

struct DbHandlers: RouterController {
    typealias Context = BasicRouterRequestContext

    let state: AppState

    var body: some RouterMiddleware<Context> {
        Get("links/:code") { request, context in
            await self.getLink(request, context)
        }
        Post("links") { request, context in
            await self.createLink(request, context)
        }
        Get("top-links") { request, context in
            await self.topLinks(request, context)
        }
        Post("batch-write") { request, context in
            await self.batchWrite(request, context)
        }
        Get("queries") { request, context in
            await self.queries(request, context)
        }
        Post("transfer") { request, context in
            await self.transfer(request, context)
        }
        Get("fortunes") { request, context in
            await self.fortunes(request, context)
        }
    }

    private func getLink(_ request: Request, _ context: Context) async -> Response {
        let code = context.parameters.get("code", as: String.self) ?? ""
        do {
            let rows = try await state.postgres
                .query("SELECT code, url FROM links WHERE code = \(code)")
                .collect()
            guard let row = rows.first else {
                return dbError(.notFound, "not found")
            }
            let (gotCode, url) = try row.decode((String, String).self)
            return dbResponse(.ok, "{\"code\":\(jsonString(gotCode)),\"url\":\(jsonString(url))}\n")
        } catch {
            return dbError(.internalServerError, "db error")
        }
    }

    private func createLink(_ request: Request, _ context: Context) async -> Response {
        let req: LinkRequest
        do {
            req = try JSONDecoder().decode(LinkRequest.self, from: try await collectBodyData(request))
        } catch {
            return dbError(.badRequest, "bad request")
        }
        guard !req.url.isEmpty else {
            return dbError(.badRequest, "bad request")
        }
        let code = "gen-\(state.instanceNonce)-\(state.nextLinkCounter())"
        do {
            _ = try await state.postgres
                .query("INSERT INTO links(code, url) VALUES (\(code), \(req.url))")
        } catch {
            return dbError(.internalServerError, "db error")
        }
        return dbResponse(.ok, "{\"ok\":true}")
    }

    private func topLinks(_ request: Request, _ context: Context) async -> Response {
        do {
            let rows = try await state.postgres
                .query("SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100")
                .collect()
            var items: [String] = []
            items.reserveCapacity(rows.count)
            for row in rows {
                let (id, code, url, clicks, updatedAt) =
                    try row.decode((Int64, String, String, Int32, Int64).self)
                items.append(
                    "{\"id\":\(id),\"code\":\(jsonString(code)),\"url\":\(jsonString(url)),\"clicks\":\(clicks),\"updated_at\":\(updatedAt)}"
                )
            }
            return dbResponse(.ok, "[\(items.joined(separator: ","))]\n")
        } catch {
            return dbError(.internalServerError, "db error")
        }
    }

    private func batchWrite(_ request: Request, _ context: Context) async -> Response {
        let req: BatchRequest
        do {
            req = try JSONDecoder().decode(BatchRequest.self, from: try await collectBodyData(request))
        } catch {
            return dbError(.badRequest, "bad request")
        }
        guard req.count >= 1, req.count <= 100 else {
            return dbError(.badRequest, "bad request")
        }
        do {
            var sql = "INSERT INTO batch_items(n, payload) VALUES "
            var binds = PostgresBindings(capacity: req.count * 2)
            for i in 0..<req.count {
                if i > 0 { sql.append(",") }
                sql.append("($\(2 * i + 1),$\(2 * i + 2))")
                try binds.append(i, context: .default)
                try binds.append("batch-\(i)-\(String(repeating: "x", count: 32))", context: .default)
            }
            _ = try await state.postgres.query(PostgresQuery(unsafeSQL: sql, binds: binds))
        } catch {
            return dbError(.internalServerError, "db error")
        }
        return dbResponse(.ok, "{\"ok\":true,\"rows\":\(req.count)}")
    }

    private func queries(_ request: Request, _ context: Context) async -> Response {
        var count = 20
        if let raw = request.uri.queryParameters["count"], let value = Int(String(raw)) {
            count = value
        }
        count = max(1, min(100, count))
        do {
            var sum = 0
            for i in 1...count {
                let code = String(format: "code-%04d", i)
                let rows = try await state.postgres
                    .query("SELECT url FROM links WHERE code = \(code)")
                    .collect()
                guard let row = rows.first else {
                    return dbError(.internalServerError, "db error")
                }
                let url: String = try row.decode(String.self)
                sum += url.utf8.count
            }
            return dbResponse(.ok, "{\"count\":\(count),\"sum\":\(sum)}\n")
        } catch {
            return dbError(.internalServerError, "db error")
        }
    }

    private func transfer(_ request: Request, _ context: Context) async -> Response {
        let req: TransferRequest
        do {
            req = try JSONDecoder().decode(TransferRequest.self, from: try await collectBodyData(request))
        } catch {
            return dbError(.badRequest, "bad request")
        }
        guard req.from >= 1, req.from <= 10,
              req.to >= 1, req.to <= 10,
              req.from != req.to,
              req.amount > 0
        else {
            return dbError(.badRequest, "bad request")
        }

        let logger = Logger(label: "db.transfer")
        let aID = min(req.from, req.to)
        let bID = max(req.from, req.to)
        let outcome: TransferOutcome
        do {
            outcome = try await state.postgres.withTransaction(logger: logger) { connection in
                let rowsA = try await connection
                    .query("SELECT balance FROM accounts WHERE id = \(aID) FOR UPDATE", logger: logger)
                    .collect()
                guard let rowA = rowsA.first else { throw DbMissingRow() }
                let balA: Int64 = try rowA.decode(Int64.self)

                let rowsB = try await connection
                    .query("SELECT balance FROM accounts WHERE id = \(bID) FOR UPDATE", logger: logger)
                    .collect()
                guard let rowB = rowsB.first else { throw DbMissingRow() }
                let balB: Int64 = try rowB.decode(Int64.self)

                let balFrom = req.from == aID ? balA : balB
                guard balFrom >= req.amount else { return TransferOutcome.insufficient }

                _ = try await connection
                    .query("UPDATE accounts SET balance = balance - \(req.amount) WHERE id = \(req.from)", logger: logger)
                _ = try await connection
                    .query("UPDATE accounts SET balance = balance + \(req.amount) WHERE id = \(req.to)", logger: logger)
                return TransferOutcome.ok
            }
        } catch {
            return dbError(.internalServerError, "db error")
        }
        switch outcome {
        case .insufficient:
            return dbError(.badRequest, "insufficient")
        case .ok:
            return dbResponse(.ok, "{\"ok\":true}")
        }
    }

    private func fortunes(_ request: Request, _ context: Context) async -> Response {
        var items: [(id: Int64, message: String)] = [(0, "Additional fortune added at request time.")]
        do {
            let rows = try await state.postgres.query("SELECT id, message FROM fortunes").collect()
            for row in rows {
                let (id, message) = try row.decode((Int64, String).self)
                items.append((id, message))
            }
        } catch {
            return dbError(.internalServerError, "db error")
        }
        items.sort { $0.message.utf8.lexicographicallyPrecedes($1.message.utf8) }
        var body = "<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>"
        for item in items {
            body += "<tr><td>\(item.id)</td><td>\(htmlEscape(item.message))</td></tr>"
        }
        body += "</table></body></html>"
        // Go sets text/html then writeRaw overwrites Content-Type with
        // application/json; mirror the wire result.
        return dbResponse(.ok, body)
    }

    private func htmlEscape(_ value: String) -> String {
        var out = ""
        out.reserveCapacity(value.count)
        for character in value {
            switch character {
            case "&": out += "&amp;"
            case "<": out += "&lt;"
            case ">": out += "&gt;"
            case "\"": out += "&#34;"
            case "'": out += "&#39;"
            default: out.append(character)
            }
        }
        return out
    }
}
