# Micro/CLI benchmark: Go, Rust, Kotlin, C++, Node, Bun JIT, Bun AOT, Deno, Elixir, Python, PHP, C#, Java, Dart, Ruby, Swift

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | **Español** | [中文](README.zh.md) | [한국어](README.ko.md) | [日本語](README.ja.md)

Este benchmark mide trabajo de CPU y CLI en 25 cargas de trabajo idénticas. hyperfine recoge las métricas del proceso. Ejecuta el benchmark en local o en contenedores Linux con `--docker`. Un Mac solo necesita Docker para el modo contenedor. `../realworld` cubre HTTP, bases de datos y trabajo de red.

Lenguajes y bibliotecas: Go, Rust, Kotlin 2.5 (`kotlinx.serialization`, stdlib de JVM, Jackson msgpack, `brotli4j`), C++ (`g++ 14`, OpenSSL, zlib, `libbrotli`, PCRE2, RapidJSON, `msgpack-cxx`), Node, Bun JIT, Bun AOT (`bun compile --trim --no-compile-function-source --obfuscate` 1.5.0, el mismo `compute/bun/bench.ts`), Deno 2.9 (`node:crypto`/`node:zlib`, npm `@msgpack/msgpack`), Elixir 1.19 (`JSON` integrado, `:crypto` Ed25519/GCM, NIF `:brotli`, `Msgpax`), Python 3 (`msgpack`, `cryptography`, `brotli`), PHP 8.x (CLI, opcache+JIT, `ext-msgpack`, `ext-brotli`), C# / .NET 10 (BouncyCastle para Ed25519, `BrotliStream`, MessagePack-CSharp), Java 25 (BouncyCastle Ed25519, `brotli4j`, Jackson y `jackson-dataformat-msgpack`, hilos virtuales), Dart 3.14 (hashes de `package:crypto`, `cryptography` AES-GCM/Ed25519, `msgpack_dart`, AOT vía `dart compile exe`), Ruby 3.4 (`openssl` crypto, `msgpack`, `json_schemer`, `brotli`), Swift 6.2 (`swift-crypto`, `swift-msgpack`, `swift-json-schema`, `BigInt`, AOT vía `swift build -c release`). Para una ejecución local necesitas `brew install php hyperfine`, el SDK de .NET 10 y JDK 25/Maven; pon PHP en el PATH y ejecuta Python mediante `python3`. El modo Docker no necesita toolchains locales.

## Estructura

Cada lenguaje guarda su código en su propia carpeta `compute/<language>/`. Cada carpeta contiene el mismo conjunto de cargas de trabajo:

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
  bin/       # binarios Go/Kotlin compilados (no se guardan en git)
  results/   # summary.md, raw.json, hyperfine.json, hyperfine-*.json
  package.json, node_modules/  # @msgpack/msgpack para Node/Bun JIT/Bun AOT (bun install)
  .venv/     # opcional: python3 -m venv .venv && .venv/bin/pip install msgpack
  run.py     # compilación + ejecución + verificación de sumas de verificación + resumen
  Dockerfile # 16 targets (go/rust/kotlin/node/bun/bun-aot/deno/elixir/python/php/csharp/java/cpp/dart/ruby/swift) + hyperfine 2.0.0
  .dockerignore
  README.md
