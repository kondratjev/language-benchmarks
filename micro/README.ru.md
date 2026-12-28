# Micro/CLI benchmark: Go, Rust, Kotlin, C++, Node, Bun JIT, Bun AOT, Deno, Elixir, Python, PHP, C#, Java, Dart, Ruby, Swift

[English](README.md) | **Русский** | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

Этот стенд измеряет CPU и CLI на 25 одинаковых workload'ах. Метрики процессов собирает hyperfine. Запускайте стенд локально или в Linux-контейнерах с `--docker`. Mac нужен только Docker для контейнерного режима. `../realworld` покрывает HTTP, базы данных и сетевую работу.

Языки и библиотеки: Go, Rust, Kotlin 2.5 (`kotlinx.serialization`, JVM stdlib, Jackson msgpack, `brotli4j`), C++ (`g++ 14`, OpenSSL, zlib, `libbrotli`, PCRE2, RapidJSON, `msgpack-cxx`), Node, Bun JIT, Bun AOT (`bun compile --trim --no-compile-function-source --obfuscate` 1.5.0, тот же `compute/bun/bench.ts`), Deno 2.9 (`node:crypto`/`node:zlib`, npm `@msgpack/msgpack`), Elixir 1.19 (встроенный `JSON`, `:crypto` Ed25519/GCM, NIF `:brotli`, `Msgpax`), Python 3 (`msgpack`, `cryptography`, `brotli`), PHP 8.x (CLI, opcache+JIT, `ext-msgpack`, `ext-brotli`), C# / .NET 10 (BouncyCastle для Ed25519, `BrotliStream`, MessagePack-CSharp), Java 25 (BouncyCastle Ed25519, `brotli4j`, Jackson и `jackson-dataformat-msgpack`, virtual threads), Dart 3.14 (`package:crypto` хеши, `cryptography` AES-GCM/Ed25519, `msgpack_dart`, AOT через `dart compile exe`), Ruby 3.4 (`openssl` crypto, `msgpack`, `json_schemer`, `brotli`), Swift 6.2 (`swift-crypto`, `swift-msgpack`, `swift-json-schema`, `BigInt`, AOT через `swift build -c release`). Для локального запуска нужны `brew install php hyperfine`, .NET 10 SDK и JDK 25/Maven; Держите PHP в PATH, а Python запускайте через `python3`. Docker-режиму локальные тулчейны не нужны.

## Структура

Каждый язык держит код в своей папке `compute/<язык>/`. Каждая папка несёт одинаковый набор workload'ов:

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
  bin/       # собранные бинарники Go/Kotlin (не хранить в git)
  results/   # summary.md, raw.json, hyperfine.json, hyperfine-*.json
  package.json, node_modules/  # @msgpack/msgpack для Node/Bun JIT/Bun AOT (bun install)
  .venv/     # опционально: python3 -m venv .venv && .venv/bin/pip install msgpack
  run.py     # сборка + прогон + сверка checksum + summary
  Dockerfile # 16 target'ов (go/rust/kotlin/node/bun/bun-aot/deno/elixir/python/php/csharp/java/cpp/dart/ruby/swift) + hyperfine 2.0.0
  .dockerignore
  README.md
