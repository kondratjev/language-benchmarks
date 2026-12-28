# Real-world benchmark: Go vs Rust vs Kotlin vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java

**English** | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

Mayank Chaubey inspired this Docker bench. It runs application scenarios under resource limits. It records latency tails, memory use, cold start, and slowdowns under concurrency. `../micro` holds CPU and CLI measurements. `bun run ../report/src/main.tsx` builds `../index.html`. `results/summary.md`, `results/raw.json`, and `results/run.log` hold tables and raw numbers.

## Stack: minimal libraries, no frameworks or ORM

| language | HTTP | DB | Redis / singleflight | QR / bcrypt / Argon2id | fan-out |
|---|---|---|---|---|---|
| Go | `net/http` | `pgx/v5` + `pgxpool` | `go-redis/v9` + `x/sync/singleflight` | hand-written QR v2-M (mask 0) + 1-bit PNG (`sync.Pool`, `zlib` BestSpeed, CRC32); `x/crypto/bcrypt`; `alexedwards/argon2id` + `x/crypto/argon2` (PHC hash/verify), semaphore 8 | goroutines + `net/http` client |
| Rust | `axum` | `deadpool-postgres` (20, `prepare_cached`) | `redis` (ConnectionManager) + per-key tokio mutex | hand-written QR v2-M (mask 0) + 1-bit PNG (`flate2` fast); `bcrypt` crate (`spawn_blocking`); `argon2` crate (`spawn_blocking`, `Semaphore` 8, `mallopt` so glibc returns 16 MiB) | `reqwest` + `tokio::join!` |
| Kotlin 2.5.0 | `Ktor` Netty (single process) | `HikariCP` + pgjdbc (20, prepared statements) | `Jedis` (20) + in-process singleflight | hand-written QR v2-M (mask 0) + 1-bit PNG (`java.util.zip.Deflater` level 1); `jbcrypt` (cost 10); Spring Crypto `Argon2PasswordEncoder` (BouncyCastle under the hood), coroutine limiter 8; Ktor multipart; Nimbus JOSE JWT; AWS SDK Java v2 S3 | 3 parallel calls to bench-slow via coroutines (async/await) |
| Node | `node:http` + `node:cluster` (2) | `postgres.js` (10/worker) | `redis` + Map in-flight promises | hand-written QR v2-M (mask 0) + 1-bit PNG (`deflateSync` level 1); `bcrypt` async; `busboy` upload; package `argon2` (argon2id+PHC hash/verify), limiter 4/process | `fetch` + `Promise.all` |
| Bun JIT | `Bun.serve` (2 processes, `reusePort`) | `Bun.sql` (10/process) | `Bun.RedisClient` + Map in-flight promises | hand-written QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `Bun.password` bcrypt; `Bun.password` argon2id, limiter 4/process | `fetch` + `Promise.all` |
| Bun AOT | `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 (2 processes of the AOT binary, `reusePort`, `alpine:3.20` + `libstdc++`) | `Bun.sql` (10/process) | `Bun.RedisClient` + Map in-flight promises | the same TypeScript as Bun JIT (hand-written QR/PNG, `Bun.password` bcrypt/Argon2id, limiter 4/process) | `fetch` + `Promise.all` |
| Deno 2 | `Deno.serve` (2 processes, reusePort, Rust/Hyper) | npm `postgres` (10 connections) | npm `redis` + Map in-flight promises | hand-written QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `hash-wasm` (WASM, bcrypt + Argon2id) in 8 Web Workers | `fetch` + `Promise.all` |
| Elixir 1.19 | `Bandit` + `Plug` + `Plug.Parsers` (single BEAM process) | `Postgrex` (20) | `Redix` + GenServer singleflight | hand-written QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1/CRC32); `bcrypt_elixir`; `argon2_elixir` (m_cost=14 → 16384 KiB, PHC hash/verify) on 8 dirty CPU schedulers (`+SDcpu 8`); `Joken` JWT | `Req`/`Finch` (3 in parallel) |
| Python | `aiohttp.web` (2 processes, `reuse_port`) | `asyncpg` (pool/process) | `redis.asyncio` + dict of `asyncio.Task` | hand-written QR v2-M (mask 0, GF tables + precomputed layout) + 1-bit PNG (`zlib` level 1) in `to_thread`; `bcrypt` in `to_thread`; `argon2-cffi`, `asyncio.Semaphore(4)`/process | `ClientSession` + `asyncio.gather` |
| PHP | `FrankenPHP` worker mode (8 workers, OPcache+JIT) | `PDO pgsql` + prepared statements | ext-`redis` + distributed `SET NX PX` lock | hand-written QR v2-M (mask 0) + 1-bit PNG (`gzcompress` level 1/CRC32); `password_hash` bcrypt; `password_hash` `PASSWORD_ARGON2ID`, `flock` semaphore on 8 slots | `Guzzle` async (`Utils::settle`) |
| C# / .NET 10 | `ASP.NET Core` Minimal API (Kestrel) | `Npgsql` 10 + `NpgsqlBatch`/auto-prepare (20) | `StackExchange.Redis` (3.6) + `ConcurrentDictionary<string, Lazy<Task>>` singleflight | hand-written QR v2-M (mask 0) + 1-bit PNG (`ZLibStream` Fastest/CRC32); `BCrypt.Net-Next`; `libargon2` Argon2id + PHC (native, P/Invoke), `SemaphoreSlim(8)` | `HttpClient` + `Task.WhenAll` |
| Java 25 | JDK `com.sun.net.httpserver.HttpServer` + virtual threads (`Executors.newVirtualThreadPerTaskExecutor`) | `HikariCP` 7 + `pgjdbc` 42.7 (20), prepared statements + pipelined batch for `pipeline20` (internal `QueryExecutor` API) | `Jedis` 8 + `CompletableFuture` singleflight | hand-written QR v2-M (mask 0) + 1-bit PNG (`Deflater` BestSpeed/CRC32); `jBCrypt`; `BouncyCastle` Argon2id + PHC, `Semaphore(8)` | `java.net.http.HttpClient` + `CompletableFuture.allOf` |
| C++ | `Drogon` 1.9 (2 I/O loops; async ORM/Redis/HttpClient + blocking pool of 16 for KDF/upload) | Drogon ORM/`libpq` (20, async; prepared cache) + `libpq` pipeline (20 raw, `PQenterPipelineMode`) | `Drogon RedisClient` (20, async) + in-process singleflight | hand-written QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1); `libargon2` Argon2id + PHC; `libxcrypt` bcrypt; `libjwt` HS256; Drogon `MultiPartParser` | `drogon::HttpClient` (fan-out 3×75 ms and S3 SigV4) |

Node, Bun JIT, Bun AOT, Python, and Deno each run 2 processes. C# runs one Kestrel process. Java runs one process with virtual threads and SerialGC (`-Xmx256m`, `MaxMetaspaceSize=80m`, `ReservedCodeCacheSize=48m`). C++ runs one Drogon process with 2 I/O loops. Its async ORM, Redis, and HTTP clients run alongside a blocking pool for KDF and upload work. A separate 20 thread pool runs libpq pipeline and transfer queries. Deno runs one `Deno.serve` process and 8 hash workers. Elixir runs one BEAM process and 8 dirty CPU schedulers for bcrypt and Argon2 NIFs. Each language uses a DB pool of 20 connections. C++ adds 20 raw connections for libpq pipeline, transfer, and media work. The bench keeps 8 workers: 20 workers idled at 421 MiB anon under the 512 MiB cap and collapsed under load; lazy GraphQL schema + 32M memory limit stay stable.

Bun AOT builds the same `server.ts` and dependencies as Bun JIT. The build runs `bun compile --trim --no-compile-function-source --obfuscate` with Bun 1.5.0. `Dockerfile.aot` packages the output as a standalone binary. The runtime image is `alpine:3.20` with `libstdc++` and `libgcc`. The bench runs two AOT processes. AOT uses less idle memory and starts faster. The sweep at c=1000 lands close for both builds. AOT leads in `db_write`, `auth`, `upload`, `media_read`, `large_json`, `parse`, `db_join`, `batch_write`, `transfer`, `mixed`, and `qr`. JIT leads in `db_read`, `media`, `stream`, `cache_read`, `cache_mixed`, and `pipeline20`. In `../micro`, AOT leads almost everywhere. JIT leads on `gzip`, `msgpack`, `ed25519`, and `base64`, plus `html`.

`lib/bench.ex` starts Bandit, Postgrex (20), Redix, and a Finch pool with 256 connections in one BEAM process. `ERL_FLAGS="+S 2:2 +SDcpu 8 +SDio 8"` gives Elixir 2 regular schedulers and 8 dirty CPU schedulers. `bcrypt_elixir` and `argon2_elixir` (m_cost=14, so 16384 KiB, PHC hash and verify) run on the dirty schedulers in parallel. The KDF limit is 8, matching the semaphore limit in the other stacks. `/aggregate` fan-out uses Req over Finch with 3 parallel requests. A GenServer implements singleflight. ETS stores `db_queries` statistics.

Ktor (Netty) serves HTTP in Kotlin. Blocking JDBC and Redis calls run on `Dispatchers.IO` with a limit of 64. `/aggregate` fan-out sends 3 async/await coroutines to bench-slow. `pipeline20` runs async coroutines over HikariCP with prepared statements. Jedis handles Redis. The AWS SDK Java v2 handles S3. Ktor multipart parses uploads. Nimbus JOSE handles JWT.

Each stack verifies HS256 JWT with a standard library. Go uses `golang-jwt/jwt/v5`. Rust uses `jsonwebtoken`. Kotlin and Java use Nimbus JOSE+JWT. Node, Bun JIT, Bun AOT, and Deno use `jose`. Elixir uses `Joken`. Python uses `PyJWT`. PHP uses `firebase/php-jwt`. C# uses `Microsoft.IdentityModel.JsonWebTokens`. Each stack uses a 34 byte secret. `/upload` parsing differs per stack. Rust uses `axum::Multipart`. Kotlin uses `Ktor multipart`. Bun JIT, Bun AOT, and Deno call `req.formData()`. Elixir uses `Plug.Parsers`. Java uses Apache Mime4j. Go uses `http.Request.MultipartReader`. Node uses `busboy`. Python uses `aiohttp.multipart()`. C# binds the form with `IFormFile`. PHP reads `$_FILES`.

Deno creates its eight Web Workers (`hash_worker.ts`, WASM `hash-wasm`, bcrypt and Argon2id) on the first `/password` or `/argon2` call. An idle timer calls `gc()` between scenarios and releases idle workers. Deno runs with `--v8-flags=--expose-gc`. The release keeps the next KDF burst inside 512 MiB. The other scenarios run without the workers.

The Python image sets `MALLOC_ARENA_MAX=2`. Glibc otherwise holds small arenas for each pool thread. `ThreadPoolExecutor` runs up to 14 threads per process here. After `/password`, Argon2id then pushes memory over the 512 MiB limit.

At bench startup, `loadgen -mkbucket` creates the bucket. It puts `media-fixture.bin` (256 KiB, bytes `(i*31+7)&0xff`) into the bucket. `GET /media/read` reads that object. MinIO RELEASE.2025-09-07 runs in `bench-s3` from `elestio/minio:latest`. It gets 1 vCPU and 256 MiB. Docker Hub does not offer the official `minio/minio` image. `dl.min.io` returns 410. At startup, `loadgen -mkbucket` creates the `bench` bucket with a signed `PUT /bench`. SigV4 credentials are `minioadmin/minioadmin` in region `us-east-1`. For `POST /media`, 12 implementations use a standard S3 client. Bun JIT and Bun AOT use the built in `Bun.S3Client`. Go uses `aws-sdk-go-v2/service/s3`. Rust uses `rust-s3`. Kotlin and Java use AWS SDK Java v2 `software.amazon.awssdk:s3`. Node and Deno use `@aws-sdk/client-s3`. Elixir uses `ExAws.S3`. Python uses `boto3`. PHP uses `aws/aws-sdk-php`. C# uses `AWSSDK.S3`. C++ calls `drogon::HttpClient` and signs SigV4 by hand. C++ uses no AWS SDK. The client reads the raw 256 KiB body. It sends `PUT media-<pid>-<n>.bin` in path style to MinIO. On success, it inserts `(object_key, bytes)` into the PostgreSQL `media` table.

## How to read the code

Each implementation lives in `realworld/apps/<language>/`. It repeats one domain order:

1. Entry point: `main.go` / `main.rs` / `Main.kt` / `server.js|ts` / `router.ex` / `server.py` / `index.php` / `Program.cs` / `Main.java`. The entry point sets up the environment. It opens PostgreSQL, Redis, and S3 pools. It lists routes and starts the server. The route list maps all 38 scenarios.
2. `http`: code provides unified JSON and raw responses. It parses request bodies. Examples: `http.go`, `web_util.py`, `Http.cs`.
3. `db`: code handles links, `/queries`, `/transfer`, `/top-links`, and `/batch-write`.
4. `cache`: code handles Redis and singleflight or the distributed lock. It serves `/cache/{code}` and `/cache/stats`.
5. `auth`: code handles HS256 JWT through `/auth/token` and `/auth`.
6. `media`: code handles multipart `/upload`, S3 `/media`, `/media/read`, and `/stream`.
7. `compute`: code handles `/parse`, `/large-json`, and fan-out `/aggregate`.
8. `qr`: code generates QR v2-M (mask 0) and a 1-bit PNG at 396×396. Go also pools buffers and uses zlib.
9. `kdf`: code runs bcrypt at `/password` and Argon2id at `/argon2`. A semaphore limits KDF work to 8 slots.

Java keeps all classes in `src/main/java/` (`Main`, `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr`, `Kdf`). C# splits code across `Program` and the `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr`, and `Kdf` files. Java Pipeline20 sends pipelined pgjdbc batches through `QueryExecutor` and `CollectingBatchHandler` in `org.postgresql.jdbc`. Bun AOT reuses the `server.ts` file from Bun JIT. Elixir `Bench.Router` registers routes only. It delegates work to `Bench.Db`, `Bench.Cache`, `Bench.Auth`, `Bench.Media`, `Bench.Compute`, `Bench.Qr`, and `Bench.Kdf`.

## Scenarios

- `GET /health`, `GET /links/code-0001`, `POST /links`, `GET /top-links` (JOIN `links` and `link_stats`, 100 rows sorted by clicks), `POST /batch-write` (`{"count":20}` → 20 rows in `batch_items` in one parameterized multi-row INSERT with 40 parameters), `GET /auth/token` (HS256 sign: `sub`, `exp`, current `iat`) → `GET /auth` (HS256 verify with `Bearer`; the loadgen `auth` scenario makes both calls in one flow), `POST /upload`, `POST /media` (256 KiB → S3 PUT via the standard SDK + `INSERT INTO media`), `GET /media/read` (prebuilt object `media-fixture.bin` 256 KiB from MinIO via the S3 client; response size is checked), `GET /stream` (1 MiB), `POST /parse` (checksum 999000), `GET /large-json` (JSON of 2000 objects `{id, name, email, active, score}`, response ~175 KiB, minimum 120 000 bytes checked), `GET /aggregate` (3×75 ms), `GET /cache/code-0001` (Redis TTL 100 ms + singleflight; `GET /cache/stats`) and `GET /cache/code-0001..code-20000` (cache_mixed: loadgen walks 20 000 codes `code-%04d`; every second request is the hot `code-0001` with hits, the rest are cold keys with misses, TTL 100 ms; 20 000 rows seeded in `links`), `GET /qr` (QR v2-M → PNG 396×396, without libqrencode), `POST /password` (bcrypt cost 10, hash+verify), `POST /argon2` (Argon2id v19 m=16384 KiB, t=2, p=1, salt 16, hash 32, hash+verify with a PHC string and a shared semaphore on 8 KDFs; in Bun, `Bun.password` has a fixed salt of 32 bytes and p=1, because the API offers no salt or parallelism options, so the code checks the `p=1` prefix; loadgen runs 64 clients for a 5 s measurement), `GET /queries?count=20` (pipeline20: 20 SELECT `code-0001..0020`, response `{"count":20,"sum":531}`), `POST /transfer` (`{"from":1..10,"to":1..10,"amount":1}`: concurrent transactions on 10 hot accounts).
- `POST /transfer`: `BEGIN → SELECT balance … FOR UPDATE` (locks in increasing id order, no deadlocks) `→ UPDATE -amount/+amount → COMMIT`; `accounts` (10 rows, start 1e9), the sum of balances is invariant; loadgen `-tx` itself generates account pairs with a local PCG.
- `mixed` (c=64): 70% DB read, 15% cache read, 10% write, 5% QR. Each goroutine runs a local `math/rand/v2` PCG. The mix reports p50, p95, and p99 for DB read only.
- Metrics: loadgen uses c=64 with 1 s warmup and 3 s measurement. It takes the median of 3 runs. Argon2 uses 2 s warmup and 5 s measurement. `results/summary.md` and the report publish run-to-run spread under `Run-to-run spread`. Spread reaches tens of percent on some scenarios. Operators override timing with `RW_RUNS`, `RW_DURATION`, `RW_WARMUP`, and `RW_RAMP_DUR`. The bench samples `anon` from cgroup every 150 ms. App CPU comes from `cpu.stat` (`usage_usec`, `throttled_usec`). It derives `cpu_ms_per_req`, `cpu_util_pct` against 2 vCPU, and `cpu_rps_per_sec`. The bench also records cold start. Sweep runs at c=100, 500, and 1000 with 1 s warmup and 3 s measurement. Step-load (`--ramp-only` or a full run) sends open loop `GET /links/code-0001` requests. Steps climb `1k,2k,4k,8k,12k…120k` RPS in 2 s increments (`loadgen -ramp -ramp-steps ... -ramp-dur 2s -sla 100ms`). The loadgen uses 512 workers and a 250 ms client timeout. Each step records `rps`, `p50/p95/p99`, `errors`, `sla_misses` (>100 ms), and `availability_pct`. Max Clean RPS marks the last step with 0 errors and p99 < 50 ms. Breaking Point marks the first step with errors over 1% or responses slower than the 100 ms SLA. For upload, media, parse, cache_read, cache_mixed, qr, mixed, and argon2, `post_anon_mib` records memory after 2 s idle. Infrastructure limits: app 2 vCPU / 512 MiB, PostgreSQL 17, Redis 7, and S3 1 vCPU / 256 MiB. The bench also runs `bench-tools` and `bench-slow`.

## Results

Tables for all 16 implementations sit in [`results/summary.md`](results/summary.md) and [`../index.html`](../index.html). Tables cover RPS, p50/p95/p99, memory, CPU, sweep, step-load, and cache stats. The excerpts below come from `results/raw.json`. They cover 16 implementations across 38 scenarios. Tables below show streaming establishment errors for php and kotlin on ws and grpc. They also show argon2 timeouts for deno.

### Throughput, RPS (median)

| scenario | go | rust | kotlin | node | bun | bun-aot | deno | elixir | python | php | csharp | java | cpp |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| db_read | 62 726 | 71 166 | 25 274 | 32 861 | 65 525 | 64 475 | 39 626 | 25 235 | 17 849 | 8 078 | 36 328 | 54 690 | 52 492 | 21 731 | 7 870 | 17 423 |
| db_write | 13 288 | 14 854 | 18 067 | 13 491 | 14 898 | 15 388 | 13 522 | 11 201 | 14 072 | 3 049 | 12 972 | 17 289 | 15 016 | 8 480 | 6 279 | 12 257 |
| db_join | 3 609 | 3 544 | 3 895 | 3 773 | 3 394 | 3 410 | 3 639 | 3 403 | 4 478 | 3 543 | 3 452 | 3 686 | 3 509 | 3 674 | 2 953 | 2 067 |
| batch_write | 10 817 | 10 918 | 11 709 | 8 230 | 11 299 | 11 723 | 9 217 | 8 982 | 9 107 | 2 869 | 9 535 | 12 927 | 12 303 | 8 441 | 5 204 | 9 798 |
| pipeline20 | 7 744 | 5 437 | 3 668 | 5 047 | 5 581 | 5 226 | 5 975 | 1 619 | 1 185 | 3 428 | 6 613 | 3 451 | 6 566 | 1 806 | 1 722 | 1 422 |
| transfer | 1 501 | 1 952 | 2 288 | 1 457 | 1 897 | 2 001 | 1 736 | 1 567 | 1 345 | 2 145 | 1 923 | 2 376 | 1 640 | 1 343 | 1 090 | 1 517 |
| pg_types | 10 174 | 11 055 | 4 660 | 2 449 | 8 066 | 8 952 | 3 008 | 3 451 | 1 662 | 3 347 | 9 953 | 10 048 | 11 052 | 1 903 | 1 366 | 470 |
| range_scan | 28 768 | 30 714 | 15 595 | 13 440 | 29 821 | 30 215 | 23 733 | 15 506 | 10 022 | 5 090 | 21 617 | 26 252 | 25 715 | 8 497 | 5 499 | 5 820 |
| latency_floor | 1 017 | 1 016 | 1 015 | 1 017 | 1 014 | 1 016 | 1 016 | 1 014 | 1 014 | 1 013 | 1 015 | 1 014 | 1 017 | 1 015 | 1 015 | 1 014 |
| cache_read | 47 917 | 93 647 | 53 214 | 65 593 | 69 823 | 68 716 | 71 241 | 34 746 | 22 694 | 9 405 | 63 520 | 68 109 | 61 513 | 33 889 | 9 085 | 19 131 |
| cache_mixed | 39 459 | 70 207 | 29 885 | 29 402 | 61 706 | 60 681 | 34 720 | 21 508 | 10 731 | 6 424 | 45 594 | 45 780 | 38 595 | 19 856 | 6 025 | 8 910 |
| media | 184 | 203 | 166 | 179 | 223 | 223 | 171 | 117 | 175 | 69.1 | 162 | 164 | 178 | 201 | 180 | 75.9 |
| media_read | 683 | 476 | 672 | 675 | 689 | 696 | 658 | 535 | 553 | 234 | 683 | 688 | 684 | 643 | 623 | 284 |
| upload | 6 113 | 14 712 | 2 793 | 4 936 | 15 464 | 17 580 | 2 270 | 1 969 | 5 544 | 2 855 | 2 953 | 6 398 | 6 225 | 883 | 604 | 1 403 |
| stream | 15 632 | 15 477 | 1 648 | 12 054 | 10 861 | 10 638 | 11 464 | 8 904 | 12 761 | 5 877 | 4 047 | 12 296 | 12 834 | 12 152 | 6 541 | 9 184 |
| aggregate | 801 | 700 | 266 | 744 | 794 | 803 | 790 | 663 | 736 | 94.5 | 780 | 730 | 798 | 747 | 768 | 33.5 |
| sse | 20 000 | 20 760 | 20 300 | 20 627 | 20 000 | 20 000 | 20 000 | 19 631 | 20 035 | 15 204 | 21 064 | 20 000 | 20 000 | 19 817 | 20 011 | 18 833 |
| ws | 18 504 | 19 536 | 0.0 | 19 871 | 19 660 | 19 647 | 18 778 | 19 524 | 19 930 | 20 000 | 19 984 | 19 963 | 18 435 | 19 891 | 12 421 | 19 652 |
| ws_broadcast | 2 628 | 2 453 | 1 104 | 2 056 | 16 293 | 21 258 | 2 481 | 903 | 2 016 | 0.0 | 4 327 | 2 664 | 2 771 | 1 102 | 65.3 | 1 032 |
| grpc | 19 981 | 20 691 | 19 846 | 19 038 | 20 138 | 20 081 | 16 736 | 20 354 | 20 175 | 0.0 | 20 160 | 20 138 | 20 407 | 20 388 | 4 054 | 13 369 |
| grpc_unary | 55 393 | 63 112 | 41 950 | 11 788 | 29 600 | 23 451 | 9 896 | 21 742 | 14 409 | 0.0 | 54 616 | 39 070 | 56 385 | 20 856 | 5 891 | 10 697 |
| grpc_client_stream | 42 980 | 57 946 | 15 246 | 9 537 | 21 580 | 14 899 | 8 079 | 18 856 | 9 000 | 0.0 | 44 473 | 13 070 | 33 018 | 9 200 | 2 862 | 7 075 |
| delay | 65 754 | 69 937 | 64 931 | 68 865 | 74 719 | 73 459 | 68 226 | 54 609 | 54 990 | 683 | 69 284 | 49 489 | 70 648 | 39 856 | 8 717 | 24 789 |
| static_file | 46 546 | 10 707 | 4 813 | 4 736 | 43 445 | 44 121 | 9 915 | 13 236 | 9 005 | 9 363 | 13 760 | 19 157 | 44 976 | 9 129 | 5 275 | 10 450 |
| parse | 7 459 | 10 468 | 2 881 | 3 192 | 6 197 | 11 393 | 5 192 | 1 794 | 2 302 | 2 256 | 4 675 | 8 423 | 10 111 | 2 585 | 1 921 | 225 |
| large_json | 3 889 | 4 240 | 3 463 | 3 132 | 5 744 | 6 363 | 4 111 | 742 | 1 451 | 3 086 | 3 036 | 5 262 | 7 597 | 1 268 | 918 | 971 |
| nested | 3 427 | 11 098 | 7 132 | 5 503 | 7 523 | 11 721 | 7 311 | 1 067 | 742 | 2 533 | 3 799 | 16 749 | 9 887 | 1 857 | 769 | 3 013 |
| compression | 1 480 | 1 098 | 1 145 | 1 420 | 2 080 | 2 133 | 1 929 | 568 | 836 | 1 177 | 1 637 | 1 374 | 1 759 | 812 | 554 | 544 |
| csv_import | 15.8 | 19.3 | 15.2 | 23.4 | 21.3 | 22.4 | 24.4 | 25.8 | 17.9 | 12.1 | 23.6 | 16.3 | 14.1 | 23.8 | 18.3 | 18.3 |
| csv_export | 540 | 1 405 | 2 271 | 155 | 430 | 570 | 196 | 24.8 | 134 | 436 | 696 | 1 338 | 2 438 | 298 | 122 | 24.2 |
| graphql | 5 985 | 11 266 | 984 | 4 738 | 17 453 | 17 317 | 6 653 | 4 741 | 1 109 | 2 276 | 8 301 | 11 874 | 14 676 | 7 344 | 2 211 | 1 631 |
| fortunes | 50 041 | 65 286 | 29 726 | 27 298 | 60 922 | 60 208 | 30 471 | 19 897 | 17 510 | 5 272 | 43 665 | 53 252 | 46 441 | 13 502 | 4 784 | 11 599 |
| qr | 32 498 | 51 594 | 36 235 | 10 356 | 37 816 | 41 821 | 13 188 | 3 808 | 6 556 | 3 501 | 36 814 | 32 660 | 38 843 | 51 923 | 13 894 | 30 225 |
| auth | 36 192 | 51 706 | 39 963 | 16 285 | 38 380 | 38 424 | 15 879 | 18 861 | 16 406 | 6 576 | 38 244 | 33 154 | 41 778 | 15 699 | 4 983 | 8 648 |
| password | 14.9 | 10.3 | 8.0 | 13.4 | 15.5 | 15.6 | 9.2 | 17.0 | 10.6 | 9.6 | 13.2 | 13.1 | 12.6 | 6.4 | 10.8 | 10.0 |
| argon2 | 43.1 | 34.0 | 19.9 | 43.4 | 52.2 | 52.2 | 18.8 | 64.8 | 34.2 | 28.0 | 58.6 | 36.9 | 50.9 | 6.4 | 58.2 | 38.9 |
| hash | 1 677 | 553 | 1 295 | 991 | 2 047 | 2 257 | 2 042 | 1 867 | 2 122 | 124 | 1 576 | 2 235 | 1 285 | 158 | 447 | 1 536 |
| mixed | 51 577 | 62 085 | 31 948 | 20 655 | 55 220 | 55 367 | 28 307 | 18 037 | 13 454 | 5 048 | 37 453 | 44 615 | 48 764 | 20 493 | 7 342 | 13 321 |

### Argon2id (m=16384 KiB, t=2, p=1, PHC hash+verify, semaphore 8, c=64)

| lang | RPS | p50, ms | p99, ms | peak, MiB | post-load, MiB |
|---|---:|---:|---:|---:|---:|
| elixir | 65 | 984.4 | 993.0 | 130.9 | 98.8 / 75% |
| csharp | 59 | 1 036.3 | 2 094.1 | 287.1 | 287.1 / 100% |
| ruby | 58 | 1 100.0 | 2 173.7 | 503.1 | 227.7 / 45% |
| bun-aot | 52 | 1 095.4 | 1 465.7 | 87.5 | 19.5 / 22% |
| bun | 52 | 1 176.3 | 1 401.6 | 114.8 | 42.3 / 37% |
| cpp | 51 | 1 106.8 | 2 308.7 | 189.4 | 45.9 / 24% |
| node | 43 | 1 017.6 | 2 113.4 | 223.4 | 101.1 / 45% |
| go | 43 | 1 457.0 | 1 688.3 | 257.1 | 240.2 / 93% |
| swift | 39 | 1 697.0 | 1 909.8 | 303.2 | 303.0 / 100% |
| java | 37 | 1 703.1 | 1 809.2 | 417.2 | 404.1 / 97% |
| python | 34 | 1 806.1 | 2 203.2 | 407.4 | 287.1 / 70% |
| rust | 34 | 1 887.2 | 2 011.5 | 162.0 | 33.7 / 21% |
| php | 28 | 2 267.5 | 2 495.1 | 399.0 | 271.2 / 68% |
| kotlin | 20 | 3 127.9 | 3 500.5 | 461.0 | 459.0 / 100% |
| deno | 19 | 3 189.5 | 3 988.0 | 419.1 | 183.9 / 44% |
| dart | 6 | 10 001.2 | 10 001.5 | 281.0 | 253.8 / 90% |

Eight slots and memory bandwidth cap Argon2 throughput. The table above lists RPS, p50, p99, peak memory, and post-load memory. No run exceeded the 512 MiB limit.

### Mixed workload: DB read p99 degradation

| lang | total RPS | db_read p99 isolated | mixed read p99 | degradation | mixed read p50/p95 | mixed QR p99 |
|---|---:|---:|---:|---:|---:|---:|
| rust | 62 085 | 4.29 | 3.23 | 0.75× | 0.89 / 1.84 | 1.90 |
| bun-aot | 55 367 | 6.83 | 5.37 | 0.79× | 0.53 / 3.32 | 1.94 |
| bun | 55 220 | 7.21 | 5.32 | 0.74× | 0.51 / 3.31 | 2.14 |
| go | 51 577 | 3.72 | 4.16 | 1.12× | 1.08 / 2.54 | 2.31 |
| cpp | 48 764 | 13.99 | 4.68 | 0.33× | 0.95 / 2.44 | 2.88 |
| java | 44 615 | 3.52 | 4.24 | 1.21× | 1.22 / 2.76 | 2.73 |
| csharp | 37 453 | 27.42 | 4.53 | 0.17× | 1.50 / 2.77 | 2.70 |
| kotlin | 31 948 | 47.35 | 27.39 | 0.58× | 1.23 / 3.05 | 14.04 |
| deno | 28 307 | 6.45 | 8.07 | 1.25× | 1.73 / 4.85 | 4.34 |
| node | 20 655 | 12.47 | 13.18 | 1.06× | 2.47 / 5.54 | 5.26 |
| dart | 20 493 | 5.63 | 6.61 | 1.18× | 3.14 / 5.28 | 3.13 |
| elixir | 18 037 | 3.90 | 5.32 | 1.36× | 3.56 / 4.70 | 9.83 |
| python | 13 454 | 7.53 | 11.32 | 1.50× | 5.08 / 8.84 | 5.45 |
| swift | 13 321 | 39.11 | 45.15 | 1.15× | 2.65 / 11.44 | 39.93 |
| ruby | 7 342 | 13.73 | 15.32 | 1.12× | 8.58 / 12.83 | 12.72 |
| php | 5 048 | 18.70 | 28.79 | 1.54× | 11.95 / 23.58 | 31.25 |

### Transfer FOR UPDATE (10 hot accounts)

| lang | RPS | p99, ms |
|---|---:|---:|
| java | 2 376 | 98.8 |
| kotlin | 2 288 | 112.3 |
| php | 2 145 | 51.5 |
| bun-aot | 2 001 | 115.6 |
| rust | 1 952 | 114.8 |
| csharp | 1 923 | 121.1 |
| bun | 1 897 | 128.7 |
| deno | 1 736 | 125.9 |
| cpp | 1 640 | 156.0 |
| elixir | 1 567 | 108.4 |
| swift | 1 517 | 115.3 |
| go | 1 501 | 164.8 |
| node | 1 457 | 146.4 |
| python | 1 345 | 162.7 |
| dart | 1 343 | 131.1 |
| ruby | 1 090 | 263.8 |

### Pipeline 20 SQL

| lang | RPS | p99, ms |
|---|---:|---:|
| go | 7 744 | 71.2 |
| csharp | 6 613 | 78.0 |
| cpp | 6 566 | 81.4 |
| deno | 5 975 | 52.7 |
| bun | 5 581 | 79.6 |
| rust | 5 437 | 75.3 |
| bun-aot | 5 226 | 80.4 |
| node | 5 047 | 51.2 |
| kotlin | 3 668 | 67.8 |
| java | 3 451 | 63.3 |
| php | 3 428 | 39.6 |
| dart | 1 806 | 59.5 |
| ruby | 1 722 | 153.6 |
| elixir | 1 619 | 63.5 |
| swift | 1 422 | 65.1 |
| python | 1 185 | 138.7 |

### Sweep c=1000, idle, cold start

| lang | sweep c=1000 | p99, ms | idle MiB | cold ms |
|---|---:|---:|---:|---:|
| bun | 72 707 | 44 | 39.3 | 489 |
| bun-aot | 72 529 | 45 | 13.3 | 311 |
| rust | 68 548 | 36 | 2.3 | 137 |
| go | 60 320 | 30 | 2.7 | 311 |
| cpp | 48 474 | 53 | 11.4 | 537 |
| java | 42 709 | 74 | 134.1 | 1000 |
| csharp | 35 363 | 69 | 13.7 | 734 |
| kotlin | 32 351 | 94 | 150.9 | 1420 |
| deno | 27 279 | 56 | 100.6 | 942 |
| node | 25 817 | 73 | 115.8 | 839 |
| elixir | 22 003 | 54 | 85.8 | 532 |
| python | 18 187 | 161 | 159.9 | 1010 |
| dart | 15 719 | 80 | 15.7 | 113 |
| swift | 15 467 | 1050 | 23.7 | 213 |
| php | 8 274 | 179 | 260.5 | 596 |
| ruby | 3 875 | 3190 | 174.8 | 898 |

## Observations

- In `mixed`, Rust, Bun AOT, Bun JIT, and Go lead the throughput table. C++ follows them. Degradation divides mixed read p99 by isolated db_read p99. Values under 1× mean the mixed run stayed smoother. JIT warmup and noise can produce that shape. Values over 1× point to event loop or CPU saturation.
- `transfer` keeps every balance sum unchanged. PostgreSQL row locks on 10 hot rows serialize the work. Java tops the transfer table. Ruby closes it. The full order sits in the transfer table above.
- `pipeline20` ranks Go first. Python closes the table. The pipeline table above lists every result.
- Cache reads hit Redis through singleflight in `cache_read`. `cache_mixed` mixes one hot key with many cold keys. Rust leads `cache_read`. Rust leads `cache_mixed`. Ruby trails both cache scenarios. PHP routes cache misses through a distributed Redis lock across 8 workers. A network round trip slows that path. The other stacks resolve misses in process. Tables above list cache throughput and p99 values.
- Step-load climbs open loop traffic in steps. Rust posts the highest Max Clean RPS. Ruby posts the lowest. Breaking Point marks the first step with errors over 1% or responses slower than the 100 ms SLA. Step-load values live in `results/summary.md` and `../index.html`.
- Media writes run MinIO S3 PUT plus a PostgreSQL insert. Bun JIT leads the media table. PHP trails it. MinIO caps the scenario at 1 vCPU and 256 MiB. SDK clients add CPU overhead on top of MinIO work. Ranges and per stack values sit in the media rows of `results/summary.md` and `../index.html`.
- JWT auth signs and verifies HS256 across 2 HTTP calls. Rust leads the auth table. Ruby trails it. Tables above list flows per second, p99, and peak memory.
- `db_join` joins `links` and `link_stats` over 100 rows. Python leads the join table. Swift trails it.
- `batch_write` writes 20 rows in one multi-row INSERT with 40 parameters. Java leads the batch table. PHP trails it.
- `media_read` reads the seeded object from MinIO through each stack S3 client. Bun AOT leads the table. PHP trails it.
- `large_json` serializes 2000 objects. C++ leads the table. Elixir trails it. Serialization dominates this scenario.
- Each stack generates QR codes itself. Each stack builds QR v2-M with mask 0 and a 1-bit PNG. Decoded pixels match across stacks. The pixel hash in the limitations section identifies the shared image. Dart leads the qr table. PHP trails it. Python precomputes GF tables and the layout. Go pools buffers and compresses with zlib BestSpeed.
- Errors show up in `upload`, `large_json`, `parse`, `password`, `argon2`, `hash`, `sse`, `ws`, `grpc`, `grpc_unary`, `csv_import`, `csv_export`, `grpc_client_stream`, `ws_broadcast` streaming establishment. Tables and `../index.html` list errors and peak memory per scenario. No run crossed the 512 MiB limit.

## Run and limitations

```sh
orb start
cd ~/Development/benchmarks/realworld
python3 run.py                                # everything; or --rebuild
python3 run.py --only argon2 --langs go,rust  # incremental: targeted scenarios/languages
python3 run.py --ramp-only --langs go,rust    # Step-load (SLA 100 ms) without restarting the other scenarios
python3 run.py --langs go                     # re-measure one language in full (cold/idle/sweep/ramp/cache)
```

Incremental mode accepts `--only` and `--langs`. Operators pass lists separated by commas, or use `--only=...` and `--langs=...`. The bench merges results by `(language, scenario)` into `results/raw.json`. Unselected rows keep values from the previous run. With `--only`, an existing language keeps `cold_start`, `idle`, `sweep`, `cache_stats`, and unselected endpoints. With `--langs` and no `--only`, the bench remeasures the language in full. The bench rebuilds `summary.md` and `../index.html` automatically. Incomplete rows show a dash in the tables. Containers start only for selected languages.

- One machine (M1 Pro, OrbStack) runs everything. Loadgen shares VM CPU and network with the app. Spread reaches tens of percent between runs on some scenarios. See `Run-to-run spread` in `results/summary.md` and the report. Host background load sometimes drops a flow onto an E-core.
- The cgroup limit is 2 vCPU. Go, Rust, and Kotlin each run both vCPUs in one process. Node, Bun JIT, Python, and Deno each run 2 workers or processes. Elixir runs one process. PHP runs 8 FrankenPHP workers.
- Singleflight differs per stack. Go, Rust, Kotlin, Elixir, C#, and Java run singleflight in process. Node, Bun JIT, Python, and Deno each keep an inflight map per worker or process, across 2 workers or processes. PHP uses a distributed Redis lock (`SET NX PX 2000` plus polling). The worker model causes this difference. `cache_db_queries` measures a delta across 1 s warmup and 3 measurements of 3 s. Table totals therefore run higher than the counter. `pipeline20` also differs per stack. Some drivers lack pipelining. The scenario shows how each stack handles pipelining. `post_anon_mib` records memory after 2 s idle without forced GC.
- `/qr`: all 16 implementations generate QR v2-M v19 with fixed mask 0. They encode a 1-bit grayscale PNG at 396×396. All 16 use the same 44 RS codewords RS(28+16) and the same masks. Decoded pixels match 1:1. The pixel hash is `8570d99d1623`. Compression uses zlib level 1, with Go at BestSpeed. `/password` runs bcrypt cost 10, so hash plus verify runs 2 KDFs. `/transfer` locks accounts in id order and avoids deadlocks. The sum of balances stays invariant.
- `/argon2` runs Argon2id v19 with m=16384 KiB, t=2, p=1, salt 16 bytes, and 32 byte output. Hash plus verify runs 2 KDFs with a PHC string (`$argon2id$v=19$m=16384,t=2,p=1$...`). Bun uses a 32 byte salt because `Bun.password` sets no salt. Rust uses `argon2` (`hash_password` and `verify_password`). Bun uses `Bun.password`. Its API sets no parallelism option, so the code checks the `p=1` PHC prefix. Python uses `argon2-cffi`. PHP uses `password_hash` and `password_verify`. Go uses `alexedwards/argon2id`. Kotlin uses Spring Crypto `Argon2PasswordEncoder`. Node uses the `argon2` package (argon2id plus PHC). Deno uses `hash-wasm` argon2id plus PHC. Elixir uses `argon2_elixir` (`hash_pwd_salt` and `verify_pass`, m_cost=14). C# uses `libargon2` plus PHC. Java uses `BouncyCastle` plus PHC. C++ uses `libargon2` plus PHC. Each language allows 8 concurrent slots. Go uses `chan`. Rust uses `tokio::sync::Semaphore`. Kotlin uses a coroutine `Semaphore`. C++ uses `counting_semaphore<8>`. Node, Bun JIT, and Python limit 4 per process across 2 processes. PHP uses `flock` on 8 lock files. Deno uses 8 Web Workers. Peak memory stays within the 512 MiB limit. Rust calls `mallopt`. Glibc otherwise holds 16 MiB chunks and the container dies by OOM.
