# Micro/CLI benchmark: Go, Rust, Kotlin, C++, Node, Bun JIT, Bun AOT, Deno, Elixir, Python, PHP, C#, Java, Dart, Ruby, Swift

[English](README.md) | [Русский](README.ru.md) | **Ελληνικά** | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

Αυτό το benchmark μετρά εργασία CPU και CLI σε 25 πανομοιότυπα workloads. Το hyperfine συλλέγει τις μετρήσεις διεργασιών. Εκτελέστε το benchmark τοπικά ή σε κοντέινερ Linux με `--docker`. Ένα Mac χρειάζεται μόνο Docker για τη λειτουργία κοντέινερ. Το `../realworld` καλύπτει εργασία HTTP, βάσεων δεδομένων και δικτύου.

Γλώσσες και βιβλιοθήκες: Go, Rust, Kotlin 2.5 (`kotlinx.serialization`, JVM stdlib, Jackson msgpack, `brotli4j`), C++ (`g++ 14`, OpenSSL, zlib, `libbrotli`, PCRE2, RapidJSON, `msgpack-cxx`), Node, Bun JIT, Bun AOT (`bun compile --trim --no-compile-function-source --obfuscate` 1.5.0, το ίδιο `compute/bun/bench.ts`), Deno 2.9 (`node:crypto`/`node:zlib`, npm `@msgpack/msgpack`), Elixir 1.19 (ενσωματωμένο `JSON`, `:crypto` Ed25519/GCM, NIF `:brotli`, `Msgpax`), Python 3 (`msgpack`, `cryptography`, `brotli`), PHP 8.x (CLI, opcache+JIT, `ext-msgpack`, `ext-brotli`), C# / .NET 10 (BouncyCastle για Ed25519, `BrotliStream`, MessagePack-CSharp), Java 25 (BouncyCastle Ed25519, `brotli4j`, Jackson και `jackson-dataformat-msgpack`, virtual threads), Dart 3.14 (κατακερματισμοί `package:crypto`, `cryptography` AES-GCM/Ed25519, `msgpack_dart`, AOT μέσω `dart compile exe`), Ruby 3.4 (`openssl` crypto, `msgpack`, `json_schemer`, `brotli`), Swift 6.2 (`swift-crypto`, `swift-msgpack`, `swift-json-schema`, `BigInt`, AOT μέσω `swift build -c release`). Για τοπική εκτέλεση χρειάζεστε `brew install php hyperfine`, το .NET 10 SDK και JDK 25/Maven· διατηρήστε την PHP στο PATH και εκτελείτε την Python μέσω `python3`. Η λειτουργία Docker δεν χρειάζεται τοπικές εργαλειοθήκες.

## Δομή

Κάθε γλώσσα διατηρεί τον κώδικά της στον δικό της φάκελο `compute/<language>/`. Κάθε φάκελος φέρει το ίδιο σύνολο workloads:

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
  bin/       # χτισμένα δυαδικά Go/Kotlin (δεν κρατούνται στο git)
  results/   # summary.md, raw.json, hyperfine.json, hyperfine-*.json
  package.json, node_modules/  # @msgpack/msgpack για Node/Bun JIT/Bun AOT (bun install)
  .venv/     # προαιρετικό: python3 -m venv .venv && .venv/bin/pip install msgpack
  run.py     # χτίσιμο + εκτέλεση + επαλήθευση checksum + summary
  Dockerfile # 16 στόχοι (go/rust/kotlin/node/bun/bun-aot/deno/elixir/python/php/csharp/java/cpp/dart/ruby/swift) + hyperfine 2.0.0
  .dockerignore
  README.md
