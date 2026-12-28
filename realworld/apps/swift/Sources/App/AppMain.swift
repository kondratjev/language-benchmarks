import Foundation
import Hummingbird
import HummingbirdRouter
import HummingbirdWebSocket

@main
struct Main {
    static func main() async throws {
        let state = AppState.shared
        MediaHandlers.ensureStaticFile()

        let router = RouterBuilder(context: BasicRouterRequestContext.self) {
            Get("health") { _, _ in
                "{\"ok\":true}"
            }
            DbHandlers(state: state)
            PgTypesHandlers(state: state)
            RangeHandlers(state: state)
            CacheController(state: state)
            AuthController(state: state)
            ComputeController(state: state)
            MediaController(state: state)
            CsvController(state: state)
            QrController(state: state)
            KdfController(state: state)
            SseController(state: state)
            GraphQLController(state: state)
        }

        let app = Application(
            router: router,
            server: .http1WebSocketUpgrade(
                webSocketRouter: WsController.makeRouter(state: state)
            ),
            configuration: .init(address: .hostname("0.0.0.0", port: 8000))
        )

        try await withThrowingTaskGroup(of: Void.self) { group in
            group.addTask { try await state.postgres.run() }
            group.addTask { try await state.valkey.run() }
            group.addTask { try await serveGRPC() }
            group.addTask { try await app.runService() }
            try await group.next()
            group.cancelAll()
        }
    }
}
