# Micro/CLI benchmark: Go, Rust, Kotlin, C++, Node, Bun JIT, Bun AOT, Deno, Elixir, Python, PHP, C#, Java, Dart, Ruby, Swift

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | **中文** | [한국어](README.ko.md) | [日本語](README.ja.md)

本基准测试在 25 项相同的工作负载上测量 CPU 和 CLI 工作。hyperfine 收集进程指标。在本地运行该基准测试，或使用 `--docker` 在 Linux 容器中运行。Mac 只需 Docker 即可使用容器模式。`../realworld` 涵盖 HTTP、数据库和网络工作。

语言和库：Go、Rust、Kotlin 2.5（`kotlinx.serialization`、JVM 标准库、Jackson msgpack、`brotli4j`）、C++（`g++ 14`、OpenSSL、zlib、`libbrotli`、PCRE2、RapidJSON、`msgpack-cxx`）、Node、Bun JIT、Bun AOT（`bun compile --trim --no-compile-function-source --obfuscate` 1.5.0，相同的 `compute/bun/bench.ts`）、Deno 2.9（`node:crypto`/`node:zlib`、npm `@msgpack/msgpack`）、Elixir 1.19（内置 `JSON`、`:crypto` Ed25519/GCM、NIF `:brotli`、`Msgpax`）、Python 3（`msgpack`、`cryptography`、`brotli`）、PHP 8.x（CLI、opcache+JIT、`ext-msgpack`、`ext-brotli`）、C# / .NET 10（Ed25519 使用 BouncyCastle、`BrotliStream`、MessagePack-CSharp）、Java 25（BouncyCastle Ed25519、`brotli4j`、Jackson 和 `jackson-dataformat-msgpack`、虚拟线程）、Dart 3.14（`package:crypto` 哈希、`cryptography` AES-GCM/Ed25519、`msgpack_dart`，通过 `dart compile exe` 实现 AOT）、Ruby 3.4（`openssl` 加密、`msgpack`、`json_schemer`、`brotli`）、Swift 6.2（`swift-crypto`、`swift-msgpack`、`swift-json-schema`、`BigInt`，通过 `swift build -c release` 实现 AOT）。本地运行需要 `brew install php hyperfine`、.NET 10 SDK 和 JDK 25/Maven；将 PHP 放到 PATH 中，并通过 `python3` 运行 Python。Docker 模式不需要本地工具链。

## 结构

每种语言都将代码保存在各自的 `compute/<language>/` 文件夹中。每个文件夹都包含同一组工作负载：

```
micro/
  compute/
    go/      main.go, go.mod, go.sum          # go build -> ../bin/compute_go
    rust/    Cargo.toml, src/main.rs          # cargo build --release -> target/release/rust_compute
    kotlin/  pom.xml, src/main/kotlin/Main.kt # mvn package -> target/bench.jar + lib/
    node/    bench.ts                         # node bench.ts
    bun/     bench.ts                         # bun bench.ts
    bin/bun-aot                              # bun compile --trim --no-compile-function-source --obfuscate compute/bun/bench.ts --outfile bin/bun-aot
    deno/    bench.ts                         # deno run -A bench.ts
    elixir/  mix.exs, mix.lock, bench.exs   # elixir bench.exs (Msgpax)
    python/  bench.py                         # python3 bench.py
    php/     bench.php                        # php -d opcache... bench.php
    csharp/  bench.csproj, Program.cs         # dotnet publish -> bin/csharp/bench.dll
    java/    pom.xml, src/main/java/Bench.java # mvn package -> target/bench.jar + lib/
    cpp/     bench.cpp, bench.h, math.cpp, crypto.cpp, text.cpp, compression.cpp, runtime.cpp  # g++ -O3 -march=native -> bin/cpp/bench_cpp
    dart/    pubspec.yaml, bench.dart, math.dart, text.dart, crypto.dart, compression.dart, runtime.dart  # dart compile exe bench.dart -> bin/dart-bench
    ruby/     Gemfile, bench.rb, math.rb, text.rb, crypto.rb, compression.rb, runtime.rb  # bundle exec ruby --yjit bench.rb
    swift/    Package.swift, Sources/Bench/*.swift  # swift build -c release -> bin/swift-bench
  bin/       # 已构建的 Go/Kotlin 二进制文件（不保存在 git 中）
  results/   # summary.md, raw.json, hyperfine.json, hyperfine-*.json
  package.json, node_modules/  # 供 Node/Bun JIT/Bun AOT 使用的 @msgpack/msgpack（bun install）
  .venv/     # 可选：python3 -m venv .venv && .venv/bin/pip install msgpack
  run.py     # 构建 + 运行 + 校验和验证 + 汇总
  Dockerfile # 16 个目标（go/rust/kotlin/node/bun/bun-aot/deno/elixir/python/php/csharp/java/cpp/dart/ruby/swift）+ hyperfine 2.0.0
  .dockerignore
  README.md
```

