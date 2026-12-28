# Micro/CLI benchmark: Go, Rust, Kotlin, C++, Node, Bun JIT, Bun AOT, Deno, Elixir, Python, PHP, C#, Java, Dart, Ruby, Swift

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | **한국어** | [日本語](README.ja.md)

이 벤치마크는 25개의 동일한 워크로드에 대해 CPU와 CLI 작업을 측정합니다. hyperfine이 프로세스 지표를 수집합니다. 벤치마크를 로컬에서 실행하거나 `--docker`를 사용해 Linux 컨테이너에서 실행하십시오. Mac에서는 컨테이너 모드에 Docker만 필요합니다. `../realworld`는 HTTP, 데이터베이스 및 네트워크 작업을 다룹니다.

언어와 라이브러리: Go, Rust, Kotlin 2.5 (`kotlinx.serialization`, JVM 표준 라이브러리, Jackson msgpack, `brotli4j`), C++ (`g++ 14`, OpenSSL, zlib, `libbrotli`, PCRE2, RapidJSON, `msgpack-cxx`), Node, Bun JIT, Bun AOT (`bun compile --trim --no-compile-function-source --obfuscate` 1.5.0, 동일한 `compute/bun/bench.ts`), Deno 2.9 (`node:crypto`/`node:zlib`, npm `@msgpack/msgpack`), Elixir 1.19 (내장 `JSON`, `:crypto` Ed25519/GCM, NIF `:brotli`, `Msgpax`), Python 3 (`msgpack`, `cryptography`, `brotli`), PHP 8.x (CLI, opcache+JIT, `ext-msgpack`, `ext-brotli`), C# / .NET 10 (Ed25519에는 BouncyCastle, `BrotliStream`, MessagePack-CSharp), Java 25 (BouncyCastle Ed25519, `brotli4j`, Jackson 및 `jackson-dataformat-msgpack`, 가상 스레드), Dart 3.14 (`package:crypto` 해시, `cryptography` AES-GCM/Ed25519, `msgpack_dart`, `dart compile exe`를 통한 AOT), Ruby 3.4 (`openssl` crypto, `msgpack`, `json_schemer`, `brotli`), Swift 6.2 (`swift-crypto`, `swift-msgpack`, `swift-json-schema`, `BigInt`, `swift build -c release`를 통한 AOT). 로컬 실행에는 `brew install php hyperfine`, .NET 10 SDK 및 JDK 25/Maven이 필요합니다. PHP를 PATH에 넣고 Python은 `python3`을 통해 실행하십시오. Docker 모드에는 로컬 도구 체인이 필요하지 않습니다.

## 구조

각 언어는 코드를 자체 `compute/<language>/` 폴더에 보관합니다. 모든 폴더에는 동일한 워크로드 집합이 들어 있습니다:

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
  bin/       # 빌드된 Go/Kotlin 바이너리 (git에 보관하지 않음)
  results/   # summary.md, raw.json, hyperfine.json, hyperfine-*.json
  package.json, node_modules/  # Node/Bun JIT/Bun AOT용 @msgpack/msgpack (bun install)
  .venv/     # 선택 사항: python3 -m venv .venv && .venv/bin/pip install msgpack
  run.py     # 빌드 + 실행 + 체크섬 검증 + 요약
  Dockerfile # 16개 대상 (go/rust/kotlin/node/bun/bun-aot/deno/elixir/python/php/csharp/java/cpp/dart/ruby/swift) + hyperfine 2.0.0
  .dockerignore
  README.md
