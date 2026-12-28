import { jwtVerify, SignJWT } from "jose";
import { json } from "./http";

const JWT_SECRET = "realworld-secret-2026-32-bytes-key";
const JWT_KEY = new TextEncoder().encode(JWT_SECRET);

export async function verifyJwt(auth: string | null): Promise<string | null> {
  if (!auth || !auth.startsWith("Bearer ")) return null;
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

export async function signJwt(): Promise<string> {
  return await new SignJWT({ sub: "bench" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime(4102444800)
    .setIssuedAt()
    .sign(JWT_KEY);
}

export async function authToken(): Promise<Response> {
  try {
    const token = await signJwt();
    return json({ token });
  } catch {
    return json({ error: "jwt error" }, 500);
  }
}

export async function authVerify(req: Request): Promise<Response> {
  const sub = await verifyJwt(req.headers.get("authorization"));
  if (!sub) return json({ error: "unauthorized" }, 401);
  return json({ ok: true, sub });
}
