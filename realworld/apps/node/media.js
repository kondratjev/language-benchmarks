import fs from "node:fs";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import Busboy from "busboy";
import { WebSocketServer } from "ws";
import { createClient } from "redis";
import { readBody, sendJson } from "./http.js";
import { sql } from "./db.js";

const STREAM_CHUNK = 64 * 1024;
const STREAM_PARTS = 16;
const UPLOAD_SLOTS = 64;
const UPLOAD_DIR = "/tmp/upload";

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const uploadFds = [];
for (let slot = 0; slot < UPLOAD_SLOTS; slot++) {
  const pair = [];
  for (let k = 1; k <= 2; k++) {
    pair.push(fs.openSync(`${UPLOAD_DIR}/${slot}-file${k}.bin`, "w+"));
  }
  uploadFds.push(pair);
}
const chunk = Buffer.allocUnsafe(STREAM_CHUNK);
for (let i = 0; i < STREAM_CHUNK; i++) chunk[i] = (i * 31 + 7) & 0xff;

let uploadCounter = 0;
let mediaCounter = 0;

const S3_ENDPOINT = process.env.S3_ENDPOINT || "http://bench-s3:9000";
const S3_BUCKET = process.env.S3_BUCKET || "bench";
const S3_ACCESS_KEY = process.env.S3_ACCESS_KEY || "minioadmin";
const S3_SECRET_KEY = process.env.S3_SECRET_KEY || "minioadmin";
const S3_REGION = process.env.S3_REGION || "us-east-1";

const s3 = new S3Client({
  endpoint: S3_ENDPOINT,
  region: S3_REGION,
  credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
  forcePathStyle: true,
});

async function s3Put(key, body) {
  await s3.send(
    new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, Body: body }),
  );
}

async function s3Get(key) {
  const out = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: key }));
  return out.Body.transformToByteArray();
}

function uploadMultipart(req, headers, slotFds) {
  return new Promise((resolve, reject) => {
    let files = 0;
    let bytes = 0;
    let bb;
    try {
      bb = Busboy({ headers, limits: { files: 2, fileSize: 4 * 1024 * 1024 } });
    } catch (err) {
      reject(err);
      return;
    }
    bb.on("file", (_name, stream) => {
      const idx = files++;
      const fd = idx < slotFds.length ? slotFds[idx] : null;
      let off = 0;
      stream.on("data", (chunk) => {
        bytes += chunk.length;
        if (fd !== null) {
          fs.writeSync(fd, chunk, 0, chunk.length, off);
          off += chunk.length;
        }
      });
      stream.on("error", reject);
    });
    bb.on("close", () => resolve({ files, bytes }));
    bb.on("error", reject);
    req.pipe(bb);
  });
}

export async function upload(req, res) {
  const ct = req.headers["content-type"] || "";
  const match = /boundary=([^;]+)/.exec(ct);
  if (!match) return sendJson(res, 400, { error: "bad request" });
  const slot = uploadCounter++ % UPLOAD_SLOTS;
  let result;
  try {
    result = await uploadMultipart(req, req.headers, uploadFds[slot]);
  } catch {
    return sendJson(res, 400, { error: "bad request" });
  }
  if (!result || result.files === 0) return sendJson(res, 400, { error: "bad request" });
  return sendJson(res, 200, { ok: true, files: result.files, bytes: result.bytes });
}

export async function createMedia(req, res) {
  let body;
  try {
    body = await readBody(req);
  } catch {
    return sendJson(res, 400, { error: "bad request" });
  }
  const key = `media-${process.pid}-${++mediaCounter}.bin`;
  try {
    await s3Put(key, body);
  } catch {
    return sendJson(res, 500, { error: "s3 error" });
  }
  try {
    await sql`INSERT INTO media(object_key, bytes) VALUES (${key}, ${body.length})`;
  } catch {
    return sendJson(res, 500, { error: "db error" });
  }
  return sendJson(res, 200, { ok: true, bytes: body.length });
}

export async function readMedia(req, res) {
  try {
    const data = await s3Get("media-fixture.bin");
    res.writeHead(200, {
      "content-type": "application/octet-stream",
      "content-length": data.length,
    });
    res.end(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  } catch {
    return sendJson(res, 500, { error: "s3 error" });
  }
  return;
}

export function events(req, res) {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
  });
  res.socket?.setNoDelay(true);
  let tick = 0;
  let timer;
  const send = () => {
    try {
      res.write(`data: {"tick":${tick++}}\n\n`);
    } catch {
      clearInterval(timer);
    }
  };
  timer = setInterval(send, 250);
  send();
  res.on("close", () => clearInterval(timer));
}

const BCAST_CHANNEL = "rw-ws-broadcast:node";
const bcastId = crypto.randomUUID();

export function attachWebSocket(server) {
  // noServer + manual routing: a path-scoped WebSocketServer on a shared http
  // server destroys upgrades for the other path.
  const wss = new WebSocketServer({ noServer: true });
  const bwss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    let pathname;
    try {
      pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname === "/ws") {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    } else if (pathname === "/ws-broadcast") {
      bwss.handleUpgrade(req, socket, head, (ws) => bwss.emit("connection", ws, req));
    } else {
      socket.destroy();
    }
  });
  // Two cluster workers share one port: bridge via Redis so a message reaches
  // sockets in the other worker too. Local delivery is deduped by origin id.
  const bcastLocal = (payload) => {
    for (const client of bwss.clients) {
      if (client.readyState === 1) client.send(payload);
    }
  };
  const pub = createClient({ url: process.env.REDIS_URL });
  pub.on("error", () => {});
  const sub = pub.duplicate();
  sub.on("error", () => {});
  pub.connect().catch(() => {});
  sub
    .connect()
    .then(() =>
      sub.subscribe(BCAST_CHANNEL, (raw) => {
        try {
          const env = JSON.parse(raw);
          if (env.o !== bcastId) bcastLocal(env.m);
        } catch {}
      }),
    )
    .catch(() => {});
  bwss.on("connection", (socket) => {
    socket.on("message", (data) => {
      const payload = data.toString();
      bcastLocal(payload);
      if (pub.isReady) pub.publish(BCAST_CHANNEL, JSON.stringify({ o: bcastId, m: payload })).catch(() => {});
    });
  });
  wss.on("connection", (socket) => {
    let tick = 0;
    let timer;
    const send = () => {
      try {
        socket.send(`{"tick":${tick++}}`);
      } catch {
        clearInterval(timer);
      }
    };
    timer = setInterval(send, 250);
    send();
    socket.on("close", () => clearInterval(timer));
    socket.on("error", () => clearInterval(timer));
  });
  return wss;
}

export async function stream(req, res) {
  res.writeHead(200, {
    "content-type": "application/octet-stream",
    "content-length": STREAM_CHUNK * STREAM_PARTS,
  });
  for (let i = 0; i < STREAM_PARTS; i++) res.write(chunk);
  res.end();
  return;
}