```

## 워크로드

- `fib`: 재귀 `fib(38)`;
- `sieve`: 50 000 000까지의 에라토스테네스 체;
- `hash`: FNV-1a (32-bit)로 64 MiB × 4회 통과를 처리합니다;
- `sha256`: SHA-256으로 64 MiB를 처리합니다 (Rust `sha2`에 `asm` 포함, Go `crypto/sha256`, C++ OpenSSL, JS `node:crypto`);
- `gzip`: 200× gzip+gunzip (대상은 64 KiB);
- `brotli`: 200× Brotli q4 압축+압축 해제 (대상은 64 KiB) (C++: `libbrotli`) (`gzip`와 동일한 반복 텍스트), `lgwin=22`, 일반: Go `andybalholm/brotli` (순수 Go, CGO 없음: 중앙값이 순수 Go 경로를 반영함), Rust 크레이트 `brotli`, Kotlin (JVM) `brotli4j`, Node/Deno `node:zlib` (libbrotli), Bun: 자체 구현, Elixir `:brotli` NIF (C), Python 패키지 `brotli` (C), PHP 확장 `brotli` (C), C# `BrotliStream` (.NET), Java `brotli4j` (네이티브 libbrotli); 압축 해제 출력의 FNV-1a 체크섬 `1002184871:13107200`, 압축 크기는 `size` 필드에 들어갑니다. 이 입력에서는 Bun과 Bun AOT가 다른 구현체보다 더 큰 압축 출력을 씁니다. `../index.html`에 언어별 압축 크기가 주어집니다.
- `regex`: 100 000 × 16번의 이메일 검사;
- `sort`: 2 000 000개의 u32 정렬 (xorshift32, 결정적);
- `alloc`: 레코드 500 000개 `{id, v}`, 빌드+합계를 10회 반복 (체크섬은 빌드 한 번에서);
- `json`: 100 000 × DOM/동적 모델로 파싱+문자열화 (16개 모두): Go `goccy/go-json`를 `map[string]any`로, C++ RapidJSON, Rust `serde_json::Value`, Kotlin `kotlinx.serialization` JsonElement, C# `JsonDocument`/`JsonElement`, Java Jackson `JsonNode`, Node/Bun JIT/Bun AOT/Deno `JSON.parse/stringify`, Python `json`, PHP `json_decode/encode`, Elixir 내장 `JSON`; `hash`: 수동 FNV-1a 32-bit 루프 (16개 모두) (PHP는 네이티브 `hash_init` 없음), Kotlin (JVM)의 `gzip`은 `Gzip6OutputStream` (수준 6)입니다.
- `msgpack`: 동일한 페이로드에 대한 200 000 × MessagePack 디코딩+인코딩 (Go `vmihailenco/msgpack/v5`, C++ `msgpack-cxx`, Rust `rmp-serde`, Node/Bun JIT/Deno `@msgpack/msgpack`, Python `msgpack`, C# `MessagePack` (MessagePack-CSharp), Java `jackson-dataformat-msgpack` (`msgpack-core` 위의 Jackson), Elixir `Msgpax`, PHP `ext-msgpack` (PECL), Kotlin Jackson msgpack). 체크섬에는 인코딩 버퍼의 길이가 포함됩니다: 동일해야 합니다 (142바이트).
- `spawn`: 가벼운 작업 100 000개, 각 작업은 `(i*31+7) % 1000`을 계산하고 결과는 채널/큐/프로미스를 통해 수집됩니다 (`49950000`): Go: 고루틴 + 버퍼 채널 chan; Rust: Tokio `spawn` + `mpsc`; Node/Bun JIT/Deno: 100k 마이크로태스크 프로미스; Elixir: 100k `spawn` 프로세스 + 메시지; Python: `asyncio.gather` 100k 코루틴; PHP: 100k 제너레이터; Kotlin: 100k async/await 코루틴 (`Dispatchers.Default`); C++: OS 스레드 4개 + 100k 힙 작업 큐 (`new/delete` + mutex/cond).
- `dot`: float64 내적, 원소 4 000 000개 (`a[i]=(i%1024)*0.5`, `b[i]=((i*31+7)%1024)*0.25`), 배열은 타이머 전에 준비되고, 타이밍 루프는 5회 반복됩니다 (체크섬은 곱셈 한 번에서); 합은 이진 분수에서 정확하고, 체크섬 = `round(sum*8) = 1058808434432`; Go/Rust/Kotlin: `DoubleArray`/Vec, JS: `Float64Array`, Python: `array('d')`, PHP: 배열.
- `lru`: 연산 500 000개에 대한 LRU 캐시 (용량 4096, 키 0..99 999, xorshift32): Go: 맵 + 포인터, Rust: HashMap + 인덱스 아레나, Kotlin: 자체 개방 주소 해시 + 인덱스 (후방 이동 삭제), Node/Bun JIT/Deno: `Map` (delete+set), Python: `OrderedDict`, PHP: 순서 배열; 체크섬은 적중과 축출의 합입니다 (`247706353`).
- `ed25519`: 10 000 × 서명+검증 (시드 `0x00..0x1f`, 메시지 64바이트 `(i*7+3)&0xff`, 체크섬 = 서명의 처음 4바이트 BE = `1830844481`): Go `crypto/ed25519`, C++ OpenSSL EVP, Rust `ed25519-dalek`, Kotlin (JVM) `EdEC`/`EdDSA`, Node/Bun JIT/Deno `node:crypto` (OpenSSL), Python `cryptography`, PHP `sodium_crypto_sign_*` (libsodium); Elixir: `:crypto` (`eddsa`/`ed25519`).
- `base64`: 64 KiB × 200 인코딩+디코딩 사이클 (`(i*31+7)&0xff`, 65536바이트): Go, Node, Bun, Deno, Python, PHP, C#, Java, Kotlin, Elixir는 내장 코덱을 사용하고, Rust에서는 `base64` 크레이트 (std에 없음), C++에서는 자체 코덱을 사용합니다; 체크섬 `17550000`.
- `html`: 64 KiB × 1000: 내장 검증자로 UTF-8 검증 (C++: 직접 작성한 검증자)과 HTML 이스케이프 `& < > " '`를 `&amp; &lt; &gt; &quot; &#39;`로 변환; 입력은 키릴 문자와 이모지를 담은 32바이트 패턴으로 만들어집니다; FNV-1a 체크섬 `4285275589`.
- `hmac`: 20 000 × HMAC-SHA256 (4 KiB 메시지에 32바이트 키 사용); Rust는 `hmac`과 `sha2` 크레이트를 사용하고, C++는 OpenSSL HMAC을, 나머지는 표준 라이브러리/crypto를 사용합니다; 체크섬 `ca51e70e321cefcc85acbd2f20b0d146bf6103393ab75ade8a720720bbb5d758`.
- `matmul`: 120×120 float64 × 3회 반복, BLAS 없는 순수한 i-j-k 순서; 체크섬을 1e-3으로 반올림: `430443408`.
- `aesgcm`: 20 000 × AES-256-GCM (4 KiB 메시지에 AAD `bench-aad-000001` 포함): 암호화+복호화, 각 메시지마다 자체 논스가 있습니다 (처음 8바이트 고정, 마지막 4개: 빅엔디안 카운터); Go `crypto/aes` + `crypto/cipher`, C++ OpenSSL EVP, Rust `ring` (ARMv8 하드웨어 가속 AES-GCM), Kotlin (JVM) `Cipher` (SunJCE), JS `node:crypto`, Elixir `:crypto`, Python `cryptography`, PHP `openssl_encrypt`, C# `AesGcm`, Java `Cipher`; 태그 체크섬 `041425e5d64b21002ec65e68d1ad38fc`.
- `url`: 2000회 반복, URL 8개와 `application/x-www-form-urlencoded` 본문 4개: 스킴, 호스트, 포트, 경로, 쿼리 파싱과 키와 값에서 `%XX`와 `+` 디코딩 더하기 (UTF-8 `%D0%BF…`와 이모지 포함); 체크섬 `136780000`. Go `net/url`, C++ 자체 파서, Rust 크레이트 `url`, JS `URL`/`URLSearchParams`, Elixir `URI.query_decoder`, Python `urllib.parse`, PHP `parse_url`/`parse_str`, C# `Uri` + 수동 폼 디코딩, Java `URI` + `URLDecoder`, Kotlin (JVM) `URI` + `URLDecoder`.
- `ndjson`: `data/events.ndjson`의 스트리밍 파싱 (850 000줄; 생성된 파일은 명세 형식과 크기가 다릅니다; `run.py`가 한 번 생성합니다): 줄별 읽기 (64 KiB 버퍼) + JSON 파서, 필터 `ok == true && status < 500`, 집계 `matched:id_sum:lat_sum_x100` (`round(latency_ms*100)`); 이 생성기에 대한 실제 체크섬 `738462:313846546141:922703641` (16개 구현체 모두 동일; 명세의 `...5792108...706019`는 이 생성기와 일치하지 않습니다); 모든 구현체는 파일을 스트리밍하며 줄 단위로 읽습니다. Go: `bufio.Scanner` + `goccy/go-json`를 `map[string]any`로; Rust: `BufReader::read_line` + `serde_json::Value`; Kotlin: `bufferedReader` + `kotlinx.serialization` JsonElement; Node: `createReadStream` + `readline`; Bun JIT와 Bun AOT: `Bun.file().stream()` + `readline`; Deno: `Deno.open` + 스트리밍 줄 파싱; Elixir: `File.stream!` + 내장 `JSON`; Python: `for line in open(path,'rb')`; PHP: `fgets` + `json_decode`; C#: 버퍼 줄 리더 + `JsonDocument.Parse` (줄마다 DOM); Java: `BufferedReader` + Jackson `ObjectMapper.readTree` (줄마다 DOM), C++: `std::getline` + RapidJSON.
- `datetime`: ISO8601 포맷+파싱 왕복, 타임스탬프 10000개 (`1700000000+i*10007`); 체크섬 `17500299965000`.
- `bigint`: 2000! 임의 정밀도 연산, mod 1000000007; 체크섬 `100292593`.
- `jsonschema`: 고정 스키마로 문서 2000개 검증(유효 400개); 체크섬 `400`.

