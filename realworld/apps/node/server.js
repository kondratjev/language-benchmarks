import http from "node:http";
import fs from "node:fs";
import { readBody, sendJson } from "./http.js";
import { getLink, queries, transfer, createLink, topLinks, batchWrite, fortunes, pgTypes, rangeScan } from "./db.js";
import { cacheRoute } from "./cache.js";
import { authToken, authVerify } from "./auth.js";
import { upload, createMedia, readMedia, stream, events, attachWebSocket } from "./media.js";
import { largeJson, parse, aggregate, hashBody, csvImport, csvExport } from "./compute.js";
import { qr } from "./qr.js";
import { password, argon2Handler } from "./kdf.js";
import { startGrpc } from "./grpc.js";
import { yoga } from "./graphql.js";

const PORT = Number(process.env.PORT || 8000);

const staticBuf = Buffer.alloc(256 * 1024);
for (let i = 0; i < staticBuf.length; i++) staticBuf[i] = (i * 31 + 7) & 0xff;
fs.writeFileSync("/tmp/static.bin", staticBuf);

function staticFile(req, res) {
  res.writeHead(200, { "content-type": "application/octet-stream", "content-length": 262144 });
  const s = fs.createReadStream("/tmp/static.bin");
  s.on("error", () => res.destroy());
  s.pipe(res);
}

function health(req, res) {
  res.writeHead(200, { "content-type": "application/json" });
  res.end('{"ok":true}');
}

function buildNested(d, acc) {
  if (d === 6) return { v: d * 1000 + acc };
  return { v: d * 1000 + acc, c: [0, 1, 2, 3].map((i) => buildNested(d + 1, acc * 4 + i)) };
}

function nested(req, res) {
  sendJson(res, 200, buildNested(0, 0));
}

async function delay(req, res, { url }) {
  let ms = parseInt(url.searchParams.get("ms") ?? "10", 10);
  if (Number.isNaN(ms)) ms = 10;
  ms = Math.min(1000, Math.max(0, ms));
  await new Promise((r) => setTimeout(r, ms));
  sendJson(res, 200, { ms });
}

const routes = [
  { method: "GET", path: "/health", handler: health },
  { method: "GET", path: "/static.bin", handler: staticFile },
  { method: "GET", path: "/nested", handler: nested },
  { method: "GET", path: "/fortunes", handler: fortunes },
  { method: "GET", path: "/delay", handler: delay },
  { method: "GET", path: "/links/", prefix: true, handler: getLink },
  { method: "GET", path: "/queries", handler: queries },
  { method: "POST", path: "/transfer", handler: transfer },
  { method: "POST", path: "/links", handler: createLink },
  { method: "GET", path: "/auth/token", handler: authToken },
  { method: "GET", path: "/auth", handler: authVerify },
  { method: "POST", path: "/media", handler: createMedia },
  { method: "GET", path: "/media/read", handler: readMedia },
  { method: "GET", path: "/large-json", handler: largeJson },
  { method: "GET", path: "/top-links", handler: topLinks },
  { method: "GET", path: "/pg-types", handler: pgTypes },
  { method: "GET", path: "/range", handler: rangeScan },
  { method: "POST", path: "/batch-write", handler: batchWrite },
  { method: "POST", path: "/upload", handler: upload },
  { method: "POST", path: "/csv-import", handler: csvImport },
  { method: "GET", path: "/csv-export", handler: csvExport },
  { method: "GET", path: "/stream", handler: stream },
  { method: "GET", path: "/events", handler: events },
  { method: "POST", path: "/parse", handler: parse },
  { method: "POST", path: "/hash", handler: hashBody },
  { method: "GET", path: "/aggregate", handler: aggregate },
  { method: "GET", path: "/cache/", prefix: true, handler: cacheRoute },
  { method: "GET", path: "/qr", handler: qr },
  { method: "POST", path: "/password", handler: password },
  { method: "POST", path: "/argon2", handler: argon2Handler },
];

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    const method = req.method ?? "GET";

    if (path === "/graphql") {
      const body = method === "POST" ? await readBody(req) : undefined;
      const response = await yoga.fetch(
        new Request(`http://localhost${req.url ?? "/graphql"}`, { method, headers: req.headers, body }),
      );
      const buf = Buffer.from(await response.arrayBuffer());
      res.writeHead(response.status, { ...Object.fromEntries(response.headers), "content-length": buf.length });
      res.end(buf);
      return;
    }

    for (const route of routes) {
      const matches = route.prefix ? path.startsWith(route.path) : path === route.path;
      if (method === route.method && matches) {
        return await route.handler(req, res, { url, path });
      }
    }
    return sendJson(res, 404, { error: "not found" });
  } catch {
    return sendJson(res, 500, { error: "server error" });
  }
});

attachWebSocket(server);
server.keepAliveTimeout = 60_000;
server.listen(PORT, "0.0.0.0");
startGrpc();
