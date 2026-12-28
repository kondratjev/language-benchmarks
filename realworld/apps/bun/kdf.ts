import { json } from "./http";

const ARGON2_PER_PROCESS = 4;
let argon2Active = 0;
const argon2Queue: Array<() => void> = [];

async function withArgon2<T>(fn: () => Promise<T>): Promise<T> {
  if (argon2Active >= ARGON2_PER_PROCESS) {
    await new Promise<void>((resolve) => argon2Queue.push(resolve));
  } else {
    argon2Active++;
  }
  try {
    return await fn();
  } finally {
    const next = argon2Queue.shift();
    if (next) next();
    else argon2Active--;
  }
}

export async function password(req: Request): Promise<Response> {
  let body: { password?: unknown };
  try {
    body = (await req.json()) as { password?: unknown };
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const pw = body && body.password;
  if (typeof pw !== "string" || pw === "") {
    return json({ error: "bad request" }, 400);
  }
  try {
    const hash = await Bun.password.hash(pw, { algorithm: "bcrypt", cost: 10 });
    const ok = await Bun.password.verify(pw, hash);
    if (!ok) return json({ error: "server error" }, 500);
    return json({ ok: true });
  } catch {
    return json({ error: "server error" }, 500);
  }
}

export async function argon2(req: Request): Promise<Response> {
  let body: { password?: unknown };
  try {
    body = (await req.json()) as { password?: unknown };
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const pw = body && body.password;
  if (typeof pw !== "string" || pw === "") {
    return json({ error: "bad request" }, 400);
  }
  try {
    const ok = await withArgon2(async () => {
      const hash = await Bun.password.hash(pw, {
        algorithm: "argon2id",
        memoryCost: 16384,
        timeCost: 2,
        parallelism: 1,
      } as Bun.Password.Argon2Algorithm);
      // Bun.password has no parallelism option in 1.5; enforce p=1 via the PHC header.
      if (!hash.startsWith("$argon2id$v=19$m=16384,t=2,p=1$")) return false;
      return await Bun.password.verify(pw, hash);
    });
    if (!ok) return json({ error: "server error" }, 500);
    return json({ ok: true });
  } catch {
    return json({ error: "server error" }, 500);
  }
}