## 코드 읽는 법

`micro/compute/<language>/`의 배치는 동일합니다:

- 진입점: `main.go` / `main.rs` / `Main.kt` / `bench.ts` / `bench.exs` / `bench.py` / `bench.php` / `Program.cs` / `Bench.java`: `MICRO_ONLY`를 읽고, 순서대로 25개 워크로드를 실행하며 JSON 라인 한 줄을 출력합니다 (`bench`, `ms`, `checksum`, `size`).
- `math`: `fib`, `sieve`, `dot`, `lru`, `matmul`, `bigint`.
- `crypto`: `fnv1a` (`hash`), `ed25519`, `hmac`, `aesgcm`; 워크로드가 필요로 하는 경우 진입점이 `sha256`도 직접 호출합니다.
- `text`: `regex`, `json`, `msgpack`, `base64`, `html`, `url`, `ndjson`, `datetime`, `jsonschema`과 그 입력 상수.
- `compression`: `gzip`, `brotli`.
- `runtime`: `sort`, `alloc`, `spawn`.

파일 이름은 언어 제한을 피합니다. Python은 `math_bench.py`와 `compression_bench.py`를 사용해 표준 라이브러리를 가리는 것을 피합니다. Java는 `MathBench`와 `RuntimeBench`를 사용해 `java.lang.Math`와 `Runtime`과의 충돌을 피합니다. C#는 `Program`, `Math`, `Crypto`, `Text`, `Compression`, `Runtime`을 사용합니다. C# 프로젝트 `bench.csproj`는 모든 `*.cs` 파일을 가져옵니다.

