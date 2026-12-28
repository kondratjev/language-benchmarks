import asyncio
import csv
import gzip
import hashlib
import html
import io
import json
import os

from aiohttp import web

from web_util import json_resp

SLOW_BASE = os.environ.get("SLOW_BASE", "http://bench-slow:9000")


def _nested_node(depth, acc):
    v = depth * 1000 + acc
    if depth == 6:
        return {"v": v}
    return {"v": v, "c": [_nested_node(depth + 1, acc * 4 + i) for i in range(4)]}


async def nested(_request):
    return json_resp(_nested_node(0, 0))


def _csv_field(s):
    if any(c in s for c in (",", '"', "\r", "\n")):
        return '"' + s.replace('"', '""') + '"'
    return s


def csv_export_body():
    parts = ["id,name,quote,note\r\n"]
    for i in range(1, 10001):
        name = f"user-{i}"
        if i % 997 == 0:
            quote = 'he said "hi, there"'
        elif i % 991 == 0:
            quote = "line1\nline2"
        else:
            quote = f"quote-{i}"
        note = "multi,part" if i % 991 == 0 else f"note-{i}"
        parts.append(
            ",".join([str(i), _csv_field(name), _csv_field(quote), _csv_field(note)])
            + "\r\n"
        )
    return "".join(parts).encode()


async def csv_export(_request):
    return web.Response(
        body=csv_export_body(), content_type="text/csv", charset="utf-8"
    )


async def csv_import(request, *, pool):
    try:
        reader = await request.multipart()
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    data = None
    while True:
        part = await reader.next()
        if part is None:
            break
        if part.name == "file":
            data = await part.read()
        else:
            await part.read()
    if data is None:
        return json_resp({"error": "bad request"}, 400)
    try:
        text = data.decode("utf-8")
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    rows = []
    checksum = 0
    try:
        rdr = csv.reader(io.StringIO(text, newline=""))
        header = next(rdr, None)
        if header != ["id", "name", "quote", "note"]:
            return json_resp({"error": "bad request"}, 400)
        for row in rdr:
            if len(row) != 4:
                return json_resp({"error": "bad request"}, 400)
            s = row[0].strip()
            digits = s.removeprefix("-")
            if not digits.isdigit() or not digits.isascii():
                return json_resp({"error": "bad request"}, 400)
            rid = int(s)
            checksum += rid
            rows.append((rid, row[1], row[2], row[3]))
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    try:
        if rows:
            await pool.executemany(
                "INSERT INTO csv_items(id,name,quote,note) VALUES ($1,$2,$3,$4) "
                "ON CONFLICT (id) DO NOTHING",
                rows,
            )
    except Exception:
        return json_resp({"error": "db error"}, 500)
    return json_resp({"rows": len(rows), "checksum": checksum})


async def fortunes(_request, *, pool):
    try:
        rows = await pool.fetch("SELECT id, message FROM fortunes")
    except Exception:
        return json_resp({"error": "db error"}, 500)
    items = [(r["id"], r["message"]) for r in rows]
    items.append((0, "Additional fortune added at request time."))
    items.sort(key=lambda x: x[1])
    rows_html = "".join(
        f"<tr><td>{fid}</td><td>{html.escape(msg)}</td></tr>" for fid, msg in items
    )
    body = (
        "<!DOCTYPE html><html><head><title>Fortunes</title></head><body>"
        "<table><tr><th>id</th><th>message</th></tr>"
        + rows_html
        + "</table></body></html>"
    )
    return web.Response(body=body.encode(), content_type="text/html", charset="utf-8")


async def delay(request):
    try:
        ms = int(request.query.get("ms", "10"))
    except ValueError:
        ms = 10
    ms = max(0, min(1000, ms))
    await asyncio.sleep(ms / 1000)
    return json_resp({"ms": ms})


async def large_json(request):
    items = [
        {
            "id": i,
            "name": f"user-{i}",
            "email": f"user-{i}@example.com",
            "active": i % 2 == 0,
            "score": (i * 37) % 1000,
        }
        for i in range(2000)
    ]
    if "gzip" in request.headers.get("Accept-Encoding", ""):
        body = json.dumps(items, separators=(",", ":")).encode()
        return web.Response(
            body=gzip.compress(body, compresslevel=6, mtime=0),
            headers={"Content-Encoding": "gzip", "Content-Type": "application/json"},
        )
    return json_resp(items)


async def parse(request):
    try:
        items = json.loads(await request.read())
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    if not isinstance(items, list):
        return json_resp({"error": "bad request"}, 400)
    total = 0
    for item in items:
        total += item["value"]
    return json_resp({"count": len(items), "sum": total})


async def hash_body(request):
    body = await request.read()
    hex_digest = hashlib.sha256(body).hexdigest()
    payload = f'{{"sha256":"{hex_digest}","bytes":{len(body)}}}'
    return web.Response(body=payload.encode(), content_type="application/json")


async def aggregate(_request, *, session, slow_base):
    async def fetch_slow(name):
        async with session.get(f"{slow_base}/{name}") as resp:
            return await resp.json()

    try:
        responses = await asyncio.gather(*(fetch_slow(n) for n in ("a", "b", "c")))
        total = sum(r["value"] for r in responses)
    except Exception:
        return json_resp({"error": "upstream error"}, 502)
    return json_resp({"ok": True, "sum": total})
