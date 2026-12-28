// @ts-nocheck
import grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// AOT-compiled binary resolves import.meta.url into $bunfs; cwd has the file.
const candidates = [
  path.join(process.cwd(), "events.proto"),
  path.join(path.dirname(fileURLToPath(import.meta.url)), "events.proto"),
];
const protoPath = candidates.find((c) => existsSync(c)) ?? candidates[0];
const pkg = protoLoader.loadSync(protoPath, {
  keepCase: true,
  longs: Number,
  enums: String,
  defaults: true,
});
const EventStream = grpc.loadPackageDefinition(pkg).bench.events.EventStream;

export function startGrpc() {
  const server = new grpc.Server();
  server.addService(EventStream.service, {
    unary(call, callback) {
      const { id, n } = call.request;
      callback(null, { id, result: id * 31 + n });
    },
    upload(call, callback) {
      let count = 0;
      let sum = 0;
      call.on("data", (chunk: { n: number }) => {
        count++;
        sum += Number(chunk.n);
      });
      call.on("end", () => callback(null, { count, sum }));
    },
    subscribe(call) {
      let tick = 0;
      const send = () => {
        try {
          call.write({ tick: tick++ });
        } catch {
          clearInterval(timer);
        }
      };
      send();
      const timer = setInterval(send, 250);
      call.on("cancelled", () => clearInterval(timer));
    },
  });
  server.bindAsync("0.0.0.0:8001", grpc.ServerCredentials.createInsecure(), (err) => {
    // CMD runs 2 processes (reusePort for HTTP); loser of :8001 race just logs.
    if (err) {
      console.error("grpc bind failed:", err.message);
      return;
    }
  });
}
