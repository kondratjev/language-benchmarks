import { jwtVerify, SignJWT } from "jose";
import { sendJson } from "./http.js";

const JWT_SECRET = "realworld-secret-2026-32-bytes-key";
const JWT_KEY = new TextEncoder().encode(JWT_SECRET);

export async function verifyJwt(auth) {
  if (typeof auth !== "string" || !auth.startsWith("Bearer ")) return null;
  try {
    const { payload } = await jwtVerify(auth.slice(7), JWT_KEY, {
      algorithms: ["HS256"],
    });
    if (typeof payload.sub !== "string" || payload.sub === "") return null;
    if (typeof payload.exp !== "number") return null;
    return payload.sub;
  } catch {
    return null;
  }
}

export async function signJwt() {
  return await new SignJWT({ sub: "bench" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime(4102444800)
    .setIssuedAt()
    .sign(JWT_KEY);
}

export async function authToken(req, res) {
  try {
    const token = await signJwt();
    return sendJson(res, 200, { token });
  } catch {
    return sendJson(res, 500, { error: "jwt error" });
  }
}

export async function authVerify(req, res) {
  const sub = await verifyJwt(req.headers.authorization);
  if (!sub) return sendJson(res, 401, { error: "unauthorized" });
  return sendJson(res, 200, { ok: true, sub });
}
