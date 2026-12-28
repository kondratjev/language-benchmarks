import { Buffer } from "node:buffer";
import {
  brotliCompressSync,
  brotliDecompressSync,
  constants as zlibConstants,
  gzipSync,
  gunzipSync,
} from "node:zlib";

export const GZIP_BYTES = 65536;
const GZIP_ITERS = 200;
const BROTLI_ITERS = 200;
export const GZIP_PATTERN = "the quick brown fox jumps over the lazy dog 0123456789\n";

export function brotliBench(input: Uint8Array): [number, number, Uint8Array] {
  const opts = {
    params: {
      [zlibConstants.BROTLI_PARAM_QUALITY]: 4,
      [zlibConstants.BROTLI_PARAM_LGWIN]: 22,
      [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_GENERIC,
    },
  };
  let acc = 0;
  let size = 0;
  let out = new Uint8Array(0);
  for (let i = 0; i < BROTLI_ITERS; i++) {
    const compressed = brotliCompressSync(input, opts);
    out = brotliDecompressSync(compressed);
    acc += out.length;
    size = compressed.length;
  }
  return [acc, size, out];
}

export function gzipBench(input: Uint8Array): [number, number, Uint8Array] {
  let acc = 0;
  let size = 0;
  let out = new Uint8Array(0);
  for (let i = 0; i < GZIP_ITERS; i++) {
    const compressed = gzipSync(input, { level: 6 });
    out = gunzipSync(compressed);
    acc += out.length;
    size = compressed.length;
  }
  return [acc, size, out];
}
