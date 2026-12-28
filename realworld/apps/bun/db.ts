import type { App } from "./http";
import { json } from "./http";

export async function getLink(app: App, path: string): Promise<Response> {
  const code = decodeURIComponent(path.slice("/links/".length));
  try {
    const rows = await app.sql`SELECT code, url FROM links WHERE code = ${code}`;
    if (rows.length === 0) return json({ error: "not found" }, 404);
    return json({ code: rows[0].code, url: rows[0].url });
  } catch {
    return json({ error: "db error" }, 500);
  }
}

export async function queries(app: App, url: URL): Promise<Response> {
  const rawCount = Number(url.searchParams.get("count") || 20);
  const count = Math.min(100, Math.max(1, Number.isFinite(rawCount) ? Math.trunc(rawCount) : 20));
  let conn!: Awaited<ReturnType<App["sql"]["reserve"]>>;
  try {
    conn = await app.sql.reserve();
    const codes = Array.from({ length: count }, (_, i) => `code-${String(i + 1).padStart(4, "0")}`);
    const rows = await Promise.all(codes.map((code) => conn`SELECT url FROM links WHERE code = ${code}`));
    let sum = 0;
    for (const r of rows) {
      if (!r.length) return json({ error: "not found" }, 404);
      sum += r[0].url.length;
    }
    return json({ count, sum });
  } catch {
    return json({ error: "db error" }, 500);
  } finally {
    if (conn) conn.release();
  }
}