```

## Workload'ы

- `fib`: рекурсивный `fib(38)`;
- `sieve`: решето Эратосфена до 50 000 000;
- `hash`: FNV-1a (32-bit) по 64 MiB × 4 прохода;
- `sha256`: SHA-256 по 64 MiB (Rust `sha2` с `asm`, Go `crypto/sha256`, C++ OpenSSL, JS `node:crypto`);
- `gzip`: 200× gzip+gunzip 64 KiB;
- `brotli`: 200× Brotli q4 сжатие+распаковка 64 KiB (C++: `libbrotli`) (тот же повторяющийся текст, что в `gzip`), `lgwin=22`, generic: Go `andybalholm/brotli` (чистый Go, без CGO: его медиана отражает pure-Go путь), Rust крейт `brotli`, Kotlin (JVM) `brotli4j`, Node/Deno `node:zlib` (libbrotli), Bun: собственная реализация, Elixir `:brotli` NIF (C), Python пакет `brotli` (C), PHP расширение `brotli` (C), C# `BrotliStream` (.NET), Java `brotli4j` (нативная libbrotli); checksum FNV-1a распакованного вывода `1002184871:13107200`, сжатый размер пишется в поле `size`. Bun и Bun AOT пишут на этом входе больший сжатый вывод, чем остальные реализации. `../index.html` даёт размеры сжатия для каждого языка.
- `regex`: 100 000 × 16 email-проверок;
- `sort`: сортировка 2 000 000 u32 (xorshift32, детерминированно);
- `alloc`: 500 000 записей `{id, v}`, сборка+сумма повторяются 10 раз (checksum от одного построения);
- `json`: 100 000 × parse+stringify в DOM/dynamic-модель во всех 16: Go `goccy/go-json` в `map[string]any`, C++ RapidJSON, Rust `serde_json::Value`, Kotlin `kotlinx.serialization` JsonElement, C# `JsonDocument`/`JsonElement`, Java Jackson `JsonNode`, Node/Bun JIT/Bun AOT/Deno `JSON.parse/stringify`, Python `json`, PHP `json_decode/encode`, Elixir встроенный `JSON`; `hash`: ручной цикл FNV-1a 32-bit во всех 16 (PHP без нативного `hash_init`), `gzip` в Kotlin (JVM): `Gzip6OutputStream` (level 6).
- `msgpack`: 200 000 × decode+encode того же payload в MessagePack (Go `vmihailenco/msgpack/v5`, C++ `msgpack-cxx`, Rust `rmp-serde`, Node/Bun JIT/Deno `@msgpack/msgpack`, Python `msgpack`, C# `MessagePack` (MessagePack-CSharp), Java `jackson-dataformat-msgpack` (Jackson поверх `msgpack-core`), Elixir `Msgpax`, PHP `ext-msgpack` (PECL), Kotlin Jackson msgpack). Checksum включает длину закодированного буфера: должен быть одинаковым (142 байта).
- `spawn`: 100 000 лёгких задач, каждая считает `(i*31+7) % 1000`, результаты собираются через канал/очередь/промисы (`49950000`): Go: горутины + buffered chan; Rust: Tokio `spawn` + `mpsc`; Node/Bun JIT/Deno: 100k microtask-промисов; Elixir: 100k `spawn`-процессов + сообщения; Python: `asyncio.gather` 100k корутин; PHP: 100k генераторов; Kotlin: 100k корутин async/await (`Dispatchers.Default`); C++: 4 OS-потока + очередь из 100k heap-задач (`new/delete` + mutex/cond).
- `dot`: float64 скалярное произведение 4 000 000 элементов (`a[i]=(i%1024)*0.5`, `b[i]=((i*31+7)%1024)*0.25`), массивы готовятся до таймера, timed-петля повторяется 5 раз (checksum от одного произведения); суммы точны в двоичных дробях, checksum = `round(sum*8) = 1058808434432`; Go/Rust/Kotlin: `DoubleArray`/Vec, JS: `Float64Array`, Python: `array('d')`, PHP: массивы.
- `lru`: LRU-кэш на 500 000 операций (capacity 4096, ключи 0..99 999, xorshift32): Go: map + указатели, Rust: HashMap + арена индексов, Kotlin: свой open-addressing hash + индексы (backward-shift deletion), Node/Bun JIT/Deno: `Map` (delete+set), Python: `OrderedDict`, PHP: упорядоченный массив; checksum: сумма хитов и вытеснений (`247706353`).
- `ed25519`: 10 000 × sign+verify (seed `0x00..0x1f`, msg 64 байта `(i*7+3)&0xff`, checksum = первые 4 байта подписи BE = `1830844481`): Go `crypto/ed25519`, C++ OpenSSL EVP, Rust `ed25519-dalek`, Kotlin (JVM) `EdEC`/`EdDSA`, Node/Bun JIT/Deno `node:crypto` (OpenSSL), Python `cryptography`, PHP `sodium_crypto_sign_*` (libsodium); Elixir: `:crypto` (`eddsa`/`ed25519`).
- `base64`: 64 КиБ × 200 циклов encode+decode (`(i*31+7)&0xff`, 65536 байт): Go, Node, Bun, Deno, Python, PHP, C#, Java, Kotlin и Elixir используют штатные кодеки, в Rust: крейт `base64` (в std его нет), в C++: свой кодек; checksum `17550000`.
- `html`: 64 КиБ × 1000: проверка UTF-8 штатным валидатором (C++: ручной валидатор) и HTML-экранирование `& < > " '` становится `&amp; &lt; &gt; &quot; &#39;`; вход собирается из 32-байтного паттерна с кириллицей и эмодзи; checksum FNV-1a `4285275589`.
- `hmac`: 20 000 × HMAC-SHA256 от 4 КиБ сообщения ключом 32 байта; Rust использует крейты `hmac` и `sha2`, C++: OpenSSL HMAC, остальные: stdlib/crypto; checksum `ca51e70e321cefcc85acbd2f20b0d146bf6103393ab75ade8a720720bbb5d758`.
- `matmul`: 120×120 float64 × 3 итерации, наивный порядок i-j-k без BLAS; checksum округлён до 1e-3: `430443408`.
- `aesgcm`: 20 000 × AES-256-GCM от 4 КиБ сообщения с AAD `bench-aad-000001`: encrypt+decrypt, у каждого сообщения свой nonce (первые 8 байт фиксированы, последние 4: big-endian счётчик); Go `crypto/aes` + `crypto/cipher`, C++ OpenSSL EVP, Rust `ring` (AES-GCM с аппаратным ускорением ARMv8), Kotlin (JVM) `Cipher` (SunJCE), JS `node:crypto`, Elixir `:crypto`, Python `cryptography`, PHP `openssl_encrypt`, C# `AesGcm`, Java `Cipher`; checksum тега `041425e5d64b21002ec65e68d1ad38fc`.
- `url`: 2000 итераций по 8 URL и 4 телам `application/x-www-form-urlencoded`: разбор схемы, хоста, порта, пути и query, плюс декодирование `%XX` и `+` в ключах и значениях (включая UTF-8 `%D0%BF…` и эмодзи); checksum `136780000`. Go `net/url`, C++ собственный парсер, Rust крейт `url`, JS `URL`/`URLSearchParams`, Elixir `URI.query_decoder`, Python `urllib.parse`, PHP `parse_url`/`parse_str`, C# `Uri` + ручной form-decode, Java `URI` + `URLDecoder`, Kotlin (JVM) `URI` + `URLDecoder`.
- `ndjson`: потоковый разбор `data/events.ndjson` (850 000 строк; сгенерированный файл отличается по размеру от формата спецификации; `run.py` генерирует его один раз): построчное чтение (64 KiB буфер) + JSON-парсер, фильтр `ok == true && status < 500`, агрегаты `matched:id_sum:lat_sum_x100` (`round(latency_ms*100)`); фактический checksum по этому генератору `738462:313846546141:922703641` (одинаков у всех 16 реализаций; указанный в спецификации `...5792108...706019` с этим генератором не сходится); каждая реализация читает файл потоково, построчно. Go: `bufio.Scanner` + `goccy/go-json` в `map[string]any`; Rust: `BufReader::read_line` + `serde_json::Value`; Kotlin: `bufferedReader` + `kotlinx.serialization` JsonElement; Node: `createReadStream` + `readline`; Bun JIT и Bun AOT: `Bun.file().stream()` + `readline`; Deno: `Deno.open` + потоковый разбор строк; Elixir: `File.stream!` + встроенный `JSON`; Python: `for line in open(path,'rb')`; PHP: `fgets` + `json_decode`; C#: буферизованный читатель строк + `JsonDocument.Parse` (DOM на строку); Java: `BufferedReader` + Jackson `ObjectMapper.readTree` (DOM на строку), C++: `std::getline` + RapidJSON.
- `datetime`: ISO8601 формат+парсинг туда-обратно, 10000 меток (`1700000000+i*10007`); checksum `17500299965000`.
- `bigint`: 2000! на произвольной точности, mod 1000000007; checksum `100292593`.
- `jsonschema`: 2000 документов по фиксированной схеме (400 валидных); checksum `400`.

