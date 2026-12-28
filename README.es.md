# Benchmarks: Go vs Rust vs Kotlin vs C++ vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java vs Dart vs Ruby vs Swift

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | **Español** | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

![License](https://img.shields.io/badge/License-MIT-green) ![Languages](https://img.shields.io/badge/Languages-16-blue) ![Tests](https://img.shields.io/badge/Tests-42-blue) ![Offline](https://img.shields.io/badge/Offline-no_CDN-lightgrey)

Dieciséis implementaciones superan 42 pruebas. Quince lenguajes aportan una implementación cada uno, y Bun AOT añade una variante compilada del código de Bun. El banco de `realworld/` ejecuta una aplicación HTTP sobre PostgreSQL, Redis y MinIO S3. El conjunto de `micro/` ejecuta tareas de CPU y CLI. El informe interactivo está en [`index.html`](index.html) (EN) y [`index.ru.html`](index.ru.html) (RU). El informe funciona sin conexión y sin CDN. Las compilaciones locales se ejecutan mediante `bun run report/src/main.tsx`. GitHub Pages sirve las páginas [EN](https://kondratjev.github.io/language-benchmarks/index.html) y [RU](https://kondratjev.github.io/language-benchmarks/index.ru.html) una vez publicado el repositorio `benchmarks`. Los datos sin procesar están en `*/results/raw.json`.

## Navegación

| Qué | Dónde | Qué contiene |
|---|---|---|
| **Informe** | [`index.html`](index.html) / [`index.ru.html`](index.ru.html) · [abrir en el navegador](https://kondratjev.github.io/language-benchmarks/index.html) (`bun run report/src/main.tsx`) | Selector de banderas en la cabecera; 16 implementaciones × 42 pruebas; tablas, gráficos SVG, filas compactas de escenarios, filtro de lenguaje, descripciones emergentes, exportación de un gráfico o una tabla a PNG; utilización de CPU, paridad de recursos y coste de la pila completa en 16 proveedores con selector de moneda € / $ / ₽ (incluidos CIS: Selectel, Timeweb Cloud, Yandex Cloud, VK Cloud; se indica el país de origen de cada proveedor) |
| **Real-world** | [`realworld/`](realworld/README.md) | Docker: 15 lenguajes + Bun AOT, HTTP + PostgreSQL 17 + Redis 7 + MinIO S3, 38 escenarios, límites de 2 vCPU / 512 MiB por aplicación |
| **Micro / CLI** | [`micro/`](micro/README.md) | 25 cargas de trabajo de CPU idénticas + hyperfine (wall/CPU/RSS), en local o en contenedores Linux |
| **Resúmenes** | `realworld/results/summary.md`, `micro/results/summary.md` | Tablas Markdown de las últimas ejecuciones |
| **Datos sin procesar** | `realworld/results/raw.json`, `micro/results/raw.json` | Todas las ejecuciones, medianas, memoria, CPU (`cpu.stat`), barrido, hyperfine |

## Inicio rápido

```sh
# realworld (requiere Docker / OrbStack)
cd realworld && python3 run.py               # todo, ~40 min
python3 run.py --only argon2 --langs go,rust  # un solo escenario, ~1 min
python3 run.py --ramp-only --langs go,rust   # step-load (SLA 100 ms) para lenguajes seleccionados

# micro: sin toolchains locales (solo Docker)
cd micro && python3 run.py --docker           # 15 imágenes + cómputo + hyperfine
python3 run.py --docker --only ndjson --langs go  # incremental
python3 run.py --docker --langs rust --hyperfine

# micro en local: go, cargo, kotlin (mvn), node, bun, python3, php, hyperfine
cd micro && python3 run.py

# informe (index.html EN + index.ru.html RU)
bun run report/src/main.tsx
```

Ambos ejecutores pueden repetir escenarios y lenguajes individuales (`--only`, `--langs`), añadir resultados a `results/raw.json` y reconstruir `summary.md` y `index.html`.

## Cómo leer el código

Ambas partes siguen los mismos dominios, desde el punto de entrada hasta los detalles:

| Capa | Real-world (`realworld/apps/<language>/`) | Micro (`micro/compute/<language>/`) |
|---|---|---|
| Entrada y rutas | `main` / `server` / `index` / `router` / `Program` / `Main`: configuración, clientes, índice de rutas | `main` / `bench` / `Program` / `Main`: `MICRO_ONLY`, orden de ejecución, `report` |
| Dominios | `db`, `cache`, `auth`, `media`, `compute`, `qr`, `kdf` | `math`, `crypto`, `text`, `compression`, `runtime` |
| Compartido | `http`: respuestas JSON y errores | — |

En las implementaciones de Go (`realworld/apps/go/` y `micro/compute/go/`) esta es la referencia: `main.go` contiene solo la configuración y la lista de rutas/benchmarks, y luego un archivo por dominio. Los demás lenguajes repiten los mismos nombres según sus convenciones (`Program.cs`/`Main.java`, módulos de Rust/JS, `Bench.Router` en Elixir). En Python, `web_util.py`, `math_bench.py` y `compression_bench.py` se llaman así para no ocultar la biblioteca estándar; en el micro de Java, `MathBench`/`RuntimeBench` se usan para no chocar con `java.lang.Math`/`Runtime`.

## Qué medimos

### Real-world (Docker, 2 vCPU / 512 MiB por aplicación)

En `realworld/`, 16 implementaciones ejecutan una aplicación HTTP. La mayoría de las pilas usa bibliotecas mínimas. C++ usa Drogon 1.9 con `DbClient`, `RedisClient` y `HttpClient` asíncronos. Su capa de base de datos combina libpq con una caché de sentencias preparadas. El modo pipeline de libpq sirve `pipeline20`. `drogon::HttpClient` gestiona el fan-out y las solicitudes S3 SigV4. OpenSSL, `libargon2` y `libxcrypt` aportan las primitivas criptográficas. C++ también incluye su propio código de QR y PNG. Go usa `net/http` y `pgxpool`. Rust usa `axum` y `deadpool-postgres`. Kotlin usa `Ktor` sobre Netty con corutinas, `HikariCP`, `Jedis`, SigV4 manual sobre `java.net.http` y `kotlinx.serialization`. Node usa `node:http` y `postgres.js`. Bun JIT usa `Bun.serve` y `Bun.sql`. Bun AOT compila el mismo código con `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 en dos procesos. Deno 2 se ejecuta sobre `Deno.serve` con los paquetes npm `postgres` y `redis`, más `hash-wasm` para bcrypt y Argon2id. Elixir 1.19 usa `Bandit` y `Plug` con `Postgrex` y `Redix`, más `bcrypt_elixir` y `argon2_elixir`. Python usa `aiohttp` y `asyncpg`. PHP 8.6 ejecuta FrankenPHP en modo worker con `PDO`. C# en .NET 10 usa ASP.NET Core Minimal API, `Npgsql`, `StackExchange.Redis`, `BCrypt.Net` y `libargon2` nativo. Java 25 usa el `HttpServer` del JDK con hilos virtuales, `HikariCP`, `pgjdbc`, `Jedis` y `jBCrypt`. Dart 3.14 usa `shelf` con 2 isolates HTTP en un puerto compartido, el Pool de `postgres`, `redis`, `graphql_server2`, `aws_client` para S3, `shelf_multipart` y `argon2`/`bcrypt`/`cryptography` en Dart puro. Ruby 3.4 usa Sinatra sobre Puma (2 workers) con `pg`, `redis`, `graphql-ruby`, `jwt`, el oficial `aws-sdk-s3` y las gemas nativas `bcrypt`/`argon2`. Swift 6.2 usa Hummingbird sobre SwiftNIO con `postgres-nio`, `valkey-swift`, `graphql-swift`, `grpc-swift`, `jwt-kit`, Soto S3 y FFI libargon2/libxcrypt para el hash de contraseñas. Los árboles completos de bibliotecas están en [`realworld/README.md`](realworld/README.md).

El escenario `/media` envía 256 KB a MinIO RELEASE.2025-09-07 (`bench-s3`, imagen `elestio/minio:latest`, bucket `bench`) mediante un cliente S3 estándar e inserta metadatos en PostgreSQL. Clientes: Bun.S3Client, AWS SDK en Go/Node/Deno/C#/Java, rust-s3, ExAws.S3, boto3, aws-sdk-php. Las bibliotecas también gestionan JWT HS256 y el multipart `/upload`: golang-jwt, jsonwebtoken, libjwt, jose, Joken, PyJWT, firebase/php-jwt, Microsoft.IdentityModel, Nimbus; axum::Multipart, wardrobe, req.formData(), Plug.Parsers, Mime4j, busboy, aiohttp, MultipartReader. Kotlin habla con Redis mediante `Jedis`; Elixir calcula el fan-out mediante `Req`/`Finch`.

38 escenarios: `db_read`, `db_write`, `db_join` (`GET /top-links`: JOIN de `links` y `link_stats`, 100 filas con ordenación, índice `link_stats(clicks DESC, link_id)`), `batch_write` (`POST /batch-write`: 20 filas en un INSERT multi-row sobre 40 parámetros), `auth` (un flujo: firma HS256 con `GET /auth/token` → verificación con `GET /auth` y `Bearer`, 2 llamadas HTTP), `upload` (multipart 2×100 KB), `media` (256 KB → S3 PUT + INSERT de metadatos en PostgreSQL), `media_read` (GET de un objeto listo de 256 KB desde MinIO), `stream` (1 MiB), `parse` (JSON de 2000 objetos, suma de verificación 999000), `large_json` (GET `/large-json`, JSON de 2000 objetos, respuesta de ~175 KB), `aggregate` (fan-out 3×75 ms), `cache_read` (Redis TTL 100 ms + singleflight), `cache_mixed` (50% de las solicitudes aciertan en la clave caliente `code-0001`, 50% fallan sobre 20 000 claves frías, Redis TTL 100 ms), `qr` (QR v2-M → PNG de 1-bit 396×396), `password` (bcrypt cost 10), `argon2` (Argon2id m=16384 KiB, t=2, p=1, semáforo 8), `mixed` (70% lectura / 15% lectura de caché / 10% escritura / 5% QR, c=64), `pipeline20` (20 SELECT en una consulta, `sum=531`), `transfer` (`FOR UPDATE` concurrente sobre 10 cuentas calientes), más `hash`, `nested`, `sse`, `ws`, `grpc`, `grpc_unary`, `grpc_client_stream`, `delay`, `fortunes`, `compression`, `graphql`, `csv_import`, `csv_export`, `pg_types`, `range_scan`, `latency_floor`, `static_file` y `ws_broadcast`.

Métricas: RPS y p50/p95/p99 (loadgen c=64, warmup 1 s, medición 3 s, mediana de 3 ejecuciones; argon2 usa warmup 2 s y medición 5 s), memoria anónima pico/tras la carga desde cgroup, CPU (`cpu.stat`: utilización de 2 vCPU, CPU ms/solicitud, throttling), arranque en frío, RAM en reposo, barrido sobre concurrencia 100/500/1000 (warmup 1 s, medición 3 s) y step-load (pasos de RPS 1k→120k en 2 s, SLA 100 ms): Max Clean RPS y Breaking Point (el primer paso con >1% de errores/incumplimientos de SLA). La dispersión entre ejecuciones se publica en `realworld/results/summary.md` y en el informe (`Run-to-run spread`); los parámetros se sobrescriben con `RW_RUNS`/`RW_DURATION`/`RW_WARMUP`/`RW_RAMP_DUR`.

### Micro / CLI (25 cargas de trabajo)

`fib(38)`, `sieve 50M`, `hash` FNV-1a 64 MiB×4, `sha256` 64 MiB, `gzip` 200×64 KiB, `brotli` compresión+descompresión Brotli q4 200×64 KiB, `regex` 100k×16, `sort` 2M u32, `alloc` 500k, `json` 100k, `msgpack` 200k, `spawn` 100k tareas, `dot` 4M float64, `lru` 500k, `ed25519` 10k firma+verificación, `base64` 64 KiB × 200 codificación+decodificación, `html` validación UTF-8 + escape HTML 64 KiB × 1000, `hmac` HMAC-SHA256 4 KiB × 20 000, `matmul` 120×120 float64 × 3, `aesgcm` AES-256-GCM 4 KiB × 20 000 cifrado+descifrado, `url` análisis de URL y query/form (8 URL + 4 cuerpos de formulario × 2000), `ndjson` analizador streaming 850k filas (65.34 MiB, suma de verificación `738462:313846546141:922703641`), `datetime`, `bigint`, `jsonschema`. Mediana de 5 ejecuciones; todas las sumas de verificación coinciden en las 16 implementaciones (15 lenguajes + Bun AOT). Cada carga de trabajo se ejecuta una vez dentro del proceso, así que JIT y la primera llamada entran en el tiempo medido. La medición cubre el comportamiento de CLI en frío. La dispersión en 5 ejecuciones está en `micro/results/summary.md` y en el informe.

## Qué muestran las mediciones

- Las pilas compiladas y los runtimes de JS se agrupan muy cerca en las lecturas de base de datos. Rust lidera `db_read`, seguido de Bun JIT, Bun AOT, Go. Kotlin lidera `db_write`. Bun JIT y Bun AOT lideran el barrido de alta concurrencia. Bun AOT lidera `upload`, seguido de Bun JIT y Rust. Las cifras exactas están en `index.html` y en las tablas siguientes.
- Rust lidera `cache_mixed`, seguido de Bun JIT, Bun AOT, Java, C#. Las latencias de cola se dispersan mucho más que el rendimiento. Alrededor de la mitad de las solicitudes fallan en la caché y van a PostgreSQL, mientras que el resto acierta en la clave caliente. PHP protege la clave caliente con un bloqueo distribuido de Redis entre sus workers, así que cada fallo paga un viaje de ida y vuelta por la red. Las demás implementaciones usan singleflight dentro del proceso. Rust lidera `cache_read`, seguido de Deno, Bun JIT, Bun AOT. Este escenario se ejecutó con sin errores.
- Rust lidera `mixed`, seguido de Bun AOT, Bun JIT, Go. Calculamos la degradación de cola p99 como la relación entre el escenario mixto y `db_read` aislado. C# y C++ muestran la menor degradación. Rust tiene la menor RAM en reposo, y Go ocupa el segundo lugar. PHP tiene la mayor RAM en reposo.
- El controlador determina los resultados de `pipeline20`. Go lidera, seguido de C#, C++, Deno. El grupo líder en `transfer` es compacto: Java, Kotlin, PHP, Bun AOT, Rust. Ruby cierra el grupo. Bun AOT lidera `aggregate`. PHP, Swift forman allí el grupo más bajo.
- Argon2id ejecuta hash y verify bajo un semáforo. Elixir, C# lideran, seguidos de Ruby, Bun AOT, Bun JIT. Dart cierra el grupo. Todas las implementaciones se mantienen dentro del límite de memoria para esta carga. Bun AOT muestra el menor pico de memoria, y Ruby muestra el mayor. C#, Swift, Kotlin retienen la mayor cantidad de memoria tras la carga. Rust retiene la menor. Python limita sus arenas mediante `MALLOC_ARENA_MAX=2`. Elixir usa `argon2_elixir` con `m_cost=14`. Deno calcula Argon2id en 8 workers WASM. Este escenario se ejecutó con ocurrieron errores; las cifras exactas están en el informe.
- QR PNG: cada implementación calcula el código QR y codifica el PNG por sí misma. Todas las implementaciones producen píxeles idénticos. Dart lidera el escenario QR, seguido de Rust, Bun AOT, C++. PHP cierra el grupo. Elixir lidera bcrypt, seguido de Bun AOT, Bun JIT.
- C# en .NET con Kestrel y Npgsql ocupa el segundo lugar en QR tras Rust. Esta pila se mantiene en el grupo líder en auth y cache_read. C# sigue a Go en `pipeline20`. C# muestra la menor degradación de cola en `mixed` de toda la muestra. Su pico de memoria pertenece al grupo superior, mientras que la RAM en reposo se mantiene baja.
- Java en hilos virtuales con JDK HttpServer se mantiene en el grupo superior en `mixed`, auth y el barrido de alta concurrencia. Esta pila pertenece al grupo inferior en `pipeline20`. Java ejecuta Argon2id notablemente más lento que el grupo líder. La JVM usa una cantidad considerable de memoria en reposo, y el arranque en frío pertenece al grupo más lento de esta muestra.
- Deno en `Deno.serve` con Rust/Hyper mantiene el segundo lugar en cache_read. Esta pila pertenece al grupo inferior en upload y QR. Deno calcula Argon2id mediante `hash-wasm` en 8 Web Workers y ocupa el último lugar del grupo de Argon2id. Deno muestra una RAM en reposo alta, y el arranque en frío pertenece al grupo más lento.
- Elixir en Bandit y Plug con Postgrex y Redix lidera Argon2id y bcrypt. Esta pila cierra el grupo de QR. Elixir pertenece al grupo inferior en `pipeline20` y parse. Los NIF `bcrypt_elixir` y `argon2_elixir` se ejecutan en 8 planificadores de CPU sucios. Elixir pertenece al grupo más lento en micro.
- Bun AOT compila el mismo código con `bun compile --trim --no-compile-function-source --obfuscate` en dos procesos. AOT usa menos RAM en reposo que JIT. El arranque en frío de AOT pertenece al grupo rápido. AOT termina micro más rápido que JIT y usa más memoria allí. AOT se sitúa en el grupo superior en Argon2id y muestra un pico de memoria bajo para ese escenario. AOT lidera a JIT en: db_write, auth, upload, media_read, large_json, parse, db_join, batch_write, transfer, mixed, qr. JIT lidera a AOT en: db_read, media, stream, cache_read, cache_mixed, pipeline20.
- JWT auth firma y verifica HS256 en 2 llamadas HTTP. Rust lidera, seguido de C++, Kotlin, Bun AOT, Bun JIT. Ruby cierra el grupo. Este escenario se ejecutó con sin errores.
- El SELECT complejo con JOIN sobre muchas filas empaqueta los resultados de forma compacta. Python lidera, seguido de Kotlin, Node, Java. Swift cierra el grupo. Java lidera las escrituras por lotes, mientras que PHP cierra ese grupo con una gran diferencia. Errores en ambos escenarios: sin errores.
- Leer un objeto almacenado desde S3 empaqueta el grupo superior de forma compacta. Bun AOT lidera, seguido de Bun JIT, Java, C++, C#. C++ lidera en JSON grande, seguido de Bun AOT, Bun JIT, Java. Elixir cierra el grupo JSON. Errores en ambos escenarios: sin errores.
- C++ lidera el análisis de URL y query/form. El grupo más lento aquí lo forman Ruby y Elixir.
- PHP lidera base64. Rust lidera el escape HTML y la validación UTF-8, mientras que Elixir cierra ese grupo. Go lidera HMAC-SHA256. C++ lidera la multiplicación de matrices, mientras que Python cierra el grupo con una gran diferencia.
- Go lidera AES-256-GCM. Deno cierra el grupo con una gran diferencia respecto a las demás implementaciones. Go, OpenSSL, .NET, JVM y Bun usan AES por hardware. RustCrypto `aes-gcm` en esta compilación en arm64 sigue la ruta de software. La suma de verificación de la etiqueta coincidió para cada implementación.
- Bun AOT lidera Brotli q4, seguido de Bun JIT. Go cierra el grupo con una gran diferencia. Bun y Bun AOT emiten un resultado comprimido mayor que las demás implementaciones. La suma de verificación FNV-1a de la salida descomprimida coincidió para cada implementación. Node y Deno pasan por `node:zlib`. Go usa el puerto `andybalholm/brotli` en Go puro sin CGO, y esa implementación paga el coste de la ruta de software.
- Bun AOT lidera gzip, seguido de Bun JIT y C#. Go cierra el grupo. Las implementaciones fijan el nivel de compresión de forma explícita cuando la API lo permite. C# usa solo `CompressionLevel.Optimal`. Los tamaños comprimidos por lenguaje están en la tabla micro. La suma de verificación FNV-1a de la salida descomprimida coincidió para cada implementación.
- MinIO actúa como cuello de botella en media, así que el rendimiento de las implementaciones converge. Bun JIT, Bun AOT lideran el grupo. PHP cierra el grupo. Cada implementación escribe el mismo objeto en `media`. Bun JIT muestra la menor CPU de aplicación por solicitud. Los clientes SDK añaden una parte notable al uso de CPU. Este escenario se ejecutó con sin errores.
- Rust muestra el mayor RPS limpio en step-load, seguido de Bun JIT, Go, Bun AOT. El punto de ruptura cae en el primer paso en el que los errores o las respuestas lentas superan el umbral SLA. Ruby cierra la lista de RPS limpio en este grupo.
- Micro en Docker en una VM Linux: Rust muestra el mejor tiempo total, seguido de Bun AOT, C++, Go. Dart cierra la lista, precedido por Python. Líderes por carga de trabajo: fib: C++, sieve: C++, regex: Bun AOT, sort: Bun AOT, json: Bun AOT, spawn: Bun AOT, ndjson: Bun AOT, alloc: C++, msgpack: Rust, lru: Swift, ed25519: Rust, gzip: Bun AOT, sha256: Bun AOT.

## No equivalencias que no nivelamos

La tabla completa está en `index.html` / `index.ru.html` (`#method-diff`). Los puntos siguientes nombran cada no equivalencia directamente:

- **HTTP y workers:** Go, Rust y Kotlin ejecutan un proceso sobre 2 vCPU. Node, Bun JIT, Python y Deno ejecutan 2 workers o procesos. Elixir ejecuta un proceso. PHP ejecuta 8 workers de FrankenPHP. C# y Java usan un pool de hilos e hilos virtuales. El modelo de workers pertenece a la pila y es lo que más define el rendimiento y las latencias de cola.
- **Singleflight en caché:** Go, Rust, Kotlin, Deno, Elixir, C# y Java mantienen el singleflight dentro del proceso. Node, Bun y Python mantienen un mapa inflight por worker. PHP usa un bloqueo distribuido de Redis (`SET NX PX 2000`) con polling. `cache_db_queries` cuenta el delta sobre las ventanas de warmup y medición de la sección de metodología.
- **`pipeline20`:** Go usa `pgx.Batch`. C# usa `NpgsqlBatch`. C++ usa el pipeline de libpq mediante `PQenterPipelineMode` con una sentencia preparada. Rust usa `try_join_all`. Node, Bun y Deno reservan conexiones y combinan promesas con `Promise.all`. Java y Kotlin ejecutan hilos virtuales y corutinas en paralelo sobre HikariCP. Elixir, Python y PHP ejecutan las consultas en secuencial o mediante un pool. El escenario mide cada controlador en su propio estilo de pipeline.
- **Backends criptográficos (`aesgcm`, `sha256`, `hmac`):** Go, OpenSSL (incluido C++), .NET, JVM y Bun enrutan AES y SHA mediante instrucciones por hardware. RustCrypto `aes-gcm` en arm64 sigue la ruta de software en esta compilación. Rust compila `sha2` con `asm`. PHP calcula mediante la biblioteca estándar. Mantenemos estos backends nativos durante la comparación. Un backend OpenSSL compartido ocultaría las diferencias de plataforma objeto de prueba. Dart ejecuta criptografía Dart pura (hashes de package:crypto, AES-GCM/Ed25519 de cryptography) sin bindings nativos: rutas por software en todas partes, brechas de decenas a cientos de veces frente a los stacks de hardware AES/SHA. Ruby (OpenSSL nativo) y Swift (swift-crypto/BoringSSL) también usan rutas nativas.
- **Brotli/gzip:** Bun 1.5 incluye su propio codificador Brotli en Rust y emite un resultado mayor que las demás pilas. C# `BrotliStream` carece de soporte explícito q4 y usa `CompressionLevel.Optimal`. Las implementaciones fijan el nivel 6 de gzip de forma explícita donde la API lo permite. Deno y C# aún producen tamaños de salida gzip fuera del rango de las demás pilas.
- **JSON (`parse`, `large_json`, JSON/NDJSON de micro), SDK de S3 (`media`/`media_read`), bibliotecas JWT (`auth`), KDF (`argon2`/`password`), QR, regex, MessagePack, Ed25519/spawn:** La comparación usa las bibliotecas de plataforma de cada ecosistema. Las diferencias de API, buffering y asignación forman parte del resultado.
- **`url`:** C# usa `WebUtility.UrlDecode` para decodificar. La división de pares y la conversión de `+` a espacio siguen siendo manuales en C#. Las demás pilas usan analizadores de formularios estándar.
- **`batch_write`:** tras la unificación, las 16 hacen un INSERT parametrico multi-row sobre 40 parámetros sin transacción explícita; solo quedan la sintaxis de parámetros (`$n`, `?`, `@pN`) y el controlador.

## Qué pila gana dónde

| Clase de tarea / escenario | Quién gana en la ejecución actual | Quién debería elegirla |
|---|---|---|
| I/O puro y bases de datos (`db_read`, `db_write`, `auth`, `cache_read`) | **Bun AOT**: db_read 64.5k; **Bun JIT**: db_write 14.9k; **Rust**: cache_read 93.6k; **Rust**: auth 51.7k | Bun AOT/JIT: TypeScript/BFF con RPS máximo; Rust/Go: colas predecibles, densidad de memoria y un flujo auth rápido |
| Mixto 70/15/10/5 y resiliencia de cola | **Rust** 62.1k (degradación 0.75×), **Bun AOT** 55.4k (0.79×), **Go** 51.6k (1.12×), **Bun JIT** 55.2k (0.74×) | Rust/Go: producción compacta; Bun: rendimiento máximo en un runtime JS |
| SQL pipeline, stream, parse | **Go**: `pipeline20` 7 744 (p99 71 ms), stream 15.6k, parse 7.5k; C# `NpgsqlBatch` 6 613; Bun AOT parse 11.4k | Go: un backend universal de I/O+CPU y procesamiento en streaming |
| QR PNG, bcrypt, Argon2id | QR: **Dart** 51.9k, Rust 51.6k, Bun AOT 41.8k. Argon2id: **Elixir** 64.8 rps, C# 58.6, Ruby 58.2; bcrypt: Elixir 17.0, Bun AOT 15.6 | Rust/Elixir: QR/cripto/CPU; Bun: módulos nativos de password |
| Upload y Media S3+PG | Upload: **Bun AOT** 17.6k, Bun JIT 15.5k, Rust 14.7k; Media (MinIO 1 vCPU): **Bun JIT** 223, Bun AOT 223, Rust 203 RPS (rango 69–223) | Bun: upload/media; Rust/Go: multipart rápido y previsibilidad |
| Step-load / punto de ruptura (SLA 100 ms) | **Rust** 70k→80k, Bun JIT 65k→70k, Go 60k→70k, Bun AOT 55k→65k, C++ 55k→60k, Java 40k→45k | Bun: RPS pico; Rust/Go: degradación predecible; PHP/Deno se saturan antes |
| Transfer FOR UPDATE (10 cuentas calientes) | **Java** 2 376, Kotlin 2 288, PHP 2 145, Bun AOT 2 001, Rust 1 952 | Rust/Go: un techo similar de bloqueos de PostgreSQL; la variante PHP con FrankenPHP es competitiva |
| Memoria y arranque en frío | idle: **Rust** 2.3 MiB, Go 2.7 MiB, C++ 11.4 MiB, Bun AOT 13.3 MiB; cold start: Dart 113 ms (el mejor), Rust 137; QR peak Rust 33.2 MiB | Rust/Go/Kotlin: pods K8s compactos y límites estrictos de 512 MiB |
| Micro CPU/CLI (hyperfine wall) | **Rust** 2.210 s, Bun AOT 2.477 s, C++ 3.162 s, Go 3.622 s, C# 3.933 s, Bun JIT 4.105 s; NDJSON Bun AOT 171 ms; sumas de verificación 25/25 | Bun AOT: CPU/CLI; Rust: CPU y memoria predecibles |
| Pilas empresariales | **C#**: auth 38.2k, cache_read 63.5k, QR 36.8k, pipeline20 6 613; **Java**: mixed 44.6k, sweep c=1000 42.7k, auth 33.2k | C#/.NET: Windows/Azure/K8s con un equipo .NET; Java: infraestructura JVM existente |

### Paridad de recursos (CPU × RAM, carga mixta, Rust = 1.0×)

Métrica: `CPU× = cpu_ms_per_req / Rust`, `RAM× = (peak − idle) / Rust (peak − idle)`, índice `√(CPU× · RAM×)` (menor es mejor). Post-load significa memoria anónima 2 s después de la carga. El pico de Go incluye arenas retenidas tras Argon2id.

| Pila | CPU ms/solicitud | CPU× | peak anon, MiB | RAM× | post, MiB | Índice |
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

## Retratos de las pilas

| Pila | Fortalezas | Debilidades | Dónde usar |
|---|---|---|---|
| **Rust** (`axum` + `deadpool-postgres`) | Líder en auth, cache_read y cache_mixed. Líder en QR. Fuerte en `mixed` y transfer. Mejor tiempo total en micro. Menor RAM en reposo y arranque en frío más rápido de la muestra | Umbral de entrada alto. El desarrollo es más lento que en Go | Puertas de enlace, criptografía, proxies, pods K8s compactos con límites estrictos de RAM |
| **Go** (`net/http` + `pgx`) | Líder en `pipeline20`. `mixed` fuerte con cola uniforme. Stream y parse fuertes. Arranque en frío rápido | La regex RE2 se ejecuta sin backtracking. El GC retiene arenas tras Argon2id | Backend universal y microservicios con carga mixta de I/O y CPU, CLI, procesamiento en streaming |
| **Bun JIT** (`Bun.serve` + `Bun.sql`) | Líder en db_read y en el barrido de alta concurrencia. Media fuerte. Los módulos nativos cubren json, gzip, password, formData y S3Client | La memoria en reposo supera a Rust y Go. Micro se ejecuta más lento que Rust y Bun AOT. JIT muestra una dispersión notable en hash bajo carga en segundo plano | BFF y API orientadas a I/O en TypeScript dentro del mismo ecosistema JS |
| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | RAM en reposo baja y arranque en frío rápido. Upload y parse fuertes. Segundo tiempo total en micro. Va por detrás de JIT en: db_read, media, stream, cache_read, cache_mixed, pipeline20 | El binario compilado sigue siendo grande y requiere `libstdc++`. El uso de memoria en micro supera al de JIT | CLI, workers y despliegues edge donde importan el arranque en frío y la RAM en reposo. JIT mantiene su lugar para otros casos |
| **Kotlin** (`Ktor` + `HikariCP` + coroutines) | Auth y cache_read uniformes. QR en la zona media. Redis, S3, multipart y JWT usan el mismo stack que Java, con corutinas en lugar de hilos | db_read, parse, aggregate y `pipeline20` débiles. La JVM retiene casi toda la memoria tras la carga | Servicios JVM en Ktor en equipos con un stack Java, donde las corutinas encajan mejor en el código que los hilos |
| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | Segundo lugar en cache_read. db_read y auth uniformes. `pipeline20` pertenece al grupo superior. Implementación propia de QR y PNG | Upload y QR pertenecen al grupo inferior. Un solo proceso `Deno.serve` limita el paralelismo. Argon2id en WASM `hash-wasm` ocupa el último lugar y muestra un pico de memoria alto | Servicios TS y JS en un runtime moderno con HTTP de Rust/Hyper dentro del ecosistema npm |
| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | db_read y auth fuertes para un stack BEAM. Líder en Argon2id y bcrypt. RAM en reposo moderada | Upload mediante Plug.Parsers pertenece al grupo inferior. Parse, QR y `pipeline20` pertenecen al grupo inferior. Micro se sitúa cerca del final en tiempo y memoria | Servicios BEAM con I/O concurrente. El trabajo pesado de CPU y JSON encaja mejor en un NIF o un puerto |
| **Node.js** (`node:http` + `postgres.js`) | I/O y caché estables con un cache_read fuerte. `pipeline20` uniforme. Ecosistema npm maduro | La RAM en reposo pertenece al grupo superior. La cola se ensancha con alta concurrencia. `mixed` pertenece al grupo inferior. LRU en micro pertenece al grupo más lento | Servicios web clásicos y BFF donde el soporte de npm y LTS importa más que el ahorro de memoria |
| **PHP 8.4** (FrankenPHP worker) | El modo worker con PDO muestra un transfer competitivo. `pipeline20` pertenece al grupo medio con una cola uniforme | Las escrituras en base de datos pertenecen al grupo inferior. Aggregate cierra el grupo. La RAM en reposo alcanza el nivel más alto de la muestra, y el arranque en frío es lento | Aplicaciones web y API existentes con lógica transaccional. Migrar a FrankenPHP evita aquí una reescritura |
| **Python** (`aiohttp` + `asyncpg`) | Aggregate fuerte para una pila interpretada. Argon2id pertenece a la parte superior media del grupo. SHA-256 en micro pertenece al grupo rápido | La memoria en reposo y el pico pertenecen al grupo superior. El arranque en frío es lento. Micro cierra la lista de tiempos. La cola en el barrido alcanza el nivel más ancho de la muestra | Pegamento de AI y ML, orquestación de API, servicios con trabajo pesado en bibliotecas de C y Rust |
| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | Segundo lugar en QR. Auth y cache_read fuertes. `pipeline20` sigue a Go. Degradación de cola baja en `mixed`. Micro pertenece al grupo rápido | db_read pertenece a la parte inferior media del grupo. El pico de memoria pertenece al grupo superior. El arranque en frío es más lento que en Go y Rust | Backend empresarial en Windows, Azure y Kubernetes en equipos con un stack .NET listo |
| **Java 25** (`HttpServer` + virtual threads) | `mixed` fuerte con auth uniforme. db_read fuerte. El rendimiento del barrido de alta concurrencia pertenece al grupo superior | La RAM en reposo, el pico de memoria y el arranque en frío pertenecen al grupo superior o más lento de la muestra. `pipeline20` pertenece al grupo inferior. El tiempo de CPU en micro es alto | Servicios JVM empresariales. Los hilos virtuales igualan el I/O mixto y concurrente a costa de la memoria JVM |
| **C++** (`Drogon` + `libpq` + `hiredis`) | db_read, auth y db_write fuertes. Segundo lugar en QR. `mixed` fuerte con degradación de cola baja. Micro pertenece al grupo más rápido. RAM en reposo baja | Drogon, ORM asíncrono, Redis, HttpClient y el pipeline de libpq requieren trabajo manual. Multipart y S3 SigV4 siguen escritos a mano. Los escenarios de CPU y CLI rinden menos que los de I/O | Puertas de enlace de sistema, proxies y servicios de alta carga donde C++ encaja en el proceso |

## Regla práctica de selección

- Los pods compactos y una factura de nube baja apuntan a Rust. Esta pila lidera QR, `mixed` y cache_read. Rust muestra la menor RAM en reposo de la muestra. Los valores exactos están en las tablas del informe.
- Go sostiene una carga mixta en un rol de backend universal. Esta pila lidera `pipeline20`. Stream y parse pertenecen a los escenarios fuertes de Go.
- Un equipo TypeScript con carga de I/O mira hacia Bun. JIT lidera db_read y el barrido de alta concurrencia. AOT lidera upload y muestra una RAM en reposo baja. AOT supera a JIT en transfer.
- Un proyecto Python o PHP existente no necesita reescritura para trabajo CRUD. Python gana al mover el trabajo pesado a módulos nativos de C y Rust. PHP gana al pasar al modo worker de FrankenPHP.
- Un equipo empresarial con infraestructura .NET elige C#. Esta pila mantiene el segundo lugar en QR tras Rust. Auth y cache_read pertenecen al grupo líder de C#.
- Una empresa con infraestructura JVM elige Java cuando importan el I/O mixto y concurrente. Los hilos virtuales igualan la carga `mixed`. La memoria JVM forma el precio de ese comportamiento.
- Un runtime TypeScript con `Deno.serve` en Rust/Hyper encaja en equipos dentro del ecosistema npm. Cache_read pertenece a los escenarios fuertes de Deno. Upload, QR y Argon2id pertenecen al grupo lento.
- Una pila BEAM en Bandit, Plug, Postgrex, Redix, Joken y Req encaja en servicios con I/O concurrente. Elixir lidera Argon2id. Upload, parse y QR pertenecen al grupo inferior.
- El límite superior de CPU y memoria proviene de C++ con Drogon. Esta pila rinde fuerte en db_read y auth. El trabajo manual de memoria, controladores y compilación forma el precio.
- Los equipos eligen Node.js cuando la madurez del ecosistema y el soporte LTS pesan más que el uso de memoria y las colas anchas en alta concurrencia.
- Kotlin encaja en servicios JVM en Ktor en equipos con un stack Java listo. Las corutinas simplifican el código concurrente en esos servicios.

## Metodología y limitaciones

- Una máquina (Apple M1 Pro). En realworld con Docker/OrbStack, aplicación 2 vCPU / 512 MiB, PostgreSQL 17 2 vCPU / 1 GiB, Redis 1 vCPU / 256 MiB y MinIO S3 1 vCPU / 256 MiB. Micro se ejecuta en el host o en contenedores Linux de la VM de Docker (`--docker`, sin límites cgroup).
- La dispersión entre ejecuciones en algunos escenarios alcanza decenas de porcentaje (véase `Run-to-run spread` en el resumen/informe). La carga en segundo plano del host o de la VM afecta a las colas y al planificador (por ejemplo, `hash` de Bun JIT en micro).
- Todos los bancos verifican los mismos contratos y sumas de verificación. Los detalles, advertencias y tablas completas están en [`realworld/README.md`](realworld/README.md), [`micro/README.md`](micro/README.md), [`index.html`](index.html) y `*/results/`.

## Añadir un lenguaje

El registro es `langs.json` en la raíz del repositorio: una entrada por implementación (id, nombre visible, colores, distintivo de runtime, directorio de la aplicación, comando micro, fila de la tabla de pilas en ambos lenguajes). Todo lo demás deriva de él: listas de lenguajes y compilaciones de imágenes del ejecutor, nombres/colores/distintivos del informe, tablas de nombres de los README.

Para añadir un lenguaje:

1. Añade la entrada a `langs.json`.
2. Añade la aplicación en `realworld/apps/<dir>` con un `Dockerfile` (o define `dockerfile` en el registro).
3. Añade las fuentes de `micro/compute/<dir>` y un bloque de compilación en `micro/run.py` (las compilaciones dependen del toolchain y siguen siendo manuales).
4. Opcionalmente añade prosa por lenguaje: la nota de pila en el informe, el retrato en el generador del README raíz.

No hace falta editar ningún otro archivo para que el lenguaje aparezca en ejecutores, informes, colores, distintivos y tablas de pilas.
