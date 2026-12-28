import CBcrypt
import CArgon2
import Foundation
import Hummingbird
import HummingbirdRouter

// Password KDF handlers, mirroring Go kdf.go. Both are bounded by one
// shared semaphore of 8 concurrent computations, and the (blocking) hash
// work runs on DispatchQueue.global via a continuation — never on a
// Hummingbird/NIO event-loop thread, which a ~100ms bcrypt/argon2 call
// would stall. The handler task merely awaits the continuation.

/// Counting async semaphore (FIFO wake-up).
actor AsyncSemaphore {
    private var permits: Int
    private var waiters: [CheckedContinuation<Void, Never>] = []

    init(permits: Int) {
        self.permits = permits
    }

    func acquire() async {
        if permits > 0 {
            permits -= 1
            return
        }
        await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
            waiters.append(cont)
        }
    }

    func release() {
        if !waiters.isEmpty {
            waiters.removeFirst().resume()
        } else {
            permits += 1
        }
    }
}

private struct PasswordBody: Decodable {
    let password: String
}

private enum KdfOutcome {
    case ok, hashError, verifyError
}

struct KdfController: RouterController {
    typealias Context = BasicRouterRequestContext
    let state: AppState

    private static let semaphore = AsyncSemaphore(permits: 8)

    var body: some RouterMiddleware<Context> {
        Post("password") { request, _ in try await self.handlePassword(request) }
        Post("argon2") { request, _ in try await self.handleArgon2(request) }
    }

    private func passwordFromBody(_ request: Request) async -> String? {
        guard let data = try? await benchCollect(request, upTo: 1 << 20),
              let body = try? JSONDecoder().decode(PasswordBody.self, from: Data(data)),
              !body.password.isEmpty
        else { return nil }
        return body.password
    }

    /// Run blocking KDF work off the event loop on a global dispatch queue.
    private func runOffEventLoop(_ work: @Sendable @escaping () -> KdfOutcome) async -> KdfOutcome {
        await withCheckedContinuation { (cont: CheckedContinuation<KdfOutcome, Never>) in
            DispatchQueue.global(qos: .userInitiated).async {
                cont.resume(returning: work())
            }
        }
    }

    private func respond(_ outcome: KdfOutcome) -> Response {
        switch outcome {
        case .ok:
            return benchRawJSON(.ok, "{\"ok\":true}")
        case .hashError:
            return benchError(.internalServerError, "hash error")
        case .verifyError:
            return benchError(.internalServerError, "verify error")
        }
    }

    // POST /password {password}: bcrypt $2b$ cost 10 via libxcrypt
    // (CBcrypt, crypt.h): crypt_gensalt_rn + crypt_r, verify by
    // re-hashing with the stored hash as setting, constant-time compare.
    func handlePassword(_ request: Request) async throws -> Response {
        guard let password = await passwordFromBody(request) else {
            return benchError(.badRequest, "bad request")
        }
        await Self.semaphore.acquire()
        let outcome = await runOffEventLoop { Self.bcryptVerify(password) }
        await Self.semaphore.release()
        return respond(outcome)
    }

    // POST /argon2 {password}: Argon2id (CArgon2, argon2.h
    // argon2id_hash_raw) t=2, m=16384 KiB, p=1, outlen 32, random 16B salt;
    // derive twice with the same salt and constant-time compare.
    func handleArgon2(_ request: Request) async throws -> Response {
        guard let password = await passwordFromBody(request) else {
            return benchError(.badRequest, "bad request")
        }
        await Self.semaphore.acquire()
        let outcome = await runOffEventLoop { Self.argon2Verify(password) }
        await Self.semaphore.release()
        return respond(outcome)
    }

    // MARK: - bcrypt (libxcrypt)

    private static func cryptHash(_ password: String, setting: String) -> String? {
        // crypt_data is an opaque-ish C struct; zero-init raw storage of the
        // right size/alignment (libxcrypt requires a zeroed crypt_data).
        let raw = UnsafeMutableRawPointer.allocate(
            byteCount: MemoryLayout<crypt_data>.size,
            alignment: MemoryLayout<crypt_data>.alignment
        )
        memset(raw, 0, MemoryLayout<crypt_data>.size)
        defer { raw.deallocate() }
        let data = raw.assumingMemoryBound(to: crypt_data.self)
        let result = password.withCString { key in
            setting.withCString { salt in
                crypt_r(key, salt, data)
            }
        }
        guard let result else { return nil }
        return String(cString: result)
    }

    private static func bcryptVerify(_ password: String) -> KdfOutcome {
        var rng = SystemRandomNumberGenerator()
        let saltBytes = (0..<16).map { _ in CChar(bitPattern: UInt8.random(in: 0...255, using: &rng)) }
        let settingPtr = UnsafeMutablePointer<CChar>.allocate(capacity: 512)
        settingPtr.initialize(repeating: 0, count: 512)
        defer {
            settingPtr.deinitialize(count: 512)
            settingPtr.deallocate()
        }
        let gensaltOK = saltBytes.withUnsafeBufferPointer { saltBuf in
            "$2b$".withCString { prefix in
                crypt_gensalt_rn(prefix, 10, saltBuf.baseAddress, 16, settingPtr, 512) != nil
            }
        }
        guard gensaltOK else { return .hashError }
        let setting = String(cString: settingPtr)
        guard let hash = cryptHash(password, setting: setting) else { return .hashError }
        guard let verify = cryptHash(password, setting: hash) else { return .verifyError }
        return constantTimeEqual(verify, hash) ? .ok : .verifyError
    }

    // MARK: - Argon2id (libargon2)

    private static func argon2idDerive(_ password: [UInt8], salt: [UInt8]) -> [UInt8]? {
        var out = [UInt8](repeating: 0, count: 32)
        let outLen = 32
        let rc: Int32 = password.withUnsafeBufferPointer { pw in
            salt.withUnsafeBufferPointer { saltBuf in
                out.withUnsafeMutableBufferPointer { outBuf in
                    argon2id_hash_raw(2, 16384, 1, UnsafeRawPointer(pw.baseAddress!), pw.count, UnsafeRawPointer(saltBuf.baseAddress!), salt.count, outBuf.baseAddress, outLen)
                }
            }
        }
        return rc == 0 ? out : nil
    }

    private static func argon2Verify(_ password: String) -> KdfOutcome {
        var rng = SystemRandomNumberGenerator()
        let salt = (0..<16).map { _ in UInt8.random(in: 0...255, using: &rng) }
        let pw = [UInt8](password.utf8)
        guard let first = argon2idDerive(pw, salt: salt) else { return .hashError }
        guard let second = argon2idDerive(pw, salt: salt) else { return .verifyError }
        return constantTimeEqual(first, second) ? .ok : .verifyError
    }

    // MARK: - Constant-time compare

    private static func constantTimeEqual(_ a: String, _ b: String) -> Bool {
        constantTimeEqual([UInt8](a.utf8), [UInt8](b.utf8))
    }

    private static func constantTimeEqual(_ a: [UInt8], _ b: [UInt8]) -> Bool {
        var diff: UInt8 = a.count == b.count ? 0 : 1
        for i in 0..<min(a.count, b.count) {
            diff |= a[i] ^ b[i]
        }
        return diff == 0
    }
}
