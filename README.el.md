# Benchmarks: Go vs Rust vs Kotlin vs C++ vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java vs Dart vs Ruby vs Swift

[English](README.md) | [Русский](README.ru.md) | **Ελληνικά** | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

![License](https://img.shields.io/badge/License-MIT-green) ![Languages](https://img.shields.io/badge/Languages-16-blue) ![Tests](https://img.shields.io/badge/Tests-42-blue) ![Offline](https://img.shields.io/badge/Offline-no_CDN-lightgrey)

Δεκαέξι υλοποιήσεις περνούν 42 δοκιμές. Δεκαπέντε γλώσσες συνεισφέρουν μία υλοποίηση η καθεμία και η Bun AOT προσθέτει μία μεταγλωττισμένη παραλλαγή του κώδικα Bun. Η εξέδρα στο `realworld/` εκτελεί μία εφαρμογή HTTP πάνω σε PostgreSQL, Redis και MinIO S3. Το σύνολο στο `micro/` εκτελεί εργασίες CPU και CLI. Η διαδραστική αναφορά βρίσκεται στα [`index.html`](index.html) (EN) και [`index.ru.html`](index.ru.html) (RU). Η αναφορά λειτουργεί εκτός σύνδεσης χωρίς CDN. Οι τοπικές κατασκευές εκτελούνται μέσω του `bun run report/src/main.tsx`. Το GitHub Pages εξυπηρετεί τις σελίδες [EN](https://kondratjev.github.io/language-benchmarks/index.html) και [RU](https://kondratjev.github.io/language-benchmarks/index.ru.html) αφού δημοσιευτεί το αποθετήριο `benchmarks`. Ακατέργαστα δεδομένα βρίσκονται στα `*/results/raw.json`.

## Πλοήγηση

| Τι | Πού | Τι περιέχει |
|---|---|---|
| **Αναφορά** | [`index.html`](index.html) / [`index.ru.html`](index.ru.html) · [άνοιγμα στο πρόγραμμα περιήγησης](https://kondratjev.github.io/language-benchmarks/index.html) (`bun run report/src/main.tsx`) | Εναλλαγή σημαιών στην κεφαλίδα· 16 υλοποιήσεις × 42 δοκιμές· πίνακες, γραφήματα SVG, συμπαγείς γραμμές σεναρίων, φίλτρο γλωσσών, συμβουλές εργαλείων, εξαγωγή γραφήματος ή πίνακα σε PNG· αξιοποίηση CPU, ισοδυναμία πόρων και κόστος πλήρους στοίβας σε 16 παρόχους με εναλλαγή νομισμάτων € / $ / ₽ (συμπεριλαμβανομένης της ΚΑΚ: Selectel, Timeweb Cloud, Yandex Cloud, VK Cloud· δίνεται η χώρα προέλευσης κάθε παρόχου) |
| **Real-world** | [`realworld/`](realworld/README.md) | Docker: 15 γλώσσες + Bun AOT, HTTP + PostgreSQL 17 + Redis 7 + MinIO S3, 38 σενάρια, όρια 2 vCPU / 512 MiB ανά εφαρμογή |
| **Micro / CLI** | [`micro/`](micro/README.md) | 25 πανομοιότυποι φόρτοι εργασίας CPU + hyperfine (wall/CPU/RSS), τοπικά ή σε κοντέινερ Linux |
| **Συνόψεις** | `realworld/results/summary.md`, `micro/results/summary.md` | Πίνακες Markdown των τελευταίων εκτελέσεων |
| **Ακατέργαστα δεδομένα** | `realworld/results/raw.json`, `micro/results/raw.json` | Όλες οι εκτελέσεις, διάμεσοι, μνήμη, CPU (`cpu.stat`), sweep, hyperfine |

## Γρήγορη εκκίνηση

```sh
# realworld (απαιτείται Docker / OrbStack)
cd realworld && python3 run.py               # τα πάντα, ~40 λεπτά
python3 run.py --only argon2 --langs go,rust  # ένα σενάριο, ~1 λεπτό
python3 run.py --ramp-only --langs go,rust   # step-load (SLA 100 ms) για επιλεγμένες γλώσσες

# micro: χωρίς τοπικά εργαλειοσύστημα (μόνο Docker)
cd micro && python3 run.py --docker           # 15 εικόνες + compute + hyperfine
python3 run.py --docker --only ndjson --langs go  # σταδιακά
python3 run.py --docker --langs rust --hyperfine

# micro τοπικά: go, cargo, kotlin (mvn), node, bun, python3, php, hyperfine
cd micro && python3 run.py

# αναφορά (index.html EN + index.ru.html RU)
bun run report/src/main.tsx
```

Αμφότεροι οι δρομολογητές μπορούν να επαναλάβουν μεμονωμένα σενάρια και γλώσσες (`--only`, `--langs`), να προσθέσουν αποτελέσματα στο `results/raw.json` και να ανακατασκευάσουν τα `summary.md` και `index.html`.

## Πώς να διαβάσετε τον κώδικα

Αμφότερα τα μέρη ακολουθούν τους ίδιους τομείς, από το σημείο εισόδου προς τα κάτω στις λεπτομέρειες:

| Επίπεδο | Real-world (`realworld/apps/<γλώσσα>/`) | Micro (`micro/compute/<γλώσσα>/`) |
|---|---|---|
| Είσοδος και δρομολογητές | `main` / `server` / `index` / `router` / `Program` / `Main`: εγκατάσταση, πελάτες, δείκτης δρομολογητών | `main` / `bench` / `Program` / `Main`: `MICRO_ONLY`, σειρά εκτέλεσης, `report` |
| Τομείς | `db`, `cache`, `auth`, `media`, `compute`, `qr`, `kdf` | `math`, `crypto`, `text`, `compression`, `runtime` |
| Κοινό | `http`: απαντήσεις JSON και σφάλματα | — |

Για τις υλοποιήσεις Go (`realworld/apps/go/` και `micro/compute/go/`) αυτή είναι η αναφορά: το `main.go` περιέχει μόνο εγκατάσταση και τη λίστα δρομολογητών/benchmarks, και στη συνέχεια ένα αρχείο ανά τομέα. Οι άλλες γλώσσες επαναλαμβάνουν τα ίδια ονόματα σύμφωνα με τις συμβάσεις τους (`Program.cs`/`Main.java`, μονάδες Rust/JS, `Bench.Router` στην Elixir). Στην Python, τα `web_util.py`, `math_bench.py` και `compression_bench.py` ονομάζονται έτσι ώστε να μην σκιάζουν την πρότυπη βιβλιοθήκη· στο Java micro, χρησιμοποιούνται τα `MathBench`/`RuntimeBench` ώστε να μην συγκρούονται με τα `java.lang.Math`/`Runtime`.

## Τι μετράμε

### Real-world (Docker, 2 vCPU / 512 MiB ανά εφαρμογή)

Στο `realworld/`, 16 υλοποιήσεις εκτελούν μία εφαρμογή HTTP. Οι περισσότερες στοίβες χρησιμοποιούν ελάχιστες βιβλιοθήκες. Η C++ χρησιμοποιεί το Drogon 1.9 με ασύγχρονους `DbClient`, `RedisClient` και `HttpClient`. Το επίπεδο βάσης δεδομένων της συνδυάζει το libpq με προσωρινή μνήμη προετοιμασμένων δηλώσεων. Η λειτουργία pipeline του libpq εξυπηρετεί το `pipeline20`. Το `drogon::HttpClient` χειρίζεται το fan-out και τα αιτήματα S3 SigV4. Τα OpenSSL, `libargon2` και `libxcrypt` παρέχουν κρυπτογραφικά πρωτεύοντα. Η C++ παρέχει επίσης τον δικό της κώδικα QR και PNG. Η Go χρησιμοποιεί τα `net/http` και `pgxpool`. Η Rust χρησιμοποιεί τα `axum` και `deadpool-postgres`. Η Kotlin χρησιμοποιεί το `Ktor` σε Netty με coroutines, το `HikariCP`, το `Jedis`, χειροκίνητο SigV4 πάνω στο `java.net.http` και το `kotlinx.serialization`. Η Node χρησιμοποιεί τα `node:http` και `postgres.js`. Η Bun JIT χρησιμοποιεί τα `Bun.serve` και `Bun.sql`. Η Bun AOT μεταγλωττίζει τον ίδιο κώδικα με το `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 σε δύο διεργασίες. Η Deno 2 εκτελείται στο `Deno.serve` με τα πακέτα npm `postgres` και `redis`, καθώς και το `hash-wasm` για bcrypt και Argon2id. Η Elixir 1.19 χρησιμοποιεί τα `Bandit` και `Plug` με τα `Postgrex` και `Redix`, καθώς και τα `bcrypt_elixir` και `argon2_elixir`. Η Python χρησιμοποιεί τα `aiohttp` και `asyncpg`. Η PHP 8.6 εκτελεί το FrankenPHP σε λειτουργία worker με `PDO`. Η C# σε .NET 10 χρησιμοποιεί το ASP.NET Core Minimal API, το `Npgsql`, το `StackExchange.Redis`, το `BCrypt.Net` και το εγγενές `libargon2`. Η Java 25 χρησιμοποιεί το JDK `HttpServer` με εικονικά νήματα, το `HikariCP`, το `pgjdbc`, το `Jedis` και το `jBCrypt`. Η Dart 3.14 χρησιμοποιεί το `shelf` με 2 HTTP isolates σε κοινή θύρα, το `postgres` Pool, το `redis`, το `graphql_server2`, το `aws_client` για S3, το `shelf_multipart` και τα καθαρά Dart `argon2`/`bcrypt`/`cryptography`. Η Ruby 3.4 χρησιμοποιεί Sinatra σε Puma (2 εργαζόμενοι) με `pg`, `redis`, `graphql-ruby`, `jwt`, το επίσημο `aws-sdk-s3` και εγγενή gems `bcrypt`/`argon2`. Η Swift 6.2 χρησιμοποιεί Hummingbird σε SwiftNIO με `postgres-nio`, `valkey-swift`, `graphql-swift`, `grpc-swift`, `jwt-kit`, Soto S3 και FFI libargon2/libxcrypt για κατακερματισμό κωδικών. Πλήρη δέντρα βιβλιοθηκών βρίσκονται στο [`realworld/README.md`](realworld/README.md).

Το σενάριο `/media` στέλνει 256 KB στο MinIO RELEASE.2025-09-07 (`bench-s3`, εικόνα `elestio/minio:latest`, κάδος `bench`) μέσω τυπικού πελάτη S3 και εισάγει μεταδεδομένα στην PostgreSQL. Πελάτες: Bun.S3Client, AWS SDK σε Go/Node/Deno/C#/Java, rust-s3, ExAws.S3, boto3, aws-sdk-php. Οι βιβλιοθήκες χειρίζονται επίσης το JWT HS256 και το multipart `/upload`: golang-jwt, jsonwebtoken, libjwt, jose, Joken, PyJWT, firebase/php-jwt, Microsoft.IdentityModel, Nimbus; axum::Multipart, wardrobe, req.formData(), Plug.Parsers, Mime4j, busboy, aiohttp, MultipartReader. Η Kotlin μιλά με το Redis μέσω του `Jedis`· η Elixir υπολογίζει το fan-out μέσω των `Req`/`Finch`.

38 σενάρια: `db_read`, `db_write`, `db_join` (`GET /top-links`: JOIN των `links` και `link_stats`, 100 γραμμές με ταξινόμηση, δείκτης `link_stats(clicks DESC, link_id)`), `batch_write` (`POST /batch-write`: 20 γραμμές σε ένα INSERT πολλαπλών γραμμών με 40 παραμέτρους), `auth` (μία ροή: `GET /auth/token` υπογραφή HS256 → `GET /auth` επαλήθευση με `Bearer`, 2 κλήσεις HTTP), `upload` (multipart 2×100 KB), `media` (256 KB → S3 PUT + INSERT μεταδεδομένων στην PostgreSQL), `media_read` (GET έτοιμου αντικειμένου 256 KB από το MinIO), `stream` (1 MiB), `parse` (JSON από 2000 αντικείμενα, άθροισμα ελέγχου 999000), `large_json` (GET `/large-json`, JSON από 2000 αντικείμενα, απόκριση ~175 KB), `aggregate` (fan-out 3×75 ms), `cache_read` (Redis TTL 100 ms + singleflight), `cache_mixed` (50% των αιτημάτων πετυχαίνουν το θερμό κλειδί `code-0001`, 50% χάνουν σε 20 000 ψυχρά κλειδιά, Redis TTL 100 ms), `qr` (QR v2-M → PNG 1-bit 396×396), `password` (bcrypt cost 10), `argon2` (Argon2id m=16384 KiB, t=2, p=1, σημαφόρος 8), `mixed` (70% ανάγνωση / 15% ανάγνωση cache / 10% εγγραφή / 5% QR, c=64), `pipeline20` (20 SELECT σε ένα ερώτημα, `sum=531`), `transfer` (ταυτόχρονο `FOR UPDATE` σε 10 θερμούς λογαριασμούς), επιπλέον `hash`, `nested`, `sse`, `ws`, `grpc`, `grpc_unary`, `grpc_client_stream`, `delay`, `fortunes`, `compression`, `graphql`, `csv_import`, `csv_export`, `pg_types`, `range_scan`, `latency_floor`, `static_file` και `ws_broadcast`.

Μετρήσεις: RPS και p50/p95/p99 (loadgen c=64, warmup 1 s, μέτρηση 3 s, διάμεσος 3 εκτελέσεων· το argon2 χρησιμοποιεί warmup 2 s και μέτρηση 5 s), μέγιστη μνήμη anon και μνήμη μετά το φορτίο από το cgroup, CPU (`cpu.stat`: αξιοποίηση 2 vCPU, CPU ms/αίτημα, throttling), ψυχρή εκκίνηση, idle RAM, sweep σε συγχρονικότητα 100/500/1000 (warmup 1 s, μέτρηση 3 s) και step-load (βήματα RPS 1k→120k σε 2 s, SLA 100 ms): Max Clean RPS και Breaking Point (το πρώτο βήμα με >1% σφάλματα/αστοχία SLA). Η διασπορά μεταξύ εκτελέσεων δημοσιεύεται στο `realworld/results/summary.md` και στην αναφορά (`Run-to-run spread`)· οι παράμετροι παρακάμπτονται από τα `RW_RUNS`/`RW_DURATION`/`RW_WARMUP`/`RW_RAMP_DUR`.

### Micro / CLI (25 φόρτοι εργασίας)

`fib(38)`, `sieve 50M`, `hash` FNV-1a 64 MiB×4, `sha256` 64 MiB, `gzip` 200×64 KiB, `brotli` Brotli q4 συμπίεση+αποσυμπίεση 200×64 KiB, `regex` 100k×16, `sort` 2M u32, `alloc` 500k, `json` 100k, `msgpack` 200k, `spawn` 100k εργασίες, `dot` 4M float64, `lru` 500k, `ed25519` 10k υπογραφή+επαλήθευση, `base64` 64 KiB × 200 κωδικοποίηση+αποκωδικοποίηση, `html` επικύρωση UTF-8 + απόδραση HTML 64 KiB × 1000, `hmac` HMAC-SHA256 4 KiB × 20 000, `matmul` 120×120 float64 × 3, `aesgcm` AES-256-GCM 4 KiB × 20 000 κρυπτογράφηση+αποκρυπτογράφηση, `url` ανάλυση URL και query/form (8 URL + 4 σώματα φόρμας × 2000), `ndjson` ανάλυση ροής 850k γραμμών (65.34 MiB, άθροισμα ελέγχου `738462:313846546141:922703641`), `datetime`, `bigint`, `jsonschema`. Διάμεσος 5 εκτελέσεων· όλα τα αθροίσματα ελέγχου ταιριάζουν και στις 16 υλοποιήσεις (15 γλώσσες + Bun AOT). Κάθε φόρτος εργασίας εκτελείται μία φορά μέσα στη διεργασία, οπότε η JIT και η πρώτη κλήση εισέρχονται στον μετρημένο χρόνο. Η μέτρηση καλύπτει τη συμπεριφορά ψυχρού CLI. Η διασπορά σε 5 εκτελέσεις βρίσκεται στο `micro/results/summary.md` και στην αναφορά.

## Τι δείχνουν οι μετρήσεις

- Οι μεταγλωττισμένες στοίβες και οι χρόνοι εκτέλεσης JS βρίσκονται κοντά στις αναγνώσεις από τη βάση δεδομένων. Στην `db_read` προηγείται το Rust, ακολουθούμενο από Bun JIT, Bun AOT, Go. Στην `db_write` προηγείται το Kotlin. Στο sweep υψηλής συγχρονικότητας προηγούνται τα Bun JIT και Bun AOT. Στην `upload` προηγείται το Bun AOT, ακολουθούμενο από το Bun JIT και το Rust. Οι ακριβείς αριθμοί βρίσκονται στο `index.html` και στους πίνακες παρακάτω.
- Το Rust προηγείται στο `cache_mixed`, ακολουθούμενο από Bun JIT, Bun AOT, Java, C#. Οι ουρές λανθάνουσας κατάστασης αποκλίνουν αισθητά περισσότερο από την απόδοση. Περίπου τα μισά αιτήματα χάνουν την cache και πηγαίνουν στην PostgreSQL, ενώ τα υπόλοιπα πετυχαίνουν το hot key. Η PHP προστατεύει το hot key με κατανεμημένο κλείδωμα Redis μεταξύ των εργαζομένων της, οπότε κάθε αστοχία πληρώνει ένα ταξίδι δικτύου μετ' επιστροφής. Οι άλλες υλοποιήσεις χρησιμοποιούν singleflight μέσα στη διεργασία. Το Rust προηγείται στο `cache_read`, ακολουθούμενο από Deno, Bun JIT, Bun AOT. Αυτό το σενάριο εκτελέστηκε με κανένα σφάλμα.
- Το Rust προηγείται στο `mixed`, ακολουθούμενο από Bun AOT, Bun JIT, Go. Υπολογίζουμε την υποβάθμιση ουράς p99 ως τον λόγο του μικτού σεναρίου προς το απομονωμένο `db_read`. Τα C# και C++ παρουσιάζουν τη χαμηλότερη υποβάθμιση. Το Rust έχει τη χαμηλότερη idle RAM και το Go είναι δεύτερο. Το PHP έχει την υψηλότερη idle RAM.
- Το πρόγραμμα οδήγησης διαμορφώνει τα αποτελέσματα του `pipeline20`. Προηγείται το Go, ακολουθούμενο από C#, C++, Deno. Η ομάδα πρωτοπορίας στο `transfer` είναι σφιχτή: Java, Kotlin, PHP, Bun AOT, Rust. Το Ruby κλείνει την ομάδα. Το Bun AOT προηγείται στο `aggregate`. Τα PHP, Swift αποτελούν εκεί τη χαμηλότερη ομάδα.
- Το Argon2id εκτελεί hash και verify κάτω από έναν σημαφόρο. Προηγούνται τα Elixir, C#, ακολουθούμενα από Ruby, Bun AOT, Bun JIT. Το Dart κλείνει την ομάδα. Κάθε υλοποίηση παραμένει εντός του ορίου μνήμης για αυτό το φορτίο. Το Bun AOT παρουσιάζει τη χαμηλότερη μέγιστη μνήμη και το Ruby την υψηλότερη. Τα C#, Swift, Kotlin διατηρούν τη μεγαλύτερη μνήμη μετά το φορτίο. Το Rust διατηρεί τη μικρότερη. Η Python περιορίζει τις αρένες της μέσω του `MALLOC_ARENA_MAX=2`. Η Elixir χρησιμοποιεί το `argon2_elixir` με `m_cost=14`. Η Deno υπολογίζει το Argon2id σε 8 εργαζόμενους WASM. Αυτό το σενάριο εκτελέστηκε με παρουσιάστηκαν σφάλματα, οι ακριβείς αριθμοί βρίσκονται στην αναφορά.
- QR PNG: κάθε υλοποίηση υπολογίζει τον κώδικα QR και κωδικοποιεί το PNG η ίδια. Όλες οι υλοποιήσεις παράγουν πανομοιότυπα εικονοστοιχεία. Το Dart προηγείται στο σενάριο QR, ακολουθούμενο από Rust, Bun AOT, C++. Το PHP κλείνει την ομάδα. Το Elixir προηγείται στο bcrypt, ακολουθούμενο από Bun AOT, Bun JIT.
- Η C# σε .NET με Kestrel και Npgsql καταλαμβάνει τη δεύτερη θέση στο QR πίσω από τη Rust. Αυτή η στοίβα παραμένει στην ομάδα πρωτοπορίας στο auth και στο cache_read. Η C# ακολουθεί την Go στο `pipeline20`. Η C# παρουσιάζει τη χαμηλότερη υποβάθμιση ουράς στο `mixed` σε όλο το δείγμα. Η μέγιστη μνήμη της ανήκει στην ανώτερη ομάδα, ενώ η idle RAM παραμένει χαμηλή.
- Η Java σε εικονικά νήματα με το JDK HttpServer παραμένει στην ανώτερη ομάδα στο `mixed`, στο auth και στο sweep υψηλής συγχρονικότητας. Αυτή η στοίβα ανήκει στη χαμηλότερη ομάδα στο `pipeline20`. Η Java εκτελεί το Argon2id αισθητά πιο αργά από την ομάδα πρωτοπορίας. Το JVM χρησιμοποιεί σημαντική μνήμη idle και η ψυχρή εκκίνηση ανήκει στη βραδύτερη ομάδα σε αυτό το δείγμα.
- Η Deno στο `Deno.serve` με Rust/Hyper κατέχει τη δεύτερη θέση στο cache_read. Αυτή η στοίβα ανήκει στη χαμηλότερη ομάδα στο upload και στο QR. Η Deno υπολογίζει το Argon2id μέσω του `hash-wasm` σε 8 Web Workers και βρίσκεται στο κάτω μέρος της ομάδας Argon2id. Η Deno παρουσιάζει υψηλή idle RAM και η ψυχρή εκκίνηση ανήκει στη βραδύτερη ομάδα.
- Η Elixir σε Bandit και Plug με Postgrex και Redix προηγείται στο Argon2id και στο bcrypt. Αυτή η στοίβα κλείνει την ομάδα QR. Η Elixir ανήκει στη χαμηλότερη ομάδα στο `pipeline20` και στο parse. Τα NIF `bcrypt_elixir` και `argon2_elixir` εκτελούνται σε 8 dirty CPU schedulers. Η Elixir ανήκει στη βραδύτερη ομάδα στο micro.
- Η Bun AOT μεταγλωττίζει τον ίδιο κώδικα με το `bun compile --trim --no-compile-function-source --obfuscate` σε δύο διεργασίες. Η AOT χρησιμοποιεί λιγότερη idle RAM από την JIT. Η ψυχρή εκκίνηση της AOT ανήκει στην ομάδα ταχείας εκκίνησης. Η AOT ολοκληρώνει το micro γρηγορότερα από την JIT και χρησιμοποιεί περισσότερη μνήμη εκεί. Η AOT ανήκει στην ανώτερη ομάδα στο Argon2id και παρουσιάζει χαμηλή μέγιστη μνήμη για αυτό το σενάριο. Η AOT προηγείται της JIT στα εξής: db_write, auth, upload, media_read, large_json, parse, db_join, batch_write, transfer, mixed, qr. Η JIT προηγείται της AOT στα εξής: db_read, media, stream, cache_read, cache_mixed, pipeline20.
- Το JWT auth υπογράφει και επαληθεύει το HS256 σε 2 κλήσεις HTTP. Προηγείται το Rust, ακολουθούμενο από C++, Kotlin, Bun AOT, Bun JIT. Το Ruby κλείνει την ομάδα. Αυτό το σενάριο εκτελέστηκε με κανένα σφάλμα.
- Το σύνθετο SELECT με JOIN σε πολλές γραμμές συσκευάζει σφιχτά τα αποτελέσματα. Προηγείται το Python, ακολουθούμενο από Kotlin, Node, Java. Το Swift κλείνει την ομάδα. Το Java προηγείται στις ομαδικές εγγραφές, ενώ το PHP κλείνει εκείνη την ομάδα με μεγάλη διαφορά. Σφάλματα και στα δύο σενάρια: κανένα σφάλμα.
- Η ανάγνωση αποθηκευμένου αντικειμένου από το S3 συσκευάζει σφιχτά την ανώτερη ομάδα. Προηγείται το Bun AOT, ακολουθούμενο από Bun JIT, Java, C++, C#. Το C++ προηγείται στο μεγάλο JSON, ακολουθούμενο από Bun AOT, Bun JIT, Java. Το Elixir κλείνει την ομάδα JSON. Σφάλματα και στα δύο σενάρια: κανένα σφάλμα.
- Το C++ προηγείται στην ανάλυση URL και query/form. Η βραδύτερη ομάδα εδώ αποτελείται από το Ruby και το Elixir.
- Το PHP προηγείται στο base64. Το Rust προηγείται στην απόδραση HTML και στην επικύρωση UTF-8, ενώ η Elixir κλείνει εκείνη την ομάδα. Το Go προηγείται στο HMAC-SHA256. Το C++ προηγείται στον πολλαπλασιασμό πινάκων, ενώ η Python κλείνει την ομάδα με μεγάλη διαφορά.
- Το Go προηγείται στο AES-256-GCM. Η Deno κλείνει την ομάδα με μεγάλη διαφορά πίσω από τις άλλες υλοποιήσεις. Οι Go, OpenSSL, .NET, JVM και Bun χρησιμοποιούν υλικό AES. Το RustCrypto `aes-gcm` σε αυτή την κατασκευή στο arm64 ακολουθεί τη διαδρομή λογισμικού. Το άθροισμα ελέγχου ετικέτας ταίριαξε για κάθε υλοποίηση.
- Το Bun AOT προηγείται στο Brotli q4, ακολουθούμενο από το Bun JIT. Η Go κλείνει την ομάδα με μεγάλη διαφορά. Οι Bun και Bun AOT εκπέμπουν μεγαλύτερο συμπιεσμένο φορτίο από τις άλλες υλοποιήσεις. Το άθροισμα ελέγχου FNV-1a της αποσυμπιεσμένης εξόδου ταίριαξε για κάθε υλοποίηση. Οι Node και Deno περνούν από το `node:zlib`. Η Go χρησιμοποιεί τη θύρα `andybalholm/brotli` σε καθαρή Go χωρίς CGO και αυτή η υλοποίηση πληρώνει για τη διαδρομή λογισμικού.
- Το Bun AOT προηγείται στο gzip, ακολουθούμενο από τα Bun JIT και C#. Η Go κλείνει την ομάδα. Οι υλοποιήσεις ορίζουν ρητά το επίπεδο συμπίεσης όπου το API το επιτρέπει. Η C# χρησιμοποιεί μόνο το `CompressionLevel.Optimal`. Τα συμπιεσμένα μεγέθη ανά γλώσσα βρίσκονται στον πίνακα micro. Το άθροισμα ελέγχου FNV-1a της αποσυμπιεσμένης εξόδου ταίριαξε για κάθε υλοποίηση.
- Το MinIO λειτουργεί ως συμφόρηση στο `media`, οπότε η απόδοση των υλοποιήσεων συγκλίνει. Προηγείται η ομάδα Bun JIT, Bun AOT. Το PHP κλείνει την ομάδα. Κάθε υλοποίηση γράφει το ίδιο αντικείμενο στο `media`. Το Bun JIT παρουσιάζει τη χαμηλότερη CPU εφαρμογής ανά αίτημα. Οι πελάτες SDK προσθέτουν ένα αισθητό μερίδιο στη χρήση CPU. Αυτό το σενάριο εκτελέστηκε με κανένα σφάλμα.
- Το Rust παρουσιάζει το υψηλότερο καθαρό RPS στο step-load, ακολουθούμενο από τα Bun JIT, Go, Bun AOT. Το σημείο θραύσης πέφτει στο πρώτο βήμα όπου σφάλματα ή αργές αποκρίσεις υπερβαίνουν το όριο SLA. Το Ruby κλείνει τη λίστα καθαρού RPS σε αυτή την ομάδα.
- Micro σε Docker σε Linux VM: το Rust παρουσιάζει τον καλύτερο συνολικό χρόνο, ακολουθούμενο από τα Bun AOT, C++, Go. Το Dart κλείνει τη λίστα, προηγούμενο του οποίου είναι το Python. Πρωτοπόροι ανά φόρτο εργασίας: fib: C++, sieve: C++, regex: Bun AOT, sort: Bun AOT, json: Bun AOT, spawn: Bun AOT, ndjson: Bun AOT, alloc: C++, msgpack: Rust, lru: Swift, ed25519: Rust, gzip: Bun AOT, sha256: Bun AOT.

## Μη ισοδυναμίες που δεν εξομαλύνουμε

Ο πλήρης πίνακας βρίσκεται στα `index.html` / `index.ru.html` (`#method-diff`). Τα παρακάτω σημεία ονομάζουν άμεσα κάθε μη ισοδυναμία:

- **HTTP και εργαζόμενοι:** Η Go, η Rust και η Kotlin εκτελούν μία διεργασία σε 2 vCPU. Οι Node, Bun JIT, Python και Deno εκτελούν 2 εργαζόμενους ή διεργασίες. Η Elixir εκτελεί μία διεργασία. Η PHP εκτελεί 8 εργαζόμενους FrankenPHP. Η C# και η Java χρησιμοποιούν δεξαμενή νημάτων και εικονικά νήματα. Το μοντέλο εργαζομένων ανήκει στη στοίβα και διαμορφώνει ισχυρότερα την απόδοση και τις ουρές λανθάνουσας κατάστασης.
- **Cache singleflight:** Η Go, η Rust, η Kotlin, η Deno, η Elixir, η C# και η Java διατηρούν το singleflight μέσα στη διεργασία. Οι Node, Bun και Python διατηρούν χάρτη inflight ανά εργαζόμενο. Η PHP χρησιμοποιεί κατανεμημένο κλείδωμα Redis (`SET NX PX 2000`) με δημοσκόπηση. Το `cache_db_queries` μετρά τη διαφορά κατά μήκος των παραθύρων warmup και μέτρησης από την ενότητα μεθοδολογίας.
- **`pipeline20`:** Η Go χρησιμοποιεί το `pgx.Batch`. Η C# χρησιμοποιεί το `NpgsqlBatch`. Η C++ χρησιμοποιεί το pipeline του libpq μέσω του `PQenterPipelineMode` με προετοιμασμένη δήλωση. Η Rust χρησιμοποιεί το `try_join_all`. Οι Node, Bun και Deno δεσμεύουν συνδέσεις και συνδυάζουν υποσχέσεις με το `Promise.all`. Η Java και η Kotlin εκτελούν παράλληλα εικονικά νήματα και coroutines πάνω στο HikariCP. Η Elixir, η Python και η PHP εκτελούν ερωτήματα σειριακά ή μέσω δεξαμενής. Το σενάριο μετρά κάθε οδηγό στο δικό του στυλ pipeline.
- **Υποδοχές κρυπτογραφίας (`aesgcm`, `sha256`, `hmac`):** Οι Go, OpenSSL (συμπεριλαμβανομένης της C++), .NET, JVM και Bun δρομολογούν το AES και το SHA μέσω υλικών οδηγιών. Το RustCrypto `aes-gcm` στο arm64 ακολουθεί τη διαδρομή λογισμικού σε αυτή την κατασκευή. Η Rust κατασκευάζει το `sha2` με `asm`. Η PHP υπολογίζει μέσω της πρότυπης βιβλιοθήκης. Διατηρούμε αυτές τις εγγενείς υποδοχές κατά τη σύγκριση. Μια κοινή υποδοχή OpenSSL θα έκρυβε τις διαφορές πλατφόρμας υπό δοκιμή. Η Dart εκτελεί καθαρή κρυπτογραφία Dart (κατακερματισμοί package:crypto, AES-GCM/Ed25519 μέσω cryptography) χωρίς native bindings — διαδρομές λογισμικού παντού, χάσματα δεκάδων έως εκατοντάδων φορές πίσω από τις υλικές στοίβες AES/SHA. Η Ruby (εγγενές OpenSSL) και η Swift (swift-crypto/BoringSSL) τρέχουν επίσης εγγενείς διαδρομές.
- **Brotli/gzip:** Η Bun 1.5 παρέχει τον δικό της κωδικοποιητή Brotli σε Rust και εκπέμπει μεγαλύτερο αποτέλεσμα από τις άλλες στοίβες. Το `BrotliStream` της C# δεν υποστηρίζει ρητό q4 και χρησιμοποιεί το `CompressionLevel.Optimal`. Οι υλοποιήσεις ορίζουν ρητά επίπεδο gzip 6 όπου το API το επιτρέπει. Η Deno και η C# εξακολουθούν να παράγουν μεγέθη εξόδου gzip εκτός του εύρους των άλλων στοίβων.
- **JSON (`parse`, `large_json`, micro JSON/NDJSON), S3 SDK (`media`/`media_read`), βιβλιοθήκες JWT (`auth`), KDF (`argon2`/`password`), QR, regex, MessagePack, Ed25519/spawn:** Η σύγκριση χρησιμοποιεί τις βιβλιοθήκες πλατφόρμας κάθε οικοσυστήματος. Οι διαφορές σε API, buffer και κατανομές αποτελούν μέρος του αποτελέσματος.
- **`url`:** Η C# χρησιμοποιεί το `WebUtility.UrlDecode` για την αποκωδικοποίηση. Ο διαχωρισμός ζευγών και η μετατροπή `+` σε κενό παραμένουν χειρωνακτικά στην C#. Οι άλλες στοίβες χρησιμοποιούν τυπικούς αναλυτές φορμών.
- **`batch_write`:** μετά την ενοποίηση και οι 16 κάνουν ένα παραμετρικό INSERT πολλαπλών γραμμών σε 40 παραμέτρους χωρίς ρητή συναλλαγή· απομένουν μόνο η σύνταξη παραμέτρων (`$n`, `?`, `@pN`) και ο οδηγός.

## Ποια στοίβα κερδίζει πού

| Κλάση εργασίας / σενάριο | Ποιος κερδίζει στην τρέχουσα εκτέλεση | Ποιος πρέπει να την επιλέξει |
|---|---|---|
| Καθαρό I/O και βάσεις δεδομένων (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read 64.5k; **Bun JIT**: db_write 14.9k; **Rust**: cache_read 93.6k; **Rust**: auth 51.7k | Bun AOT/JIT: TypeScript/BFF με μέγιστο RPS; Rust/Go: προβλέψιμες ουρές, πυκνότητα μνήμης και γρήγορη ροή auth |
| Mixed 70/15/10/5 και ανθεκτικότητα ουράς | **Rust** 62.1k (υποβάθμιση 0.75×), **Bun AOT** 55.4k (0.79×), **Go** 51.6k (1.12×), **Bun JIT** 55.2k (0.74×) | Rust/Go: πυκνή παραγωγή; Bun: μέγιστη απόδοση σε χρόνο εκτέλεσης JS |
| SQL pipeline, stream, parse | **Go**: `pipeline20` 7 744 (p99 71 ms), stream 15.6k, parse 7.5k; C# `NpgsqlBatch` 6 613; Bun AOT parse 11.4k | Go: καθολικό backend I/O+CPU και επεξεργασία ροής |
| QR PNG, bcrypt, Argon2id | QR: **Dart** 51.9k, Rust 51.6k, Bun AOT 41.8k. Argon2id: **Elixir** 64.8 rps, C# 58.6, Ruby 58.2; bcrypt: Elixir 17.0, Bun AOT 15.6 | Rust/Elixir: QR/κρυπτογραφία/CPU; Bun: εγγενείς μονάδες password |
| Upload και Media S3+PG | Upload: **Bun AOT** 17.6k, Bun JIT 15.5k, Rust 14.7k; Media (MinIO 1 vCPU): **Bun JIT** 223, Bun AOT 223, Rust 203 RPS (εύρος 69–223) | Bun: upload/media; Rust/Go: γρήγορο multipart και προβλεψιμότητα |
| Step-load / σημείο θραύσης (SLA 100 ms) | **Rust** 70k→80k, Bun JIT 65k→70k, Go 60k→70k, Bun AOT 55k→65k, C++ 55k→60k, Java 40k→45k | Bun: μέγιστο RPS; Rust/Go: προβλέψιμη υποβάθμιση; τα PHP/Deno κορεσθούν νωρίτερα |
| Transfer FOR UPDATE (10 θερμοί λογαριασμοί) | **Java** 2 376, Kotlin 2 288, PHP 2 145, Bun AOT 2 001, Rust 1 952 | Rust/Go: παρεμφερές όριο κλειδώματος PostgreSQL; η παραλλαγή PHP FrankenPHP είναι ανταγωνιστική |
| Μνήμη και ψυχρή εκκίνηση | idle: **Rust** 2.3 MiB, Go 2.7 MiB, C++ 11.4 MiB, Bun AOT 13.3 MiB; cold start: Dart 113 ms (καλύτερη), Rust 137; QR peak Rust 33.2 MiB | Rust/Go/Kotlin: πυκνά pods K8s και αυστηρά όρια 512 MiB |
| Micro CPU/CLI (hyperfine wall) | **Rust** 2.210 δευτ., Bun AOT 2.477 δευτ., C++ 3.162 δευτ., Go 3.622 δευτ., C# 3.933 δευτ., Bun JIT 4.105 δευτ.; NDJSON Bun AOT 171 ms; αθροίσματα ελέγχου 25/25 | Bun AOT: CPU/CLI; Rust: προβλέψιμη CPU και μνήμη |
| Εταιρικές στοίβες | **C#**: auth 38.2k, cache_read 63.5k, QR 36.8k, pipeline20 6 613; **Java**: mixed 44.6k, sweep c=1000 42.7k, auth 33.2k | C#/.NET: Windows/Azure/K8s με ομάδα .NET; Java: υπάρχουσα υποδομή JVM |

### Ισοδυναμία πόρων (CPU × RAM, μικτό φορτίο, Rust = 1.0×)

Μέτρηση: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, δείκτης `√(CPU× · RAM×)` (χαμηλότερη τιμή: καλύτερη). Το post-load σημαίνει ανώνυμη μνήμη 2 δευτ. μετά το φορτίο. Η μέγιστη τιμή της Go περιλαμβάνει αρένες που διατηρούνται μετά το Argon2id.

| Στοίβα | CPU ms/αίτημα | CPU× | peak anon, MiB | RAM× | post, MiB | Δείκτης |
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

## Πορτρέτα στοίβων

| Στοίβα | Δυνατά σημεία | Αδυναμίες | Πού να χρησιμοποιηθεί |
|---|---|---|---|
| **Rust** (`axum` + `deadpool-postgres`) | Πρωτοπόρος στο auth, στο cache_read και στο cache_mixed. Πρωτοπόρος στο QR. Ισχυρός στο `mixed` και στο transfer. Καλύτερος συνολικός χρόνος στο micro. Χαμηλότερη idle RAM και ταχύτερη ψυχρή εκκίνηση στο δείγμα | Υψηλό κατώφλι εισόδου. Η ανάπτυξη είναι βραδύτερη από ό,τι στην Go | Πύλες, κρυπτογραφία, διαμεσολαβητές, πυκνά pods K8s με αυστηρά όρια RAM |
| **Go** (`net/http` + `pgx`) | Πρωτοπόρος στο `pipeline20`. Ισχυρό `mixed` με ομοιόμορφη ουρά. Ισχυρά stream και parse. Γρήγορη ψυχρή εκκίνηση | Η regex RE2 εκτελείται χωρίς backtracking. Το GC διατηρεί αρένες μετά το Argon2id | Καθολικό backend και μικροϋπηρεσίες με μικτό φορτίο I/O και CPU, CLI, επεξεργασία ροής |
| **Bun JIT** (`Bun.serve` + `Bun.sql`) | Πρωτοπόρος στο db_read και στο sweep υψηλής συγχρονικότητας. Ισχυρό media. Οι εγγενείς μονάδες καλύπτουν τα json, gzip, password, formData και S3Client | Η μνήμη idle βρίσκεται πάνω από τη Rust και την Go. Το Micro εκτελείται βραδύτερα από τη Rust και την Bun AOT. Η JIT παρουσιάζει αξιοσημείωτη διασπορά στο hash κάτω από φορτίο παρασκηνίου | BFF και API προσανατολισμένα στο I/O σε TypeScript μέσα στο ίδιο οικοσύστημα JS |
| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | Χαμηλή idle RAM και γρήγορη ψυχρή εκκίνηση. Ισχυρά upload και parse. Δεύτερος συνολικός χρόνος στο micro. Υστερεί της JIT στα εξής: db_read, media, stream, cache_read, cache_mixed, pipeline20 | Το μεταγλωττισμένο δυαδικό παραμένει μεγάλο και απαιτεί το `libstdc++`. Η χρήση μνήμης στο micro βρίσκεται πάνω από την JIT | CLI, εργαζόμενοι και ανάπτυξη edge όπου μετρά η ψυχρή εκκίνηση και η idle RAM. Η JIT διατηρεί τη θέση της για άλλες περιπτώσεις |
| **Kotlin** (`Ktor` + `HikariCP` + coroutines) | Ομοιόμορφο auth και cache_read. QR στο μεσαίο πεδίο. Τα Redis, S3, multipart και JWT χρησιμοποιούν την ίδια στοίβα με την Java, με coroutines αντί για νήματα | Ασθενή db_read, parse, aggregate και `pipeline20`. Το JVM διατηρεί σχεδόν όλη τη μνήμη μετά το φορτίο | Υπηρεσίες JVM σε Ktor σε ομάδες με στοίβα Java, όπου τα coroutines ταιριάζουν καλύτερα στον κώδικα από τα νήματα |
| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | Δεύτερη θέση στο cache_read. Ομοιόμορφα db_read και auth. Το `pipeline20` ανήκει στην ανώτερη ομάδα. Δική της υλοποίηση QR και PNG | Το upload και το QR ανήκουν στη χαμηλότερη ομάδα. Μία διεργασία `Deno.serve` περιορίζει τον παραλληλισμό. Το Argon2id σε WASM `hash-wasm` βρίσκεται στο κάτω μέρος και παρουσιάζει υψηλή μέγιστη μνήμη | Υπηρεσίες TS και JS σε σύγχρονο χρόνο εκτέλεσης με HTTP Rust/Hyper μέσα στο οικοσύστημα npm |
| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | Ισχυρά db_read και auth για στοίβα BEAM. Πρωτοπόρος στο Argon2id και στο bcrypt. Μέτρια idle RAM | Το upload μέσω του Plug.Parsers ανήκει στη χαμηλότερη ομάδα. Το parse, το QR και το `pipeline20` ανήκουν στη χαμηλότερη ομάδα. Το Micro βρίσκεται κοντά στον πάτο ως προς χρόνο και μνήμη | Υπηρεσίες BEAM με ταυτόχρονο I/O. Η βαριά εργασία CPU και JSON ταιριάζει καλύτερα σε NIF ή θύρα |
| **Node.js** (`node:http` + `postgres.js`) | Σταθερό I/O και cache με ισχυρό cache_read. Ομοιόμορφο `pipeline20`. Ώριμο οικοσύστημα npm | Η idle RAM ανήκει στην ανώτερη ομάδα. Η ουρά πλαταίνει σε υψηλή συγχρονικότητα. Το `mixed` ανήκει στη χαμηλότερη ομάδα. Το LRU στο micro ανήκει στη βραδύτερη ομάδα | Κλασικές υπηρεσίες web και BFF όπου η υποστήριξη npm και LTS μετρά περισσότερο από την εξοικονόμηση μνήμης |
| **PHP 8.4** (FrankenPHP worker) | Η λειτουργία worker με PDO παρουσιάζει ανταγωνιστικό transfer. Το `pipeline20` ανήκει στη μεσαία ομάδα με ομοιόμορφη ουρά | Οι εγγραφές στη βάση δεδομένων ανήκουν στη χαμηλότερη ομάδα. Το aggregate κλείνει την ομάδα. Η idle RAM φτάνει το υψηλότερο επίπεδο στο δείγμα και η ψυχρή εκκίνηση είναι αργή | Υπάρχουσες εφαρμογές web και API με λογική συναλλαγών. Η μετάβαση στο FrankenPHP αποφεύγει εδώ την επαναγραφή |
| **Python** (`aiohttp` + `asyncpg`) | Ισχυρό aggregate για ερμηνευόμενη στοίβα. Το Argon2id ανήκει στο ανώτερο μέσο της ομάδας. Το SHA-256 στο micro ανήκει στην ομάδα ταχείας εκτέλεσης | Η μνήμη idle και μέγιστη ανήκουν στην ανώτερη ομάδα. Η ψυχρή εκκίνηση είναι αργή. Το Micro κλείνει τη λίστα χρόνου. Η ουρά στο sweep φτάνει το πλατύτερο επίπεδο στο δείγμα | Κόλλα AI και ML, ενορχήστρωση API, υπηρεσίες με βαριά εργασία σε βιβλιοθήκες C και Rust |
| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | Δεύτερη θέση στο QR. Ισχυρά auth και cache_read. Το `pipeline20` ακολουθεί την Go. Χαμηλή υποβάθμιση ουράς στο `mixed`. Το Micro ανήκει στην ομάδα ταχείας εκτέλεσης | Το db_read ανήκει στο κατώτερο μέσο της ομάδας. Η μέγιστη μνήμη ανήκει στην ανώτερη ομάδα. Η ψυχρή εκκίνηση είναι βραδύτερη από την Go και τη Rust | Εταιρικό backend σε Windows, Azure και Kubernetes σε ομάδες με έτοιμη στοίβα .NET |
| **Java 25** (`HttpServer` + virtual threads) | Ισχυρό `mixed` με ομοιόμορφο auth. Ισχυρό db_read. Η απόδοση sweep υψηλής συγχρονικότητας ανήκει στην ανώτερη ομάδα | Η idle RAM, η μέγιστη μνήμη και η ψυχρή εκκίνηση ανήκουν στην ανώτερη ή βραδύτερη ομάδα του δείγματος. Το `pipeline20` ανήκει στη χαμηλότερη ομάδα. Ο χρόνος CPU στο micro είναι υψηλός | Εταιρικές υπηρεσίες JVM. Τα εικονικά νήματα εξομαλύνουν το μικτό και ταυτόχρονο I/O με κόστος τη μνήμη JVM |
| **C++** (`Drogon` + `libpq` + `hiredis`) | Ισχυρά db_read, auth και db_write. Δεύτερη θέση στο QR. Ισχυρό `mixed` με χαμηλή υποβάθμιση ουράς. Το Micro ανήκει στην ταχύτερη ομάδα. Χαμηλή idle RAM | Τα Drogon, async ORM, Redis, HttpClient και η libpq pipeline απαιτούν χειρωνακτική εργασία. Το Multipart και το S3 SigV4 παραμένουν χειρογράφητα. Τα σενάρια CPU και CLI εκτελούνται ασθενέστερα από τα σενάρια I/O | Πύλες συστήματος, διαμεσολαβητές και υπηρεσίες υψηλού φορτίου όπου η C++ ταιριάζει στη διεργασία |

## Πρακτικός κανόνας επιλογής

- Τα πυκνά pods και ένας χαμηλός λογαριασμός cloud δείχνουν προς τη Rust. Αυτή η στοίβα προηγείται στο QR, στο `mixed` και στο cache_read. Η Rust παρουσιάζει τη χαμηλότερη idle RAM στο δείγμα. Οι ακριβείς τιμές βρίσκονται στους πίνακες της αναφοράς.
- Η Go κρατά ένα μικτό φορτίο σε ρόλο καθολικού backend. Αυτή η στοίβα προηγείται στο `pipeline20`. Το stream και το parse ανήκουν στα ισχυρά σενάρια για την Go.
- Μια ομάδα TypeScript με φορτίο I/O κοιτάζει την Bun. Η JIT προηγείται στο db_read και στο sweep υψηλής συγχρονικότητας. Η AOT προηγείται στο upload και παρουσιάζει χαμηλή idle RAM. Η AOT προσπερνά την JIT στο transfer.
- Ένα υπάρχον έργο Python ή PHP δεν χρειάζεται επαναγραφή για εργασία CRUD. Η Python κερδίζει από τη μετακίνηση βαριάς εργασίας σε εγγενείς μονάδες C και Rust. Η PHP κερδίζει από μετάβαση στη λειτουργία worker του FrankenPHP.
- Μια εταιρική ομάδα με υποδομή .NET επιλέγει C#. Αυτή η στοίβα κατέχει τη δεύτερη θέση στο QR πίσω από τη Rust. Το auth και το cache_read ανήκουν στην ομάδα πρωτοπορίας για την C#.
- Μια εταιρεία με υποδομή JVM επιλέγει Java όταν μετρά το μικτό και ταυτόχρονο I/O. Τα εικονικά νήματα εξομαλύνουν το φορτίο `mixed`. Η μνήμη JVM αποτελεί το τίμημα για αυτή τη συμπεριφορά.
- Ένας χρόνος εκτέλεσης TypeScript με `Deno.serve` σε Rust/Hyper ταιριάζει σε ομάδες μέσα στο οικοσύστημα npm. Το cache_read ανήκει στα ισχυρά σενάρια για την Deno. Το upload, το QR και το Argon2id ανήκουν στη βραδύτερη ομάδα.
- Μια στοίβα BEAM σε Bandit, Plug, Postgrex, Redix, Joken και Req ταιριάζει σε υπηρεσίες με ταυτόχρονο I/O. Η Elixir προηγείται στο Argon2id. Το upload, το parse και το QR ανήκουν στη χαμηλότερη ομάδα.
- Το ανώτατο όριο σε CPU και μνήμη προέρχεται από την C++ με Drogon. Αυτή η στοίβα εκτελείται ισχυρά στο db_read και στο auth. Η χειρωνακτική εργασία μνήμης, οδηγών και κατασκευής αποτελεί το τίμημα.
- Οι ομάδες επιλέγουν το Node.js όταν η ωριμότητα του οικοσυστήματος και η υποστήριξη LTS υπερτερούν της χρήσης μνήμης και των πλατιών ουρών σε υψηλή συγχρονικότητα.
- Το Kotlin ταιριάζει σε υπηρεσίες JVM σε Ktor σε ομάδες με έτοιμη στοίβα Java. Τα coroutines απλοποιούν τον ταυτόχρονο κώδικα σε αυτές τις υπηρεσίες.

## Μεθοδολογία και περιορισμοί

- Ένα μηχάνημα (Apple M1 Pro). Στο realworld Docker/OrbStack, η εφαρμογή 2 vCPU / 512 MiB, η PostgreSQL 17 2 vCPU / 1 GiB, το Redis 1 vCPU / 256 MiB και το MinIO S3 1 vCPU / 256 MiB. Το Micro εκτελείται είτε στον οικοδεσπότη είτε σε κοντέινερ Linux της Docker VM (`--docker`, χωρίς όρια cgroup).
- Η διασπορά μεταξύ εκτελέσεων σε ορισμένα σενάρια φτάνει δεκάδες ποσοστά (βλ. `Run-to-run spread` στη σύνοψη/αναφορά). Το φορτίο παρασκηνίου του οικοδεσπότη ή της VM επηρεάζει τις ουρές και τον προγραμματιστή (για παράδειγμα, το Bun JIT hash στο micro).
- Όλες οι εξέδρες επαληθεύουν τα ίδια συμβόλαια και αθροίσματα ελέγχου. Λεπτομέρειες, επιφυλάξεις και πλήρεις πίνακες βρίσκονται στα [`realworld/README.md`](realworld/README.md), [`micro/README.md`](micro/README.md), [`index.html`](index.html) και `*/results/`.

## Προσθήκη γλώσσας

Το μητρώο είναι το `langs.json` στη ρίζα του αποθετηρίου: μία καταχώριση ανά υλοποίηση (id, όνομα εμφάνισης, χρώματα, σήμα χρόνου εκτέλεσης, κατάλογος εφαρμογής, εντολή micro, γραμμή πίνακα στοίβας και στις δύο γλώσσες). Όλα τα άλλα παράγονται από αυτό: λίστες γλωσσών και κατασκευές εικόνων στους δρομολογητές, ονόματα/χρώματα/σήματα στην αναφορά, πίνακες ονομάτων στο README.

Για να προσθέσετε μια γλώσσα:

1. Προσθέστε την καταχώριση στο `langs.json`.
2. Προσθέστε την εφαρμογή κάτω από το `realworld/apps/<dir>` με ένα `Dockerfile` (ή ορίστε το `dockerfile` στο μητρώο).
3. Προσθέστε πηγές `micro/compute/<dir>` και ένα μπλοκ κατασκευής στο `micro/run.py` (οι κατασκευές είναι ειδικές για κάθε εργαλειοσύστημα και παραμένουν χειρωνακτικές).
4. Προαιρετικά προσθέστε πεζογραφία ανά γλώσσα: τη σημείωση στοίβας στην αναφορά, το πορτρέτο στη γεννήτρια του ριζικού README.

Δεν χρειάζεται να επεξεργαστούν άλλα αρχεία για να εμφανιστεί η γλώσσα στους δρομολογητές, τις αναφορές, τα χρώματα, τα σήματα και τους πίνακες στοίβας.
