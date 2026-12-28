# Real-world benchmark: Go vs Rust vs Kotlin vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | **中文** | [한국어](README.ko.md) | [日本語](README.ja.md)

Mayank Chaubey 启发了这个 Docker 基准测试。它在资源限制下运行应用场景。它记录延迟尾部、内存使用、冷启动，以及并发下的变慢。`../micro` 保存 CPU 和 CLI 测量。`bun run ../report/src/main.tsx` 构建 `../index.html`。`results/summary.md`、`results/raw.json` 和 `results/run.log` 保存表格和原始数字。

## 技术栈：极简库，无框架、无 ORM

| 语言 | HTTP | DB | Redis / singleflight | QR / bcrypt / Argon2id | fan-out |
|---|---|---|---|---|---|
| Go | `net/http` | `pgx/v5` + `pgxpool` | `go-redis/v9` + `x/sync/singleflight` | 手写 QR v2-M (mask 0) + 1-bit PNG (`sync.Pool`, `zlib` BestSpeed, CRC32); `x/crypto/bcrypt`; `alexedwards/argon2id` + `x/crypto/argon2` (PHC hash/verify), 信号量 8 | goroutine + `net/http` 客户端 |
| Rust | `axum` | `deadpool-postgres` (20, `prepare_cached`) | `redis` (ConnectionManager) + 每键 tokio 互斥锁 | 手写 QR v2-M (mask 0) + 1-bit PNG (`flate2` fast); `bcrypt` 库 (`spawn_blocking`); `argon2` 库 (`spawn_blocking`, `Semaphore` 8, `mallopt`，使 glibc 归还 16 MiB) | `reqwest` + `tokio::join!` |
| Kotlin 2.5.0 | `Ktor` Netty（单个进程） | `HikariCP` + pgjdbc (20, 预编译语句) | `Jedis` (20) + 进程内 singleflight | 手写 QR v2-M (mask 0) + 1-bit PNG (`java.util.zip.Deflater` level 1); `jbcrypt` (cost 10); Spring Crypto `Argon2PasswordEncoder`（底层为 BouncyCastle）, 协程限流器 8; Ktor multipart; Nimbus JOSE JWT; AWS SDK Java v2 S3 | 通过协程向 bench-slow 发出 3 个并行调用 (async/await) |
| Node | `node:http` + `node:cluster` (2) | `postgres.js` (10/每个 Worker) | `redis` + Map 保存进行中的 promise | 手写 QR v2-M (mask 0) + 1-bit PNG (`deflateSync` level 1); `bcrypt` 异步; `busboy` 上传; `argon2` 包 (argon2id+PHC hash/verify), 限流器 4/进程 | `fetch` + `Promise.all` |
| Bun JIT | `Bun.serve` (2 个进程, `reusePort`) | `Bun.sql` (10/进程) | `Bun.RedisClient` + Map 保存进行中的 promise | 手写 QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `Bun.password` bcrypt; `Bun.password` argon2id, 限流器 4/进程 | `fetch` + `Promise.all` |
| Bun AOT | `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 (AOT 二进制的 2 个进程, `reusePort`, `alpine:3.20` + `libstdc++`) | `Bun.sql` (10/进程) | `Bun.RedisClient` + Map 保存进行中的 promise | 与 Bun JIT 相同的 TypeScript (手写 QR/PNG, `Bun.password` bcrypt/Argon2id, 限流器 4/进程) | `fetch` + `Promise.all` |
| Deno 2 | `Deno.serve` (2 个进程, reusePort, Rust/Hyper) | npm `postgres` (10 条连接) | npm `redis` + Map 保存进行中的 promise | 手写 QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `hash-wasm` (WASM, bcrypt + Argon2id) 在 8 个 Web Worker 中 | `fetch` + `Promise.all` |
| Elixir 1.19 | `Bandit` + `Plug` + `Plug.Parsers` (单个 BEAM 进程) | `Postgrex` (20) | `Redix` + GenServer singleflight | 手写 QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1/CRC32); `bcrypt_elixir`; `argon2_elixir` (m_cost=14 → 16384 KiB, PHC hash/verify) 在 8 个 dirty CPU 调度器上 (`+SDcpu 8`); `Joken` JWT | `Req`/`Finch` (3 个并行) |
| Python | `aiohttp.web` (2 个进程, `reuse_port`) | `asyncpg` (每进程连接池) | `redis.asyncio` + `asyncio.Task` 的 dict | 手写 QR v2-M (mask 0, GF 表 + 预计算版式) + 1-bit PNG (`zlib` level 1) 在 `to_thread` 中; `bcrypt` 在 `to_thread` 中; `argon2-cffi`, `asyncio.Semaphore(4)`/进程 | `ClientSession` + `asyncio.gather` |
| PHP | `FrankenPHP` worker 模式 (8 个 worker, OPcache+JIT) | `PDO pgsql` + 预编译语句 | ext-`redis` + 分布式 `SET NX PX` 锁 | 手写 QR v2-M (mask 0) + 1-bit PNG (`gzcompress` level 1/CRC32); `password_hash` bcrypt; `password_hash` `PASSWORD_ARGON2ID`, `flock` 信号量，8 个槽位 | `Guzzle` 异步 (`Utils::settle`) |
| C# / .NET 10 | `ASP.NET Core` Minimal API (Kestrel) | `Npgsql` 10 + `NpgsqlBatch`/自动预编译 (20) | `StackExchange.Redis` (3.6) + `ConcurrentDictionary<string, Lazy<Task>>` singleflight | 手写 QR v2-M (mask 0) + 1-bit PNG (`ZLibStream` Fastest/CRC32); `BCrypt.Net-Next`; `libargon2` Argon2id + PHC (原生, P/Invoke), `SemaphoreSlim(8)` | `HttpClient` + `Task.WhenAll` |
| Java 25 | JDK `com.sun.net.httpserver.HttpServer` + 虚拟线程 (`Executors.newVirtualThreadPerTaskExecutor`) | `HikariCP` 7 + `pgjdbc` 42.7 (20), 预编译语句 + 为 `pipeline20` 使用流水线批处理 (内部 `QueryExecutor` API) | `Jedis` 8 + `CompletableFuture` singleflight | 手写 QR v2-M (mask 0) + 1-bit PNG (`Deflater` BestSpeed/CRC32); `jBCrypt`; `BouncyCastle` Argon2id + PHC, `Semaphore(8)` | `java.net.http.HttpClient` + `CompletableFuture.allOf` |
| C++ | `Drogon` 1.9 (2 个 I/O 循环; 异步 ORM/Redis/HttpClient + 用于 KDF/上传的 16 线程阻塞池) | Drogon ORM/`libpq` (20, 异步; 预编译缓存) + `libpq` pipeline (20 条原始连接, `PQenterPipelineMode`) | `Drogon RedisClient` (20, 异步) + 进程内 singleflight | 手写 QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1); `libargon2` Argon2id + PHC; `libxcrypt` bcrypt; `libjwt` HS256; Drogon `MultiPartParser` | `drogon::HttpClient` (fan-out 3×75 ms 和 S3 SigV4) |

Node、Bun JIT、Bun AOT、Python 和 Deno 各运行 2 个进程。C# 运行一个 Kestrel 进程。Java 运行一个带虚拟线程和 SerialGC 的进程 (`-Xmx256m`, `MaxMetaspaceSize=80m`, `ReservedCodeCacheSize=48m`)。C++ 运行一个带 2 个 I/O 循环的 Drogon 进程。它的异步 ORM、Redis 和 HTTP 客户端与一个用于 KDF 和上传工作的阻塞池并行运行。另一个 20 线程池运行 libpq pipeline 和 transfer 查询。Deno 运行一个 `Deno.serve` 进程和 8 个 hash Worker。Elixir 运行一个 BEAM 进程和 8 个 dirty CPU 调度器，用于 bcrypt 和 Argon2 NIF。每种语言使用一个 20 条连接的 DB 连接池。C++ 额外增加 20 条原始连接，用于 libpq pipeline、transfer 和 media 工作。基准保留 8 个 worker：20 个 worker 空闲 anon 达 421 MiB（上限 512 MiB）且在负载下崩溃；惰性 GraphQL 模式 + 32M 内存上限保持稳定。

Bun AOT 使用与 Bun JIT 相同的 `server.ts` 和依赖项构建。 构建使用 Bun 1.5.0 运行 `bun compile --trim --no-compile-function-source --obfuscate`。 `Dockerfile.aot` 将输出打包为独立二进制文件。 运行时镜像为带 `libstdc++` 和 `libgcc` 的 `alpine:3.20`。 基准运行两个 AOT 进程。AOT 使用更少的空闲内存，启动也更快。 c=1000 的扫描中两种构建的结果接近。 AOT 在 `db_write`、`auth`、`upload`、`media_read`、`large_json`、`parse`、`db_join`、`batch_write`、`transfer`、`mixed` 和 `qr` 中领先。JIT 在 `db_read`、`media`、`stream`、`cache_read`、`cache_mixed` 和 `pipeline20` 中领先。 在 `../micro` 中，AOT 几乎在所有场景领先。JIT 在 `gzip`、`msgpack`、`ed25519` 和 `base64` 以及 `html` 中领先。

`lib/bench.ex` 在一个 BEAM 进程中启动 Bandit、Postgrex (20)、Redix 和一个含 256 条连接的 Finch 连接池。`ERL_FLAGS="+S 2:2 +SDcpu 8 +SDio 8"` 为 Elixir 提供 2 个常规调度器和 8 个 dirty CPU 调度器。`bcrypt_elixir` 和 `argon2_elixir` (m_cost=14，即 16384 KiB，PHC hash 和 verify) 并行运行在 dirty 调度器上。KDF 上限为 8，与其他技术栈的信号量上限一致。`/aggregate` 的 fan-out 通过 Finch 上的 Req 发出 3 个并行请求。一个 GenServer 实现 singleflight。ETS 保存 `db_queries` 统计。

Ktor (Netty) 在 Kotlin 中提供 HTTP 服务。阻塞的 JDBC 和 Redis 调用运行在上限为 64 的 `Dispatchers.IO` 上。`/aggregate` 的 fan-out 向 bench-slow 发送 3 个 async/await 协程。`pipeline20` 在 HikariCP 的预编译语句之上运行异步协程。Jedis 处理 Redis。AWS SDK Java v2 处理 S3。Ktor multipart 解析上传。Nimbus JOSE 处理 JWT。

每个技术栈使用标准库验证 HS256 JWT。Go 使用 `golang-jwt/jwt/v5`。Rust 使用 `jsonwebtoken`。Kotlin 和 Java 使用 Nimbus JOSE+JWT。Node、Bun JIT、Bun AOT 和 Deno 使用 `jose`。Elixir 使用 `Joken`。Python 使用 `PyJWT`。PHP 使用 `firebase/php-jwt`。C# 使用 `Microsoft.IdentityModel.JsonWebTokens`。每个技术栈使用一个 34 字节的密钥。`/upload` 的解析方式因技术栈而异。Rust 使用 `axum::Multipart`。Kotlin 使用 `Ktor multipart`。Bun JIT、Bun AOT 和 Deno 调用 `req.formData()`。Elixir 使用 `Plug.Parsers`。Java 使用 Apache Mime4j。Go 使用 `http.Request.MultipartReader`。Node 使用 `busboy`。Python 使用 `aiohttp.multipart()`。C# 通过 `IFormFile` 绑定表单。PHP 读取 `$_FILES`。

Deno 在首次调用 `/password` 或 `/argon2` 时创建其八个 Web Worker (`hash_worker.ts`、WASM `hash-wasm`、bcrypt 和 Argon2id)。空闲计时器在场景之间调用 `gc()` 并释放空闲 Worker。Deno 使用 `--v8-flags=--expose-gc` 运行。释放能让下一次 KDF 峰值保持在 512 MiB 内。其他场景不使用这些 Worker 运行。

Python 镜像设置 `MALLOC_ARENA_MAX=2`。否则 Glibc 会为每个连接池线程保留小的内存区域。此处 `ThreadPoolExecutor` 每个进程运行最多 14 个线程。在 `/password` 之后，Argon2id 会将内存推过 512 MiB 上限。

基准启动时，`loadgen -mkbucket` 创建存储桶。它将 `media-fixture.bin` (256 KiB，字节为 `(i*31+7)&0xff`) 放入存储桶。`GET /media/read` 读取该对象。MinIO RELEASE.2025-09-07 从 `elestio/minio:latest` 在 `bench-s3` 中运行。它获得 1 vCPU 和 256 MiB。Docker Hub 不提供官方的 `minio/minio` 镜像。`dl.min.io` 返回 410。启动时，`loadgen -mkbucket` 通过签名的 `PUT /bench` 创建 `bench` 存储桶。SigV4 凭据为区域 `us-east-1` 中的 `minioadmin/minioadmin`。对于 `POST /media`，12 个实现使用标准 S3 客户端。Bun JIT 和 Bun AOT 使用内置的 `Bun.S3Client`。Go 使用 `aws-sdk-go-v2/service/s3`。Rust 使用 `rust-s3`。Kotlin 和 Java 使用 AWS SDK Java v2 `software.amazon.awssdk:s3`。Node 和 Deno 使用 `@aws-sdk/client-s3`。Elixir 使用 `ExAws.S3`。Python 使用 `boto3`。PHP 使用 `aws/aws-sdk-php`。C# 使用 `AWSSDK.S3`。C++ 调用 `drogon::HttpClient` 并手工签名 SigV4。C++ 不使用 AWS SDK。客户端读取原始的 256 KiB 请求体。它使用路径样式向 MinIO 发送 `PUT media-<pid>-<n>.bin`。成功后，它将 `(object_key, bytes)` 插入 PostgreSQL 的 `media` 表。

## 如何阅读代码

每个实现位于 `realworld/apps/<language>/`。它重复一种领域顺序：

1. 入口点：`main.go` / `main.rs` / `Main.kt` / `server.js|ts` / `router.ex` / `server.py` / `index.php` / `Program.cs` / `Main.java`。入口点设置环境。它打开 PostgreSQL、Redis 和 S3 连接池。它列出路由并启动服务器。路由列表映射全部 38 个场景。
2. `http`：代码提供统一的 JSON 和原始响应。它解析请求体。例如 `http.go`、`web_util.py`、`Http.cs`。
3. `db`：代码处理 links、`/queries`、`/transfer`、`/top-links` 和 `/batch-write`。
4. `cache`：代码处理 Redis 以及 singleflight 或分布式锁。它提供 `/cache/{code}` 和 `/cache/stats`。
5. `auth`：代码通过 `/auth/token` 和 `/auth` 处理 HS256 JWT。
6. `media`：代码处理 multipart `/upload`、S3 `/media`、`/media/read` 和 `/stream`。
7. `compute`：代码处理 `/parse`、`/large-json` 和 fan-out `/aggregate`。
8. `qr`：代码生成 QR v2-M (mask 0) 和 1-bit PNG，尺寸为 396×396。Go 还使用缓冲池并使用 zlib。
9. `kdf`：代码在 `/password` 运行 bcrypt，在 `/argon2` 运行 Argon2id。一个信号量将 KDF 工作限制在 8 个槽位。

Java 将所有类保存在 `src/main/java/` (`Main`、`Http`、`Db`、`Cache`、`Auth`、`Media`、`Compute`、`Qr`、`Kdf`)。C# 将代码分布在 `Program` 以及 `Http`、`Db`、`Cache`、`Auth`、`Media`、`Compute`、`Qr` 和 `Kdf` 文件之间。Java Pipeline20 通过 `org.postgresql.jdbc` 中的 `QueryExecutor` 和 `CollectingBatchHandler` 发送流水线 pgjdbc 批处理。Bun AOT 复用 Bun JIT 的 `server.ts` 文件。Elixir 的 `Bench.Router` 仅注册路由。它将工作委派给 `Bench.Db`、`Bench.Cache`、`Bench.Auth`、`Bench.Media`、`Bench.Compute`、`Bench.Qr` 和 `Bench.Kdf`。

## 场景

- `GET /health`, `GET /links/code-0001`, `POST /links`, `GET /top-links` (联接 `links` 和 `link_stats`，按点击量排序的 100 行), `POST /batch-write` (`{"count":20}` → 在 `batch_items` 中写入 20 行，使用一条带 40 个参数的参数化多行 INSERT), `GET /auth/token` (HS256 签名：`sub`, `exp`, 当前的 `iat`) → `GET /auth` (使用 `Bearer` 的 HS256 验证；loadgen 的 `auth` 场景在一次流程中发出两次调用), `POST /upload`, `POST /media` (256 KiB → 通过标准 SDK 执行 S3 PUT + `INSERT INTO media`), `GET /media/read` (预构建对象 `media-fixture.bin` 256 KiB，通过 S3 客户端从 MinIO 读取；检查响应大小), `GET /stream` (1 MiB), `POST /parse` (校验和 999000), `GET /large-json` (2000 个对象的 JSON `{id, name, email, active, score}`，响应约 175 KiB，检查最小值 120 000 字节), `GET /aggregate` (3×75 ms), `GET /cache/code-0001` (Redis TTL 100 ms + singleflight; `GET /cache/stats`) 和 `GET /cache/code-0001..code-20000` (cache_mixed: loadgen 遍历 20 000 个代码 `code-%04d`；每第二个请求是带命中的热点 `code-0001`，其余是带未命中的冷键，TTL 100 ms；`links` 中种子行 20 000 行), `GET /qr` (QR v2-M → PNG 396×396，无 libqrencode), `POST /password` (bcrypt cost 10, hash+verify), `POST /argon2` (Argon2id v19 m=16384 KiB, t=2, p=1, salt 16, hash 32, 带 PHC 字符串以及共享在 8 个 KDF 上的信号量的 hash+verify；在 Bun 中，`Bun.password` 的 salt 固定为 32 字节且 p=1，因为 API 不提供 salt 或并行选项，所以代码检查 `p=1` 前缀；loadgen 以 64 个客户端运行 5 s 测量), `GET /queries?count=20` (pipeline20: 20 个 SELECT `code-0001..0020`，响应 `{"count":20,"sum":531}`), `POST /transfer` (`{"from":1..10,"to":1..10,"amount":1}`: 10 个热点账户上的并发事务)。
- `POST /transfer`: `BEGIN → SELECT balance … FOR UPDATE` (按递增 id 顺序锁定，无死锁) `→ UPDATE -amount/+amount → COMMIT`; `accounts` (10 行，起始值 1e9)，余额总和保持不变；loadgen 的 `-tx` 本身用本地 PCG 生成账户对。
- `mixed` (c=64): 70% DB 读取, 15% 缓存读取, 10% 写入, 5% QR。每个 goroutine 运行本地 `math/rand/v2` PCG。混合场景仅报告 DB 读取的 p50、p95 和 p99。
- 指标：loadgen 使用 c=64，预热 1 s，测量 3 s。它取 3 次运行的中位数。Argon2 使用预热 2 s，测量 5 s。`results/summary.md` 和报告在 `Run-to-run spread` 下发布运行间差异。某些场景的差异达到数十个百分点。操作员通过 `RW_RUNS`、`RW_DURATION`、`RW_WARMUP` 和 `RW_RAMP_DUR` 覆盖计时设置。基准每 150 ms 从 cgroup 采样 `anon`。应用 CPU 来自 `cpu.stat` (`usage_usec`, `throttled_usec`)。它相对于 2 vCPU 导出 `cpu_ms_per_req`、`cpu_util_pct` 和 `cpu_rps_per_sec`。基准还记录冷启动。扫描以 c=100、500 和 1000 运行，预热 1 s，测量 3 s。Step-load (`--ramp-only` 或完整运行) 发送开环的 `GET /links/code-0001` 请求。阶梯爬升 `1k,2k,4k,8k,12k…120k` RPS，间隔 2 s (`loadgen -ramp -ramp-steps ... -ramp-dur 2s -sla 100ms`)。loadgen 使用 512 个 worker 和 250 ms 客户端超时。每个阶梯记录 `rps`、`p50/p95/p99`、`errors`、大于 100 ms 的 `sla_misses` 和 `availability_pct`。Max Clean RPS 标记最后一个 0 错误且 p99 < 50 ms 的阶梯。Breaking Point 标记错误超过 1% 或响应慢于 100 ms SLA 的第一个阶梯。对于 upload、media、parse、cache_read、cache_mixed、qr、mixed 和 argon2，`post_anon_mib` 记录空闲 2 s 后的内存。基础设施限制：app 2 vCPU / 512 MiB、PostgreSQL 17、Redis 7 和 S3 1 vCPU / 256 MiB。基准还运行 `bench-tools` 和 `bench-slow`。

## 结果

全部 16 个实现的表格位于 [`results/summary.md`](results/summary.md) 和 [`../index.html`](../index.html)。表格涵盖 RPS、p50/p95/p99、内存、CPU、扫描、阶梯负载和缓存统计。以下摘录来自 `results/raw.json`，涵盖 16 个实现、38 个场景。以下表格显示 php 和 kotlin 在 ws 和 grpc 上的流式连接建立错误。它们还显示 deno 的 argon2 超时。

### 吞吐量，RPS（中位数）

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

### Argon2id（m=16384 KiB，t=2，p=1，PHC hash+verify，信号量 8，c=64）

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

八个槽位和内存带宽限制了 Argon2 的吞吐量。上表列出 RPS、p50、p99、峰值内存和负载后内存。没有一次运行超过 512 MiB 上限。

### 混合工作负载：DB 读取 p99 退化

| lang | total RPS | db_read p99 隔离 | mixed read p99 | 退化 | mixed read p50/p95 | mixed QR p99 |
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

### Transfer FOR UPDATE（10 个热点账户）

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

## 观察结果

- 在 `mixed` 中，Rust、Bun AOT、Bun JIT 和 Go 领先吞吐量表。C++ 紧随其后。退化值等于 mixed 读取 p99 除以隔离的 db_read p99。低于 1× 表示 mixed 运行更平稳。JIT 预热和噪声可能形成这种形态。高于 1× 表示事件循环或 CPU 已饱和。
- `transfer` 保持每个余额总和不变。10 个热点行上的 PostgreSQL 行锁将工作串行化。Java 位居 transfer 表首位。Ruby 排在末位。完整顺序见上方的 transfer 表。
- `pipeline20` 将 Go 排在首位。Python 排在表末。上方的 pipeline 表列出全部结果。
- `cache_read` 通过 singleflight 从 Redis 读取缓存。`cache_mixed` 将一个热点键与许多冷键混合。Rust 在 `cache_read` 中领先。Rust 在 `cache_mixed` 中领先。Ruby 在两个缓存场景中均落后。PHP 通过分布在 8 个 Worker 上的分布式 Redis 锁处理缓存未命中。一次网络往返会拖慢这条路径。其他技术栈在进程内解决未命中。上方表格列出缓存吞吐量和 p99 值。
- Step-load 以阶梯方式提升开环流量。Rust 达到最高的 Max Clean RPS。Ruby 的值最低。Breaking Point 标记错误超过 1% 或响应慢于 100 ms SLA 的第一阶。Step-load 数值位于 `results/summary.md` 和 `../index.html` 中。
- Media 写入运行 MinIO S3 PUT 加一次 PostgreSQL 插入。Bun JIT 在 media 表中领先。PHP 落后。MinIO 将该场景限制在 1 vCPU 和 256 MiB。SDK 客户端在 MinIO 工作之上增加了 CPU 开销。各技术栈的范围和数值见 `results/summary.md` 和 `../index.html` 的 media 行。
- JWT auth 完成 HS256 签名和验证，共使用 2 次 HTTP 调用。Rust 在 auth 表中领先。Ruby 落后。上方表格列出每秒流程数、p99 和峰值内存。
- `db_join` 对 100 行联接 `links` 和 `link_stats`。Python 在联接表中领先。Swift 落后。
- `batch_write` 写入 20 行，使用一条带 40 个参数的多行 INSERT。Java 在 batch 表中领先。PHP 落后。
- `media_read` 通过每个技术栈的 S3 客户端从 MinIO 读取预置对象。Bun AOT 在表中领先。PHP 落后。
- `large_json` 序列化 2000 个对象。C++ 在表中领先。Elixir 落后。序列化主导了这个场景。
- 每个技术栈自行生成 QR 码。每个技术栈构建 QR v2-M，mask 为 0，配有 1-bit PNG。各技术栈解码出的像素一致。限制一节中的像素哈希标识了共享图像。Dart 在 qr 表中领先。PHP 落后。Python 预计算 GF 表和版式。Go 使用缓冲池，并以 zlib BestSpeed 压缩。
- 错误出现在 `upload`, `large_json`, `parse`, `password`, `argon2`, `hash`, `sse`, `ws`, `grpc`, `grpc_unary`, `csv_import`, `csv_export`, `grpc_client_stream`, `ws_broadcast` 流式连接建立过程中。 表格和 `../index.html` 按场景列出错误和峰值内存。没有一次运行超过 512 MiB 上限。

## 运行与限制

```sh
orb start
cd ~/Development/benchmarks/realworld
python3 run.py                                # 全部；或 --rebuild
python3 run.py --only argon2 --langs go,rust  # 增量：定向场景/语言
python3 run.py --ramp-only --langs go,rust    # Step-load (SLA 100 ms)，不重启其他场景
python3 run.py --langs go                     # 完整重新测量一种语言 (cold/idle/sweep/ramp/cache)
```

增量模式接受 `--only` 和 `--langs`。操作员传入逗号分隔的列表，或使用 `--only=...` 和 `--langs=...`。基准按 `(language, scenario)` 将结果合并到 `results/raw.json`。未选中的行保留上一次运行的值。使用 `--only` 时，现有语言保留 `cold_start`、`idle`、`sweep`、`cache_stats` 和未选中的 endpoints。使用 `--langs` 且不使用 `--only` 时，基准完整重新测量该语言。基准自动重建 `summary.md` 和 `../index.html`。不完整的行在表格中显示破折号。容器仅为选中的语言启动。

- 一台机器 (M1 Pro, OrbStack) 运行全部。Loadgen 与 app 共享 VM CPU 和网络。某些场景运行间的差异达到数十个百分点。见 `results/summary.md` 和报告中的 `Run-to-run spread`。主机的背景负载有时会将一个流程放到 E-core 上。
- cgroup 上限是 2 vCPU。Go、Rust 和 Kotlin 各自在一个进程中用满两个 vCPU。Node、Bun JIT、Python 和 Deno 各运行 2 个 worker 或进程。Elixir 运行一个进程。PHP 运行 8 个 FrankenPHP worker。
- Singleflight 因技术栈而异。Go、Rust、Kotlin、Elixir、C# 和 Java 在进程内运行 singleflight。Node、Bun JIT、Python 和 Deno 各自在 2 个 worker 或进程中为每个 worker 或进程维护一个未完成请求映射。PHP 使用分布式 Redis 锁 (`SET NX PX 2000` 加轮询)。worker 模型造成这种差异。`cache_db_queries` 测量预热 1 s 和 3 次 3 s 测量中的增量。因此表格总计高于计数器。`pipeline20` 也因技术栈而异。一些驱动缺少流水线支持。该场景展示每个技术栈如何处理流水线。`post_anon_mib` 记录空闲 2 s 后、无强制 GC 的内存。
- `/qr`：全部 16 个实现生成 QR v2-M v19，mask 固定为 0。它们编码 1-bit 灰度 PNG，尺寸为 396×396。全部 16 个使用相同的 44 个 RS 码字 RS(28+16) 和相同的掩码。解码像素以 1:1 一致对应。像素哈希为 `8570d99d1623`。压缩使用 zlib level 1，Go 使用 BestSpeed。`/password` 运行 cost 10 的 bcrypt，因此 hash 加 verify 运行 2 个 KDF。`/transfer` 按 id 顺序锁定账户并避免死锁。余额总和保持不变。
- `/argon2` 运行 Argon2id v19，参数为 m=16384 KiB、t=2、p=1、salt 16 字节和 32 字节输出。Hash 加 verify 以 PHC 字符串运行 2 个 KDF (`$argon2id$v=19$m=16384,t=2,p=1$...`)。Bun 使用 32 字节 salt，因为 `Bun.password` 不设置 salt。Rust 使用 `argon2` (`hash_password` 和 `verify_password`)。Bun 使用 `Bun.password`。其 API 不设置并行选项，所以代码检查 `p=1` PHC 前缀。Python 使用 `argon2-cffi`。PHP 使用 `password_hash` 和 `password_verify`。Go 使用 `alexedwards/argon2id`。Kotlin 使用 Spring Crypto `Argon2PasswordEncoder`。Node 使用 `argon2` 包 (argon2id 加 PHC)。Deno 使用 `hash-wasm` argon2id 加 PHC。Elixir 使用 `argon2_elixir` (`hash_pwd_salt` 和 `verify_pass`，m_cost=14)。C# 使用 `libargon2` 加 PHC。Java 使用 `BouncyCastle` 加 PHC。C++ 使用 `libargon2` 加 PHC。每种语言允许 8 个并发槽位。Go 使用 `chan`。Rust 使用 `tokio::sync::Semaphore`。Kotlin 使用协程 `Semaphore`。C++ 使用 `counting_semaphore<8>`。Node、Bun JIT 和 Python 每个进程限制 4 个，共 2 个进程。PHP 在 8 个锁文件上使用 `flock`。Deno 使用 8 个 Web Worker。峰值内存保持在 512 MiB 上限内。Rust 调用 `mallopt`。否则 Glibc 会保留 16 MiB 的块，容器会因 OOM 而退出。
