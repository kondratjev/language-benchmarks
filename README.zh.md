# Benchmarks: Go vs Rust vs Kotlin vs C++ vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java vs Dart vs Ruby vs Swift

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | **中文** | [한국어](README.ko.md) | [日本語](README.ja.md)

![License](https://img.shields.io/badge/License-MIT-green) ![Languages](https://img.shields.io/badge/Languages-16-blue) ![Tests](https://img.shields.io/badge/Tests-42-blue) ![Offline](https://img.shields.io/badge/Offline-no_CDN-lightgrey)

十六个实现通过了 42 项测试。十五种语言各贡献一个实现，Bun AOT 则为 Bun 代码增加一个编译变体。`realworld/` 中的测试台运行基于 PostgreSQL、Redis 和 MinIO S3 的 HTTP 应用。`micro/` 中的集合运行 CPU 和 CLI 任务。交互式报告位于 [`index.html`](index.html)（EN）和 [`index.ru.html`](index.ru.html)（RU）。报告无需 CDN 即可离线工作。本地构建通过 `bun run report/src/main.tsx` 运行。GitHub Pages 在 `benchmarks` 仓库发布后提供 [EN](https://kondratjev.github.io/language-benchmarks/index.html) 和 [RU](https://kondratjev.github.io/language-benchmarks/index.ru.html) 页面。原始数据位于 `*/results/raw.json`。

## 导航

| 内容 | 位置 | 包含什么 |
|---|---|---|
| **报告** | [`index.html`](index.html) / [`index.ru.html`](index.ru.html) · [在浏览器中打开](https://kondratjev.github.io/language-benchmarks/index.html)（`bun run report/src/main.tsx`）| 页眉中的旗帜切换器；16 个实现 × 42 项测试；表格、SVG 图表、紧凑的场景行、语言过滤器、工具提示、将图表或表格导出为 PNG；16 家供应商的 CPU 利用率、资源等价性和全栈成本，带货币切换器 € / $ / ₽（包括独联体：Selectel、Timeweb Cloud、Yandex Cloud、VK Cloud；注明每家供应商的来源国家）|
| **真实世界** | [`realworld/`](realworld/README.md) | Docker：15 种语言 + Bun AOT，HTTP + PostgreSQL 17 + Redis 7 + MinIO S3，38 个场景，每应用限额 2 vCPU / 512 MiB |
| **Micro / CLI** | [`micro/`](micro/README.md) | 25 项相同的 CPU 工作负载 + hyperfine（wall/CPU/RSS），本地或在 Linux 容器中运行 |
| **汇总** | `realworld/results/summary.md`、`micro/results/summary.md` | 最新运行的 Markdown 表格 |
| **原始数据** | `realworld/results/raw.json`、`micro/results/raw.json` | 全部运行、中位数、内存、CPU（`cpu.stat`）、sweep、hyperfine |

## 快速开始

```sh
# realworld（需要 Docker / OrbStack）
cd realworld && python3 run.py               # 全部，约 40 分钟
python3 run.py --only argon2 --langs go,rust  # 单个场景，约 1 分钟
python3 run.py --ramp-only --langs go,rust   # 选定语言的阶梯负载（SLA 100 ms）

# micro：无需本地工具链（仅 Docker）
cd micro && python3 run.py --docker           # 15 个镜像 + compute + hyperfine
python3 run.py --docker --only ndjson --langs go  # 增量运行
python3 run.py --docker --langs rust --hyperfine

# 本地 micro：go、cargo、kotlin (mvn)、node、bun、python3、php、hyperfine
cd micro && python3 run.py

# 报告（index.html EN + index.ru.html RU）
bun run report/src/main.tsx
```

两个 runner 都可单独重跑某些场景和语言（`--only`、`--langs`），把结果追加到 `results/raw.json`，并重建 `summary.md` 和 `index.html`。

## 如何阅读代码

两部分遵循相同的领域划分，从入口点逐层向下：

| 层 | 真实世界（`realworld/apps/<language>/`）| Micro（`micro/compute/<language>/`）|
|---|---|---|
| 入口与路由 | `main` / `server` / `index` / `router` / `Program` / `Main`：初始化、客户端、路由索引 | `main` / `bench` / `Program` / `Main`：`MICRO_ONLY`、运行顺序、`report` |
| 领域 | `db`、`cache`、`auth`、`media`、`compute`、`qr`、`kdf` | `math`、`crypto`、`text`、`compression`、`runtime` |
| 共享 | `http`：JSON 响应与错误 | — |

对于 Go 实现（`realworld/apps/go/` 和 `micro/compute/go/`），这里是参照：`main.go` 只包含初始化和路由/基准测试列表，其后每个领域一个文件。其他语言遵循各自约定重复相同名称（`Program.cs`/`Main.java`、Rust/JS 模块、Elixir 中的 `Bench.Router`）。在 Python 中，`web_util.py`、`math_bench.py` 和 `compression_bench.py` 这样命名是为了不遮蔽标准库；在 Java micro 中使用 `MathBench`/`RuntimeBench`，是为了避免与 `java.lang.Math`/`Runtime` 冲突。

## 测量内容

### 真实世界（Docker，每应用 2 vCPU / 512 MiB）

在 `realworld/` 中，16 个实现运行同一个 HTTP 应用。大多数技术栈使用极简库。C++ 使用 Drogon 1.9 与异步的 `DbClient`、`RedisClient` 和 `HttpClient`。其数据库层结合 libpq 与预备语句缓存。libpq pipeline 模式服务于 `pipeline20`。`drogon::HttpClient` 处理 fan-out 和 S3 SigV4 请求。OpenSSL、`libargon2` 和 `libxcrypt` 提供密码学原语。C++ 还自带 QR 与 PNG 代码。Go 使用 `net/http` 和 `pgxpool`。Rust 使用 `axum` 和 `deadpool-postgres`。Kotlin 使用基于 Netty 与协程的 `Ktor`、`HikariCP`、`Jedis`、基于 `java.net.http` 的手工 SigV4 以及 `kotlinx.serialization`。Node 使用 `node:http` 和 `postgres.js`。Bun JIT 使用 `Bun.serve` 和 `Bun.sql`。Bun AOT 用 `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 把同一代码编译为两个进程。Deno 2 运行于 `Deno.serve`，使用 npm 包 `postgres` 和 `redis`，并以 `hash-wasm` 完成 bcrypt 与 Argon2id。Elixir 1.19 使用 `Bandit` 和 `Plug`，结合 `Postgrex` 与 `Redix`，以及 `bcrypt_elixir` 和 `argon2_elixir`。Python 使用 `aiohttp` 和 `asyncpg`。PHP 8.6 以 worker 模式运行 FrankenPHP 与 `PDO`。C# 在 .NET 10 上使用 ASP.NET Core Minimal API、`Npgsql`、`StackExchange.Redis`、`BCrypt.Net` 和原生 `libargon2`。Java 25 使用带虚拟线程的 JDK `HttpServer`、`HikariCP`、`pgjdbc`、`Jedis` 和 `jBCrypt`。Dart 3.14 使用 `shelf`，在共享端口上运行 2 个 HTTP isolate，使用 `postgres` Pool、`redis`、`graphql_server2`、S3 的 `aws_client`、`shelf_multipart`，以及纯 Dart 的 `argon2`/`bcrypt`/`cryptography`。Ruby 3.4 使用 Sinatra（Puma，2 个工作进程），配合 `pg`、`redis`、`graphql-ruby`、`jwt`、官方 `aws-sdk-s3` 以及原生 `bcrypt`/`argon2` gem。Swift 6.2 使用 SwiftNIO 上的 Hummingbird，配合 `postgres-nio`、`valkey-swift`、`graphql-swift`、`grpc-swift`、`jwt-kit`、Soto S3，并以 libargon2/libxcrypt FFI 做密码哈希。完整的库树见 [`realworld/README.md`](realworld/README.md)。

`/media` 场景把 256 KB 发送到 MinIO RELEASE.2025-09-07（`bench-s3`，镜像 `elestio/minio:latest`，存储桶 `bench`），通过标准 S3 客户端，并把元数据插入 PostgreSQL。客户端：Bun.S3Client、Go/Node/Deno/C#/Java 中的 AWS SDK、rust-s3、ExAws.S3、boto3、aws-sdk-php。这些库还处理 JWT HS256 与 multipart `/upload`：golang-jwt、jsonwebtoken、libjwt、jose、Joken、PyJWT、firebase/php-jwt、Microsoft.IdentityModel、Nimbus；axum::Multipart、wardrobe、req.formData()、Plug.Parsers、Mime4j、busboy、aiohttp、MultipartReader。Kotlin 通过 `Jedis` 访问 Redis；Elixir 通过 `Req`/`Finch` 计算 fan-out。

38 个场景：`db_read`、`db_write`、`db_join`（`GET /top-links`：`links` 与 `link_stats` 的 JOIN，100 行带排序，索引 `link_stats(clicks DESC, link_id)`）、`batch_write`（`POST /batch-write`：一条多行 INSERT 写入 20 行，涉及 40 个参数）、`auth`（一个流程：`GET /auth/token` HS256 签名 → 带 `Bearer` 的 `GET /auth` 验证，2 次 HTTP 调用）、`upload`（multipart 2×100 KB）、`media`（256 KB → S3 PUT + 向 PostgreSQL 插入元数据）、`media_read`（从 MinIO GET 一个已就绪的 256 KB 对象）、`stream`（1 MiB）、`parse`（来自 2000 个对象的 JSON，校验和 999000）、`large_json`（GET `/large-json`，来自 2000 个对象的 JSON，响应约 175 KB）、`aggregate`（fan-out 3×75 ms）、`cache_read`（Redis TTL 100 ms + singleflight）、`cache_mixed`（50% 请求命中热点键 `code-0001`，50% 在 20 000 个冷键上未命中，Redis TTL 100 ms）、`qr`（QR v2-M → 1-bit PNG 396×396）、`password`（bcrypt cost 10）、`argon2`（Argon2id m=16384 KiB、t=2、p=1、信号量 8）、`mixed`（70% 读取 / 15% 缓存读取 / 10% 写入 / 5% QR，c=64）、`pipeline20`（一条查询中的 20 个 SELECT，`sum=531`）、`transfer`（在 10 个热点账户上并发 `FOR UPDATE`），另有 `hash`、`nested`、`sse`、`ws`、`grpc`、`grpc_unary`、`grpc_client_stream`、`delay`、`fortunes`、`compression`、`graphql`、`csv_import`、`csv_export`、`pg_types`、`range_scan`、`latency_floor`、`static_file` 和 `ws_broadcast`。

指标：RPS 与 p50/p95/p99（loadgen c=64，预热 1 秒，测量 3 秒，3 次运行的中位数；argon2 使用预热 2 秒和测量 5 秒）、来自 cgroup 的峰值/负载后匿名内存、CPU（`cpu.stat`：2 vCPU 利用率、每请求 CPU ms、throttling）、冷启动、空闲内存、并发 sweep 100/500/1000（预热 1 秒，测量 3 秒）以及阶梯负载（RPS 台阶 1k→120k，每台阶 2 秒，SLA 100 ms）：最大无错误 RPS 与崩溃点（首个错误率/SLA 未命中率超过 1% 的台阶）。运行间波动发布于 `realworld/results/summary.md` 和报告中（`Run-to-run spread`）；参数可由 `RW_RUNS`/`RW_DURATION`/`RW_WARMUP`/`RW_RAMP_DUR` 覆盖。

### Micro / CLI（25 项工作负载）

`fib(38)`、`sieve 50M`、`hash` FNV-1a 64 MiB×4、`sha256` 64 MiB、`gzip` 200×64 KiB、`brotli` Brotli q4 压缩+解压 200×64 KiB、`regex` 100k×16、`sort` 2M u32、`alloc` 500k、`json` 100k、`msgpack` 200k、`spawn` 100k 任务、`dot` 4M float64、`lru` 500k、`ed25519` 10k 签名+验证、`base64` 64 KiB × 200 编码+解码、`html` UTF-8 验证 + HTML 转义 64 KiB × 1000、`hmac` HMAC-SHA256 4 KiB × 20 000、`matmul` 120×120 float64 × 3、`aesgcm` AES-256-GCM 4 KiB × 20 000 加密+解密、`url` URL 与 query/form 解析（8 个 URL + 4 个表单体 × 2000）、`ndjson` 流式解析器 850k 行（65.34 MiB，校验和 `738462:313846546141:922703641`）、`datetime`、`bigint`、`jsonschema`。5 次运行的中位数；16 个实现（15 种语言 + Bun AOT）的全部校验和一致。每项工作负载在进程内运行一次，因此 JIT 与首次调用都进入测量时间。测量覆盖冷 CLI 行为。5 次运行的波动见 `micro/results/summary.md` 和报告。

## 测量结果显示什么

- 编译型技术栈与 JS 运行时在数据库读取上非常接近。在 `db_read` 中，Rust 领先，其次是 Bun JIT, Bun AOT, Go。在 `db_write` 中，Kotlin 领先。在高并发 sweep 中，Bun JIT 与 Bun AOT 领先。在 `upload` 中，Bun AOT 领先，其次是 Bun JIT 和 Rust。确切数字见 `index.html` 和下方表格。
- 在 `cache_mixed` 中，Rust 领先，其次是 Bun JIT, Bun AOT, Java, C#。尾延迟的离散程度明显大于吞吐量的离散程度。约一半请求未命中缓存而访问 PostgreSQL，其余请求命中热点键。PHP 在其各 worker 之间用分布式 Redis 锁保护热点键，因此每次未命中都要支付一次网络往返开销。其他实现都在进程内使用合并请求（singleflight）。在 `cache_read` 中，Rust 领先，其次是 Deno, Bun JIT, Bun AOT。该场景运行结果：无错误。
- 在 `mixed` 中，Rust 领先，其次是 Bun AOT, Bun JIT, Go。这里的 p99 尾延迟退化定义为混合场景与单独 `db_read` 之比。C# 和 C++ 的退化最低。在空闲内存方面，Rust 最低，Go 第二。PHP 的空闲内存最高。
- 在 `pipeline20` 中，驱动决定结果。Go 领先，其次是 C#, C++, Deno。在 `transfer` 中，领先集团非常密集：Java, Kotlin, PHP, Bun AOT, Rust。Ruby 排在该集团末尾。在 `aggregate` 中，Bun AOT 领先。最低组是 PHP, Swift。
- Argon2id 在信号量下执行 hash 和 verify。Elixir, C# 领先，其次是 Ruby, Bun AOT, Bun JIT。Dart 排在末尾。所有实现都在该负载的内存限额内。Bun AOT 的峰值内存最低，Ruby 最高。负载结束后保留内存最多的是 C#, Swift, Kotlin，保留最少的是 Rust。Python 通过 `MALLOC_ARENA_MAX=2` 限制其竞技场。Elixir 使用 `argon2_elixir`，其中 `m_cost=14`。Deno 计算 Argon2id 时使用 8 个 WASM worker。该场景运行结果：出现错误，确切数字见报告。
- QR PNG：每个实现都自行计算二维码并编码 PNG。所有实现生成的像素完全相同。在 QR 场景中，Dart 领先，其次是 Rust, Bun AOT, C++。PHP 排在末尾。在 bcrypt 中，Elixir 领先，其次是 Bun AOT, Bun JIT。
- C# 在 .NET 上结合 Kestrel 与 Npgsql，在 QR 中位居 Rust 之后的第二名。该技术栈在 auth 和 cache_read 中保持领先集团。在 `pipeline20` 中，C# 紧随 Go 之后。C# 在 `mixed` 中的尾延迟退化为样本中最低。它的峰值内存属于上层，而空闲内存保持很低。
- Java 使用虚拟线程与 JDK HttpServer，在 `mixed`、auth 和高并发 sweep 中保持上层表现。该技术栈在 `pipeline20` 中属于下层。Java 的 Argon2id 明显慢于领先集团。JVM 的空闲内存占用很大，冷启动在本样本中属于较慢一档。
- Deno 基于 `Deno.serve` 与 Rust/Hyper，在 cache_read 中保持第二名。该技术栈在 upload 和 QR 中属于下层。Deno 计算 Argon2id 时通过 `hash-wasm` 使用 8 个 Web Worker，并在 Argon2id 集团中排在最末。Deno 的空闲内存很高，冷启动属于较慢一档。
- Elixir 基于 Bandit 与 Plug，结合 Postgrex 和 Redix，在 Argon2id 和 bcrypt 中领先。该技术栈在 QR 中排在末尾。在 `pipeline20` 和 parse 中，Elixir 属于下层。NIF `bcrypt_elixir` 和 `argon2_elixir` 运行在 8 个 dirty CPU 调度器上。Elixir 在 micro 中属于最慢一档。
- Bun AOT 用 `bun compile --trim --no-compile-function-source --obfuscate` 将同一代码编译为两个进程。AOT 的空闲内存低于 JIT。AOT 冷启动属于快速一档。在 micro 中，AOT 比 JIT 完成得更快，但占用更多内存。在 Argon2id 中，AOT 保持上层表现且该场景峰值内存很低。AOT 领先 JIT 的场景：db_write, auth, upload, media_read, large_json, parse, db_join, batch_write, transfer, mixed, qr。JIT 领先 AOT 的场景：db_read, media, stream, cache_read, cache_mixed, pipeline20。
- JWT auth 完成 HS256 的签名与验证，共 2 次 HTTP 调用。Rust 领先，其次是 C++, Kotlin, Bun AOT, Bun JIT。Ruby 排在末尾。该场景运行结果：无错误。
- 带 JOIN 的复杂 SELECT 处理大量行，结果非常密集。Python 领先，其次是 Kotlin, Node, Java。Swift 排在末尾。在批量写入中，Java 领先，PHP 以较大差距垫底。两个场景的错误情况：无错误。
- 从 S3 读取已存储对象时，上层集团非常密集。Bun AOT 领先，其次是 Bun JIT, Java, C++, C#。在大 JSON 中，C++ 领先，其次是 Bun AOT, Bun JIT, Java。Elixir 排在 JSON 集团末尾。两个场景的错误情况：无错误。
- 在 URL 与 query/form 解析中，C++ 领先。最慢一档是 Ruby 和 Elixir。
- 在 base64 中，PHP 领先。在 HTML 转义和 UTF-8 验证中，Rust 领先，Elixir 排在该集团末尾。在 HMAC-SHA256 中，Go 领先。在矩阵乘法中，C++ 领先，Python 以较大差距垫底。
- 在 AES-256-GCM 中，Go 领先。Deno 与其他实现拉开较大差距排在末尾。Go、OpenSSL、.NET、JVM 和 Bun 使用硬件 AES。此构建中的 RustCrypto `aes-gcm` 在 arm64 上走软件路径。所有实现的标签校验和一致。
- 在 Brotli q4 中，Bun AOT 领先，其次是 Bun JIT。Go 以较大差距垫底。Bun 与 Bun AOT 的压缩结果比其他实现更大。所有实现的解压输出 FNV-1a 校验和均一致。Node 与 Deno 通过 `node:zlib`。Go 使用纯 Go 无 CGO 的 `andybalholm/brotli` 移植，为软件路径付出代价。
- 在 gzip 中，Bun AOT 领先，其次是 Bun JIT 和 C#。Go 排在末尾。各实现都在 API 允许时显式设置压缩级别。C# 只使用 `CompressionLevel.Optimal`。各语言的压缩大小见 micro 表格。所有实现的解压输出 FNV-1a 校验和均一致。
- 在 media 中，MinIO 构成瓶颈，因此各实现的吞吐量趋于收敛。Bun JIT, Bun AOT 领先该集团。PHP 排在末尾。所有实现都向 `media` 写入同一对象。Bun JIT 的每请求应用 CPU 消耗最低。SDK 客户端在 CPU 消耗中占显著份额。该场景运行结果：无错误。
- 在阶梯负载中，Rust 的无错误 RPS 最高，其次是 Bun JIT, Go, Bun AOT。崩溃点落在错误或慢响应首次越过 SLA 阈值的台阶上。Ruby 排在该无错误 RPS 列表末尾。
- Linux 虚拟机 Docker 中的 Micro：Rust 总时间最佳，其次是 Bun AOT, C++, Go。Dart 排在末尾，其前是 Python。各工作负载的领先者：fib: C++, sieve: C++, regex: Bun AOT, sort: Bun AOT, json: Bun AOT, spawn: Bun AOT, ndjson: Bun AOT, alloc: C++, msgpack: Rust, lru: Swift, ed25519: Rust, gzip: Bun AOT, sha256: Bun AOT。

## 不予抹平的不可比之处

完整表格见 `index.html` / `index.ru.html`（`#method-diff`）。下方各条直接列出每一处不可比之处：

- **HTTP 与 worker：** Go、Rust 和 Kotlin 在 2 vCPU 上运行一个进程。Node、Bun JIT、Python 和 Deno 运行 2 个 worker 或进程。Elixir 运行一个进程。PHP 运行 8 个 FrankenPHP worker。C# 和 Java 使用线程池和虚拟线程。worker 模型属于技术栈本身，对吞吐量和尾延迟影响最强。
- **缓存 singleflight：** Go、Rust、Kotlin、Deno、Elixir、C# 和 Java 在进程内保持 singleflight。Node、Bun 和 Python 每个 worker 维护一个 inflight map。PHP 使用带轮询的分布式 Redis 锁（`SET NX PX 2000`）。`cache_db_queries` 统计方法部分所述预热与测量窗口的增量。
- **`pipeline20`：** Go 使用 `pgx.Batch`。C# 使用 `NpgsqlBatch`。C++ 通过带预备语句的 `PQenterPipelineMode` 使用 libpq pipeline。Rust 使用 `try_join_all`。Node、Bun 和 Deno 预留连接并用 `Promise.all` 组合 promise。Java 和 Kotlin 通过 HikariCP 并行运行虚拟线程和协程。Elixir、Python 和 PHP 顺序执行查询或通过连接池执行。该场景以各自 pipeline 风格测量每个驱动。
- **密码学后端（`aesgcm`、`sha256`、`hmac`）：** Go、OpenSSL（包括 C++）、.NET、JVM 和 Bun 通过硬件指令路由 AES 与 SHA。RustCrypto `aes-gcm` 在此构建中于 arm64 上走软件路径。Rust 以 `asm` 构建 `sha2`。PHP 通过标准库计算。比较中保留这些原生后端。共享的 OpenSSL 后端会掩盖被测的平台差异。Dart 运行纯 Dart 加密（package:crypto 哈希、cryptography AES-GCM/Ed25519），无原生绑定——全是软件路径，比硬件 AES/SHA 栈慢几十到几百倍。Ruby（原生 OpenSSL）和 Swift（swift-crypto/BoringSSL）也走原生路径。
- **Brotli/gzip：** Bun 1.5 自带 Rust Brotli 编码器，输出大于其他技术栈。C# `BrotliStream` 不支持显式 q4，使用 `CompressionLevel.Optimal`。各实现都在 API 允许处显式设置 gzip 级别 6。Deno 和 C# 的 gzip 输出大小仍在其他技术栈范围之外。
- **JSON（`parse`、`large_json`、micro JSON/NDJSON）、S3 SDK（`media`/`media_read`）、JWT 库（`auth`）、KDF（`argon2`/`password`）、QR、regex、MessagePack、Ed25519/spawn：** 比较使用各生态的平台库。API、缓冲和分配差异是结果的一部分。
- **`url`：** C# 使用 `WebUtility.UrlDecode` 解码。键值对拆分与 `+` 转空格在 C# 中仍为手工。其他技术栈使用标准表单解析器。
- **`batch_write`：** 统一后，全部 16 个实现都以单个参数化多行 `INSERT` 写入 40 个参数，不带显式事务；只剩参数语法（`$n`、`?`、`@pN`）与驱动差异。

## 各技术栈在何处胜出

| 任务类别 / 场景 | 本次运行中的胜出者 | 应如何选择 |
|---|---|---|
| 纯 I/O 与数据库（`db_read`、`db_write`、`auth`、`cache_read`）| **Bun AOT**：db_read 64.5k; **Bun JIT**: db_write 14.9k; **Rust**: cache_read 93.6k; **Rust**: auth 51.7k | Bun AOT/JIT：追求最高 RPS 的 TypeScript/BFF；Rust/Go：可预测的尾延迟、内存密度与快速 auth 流程 |
| Mixed 70/15/10/5 与尾延迟韧性 | **Rust** 62.1k （退化 0.75×), **Bun AOT** 55.4k (0.79×), **Go** 51.6k (1.12×), **Bun JIT** 55.2k (0.74×) | Rust/Go：紧凑的生产负载；Bun：在 JS 运行时上追求最高吞吐量 |
| SQL pipeline、stream、parse | **Go**: `pipeline20` 7 744 (p99 71 ms), stream 15.6k, parse 7.5k; C# `NpgsqlBatch` 6 613; Bun AOT parse 11.4k | Go：通用 I/O+CPU 后端与流式处理 |
| QR PNG、bcrypt、Argon2id | QR：**Dart** 51.9k, Rust 51.6k, Bun AOT 41.8k. Argon2id: **Elixir** 64.8 rps, C# 58.6, Ruby 58.2; bcrypt: Elixir 17.0, Bun AOT 15.6 | Rust/Elixir：QR/密码学/CPU；Bun：原生 password 模块 |
| Upload 与 Media S3+PG | Upload：**Bun AOT** 17.6k, Bun JIT 15.5k, Rust 14.7k; Media (MinIO 1 vCPU): **Bun JIT** 223, Bun AOT 223, Rust 203 RPS（范围 69–223) | Bun：upload/media；Rust/Go：快速 multipart 与可预测性 |
| 阶梯负载 / 崩溃点（SLA 100 ms）| **Rust** 70k→80k, Bun JIT 65k→70k, Go 60k→70k, Bun AOT 55k→65k, C++ 55k→60k, Java 40k→45k | Bun：峰值 RPS；Rust/Go：可预测的退化；PHP/Deno 更早饱和 |
| Transfer FOR UPDATE（10 个热点账户）| **Java** 2 376, Kotlin 2 288, PHP 2 145, Bun AOT 2 001, Rust 1 952 | Rust/Go：相近的 PostgreSQL 锁上限；FrankenPHP 的 PHP 变体具有竞争力 |
| 内存与冷启动 | idle：**Rust** 2.3 MiB, Go 2.7 MiB, C++ 11.4 MiB, Bun AOT 13.3 MiB; cold start: Dart 113 ms （最佳）, Rust 137; QR peak Rust 33.2 MiB | Rust/Go/Kotlin：紧凑的 K8s Pod 与严格的 512 MiB 限额 |
| Micro CPU/CLI（hyperfine 墙上时间）| **Rust** 2.210 秒, Bun AOT 2.477 秒, C++ 3.162 秒, Go 3.622 秒, C# 3.933 秒, Bun JIT 4.105 秒; NDJSON Bun AOT 171 ms；校验和 25/25 | Bun AOT：CPU/CLI；Rust：可预测的 CPU 与内存 |
| 企业技术栈 | **C#**：auth 38.2k, cache_read 63.5k, QR 36.8k, pipeline20 6 613; **Java**: mixed 44.6k, sweep c=1000 42.7k, auth 33.2k | C#/.NET：有 .NET 团队的 Windows/Azure/K8s；Java：现有 JVM 基础设施 |

### 资源等价性（CPU × RAM，混合负载，Rust = 1.0×）

指标：`CPU× = cpu_ms_per_req / Rust`、`RAM× = (peak − idle) / Rust (peak − idle)`、指数 `√(CPU× · RAM×)`（越小越好）。负载后指负载结束 2 秒后的匿名内存。Go 的峰值包含 Argon2id 后保留的竞技场。

| 技术栈 | CPU ms/请求 | CPU× | peak anon，MiB | RAM× | post，MiB | 指数 |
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

## 技术栈画像

| 技术栈 | 优势 | 劣势 | 适用场景 |
|---|---|---|---|
| **Rust**（`axum` + `deadpool-postgres`）| 在 auth、cache_read 和 cache_mixed 中领先。在 QR 中领先。在 `mixed` 和 transfer 中表现强劲。micro 总时间最佳。样本中空闲内存最低且冷启动最快 | 入门门槛高。开发速度慢于 Go | 网关、密码学、代理，以及 RAM 限额严格的紧凑 K8s Pod |
| **Go**（`net/http` + `pgx`）| 在 `pipeline20` 中领先。`mixed` 强劲且尾延迟平稳。stream 和 parse 强劲。冷启动快 | RE2 正则不支持回溯。GC 在 Argon2id 后保留竞技场 | 混合 I/O 与 CPU 负载的通用后端和微服务、CLI、流式处理 |
| **Bun JIT**（`Bun.serve` + `Bun.sql`）| 在 db_read 和高并发 sweep 中领先。media 强劲。原生模块覆盖 json、gzip、password、formData 和 S3Client | 空闲内存高于 Rust 和 Go。micro 慢于 Rust 和 Bun AOT。在背景负载下 JIT 的 hash 波动明显 | 同一 JS 生态内面向 I/O 的 TypeScript BFF 和 API |
| **Bun AOT**（`bun compile --trim --no-compile-function-source --obfuscate`）| 空闲内存低且冷启动快。upload 和 parse 强劲。micro 总时间第二。在以下场景落后于 JIT：db_read, media, stream, cache_read, cache_mixed, pipeline20 | 编译后的二进制体积大且需要 `libstdc++`。micro 中的内存消耗高于 JIT | 冷启动与空闲内存重要的 CLI、worker 和边缘部署。其他情况仍适合 JIT |
| **Kotlin**（`Ktor` + `HikariCP` + 协程）| auth 和 cache_read 平稳。QR 为中游。Redis、S3、multipart 和 JWT 与 Java 使用相同技术栈，以协程代替线程 | db_read、parse、aggregate 和 `pipeline20` 较弱。负载后 JVM 几乎保留全部内存 | 有 Java 技术栈、协程比线程更合适的团队中的 Ktor JVM 服务 |
| **Deno 2**（`Deno.serve` + npm `postgres`/`redis`）| cache_read 第二名。db_read 和 auth 平稳。`pipeline20` 属于上层。自主实现 QR 和 PNG | Upload 和 QR 属于下层。单个 `Deno.serve` 进程限制并行度。WASM `hash-wasm` 的 Argon2id 排在最末且峰值内存高 | npm 生态内基于现代运行时与 Rust/Hyper HTTP 的 TS 和 JS 服务 |
| **Elixir 1.19**（`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws）| 对 BEAM 技术栈而言 db_read 和 auth 强劲。在 Argon2id 和 bcrypt 中领先。空闲内存适中 | 经 Plug.Parsers 的 Upload 属于下层。Parse、QR 和 `pipeline20` 属于下层。Micro 时间和内存都接近末尾 | 并发 I/O 的 BEAM 服务。重型 CPU 和 JSON 工作更适合放到 NIF 或单独进程 |
| **Node.js**（`node:http` + `postgres.js`）| I/O 和缓存稳定，cache_read 强劲。`pipeline20` 平稳。npm 生态成熟 | 空闲内存属于上层。高并发时尾延迟变宽。`mixed` 属于下层。micro 中的 LRU 属于最慢一档 | npm 支持与 LTS 比节省内存更重要的经典 Web 服务和 BFF |
| **PHP 8.4**（FrankenPHP worker）| 带 PDO 的 worker 模式 transfer 具有竞争力。`pipeline20` 属于中层且尾延迟平稳 | 数据库写入属于下层。Aggregate 排在末尾。空闲内存为样本最高，冷启动慢 | 带事务逻辑的现有 Web 应用和 API。此处迁移到 FrankenPHP 无需重写 |
| **Python**（`aiohttp` + `asyncpg`）| 对解释型技术栈而言 aggregate 强劲。Argon2id 属于集团上中层。micro 中的 SHA-256 属于快速一档 | 空闲内存和峰值内存属于上层。冷启动慢。Micro 时间垫底。sweep 尾延迟为样本最宽 | AI 与 ML 胶水代码、API 编排、重型工作放在 C 和 Rust 库中的服务 |
| **C# / .NET 10**（`ASP.NET Core` + `Npgsql`）| QR 第二名。auth 和 cache_read 强劲。`pipeline20` 紧随 Go。`mixed` 尾延迟退化低。Micro 属于快速一档 | db_read 属于集团下中层。峰值内存属于上层。冷启动慢于 Go 和 Rust | 有现成 .NET 技术栈的团队在 Windows、Azure 和 Kubernetes 上的企业后端 |
| **Java 25**（`HttpServer` + 虚拟线程）| `mixed` 强劲且 auth 平稳。db_read 强劲。高并发 sweep 表现属于上层 | 空闲内存、峰值内存和冷启动属于上层或较慢一档。`pipeline20` 属于下层。micro 中 CPU 时间较高 | 企业 JVM 服务。虚拟线程以 JVM 内存为代价抹平混合与并发 I/O |
| **C++**（`Drogon` + `libpq` + `hiredis`）| db_read、auth 和 db_write 强劲。QR 第二名。`mixed` 强劲且尾延迟退化低。Micro 属于最快一档。空闲内存低 | Drogon、异步 ORM、Redis、HttpClient 和 libpq pipeline 都需要手工处理。Multipart 和 S3 SigV4 仍为手写。CPU 与 CLI 场景弱于 I/O 场景 | 流程允许 C++ 的系统网关、代理和高负载服务 |

## 实用选型规则

- 紧凑的 Pod 和低廉的云账单需要 Rust。该技术栈在 QR、`mixed` 和 cache_read 中领先。Rust 的空闲内存为样本最低。确切数值见报告表格。
- Go 能以通用后端角色承载混合负载。该技术栈在 `pipeline20` 中领先。stream 和 parse 是 Go 的强项场景。
- 承担 I/O 负载的 TypeScript 团队应看 Bun。JIT 在 db_read 和高并发 sweep 中领先。AOT 在 upload 中领先且空闲内存低。在 transfer 中 AOT 超过 JIT。
- 现有的 Python 或 PHP 项目无需为 CRUD 工作重写。Python 可从把重型工作移到 C 和 Rust 原生模块中获益。PHP 可从迁移到 FrankenPHP worker 模式中获益。
- 有 .NET 基础设施的企业团队选择 C#。该技术栈在 QR 中位居 Rust 之后的第二名。C# 的 auth 和 cache_read 属于领先集团。
- 当混合与并发 I/O 重要时，有 JVM 基础设施的公司应选择 Java。虚拟线程抹平 `mixed` 负载。为此付出的代价是 JVM 内存。
- 基于 Rust/Hyper 的 `Deno.serve` TypeScript 运行时适合 npm 生态内的团队。cache_read 是 Deno 的强项场景。Upload、QR 和 Argon2id 属于较慢一档。
- 基于 Bandit、Plug、Postgrex、Redix、Joken 和 Req 的 BEAM 技术栈适合并发 I/O 服务。Elixir 在 Argon2id 中领先。Upload、parse 和 QR 属于下层。
- CPU 与内存的上界来自 Drogon 加持的 C++。该技术栈在 db_read 和 auth 中表现强劲。付出的代价是手工处理内存、驱动和构建。
- 当生态成熟度和 LTS 支持比内存消耗以及高并发下较宽的尾延迟更重要时，团队应选择 Node.js。
- Kotlin 适合有现成 Java 技术栈的团队中基于 Ktor 的 JVM 服务。协程简化了这些服务中的并发代码。

## 方法与局限

- 一台机器（Apple M1 Pro）。在 realworld Docker/OrbStack 中，应用 2 vCPU / 512 MiB，PostgreSQL 17 2 vCPU / 1 GiB，Redis 1 vCPU / 256 MiB，MinIO S3 1 vCPU / 256 MiB。Micro 或在主机上运行，或在 Docker VM 的 Linux 容器中运行（`--docker`，无 cgroup 限额）。
- 某些场景运行间波动达数十个百分点（见汇总/报告中的 `Run-to-run spread`）。主机或虚拟机的背景负载会影响尾延迟和调度器（例如 micro 中的 Bun JIT hash）。
- 所有测试台验证相同的契约与校验和。细节、注意事项和完整表格见 [`realworld/README.md`](realworld/README.md)、[`micro/README.md`](micro/README.md)、[`index.html`](index.html) 和 `*/results/`。

## 添加语言

注册表是仓库根目录的 `langs.json`：每个实现一条条目（id、显示名称、颜色、运行时徽章、应用目录、micro 命令、三种语言的技术栈表格行）。其余一切都由此派生：runner 的语言列表和镜像构建、报告中的名称/颜色/徽章、README 中的名称表格。

添加一种语言：

1. 在 `langs.json` 中添加条目。
2. 在 `realworld/apps/<dir>` 下添加应用及 `Dockerfile`（或在注册表中设置 `dockerfile`）。
3. 添加 `micro/compute/<dir>` 源码和 `micro/run.py` 中的构建块（构建特定于工具链，保持手工）。
4. 可选地添加各语言的散文：报告中的技术栈说明、根 README 生成器中的画像。

无需编辑其他文件，该语言就会出现在 runner、报告、颜色、徽章和技术栈表格中。
