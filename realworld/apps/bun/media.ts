import fs from "node:fs";
import type { App } from "./http";
import { json } from "./http";

const STREAM_CHUNK = 64 * 1024;
const STREAM_PARTS = 16;
const UPLOAD_SLOTS = 64;
const UPLOAD_DIR = "/tmp/upload";

const S3_ENDPOINT = process.env.S3_ENDPOINT || "http://bench-s3:9000";
const S3_BUCKET = process.env.S3_BUCKET || "bench";
const S3_ACCESS_KEY = process.env.S3_ACCESS_KEY || "minioadmin";
const S3_SECRET_KEY = process.env.S3_SECRET_KEY || "minioadmin";
const S3_REGION = process.env.S3_REGION || "us-east-1";

export function createS3(): Bun.S3Client {
  return new Bun.S3Client({
    endpoint: S3_ENDPOINT,
    accessKeyId: S3_ACCESS_KEY,
    secretAccessKey: S3_SECRET_KEY,
    bucket: S3_BUCKET,
    region: S3_REGION,
  });
}

export function openUploadFiles(): number[][] {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const uploadFds: number[][] = [];
  for (let slot = 0; slot < UPLOAD_SLOTS; slot++) {
    const pair: number[] = [];
    for (let k = 1; k <= 2; k++) {
      pair.push(fs.openSync(`${UPLOAD_DIR}/${slot}-file${k}.bin`, "w+"));
    }
    uploadFds.push(pair);
  }
  return uploadFds;
}

function makeStreamChunk(): Buffer {
  const chunk = Buffer.allocUnsafe(STREAM_CHUNK);
  for (let i = 0; i < STREAM_CHUNK; i++) chunk[i] = (i * 31 + 7) & 0xff;
  return chunk;
}

const chunk = makeStreamChunk();

async function s3Put(app: App, key: string, body: Uint8Array): Promise<void> {
  await app.s3.file(key).write(body);
}

export async function upload(app: App, req: Request): Promise<Response> {
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.startsWith("multipart/form-data")) return json({ error: "bad request" }, 400);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const slot = app.uploadCounter++ % UPLOAD_SLOTS;
  let files = 0;
  let bytes = 0;
  for (const entry of form.values()) {
    if (typeof entry === "string") continue;
    const buf = new Uint8Array(await (entry as File).arrayBuffer());
    if (files < app.uploadFds[slot].length) {
      fs.writeSync(app.uploadFds[slot][files], buf, 0, buf.length, 0);
    }
    files++;
    bytes += buf.length;
  }
  if (files === 0) return json({ error: "bad request" }, 400);
  return json({ ok: true, files, bytes });
}

export async function createMedia(app: App, req: Request): Promise<Response> {
  let body: Uint8Array;
  try {
    body = new Uint8Array(await req.arrayBuffer());
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const key = `media-${process.pid}-${++app.mediaCounter}-${crypto.randomUUID()}.bin`;
  try {
    await s3Put(app, key, body);
  } catch {
    return json({ error: "s3 error" }, 500);
  }
  try {
    await app.sql`INSERT INTO media(object_key, bytes) VALUES (${key}, ${body.length})`;
  } catch {
    return json({ error: "db error" }, 500);
  }
  return json({ ok: true, bytes: body.length });
}

export async function readMedia(app: App): Promise<Response> {
  try {
    const data = await app.s3.file("media-fixture.bin").arrayBuffer();
    return new Response(data, {
      headers: {
        "content-type": "application/octet-stream",
        "content-length": String(data.byteLength),
      },
    });
  } catch {
    return json({ error: "s3 error" }, 500);
  }
}

export function events(): Response {
  const encoder = new TextEncoder();
  let tick = 0;
  let timer: ReturnType<typeof setInterval>;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = () => {
        try {
          controller.enqueue(encoder.encode(`data: {"tick":${tick++}}\n\n`));
        } catch {
          clearInterval(timer);
        }
      };
      timer = setInterval(send, 250);
      send();
    },
    cancel() {
      clearInterval(timer);
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
    },
  });
}

export function stream(): Response {
  const stream = new ReadableStream({
    start(controller) {
      for (let i = 0; i < STREAM_PARTS; i++) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(STREAM_CHUNK * STREAM_PARTS),
    },
  });
}