## 실행

```sh
cd ~/Development/benchmarks/micro
python3 run.py                              # 로컬: 빌드 + 측정 5회 + hyperfine
python3 run.py --docker                     # Linux 컨테이너에서 전부 실행, 로컬 도구 체인 불필요
python3 run.py --docker --langs go --hyperfine  # 컨테이너에서 hyperfine 확인
python3 run.py --only ndjson --langs go     # 증분: 선택한 워크로드/언어만
python3 run.py --docker --only ndjson --langs go  # Docker에서도 동일 (이미지 micro-<lang>)
python3 run.py --langs python --hyperfine   # 해당 언어에 대해서만 hyperfine 재계산
COMPUTE_RUNS=3 python3 run.py
```

Docker 모드 (`--docker` 또는 `MICRO_DOCKER=1`; `--local`은 로컬을 강제함): `run.py`는 `micro/Dockerfile`에서 이미지 `micro-<lang>`을 빌드합니다 (`--target <lang>`, `--rebuild`는 `--no-cache`를 추가함). 안에는 Go 1.27, Rust 1.100 (`lto`), Kotlin 2.5 (JVM 25, Jackson + brotli4j), C++ (g++ 15, OpenSSL, zlib, libbrotli, PCRE2, RapidJSON, msgpack-cxx), Node 26 + `@msgpack/msgpack`, Bun JIT 1 + `@msgpack/msgpack`, Bun AOT 1.5 (`bun compile --trim --no-compile-function-source --obfuscate`로 AOT 바이너리를 빌드하고, 런타임 `alpine:3.20` + `libstdc++`/`libgcc`), Deno 2.9.10 + `@msgpack/msgpack`, Elixir 1.19 (alpine, Mix를 통한 `Msgpax`와 NIF `brotli`), Python 3.15 + `msgpack`/`cryptography`/`brotli`, FrankenPHP PHP 8.6 (opcache+JIT, sodium, `ext-msgpack`, `ext-brotli`), .NET 10 SDK/Runtime + BouncyCastle + MessagePack-CSharp, JDK 25 (Maven 빌드, temurin JRE 런타임, Jackson MessagePack), Dart 3.14 (AOT `dart compile exe`), Ruby 3.4, Swift 6.2 (AOT `swift build -c release`) 및 hyperfine 2.0.0이 들어 있습니다. `run.py`는 `data/events.ndjson`을 읽기 전용으로 `/data/events.ndjson`에 마운트합니다. 연산과 hyperfine은 컨테이너 안에서 실행됩니다 (hyperfine은 바인드 마운트 `/results`를 통해 `results/hyperfine-<lang>.json`에 쓰고, run.py는 파일을 접근 가능하게 유지하기 위해 호스트의 `--user`로 컨테이너를 시작합니다). `run.py`는 두 모드 모두에서 동일한 방식으로 중앙값을 계산하고 원시 결과를 병합합니다. `mode: docker` 또는 `local host`를 `results/raw.json`과 `summary.md`에 씁니다. 필요한 것은 `docker`와 `python3`뿐입니다.

