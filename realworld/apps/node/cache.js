import { createClient } from "redis";
import { sendJson } from "./http.js";
import { sql } from "./db.js";

const redis = createClient({ url: process.env.REDIS_URL });
redis.on("error", () => {});
await redis.connect();

const CACHE_STATS_KEY = "cache:stats:db_queries";
const inflight = new Map();

export async function cacheRoute(req, res, { path }) {
  const code = decodeURIComponent(path.slice("/cache/".length));
  if (code === "stats") {
    try {
      const n = await redis.get(CACHE_STATS_KEY);
      return sendJson(res, 200, { db_queries: Number(n || 0) });
    } catch {
      return sendJson(res, 500, { error: "cache error" });
    }
  }
  const key = `cache:link:${code}`;
  try {
    const cached = await redis.get(key);
    if (cached !== null) return sendJson(res, 200, { code, url: cached });
    let p = inflight.get(code);
    if (!p) {
      p = (async () => {
        const rows = await sql`SELECT url FROM links WHERE code = ${code}`;
        await redis.incr(CACHE_STATS_KEY);
        if (rows.length === 0) return null;
        const url = rows[0].url;
        await redis.set(key, url, { PX: 100 });
        return url;
      })();
      inflight.set(code, p);
      p.finally(() => inflight.delete(code)).catch(() => {});
    }
    const url = await p;
    if (url === null) return sendJson(res, 404, { error: "not found" });
    return sendJson(res, 200, { code, url });
  } catch {
    return sendJson(res, 500, { error: "cache error" });
  }
}
