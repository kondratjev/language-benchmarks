import { json } from "./http.ts";
import { batchWrite, createLink, fortunes, getLink, pgTypes, queries, rangeScan, topLinks, transfer } from "./db.ts";
import { cacheRoute } from "./cache.ts";
import { authToken, authVerify } from "./auth.ts";
import { createMedia, events, readMedia, stream, upload, webSocket, webSocketBroadcast } from "./media.ts";
import { aggregate, csvExport, csvImport, hashBody, largeJson, parseItems } from "./compute.ts";
import { qr } from "./qr.ts";
import { argon2, markRequest, password } from "./kdf.ts";
import { startGrpc } from "./grpc.ts";
import { yoga } from "./graphql.ts";

const staticBuf = new Uint8Array(256 * 1024);
for (let i = 0; i < staticBuf.length; i++) staticBuf[i] = (i * 31 + 7) & 0xff;
await Deno.writeFile("/tmp/static.bin", staticBuf);

type Handler = (req: Request, url: URL) => Promise<Response>;

function buildNested(d: number, acc: number): unknown {
  if (d === 6) return { v: d * 1000 + acc };
  return { v: d * 1000 + acc, c: [0, 1, 2, 3].map((i) => buildNested(d + 1, acc * 4 + i)) };
}

type Route = {
  method: string;
  path: string;
  prefix?: boolean;
  handler: Handler;
};

async function staticFile(): Promise<Response> {
  const f = await Deno.open("/tmp/static.bin");
  return new Response(f.readable, {
    status: 200,
    headers: { "content-type": "application/octet-stream", "content-length": "262144" },
  });
}

const routes: Route[] = [
  { method: "GET", path: "/health", handler: async () => json({ ok: true }) },
  { method: "GET", path: "/static.bin", handler: () => staticFile() },
  { method: "GET", path: "/nested", handler: async () => json(buildNested(0, 0)) },
  { method: "GET", path: "/fortunes", handler: () => fortunes() },
  {
    method: "GET",
    path: "/delay",
    handler: async (_req, url) => {
      let ms = parseInt(url.searchParams.get("ms") ?? "10", 10);
      if (Number.isNaN(ms)) ms = 10;
      ms = Math.min(1000, Math.max(0, ms));
      await new Promise((r) => setTimeout(r, ms));
      return json({ ms });
    },
  },
  { method: "GET", path: "/links/", prefix: true, handler: getLink },
  { method: "GET", path: "/queries", handler: queries },
  { method: "POST", path: "/transfer", handler: (req) => transfer(req) },
  { method: "POST", path: "/links", handler: (req) => createLink(req) },
  { method: "GET", path: "/auth/token", handler: () => authToken() },
  { method: "GET", path: "/auth", handler: (req) => authVerify(req) },
  { method: "POST", path: "/media", handler: (req) => createMedia(req) },
  { method: "GET", path: "/media/read", handler: () => readMedia() },
  { method: "GET", path: "/large-json", handler: (req) => largeJson(req) },
  { method: "GET", path: "/top-links", handler: () => topLinks() },
  { method: "GET", path: "/pg-types", handler: () => pgTypes() },
  { method: "GET", path: "/range", handler: rangeScan },
  { method: "POST", path: "/batch-write", handler: (req) => batchWrite(req) },
  { method: "POST", path: "/upload", handler: (req) => upload(req) },
  { method: "POST", path: "/csv-import", handler: (req) => csvImport(req) },
  { method: "GET", path: "/csv-export", handler: async () => csvExport() },
  { method: "GET", path: "/stream", handler: () => stream() },
  { method: "GET", path: "/events", handler: () => events() },
  { method: "GET", path: "/ws", handler: (req) => webSocket(req) },
  { method: "GET", path: "/ws-broadcast", handler: (req) => webSocketBroadcast(req) },
  { method: "POST", path: "/parse", handler: (req) => parseItems(req) },
  { method: "POST", path: "/hash", handler: (req) => hashBody(req) },
  { method: "GET", path: "/aggregate", handler: () => aggregate() },
  { method: "GET", path: "/cache/", prefix: true, handler: cacheRoute },
  { method: "GET", path: "/qr", handler: () => qr() },
  { method: "POST", path: "/password", handler: (req) => password(req) },
  { method: "POST", path: "/argon2", handler: (req) => argon2(req) },
];

Deno.serve({ port: 8000, hostname: "0.0.0.0", reusePort: true }, async (req: Request): Promise<Response> => {
  markRequest();
  try {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method;

    if (path === "/graphql") return yoga.handle(req);

    for (const route of routes) {
      if (method !== route.method) continue;
      const matched = route.prefix ? path.startsWith(route.path) : path === route.path;
      if (matched) return await route.handler(req, url);
    }
    return json({ error: "not found" }, 404);
  } catch {
    return json({ error: "server error" }, 500);
  }
});
startGrpc();