증분 모드 (`--only a,b`, `--langs x,y`): 구현체는 `MICRO_ONLY`를 읽고 선택되지 않은 워크로드를 건너뜁니다. `run.py`는 5회 실행의 결과를 줄 단위로 `results/raw.json`에 병합하고 이전 벤치와 언어를 유지합니다. 병합된 원시 데이터에서 중앙값을 다시 계산하고 `summary.md`와 `../index.html`을 자동으로 업데이트합니다. `hyperfine`은 전체 연산 집합을 측정하므로 부분 실행에서는 건너뜁니다. 강제하려면 `--hyperfine`을 전달하십시오. `--langs`와 함께 쓰면 `--hyperfine`은 해당 언어들에 대해서만 hyperfine을 재실행합니다.

필요한 것: `go`, `cargo`, `dart`, `g++` + OpenSSL/zlib/libbrotli/PCRE2/rapidjson/msgpack-cxx (C++용), `node`, `bun`, `deno`, `elixir`, `python3`, `php`, `dotnet` 10, `mvn`/JDK 25, `libpcre2`, `libbrotli`, 선택 사항으로 `hyperfine`. 로컬 `bun-aot` 빌드에도 `bun`이 필요합니다. `run.py`가 로컬에서 `bun compile --trim --no-compile-function-source --obfuscate`를 호출하기 때문입니다. `bun`이 없으면 `--docker`를 선택하거나 `--langs`에서 `bun-aot`를 제거하십시오. `micro/`에서 `bun install`을 실행하면 Node, Bun JIT, Bun AOT용 `@msgpack/msgpack`이 제공됩니다. Python에는 `python3 -m venv .venv && .venv/bin/pip install msgpack cryptography brotli`로 `msgpack`과 `cryptography`를 설치하십시오. 해당 파일이 존재하면 `run.py`는 `.venv/bin/python`을 사용합니다. 로컬 PHP에는 `pecl install msgpack brotli && docker-php-ext-enable msgpack brotli`를 실행하십시오. `micro/compute/elixir`에서 `mix deps.get`을 실행해 `Msgpax`와 `brotli`를 가져오십시오. Docker 모드는 이 모든 것을 이미지 안에 자동으로 설치합니다. 빠른 실행: `COMPUTE_RUNS=1 python3 run.py` (Python은 느리게 실행됩니다: 전체 집합은 구현체 16개 × 5회 실행과 hyperfine을 포함합니다). 결과: `results/summary.md`, `raw.json`, `hyperfine.json`.

