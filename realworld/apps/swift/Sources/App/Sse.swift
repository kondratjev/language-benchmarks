import Foundation
import HTTPTypes
import Hummingbird
import HummingbirdRouter
import NIOCore

/// GET /events — mirrors Go `events` (go/compute.go): frame `data: {"tick":N}\n\n`
/// at tick 0 immediately, then one frame every 250ms until disconnect.
/// Headers mirror Go exactly: `Content-Type: text/event-stream`, `Cache-Control: no-cache`.
struct SseController: RouterController, Sendable {
    typealias Context = BasicRouterRequestContext

    let state: AppState

    init(state: AppState) {
        self.state = state
    }

    var body: some RouterMiddleware<Context> {
        Get("events") { _, _ in
            Self.eventsResponse()
        }
    }

    /// Register on a plain `Router`/`RouterGroup` (RouterMethods) instead of RouterBuilder.
    func register<R: RouterMethods>(on router: R) {
        router.get("events") { _, _ in
            Self.eventsResponse()
        }
    }

    public static func eventsResponse() -> Response {
        let stream = AsyncStream<ByteBuffer> { continuation in
            let task = Task {
                var tick = 0
                while !Task.isCancelled {
                    continuation.yield(ByteBuffer(string: "data: {\"tick\":\(tick)}\n\n"))
                    tick += 1
                    do {
                        try await Task.sleep(nanoseconds: 250_000_000)
                    } catch {
                        break // cancelled (disconnect): terminate sequence below
                    }
                }
                continuation.finish()
            }
            // Fires when the response writer stops consuming (client disconnected).
            continuation.onTermination = { _ in task.cancel() }
        }
        return Response(
            status: .ok,
            headers: [
                .contentType: "text/event-stream",
                .cacheControl: "no-cache",
            ],
            body: ResponseBody(asyncSequence: stream)
        )
    }
}
