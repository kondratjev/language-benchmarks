FROM node:26-alpine
WORKDIR /app
COPY package.json ./
RUN apk add --no-cache python3 make g++ && npm install --omit=dev
COPY server.js cluster.js http.js db.js cache.js auth.js media.js compute.js qr.js kdf.js grpc.js graphql.js events.proto ./
EXPOSE 8000 8001
CMD ["node", "cluster.js"]
