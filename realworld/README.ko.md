# Real-world benchmark: Go vs Rust vs Kotlin vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | **한국어** | [日本語](README.ja.md)

Mayank Chaubey가 이 Docker 벤치를 고안했다. 이 벤치는 자원 제한 아래에서 애플리케이션 시나리오를 실행한다. 지연 꼬리, 메모리 사용량, 콜드 스타트, 동시성 하에서의 속도 저하를 기록한다. `../micro`에는 CPU와 CLI 측정 결과가 있다. `bun run ../report/src/main.tsx`는 `../index.html`을 빌드한다. `results/summary.md`, `results/raw.json`, `results/run.log`에는 표와 원시 수치가 있다.

## 스택: 프레임워크와 ORM이 없는 최소 라이브러리

| 언어 | HTTP | DB | Redis / singleflight | QR / bcrypt / Argon2id | fan-out |
|---|---|---|---|---|---|
| Go | `net/http` | `pgx/v5` + `pgxpool` | `go-redis/v9` + `x/sync/singleflight` | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`sync.Pool`, `zlib` BestSpeed, CRC32); `x/crypto/bcrypt`; `alexedwards/argon2id` + `x/crypto/argon2` (PHC hash/verify), 세마포어 8 | goroutine + `net/http` 클라이언트 |
| Rust | `axum` | `deadpool-postgres` (20, `prepare_cached`) | `redis` (ConnectionManager) + 키별 tokio 뮤텍스 | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`flate2` fast); `bcrypt` 크레이트 (`spawn_blocking`); `argon2` 크레이트 (`spawn_blocking`, `Semaphore` 8, glibc가 16 MiB를 반환하도록 하는 `mallopt`) | `reqwest` + `tokio::join!` |
| Kotlin 2.5.0 | `Ktor` Netty (단일 프로세스) | `HikariCP` + pgjdbc (20, prepared statements) | `Jedis` (20) + 프로세스 내 singleflight | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`java.util.zip.Deflater` level 1); `jbcrypt` (cost 10); Spring Crypto `Argon2PasswordEncoder` (내부에 BouncyCastle), 코루틴 제한기 8; Ktor multipart; Nimbus JOSE JWT; AWS SDK Java v2 S3 | 코루틴으로 bench-slow에 3개 병렬 호출 (async/await) |
| Node | `node:http` + `node:cluster` (2) | `postgres.js` (10/워커) | `redis` + Map 진행 중 promise | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`deflateSync` level 1); 비동기 `bcrypt`; `busboy` 업로드; `argon2` 패키지 (argon2id+PHC hash/verify), 제한기 4/프로세스 | `fetch` + `Promise.all` |
| Bun JIT | `Bun.serve` (프로세스 2개, `reusePort`) | `Bun.sql` (10/프로세스) | `Bun.RedisClient` + Map 진행 중 promise | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `Bun.password` bcrypt; `Bun.password` argon2id, 제한기 4/프로세스 | `fetch` + `Promise.all` |
| Bun AOT | `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 (AOT 바이너리 프로세스 2개, `reusePort`, `alpine:3.20` + `libstdc++`) | `Bun.sql` (10/프로세스) | `Bun.RedisClient` + Map 진행 중 promise | Bun JIT와 동일한 TypeScript (직접 작성한 QR/PNG, `Bun.password` bcrypt/Argon2id, 제한기 4/프로세스) | `fetch` + `Promise.all` |
| Deno 2 | `Deno.serve` (프로세스 2개, reusePort, Rust/Hyper) | npm `postgres` (연결 10개) | npm `redis` + Map 진행 중 promise | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `hash-wasm` (WASM, bcrypt + Argon2id)을 Web Worker 8개에서 실행 | `fetch` + `Promise.all` |
| Elixir 1.19 | `Bandit` + `Plug` + `Plug.Parsers` (단일 BEAM 프로세스) | `Postgrex` (20) | `Redix` + GenServer singleflight | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1/CRC32); `bcrypt_elixir`; `argon2_elixir` (m_cost=14 → 16384 KiB, PHC hash/verify)을 dirty CPU 스케줄러 8개에서 실행 (`+SDcpu 8`); `Joken` JWT | `Req`/`Finch` (3개 병렬) |
| Python | `aiohttp.web` (프로세스 2개, `reuse_port`) | `asyncpg` (프로세스별 풀) | `redis.asyncio` + `asyncio.Task` 딕트 | 직접 작성한 QR v2-M (mask 0, GF 표 + 사전 계산한 레이아웃) + 1-bit PNG (`zlib` level 1)을 `to_thread`에서 실행; `bcrypt`을 `to_thread`에서 실행; `argon2-cffi`, `asyncio.Semaphore(4)`/프로세스 | `ClientSession` + `asyncio.gather` |
| PHP | `FrankenPHP` worker 모드 (워커 8개, OPcache+JIT) | `PDO pgsql` + prepared statements | ext-`redis` + 분산 `SET NX PX` 잠금 | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`gzcompress` level 1/CRC32); `password_hash` bcrypt; `password_hash` `PASSWORD_ARGON2ID`, 슬롯 8개에 `flock` 세마포어 | `Guzzle` 비동기 (`Utils::settle`) |
| C# / .NET 10 | `ASP.NET Core` Minimal API (Kestrel) | `Npgsql` 10 + `NpgsqlBatch`/자동 prepare (20) | `StackExchange.Redis` (3.6) + `ConcurrentDictionary<string, Lazy<Task>>` singleflight | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`ZLibStream` Fastest/CRC32); `BCrypt.Net-Next`; `libargon2` Argon2id + PHC (네이티브, P/Invoke), `SemaphoreSlim(8)` | `HttpClient` + `Task.WhenAll` |
| Java 25 | JDK `com.sun.net.httpserver.HttpServer` + 가상 스레드 (`Executors.newVirtualThreadPerTaskExecutor`) | `HikariCP` 7 + `pgjdbc` 42.7 (20), prepared statements + `pipeline20`용 파이프라인 배치 (내부 `QueryExecutor` API) | `Jedis` 8 + `CompletableFuture` singleflight | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`Deflater` BestSpeed/CRC32); `jBCrypt`; `BouncyCastle` Argon2id + PHC, `Semaphore(8)` | `java.net.http.HttpClient` + `CompletableFuture.allOf` |
| C++ | `Drogon` 1.9 (I/O 루프 2개; 비동기 ORM/Redis/HttpClient + KDF/업로드용 차단 풀 16개) | Drogon ORM/`libpq` (20, 비동기; prepared 캐시) + `libpq` pipeline (원시 20개, `PQenterPipelineMode`) | `Drogon RedisClient` (20, 비동기) + 프로세스 내 singleflight | 직접 작성한 QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1); `libargon2` Argon2id + PHC; `libxcrypt` bcrypt; `libjwt` HS256; Drogon `MultiPartParser` | `drogon::HttpClient` (fan-out 3×75 ms 및 S3 SigV4) |

Node, Bun JIT, Bun AOT, Python, Deno는 각 프로세스 2개를 실행한다. C#는 Kestrel 프로세스 하나를 실행한다. Java는 가상 스레드와 SerialGC를 갖춘 프로세스 하나를 실행한다 (`-Xmx256m`, `MaxMetaspaceSize=80m`, `ReservedCodeCacheSize=48m`). C++는 I/O 루프 2개를 갖춘 Drogon 프로세스 하나를 실행한다. 비동기 ORM, Redis, HTTP 클라이언트는 KDF와 업로드 작업용 차단 풀과 나란히 실행된다. 별도의 20 스레드 풀은 libpq pipeline과 transfer 쿼리를 실행한다. Deno는 `Deno.serve` 프로세스 하나와 해시 워커 8개를 실행한다. Elixir는 BEAM 프로세스 하나와 dirty CPU 스케줄러 8개를 bcrypt와 Argon2 NIF용으로 실행한다. 각 언어는 DB 연결 풀 20개를 사용한다. C++는 libpq pipeline, transfer, media 작업용 원시 연결 20개를 추가한다. 벤치는 워커 8개를 유지한다: 워커 20개는 아이들 시 421 MiB anon(제한 512 MiB)을 유지하며 부하 시 붕괴했다; 지연 GraphQL 스키마 + 메모리 제한 32M은 안정적이다.

Bun AOT는 Bun JIT와 동일한 `server.ts`와 의존성을 빌드한다. 빌드는 Bun 1.5.0에서 `bun compile --trim --no-compile-function-source --obfuscate`를 실행한다. `Dockerfile.aot`는 출력을 독립 실행형 바이너리로 패키징한다. 런타임 이미지는 `libstdc++`와 `libgcc`를 갖춘 `alpine:3.20`이다. 벤치는 AOT 프로세스 두 개를 실행한다. AOT는 유휴 메모리를 적게 사용하고 더 빨리 시작한다. c=1000 스윕에서는 두 빌드 모두 비슷한 결과를 보인다. AOT는 `db_write`, `auth`, `upload`, `media_read`, `large_json`, `parse`, `db_join`, `batch_write`, `transfer`, `mixed` 및 `qr`에서 앞선다. JIT는 `db_read`, `media`, `stream`, `cache_read`, `cache_mixed` 및 `pipeline20`에서 앞선다. `../micro`에서는 AOT가 거의 모든 항목에서 앞선다. JIT는 `gzip`, `msgpack`, `ed25519`, `base64`와 `html`에서 앞선다.

`lib/bench.ex`는 BEAM 프로세스 하나에서 Bandit, Postgrex (20), Redix와 연결 256개짜리 Finch 풀을 시작한다. `ERL_FLAGS="+S 2:2 +SDcpu 8 +SDio 8"`는 Elixir에 일반 스케줄러 2개와 dirty CPU 스케줄러 8개를 제공한다. `bcrypt_elixir`와 `argon2_elixir` (m_cost=14, 즉 16384 KiB, PHC hash 및 verify)는 dirty 스케줄러에서 병렬로 실행된다. KDF 제한은 8이며 다른 스택의 세마포어 제한과 일치한다. `/aggregate` fan-out은 Finch 위의 Req로 병렬 요청 3개를 사용한다. GenServer가 singleflight를 구현한다. ETS는 `db_queries` 통계를 저장한다.

Ktor (Netty)는 Kotlin에서 HTTP를 제공한다. 차단 JDBC와 Redis 호출은 제한 64인 `Dispatchers.IO`에서 실행된다. `/aggregate` fan-out은 bench-slow에 async/await 코루틴 3개를 보낸다. `pipeline20`은 HikariCP의 prepared statements 위에서 비동기 코루틴을 실행한다. Jedis가 Redis를 처리한다. AWS SDK Java v2가 S3를 처리한다. Ktor multipart가 업로드를 파싱한다. Nimbus JOSE가 JWT를 처리한다.

각 스택은 표준 라이브러리로 HS256 JWT를 검증한다. Go는 `golang-jwt/jwt/v5`를 사용하고, Rust는 `jsonwebtoken`을 사용한다. Kotlin과 Java는 Nimbus JOSE+JWT를 사용한다. Node, Bun JIT, Bun AOT, Deno는 `jose`를 사용한다. Elixir는 `Joken`을 사용한다. Python은 `PyJWT`를 사용한다. PHP는 `firebase/php-jwt`를 사용한다. C#는 `Microsoft.IdentityModel.JsonWebTokens`를 사용한다. 각 스택은 34바이트 비밀값을 사용한다. `/upload` 파싱은 스택마다 다르다. Rust는 `axum::Multipart`를 사용한다. Kotlin은 `Ktor multipart`를 사용한다. Bun JIT, Bun AOT, Deno는 `req.formData()`를 호출한다. Elixir는 `Plug.Parsers`를 사용한다. Java는 Apache Mime4j를 사용한다. Go는 `http.Request.MultipartReader`를 사용한다. Node는 `busboy`를 사용한다. Python은 `aiohttp.multipart()`를 사용한다. C#는 `IFormFile`로 폼을 바인딩한다. PHP는 `$_FILES`를 읽는다.

Deno는 첫 `/password` 또는 `/argon2` 호출 시 Web Worker 여덟 개(`hash_worker.ts`, WASM `hash-wasm`, bcrypt 및 Argon2id)를 생성한다. 유휴 타이머는 시나리오 사이에 `gc()`를 호출하고 유휴 워커를 해제한다. Deno는 `--v8-flags=--expose-gc`로 실행된다. 해제는 다음 KDF 버스트를 512 MiB 안에 유지한다. 다른 시나리오는 워커 없이 실행된다.

Python 이미지는 `MALLOC_ARENA_MAX=2`를 설정한다. 그렇지 않으면 Glibc가 풀 스레드마다 작은 아레나를 유지한다. `ThreadPoolExecutor`는 여기서 프로세스당 최대 14개 스레드를 실행한다. `/password` 이후에는 Argon2id가 메모리를 512 MiB 제한 위로 밀어 올린다.

벤치 시작 시 `loadgen -mkbucket`이 버킷을 만든다. `media-fixture.bin` (256 KiB, 바이트 `(i*31+7)&0xff`)을 버킷에 넣는다. `GET /media/read`는 그 객체를 읽는다. MinIO RELEASE.2025-09-07이 `elestio/minio:latest`에서 `bench-s3`로 실행된다. 1 vCPU와 256 MiB를 받는다. Docker Hub는 공식 `minio/minio` 이미지를 제공하지 않는다. `dl.min.io`는 410을 반환한다. 시작 시 `loadgen -mkbucket`이 서명된 `PUT /bench`로 `bench` 버킷을 만든다. SigV4 자격 증명은 리전 `us-east-1`의 `minioadmin/minioadmin`이다. `POST /media`에서는 구현 12개가 표준 S3 클라이언트를 사용한다. Bun JIT와 Bun AOT는 내장 `Bun.S3Client`를 사용한다. Go는 `aws-sdk-go-v2/service/s3`를 사용한다. Rust는 `rust-s3`를 사용한다. Kotlin과 Java는 AWS SDK Java v2 `software.amazon.awssdk:s3`를 사용한다. Node와 Deno는 `@aws-sdk/client-s3`를 사용한다. Elixir는 `ExAws.S3`를 사용한다. Python은 `boto3`를 사용한다. PHP는 `aws/aws-sdk-php`를 사용한다. C#는 `AWSSDK.S3`를 사용한다. C++는 `drogon::HttpClient`를 호출하고 SigV4를 직접 서명한다. C++는 AWS SDK를 사용하지 않는다. 클라이언트는 원시 256 KiB 본문을 읽는다. 경로 스타일로 MinIO에 `PUT media-<pid>-<n>.bin`을 보낸다. 성공하면 `(object_key, bytes)`를 PostgreSQL `media` 표에 삽입한다.

## 코드 읽는 법

각 구현은 `realworld/apps/<language>/`에 있다. 하나의 도메인 순서를 반복한다:

1. 진입점: `main.go` / `main.rs` / `Main.kt` / `server.js|ts` / `router.ex` / `server.py` / `index.php` / `Program.cs` / `Main.java`. 진입점은 환경을 설정한다. PostgreSQL, Redis, S3 풀을 연다. 경로를 나열하고 서버를 시작한다. 경로 목록은 시나리오 38개를 모두 매핑한다.
2. `http`: 코드는 통합 JSON과 원시 응답을 제공한다. 요청 본문을 파싱한다. 예: `http.go`, `web_util.py`, `Http.cs`.
3. `db`: 코드는 links, `/queries`, `/transfer`, `/top-links`, `/batch-write`를 처리한다.
4. `cache`: 코드는 Redis와 singleflight 또는 분산 잠금을 처리한다. `/cache/{code}`와 `/cache/stats`를 제공한다.
5. `auth`: 코드는 `/auth/token`과 `/auth`를 통해 HS256 JWT를 처리한다.
6. `media`: 코드는 multipart `/upload`, S3 `/media`, `/media/read`, `/stream`을 처리한다.
7. `compute`: 코드는 `/parse`, `/large-json`, fan-out `/aggregate`를 처리한다.
8. `qr`: 코드는 QR v2-M (mask 0)과 1-bit PNG를 396×396으로 생성한다. Go는 버퍼 풀도 사용하고 zlib도 사용한다.
9. `kdf`: 코드는 `/password`에서 bcrypt를, `/argon2`에서 Argon2id를 실행한다. 세마포어는 KDF 작업을 슬롯 8개로 제한한다.

Java는 모든 클래스를 `src/main/java/` (`Main`, `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr`, `Kdf`)에 둔다. C#는 코드를 `Program`과 `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr`, `Kdf` 파일들에 나눠 담는다. Java Pipeline20은 `org.postgresql.jdbc`의 `QueryExecutor`와 `CollectingBatchHandler`를 통해 파이프라인 처리된 pgjdbc 배치를 보낸다. Bun AOT는 Bun JIT의 `server.ts` 파일을 재사용한다. Elixir `Bench.Router`는 경로만 등록한다. 작업을 `Bench.Db`, `Bench.Cache`, `Bench.Auth`, `Bench.Media`, `Bench.Compute`, `Bench.Qr`, `Bench.Kdf`에 위임한다.

## 시나리오

- `GET /health`, `GET /links/code-0001`, `POST /links`, `GET /top-links` (`links`와 `link_stats` JOIN, 클릭 수로 정렬한 100행), `POST /batch-write` (`{"count":20}` → 매개변수화된 다중 행 INSERT 하나로 `batch_items`에 20행, 매개변수 40개), `GET /auth/token` (HS256 서명: `sub`, `exp`, 현재 `iat`) → `GET /auth` (`Bearer`로 HS256 검증; loadgen `auth` 시나리오는 한 흐름에서 두 호출을 모두 수행), `POST /upload`, `POST /media` (256 KiB → 표준 SDK로 S3 PUT + `INSERT INTO media`), `GET /media/read` (미리 만든 객체 `media-fixture.bin` 256 KiB를 MinIO에서 S3 클라이언트로 읽음; 응답 크기를 검사), `GET /stream` (1 MiB), `POST /parse` (체크섬 999000), `GET /large-json` (객체 2000개의 JSON `{id, name, email, active, score}`, 응답 약 175 KiB, 최소 120 000바이트 검사), `GET /aggregate` (3×75 ms), `GET /cache/code-0001` (Redis TTL 100 ms + singleflight; `GET /cache/stats`) 및 `GET /cache/code-0001..code-20000` (cache_mixed: loadgen이 코드 20 000개 `code-%04d`를 순회; 두 번째마다 요청은 히트한 핫 `code-0001`이고 나머지는 미스인 콜드 키, TTL 100 ms; `links`에 20 000행 시드), `GET /qr` (QR v2-M → PNG 396×396, libqrencode 없음), `POST /password` (bcrypt cost 10, hash+verify), `POST /argon2` (Argon2id v19 m=16384 KiB, t=2, p=1, salt 16, hash 32, PHC 문자열과 KDF 8개에 공유하는 세마포어로 hash+verify; Bun에서는 `Bun.password`의 salt가 32바이트로 고정되고 p=1인데, API가 salt와 병렬성 옵션을 제공하지 않기 때문이며 코드는 `p=1` 접두사를 검사; loadgen은 클라이언트 64개로 5 s 측정), `GET /queries?count=20` (pipeline20: SELECT 20개 `code-0001..0020`, 응답 `{"count":20,"sum":531}`), `POST /transfer` (`{"from":1..10,"to":1..10,"amount":1}`: 핫 계정 10개에 대한 동시 트랜잭션).
- `POST /transfer`: `BEGIN → SELECT balance … FOR UPDATE` (증가하는 id 순서로 잠금, 교착 없음) `→ UPDATE -amount/+amount → COMMIT`; `accounts` (10행, 시작 1e9), 잔액 합계는 불변; loadgen `-tx` 자체가 로컬 PCG로 계정 쌍을 생성한다.
- `mixed` (c=64): DB 읽기 70%, 캐시 읽기 15%, 쓰기 10%, QR 5%. 각 고루틴은 로컬 `math/rand/v2` PCG를 실행한다. 믹스는 DB 읽기에 대해서만 p50, p95, p99를 보고한다.
- 지표: loadgen은 c=64, 워밍업 1 s, 측정 3 s를 사용한다. 실행 3개의 중앙값을 취한다. Argon2는 워밍업 2 s, 측정 5 s를 사용한다. `results/summary.md`와 보고서는 실행 간 편차를 `Run-to-run spread` 아래에 게시한다. 일부 시나리오에서는 편차가 수십 퍼센트에 달한다. 운영자는 `RW_RUNS`, `RW_DURATION`, `RW_WARMUP`, `RW_RAMP_DUR`로 타이밍을 재정의한다. 벤치는 150 ms마다 cgroup에서 `anon`을 샘플링한다. 앱 CPU는 `cpu.stat` (`usage_usec`, `throttled_usec`)에서 온다. 2 vCPU 대비 `cpu_ms_per_req`, `cpu_util_pct`, `cpu_rps_per_sec`를 도출한다. 벤치는 콜드 스타트도 기록한다. 스윕은 c=100, 500, 1000에서 워밍업 1 s, 측정 3 s로 실행한다. Step-load (`--ramp-only` 또는 전체 실행)는 오픈 루프 `GET /links/code-0001` 요청을 보낸다. 단계는 `1k,2k,4k,8k,12k…120k` RPS를 2 s 간격으로 오른다 (`loadgen -ramp -ramp-steps ... -ramp-dur 2s -sla 100ms`). loadgen은 워커 512개와 클라이언트 타임아웃 250 ms를 사용한다. 각 단계는 `rps`, `p50/p95/p99`, `errors`, `sla_misses` (>100 ms), `availability_pct`를 기록한다. Max Clean RPS는 오류 0개이고 p99 < 50 ms인 마지막 단계를 표시한다. Breaking Point는 오류가 1%를 넘거나 응답이 100 ms SLA보다 느린 첫 단계를 표시한다. upload, media, parse, cache_read, cache_mixed, qr, mixed, argon2에서는 `post_anon_mib`가 유휴 2 s 후의 메모리를 기록한다. 인프라 제한: 앱 2 vCPU / 512 MiB, PostgreSQL 17, Redis 7, S3 1 vCPU / 256 MiB. 벤치는 `bench-tools`와 `bench-slow`도 실행한다.

## 결과

구현 16개 전체의 표는 [`results/summary.md`](results/summary.md)와 [`../index.html`](../index.html)에 있다. 표는 RPS, p50/p95/p99, 메모리, CPU, 스윕, step-load, 캐시 통계를 다룬다. 아래 발췌는 `results/raw.json`에서 왔다. 구현 16개, 시나리오 38개를 다룬다. 아래 표는 ws와 grpc에서 php와 kotlin의 스트리밍 연결 수립 오류를 보인다. deno의 argon2 타임아웃도 보인다.

### 처리량, RPS (중앙값)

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

### Argon2id (m=16384 KiB, t=2, p=1, PHC hash+verify, 세마포어 8, c=64)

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

슬롯 여덟 개와 메모리 대역폭이 Argon2 처리량을 제한한다. 위 표는 RPS, p50, p99, 피크 메모리, 로드 후 메모리를 나열한다. 어떤 실행도 512 MiB 제한을 초과하지 않았다.

### 혼합 워크로드: DB read p99 저하도

| lang | total RPS | db_read p99 격리 | mixed read p99 | 저하도 | mixed read p50/p95 | mixed QR p99 |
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

### Transfer FOR UPDATE (핫 계정 10개)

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

## 관찰 결과

- `mixed`에서는 Rust, Bun AOT, Bun JIT, Go가 처리량 표를 이끈다. C++가 그 뒤를 따른다. 저하도는 mixed read p99를 격리된 db_read p99로 나눈 값이다. 1× 미만은 mixed 실행이 더 매끄럽게 유지됐다는 뜻이다. JIT 워밍업과 노이즈가 그런 형태를 만들 수 있다. 1× 초과는 이벤트 루프 또는 CPU 포화를 가리킨다.
- `transfer`는 모든 잔액 합계를 그대로 유지한다. 핫 행 10개에 대한 PostgreSQL 행 잠금이 작업을 직렬화한다. Java가 transfer 표 맨 위에 있다. Ruby가 맨 아래를 닫는다. 전체 순서는 위 transfer 표에 있다.
- `pipeline20`은 Go를 첫째로 둔다. Python가 표를 닫는다. 위 pipeline 표가 모든 결과를 나열한다.
- 캐시 읽기는 `cache_read`에서 singleflight를 통해 Redis를 친다. `cache_mixed`는 핫 키 하나와 콜드 키 다수를 섞는다. Rust가 `cache_read`를 이끈다. Rust가 `cache_mixed`를 이끈다. Ruby가 두 캐시 시나리오 모두에서 뒤처진다. PHP는 워커 8개에 걸친 분산 Redis 잠금으로 캐시 미스를 라우팅한다. 네트워크 왕복이 그 경로를 늦춘다. 다른 스택들은 프로세스 내에서 미스를 해결한다. 위 표들은 캐시 처리량과 p99 값을 나열한다.
- Step-load는 오픈 루프 트래픽을 단계별로 올린다. Rust가 가장 높은 Max Clean RPS를 기록한다. Ruby가 가장 낮다. Breaking Point는 오류가 1%를 넘거나 응답이 100 ms SLA보다 느린 첫 단계를 표시한다. Step-load 값은 `results/summary.md`와 `../index.html`에 있다.
- Media 쓰기는 MinIO S3 PUT와 PostgreSQL 삽입을 실행한다. Bun JIT가 media 표를 이끈다. PHP가 뒤처진다. MinIO는 시나리오를 1 vCPU와 256 MiB로 제한한다. SDK 클라이언트는 MinIO 작업 위에 CPU 오버헤드를 더한다. 범위와 스택별 값은 `results/summary.md`와 `../index.html`의 media 행에 있다.
- JWT auth는 HS256에 HTTP 호출 2개로 서명하고 검증한다. Rust가 auth 표를 이끈다. Ruby가 뒤처진다. 위 표들은 초당 흐름, p99, 피크 메모리를 나열한다.
- `db_join`은 100행에 걸쳐 `links`와 `link_stats`를 조인한다. Python가 join 표를 이끈다. Swift가 뒤처진다.
- `batch_write`는 다중 행 INSERT 하나로 20행을 쓰며 매개변수는 40개이다. Java가 batch 표를 이끈다. PHP가 뒤처진다.
- `media_read`는 각 스택의 S3 클라이언트로 MinIO에서 시드한 객체를 읽는다. Bun AOT가 표를 이끈다. PHP가 뒤처진다.
- `large_json`은 객체 2000개를 직렬화한다. C++가 표를 이끈다. Elixir가 뒤처진다. 직렬화가 이 시나리오를 지배한다.
- 각 스택은 QR 코드를 스스로 생성한다. 각 스택은 QR v2-M(mask 0)과 1-bit PNG를 만든다. 디코딩한 픽셀이 스택 간에 일치한다. 제한 사항 절의 픽셀 해시가 공유 이미지를 식별한다. Dart가 qr 표를 이끈다. PHP가 뒤처진다. Python은 GF 표와 레이아웃을 사전 계산한다. Go는 버퍼를 풀링하고 zlib BestSpeed로 압축한다.
- 오류는 `upload`, `large_json`, `parse`, `password`, `argon2`, `hash`, `sse`, `ws`, `grpc`, `grpc_unary`, `csv_import`, `csv_export`, `grpc_client_stream`, `ws_broadcast`의 스트리밍 연결 수립 과정에서 나타난다. 표와 `../index.html`은 시나리오별 오류와 피크 메모리를 나열한다. 어떤 실행도 512 MiB 제한을 초과하지 않았다.

## 실행과 제한 사항

```sh
orb start
cd ~/Development/benchmarks/realworld
python3 run.py                                # 전체; 또는 --rebuild
python3 run.py --only argon2 --langs go,rust  # 증분: 대상 시나리오/언어
python3 run.py --ramp-only --langs go,rust    # 다른 시나리오를 재시작하지 않고 Step-load (SLA 100 ms)
python3 run.py --langs go                     # 언어 하나를 전체로 재측정 (cold/idle/sweep/ramp/cache)
```

증분 모드는 `--only`와 `--langs`를 받는다. 운영자는 쉼표로 구분한 목록을 넘기거나 `--only=...`와 `--langs=...`를 사용한다. 벤치는 `(language, scenario)` 기준으로 결과를 `results/raw.json`에 병합한다. 선택되지 않은 행은 이전 실행 값을 유지한다. `--only`에서는 기존 언어가 `cold_start`, `idle`, `sweep`, `cache_stats`, 선택되지 않은 엔드포인트를 유지한다. `--only` 없이 `--langs`를 쓰면 벤치는 언어를 전체로 재측정한다. 벤치는 `summary.md`와 `../index.html`을 자동으로 다시 빌드한다. 불완전한 행은 표에 대시로 표시된다. 컨테이너는 선택한 언어에 대해서만 시작한다.

- 한 대의 장비 (M1 Pro, OrbStack)가 모든 것을 실행한다. Loadgen은 앱과 VM CPU와 네트워크를 공유한다. 일부 시나리오에서는 실행 간 편차가 수십 퍼센트에 달한다. `results/summary.md`와 보고서의 `Run-to-run spread`를 참조하라. 호스트 백그라운드 부하가 흐름을 가끔 E-core에 떨어뜨린다.
- cgroup 제한은 2 vCPU이다. Go, Rust, Kotlin은 각 프로세스 하나에서 두 vCPU를 모두 실행한다. Node, Bun JIT, Python, Deno는 각 워커 또는 프로세스 2개를 실행한다. Elixir는 프로세스 하나를 실행한다. PHP는 FrankenPHP 워커 8개를 실행한다.
- Singleflight는 스택마다 다르다. Go, Rust, Kotlin, Elixir, C#, Java는 프로세스 내에서 singleflight를 실행한다. Node, Bun JIT, Python, Deno는 각 워커 또는 프로세스마다 워커 또는 프로세스 2개를 가로질러 진행 중 맵을 유지한다. PHP는 분산 Redis 잠금 (`SET NX PX 2000` + 폴링)을 사용한다. 워커 모델이 이 차이를 만든다. `cache_db_queries`는 워밍업 1 s와 3 s 측정 3개에 걸친 델타를 측정한다. 그래서 표 합계가 카운터보다 높게 나온다. `pipeline20`도 스택마다 다르다. 일부 드라이버는 파이프라이닝을 지원하지 않는다. 이 시나리오는 각 스택이 파이프라이닝을 어떻게 처리하는지 보인다. `post_anon_mib`는 강제 GC 없이 유휴 2 s 후의 메모리를 기록한다.
- `/qr`: 구현 16개 모두 QR v2-M v19(mask 0 고정)를 생성한다. 1-bit 그레이스케일 PNG를 396×396으로 인코딩한다. 16개 모두 동일한 RS 코드워드 44개 RS(28+16)와 동일한 마스크를 사용한다. 디코딩한 픽셀이 1:1로 일치한다. 픽셀 해시는 `8570d99d1623`이다. 압축은 zlib level 1을 사용하며 Go는 BestSpeed이다. `/password`는 bcrypt cost 10을 실행하므로 hash와 verify가 KDF 2개를 실행한다. `/transfer`는 id 순서로 계정을 잠그고 교착을 피한다. 잔액 합계는 불변으로 유지된다.
- `/argon2`는 Argon2id v19를 실행한다: m=16384 KiB, t=2, p=1, salt 16바이트, 출력 32바이트. Hash와 verify는 KDF 2개를 PHC 문자열 (`$argon2id$v=19$m=16384,t=2,p=1$...`)로 실행한다. Bun은 `Bun.password`가 salt를 설정하지 않으므로 salt 32바이트를 사용한다. Rust는 `argon2` (`hash_password`와 `verify_password`)를 사용한다. Bun은 `Bun.password`를 사용한다. 그 API는 병렬성 옵션을 설정하지 않으므로 코드는 `p=1` PHC 접두사를 검사한다. Python은 `argon2-cffi`를 사용한다. PHP는 `password_hash`와 `password_verify`를 사용한다. Go는 `alexedwards/argon2id`를 사용한다. Kotlin은 Spring Crypto `Argon2PasswordEncoder`를 사용한다. Node는 `argon2` 패키지 (argon2id + PHC)를 사용한다. Deno는 `hash-wasm` argon2id + PHC를 사용한다. Elixir는 `argon2_elixir` (`hash_pwd_salt`와 `verify_pass`, m_cost=14)를 사용한다. C#는 `libargon2` + PHC를 사용한다. Java는 `BouncyCastle` + PHC를 사용한다. C++는 `libargon2` + PHC를 사용한다. 각 언어는 동시 슬롯 8개를 허용한다. Go는 `chan`을 사용한다. Rust는 `tokio::sync::Semaphore`를 사용한다. Kotlin은 코루틴 `Semaphore`를 사용한다. C++는 `counting_semaphore<8>`를 사용한다. Node, Bun JIT, Python은 프로세스당 4개씩 프로세스 2개에 걸쳐 제한한다. PHP는 잠금 파일 8개에 `flock`을 사용한다. Deno는 Web Worker 8개를 사용한다. 피크 메모리는 512 MiB 제한 안에 유지된다. Rust는 `mallopt`를 호출한다. 그렇지 않으면 Glibc가 16 MiB 청크를 유지하고 컨테이너가 OOM으로 죽는다.