## 工作负载

- `fib`：递归 `fib(38)`；
- `sieve`：埃拉托斯特尼筛法，最大到 50 000 000；
- `hash`：FNV-1a (32-bit)，处理 64 MiB × 4 次扫描；
- `sha256`：SHA-256，处理 64 MiB（Rust `sha2` 带 `asm`、Go `crypto/sha256`、C++ OpenSSL、JS `node:crypto`）；
- `gzip`：200× 对 64 KiB 做 gzip+gunzip；
- `brotli`：200× Brotli q4 压缩+解压 64 KiB（C++：`libbrotli`）（与 `gzip` 相同的重复文本），`lgwin=22`，通用：Go `andybalholm/brotli`（纯 Go、无 CGO：其中位数反映纯 Go 路径）、Rust 的 `brotli` 包、Kotlin (JVM) `brotli4j`、Node/Deno `node:zlib` (libbrotli)、Bun：其自有实现、Elixir `:brotli` NIF (C)、Python 包 `brotli` (C)、PHP 扩展 `brotli` (C)、C# `BrotliStream` (.NET)、Java `brotli4j`（原生 libbrotli）；解压输出的 FNV-1a 校验和为 `1002184871:13107200`，压缩后大小写入 `size` 字段。在此输入下，Bun 和 Bun AOT 写出的压缩输出比其他实现更大。`../index.html` 给出了每种语言的压缩后大小。
- `regex`：100 000 × 16 次电子邮件检查；
- `sort`：对 2 000 000 个 u32 排序（xorshift32，确定性）；
- `alloc`：500 000 条记录 `{id, v}`，构建+求和重复 10 次（校验和来自一次构建）；
- `json`：100 000 × 在全部 16 种实现中解析+字符串化为 DOM/动态模型：Go `goccy/go-json` 解析为 `map[string]any`、C++ RapidJSON、Rust `serde_json::Value`、Kotlin `kotlinx.serialization` JsonElement、C# `JsonDocument`/`JsonElement`、Java Jackson `JsonNode`、Node/Bun JIT/Bun AOT/Deno `JSON.parse/stringify`、Python `json`、PHP `json_decode/encode`、Elixir 内置 `JSON`；`hash`：手动执行 FNV-1a 32-bit 循环，遍及全部 16 种实现（PHP 不使用原生 `hash_init`），Kotlin (JVM) 中的 `gzip` 是 `Gzip6OutputStream`（级别 6）。
- `msgpack`：200 000 × 对同一载荷做 MessagePack 解码+编码（Go `vmihailenco/msgpack/v5`、C++ `msgpack-cxx`、Rust `rmp-serde`、Node/Bun JIT/Deno `@msgpack/msgpack`、Python `msgpack`、C# `MessagePack` (MessagePack-CSharp)、Java `jackson-dataformat-msgpack`（基于 `msgpack-core` 的 Jackson）、Elixir `Msgpax`、PHP `ext-msgpack` (PECL)、Kotlin Jackson msgpack）。校验和包含编码缓冲区的长度：必须相同（142 字节）。
- `spawn`：100 000 个轻量任务，每个任务计算 `(i*31+7) % 1000`，结果通过通道/队列/承诺收集（`49950000`）：Go：goroutine + 带缓冲的 chan；Rust：Tokio `spawn` + `mpsc`；Node/Bun JIT/Deno：100k 个微任务承诺；Elixir：100k 个 `spawn` 进程 + 消息；Python：`asyncio.gather` 100k 个协程；PHP：100k 个生成器；Kotlin：100k 个 async/await 协程（`Dispatchers.Default`）；C++：4 个操作系统线程 + 一个包含 100k 个堆任务的队列（`new/delete` + mutex/cond）。
- `dot`：float64 点积，处理 4 000 000 个元素（`a[i]=(i%1024)*0.5`、`b[i]=((i*31+7)%1024)*0.25`），数组在计时前准备好，计时循环重复 5 次（校验和来自一次乘积）；求和在二进制分数下是精确的，校验和 = `round(sum*8) = 1058808434432`；Go/Rust/Kotlin：`DoubleArray`/Vec、JS：`Float64Array`、Python：`array('d')`、PHP：数组。
- `lru`：在 500 000 次操作上使用 LRU 缓存（容量 4096，键 0..99 999，xorshift32）：Go：map + 指针、Rust：HashMap + 索引竞技场、Kotlin：其自有的开放寻址哈希 + 索引（后移删除）、Node/Bun JIT/Deno：`Map`（delete+set）、Python：`OrderedDict`、PHP：有序数组；校验和是命中次数与淘汰次数之和（`247706353`）。
- `ed25519`：10 000 × 签名+验证（种子 `0x00..0x1f`，消息 64 字节 `(i*7+3)&0xff`，校验和 = 签名 BE 的前 4 字节 = `1830844481`）：Go `crypto/ed25519`、C++ OpenSSL EVP、Rust `ed25519-dalek`、Kotlin (JVM) `EdEC`/`EdDSA`、Node/Bun JIT/Deno `node:crypto` (OpenSSL)、Python `cryptography`、PHP `sodium_crypto_sign_*` (libsodium)；Elixir：`:crypto`（`eddsa`/`ed25519`）。
- `base64`：64 KiB × 200 次编码+解码循环（`(i*31+7)&0xff`，65536 字节）：Go、Node、Bun、Deno、Python、PHP、C#、Java、Kotlin 和 Elixir 使用内置编解码器，Rust 使用 `base64` 包（不在 std 中），C++ 使用其自有编解码器；校验和 `17550000`。
- `html`：64 KiB × 1000：使用内置验证器（C++：手写验证器）校验 UTF-8，并将 HTML 转义 `& < > " '` 变为 `&amp; &lt; &gt; &quot; &#39;`；输入由包含西里尔字母和表情符号的 32 字节模式构建；FNV-1a 校验和 `4285275589`。
- `hmac`：20 000 × HMAC-SHA256，处理 4 KiB 消息、密钥 32 字节；Rust 使用 `hmac` 和 `sha2` 包，C++：OpenSSL HMAC，其余：标准库/crypto；校验和 `ca51e70e321cefcc85acbd2f20b0d146bf6103393ab75ade8a720720bbb5d758`。
- `matmul`：120×120 float64 × 3 次迭代，不使用 BLAS 的朴素 i-j-k 顺序；校验和四舍五入到 1e-3：`430443408`。
- `aesgcm`：20 000 × AES-256-GCM，处理 4 KiB 消息并带 AAD `bench-aad-000001`：加密+解密，每条消息都有自己的随机数（前 8 字节固定、后 4 字节：大端计数器）；Go `crypto/aes` + `crypto/cipher`、C++ OpenSSL EVP、Rust `ring`（带 ARMv8 硬件加速的 AES-GCM）、Kotlin (JVM) `Cipher` (SunJCE)、JS `node:crypto`、Elixir `:crypto`、Python `cryptography`、PHP `openssl_encrypt`、C# `AesGcm`、Java `Cipher`；标签校验和 `041425e5d64b21002ec65e68d1ad38fc`。
- `url`：2000 次迭代，遍历 8 个 URL 和 4 个 `application/x-www-form-urlencoded` 主体：解析方案、主机、端口、路径和查询，并解码键和值中的 `%XX` 与 `+`（包括 UTF-8 `%D0%BF…` 和表情符号）；校验和 `136780000`。Go `net/url`、C++ 其自有解析器、Rust 的 `url` 包、JS `URL`/`URLSearchParams`、Elixir `URI.query_decoder`、Python `urllib.parse`、PHP `parse_url`/`parse_str`、C# `Uri` + 手写表单解码、Java `URI` + `URLDecoder`、Kotlin (JVM) `URI` + `URLDecoder`。
- `ndjson`：对 `data/events.ndjson` 进行流式解析（850 000 行；生成的文件大小与规范格式不同；`run.py` 生成一次）：逐行读取（64 KiB 缓冲区）+ JSON 解析器，过滤 `ok == true && status < 500`，聚合 `matched:id_sum:lat_sum_x100`（`round(latency_ms*100)`）；此生成器的实际校验和为 `738462:313846546141:922703641`（在全部 16 种实现中相同；规范中的 `...5792108...706019` 与此生成器不一致）；每个实现都以流式方式逐行读取文件。Go：`bufio.Scanner` + `goccy/go-json` 解析为 `map[string]any`；Rust：`BufReader::read_line` + `serde_json::Value`；Kotlin：`bufferedReader` + `kotlinx.serialization` JsonElement；Node：`createReadStream` + `readline`；Bun JIT 和 Bun AOT：`Bun.file().stream()` + `readline`；Deno：`Deno.open` + 流式逐行解析；Elixir：`File.stream!` + 内置 `JSON`；Python：`for line in open(path,'rb')`；PHP：`fgets` + `json_decode`；C#：带缓冲的逐行读取器 + `JsonDocument.Parse`（每行一个 DOM）；Java：`BufferedReader` + Jackson `ObjectMapper.readTree`（每行一个 DOM），C++：`std::getline` + RapidJSON。
- `datetime`：ISO8601 格式化+解析往返，10000 个时间戳（`1700000000+i*10007`）；校验和 `17500299965000`。
- `bigint`：2000! 任意精度运算，mod 1000000007；校验和 `100292593`。
- `jsonschema`：2000 个文档按固定模式校验（400 个有效）；校验和 `400`。

