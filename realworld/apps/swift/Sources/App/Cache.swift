import Foundation
import Hummingbird
import HummingbirdRouter
import PostgresNIO
import Valkey

// Mirror Go writeJSON (trailing "\n") for successes and writeRaw (no newline)
// for errors, per realworld/apps/go/cache.go + http.go.

private enum CacheLoadError: Error {
    case notFound
    case dbError
}

/// In-process singleflight: concurrent misses for the same code share one DB
/// load. The check-and-insert happens before any suspension point, so it is
/// atomic on the actor.
private actor Singleflight {
    private var inflight: [String: Task<Result<String, CacheLoadError>, Never>] = [:]

    func load(
        _ code: String,
        _ operation: @escaping @Sendable () async -> Result<String, CacheLoadError>
    ) async -> Result<String, CacheLoadError> {
        if let existing = inflight[code] {
            return await existing.value
        }
        let task = Task { await operation() }
        inflight[code] = task
        let result = await task.value
        inflight[code] = nil
        return result
    }
}

private func jsonEscaped(_ s: String) -> String {
    var out = ""
    out.reserveCapacity(s.utf8.count)
    for scalar in s.unicodeScalars {
        switch scalar {
        case "\"": out.append("\\\"")
        case "\\": out.append("\\\\")
        case "\n": out.append("\\n")
        case "\r": out.append("\\r")
        case "\t": out.append("\\t")
        default:
            if scalar.value < 0x20 {
                out.append(String(format: "\\u%04x", scalar.value))
            } else {
                out.unicodeScalars.append(scalar)
            }
        }
    }
    return out
}

private func rawResponse(_ status: HTTPResponse.Status, _ body: String) -> Response {
    Response(
        status: status,
        headers: [.contentType: "application/json"],
        body: ResponseBody(byteBuffer: ByteBuffer(string: body))
    )
}

struct CacheController: RouterController {
    typealias Context = BasicRouterRequestContext

    let state: AppState
    private let singleflight = Singleflight()

    init(state: AppState) {
        self.state = state
    }

    var body: some RouterMiddleware<Context> {
        // Stats first: literal route must win over "cache/:code".
        Get("cache/stats") { _, _ in
            var n = 0
            if let bulk = try? await self.state.valkey.get("cache:stats:db_queries") {
                n = Int(String(bulk)) ?? 0
            }
            // Go writeRaw: no trailing newline.
            return rawResponse(.ok, "{\"db_queries\":\(n)}")
        }
        Get("cache/:code") { _, context in
            let code = context.parameters.get("code") ?? ""
            let key = "cache:link:\(code)"

            // Any Valkey GET error falls through to the DB load (mirrors Go).
            if let bulk = try? await self.state.valkey.get(ValkeyKey(key)) {
                let url = String(bulk)
                return rawResponse(.ok, "{\"code\":\"\(jsonEscaped(code))\",\"url\":\"\(jsonEscaped(url))\"}\n")
            }

            let state = self.state
            let result = await self.singleflight.load(code) {
                var url: String?
                var loadError: CacheLoadError?
                do {
                    let sequence = try await state.postgres.query(
                        "SELECT url FROM links WHERE code = \(code)"
                    )
                    let rows = try await sequence.collect()
                    if let row = rows.first {
                        for cell in row {
                            url = try cell.decode(String.self)
                            break
                        }
                    }
                    if url == nil {
                        loadError = .notFound
                    }
                } catch {
                    loadError = .dbError
                }
                // One actual DB query per leader load (mirrors Go Add(1) after Scan).
                _ = try? await state.valkey.incr("cache:stats:db_queries")

                if let url {
                    _ = try? await state.valkey.set(
                        ValkeyKey(key),
                        value: url,
                        expiration: SET<String>.Expiration.milliseconds(100)
                    )
                    return .success(url)
                }
                return .failure(loadError ?? .dbError)
            }

            switch result {
            case .success(let url):
                return rawResponse(.ok, "{\"code\":\"\(jsonEscaped(code))\",\"url\":\"\(jsonEscaped(url))\"}\n")
            case .failure(.notFound):
                return rawResponse(.notFound, "{\"error\":\"not found\"}")
            case .failure(.dbError):
                return rawResponse(.internalServerError, "{\"error\":\"db error\"}")
            }
        }
    }
}
