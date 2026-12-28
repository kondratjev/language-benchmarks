import asyncio
import json
import os
from datetime import timezone

from aiohttp import web

from web_util import json_resp


async def get_link(request, *, pool):
    code = request.match_info["code"]
    try:
        row = await pool.fetchrow("SELECT code, url FROM links WHERE code = $1", code)
    except Exception:
        return json_resp({"error": "db error"}, 500)
    if row is None:
        return json_resp({"error": "not found"}, 404)
    return json_resp({"code": row["code"], "url": row["url"]})


async def queries(request, *, pool):
    try:
        count = int(request.query.get("count", "20"))
    except ValueError:
        count = 20
    count = min(100, max(1, count))
    codes = [f"code-{i:04d}" for i in range(1, count + 1)]
    try:
        # asyncpg does not pipeline on a single connection: fan out across the pool.
        rows = await asyncio.gather(
            *(pool.fetchval("SELECT url FROM links WHERE code = $1", c) for c in codes)
        )
    except Exception:
        return json_resp({"error": "db error"}, 500)
    if any(r is None for r in rows):
        return json_resp({"error": "not found"}, 404)
    return json_resp({"count": count, "sum": sum(len(r) for r in rows)})


async def transfer(request, *, pool):
    try:
        body = await request.json()
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    if not isinstance(body, dict):
        return json_resp({"error": "bad request"}, 400)
    src = body.get("from")
    dst = body.get("to")
    amount = body.get("amount")
    if (
        type(src) is not int
        or type(dst) is not int
        or type(amount) is not int
        or src < 1
        or src > 10
        or dst < 1
        or dst > 10
        or src == dst
        or amount <= 0
    ):
        return json_resp({"error": "bad request"}, 400)
    try:
        async with pool.acquire() as conn:
            try:
                async with conn.transaction():
                    a, b = (src, dst) if src < dst else (dst, src)
                    ra = await conn.fetchval(
                        "SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", a
                    )
                    rb = await conn.fetchval(
                        "SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", b
                    )
                    bal_from = ra if src == a else rb
                    if bal_from < amount:
                        raise ValueError("insufficient")
                    await conn.execute(
                        "UPDATE accounts SET balance = balance - $1 WHERE id = $2",
                        amount,
                        src,
                    )
                    await conn.execute(
                        "UPDATE accounts SET balance = balance + $1 WHERE id = $2",
                        amount,
                        dst,
                    )
            except ValueError:
                return json_resp({"error": "insufficient"}, 400)
    except Exception:
        return json_resp({"error": "db error"}, 500)
    return json_resp({"ok": True})


async def create_link(request, *, pool, counters):
    try:
        body = json.loads(await request.read())
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    url = body.get("url") if isinstance(body, dict) else None
    if not isinstance(url, str) or not url:
        return json_resp({"error": "bad request"}, 400)
    try:
        counters["link"] += 1
        code = f"gen-{os.getpid()}-{counters['link']}"
        await pool.execute("INSERT INTO links(code, url) VALUES ($1, $2)", code, url)
    except Exception:
        return json_resp({"error": "db error"}, 500)
    return json_resp({"ok": True})


