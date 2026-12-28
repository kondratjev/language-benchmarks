import asyncio
import json

import bcrypt
from argon2 import PasswordHasher

from web_util import json_resp


def bcrypt_roundtrip(password: str) -> bool:
    hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=10))
    return bcrypt.checkpw(password.encode(), hashed)


ARGON2_HASHER = PasswordHasher(
    time_cost=2, memory_cost=16384, parallelism=1, hash_len=32, salt_len=16
)


def argon2_roundtrip(password: str) -> bool:
    hashed = ARGON2_HASHER.hash(password)
    return ARGON2_HASHER.verify(hashed, password)


argon2_sem = asyncio.Semaphore(4)


async def password(request):
    try:
        body = json.loads(await request.read())
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    pw = body.get("password") if isinstance(body, dict) else None
    if not isinstance(pw, str) or not pw:
        return json_resp({"error": "bad request"}, 400)
    try:
        ok = await asyncio.to_thread(bcrypt_roundtrip, pw)
    except Exception:
        return json_resp({"error": "server error"}, 500)
    return json_resp({"ok": True if ok else False})


async def argon2_hash(request):
    try:
        body = json.loads(await request.read())
    except Exception:
        return json_resp({"error": "bad request"}, 400)
    pw = body.get("password") if isinstance(body, dict) else None
    if not isinstance(pw, str) or not pw:
        return json_resp({"error": "bad request"}, 400)
    try:
        async with argon2_sem:
            ok = await asyncio.to_thread(argon2_roundtrip, pw)
    except Exception:
        return json_resp({"error": "server error"}, 500)
    return json_resp({"ok": True if ok else False})