```

## Workloads

- `fib`: αναδρομικό `fib(38)`.
- `sieve`: κόσκινο του Ερατοσθένη έως 50 000 000.
- `hash`: FNV-1a (32-bit) σε 64 MiB × 4 περάσματα.
- `sha256`: SHA-256 σε 64 MiB (Rust `sha2` με `asm`, Go `crypto/sha256`, C++ OpenSSL, JS `node:crypto`).
- `gzip`: 200× gzip+gunzip σε 64 KiB.
- `brotli`: 200× συμπίεση+αποσυμπίεση Brotli q4 σε 64 KiB (C++: `libbrotli`) (το ίδιο επαναλαμβανόμενο κείμενο όπως στο `gzip`), `lgwin=22`, γενικά: Go `andybalholm/brotli` (καθαρό Go, χωρίς CGO: η διάμεσός του αντανακλά την καθαρή διαδρομή Go), crate `brotli` της Rust, Kotlin (JVM) `brotli4j`, Node/Deno `node:zlib` (libbrotli), Bun: δική της υλοποίηση, Elixir `:brotli` NIF (C), πακέτο `brotli` της Python (C), επέκταση `brotli` της PHP (C), C# `BrotliStream` (.NET), Java `brotli4j` (native libbrotli)· checksum FNV-1a της αποσυμπιεσμένης εξόδου `1002184871:13107200`, το συμπιεσμένο μέγεθος πηγαίνει στο πεδίο `size`. Η Bun και η Bun AOT γράφουν μεγαλύτερη συμπιεσμένη έξοδο σε αυτή την είσοδο από τις άλλες υλοποιήσεις. Το `../index.html` δίνει συμπιεσμένα μεγέθη για κάθε γλώσσα.
- `regex`: 100 000 × 16 έλεγχοι email.
- `sort`: ταξινόμηση 2 000 000 u32 (xorshift32, ντετερμινιστικό).
- `alloc`: 500 000 εγγραφές `{id, v}`, χτίσιμο+άθροισμα επαναλαμβάνεται 10 φορές (checksum από ένα χτίσιμο).
- `json`: 100 000 × ανάλυση+σειριοποίηση σε DOM/δυναμικό μοντέλο σε όλες τις 16: Go `goccy/go-json` σε `map[string]any`, C++ RapidJSON, Rust `serde_json::Value`, Kotlin `kotlinx.serialization` JsonElement, C# `JsonDocument`/`JsonElement`, Java Jackson `JsonNode`, Node/Bun JIT/Bun AOT/Deno `JSON.parse/stringify`, Python `json`, PHP `json_decode/encode`, Elixir ενσωματωμένο `JSON`· `hash`: χειροκίνητος βρόχος FNV-1a 32-bit σε όλες τις 16 (PHP χωρίς native `hash_init`), `gzip` στην Kotlin (JVM) είναι `Gzip6OutputStream` (επίπεδο 6).
- `msgpack`: 200 000 × αποκωδικοποίηση+κωδικοποίηση του ίδιου φορτίου σε MessagePack (Go `vmihailenco/msgpack/v5`, C++ `msgpack-cxx`, Rust `rmp-serde`, Node/Bun JIT/Deno `@msgpack/msgpack`, Python `msgpack`, C# `MessagePack` (MessagePack-CSharp), Java `jackson-dataformat-msgpack` (Jackson πάνω στο `msgpack-core`), Elixir `Msgpax`, PHP `ext-msgpack` (PECL), Kotlin Jackson msgpack). Το checksum περιλαμβάνει το μήκος του κωδικοποιημένου απομονωτή: πρέπει να είναι το ίδιο (142 bytes).
- `spawn`: 100 000 ελαφριές εργασίες, καθεμία υπολογίζει `(i*31+7) % 1000`, τα αποτελέσματα συλλέγονται μέσω καναλιού/ουράς/promises (`49950000`): Go: goroutines + buffered chan· Rust: Tokio `spawn` + `mpsc`· Node/Bun JIT/Deno: 100k promises μικροεργασιών· Elixir: 100k διεργασίες `spawn` + μηνύματα· Python: `asyncio.gather` 100k coroutines· PHP: 100k generators· Kotlin: 100k coroutines async/await (`Dispatchers.Default`)· C++: 4 νήματα OS + ουρά 100k εργασιών σωρού (`new/delete` + mutex/cond).
- `dot`: γινόμενο με σημείο float64 σε 4 000 000 στοιχεία (`a[i]=(i%1024)*0.5`, `b[i]=((i*31+7)%1024)*0.25`), οι πίνακες προετοιμάζονται πριν τον χρονομετρητή, ο χρονισμένος βρόχος επαναλαμβάνεται 5 φορές (checksum από ένα γινόμενο)· τα αθροίσματα είναι ακριβή σε δυαδικά κλάσματα, checksum = `round(sum*8) = 1058808434432`· Go/Rust/Kotlin: `DoubleArray`/Vec, JS: `Float64Array`, Python: `array('d')`, PHP: arrays.
- `lru`: κρυφή μνήμη LRU σε 500 000 λειτουργίες (capacity 4096, κλειδιά 0..99 999, xorshift32): Go: map + δείκτες, Rust: HashMap + αρένα δεικτών, Kotlin: δικό της hash ανοιχτής διευθυνσιοδότησης + δείκτες (διαγραφή backward-shift), Node/Bun JIT/Deno: `Map` (delete+set), Python: `OrderedDict`, PHP: διατεταγμένος πίνακας· το checksum είναι το άθροισμα χτυπημάτων και εξώσεων (`247706353`).
- `ed25519`: 10 000 × sign+verify (seed `0x00..0x1f`, msg 64 bytes `(i*7+3)&0xff`, checksum = πρώτα 4 bytes της υπογραφής BE = `1830844481`): Go `crypto/ed25519`, C++ OpenSSL EVP, Rust `ed25519-dalek`, Kotlin (JVM) `EdEC`/`EdDSA`, Node/Bun JIT/Deno `node:crypto` (OpenSSL), Python `cryptography`, PHP `sodium_crypto_sign_*` (libsodium)· Elixir: `:crypto` (`eddsa`/`ed25519`).
- `base64`: 64 KiB × 200 κύκλοι encode+decode (`(i*31+7)&0xff`, 65536 bytes): Go, Node, Bun, Deno, Python, PHP, C#, Java, Kotlin και Elixir χρησιμοποιούν ενσωματωμένους κωδικοποιητές, στη Rust: το crate `base64` (όχι στο std), στην C++: δικόν της κωδικοποιητή· checksum `17550000`.
- `html`: 64 KiB × 1000: επαλήθευση UTF-8 με τον ενσωματωμένο επικυρωτή (C++: χειροποίητος επικυρωτής) και διαφυγή HTML `& < > " '` γίνεται `&amp; &lt; &gt; &quot; &#39;`· η είσοδος χτίζεται από μοτίβο 32-byte με κυριλλικά και emoji· checksum FNV-1a `4285275589`.
- `hmac`: 20 000 × HMAC-SHA256 σε μήνυμα 4 KiB με κλειδί 32-byte· η Rust χρησιμοποιεί τα crates `hmac` και `sha2`, C++: OpenSSL HMAC, οι υπόλοιπες: stdlib/crypto· checksum `ca51e70e321cefcc85acbd2f20b0d146bf6103393ab75ade8a720720bbb5d758`.
- `matmul`: 120×120 float64 × 3 επαναλήψεις, απλή σειρά i-j-k χωρίς BLAS· checksum στρογγυλεμένο σε 1e-3: `430443408`.
- `aesgcm`: 20 000 × AES-256-GCM σε μήνυμα 4 KiB με AAD `bench-aad-000001`: κρυπτογράφηση+αποκρυπτογράφηση, κάθε μήνυμα έχει δικό του nonce (πρώτα 8 bytes σταθερά, τελευταία 4: μετρητής big-endian)· Go `crypto/aes` + `crypto/cipher`, C++ OpenSSL EVP, Rust `ring` (AES-GCM με επιτάχυνση υλικού ARMv8), Kotlin (JVM) `Cipher` (SunJCE), JS `node:crypto`, Elixir `:crypto`, Python `cryptography`, PHP `openssl_encrypt`, C# `AesGcm`, Java `Cipher`· checksum ετικέτας `041425e5d64b21002ec65e68d1ad38fc`.
- `url`: 2000 επαναλήψεις σε 8 URL και 4 σώματα `application/x-www-form-urlencoded`: ανάλυση scheme, host, port, path και query, συν αποκωδικοποίηση `%XX` και `+` σε κλειδιά και τιμές (συμπεριλαμβανομένων UTF-8 `%D0%BF…` και emoji)· checksum `136780000`. Go `net/url`, C++ δικόν της αναλυτής, crate `url` της Rust, JS `URL`/`URLSearchParams`, Elixir `URI.query_decoder`, Python `urllib.parse`, PHP `parse_url`/`parse_str`, C# `Uri` + χειροκίνητο form-decode, Java `URI` + `URLDecoder`, Kotlin (JVM) `URI` + `URLDecoder`.
- `ndjson`: ανάλυση ροής του `data/events.ndjson` (850 000 γραμμές· το παραγόμενο αρχείο διαφέρει σε μέγεθος από τη μορφή της προδιαγραφής· το `run.py` το παράγει μία φορά): ανάγνωση γραμμή προς γραμμή (απομονωτής 64 KiB) + αναλυτής JSON, φίλτρο `ok == true && status < 500`, συγκεντρώσεις `matched:id_sum:lat_sum_x100` (`round(latency_ms*100)`)· πραγματικό checksum για αυτόν τον γεννήτορα `738462:313846546141:922703641` (ίδιο σε όλες τις 16 υλοποιήσεις· το `...5792108...706019` της προδιαγραφής δεν συμφωνεί με αυτόν τον γεννήτορα)· κάθε υλοποίηση κάνει ροή στο αρχείο και το διαβάζει γραμμή προς γραμμή. Go: `bufio.Scanner` + `goccy/go-json` σε `map[string]any`· Rust: `BufReader::read_line` + `serde_json::Value`· Kotlin: `bufferedReader` + `kotlinx.serialization` JsonElement· Node: `createReadStream` + `readline`· Bun JIT και Bun AOT: `Bun.file().stream()` + `readline`· Deno: `Deno.open` + ανάλυση γραμμών σε ροή· Elixir: `File.stream!` + ενσωματωμένο `JSON`· Python: `for line in open(path,'rb')`· PHP: `fgets` + `json_decode`· C#: απομονωμένος αναγνώστης γραμμών + `JsonDocument.Parse` (DOM ανά γραμμή)· Java: `BufferedReader` + Jackson `ObjectMapper.readTree` (DOM ανά γραμμή), C++: `std::getline` + RapidJSON.
- `datetime`: Κύκλος μορφοποίησης+ανάλυσης ISO8601, 10000 χρονικές σημάνσεις (`1700000000+i*10007`)· άθροισμα ελέγχου `17500299965000`.
- `bigint`: 2000! σε αυθαίρετη ακρίβεια, mod 1000000007· άθροισμα ελέγχου `100292593`.
- `jsonschema`: 2000 έγγραφα έναντι σταθερού σχήματος (400 έγκυρα)· άθροισμα ελέγχου `400`.

