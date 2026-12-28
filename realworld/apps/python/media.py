import asyncio
import os

import boto3
from aiohttp import web
from botocore.config import Config

from web_util import json_resp

S3_ENDPOINT = os.environ.get("S3_ENDPOINT", "http://bench-s3:9000")
S3_BUCKET = os.environ.get("S3_BUCKET", "bench")
S3_ACCESS_KEY = os.environ.get("S3_ACCESS_KEY", "minioadmin")
S3_SECRET_KEY = os.environ.get("S3_SECRET_KEY", "minioadmin")
S3_REGION = os.environ.get("S3_REGION", "us-east-1")
STREAM_CHUNK = 64 * 1024
STREAM_PARTS = 16
UPLOAD_SLOTS = 64
UPLOAD_DIR = "/tmp/upload"

s3 = boto3.client(
    "s3",
    endpoint_url=S3_ENDPOINT,
    aws_access_key_id=S3_ACCESS_KEY,
    aws_secret_access_key=S3_SECRET_KEY,
    region_name=S3_REGION,
    config=Config(
        s3={"addressing_style": "path"},
        signature_version="s3v4",
        request_checksum_calculation="when_required",
        response_checksum_validation="when_required",
    ),
)


async def s3_put(key: str, body: bytes) -> None:
    await asyncio.to_thread(s3.put_object, Bucket=S3_BUCKET, Key=key, Body=body)


def _s3_get_sync(key: str) -> bytes:
    return s3.get_object(Bucket=S3_BUCKET, Key=key)["Body"].read()


async def upload(request, *, upload_files, counters):
    try:
        reader = await request.multipart()
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    slot = counters["upload"] % UPLOAD_SLOTS
    counters["upload"] += 1
    files = 0
    total = 0
    index = 0
    while True:
        part = await reader.next()
        if part is None:
            break
        if part.filename:
            data = await part.read()
            if index < 2:
                fh = upload_files[slot][index]
                fh.seek(0)
                fh.write(data)
            index += 1
            files += 1
            total += len(data)
        else:
            await part.read()
    if files == 0:
        return json_resp({"error": "bad request"}, 400)
    return json_resp({"ok": True, "files": files, "bytes": total})


async def media(request, *, pool, counters):
    try:
        body = await request.content.read(4 << 20)
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    counters["media"] += 1
    key = f"media-{os.getpid()}-{counters['media']}.bin"
    try:
        await s3_put(key, body)
    except Exception:
        return json_resp({"error": "s3 error"}, 500)
    try:
        await pool.execute(
            "INSERT INTO media(object_key, bytes) VALUES ($1, $2)", key, len(body)
        )
    except Exception:
        return json_resp({"error": "db error"}, 500)
    return json_resp({"ok": True, "bytes": len(body)})


async def media_read(_request):
    try:
        body = await asyncio.to_thread(_s3_get_sync, "media-fixture.bin")
    except Exception:
        return json_resp({"error": "s3 error"}, 500)
    return web.Response(body=body, content_type="application/octet-stream")


async def stream(request, *, chunk):
    resp = web.StreamResponse(
        status=200,
        headers={
            "content-type": "application/octet-stream",
            "content-length": str(STREAM_CHUNK * STREAM_PARTS),
        },
    )
    await resp.prepare(request)
    for _ in range(STREAM_PARTS):
        await resp.write(chunk)
    await resp.write_eof()
    return resp


async def events(_request):
    resp = web.StreamResponse(
        status=200,
        headers={
            "content-type": "text/event-stream",
            "cache-control": "no-cache",
        },
    )
    await resp.prepare(_request)
    tick = 0
    try:
        while True:
            await resp.write(f'data: {{"tick":{tick}}}\n\n'.encode())
            tick += 1
            await asyncio.sleep(0.25)
    except (ConnectionResetError, BrokenPipeError, asyncio.CancelledError):
        pass
    return resp


async def websocket(request):
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    tick = 0
    try:
        while True:
            await ws.send_str(f'{{"tick":{tick}}}')
            tick += 1
            await asyncio.sleep(0.25)
    except (ConnectionResetError, BrokenPipeError, asyncio.CancelledError):
        pass
    return ws


async def deliver_broadcast(peers, payload):
    for peer in list(peers):
        try:
            await peer.send_str(payload)
        except Exception:
            peers.discard(peer)


async def ws_broadcast(request, *, redis):
    peers = request.app["ws_broadcast_peers"]
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    peers.add(ws)
    try:
        async for msg in ws:
            if msg.type == web.WSMsgType.TEXT:
                try:
                    # Fan out via Redis so peers in the other reuse_port
                    # process also receive; each process's subscriber
                    # delivers to its local registry (incl. the sender).
                    await redis.publish("ws-broadcast", msg.data)
                except Exception:
                    await deliver_broadcast(peers, msg.data)
    except (ConnectionResetError, BrokenPipeError, asyncio.CancelledError):
        pass
    finally:
        peers.discard(ws)
        await ws.close()
    return ws
