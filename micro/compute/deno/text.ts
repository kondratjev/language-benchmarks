import { Buffer } from "node:buffer";
import { decode as mpDecode, encode as mpEncode } from "npm:@msgpack/msgpack@3.1.2";
import Ajv from "npm:ajv";
import { fnv1a } from "./crypto.ts";

const JSON_ITERS = 100_000;
const REGEX_ITERS = 100_000;
const MSGPACK_ITERS = 200_000;
const BASE64_BYTES = 65536;
const BASE64_ITERS = 200;
const HTML_BYTES = 65536;
const HTML_ITERS = 1000;
const URL_ITERS = 2000;
const MP_PAYLOAD = {
  id: 12345,
  name: "benchmark-user",
  active: true,
  score: 98.5,
  tags: ["alpha", "beta", "gamma"],
  meta: { region: "eu-west-1", level: 7, notes: ["one", "two", "three"] },
  values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
};
const PAYLOAD =
  '{"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]}';
const REGEX_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const REGEX_INPUTS = [
  "alice@example.com",
  "bob.smith+tag@sub.example.co.uk",
  "not-an-email",
  "user@localhost",
  "USER@EXAMPLE.COM",
  "a@b.cd",
  "a@b.c",
  "first.last@domain.io",
  "first..last@domain.io",
  "user@domain..com",
  "user@-domain.com",
  "test_123@example.org",
  "test@sub-domain.example.com",
  " space@example.com",
  "user@example.com ",
  "plainaddress",
];
const HTML_PATTERN = new Uint8Array([
  97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208, 178,
  208, 181, 209, 130, 240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32,
]);
const B_AMP = new Uint8Array([38, 97, 109, 112, 59]);
const B_LT = new Uint8Array([38, 108, 116, 59]);
const B_GT = new Uint8Array([38, 103, 116, 59]);
const B_QUOT = new Uint8Array([38, 113, 117, 111, 116, 59]);
const B_APOS = new Uint8Array([38, 35, 51, 57, 59]);
const URL_TARGETS = [
  "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
  "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
  "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
  "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
  "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
  "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
  "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
  "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
];
const FORM_BODIES = [
  "page=2&limit=50&sort=clicks&filter=active",
  "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
  "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
  "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
];

export function regexBench(): number {
  let matches = 0;
  for (let i = 0; i < REGEX_ITERS; i++) {
    for (const s of REGEX_INPUTS) {
      if (REGEX_PATTERN.test(s)) matches++;
    }
  }
  return matches;
}

export function jsonBench(): number {
  let acc = 0;
  for (let i = 0; i < JSON_ITERS; i++) {
    const v = JSON.parse(PAYLOAD);
    const s = JSON.stringify(v);
    acc += s.length + v.meta.level;
  }
  return acc;
}

export function msgpackBench(): number {
  const seed = mpEncode(MP_PAYLOAD);
  let acc = 0;
  for (let i = 0; i < MSGPACK_ITERS; i++) {
    const v = mpDecode(seed) as typeof MP_PAYLOAD;
    const b = mpEncode(v);
    let valuesSum = 0;
    for (const x of v.values) valuesSum += x;
    acc += b.length + v.id + v.meta.level + valuesSum;
  }
  return acc;
}

export async function ndjsonBench(path: string): Promise<[string, number]> {
  const file = await Deno.open(path, { read: true });
  const buf = new Uint8Array(64 * 1024);
  const decoder = new TextDecoder();
  let pending = "";
  let matched = 0;
  let idSum = 0;
  let latSum = 0;
  const start = performance.now();
  const processLine = (line: string) => {
    if (!line) return;
    const ev = JSON.parse(line) as {
      id: number;
      status: number;
      latency_ms: number;
      ok: boolean;
    };
    if (ev.ok === true && ev.status < 500) {
      matched++;
      idSum += ev.id;
      latSum += Math.round(ev.latency_ms * 100);
    }
  };
  try {
    while (true) {
      const n = await file.read(buf);
      if (n === null) break;
      pending += decoder.decode(buf.subarray(0, n), { stream: true });
      let from = 0;
      let nl: number;
      while ((nl = pending.indexOf("\n", from)) !== -1) {
        processLine(pending.slice(from, nl));
        from = nl + 1;
      }
      pending = pending.slice(from);
    }
    pending += decoder.decode();
    if (pending) processLine(pending);
  } finally {
    file.close();
  }
  return [`${matched}:${idSum}:${latSum}`, performance.now() - start];
}

