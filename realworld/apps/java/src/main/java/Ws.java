import org.java_websocket.WebSocket;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.server.WebSocketServer;

import java.net.InetSocketAddress;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.AtomicBoolean;

// WebSocket on dedicated port 8002 (JDK HttpServer has no WS support;
// gRPC owns :8001):
// send {"tick":0} immediately, then one tick every 250ms until close.
final class Ws {
    static final int PORT = 8002;

    static final class Server extends WebSocketServer {
        private final ConcurrentMap<WebSocket, AtomicBoolean> alive = new ConcurrentHashMap<>();
        private final Set<WebSocket> broadcast = ConcurrentHashMap.newKeySet();
        private final Object broadcastLock = new Object();

        Server() {
            // 64 decoder threads (default is #CPUs) so 500 simultaneous
            // handshakes decode in parallel; large accept backlog likewise.
            super(new InetSocketAddress("0.0.0.0", PORT), 64);
            setReuseAddr(true);
            setMaxPendingConnections(4096);
        }

        @Override
        public void onOpen(WebSocket conn, ClientHandshake handshake) {
            String path = handshake.getResourceDescriptor();
            boolean isBroadcast = path != null && (path.equals("/ws-broadcast") || path.startsWith("/ws-broadcast?"));
            if (!isBroadcast && (path == null || (!path.equals("/ws") && !path.startsWith("/ws?")))) {
                conn.close(1008);
                return;
            }
            if (isBroadcast) {
                broadcast.add(conn);
                return;
            }
            AtomicBoolean stop = new AtomicBoolean(false);
            alive.put(conn, stop);
            Thread.ofVirtual().start(() -> {
                try {
                    for (long tick = 0; !stop.get() && conn.isOpen(); tick++) {
                        conn.send("{\"tick\":" + tick + "}");
                        Thread.sleep(250);
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                } catch (RuntimeException e) {
                    // send failed: client gone
                } finally {
                    alive.remove(conn);
                }
            });
        }

        @Override
        public void onClose(WebSocket conn, int code, String reason, boolean remote) {
            broadcast.remove(conn);
            AtomicBoolean stop = alive.remove(conn);
            if (stop != null) stop.set(true);
        }

        @Override
        public void onMessage(WebSocket conn, String message) {
            if (!broadcast.contains(conn)) return;
            synchronized (broadcastLock) {
                for (WebSocket c : broadcast) {
                    if (c.isOpen()) {
                        try { c.send(message); } catch (RuntimeException e) { /* gone */ }
                    }
                }
            }
        }

        @Override
        public void onError(WebSocket conn, Exception ex) {
            if (conn != null) {
                broadcast.remove(conn);
                AtomicBoolean stop = alive.remove(conn);
                if (stop != null) stop.set(true);
            }
        }

        @Override
        public void onStart() {
        }
    }

    static void start() throws Exception {
        Server server = new Server();
        server.start();
    }
}
