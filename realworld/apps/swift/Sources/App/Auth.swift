import Foundation
import Hummingbird
import HummingbirdRouter
import JWTKit

// Mirror Go auth.go: token success via writeJSON (trailing "\n"), all errors
// via writeRaw (no newline).

private enum AuthKeys {
    static let jwtSecret = "realworld-secret-2026-32-bytes-key"
}

private struct BenchClaims: JWTPayload {
    enum CodingKeys: String, CodingKey {
        case subject = "sub"
        case expiration = "exp"
        case issuedAt = "iat"
    }

    var subject: SubjectClaim
    var expiration: ExpirationClaim
    var issuedAt: IssuedAtClaim?

    func verify(using _: some JWTAlgorithm) async throws {
        try expiration.verifyNotExpired()
    }
}

/// Lazily-configured shared key collection. add(hmac:digestAlgorithm:) is
/// actor-isolated, so it cannot run in a struct initializer.
private actor KeyStore {
    static let shared = KeyStore()

    private var collection = JWTKeyCollection()
    private var ready = false

    func keys() async -> JWTKeyCollection {
        if !ready {
            _ = await collection.add(hmac: HMACKey(from: AuthKeys.jwtSecret), digestAlgorithm: .sha256)
            ready = true
        }
        return collection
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

struct AuthController: RouterController {
    typealias Context = BasicRouterRequestContext

    let state: AppState

    init(state: AppState) {
        self.state = state
    }

    var body: some RouterMiddleware<Context> {
        Get("auth/token") { _, _ in
            let claims = BenchClaims(
                subject: "bench",
                expiration: ExpirationClaim(value: Date(timeIntervalSince1970: 4102444800)),
                issuedAt: IssuedAtClaim(value: Date())
            )
            do {
                let keys = await KeyStore.shared.keys()
                let token = try await keys.sign(claims)
                return rawResponse(.ok, "{\"token\":\"\(jsonEscaped(token))\"}\n")
            } catch {
                return rawResponse(.internalServerError, "{\"error\":\"jwt error\"}")
            }
        }
        Get("auth") { request, _ in
            let unauthorized = rawResponse(.unauthorized, "{\"error\":\"unauthorized\"}")
            guard let header = request.headers[.authorization],
                  header.hasPrefix("Bearer ")
            else {
                return unauthorized
            }
            let token = String(header.dropFirst("Bearer ".count))
            guard !token.isEmpty else {
                return unauthorized
            }
            do {
                let keys = await KeyStore.shared.keys()
                let payload = try await keys.verify(token, as: BenchClaims.self)
                guard !payload.subject.value.isEmpty else {
                    return unauthorized
                }
                return rawResponse(
                    .ok,
                    "{\"ok\":true,\"sub\":\"\(jsonEscaped(payload.subject.value))\"}\n"
                )
            } catch {
                return unauthorized
            }
        }
    }
}