export function base64Bench(): [number, number] {
  const buf = Buffer.allocUnsafe(BASE64_BYTES);
  for (let i = 0; i < BASE64_BYTES; i++) buf[i] = (i * 31 + 7) & 0xff;
  let acc = 0;
  const t = performance.now();
  for (let it = 0; it < BASE64_ITERS; it++) {
    const enc = buf.toString("base64");
    const dec = Buffer.from(enc, "base64");
    if (dec.length !== buf.length || dec[0] !== buf[0] || dec[dec.length - 1] !== buf[buf.length - 1]) {
      throw new Error("base64 failed");
    }
    acc +=
      enc.length +
      enc.charCodeAt(0) +
      enc.charCodeAt(enc.length - 1) +
      dec[0] +
      dec[dec.length - 1];
  }
  return [acc, performance.now() - t];
}

export function htmlBench(): [number, number] {
  const input = new Uint8Array(HTML_BYTES);
  for (let i = 0; i < HTML_BYTES; i++) input[i] = HTML_PATTERN[i % 32];
  const out = new Uint8Array(HTML_BYTES * 2);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let len = 0;
  const t = performance.now();
  for (let it = 0; it < HTML_ITERS; it++) {
    decoder.decode(input);
    len = 0;
    for (let i = 0; i < input.length; i++) {
      const b = input[i];
      if (b === 38) {
        out.set(B_AMP, len);
        len += 5;
      } else if (b === 60) {
        out.set(B_LT, len);
        len += 4;
      } else if (b === 62) {
        out.set(B_GT, len);
        len += 4;
      } else if (b === 34) {
        out.set(B_QUOT, len);
        len += 6;
      } else if (b === 39) {
        out.set(B_APOS, len);
        len += 5;
      } else {
        out[len++] = b;
      }
    }
  }
  return [fnv1a(out.subarray(0, len), 1), performance.now() - t];
}

export function urlBench(): [number, number] {
  let acc = 0;
  const t = performance.now();
  for (let it = 0; it < URL_ITERS; it++) {
    for (const target of URL_TARGETS) {
      const u = new URL(target);
      acc += u.protocol.slice(0, -1).length + Buffer.byteLength(u.hostname) + Number(u.port || 0) + Buffer.byteLength(u.pathname);
      for (const [k, v] of u.searchParams) acc += Buffer.byteLength(k) + Buffer.byteLength(v);
    }
    for (const form of FORM_BODIES) {
      for (const [k, v] of new URLSearchParams(form)) acc += Buffer.byteLength(k) + Buffer.byteLength(v);
    }
  }
  return [acc, performance.now() - t];
}

export function datetimeBench(): number {
  let acc = 0;
  for (let i = 0; i < 10000; i++) {
    const epoch = 1700000000 + i * 10007;
    const s = new Date(epoch * 1000).toISOString().slice(0, 19) + "Z";
    acc += Date.parse(s) / 1000;
  }
  return acc;
}

const JSON_SCHEMA_DOC =
  '{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}';

export function jsonschemaBench(): number {
  const validate = new Ajv().compile(JSON.parse(JSON_SCHEMA_DOC));
  let valid = 0;
  for (let i = 0; i < 2000; i++) {
    let name = `user-${i}`;
    let score = i % 101;
    let tags: string[] | null = [`t${i % 7}`];
    let child: { flag: boolean | string } = { flag: i % 2 === 0 };
    switch (i % 5) {
      case 1:
        score = 150;
        break;
      case 2:
        name = "BAD NAME";
        break;
      case 3:
        tags = null;
        break;
      case 4:
        child = { flag: "yes" };
        break;
    }
    const doc: Record<string, unknown> = { id: i, name, score };
    if (tags !== null) doc.tags = tags;
    doc.child = child;
    if (validate(doc)) valid++;
  }
  return valid;
}
