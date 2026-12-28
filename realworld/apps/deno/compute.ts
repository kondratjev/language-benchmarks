import { createHash } from "node:crypto";
import { json } from "./http.ts";
import { sql } from "./db.ts";

const SLOW_BASE = Deno.env.get("SLOW_BASE") || "http://bench-slow:9000";

export async function largeJson(req: Request): Promise<Response> {
  const items = new Array(2000);
  for (let i = 0; i < 2000; i++) {
    items[i] = {
      id: i,
      name: `user-${i}`,
      email: `user-${i}@example.com`,
      active: i % 2 === 0,
      score: (i * 37) % 1000,
    };
  }
  if ((req.headers.get("accept-encoding") ?? "").includes("gzip")) {
    const stream = new Blob([JSON.stringify(items)]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Response(stream, {
      status: 200,
      headers: { "content-type": "application/json", "content-encoding": "gzip" },
    });
  }
  return json(items);
}

export async function parseItems(req: Request): Promise<Response> {
  const items = (await req.json()) as { value: number }[];
  if (!Array.isArray(items)) return json({ error: "bad request" }, 400);
  let sum = 0;
  for (const item of items) sum += item.value;
  return json({ count: items.length, sum });
}

export async function hashBody(req: Request): Promise<Response> {
  const hash = createHash("sha256");
  let bytes = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (value) {
        bytes += value.length;
        hash.update(value);
      }
      if (done) break;
    }
  }
  const hex = hash.digest("hex");
  return new Response(`{"sha256":"${hex}","bytes":${bytes}}`, {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

// RFC4180 parser: quoted fields, "" escapes, embedded commas/newlines, CRLF or LF.
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", inQ = false, atStart = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"' && atStart) { inQ = true; atStart = false; }
    else if (c === ",") { row.push(field); field = ""; atStart = true; }
    else if (c === "\r" || c === "\n") {
      row.push(field); rows.push(row); row = []; field = ""; atStart = true;
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else { field += c; atStart = false; }
  }
  if (inQ) throw new Error("unterminated quote");
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

function parseAndValidate(text: string): { data: [number, string, string, string][]; checksum: number } {
  const rows = parseCsv(text);
  const h = rows[0];
  if (!h || h.length !== 4 || h[0] !== "id" || h[1] !== "name" || h[2] !== "quote" || h[3] !== "note") throw new Error("bad header");
  let checksum = 0;
  const data: [number, string, string, string][] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length !== 4 || !/^-?\d+$/.test(r[0])) throw new Error("bad row");
    const id = Number(r[0]);
    checksum += id;
    data.push([id, r[1], r[2], r[3]]);
  }
  return { data, checksum };
}

function csvField(s: string): string {
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function csvExport(): Response {
  const parts = ["id,name,quote,note\r\n"];
  for (let i = 1; i <= 10000; i++) {
    const quote = i % 997 === 0 ? 'he said "hi, there"' : i % 991 === 0 ? "line1\nline2" : `quote-${i}`;
    const note = i % 991 === 0 ? "multi,part" : `note-${i}`;
    parts.push(`${i},${csvField(`user-${i}`)},${csvField(quote)},${csvField(note)}\r\n`);
  }
  return new Response(parts.join(""), {
    status: 200,
    headers: { "content-type": "text/csv; charset=utf-8" },
  });
}

export async function csvImport(req: Request): Promise<Response> {
  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: "bad request" }, 400); }
  const file = form.get("file");
  if (!file || typeof file === "string") return json({ error: "bad request" }, 400);
  let parsed: ReturnType<typeof parseAndValidate>;
  try { parsed = parseAndValidate(await (file as Blob).text()); } catch { return json({ error: "bad request" }, 400); }
  try {
    for (let off = 0; off < parsed.data.length; off += 1000) {
      const chunk = parsed.data.slice(off, off + 1000);
      const values: string[] = [], params: (number | string)[] = [];
      for (const [id, name, quote, note] of chunk) {
        values.push(`($${params.length + 1},$${params.length + 2},$${params.length + 3},$${params.length + 4})`);
        params.push(id, name, quote, note);
      }
      await sql.unsafe(`INSERT INTO csv_items(id,name,quote,note) VALUES ${values.join(",")} ON CONFLICT (id) DO NOTHING`, params as any);
    }
  } catch { return json({ error: "db error" }, 500); }
  return json({ rows: parsed.data.length, checksum: parsed.checksum });
}

export async function aggregate(): Promise<Response> {
  try {
    const results = await Promise.all(
      ["a", "b", "c"].map((n) =>
        fetch(`${SLOW_BASE}/${n}`).then((r) => r.json()),
      ),
    );
    const sum = results.reduce((acc, r) => acc + r.value, 0);
    return json({ ok: true, sum });
  } catch {
    return json({ error: "upstream error" }, 502);
  }
}
