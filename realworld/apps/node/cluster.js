import cluster from "node:cluster";

if (cluster.isPrimary) {
  const workers = Number(process.env.WORKERS || 2);
  for (let i = 0; i < workers; i++) cluster.fork();
  cluster.on("exit", (_worker, code, signal) => {
    if (!signal && code !== 0) cluster.fork();
  });
} else {
  await import("./server.js");
}
