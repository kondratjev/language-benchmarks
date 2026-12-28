import { SQL } from "bun";
import { json, type App } from "./http";
import { authToken, authVerify } from "./auth";
import * as cache from "./cache";
import * as compute from "./compute";
import * as db from "./db";
import * as kdf from "./kdf";
import * as media from "./media";
import { qrPng } from "./qr";
import { startGrpc } from "./grpc";
import { createGraphqlYoga } from "./graphql";
import { writeFileSync } from "node:fs";

const staticBuf = new Uint8Array(256 * 1024);
for (let i = 0; i < staticBuf.length; i++) staticBuf[i] = (i * 31 + 7) & 0xff;
writeFileSync("/tmp/static.bin", staticBuf);

const uploadFds = media.openUploadFiles();
const sql = new SQL(process.env.DATABASE_URL!, { max: 10 });
const redis = new Bun.RedisClient(process.env.REDIS_URL!);
const yoga = createGraphqlYoga(sql);

const app: App = {
  sql,
  redis,
  s3: media.createS3(),
  uploadFds,
  linkCounter: 0,
  uploadCounter: 0,
  mediaCounter: 0,
};

type WsData = { timer?: ReturnType<typeof setInterval>; bcast?: boolean };

function buildNested(d: number, acc: number): unknown {
  if (d === 6) return { v: d * 1000 + acc };
  return { v: d * 1000 + acc, c: [0, 1, 2, 3].map((i) => buildNested(d + 1, acc * 4 + i)) };
}

const server = Bun.serve<WsData>({
  port: 8000,
  hostname: "0.0.0.0",
  reusePort: true,
  websocket: {
    open(ws) {
      if (ws.data.bcast) {
        ws.subscribe("bcast");
        return;
      }
      let tick = 0;
      const send = () => {
        try {
          ws.send(`{"tick":${tick++}}`);
        } catch {
          if (ws.data.timer) clearInterval(ws.data.timer);
        }
      };
      ws.data.timer = setInterval(send, 250);
      send();
    },
    message(ws, message) {
      if (ws.data.bcast) {
        server.publish("bcast", message);
        const payload = typeof message === "string" ? message : Buffer.from(message).toString();
        bcastPub.publish(BCAST_CHANNEL, JSON.stringify({ o: bcastId, m: payload })).catch(() => {});
      }
    },
    close(ws) {
      if (ws.data.timer) clearInterval(ws.data.timer);
    },
  },
  async fetch(req, server) {
    try {
      const url = new URL(req.url);
      const path = url.pathname;
      const method = req.method;

      if (path === "/graphql") {
        return yoga.handle(req);
      }
      if (method === "GET" && path === "/static.bin") {
        return new Response(Bun.file("/tmp/static.bin") as BodyInit, {
          status: 200,
          headers: { "content-type": "application/octet-stream", "content-length": "262144" },
        });
      }
      if (method === "GET" && path === "/health") {
        return json({ ok: true });
      }
      if (method === "GET" && path === "/nested") {
        return json(buildNested(0, 0));
      }
      if (method === "GET" && path === "/fortunes") {
        return await db.fortunes(app);
      }
      if (method === "GET" && path === "/delay") {
        let ms = parseInt(url.searchParams.get("ms") ?? "10", 10);
        if (Number.isNaN(ms)) ms = 10;
        ms = Math.min(1000, Math.max(0, ms));
        await Bun.sleep(ms);
        return json({ ms });
      }
      if (method === "GET" && path.startsWith("/links/")) {
        return await db.getLink(app, path);
      }
      if (method === "GET" && path === "/queries") {
        return await db.queries(app, url);
      }
      if (method === "POST" && path === "/transfer") {
        return await db.transfer(app, req);
      }
      if (method === "POST" && path === "/links") {
        return await db.createLink(app, req);
      }
      if (method === "GET" && path === "/auth/token") {
        return await authToken();
      }
      if (method === "GET" && path === "/auth") {
        return await authVerify(req);
      }
      if (method === "POST" && path === "/media") {
        return await media.createMedia(app, req);
      }
      if (method === "GET" && path === "/media/read") {
        return await media.readMedia(app);
      }
      if (method === "GET" && path === "/large-json") {
        return compute.largeJson(req);
      }
      if (method === "GET" && path === "/top-links") {
        return await db.topLinks(app);
      }
      if (method === "GET" && path === "/pg-types") {
        return await db.pgTypes(app);
      }
      if (method === "GET" && path === "/range") {
        return await db.rangeScan(app, url);
      }
      if (method === "POST" && path === "/batch-write") {
        return await db.batchWrite(app, req);
      }
      if (method === "POST" && path === "/upload") {
        return await media.upload(app, req);
      }
      if (method === "POST" && path === "/csv-import") {
        return await compute.csvImport(app, req);
      }
      if (method === "GET" && path === "/csv-export") {
        return compute.csvExport();
      }
      if (method === "GET" && path === "/stream") {
        return media.stream();
      }
      if (method === "GET" && path === "/events") {
        return media.events();
      }
      if (method === "GET" && path === "/ws") {
        if (server.upgrade(req, { data: {} })) return undefined;
        return json({ error: "bad request" }, 400);
      }
      if (method === "GET" && path === "/ws-broadcast") {
        if (server.upgrade(req, { data: { bcast: true } })) return undefined;
        return json({ error: "bad request" }, 400);
      }
      if (method === "POST" && path === "/parse") {
        return await compute.parseItems(req);
      }
      if (method === "POST" && path === "/hash") {
        return await compute.hashBody(req);
      }
      if (method === "GET" && path === "/aggregate") {
        return await compute.aggregate();
      }
      if (method === "GET" && path.startsWith("/cache/")) {
        const code = decodeURIComponent(path.slice("/cache/".length));
        if (code === "stats") return await cache.cacheStats(app);
        return await cache.cacheLink(app, code);
      }
      if (method === "GET" && path === "/qr") {
        const png = await qrPng();
        return new Response(png as Uint8Array<ArrayBuffer>, {
          status: 200,
          headers: { "content-type": "image/png", "content-length": String(png.length) },
        });
      }
      if (method === "POST" && path === "/password") {
        return await kdf.password(req);
      }
      if (method === "POST" && path === "/argon2") {
        return await kdf.argon2(req);
      }
      return json({ error: "not found" }, 404);
    } catch {
      return json({ error: "server error" }, 500);
    }
  },
});

// Two processes share one port (reusePort): bridge via Redis so a message
// reaches sockets in the other process too; local delivery deduped by origin.
const BCAST_CHANNEL = "rw-ws-broadcast:bun";
const bcastId = crypto.randomUUID();
const bcastPub = new Bun.RedisClient(process.env.REDIS_URL!);
const bcastSub = new Bun.RedisClient(process.env.REDIS_URL!);
bcastSub
  .subscribe(BCAST_CHANNEL, (raw) => {
    try {
      const env = JSON.parse(raw);
      if (env.o !== bcastId) server.publish("bcast", env.m);
    } catch {}
  })
  .catch(() => {});

startGrpc();
