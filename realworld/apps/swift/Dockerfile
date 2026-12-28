FROM swift:6.2 AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
        libargon2-dev libcrypt-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY Package.swift Package.resolved* ./
RUN swift package resolve
COPY Sources ./Sources
COPY events.proto ./
RUN swift build -c release --product App

FROM swift:6.2-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
        libargon2-1 libcrypt1 ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/.build/release/App /app/app
COPY events.proto ./
EXPOSE 8000 8001
CMD ["/app/app"]