```

## Cargas de trabajo

- `fib`: recursivo `fib(38)`;
- `sieve`: criba de Eratóstenes hasta 50 000 000;
- `hash`: FNV-1a (32-bit) sobre 64 MiB × 4 pasadas;
- `sha256`: SHA-256 de 64 MiB (Rust `sha2` con `asm`, Go `crypto/sha256`, C++ OpenSSL, JS `node:crypto`);
- `gzip`: 200× gzip+gunzip de 64 KiB;
- `brotli`: 200× compresión+descompresión Brotli q4 de 64 KiB (C++: `libbrotli`) (el mismo texto repetido que en `gzip`), `lgwin=22`, genérico: Go `andybalholm/brotli` (Go puro, sin CGO: su mediana refleja la ruta en Go puro), crate de Rust `brotli`, Kotlin (JVM) `brotli4j`, Node/Deno `node:zlib` (libbrotli), Bun: su propia implementación, Elixir NIF `:brotli` (C), paquete de Python `brotli` (C), extensión de PHP `brotli` (C), C# `BrotliStream` (.NET), Java `brotli4j` (libbrotli nativa); suma de verificación FNV-1a de la salida descomprimida `1002184871:13107200`, el tamaño comprimido va al campo `size`. Bun y Bun AOT escriben una salida comprimida mayor con esta entrada que las demás implementaciones. `../index.html` da los tamaños comprimidos de cada lenguaje.
- `regex`: 100 000 × 16 comprobaciones de correo;
- `sort`: ordenación de 2 000 000 u32 (xorshift32, determinista);
- `alloc`: 500 000 registros `{id, v}`, construcción+suma repetida 10 veces (suma de verificación de una construcción);
- `json`: 100 000 × parse+stringify a un modelo DOM/dinámico en las 16: Go `goccy/go-json` a `map[string]any`, C++ RapidJSON, Rust `serde_json::Value`, Kotlin `kotlinx.serialization` JsonElement, C# `JsonDocument`/`JsonElement`, Java Jackson `JsonNode`, Node/Bun JIT/Bun AOT/Deno `JSON.parse/stringify`, Python `json`, PHP `json_decode/encode`, Elixir `JSON` integrado; `hash`: un bucle FNV-1a de 32-bit manual en las 16 (PHP sin `hash_init` nativo), `gzip` en Kotlin (JVM) es `Gzip6OutputStream` (nivel 6).
- `msgpack`: 200 000 × decode+encode del mismo payload en MessagePack (Go `vmihailenco/msgpack/v5`, C++ `msgpack-cxx`, Rust `rmp-serde`, Node/Bun JIT/Deno `@msgpack/msgpack`, Python `msgpack`, C# `MessagePack` (MessagePack-CSharp), Java `jackson-dataformat-msgpack` (Jackson sobre `msgpack-core`), Elixir `Msgpax`, PHP `ext-msgpack` (PECL), Kotlin Jackson msgpack). La suma de verificación incluye la longitud del buffer codificado: debe ser la misma (142 bytes).
- `spawn`: 100 000 tareas ligeras, cada una calcula `(i*31+7) % 1000`, los resultados se recogen vía canal/cola/promesas (`49950000`): Go: goroutines + chan con buffer; Rust: Tokio `spawn` + `mpsc`; Node/Bun JIT/Deno: 100k promesas de microtarea; Elixir: 100k procesos `spawn` + mensajes; Python: `asyncio.gather` 100k corutinas; PHP: 100k generadores; Kotlin: 100k corutinas async/await (`Dispatchers.Default`); C++: 4 hilos del SO + una cola de 100k tareas en heap (`new/delete` + mutex/cond).
- `dot`: producto punto float64 de 4 000 000 elementos (`a[i]=(i%1024)*0.5`, `b[i]=((i*31+7)%1024)*0.25`), los arrays se preparan antes del temporizador, el bucle cronometrado se repite 5 veces (suma de verificación de un producto); las sumas son exactas en fracciones binarias, suma de verificación = `round(sum*8) = 1058808434432`; Go/Rust/Kotlin: `DoubleArray`/Vec, JS: `Float64Array`, Python: `array('d')`, PHP: arrays.
- `lru`: caché LRU sobre 500 000 operaciones (capacidad 4096, claves 0..99 999, xorshift32): Go: map + punteros, Rust: HashMap + arena de índices, Kotlin: su propio hash de direccionamiento abierto + índices (borrado por desplazamiento hacia atrás), Node/Bun JIT/Deno: `Map` (delete+set), Python: `OrderedDict`, PHP: array ordenado; la suma de verificación es la suma de aciertos y expulsiones (`247706353`).
- `ed25519`: 10 000 × firma+verificación (semilla `0x00..0x1f`, mensaje de 64 bytes `(i*7+3)&0xff`, suma de verificación = primeros 4 bytes de la firma BE = `1830844481`): Go `crypto/ed25519`, C++ OpenSSL EVP, Rust `ed25519-dalek`, Kotlin (JVM) `EdEC`/`EdDSA`, Node/Bun JIT/Deno `node:crypto` (OpenSSL), Python `cryptography`, PHP `sodium_crypto_sign_*` (libsodium); Elixir: `:crypto` (`eddsa`/`ed25519`).
- `base64`: 64 KiB × 200 ciclos de codificación+decodificación (`(i*31+7)&0xff`, 65536 bytes): Go, Node, Bun, Deno, Python, PHP, C#, Java, Kotlin y Elixir usan códecs integrados, en Rust: el crate `base64` (no está en std), en C++: su propio códec; suma de verificación `17550000`.
- `html`: 64 KiB × 1000: validación UTF-8 con el validador integrado (C++: un validador escrito a mano) y escape HTML `& < > " '` se convierte en `&amp; &lt; &gt; &quot; &#39;`; la entrada se construye desde un patrón de 32 bytes con cirílico y emoji; suma de verificación FNV-1a `4285275589`.
- `hmac`: 20 000 × HMAC-SHA256 de un mensaje de 4 KiB con una clave de 32 bytes; Rust usa los crates `hmac` y `sha2`, C++: OpenSSL HMAC, el resto: stdlib/crypto; suma de verificación `ca51e70e321cefcc85acbd2f20b0d146bf6103393ab75ade8a720720bbb5d758`.
- `matmul`: 120×120 float64 × 3 iteraciones, orden ingenuo i-j-k sin BLAS; suma de verificación redondeada a 1e-3: `430443408`.
- `aesgcm`: 20 000 × AES-256-GCM de un mensaje de 4 KiB con AAD `bench-aad-000001`: cifrado+descifrado, cada mensaje tiene su propio nonce (primeros 8 bytes fijos, últimos 4: contador big-endian); Go `crypto/aes` + `crypto/cipher`, C++ OpenSSL EVP, Rust `ring` (AES-GCM con aceleración por hardware ARMv8), Kotlin (JVM) `Cipher` (SunJCE), JS `node:crypto`, Elixir `:crypto`, Python `cryptography`, PHP `openssl_encrypt`, C# `AesGcm`, Java `Cipher`; suma de verificación de la etiqueta `041425e5d64b21002ec65e68d1ad38fc`.
- `url`: 2000 iteraciones sobre 8 URL y 4 cuerpos `application/x-www-form-urlencoded`: análisis de scheme, host, port, path y query, más decodificación de `%XX` y `+` en claves y valores (incluidos UTF-8 `%D0%BF…` y emoji); suma de verificación `136780000`. Go `net/url`, C++ su propio analizador, crate de Rust `url`, JS `URL`/`URLSearchParams`, Elixir `URI.query_decoder`, Python `urllib.parse`, PHP `parse_url`/`parse_str`, C# `Uri` + decodificación de formularios escrita a mano, Java `URI` + `URLDecoder`, Kotlin (JVM) `URI` + `URLDecoder`.
- `ndjson`: análisis streaming de `data/events.ndjson` (850 000 líneas; el archivo generado difiere en tamaño del formato de la especificación; `run.py` lo genera una vez): lectura línea a línea (buffer de 64 KiB) + analizador JSON, filtro `ok == true && status < 500`, agregados `matched:id_sum:lat_sum_x100` (`round(latency_ms*100)`); suma de verificación real para este generador `738462:313846546141:922703641` (la misma en las 16 implementaciones; la de la especificación `...5792108...706019` no concuerda con este generador); cada implementación lee el archivo en streaming línea a línea. Go: `bufio.Scanner` + `goccy/go-json` a `map[string]any`; Rust: `BufReader::read_line` + `serde_json::Value`; Kotlin: `bufferedReader` + `kotlinx.serialization` JsonElement; Node: `createReadStream` + `readline`; Bun JIT y Bun AOT: `Bun.file().stream()` + `readline`; Deno: `Deno.open` + análisis streaming por líneas; Elixir: `File.stream!` + `JSON` integrado; Python: `for line in open(path,'rb')`; PHP: `fgets` + `json_decode`; C#: lector de líneas con buffer + `JsonDocument.Parse` (DOM por línea); Java: `BufferedReader` + Jackson `ObjectMapper.readTree` (DOM por línea), C++: `std::getline` + RapidJSON.
- `datetime`: roundtrip de formato+análisis ISO8601, 10000 marcas de tiempo (`1700000000+i*10007`); suma de verificación `17500299965000`.
- `bigint`: 2000! precisión arbitraria, mod 1000000007; suma de verificación `100292593`.
- `jsonschema`: 2000 documentos contra un esquema fijo (400 válidos); validador canónico por ecosistema; suma de verificación `400`.

