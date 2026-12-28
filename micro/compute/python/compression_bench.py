import brotli
import gzip

GZIP_BYTES = 65536
GZIP_ITERS = 200
BROTLI_ITERS = 200
GZIP_PATTERN = b"the quick brown fox jumps over the lazy dog 0123456789\n"


def gzip_bench(inp):
    acc = 0
    size = 0
    out = b""
    for _ in range(GZIP_ITERS):
        comp = gzip.compress(inp, compresslevel=6)
        out = gzip.decompress(comp)
        acc += len(out)
        size = len(comp)
    return acc, size, out


def brotli_bench(inp):
    acc = 0
    size = 0
    out = b""
    for _ in range(BROTLI_ITERS):
        comp = brotli.compress(inp, mode=brotli.MODE_GENERIC, quality=4, lgwin=22)
        out = brotli.decompress(comp)
        acc += len(out)
        size = len(comp)
    return acc, size, out