## 如何阅读代码

`micro/compute/<language>/` 的布局相同：

- 入口：`main.go` / `main.rs` / `Main.kt` / `bench.ts` / `bench.exs` / `bench.py` / `bench.php` / `Program.cs` / `Bench.java`：读取 `MICRO_ONLY`，按顺序运行 25 项工作负载，并打印一行 JSON（`bench`、`ms`、`checksum`、`size`）。
- `math`：`fib`、`sieve`、`dot`、`lru`、`matmul`、`bigint`。
- `crypto`：`fnv1a`（`hash`）、`ed25519`、`hmac`、`aesgcm`；在工作负载需要时，入口还会直接调用 `sha256`。
- `text`：`regex`、`json`、`msgpack`、`base64`、`html`、`url`、`ndjson`、`datetime` 和 `jsonschema` 及其输入常量。
- `compression`：`gzip`、`brotli`。
- `runtime`：`sort`、`alloc`、`spawn`。

文件名避开了语言限制。Python 使用 `math_bench.py` 和 `compression_bench.py`，从而避免遮蔽标准库。Java 使用 `MathBench` 和 `RuntimeBench`，从而避免与 `java.lang.Math` 和 `Runtime` 冲突。C# 使用 `Program`、`Math`、`Crypto`、`Text`、`Compression` 和 `Runtime`。C# 项目 `bench.csproj` 会选取每一个 `*.cs` 文件。