## Cómo leer el código

`micro/compute/<language>/` tiene la misma estructura:

- Entrada: `main.go` / `main.rs` / `Main.kt` / `bench.ts` / `bench.exs` / `bench.py` / `bench.php` / `Program.cs` / `Bench.java`: lee `MICRO_ONLY`, ejecuta las 25 cargas de trabajo en orden e imprime una línea JSON (`bench`, `ms`, `checksum`, `size`).
- `math`: `fib`, `sieve`, `dot`, `lru`, `matmul`, `bigint`.
- `crypto`: `fnv1a` (`hash`), `ed25519`, `hmac`, `aesgcm`; la entrada también llama directamente a `sha256` donde una carga de trabajo lo necesita.
- `text`: `regex`, `json`, `msgpack`, `base64`, `html`, `url`, `ndjson`, `datetime` y `jsonschema` y sus constantes de entrada.
- `compression`: `gzip`, `brotli`.
- `runtime`: `sort`, `alloc`, `spawn`.

Los nombres de archivo evitan las limitaciones del lenguaje. Python usa `math_bench.py` y `compression_bench.py` y así evita ocultar la biblioteca estándar. Java usa `MathBench` y `RuntimeBench` y así evita chocar con `java.lang.Math` y `Runtime`. C# usa `Program`, `Math`, `Crypto`, `Text`, `Compression` y `Runtime`. El proyecto C# `bench.csproj` recoge cada archivo `*.cs`.

