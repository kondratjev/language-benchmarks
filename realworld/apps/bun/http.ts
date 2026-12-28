import type { SQL } from "bun";

export interface App {
  sql: SQL;
  redis: Bun.RedisClient;
  s3: Bun.S3Client;
  uploadFds: number[][];
  linkCounter: number;
  uploadCounter: number;
  mediaCounter: number;
}

export function json(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json" },
  });
}