## 运行方法

```sh
cd ~/Development/benchmarks/micro
python3 run.py                              # 本地：构建 + 5 次测量 + hyperfine
python3 run.py --docker                     # 在 Linux 容器中运行全部内容，无需本地工具链
python3 run.py --docker --langs go --hyperfine  # 在容器中检查 hyperfine
python3 run.py --only ndjson --langs go     # 增量：仅选择的工作负载/语言
python3 run.py --docker --only ndjson --langs go  # Docker 中相同（镜像 micro-<lang>）
python3 run.py --langs python --hyperfine   # 仅为该语言重新计算 hyperfine
COMPUTE_RUNS=3 python3 run.py
```

Docker 模式（`--docker` 或 `MICRO_DOCKER=1`；`--local` 强制本地）：`run.py` 从 `micro/Dockerfile` 构建镜像 `micro-<lang>`（`--target <lang>`，`--rebuild` 添加 `--no-cache`），内部包括：Go 1.27、Rust 1.100（`lto`）、Kotlin 2.5（JVM 25、Jackson + brotli4j）、C++（g++ 15、OpenSSL、zlib、libbrotli、PCRE2、RapidJSON、msgpack-cxx）、Node 26 + `@msgpack/msgpack`、Bun JIT 1 + `@msgpack/msgpack`、Bun AOT 1.5（`bun compile --trim --no-compile-function-source --obfuscate` 构建 AOT 二进制文件，运行时 `alpine:3.20` + `libstdc++`/`libgcc`）、Deno 2.9.10 + `@msgpack/msgpack`、Elixir 1.19（alpine，通过 Mix 提供 `Msgpax` 和 NIF `brotli`）、Python 3.15 + `msgpack`/`cryptography`/`brotli`、FrankenPHP PHP 8.6（opcache+JIT、sodium、`ext-msgpack`、`ext-brotli`）、.NET 10 SDK/Runtime + BouncyCastle + MessagePack-CSharp、JDK 25（Maven 构建、temurin JRE 运行时、Jackson MessagePack）、Dart 3.14（通过 `dart compile exe` 的 AOT）、Ruby 3.4、Swift 6.2（AOT `swift build -c release`）和 hyperfine 2.0.0；`run.py` 将 `data/events.ndjson` 只读挂载到 `/data/events.ndjson`。计算和 hyperfine 都在容器内运行（hyperfine 通过绑定挂载 `/results` 将结果写入 `results/hyperfine-<lang>.json`；run.py 以宿主机的 `--user` 启动容器，从而保持文件可访问）。`run.py` 在两种模式下都同样计算中位数并合并原始结果。它将 `mode: docker` 或 `local host` 写入 `results/raw.json` 和 `summary.md`。您只需要 `docker` 和 `python3`。