## Ejecución

```sh
cd ~/Development/benchmarks/micro
python3 run.py                              # en local: compilación + 5 mediciones + hyperfine
python3 run.py --docker                     # todo en contenedores Linux, sin toolchains locales
python3 run.py --docker --langs go --hyperfine  # comprobar hyperfine en el contenedor
python3 run.py --only ndjson --langs go     # incremental: solo cargas/lenguajes seleccionados
python3 run.py --docker --only ndjson --langs go  # lo mismo en Docker (imágenes micro-<lang>)
python3 run.py --langs python --hyperfine   # recalcular hyperfine solo para el lenguaje
COMPUTE_RUNS=3 python3 run.py
```

Modo Docker (`--docker` o `MICRO_DOCKER=1`; `--local` fuerza el modo local): `run.py` construye las imágenes `micro-<lang>` desde `micro/Dockerfile` (`--target <lang>`, `--rebuild` añade `--no-cache`), dentro: Go 1.27, Rust 1.100 (`lto`), Kotlin 2.5 (JVM 25, Jackson + brotli4j), C++ (g++ 15, OpenSSL, zlib, libbrotli, PCRE2, RapidJSON, msgpack-cxx), Node 26 + `@msgpack/msgpack`, Bun JIT 1 + `@msgpack/msgpack`, Bun AOT 1.5 (`bun compile --trim --no-compile-function-source --obfuscate` construye el binario AOT, runtime `alpine:3.20` + `libstdc++`/`libgcc`), Deno 2.9.10 + `@msgpack/msgpack`, Elixir 1.19 (alpine, `Msgpax` y NIF `brotli` mediante Mix), Python 3.15 + `msgpack`/`cryptography`/`brotli`, FrankenPHP PHP 8.6 (opcache+JIT, sodium, `ext-msgpack`, `ext-brotli`), .NET 10 SDK/Runtime + BouncyCastle + MessagePack-CSharp, JDK 25 (compilación con Maven, runtime JRE temurin, Jackson MessagePack), Dart 3.14 (AOT `dart compile exe`), Ruby 3.4, Swift 6.2 (AOT `swift build -c release`) y hyperfine 2.0.0; `run.py` monta `data/events.ndjson` de solo lectura en `/data/events.ndjson`. El cómputo y hyperfine se ejecutan dentro de contenedores (hyperfine escribe `results/hyperfine-<lang>.json` mediante el bind-mount `/results`; run.py arranca el contenedor con el `--user` del host para que los archivos sigan siendo accesibles). `run.py` calcula las medianas y fusiona los resultados sin procesar igual en ambos modos. Escribe `mode: docker` o `local host` en `results/raw.json` y `summary.md`. Solo necesitas `docker` y `python3`.