## Πώς να διαβάσετε τον κώδικα

Το `micro/compute/<language>/` είναι διατεταγμένο με τον ίδιο τρόπο:

- Είσοδος: `main.go` / `main.rs` / `Main.kt` / `bench.ts` / `bench.exs` / `bench.py` / `bench.php` / `Program.cs` / `Bench.java`: διαβάζει `MICRO_ONLY`, εκτελεί τα 25 workloads με τη σειρά και τυπώνει μία γραμμή JSON (`bench`, `ms`, `checksum`, `size`).
- `math`: `fib`, `sieve`, `dot`, `lru`, `matmul`, `bigint`.
- `crypto`: `fnv1a` (`hash`), `ed25519`, `hmac`, `aesgcm`· η είσοδος καλεί επίσης απευθείας `sha256` όπου το χρειάζεται ένα workload.
- `text`: `regex`, `json`, `msgpack`, `base64`, `html`, `url`, `ndjson`, `datetime` και `jsonschema` και οι σταθερές εισόδου τους.
- `compression`: `gzip`, `brotli`.
- `runtime`: `sort`, `alloc`, `spawn`.

Τα ονόματα αρχείων αποφεύγουν περιορισμούς γλωσσών. Η Python χρησιμοποιεί `math_bench.py` και `compression_bench.py` και έτσι αποφεύγει την επισκίαση της τυπικής βιβλιοθήκης. Η Java χρησιμοποιεί `MathBench` και `RuntimeBench` και έτσι αποφεύγει τη σύγκρουση με `java.lang.Math` και `Runtime`. Η C# χρησιμοποιεί `Program`, `Math`, `Crypto`, `Text`, `Compression` και `Runtime`. Το έργο C# `bench.csproj` παραλαμβάνει κάθε αρχείο `*.cs`.

