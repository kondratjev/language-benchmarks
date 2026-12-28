import { json } from "./http.ts";

// 4 per process × 2 processes = 8 concurrent KDF ops per container, matching
// the semaphore-8 of the other stacks; 8/proc OOM-killed a process under
// hash-wasm memory growth (512 MiB container).
const HASH_WORKERS = 4;
const hashWorkers: Worker[] = [];
const hashIdle: Worker[] = [];
type HashJob = {
  id: number;
  type: "bcrypt" | "argon2";
  password: string;
  resolve: (ok: boolean) => void;
  reject: (err: unknown) => void;
};
const hashQueue: HashJob[] = [];
const hashPending = new Map<number, { resolve: (ok: boolean) => void; reject: (err: unknown) => void }>();
let hashSeq = 1;
let hashStarted = false;
let passwordGcDone = false;
let argonGcDone = false;
let lastRequestAt = Date.now();

export function markRequest(): void {
  lastRequestAt = Date.now();
}

function pumpHashQueue(): void {
  while (hashIdle.length > 0 && hashQueue.length > 0) {
    const worker = hashIdle.pop()!;
    const job = hashQueue.shift()!;
    hashPending.set(job.id, { resolve: job.resolve, reject: job.reject });
    worker.postMessage({ id: job.id, type: job.type, password: job.password });
  }
}

function ensureHashWorkers(): void {
  if (hashStarted) return;
  hashStarted = true;
  for (let i = 0; i < HASH_WORKERS; i++) {
    const worker = new Worker(new URL("./hash_worker.ts", import.meta.url).href, { type: "module" });
    worker.onmessage = (ev: MessageEvent) => {
      const { id, ok, error } = ev.data;
      const p = hashPending.get(id);
      if (p) {
        hashPending.delete(id);
        if (error) p.reject(new Error(String(error)));
        else p.resolve(Boolean(ok));
      }
      hashIdle.push(worker);
      pumpHashQueue();
    };
    worker.onerror = (ev) => {
      console.error("hash worker error", ev.message);
    };
    hashWorkers.push(worker);
    hashIdle.push(worker);
  }
}

function hashJob(type: "bcrypt" | "argon2", password: string): Promise<boolean> {
  ensureHashWorkers();
  return new Promise((resolve, reject) => {
    hashQueue.push({ id: hashSeq++, type, password, resolve, reject });
    pumpHashQueue();
  });
}

// Between scenarios the app is idle: collect the main isolate and drop idle
// hash workers so the next KDF burst starts from the baseline instead of a
// grown heap plus WASM from the previous burst (512 MiB container limit).
setInterval(() => {
  if (Date.now() - lastRequestAt <= 300) return;
  (globalThis as { gc?: () => void }).gc?.();
  if (hashStarted && hashQueue.length === 0 && hashIdle.length === HASH_WORKERS) {
    for (const w of hashWorkers) w.terminate();
    hashWorkers.length = 0;
    hashIdle.length = 0;
    hashStarted = false;
  }
}, 200);

export async function password(req: Request): Promise<Response> {
  let body: { password?: unknown };
  try {
    body = (await req.json()) as { password?: unknown };
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const pw = body && body.password;
  if (typeof pw !== "string" || pw === "") {
    return json({ error: "bad request" }, 400);
  }
  if (!passwordGcDone) {
    passwordGcDone = true;
    (globalThis as { gc?: () => void }).gc?.();
  }
  try {
    const ok = await hashJob("bcrypt", pw);
    if (!ok) return json({ error: "server error" }, 500);
    return json({ ok: true });
  } catch {
    return json({ error: "server error" }, 500);
  }
}

export async function argon2(req: Request): Promise<Response> {
  let body: { password?: unknown };
  try {
    body = (await req.json()) as { password?: unknown };
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const pw = body && body.password;
  if (typeof pw !== "string" || pw === "") {
    return json({ error: "bad request" }, 400);
  }
  if (!argonGcDone) {
    argonGcDone = true;
    (globalThis as { gc?: () => void }).gc?.();
  }
  try {
    const ok = await hashJob("argon2", pw);
    if (!ok) return json({ error: "server error" }, 500);
    return json({ ok: true });
  } catch {
    return json({ error: "server error" }, 500);
  }
}
