FROM oven/bun:1-alpine
WORKDIR /app
COPY package.json ./
RUN bun install --production
COPY server.ts http.ts db.ts cache.ts auth.ts media.ts compute.ts qr.ts kdf.ts grpc.ts graphql.ts events.proto ./
EXPOSE 8000 8001
CMD ["sh", "-c", "bun run server.ts & bun run server.ts & wait"]