## Εκτέλεση

```sh
cd ~/Development/benchmarks/micro
python3 run.py                              # τοπικά: χτίσιμο + 5 μετρήσεις + hyperfine
python3 run.py --docker                     # τα πάντα σε κοντέινερ Linux, δεν χρειάζονται τοπικές εργαλειοθήκες
python3 run.py --docker --langs go --hyperfine  # έλεγχος hyperfine στο κοντέινερ
python3 run.py --only ndjson --langs go     # επαυξητικά: μόνο επιλεγμένα workloads/γλώσσες
python3 run.py --docker --only ndjson --langs go  # το ίδιο σε Docker (εικόνες micro-<lang>)
python3 run.py --langs python --hyperfine   # επαναϋπολογισμός hyperfine μόνο για τη γλώσσα
COMPUTE_RUNS=3 python3 run.py
```

Λειτουργία Docker (`--docker` ή `MICRO_DOCKER=1`· `--local` επιβάλλει τοπική): το `run.py` χτίζει εικόνες `micro-<lang>` από `micro/Dockerfile` (`--target <lang>`, `--rebuild` προσθέτει `--no-cache`), μέσα: Go 1.27, Rust 1.100 (`lto`), Kotlin 2.5 (JVM 25, Jackson + brotli4j), C++ (g++ 15, OpenSSL, zlib, libbrotli, PCRE2, RapidJSON, msgpack-cxx), Node 26 + `@msgpack/msgpack`, Bun JIT 1 + `@msgpack/msgpack`, Bun AOT 1.5 (`bun compile --trim --no-compile-function-source --obfuscate` χτίζει το δυαδικό AOT, runtime `alpine:3.20` + `libstdc++`/`libgcc`), Deno 2.9.10 + `@msgpack/msgpack`, Elixir 1.19 (alpine, `Msgpax` και NIF `brotli` μέσω Mix), Python 3.15 + `msgpack`/`cryptography`/`brotli`, FrankenPHP PHP 8.6 (opcache+JIT, sodium, `ext-msgpack`, `ext-brotli`), .NET 10 SDK/Runtime + BouncyCastle + MessagePack-CSharp, JDK 25 (χτίσιμο Maven, runtime JRE temurin, Jackson MessagePack), Dart 3.14 (AOT `dart compile exe`), Ruby 3.4, Swift 6.2 (AOT `swift build -c release`) και hyperfine 2.0.0· το `run.py` προσαρτά το `data/events.ndjson` μόνο για ανάγνωση στο `/data/events.ndjson`. Η υπολογιστική εργασία και το hyperfine εκτελούνται μέσα σε κοντέινερ (το hyperfine γράφει `results/hyperfine-<lang>.json` μέσω της προσαρτήσεως bind-mount `/results`· το run.py ξεκινά το κοντέινερ με `--user` του κεντρικού υπολογιστή ώστε τα αρχεία να παραμένουν προσβάσιμα). Το `run.py` υπολογίζει διαμέσους και συγχωνεύει ακατέργαστα αποτελέσματα με τον ίδιο τρόπο και στις δύο λειτουργίες. Γράφει `mode: docker` ή `local host` στο `results/raw.json` και `summary.md`. Χρειάζεστε μόνο `docker` και `python3`.

