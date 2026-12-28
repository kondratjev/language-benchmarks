import Foundation
import Hummingbird
import HummingbirdRouter
import PostgresNIO

struct RangeHandlers: RouterController {
    typealias Context = BasicRouterRequestContext

    let state: AppState

    var body: some RouterMiddleware<Context> {
        Get("range") { request, context in
            await self.rangeScan(request, context)
        }
    }

    private func rangeScan(_ request: Request, _ context: Context) async -> Response {
        var start = 1
        if let raw = request.uri.queryParameters["start"], let value = Int(String(raw)) {
            start = value
        }
        var length = 20
        if let raw = request.uri.queryParameters["len"], let value = Int(String(raw)) {
            length = value
        }
        start = max(1, start)
        length = max(1, min(100, length))
        do {
            let rows = try await state.postgres
                .query("SELECT id, code, url FROM links WHERE id >= \(start) ORDER BY id LIMIT \(length)")
                .collect()
            var items: [String] = []
            items.reserveCapacity(rows.count)
            for row in rows {
                let (id, code, url) = try row.decode((Int64, String, String).self)
                items.append("{\"id\":\(id),\"code\":\(jsonString(code)),\"url\":\(jsonString(url))}")
            }
            return dbResponse(.ok, "[\(items.joined(separator: ","))]\n")
        } catch {
            return dbError(.internalServerError, "db error")
        }
    }
}
