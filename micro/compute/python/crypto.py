import hashlib
import hmac
import time

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from bench import report

HASH_BYTES = 64 * 1024 * 1024
HASH_PASSES = 4
ED_ITERS = 10_000


def fnv1a(buf, passes):
    h = 2166136261
    for _ in range(passes):
        for b in buf:
            h ^= b
            h = (h * 16777619) & 0xFFFFFFFF
    return h


def ed25519_bench():
    seed = bytes(range(32))
    msg = bytes((i * 7 + 3) & 0xFF for i in range(64))
    sk = Ed25519PrivateKey.from_private_bytes(seed)
    pk = sk.public_key()
    start = time.perf_counter()
    sig = b""
    for _ in range(ED_ITERS):
        sig = sk.sign(msg)
        pk.verify(sig, msg)
    report("ed25519", start, int.from_bytes(sig[:4], "big"))


def hmac_bench():
    key = bytes((i * 7 + 3) & 0xFF for i in range(32))
    msg = bytes((i * 31 + 7) & 0xFF for i in range(4096))
    digest = b""
    start = time.perf_counter()
    for _ in range(20000):
        digest = hmac.new(key, msg, hashlib.sha256).digest()
    report("hmac", start, digest.hex())


def aes_bench():
    key = bytes((i * 7 + 3) & 0xFF for i in range(32))
    nonce = bytes((i * 3 + 11) & 0xFF for i in range(8))
    msg = bytes((i * 31 + 7) & 0xFF for i in range(4096))
    aad = b"bench-aad-000001"
    aes = AESGCM(key)
    tag = b""
    start = time.perf_counter()
    for it in range(20000):
        nonce = nonce[:8] + it.to_bytes(4, "big")
        ct = aes.encrypt(nonce, msg, aad)
        pt = aes.decrypt(nonce, ct, aad)
        if len(pt) != len(msg) or pt[0] != msg[0] or pt[-1] != msg[-1]:
            raise RuntimeError("aes failed")
        tag = ct[-16:]
    report("aesgcm", start, tag.hex())