Επαυξητική λειτουργία (`--only a,b`, `--langs x,y`): οι υλοποιήσεις διαβάζουν `MICRO_ONLY` και παραλείπουν μη επιλεγμένα workloads. Το `run.py` συγχωνεύει τα αποτελέσματα 5 εκτελέσεων γραμμή προς γραμμή στο `results/raw.json` και διατηρεί παλιά benches και γλώσσες. Επαναϋπολογίζει διαμέσους από τα συγχωνευμένα ακατέργαστα δεδομένα και ενημερώνει αυτόματα `summary.md` και `../index.html`. Το `hyperfine` μετρά όλο το υπολογιστικό σύνολο, οπότε οι μερικές εκτελέσεις το παραλείπουν. Περάστε `--hyperfine` για να επιβάλετε εκτέλεση. Με `--langs`, το `--hyperfine` επαναλαμβάνει το hyperfine μόνο για αυτές τις γλώσσες.

Απαιτούνται: `go`, `cargo`, `dart`, `g++` + OpenSSL/zlib/libbrotli/PCRE2/rapidjson/msgpack-cxx (για C++), `node`, `bun`, `deno`, `elixir`, `python3`, `php`, `dotnet` 10, `mvn`/JDK 25, `libpcre2`, `libbrotli`, προαιρετικά `hyperfine`. Τα τοπικά χτισίματα `bun-aot` χρειάζονται επίσης `bun`, επειδή το `run.py` καλεί τοπικά `bun compile --trim --no-compile-function-source --obfuscate`. Χωρίς `bun`, επιλέξτε `--docker` ή αφαιρέστε το `bun-aot` από `--langs`. Εκτελέστε `bun install` στο `micro/` και παρέχει `@msgpack/msgpack` για Node, Bun JIT και Bun AOT. Εγκαταστήστε `msgpack` και `cryptography` στην Python με `python3 -m venv .venv && .venv/bin/pip install msgpack cryptography brotli`. Το `run.py` χρησιμοποιεί `.venv/bin/python` όταν υπάρχει αυτό το αρχείο. Εκτελέστε `pecl install msgpack brotli && docker-php-ext-enable msgpack brotli` για τοπική PHP. Εκτελέστε `mix deps.get` στο `micro/compute/elixir` για `Msgpax` και `brotli`. Η λειτουργία Docker εγκαθιστά όλα αυτά μέσα στις εικόνες αυτόματα. Για γρήγορες εκτελέσεις: `COMPUTE_RUNS=1 python3 run.py` (η Python τρέχει αργά: το πλήρες σύνολο καλύπτει 16 υλοποιήσεις × 5 εκτελέσεις συν hyperfine). Αποτελέσματα: `results/summary.md`, `raw.json`, `hyperfine.json`.

