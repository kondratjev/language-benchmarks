# Real-world benchmark: Go vs Rust vs Kotlin vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java

[English](README.md) | **Русский** | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

Маянк Чаубей вдохновил этот Docker стенд. Стенд гоняет прикладные сценарии под лимитами ресурсов. Он измеряет хвосты задержек, память, холодный старт и замедления под нагрузкой. `../micro` содержит CPU и CLI замеры. `bun run ../report/src/main.tsx` собирает `../index.html`. `results/summary.md`, `results/raw.json` и `results/run.log` содержат таблицы и сырые числа.

## Стек: минимальные библиотеки без фреймворков и ORM

| язык | HTTP | БД | Redis / singleflight | QR / bcrypt / Argon2id | fan-out |
|---|---|---|---|---|---|
| Go | `net/http` | `pgx/v5` + `pgxpool` | `go-redis/v9` + `x/sync/singleflight` | свой QR v2-M (mask 0) + 1-bit PNG (`sync.Pool`, `zlib` BestSpeed, CRC32); `x/crypto/bcrypt`; `alexedwards/argon2id` + `x/crypto/argon2` (PHC hash/verify), семафор 8 | goroutines + `net/http` client |
| Rust | `axum` | `deadpool-postgres` (20, `prepare_cached`) | `redis` (ConnectionManager) + per-key tokio mutex | свой QR v2-M (mask 0) + 1-bit PNG (`flate2` fast); `bcrypt` crate (`spawn_blocking`); `argon2` crate (`spawn_blocking`, `Semaphore` 8, `mallopt` чтобы glibc возвращал 16 MiB) | `reqwest` + `tokio::join!` |
| Kotlin 2.5.0 | `Ktor` Netty (один процесс) | `HikariCP` + pgjdbc (20, prepared statements) | `Jedis` (20) + in-process singleflight | свой QR v2-M (mask 0) + 1-bit PNG (`java.util.zip.Deflater` level 1); `jbcrypt` (cost 10); Spring Crypto `Argon2PasswordEncoder` (BouncyCastle под капотом), корутинный лимитер 8; Ktor multipart; Nimbus JOSE JWT; AWS SDK Java v2 S3 | 3 параллельных вызова bench-slow корутинами (async/await) |
| Node | `node:http` + `node:cluster` (2) | `postgres.js` (10/воркер) | `redis` + Map in-flight promises | свой QR v2-M (mask 0) + 1-bit PNG (`deflateSync` level 1); `bcrypt` async; `busboy` upload; пакет `argon2` (argon2id+PHC hash/verify), лимитер 4/процесс | `fetch` + `Promise.all` |
| Bun JIT | `Bun.serve` (2 процесса, `reusePort`) | `Bun.sql` (10/процесс) | `Bun.RedisClient` + Map in-flight promises | свой QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `Bun.password` bcrypt; `Bun.password` argon2id, лимитер 4/процесс | `fetch` + `Promise.all` |
| Bun AOT | `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 (2 процесса AOT-бинарника, `reusePort`, `alpine:3.20` + `libstdc++`) | `Bun.sql` (10/процесс) | `Bun.RedisClient` + Map in-flight promises | тот же TypeScript, что Bun JIT (свой QR/PNG, `Bun.password` bcrypt/Argon2id, лимитер 4/процесс) | `fetch` + `Promise.all` |
| Deno 2 | `Deno.serve` (2 процесса, reusePort, Rust/Hyper) | npm `postgres` (10 соединений) | npm `redis` + Map in-flight promises | свой QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `hash-wasm` (WASM, bcrypt + Argon2id) в 8 Web Workers | `fetch` + `Promise.all` |
| Elixir 1.19 | `Bandit` + `Plug` + `Plug.Parsers` (один BEAM-процесс) | `Postgrex` (20) | `Redix` + GenServer singleflight | свой QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1/CRC32); `bcrypt_elixir`; `argon2_elixir` (m_cost=14 → 16384 KiB, PHC hash/verify) на 8 dirty CPU schedulers (`+SDcpu 8`); `Joken` JWT | `Req`/`Finch` (3 параллельно) |
| Python | `aiohttp.web` (2 процесса, `reuse_port`) | `asyncpg` (пул/процесс) | `redis.asyncio` + dict of `asyncio.Task` | свой QR v2-M (mask 0, GF-таблицы + предрасчёт layout) + 1-bit PNG (`zlib` level 1) в `to_thread`; `bcrypt` в `to_thread`; `argon2-cffi`, `asyncio.Semaphore(4)`/процесс | `ClientSession` + `asyncio.gather` |
| PHP | `FrankenPHP` worker mode (8 воркеров, OPcache+JIT) | `PDO pgsql` + prepared statements | ext-`redis` + распределённый `SET NX PX` lock | свой QR v2-M (mask 0) + 1-bit PNG (`gzcompress` level 1/CRC32); `password_hash` bcrypt; `password_hash` `PASSWORD_ARGON2ID`, `flock`-семафор на 8 слотов | `Guzzle` async (`Utils::settle`) |
| C# / .NET 10 | `ASP.NET Core` Minimal API (Kestrel) | `Npgsql` 10 + `NpgsqlBatch`/auto-prepare (20) | `StackExchange.Redis` (3.6) + `ConcurrentDictionary<string, Lazy<Task>>` singleflight | свой QR v2-M (mask 0) + 1-bit PNG (`ZLibStream` Fastest/CRC32); `BCrypt.Net-Next`; `libargon2` Argon2id + PHC (нативный, P/Invoke), `SemaphoreSlim(8)` | `HttpClient` + `Task.WhenAll` |
| Java 25 | JDK `com.sun.net.httpserver.HttpServer` + virtual threads (`Executors.newVirtualThreadPerTaskExecutor`) | `HikariCP` 7 + `pgjdbc` 42.7 (20), prepared statements + pipelined batch для `pipeline20` (internal `QueryExecutor` API) | `Jedis` 8 + `CompletableFuture` singleflight | свой QR v2-M (mask 0) + 1-bit PNG (`Deflater` BestSpeed/CRC32); `jBCrypt`; `BouncyCastle` Argon2id + PHC, `Semaphore(8)` | `java.net.http.HttpClient` + `CompletableFuture.allOf` |
| C++ | `Drogon` 1.9 (2 I/O loop; async ORM/Redis/HttpClient + блокирующий пул 16 для KDF/upload) | Drogon ORM/`libpq` (20, async; prepared cache) + `libpq` pipeline (20 raw, `PQenterPipelineMode`) | `Drogon RedisClient` (20, async) + in-process singleflight | свой QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1); `libargon2` Argon2id + PHC; `libxcrypt` bcrypt; `libjwt` HS256; Drogon `MultiPartParser` | `drogon::HttpClient` (fan-out 3×75 мс и S3 SigV4) |

Node, Bun JIT, Bun AOT, Python и Deno запускают по 2 процесса. C# запускает один процесс Kestrel. Java запускает один процесс с virtual threads и SerialGC (`-Xmx256m`, `MaxMetaspaceSize=80m`, `ReservedCodeCacheSize=48m`). C++ запускает один процесс Drogon с 2 I/O loop. Его асинхронные клиенты ORM, Redis и HTTP работают рядом с блокирующим пулом для KDF и upload. Отдельный пул на 20 потоков гоняет запросы libpq pipeline и transfer. Deno запускает один процесс `Deno.serve` и 8 hash воркеров. Elixir запускает один процесс BEAM и 8 dirty CPU schedulers для NIF bcrypt и Argon2. Каждый язык использует пул БД на 20 соединений. C++ добавляет 20 raw соединений для libpq pipeline, transfer и media. Стенд держит 8 воркеров: 20 воркеров давали 421 MiB anon на лимите 512 MiB и коллапсировали под нагрузкой; ленивая GraphQL-схема + лимит 32M стабильны.

Bun AOT собирает тот же `server.ts` и те же зависимости, что Bun JIT. Сборка запускает `bun compile --trim --no-compile-function-source --obfuscate` на Bun 1.5.0. `Dockerfile.aot` упаковывает результат в автономный бинарь. Runtime образ это `alpine:3.20` с `libstdc++` и `libgcc`. Стенд запускает два процесса AOT. AOT держит меньше памяти в idle и стартует быстрее. Sweep при c=1000 даёт близкие цифры у обеих сборок. AOT лидирует в `db_write`, `auth`, `upload`, `media_read`, `large_json`, `parse`, `db_join`, `batch_write`, `transfer`, `mixed` и `qr`. JIT лидирует в `db_read`, `media`, `stream`, `cache_read`, `cache_mixed` и `pipeline20`. В `../micro` AOT лидирует почти везде. JIT лидирует на `gzip`, `msgpack`, `ed25519` и `base64`, плюс `html`.

`lib/bench.ex` стартует Bandit, Postgrex (20), Redix и Finch пул на 256 соединений в одном процессе BEAM. `ERL_FLAGS="+S 2:2 +SDcpu 8 +SDio 8"` даёт Elixir 2 обычных планировщика и 8 dirty CPU планировщиков. `bcrypt_elixir` и `argon2_elixir` (m_cost=14, то есть 16384 KiB, PHC hash и verify) работают параллельно на dirty планировщиках. Лимит KDF равен 8 и повторяет лимит семафора в остальных стеках. Fan-out в `/aggregate` использует Req поверх Finch с 3 параллельными запросами. GenServer реализует singleflight. ETS хранит статистику `db_queries`.

Ktor (Netty) обслуживает HTTP в Kotlin. Блокирующие вызовы JDBC и Redis работают на `Dispatchers.IO` с лимитом 64. Fan-out в `/aggregate` отправляет 3 корутины async/await на bench-slow. `pipeline20` запускает async корутины поверх HikariCP с prepared statements. Jedis обслуживает Redis. AWS SDK Java v2 обслуживает S3. Ktor multipart разбирает upload. Nimbus JOSE обслуживает JWT.

Каждый стек проверяет HS256 JWT штатной библиотекой. Go использует `golang-jwt/jwt/v5`. Rust использует `jsonwebtoken`. Kotlin и Java используют Nimbus JOSE+JWT. Node, Bun JIT, Bun AOT и Deno используют `jose`. Elixir использует `Joken`. Python использует `PyJWT`. PHP использует `firebase/php-jwt`. C# использует `Microsoft.IdentityModel.JsonWebTokens`. Каждый стек использует секрет на 34 байта. Разбор `/upload` отличается по стекам. Rust использует `axum::Multipart`. Kotlin использует `Ktor multipart`. Bun JIT, Bun AOT и Deno вызывают `req.formData()`. Elixir использует `Plug.Parsers`. Java использует Apache Mime4j. Go использует `http.Request.MultipartReader`. Node использует `busboy`. Python использует `aiohttp.multipart()`. C# привязывает форму через `IFormFile`. PHP читает `$_FILES`.

Deno создаёт свои восемь Web Workers (`hash_worker.ts`, WASM `hash-wasm`, bcrypt и Argon2id) при первом вызове `/password` или `/argon2`. Idle таймер вызывает `gc()` между сценариями и освобождает простаивающие воркеры. Deno работает с `--v8-flags=--expose-gc`. Освобождение укладывает следующий всплеск KDF в 512 MiB. Остальные сценарии работают без воркеров.

Образ Python задаёт `MALLOC_ARENA_MAX=2`. Иначе glibc держит маленькие арены под каждый поток пула. `ThreadPoolExecutor` запускает здесь до 14 потоков на процесс. После `/password` Argon2id выталкивает память за лимит 512 MiB.

При старте стенда `loadgen -mkbucket` создаёт бакет. Он кладёт в бакет `media-fixture.bin` (256 КБ, байты `(i*31+7)&0xff`). `GET /media/read` читает этот объект. MinIO RELEASE.2025-09-07 работает в `bench-s3` из `elestio/minio:latest`. Он получает 1 vCPU и 256 MiB. Docker Hub официальный образ `minio/minio` не предлагает. `dl.min.io` отдаёт 410. При старте `loadgen -mkbucket` создаёт бакет `bench` подписанным `PUT /bench`. Учётные данные SigV4 это `minioadmin/minioadmin` в регионе `us-east-1`. Для `POST /media` 12 реализаций используют штатный S3 клиент. Bun JIT и Bun AOT используют встроенный `Bun.S3Client`. Go использует `aws-sdk-go-v2/service/s3`. Rust использует `rust-s3`. Kotlin и Java используют AWS SDK Java v2 `software.amazon.awssdk:s3`. Node и Deno используют `@aws-sdk/client-s3`. Elixir использует `ExAws.S3`. Python использует `boto3`. PHP использует `aws/aws-sdk-php`. C# использует `AWSSDK.S3`. C++ вызывает `drogon::HttpClient` и подписывает SigV4 вручную. C++ AWS SDK не использует. Клиент читает сырое тело на 256 КБ. Он отправляет `PUT media-<pid>-<n>.bin` в path style на MinIO. После успеха он вставляет `(object_key, bytes)` в таблицу `media` PostgreSQL.

## Как читать код

Каждая реализация лежит в `realworld/apps/<язык>/`. Она повторяет один порядок доменов:

1. Точка входа: `main.go` / `main.rs` / `Main.kt` / `server.js|ts` / `router.ex` / `server.py` / `index.php` / `Program.cs` / `Main.java`. Точка входа настраивает окружение. Она открывает пулы PostgreSQL, Redis и S3. Она перечисляет маршруты и запускает сервер. Список маршрутов показывает все 38 сценария.
2. `http`: код даёт единые JSON и raw ответы. Он разбирает тела запросов. Примеры: `http.go`, `web_util.py`, `Http.cs`.
3. `db`: код обрабатывает ссылки, `/queries`, `/transfer`, `/top-links` и `/batch-write`.
4. `cache`: код обрабатывает Redis и singleflight или распределённый lock. Он обслуживает `/cache/{code}` и `/cache/stats`.
5. `auth`: код обрабатывает HS256 JWT через `/auth/token` и `/auth`.
6. `media`: код обрабатывает multipart `/upload`, S3 `/media`, `/media/read` и `/stream`.
7. `compute`: код обрабатывает `/parse`, `/large-json` и fan-out `/aggregate`.
8. `qr`: код генерирует QR v2-M (mask 0) и 1-bit PNG на 396×396. Go также держит пул буферов и использует zlib.
9. `kdf`: код запускает bcrypt на `/password` и Argon2id на `/argon2`. Семафор ограничивает работу KDF до 8 слотов.

Java хранит все классы в `src/main/java/` (`Main`, `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr`, `Kdf`). C# разделяет код между `Program` и файлами `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr` и `Kdf`. Java Pipeline20 отправляет pipelined батчи pgjdbc через `QueryExecutor` и `CollectingBatchHandler` в `org.postgresql.jdbc`. Bun AOT переиспользует файл `server.ts` от Bun JIT. Elixir `Bench.Router` только регистрирует маршруты. Он делегирует работу в `Bench.Db`, `Bench.Cache`, `Bench.Auth`, `Bench.Media`, `Bench.Compute`, `Bench.Qr` и `Bench.Kdf`.

## Сценарии

- `GET /health`, `GET /links/code-0001`, `POST /links`, `GET /top-links` (JOIN `links` и `link_stats`, 100 строк с сортировкой по clicks), `POST /batch-write` (`{"count":20}` → 20 строк в `batch_items` одним parameterized multi-row INSERT на 40 параметров), `GET /auth/token` (HS256 sign: `sub`, `exp`, текущий `iat`) → `GET /auth` (HS256 verify с `Bearer`; loadgen-сценарий `auth` делает оба вызова за один flow), `POST /upload`, `POST /media` (256 КБ → S3 PUT через штатный SDK + `INSERT INTO media`), `GET /media/read` (готовый объект `media-fixture.bin` 256 КБ из MinIO через S3-клиент; размер ответа проверяется), `GET /stream` (1 МиБ), `POST /parse` (checksum 999000), `GET /large-json` (JSON из 2000 объектов `{id, name, email, active, score}`, ответ ~175 КБ, проверяется минимум 120 000 байт), `GET /aggregate` (3×75 мс), `GET /cache/code-0001` (Redis TTL 100 мс + singleflight; `GET /cache/stats`) и `GET /cache/code-0001..code-20000` (cache_mixed: loadgen идёт по 20 000 кодам `code-%04d`; каждый второй запрос идёт на горячий `code-0001` с попаданиями, остальные идут по холодным ключам с промахами, TTL 100 мс; в `links` засеяно 20 000 строк), `GET /qr` (QR v2-M → PNG 396×396, без libqrencode), `POST /password` (bcrypt cost 10, hash+verify), `POST /argon2` (Argon2id v19 m=16384 KiB, t=2, p=1, соль 16, хеш 32, hash+verify с PHC-строкой и общим семафором на 8 KDF; у Bun `Bun.password` фиксированные соль 32 байта и p=1, потому что опций соли и parallelism в API нет, поэтому код проверяет префикс `p=1`; loadgen использует 64 клиента с замером 5 с), `GET /queries?count=20` (pipeline20: 20 SELECT `code-0001..0020`, ответ `{"count":20,"sum":531}`), `POST /transfer` (`{"from":1..10,"to":1..10,"amount":1}`: конкурентные транзакции на 10 горячих счетах).
- `POST /transfer`: `BEGIN → SELECT balance … FOR UPDATE` (блокировки в порядке возрастания id, без дедлоков) `→ UPDATE -amount/+amount → COMMIT`; `accounts` (10 строк, старт 1e9), сумма балансов инвариантна; loadgen `-tx` сам генерирует пары счетов локальным PCG.
- `mixed` (c=64): 70% DB read, 15% cache read, 10% write, 5% QR. Каждая горутина запускает локальный PCG `math/rand/v2`. В микс попадают только p50, p95 и p99 для DB read.
- Метрики: loadgen использует c=64 с warmup 1 c и замером 3 c. Он берёт медиану из 3 прогонов. Argon2 использует warmup 2 c и замер 5 c. `results/summary.md` и отчёт публикуют разброс между прогонами под `Run-to-run spread`. Разброс на отдельных сценариях достигает десятков процентов. Операторы переопределяют тайминги через `RW_RUNS`, `RW_DURATION`, `RW_WARMUP` и `RW_RAMP_DUR`. Стенд сэмплирует `anon` из cgroup каждые 150 мс. CPU приложения берётся из `cpu.stat` (`usage_usec`, `throttled_usec`). Он выводит `cpu_ms_per_req`, `cpu_util_pct` от 2 vCPU и `cpu_rps_per_sec`. Стенд также записывает cold start. Sweep идёт на c=100, 500 и 1000 с warmup 1 c и замером 3 c. Step-load (`--ramp-only` или полный прогон) отправляет открытые запросы `GET /links/code-0001`. Ступени растут `1k,2k,4k,8k,12k…120k` RPS с шагом 2 с (`loadgen -ramp -ramp-steps ... -ramp-dur 2s -sla 100ms`). Loadgen использует 512 воркеров и клиентский таймаут 250 мс. Каждая ступень записывает `rps`, `p50/p95/p99`, `errors`, `sla_misses` (>100 мс) и `availability_pct`. Max Clean RPS отмечает последнюю ступень с 0 ошибок и p99 < 50 мс. Breaking Point отмечает первую ступень с ошибками выше 1% или ответами медленнее SLA 100 мс. Для upload, media, parse, cache_read, cache_mixed, qr, mixed и argon2 `post_anon_mib` записывает память после 2 с простоя. Лимиты инфраструктуры: app 2 vCPU / 512 MiB, PostgreSQL 17, Redis 7 и S3 1 vCPU / 256 MiB. Стенд также запускает `bench-tools` и `bench-slow`.

## Итоги

Таблицы всех 16 реализаций лежат в [`results/summary.md`](results/summary.md) и [`../index.html`](../index.html). Таблицы содержат RPS, p50/p95/p99, память, CPU, sweep, step-load и cache stats. Срезы ниже взяты из `results/raw.json`. Они покрывают 16 реализаций по 38 сценариям. Таблицы ниже показывают ошибки установления стриминга у php и kotlin на ws и grpc. Они также показывают таймауты argon2 у deno.

### Throughput, RPS (медиана)

| scenario | go | rust | kotlin | node | bun | bun-aot | deno | elixir | python | php | csharp | java | cpp |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:---:|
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

### Argon2id (m=16384 KiB, t=2, p=1, PHC hash+verify, семафор 8, c=64)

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

Восемь слотов и пропускная способность памяти ограничивают throughput Argon2. Таблица выше перечисляет RPS, p50, p99, пиковую память и память после нагрузки. Ни один прогон не превысил лимит 512 MiB.

### Mixed workload: деградация DB read p99

| lang | total RPS | db_read p99 изолированно | mixed read p99 | деградация | mixed read p50/p95 | mixed QR p99 |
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

### Transfer FOR UPDATE (10 горячих счетов)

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

## Наблюдения

- В `mixed` лидируют Rust, Bun AOT, Bun JIT и Go. Дальше идёт C++. Деградация делит mixed read p99 на изолированный db_read p99. Значения ниже 1× означают более ровный mixed прогон. Такой профиль дают JIT, разогрев и шум. Значения выше 1× указывают на насыщение event loop или CPU.
- `transfer` сохраняет каждую сумму балансов без изменений. Блокировки строк PostgreSQL на 10 горячих строках сериализуют работу. Таблицу transfer возглавляет Java. Замыкает её Ruby. Полный порядок даёт таблица transfer выше.
- `pipeline20` ставит Go первым. Замыкает таблицу Python. Таблица pipeline выше перечисляет все результаты.
- Кэш читает Redis через singleflight в `cache_read`. `cache_mixed` смешивает один горячий ключ с множеством холодных ключей. Rust лидирует в `cache_read`. Rust лидирует в `cache_mixed`. Ruby отстаёт в обоих кеш сценариях. PHP пропускает промахи кэша через распределённый Redis lock между 8 воркерами. Сетевой round trip замедляет этот путь. Остальные стеки разрешают промахи в процессе. Таблицы выше перечисляют throughput кэша и значения p99.
- Step-load поднимает открытый трафик ступенями. Rust даёт самый высокий Max Clean RPS. Ruby даёт самый низкий. Breaking Point отмечает первый шаг с ошибками выше 1% или ответами медленнее SLA 100 мс. Значения step-load лежат в `results/summary.md` и `../index.html`.
- Запись media гоняет S3 PUT в MinIO плюс insert в PostgreSQL. Bun JIT лидирует в таблице media. PHP отстаёт. MinIO ограничивает сценарий на уровне 1 vCPU и 256 MiB. SDK клиенты добавляют накладные расходы CPU поверх работы MinIO. Диапазоны и значения по стекам лежат в строках media в `results/summary.md` и `../index.html`.
- JWT auth подписывает и проверяет HS256 за 2 HTTP вызова. Rust лидирует в таблице auth. Ruby отстаёт. Таблицы выше перечисляют flows в секунду, p99 и пиковую память.
- `db_join` соединяет `links` и `link_stats` по 100 строкам. Python лидирует в таблице join. Swift отстаёт.
- `batch_write` пишет 20 строк одним multi-row INSERT на 40 параметров. Java лидирует в таблице batch. PHP отстаёт.
- `media_read` читает засеянный объект из MinIO через S3 клиент каждого стека. Bun AOT лидирует в таблице. PHP отстаёт.
- `large_json` сериализует 2000 объектов. C++ лидирует в таблице. Elixir отстаёт. Сериализация определяет этот сценарий.
- Генерацию QR каждый стек делает сам. Каждый стек строит QR v2-M с mask 0 и 1-bit PNG. Декодированные пиксели совпадают между стеками. Хеш пикселей в разделе ограничений идентифицирует общее изображение. Dart лидирует в таблице qr. PHP отстаёт. Python предрассчитывает GF таблицы и layout. Go держит пул буферов и сжимает zlib BestSpeed.
- Ошибки всплывают в `upload`, `large_json`, `parse`, `password`, `argon2`, `hash`, `sse`, `ws`, `grpc`, `grpc_unary`, `csv_import`, `csv_export`, `grpc_client_stream`, `ws_broadcast` при установлении стриминга. Таблицы и `../index.html` перечисляют ошибки и пиковую память по сценариям. Ни один прогон не пересёк лимит 512 MiB.

## Запуск и ограничения

```sh
orb start
cd ~/Development/benchmarks/realworld
python3 run.py                                # всё; или --rebuild
python3 run.py --only argon2 --langs go,rust  # инкрементально: точечные сценарии/языки
python3 run.py --ramp-only --langs go,rust    # Step-load (SLA 100 мс) без перезапуска остальных сценариев
python3 run.py --langs go                     # перемерить один язык целиком (cold/idle/sweep/ramp/cache)
```

Инкрементальный режим принимает `--only` и `--langs`. Операторы передают списки через запятую или используют `--only=...` и `--langs=...`. Стенд сливает результаты по `(язык, сценарий)` в `results/raw.json`. Невыбранные строки сохраняют значения прошлого прогона. С `--only` существующий язык сохраняет `cold_start`, `idle`, `sweep`, `cache_stats` и невыбранные endpoints. С `--langs` без `--only` стенд перемеряет язык целиком. Стенд пересобирает `summary.md` и `../index.html` автоматически. Неполные строки показывают дефис в таблицах. Контейнеры стартуют только для выбранных языков.

- Одна машина (M1 Pro, OrbStack) запускает всё. Loadgen делит CPU VM и сеть с приложением. Разброс между прогонами на части сценариев достигает десятков процентов. См. `Run-to-run spread` в `results/summary.md` и отчёте. Фоновая нагрузка хоста иногда роняет поток на E-core.
- Лимит cgroup это 2 vCPU. Go, Rust и Kotlin каждый гоняет оба vCPU в одном процессе. Node, Bun JIT, Python и Deno каждый запускает 2 воркера или процесса. Elixir запускает один процесс. PHP запускает 8 воркеров FrankenPHP.
- Singleflight отличается по стекам. Go, Rust, Kotlin, Elixir, C# и Java запускают singleflight в процессе. Node, Bun JIT, Python и Deno каждый держат inflight map на воркер или процесс через 2 воркера или процесса. PHP использует распределённый Redis lock (`SET NX PX 2000` плюс polling). Воркерная модель вызывает эту разницу. `cache_db_queries` меряет дельту через warmup 1 с и 3 замера по 3 с. Суммы в таблице поэтому выходят выше счётчика. `pipeline20` тоже отличается по стекам. Части драйверов pipelining не хватает. Сценарий показывает, как каждый стек обрабатывает pipelining. `post_anon_mib` записывает память после 2 с простоя без принудительного GC.
- `/qr`: все 16 реализаций генерируют QR v2-M v19 с фиксированным mask 0. Они кодируют 1-bit grayscale PNG на 396×396. Все 16 используют одни и те же 44 кодовых слова RS(28+16) и те же маски. Декодированные пиксели совпадают 1:1. Хеш пикселей это `8570d99d1623`. Сжатие использует zlib level 1, у Go это BestSpeed. `/password` запускает bcrypt cost 10, поэтому hash плюс verify запускают 2 KDF. `/transfer` блокирует счета в порядке id и избегает дедлоков. Сумма балансов остаётся инвариантной.
- `/argon2` запускает Argon2id v19 с m=16384 KiB, t=2, p=1, солью 16 байт и выходом 32 байта. Hash плюс verify запускают 2 KDF с PHC строкой (`$argon2id$v=19$m=16384,t=2,p=1$...`). Bun использует соль 32 байта, потому что `Bun.password` соль не задаёт. Rust использует `argon2` (`hash_password` и `verify_password`). Bun использует `Bun.password`. Его API опцию parallelism не задаёт, поэтому код проверяет PHC префикс `p=1`. Python использует `argon2-cffi`. PHP использует `password_hash` и `password_verify`. Go использует `alexedwards/argon2id`. Kotlin использует Spring Crypto `Argon2PasswordEncoder`. Node использует пакет `argon2` (argon2id плюс PHC). Deno использует `hash-wasm` argon2id плюс PHC. Elixir использует `argon2_elixir` (`hash_pwd_salt` и `verify_pass`, m_cost=14). C# использует `libargon2` плюс PHC. Java использует `BouncyCastle` плюс PHC. C++ использует `libargon2` плюс PHC. Каждый язык разрешает 8 одновременных слотов. Go использует `chan`. Rust использует `tokio::sync::Semaphore`. Kotlin использует корутинный `Semaphore`. C++ использует `counting_semaphore<8>`. Node, Bun JIT и Python ограничивают 4 на процесс через 2 процесса. PHP использует `flock` на 8 лок файлах. Deno использует 8 Web Workers. Пиковая память остаётся в пределах лимита 512 MiB. Rust вызывает `mallopt`. Иначе glibc держит чанки по 16 MiB, и контейнер умирает от OOM.
