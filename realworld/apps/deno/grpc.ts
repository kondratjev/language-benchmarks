// @ts-nocheck
import grpc from "npm:@grpc/grpc-js";
import * as protoLoader from "npm:@grpc/proto-loader";

const protoPath = decodeURIComponent(new URL("./events.proto", import.meta.url).pathname);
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
