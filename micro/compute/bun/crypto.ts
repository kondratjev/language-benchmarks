import {
  createHash,
  createCipheriv,
  createDecipheriv,
  createHmac,
  createPrivateKey,
  createPublicKey,
  sign as edSign,
  verify as edVerify,
} from "node:crypto";

const HASH_BYTES = 64 * 1024 * 1024;
const HASH_PASSES = 4;
const ED_ITERS = 10_000;
const ED_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const HMAC_ITERS = 20_000;
const HMAC_MSG_BYTES = 4096;
const AES_ITERS = 20_000;
const AES_MSG_BYTES = 4096;

export function fnv1a(buf: Uint8Array, passes: number): number {
  let h = 2166136261 >>> 0;
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < buf.length; i++) {
      h ^= buf[i];
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h >>> 0;
}

export function sha256Bench(input: Uint8Array): string {
  return createHash("sha256").update(input).digest("hex");
}

export function ed25519Bench(): [string, number] {
  const seed = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) seed[i] = i;
  const privateKey = createPrivateKey({
    key: Buffer.concat([ED_PKCS8_PREFIX, seed]),
    format: "der",
    type: "pkcs8",
  });
  const publicKey = createPublicKey(privateKey);
  const msg = Buffer.alloc(64);
  for (let i = 0; i < 64; i++) msg[i] = (i * 7 + 3) & 0xff;
  const start = performance.now();
  let sig = Buffer.alloc(64);
  for (let i = 0; i < ED_ITERS; i++) {
    sig = edSign(null, msg, privateKey);
    if (!edVerify(null, msg, publicKey, sig)) throw new Error("verify failed");
  }
  return [String(sig.readUInt32BE(0)), performance.now() - start];
}

export function hmacBench(): [string, number] {
  const key = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) key[i] = (i * 7 + 3) & 0xff;
  const msg = Buffer.alloc(HMAC_MSG_BYTES);
  for (let i = 0; i < HMAC_MSG_BYTES; i++) msg[i] = (i * 31 + 7) & 0xff;
  let digest: Buffer = Buffer.alloc(0);
  const t = performance.now();
  for (let it = 0; it < HMAC_ITERS; it++) {
    const h = createHmac("sha256", key);
    h.update(msg);
    digest = h.digest();
  }
  return [digest.toString("hex"), performance.now() - t];
}

export function aesGcmBench(): [string, number] {
  const key = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) key[i] = (i * 7 + 3) & 0xff;
  const nonce = Buffer.alloc(12);
  for (let i = 0; i < 12; i++) nonce[i] = (i * 3 + 11) & 0xff;
  const msg = Buffer.alloc(AES_MSG_BYTES);
  for (let i = 0; i < AES_MSG_BYTES; i++) msg[i] = (i * 31 + 7) & 0xff;
  const aad = Buffer.from("bench-aad-000001");
  let tag = Buffer.alloc(16);
  const t = performance.now();
  for (let it = 0; it < AES_ITERS; it++) {
    nonce.writeUInt32BE(it, 8);
    const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
    cipher.setAAD(aad);
    const ct = Buffer.concat([cipher.update(msg), cipher.final()]);
    tag = cipher.getAuthTag();
    const decipher = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
    if (pt.length !== msg.length || pt[0] !== msg[0] || pt[pt.length - 1] !== msg[msg.length - 1]) {
      throw new Error("aes failed");
    }
  }
  return [tag.toString("hex"), performance.now() - t];
}

export { HASH_BYTES, HASH_PASSES };