增量模式（`--only a,b`、`--langs x,y`）：各实现读取 `MICRO_ONLY` 并跳过未选中的工作负载。`run.py` 将 5 次运行的结果逐行合并到 `results/raw.json` 中，并保留旧的基准和语言。它根据合并后的原始数据重新计算中位数，并自动更新 `summary.md` 和 `../index.html`。`hyperfine` 测量整组计算，因此部分运行会跳过它。传入 `--hyperfine` 可强制运行。使用 `--langs` 时，`--hyperfine` 只为这些语言重新运行 hyperfine。

需要的工具：`go`、`cargo`、`dart`、`g++` + OpenSSL/zlib/libbrotli/PCRE2/rapidjson/msgpack-cxx（用于 C++）、`node`、`bun`、`deno`、`elixir`、`python3`、`php`、`dotnet` 10、`mvn`/JDK 25、`libpcre2`、`libbrotli`，以及可选的 `hyperfine`。本地构建 `bun-aot` 还需要 `bun`，因为 `run.py` 在本地调用 `bun compile --trim --no-compile-function-source --obfuscate`。如果没有 `bun`，请选择 `--docker` 或从 `--langs` 中去掉 `bun-aot`。在 `micro/` 中运行 `bun install`，即可为 Node、Bun JIT 和 Bun AOT 提供 `@msgpack/msgpack`。在 Python 中使用 `python3 -m venv .venv && .venv/bin/pip install msgpack cryptography brotli` 安装 `msgpack` 和 `cryptography`。当 `.venv/bin/python` 文件存在时，`run.py` 使用它。为本地 PHP 运行 `pecl install msgpack brotli && docker-php-ext-enable msgpack brotli`。在 `micro/compute/elixir` 中运行 `mix deps.get` 以获取 `Msgpax` 和 `brotli`。Docker 模式会在镜像内自动安装所有这些工具。快速运行：`COMPUTE_RUNS=1 python3 run.py`（Python 运行缓慢：完整集合涵盖 16 种实现 × 5 次运行加上 hyperfine）。结果：`results/summary.md`、`raw.json`、`hyperfine.json`。

局限性: 本基准测试在一台 M1 Pro 机器上运行。 每种语言都收到相同的输入，并校验共同的校验和。 每项工作负载在其进程内运行一次。 计时器在第一次调用之前启动，因此每次测量都包含 JIT 预热和首次调用的影响。 跨进程的中位数仍包含这项冷启动成本。 `results/summary.md` 和 `../index.html` 公布了多次运行之间的波动。 Bun AOT 使用 `bun compile --trim --no-compile-function-source --obfuscate` 编译相同的 TypeScript。 报告表格比较了 Bun AOT 与 Bun JIT 在 hyperfine 墙钟时间、峰值常驻内存和各项工作负载中位数上的表现。 AOT 二进制文件需要 `libstdc++`。 本基准测试涵盖 CPU 和 CLI 工作，不包括网络和数据库工作。

