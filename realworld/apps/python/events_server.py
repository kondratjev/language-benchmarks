import asyncio

from grpc import aio

import events_pb2
import events_pb2_grpc


# grpc.aio (coroutine per stream): the sync grpcio server caps concurrent
# streams at its thread-pool size and starves beyond ~1000 streams.
class EventStreamServicer(events_pb2_grpc.EventStreamServicer):
    async def Unary(self, request, context):
        return events_pb2.UnaryResponse(
            id=request.id, result=request.id * 31 + request.n
        )

    async def Upload(self, request_iterator, context):
        count = 0
        total = 0
        async for chunk in request_iterator:
            count += 1
            total += chunk.n
        return events_pb2.UploadSummary(count=count, sum=total)

    async def Subscribe(self, request, context):
        # grpc.aio cancels this coroutine on client disconnect
        # (CancelledError at the sleep/yield point).
        tick = 0
        while True:
            yield events_pb2.TickEvent(tick=tick)
            tick += 1
            await asyncio.sleep(0.25)


_SERVER = None


async def _start():
    global _SERVER
    server = aio.server(options=(("grpc.so_reuseport", 1),))
    events_pb2_grpc.add_EventStreamServicer_to_server(EventStreamServicer(), server)
    server.add_insecure_port("[::]:8001")
    await server.start()
    _SERVER = server
    return server


async def _stop(_app):
    if _SERVER is not None:
        await _SERVER.stop(0)


def start_grpc_server(app):
    # grpc.aio needs a running loop: start from the aiohttp app's loop.
    async def _on_startup(_app):
        await _start()

    app.on_startup.append(_on_startup)
    app.on_cleanup.append(_stop)
