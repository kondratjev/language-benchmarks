# Micro/CLI benchmark: Go, Rust, Kotlin, C++, Node, Bun JIT, Bun AOT, Deno, Elixir, Python, PHP, C#, Java, Dart, Ruby, Swift

**English** | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

This benchmark measures CPU and CLI work across 25 identical workloads. hyperfine collects the process metrics. Run the benchmark locally or in Linux containers with `--docker`. A Mac needs only Docker for container mode. `../realworld` covers HTTP, databases and network work.

Languages and libraries: Go, Rust, Kotlin 2.5 (`kotlinx.serialization`, JVM stdlib, Jackson msgpack, `brotli4j`), C++ (`g++ 14`, OpenSSL, zlib, `libbrotli`, PCRE2, RapidJSON, `msgpack-cxx`), Node, Bun JIT, Bun AOT (`bun compile --trim --no-compile-function-source --obfuscate` 1.5.0, the same `compute/bun/bench.ts`), Deno 2.9 (`node:crypto`/`node:zlib`, npm `@msgpack/msgpack`), Elixir 1.19 (built-in `JSON`, `:crypto` Ed25519/GCM, NIF `:brotli`, `Msgpax`), Python 3 (`msgpack`, `cryptography`, `brotli`), PHP 8.x (CLI, opcache+JIT, `ext-msgpack`, `ext-brotli`), C# / .NET 10 (BouncyCastle for Ed25519, `BrotliStream`, MessagePack-CSharp), Java 25 (BouncyCastle Ed25519, `brotli4j`, Jackson and `jackson-dataformat-msgpack`, virtual threads), Dart 3.14 (`package:crypto` hashes, `cryptography` AES-GCM/Ed25519, `msgpack_dart`, AOT via `dart compile exe`), Ruby 3.4 (`openssl` crypto, `msgpack`, `json_schemer`, `brotli`), Swift 6.2 (`swift-crypto`, `swift-msgpack`, `swift-json-schema`, `BigInt`, AOT via `swift build -c release`). For a local run you need `brew install php hyperfine`, the .NET 10 SDK and JDK 25/Maven; Put PHP in PATH and run Python through `python3`. Docker mode needs no local toolchains.

## Structure

Each language keeps its code in its own `compute/<language>/` folder. Every folder carries the same set of workloads:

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
  bin/       # built Go/Kotlin binaries (not kept in git)
  results/   # summary.md, raw.json, hyperfine.json, hyperfine-*.json
  package.json, node_modules/  # @msgpack/msgpack for Node/Bun JIT/Bun AOT (bun install)
  .venv/     # optional: python3 -m venv .venv && .venv/bin/pip install msgpack
  run.py     # build + run + checksum verification + summary
  Dockerfile # 16 targets (go/rust/kotlin/node/bun/bun-aot/deno/elixir/python/php/csharp/java/cpp/dart/ruby/swift) + hyperfine 2.0.0
  .dockerignore
  README.md