Περιορισμοί: το benchmark εκτελέστηκε σε ένα μηχάνημα M1 Pro. Κάθε γλώσσα έλαβε πανομοιότυπες εισόδους και έλεγξε ένα κοινό checksum. Κάθε workload εκτελείται μία φορά μέσα στη διεργασία του. Ο χρονομετρητής ξεκινά πριν από την πρώτη κλήση, οπότε κάθε μέτρηση περιλαμβάνει την προθέρμανση JIT και τα φαινόμενα πρώτης κλήσης. Η διάμεσος ανά διεργασία εξακολουθεί να περιλαμβάνει αυτό το κόστος ψυχρής εκκίνησης. `results/summary.md` και `../index.html` δημοσιεύουν τη διασπορά από εκτέλεση σε εκτέλεση. Το Bun AOT μεταγλωττίζει το ίδιο TypeScript με `bun compile --trim --no-compile-function-source --obfuscate`. Οι πίνακες της αναφοράς συγκρίνουν το Bun AOT με το Bun JIT στον χρόνο τοίχου hyperfine, στη μέγιστη μνήμη κάτοικο και στις διαμέσους ανά workload. Το δυαδικό αρχείο AOT απαιτεί `libstdc++`. Αυτό το benchmark καλύπτει εργασία CPU και CLI, και αποκλείει εργασία δικτύου και βάσεων δεδομένων.

AES-256-GCM: Η Go καλεί `crypto/aes` και `crypto/cipher`. Η Python, η PHP, η Elixir, η Node και η C++ καλούν OpenSSL. Το .NET, η JVM και η Bun χρησιμοποιούν διαδρομές AES υλικού όπου η πλατφόρμα τις προσφέρει. Το RustCrypto `aes-gcm` σε arm64 σε αυτή την έκδοση χρησιμοποιεί διαδρομή λογισμικού. `../index.html` δίνει τη διάμεσο για κάθε γλώσσα.

Brotli q4: Η Bun χρησιμοποιεί τον δικό της κωδικοποιητή Brotli. Η Bun και η Bun AOT γράφουν μεγαλύτερη συμπιεσμένη έξοδο από τις άλλες υλοποιήσεις σε αυτή την είσοδο. Η Go εκτελεί την καθαρή Go βιβλιοθήκη `andybalholm/brotli` χωρίς CGO, οπότε η διάμεσος της Go αντανακλά αυτή την καθαρή διαδρομή Go. `../index.html` δίνει διαμέσους και συμπιεσμένα μεγέθη για κάθε γλώσσα.

gzip: οι υλοποιήσεις ορίζουν ρητά επίπεδο 6 όπου το API τους επιτρέπει επίπεδο. Η C# ορίζει μόνο `CompressionLevel.Optimal`. `../index.html` δίνει διαμέσους και συμπιεσμένα μεγέθη για κάθε γλώσσα.

Ανάλυση URL και query/form: η C++ αναλύει URL με τον δικό της αναλυτή. Η C# αποκωδικοποιεί με την τυπική βιβλιοθήκη και διασπά τα ζεύγη χειροκίνητα, συμπεριλαμβανομένης της μετατροπής `+` σε κενό. Οι άλλες γλώσσες χρησιμοποιούν ενσωματωμένους αναλυτές φορμών. `../index.html` δίνει τη διάμεσο για κάθε γλώσσα.

