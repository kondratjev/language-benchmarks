// @ts-nocheck
import { argon2id, bcrypt, bcryptVerify } from "npm:hash-wasm@4.12.0";

self.onmessage = async (e: MessageEvent) => {
  const { id, type, password } = e.data;
  try {
    if (type === "bcrypt") {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await bcrypt({ password, salt, costFactor: 10, outputType: "encoded" });
      const ok = await bcryptVerify({ password, hash });
      self.postMessage({ id, ok });
    } else {
      const PREFIX = "$argon2id$v=19$m=16384,t=2,p=1$";
      const toB64 = (bytes: Uint8Array) => {
        let s = "";
        for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        return btoa(s).replace(/=+$/, "");
      };
      const fromB64 = (s: string) => {
        const bin = atob(s);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      };
      const args = (salt: Uint8Array) => ({
        password,
        salt,
        parallelism: 1,
        iterations: 2,
        memorySize: 16384,
        hashLength: 32,
        outputType: "binary",
      });
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await argon2id(args(salt));
      const encoded = PREFIX + toB64(salt) + "$" + toB64(key);
      let ok = false;
      if (encoded.startsWith(PREFIX)) {
        const parts = encoded.split("$");
        if (parts.length === 6) {
          const salt2 = fromB64(parts[4]);
          const expected = fromB64(parts[5]);
          if (salt2.length === 16 && expected.length === 32) {
            const actual = await argon2id(args(salt2));
            ok = actual.length === expected.length;
            if (ok) {
              for (let i = 0; i < actual.length; i++) {
                if (actual[i] !== expected[i]) { ok = false; break; }
              }
            }
          }
        }
      }
      self.postMessage({ id, ok });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err) });
  } finally {
    // hash-wasm allocates a fresh WASM memory per argon2 call; release it between jobs.
    globalThis.gc?.();
  }
};
