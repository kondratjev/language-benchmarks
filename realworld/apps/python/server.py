import asyncio
import os
from functools import partial

import asyncpg
import redis.asyncio as aioredis
from aiohttp import ClientSession, ClientTimeout, TCPConnector, web

import auth as auth_mod
import cache
import compute
import db
import kdf
import media
import qr as qr_mod
from events_server import start_grpc_server
from graphql_app import make_graphql_view


async def health(_request):
    return web.Response(body=b'{"ok":true}', content_type="application/json")


async def static_bin(_request):
    return web.FileResponse(
        "/tmp/static.bin", headers={"Content-Type": "application/octet-stream"}
    )


async def create_app() -> web.Application:
    dsn = os.environ.get("DATABASE_URL", "postgres://bench:bench@bench-pg:5432/bench")
    pool = None
    for _ in range(60):
        try:
            pool = await asyncpg.create_pool(dsn, min_size=2, max_size=10)
            break
        except Exception:
            await asyncio.sleep(0.25)
    if pool is None:
        raise RuntimeError("database unavailable")
    session = ClientSession(
        timeout=ClientTimeout(total=10),
        connector=TCPConnector(limit=0, limit_per_host=0, ttl_dns_cache=300),
    )
    os.makedirs(media.UPLOAD_DIR, exist_ok=True)
    upload_files = [
        [
            open(f"{media.UPLOAD_DIR}/{slot}-file{k}.bin", "wb", buffering=0)
            for k in (1, 2)
        ]
        for slot in range(media.UPLOAD_SLOTS)
    ]
    chunk = bytes((i * 31 + 7) & 0xFF for i in range(media.STREAM_CHUNK))
    with open("/tmp/static.bin", "wb") as f:
        f.write(bytes((i * 31 + 7) & 0xFF for i in range(256 * 1024)))
    counters = {"link": 0, "upload": 0, "media": 0}
    redis_url = os.environ.get("REDIS_URL", "redis://bench-redis:6379")
    redis = aioredis.from_url(redis_url, decode_responses=True)
    # Dedicated client: broadcast publishers are per-connection (200
    # concurrent), above the default pool size of 50.
    bcast_redis = aioredis.from_url(
        redis_url, decode_responses=True, max_connections=4096
    )
    inflight: dict[str, asyncio.Task] = {}
    bcast_peers: set = set()
    bcast_task: asyncio.Task | None = None

    async def bcast_listener():
        pubsub = bcast_redis.pubsub()
        try:
            await pubsub.subscribe("ws-broadcast")
            async for msg in pubsub.listen():
                if msg["type"] == "message":
                    await media.deliver_broadcast(bcast_peers, msg["data"])
        except asyncio.CancelledError:
            raise
        except Exception as e:
            print(f"bcast listener dead pid={os.getpid()}: {e!r}", flush=True)
        finally:
            await pubsub.aclose()

    async def on_cleanup(_app):
        if bcast_task is not None:
            bcast_task.cancel()
        await bcast_redis.aclose()
        await redis.aclose()

    app = web.Application()
    app["ws_broadcast_peers"] = bcast_peers
    bcast_task = asyncio.create_task(bcast_listener())
    app.router.add_get("/health", health)
    app.router.add_get("/static.bin", static_bin)
    app.router.add_route("*", "/graphql", make_graphql_view(pool))
    app.router.add_get("/links/{code}", partial(db.get_link, pool=pool))
    app.router.add_get("/queries", partial(db.queries, pool=pool))
    app.router.add_get("/top-links", partial(db.top_links, pool=pool))
    app.router.add_get("/pg-types", partial(db.pg_types, pool=pool))
    app.router.add_get("/range", partial(db.range_scan, pool=pool))
    app.router.add_post("/batch-write", partial(db.batch_write, pool=pool))
    app.router.add_post("/transfer", partial(db.transfer, pool=pool))
    app.router.add_post("/links", partial(db.create_link, pool=pool, counters=counters))
    app.router.add_get("/auth", auth_mod.auth)
    app.router.add_get("/auth/token", auth_mod.auth_token)
    app.router.add_post(
        "/upload", partial(media.upload, upload_files=upload_files, counters=counters)
    )
    app.router.add_post("/media", partial(media.media, pool=pool, counters=counters))
    app.router.add_get("/media/read", media.media_read)
    app.router.add_get("/stream", partial(media.stream, chunk=chunk))
    app.router.add_get("/events", media.events)
    app.router.add_get("/ws", media.websocket)
    app.router.add_get("/ws-broadcast", partial(media.ws_broadcast, redis=bcast_redis))
    app.router.add_post("/parse", compute.parse)
    app.router.add_post("/hash", compute.hash_body)
    app.router.add_get("/large-json", compute.large_json)
    app.router.add_get("/nested", compute.nested)
    app.router.add_post("/csv-import", partial(compute.csv_import, pool=pool))
    app.router.add_get("/csv-export", compute.csv_export)
    app.router.add_get("/fortunes", partial(compute.fortunes, pool=pool))
    app.router.add_get("/delay", compute.delay)
    app.router.add_get(
        "/aggregate",
        partial(compute.aggregate, session=session, slow_base=compute.SLOW_BASE),
    )
    app.router.add_get("/cache/stats", partial(cache.cache_stats, redis=redis))
    app.router.add_get(
        "/cache/{code}",
        partial(cache.get_cache, pool=pool, redis=redis, inflight=inflight),
    )
    app.router.add_get("/qr", qr_mod.qr)
    app.router.add_post("/password", kdf.password)
    app.router.add_post("/argon2", kdf.argon2_hash)
    app.on_cleanup.append(on_cleanup)
    start_grpc_server(app)
    return app


if __name__ == "__main__":
    web.run_app(
        create_app(), host="0.0.0.0", port=8000, access_log=None, reuse_port=True
    )