export async function transfer(app: App, req: Request): Promise<Response> {
  let body: { from?: unknown; to?: unknown; amount?: unknown };
  try {
    body = (await req.json()) as { from?: unknown; to?: unknown; amount?: unknown };
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const from = body.from;
  const to = body.to;
  const amount = body.amount;
  if (
    typeof from !== "number" || !Number.isInteger(from) || from < 1 || from > 10 ||
    typeof to !== "number" || !Number.isInteger(to) || to < 1 || to > 10 ||
    from === to || typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0
  ) {
    return json({ error: "bad request" }, 400);
  }
  try {
    const ok = await app.sql.begin(async (tx: any) => {
      const a = Math.min(from, to);
      const b = Math.max(from, to);
      const ra = await tx`SELECT balance FROM accounts WHERE id = ${a} FOR UPDATE`;
      const rb = await tx`SELECT balance FROM accounts WHERE id = ${b} FOR UPDATE`;
      const balFrom = Number(from === a ? ra[0].balance : rb[0].balance);
      if (balFrom < amount) return false;
      await tx`UPDATE accounts SET balance = balance - ${amount} WHERE id = ${from}`;
      await tx`UPDATE accounts SET balance = balance + ${amount} WHERE id = ${to}`;
      return true;
    });
    if (!ok) return json({ error: "insufficient" }, 400);
    return json({ ok: true });
  } catch {
    return json({ error: "db error" }, 500);
  }
}

export async function createLink(app: App, req: Request): Promise<Response> {
  const body = (await req.json()) as { url?: string };
  if (!body || typeof body.url !== "string" || body.url === "") {
    return json({ error: "bad request" }, 400);
  }
  try {
    const code = `gen-${process.pid}-${++app.linkCounter}`;
    await app.sql`INSERT INTO links(code, url) VALUES (${code}, ${body.url})`;
    return json({ ok: true });
  } catch {
    return json({ error: "db error" }, 500);
  }
}

export async function topLinks(app: App): Promise<Response> {
  try {
    const rows = await app.sql`
      SELECT l.id::int AS id, l.code, l.url, s.clicks::int AS clicks, s.updated_at::int AS updated_at
      FROM links l JOIN link_stats s ON s.link_id = l.id
      ORDER BY s.clicks DESC, l.id ASC LIMIT 100`;
    return json(rows);
  } catch {
    return json({ error: "db error" }, 500);
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function fortunes(app: App): Promise<Response> {
  try {
    const rows = await app.sql`SELECT id, message FROM fortunes`;
    const all = [...rows, { id: 0, message: "Additional fortune added at request time." }];
    all.sort((a: any, b: any) => (a.message < b.message ? -1 : a.message > b.message ? 1 : 0));
    const body =
      `<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>` +
      all.map((r: any) => `<tr><td>${r.id}</td><td>${escapeHtml(r.message)}</td></tr>`).join("") +
      `</table></body></html>`;
    return new Response(body, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  } catch {
    return json({ error: "db error" }, 500);
  }
}

const pad2 = (n: number, w: number): string => String(n).padStart(w, "0");
function fmtDate(v: any): string {
  if (v instanceof Date) return `${pad2(v.getUTCFullYear(), 4)}-${pad2(v.getUTCMonth() + 1, 2)}-${pad2(v.getUTCDate(), 2)}`;
  return String(v).slice(0, 10);
}
function fmtTs(v: any): string {
  if (v instanceof Date) return `${fmtDate(v)}T${pad2(v.getUTCHours(), 2)}:${pad2(v.getUTCMinutes(), 2)}:${pad2(v.getUTCSeconds(), 2)}.${pad2(v.getUTCMilliseconds(), 3)}`;
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
  if (m) return `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${(m[5] || "").padEnd(3, "0").slice(0, 3)}`;
  return fmtTs(new Date(String(v)));
}
function fmtTstz(v: any): string {
  if (v instanceof Date) return v.toISOString();
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? String(v) : d.toISOString();
}
function hexBytes(v: any): string {
  if (typeof v === "string") return v.startsWith("\\x") ? v.slice(2).toLowerCase() : v;
  let hex = "";
  for (const b of v) hex += Number(b).toString(16).padStart(2, "0");
  return hex;
}
function arrJson(v: any): string {
  return JSON.stringify(Array.isArray(v) ? v : Object.values(v || {}));
}

export async function pgTypes(app: App): Promise<Response> {
  try {
    const rows = await app.sql`
      SELECT i::smallint AS c0, i::integer AS c1, ((1234567890123)::bigint + i) AS c2,
        (12345.670)::numeric(14,3) AS c3, 1.5::real AS c4, -0.125::double precision AS c5, true AS c6,
        ('txt-' || i::text) AS c7, (('vc-' || i::text)::varchar(20)) AS c8, 'ab'::char(8) AS c9,
        'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid AS c10,
        date '2024-02-29' AS c11, timestamp '2024-02-29 12:34:56.789' AS c12,
        timestamptz '2024-02-29 12:34:56.789+00' AS c13,
        '{"k":1,"arr":[1,2],"s":"é"}'::jsonb AS c14,
        ARRAY[1,-2,i]::integer[] AS c15, ARRAY['a','b,c','d"e']::text[] AS c16,
        '\\xdeadbeef'::bytea AS c17
      FROM generate_series(1, ${50}) AS i`;
    const body =
      "[" +
      (rows as any[])
        .map(
          (r: any) =>
            `{"i2":${r.c0},"i4":${r.c1},"i8":${typeof r.c2 === "bigint" ? r.c2.toString() : String(r.c2)},"num":${typeof r.c3 === "string" ? r.c3 : Number(r.c3).toFixed(3)},"f4":${JSON.stringify(r.c4)},"f8":${JSON.stringify(r.c5)},"b":${JSON.stringify(!!r.c6)},"txt":${JSON.stringify(r.c7)},"vc":${JSON.stringify(r.c8)},"bp":${JSON.stringify(String(r.c9))},"uu":${JSON.stringify(String(r.c10).toLowerCase())},"d":${JSON.stringify(fmtDate(r.c11))},"ts":${JSON.stringify(fmtTs(r.c12))},"tstz":${JSON.stringify(fmtTstz(r.c13))},"js":${typeof r.c14 === "string" ? JSON.stringify(JSON.parse(r.c14)) : JSON.stringify(r.c14)},"ia":${arrJson(r.c15)},"ta":${arrJson(r.c16)},"by":${JSON.stringify("\\x" + hexBytes(r.c17))}}`,
        )
        .join(",") +
      "]\n";
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  } catch {
    return json({ error: "db error" }, 500);
  }
}

export async function rangeScan(app: App, url: URL): Promise<Response> {
  const rawStart = url.searchParams.get("start");
  const rawLen = url.searchParams.get("len");
  let start = 1;
  if (rawStart !== null && rawStart !== "" && /^[+-]?\d+$/.test(rawStart)) start = parseInt(rawStart, 10);
  let length = 20;
  if (rawLen !== null && rawLen !== "" && /^[+-]?\d+$/.test(rawLen)) length = parseInt(rawLen, 10);
  if (start < 1) start = 1;
  if (length < 1) length = 1;
  if (length > 100) length = 100;
  try {
    const rows = await app.sql`SELECT id, code, url FROM links WHERE id >= ${start} ORDER BY id LIMIT ${length}`;
    const body =
      "[" +
      (rows as any[]).map((r: any) => `{"id":${r.id},"code":${JSON.stringify(r.code)},"url":${JSON.stringify(r.url)}}`).join(",") +
      "]\n";
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  } catch {
    return json({ error: "db error" }, 500);
  }
}

export async function batchWrite(app: App, req: Request): Promise<Response> {
  let parsed: { count?: number };
  try {
    parsed = (await req.json()) as { count?: number };
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const count = Number(parsed && parsed.count);
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    return json({ error: "bad request" }, 400);
  }
  const values: string[] = [];
  const params: (number | string)[] = [];
  for (let i = 0; i < count; i++) {
    values.push(`($${params.length + 1},$${params.length + 2})`);
    params.push(i, `batch-${i}-${"x".repeat(32)}`);
  }
  try {
    await app.sql.unsafe(`INSERT INTO batch_items(n, payload) VALUES ${values.join(",")}`, params);
  } catch {
    return json({ error: "db error" }, 500);
  }
  return json({ ok: true, rows: count });
}