Modo incremental (`--only a,b`, `--langs x,y`): las implementaciones leen `MICRO_ONLY` y omiten las cargas de trabajo no seleccionadas. `run.py` fusiona los resultados de 5 ejecuciones línea a línea en `results/raw.json` y conserva benches y lenguajes antiguos. Recalcula las medianas desde los datos sin procesar fusionados y actualiza automáticamente `summary.md` y `../index.html`. `hyperfine` mide todo el conjunto de cómputo, así que las ejecuciones parciales lo omiten. Pasa `--hyperfine` para forzar una ejecución. Con `--langs`, `--hyperfine` repite hyperfine solo para esos lenguajes.

Necesario: `go`, `cargo`, `dart`, `g++` + OpenSSL/zlib/libbrotli/PCRE2/rapidjson/msgpack-cxx (para C++), `node`, `bun`, `deno`, `elixir`, `python3`, `php`, `dotnet` 10, `mvn`/JDK 25, `libpcre2`, `libbrotli`, opcionalmente `hyperfine`. Las compilaciones locales de `bun-aot` también necesitan `bun`, porque `run.py` llama a `bun compile --trim --no-compile-function-source --obfuscate` en local. Sin `bun`, elige `--docker` o quita `bun-aot` de `--langs`. Ejecuta `bun install` en `micro/` y aportará `@msgpack/msgpack` para Node, Bun JIT y Bun AOT. Instala `msgpack` y `cryptography` en Python con `python3 -m venv .venv && .venv/bin/pip install msgpack cryptography brotli`. `run.py` usa `.venv/bin/python` cuando ese archivo existe. Ejecuta `pecl install msgpack brotli && docker-php-ext-enable msgpack brotli` para PHP en local. Ejecuta `mix deps.get` en `micro/compute/elixir` para `Msgpax` y `brotli`. El modo Docker instala todo esto dentro de las imágenes automáticamente. Para ejecuciones rápidas: `COMPUTE_RUNS=1 python3 run.py` (Python se ejecuta lento: el conjunto completo cubre 16 implementaciones × 5 ejecuciones más hyperfine). Resultados: `results/summary.md`, `raw.json`, `hyperfine.json`.

Limitaciones: el benchmark se ejecutó en una máquina M1 Pro. Cada lenguaje recibió entradas idénticas y comprobó una suma de verificación común. Cada carga de trabajo se ejecuta una vez dentro de su proceso. El temporizador arranca antes de la primera llamada, así que cada medición incluye el calentamiento de JIT y los efectos de la primera llamada. La mediana entre procesos sigue incluyendo ese coste de arranque en frío. `results/summary.md` y `../index.html` publican la dispersión entre ejecuciones. Bun AOT compila el mismo TypeScript con `bun compile --trim --no-compile-function-source --obfuscate`. Las tablas del informe comparan Bun AOT con Bun JIT en tiempo de pared de hyperfine, memoria residente pico y medianas por carga de trabajo. El binario AOT requiere `libstdc++`. Este benchmark cubre trabajo de CPU y CLI, y excluye el trabajo de red y de base de datos.

AES-256-GCM: Go llama a `crypto/aes` y `crypto/cipher`. Python, PHP, Elixir, Node y C++ llaman a OpenSSL. .NET, la JVM y Bun usan rutas AES por hardware donde la plataforma las ofrece. RustCrypto `aes-gcm` en arm64 en esta compilación sigue una ruta de software. `../index.html` da la mediana de cada lenguaje.

