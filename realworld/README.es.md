# Real-world benchmark: Go vs Rust vs Kotlin vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | **Español** | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

Mayank Chaubey inspiró este banco Docker. Ejecuta escenarios de aplicación con límites de recursos. Registra colas de latencia, uso de memoria, arranque en frío y ralentizaciones bajo concurrencia. `../micro` contiene las mediciones de CPU y CLI. `bun run ../report/src/main.tsx` construye `../index.html`. `results/summary.md`, `results/raw.json` y `results/run.log` contienen tablas y números sin procesar.

## Pila: bibliotecas mínimas, sin frameworks ni ORM

| lenguaje | HTTP | DB | Redis / singleflight | QR / bcrypt / Argon2id | fan-out |
|---|---|---|---|---|---|
| Go | `net/http` | `pgx/v5` + `pgxpool` | `go-redis/v9` + `x/sync/singleflight` | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`sync.Pool`, `zlib` BestSpeed, CRC32); `x/crypto/bcrypt`; `alexedwards/argon2id` + `x/crypto/argon2` (PHC hash/verify), semáforo 8 | goroutines + cliente `net/http` |
| Rust | `axum` | `deadpool-postgres` (20, `prepare_cached`) | `redis` (ConnectionManager) + mutex tokio por clave | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`flate2` fast); crate `bcrypt` (`spawn_blocking`); crate `argon2` (`spawn_blocking`, `Semaphore` 8, `mallopt` para que glibc devuelva 16 MiB) | `reqwest` + `tokio::join!` |
| Kotlin 2.5.0 | `Ktor` Netty (un solo proceso) | `HikariCP` + pgjdbc (20, sentencias preparadas) | `Jedis` (20) + singleflight en el proceso | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`java.util.zip.Deflater` nivel 1); `jbcrypt` (cost 10); Spring Crypto `Argon2PasswordEncoder` (BouncyCastle por debajo), limitador de corutinas 8; Ktor multipart; Nimbus JOSE JWT; AWS SDK Java v2 S3 | 3 llamadas en paralelo a bench-slow mediante corutinas (async/await) |
| Node | `node:http` + `node:cluster` (2) | `postgres.js` (10/worker) | `redis` + Map de promesas in-flight | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`deflateSync` nivel 1); `bcrypt` async; subida `busboy`; paquete `argon2` (argon2id+PHC hash/verify), limitador 4/proceso | `fetch` + `Promise.all` |
| Bun JIT | `Bun.serve` (2 procesos, `reusePort`) | `Bun.sql` (10/proceso) | `Bun.RedisClient` + Map de promesas in-flight | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`node:zlib` `deflateSync` nivel 1); `Bun.password` bcrypt; `Bun.password` argon2id, limitador 4/proceso | `fetch` + `Promise.all` |
| Bun AOT | `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 (2 procesos del binario AOT, `reusePort`, `alpine:3.20` + `libstdc++`) | `Bun.sql` (10/proceso) | `Bun.RedisClient` + Map de promesas in-flight | el mismo TypeScript que Bun JIT (QR/PNG escrito a mano, `Bun.password` bcrypt/Argon2id, limitador 4/proceso) | `fetch` + `Promise.all` |
| Deno 2 | `Deno.serve` (2 procesos, reusePort, Rust/Hyper) | npm `postgres` (10 conexiones) | npm `redis` + Map de promesas in-flight | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`node:zlib` `deflateSync` nivel 1); `hash-wasm` (WASM, bcrypt + Argon2id) en 8 Web Workers | `fetch` + `Promise.all` |
| Elixir 1.19 | `Bandit` + `Plug` + `Plug.Parsers` (un solo proceso BEAM) | `Postgrex` (20) | `Redix` + singleflight con GenServer | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`zlib` nivel 1/CRC32); `bcrypt_elixir`; `argon2_elixir` (m_cost=14 → 16384 KiB, PHC hash/verify) en 8 planificadores de CPU sucios (`+SDcpu 8`); `Joken` JWT | `Req`/`Finch` (3 en paralelo) |
| Python | `aiohttp.web` (2 procesos, `reuse_port`) | `asyncpg` (pool/proceso) | `redis.asyncio` + dict de `asyncio.Task` | QR v2-M (mask 0, tablas GF + layout precalculado) + PNG de 1-bit escrito a mano (`zlib` nivel 1) en `to_thread`; `bcrypt` en `to_thread`; `argon2-cffi`, `asyncio.Semaphore(4)`/proceso | `ClientSession` + `asyncio.gather` |
| PHP | `FrankenPHP` en modo worker (8 workers, OPcache+JIT) | `PDO pgsql` + sentencias preparadas | ext-`redis` + bloqueo distribuido `SET NX PX` | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`gzcompress` nivel 1/CRC32); `password_hash` bcrypt; `password_hash` `PASSWORD_ARGON2ID`, semáforo `flock` en 8 ranuras | `Guzzle` async (`Utils::settle`) |
| C# / .NET 10 | `ASP.NET Core` Minimal API (Kestrel) | `Npgsql` 10 + `NpgsqlBatch`/auto-prepare (20) | `StackExchange.Redis` (3.6) + singleflight con `ConcurrentDictionary<string, Lazy<Task>>` | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`ZLibStream` Fastest/CRC32); `BCrypt.Net-Next`; `libargon2` Argon2id + PHC (nativo, P/Invoke), `SemaphoreSlim(8)` | `HttpClient` + `Task.WhenAll` |
| Java 25 | JDK `com.sun.net.httpserver.HttpServer` + hilos virtuales (`Executors.newVirtualThreadPerTaskExecutor`) | `HikariCP` 7 + `pgjdbc` 42.7 (20), sentencias preparadas + batch con pipeline para `pipeline20` (API interna `QueryExecutor`) | `Jedis` 8 + singleflight con `CompletableFuture` | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`Deflater` BestSpeed/CRC32); `jBCrypt`; `BouncyCastle` Argon2id + PHC, `Semaphore(8)` | `java.net.http.HttpClient` + `CompletableFuture.allOf` |
| C++ | `Drogon` 1.9 (2 bucles de I/O; ORM/Redis/HttpClient async + pool bloqueante de 16 para KDF/upload) | Drogon ORM/`libpq` (20, async; caché preparada) + pipeline `libpq` (20 raw, `PQenterPipelineMode`) | `Drogon RedisClient` (20, async) + singleflight en el proceso | QR v2-M (mask 0) + PNG de 1-bit escrito a mano (`zlib` nivel 1); `libargon2` Argon2id + PHC; `libxcrypt` bcrypt; `libjwt` HS256; `MultiPartParser` de Drogon | `drogon::HttpClient` (fan-out 3×75 ms y S3 SigV4) |

Node, Bun JIT, Bun AOT, Python y Deno ejecutan cada uno 2 procesos. C# ejecuta un proceso Kestrel. Java ejecuta un proceso con hilos virtuales y SerialGC (`-Xmx256m`, `MaxMetaspaceSize=80m`, `ReservedCodeCacheSize=48m`). C++ ejecuta un proceso Drogon con 2 bucles de I/O. Sus clientes async de ORM, Redis y HTTP se ejecutan junto a un pool bloqueante para el trabajo de KDF y upload. Un pool separado de 20 hilos ejecuta las consultas de pipeline de libpq y transfer. Deno ejecuta un proceso `Deno.serve` y 8 workers de hash. Elixir ejecuta un proceso BEAM y 8 planificadores de CPU sucios para los NIF de bcrypt y Argon2. Cada lenguaje usa un pool de DB de 20 conexiones. C++ añade 20 conexiones raw para el pipeline de libpq, transfer y el trabajo de media. El banco mantiene 8 workers: 20 workers quedaban en reposo a 421 MiB anon bajo el límite de 512 MiB y colapsaban bajo carga; el esquema GraphQL perezoso + el límite de memoria de 32M se mantienen estables.

Bun AOT compila el mismo `server.ts` y las mismas dependencias que Bun JIT. La compilación ejecuta `bun compile --trim --no-compile-function-source --obfuscate` con Bun 1.5.0. `Dockerfile.aot` empaqueta la salida como un binario independiente. La imagen de ejecución es `alpine:3.20` con `libstdc++` y `libgcc`. El bench ejecuta dos procesos AOT. AOT usa menos memoria en reposo y arranca más rápido. El barrido en c=1000 deja resultados cercanos para ambas compilaciones. AOT lidera en `db_write`, `auth`, `upload`, `media_read`, `large_json`, `parse`, `db_join`, `batch_write`, `transfer`, `mixed` y `qr`. JIT lidera en `db_read`, `media`, `stream`, `cache_read`, `cache_mixed` y `pipeline20`. En `../micro`, AOT lidera casi en todas partes. JIT lidera en `gzip`, `msgpack`, `ed25519` y `base64`, además de `html`.

`lib/bench.ex` arranca Bandit, Postgrex (20), Redix y un pool Finch con 256 conexiones en un proceso BEAM. `ERL_FLAGS="+S 2:2 +SDcpu 8 +SDio 8"` da a Elixir 2 planificadores regulares y 8 planificadores de CPU sucios. `bcrypt_elixir` y `argon2_elixir` (m_cost=14, es decir, 16384 KiB, PHC hash y verify) se ejecutan en paralelo en los planificadores sucios. El límite de KDF es 8, igual que el límite de semáforo en las demás pilas. El fan-out de `/aggregate` usa Req sobre Finch con 3 solicitudes en paralelo. Un GenServer implementa el singleflight. ETS almacena las estadísticas `db_queries`.

Ktor (Netty) sirve HTTP en Kotlin. Las llamadas bloqueantes a JDBC y Redis se ejecutan en `Dispatchers.IO` con un límite de 64. El fan-out de `/aggregate` envía 3 corutinas async/await a bench-slow. `pipeline20` ejecuta corutinas async sobre HikariCP con sentencias preparadas. Jedis gestiona Redis. AWS SDK Java v2 gestiona S3. Ktor multipart analiza las subidas. Nimbus JOSE gestiona JWT.

Cada pila verifica JWT HS256 con una biblioteca estándar. Go usa `golang-jwt/jwt/v5`. Rust usa `jsonwebtoken`. Kotlin y Java usan Nimbus JOSE+JWT. Node, Bun JIT, Bun AOT y Deno usan `jose`. Elixir usa `Joken`. Python usa `PyJWT`. PHP usa `firebase/php-jwt`. C# usa `Microsoft.IdentityModel.JsonWebTokens`. Cada pila usa un secreto de 34 bytes. El análisis de `/upload` difiere por pila. Rust usa `axum::Multipart`. Kotlin usa `Ktor multipart`. Bun JIT, Bun AOT y Deno llaman a `req.formData()`. Elixir usa `Plug.Parsers`. Java usa Apache Mime4j. Go usa `http.Request.MultipartReader`. Node usa `busboy`. Python usa `aiohttp.multipart()`. C# vincula el formulario con `IFormFile`. PHP lee `$_FILES`.

Deno crea sus ocho Web Workers (`hash_worker.ts`, WASM `hash-wasm`, bcrypt y Argon2id) en la primera llamada `/password` o `/argon2`. Un temporizador de reposo llama a `gc()` entre escenarios y libera los workers en reposo. Deno se ejecuta con `--v8-flags=--expose-gc`. La liberación mantiene la siguiente ráfaga KDF dentro de 512 MiB. Los demás escenarios se ejecutan sin los workers.

La imagen de Python define `MALLOC_ARENA_MAX=2`. En caso contrario, glibc mantiene arenas pequeñas para cada hilo del pool. `ThreadPoolExecutor` ejecuta aquí hasta 14 hilos por proceso. Tras `/password`, Argon2id empuja entonces la memoria por encima del límite de 512 MiB.

Al arrancar el banco, `loadgen -mkbucket` crea el bucket. Pone `media-fixture.bin` (256 KiB, bytes `(i*31+7)&0xff`) en el bucket. `GET /media/read` lee ese objeto. MinIO RELEASE.2025-09-07 se ejecuta en `bench-s3` desde `elestio/minio:latest`. Recibe 1 vCPU y 256 MiB. Docker Hub no ofrece la imagen oficial `minio/minio`. `dl.min.io` devuelve 410. Al arrancar, `loadgen -mkbucket` crea el bucket `bench` con un `PUT /bench` firmado. Las credenciales SigV4 son `minioadmin/minioadmin` en la región `us-east-1`. Para `POST /media`, 12 implementaciones usan un cliente S3 estándar. Bun JIT y Bun AOT usan el `Bun.S3Client` integrado. Go usa `aws-sdk-go-v2/service/s3`. Rust usa `rust-s3`. Kotlin y Java usan AWS SDK Java v2 `software.amazon.awssdk:s3`. Node y Deno usan `@aws-sdk/client-s3`. Elixir usa `ExAws.S3`. Python usa `boto3`. PHP usa `aws/aws-sdk-php`. C# usa `AWSSDK.S3`. C++ llama a `drogon::HttpClient` y firma SigV4 a mano. C++ no usa ningún SDK de AWS. El cliente lee el cuerpo raw de 256 KiB. Envía `PUT media-<pid>-<n>.bin` en estilo path a MinIO. Si tiene éxito, inserta `(object_key, bytes)` en la tabla `media` de PostgreSQL.

## Cómo leer el código

Cada implementación vive en `realworld/apps/<language>/`. Repite un mismo orden de dominios:

1. Punto de entrada: `main.go` / `main.rs` / `Main.kt` / `server.js|ts` / `router.ex` / `server.py` / `index.php` / `Program.cs` / `Main.java`. El punto de entrada configura el entorno. Abre pools de PostgreSQL, Redis y S3. Enumera las rutas y arranca el servidor. La lista de rutas mapea los 38 escenarios.
2. `http`: el código aporta respuestas JSON unificadas y raw. Analiza los cuerpos de solicitud. Ejemplos: `http.go`, `web_util.py`, `Http.cs`.
3. `db`: el código gestiona links, `/queries`, `/transfer`, `/top-links` y `/batch-write`.
4. `cache`: el código gestiona Redis y el singleflight o el bloqueo distribuido. Sirve `/cache/{code}` y `/cache/stats`.
5. `auth`: el código gestiona JWT HS256 mediante `/auth/token` y `/auth`.
6. `media`: el código gestiona multipart `/upload`, S3 `/media`, `/media/read` y `/stream`.
7. `compute`: el código gestiona `/parse`, `/large-json` y el fan-out `/aggregate`.
8. `qr`: el código genera QR v2-M (mask 0) y un PNG de 1-bit a 396×396. Go también agrupa buffers y usa zlib.
9. `kdf`: el código ejecuta bcrypt en `/password` y Argon2id en `/argon2`. Un semáforo limita el trabajo KDF a 8 ranuras.

Java mantiene todas las clases en `src/main/java/` (`Main`, `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr`, `Kdf`). C# divide el código entre `Program` y los archivos `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr` y `Kdf`. Pipeline20 en Java envía batches pgjdbc con pipeline mediante `QueryExecutor` y `CollectingBatchHandler` en `org.postgresql.jdbc`. Bun AOT reutiliza el archivo `server.ts` de Bun JIT. `Bench.Router` de Elixir solo registra rutas. Delega el trabajo a `Bench.Db`, `Bench.Cache`, `Bench.Auth`, `Bench.Media`, `Bench.Compute`, `Bench.Qr` y `Bench.Kdf`.

## Escenarios

- `GET /health`, `GET /links/code-0001`, `POST /links`, `GET /top-links` (JOIN de `links` y `link_stats`, 100 filas ordenadas por clics), `POST /batch-write` (`{"count":20}` → 20 filas en `batch_items` en un INSERT multi-row parametrizado con 40 parámetros), `GET /auth/token` (sign HS256: `sub`, `exp`, `iat` actual) → `GET /auth` (verify HS256 con `Bearer`; el escenario `auth` de loadgen hace ambas llamadas en un flujo), `POST /upload`, `POST /media` (256 KiB → S3 PUT mediante el SDK estándar + `INSERT INTO media`), `GET /media/read` (objeto preconstruido `media-fixture.bin` de 256 KiB desde MinIO mediante el cliente S3; se comprueba el tamaño de la respuesta), `GET /stream` (1 MiB), `POST /parse` (suma de verificación 999000), `GET /large-json` (JSON de 2000 objetos `{id, name, email, active, score}`, respuesta ~175 KiB, mínimo comprobado de 120 000 bytes), `GET /aggregate` (3×75 ms), `GET /cache/code-0001` (Redis TTL 100 ms + singleflight; `GET /cache/stats`) y `GET /cache/code-0001..code-20000` (cache_mixed: loadgen recorre 20 000 códigos `code-%04d`; cada segunda solicitud es la caliente `code-0001` con aciertos, el resto son claves frías con fallos, TTL 100 ms; 20 000 filas sembradas en `links`), `GET /qr` (QR v2-M → PNG 396×396, sin libqrencode), `POST /password` (bcrypt cost 10, hash+verify), `POST /argon2` (Argon2id v19 m=16384 KiB, t=2, p=1, salt 16, hash 32, hash+verify con una cadena PHC y un semáforo compartido en 8 KDF; en Bun, `Bun.password` tiene una salt fija de 32 bytes y p=1, porque la API no ofrece opciones de salt ni de paralelismo, así que el código comprueba el prefijo `p=1`; loadgen ejecuta 64 clientes para una medición de 5 s), `GET /queries?count=20` (pipeline20: 20 SELECT `code-0001..0020`, respuesta `{"count":20,"sum":531}`), `POST /transfer` (`{"from":1..10,"to":1..10,"amount":1}`: transacciones concurrentes sobre 10 cuentas calientes).
- `POST /transfer`: `BEGIN → SELECT balance … FOR UPDATE` (bloqueos en orden creciente de id, sin deadlocks) `→ UPDATE -amount/+amount → COMMIT`; `accounts` (10 filas, inicio 1e9), la suma de saldos es invariante; loadgen `-tx` genera por sí mismo los pares de cuentas con un PCG local.
- `mixed` (c=64): 70% lectura de DB, 15% lectura de caché, 10% escritura, 5% QR. Cada goroutine ejecuta un PCG local `math/rand/v2`. La mezcla informa p50, p95 y p99 solo para la lectura de DB.
- Métricas: loadgen usa c=64 con warmup de 1 s y medición de 3 s. Toma la mediana de 3 ejecuciones. Argon2 usa warmup de 2 s y medición de 5 s. `results/summary.md` y el informe publican la dispersión entre ejecuciones bajo `Run-to-run spread`. La dispersión alcanza decenas de porcentaje en algunos escenarios. Los operadores sobrescriben los tiempos con `RW_RUNS`, `RW_DURATION`, `RW_WARMUP` y `RW_RAMP_DUR`. El banco muestrea `anon` desde cgroup cada 150 ms. La CPU de la aplicación viene de `cpu.stat` (`usage_usec`, `throttled_usec`). Deriva `cpu_ms_per_req`, `cpu_util_pct` frente a 2 vCPU y `cpu_rps_per_sec`. El banco también registra el arranque en frío. El barrido se ejecuta en c=100, 500 y 1000 con warmup de 1 s y medición de 3 s. Step-load (`--ramp-only` o una ejecución completa) envía solicitudes `GET /links/code-0001` en bucle abierto. Los pasos suben `1k,2k,4k,8k,12k…120k` RPS en incrementos de 2 s (`loadgen -ramp -ramp-steps ... -ramp-dur 2s -sla 100ms`). Loadgen usa 512 workers y un timeout de cliente de 250 ms. Cada paso registra `rps`, `p50/p95/p99`, `errors`, `sla_misses` (>100 ms) y `availability_pct`. Max Clean RPS marca el último paso con 0 errores y p99 < 50 ms. Breaking Point marca el primer paso con errores por encima del 1% o respuestas más lentas que el SLA de 100 ms. Para upload, media, parse, cache_read, cache_mixed, qr, mixed y argon2, `post_anon_mib` registra la memoria tras 2 s en reposo. Límites de infraestructura: app 2 vCPU / 512 MiB, PostgreSQL 17, Redis 7 y S3 1 vCPU / 256 MiB. El banco también ejecuta `bench-tools` y `bench-slow`.

## Resultados

Las tablas de las 16 implementaciones están en [`results/summary.md`](results/summary.md) y [`../index.html`](../index.html). Las tablas cubren RPS, p50/p95/p99, memoria, CPU, barrido, step-load y estadísticas de caché. Los extractos siguientes vienen de `results/raw.json`. Cubren 16 implementaciones en 38 escenarios. Las tablas siguientes muestran errores de establecimiento de streaming para php y kotlin en ws y grpc. También muestran timeouts de argon2 para deno.

### Rendimiento, RPS (mediana)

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

### Argon2id (m=16384 KiB, t=2, p=1, PHC hash+verify, semáforo 8, c=64)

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

Ocho ranuras y el ancho de banda de memoria limitan el rendimiento de Argon2. La tabla anterior enumera RPS, p50, p99, memoria pico y memoria tras la carga. Ninguna ejecución superó el límite de 512 MiB.

### Carga mixta: degradación de la p99 de lectura de DB

| lang | total RPS | db_read p99 aislado | mixed read p99 | degradación | mixed read p50/p95 | mixed QR p99 |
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

### Transfer FOR UPDATE (10 cuentas calientes)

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

## Observaciones

- En `mixed`, Rust, Bun AOT, Bun JIT y Go lideran la tabla de rendimiento. C++ los sigue. La degradación divide la p99 de lectura de mixed entre la p99 de db_read aislado. Valores por debajo de 1× significan que la ejecución mixed se mantuvo más suave. El calentamiento de JIT y el ruido pueden producir esa forma. Valores por encima de 1× apuntan a saturación del bucle de eventos o de la CPU.
- `transfer` mantiene inalterada cada suma de saldos. Los bloqueos de fila de PostgreSQL sobre 10 filas calientes serializan el trabajo. Java encabeza la tabla transfer. Ruby la cierra. El orden completo está en la tabla transfer anterior.
- `pipeline20` clasifica primero a Go. Python cierra la tabla. La tabla pipeline anterior enumera todos los resultados.
- La caché lee Redis mediante singleflight en `cache_read`. `cache_mixed` mezcla una clave caliente con muchas claves frías. Rust lidera `cache_read`. Rust lidera `cache_mixed`. Ruby va por detrás en ambos escenarios de caché. PHP encamina los fallos de caché mediante un bloqueo distribuido de Redis entre 8 workers. Un viaje de ida y vuelta por la red ralentiza esa ruta. Las demás pilas resuelven los fallos dentro del proceso. Las tablas anteriores enumeran el rendimiento de caché y los valores p99.
- Step-load eleva el tráfico en bucle abierto por pasos. Rust registra el mayor Max Clean RPS. Ruby registra el menor. Breaking Point marca el primer paso con errores por encima del 1% o respuestas más lentas que el SLA de 100 ms. Los valores de step-load están en `results/summary.md` y `../index.html`.
- Las escrituras de media ejecutan un PUT S3 de MinIO más una inserción en PostgreSQL. Bun JIT lidera la tabla media. PHP va por detrás. MinIO limita el escenario a 1 vCPU y 256 MiB. Los clientes SDK añaden sobrecarga de CPU al trabajo de MinIO. Los rangos y valores por pila están en las filas media de `results/summary.md` y `../index.html`.
- JWT auth firma y verifica HS256 en 2 llamadas HTTP. Rust lidera la tabla auth. Ruby va por detrás. Las tablas anteriores enumeran flujos por segundo, p99 y memoria pico.
- `db_join` une `links` y `link_stats` sobre 100 filas. Python lidera la tabla join. Swift va por detrás.
- `batch_write` escribe 20 filas en un único INSERT multi-row con 40 parámetros. Java lidera la tabla batch. PHP va por detrás.
- `media_read` lee el objeto sembrado desde MinIO mediante el cliente S3 de cada pila. Bun AOT lidera la tabla. PHP va por detrás.
- `large_json` serializa 2000 objetos. C++ lidera la tabla. Elixir va por detrás. La serialización domina este escenario.
- Cada pila genera los códigos QR por sí misma. Cada pila construye QR v2-M con mask 0 y un PNG de 1-bit. Los píxeles decodificados coinciden entre pilas. El hash de píxeles en la sección de limitaciones identifica la imagen compartida. Dart lidera la tabla qr. PHP va por detrás. Python precalcula las tablas GF y el diseño. Go agrupa buffers y comprime con zlib BestSpeed.
- Los errores aparecen en `upload`, `large_json`, `parse`, `password`, `argon2`, `hash`, `sse`, `ws`, `grpc`, `grpc_unary`, `csv_import`, `csv_export`, `grpc_client_stream`, `ws_broadcast` durante el establecimiento de streaming. Las tablas y `../index.html` enumeran errores y memoria pico por escenario. Ninguna ejecución superó el límite de 512 MiB.

## Ejecución y limitaciones

```sh
orb start
cd ~/Development/benchmarks/realworld
python3 run.py                                # todo; o --rebuild
python3 run.py --only argon2 --langs go,rust  # incremental: escenarios/lenguajes concretos
python3 run.py --ramp-only --langs go,rust    # Step-load (SLA 100 ms) sin reiniciar los demás escenarios
python3 run.py --langs go                     # volver a medir un lenguaje por completo (frío/reposo/barrido/rampa/caché)
```

El modo incremental acepta `--only` y `--langs`. Los operadores pasan listas separadas por comas, o usan `--only=...` y `--langs=...`. El banco fusiona los resultados por `(language, scenario)` en `results/raw.json`. Las filas no seleccionadas conservan los valores de la ejecución anterior. Con `--only`, un lenguaje existente conserva `cold_start`, `idle`, `sweep`, `cache_stats` y los endpoints no seleccionados. Con `--langs` y sin `--only`, el banco vuelve a medir el lenguaje por completo. El banco reconstruye automáticamente `summary.md` y `../index.html`. Las filas incompletas muestran un guion en las tablas. Los contenedores solo arrancan para los lenguajes seleccionados.

- Una máquina (M1 Pro, OrbStack) ejecuta todo. Loadgen comparte CPU y red de la VM con la aplicación. La dispersión alcanza decenas de porcentaje entre ejecuciones en algunos escenarios. Véase `Run-to-run spread` en `results/summary.md` y en el informe. La carga en segundo plano del host a veces desplaza un flujo a un E-core.
- El límite cgroup es 2 vCPU. Go, Rust y Kotlin ejecutan cada uno ambas vCPU en un proceso. Node, Bun JIT, Python y Deno ejecutan cada uno 2 workers o procesos. Elixir ejecuta un proceso. PHP ejecuta 8 workers de FrankenPHP.
- El singleflight difiere por pila. Go, Rust, Kotlin, Elixir, C# y Java ejecutan el singleflight dentro del proceso. Node, Bun JIT, Python y Deno mantienen cada uno un mapa inflight por worker o proceso, en 2 workers o procesos. PHP usa un bloqueo distribuido de Redis (`SET NX PX 2000` más polling). El modelo de workers causa esta diferencia. `cache_db_queries` mide un delta en un warmup de 1 s y 3 mediciones de 3 s. Por tanto, los totales de la tabla superan al contador. `pipeline20` también difiere por pila. Algunos controladores carecen de pipelining. El escenario muestra cómo gestiona el pipelining cada pila. `post_anon_mib` registra la memoria tras 2 s en reposo sin GC forzado.
- `/qr`: las 16 implementaciones generan QR v2-M v19 con mask fija 0. Codifican un PNG en escala de grises de 1-bit a 396×396. Las 16 usan los mismos 44 codewords RS RS(28+16) y las mismas máscaras. Los píxeles decodificados coinciden 1:1. El hash de píxeles es `8570d99d1623`. La compresión usa zlib nivel 1, con Go en BestSpeed. `/password` ejecuta bcrypt cost 10, así que hash más verify ejecuta 2 KDF. `/transfer` bloquea las cuentas en orden de id y evita deadlocks. La suma de saldos permanece invariante.
- `/argon2` ejecuta Argon2id v19 con m=16384 KiB, t=2, p=1, salt de 16 bytes y salida de 32 bytes. Hash más verify ejecuta 2 KDF con una cadena PHC (`$argon2id$v=19$m=16384,t=2,p=1$...`). Bun usa una salt de 32 bytes porque `Bun.password` no define salt. Rust usa `argon2` (`hash_password` y `verify_password`). Bun usa `Bun.password`. Su API no define opción de paralelismo, así que el código comprueba el prefijo PHC `p=1`. Python usa `argon2-cffi`. PHP usa `password_hash` y `password_verify`. Go usa `alexedwards/argon2id`. Kotlin usa Spring Crypto `Argon2PasswordEncoder`. Node usa el paquete `argon2` (argon2id más PHC). Deno usa `hash-wasm` argon2id más PHC. Elixir usa `argon2_elixir` (`hash_pwd_salt` y `verify_pass`, m_cost=14). C# usa `libargon2` más PHC. Java usa `BouncyCastle` más PHC. C++ usa `libargon2` más PHC. Cada lenguaje permite 8 ranuras concurrentes. Go usa `chan`. Rust usa `tokio::sync::Semaphore`. Kotlin usa un `Semaphore` de corutina. C++ usa `counting_semaphore<8>`. Node, Bun JIT y Python limitan a 4 por proceso en 2 procesos. PHP usa `flock` en 8 archivos de bloqueo. Deno usa 8 Web Workers. La memoria pico se mantiene dentro del límite de 512 MiB. Rust llama a `mallopt`. En caso contrario, glibc retiene bloques de 16 MiB y el contenedor muere por OOM.
