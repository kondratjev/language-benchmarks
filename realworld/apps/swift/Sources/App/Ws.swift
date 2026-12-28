import Foundation
import Hummingbird
import HummingbirdWebSocket
import NIOCore

/// In-process registry of open /ws-broadcast sockets (outbound writers), keyed by
/// connection id. Single-process app (one SwiftNIO process spanning both vCPUs),
/// so this registry is complete: NO Redis bridge is needed, unlike Ruby/Dart
/// multi-worker stacks (their "<nonce>\n<msg>" envelope on channel
/// "bench:ws-broadcast" exists only to cross processes).
public actor WsBroadcastRegistry {
    private var writers: [UUID: WebSocketOutboundWriter] = [:]

    public init() {}

    public func register(id: UUID, _ writer: WebSocketOutboundWriter) {
        writers[id] = writer
    }

    public func unregister(_ id: UUID) {
        writers[id] = nil
    }

    /// Forward verbatim to ALL registered sockets, including the sender.
    /// Sockets whose write throws are dropped from the registry.
    public func deliver(text: String) async {
        for (id, writer) in Array(writers) {
            do {
                try await writer.write(.text(text))
            } catch {
                writers[id] = nil
            }
        }
    }

    public func deliver(binary: ByteBuffer) async {
        for (id, writer) in Array(writers) {
            do {
                try await writer.write(.binary(binary))
            } catch {
                writers[id] = nil
            }
        }
    }
}

/// GET /ws and GET /ws-broadcast — mirrors Go `wsEvents` / `wsBroadcast`
/// (go/compute.go).
///
/// NOT a `RouterController`: `Router.ws` requires `Context: WebSocketRequestContext`,
/// which `BasicRouterRequestContext` does not conform to. Central wiring must build
/// a separate web-socket router and pass it to the server builder, e.g.:
///   Application(router: httpRouter,
///             server: .http1WebSocketUpgrade(webSocketRouter: WsController.makeRouter(state: state)))
/// (see `makeRouter` below). Without this the upgrade never happens and plain
/// HTTP routing would 404/405 the upgrade requests.
struct WsController: Sendable {
    let state: AppState
    let registry: WsBroadcastRegistry

    init(state: AppState, registry: WsBroadcastRegistry = WsBroadcastRegistry()) {
        self.state = state
        self.registry = registry
    }

    /// Fully-registered web-socket router for `.http1WebSocketUpgrade(webSocketRouter:)`.
    static func makeRouter(state: AppState) -> Router<BasicWebSocketRequestContext> {
        let router = Router(context: BasicWebSocketRequestContext.self)
        WsController(state: state).register(on: router)
        return router
    }

    func register(on router: Router<BasicWebSocketRequestContext>) {
        router.ws("/ws") { inbound, outbound, _ in
            await Self.runTicks(inbound: inbound, outbound: outbound)
        }
        router.ws("/ws-broadcast") { inbound, outbound, _ in
            await self.runBroadcast(inbound: inbound, outbound: outbound)
        }
    }

    /// Mirrors Go wsEvents: send {"tick":N} every 250ms from tick 0, ignore
    /// incoming messages (read-discard so close is detected), stop on close.
    public static func runTicks(
        inbound: WebSocketInboundStream,
        outbound: WebSocketOutboundWriter
    ) async {
        await withTaskGroup(of: Void.self) { group in
            // Reader: discard everything; finishing means the peer closed.
            group.addTask {
                do {
                    for try await _ in inbound.messages(maxSize: .max) {}
                } catch {}
            }
            // Writer: tick 0 immediately, then every 250ms (Go order).
            group.addTask {
                var tick = 0
                do {
                    while !Task.isCancelled {
                        try await outbound.write(.text("{\"tick\":\(tick)}"))
                        tick += 1
                        try await Task.sleep(nanoseconds: 250_000_000)
                    }
                } catch {}
            }
            // Whichever side ends first (peer close, write failure, cancel) stops both.
            await group.next()
            group.cancelAll()
        }
    }

    /// Mirrors Go wsBroadcast local fan-out: register, forward every message
    /// verbatim to all sockets incl. sender, unregister on close.
    /// No Redis publish/subscribe: one process, registry above is complete.
    public func runBroadcast(
        inbound: WebSocketInboundStream,
        outbound: WebSocketOutboundWriter
    ) async {
        let id = UUID()
        await registry.register(id: id, outbound)
        do {
            for try await message in inbound.messages(maxSize: .max) {
                switch message {
                case .text(let text):
                    await registry.deliver(text: text)
                case .binary(let buffer):
                    await registry.deliver(binary: buffer)
                }
            }
        } catch {}
        await registry.unregister(id)
    }
}
