import asyncio

from web_util import json_resp


async def load_link(pool, redis, code: str):
    try:
        row = await pool.fetchrow("SELECT url FROM links WHERE code = $1", code)
    except Exception:
        return "db_error", None
    try:
        await redis.incr("cache:stats:db_queries")
    except Exception:
        pass
    if row is None:
        return "not_found", None
    url = row["url"]
    try:
        await redis.set(f"cache:link:{code}", url, px=100)
    except Exception:
        return "cache_error", None
    return "ok", url


async def get_cache(request, *, pool, redis, inflight):
    code = request.match_info["code"]
    key = f"cache:link:{code}"
    try:
        url = await redis.get(key)
    except Exception:
        return json_resp({"error": "cache error"}, 500)
    if url is not None:
        return json_resp({"code": code, "url": url})
    task = inflight.get(code)
    if task is None:
        task = asyncio.ensure_future(load_link(pool, redis, code))
        inflight[code] = task
        task.add_done_callback(
            lambda t, c=code: inflight.pop(c, None) if inflight.get(c) is t else None
        )
    status, value = await task
    if status == "ok":
        return json_resp({"code": code, "url": value})
    if status == "not_found":
        return json_resp({"error": "not found"}, 404)
    if status == "cache_error":
        return json_resp({"error": "cache error"}, 500)
    return json_resp({"error": "db error"}, 500)


async def cache_stats(_request, *, redis):
    try:
        val = await redis.get("cache:stats:db_queries")
    except Exception:
        return json_resp({"error": "cache error"}, 500)
    return json_resp({"db_queries": int(val or 0)})
