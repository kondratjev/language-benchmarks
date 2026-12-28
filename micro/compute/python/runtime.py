import asyncio
import time

from bench import report

SORT_N = 2_000_000
ALLOC_N = 500_000
SPAWN_N = 100_000


def sort_bench():
    arr = []
    x = 2463534242
    append = arr.append
    for _ in range(SORT_N):
        x ^= (x << 13) & 0xFFFFFFFF
        x ^= x >> 17
        x ^= (x << 5) & 0xFFFFFFFF
        x &= 0xFFFFFFFF
        append(x)
    arr.sort()
    return sum(arr)


def alloc_bench():
    # 10 reps: rebuild fresh records each rep; return single-build total.
    total = 0
    for _rep in range(10):
        recs = [(i, (i * 17) % 1000) for i in range(ALLOC_N)]
        total = 0
        for i, v in recs:
            if i % 2 == 0:
                total += v
    return total


async def spawn_bench():
    async def task(i):
        await asyncio.sleep(0)
        return (i * 31 + 7) % 1000

    start = time.perf_counter()
    results = await asyncio.gather(*(task(i) for i in range(SPAWN_N)))
    report("spawn", start, sum(results))