한계: 이 벤치마크는 M1 Pro 기계 한 대에서 실행되었습니다. 모든 언어는 동일한 입력을 받았고 공통 체크섬을 확인했습니다. 각 워크로드마다 프로세스 안에서 한 번씩 실행됩니다. 타이머는 첫 번째 호출 전에 시작되므로, 각 측정에는 JIT 웜업과 첫 번째 호출의 영향이 포함됩니다. 프로세스 간 중앙값에도 이 콜드 스타트 비용이 그대로 포함됩니다. `results/summary.md`와 `../index.html`에 실행 간 편차가 게시됩니다. Bun AOT는 `bun compile --trim --no-compile-function-source --obfuscate`로 동일한 TypeScript를 컴파일합니다. 보고서 표는 hyperfine 벽시계 시간, 피크 RSS, 워크로드별 중앙값에서 Bun AOT와 Bun JIT를 비교합니다. AOT 바이너리에는 `libstdc++`가 필요합니다. 이 벤치마크는 CPU와 CLI 작업을 다루며 네트워크와 데이터베이스 작업은 제외합니다.

AES-256-GCM: Go는 `crypto/aes`와 `crypto/cipher`를 호출합니다. Python, PHP, Elixir, Node, C++는 OpenSSL을 호출합니다. .NET, JVM, Bun은 플랫폼이 제공하는 경우 하드웨어 AES 경로를 사용합니다. 이 빌드에서 RustCrypto `aes-gcm`은 arm64에서 소프트웨어 경로를 사용합니다. `../index.html`에 언어별 중앙값이 주어집니다.

Brotli q4: Bun은 자체 Brotli 인코더를 사용합니다. 이 입력에서는 Bun과 Bun AOT가 다른 구현체보다 더 큰 압축 출력을 씁니다. Go는 CGO 없이 순수 Go인 `andybalholm/brotli` 라이브러리를 실행하므로 Go 중앙값은 그 순수 Go 경로를 반영합니다. `../index.html`에 언어별 중앙값과 압축 크기가 주어집니다.

gzip: 구현체들은 API가 수준을 허용하는 경우 수준 6을 명시적으로 설정합니다. C#는 `CompressionLevel.Optimal`만 설정합니다. `../index.html`에 언어별 중앙값과 압축 크기가 주어집니다.

