import io.grpc.Server;
import io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder;
import io.grpc.stub.ServerCallStreamObserver;
import io.grpc.stub.StreamObserver;

import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

// gRPC server-streaming on dedicated port 8001 (WebSocket lives on :8002 —
// Ws previously listened; JDK HttpServer cannot multiplex HTTP/1 WS upgrade
// and prior-knowledge HTTP/2 on one port without a sniffing proxy).
final class Grpc {
    private static Server server;
    private static final int PORT = 8001;

    static final class EventStreamService extends bench.events.EventStreamGrpc.EventStreamImplBase {
        @Override
        public void unary(bench.events.Events.UnaryRequest request,
                          StreamObserver<bench.events.Events.UnaryResponse> responseObserver) {
            responseObserver.onNext(bench.events.Events.UnaryResponse.newBuilder()
                    .setId(request.getId())
                    .setResult(request.getId() * 31 + request.getN())
                    .build());
            responseObserver.onCompleted();
        }

        @Override
        public StreamObserver<bench.events.Events.Chunk> upload(
                StreamObserver<bench.events.Events.UploadSummary> responseObserver) {
            return new StreamObserver<>() {
                long count;
                long sum;

                @Override public void onNext(bench.events.Events.Chunk chunk) {
                    count++;
                    sum += chunk.getN();
                }

                @Override public void onError(Throwable t) {}

                @Override public void onCompleted() {
                    responseObserver.onNext(bench.events.Events.UploadSummary.newBuilder()
                            .setCount(count).setSum(sum).build());
                    responseObserver.onCompleted();
                }
            };
        }

        @Override
        public void subscribe(bench.events.Events.SubscribeRequest request,
                              StreamObserver<bench.events.Events.TickEvent> responseObserver) {
            ServerCallStreamObserver<bench.events.Events.TickEvent> obs =
                    (ServerCallStreamObserver<bench.events.Events.TickEvent>) responseObserver;
            AtomicBoolean stop = new AtomicBoolean(false);
            obs.setOnCancelHandler(() -> stop.set(true));
            Thread.ofVirtual().start(() -> {
                try {
                    for (long tick = 0; !stop.get() && !obs.isCancelled(); tick++) {
                        obs.onNext(bench.events.Events.TickEvent.newBuilder().setTick(tick).build());
                        Thread.sleep(250);
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                } catch (RuntimeException e) {
                    // client gone
                } finally {
                    if (!stop.get() && !obs.isCancelled()) {
                        try { obs.onCompleted(); } catch (RuntimeException ignored) {}
                    }
                }
            });
        }
    }

    static void start() throws Exception {
        server = NettyServerBuilder.forPort(PORT)
                .addService(new EventStreamService())
                .keepAliveTime(30, TimeUnit.SECONDS)
                .build()
                .start();
    }
}
