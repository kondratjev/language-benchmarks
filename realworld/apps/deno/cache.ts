import { createClient } from "npm:redis@5.0.0";
import { json } from "./http.ts";
import { sql } from "./db.ts";

const redis = createClient({ url: Deno.env.get("REDIS_URL")! });
redis.on("error", () => {});
await redis.connect();

const CACHE_STATS_KEY = "cache:stats:db_queries";
const inflight = new Map<string, Promise<string | null>>();

export async function cacheRoute(_req: Request, url: URL): Promise<Response> {
  const code = decodeURIComponent(url.pathname.slice("/cache/".length));
  if (code === "stats") {
    try {
      const n = await redis.get(CACHE_STATS_KEY);
      return json({ db_queries: Number(n || 0) });
    } catch {
      return json({ error: "cache error" }, 500);
    }
  }
  const key = `cache:link:${code}`;
  try {
    const cached = await redis.get(key);
    if (cached !== null) return json({ code, url: cached });
    let p = inflight.get(code);
    if (!p) {
      p = (async () => {
        const rows = await sql`SELECT url FROM links WHERE code = ${code}`;
        await redis.incr(CACHE_STATS_KEY);
        if (rows.length === 0) return null;
        const url = rows[0].url as string;
        await redis.set(key, url, { PX: 100 });
        return url;
      })();
      inflight.set(code, p);
      p.finally(() => inflight.delete(code)).catch(() => {});
    }
    const url = await p;
    if (url === null) return json({ error: "not found" }, 404);
    return json({ code, url });
  } catch {
    return json({ error: "cache error" }, 500);
  }
}
