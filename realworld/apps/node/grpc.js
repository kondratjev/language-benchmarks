import grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import cluster from "node:cluster";
import path from "node:path";
import { fileURLToPath } from "node:url";

const protoPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "events.proto");
const pkg = protoLoader.loadSync(protoPath, {
  keepCase: true,
  longs: Number,
  enums: String,
  defaults: true,
});
const EventStream = grpc.loadPackageDefinition(pkg).bench.events.EventStream;

export function startGrpc() {
  // cluster.js forks 2 workers sharing :8000; only worker 1 binds :8001
  // (grpc-js has no reusePort), the other would EADDRINUSE.
  if (cluster.isWorker && cluster.worker.id !== 1) return;
  const server = new grpc.Server();
  server.addService(EventStream.service, {
    unary(call, callback) {
      const { id, n } = call.request;
      callback(null, { id, result: id * 31 + n });
    },
    upload(call, callback) {
      let count = 0;
      let sum = 0;
      call.on("data", (chunk) => {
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
    if (err) {
      console.error("grpc bind failed:", err.message);
      return;
    }
  });
}
