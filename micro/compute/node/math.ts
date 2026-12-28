const FIB_N = 38;
const SIEVE_N = 50_000_000;
const DOT_N = 4_000_000;
const LRU_CAP = 4096;
const LRU_OPS = 500_000;
const LRU_KEYS = 100_000;
const MM_N = 120;
const MM_ITERS = 3;

export { FIB_N, SIEVE_N };

export function fib(n: number): number {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}

export function sieve(n: number): number {
  const composite = new Uint8Array(n);
  let count = 0;
  for (let i = 2; i < n; i++) {
    if (composite[i] === 0) {
      count++;
      if (i * i < n) {
        for (let j = i * i; j < n; j += i) {
          composite[j] = 1;
        }
      }
    }
  }
  return count;
}

export function dotBench(): [number, number] {
  const a = new Float64Array(DOT_N);
  const b = new Float64Array(DOT_N);
  for (let i = 0; i < DOT_N; i++) {
    a[i] = (i % 1024) * 0.5;
    b[i] = ((i * 31 + 7) % 1024) * 0.25;
  }
  // 5 reps of timed loop; checksum from a single dot product (same each rep)
  const start = performance.now();
  let sum = 0;
  for (let rep = 0; rep < 5; rep++) {
    sum = 0;
    for (let i = 0; i < DOT_N; i++) sum += a[i] * b[i];
  }
  const checksum = Math.round(sum * 8);
  return [checksum, performance.now() - start];
}

export function lruBench(): [number, number] {
  const cache = new Map<number, number>();
  let acc = 0;
  let x = 2463534242 >>> 0;
  const start = performance.now();
  for (let op = 0; op < LRU_OPS; op++) {
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    const key = x % LRU_KEYS;
    const v = cache.get(key);
    if (v !== undefined) {
      acc += v;
      cache.delete(key);
      cache.set(key, v);
    } else {
      const val = (op * 31 + 7) % 1000;
      cache.set(key, val);
      if (cache.size > LRU_CAP) {
        const oldest = cache.keys().next().value as number;
        const ev = cache.get(oldest) as number;
        cache.delete(oldest);
        acc += ev;
      }
    }
  }
  return [acc, performance.now() - start];
}

export function matmulBench(): [number, number] {
  const n = MM_N;
  const a = new Float64Array(n * n);
  const b = new Float64Array(n * n);
  const c = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      a[i * n + j] = ((i * 31 + j * 17) % 1000) / 1000;
      b[i * n + j] = ((i * 13 + j * 29) % 1000) / 1000;
    }
  }
  let total = 0;
  const t = performance.now();
  for (let it = 0; it < MM_ITERS; it++) {
    total = 0;
    for (let i = 0; i < n; i++) {
      const io = i * n;
      for (let j = 0; j < n; j++) {
        let s = 0;
        for (let k = 0; k < n; k++) s += a[io + k] * b[k * n + j];
        c[io + j] = s;
        total += s;
      }
    }
  }
  return [Math.round(total * 1000), performance.now() - t];
}

export function bigintBench(): number {
  let acc = 1n;
  for (let i = 2; i <= 2000; i++) acc *= BigInt(i);
  return Number(acc % 1000000007n);
}
