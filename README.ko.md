# Benchmarks: Go vs Rust vs Kotlin vs C++ vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java vs Dart vs Ruby vs Swift

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | **한국어** | [日本語](README.ja.md)

![License](https://img.shields.io/badge/License-MIT-green) ![Languages](https://img.shields.io/badge/Languages-16-blue) ![Tests](https://img.shields.io/badge/Tests-42-blue) ![Offline](https://img.shields.io/badge/Offline-no_CDN-lightgrey)

열여섯 개 구현이 42개 테스트를 통과합니다. 언어 열다섯 개가 구현 하나씩을 기여하고 Bun AOT는 Bun 코드의 컴파일 변형을 더합니다. `realworld/`의 스탠드는 PostgreSQL, Redis, MinIO S3 위에서 HTTP 애플리케이션을 실행합니다. `micro/`의 집합은 CPU와 CLI 작업을 실행합니다. 대화형 리포트는 [`index.html`](index.html) (EN)과 [`index.ru.html`](index.ru.html) (RU)에 있습니다. 리포트는 CDN 없이 오프라인으로 동작합니다. 로컬 빌드는 `bun run report/src/main.tsx`를 통해 실행됩니다. `benchmarks` 저장소가 공개된 뒤 GitHub Pages가 [EN](https://kondratjev.github.io/language-benchmarks/index.html)와 [RU](https://kondratjev.github.io/language-benchmarks/index.ru.html) 페이지를 제공합니다. 원본 데이터는 `*/results/raw.json`에 있습니다.

## 탐색

| 무엇 | 어디에 | 안에 무엇이 있는가 |
|---|---|---|
| **리포트** | [`index.html`](index.html) / [`index.ru.html`](index.ru.html) · [브라우저에서 열기](https://kondratjev.github.io/language-benchmarks/index.html) (`bun run report/src/main.tsx`) | 헤더의 국기 전환기; 구현 16개 × 테스트 42개; 표, SVG 차트, 간결한 시나리오 행, 언어 필터, 툴팁, 차트나 표의 PNG 내보내기; 통화 전환기 € / $ / ₽를 갖춘 16개 제공업체의 CPU 사용률, 자원 동등성, 전체 스택 비용 (CIS 포함: Selectel, Timeweb Cloud, Yandex Cloud, VK Cloud; 각 제공업체의 출신 국가가 표기됨) |
| **Real-world** | [`realworld/`](realworld/README.md) | Docker: 언어 15개 + Bun AOT, HTTP + PostgreSQL 17 + Redis 7 + MinIO S3, 시나리오 38개, 애플리케이션당 2 vCPU / 512 MiB 한도 |
| **Micro / CLI** | [`micro/`](micro/README.md) | 동일한 CPU 워크로드 25개 + hyperfine (wall/CPU/RSS), 로컬 또는 Linux 컨테이너 |
| **요약** | `realworld/results/summary.md`, `micro/results/summary.md` | 최신 실행의 Markdown 표 |
| **원본 데이터** | `realworld/results/raw.json`, `micro/results/raw.json` | 모든 실행, 중앙값, 메모리, CPU (`cpu.stat`), sweep, hyperfine |

## 빠른 시작

```sh
# realworld (Docker / OrbStack 필요)
cd realworld && python3 run.py               # 전체, ~40분
python3 run.py --only argon2 --langs go,rust  # 단일 시나리오, ~1분
python3 run.py --ramp-only --langs go,rust   # 선택한 언어의 step-load (SLA 100 ms)

# micro: 로컬 툴체인 없이 (Docker만)
cd micro && python3 run.py --docker           # 이미지 15개 + compute + hyperfine
python3 run.py --docker --only ndjson --langs go  # 증분
python3 run.py --docker --langs rust --hyperfine

# micro 로컬: go, cargo, kotlin (mvn), node, bun, python3, php, hyperfine
cd micro && python3 run.py

# 리포트 (index.html EN + index.ru.html RU)
bun run report/src/main.tsx
```

두 러너 모두 개별 시나리오와 언어를 다시 실행할 수 있고 (`--only`, `--langs`), 결과를 `results/raw.json`에 추가하며 `summary.md`와 `index.html`을 다시 빌드합니다.

## 코드 읽는 법

두 부분 모두 진입점에서 세부 사항까지 동일한 도메인을 따릅니다:

| 계층 | Real-world (`realworld/apps/<language>/`) | Micro (`micro/compute/<language>/`) |
|---|---|---|
| 진입점과 라우트 | `main` / `server` / `index` / `router` / `Program` / `Main`: 설정, 클라이언트, 라우트 인덱스 | `main` / `bench` / `Program` / `Main`: `MICRO_ONLY`, 실행 순서, `report` |
| 도메인 | `db`, `cache`, `auth`, `media`, `compute`, `qr`, `kdf` | `math`, `crypto`, `text`, `compression`, `runtime` |
| 공용 | `http`: JSON 응답과 오류 | — |

Go 구현 (`realworld/apps/go/`와 `micro/compute/go/`)에서는 이것이 기준입니다: `main.go`에는 설정과 라우트/벤치마크 목록만 있고 그다음 도메인마다 파일 하나씩이 있습니다. 나머지 언어는 각 관례에 맞춰 같은 이름을 반복합니다 (`Program.cs`/`Main.java`, Rust/JS 모듈, Elixir의 `Bench.Router`). Python에서는 `web_util.py`, `math_bench.py`, `compression_bench.py`가 stdlib를 가리지 않도록 이름이 붙었고, Java micro에서는 `java.lang.Math`/`Runtime`과 충돌하지 않도록 `MathBench`/`RuntimeBench`가 사용됩니다.

## 측정 대상

### Real-world (Docker, 애플리케이션당 2 vCPU / 512 MiB)

`realworld/`에서는 16개 구현이 하나의 HTTP 애플리케이션을 실행합니다. 대부분의 스택은 최소한의 라이브러리를 사용합니다. C++는 비동기 `DbClient`, `RedisClient`, `HttpClient`와 함께 Drogon 1.9를 사용합니다. 데이터베이스 계층은 prepared statement 캐시와 libpq를 결합합니다. libpq pipeline 모드가 `pipeline20`을 제공합니다. `drogon::HttpClient`는 fan-out과 S3 SigV4 요청을 처리합니다. OpenSSL, `libargon2`, `libxcrypt`는 암호 원시 연산을 제공합니다. C++는 자체 QR과 PNG 코드도 제공합니다. Go는 `net/http`와 `pgxpool`을 사용합니다. Rust는 `axum`과 `deadpool-postgres`를 사용합니다. Kotlin은 Netty 위의 코루틴과 함께 `Ktor`, `HikariCP`, `Jedis`, `java.net.http` 위의 수동 SigV4, `kotlinx.serialization`을 사용합니다. Node는 `node:http`와 `postgres.js`를 사용합니다. Bun JIT는 `Bun.serve`와 `Bun.sql`을 사용합니다. Bun AOT는 `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0으로 동일한 코드를 두 프로세스로 컴파일합니다. Deno 2는 npm 패키지 `postgres`와 `redis`, bcrypt와 Argon2id용 `hash-wasm`와 함께 `Deno.serve`에서 실행됩니다. Elixir 1.19는 `Postgrex`와 `Redix`, 그리고 `bcrypt_elixir`와 `argon2_elixir`와 함께 `Bandit`과 `Plug`를 사용합니다. Python은 `aiohttp`와 `asyncpg`를 사용합니다. PHP 8.6은 `PDO`와 함께 worker 모드로 FrankenPHP를 실행합니다. .NET 10 위의 C#는 ASP.NET Core Minimal API, `Npgsql`, `StackExchange.Redis`, `BCrypt.Net`, 네이티브 `libargon2`를 사용합니다. Java 25는 가상 스레드와 함께 `HikariCP`, `pgjdbc`, `Jedis`, `jBCrypt`를 쓰는 JDK `HttpServer`를 사용합니다. Dart 3.14은 공유 포트에서 2개의 HTTP isolate와 함께 `shelf`를 사용하고, `postgres` Pool, `redis`, `graphql_server2`, S3용 `aws_client`, `shelf_multipart`, 그리고 순수 Dart `argon2`/`bcrypt`/`cryptography`를 사용합니다. Ruby 3.4는 Puma(작업자 2개) 위의 Sinatra와 `pg`, `redis`, `graphql-ruby`, `jwt`, 공식 `aws-sdk-s3`, 네이티브 `bcrypt`/`argon2` gem을 사용합니다. Swift 6.2는 SwiftNIO 위의 Hummingbird와 `postgres-nio`, `valkey-swift`, `graphql-swift`, `grpc-swift`, `jwt-kit`, Soto S3, 비밀번호 해싱용 libargon2/libxcrypt FFI를 사용합니다. 전체 라이브러리 트리는 [`realworld/README.md`](realworld/README.md)에 있습니다.

`/media` 시나리오는 256 KB를 MinIO RELEASE.2025-09-07 (`bench-s3`, 이미지 `elestio/minio:latest`, 버킷 `bench`)로 표준 S3 클라이언트를 통해 보내고 메타데이터를 PostgreSQL에 삽입합니다. 클라이언트: Bun.S3Client, Go/Node/Deno/C#/Java의 AWS SDK, rust-s3, ExAws.S3, boto3, aws-sdk-php. 라이브러리는 JWT HS256과 multipart `/upload`도 처리합니다: golang-jwt, jsonwebtoken, libjwt, jose, Joken, PyJWT, firebase/php-jwt, Microsoft.IdentityModel, Nimbus; axum::Multipart, wardrobe, req.formData(), Plug.Parsers, Mime4j, busboy, aiohttp, MultipartReader. Kotlin은 `Jedis`를 통해 Redis와 통신하고 Elixir는 `Req`/`Finch`를 통해 fan-out을 계산합니다.

시나리오 38개: `db_read`, `db_write`, `db_join` (`GET /top-links`: `links`와 `link_stats`의 JOIN, 정렬을 동반한 100행, 인덱스 `link_stats(clicks DESC, link_id)`), `batch_write` (`POST /batch-write`: 20행을 한 번의 multi-row INSERT에 넣으며 매개변수는 40개), `auth` (하나의 흐름: `GET /auth/token` HS256 서명 → `Bearer`를 동반한 `GET /auth` 검증, HTTP 호출 2개), `upload` (multipart 2×100 KB), `media` (256 KB → S3 PUT + PostgreSQL에 메타데이터 INSERT), `media_read` (MinIO에서 준비된 256 KB 객체 GET), `stream` (1 MiB), `parse` (객체 2000개의 JSON, 체크섬 999000), `large_json` (`GET /large-json`, 객체 2000개의 JSON, 응답 약 175 KB), `aggregate` (fan-out 3×75 ms), `cache_read` (Redis TTL 100 ms + singleflight), `cache_mixed` (요청 50%가 핫 키 `code-0001`을 맞히고 50%는 콜드 키 20 000개에서 놓치며 Redis TTL 100 ms), `qr` (QR v2-M → 1비트 PNG 396×396), `password` (bcrypt cost 10), `argon2` (Argon2id m=16384 KiB, t=2, p=1, 세마포어 8), `mixed` (읽기 70% / 캐시 읽기 15% / 쓰기 10% / QR 5%, c=64), `pipeline20` (한 쿼리에서 SELECT 20개, `sum=531`), `transfer` (핫 계좌 10개에 대한 동시 `FOR UPDATE`), 그리고 `hash`, `nested`, `sse`, `ws`, `grpc`, `grpc_unary`, `grpc_client_stream`, `delay`, `fortunes`, `compression`, `graphql`, `csv_import`, `csv_export`, `pg_types`, `range_scan`, `latency_floor`, `static_file`, `ws_broadcast`.

지표: RPS와 p50/p95/p99 (loadgen c=64, 워밍업 1 s, 측정 3 s, 실행 3회의 중앙값; argon2는 워밍업 2 s와 측정 5 s 사용), cgroup의 피크/부하 후 익명 메모리, CPU (`cpu.stat`: 2 vCPU 사용률, 요청당 CPU ms, 스로틀링), 콜드 스타트, idle RAM, 동시성 100/500/1000에 대한 sweep (워밍업 1 s, 측정 3 s)과 step-load (RPS 단계 1k→120k, 2 s 간격, SLA 100 ms): Max Clean RPS와 Breaking Point (오류/SLA 이탈이 1%를 넘는 첫 단계). 실행 간 변동은 `realworld/results/summary.md`와 리포트 (`Run-to-run spread`)에 공개되며 매개변수는 `RW_RUNS`/`RW_DURATION`/`RW_WARMUP`/`RW_RAMP_DUR`로 재정의합니다.

### Micro / CLI (워크로드 25개)

`fib(38)`, `sieve 50M`, `hash` FNV-1a 64 MiB×4, `sha256` 64 MiB, `gzip` 200×64 KiB, `brotli` Brotli q4 압축+압축 해제 200×64 KiB, `regex` 100k×16, `sort` 2M u32, `alloc` 500k, `json` 100k, `msgpack` 200k, `spawn` 작업 100k개, `dot` 4M float64, `lru` 500k, `ed25519` 10k 서명+검증, `base64` 64 KiB × 200 인코딩+디코딩, `html` UTF-8 검증 + HTML 이스케이프 64 KiB × 1000, `hmac` HMAC-SHA256 4 KiB × 20 000, `matmul` 120×120 float64 × 3, `aesgcm` AES-256-GCM 4 KiB × 20 000 암호화+복호화, `url` URL과 query/form 파싱 (URL 8개 + form 본문 4개 × 2000), `ndjson` 스트리밍 파서 850k행 (65.34 MiB, 체크섬 `738462:313846546141:922703641`), `datetime`, `bigint`, `jsonschema`. 실행 5회의 중앙값; 모든 체크섬이 16개 구현 (언어 15개 + Bun AOT)에서 일치합니다. 각 워크로드는 프로세스 내부에서 한 번 실행되므로 JIT와 첫 호출이 측정 시간에 들어갑니다. 측정은 콜드 CLI 동작을 담습니다. 실행 5회의 변동은 `micro/results/summary.md`와 리포트에 있습니다.

## 측정 결과가 보여주는 것

- 컴파일 스택과 JS 런타임은 데이터베이스 읽기에서 서로 가깝습니다. `db_read`에서는 Rust가 앞서고 그다음 Bun JIT, Bun AOT, Go가 이어집니다. `db_write`에서는 Kotlin가 앞섭니다. 높은 동시성 sweep에서는 Bun JIT와 Bun AOT가 앞섭니다. `upload`에서는 Bun AOT가 앞서고 그다음 Bun JIT와 Rust가 이어집니다. 정확한 수치는 `index.html`과 아래 표에 있습니다.
- `cache_mixed`에서는 Rust가 앞서고 그다음 Bun JIT, Bun AOT, Java, C#가 이어집니다. 꼬리 지연의 벌어짐은 처리량보다 훨씬 더 큽니다. 요청의 약 절반은 캐시를 놓치고 PostgreSQL로 가고 나머지는 핫 키를 맞춥니다. PHP는 자신의 워커들 사이에 분산 Redis 락으로 핫 키를 보호하므로 미스마다 네트워크 왕복 비용을 냅니다. 나머지 구현은 프로세스 내부에서 singleflight를 사용합니다. `cache_read`에서는 Rust가 앞서고 그다음 Deno, Bun JIT, Bun AOT가 이어집니다. 이 시나리오는 오류 없음 상태로 실행됐습니다.
- `mixed`에서는 Rust가 앞서고 그다음 Bun AOT, Bun JIT, Go가 이어집니다. 여기서는 p99 꼬리 저하를 혼합 시나리오 대 고립된 `db_read`의 비율로 계산합니다. C#와 C++가 가장 낮은 저하를 보입니다. idle RAM은 Rust가 가장 낮고 Go가 그다음입니다. 가장 높은 idle RAM은 PHP입니다.
- `pipeline20`에서는 드라이버가 결과를 좌우합니다. Go가 앞서고 그다음 C#, C++, Deno가 이어집니다. `transfer`의 선두 그룹은 촘촘합니다: Java, Kotlin, PHP, Bun AOT, Rust. Ruby가 그룹을 마칩니다. `aggregate`에서는 Bun AOT가 앞섭니다. PHP, Swift가 거기서 가장 낮은 그룹을 이룹니다.
- Argon2id는 세마포어 아래에서 hash와 verify를 실행합니다. Elixir, C#가 앞서고 그다음 Ruby, Bun AOT, Bun JIT가 이어집니다. Dart가 그룹을 마칩니다. 모든 구현이 이 부하의 메모리 한도 안에 들어갑니다. Bun AOT가 가장 낮은 피크 메모리를 보이고 Ruby가 가장 높습니다. 부하 후 메모리를 가장 많이 유지하는 쪽은 C#, Swift, Kotlin이며 가장 적게 유지하는 쪽은 Rust입니다. Python은 `MALLOC_ARENA_MAX=2`로 아레나를 제한합니다. Elixir는 `argon2_elixir`를 `m_cost=14`와 함께 사용합니다. Deno는 Argon2id를 8개의 WASM 워커에서 계산합니다. 이 시나리오는 오류가 발생했으며 정확한 수치는 리포트에 있습니다 상태로 실행됐습니다.
- QR PNG: 모든 구현이 QR 코드와 PNG를 직접 계산하고 인코딩합니다. 모든 구현이 동일한 픽셀을 냅니다. `qr` 시나리오에서는 Dart가 앞서고 그다음 Rust, Bun AOT, C++가 이어지며 PHP가 그룹을 마칩니다. bcrypt에서는 Elixir가 앞서고 그다음 Bun AOT, Bun JIT가 이어집니다.
- .NET의 Kestrel과 Npgsql을 쓰는 C#는 Rust에 이어 QR에서 두 번째를 차지합니다. 이 스택은 auth와 cache_read에서 선두 그룹에 머무릅니다. `pipeline20`에서는 C#가 Go를 뒤따릅니다. `mixed`에서 C#는 표본 중 가장 낮은 꼬리 저하를 보입니다. 피크 메모리는 상위 그룹에 속하지만 idle RAM은 낮게 유지됩니다.
- JDK HttpServer와 가상 스레드를 쓰는 Java는 `mixed`, auth, 높은 동시성 sweep에서 상위 그룹에 머무릅니다. 이 스택은 `pipeline20`에서 하위 그룹에 속합니다. Java의 Argon2id는 선두 그룹보다 눈에 띄게 느리게 실행됩니다. JVM은 상당한 idle 메모리를 사용하고 콜드 스타트는 표본에서 더 느린 그룹에 속합니다.
- Rust/Hyper 기반 `Deno.serve`를 쓰는 Deno는 cache_read에서 두 번째를 유지합니다. 이 스택은 upload와 QR에서 하위 그룹에 속합니다. Deno는 Argon2id를 `hash-wasm`을 통해 8개의 Web Worker에서 계산하며 Argon2id 그룹 최하위에 있습니다. Deno는 높은 idle RAM을 보이고 콜드 스타트는 더 느린 그룹에 속합니다.
- Postgrex와 Redix를 쓰는 Bandit과 Plug 기반 Elixir가 Argon2id와 bcrypt를 이끕니다. 이 스택이 QR 그룹을 마칩니다. `pipeline20`과 parse에서 Elixir는 하위 그룹에 속합니다. NIF `bcrypt_elixir`와 `argon2_elixir`는 8개의 dirty CPU 스케줄러에서 실행됩니다. micro에서 Elixir는 가장 느린 그룹에 속합니다.
- Bun AOT는 동일한 코드를 `bun compile --trim --no-compile-function-source --obfuscate`로 두 프로세스로 컴파일합니다. AOT는 JIT보다 idle RAM이 적습니다. AOT 콜드 스타트는 빠른 그룹에 속합니다. micro에서는 AOT가 JIT보다 빨리 끝나고 메모리는 더 많이 사용합니다. Argon2id에서 AOT는 상위 그룹에 있으며 해당 시나리오에서 낮은 피크 메모리를 보입니다. AOT가 JIT를 앞서는 시나리오: db_write, auth, upload, media_read, large_json, parse, db_join, batch_write, transfer, mixed, qr. JIT가 AOT를 앞서는 시나리오: db_read, media, stream, cache_read, cache_mixed, pipeline20.
- JWT auth는 HS256에 서명하고 2개의 HTTP 호출로 검증합니다. Rust가 앞서고 그다음 C++, Kotlin, Bun AOT, Bun JIT가 이어지며 Ruby가 그룹을 마칩니다. 이 시나리오는 오류 없음 상태로 실행됐습니다.
- 많은 행에 대한 JOIN을 쓰는 복잡한 SELECT는 결과를 촘촘히 묶습니다. Python가 앞서고 그다음 Kotlin, Node, Java가 이어지며 Swift가 그룹을 마칩니다. 배치 쓰기에서는 Java가 앞서고 PHP가 큰 차이로 그룹을 마칩니다. 두 시나리오의 오류: 오류 없음.
- S3에 저장된 객체를 읽으면 상위 그룹이 촘촘해집니다. Bun AOT가 앞서고 그다음 Bun JIT, Java, C++, C#가 이어집니다. 큰 JSON에서는 C++가 앞서고 그다음 Bun AOT, Bun JIT, Java가 이어지며 Elixir가 JSON 그룹을 마칩니다. 두 시나리오의 오류: 오류 없음.
- URL과 query/form 파싱에서는 C++가 앞섭니다. 여기서 가장 느린 그룹은 Ruby와 Elixir로 구성됩니다.
- base64에서는 PHP가 앞섭니다. HTML 이스케이프와 UTF-8 검증에서는 Rust가 앞서고 Elixir가 그 그룹을 마칩니다. HMAC-SHA256에서는 Go가 앞섭니다. 행렬 곱셈에서는 C++가 앞서고 Python이 큰 차이로 그룹을 마칩니다.
- AES-256-GCM에서는 Go가 앞섭니다. Deno는 나머지 구현보다 큰 차이로 그룹을 마칩니다. Go, OpenSSL, .NET, JVM, Bun은 하드웨어 AES를 사용합니다. 이 빌드에서 RustCrypto `aes-gcm`은 arm64에서 소프트웨어 경로를 택합니다. 모든 구현의 태그 체크섬이 일치했습니다.
- Brotli q4에서는 Bun AOT가 앞서고 그다음 Bun JIT가 이어집니다. Go가 큰 차이로 그룹을 마칩니다. Bun과 Bun AOT는 나머지 구현보다 큰 압축 결과를 냅니다. 모든 구현의 압축 해제 출력 FNV-1a 체크섬이 일치했습니다. Node와 Deno는 `node:zlib`를 거칩니다. Go는 CGO 없는 순수 Go 포트 `andybalholm/brotli`를 사용하며 소프트웨어 경로의 비용을 냅니다.
- gzip에서는 Bun AOT가 앞서고 그다음 Bun JIT와 C#가 이어집니다. Go가 그룹을 마칩니다. 구현은 API가 허용하는 곳에서 압축 수준을 명시적으로 설정합니다. C#는 `CompressionLevel.Optimal`만 사용합니다. 언어별 압축 크기는 micro 표에 있습니다. 모든 구현의 압축 해제 출력 FNV-1a 체크섬이 일치했습니다.
- media에서는 MinIO가 병목이라 구현 처리량이 수렴합니다. Bun JIT, Bun AOT가 그룹을 이끕니다. PHP가 그룹을 마칩니다. 모든 구현이 `media`에 동일한 객체를 씁니다. 요청당 가장 낮은 애플리케이션 CPU 사용량은 Bun JIT가 보입니다. SDK 클라이언트는 CPU 사용량에 눈에 띄는 비중을 더합니다. 이 시나리오는 오류 없음 상태로 실행됐습니다.
- step-load에서는 Rust가 가장 높은 클린 RPS를 보이고 그다음 Bun JIT, Go, Bun AOT가 이어집니다. 중단 지점은 오류나 느린 응답이 SLA 임계값을 넘는 첫 단계에 있습니다. Ruby가 이 그룹의 클린 RPS 목록을 마칩니다.
- Linux VM Docker의 Micro: 전체 시간 최고는 Rust이며 그다음 Bun AOT, C++, Go가 이어집니다. Dart가 목록을 마치고 그 앞은 Python입니다. 워크로드별 선두: fib: C++, sieve: C++, regex: Bun AOT, sort: Bun AOT, json: Bun AOT, spawn: Bun AOT, ndjson: Bun AOT, alloc: C++, msgpack: Rust, lru: Swift, ed25519: Rust, gzip: Bun AOT, sha256: Bun AOT.

## 평준화하지 않는 비동등성

전체 표는 `index.html` / `index.ru.html` (`#method-diff`)에 있습니다. 아래 항목은 각 비동등성을 직접 이름 붙입니다:

- **HTTP와 워커:** Go, Rust, Kotlin은 2 vCPU에서 프로세스 하나를 실행합니다. Node, Bun JIT, Python, Deno는 워커나 프로세스를 2개 실행합니다. Elixir는 프로세스 하나를 실행합니다. PHP는 FrankenPHP 워커 8개를 실행합니다. C#와 Java는 스레드 풀과 가상 스레드를 사용합니다. 워커 모델은 스택에 속하며 처리량과 꼬리 지연을 가장 강하게 좌우합니다.
- **캐시 singleflight:** Go, Rust, Kotlin, Deno, Elixir, C#, Java는 singleflight를 프로세스 내부에 유지합니다. Node, Bun, Python은 워커마다 inflight map을 유지합니다. PHP는 폴링과 함께 분산 Redis 락 (`SET NX PX 2000`)을 사용합니다. `cache_db_queries`는 방법론 절의 워밍업과 측정 창에 대한 델타를 셉니다.
- **`pipeline20`:** Go는 `pgx.Batch`를 사용합니다. C#는 `NpgsqlBatch`를 사용합니다. C++는 prepared statement와 함께 `PQenterPipelineMode`를 통한 libpq pipeline을 사용합니다. Rust는 `try_join_all`을 사용합니다. Node, Bun, Deno는 연결을 예약하고 `Promise.all`로 프로미스를 결합합니다. Java와 Kotlin은 HikariCP 위에서 가상 스레드와 코루틴을 병렬로 실행합니다. Elixir, Python, PHP는 쿼리를 순차로 실행하거나 풀을 통해 실행합니다. 이 시나리오는 각 드라이버를 자체 pipeline 스타일로 측정합니다.
- **암호 백엔드 (`aesgcm`, `sha256`, `hmac`):** Go, OpenSSL (C++ 포함), .NET, JVM, Bun은 AES와 SHA를 하드웨어 명령으로 보냅니다. 이 빌드에서 RustCrypto `aes-gcm`은 arm64에서 소프트웨어 경로를 택합니다. Rust는 `asm`으로 `sha2`를 빌드합니다. PHP는 표준 라이브러리로 계산합니다. 비교 중에는 이 네이티브 백엔드를 유지합니다. 공용 OpenSSL 백엔드는 시험 대상인 플랫폼 차이를 숨길 것입니다. Dart는 네이티브 바인딩 없이 순수 Dart 암호화를 실행합니다 (package:crypto 해시, cryptography AES-GCM/Ed25519) — 어디서나 소프트웨어 경로이며, 하드웨어 AES/SHA 스택에 비해 수십에서 수백 배의 격차가 있습니다. Ruby(네이티브 OpenSSL)와 Swift(swift-crypto/BoringSSL)도 네이티브 경로를 실행합니다.
- **Brotli/gzip:** Bun 1.5는 자체 Rust Brotli 인코더를 제공하며 나머지 스택보다 큰 결과를 냅니다. C# `BrotliStream`은 명시적 q4를 지원하지 않으며 `CompressionLevel.Optimal`을 사용합니다. 구현은 API가 허용하는 곳에서 gzip 레벨 6을 명시적으로 설정합니다. Deno와 C#는 여전히 나머지 스택의 범위 밖에 있는 gzip 출력 크기를 냅니다.
- **JSON (`parse`, `large_json`, micro JSON/NDJSON), S3 SDK (`media`/`media_read`), JWT 라이브러리 (`auth`), KDF (`argon2`/`password`), QR, regex, MessagePack, Ed25519/spawn:** 비교는 각 생태계의 플랫폼 라이브러리를 사용합니다. API, 버퍼링, 할당 차이는 결과의 일부를 이룹니다.
- **`url`:** C#는 디코딩에 `WebUtility.UrlDecode`를 사용합니다. 쌍 분할과 `+`에서 공백으로의 변환은 C#에서 수동으로 남습니다. 나머지 스택은 표준 form 파서를 사용합니다.
- **`batch_write`:** 통일 뒤에는 16개 모두가 명시적 트랜잭션 없이 매개변수 40개에 대해 하나의 매개변수화된 multi-row `INSERT`를 수행합니다. 남은 것은 매개변수 구문 (`$n`, `?`, `@pN`)과 드라이버뿐입니다.

## 어떤 스택이 어디서 승리하는가

| 작업 클래스 / 시나리오 | 이번 실행의 승자 | 선택 대상 |
|---|---|---|
| 순수 I/O와 데이터베이스 (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read 64.5k; **Bun JIT**: db_write 14.9k; **Rust**: cache_read 93.6k; **Rust**: auth 51.7k | Bun AOT/JIT: 최대 RPS를 노리는 TypeScript/BFF; Rust/Go: 예측 가능한 꼬리, 메모리 밀도, 빠른 auth 흐름 |
| Mixed 70/15/10/5와 꼬리 회복력 | **Rust** 62.1k (저하 0.75×), **Bun AOT** 55.4k (0.79×), **Go** 51.6k (1.12×), **Bun JIT** 55.2k (0.74×) | Rust/Go: 촘촘한 프로덕션; Bun: JS 런타임에서 최대 처리량 |
| SQL pipeline, stream, parse | **Go**: `pipeline20` 7 744 (p99 71 ms), stream 15.6k, parse 7.5k; C# `NpgsqlBatch` 6 613; Bun AOT parse 11.4k | Go: 범용 I/O+CPU 백엔드와 스트리밍 처리 |
| QR PNG, bcrypt, Argon2id | QR: **Dart** 51.9k, Rust 51.6k, Bun AOT 41.8k. Argon2id: **Elixir** 64.8 rps, C# 58.6, Ruby 58.2; bcrypt: Elixir 17.0, Bun AOT 15.6 | Rust/Elixir: QR/암호/CPU; Bun: 네이티브 password 모듈 |
| Upload와 Media S3+PG | Upload: **Bun AOT** 17.6k, Bun JIT 15.5k, Rust 14.7k; Media (MinIO 1 vCPU): **Bun JIT** 223, Bun AOT 223, Rust 203 RPS (범위 69–223) | Bun: upload/media; Rust/Go: 빠른 multipart와 예측 가능성 |
| Step-load / 중단 지점 (SLA 100 ms) | **Rust** 70k→80k, Bun JIT 65k→70k, Go 60k→70k, Bun AOT 55k→65k, C++ 55k→60k, Java 40k→45k | Bun: 피크 RPS; Rust/Go: 예측 가능한 저하; PHP/Deno는 더 일찍 포화합니다 |
| Transfer FOR UPDATE (핫 계좌 10개) | **Java** 2 376, Kotlin 2 288, PHP 2 145, Bun AOT 2 001, Rust 1 952 | Rust/Go: 비슷한 PostgreSQL 잠금 천장; FrankenPHP PHP 변형도 경쟁력이 있습니다 |
| 메모리와 콜드 스타트 | idle: **Rust** 2.3 MiB, Go 2.7 MiB, C++ 11.4 MiB, Bun AOT 13.3 MiB; cold start: Dart 113 ms (최고), Rust 137; QR peak Rust 33.2 MiB | Rust/Go/Kotlin: 촘촘한 K8s 포드와 엄격한 512 MiB 한도 |
| Micro CPU/CLI (hyperfine wall) | **Rust** 2.210 초, Bun AOT 2.477 초, C++ 3.162 초, Go 3.622 초, C# 3.933 초, Bun JIT 4.105 초; NDJSON Bun AOT 171 ms; 체크섬 25/25 | Bun AOT: CPU/CLI; Rust: 예측 가능한 CPU와 메모리 |
| 엔터프라이즈 스택 | **C#**: auth 38.2k, cache_read 63.5k, QR 36.8k, pipeline20 6 613; **Java**: mixed 44.6k, sweep c=1000 42.7k, auth 33.2k | C#/.NET: .NET 팀을 갖춘 Windows/Azure/K8s; Java: 기존 JVM 인프라 |

### 자원 동등성 (CPU × RAM, 혼합 부하, Rust = 1.0×)

지표: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, 지수 `√(CPU× · RAM×)` (낮을수록 좋음). 부하 후란 부하 종료 2초 뒤의 익명 메모리입니다. Go 피크에는 Argon2id 이후 유지되는 아레나가 포함됩니다.

| 스택 | CPU ms/요청 | CPU× | peak anon, MiB | RAM× | post, MiB | 지수 |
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

## 스택 초상

| 스택 | 강점 | 약점 | 사용처 |
|---|---|---|---|
| **Rust** (`axum` + `deadpool-postgres`) | auth, cache_read, cache_mixed에서 선두. QR 선두. `mixed`와 transfer 강함. micro 전체 시간 최고. 표본 중 가장 낮은 idle RAM과 가장 빠른 콜드 스타트 | 진입 장벽이 높음. 개발이 Go보다 느림 | 게이트웨이, 암호, 프록시, RAM 한도가 엄격한 촘촘한 K8s 포드 |
| **Go** (`net/http` + `pgx`) | `pipeline20` 선두. 균일한 꼬리를 지닌 강한 `mixed`. 강한 stream과 parse. 빠른 콜드 스타트 | RE2 정규식은 백트래킹 없음. GC가 Argon2id 후 아레나를 유지함 | 혼합 I/O와 CPU 부하를 쓰는 범용 백엔드와 마이크로서비스, CLI, 스트리밍 처리 |
| **Bun JIT** (`Bun.serve` + `Bun.sql`) | db_read와 높은 동시성 sweep 선두. 강한 media. 네이티브 모듈이 json, gzip, password, formData, S3Client를 커버함 | idle 메모리가 Rust와 Go보다 높음. micro가 Rust와 Bun AOT보다 느림. 백그라운드 부하에서 hash 변동이 눈에 띔 | 같은 JS 생태계 안에서 TypeScript로 만든 I/O 중심 BFF와 API |
| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | 낮은 idle RAM과 빠른 콜드 스타트. 강한 upload와 parse. micro 전체 시간 두 번째. JIT에 뒤지는 시나리오: db_read, media, stream, cache_read, cache_mixed, pipeline20 | 컴파일된 바이너리가 크고 `libstdc++`가 필요합니다. micro 메모리 사용량은 JIT보다 높습니다 | 콜드 스타트와 idle RAM이 중요한 CLI, 워커, 엣지 배포. 나머지 경우는 JIT가 제자리를 유지합니다 |
| **Kotlin** (`Ktor` + `HikariCP` + 코루틴) | 균일한 auth와 cache_read. 중위권 QR. Redis, S3, multipart, JWT는 스레드 대신 코루틴으로 Java와 같은 스택 사용 | 약한 db_read, parse, aggregate, `pipeline20`. 부하 후 JVM이 거의 모든 메모리를 유지함 | 코루틴이 스레드보다 코드에 맞는 Java 스택 팀의 Ktor JVM 서비스 |
| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | cache_read 두 번째. 균일한 db_read와 auth. `pipeline20`은 상위 그룹. 자체 QR과 PNG 구현 | upload와 QR은 하위 그룹. 단일 `Deno.serve` 프로세스가 병렬성을 제한함. WASM `hash-wasm` Argon2id는 최하위이며 피크 메모리가 높음 | npm 생태계 안에서 Rust/Hyper HTTP를 쓰는 현대 런타임 기반 TS와 JS 서비스 |
| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | BEAM 스택 기준으로 강한 db_read와 auth. Argon2id와 bcrypt 선두. 적당한 idle RAM | Plug.Parsers를 통한 upload는 하위 그룹. parse, QR, `pipeline20`은 하위 그룹. micro는 시간과 메모리 모두 하위권 | 동시 I/O를 쓰는 BEAM 서비스. 무거운 CPU와 JSON 작업은 NIF나 포트가 더 맞습니다 |
| **Node.js** (`node:http` + `postgres.js`) | 강한 cache_read를 지닌 안정적인 I/O와 캐시. 균일한 `pipeline20`. 성숙한 npm 생태계 | idle RAM은 상위 그룹. 높은 동시성에서 꼬리가 넓어짐. `mixed`는 하위 그룹. micro의 LRU는 가장 느린 그룹 | 메모리 절약보다 npm과 LTS 지원이 중요한 고전 웹 서비스와 BFF |
| **PHP 8.4** (FrankenPHP worker) | PDO를 쓰는 worker 모드가 경쟁력 있는 transfer를 보임. `pipeline20`은 균일한 꼬리로 중위 그룹 | DB 쓰기는 하위 그룹. aggregate가 그룹을 마침. idle RAM은 표본 최고이며 콜드 스타트는 느림 | 트랜잭션 로직을 지닌 기존 웹 앱과 API. FrankenPHP로의 이전은 여기서 재작성을 피합니다 |
| **Python** (`aiohttp` + `asyncpg`) | 해석 스택 기준으로 강한 aggregate. Argon2id는 그룹 상위 중간. micro의 SHA-256은 빠른 그룹 | idle과 피크 메모리는 상위 그룹. 콜드 스타트는 느림. micro 시간 목록을 마침. sweep 꼬리는 표본 중 가장 넓음 | AI와 ML 접착 코드, API 오케스트레이션, 무거운 작업을 C와 Rust 라이브러리에 둔 서비스 |
| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | QR 두 번째. 강한 auth와 cache_read. `pipeline20`은 Go를 뒤따름. `mixed` 꼬리 저하 낮음. micro는 빠른 그룹 | db_read는 그룹 하위 중간. 피크 메모리는 상위 그룹. 콜드 스타트는 Go와 Rust보다 느림 | 준비된 .NET 스택을 지닌 팀의 Windows, Azure, Kubernetes 기업 백엔드 |
| **Java 25** (`HttpServer` + virtual threads) | 균일한 auth를 지닌 강한 `mixed`. 강한 db_read. 높은 동시성 sweep 성능은 상위 그룹 | idle RAM, 피크 메모리, 콜드 스타트는 표본의 상위 또는 느린 그룹. `pipeline20`은 하위 그룹. micro CPU 시간 높음 | 기업용 JVM 서비스. 가상 스레드가 JVM 메모리 비용으로 혼합 및 동시 I/O를 평탄화합니다 |
| **C++** (`Drogon` + `libpq` + `hiredis`) | 강한 db_read, auth, db_write. QR 두 번째. 꼬리 저하가 낮은 강한 `mixed`. micro는 가장 빠른 그룹. 낮은 idle RAM | Drogon, 비동기 ORM, Redis, HttpClient, libpq pipeline은 수작업 필요. multipart와 S3 SigV4는 손으로 작성됨. CPU와 CLI 시나리오는 I/O 시나리오보다 약함 | C++가 프로세스에 맞는 시스템 게이트웨이, 프록시, 고부하 서비스 |

## 실무 선택 규칙

- 촘촘한 포드와 낮은 클라우드 비용은 Rust를 가리킵니다. 이 스택은 QR, `mixed`, cache_read를 이끕니다. Rust는 표본 중 가장 낮은 idle RAM을 보입니다. 정확한 값은 리포트 표에 있습니다.
- Go는 범용 백엔드 역할로 혼합 부하를 지탱합니다. 이 스택은 `pipeline20`을 이끕니다. stream과 parse는 Go의 강한 시나리오에 속합니다.
- I/O 부하를 하는 TypeScript 팀은 Bun을 봅니다. JIT는 db_read와 높은 동시성 sweep을 이끕니다. AOT는 upload를 이끌고 낮은 idle RAM을 보입니다. transfer에서는 AOT가 JIT를 앞섭니다.
- 기존 Python이나 PHP 프로젝트는 CRUD 작업에 재작성이 필요 없습니다. Python은 무거운 작업을 네이티브 C와 Rust 모듈로 옮기면 이득을 봅니다. PHP는 FrankenPHP worker 모드로 옮기면 이득을 봅니다.
- .NET 인프라를 지닌 기업 팀은 C#를 선택합니다. 이 스택은 Rust에 이어 QR에서 두 번째를 유지합니다. auth와 cache_read는 C#의 선두 그룹에 속합니다.
- JVM 인프라를 지닌 회사는 혼합 및 동시 I/O가 중요할 때 Java를 고릅니다. 가상 스레드는 `mixed` 부하를 평탄화합니다. 대가는 JVM 메모리입니다.
- Rust/Hyper 기반 `Deno.serve` TypeScript 런타임은 npm 생태계 안의 팀에 맞습니다. cache_read는 Deno의 강한 시나리오에 속합니다. upload, QR, Argon2id는 느린 그룹에 속합니다.
- Bandit, Plug, Postgrex, Redix, Joken, Req 기반 BEAM 스택은 동시 I/O 서비스에 맞습니다. Elixir는 Argon2id를 이끕니다. upload, parse, QR은 하위 그룹에 속합니다.
- CPU와 메모리의 상한은 Drogon을 쓰는 C++가 제시합니다. 이 스택은 db_read와 auth에서 강합니다. 수작업 메모리, 드라이버, 빌드 작업이 대가입니다.
- 생태계 성숙도와 LTS 지원이 메모리 사용량과 높은 동시성에서의 넓은 꼬리보다 중요할 때 팀은 Node.js를 고릅니다.
- Kotlin은 준비된 Java 스택을 지닌 팀의 Ktor JVM 서비스에 맞습니다. 코루틴은 그런 서비스의 동시 코드를 단순화합니다.

## 방법론과 한계

- 기계 한 대 (Apple M1 Pro). realworld Docker/OrbStack에서 애플리케이션 2 vCPU / 512 MiB, PostgreSQL 17 2 vCPU / 1 GiB, Redis 1 vCPU / 256 MiB, MinIO S3 1 vCPU / 256 MiB. Micro는 호스트에서 실행되거나 Docker VM의 Linux 컨테이너 (`--docker`, cgroup 한도 없음)에서 실행됩니다.
- 일부 시나리오에서 실행 간 변동은 수십 퍼센트에 달합니다 (요약/리포트의 `Run-to-run spread` 참조). 호스트나 VM의 백그라운드 부하는 꼬리와 스케줄러에 영향을 줍니다 (예: micro의 Bun JIT hash).
- 모든 스탠드는 동일한 계약과 체크섬을 검증합니다. 세부 사항, 주의점, 전체 표는 [`realworld/README.md`](realworld/README.md), [`micro/README.md`](micro/README.md), [`index.html`](index.html), `*/results/`에 있습니다.

## 언어 추가하기

레지스트리는 저장소 루트의 `langs.json`입니다: 구현마다 항목 하나씩 (id, 표시 이름, 색상, 런타임 배지, 애플리케이션 디렉터리, micro 명령, 모든 언어의 스택 표 행). 나머지 모든 것은 여기서 파생됩니다: 러너 언어 목록과 이미지 빌드, 리포트의 이름/색상/배지, README 이름 표.

언어를 추가하려면:

1. `langs.json`에 항목을 추가합니다.
2. `realworld/apps/<dir>` 아래에 `Dockerfile`과 함께 애플리케이션을 추가합니다 (또는 레지스트리에 `dockerfile`을 설정합니다).
3. `micro/compute/<dir>` 소스와 `micro/run.py`의 빌드 블록을 추가합니다 (빌드는 툴체인별이라 수동으로 남습니다).
4. 선택적으로 언어별 산문을 추가합니다: 리포트의 스택 노트, 루트 README 생성기의 초상.

언어가 러너, 리포트, 색상, 배지, 스택 표에 나타나려면 다른 파일을 편집할 필요가 없습니다.
