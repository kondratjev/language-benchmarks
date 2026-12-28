# Benchmarks: Go vs Rust vs Kotlin vs C++ vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java vs Dart vs Ruby vs Swift

[English](README.md) | **Русский** | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

![License](https://img.shields.io/badge/License-MIT-green) ![Languages](https://img.shields.io/badge/Languages-16-blue) ![Tests](https://img.shields.io/badge/Tests-42-blue) ![Offline](https://img.shields.io/badge/Offline-no_CDN-lightgrey)

Шестнадцать реализаций проходят 42 теста. Пятнадцать языков дают по одной реализации, а Bun AOT добавляет скомпилированный вариант кода Bun. Стенд в `realworld/` запускает HTTP-приложение с PostgreSQL, Redis и MinIO S3. Набор в `micro/` запускает CPU и CLI задачи. Интерактивный отчёт лежит в [`index.html`](index.html) (EN) и [`index.ru.html`](index.ru.html) (RU). Отчёт работает офлайн без CDN. Локальная сборка идёт через `bun run report/src/main.tsx`. GitHub Pages отдаёт страницы [EN](https://kondratjev.github.io/language-benchmarks/index.html) и [RU](https://kondratjev.github.io/language-benchmarks/index.ru.html) после публикации репозитория `benchmarks`. Сырые данные лежат в `*/results/raw.json`.

## Навигация

| Что | Где | Что внутри |
|---|---|---|
| **Отчёт** | [`index.html`](index.html) / [`index.ru.html`](index.ru.html) · [открыть в браузере](https://kondratjev.github.io/language-benchmarks/index.html) (`bun run report/src/main.tsx`) | Флаговый переключатель в шапке; 16 реализаций × 42 теста; таблицы, SVG-графики, компактные строки сценариев, фильтр языков, тултипы, экспорт графика или таблицы в PNG; CPU-утилизация, паритет ресурсов и стоимость полного стека по 16 провайдерам с переключателем валют € / $ / ₽ (включая СНГ: Selectel, Timeweb Cloud, Yandex Cloud, VK Cloud; указана страна происхождения каждого провайдера) |
| **Real-world** | [`realworld/`](realworld/README.md) | Docker: 15 языков + Bun AOT, HTTP + PostgreSQL 17 + Redis 7 + MinIO S3, 38 сценария, лимиты 2 vCPU / 512 MiB на приложение |
| **Micro / CLI** | [`micro/`](micro/README.md) | 25 одинаковых CPU-workload + hyperfine (wall/CPU/RSS), локально или в Linux-контейнерах |
| **Сводки** | `realworld/results/summary.md`, `micro/results/summary.md` | Markdown-таблицы последних прогонов |
| **Сырые данные** | `realworld/results/raw.json`, `micro/results/raw.json` | Все прогоны, медианы, память, CPU (`cpu.stat`), sweep, hyperfine |

## Быстрый старт

```sh
# realworld (нужен Docker / OrbStack)
cd realworld && python3 run.py               # всё, ~40 мин
python3 run.py --only argon2 --langs go,rust  # точечно, ~1 мин
python3 run.py --ramp-only --langs go,rust   # step-load (SLA 100 мс) по выбранным языкам

# micro: без локальных тулчейнов (только Docker)
cd micro && python3 run.py --docker           # 15 образов + compute + hyperfine
python3 run.py --docker --only ndjson --langs go  # инкрементально
python3 run.py --docker --langs rust --hyperfine

# micro локально: go, cargo, kotlin (mvn), node, bun, python3, php, hyperfine
cd micro && python3 run.py

# отчёт (index.html EN + index.ru.html RU)
bun run report/src/main.tsx
```

Оба раннера умеют дозапускать отдельные сценарии и языки (`--only`, `--langs`), дописывают результаты в `results/raw.json` и пересобирают `summary.md` и `index.html`.

## Как читать код

Обе части следуют одинаковым доменам, от точки входа вниз к деталям:

| Слой | Real-world (`realworld/apps/<язык>/`) | Micro (`micro/compute/<язык>/`) |
|---|---|---|
| Вход и маршруты | `main` / `server` / `index` / `router` / `Program` / `Main`: настройка, клиенты, индекс маршрутов | `main` / `bench` / `Program` / `Main`: `MICRO_ONLY`, порядок запуска, `report` |
| Домены | `db`, `cache`, `auth`, `media`, `compute`, `qr`, `kdf` | `math`, `crypto`, `text`, `compression`, `runtime` |
| Общее | `http`: JSON-ответы и ошибки | — |

У Go-реализаций (`realworld/apps/go/` и `micro/compute/go/`) это эталон: `main.go` содержит только настройку и список маршрутов/бенчмарков, дальше по одному файлу на домен. Остальные языки повторяют те же имена с учётом конвенций (`Program.cs`/`Main.java`, модули Rust/JS, `Bench.Router` в Elixir). В Python `web_util.py`, `math_bench.py` и `compression_bench.py` названы так, чтобы не затенять stdlib; в Java micro используются `MathBench`/`RuntimeBench`, чтобы не конфликтовать с `java.lang.Math`/`Runtime`.

## Что измеряем

### Real-world (Docker, 2 vCPU / 512 MiB на приложение)

В `realworld/` 16 реализаций запускают одно HTTP-приложение. Большинство стеков используют минимальные библиотеки. C++ использует Drogon 1.9 с асинхронными `DbClient`, `RedisClient` и `HttpClient`. Слой базы данных сочетает libpq с кэшем подготовленных выражений. Режим libpq pipeline обслуживает `pipeline20`. `drogon::HttpClient` обрабатывает fan-out и запросы S3 SigV4. OpenSSL, `libargon2` и `libxcrypt` дают криптографические примитивы. C++ также поставляет свой QR и PNG код. Go использует `net/http` и `pgxpool`. Rust использует `axum` и `deadpool-postgres`. Kotlin использует `Ktor` на Netty с корутинами, `HikariCP`, `Jedis`, ручной SigV4 поверх `java.net.http` и `kotlinx.serialization`. Node использует `node:http` и `postgres.js`. Bun JIT использует `Bun.serve` и `Bun.sql`. Bun AOT компилирует тот же код командой `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 в два процесса. Deno 2 работает на `Deno.serve` с npm-пакетами `postgres` и `redis`, плюс `hash-wasm` для bcrypt и Argon2id. Elixir 1.19 использует `Bandit` и `Plug` с `Postgrex` и `Redix`, плюс `bcrypt_elixir` и `argon2_elixir`. Python использует `aiohttp` и `asyncpg`. PHP 8.6 запускает FrankenPHP в worker mode с `PDO`. C# на .NET 10 использует ASP.NET Core Minimal API, `Npgsql`, `StackExchange.Redis`, `BCrypt.Net` и нативный `libargon2`. Java 25 использует JDK `HttpServer` с virtual threads, `HikariCP`, `pgjdbc`, `Jedis` и `jBCrypt`. Dart 3.14 использует `shelf` с 2 HTTP-изолятами на общем порту, `postgres` Pool, `redis`, `graphql_server2`, `aws_client` для S3, `shelf_multipart` и чистые Dart `argon2`/`bcrypt`/`cryptography`. Ruby 3.4 использует Sinatra на Puma (2 воркера) с `pg`, `redis`, `graphql-ruby`, `jwt`, официальным `aws-sdk-s3` и нативными гемами `bcrypt`/`argon2`. Swift 6.2 использует Hummingbird на SwiftNIO с `postgres-nio`, `valkey-swift`, `graphql-swift`, `grpc-swift`, `jwt-kit`, Soto S3 и FFI libargon2/libxcrypt для хеширования паролей. Полные деревья библиотек лежат в [`realworld/README.md`](realworld/README.md).

Сценарий `/media` отправляет 256 КБ в MinIO RELEASE.2025-09-07 (`bench-s3`, образ `elestio/minio:latest`, бакет `bench`) через штатный S3-клиент и вставляет метаданные в PostgreSQL. Клиенты: Bun.S3Client, AWS SDK в Go/Node/Deno/C#/Java, rust-s3, ExAws.S3, boto3, aws-sdk-php. Библиотеки также обслуживают JWT HS256 и multipart `/upload`: golang-jwt, jsonwebtoken, libjwt, jose, Joken, PyJWT, firebase/php-jwt, Microsoft.IdentityModel, Nimbus; axum::Multipart, wardrobe, req.formData(), Plug.Parsers, Mime4j, busboy, aiohttp, MultipartReader. Kotlin ходит в Redis через `Jedis`, Elixir считает fan-out через `Req`/`Finch`.

38 сценария: `db_read`, `db_write`, `db_join` (`GET /top-links`: JOIN `links` и `link_stats`, 100 строк с сортировкой, индекс `link_stats(clicks DESC, link_id)`), `batch_write` (`POST /batch-write`: 20 строк одним multi-row INSERT на 40 параметров), `auth` (один flow: `GET /auth/token` HS256 sign → `GET /auth` verify с `Bearer`, 2 HTTP-вызова), `upload` (multipart 2×100 КБ), `media` (256 КБ → S3 PUT + INSERT метаданных в PostgreSQL), `media_read` (GET готового объекта 256 КБ из MinIO), `stream` (1 МиБ), `parse` (JSON из 2000 объектов, checksum 999000), `large_json` (GET `/large-json`, JSON из 2000 объектов, ~175 КБ ответа), `aggregate` (fan-out 3×75 мс), `cache_read` (Redis TTL 100 мс + singleflight), `cache_mixed` (50% запросов попадают в горячий ключ `code-0001`, 50% промахиваются по 20 000 холодным ключам, Redis TTL 100 мс), `qr` (QR v2-M → 1-bit PNG 396×396), `password` (bcrypt cost 10), `argon2` (Argon2id m=16384 KiB, t=2, p=1, семафор 8), `mixed` (70% read / 15% cache read / 10% write / 5% QR, c=64), `pipeline20` (20 SELECT в одном запросе, `sum=531`), `transfer` (конкурентные `FOR UPDATE` на 10 горячих счетах), плюс `hash`, `nested`, `sse`, `ws`, `grpc`, `grpc_unary`, `grpc_client_stream`, `delay`, `fortunes`, `compression`, `graphql`, `csv_import`, `csv_export`, `pg_types`, `range_scan`, `latency_floor`, `static_file` и `ws_broadcast`.

Метрики: RPS и p50/p95/p99 (loadgen c=64, warmup 1 с, замер 3 с, медиана 3 прогонов; argon2 использует warmup 2 с и замер 5 с), peak/post-load anon memory из cgroup, CPU (`cpu.stat`: утилизация 2 vCPU, CPU ms/запрос, throttling), cold start, idle RAM, sweep по concurrency 100/500/1000 (warmup 1 с, замер 3 с) и step-load (ступени RPS 1k→120k по 2 с, SLA 100 мс): Max Clean RPS и Breaking Point (первый шаг с >1% ошибок/SLA-промахов). Разброс между прогонами публикуется в `realworld/results/summary.md` и в отчёте (`Run-to-run spread`); параметры переопределяются `RW_RUNS`/`RW_DURATION`/`RW_WARMUP`/`RW_RAMP_DUR`.

### Micro / CLI (25 workload)

`fib(38)`, `sieve 50M`, `hash` FNV-1a 64 MiB×4, `sha256` 64 MiB, `gzip` 200×64 KiB, `brotli` Brotli q4 сжатие+распаковка 200×64 КиБ, `regex` 100k×16, `sort` 2M u32, `alloc` 500k, `json` 100k, `msgpack` 200k, `spawn` 100k задач, `dot` 4M float64, `lru` 500k, `ed25519` 10k sign+verify, `base64` 64 КиБ × 200 encode+decode, `html` UTF-8 валидация + HTML-экранирование 64 КиБ × 1000, `hmac` HMAC-SHA256 4 КиБ × 20 000, `matmul` 120×120 float64 × 3, `aesgcm` AES-256-GCM 4 КиБ × 20 000 encrypt+decrypt, `url` разбор URL и query/form (8 URL + 4 form-тела × 2000), `ndjson` потоковый парсер 850k строк (65.34 MiB, checksum `738462:313846546141:922703641`), `datetime`, `bigint`, `jsonschema`. Медиана 5 запусков; все checksums совпадают у 16 реализаций (15 языков + Bun AOT). Каждый workload запускается один раз внутри процесса, поэтому JIT и первый вызов входят в замеренное время. Замер покрывает cold-CLI поведение. Разброс по 5 прогонам лежит в `micro/results/summary.md` и отчёте.

## Что показывают замеры

- Компилируемые стеки и JS-рантаймы идут близко на чтении из БД. В `db_read` лидирует Rust, дальше идут Bun JIT, Bun AOT, Go. В `db_write` лидирует Kotlin. На высокой конкурентности в sweep впереди Bun JIT и Bun AOT. В `upload` лидирует Bun AOT, за ним Bun JIT и Rust. Точные числа: `index.html` и таблицы ниже.
- В `cache_mixed` лидирует Rust. Дальше идут Bun JIT, Bun AOT, Java, C#. Хвосты латентности различаются заметно сильнее пропускной способности. Около половины запросов идёт в PostgreSQL за промахами кэша, остальные попадают в горячий ключ. PHP защищает горячий ключ распределённым Redis-lock между своими воркерами, поэтому каждый промах платит сетевой round-trip. Остальные реализации используют singleflight внутри процесса. В `cache_read` лидирует Rust, следом Deno, Bun JIT, Bun AOT. В этом сценарии ошибок нет: ошибок нет.
- В `mixed` лидирует Rust, следом Bun AOT, Bun JIT, Go. Деградация хвоста p99 здесь считается как отношение смешанного сценария к изолированному `db_read`. Самая низкая деградация у C# и C++. По idle RAM лидирует Rust, вторым идёт Go. Самая высокая idle RAM у PHP.
- В `pipeline20` решает драйвер. Лидирует Go, следом C#, C++, Deno. В `transfer` группа лидеров плотная: Java, Kotlin, PHP, Bun AOT, Rust. Замыкает группу Ruby. В `aggregate` лидирует Bun AOT. Самая низкая группа здесь: PHP, Swift.
- Argon2id выполняет hash и verify под семафором. Лидируют Elixir, C#, следом Ruby, Bun AOT, Bun JIT. Замыкает группу Dart. Все реализации укладываются в лимит памяти по этой нагрузке. Пик памяти ниже всего у Bun AOT, выше всего у Ruby. После нагрузки больше всего памяти удерживают C#, Swift, Kotlin. Меньше всех удерживает Rust. Python ограничивает арены через `MALLOC_ARENA_MAX=2`. Elixir использует `argon2_elixir` с `m_cost=14`. Deno считает Argon2id в 8 WASM-воркерах. В этом сценарии: есть ошибки, точные числа в отчёте.
- QR PNG: каждая реализация считает QR и кодирует PNG сама. Пиксели совпадают у всех реализаций. В QR лидирует Dart, следом Rust, Bun AOT, C++. Замыкает группу PHP. В bcrypt лидирует Elixir, следом Bun AOT, Bun JIT.
- C# на .NET с Kestrel и Npgsql занимает второе место в QR после Rust. Стек держится в лидирующей группе в auth и cache_read. В `pipeline20` C# идёт следом за Go. Деградация хвоста в `mixed` у C# самая низкая в выборке. Пик памяти относится к верхней группе, а idle RAM остаётся низкой.
- Java на виртуальных потоках и JDK HttpServer держится в верхней группе в `mixed`, auth и sweep на высокой конкурентности. В `pipeline20` стек относится к нижней группе. Argon2id у Java идёт заметно медленнее лидирующей группы. JVM занимает много памяти в простое, и холодный старт относится к медленным в выборке.
- Deno с `Deno.serve` на Rust/Hyper удерживает второе место в cache_read. В upload и QR стек относится к нижней группе. Argon2id Deno считает через `hash-wasm` в 8 Web Workers и занимает нижнюю позицию в Argon2id. Idle RAM у Deno высокая, холодный старт относится к медленной группе.
- Elixir на Bandit и Plug с Postgrex и Redix лидирует в Argon2id и bcrypt. В QR стек замыкает группу. В `pipeline20` и parse Elixir относится к нижней группе. NIF `bcrypt_elixir` и `argon2_elixir` работают на 8 dirty CPU schedulers. Micro у Elixir относится к самым медленным в выборке.
- Bun AOT собирает тот же код командой `bun compile --trim --no-compile-function-source --obfuscate` в два процесса. Idle RAM у AOT ниже, чем у JIT. Холодный старт AOT относится к быстрой группе. В micro AOT проходит быстрее JIT и занимает больше памяти, чем JIT. В Argon2id AOT держится в верхней группе и показывает низкий пик памяти. AOT впереди JIT в сценариях: db_write, auth, upload, media_read, large_json, parse, db_join, batch_write, transfer, mixed, qr. JIT впереди в сценариях: db_read, media, stream, cache_read, cache_mixed, pipeline20.
- JWT auth выполняет подписание и проверку HS256 за 2 HTTP-вызова. Лидирует Rust, следом C++, Kotlin, Bun AOT, Bun JIT. Замыкает группу Ruby. В этом сценарии: ошибок нет.
- Сложный SELECT с JOIN по большому набору строк упаковывает результаты плотно. Лидирует Python, следом Kotlin, Node, Java. Замыкает группу Swift. В пакетной записи лидирует Java, а PHP замыкает группу с большим отрывом. Ошибки в обоих сценариях: ошибок нет.
- Чтение готового объекта из S3 упаковывает верхнюю группу плотно. Лидирует Bun AOT, следом Bun JIT, Java, C++, C#. В большом JSON лидирует C++, следом Bun AOT, Bun JIT, Java. Замыкает JSON-группу Elixir. Ошибки в обоих сценариях: ошибок нет.
- В разборе URL и query/form лидирует C++. Самая медленная группа здесь: Ruby и Elixir.
- В base64 лидирует PHP. В HTML-экранировании и проверке UTF-8 лидирует Rust, а Elixir замыкает эту группу. В HMAC-SHA256 лидирует Go. В умножении матриц лидирует C++, а Python замыкает группу с большим отрывом.
- В AES-256-GCM лидирует Go. Deno замыкает группу с большим отрывом от остальных реализаций. Go, OpenSSL, .NET, JVM и Bun используют аппаратный AES. RustCrypto `aes-gcm` в этой сборке на arm64 идёт программным путём. Контрольная сумма тега совпал у всех реализаций.
- В Brotli q4 лидирует Bun AOT, следом Bun JIT. Go замыкает группу с большим отрывом. Bun и Bun AOT выдают сжатый результат крупнее остальных реализаций. Контрольная сумма FNV-1a распакованного вывода совпала у всех реализаций. Node и Deno идут через `node:zlib`. Go использует порт `andybalholm/brotli` на чистом Go без CGO, и эта реализация платит за программный путь.
- В gzip лидирует Bun AOT, следом Bun JIT и C#. Go замыкает группу. Реализации задают уровень сжатия явно там, где API это позволяет. C# использует только `CompressionLevel.Optimal`. Сжатые размеры по языкам лежат в таблице micro. Контрольная сумма FNV-1a распакованного вывода совпала у всех реализаций.
- В media MinIO служит узким местом, поэтому пропускная способность реализаций сближается. Лидируют Bun JIT, Bun AOT. Замыкает группу PHP. Все реализации записывают одинаковый объект в `media`. Самый низкий расход CPU приложения на запрос показывает Bun JIT. SDK-клиенты добавляют к расходу CPU заметную долю. В этом сценарии: ошибок нет.
- В step-load наибольший чистый RPS показывает Rust. Следом идут Bun JIT, Go, Bun AOT. Точка отказа наступает на первом шаге, где ошибки или медленные ответы выходят за порог SLA. Список по чистому RPS замыкает Ruby.
- Micro в Docker на Linux VM: лучшее общее время у Rust. Следом идут Bun AOT, C++, Go. Список замыкает Dart, перед ним идёт Python. Лидеры по отдельным нагрузкам: fib: C++, sieve: C++, regex: Bun AOT, sort: Bun AOT, json: Bun AOT, spawn: Bun AOT, ndjson: Bun AOT, alloc: C++, msgpack: Rust, lru: Swift, ed25519: Rust, gzip: Bun AOT, sha256: Bun AOT.

## Неэквивалентности, которые не выравниваем

Полная таблица лежит в `index.html` / `index.ru.html` (`#method-diff`). Пункты ниже прямо называют каждую неэквивалентность:

- **HTTP и воркеры:** Go, Rust и Kotlin запускают один процесс на 2 vCPU. Node, Bun JIT, Python и Deno запускают 2 воркера или процесса. Elixir запускает один процесс. PHP запускает 8 воркеров FrankenPHP. C# и Java используют пул потоков и виртуальные потоки. Модель воркеров принадлежит стеку и сильнее всего определяет пропускную способность и хвосты латентности.
- **Cache singleflight:** Go, Rust, Kotlin, Deno, Elixir, C# и Java держат singleflight внутри процесса. Node, Bun и Python держат inflight map на каждый воркер. PHP использует распределённый Redis-lock (`SET NX PX 2000`) с polling. `cache_db_queries` считает дельту по окнам warmup и замера из раздела методики.
- **`pipeline20`:** Go использует `pgx.Batch`. C# использует `NpgsqlBatch`. C++ использует libpq pipeline через `PQenterPipelineMode` с подготовленным выражением. Rust использует `try_join_all`. Node, Bun и Deno резервируют соединения и объединяют промисы через `Promise.all`. Java и Kotlin запускают параллельные виртуальные потоки и корутины через HikariCP. Elixir, Python и PHP выполняют запросы последовательно или через пул. Сценарий измеряет каждый драйвер в его собственном стиле pipeline.
- **Крипто-бэкенды (`aesgcm`, `sha256`, `hmac`):** Go, OpenSSL (включая C++), .NET, JVM и Bun направляют AES и SHA через аппаратные инструкции. RustCrypto `aes-gcm` на arm64 идёт программным путём в этой сборке. Rust собирает `sha2` с `asm`. PHP считает через стандартную библиотеку. Мы сохраняем нативные бэкенды на время сравнения. Общий бэкенд OpenSSL скрыл бы платформенные различия из предмета теста. Dart запускает чистую Dart-криптографию (хеши package:crypto, AES-GCM/Ed25519 в cryptography) без нативных привязок — везде программные пути, разрыв в десятки и сотни раз с аппаратными стеками AES/SHA. Ruby (нативный OpenSSL) и Swift (swift-crypto/BoringSSL) тоже идут нативными путями.
- **Brotli/gzip:** Bun 1.5 поставляет свой Rust-энкодер Brotli и выдаёт результат крупнее, чем остальные стеки. C# `BrotliStream` не поддерживает явный q4 и использует `CompressionLevel.Optimal`. Реализации задают gzip level 6 явно там, где API это позволяет. Deno и C# всё равно дают размеры gzip вывода вне диапазона остальных стеков.
- **JSON (`parse`, `large_json`, micro JSON/NDJSON), S3 SDK (`media`/`media_read`), JWT-библиотеки (`auth`), KDF (`argon2`/`password`), QR, regex, MessagePack, Ed25519/spawn:** Сравнение использует штатные библиотеки каждой экосистемы. Различия в API, буферизации и аллокациях входят в результат.
- **`url`:** C# использует `WebUtility.UrlDecode` для декодирования. Разбиение пар и замена `+` на пробел остаются ручными в C#. Остальные стеки используют штатные form-парсеры.
- **`batch_write`:** после унификации все 16 делают один parameterized multi-row `INSERT` на 40 параметров без явной транзакции; остаётся только синтаксис параметров (`$n`, `?`, `@pN`) и драйвер.

## Какой стек где выигрывает

| Класс задачи / сценарий | Кто выигрывает в текущем прогоне | Кому выбирать |
|---|---|---|
| Чистый I/O и БД (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read 64.5k; **Bun JIT**: db_write 14.9k; **Rust**: cache_read 93.6k; **Rust**: auth 51.7k | Bun AOT/JIT: TypeScript/BFF с максимумом RPS; Rust/Go: предсказуемые хвосты, плотность памяти и быстрый auth-flow |
| Mixed 70/15/10/5 и устойчивость к хвостам | **Rust** 62.1k (деградация 0.75×), **Bun AOT** 55.4k (0.79×), **Go** 51.6k (1.12×), **Bun JIT** 55.2k (0.74×) | Rust/Go: плотный прод; Bun: максимум throughput на JS-рантайме |
| SQL pipeline, stream, parse | **Go**: `pipeline20` 7 744 (p99 71 мс), stream 15.6k, parse 7.5k; C# `NpgsqlBatch` 6 613; Bun AOT parse 11.4k | Go: универсальный I/O+CPU бэкенд и потоковая обработка |
| QR PNG, bcrypt, Argon2id | QR: **Dart** 51.9k, Rust 51.6k, Bun AOT 41.8k. Argon2id: **Elixir** 64.8 rps, C# 58.6, Ruby 58.2; bcrypt: Elixir 17.0, Bun AOT 15.6 | Rust/Elixir: QR/крипто/CPU; Bun: нативные password-модули |
| Upload и Media S3+PG | Upload: **Bun AOT** 17.6k, Bun JIT 15.5k, Rust 14.7k; Media (MinIO 1 vCPU): **Bun JIT** 223, Bun AOT 223, Rust 203 RPS (диапазон 69–223) | Bun: upload/media; Rust/Go: быстрый multipart и предсказуемость |
| Step-load / точка отказа (SLA 100 мс) | **Rust** 70k→80k, Bun JIT 65k→70k, Go 60k→70k, Bun AOT 55k→65k, C++ 55k→60k, Java 40k→45k | Bun: пиковый RPS; Rust/Go: предсказуемая деградация; PHP/Deno раньше упираются в насыщение |
| Transfer FOR UPDATE (10 горячих счетов) | **Java** 2 376, Kotlin 2 288, PHP 2 145, Bun AOT 2 001, Rust 1 952 | Rust/Go: близкий потолок блокировок PostgreSQL; PHP-вариант FrankenPHP конкурентоспособен |
| Память и холодный старт | idle: **Rust** 2.3 MiB, Go 2.7 MiB, C++ 11.4 MiB, Bun AOT 13.3 MiB; cold start: Dart 113 мс (лучший), Rust 137; QR peak Rust 33.2 MiB | Rust/Go/Kotlin: плотные K8s-поды и жёсткие лимиты 512 MiB |
| Micro CPU/CLI (hyperfine wall) | **Rust** 2.210 с, Bun AOT 2.477 с, C++ 3.162 с, Go 3.622 с, C# 3.933 с, Bun JIT 4.105 с; NDJSON Bun AOT 171 мс; checksums 25/25 | Bun AOT: CPU/CLI; Rust: предсказуемый CPU и память |
| Корпоративные стеки | **C#**: auth 38.2k, cache_read 63.5k, QR 36.8k, pipeline20 6 613; **Java**: mixed 44.6k, sweep c=1000 42.7k, auth 33.2k | C#/.NET: Windows/Azure/K8s с .NET-командой; Java: существующая JVM-инфраструктура |

### Паритет ресурсов (CPU × RAM, смешанная нагрузка, Rust = 1.0×)

Метрика: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, индекс `√(CPU× · RAM×)` (меньше: лучше). Post-load: анонимная память через 2 с после нагрузки. Пик Go включает арены, которые остаются после Argon2id.

| Стек | CPU ms/запрос | CPU× | peak anon, MiB | RAM× | post, MiB | Индекс |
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

## Портреты стеков

| Стек | Сильные стороны | Слабые места | Где применять |
|---|---|---|---|
| **Rust** (`axum` + `deadpool-postgres`) | Лидер в auth, cache_read и cache_mixed. Лидер в QR. Силен в `mixed` и transfer. Лучшее общее время в micro. Самая низкая idle RAM и самый быстрый холодный старт в выборке | Порог входа высокий. Разработка медленнее, чем на Go | Шлюзы, криптография, прокси, плотные K8s-поды с жёстким лимитом RAM |
| **Go** (`net/http` + `pgx`) | Лидер в `pipeline20`. Сильный `mixed` с ровным хвостом. Сильные stream и parse. Быстрый холодный старт | Regex RE2 работает без backtracking. GC удерживает арены после Argon2id | Универсальный бэкенд и микросервисы со смешанной I/O и CPU нагрузкой, CLI, потоковая обработка |
| **Bun JIT** (`Bun.serve` + `Bun.sql`) | Лидер в db_read и в sweep на высокой конкурентности. Сильный media. Нативные модули закрывают json, gzip, password, formData и S3Client | Память в простое выше, чем у Rust и Go. Micro проходит медленнее, чем у Rust и Bun AOT. Под фоновой нагрузкой JIT показывает заметный разброс на hash | BFF и I/O-ориентированные API на TypeScript внутри той же JS-экосистемы |
| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | Низкая idle RAM и быстрый холодный старт. Сильные upload и parse. Второе общее время в micro. Уступает JIT в сценариях: db_read, media, stream, cache_read, cache_mixed, pipeline20 | Скомпилированный бинарь крупный и требует `libstdc++`. Расход памяти в micro выше, чем у JIT | CLI, воркеры и edge-деплой, где важны холодный старт и idle RAM. Для остальных случаев JIT сохраняет смысл |
| **Kotlin** (`Ktor` + `HikariCP` + корутины) | Ровный auth и cache_read. Средний QR. Redis, S3, multipart и JWT используют тот же стек, что и Java, с корутинами вместо потоков | Слабые db_read, parse, aggregate и `pipeline20`. После нагрузки JVM удерживает почти всю память | JVM-сервисы на Ktor в командах с Java-стеком, где корутины удобнее потоков |
| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | Второе место в cache_read. Ровные db_read и auth. `pipeline20` относится к верхней группе. Собственная реализация QR и PNG | Upload и QR относятся к нижней группе. Один процесс `Deno.serve` ограничивает параллелизм. Argon2id на WASM `hash-wasm` занимает нижнюю позицию и показывает высокий пик памяти | TS и JS сервисы на современном рантайме с Rust/Hyper HTTP внутри npm-экосистемы |
| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | Сильные db_read и auth для BEAM. Лидер в Argon2id и bcrypt. Умеренная idle RAM | Upload через Plug.Parsers относится к нижней группе. Parse, QR и `pipeline20` относятся к нижней группе. Micro занимает одно из последних мест по времени и памяти | Сервисы на BEAM с конкурентным I/O. Тяжёлую CPU и JSON работу лучше выносить в NIF или порт |
| **Node.js** (`node:http` + `postgres.js`) | Стабильный I/O и кэш с сильным cache_read. Ровный `pipeline20`. Зрелая экосистема npm | Idle RAM относится к верхней группе. Хвост на высокой конкурентности широкий. `mixed` относится к нижней группе. LRU в micro относится к самым медленным | Классические веб-сервисы и BFF, где поддержка npm и LTS важнее экономии памяти |
| **PHP 8.4** (FrankenPHP worker) | Worker mode с PDO показывает конкурентоспособный transfer. `pipeline20` относится к средней группе с ровным хвостом | Запись в БД относится к нижней группе. Aggregate замыкает группу. Idle RAM самая высокая в выборке, холодный старт медленный | Существующие веб-приложения и API с транзакционной логикой. Переход на FrankenPHP здесь обходится без переписывания |
| **Python** (`aiohttp` + `asyncpg`) | Сильный aggregate для интерпретируемого стека. Argon2id относится к верхней середине группы. SHA-256 в micro относится к быстрым | Idle и пик памяти относятся к верхней группе. Холодный старт медленный. Micro замыкает список по времени. Хвост в sweep самый широкий в выборке | AI и ML обвязки, оркестрация API, сервисы с тяжёлой работой в библиотеках C и Rust |
| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | Второе место в QR. Сильные auth и cache_read. `pipeline20` идёт следом за Go. Низкая деградация хвоста в `mixed`. Micro относится к быстрым | db_read относится к нижней середине группы. Пик памяти относится к верхней группе. Холодный старт медленнее, чем у Go и Rust | Корпоративный бэкенд на Windows, Azure и Kubernetes в командах с готовым .NET стеком |
| **Java 25** (`HttpServer` + virtual threads) | Сильный `mixed` и ровный auth. Сильный db_read. Высокая конкурентность в sweep относится к верхней группе | Idle RAM, пик памяти и холодный старт относятся к верхней или медленной группе выборки. `pipeline20` относится к нижней группе. CPU время в micro высокое | Корпоративные JVM-сервисы. Виртуальные потоки выравнивают смешанный и конкурентный I/O ценой памяти JVM |
| **C++** (`Drogon` + `libpq` + `hiredis`) | Сильные db_read, auth и db_write. В QR стек занимает второе место. Сильный `mixed` с низкой деградацией хвоста. Micro относится к самым быстрым. Низкая idle RAM | Drogon, async ORM, Redis, HttpClient и libpq pipeline требуют ручной работы. Multipart и S3 SigV4 реализуются вручную. CPU и CLI сценарии слабее, чем I/O сценарии | Системные шлюзы, прокси и высоконагруженные сервисы, где C++ допустим по процессу |

## Практическое правило выбора

- Плотные поды и низкий облачный счёт требуют Rust. Стек лидирует в QR, `mixed` и cache_read. Idle RAM у Rust самая низкая в выборке. Точные значения лежат в таблицах отчёта.
- Универсальный бэкенд со смешанной нагрузкой держит Go. Стек лидирует в `pipeline20`. Stream и parse у Go относятся к сильным сценариям.
- TypeScript-команда с I/O нагрузкой смотрит на Bun. JIT лидирует в db_read и в sweep на высокой конкурентности. AOT лидирует в upload и показывает низкую idle RAM. В transfer AOT опережает JIT.
- Существующий проект на Python или PHP не требует переписывания ради CRUD. Python выигрывает от выноса тяжёлой работы в нативные модули C и Rust. PHP выигрывает от перевода на FrankenPHP в worker mode.
- Корпоративная команда с инфраструктурой .NET выбирает C#. Стек занимает второе место в QR после Rust. Auth и cache_read у C# относятся к лидирующей группе.
- Компания с JVM инфраструктурой выбирает Java при важности смешанного и конкурентного I/O. Виртуальные потоки выравнивают `mixed` нагрузку. Платой служит память JVM.
- TypeScript-рантайм с `Deno.serve` на Rust/Hyper подходит командам внутри npm-экосистемы. Cache_read у Deno относится к сильным сценариям. Upload, QR и Argon2id относятся к медленной группе.
- BEAM стек на Bandit, Plug, Postgrex, Redix, Joken и Req подходит сервисам с конкурентным I/O. Elixir лидирует в Argon2id. Upload, parse и QR относятся к нижней группе.
- Верхняя граница по CPU и памяти достигается на C++ с Drogon. Стек силён в db_read и auth. Платой служит ручная работа с памятью, драйверами и сборкой.
- Node.js выбирают, когда зрелость экосистемы и LTS важнее расхода памяти и широких хвостов на высокой конкурентности.
- Kotlin подходит JVM-сервисам на Ktor в командах с готовым Java стеком. Корутины упрощают конкурентный код в этих сервисах.

## Методика и ограничения

- Одна машина (Apple M1 Pro). В realworld Docker/OrbStack, приложение 2 vCPU / 512 MiB, PostgreSQL 17 2 vCPU / 1 GiB, Redis 1 vCPU / 256 MiB и MinIO S3 1 vCPU / 256 MiB. Micro идёт либо на хосте, либо в Linux-контейнерах Docker VM (`--docker`, без cgroup-лимитов).
- Разброс между прогонами на части сценариев достигает десятков процентов (см. `Run-to-run spread` в summary/отчёте). Фоновая нагрузка хоста или VM влияет на хвосты и планировщик (например, Bun JIT hash в micro).
- Все стенды проверяют одинаковые контракты и checksums. Детали, оговорки и полные таблицы лежат в [`realworld/README.md`](realworld/README.md), [`micro/README.md`](micro/README.md), [`index.html`](index.html) и `*/results/`.

## Добавление языка

Реестр языков — `langs.json` в корне репозитория: одна запись на реализацию (id, отображаемое имя, цвета, бейдж рантайма, каталог приложения, micro-команда, строка таблицы стека на обоих языках). Всё остальное выводится из него: списки языков и сборки образов в раннерах, имена/цвета/бейджи в отчёте, таблицы имён в README.

Чтобы добавить язык:

1. Добавьте запись в `langs.json`.
2. Добавьте приложение в `realworld/apps/<dir>` с `Dockerfile` (или укажите `dockerfile` в реестре).
3. Добавьте исходники `micro/compute/<dir>` и блок сборки в `micro/run.py` (сборки специфичны для тулчейна и остаются ручными).
4. При желании добавьте авторскую прозу по языку: заметку о стеке в отчёте, портрет в генераторе корневого README.

Больше файлов трогать не нужно: язык сам появится в раннерах, отчёте, цветах, бейджах и таблицах стека.