Brotli q4: Bun usa su propio codificador Brotli. Bun y Bun AOT escriben una salida comprimida mayor que las demás implementaciones con esta entrada. Go ejecuta la biblioteca `andybalholm/brotli` en Go puro sin CGO, así que la mediana de Go refleja esa ruta en Go puro. `../index.html` da las medianas y los tamaños comprimidos de cada lenguaje.

gzip: las implementaciones fijan el nivel 6 de forma explícita donde su API permite un nivel. C# fija solo `CompressionLevel.Optimal`. `../index.html` da las medianas y los tamaños comprimidos de cada lenguaje.

Análisis de URL y query/form: C++ analiza las URL con su propio analizador. C# decodifica con la biblioteca estándar y divide los pares a mano, incluida la conversión de `+` a espacio. Los demás lenguajes usan analizadores de formularios integrados. `../index.html` da la mediana de cada lenguaje.

Codificación, HTML, HMAC y matriz: la mayoría de los lenguajes codifica y decodifica base64 con códecs integrados. Rust usa el crate `base64`, y C++ incluye su propio códec. Cada implementación valida UTF-8 con un validador integrado, mientras que C++ usa un validador escrito a mano. `hmac` llama a la biblioteca HMAC-SHA256 de cada lenguaje. `matmul` ejecuta un bucle ingenuo i-j-k sin BLAS. `../index.html` da las medianas de `base64`, `html`, `hmac` y `matmul`.

No equivalencias: estas cargas de trabajo comparan backends y API diferentes. `../index.html` enumera cada diferencia en la sección "Where the implementations are not equivalent":

- `sha256`, `hmac`, `aesgcm`: los backends criptográficos difieren. Rust `sha2` usa `asm`. Python, PHP, Elixir y JS llaman a OpenSSL. Rust `aesgcm` llama a `ring` con las extensiones criptográficas ARMv8. PHP `hash` y `hash_hmac` llaman a la lenta biblioteca estándar.
- `brotli`, `gzip`: las implementaciones y las API difieren. Bun 1.5 codifica Brotli con su propio codificador Rust y escribe una salida mayor que las demás implementaciones con esta entrada. C# `BrotliStream` y `CompressionLevel.Optimal` no fijan un nivel q4 explícito. gzip fija el nivel 6 de forma explícita donde la API lo permite. Deno y C# aún escriben una salida gzip mayor que los resultados más pequeños aquí. Las tablas del informe dan los tamaños.
- `url`: C# decodifica con la biblioteca estándar y divide los pares a mano. También convierte `+` a espacio a mano. Las demás implementaciones usan analizadores de formularios integrados.
- `json`/`ndjson`/`msgpack`/`regex`/`ed25519`/`spawn`/`matmul`: cada ecosistema aporta sus bibliotecas integradas y sus modelos de tareas. `matmul` redondea su suma de verificación a 1e-3 y se ejecuta sin BLAS.

En modo Docker, los contenedores se ejecutan sobre vCPU de la VM de Docker u OrbStack (Linux arm64/amd64). Por tanto, los milisegundos absolutos difieren de una ejecución local en macOS. Los contenedores ven todas las CPU de la VM y no tienen límites cgroup. hyperfine mide el RSS mediante wait4. `../index.html` contiene los gráficos y las tablas, y `bun run ../report/src/main.tsx` construye el informe.

La carga en segundo plano en un host compartido puede mover un hilo a un E-core. La carga pesada en segundo plano afecta en particular a `hash` de Bun JIT. macOS coloca el hilo bajo carga, y el coste del planificador entra en el tiempo medido. Por tanto, la mediana de `hash` de Bun JIT puede caer en el modo lento. Go regex ejecuta RE2 sin backtracking. PHP `sha256` llama al lento hash de la biblioteca estándar. Python y PHP ejecutan `hash` como un bucle de intérprete sobre toda la entrada, así que sus medianas llevan la sobrecarga del intérprete. `../index.html` da las medianas.
