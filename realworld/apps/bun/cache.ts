import type { App } from "./http";
import { json } from "./http";

const CACHE_STATS_KEY = "cache:stats:db_queries";
const inflight = new Map<string, Promise<string | null>>();

export async function cacheStats(app: App): Promise<Response> {
  try {
    const n = await app.redis.get(CACHE_STATS_KEY);
    return json({ db_queries: Number(n || 0) });
  } catch {
    return json({ error: "cache error" }, 500);
  }
}

export async function cacheLink(app: App, code: string): Promise<Response> {
  const key = `cache:link:${code}`;
  try {
    const cached = await app.redis.get(key);
    if (cached !== null) return json({ code, url: cached });
    let p = inflight.get(code);
    if (!p) {
      p = (async () => {
        const rows = await app.sql`SELECT url FROM links WHERE code = ${code}`;
        await app.redis.incr(CACHE_STATS_KEY);
        if (rows.length === 0) return null;
        const url = rows[0].url as string;
        await app.redis.set(key, url, "PX", 100);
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
