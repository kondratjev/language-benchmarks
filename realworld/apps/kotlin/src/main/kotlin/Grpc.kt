import io.grpc.Server
import io.grpc.netty.shaded.io.grpc.netty.NettyServerBuilder
import io.grpc.stub.ServerCallStreamObserver
import io.grpc.stub.StreamObserver
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

// ---------- gRPC ----------
internal class EventStreamService : bench.events.EventStreamGrpc.EventStreamImplBase() {
    override fun unary(request: bench.events.Events.UnaryRequest, responseObserver: StreamObserver<bench.events.Events.UnaryResponse>) {
        responseObserver.onNext(
            bench.events.Events.UnaryResponse.newBuilder()
                .setId(request.id)
                .setResult(request.id * 31 + request.n)
                .build()
        )
        responseObserver.onCompleted()
    }

    override fun upload(responseObserver: StreamObserver<bench.events.Events.UploadSummary>): StreamObserver<bench.events.Events.Chunk> {
        return object : StreamObserver<bench.events.Events.Chunk> {
            var count = 0L
            var sum = 0L
            override fun onNext(value: bench.events.Events.Chunk) {
                count++
                sum += value.n
            }
            override fun onError(t: Throwable?) {}
            override fun onCompleted() {
                responseObserver.onNext(
                    bench.events.Events.UploadSummary.newBuilder().setCount(count).setSum(sum).build()
                )
                responseObserver.onCompleted()
            }
        }
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    override fun subscribe(request: bench.events.Events.SubscribeRequest, responseObserver: StreamObserver<bench.events.Events.TickEvent>) {
        val obs = responseObserver as ServerCallStreamObserver<bench.events.Events.TickEvent>
        val stop = AtomicBoolean(false)
        obs.setOnCancelHandler { stop.set(true) }
        scope.launch {
            try {
                var tick = 0L
                while (!stop.get() && !obs.isCancelled) {
                    obs.onNext(bench.events.Events.TickEvent.newBuilder().setTick(tick).build())
                    tick++
                    delay(250)
                }
            } catch (e: kotlinx.coroutines.CancellationException) {
                // cancelled
            } catch (e: RuntimeException) {
                // client gone
            } finally {
                if (!stop.get() && !obs.isCancelled) {
                    try { obs.onCompleted() } catch (ignored: RuntimeException) {}
                }
            }
        }
    }
}

internal fun startGrpc(): Server =
    NettyServerBuilder.forPort(8001)
        .addService(EventStreamService())
        .keepAliveTime(30, TimeUnit.SECONDS)
        .build().start()
