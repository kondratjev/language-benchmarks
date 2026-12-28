export function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

export function sendPng(res, buf) {
  res.writeHead(200, { "content-type": "image/png", "content-length": buf.length });
  res.end(buf);
}

export async function readBody(req) {
  const lenHeader = req.headers["content-length"];
  const len = lenHeader ? Number(lenHeader) : 0;
  if (Number.isInteger(len) && len > 0) {
    const buf = Buffer.allocUnsafe(len);
    let off = 0;
    for await (const chunk of req) {
      const b = chunk;
      b.copy(buf, off);
      off += b.length;
    }
    return off === len ? buf : buf.subarray(0, off);
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}