```

## Workloads

- `fib`: recursive `fib(38)`;
- `sieve`: Sieve of Eratosthenes up to 50 000 000;
- `hash`: FNV-1a (32-bit) over 64 MiB × 4 passes;
- `sha256`: SHA-256 of 64 MiB (Rust `sha2` with `asm`, Go `crypto/sha256`, C++ OpenSSL, JS `node:crypto`);
- `gzip`: 200× gzip+gunzip of 64 KiB;
- `brotli`: 200× Brotli q4 compression+decompression of 64 KiB (C++: `libbrotli`) (the same repeated text as in `gzip`), `lgwin=22`, generic: Go `andybalholm/brotli` (pure Go, no CGO: its median reflects the pure Go path), Rust crate `brotli`, Kotlin (JVM) `brotli4j`, Node/Deno `node:zlib` (libbrotli), Bun: its own implementation, Elixir `:brotli` NIF (C), Python package `brotli` (C), PHP extension `brotli` (C), C# `BrotliStream` (.NET), Java `brotli4j` (native libbrotli); FNV-1a checksum of the decompressed output `1002184871:13107200`, the compressed size goes into the `size` field. Bun and Bun AOT write larger compressed output on this input than the other implementations. `../index.html` gives compressed sizes for every language.
- `regex`: 100 000 × 16 email checks;
- `sort`: sorting 2 000 000 u32 (xorshift32, deterministic);
- `alloc`: 500 000 records `{id, v}`, build+sum repeated 10 times (checksum from one build);
- `json`: 100 000 × parse+stringify into a DOM/dynamic model in all 16: Go `goccy/go-json` into `map[string]any`, C++ RapidJSON, Rust `serde_json::Value`, Kotlin `kotlinx.serialization` JsonElement, C# `JsonDocument`/`JsonElement`, Java Jackson `JsonNode`, Node/Bun JIT/Bun AOT/Deno `JSON.parse/stringify`, Python `json`, PHP `json_decode/encode`, Elixir built-in `JSON`; `hash`: a manual FNV-1a 32-bit loop in all 16 (PHP without native `hash_init`), `gzip` in Kotlin (JVM) is `Gzip6OutputStream` (level 6).
- `msgpack`: 200 000 × decode+encode of the same payload in MessagePack (Go `vmihailenco/msgpack/v5`, C++ `msgpack-cxx`, Rust `rmp-serde`, Node/Bun JIT/Deno `@msgpack/msgpack`, Python `msgpack`, C# `MessagePack` (MessagePack-CSharp), Java `jackson-dataformat-msgpack` (Jackson on top of `msgpack-core`), Elixir `Msgpax`, PHP `ext-msgpack` (PECL), Kotlin Jackson msgpack). The checksum includes the length of the encoded buffer: must be the same (142 bytes).
- `spawn`: 100 000 light tasks, each computes `(i*31+7) % 1000`, results are collected via channel/queue/promises (`49950000`): Go: goroutines + buffered chan; Rust: Tokio `spawn` + `mpsc`; Node/Bun JIT/Deno: 100k microtask promises; Elixir: 100k `spawn` processes + messages; Python: `asyncio.gather` 100k coroutines; PHP: 100k generators; Kotlin: 100k async/await coroutines (`Dispatchers.Default`); C++: 4 OS threads + a queue of 100k heap tasks (`new/delete` + mutex/cond).
- `dot`: float64 dot product of 4 000 000 elements (`a[i]=(i%1024)*0.5`, `b[i]=((i*31+7)%1024)*0.25`), arrays are prepared before the timer, the timed loop repeats 5 times (checksum from one product); sums are exact in binary fractions, checksum = `round(sum*8) = 1058808434432`; Go/Rust/Kotlin: `DoubleArray`/Vec, JS: `Float64Array`, Python: `array('d')`, PHP: arrays.
- `lru`: LRU cache over 500 000 operations (capacity 4096, keys 0..99 999, xorshift32): Go: map + pointers, Rust: HashMap + index arena, Kotlin: its own open-addressing hash + indices (backward-shift deletion), Node/Bun JIT/Deno: `Map` (delete+set), Python: `OrderedDict`, PHP: ordered array; checksum is the sum of hits and evictions (`247706353`).
- `ed25519`: 10 000 × sign+verify (seed `0x00..0x1f`, msg 64 bytes `(i*7+3)&0xff`, checksum = first 4 bytes of the signature BE = `1830844481`): Go `crypto/ed25519`, C++ OpenSSL EVP, Rust `ed25519-dalek`, Kotlin (JVM) `EdEC`/`EdDSA`, Node/Bun JIT/Deno `node:crypto` (OpenSSL), Python `cryptography`, PHP `sodium_crypto_sign_*` (libsodium); Elixir: `:crypto` (`eddsa`/`ed25519`).
- `base64`: 64 KiB × 200 encode+decode cycles (`(i*31+7)&0xff`, 65536 bytes): Go, Node, Bun, Deno, Python, PHP, C#, Java, Kotlin and Elixir use built-in codecs, in Rust: the `base64` crate (not in std), in C++: its own codec; checksum `17550000`.
- `html`: 64 KiB × 1000: UTF-8 validation with the built-in validator (C++: a hand-written validator) and HTML escaping `& < > " '` becomes `&amp; &lt; &gt; &quot; &#39;`; input is built from a 32-byte pattern with Cyrillic and emoji; FNV-1a checksum `4285275589`.
- `hmac`: 20 000 × HMAC-SHA256 of a 4 KiB message with a 32-byte key; Rust uses the `hmac` and `sha2` crates, C++: OpenSSL HMAC, the rest: stdlib/crypto; checksum `ca51e70e321cefcc85acbd2f20b0d146bf6103393ab75ade8a720720bbb5d758`.
- `matmul`: 120×120 float64 × 3 iterations, naive i-j-k order without BLAS; checksum rounded to 1e-3: `430443408`.
- `aesgcm`: 20 000 × AES-256-GCM of a 4 KiB message with AAD `bench-aad-000001`: encrypt+decrypt, each message has its own nonce (first 8 bytes fixed, last 4: big-endian counter); Go `crypto/aes` + `crypto/cipher`, C++ OpenSSL EVP, Rust `ring` (AES-GCM with ARMv8 hardware acceleration), Kotlin (JVM) `Cipher` (SunJCE), JS `node:crypto`, Elixir `:crypto`, Python `cryptography`, PHP `openssl_encrypt`, C# `AesGcm`, Java `Cipher`; tag checksum `041425e5d64b21002ec65e68d1ad38fc`.
- `url`: 2000 iterations over 8 URLs and 4 `application/x-www-form-urlencoded` bodies: parsing scheme, host, port, path and query, plus decoding `%XX` and `+` in keys and values (including UTF-8 `%D0%BF…` and emoji); checksum `136780000`. Go `net/url`, C++ its own parser, Rust crate `url`, JS `URL`/`URLSearchParams`, Elixir `URI.query_decoder`, Python `urllib.parse`, PHP `parse_url`/`parse_str`, C# `Uri` + hand-written form-decode, Java `URI` + `URLDecoder`, Kotlin (JVM) `URI` + `URLDecoder`.
- `ndjson`: streaming parse of `data/events.ndjson` (850 000 lines; the generated file differs in size from the spec format; `run.py` generates it once): line-by-line reading (64 KiB buffer) + JSON parser, filter `ok == true && status < 500`, aggregates `matched:id_sum:lat_sum_x100` (`round(latency_ms*100)`); actual checksum for this generator `738462:313846546141:922703641` (same for all 16 implementations; the spec's `...5792108...706019` does not agree with this generator); every implementation streams the file and reads it line by line. Go: `bufio.Scanner` + `goccy/go-json` into `map[string]any`; Rust: `BufReader::read_line` + `serde_json::Value`; Kotlin: `bufferedReader` + `kotlinx.serialization` JsonElement; Node: `createReadStream` + `readline`; Bun JIT and Bun AOT: `Bun.file().stream()` + `readline`; Deno: `Deno.open` + streaming line parse; Elixir: `File.stream!` + built-in `JSON`; Python: `for line in open(path,'rb')`; PHP: `fgets` + `json_decode`; C#: buffered line reader + `JsonDocument.Parse` (DOM per line); Java: `BufferedReader` + Jackson `ObjectMapper.readTree` (DOM per line), C++: `std::getline` + RapidJSON.
- `datetime`: ISO8601 format+parse roundtrip, 10000 timestamps (`1700000000+i*10007`); checksum `17500299965000`.
- `bigint`: 2000! arbitrary precision, mod 1000000007; checksum `100292593`.
- `jsonschema`: 2000 documents against a fixed schema (400 valid); canonical validator per ecosystem; checksum `400`.

## How to read the code

`micro/compute/<language>/` is laid out the same way:

- Entry: `main.go` / `main.rs` / `Main.kt` / `bench.ts` / `bench.exs` / `bench.py` / `bench.php` / `Program.cs` / `Bench.java`: reads `MICRO_ONLY`, runs the 25 workloads in order and prints one JSON line (`bench`, `ms`, `checksum`, `size`).
- `math`: `fib`, `sieve`, `dot`, `lru`, `matmul`, `bigint`.
- `crypto`: `fnv1a` (`hash`), `ed25519`, `hmac`, `aesgcm`; the entry also calls `sha256` directly where a workload needs it.
- `text`: `regex`, `json`, `msgpack`, `base64`, `html`, `url`, `ndjson`, `datetime` and `jsonschema` and their input constants.
- `compression`: `gzip`, `brotli`.
- `runtime`: `sort`, `alloc`, `spawn`.

File names avoid language limits. Python uses `math_bench.py` and `compression_bench.py` and so avoids shadowing the standard library. Java uses `MathBench` and `RuntimeBench` and so avoids clashing with `java.lang.Math` and `Runtime`. C# uses `Program`, `Math`, `Crypto`, `Text`, `Compression` and `Runtime`. The C# project `bench.csproj` picks up every `*.cs` file.

## Running

```sh
cd ~/Development/benchmarks/micro
python3 run.py                              # locally: build + 5 measurements + hyperfine
python3 run.py --docker                     # everything in Linux containers, no local toolchains needed
python3 run.py --docker --langs go --hyperfine  # check hyperfine in the container
python3 run.py --only ndjson --langs go     # incremental: only selected workloads/languages
python3 run.py --docker --only ndjson --langs go  # same in Docker (images micro-<lang>)
python3 run.py --langs python --hyperfine   # recompute hyperfine only for the language
COMPUTE_RUNS=3 python3 run.py
```

Docker mode (`--docker` or `MICRO_DOCKER=1`; `--local` forces local): `run.py` builds images `micro-<lang>` from `micro/Dockerfile` (`--target <lang>`, `--rebuild` adds `--no-cache`), inside: Go 1.27, Rust 1.100 (`lto`), Kotlin 2.5 (JVM 25, Jackson + brotli4j), C++ (g++ 15, OpenSSL, zlib, libbrotli, PCRE2, RapidJSON, msgpack-cxx), Node 26 + `@msgpack/msgpack`, Bun JIT 1 + `@msgpack/msgpack`, Bun AOT 1.5 (`bun compile --trim --no-compile-function-source --obfuscate` builds the AOT binary, runtime `alpine:3.20` + `libstdc++`/`libgcc`), Deno 2.9.10 + `@msgpack/msgpack`, Elixir 1.19 (alpine, `Msgpax` and NIF `brotli` via Mix), Python 3.15 + `msgpack`/`cryptography`/`brotli`, FrankenPHP PHP 8.6 (opcache+JIT, sodium, `ext-msgpack`, `ext-brotli`), .NET 10 SDK/Runtime + BouncyCastle + MessagePack-CSharp, JDK 25 (Maven build, temurin JRE runtime, Jackson MessagePack), Dart 3.14 (AOT `dart compile exe`), Ruby 3.4, Swift 6.2 (AOT `swift build -c release`) and hyperfine 2.0.0; `run.py` mounts `data/events.ndjson` read-only at `/data/events.ndjson`. Compute and hyperfine run inside containers (hyperfine writes `results/hyperfine-<lang>.json` via the bind-mount `/results`; run.py starts the container with the host `--user` so files stay accessible). `run.py` computes medians and merges raw results the same way in both modes. It writes `mode: docker` or `local host` into `results/raw.json` and `summary.md`. You need only `docker` and `python3`.

Incremental mode (`--only a,b`, `--langs x,y`): implementations read `MICRO_ONLY` and skip unselected workloads. `run.py` merges the results of 5 runs line by line into `results/raw.json` and keeps old benches and languages. It recomputes medians from the merged raw data and updates `summary.md` and `../index.html` automatically. `hyperfine` measures the whole compute set, so partial runs skip it. Pass `--hyperfine` to force a run. With `--langs`, `--hyperfine` reruns hyperfine for those languages only.

Needed: `go`, `cargo`, `dart`, `g++` + OpenSSL/zlib/libbrotli/PCRE2/rapidjson/msgpack-cxx (for C++), `node`, `bun`, `deno`, `elixir`, `python3`, `php`, `dotnet` 10, `mvn`/JDK 25, `libpcre2`, `libbrotli`, optionally `hyperfine`. Local `bun-aot` builds also need `bun`, because `run.py` calls `bun compile --trim --no-compile-function-source --obfuscate` locally. Without `bun`, choose `--docker` or drop `bun-aot` from `--langs`. Run `bun install` in `micro/` and it provides `@msgpack/msgpack` for Node, Bun JIT and Bun AOT. Install `msgpack` and `cryptography` in Python with `python3 -m venv .venv && .venv/bin/pip install msgpack cryptography brotli`. `run.py` uses `.venv/bin/python` when that file exists. Run `pecl install msgpack brotli && docker-php-ext-enable msgpack brotli` for local PHP. Run `mix deps.get` in `micro/compute/elixir` for `Msgpax` and `brotli`. Docker mode installs all of this inside the images automatically. For quick runs: `COMPUTE_RUNS=1 python3 run.py` (Python runs slowly: the full set covers 16 implementations × 5 runs plus hyperfine). Results: `results/summary.md`, `raw.json`, `hyperfine.json`.

Limitations: the benchmark ran on one M1 Pro machine. Every language received identical inputs and checked a common checksum. Each workload runs once inside its process. The timer starts before the first call, so each measurement includes JIT warmup and first-call effects. The median across processes still includes that cold-start cost. `results/summary.md` and `../index.html` publish run-to-run spread. Bun AOT compiles the same TypeScript with `bun compile --trim --no-compile-function-source --obfuscate`. The report tables compare Bun AOT with Bun JIT on hyperfine wall time, peak resident memory and per-workload medians. The AOT binary requires `libstdc++`. This benchmark covers CPU and CLI work, and it excludes network and database work.

AES-256-GCM: Go calls `crypto/aes` and `crypto/cipher`. Python, PHP, Elixir, Node and C++ call OpenSSL. .NET, the JVM and Bun take hardware AES paths where the platform offers them. RustCrypto `aes-gcm` on arm64 in this build takes a software path. `../index.html` gives the median for each language.

Brotli q4: Bun uses its own Brotli encoder. Bun and Bun AOT write larger compressed output than the other implementations on this input. Go runs the pure Go `andybalholm/brotli` library without CGO, so the Go median reflects that pure Go path. `../index.html` gives medians and compressed sizes for every language.

gzip: implementations set level 6 explicitly where their API allows a level. C# sets only `CompressionLevel.Optimal`. `../index.html` gives medians and compressed sizes for every language.

URL and query/form parsing: C++ parses URLs with its own parser. C# decodes with the standard library and splits pairs by hand, including the `+` to space conversion. The other languages use built-in form parsers. `../index.html` gives the median for each language.

Encoding, HTML, HMAC and matrix: most languages encode and decode base64 with built-in codecs. Rust uses the `base64` crate, and C++ ships its own codec. Every implementation validates UTF-8 with a built-in validator, while C++ uses a hand-written validator. `hmac` calls each language's HMAC-SHA256 library. `matmul` runs a naive i-j-k loop without BLAS. `../index.html` gives medians for `base64`, `html`, `hmac` and `matmul`.

Non-equivalences: these workloads compare different back ends and APIs. `../index.html` lists each difference in the section "Where the implementations are not equivalent":

- `sha256`, `hmac`, `aesgcm`: crypto back ends differ. Rust `sha2` uses `asm`. Python, PHP, Elixir and JS call OpenSSL. Rust `aesgcm` calls `ring` with ARMv8 crypto extensions. PHP `hash` and `hash_hmac` call the slow standard library.
- `brotli`, `gzip`: implementations and APIs differ. Bun 1.5 encodes Brotli with its own Rust encoder and writes larger output than the other implementations on this input. C# `BrotliStream` and `CompressionLevel.Optimal` set no explicit q4 level. gzip sets level 6 explicitly where the API allows it. Deno and C# still write larger gzip output than the smallest results here. The report tables give the sizes.
- `url`: C# decodes with the standard library and splits pairs by hand. It also converts `+` to a space by hand. The other implementations use built-in form parsers.
- `json`/`ndjson`/`msgpack`/`regex`/`ed25519`/`spawn`/`matmul`: each ecosystem supplies its built-in libraries and task models. `matmul` rounds its checksum to 1e-3 and runs without BLAS.

In Docker mode, containers run on Docker or OrbStack VM vCPUs (Linux arm64/amd64). Absolute milliseconds therefore differ from a local macOS run. Containers see every VM CPU and carry no cgroup limits. hyperfine measures RSS through wait4. `../index.html` holds the charts and tables, and `bun run ../report/src/main.tsx` builds the report.

Background load on a shared host can move a thread onto an E-core. Heavy background load affects Bun JIT `hash` in particular. macOS places the thread under load, and the scheduler cost lands in the measured time. The Bun JIT `hash` median can therefore fall in the slow mode. Go regex runs RE2 without backtracking. PHP `sha256` calls the slow standard library hash. Python and PHP run `hash` as an interpreter loop over the full input, so their medians carry interpreter overhead. `../index.html` gives the medians.