## Как читать код

`micro/compute/<язык>/` разложен одинаково:

- Entry: `main.go` / `main.rs` / `Main.kt` / `bench.ts` / `bench.exs` / `bench.py` / `bench.php` / `Program.cs` / `Bench.java`: читает `MICRO_ONLY`, запускает 25 workload'а по порядку и печатает одну JSON-строку (`bench`, `ms`, `checksum`, `size`).
- `math`: `fib`, `sieve`, `dot`, `lru`, `matmul`, `bigint`.
- `crypto`: `fnv1a` (`hash`), `ed25519`, `hmac`, `aesgcm`; entry также напрямую вызывает `sha256`, где workload его требует.
- `text`: `regex`, `json`, `msgpack`, `base64`, `html`, `url`, `ndjson`, `datetime` и `jsonschema` и их входные константы.
- `compression`: `gzip`, `brotli`.
- `runtime`: `sort`, `alloc`, `spawn`.

Имена файлов учитывают ограничения языков. Python использует `math_bench.py` и `compression_bench.py` и так избегает затенения стандартной библиотеки. Java использует `MathBench` и `RuntimeBench` и так избегает столкновения с `java.lang.Math` и `Runtime`. C# использует `Program`, `Math`, `Crypto`, `Text`, `Compression` и `Runtime`. Проект `bench.csproj` подхватывает каждый файл `*.cs`.