AES-256-GCM: Go 调用 `crypto/aes` 和 `crypto/cipher`。 Python、PHP、Elixir、Node 和 C++ 调用 OpenSSL。 .NET、JVM 和 Bun 在平台提供硬件 AES 时使用硬件 AES 路径。 RustCrypto `aes-gcm` 在此构建中于 arm64 上使用软件路径。 `../index.html` 给出了每种语言的中位数。

Brotli q4: Bun 使用其自有的 Brotli 编码器。 在此输入下，Bun 和 Bun AOT 写出的压缩输出比其他实现更大。 Go 在不使用 CGO 的情况下运行纯 Go 的 `andybalholm/brotli` 库，因此 Go 的中位数反映了这条纯 Go 路径。 `../index.html` 给出了每种语言的中位数和压缩后大小。

gzip: 各实现在 API 允许设置级别时显式设置级别 6。 C# 仅设置 `CompressionLevel.Optimal`。 `../index.html` 给出了每种语言的中位数和压缩后大小。

URL 和 query/form 解析: C++ 使用其自有的解析器解析 URL。 C# 使用标准库解码，并手动拆分键值对，包括将 `+` 转换为空格。 其他语言使用内置的表单解析器。 `../index.html` 给出了每种语言的中位数。

编码、HTML、HMAC 和矩阵: 大多数语言使用内置编解码器对 base64 进行编码和解码。 Rust 使用 `base64` 包，C++ 则自带编解码器。 每个实现都使用内置验证器校验 UTF-8，而 C++ 使用手写验证器。 `hmac` 调用各语言的 HMAC-SHA256 库。 `matmul` 在不使用 BLAS 的情况下运行朴素的 i-j-k 循环。 `../index.html` 给出了 `base64`、`html`、`hmac` 和 `matmul` 的中位数。

非等价性：这些工作负载比较不同的后端和 API。`../index.html` 在“实现不等价之处”一节中列出了每一处差异：

- `sha256`、`hmac`、`aesgcm`：加密后端不同。Rust `sha2` 使用 `asm`。Python、PHP、Elixir 和 JS 调用 OpenSSL。Rust `aesgcm` 调用带 ARMv8 密码扩展的 `ring`。PHP `hash` 和 `hash_hmac` 调用缓慢的标准库。
- `brotli`、`gzip`：实现和 API 不同。Bun 1.5 使用其自有的 Rust 编码器编码 Brotli，在此输入下写出的输出比其他实现更大。C# `BrotliStream` 和 `CompressionLevel.Optimal` 不设置显式的 q4 级别。gzip 在 API 允许时显式设置级别 6。Deno 和 C# 写出的 gzip 输出仍比此处最小的结果更大。报告表格给出了这些大小。
- `url`：C# 使用标准库解码，并手动拆分键值对。它还会手动将 `+` 转换为空格。其他实现使用内置的表单解析器。
- `json`/`ndjson`/`msgpack`/`regex`/`ed25519`/`spawn`/`matmul`：每个生态系统都提供其内置库和任务模型。`matmul` 将其校验和四舍五入到 1e-3，并在不使用 BLAS 的情况下运行。

在 Docker 模式下，容器运行在 Docker 或 OrbStack VM 的 vCPU 上（Linux arm64/amd64）。因此绝对毫秒数与本地 macOS 运行不同。容器可以看到 VM 的每一个 CPU，且没有 cgroup 限制。hyperfine 通过 wait4 测量 RSS。`../index.html` 包含图表和表格，`bun run ../report/src/main.tsx` 用于构建报告。

共享主机上的背景负载可能会将线程移动到 E 核。繁重的背景负载尤其影响 Bun JIT `hash`。macOS 会在负载下放置线程，调度程序成本会落在测量时间中。因此 Bun JIT `hash` 中位数可能会落入缓慢模式。Go regex 使用 RE2 且不回溯。 PHP `sha256` 调用缓慢的标准库哈希。 Python 和 PHP 将 `hash` 作为解释器循环对完整输入运行，因此其中位数包含解释器开销。 `../index.html` 给出了中位数。
