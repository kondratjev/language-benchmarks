import json


def json_resp(obj, status: int = 200):
    from aiohttp import web

    body = json.dumps(obj, separators=(",", ":")).encode()
    return web.Response(body=body, status=status, content_type="application/json")
