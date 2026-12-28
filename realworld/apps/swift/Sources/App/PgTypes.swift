import Foundation
import Hummingbird
import HummingbirdRouter
import PostgresNIO

struct PgTypesHandlers: RouterController {
    typealias Context = BasicRouterRequestContext

    let state: AppState

    var body: some RouterMiddleware<Context> {
        Get("pg-types") { request, context in
            await self.pgTypes(request, context)
        }
    }

    private func pgTypes(_ request: Request, _ context: Context) async -> Response {
        // PostgresNIO binds request binary result format for every column, so
        // binary numeric/float/date/bytea/jsonb cells are not readable as
        // String. Cast those expressions to text (preserving numeric scale,
        // jsonb key order and \x bytea form) and String-decode them.
        // bpchar is deliberately NOT cast: ::text strips char(n) padding,
        // while the binary bpchar String decode keeps it ("ab      ").
        // Arrays stay native: PostgresNIO decodes binary integer[]/text[].
        let sql = """
            SELECT i::smallint::text, i::integer::text, ((1234567890123)::bigint + i)::text,
                (12345.670)::numeric(14,3)::text, (1.5::real)::text, (-0.125::double precision)::text, (true)::text,
                'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8),
                ('A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid)::text,
                (date '2024-02-29')::text, (timestamp '2024-02-29 12:34:56.789')::text,
                (timestamptz '2024-02-29 12:34:56.789+00')::text,
                ('{"k":1,"arr":[1,2],"s":"é"}'::jsonb)::text,
                ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d"e']::text[],
                ('\\xdeadbeef'::bytea)::text
            FROM generate_series(1, $1) AS i
            """
        do {
            var binds = PostgresBindings(capacity: 1)
            try binds.append(50, context: .default)
            let rows = try await state.postgres
                .query(PostgresQuery(unsafeSQL: sql, binds: binds))
                .collect()
            var out: [String] = []
            out.reserveCapacity(rows.count)
            for row in rows {
                let (
                    i2, i4, i8, num, f4, f8, b, txt, vc, bp, uu, d, ts, tstz, js, ia, ta, by
                ) = try row.decode((
                    String, String, String, String, String,
                    String, String, String, String, String,
                    String, String, String, String, String,
                    [Int32], [String], String
                ).self)
                let iaText = ia.map { String($0) }.joined(separator: ",")
                let taText = ta.map { jsonString($0) }.joined(separator: ",")
                out.append(
                    "{\"i2\":\(i2),\"i4\":\(i4),\"i8\":\(i8),\"num\":\(num),\"f4\":\(f4),\"f8\":\(f8),"
                        + "\"b\":\((b == "t" || b == "true") ? "true" : "false"),\"txt\":\(jsonString(txt)),\"vc\":\(jsonString(vc)),"
                        + "\"bp\":\(jsonString(bp)),\"uu\":\(jsonString(uu)),\"d\":\(jsonString(String(d.prefix(10)))),"
                        + "\"ts\":\(jsonString(normalizeTimestamp(ts, zulu: false))),"
                        + "\"tstz\":\(jsonString(normalizeTimestamp(tstz, zulu: true))),\"js\":\(compactJSON(js)),"
                        + "\"ia\":[\(iaText)],\"ta\":[\(taText)],\"by\":\(jsonString(by))}"
                )
            }
            return dbResponse(.ok, "[\(out.joined(separator: ","))]\n")
        } catch {
            return dbError(.internalServerError, "db error")
        }
    }

    /// "2024-02-29 12:34:56.789" -> "2024-02-29T12:34:56.789" (+ "Z" if zulu),
    /// fractional seconds padded/truncated to exactly 3 digits (Go .000).
    private func normalizeTimestamp(_ value: String, zulu: Bool) -> String {
        let trimmed = value.trimmingCharacters(in: .whitespaces)
        guard trimmed.count > 10 else { return trimmed }
        let date = String(trimmed.prefix(10))
        var rest = trimmed.dropFirst(10)
        if let first = rest.first, first == " " || first == "T" {
            rest = rest.dropFirst()
        }
        let timeToken = rest.prefix { $0.isNumber || $0 == "." || $0 == ":" }
        let parts = timeToken.split(separator: ".", omittingEmptySubsequences: false)
        let base = String(parts.first ?? "")
        var fraction = parts.count > 1 ? String(parts[1]) : ""
        while fraction.count < 3 { fraction.append("0") }
        fraction = String(fraction.prefix(3))
        return "\(date)T\(base).\(fraction)\(zulu ? "Z" : "")"
    }

    /// Strip whitespace outside string literals, preserving order and escapes.
    private func compactJSON(_ value: String) -> String {
        var out = ""
        out.reserveCapacity(value.count)
        var inString = false
        var escaped = false
        for character in value {
            if inString {
                out.append(character)
                if escaped {
                    escaped = false
                } else if character == "\\" {
                    escaped = true
                } else if character == "\"" {
                    inString = false
                }
            } else if character == "\"" {
                inString = true
                out.append(character)
            } else if character != " " && character != "\t" && character != "\n" && character != "\r" {
                out.append(character)
            }
        }
        return out
    }
}
