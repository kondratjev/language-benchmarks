# Real-world benchmark: Go vs Rust vs Kotlin vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java

[English](README.md) | [Русский](README.ru.md) | **Ελληνικά** | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

Ο Mayank Chaubey ενέπνευσε αυτό το Docker bench. Εκτελεί σενάρια εφαρμογής υπό όρια πόρων. Καταγράφει ουρές λανθάνουσας κατάστασης, χρήση μνήμης, ψυχρή εκκίνηση και επιβραδύνσεις υπό συγχρονισμό. Το `../micro` περιέχει μετρήσεις CPU και CLI. Το `bun run ../report/src/main.tsx` χτίζει το `../index.html`. Τα `results/summary.md`, `results/raw.json` και `results/run.log` περιέχουν πίνακες και ακατέργαστους αριθμούς.

## Στοίβα: ελάχιστες βιβλιοθήκες, χωρίς πλαίσια εργασίας ή ORM

| γλώσσα | HTTP | DB | Redis / singleflight | QR / bcrypt / Argon2id | fan-out |
|---|---|---|---|---|---|
| Go | `net/http` | `pgx/v5` + `pgxpool` | `go-redis/v9` + `x/sync/singleflight` | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`sync.Pool`, `zlib` BestSpeed, CRC32); `x/crypto/bcrypt`; `alexedwards/argon2id` + `x/crypto/argon2` (PHC hash/verify), σημαφόρος 8 | goroutines + `net/http` client |
| Rust | `axum` | `deadpool-postgres` (20, `prepare_cached`) | `redis` (ConnectionManager) + tokio mutex ανά κλειδί | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`flate2` fast); `bcrypt` crate (`spawn_blocking`); `argon2` crate (`spawn_blocking`, `Semaphore` 8, `mallopt` ώστε το glibc να επιστρέφει 16 MiB) | `reqwest` + `tokio::join!` |
| Kotlin 2.5.0 | `Ktor` Netty (μία διεργασία) | `HikariCP` + pgjdbc (20, prepared statements) | `Jedis` (20) + singleflight εντός διεργασίας | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`java.util.zip.Deflater` level 1); `jbcrypt` (cost 10); Spring Crypto `Argon2PasswordEncoder` (BouncyCastle εσωτερικά), περιοριστής κορουτίνων 8; Ktor multipart; Nimbus JOSE JWT; AWS SDK Java v2 S3 | 3 παράλληλες κλήσεις στο bench-slow μέσω κορουτίνων (async/await) |
| Node | `node:http` + `node:cluster` (2) | `postgres.js` (10/εργαζόμενο) | `redis` + Map in-flight promises | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`deflateSync` level 1); `bcrypt` async; `busboy` upload; πακέτο `argon2` (argon2id+PHC hash/verify), περιοριστής 4/διεργασία | `fetch` + `Promise.all` |
| Bun JIT | `Bun.serve` (2 διεργασίες, `reusePort`) | `Bun.sql` (10/διεργασία) | `Bun.RedisClient` + Map in-flight promises | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `Bun.password` bcrypt; `Bun.password` argon2id, περιοριστής 4/διεργασία | `fetch` + `Promise.all` |
| Bun AOT | `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 (2 διεργασίες του δυαδικού AOT, `reusePort`, `alpine:3.20` + `libstdc++`) | `Bun.sql` (10/διεργασία) | `Bun.RedisClient` + Map in-flight promises | το ίδιο TypeScript με το Bun JIT (χειροποίητο QR/PNG, `Bun.password` bcrypt/Argon2id, περιοριστής 4/διεργασία) | `fetch` + `Promise.all` |
| Deno 2 | `Deno.serve` (2 διεργασίες, reusePort, Rust/Hyper) | npm `postgres` (10 συνδέσεις) | npm `redis` + Map in-flight promises | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `hash-wasm` (WASM, bcrypt + Argon2id) σε 8 Web Workers | `fetch` + `Promise.all` |
| Elixir 1.19 | `Bandit` + `Plug` + `Plug.Parsers` (μία διεργασία BEAM) | `Postgrex` (20) | `Redix` + GenServer singleflight | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1/CRC32); `bcrypt_elixir`; `argon2_elixir` (m_cost=14 → 16384 KiB, PHC hash/verify) σε 8 dirty CPU schedulers (`+SDcpu 8`); `Joken` JWT | `Req`/`Finch` (3 παράλληλα) |
| Python | `aiohttp.web` (2 διεργασίες, `reuse_port`) | `asyncpg` (pool/διεργασία) | `redis.asyncio` + dict `asyncio.Task` | χειροποίητο QR v2-M (mask 0, πίνακες GF + προϋπολογισμένη διάταξη) + 1-bit PNG (`zlib` level 1) στο `to_thread`; `bcrypt` στο `to_thread`; `argon2-cffi`, `asyncio.Semaphore(4)`/process | `ClientSession` + `asyncio.gather` |
| PHP | `FrankenPHP` λειτουργία εργαζομένων (8 εργαζόμενοι, OPcache+JIT) | `PDO pgsql` + prepared statements | ext-`redis` + κατανεμημένο κλείδωμα `SET NX PX` | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`gzcompress` level 1/CRC32); `password_hash` bcrypt; `password_hash` `PASSWORD_ARGON2ID`, `flock` σημαφόρος σε 8 θέσεις | `Guzzle` async (`Utils::settle`) |
| C# / .NET 10 | `ASP.NET Core` Minimal API (Kestrel) | `Npgsql` 10 + `NpgsqlBatch`/auto-prepare (20) | `StackExchange.Redis` (3.6) + `ConcurrentDictionary<string, Lazy<Task>>` singleflight | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`ZLibStream` Fastest/CRC32); `BCrypt.Net-Next`; `libargon2` Argon2id + PHC (εγγενές, P/Invoke), `SemaphoreSlim(8)` | `HttpClient` + `Task.WhenAll` |
| Java 25 | JDK `com.sun.net.httpserver.HttpServer` + εικονικά νήματα (`Executors.newVirtualThreadPerTaskExecutor`) | `HikariCP` 7 + `pgjdbc` 42.7 (20), prepared statements + ομαδική παρτίδα με pipeline για το `pipeline20` (εσωτερικό API `QueryExecutor`) | `Jedis` 8 + `CompletableFuture` singleflight | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`Deflater` BestSpeed/CRC32); `jBCrypt`; `BouncyCastle` Argon2id + PHC, `Semaphore(8)` | `java.net.http.HttpClient` + `CompletableFuture.allOf` |
| C++ | `Drogon` 1.9 (2 βρόχοι I/O· ασύγχρονα ORM/Redis/HttpClient + αποκλειστικό pool 16 για KDF/upload) | Drogon ORM/`libpq` (20, ασύγχρονο· cache προετοιμασμένων) + `libpq` pipeline (20 ακατέργαστες, `PQenterPipelineMode`) | `Drogon RedisClient` (20, ασύγχρονο) + singleflight εντός διεργασίας | χειροποίητο QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1); `libargon2` Argon2id + PHC; `libxcrypt` bcrypt; `libjwt` HS256; Drogon `MultiPartParser` | `drogon::HttpClient` (fan-out 3×75 ms και S3 SigV4) |

Το Node, το Bun JIT, το Bun AOT, το Python και το Deno εκτελούν το καθένα 2 διεργασίες. Το C# εκτελεί μία διεργασία Kestrel. Το Java εκτελεί μία διεργασία με εικονικά νήματα και SerialGC (`-Xmx256m`, `MaxMetaspaceSize=80m`, `ReservedCodeCacheSize=48m`). Το C++ εκτελεί μία διεργασία Drogon με 2 βρόχους I/O. Οι ασύγχρονοι πελάτες ORM, Redis και HTTP του εκτελούνται παράλληλα με ένα αποκλειστικό pool για εργασία KDF και upload. Ένα ξεχωριστό pool 20 νημάτων εκτελεί ερωτήματα libpq pipeline και transfer. Το Deno εκτελεί μία διεργασία `Deno.serve` και 8 εργαζόμενους hash. Το Elixir εκτελεί μία διεργασία BEAM και 8 dirty CPU schedulers για NIF bcrypt και Argon2. Κάθε γλώσσα χρησιμοποιεί pool DB 20 συνδέσεων. Το C++ προσθέτει 20 ακατέργαστες συνδέσεις για εργασία libpq pipeline, transfer και media. Το bench κρατά 8 εργαζόμενους: οι 20 εργαζόμενοι είχαν 421 MiB anon στο όριο 512 MiB και κατέρρεαν υπό φορτίο· schema GraphQL με καθυστερημένη κατασκευή + όριο μνήμης 32M παραμένουν σταθερά.

Bun AOT χτίζει το ίδιο `server.ts` και τις ίδιες εξαρτήσεις με το Bun JIT. Η κατασκευή εκτελεί `bun compile --trim --no-compile-function-source --obfuscate` με Bun 1.5.0. `Dockerfile.aot` συσκευάζει την έξοδο ως αυτόνομο δυαδικό αρχείο. Η εικόνα χρόνου εκτέλεσης είναι `alpine:3.20` με `libstdc++` και `libgcc`. Το bench εκτελεί δύο διεργασίες AOT. Το AOT χρησιμοποιεί λιγότερη μνήμη idle και ξεκινά πιο γρήγορα. Η σάρωση στο c=1000 δίνει κοντινά αποτελέσματα και για τις δύο κατασκευές. Το AOT προηγείται στα `db_write`, `auth`, `upload`, `media_read`, `large_json`, `parse`, `db_join`, `batch_write`, `transfer`, `mixed` και `qr`. Το JIT προηγείται στα `db_read`, `media`, `stream`, `cache_read`, `cache_mixed` και `pipeline20`. Στο `../micro`, το AOT προηγείται σχεδόν παντού. Το JIT προηγείται στα `gzip`, `msgpack`, `ed25519` και `base64`, καθώς και στο `html`.

Το `lib/bench.ex` ξεκινά τα Bandit, Postgrex (20), Redix και ένα Finch pool με 256 συνδέσεις σε μία διεργασία BEAM. Το `ERL_FLAGS="+S 2:2 +SDcpu 8 +SDio 8"` δίνει στο Elixir 2 κανονικούς schedulers και 8 dirty CPU schedulers. Τα `bcrypt_elixir` και `argon2_elixir` (m_cost=14, δηλαδή 16384 KiB, PHC hash και επαλήθευση) εκτελούνται παράλληλα στους dirty schedulers. Το όριο KDF είναι 8 και ταιριάζει με το όριο σημαφόρου στις υπόλοιπες στοίβες. Το fan-out `/aggregate` χρησιμοποιεί το Req πάνω από το Finch με 3 παράλληλα αιτήματα. Ένας GenServer υλοποιεί το singleflight. Το ETS αποθηκεύει στατιστικά `db_queries`.

Το Ktor (Netty) εξυπηρετεί HTTP στο Kotlin. Οι αποκλειστικές κλήσεις JDBC και Redis εκτελούνται στο `Dispatchers.IO` με όριο 64. Το fan-out `/aggregate` στέλνει 3 κορουτίνες async/await στο bench-slow. Το `pipeline20` εκτελεί ασύγχρονες κορουτίνες πάνω από το HikariCP με prepared statements. Το Jedis διαχειρίζεται το Redis. Το AWS SDK Java v2 διαχειρίζεται το S3. Το Ktor multipart αναλύει τα upload. Το Nimbus JOSE διαχειρίζεται το JWT.

Κάθε στοίβα επαληθεύει JWT HS256 με μια τυπική βιβλιοθήκη. Το Go χρησιμοποιεί το `golang-jwt/jwt/v5`. Το Rust χρησιμοποιεί το `jsonwebtoken`. Το Kotlin και το Java χρησιμοποιούν το Nimbus JOSE+JWT. Το Node, το Bun JIT, το Bun AOT και το Deno χρησιμοποιούν το `jose`. Το Elixir χρησιμοποιεί το `Joken`. Το Python χρησιμοποιεί το `PyJWT`. Το PHP χρησιμοποιεί το `firebase/php-jwt`. Το C# χρησιμοποιεί το `Microsoft.IdentityModel.JsonWebTokens`. Κάθε στοίβα χρησιμοποιεί μυστικό 34 byte. Η ανάλυση `/upload` διαφέρει ανά στοίβα. Το Rust χρησιμοποιεί το `axum::Multipart`. Το Kotlin χρησιμοποιεί το `Ktor multipart`. Το Bun JIT, το Bun AOT και το Deno καλούν το `req.formData()`. Το Elixir χρησιμοποιεί το `Plug.Parsers`. Το Java χρησιμοποιεί το Apache Mime4j. Το Go χρησιμοποιεί το `http.Request.MultipartReader`. Το Node χρησιμοποιεί το `busboy`. Το Python χρησιμοποιεί το `aiohttp.multipart()`. Το C# συνδέει τη φόρμα με το `IFormFile`. Το PHP διαβάζει το `$_FILES`.

Το Deno δημιουργεί τους οκτώ Web Workers του (`hash_worker.ts`, WASM `hash-wasm`, bcrypt και Argon2id) στην πρώτη κλήση `/password` ή `/argon2`. Ένας χρονομετρητής idle καλεί `gc()` μεταξύ σεναρίων και απελευθερώνει τους idle εργαζόμενους. Το Deno εκτελείται με `--v8-flags=--expose-gc`. Η απελευθέρωση κρατά το επόμενο ξέσπασμα KDF εντός 512 MiB. Τα υπόλοιπα σενάρια εκτελούνται χωρίς τους εργαζόμενους.

Η εικόνα Python ορίζει `MALLOC_ARENA_MAX=2`. Διαφορετικά το Glibc κρατά μικρές περιοχές για κάθε νήμα pool. Το `ThreadPoolExecutor` εκτελεί εδώ έως 14 νήματα ανά διεργασία. Μετά το `/password`, το Argon2id ωθεί στη συνέχεια τη μνήμη πάνω από το όριο 512 MiB.

Κατά την εκκίνηση του bench, το `loadgen -mkbucket` δημιουργεί τον κάδο. Τοποθετεί το `media-fixture.bin` (256 KiB, bytes `(i*31+7)&0xff`) στον κάδο. Το `GET /media/read` διαβάζει αυτό το αντικείμενο. Το MinIO RELEASE.2025-09-07 εκτελείται στο `bench-s3` από το `elestio/minio:latest`. Λαμβάνει 1 vCPU και 256 MiB. Το Docker Hub δεν προσφέρει την επίσημη εικόνα `minio/minio`. Το `dl.min.io` επιστρέφει 410. Κατά την εκκίνηση, το `loadgen -mkbucket` δημιουργεί τον κάδο `bench` με ένα υπογεγραμμένο `PUT /bench`. Τα διαπιστευτήρια SigV4 είναι `minioadmin/minioadmin` στην περιοχή `us-east-1`. Για το `POST /media`, 12 υλοποιήσεις χρησιμοποιούν τυπικό πελάτη S3. Το Bun JIT και το Bun AOT χρησιμοποιούν τον ενσωματωμένο `Bun.S3Client`. Το Go χρησιμοποιεί το `aws-sdk-go-v2/service/s3`. Το Rust χρησιμοποιεί το `rust-s3`. Το Kotlin και το Java χρησιμοποιούν το AWS SDK Java v2 `software.amazon.awssdk:s3`. Το Node και το Deno χρησιμοποιούν το `@aws-sdk/client-s3`. Το Elixir χρησιμοποιεί το `ExAws.S3`. Το Python χρησιμοποιεί το `boto3`. Το PHP χρησιμοποιεί το `aws/aws-sdk-php`. Το C# χρησιμοποιεί το `AWSSDK.S3`. Το C++ καλεί το `drogon::HttpClient` και υπογράφει το SigV4 με το χέρι. Το C++ δεν χρησιμοποιεί AWS SDK. Ο πελάτης διαβάζει το ακατέργαστο σώμα 256 KiB. Στέλνει `PUT media-<pid>-<n>.bin` σε στιλ διαδρομής στο MinIO. Μετά την επιτυχία, εισάγει τα `(object_key, bytes)` στον πίνακα `media` της PostgreSQL.

## Πώς να διαβάσετε τον κώδικα

Κάθε υλοποίηση βρίσκεται στο `realworld/apps/<language>/`. Επαναλαμβάνει μία σειρά τομέων:

1. Σημείο εισόδου: `main.go` / `main.rs` / `Main.kt` / `server.js|ts` / `router.ex` / `server.py` / `index.php` / `Program.cs` / `Main.java`. Το σημείο εισόδου ρυθμίζει το περιβάλλον. Ανοίγει pool PostgreSQL, Redis και S3. Απαριθμεί διαδρομές και ξεκινά τον διακομιστή. Η λίστα διαδρομών αντιστοιχεί και στα 38 σενάρια.
2. `http`: ο κώδικας παρέχει ενοποιημένες αποκρίσεις JSON και ακατέργαστες. Αναλύει σώματα αιτημάτων. Παραδείγματα: `http.go`, `web_util.py`, `Http.cs`.
3. `db`: ο κώδικας διαχειρίζεται συνδέσμους, `/queries`, `/transfer`, `/top-links` και `/batch-write`.
4. `cache`: ο κώδικας διαχειρίζεται το Redis και το singleflight ή το κατανεμημένο κλείδωμα. Εξυπηρετεί τα `/cache/{code}` και `/cache/stats`.
5. `auth`: ο κώδικας διαχειρίζεται JWT HS256 μέσω των `/auth/token` και `/auth`.
6. `media`: ο κώδικας διαχειρίζεται multipart `/upload`, S3 `/media`, `/media/read` και `/stream`.
7. `compute`: ο κώδικας διαχειρίζεται `/parse`, `/large-json` και fan-out `/aggregate`.
8. `qr`: ο κώδικας παράγει QR v2-M (mask 0) και PNG 1-bit σε 396×396. Το Go επίσης συγκεντρώνει buffers και χρησιμοποιεί zlib.
9. `kdf`: ο κώδικας εκτελεί bcrypt στο `/password` και Argon2id στο `/argon2`. Ένας σημαφόρος περιορίζει την εργασία KDF σε 8 θέσεις.

Το Java κρατά όλες τις κλάσεις στο `src/main/java/` (`Main`, `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr`, `Kdf`). Το C# μοιράζει τον κώδικα μεταξύ του `Program` και των αρχείων `Http`, `Db`, `Cache`, `Auth`, `Media`, `Compute`, `Qr` και `Kdf`. Το Java Pipeline20 στέλνει ομαδικές παρτίδες pgjdbc με pipeline μέσω των `QueryExecutor` και `CollectingBatchHandler` στο `org.postgresql.jdbc`. Το Bun AOT επαναχρησιμοποιεί το αρχείο `server.ts` από το Bun JIT. Το Elixir `Bench.Router` καταχωρεί μόνο διαδρομές. Αναθέτει εργασία στα `Bench.Db`, `Bench.Cache`, `Bench.Auth`, `Bench.Media`, `Bench.Compute`, `Bench.Qr` και `Bench.Kdf`.

## Σενάρια

- `GET /health`, `GET /links/code-0001`, `POST /links`, `GET /top-links` (JOIN `links` και `link_stats`, 100 γραμμές ταξινομημένες κατά κλικ), `POST /batch-write` (`{"count":20}` → 20 γραμμές στο `batch_items` σε ένα parameterized multi-row INSERT με 40 παραμέτρους), `GET /auth/token` (υπογραφή HS256: `sub`, `exp`, τρέχον `iat`) → `GET /auth` (επαλήθευση HS256 με `Bearer`· το σενάριο `auth` του loadgen κάνει και τις δύο κλήσεις σε μία ροή), `POST /upload`, `POST /media` (256 KiB → S3 PUT μέσω του τυπικού SDK + `INSERT INTO media`), `GET /media/read` (προχτισμένο αντικείμενο `media-fixture.bin` 256 KiB από το MinIO μέσω του πελάτη S3· ελέγχεται το μέγεθος απόκρισης), `GET /stream` (1 MiB), `POST /parse` (checksum 999000), `GET /large-json` (JSON 2000 αντικειμένων `{id, name, email, active, score}`, απόκριση ~175 KiB, ελέγχεται ελάχιστο 120 000 bytes), `GET /aggregate` (3×75 ms), `GET /cache/code-0001` (Redis TTL 100 ms + singleflight· `GET /cache/stats`) και `GET /cache/code-0001..code-20000` (cache_mixed: το loadgen διατρέχει 20 000 κωδικούς `code-%04d`· κάθε δεύτερο αίτημα είναι το θερμό `code-0001` με hits, τα υπόλοιπα είναι ψυχρά κλειδιά με misses, TTL 100 ms· 20 000 γραμμές σπαρμένες στο `links`), `GET /qr` (QR v2-M → PNG 396×396, χωρίς libqrencode), `POST /password` (bcrypt cost 10, hash+verify), `POST /argon2` (Argon2id v19 m=16384 KiB, t=2, p=1, salt 16, hash 32, hash+verify με συμβολοσειρά PHC και κοινό σημαφόρο σε 8 KDF· στο Bun, το `Bun.password` έχει σταθερό salt 32 bytes και p=1, επειδή το API δεν προσφέρει επιλογές salt ή παραλληλισμού, οπότε ο κώδικας ελέγχει το πρόθεμα `p=1`· το loadgen εκτελεί 64 πελάτες για μέτρηση 5 s), `GET /queries?count=20` (pipeline20: 20 SELECT `code-0001..0020`, απόκριση `{"count":20,"sum":531}`), `POST /transfer` (`{"from":1..10,"to":1..10,"amount":1}`: ταυτόχρονες συναλλαγές σε 10 θερμούς λογαριασμούς).
- `POST /transfer`: `BEGIN → SELECT balance … FOR UPDATE` (κλειδώματα με αύξουσα σειρά id, κανένα deadlock) `→ UPDATE -amount/+amount → COMMIT`· `accounts` (10 γραμμές, έναρξη 1e9), το άθροισμα υπολοίπων παραμένει αναλλοίωτο· το `-tx` του loadgen παράγει το ίδιο ζεύγη λογαριασμών με τοπικό PCG.
- `mixed` (c=64): 70% ανάγνωση DB, 15% ανάγνωση cache, 10% εγγραφή, 5% QR. Κάθε goroutine εκτελεί τοπικό PCG `math/rand/v2`. Το μείγμα αναφέρει p50, p95 και p99 μόνο για την ανάγνωση DB.
- Μετρήσεις: το loadgen χρησιμοποιεί c=64 με προθέρμανση 1 s και μέτρηση 3 s. Λαμβάνει τη διάμεσο 3 εκτελέσεων. Το Argon2 χρησιμοποιεί προθέρμανση 2 s και μέτρηση 5 s. Τα `results/summary.md` και η αναφορά δημοσιεύουν τη διασπορά μεταξύ εκτελέσεων στο `Run-to-run spread`. Η διασπορά φτάνει δεκάδες ποσοστιαίες μονάδες σε ορισμένα σενάρια. Οι χειριστές παρακάμπτουν τον χρόνο με τα `RW_RUNS`, `RW_DURATION`, `RW_WARMUP` και `RW_RAMP_DUR`. Το bench δειγματοληπτεί `anon` από το cgroup κάθε 150 ms. Η CPU εφαρμογής προέρχεται από το `cpu.stat` (`usage_usec`, `throttled_usec`). Παράγει τα `cpu_ms_per_req`, `cpu_util_pct` έναντι 2 vCPU και `cpu_rps_per_sec`. Το bench καταγράφει επίσης ψυχρή εκκίνηση. Η σάρωση εκτελείται σε c=100, 500 και 1000 με προθέρμανση 1 s και μέτρηση 3 s. Το Step-load (`--ramp-only` ή πλήρης εκτέλεση) στέλνει αιτήματα ανοικτού βρόχου `GET /links/code-0001`. Τα βήματα ανεβαίνουν `1k,2k,4k,8k,12k…120k` RPS με βήματα 2 s (`loadgen -ramp -ramp-steps ... -ramp-dur 2s -sla 100ms`). Το loadgen χρησιμοποιεί 512 εργαζόμενους και χρόνο λήξης πελάτη 250 ms. Κάθε βήμα καταγράφει `rps`, `p50/p95/p99`, `errors`, `sla_misses` (>100 ms) και `availability_pct`. Το Max Clean RPS σημειώνει το τελευταίο βήμα με 0 σφάλματα και p99 < 50 ms. Το Breaking Point σημειώνει το πρώτο βήμα με σφάλματα πάνω από 1% ή αποκρίσεις πιο αργές από το SLA 100 ms. Για τα upload, media, parse, cache_read, cache_mixed, qr, mixed και argon2, το `post_anon_mib` καταγράφει μνήμη μετά από 2 s idle. Όρια υποδομής: εφαρμογή 2 vCPU / 512 MiB, PostgreSQL 17, Redis 7 και S3 1 vCPU / 256 MiB. Το bench εκτελεί επίσης τα `bench-tools` και `bench-slow`.

## Αποτελέσματα

Οι πίνακες για και τις 16 υλοποιήσεις βρίσκονται στα [`results/summary.md`](results/summary.md) και [`../index.html`](../index.html). Οι πίνακες καλύπτουν RPS, p50/p95/p99, μνήμη, CPU, σάρωση, step-load και στατιστικά cache. Τα αποσπάσματα παρακάτω προέρχονται από το `results/raw.json`. Καλύπτουν 16 υλοποιήσεις σε 38 σενάρια. Οι πίνακες παρακάτω δείχνουν σφάλματα εγκατάστασης streaming για php και kotlin σε ws και grpc. Δείχνουν επίσης λήξεις χρόνου argon2 για το deno.

### Διεπερασματικότητα, RPS (διάμεσος)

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

### Argon2id (m=16384 KiB, t=2, p=1, PHC hash+verify, σημαφόρος 8, c=64)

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

Οκτώ θέσεις και το εύρος ζώνης μνήμης περιορίζουν τη διεπερασματικότητα του Argon2. Ο πίνακας παραπάνω απαριθμεί RPS, p50, p99, μέγιστη μνήμη και μνήμη μετά το φορτίο. Καμία εκτέλεση δεν ξεπέρασε το όριο 512 MiB.

### Μικτό φορτίο εργασίας: υποβάθμιση DB read p99

| lang | total RPS | db_read p99 απομονωμένο | mixed read p99 | υποβάθμιση | mixed read p50/p95 | mixed QR p99 |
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

### Transfer FOR UPDATE (10 θερμοί λογαριασμοί)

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

## Παρατηρήσεις

- Στο `mixed`, Rust, Bun AOT, Bun JIT και Go προηγούνται στον πίνακα διεπερασματικότητας. Ακολουθεί το C++. Η υποβάθμιση διαιρεί το mixed read p99 με το απομονωμένο db_read p99. Τιμές κάτω από 1× σημαίνουν ομαλότερη εκτέλεση του mixed. Η προθέρμανση του JIT και ο θόρυβος μπορούν να δώσουν αυτό το σχήμα. Τιμές πάνω από 1× δείχνουν κορεσμό του event loop ή της CPU.
- Το `transfer` διατηρεί κάθε άθροισμα υπολοίπων αμετάβλητο. Τα κλειδώματα γραμμών του PostgreSQL σε 10 θερμές γραμμές σειριοποιούν την εργασία. Το Java βρίσκεται στην κορυφή του πίνακα transfer. Το Ruby τον κλείνει. Η πλήρης σειρά βρίσκεται στον πίνακα transfer παραπάνω.
- Το `pipeline20` κατατάσσει πρώτο το Go. Το Python κλείνει τον πίνακα. Ο πίνακας pipeline παραπάνω απαριθμεί κάθε αποτέλεσμα.
- Οι αναγνώσεις Cache φτάνουν στο Redis μέσω singleflight στο `cache_read`. Το `cache_mixed` αναμειγνύει ένα θερμό κλειδί με πολλά ψυχρά κλειδιά. Το Rust προηγείται στο `cache_read`. Το Rust προηγείται στο `cache_mixed`. Το Ruby υστερεί και στα δύο σενάρια cache. Το PHP δρομολογεί τα cache miss μέσω κατανεμημένου κλειδώματος Redis σε 8 εργαζόμενους. Μια διαδρομή μετ' επιστροφής στο δίκτυο επιβραδύνει αυτή τη διαδρομή. Οι υπόλοιπες στοίβες επιλύουν τα miss εντός διεργασίας. Οι πίνακες παραπάνω απαριθμούν τη διεπερασματικότητα cache και τις τιμές p99.
- Το Step-load ανεβάζει την κυκλοφορία ανοικτού βρόχου σε βήματα. Το Rust σημειώνει το υψηλότερο Max Clean RPS. Το Ruby σημειώνει το χαμηλότερο. Το Breaking Point σημειώνει το πρώτο βήμα με σφάλματα πάνω από 1% ή αποκρίσεις πιο αργές από το SLA 100 ms. Οι τιμές Step-load βρίσκονται στα `results/summary.md` και `../index.html`.
- Οι εγγραφές media εκτελούν MinIO S3 PUT συν μια εισαγωγή PostgreSQL. Το Bun JIT προηγείται στον πίνακα media. Το PHP υστερεί. Το MinIO περιορίζει το σενάριο σε 1 vCPU και 256 MiB. Οι πελάτες SDK προσθέτουν επιβάρυνση CPU πάνω από την εργασία MinIO. Τα εύρη και οι τιμές ανά στοίβα βρίσκονται στις γραμμές media των `results/summary.md` και `../index.html`.
- Το JWT auth υπογράφει και επαληθεύει HS256 σε 2 κλήσεις HTTP. Το Rust προηγείται στον πίνακα auth. Το Ruby υστερεί. Οι πίνακες παραπάνω απαριθμούν ροές ανά δευτερόλεπτο, p99 και μέγιστη μνήμη.
- Το `db_join` συνδέει τα `links` και `link_stats` σε 100 γραμμές. Το Python προηγείται στον πίνακα join. Το Swift υστερεί.
- Το `batch_write` γράφει 20 γραμμές σε ένα multi-row INSERT με 40 παραμέτρους. Το Java προηγείται στον πίνακα batch. Το PHP υστερεί.
- Το `media_read` διαβάζει το σπαρμένο αντικείμενο από το MinIO μέσω του πελάτη S3 κάθε στοίβας. Το Bun AOT προηγείται στον πίνακα. Το PHP υστερεί.
- Το `large_json` σειριοποιεί 2000 αντικείμενα. Το C++ προηγείται στον πίνακα. Το Elixir υστερεί. Η σειριοποίηση κυριαρχεί σε αυτό το σενάριο.
- Κάθε στοίβα παράγει η ίδια τους κωδικούς QR. Κάθε στοίβα χτίζει QR v2-M με mask 0 και PNG 1-bit. Τα αποκωδικοποιημένα pixels ταιριάζουν μεταξύ στοίβων. Το hash pixels στην ενότητα περιορισμών ταυτοποιεί την κοινή εικόνα. Το Dart προηγείται στον πίνακα qr. Το PHP υστερεί. Το Python προϋπολογίζει πίνακες GF και τη διάταξη. Το Go συγκεντρώνει buffers και συμπιέζει με zlib BestSpeed.
- Σφάλματα εμφανίζονται στα `upload`, `large_json`, `parse`, `password`, `argon2`, `hash`, `sse`, `ws`, `grpc`, `grpc_unary`, `csv_import`, `csv_export`, `grpc_client_stream`, `ws_broadcast` κατά την εγκατάσταση streaming. Οι πίνακες και το `../index.html` απαριθμούν σφάλματα και μέγιστη μνήμη ανά σενάριο. Καμία εκτέλεση δεν ξεπέρασε το όριο 512 MiB.

## Εκτέλεση και περιορισμοί

```sh
orb start
cd ~/Development/benchmarks/realworld
python3 run.py                                # everything; or --rebuild
python3 run.py --only argon2 --langs go,rust  # incremental: targeted scenarios/languages
python3 run.py --ramp-only --langs go,rust    # Step-load (SLA 100 ms) without restarting the other scenarios
python3 run.py --langs go                     # re-measure one language in full (cold/idle/sweep/ramp/cache)
```

Η επαυξητική λειτουργία δέχεται τα `--only` και `--langs`. Οι χειριστές περνούν λίστες διαχωρισμένες με κόμματα ή χρησιμοποιούν τα `--only=...` και `--langs=...`. Το bench συγχωνεύει αποτελέσματα κατά `(language, scenario)` στο `results/raw.json`. Οι μη επιλεγμένες γραμμές κρατούν τιμές από την προηγούμενη εκτέλεση. Με το `--only`, μια υπάρχουσα γλώσσα κρατά τα `cold_start`, `idle`, `sweep`, `cache_stats` και τα μη επιλεγμένα endpoints. Με το `--langs` και χωρίς `--only`, το bench μετρά ξανά τη γλώσσα πλήρως. Το bench ξαναχτίζει αυτόματα τα `summary.md` και `../index.html`. Οι ελλιπείς γραμμές δείχνουν παύλα στους πίνακες. Οι containers ξεκινούν μόνο για επιλεγμένες γλώσσες.

- Ένα μηχάνημα (M1 Pro, OrbStack) εκτελεί τα πάντα. Το Loadgen μοιράζεται CPU και δίκτυο VM με την εφαρμογή. Η διασπορά φτάνει δεκάδες ποσοστιαίες μονάδες μεταξύ εκτελέσεων σε ορισμένα σενάρια. Δείτε το `Run-to-run spread` στα `results/summary.md` και στην αναφορά. Το φορτίο παρασκηνίου κεντρικού υπολογιστή μερικές φορές ρίχνει μια ροή σε E-core.
- Το όριο cgroup είναι 2 vCPU. Το Go, το Rust και το Kotlin εκτελούν το καθένα και τα δύο vCPU σε μία διεργασία. Το Node, το Bun JIT, το Python και το Deno εκτελούν το καθένα 2 εργαζόμενους ή διεργασίες. Το Elixir εκτελεί μία διεργασία. Το PHP εκτελεί 8 εργαζόμενους FrankenPHP.
- Το Singleflight διαφέρει ανά στοίβα. Το Go, το Rust, το Kotlin, το Elixir, το C# και το Java εκτελούν singleflight εντός διεργασίας. Το Node, το Bun JIT, το Python και το Deno κρατούν το καθένα χάρτη inflight ανά εργαζόμενο ή διεργασία, σε 2 εργαζόμενους ή διεργασίες. Το PHP χρησιμοποιεί κατανεμημένο κλείδωμα Redis (`SET NX PX 2000` συν polling). Το μοντέλο εργαζομένων προκαλεί αυτή τη διαφορά. Το `cache_db_queries` μετρά διαφορά σε προθέρμανση 1 s και 3 μετρήσεις των 3 s. Επομένως τα σύνολα πίνακα τρέχουν υψηλότερα από τον μετρητή. Το `pipeline20` επίσης διαφέρει ανά στοίβα. Ορισμένοι οδηγοί δεν έχουν pipelining. Το σενάριο δείχνει πώς κάθε στοίβα χειρίζεται το pipelining. Το `post_anon_mib` καταγράφει μνήμη μετά από 2 s idle χωρίς αναγκαστικό GC.
- `/qr`: και οι 16 υλοποιήσεις παράγουν QR v2-M v19 με σταθερό mask 0. Κωδικοποιούν PNG 1-bit σε κλίμακα του γκρι σε 396×396. Και οι 16 χρησιμοποιούν τα ίδια 44 RS codewords RS(28+16) και τις ίδιες μάσκες. Τα αποκωδικοποιημένα pixels ταιριάζουν 1:1. Το hash pixels είναι `8570d99d1623`. Η συμπίεση χρησιμοποιεί zlib level 1, με το Go σε BestSpeed. Το `/password` εκτελεί bcrypt cost 10, οπότε hash συν επαλήθευση εκτελεί 2 KDF. Το `/transfer` κλειδώνει λογαριασμούς με σειρά id και αποφεύγει deadlocks. Το άθροισμα υπολοίπων παραμένει αναλλοίωτο.
- Το `/argon2` εκτελεί Argon2id v19 με m=16384 KiB, t=2, p=1, salt 16 bytes και έξοδο 32 byte. Hash συν επαλήθευση εκτελεί 2 KDF με συμβολοσειρά PHC (`$argon2id$v=19$m=16384,t=2,p=1$...`). Το Bun χρησιμοποιεί salt 32 byte επειδή το `Bun.password` δεν ορίζει salt. Το Rust χρησιμοποιεί το `argon2` (`hash_password` και `verify_password`). Το Bun χρησιμοποιεί το `Bun.password`. Το API του δεν ορίζει επιλογή παραλληλισμού, οπότε ο κώδικας ελέγχει το πρόθεμα PHC `p=1`. Το Python χρησιμοποιεί το `argon2-cffi`. Το PHP χρησιμοποιεί τα `password_hash` και `password_verify`. Το Go χρησιμοποιεί το `alexedwards/argon2id`. Το Kotlin χρησιμοποιεί το Spring Crypto `Argon2PasswordEncoder`. Το Node χρησιμοποιεί το πακέτο `argon2` (argon2id συν PHC). Το Deno χρησιμοποιεί `hash-wasm` argon2id συν PHC. Το Elixir χρησιμοποιεί το `argon2_elixir` (`hash_pwd_salt` και `verify_pass`, m_cost=14). Το C# χρησιμοποιεί `libargon2` συν PHC. Το Java χρησιμοποιεί `BouncyCastle` συν PHC. Το C++ χρησιμοποιεί `libargon2` συν PHC. Κάθε γλώσσα επιτρέπει 8 ταυτόχρονες θέσεις. Το Go χρησιμοποιεί `chan`. Το Rust χρησιμοποιεί `tokio::sync::Semaphore`. Το Kotlin χρησιμοποιεί κορουτίνα `Semaphore`. Το C++ χρησιμοποιεί `counting_semaphore<8>`. Το Node, το Bun JIT και το Python περιορίζουν σε 4 ανά διεργασία σε 2 διεργασίες. Το PHP χρησιμοποιεί `flock` σε 8 αρχεία κλειδώματος. Το Deno χρησιμοποιεί 8 Web Workers. Η μέγιστη μνήμη παραμένει εντός του ορίου 512 MiB. Το Rust καλεί `mallopt`. Διαφορετικά το Glibc κρατά κομμάτια 16 MiB και ο container πεθαίνει από OOM.