## Запуск

```sh
cd ~/Development/benchmarks/micro
python3 run.py                              # локально: сборка + 5 замеров + hyperfine
python3 run.py --docker                     # всё в Linux-контейнерах, локальные тулчейны не нужны
python3 run.py --docker --langs go --hyperfine  # проверить hyperfine в контейнере
python3 run.py --only ndjson --langs go     # инкрементально: только выбранные workload'ы/языки
python3 run.py --docker --only ndjson --langs go  # то же в Docker (образы micro-<lang>)
python3 run.py --langs python --hyperfine   # пересчитать hyperfine только для языка
COMPUTE_RUNS=3 python3 run.py
```

Docker-режим (`--docker` или `MICRO_DOCKER=1`; `--local` форсирует локальный): `run.py` собирает образы `micro-<lang>` из `micro/Dockerfile` (`--target <lang>`, `--rebuild` добавляет `--no-cache`), внутри: Go 1.27, Rust 1.100 (`lto`), Kotlin 2.5 (JVM 25, Jackson + brotli4j), C++ (g++ 15, OpenSSL, zlib, libbrotli, PCRE2, RapidJSON, msgpack-cxx), Node 26 + `@msgpack/msgpack`, Bun JIT 1 + `@msgpack/msgpack`, Bun AOT 1.5 (`bun compile --trim --no-compile-function-source --obfuscate` собирает бинарь AOT, runtime `alpine:3.20` + `libstdc++`/`libgcc`), Deno 2.9.10 + `@msgpack/msgpack`, Elixir 1.19 (alpine, `Msgpax` и NIF `brotli` через Mix), Python 3.15 + `msgpack`/`cryptography`/`brotli`, FrankenPHP PHP 8.6 (opcache+JIT, sodium, `ext-msgpack`, `ext-brotli`), .NET 10 SDK/Runtime + BouncyCastle + MessagePack-CSharp, JDK 25 (Maven build, temurin JRE runtime, Jackson MessagePack), Dart 3.14 (AOT `dart compile exe`), Ruby 3.4, Swift 6.2 (AOT `swift build -c release`) и hyperfine 2.0.0; `run.py` монтирует `data/events.ndjson` read-only в `/data/events.ndjson`. Compute и hyperfine выполняются внутри контейнеров (hyperfine пишет `results/hyperfine-<lang>.json` через bind-mount `/results`; run.py запускает контейнер с `--user` хоста, чтобы файлы оставались доступны). `run.py` одинаково считает медианы и сливает raw-результаты в обоих режимах. Он пишет `mode: docker` или `local host` в `results/raw.json` и `summary.md`. Вам нужны только `docker` и `python3`.

