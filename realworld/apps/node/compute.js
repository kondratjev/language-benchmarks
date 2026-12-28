import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import Busboy from "busboy";
import { readBody, sendJson } from "./http.js";
import { sql } from "./db.js";

const SLOW_BASE = process.env.SLOW_BASE || "http://bench-slow:9000";

export async function largeJson(req, res) {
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
  if ((req.headers["accept-encoding"] ?? "").includes("gzip")) {
    const body = gzipSync(JSON.stringify(items));
    res.writeHead(200, {
      "content-type": "application/json",
      "content-encoding": "gzip",
      "content-length": body.length,
    });
    res.end(body);
    return;
  }
  return sendJson(res, 200, items);
}

export async function parse(req, res) {
  try {
    const items = JSON.parse((await readBody(req)).toString("utf8"));
    if (!Array.isArray(items)) return sendJson(res, 400, { error: "bad request" });
    let sum = 0;
    for (const item of items) sum += item.value;
    return sendJson(res, 200, { count: items.length, sum });
  } catch {
    return sendJson(res, 400, { error: "bad request" });
  }
}

export async function hashBody(req, res) {
  const buf = await readBody(req);
  const hex = createHash("sha256").update(buf).digest("hex");
  const body = `{"sha256":"${hex}","bytes":${buf.length}}`;
  res.writeHead(200, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

// RFC4180 parser: quoted fields, "" escapes, embedded commas/newlines, CRLF or LF.
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", inQ = false, atStart = true;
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

function parseAndValidate(text) {
  const rows = parseCsv(text);
  const h = rows[0];
  if (!h || h.length !== 4 || h[0] !== "id" || h[1] !== "name" || h[2] !== "quote" || h[3] !== "note") throw new Error("bad header");
  let checksum = 0;
  const data = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length !== 4 || !/^-?\d+$/.test(r[0])) throw new Error("bad row");
    const id = Number(r[0]);
    checksum += id;
    data.push([id, r[1], r[2], r[3]]);
  }
  return { data, checksum };
}

function csvField(s) {
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function csvExport(req, res) {
  const parts = ["id,name,quote,note\r\n"];
  for (let i = 1; i <= 10000; i++) {
    const quote = i % 997 === 0 ? 'he said "hi, there"' : i % 991 === 0 ? "line1\nline2" : `quote-${i}`;
    const note = i % 991 === 0 ? "multi,part" : `note-${i}`;
    parts.push(`${i},${csvField(`user-${i}`)},${csvField(quote)},${csvField(note)}\r\n`);
  }
  const body = parts.join("");
  res.writeHead(200, { "content-type": "text/csv; charset=utf-8", "content-length": Buffer.byteLength(body) });
  res.end(body);
}

export async function csvImport(req, res) {
  let buf = null;
  try {
    buf = await new Promise((resolve, reject) => {
      const bb = Busboy({ headers: req.headers, limits: { files: 1, fileSize: 16 * 1024 * 1024 } });
      const chunks = [];
      let found = false;
      bb.on("file", (name, stream) => {
        if (name !== "file") { stream.resume(); return; }
        found = true;
        stream.on("data", (c) => chunks.push(c));
        stream.on("error", reject);
      });
      bb.on("close", () => resolve(found ? Buffer.concat(chunks) : null));
      bb.on("error", reject);
      req.pipe(bb);
    });
  } catch { return sendJson(res, 400, { error: "bad request" }); }
  if (!buf) return sendJson(res, 400, { error: "bad request" });
  let parsed;
  try { parsed = parseAndValidate(buf.toString("utf8")); } catch { return sendJson(res, 400, { error: "bad request" }); }
  try {
    for (let off = 0; off < parsed.data.length; off += 1000) {
      const chunk = parsed.data.slice(off, off + 1000);
      const values = [], params = [];
      for (const [id, name, quote, note] of chunk) {
        values.push(`($${params.length + 1},$${params.length + 2},$${params.length + 3},$${params.length + 4})`);
        params.push(id, name, quote, note);
      }
      await sql.unsafe(`INSERT INTO csv_items(id,name,quote,note) VALUES ${values.join(",")} ON CONFLICT (id) DO NOTHING`, params);
    }
  } catch { return sendJson(res, 500, { error: "db error" }); }
  return sendJson(res, 200, { rows: parsed.data.length, checksum: parsed.checksum });
}

export async function aggregate(req, res) {
  try {
    const results = await Promise.all(
      ["a", "b", "c"].map((n) => fetch(`${SLOW_BASE}/${n}`).then((r) => r.json())),
    );
    const sum = results.reduce((acc, r) => acc + r.value, 0);
    return sendJson(res, 200, { ok: true, sum });
  } catch {
    return sendJson(res, 502, { error: "upstream error" });
  }
}