Κωδικοποίηση, HTML, HMAC και πίνακας: οι περισσότερες γλώσσες κωδικοποιούν και αποκωδικοποιούν base64 με ενσωματωμένους κωδικοποιητές. Η Rust χρησιμοποιεί το crate `base64`, και η C++ διαθέτει τον δικό της κωδικοποιητή. Κάθε υλοποίηση επαληθεύει UTF-8 με ενσωματωμένο επικυρωτή, ενώ η C++ χρησιμοποιεί χειροποίητο επικυρωτή. Η `hmac` καλεί τη βιβλιοθήκη HMAC-SHA256 κάθε γλώσσας. Η `matmul` εκτελεί έναν απλό βρόχο i-j-k χωρίς BLAS. `../index.html` δίνει διαμέσους για `base64`, `html`, `hmac` και `matmul`.

Μη ισοδυναμίες: αυτά τα workloads συγκρίνουν διαφορετικά άκρα και API. Το `../index.html` απαριθμεί κάθε διαφορά στην ενότητα «Όπου οι υλοποιήσεις δεν είναι ισοδύναμες»:

- `sha256`, `hmac`, `aesgcm`: τα άκρα κρυπτογράφησης διαφέρουν. Η Rust `sha2` χρησιμοποιεί `asm`. Η Python, η PHP, η Elixir και η JS καλούν OpenSSL. Η Rust `aesgcm` καλεί `ring` με επεκτάσεις κρυπτογράφησης ARMv8. Η PHP `hash` και `hash_hmac` καλούν την αργή τυπική βιβλιοθήκη.
- `brotli`, `gzip`: οι υλοποιήσεις και τα API διαφέρουν. Η Bun 1.5 κωδικοποιεί Brotli με τον δικό της κωδικοποιητή Rust και γράφει μεγαλύτερη έξοδο σε αυτή την είσοδο από τις άλλες υλοποιήσεις. Η C# `BrotliStream` και `CompressionLevel.Optimal` δεν ορίζουν ρητό επίπεδο q4. Το gzip ορίζει ρητά επίπεδο 6 όπου το API το επιτρέπει. Η Deno και η C# εξακολουθούν να γράφουν μεγαλύτερη έξοδο gzip από τα μικρότερα αποτελέσματα εδώ. Οι πίνακες της αναφοράς δίνουν τα μεγέθη.
- `url`: η C# αποκωδικοποιεί με την τυπική βιβλιοθήκη και διασπά τα ζεύγη χειροκίνητα. Μετατρέπει επίσης χειροκίνητα το `+` σε κενό. Οι άλλες υλοποιήσεις χρησιμοποιούν ενσωματωμένους αναλυτές φορμών.
- `json`/`ndjson`/`msgpack`/`regex`/`ed25519`/`spawn`/`matmul`: κάθε οικοσύστημα παρέχει τις ενσωματωμένες βιβλιοθήκες και τα μοντέλα εργασιών του. Η `matmul` στρογγυλοποιεί το checksum της σε 1e-3 και εκτελείται χωρίς BLAS.

Στη λειτουργία Docker, τα κοντέινερ εκτελούνται σε vCPUs εικονικών μηχανών Docker ή OrbStack (Linux arm64/amd64). Τα απόλυτα millisecond διαφέρουν επομένως από μια τοπική εκτέλεση macOS. Τα κοντέινερ βλέπουν κάθε CPU εικονικής μηχανής και δεν φέρουν όρια cgroup. Το hyperfine μετρά RSS μέσω wait4. Το `../index.html` κρατά τα διαγράμματα και τους πίνακες, και η `bun run ../report/src/main.tsx` χτίζει την αναφορά.

Το φορτίο παρασκηνίου σε κοινόχρηστο κεντρικό υπολογιστή μπορεί να μεταφέρει ένα νήμα σε πυρήνα E. Το έντονο φορτίο παρασκηνίου επηρεάζει ιδιαίτερα το Bun JIT `hash`. Το macOS τοποθετεί το νήμα υπό φορτίο, και το κόστος χρονοπρογραμματισμού πέφτει στον μετρημένο χρόνο. Η διάμεσος του Bun JIT `hash` μπορεί επομένως να πέσει στην αργή λειτουργία. Η Go regex εκτελεί RE2 χωρίς αναδρομική οπισθοχώρηση. Η PHP `sha256` καλεί τον αργό hash της τυπικής βιβλιοθήκης. Η Python και η PHP εκτελούν το `hash` ως βρόχο διερμηνευτή σε όλη την είσοδο, οπότε οι διάμεσοί τους φέρουν επιβάρυνση διερμηνευτή. `../index.html` δίνει τις διαμέσους.
