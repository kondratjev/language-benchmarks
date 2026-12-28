import Foundation
import PostgresNIO
import Valkey

/// Shared application state. Single process, SwiftNIO event loops span both
/// vCPUs; counters are lock-guarded (handler tasks run on cooperative threads).
final class AppState: @unchecked Sendable {
    static let shared = AppState()

    let instanceNonce: String
    private let lock = NSLock()
    private var linkCounter = 0
    private var mediaCounter = 0
    private var uploadCounter = 0

    let postgres: PostgresClient
    let valkey: ValkeyClient

    init() {
        self.instanceNonce = UUID().uuidString.prefix(6).lowercased()

        let dbURL = ProcessInfo.processInfo.environment["DATABASE_URL"]
            ?? "postgres://bench:bench@bench-pg:5432/bench"
        let url = URL(string: dbURL)!
        let userinfo = (url.user ?? "").split(separator: ":", maxSplits: 1)
        let config = PostgresClient.Configuration(
            host: url.host ?? "bench-pg",
            port: url.port ?? 5432,
            username: userinfo.first.map(String.init) ?? "bench",
            password: userinfo.count > 1 ? String(userinfo[1]) : "bench",
            database: url.path.hasPrefix("/") ? String(url.path.dropFirst()) : "bench",
            tls: .disable
        )
        self.postgres = PostgresClient(configuration: config)

        let redisURL = ProcessInfo.processInfo.environment["REDIS_URL"]
            ?? "redis://bench-redis:6379"
        let rurl = URL(string: redisURL)!
        self.valkey = ValkeyClient(.hostname(rurl.host ?? "bench-redis", port: rurl.port ?? 6379))
    }

    func nextLinkCounter() -> Int {
        lock.lock(); defer { lock.unlock() }
        linkCounter += 1
        return linkCounter
    }

    func nextMediaCounter() -> Int {
        lock.lock(); defer { lock.unlock() }
        mediaCounter += 1
        return mediaCounter
    }

    func nextUploadSlot(_ slots: Int) -> Int {
        lock.lock(); defer { lock.unlock() }
        defer { uploadCounter += 1 }
        return uploadCounter % slots
    }
}
