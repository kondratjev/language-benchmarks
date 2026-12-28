import fs from "node:fs";
import { Buffer } from "node:buffer";
import { S3Client, PutObjectCommand, GetObjectCommand } from "npm:@aws-sdk/client-s3@3.1196.0";
import { createClient } from "npm:redis@5.0.0";
import { json, PID } from "./http.ts";
import { sql } from "./db.ts";

const STREAM_CHUNK = 64 * 1024;
const STREAM_PARTS = 16;
const UPLOAD_SLOTS = 64;
const UPLOAD_DIR = "/tmp/upload";

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const uploadFds: number[][] = [];
for (let slot = 0; slot < UPLOAD_SLOTS; slot++) {
  const pair: number[] = [];
  for (let k = 1; k <= 2; k++) {
    pair.push(fs.openSync(`${UPLOAD_DIR}/${slot}-file${k}.bin`, "w+"));
  }
  uploadFds.push(pair);
}
const chunk = Buffer.allocUnsafe(STREAM_CHUNK);
for (let i = 0; i < STREAM_CHUNK; i++) chunk[i] = (i * 31 + 7) & 0xff;

let uploadCounter = 0;
let mediaCounter = 0;

const S3_ENDPOINT = Deno.env.get("S3_ENDPOINT") || "http://bench-s3:9000";
const S3_BUCKET = Deno.env.get("S3_BUCKET") || "bench";
const S3_ACCESS_KEY = Deno.env.get("S3_ACCESS_KEY") || "minioadmin";
const S3_SECRET_KEY = Deno.env.get("S3_SECRET_KEY") || "minioadmin";
const S3_REGION = Deno.env.get("S3_REGION") || "us-east-1";

const s3 = new S3Client({
  endpoint: S3_ENDPOINT,
  region: S3_REGION,
  credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
  forcePathStyle: true,
});

async function s3Put(key: string, body: Uint8Array): Promise<void> {
  await s3.send(
    new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, Body: body }),
  );
}

async function s3Get(key: string): Promise<Uint8Array> {
  const out = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: key }));
  return await out.Body!.transformToByteArray();
}

export async function createMedia(req: Request): Promise<Response> {
  let body: Uint8Array;
  try {
    body = new Uint8Array(await req.arrayBuffer());
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const key = `media-${PID}-${++mediaCounter}.bin`;
  try {
    await s3Put(key, body);
  } catch {
    return json({ error: "s3 error" }, 500);
  }
  try {
    await sql`INSERT INTO media(object_key, bytes) VALUES (${key}, ${body.length})`;
  } catch {
    return json({ error: "db error" }, 500);
  }
  return json({ ok: true, bytes: body.length });
}

export async function readMedia(): Promise<Response> {
  try {
    const data = await s3Get("media-fixture.bin");
    return new Response(data as BodyInit, {
      headers: {
        "content-type": "application/octet-stream",
        "content-length": String(data.byteLength),
      },
    });
  } catch {
    return json({ error: "s3 error" }, 500);
  }
}

export async function upload(req: Request): Promise<Response> {
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.startsWith("multipart/form-data")) return json({ error: "bad request" }, 400);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const slot = uploadCounter++ % UPLOAD_SLOTS;
  let files = 0;
  let bytes = 0;
  for (const entry of form.values()) {
    if (typeof entry === "string") continue;
    const buf = new Uint8Array(await entry.arrayBuffer());
    if (files < uploadFds[slot].length) {
      fs.writeSync(uploadFds[slot][files], buf, 0, buf.length, 0);
    }
    files++;
    bytes += buf.length;
  }
  if (files === 0) return json({ error: "bad request" }, 400);
  return json({ ok: true, files, bytes });
}

export async function events(): Promise<Response> {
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

export async function webSocket(req: Request): Promise<Response> {
  if ((req.headers.get("upgrade") ?? "").toLowerCase() !== "websocket") {
    return json({ error: "bad request" }, 400);
  }
  const { socket, response } = Deno.upgradeWebSocket(req);
  let tick = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  socket.onopen = () => {
    const send = () => {
      try {
        socket.send(`{"tick":${tick++}}`);
      } catch {
        if (timer) clearInterval(timer);
      }
    };
    timer = setInterval(send, 250);
    send();
  };
  socket.onclose = () => {
    if (timer) clearInterval(timer);
  };
  socket.onerror = () => {
    if (timer) clearInterval(timer);
  };
  return response;
}

const BCAST_CHANNEL = "rw-ws-broadcast:deno";
const bcastId = crypto.randomUUID();
const bcastSockets = new Set<WebSocket>();

function bcastLocal(payload: string): void {
  for (const socket of bcastSockets) {
    if (socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(payload);
      } catch {}
    }
  }
}

// Two processes share one port (reusePort): bridge via Redis so a message
// reaches sockets in the other process too; local delivery deduped by origin.
const bcastPub = createClient({ url: Deno.env.get("REDIS_URL")! });
bcastPub.on("error", () => {});
const bcastSub = bcastPub.duplicate();
bcastSub.on("error", () => {});
bcastPub.connect().catch(() => {});
bcastSub
  .connect()
  .then(() =>
    bcastSub.subscribe(BCAST_CHANNEL, (raw: string) => {
      try {
        const env = JSON.parse(raw);
        if (env.o !== bcastId) bcastLocal(env.m);
      } catch {}
    })
  )
  .catch(() => {});

export async function webSocketBroadcast(req: Request): Promise<Response> {
  if ((req.headers.get("upgrade") ?? "").toLowerCase() !== "websocket") {
    return json({ error: "bad request" }, 400);
  }
  const { socket, response } = Deno.upgradeWebSocket(req);
  socket.onopen = () => {
    bcastSockets.add(socket);
  };
  socket.onmessage = (event) => {
    const payload = typeof event.data === "string" ? event.data : String(event.data);
    bcastLocal(payload);
    if (bcastPub.isReady) {
      bcastPub.publish(BCAST_CHANNEL, JSON.stringify({ o: bcastId, m: payload })).catch(() => {});
    }
  };
  socket.onclose = () => {
    bcastSockets.delete(socket);
  };
  socket.onerror = () => {
    bcastSockets.delete(socket);
  };
  return response;
}

export async function stream(): Promise<Response> {
  const body = new ReadableStream({
    start(controller) {
      for (let i = 0; i < STREAM_PARTS; i++) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(STREAM_CHUNK * STREAM_PARTS),
    },
  });
}
