# syntax=docker/dockerfile:1

FROM alpine:3.20 AS hyperfine
ARG TARGETARCH
ARG HYPERFINE_VERSION=2.0.0
RUN apk add --no-cache curl tar && \
    case "$TARGETARCH" in \
      arm64) A=aarch64 ;; \
      *) A=x86_64 ;; \
    esac && \
    curl -fsSL "https://github.com/sharkdp/hyperfine/releases/download/v${HYPERFINE_VERSION}/hyperfine-v${HYPERFINE_VERSION}-${A}-unknown-linux-musl.tar.gz" -o /tmp/hf.tgz && \
    tar -xzf /tmp/hf.tgz -C /tmp && \
    install -m 0755 "/tmp/hyperfine-v${HYPERFINE_VERSION}-${A}-unknown-linux-musl/hyperfine" /usr/local/bin/hyperfine

FROM golang:1.27-alpine AS go-build
WORKDIR /src
COPY compute/go/go.mod compute/go/go.sum ./
RUN go mod download
COPY compute/go/*.go ./
RUN CGO_ENABLED=0 go build -o /out/compute_go .

FROM alpine:3.20 AS go
COPY --from=go-build /out/compute_go /app/compute_go
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
ENTRYPOINT []

FROM rust:1.100-slim AS rust-build
RUN apt-get update && apt-get install -y --no-install-recommends gcc perl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY compute/rust/Cargo.toml compute/rust/Cargo.lock ./
RUN mkdir src && echo 'fn main(){}' > src/main.rs && cargo build --release --quiet
COPY compute/rust/src ./src
RUN touch src/main.rs && cargo build --release --quiet

FROM debian:bookworm-slim AS rust
COPY --from=rust-build /src/target/release/rust_compute /app/rust_compute
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
ENTRYPOINT []

FROM node:26-alpine AS node
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY compute/node/bench.ts compute/node/math.ts compute/node/crypto.ts compute/node/text.ts compute/node/compression.ts compute/node/runtime.ts ./
ENTRYPOINT []

FROM oven/bun:1-alpine AS bun
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production
COPY compute/bun/ ./
ENTRYPOINT []

FROM oven/bun:1-alpine AS bun-build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production
COPY compute/bun/ ./
RUN bun compile --trim --no-compile-function-source --obfuscate bench.ts --outfile bench-aot

FROM alpine:3.20 AS bun-aot
RUN apk add --no-cache libstdc++ libgcc
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
COPY --from=bun-build /app/bench-aot /app/bench-aot
ENTRYPOINT []

FROM denoland/deno:alpine AS deno
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
COPY compute/deno/bench.ts compute/deno/math.ts compute/deno/crypto.ts compute/deno/text.ts compute/deno/compression.ts compute/deno/runtime.ts ./
RUN deno cache bench.ts && chmod -R a+rX /deno-dir
ENTRYPOINT []

FROM elixir:1.19-alpine AS elixir-build
ENV MIX_ENV=prod
RUN apk add --no-cache build-base && mix local.hex --force && mix local.rebar --force
WORKDIR /src
COPY compute/elixir/mix.exs compute/elixir/mix.lock ./
RUN mix deps.get --only prod && mix deps.compile && mkdir -p /out && cp -rL /src/_build/prod/lib /out/lib

FROM elixir:1.19-alpine AS elixir
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
COPY --from=elixir-build /out/lib /app/lib
COPY compute/elixir/bench.exs compute/elixir/math.exs compute/elixir/crypto.exs compute/elixir/text.exs compute/elixir/compression.exs compute/elixir/runtime.exs /app/
ENV ERL_LIBS="/app/lib"
WORKDIR /app
ENTRYPOINT []

FROM python:3.15-slim AS python
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
RUN pip install --no-cache-dir msgpack cryptography brotli jsonschema
WORKDIR /app
COPY compute/python/bench.py compute/python/math_bench.py compute/python/crypto.py compute/python/text.py compute/python/compression_bench.py compute/python/runtime.py ./
ENTRYPOINT []

FROM dunglas/frankenphp:1-php8.6-alpine AS php
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
RUN install-php-extensions gmp
# PHP 8.6 images ship no pecl; msgpack 3.0.1 (latest PECL) fails to compile on 8.6 — upstream master pinned below has the PHP 8.6 fix.
RUN apk add --no-cache --virtual .build-deps autoconf g++ make curl \
    && cd /tmp \
    && curl -fsSL https://github.com/msgpack/msgpack-php/archive/4a6890850a9065f9a211951df4fc39c5a4c498ab.tar.gz -o msgpack.tgz \
    && tar xzf msgpack.tgz \
    && cd msgpack-php-4a6890850a9065f9a211951df4fc39c5a4c498ab && phpize >/dev/null && ./configure >/dev/null && make -j"$(nproc)" >/dev/null && make install >/dev/null \
    && cd /tmp \
    && curl -fsSL https://pecl.php.net/get/brotli-0.21.1.tgz -o brotli.tgz \
    && tar xzf brotli.tgz \
    && cd brotli-0.21.1 && phpize >/dev/null && ./configure >/dev/null && make -j"$(nproc)" >/dev/null && make install >/dev/null \
    && docker-php-ext-enable msgpack brotli \
    && apk del .build-deps \
    && rm -rf /tmp/msgpack* /tmp/brotli*
WORKDIR /app
COPY compute/php/composer.json compute/php/composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --no-scripts
COPY compute/php/*.php ./
ENTRYPOINT []

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS csharp-build
WORKDIR /src
COPY compute/csharp/bench.csproj ./
RUN dotnet restore
COPY compute/csharp/*.cs ./
RUN dotnet publish -c Release -o /out --no-restore

FROM mcr.microsoft.com/dotnet/runtime:10.0 AS csharp
COPY --from=csharp-build /out /app
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
ENTRYPOINT []

FROM maven:3.9-eclipse-temurin-25 AS java-build
WORKDIR /src
COPY compute/java/pom.xml ./
RUN mvn -q -B dependency:go-offline
COPY compute/java/src ./src
RUN mvn -q -B package -DskipTests

FROM eclipse-temurin:25-jre AS java
COPY --from=java-build /src/target/bench.jar /app/bench.jar
COPY --from=java-build /src/target/lib /app/lib
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
ENTRYPOINT []

FROM maven:3.9-eclipse-temurin-25 AS kotlin-build
WORKDIR /src
COPY compute/kotlin/pom.xml ./
RUN mvn -q -B dependency:go-offline
COPY compute/kotlin/src ./src
RUN mvn -q -B package -DskipTests

FROM eclipse-temurin:25-jre AS kotlin
COPY --from=kotlin-build /src/target/bench.jar /app/bench.jar
COPY --from=kotlin-build /src/target/lib /app/lib
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
ENTRYPOINT []

FROM ubuntu:26.04 AS cpp-build
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        build-essential ca-certificates curl libssl-dev zlib1g-dev libbrotli-dev \
        libpcre2-dev rapidjson-dev libmsgpack-cxx-dev libboost-dev \
    && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://github.com/tristanpenman/valijson/archive/refs/tags/v1.0.2.tar.gz -o /tmp/valijson.tgz \
    && tar -xzf /tmp/valijson.tgz -C /tmp \
    && cp -r /tmp/valijson-1.0.2/include/valijson /usr/local/include/ \
    && sed -i 's/other\.itr/other.m_itr/g' /usr/local/include/valijson/adapters/rapidjson_adapter.hpp \
    && rm -rf /tmp/valijson.tgz /tmp/valijson-1.0.2
WORKDIR /src
COPY compute/cpp/ ./
RUN mkdir -p /out && g++ -std=c++20 -O3 -march=native -DNDEBUG *.cpp -o /out/bench_cpp \
    -lssl -lcrypto -lz -lbrotlienc -lbrotlidec -lpcre2-8 -pthread

FROM ubuntu:26.04 AS cpp
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates libssl3t64 zlib1g libbrotli1 libpcre2-8-0 libstdc++6 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=cpp-build /out/bench_cpp /app/bench_cpp
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
ENTRYPOINT []

FROM ruby:3.4-slim AS ruby-build
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential libbrotli-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY compute/ruby/Gemfile compute/ruby/Gemfile.lock* ./
RUN bundle install --jobs=4
COPY compute/ruby/*.rb ./

FROM ruby:3.4-slim AS ruby
RUN apt-get update && apt-get install -y --no-install-recommends libbrotli1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
COPY --from=ruby-build /usr/local/bundle /usr/local/bundle
COPY --from=ruby-build /src /app
COPY compute/ruby/Gemfile compute/ruby/Gemfile.lock* ./
ENTRYPOINT []

FROM swift:6.2 AS swift-build
RUN apt-get update && apt-get install -y --no-install-recommends \
        libbrotli-dev zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY compute/swift/Package.swift compute/swift/Package.resolved* ./
RUN swift package resolve
COPY compute/swift/Sources ./Sources
RUN swift build -c release --product Bench

FROM swift:6.2-slim AS swift
RUN apt-get update && apt-get install -y --no-install-recommends \
        libbrotli1 zlib1g \
    && rm -rf /var/lib/apt/lists/*
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
COPY --from=swift-build /src/.build/release/Bench /app/bench
ENTRYPOINT []

FROM dart:3.14.5 AS dart-build
WORKDIR /src
COPY compute/dart/pubspec.yaml compute/dart/pubspec.lock ./
RUN dart pub get
COPY compute/dart/*.dart ./
RUN mkdir -p /out && dart compile exe bench.dart -o /out/bench

FROM dart:3.14.5 AS dart
COPY --from=hyperfine /usr/local/bin/hyperfine /usr/local/bin/hyperfine
WORKDIR /app
COPY --from=dart-build /out/bench /app/bench
ENTRYPOINT []
