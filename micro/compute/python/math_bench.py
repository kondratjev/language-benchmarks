import time
from array import array
from collections import OrderedDict

FIB_N = 38
SIEVE_N = 50_000_000
DOT_N = 4_000_000
LRU_CAP = 4096
LRU_OPS = 500_000
LRU_KEYS = 100_000


def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)


def sieve(n):
    comp = bytearray(n)
    count = 0
    for i in range(2, n):
        if comp[i] == 0:
            count += 1
            if i * i < n:
                comp[i * i : n : i] = b"\x01" * (((n - 1 - i * i) // i) + 1)
    return count


def dot_bench():
    from bench import report

    a = array("d", ((i % 1024) * 0.5 for i in range(DOT_N)))
    b = array("d", (((i * 31 + 7) % 1024) * 0.25 for i in range(DOT_N)))
    start = time.perf_counter()
    # 5 reps of timed sum; checksum from a single dot product.
    total = 0.0
    for _rep in range(5):
        total = 0.0
        for i in range(DOT_N):
            total += a[i] * b[i]
    report("dot", start, int(round(total * 8)))


def lru_bench():
    from bench import report

    cache = OrderedDict()
    acc = 0
    x = 2463534242
    start = time.perf_counter()
    for op in range(LRU_OPS):
        x ^= (x << 13) & 0xFFFFFFFF
        x ^= x >> 17
        x ^= (x << 5) & 0xFFFFFFFF
        x &= 0xFFFFFFFF
        key = x % LRU_KEYS
        if key in cache:
            v = cache[key]
            acc += v
            cache.move_to_end(key)
        else:
            val = (op * 31 + 7) % 1000
            cache[key] = val
            if len(cache) > LRU_CAP:
                _, ev = cache.popitem(last=False)
                acc += ev
    report("lru", start, acc)


def bigint_bench():
    acc = 1
    for i in range(2, 2001):
        acc *= i
    return acc % 1000000007


def matmul_bench():
    from bench import report

    n = 120
    a = [[((i * 31 + j * 17) % 1000) / 1000.0 for j in range(n)] for i in range(n)]
    b = [[((i * 13 + j * 29) % 1000) / 1000.0 for j in range(n)] for i in range(n)]
    c = [[0.0] * n for _ in range(n)]
    total = 0.0
    start = time.perf_counter()
    for _ in range(3):
        total = 0.0
        for i in range(n):
            ai = a[i]
            ci = c[i]
            for j in range(n):
                s = 0.0
                for k in range(n):
                    s += ai[k] * b[k][j]
                ci[j] = s
                total += s
    report("matmul", start, round(total * 1000))
