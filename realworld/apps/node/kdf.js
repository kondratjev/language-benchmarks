import argon2 from "argon2";
import bcrypt from "bcrypt";
import { readBody, sendJson } from "./http.js";

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 16384,
  timeCost: 2,
  parallelism: 1,
  saltLength: 16,
  hashLength: 32,
};
const ARGON2_PER_PROCESS = 4;
let argon2Active = 0;
const argon2Queue = [];
async function withArgon2(fn) {
  if (argon2Active >= ARGON2_PER_PROCESS) {
    await new Promise((resolve) => argon2Queue.push(resolve));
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

export async function password(req, res) {
  try {
    const body = JSON.parse((await readBody(req)).toString("utf8"));
    const pw = body && body.password;
    if (typeof pw !== "string" || pw === "") {
      return sendJson(res, 400, { error: "bad request" });
    }
    const hash = await bcrypt.hash(pw, 10);
    const ok = await bcrypt.compare(pw, hash);
    if (!ok) return sendJson(res, 500, { error: "server error" });
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    if (err instanceof SyntaxError) return sendJson(res, 400, { error: "bad request" });
    return sendJson(res, 500, { error: "server error" });
  }
}

export async function argon2Handler(req, res) {
  try {
    const body = JSON.parse((await readBody(req)).toString("utf8"));
    const pw = body && body.password;
    if (typeof pw !== "string" || pw === "") {
      return sendJson(res, 400, { error: "bad request" });
    }
    const ok = await withArgon2(async () => {
      const hash = await argon2.hash(pw, ARGON2_OPTIONS);
      return await argon2.verify(hash, pw);
    });
    if (!ok) return sendJson(res, 500, { error: "server error" });
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    if (err instanceof SyntaxError) return sendJson(res, 400, { error: "bad request" });
    return sendJson(res, 500, { error: "server error" });
  }
}
