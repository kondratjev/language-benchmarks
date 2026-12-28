import { Buffer } from "node:buffer";
import { deflateSync } from "node:zlib";

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function qrGfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >> 7) * 0x11d);
    if (y & (1 << i)) z ^= x;
  }
  return z & 0xff;
}
function qrDivisor(): number[] {
  const res = new Array(16).fill(0);
  res[15] = 1;
  let root = 1;
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 16; j++) {
      res[j] = qrGfMul(res[j], root);
      if (j + 1 < 16) res[j] ^= res[j + 1];
    }
    root = qrGfMul(root, 2);
  }
  return res;
}
function qrRemainder(data: number[], divisor: number[]): number[] {
  const res = new Array(16).fill(0);
  for (const b of data) {
    const factor = b ^ res[0];
    for (let i = 0; i < 15; i++) res[i] = res[i + 1];
    res[15] = 0;
    for (let i = 0; i < 16; i++) res[i] ^= qrGfMul(divisor[i], factor);
  }
  return res;
}
function qrCodewords(payload: Uint8Array): number[] {
  const bits = new Array(224).fill(0);
  let blen = 0;
  const appendBits = (v: number, n: number) => {
    for (let k = n - 1; k >= 0; k--) bits[blen++] = (v >> k) & 1;
  };
  appendBits(0x4, 4);
  appendBits(payload.length, 8);
  for (const b of payload) appendBits(b, 8);
  for (let t = 0; t < 4 && blen < 224; t++) bits[blen++] = 0;
  while (blen % 8 !== 0) bits[blen++] = 0;
  const dc = new Array(28).fill(0);
  const full = blen / 8;
  for (let i = 0; i < full; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    dc[i] = v;
  }
  const pads = [0xec, 0x11];
  for (let pos = full, k = 0; pos < 28; pos++, k++) dc[pos] = pads[k % 2];
  return dc.concat(qrRemainder(dc, qrDivisor()));
}
function buildQrMatrix(payloadStr: string): Uint8Array {
  const payload = Buffer.from(payloadStr, "utf8");
  const N = 25;
  const modules = new Uint8Array(N * N);
  const isFunc = new Uint8Array(N * N);
  const setFunc = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    modules[y * N + x] = dark ? 1 : 0;
    isFunc[y * N + x] = 1;
  };
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const adx = dx < 0 ? -dx : dx;
        const ady = dy < 0 ? -dy : dy;
        const dist = adx > ady ? adx : ady;
        setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  const alignment = (cx: number, cy: number) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const adx = dx < 0 ? -dx : dx;
        const ady = dy < 0 ? -dy : dy;
        const dist = adx > ady ? adx : ady;
        setFunc(cx + dx, cy + dy, dist !== 1);
      }
    }
  };
  const format = (mask: number) => {
    const data = mask;
    let rem = data;
    for (let k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i: number) => ((bits >> i) & 1) !== 0;
    for (let i = 0; i < 6; i++) setFunc(8, i, bit(i));
    setFunc(8, 7, bit(6));
    setFunc(8, 8, bit(7));
    setFunc(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setFunc(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setFunc(24 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setFunc(8, 25 - 15 + i, bit(i));
    setFunc(8, 25 - 8, true);
  };
  const cws = qrCodewords(payload);
  for (let i = 0; i < N; i++) {
    const even = i % 2 === 0;
    setFunc(6, i, even);
    setFunc(i, 6, even);
  }
  finder(3, 3);
  finder(21, 3);
  finder(3, 21);
  alignment(18, 18);
  format(0);
  const bitStream = new Uint8Array(352);
  let bpos = 0;
  for (const b of cws) {
    for (let k = 7; k >= 0; k--) bitStream[bpos++] = (b >> k) & 1;
  }
  let idx = 0;
  for (let right = 24; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < N; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? N - 1 - vert : vert;
        if (!isFunc[y * N + x] && idx < 352) {
          modules[y * N + x] = bitStream[idx++];
        }
      }
    }
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (!isFunc[y * N + x] && (x + y) % 2 === 0) {
        modules[y * N + x] ^= 1;
      }
    }
  }
  format(0);
  return modules;
}
async function qrPng(): Promise<Uint8Array> {
  const modules = buildQrMatrix("https://example.com/bench");
  const n = 25;
  const border = 4;
  const scale = 12;
  const dim = (n + border * 2) * scale;
  const rb = Math.ceil(dim / 8);
  const stride = 1 + rb;
  const tail = rb * 8 - dim;
  const white = Buffer.alloc(rb, 0xff);
  if (tail > 0) white[rb - 1] = (0xff << tail) & 0xff;
  const raw = Buffer.alloc(stride * dim);
  let y = 0;
  const putRows = (row: Buffer, count: number) => {
    for (let k = 0; k < count; k++, y++) {
      const off = y * stride;
      raw[off] = 0;
      row.copy(raw, off + 1);
    }
  };
  putRows(white, border * scale);
  const work = Buffer.alloc(rb);
  for (let my = 0; my < n; my++) {
    white.copy(work);
    for (let mx = 0; mx < n; mx++) {
      if (!modules[my * n + mx]) continue;
      const start = (border + mx) * scale;
      for (let x = start; x < start + scale; x++) {
        work[x >> 3] &= ~(0x80 >> (x & 7));
      }
    }
    putRows(work, scale);
  }
  putRows(white, border * scale);
  const pngChunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const cr = Buffer.alloc(4);
    cr.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, cr]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(dim, 0);
  ihdr.writeUInt32BE(dim, 4);
  ihdr[8] = 1;
  ihdr[9] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 1 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export async function qr(): Promise<Response> {
  const png = await qrPng();
  return new Response(png as BodyInit, {
    status: 200,
    headers: { "content-type": "image/png", "content-length": String(png.length) },
  });
}
