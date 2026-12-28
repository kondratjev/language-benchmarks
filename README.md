# Benchmarks: Go vs Rust vs Kotlin vs C++ vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java vs Dart vs Ruby vs Swift

**English** | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

![License](https://img.shields.io/badge/License-MIT-green) ![Languages](https://img.shields.io/badge/Languages-16-blue) ![Tests](https://img.shields.io/badge/Tests-42-blue) ![Offline](https://img.shields.io/badge/Offline-no_CDN-lightgrey)

Sixteen implementations pass 42 tests. Fifteen languages contribute one implementation each, and Bun AOT adds a compiled variant of the Bun code. The stand in `realworld/` runs an HTTP application over PostgreSQL, Redis and MinIO S3. The set in `micro/` runs CPU and CLI tasks. The interactive report lives in [`index.html`](index.html) (EN) and [`index.ru.html`](index.ru.html) (RU). The report works offline without a CDN. Local builds run through `bun run report/src/main.tsx`. GitHub Pages serves the [EN](https://kondratjev.github.io/language-benchmarks/index.html) and [RU](https://kondratjev.github.io/language-benchmarks/index.ru.html) pages after the `benchmarks` repository gets published. Raw data sits in `*/results/raw.json`.

## Navigation

| What | Where | What is inside |
|---|---|---|
| **Report** | [`index.html`](index.html) / [`index.ru.html`](index.ru.html) · [open in browser](https://kondratjev.github.io/language-benchmarks/index.html) (`bun run report/src/main.tsx`) | Flag switcher in the header; 16 implementations × 42 tests; tables, SVG charts, compact scenario rows, language filter, tooltips, export of a chart or table to PNG; CPU utilization, resource parity and full-stack cost across 16 providers with a currency switcher € / $ / ₽ (including CIS: Selectel, Timeweb Cloud, Yandex Cloud, VK Cloud; the country of origin of each provider is given) |
| **Real-world** | [`realworld/`](realworld/README.md) | Docker: 15 languages + Bun AOT, HTTP + PostgreSQL 17 + Redis 7 + MinIO S3, 38 scenarios, limits of 2 vCPU / 512 MiB per application |
| **Micro / CLI** | [`micro/`](micro/README.md) | 25 identical CPU workloads + hyperfine (wall/CPU/RSS), locally or in Linux containers |
| **Summaries** | `realworld/results/summary.md`, `micro/results/summary.md` | Markdown tables of the latest runs |
| **Raw data** | `realworld/results/raw.json`, `micro/results/raw.json` | All runs, medians, memory, CPU (`cpu.stat`), sweep, hyperfine |

## Quick start

```sh
# realworld (Docker / OrbStack required)
cd realworld && python3 run.py               # everything, ~40 min
python3 run.py --only argon2 --langs go,rust  # single scenario, ~1 min
python3 run.py --ramp-only --langs go,rust   # step-load (SLA 100 ms) for selected languages

# micro: without local toolchains (Docker only)
cd micro && python3 run.py --docker           # 15 images + compute + hyperfine
python3 run.py --docker --only ndjson --langs go  # incremental
python3 run.py --docker --langs rust --hyperfine

# micro locally: go, cargo, kotlin (mvn), node, bun, python3, php, hyperfine
cd micro && python3 run.py

# report (index.html EN + index.ru.html RU)
bun run report/src/main.tsx
```

Both runners can rerun individual scenarios and languages (`--only`, `--langs`), append results to `results/raw.json` and rebuild `summary.md` and `index.html`.

## How to read the code

Both parts follow the same domains, from the entry point down to the details:

| Layer | Real-world (`realworld/apps/<language>/`) | Micro (`micro/compute/<language>/`) |
|---|---|---|
| Entry and routes | `main` / `server` / `index` / `router` / `Program` / `Main`: setup, clients, route index | `main` / `bench` / `Program` / `Main`: `MICRO_ONLY`, run order, `report` |
| Domains | `db`, `cache`, `auth`, `media`, `compute`, `qr`, `kdf` | `math`, `crypto`, `text`, `compression`, `runtime` |
| Shared | `http`: JSON responses and errors | — |

For the Go implementations (`realworld/apps/go/` and `micro/compute/go/`) this is the reference: `main.go` contains only setup and the list of routes/benchmarks, then one file per domain. The other languages repeat the same names subject to their conventions (`Program.cs`/`Main.java`, Rust/JS modules, `Bench.Router` in Elixir). In Python, `web_util.py`, `math_bench.py` and `compression_bench.py` are named so as not to shadow the stdlib; in Java micro, `MathBench`/`RuntimeBench` are used so as not to clash with `java.lang.Math`/`Runtime`.

## What we measure

### Real-world (Docker, 2 vCPU / 512 MiB per application)

In `realworld/`, 16 implementations run one HTTP application. Most stacks use minimal libraries. C++ uses Drogon 1.9 with asynchronous `DbClient`, `RedisClient` and `HttpClient`. Its database layer combines libpq with a prepared statement cache. Libpq pipeline mode serves `pipeline20`. `drogon::HttpClient` handles fan-out and S3 SigV4 requests. OpenSSL, `libargon2` and `libxcrypt` provide crypto primitives. C++ also ships its own QR and PNG code. Go uses `net/http` and `pgxpool`. Rust uses `axum` and `deadpool-postgres`. Kotlin uses `Ktor` on Netty with coroutines, `HikariCP`, `Jedis`, manual SigV4 over `java.net.http`, and `kotlinx.serialization`. Node uses `node:http` and `postgres.js`. Bun JIT uses `Bun.serve` and `Bun.sql`. Bun AOT compiles the same code with `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 into two processes. Deno 2 runs on `Deno.serve` with the npm packages `postgres` and `redis`, plus `hash-wasm` for bcrypt and Argon2id. Elixir 1.19 uses `Bandit` and `Plug` with `Postgrex` and `Redix`, plus `bcrypt_elixir` and `argon2_elixir`. Python uses `aiohttp` and `asyncpg`. PHP 8.6 runs FrankenPHP in worker mode with `PDO`. C# on .NET 10 uses ASP.NET Core Minimal API, `Npgsql`, `StackExchange.Redis`, `BCrypt.Net` and native `libargon2`. Java 25 uses the JDK `HttpServer` with virtual threads, `HikariCP`, `pgjdbc`, `Jedis` and `jBCrypt`. Dart 3.14 uses `shelf` with 2 HTTP isolates on a shared port, the `postgres` Pool, `redis`, `graphql_server2`, `aws_client` for S3, `shelf_multipart`, and pure-Dart `argon2`/`bcrypt`/`cryptography`. Ruby 3.4 uses Sinatra on Puma (2 workers) with `pg`, `redis`, `graphql-ruby`, `jwt`, official `aws-sdk-s3`, and native `bcrypt`/`argon2` gems. Swift 6.2 uses Hummingbird on SwiftNIO with `postgres-nio`, `valkey-swift`, `graphql-swift`, `grpc-swift`, `jwt-kit`, Soto S3, and libargon2/libxcrypt FFI for password hashing. Full library trees live in [`realworld/README.md`](realworld/README.md).

The `/media` scenario sends 256 KB to MinIO RELEASE.2025-09-07 (`bench-s3`, image `elestio/minio:latest`, bucket `bench`) through a standard S3 client and inserts metadata into PostgreSQL. Clients: Bun.S3Client, AWS SDK in Go/Node/Deno/C#/Java, rust-s3, ExAws.S3, boto3, aws-sdk-php. Libraries also handle JWT HS256 and multipart `/upload`: golang-jwt, jsonwebtoken, libjwt, jose, Joken, PyJWT, firebase/php-jwt, Microsoft.IdentityModel, Nimbus; axum::Multipart, wardrobe, req.formData(), Plug.Parsers, Mime4j, busboy, aiohttp, MultipartReader. Kotlin talks to Redis via `Jedis`; Elixir computes fan-out via `Req`/`Finch`.

38 scenarios: `db_read`, `db_write`, `db_join` (`GET /top-links`: JOIN of `links` and `link_stats`, 100 rows with sorting, index `link_stats(clicks DESC, link_id)`), `batch_write` (`POST /batch-write`: 20 rows in one multi-row INSERT over 40 parameters), `auth` (one flow: `GET /auth/token` HS256 sign → `GET /auth` verify with `Bearer`, 2 HTTP calls), `upload` (multipart 2×100 KB), `media` (256 KB → S3 PUT + INSERT of metadata into PostgreSQL), `media_read` (GET of a ready 256 KB object from MinIO), `stream` (1 MiB), `parse` (JSON from 2000 objects, checksum 999000), `large_json` (GET `/large-json`, JSON from 2000 objects, ~175 KB response), `aggregate` (fan-out 3×75 ms), `cache_read` (Redis TTL 100 ms + singleflight), `cache_mixed` (50% of requests hit the hot `code-0001` key, 50% miss on 20 000 cold keys, Redis TTL 100 ms), `qr` (QR v2-M → 1-bit PNG 396×396), `password` (bcrypt cost 10), `argon2` (Argon2id m=16384 KiB, t=2, p=1, semaphore 8), `mixed` (70% read / 15% cache read / 10% write / 5% QR, c=64), `pipeline20` (20 SELECTs in one query, `sum=531`), `transfer` (concurrent `FOR UPDATE` on 10 hot accounts), plus `hash`, `nested`, `sse`, `ws`, `grpc`, `grpc_unary`, `grpc_client_stream`, `delay`, `fortunes`, `compression`, `graphql`, `csv_import`, `csv_export`, `pg_types`, `range_scan`, `latency_floor`, `static_file` and `ws_broadcast`.

Metrics: RPS and p50/p95/p99 (loadgen c=64, warmup 1 s, measurement 3 s, median of 3 runs; argon2 uses warmup 2 s and measurement 5 s), peak/post-load anon memory from cgroup, CPU (`cpu.stat`: utilization of 2 vCPU, CPU ms/request, throttling), cold start, idle RAM, sweep over concurrency 100/500/1000 (warmup 1 s, measurement 3 s) and step-load (RPS steps 1k→120k in 2 s, SLA 100 ms): Max Clean RPS and Breaking Point (the first step with >1% errors/SLA misses). Run-to-run spread is published in `realworld/results/summary.md` and in the report (`Run-to-run spread`); parameters are overridden by `RW_RUNS`/`RW_DURATION`/`RW_WARMUP`/`RW_RAMP_DUR`.

### Micro / CLI (25 workloads)

`fib(38)`, `sieve 50M`, `hash` FNV-1a 64 MiB×4, `sha256` 64 MiB, `gzip` 200×64 KiB, `brotli` Brotli q4 compression+decompression 200×64 KiB, `regex` 100k×16, `sort` 2M u32, `alloc` 500k, `json` 100k, `msgpack` 200k, `spawn` 100k tasks, `dot` 4M float64, `lru` 500k, `ed25519` 10k sign+verify, `base64` 64 KiB × 200 encode+decode, `html` UTF-8 validation + HTML escaping 64 KiB × 1000, `hmac` HMAC-SHA256 4 KiB × 20 000, `matmul` 120×120 float64 × 3, `aesgcm` AES-256-GCM 4 KiB × 20 000 encrypt+decrypt, `url` URL and query/form parsing (8 URLs + 4 form bodies × 2000), `ndjson` streaming parser 850k rows (65.34 MiB, checksum `738462:313846546141:922703641`), `datetime`, `bigint`, `jsonschema`. Median of 5 runs; all checksums match across the 16 implementations (15 languages + Bun AOT). Each workload runs once inside the process, so JIT and the first call enter the measured time. The measurement covers cold-CLI behavior. Spread over 5 runs sits in `micro/results/summary.md` and the report.

## What the measurements show

- Compiled stacks and JS runtimes cluster closely on database reads. Rust leads `db_read`, followed by Bun JIT, Bun AOT, Go. Kotlin leads `db_write`. Bun JIT and Bun AOT lead the high concurrency sweep. Bun AOT leads `upload`, followed by Bun JIT and Rust. Exact figures are in `index.html` and the tables below.
- Rust leads `cache_mixed`, followed by Bun JIT, Bun AOT, Java, C#. Tail latencies spread wider than throughput does. About half of the requests miss the cache and go to PostgreSQL, while the rest hit the hot key. PHP guards the hot key with a distributed Redis lock across its workers, so each miss pays a network round trip. The other implementations use singleflight inside the process. Rust leads `cache_read`, followed by Deno, Bun JIT, Bun AOT. This scenario ran with no errors.
- Rust leads `mixed`, followed by Bun AOT, Bun JIT, Go. We compute p99 tail degradation as the ratio of the mixed scenario to isolated `db_read`. C# and C++ show the lowest degradation. Rust has the lowest idle RAM, and Go is second. PHP has the highest idle RAM.
- The driver shapes `pipeline20` results. Go leads, followed by C#, C++, Deno. The leading group in `transfer` is tight: Java, Kotlin, PHP, Bun AOT, Rust. Ruby closes the group. Bun AOT leads `aggregate`. PHP, Swift form the lowest group there.
- Argon2id runs hash and verify under a semaphore. Elixir, C# lead, followed by Ruby, Bun AOT, Bun JIT. Dart closes the group. Every implementation stays within the memory limit for this load. Bun AOT shows the lowest peak memory, and Ruby shows the highest. C#, Swift, Kotlin retain the most memory after the load. Rust retains the least. Python limits its arenas through `MALLOC_ARENA_MAX=2`. Elixir uses `argon2_elixir` with `m_cost=14`. Deno computes Argon2id in 8 WASM workers. This scenario ran with errors occurred, exact figures are in the report.
- QR PNG: every implementation computes the QR code and encodes the PNG itself. All implementations produce identical pixels. Dart leads the QR scenario, followed by Rust, Bun AOT, C++. PHP closes the group. Elixir leads bcrypt, followed by Bun AOT, Bun JIT.
- C# on .NET with Kestrel and Npgsql places second in QR behind Rust. This stack stays in the leading group on auth and cache_read. C# follows Go on `pipeline20`. C# shows the lowest tail degradation in `mixed` across the sample. Its peak memory belongs to the upper group, while idle RAM stays low.
- Java on virtual threads with the JDK HttpServer stays in the upper group on `mixed`, auth and the high concurrency sweep. This stack belongs to the lower group on `pipeline20`. Java runs Argon2id noticeably slower than the leading group. The JVM uses substantial idle memory, and cold start belongs to the slower group in this sample.
- Deno on `Deno.serve` with Rust/Hyper holds second place on cache_read. This stack belongs to the lower group on upload and QR. Deno computes Argon2id through `hash-wasm` in 8 Web Workers and sits at the bottom of the Argon2id group. Deno shows high idle RAM, and cold start belongs to the slower group.
- Elixir on Bandit and Plug with Postgrex and Redix leads Argon2id and bcrypt. This stack closes the QR group. Elixir belongs to the lower group on `pipeline20` and parse. The NIFs `bcrypt_elixir` and `argon2_elixir` run on 8 dirty CPU schedulers. Elixir belongs to the slowest group in micro.
- Bun AOT compiles the same code with `bun compile --trim --no-compile-function-source --obfuscate` into two processes. AOT uses less idle RAM than JIT. AOT cold start belongs to the fast group. AOT finishes micro faster than JIT and uses more memory there. AOT sits in the upper group on Argon2id and shows a low peak memory for that scenario. AOT leads JIT on: db_write, auth, upload, media_read, large_json, parse, db_join, batch_write, transfer, mixed, qr. JIT leads AOT on: db_read, media, stream, cache_read, cache_mixed, pipeline20.
- JWT auth signs and verifies HS256 over 2 HTTP calls. Rust leads, followed by C++, Kotlin, Bun AOT, Bun JIT. Ruby closes the group. This scenario ran with no errors.
- The complex SELECT with a JOIN over many rows packs the results tightly. Python leads, followed by Kotlin, Node, Java. Swift closes the group. Java leads batch writes, while PHP closes that group with a wide gap. Errors in both scenarios: no errors.
- Reading a stored object from S3 packs the upper group tightly. Bun AOT leads, followed by Bun JIT, Java, C++, C#. C++ leads large JSON, followed by Bun AOT, Bun JIT, Java. Elixir closes the JSON group. Errors in both scenarios: no errors.
- C++ leads URL and query/form parsing. The slowest group here consists of Ruby and Elixir.
- PHP leads base64. Rust leads HTML escaping and UTF-8 validation, while Elixir closes that group. Go leads HMAC-SHA256. C++ leads matrix multiplication, while Python closes the group with a wide gap.
- Go leads AES-256-GCM. Deno closes the group with a wide gap behind the other implementations. Go, OpenSSL, .NET, JVM and Bun use hardware AES. RustCrypto `aes-gcm` in this build on arm64 takes the software path. The tag checksum matched for every implementation.
- Bun AOT leads Brotli q4, followed by Bun JIT. Go closes the group with a wide gap. Bun and Bun AOT emit a larger compressed payload than the other implementations. The FNV-1a checksum of the decompressed output matched for every implementation. Node and Deno go through `node:zlib`. Go uses the `andybalholm/brotli` port in pure Go without CGO, and that implementation pays for the software path.
- Bun AOT leads gzip, followed by Bun JIT and C#. Go closes the group. Implementations set the compression level explicitly where the API allows it. C# uses only `CompressionLevel.Optimal`. Compressed sizes per language are in the micro table. The FNV-1a checksum of the decompressed output matched for every implementation.
- MinIO acts as the bottleneck in media, so implementation throughput converges. Bun JIT, Bun AOT lead the group. PHP closes the group. Every implementation writes the same object to `media`. Bun JIT shows the lowest application CPU per request. SDK clients add a noticeable share to CPU usage. This scenario ran with no errors.
- Rust shows the highest clean RPS in step-load, followed by Bun JIT, Go, Bun AOT. The breaking point falls on the first step where errors or slow responses cross the SLA threshold. Ruby closes the clean RPS list in this group.
- Micro in Docker on a Linux VM: Rust shows the best overall time, followed by Bun AOT, C++, Go. Dart closes the list, preceded by Python. Leaders by workload: fib: C++, sieve: C++, regex: Bun AOT, sort: Bun AOT, json: Bun AOT, spawn: Bun AOT, ndjson: Bun AOT, alloc: C++, msgpack: Rust, lru: Swift, ed25519: Rust, gzip: Bun AOT, sha256: Bun AOT.

## Non-equivalences we do not level out

The full table sits in `index.html` / `index.ru.html` (`#method-diff`). The bullets below name each non-equivalence directly:

- **HTTP and workers:** Go, Rust and Kotlin run one process on 2 vCPU. Node, Bun JIT, Python and Deno run 2 workers or processes. Elixir runs one process. PHP runs 8 FrankenPHP workers. C# and Java use a thread pool and virtual threads. The worker model belongs to the stack, and it shapes throughput and tail latencies most strongly.
- **Cache singleflight:** Go, Rust, Kotlin, Deno, Elixir, C# and Java keep singleflight in-process. Node, Bun and Python keep an inflight map per worker. PHP uses a distributed Redis lock (`SET NX PX 2000`) with polling. `cache_db_queries` counts the delta over the warmup and measurement windows from the methodology section.
- **`pipeline20`:** Go uses `pgx.Batch`. C# uses `NpgsqlBatch`. C++ uses the libpq pipeline through `PQenterPipelineMode` with a prepared statement. Rust uses `try_join_all`. Node, Bun and Deno reserve connections and combine promises with `Promise.all`. Java and Kotlin run parallel virtual threads and coroutines over HikariCP. Elixir, Python and PHP run queries sequentially or through a pool. The scenario measures each driver in its own pipeline style.
- **Crypto backends (`aesgcm`, `sha256`, `hmac`):** Go, OpenSSL (including C++), .NET, JVM and Bun route AES and SHA through hardware instructions. RustCrypto `aes-gcm` on arm64 takes the software path in this build. Rust builds `sha2` with `asm`. PHP computes through the standard library. We keep these native backends during the comparison. A shared OpenSSL backend would hide the platform differences under test. Dart runs pure-Dart crypto (package:crypto hashes, cryptography AES-GCM/Ed25519) with no native bindings — software paths everywhere, gaps of tens to hundreds of times behind hardware AES/SHA stacks. Ruby (native OpenSSL) and Swift (swift-crypto/BoringSSL) also run native paths.
- **Brotli/gzip:** Bun 1.5 ships its own Rust Brotli encoder and emits a larger payload than the other stacks. C# `BrotliStream` lacks explicit q4 support and uses `CompressionLevel.Optimal`. Implementations set gzip level 6 explicitly where the API allows it. Deno and C# still produce gzip output sizes outside the range of the other stacks.
- **JSON (`parse`, `large_json`, micro JSON/NDJSON), S3 SDK (`media`/`media_read`), JWT libraries (`auth`), KDF (`argon2`/`password`), QR, regex, MessagePack, Ed25519/spawn:** The comparison uses the platform libraries of each ecosystem. API, buffering and allocation differences form part of the result.
- **`url`:** C# uses `WebUtility.UrlDecode` for decoding. Pair splitting and `+` to space conversion stay manual in C#. The other stacks use standard form parsers.
- **`batch_write`:** after unification all 16 do one parameterized multi-row `INSERT` over 40 parameters without an explicit transaction; only parameter syntax (`$n`, `?`, `@pN`) and the driver remain.

## Which stack wins where

| Task class / scenario | Who wins in the current run | Who should choose it |
|---|---|---|
| Pure I/O and databases (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read 64.5k; **Bun JIT**: db_write 14.9k; **Rust**: cache_read 93.6k; **Rust**: auth 51.7k | Bun AOT/JIT: TypeScript/BFF with maximum RPS; Rust/Go: predictable tails, memory density and a fast auth flow |
| Mixed 70/15/10/5 and tail resilience | **Rust** 62.1k (degradation 0.75×), **Bun AOT** 55.4k (0.79×), **Go** 51.6k (1.12×), **Bun JIT** 55.2k (0.74×) | Rust/Go: dense production; Bun: maximum throughput on a JS runtime |
| SQL pipeline, stream, parse | **Go**: `pipeline20` 7 744 (p99 71 ms), stream 15.6k, parse 7.5k; C# `NpgsqlBatch` 6 613; Bun AOT parse 11.4k | Go: a universal I/O+CPU backend and streaming processing |
| QR PNG, bcrypt, Argon2id | QR: **Dart** 51.9k, Rust 51.6k, Bun AOT 41.8k. Argon2id: **Elixir** 64.8 rps, C# 58.6, Ruby 58.2; bcrypt: Elixir 17.0, Bun AOT 15.6 | Rust/Elixir: QR/crypto/CPU; Bun: native password modules |
| Upload and Media S3+PG | Upload: **Bun AOT** 17.6k, Bun JIT 15.5k, Rust 14.7k; Media (MinIO 1 vCPU): **Bun JIT** 223, Bun AOT 223, Rust 203 RPS (range 69–223) | Bun: upload/media; Rust/Go: fast multipart and predictability |
| Step-load / breaking point (SLA 100 ms) | **Rust** 70k→80k, Bun JIT 65k→70k, Go 60k→70k, Bun AOT 55k→65k, C++ 55k→60k, Java 40k→45k | Bun: peak RPS; Rust/Go: predictable degradation; PHP/Deno saturate earlier |
| Transfer FOR UPDATE (10 hot accounts) | **Java** 2 376, Kotlin 2 288, PHP 2 145, Bun AOT 2 001, Rust 1 952 | Rust/Go: a similar PostgreSQL lock ceiling; the FrankenPHP PHP variant is competitive |
| Memory and cold start | idle: **Rust** 2.3 MiB, Go 2.7 MiB, C++ 11.4 MiB, Bun AOT 13.3 MiB; cold start: Dart 113 ms (best), Rust 137; QR peak Rust 33.2 MiB | Rust/Go/Kotlin: dense K8s pods and tight 512 MiB limits |
| Micro CPU/CLI (hyperfine wall) | **Rust** 2.210 s, Bun AOT 2.477 s, C++ 3.162 s, Go 3.622 s, C# 3.933 s, Bun JIT 4.105 s; NDJSON Bun AOT 171 ms; checksums 25/25 | Bun AOT: CPU/CLI; Rust: predictable CPU and memory |
| Enterprise stacks | **C#**: auth 38.2k, cache_read 63.5k, QR 36.8k, pipeline20 6 613; **Java**: mixed 44.6k, sweep c=1000 42.7k, auth 33.2k | C#/.NET: Windows/Azure/K8s with a .NET team; Java: existing JVM infrastructure |

### Resource parity (CPU × RAM, mixed load, Rust = 1.0×)

Metric: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, index `√(CPU× · RAM×)` (lower is better). Post-load means anonymous memory 2 s after the load. Go peak includes arenas retained after Argon2id.

| Stack | CPU ms/request | CPU× | peak anon, MiB | RAM× | post, MiB | Index |
|---|---:|---:|---:|---:|---:|---:|
| **Rust** | 0.021 | 1.000× | 33.1 | 1.00× | 33.1 | **1.00×** |
| Elixir | 0.108 | 5.133× | 90.7 | 0.16× | 59.9 | 0.90× |
| Bun JIT | 0.029 | 1.400× | 66.3 | 0.88× | 58.4 | 1.11× |
| Bun AOT | 0.029 | 1.362× | 44.4 | 1.01× | 33.1 | 1.17× |
| Java | 0.044 | 2.090× | 162.7 | 0.93× | 160.8 | 1.39× |
| C++ | 0.038 | 1.829× | 49.1 | 1.22× | 45.9 | 1.50× |
| Go | 0.030 | 1.438× | 51.1 | 1.57× | 29.1 | 1.50× |
| PHP | 0.181 | 8.605× | 277.6 | 0.56× | 276.8 | 2.19× |
| Dart | 0.085 | 4.052× | 54.4 | 1.26× | 53.8 | 2.26× |
| Node | 0.095 | 4.543× | 159.3 | 1.41× | 131.9 | 2.53× |
| C# | 0.043 | 2.071× | 282.5 | 8.73× | 278.6 | 4.25× |
| Deno | 0.068 | 3.248× | 293.0 | 6.25× | 283.8 | 4.50× |
| Kotlin | 0.062 | 2.971× | 462.9 | 10.13× | 460.9 | 5.49× |
| Python | 0.145 | 6.914× | 385.6 | 7.33× | 385.3 | 7.12× |
| Ruby | 0.179 | 8.510× | 480.6 | 9.93× | 478.3 | 9.19× |
| Swift | 0.150 | 7.157× | 449.3 | 13.82× | 449.3 | 9.94× |

## Stack portraits

| Stack | Strengths | Weaknesses | Where to use |
|---|---|---|---|
| **Rust** (`axum` + `deadpool-postgres`) | Leader on auth, cache_read and cache_mixed. Leader on QR. Strong on `mixed` and transfer. Best overall time in micro. Lowest idle RAM and fastest cold start in the sample | High entry threshold. Development runs slower than on Go | Gateways, cryptography, proxies, dense K8s pods with tight RAM limits |
| **Go** (`net/http` + `pgx`) | Leader on `pipeline20`. Strong `mixed` with an even tail. Strong stream and parse. Fast cold start | RE2 regex runs without backtracking. The GC retains arenas after Argon2id | Universal backend and microservices with mixed I/O and CPU load, CLI, streaming processing |
| **Bun JIT** (`Bun.serve` + `Bun.sql`) | Leader on db_read and on the high concurrency sweep. Strong media. Native modules cover json, gzip, password, formData and S3Client | Idle memory sits above Rust and Go. Micro runs slower than Rust and Bun AOT. JIT shows noticeable spread on hash under background load | BFF and I/O-oriented APIs on TypeScript inside the same JS ecosystem |
| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | Low idle RAM and fast cold start. Strong upload and parse. Second overall time in micro. Trails JIT on: db_read, media, stream, cache_read, cache_mixed, pipeline20 | The compiled binary stays large and requires `libstdc++`. Memory use in micro sits above JIT | CLI, workers and edge deployment where cold start and idle RAM matter. JIT keeps its place for other cases |
| **Kotlin** (`Ktor` + `HikariCP` + coroutines) | Even auth and cache_read. Mid-field QR. Redis, S3, multipart and JWT use the same stack as Java, with coroutines instead of threads | Weak db_read, parse, aggregate and `pipeline20`. The JVM retains nearly all memory after the load | JVM services on Ktor in teams with a Java stack, where coroutines suit the code better than threads |
| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | Second place on cache_read. Even db_read and auth. `pipeline20` belongs to the upper group. Own QR and PNG implementation | Upload and QR belong to the lower group. A single `Deno.serve` process limits parallelism. Argon2id on WASM `hash-wasm` sits at the bottom and shows a high peak memory | TS and JS services on a modern runtime with Rust/Hyper HTTP inside the npm ecosystem |
| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | Strong db_read and auth for a BEAM stack. Leader on Argon2id and bcrypt. Moderate idle RAM | Upload through Plug.Parsers belongs to the lower group. Parse, QR and `pipeline20` belong to the lower group. Micro sits near the bottom on time and memory | BEAM services with concurrent I/O. Heavy CPU and JSON work fits a NIF or a port better |
| **Node.js** (`node:http` + `postgres.js`) | Stable I/O and cache with a strong cache_read. Even `pipeline20`. Mature npm ecosystem | Idle RAM belongs to the upper group. The tail widens at high concurrency. `mixed` belongs to the lower group. LRU in micro belongs to the slowest group | Classic web services and BFFs where npm and LTS support matters more than memory savings |
| **PHP 8.4** (FrankenPHP worker) | Worker mode with PDO shows a competitive transfer. `pipeline20` belongs to the middle group with an even tail | Database writes belong to the lower group. Aggregate closes the group. Idle RAM reaches the highest level in the sample, and cold start runs slow | Existing web applications and APIs with transactional logic. Migration to FrankenPHP avoids a rewrite here |
| **Python** (`aiohttp` + `asyncpg`) | Strong aggregate for an interpreted stack. Argon2id belongs to the upper middle of the group. SHA-256 in micro belongs to the fast group | Idle and peak memory belong to the upper group. Cold start runs slow. Micro closes the time list. The sweep tail reaches the widest level in the sample | AI and ML glue, API orchestration, services with heavy work in C and Rust libraries |
| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | Second place on QR. Strong auth and cache_read. `pipeline20` follows Go. Low tail degradation on `mixed`. Micro belongs to the fast group | db_read belongs to the lower middle of the group. Peak memory belongs to the upper group. Cold start runs slower than Go and Rust | Enterprise backend on Windows, Azure and Kubernetes in teams with a ready .NET stack |
| **Java 25** (`HttpServer` + virtual threads) | Strong `mixed` with even auth. Strong db_read. High concurrency sweep performance belongs to the upper group | Idle RAM, peak memory and cold start belong to the upper or slower group of the sample. `pipeline20` belongs to the lower group. CPU time in micro runs high | Enterprise JVM services. Virtual threads even out mixed and concurrent I/O at the cost of JVM memory |
| **C++** (`Drogon` + `libpq` + `hiredis`) | Strong db_read, auth and db_write. Second place on QR. Strong `mixed` with low tail degradation. Micro belongs to the fastest group. Low idle RAM | Drogon, async ORM, Redis, HttpClient and the libpq pipeline require manual work. Multipart and S3 SigV4 stay hand written. CPU and CLI scenarios run weaker than I/O scenarios | System gateways, proxies and high-load services where C++ fits the process |

## Practical selection rule

- Dense pods and a low cloud bill point to Rust. This stack leads QR, `mixed` and cache_read. Rust shows the lowest idle RAM in the sample. Exact values live in the report tables.
- Go holds a mixed load in a universal backend role. This stack leads `pipeline20`. Stream and parse belong to the strong scenarios for Go.
- A TypeScript team running I/O load looks at Bun. JIT leads db_read and the high concurrency sweep. AOT leads upload and shows low idle RAM. AOT passes JIT on transfer.
- An existing Python or PHP project needs no rewrite for CRUD work. Python gains from moving heavy work into native C and Rust modules. PHP gains from a move to FrankenPHP worker mode.
- An enterprise team with .NET infrastructure chooses C#. This stack holds second place on QR behind Rust. Auth and cache_read belong to the leading group for C#.
- A company with JVM infrastructure picks Java when mixed and concurrent I/O matter. Virtual threads even out the `mixed` load. JVM memory forms the price for that behaviour.
- A TypeScript runtime with `Deno.serve` on Rust/Hyper suits teams inside the npm ecosystem. Cache_read belongs to the strong scenarios for Deno. Upload, QR and Argon2id belong to the slow group.
- A BEAM stack on Bandit, Plug, Postgrex, Redix, Joken and Req suits services with concurrent I/O. Elixir leads Argon2id. Upload, parse and QR belong to the lower group.
- The upper bound on CPU and memory comes from C++ with Drogon. This stack runs strong on db_read and auth. Manual memory, driver and build work forms the price.
- Teams pick Node.js when ecosystem maturity and LTS support outweigh memory use and wide tails at high concurrency.
- Kotlin suits JVM services on Ktor in teams with a ready Java stack. Coroutines simplify concurrent code in those services.

## Methodology and limitations

- One machine (Apple M1 Pro). In realworld Docker/OrbStack, application 2 vCPU / 512 MiB, PostgreSQL 17 2 vCPU / 1 GiB, Redis 1 vCPU / 256 MiB and MinIO S3 1 vCPU / 256 MiB. Micro runs either on the host or in Linux containers of the Docker VM (`--docker`, without cgroup limits).
- Run-to-run spread on some scenarios reaches tens of percent (see `Run-to-run spread` in the summary/report). Host or VM background load affects tails and the scheduler (for example, Bun JIT hash in micro).
- All stands verify the same contracts and checksums. Details, caveats and full tables are in [`realworld/README.md`](realworld/README.md), [`micro/README.md`](micro/README.md), [`index.html`](index.html) and `*/results/`.

## Adding a language

The registry is `langs.json` at the repository root: one entry per implementation (id, display name, colors, runtime badge, app directory, micro command, stack-table row in both languages). Everything else derives from it: runner language lists and image builds, report names/colors/badges, README name tables.

To add a language:

1. Add the entry to `langs.json`.
2. Add the application under `realworld/apps/<dir>` with a `Dockerfile` (or set `dockerfile` in the registry).
3. Add `micro/compute/<dir>` sources and a build block in `micro/run.py` (builds are toolchain-specific and stay manual).
4. Optionally add per-language prose: the stack note in the report, the portrait in the root README generator.

No other files need edits for the language to appear in runners, reports, colors, badges and stack tables.
