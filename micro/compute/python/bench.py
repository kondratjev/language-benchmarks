import asyncio
import hashlib
import json
import os
import sys
import time

_ONLY = {b for b in os.environ.get("MICRO_ONLY", "").split(",") if b}


def want(name):
    return not _ONLY or name in _ONLY


def report(name, start, checksum, size=None):
    ms = (time.perf_counter() - start) * 1000.0
    report_ms(name, ms, checksum, size)


def report_ms(name, ms, checksum, size=None):
    row = {"bench": name, "ms": round(ms, 3), "checksum": str(checksum)}
    if size is not None:
        row["size"] = size
    print(json.dumps(row), flush=True)


if __name__ == "__main__":
    sys.modules["bench"] = sys.modules[__name__]

import math_bench as bench_math
import compression_bench as compression
import crypto
import runtime
import text


async def main():
    if want("fib"):
        t = time.perf_counter()
        r = bench_math.fib(bench_math.FIB_N)
        report("fib", t, r)

    if want("sieve"):
        t = time.perf_counter()
        r = bench_math.sieve(bench_math.SIEVE_N)
        report("sieve", t, r)

    if want("hash") or want("sha256"):
        base = bytes((i * 31 + 7) & 0xFF for i in range(256))
        buf = base * (crypto.HASH_BYTES // 256)
    if want("hash"):
        t = time.perf_counter()
        r = crypto.fnv1a(buf, crypto.HASH_PASSES)
        report("hash", t, r)

    if want("sha256"):
        t = time.perf_counter()
        r = hashlib.sha256(buf).hexdigest()
        report("sha256", t, r)

    if want("gzip"):
        gz_inp = (
            compression.GZIP_PATTERN
            * (compression.GZIP_BYTES // len(compression.GZIP_PATTERN) + 1)
        )[: compression.GZIP_BYTES]
        t = time.perf_counter()
        r, size, out = compression.gzip_bench(gz_inp)
        ms = (time.perf_counter() - t) * 1000.0
        report_ms("gzip", ms, f"{crypto.fnv1a(out, 1)}:{r}", size)

    if want("brotli"):
        br_inp = (
            compression.GZIP_PATTERN
            * (compression.GZIP_BYTES // len(compression.GZIP_PATTERN) + 1)
        )[: compression.GZIP_BYTES]
        t = time.perf_counter()
        r, size, out = compression.brotli_bench(br_inp)
        ms = (time.perf_counter() - t) * 1000.0
        report_ms("brotli", ms, f"{crypto.fnv1a(out, 1)}:{r}", size)

    if want("regex"):
        t = time.perf_counter()
        r = text.regex_bench()
        report("regex", t, r)

    if want("sort"):
        t = time.perf_counter()
        r = runtime.sort_bench()
        report("sort", t, r)

    if want("alloc"):
        t = time.perf_counter()
        r = runtime.alloc_bench()
        report("alloc", t, r)

    if want("json"):
        t = time.perf_counter()
        r = text.json_bench()
        report("json", t, r)

    if want("msgpack"):
        t = time.perf_counter()
        r = text.msgpack_bench()
        report("msgpack", t, r)

    if want("datetime"):
        t = time.perf_counter()
        r = text.datetime_bench()
        report("datetime", t, r)

    if want("bigint"):
        t = time.perf_counter()
        r = bench_math.bigint_bench()
        report("bigint", t, r)

    if want("jsonschema"):
        t = time.perf_counter()
        r = text.jsonschema_bench()
        report("jsonschema", t, r)

    if want("dot"):
        bench_math.dot_bench()
    if want("lru"):
        bench_math.lru_bench()
    if want("ed25519"):
        crypto.ed25519_bench()
    if want("base64"):
        text.base64_bench()
    if want("html"):
        text.html_bench()
    if want("hmac"):
        crypto.hmac_bench()
    if want("matmul"):
        bench_math.matmul_bench()
    if want("aesgcm"):
        crypto.aes_bench()
    if want("url"):
        text.url_bench()
    if want("ndjson"):
        text.ndjson_bench(sys.argv[1] if len(sys.argv) > 1 else "data/events.ndjson")
    if want("spawn"):
        await runtime.spawn_bench()


if __name__ == "__main__":
    asyncio.run(main())
