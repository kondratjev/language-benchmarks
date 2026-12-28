FROM denoland/deno:alpine
WORKDIR /app
COPY server.ts hash_worker.ts http.ts db.ts cache.ts auth.ts media.ts compute.ts qr.ts kdf.ts grpc.ts graphql.ts events.proto ./
RUN deno cache server.ts hash_worker.ts http.ts db.ts cache.ts auth.ts media.ts compute.ts qr.ts kdf.ts grpc.ts graphql.ts
EXPOSE 8000 8001
# Respawning supervisor: a process OOM-killed during KDF bursts (hash-wasm
# memory growth) must come back instead of silently halving the app.
CMD ["sh", "-c", "while true; do deno run --v8-flags=--expose-gc -A --unstable-net server.ts; sleep 1; done & while true; do deno run --v8-flags=--expose-gc -A --unstable-net server.ts; sleep 1; done & wait"]