URL과 query/form 파싱: C++는 자체 파서로 URL을 파싱합니다. C#는 표준 라이브러리로 디코딩하고 `+`를 공백으로 변환하는 것을 포함해 쌍을 수동으로 나눕니다. 다른 언어들은 내장 폼 파서를 사용합니다. `../index.html`에 언어별 중앙값이 주어집니다.

인코딩, HTML, HMAC, 행렬: 대부분의 언어는 내장 코덱으로 base64를 인코딩하고 디코딩합니다. Rust는 `base64` 크레이트를 사용하고, C++는 자체 코덱을 제공합니다. 모든 구현체는 내장 검증자로 UTF-8을 검증하는 반면, C++는 직접 작성한 검증자를 사용합니다. `hmac`은 언어별 HMAC-SHA256 라이브러리를 호출합니다. `matmul`은 BLAS 없이 순수한 i-j-k 루프를 실행합니다. `../index.html`에 `base64`, `html`, `hmac`, `matmul`의 중앙값이 주어집니다.

비동등성: 이 워크로드들은 서로 다른 백엔드와 API를 비교합니다. `../index.html`은 "구현체가 동등하지 않은 지점" 절에 각 차이를 나열합니다:

- `sha256`, `hmac`, `aesgcm`: 암호 백엔드가 다릅니다. Rust `sha2`는 `asm`을 사용합니다. Python, PHP, Elixir, JS는 OpenSSL을 호출합니다. Rust `aesgcm`은 ARMv8 암호 확장 기능을 가진 `ring`을 호출합니다. PHP `hash`와 `hash_hmac`은 느린 표준 라이브러리를 호출합니다.
- `brotli`, `gzip`: 구현체와 API가 다릅니다. Bun 1.5는 자체 Rust 인코더로 Brotli를 인코딩하고 이 입력에서 다른 구현체보다 더 큰 출력을 씁니다. C# `BrotliStream`과 `CompressionLevel.Optimal`은 명시적인 q4 수준을 설정하지 않습니다. gzip은 API가 허용하는 경우 수준 6을 명시적으로 설정합니다. Deno와 C#는 여전히 가장 작은 결과보다 더 큰 gzip 출력을 씁니다. 보고서 표에 크기가 주어집니다.
- `url`: C#는 표준 라이브러리로 디코딩하고 쌍을 수동으로 나눕니다. `+`를 공백으로 변환하는 것도 수동으로 합니다. 다른 구현체는 내장 폼 파서를 사용합니다.
- `json`/`ndjson`/`msgpack`/`regex`/`ed25519`/`spawn`/`matmul`: 각 생태계는 자체 내장 라이브러리와 작업 모델을 제공합니다. `matmul`은 체크섬을 1e-3으로 반올림하고 BLAS 없이 실행됩니다.

Docker 모드에서는 컨테이너가 Docker 또는 OrbStack VM의 vCPU에서 실행됩니다 (Linux arm64/amd64). 따라서 절대 밀리초는 로컬 macOS 실행과 다릅니다. 컨테이너는 VM의 모든 CPU를 보고 cgroup 제한이 없습니다. hyperfine은 wait4를 통해 RSS를 측정합니다. `../index.html`에 차트와 표가 들어 있고, `bun run ../report/src/main.tsx`로 보고서를 빌드합니다.

공유 호스트의 배경 부하는 스레드를 E 코어로 이동시킬 수 있습니다. 심한 배경 부하는 특히 Bun JIT `hash`에 영향을 줍니다. macOS는 부하가 걸린 스레드를 배치하고 스케줄러 비용이 측정 시간에 들어갑니다. 따라서 Bun JIT `hash` 중앙값은 느린 모드에 빠질 수 있습니다. Go regex는 백트래킹 없이 RE2를 실행합니다. PHP `sha256`은 느린 표준 라이브러리 해시를 호출합니다. Python과 PHP는 전체 입력에 대해 인터프리터 루프로 `hash`를 실행하므로, 중앙값에 인터프리터 오버헤드가 포함됩니다. `../index.html`에 중앙값이 주어집니다.

