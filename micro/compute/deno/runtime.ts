export const SORT_N = 2_000_000;
const ALLOC_N = 500_000;
const SPAWN_N = 100_000;

export function sortBench(): number {
  const arr = new Uint32Array(SORT_N);
  let x = 2463534242;
  for (let i = 0; i < SORT_N; i++) {
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    arr[i] = x;
  }
  arr.sort();
  let sum = 0;
  for (let i = 0; i < SORT_N; i++) sum += arr[i];
  return sum;
}

export function allocBench(): number {
  // 10 reps of build+sum; same total each rep (checksum unchanged)
  let total = 0;
  for (let rep = 0; rep < 10; rep++) {
    const recs: { id: number; v: number }[] = [];
    for (let i = 0; i < ALLOC_N; i++) {
      recs.push({ id: i, v: (i * 17) % 1000 });
    }
    total = 0;
    for (const r of recs) {
      if (r.id % 2 === 0) total += r.v;
    }
  }
  return total;
}

export async function spawnBench(): Promise<number> {
  const tasks: Promise<number>[] = new Array(SPAWN_N);
  for (let i = 0; i < SPAWN_N; i++) {
    tasks[i] = Promise.resolve().then(() => (i * 31 + 7) % 1000);
  }
  let total = 0;
  for (const v of await Promise.all(tasks)) total += v;
  return total;
}