Инкрементальный режим (`--only a,b`, `--langs x,y`): реализации читают `MICRO_ONLY` и пропускают невыбранные workload'ы. `run.py` сливает результаты 5 прогонов построчно в `results/raw.json` и сохраняет старые bench'и и языки. Он пересчитывает медианы по merged raw и автоматически обновляет `summary.md` и `../index.html`. `hyperfine` меряет весь compute-набор, поэтому частичные прогоны его пропускают. Передайте `--hyperfine`, чтобы форсировать запуск. С `--langs` флаг `--hyperfine` перезапускает hyperfine только для этих языков.

Нужны `go`, `cargo`, `dart`, `g++` + OpenSSL/zlib/libbrotli/PCRE2/rapidjson/msgpack-cxx (для C++), `node`, `bun`, `deno`, `elixir`, `python3`, `php`, `dotnet` 10, `mvn`/JDK 25, `libpcre2`, `libbrotli`, опционально `hyperfine`. Локальные сборки `bun-aot` тоже требуют `bun`, потому что локально `run.py` вызывает `bun compile --trim --no-compile-function-source --obfuscate`. Без `bun` выбирайте `--docker` или уберите `bun-aot` из `--langs`. Запустите `bun install` в `micro/`, и он даст `@msgpack/msgpack` для Node, Bun JIT и Bun AOT. Установите `msgpack` и `cryptography` в Python командой `python3 -m venv .venv && .venv/bin/pip install msgpack cryptography brotli`. `run.py` использует `.venv/bin/python`, когда этот файл существует. Запустите `pecl install msgpack brotli && docker-php-ext-enable msgpack brotli` для локального PHP. Запустите `mix deps.get` в `micro/compute/elixir` ради `Msgpax` и `brotli`. Docker-режим ставит всё это в образах автоматически. Для быстрых прогонов: `COMPUTE_RUNS=1 python3 run.py` (Python работает медленно: полный набор покрывает 16 реализаций × 5 прогонов плюс hyperfine). Результаты: `results/summary.md`, `raw.json`, `hyperfine.json`.

Ограничения: стенд запускался на одной машине M1 Pro. Каждый язык получал одинаковые входные данные и сверял общий checksum. Каждый workload выполняется один раз внутри процесса. Таймер стартует до первого вызова, поэтому каждое измерение включает прогрев JIT и эффект первого вызова. Медиана по процессам сохраняет эту холодную стоимость в результате. `results/summary.md` и `../index.html` публикуют разброс по прогонам. Bun AOT компилирует тот же TypeScript командой `bun compile --trim --no-compile-function-source --obfuscate`. Таблицы отчёта сравнивают Bun AOT и Bun JIT по wall time hyperfine, пиковому RSS и медианам по workload'ам. Бинарь AOT требует `libstdc++`. Стенд измеряет CPU и CLI и исключает сетевую работу и работу с базами данных.

AES-256-GCM: Go вызывает `crypto/aes` и `crypto/cipher`. Python, PHP, Elixir, Node и C++ вызывают OpenSSL. .NET, JVM и Bun используют аппаратные пути AES, где платформа их предоставляет. RustCrypto `aes-gcm` на arm64 в этой сборке идёт программным путём. `../index.html` даёт медиану для каждого языка.

