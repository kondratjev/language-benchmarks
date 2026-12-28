import time

import jwt

from web_util import json_resp

JWT_SECRET = "realworld-secret-2026-32-bytes-key"


def verify_jwt(auth: str | None) -> str | None:
    if not auth or not auth.startswith("Bearer "):
        return None
    try:
        claims = jwt.decode(
            auth[7:],
            JWT_SECRET,
            algorithms=["HS256"],
            options={"require": ["exp", "sub"]},
        )
    except Exception:
        return None
    sub = claims.get("sub")
    if not isinstance(sub, str) or not sub:
        return None
    return sub


async def auth_token(_request):
    try:
        token = jwt.encode(
            {
                "sub": "bench",
                "exp": 4102444800,
                "iat": int(time.time()),
            },
            JWT_SECRET,
            algorithm="HS256",
        )
    except Exception:
        return json_resp({"error": "jwt error"}, 500)
    return json_resp({"token": token})


async def auth(request):
    sub = verify_jwt(request.headers.get("Authorization"))
    if not sub:
        return json_resp({"error": "unauthorized"}, 401)
    return json_resp({"ok": True, "sub": sub})
