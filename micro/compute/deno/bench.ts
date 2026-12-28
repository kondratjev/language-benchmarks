import { createHash } from "node:crypto";
import { FIB_N, SIEVE_N, bigintBench, dotBench, fib, lruBench, matmulBench, sieve } from "./math.ts";
import { HASH_BYTES, HASH_PASSES, aesGcmBench, ed25519Bench, fnv1a, hmacBench } from "./crypto.ts";
import { GZIP_BYTES, GZIP_PATTERN, brotliBench, gzipBench } from "./compression.ts";
import {
  base64Bench,
  htmlBench,
  jsonBench,
  msgpackBench,
  ndjsonBench,
  datetimeBench,
  jsonschemaBench,
  regexBench,
  urlBench,
} from "./text.ts";
import { allocBench, sortBench, spawnBench } from "./runtime.ts";

function report(
  name: string,
  ms: number,
  checksum: number | string,
  size?: number,
): void {
  const row: Record<string, number | string> = {
    bench: name,
    ms: Number(ms.toFixed(3)),
    checksum: String(checksum),
  };
  if (size !== undefined) row.size = size;
  console.log(JSON.stringify(row));
}

const ONLY = new Set((Deno.env.get("MICRO_ONLY") ?? "").split(",").filter(Boolean));
const want = (name: string): boolean => ONLY.size === 0 || ONLY.has(name);

if (want("fib")) {
  const t = performance.now();
  const r = fib(FIB_N);
  report("fib", performance.now() - t, r);
}
if (want("sieve")) {
  const t = performance.now();
  const r = sieve(SIEVE_N);
  report("sieve", performance.now() - t, r);
}
if (want("hash") || want("sha256")) {
  const buf = new Uint8Array(HASH_BYTES);
  for (let i = 0; i < HASH_BYTES; i++) buf[i] = (i * 31 + 7) & 0xff;
  if (want("hash")) {
    const t = performance.now();
    const r = fnv1a(buf, HASH_PASSES);
    report("hash", performance.now() - t, r);
  }
  if (want("sha256")) {
    const t = performance.now();
    const r = createHash("sha256").update(buf).digest("hex");
    report("sha256", performance.now() - t, r);
  }
}
if (want("gzip")) {
  const gzInput = new Uint8Array(GZIP_BYTES);
  for (let i = 0; i < GZIP_BYTES; i++) {
    gzInput[i] = GZIP_PATTERN.charCodeAt(i % GZIP_PATTERN.length);
  }
  const t = performance.now();
  const [r, size, out] = gzipBench(gzInput);
  const ms = performance.now() - t;
  report("gzip", ms, `${fnv1a(out, 1)}:${r}`, size);
}
if (want("brotli")) {
  const brInput = new Uint8Array(GZIP_BYTES);
  for (let i = 0; i < GZIP_BYTES; i++) {
    brInput[i] = GZIP_PATTERN.charCodeAt(i % GZIP_PATTERN.length);
  }
  const t = performance.now();
  const [r, size, out] = brotliBench(brInput);
  const ms = performance.now() - t;
  report("brotli", ms, `${fnv1a(out, 1)}:${r}`, size);
}
if (want("regex")) {
  const t = performance.now();
  const r = regexBench();
  report("regex", performance.now() - t, r);
}
if (want("sort")) {
  const t = performance.now();
  const r = sortBench();
  report("sort", performance.now() - t, r);
}
if (want("alloc")) {
  const t = performance.now();
  const r = allocBench();
  report("alloc", performance.now() - t, r);
}
if (want("json")) {
  const t = performance.now();
  const r = jsonBench();
  report("json", performance.now() - t, r);
}
if (want("msgpack")) {
  const t = performance.now();
  const r = msgpackBench();
  report("msgpack", performance.now() - t, r);
}
if (want("dot")) {
  const [dotChecksum, dotMs] = dotBench();
  report("dot", dotMs, dotChecksum);
}
if (want("lru")) {
  const [lruChecksum, lruMs] = lruBench();
  report("lru", lruMs, lruChecksum);
}
if (want("ed25519")) {
  const [edChecksum, edMs] = ed25519Bench();
  report("ed25519", edMs, edChecksum);
}
if (want("base64")) {
  const [cs, ms] = base64Bench();
  report("base64", ms, cs);
}
if (want("html")) {
  const [cs, ms] = htmlBench();
  report("html", ms, cs);
}
if (want("hmac")) {
  const [cs, ms] = hmacBench();
  report("hmac", ms, cs);
}
if (want("matmul")) {
  const [cs, ms] = matmulBench();
  report("matmul", ms, cs);
}
if (want("aesgcm")) {
  const [cs, ms] = aesGcmBench();
  report("aesgcm", ms, cs);
}
if (want("url")) {
  const [cs, ms] = urlBench();
  report("url", ms, cs);
}
if (want("datetime")) {
  const t = performance.now();
  const r = datetimeBench();
  report("datetime", performance.now() - t, r);
}
if (want("bigint")) {
  const t = performance.now();
  const r = bigintBench();
  report("bigint", performance.now() - t, r);
}
if (want("jsonschema")) {
  const t = performance.now();
  const r = jsonschemaBench();
  report("jsonschema", performance.now() - t, r);
}
if (want("ndjson")) {
  const [ndChecksum, ndMs] = await ndjsonBench(Deno.args[0] ?? "data/events.ndjson");
  report("ndjson", ndMs, ndChecksum);
}
if (want("spawn")) {
  const t = performance.now();
  const total = await spawnBench();
  report("spawn", performance.now() - t, total);
}