async def top_links(_request, *, pool):
    try:
        rows = await pool.fetch(
            "SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l "
            "JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100"
        )
    except Exception:
        return json_resp({"error": "db error"}, 500)
    return json_resp(
        [
            {
                "id": r["id"],
                "code": r["code"],
                "url": r["url"],
                "clicks": r["clicks"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ]
    )


async def pg_types(_request, *, pool):
    try:
        rows = await pool.fetch(
            "SELECT i::smallint AS i2, i::integer AS i4, (1234567890123)::bigint + i AS i8, "
            "(12345.670)::numeric(14,3) AS num, 1.5::real AS f4, -0.125::double precision AS f8, "
            "true AS b, 'txt-' || i::text AS txt, ('vc-' || i::text)::varchar(20) AS vc, "
            "'ab'::char(8) AS bp, 'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid AS uu, "
            "date '2024-02-29' AS d, timestamp '2024-02-29 12:34:56.789' AS ts, "
            "timestamptz '2024-02-29 12:34:56.789+00' AS tstz, "
            '\'{"k":1,"arr":[1,2],"s":"é"}\'::jsonb AS js, '
            "ARRAY[1,-2,i]::integer[] AS ia, ARRAY['a','b,c','d\"e']::text[] AS ta, "
            "'\\xdeadbeef'::bytea AS by "
            "FROM generate_series(1, $1) AS i",
            50,
        )
    except Exception:
        return json_resp({"error": "db error"}, 500)
    parts = []
    for r in rows:
        js_raw = r["js"]
        js_obj = json.loads(js_raw) if isinstance(js_raw, str) else js_raw
        js_compact = json.dumps(js_obj, separators=(",", ":"), ensure_ascii=False)
        ts = r["ts"]
        tstz = r["tstz"].astimezone(timezone.utc)
        by_hex = bytes(r["by"]).hex()
        parts.append(
            f'{{"i2":{r["i2"]},"i4":{r["i4"]},"i8":{r["i8"]},"num":{r["num"]},'
            f'"f4":{json.dumps(r["f4"])},"f8":{json.dumps(r["f8"])},'
            f'"b":{json.dumps(r["b"])},"txt":{json.dumps(r["txt"], ensure_ascii=False)},'
            f'"vc":{json.dumps(r["vc"], ensure_ascii=False)},"bp":{json.dumps(r["bp"].ljust(8), ensure_ascii=False)},'
            f'"uu":{json.dumps(str(r["uu"]), ensure_ascii=False)},"d":{json.dumps(r["d"].isoformat())},'
            f'"ts":{json.dumps(ts.strftime("%Y-%m-%dT%H:%M:%S.") + f"{ts.microsecond // 1000:03d}")},'
            f'"tstz":{json.dumps(tstz.strftime("%Y-%m-%dT%H:%M:%S.") + f"{tstz.microsecond // 1000:03d}Z")},'
            f'"js":{js_compact},"ia":{json.dumps(r["ia"], separators=(",", ":"))},'
            f'"ta":{json.dumps(r["ta"], separators=(",", ":"), ensure_ascii=False)},'
            f'"by":{json.dumps("\\x" + by_hex)}}}'
        )
    body = ("[" + ",".join(parts) + "]\n").encode()
    return web.Response(body=body, content_type="application/json")


async def range_scan(request, *, pool):
    try:
        start = int(request.query.get("start", "1"))
    except ValueError:
        start = 1
    try:
        length = int(request.query.get("len", "20"))
    except ValueError:
        length = 20
    start = max(1, start)
    length = min(100, max(1, length))
    try:
        rows = await pool.fetch(
            "SELECT id, code, url FROM links WHERE id >= $1 ORDER BY id LIMIT $2",
            start,
            length,
        )
    except Exception:
        return json_resp({"error": "db error"}, 500)
    body = (
        "["
        + ",".join(
            f'{{"id":{r["id"]},"code":{json.dumps(r["code"], ensure_ascii=False)},"url":{json.dumps(r["url"], ensure_ascii=False)}}}'
            for r in rows
        )
        + "]\n"
    ).encode()
    return web.Response(body=body, content_type="application/json")


async def batch_write(request, *, pool):
    try:
        body = await request.json()
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    count = body.get("count") if isinstance(body, dict) else None
    if (
        not isinstance(count, int)
        or isinstance(count, bool)
        or count < 1
        or count > 100
    ):
        return json_resp({"error": "bad request"}, 400)
    values = []
    params = []
    for i in range(count):
        values.append(f"(${len(params) + 1},${len(params) + 2})")
        params.extend((i, f"batch-{i}-{'x' * 32}"))
    sql = "INSERT INTO batch_items(n, payload) VALUES " + ",".join(values)
    try:
        async with pool.acquire() as conn:
            await conn.execute(sql, *params)
    except Exception:
        return json_resp({"error": "db error"}, 500)
    return json_resp({"ok": True, "rows": count})