Brotli q4: Bun использует собственный энкодер Brotli. Bun и Bun AOT пишут на этом входе больший сжатый вывод, чем остальные реализации. Go запускает чистую Go-библиотеку `andybalholm/brotli` без CGO, поэтому медиана Go отражает этот pure-Go путь. `../index.html` даёт медианы и размеры сжатия для каждого языка.

gzip: реализации задают уровень 6 явно, где их API позволяет задать уровень. C# задаёт только `CompressionLevel.Optimal`. `../index.html` даёт медианы и размеры сжатия для каждого языка.

Разбор URL и query/form: C++ разбирает URL собственным парсером. C# декодирует стандартной библиотекой и разбирает пары вручную, включая преобразование `+` в пробел. Остальные языки используют штатные парсеры форм. `../index.html` даёт медиану для каждого языка.

Кодирование, HTML, HMAC и матрица: большинство языков кодируют и декодируют base64 штатными кодеками. Rust использует крейт `base64`, а C++ поставляет собственный кодек. Каждая реализация проверяет UTF-8 штатным валидатором, а C++ использует ручной валидатор. `hmac` вызывает HMAC-SHA256 библиотеку своего языка. `matmul` выполняет наивный цикл i-j-k без BLAS. `../index.html` даёт медианы для `base64`, `html`, `hmac` и `matmul`.

Неэквивалентности: эти workload'ы сравнивают разные бэкенды и API. `../index.html` перечисляет каждое различие в разделе «Где реализации неэквивалентны»:

- `sha256`, `hmac`, `aesgcm`: крипто-бэкенды различаются. Rust `sha2` использует `asm`. Python, PHP, Elixir и JS вызывают OpenSSL. Rust `aesgcm` вызывает `ring` с ARMv8 crypto extensions. PHP `hash` и `hash_hmac` вызывают медленную стандартную библиотеку.
- `brotli`, `gzip`: реализации и API различаются. Bun 1.5 кодирует Brotli собственным Rust-энкодером и пишет больший вывод на этом входе, чем остальные реализации. C# `BrotliStream` и `CompressionLevel.Optimal` не задают явный уровень q4. gzip задаёт уровень 6 явно, где API это позволяет. Deno и C# всё равно пишут больший gzip-вывод, чем наименьшие результаты здесь. Таблицы отчёта дают размеры.
- `url`: C# декодирует стандартной библиотекой и разбирает пары вручную. Он также вручную преобразует `+` в пробел. Остальные реализации используют штатные парсеры форм.
- `json`/`ndjson`/`msgpack`/`regex`/`ed25519`/`spawn`/`matmul`: каждая экосистема поставляет свои штатные библиотеки и модели задач. `matmul` округляет свой checksum до 1e-3 и работает без BLAS.

В Docker-режиме контейнеры работают на vCPU виртуальных машин Docker или OrbStack (Linux arm64/amd64). Абсолютные миллисекунды поэтому отличаются от локального macOS-прогона. Контейнеры видят все CPU виртуальной машины и не имеют cgroup-лимитов. hyperfine меряет RSS через wait4. `../index.html` хранит графики и таблицы, а `bun run ../report/src/main.tsx` собирает отчёт.

Фоновая нагрузка на общем хосте может увести поток на E-core. Сильная фоновая нагрузка особенно влияет на Bun JIT `hash`. macOS ставит поток под нагрузкой, и стоимость планировщика попадает в измеренное время. Медиана Bun JIT `hash` поэтому может попасть в медленный режим. Go regex использует RE2 без backtracking. PHP `sha256` вызывает медленный стандартный хэш библиотеки. Python и PHP выполняют `hash` циклом интерпретатора по всему входу, поэтому их медианы несут накладные расходы интерпретатора. `../index.html` даёт медианы.
