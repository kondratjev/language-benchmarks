# Micro/CLI benchmark: Go, Rust, Kotlin, C++, Node, Bun JIT, Bun AOT, Deno, Elixir, Python, PHP, C#, Java, Dart, Ruby, Swift

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | **日本語**

このベンチマークは、同一のワークロード25件について CPU と CLI の作業を測定します。hyperfine がプロセス指標を収集します。ベンチマークはローカルで実行するか、`--docker` を使って Linux コンテナで実行します。Mac ではコンテナモードに Docker だけが必要です。`../realworld` は HTTP、データベース、ネットワークの作業をカバーします。

言語とライブラリ: Go、Rust、Kotlin 2.5（`kotlinx.serialization`、JVM 標準ライブラリ、Jackson msgpack、`brotli4j`）、C++（`g++ 14`、OpenSSL、zlib、`libbrotli`、PCRE2、RapidJSON、`msgpack-cxx`）、Node、Bun JIT、Bun AOT（`bun compile --trim --no-compile-function-source --obfuscate` 1.5.0、同じ `compute/bun/bench.ts`）、Deno 2.9（`node:crypto`/`node:zlib`、npm `@msgpack/msgpack`）、Elixir 1.19（組み込み `JSON`、`:crypto` Ed25519/GCM、NIF `:brotli`、`Msgpax`）、Python 3（`msgpack`、`cryptography`、`brotli`）、PHP 8.x（CLI、opcache+JIT、`ext-msgpack`、`ext-brotli`）、C# / .NET 10（Ed25519 には BouncyCastle、`BrotliStream`、MessagePack-CSharp）、Java 25（BouncyCastle Ed25519、`brotli4j`、Jackson と `jackson-dataformat-msgpack`、仮想スレッド）、Dart 3.14（`package:crypto` ハッシュ、`cryptography` AES-GCM/Ed25519、`msgpack_dart`、`dart compile exe` による AOT）、Ruby 3.4（`openssl` 暗号、`msgpack`、`json_schemer`、`brotli`）、Swift 6.2（`swift-crypto`、`swift-msgpack`、`swift-json-schema`、`BigInt`、`swift build -c release` による AOT）。ローカル実行には `brew install php hyperfine`、.NET 10 SDK、JDK 25/Maven が必要です。PHP を PATH に入れ、Python は `python3` 経由で実行します。Docker モードにはローカルのツールチェーンは不要です。

## 構成

各言語はコードを独自の `compute/<language>/` フォルダに保持します。すべてのフォルダに同じワークロード一式が入っています:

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
  bin/       # ビルド済みの Go/Kotlin バイナリ（git に保持しない）
  results/   # summary.md, raw.json, hyperfine.json, hyperfine-*.json
  package.json, node_modules/  # Node/Bun JIT/Bun AOT 用の @msgpack/msgpack (bun install)
  .venv/     # 任意: python3 -m venv .venv && .venv/bin/pip install msgpack
  run.py     # ビルド + 実行 + チェックサム検証 + サマリ
  Dockerfile # 16 件のターゲット (go/rust/kotlin/node/bun/bun-aot/deno/elixir/python/php/csharp/java/cpp/dart/ruby/swift) + hyperfine 2.0.0
  .dockerignore
  README.md
```

## ワークロード

- `fib`: 再帰 `fib(38)`;
- `sieve`: 50 000 000 までのエラトステネスの篩;
- `hash`: FNV-1a (32-bit) で 64 MiB × 4 回の走査を処理します;
- `sha256`: SHA-256 で 64 MiB を処理します (Rust `sha2` に `asm` 付き、Go `crypto/sha256`、C++ OpenSSL、JS `node:crypto`);
- `gzip`: 200× の gzip+gunzip (対象は 64 KiB);
- `brotli`: 200× の Brotli q4 圧縮+解凍 (対象は 64 KiB) (C++: `libbrotli`) (`gzip` と同じ繰り返しテキスト)、`lgwin=22`、一般: Go `andybalholm/brotli` (純 Go、CGO なし: 中央値は純 Go の経路を反映)、Rust クレート `brotli`、Kotlin (JVM) `brotli4j`、Node/Deno `node:zlib` (libbrotli)、Bun: 独自の実装、Elixir `:brotli` NIF (C)、Python パッケージ `brotli` (C)、PHP 拡張 `brotli` (C)、C# `BrotliStream` (.NET)、Java `brotli4j` (ネイティブ libbrotli); 解凍出力の FNV-1a チェックサム `1002184871:13107200`、圧縮サイズは `size` フィールドに入ります。この入力では Bun と Bun AOT が他の実装より大きい圧縮出力を書きます。`../index.html` に言語ごとの圧縮サイズが示されています。
- `regex`: 100 000 × 16 回のメールチェック;
- `sort`: 2 000 000 個の u32 のソート (xorshift32、決定的);
- `alloc`: 500 000 件のレコード `{id, v}`、構築+合計を 10 回繰り返し (チェックサムは構築一回分から);
- `json`: 100 000 × の DOM/動的モデルへのパース+文字列化 (全16実装): Go `goccy/go-json` を `map[string]any` へ、C++ RapidJSON、Rust `serde_json::Value`、Kotlin `kotlinx.serialization` JsonElement、C# `JsonDocument`/`JsonElement`、Java Jackson `JsonNode`、Node/Bun JIT/Bun AOT/Deno `JSON.parse/stringify`、Python `json`、PHP `json_decode/encode`、Elixir 組み込み `JSON`; `hash`: 手書きの FNV-1a 32-bit ループ (全16実装) (PHP はネイティブ `hash_init` なし)、Kotlin (JVM) の `gzip` は `Gzip6OutputStream` (レベル6);
- `msgpack`: 同じペイロードに対する 200 000 × の MessagePack デコード+エンコード (Go `vmihailenco/msgpack/v5`、C++ `msgpack-cxx`、Rust `rmp-serde`、Node/Bun JIT/Deno `@msgpack/msgpack`、Python `msgpack`、C# `MessagePack` (MessagePack-CSharp)、Java `jackson-dataformat-msgpack` (`msgpack-core` 上の Jackson)、Elixir `Msgpax`、PHP `ext-msgpack` (PECL)、Kotlin Jackson msgpack)。チェックサムにはエンコード済みバッファの長さが含まれます: 同一でなければなりません (142 バイト)。
- `spawn`: 軽量タスク 100 000 件、各タスクが `(i*31+7) % 1000` を計算し、結果はチャネル/キュー/プロミス経由で収集されます (`49950000`): Go: ゴルーチン + バッファ付き chan; Rust: Tokio `spawn` + `mpsc`; Node/Bun JIT/Deno: 100k 件のマイクロタスクプロミス; Elixir: 100k 件の `spawn` プロセス + メッセージ; Python: `asyncio.gather` 100k 件のコルーチン; PHP: 100k 件のジェネレータ; Kotlin: 100k 件の async/await コルーチン (`Dispatchers.Default`); C++: OS スレッド4件 + 100k 件のヒープタスクのキュー (`new/delete` + mutex/cond)。
- `dot`: float64 の内積、4 000 000 要素 (`a[i]=(i%1024)*0.5`、`b[i]=((i*31+7)%1024)*0.25`)、配列はタイマー前に準備され、計測ループは5回繰り返されます (チェックサムは積一回分から); 合計は二進分数で正確であり、チェックサム = `round(sum*8) = 1058808434432`; Go/Rust/Kotlin: `DoubleArray`/Vec、JS: `Float64Array`、Python: `array('d')`、PHP: 配列。
- `lru`: 500 000 回の操作に対する LRU キャッシュ (容量 4096、キー 0..99 999、xorshift32): Go: マップ + ポインタ、Rust: HashMap + インデックスアリーナ、Kotlin: 独自のオープンアドレッシングハッシュ + インデックス (後方シフト削除)、Node/Bun JIT/Deno: `Map` (delete+set)、Python: `OrderedDict`、PHP: 順序付き配列; チェックサムはヒットと追い出しの合計 (`247706353`)。
- `ed25519`: 10 000 × の署名+検証 (シード `0x00..0x1f`、メッセージ 64 バイト `(i*7+3)&0xff`、チェックサム = 署名の先頭4バイト BE = `1830844481`): Go `crypto/ed25519`、C++ OpenSSL EVP、Rust `ed25519-dalek`、Kotlin (JVM) `EdEC`/`EdDSA`、Node/Bun JIT/Deno `node:crypto` (OpenSSL)、Python `cryptography`、PHP `sodium_crypto_sign_*` (libsodium); Elixir: `:crypto` (`eddsa`/`ed25519`)。
- `base64`: 64 KiB × 200 回のエンコード+デコードサイクル (`(i*31+7)&0xff`、65536 バイト): Go、Node、Bun、Deno、Python、PHP、C#、Java、Kotlin、Elixir は組み込みコーデックを使用し、Rust では `base64` クレート (std にはない)、C++ では独自のコーデックを使用します; チェックサム `17550000`。
- `html`: 64 KiB × 1000: 組み込みバリデータによる UTF-8 検証 (C++: 手書きのバリデータ) と HTML エスケープ `& < > " '` を `&amp; &lt; &gt; &quot; &#39;` へ変換; 入力はキリル文字と絵文字を含む 32 バイトのパターンから構築されます; FNV-1a チェックサム `4285275589`。
- `hmac`: 20 000 × の HMAC-SHA256 (4 KiB メッセージに 32 バイトの鍵); Rust は `hmac` と `sha2` クレートを使用し、C++ は OpenSSL HMAC、残りは標準ライブラリ/crypto を使用します; チェックサム `ca51e70e321cefcc85acbd2f20b0d146bf6103393ab75ade8a720720bbb5d758`。
- `matmul`: 120×120 float64 × 3 回の反復、BLAS なしの素朴な i-j-k 順; チェックサムを 1e-3 に丸め: `430443408`。
- `aesgcm`: 20 000 × の AES-256-GCM (4 KiB メッセージに AAD `bench-aad-000001` 付き): 暗号化+復号、各メッセージに独自のノンスがあります (先頭8バイト固定、末尾4つ: ビッグエンディアンのカウンタ); Go `crypto/aes` + `crypto/cipher`、C++ OpenSSL EVP、Rust `ring` (ARMv8 ハードウェア高速化付き AES-GCM)、Kotlin (JVM) `Cipher` (SunJCE)、JS `node:crypto`、Elixir `:crypto`、Python `cryptography`、PHP `openssl_encrypt`、C# `AesGcm`、Java `Cipher`; タグのチェックサム `041425e5d64b21002ec65e68d1ad38fc`。
- `url`: 2000 回の反復、8件の URL と4件の `application/x-www-form-urlencoded` 本体: スキーム、ホスト、ポート、パス、クエリのパースに加え、キーと値における `%XX` と `+` のデコード (UTF-8 `%D0%BF…` と絵文字を含む); チェックサム `136780000`。Go `net/url`、C++ 独自のパーサ、Rust クレート `url`、JS `URL`/`URLSearchParams`、Elixir `URI.query_decoder`、Python `urllib.parse`、PHP `parse_url`/`parse_str`、C# `Uri` + 手書きのフォームデコード、Java `URI` + `URLDecoder`、Kotlin (JVM) `URI` + `URLDecoder`。
- `ndjson`: `data/events.ndjson` のストリーミングパース (850 000 行; 生成ファイルは仕様形式とサイズが異なります; `run.py` が一回生成します): 行ごとの読み取り (64 KiB バッファ) + JSON パーサ、フィルタ `ok == true && status < 500`、集計 `matched:id_sum:lat_sum_x100` (`round(latency_ms*100)`); このジェネレータに対する実際のチェックサム `738462:313846546141:922703641` (全16実装で同一; 仕様の `...5792108...706019` はこのジェネレータと一致しません); すべての実装がファイルをストリーム読みし、行ごとに読みます。Go: `bufio.Scanner` + `goccy/go-json` を `map[string]any` へ; Rust: `BufReader::read_line` + `serde_json::Value`; Kotlin: `bufferedReader` + `kotlinx.serialization` JsonElement; Node: `createReadStream` + `readline`; Bun JIT と Bun AOT: `Bun.file().stream()` + `readline`; Deno: `Deno.open` + ストリーミング行パース; Elixir: `File.stream!` + 組み込み `JSON`; Python: `for line in open(path,'rb')`; PHP: `fgets` + `json_decode`; C#: バッファ付き行リーダ + `JsonDocument.Parse` (行ごとに DOM); Java: `BufferedReader` + Jackson `ObjectMapper.readTree` (行ごとに DOM)、C++: `std::getline` + RapidJSON。
- `datetime`：ISO8601フォーマット+パース往復、10000タイムスタンプ（`1700000000+i*10007`）；チェックサム `17500299965000`。
- `bigint`：2000! 任意精度演算、mod 1000000007；チェックサム `100292593`。
- `jsonschema`：固定スキーマで2000ドキュメントを検証（有効400件）；チェックサム `400`。

## コードの読み方

`micro/compute/<language>/` の配置は同じです:

- エントリ: `main.go` / `main.rs` / `Main.kt` / `bench.ts` / `bench.exs` / `bench.py` / `bench.php` / `Program.cs` / `Bench.java`: `MICRO_ONLY` を読み、順序どおりに25件のワークロードを実行し、JSON の行を出力します (`bench`、`ms`、`checksum`、`size`)。
- `math`: `fib`、`sieve`、`dot`、`lru`、`matmul`、`bigint`。
- `crypto`: `fnv1a` (`hash`)、`ed25519`、`hmac`、`aesgcm`; ワークロードが必要とする場合、エントリが `sha256` を直接呼びます。
- `text`: `regex`、`json`、`msgpack`、`base64`、`html`、`url`、`ndjson`、`datetime`、`jsonschema` とその入力定数。
- `compression`: `gzip`、`brotli`。
- `runtime`: `sort`、`alloc`、`spawn`。

ファイル名は言語の制限を避けます。Python は `math_bench.py` と `compression_bench.py` を使い、標準ライブラリを影で隠すことを避けます。Java は `MathBench` と `RuntimeBench` を使い、`java.lang.Math` と `Runtime` との衝突を避けます。C# は `Program`、`Math`、`Crypto`、`Text`、`Compression`、`Runtime` を使用します。C# プロジェクトの `bench.csproj` はすべての `*.cs` ファイルを取り込みます。

## 実行

```sh
cd ~/Development/benchmarks/micro
python3 run.py                              # ローカル: ビルド + 5 回の測定 + hyperfine
python3 run.py --docker                     # Linux コンテナで全部実行、ローカルツールチェーン不要
python3 run.py --docker --langs go --hyperfine  # コンテナで hyperfine を確認
python3 run.py --only ndjson --langs go     # 増分: 選択したワークロード/言語のみ
python3 run.py --docker --only ndjson --langs go  # Docker でも同じ (イメージ micro-<lang>)
python3 run.py --langs python --hyperfine   # その言語についてのみ hyperfine を再計算
COMPUTE_RUNS=3 python3 run.py
```

Docker モード (`--docker` または `MICRO_DOCKER=1`; `--local` はローカルを強制): `run.py` は `micro/Dockerfile` からイメージ `micro-<lang>` をビルドします (`--target <lang>`、`--rebuild` は `--no-cache` を追加)。中身: Go 1.27、Rust 1.100 (`lto`)、Kotlin 2.5 (JVM 25、Jackson + brotli4j)、C++ (g++ 15、OpenSSL、zlib、libbrotli、PCRE2、RapidJSON、msgpack-cxx)、Node 26 + `@msgpack/msgpack`、Bun JIT 1 + `@msgpack/msgpack`、Bun AOT 1.5 (`bun compile --trim --no-compile-function-source --obfuscate` で AOT バイナリをビルドし、ランタイム `alpine:3.20` + `libstdc++`/`libgcc`)、Deno 2.9.10 + `@msgpack/msgpack`、Elixir 1.19 (alpine、Mix 経由の `Msgpax` と NIF `brotli`)、Python 3.15 + `msgpack`/`cryptography`/`brotli`、FrankenPHP PHP 8.6 (opcache+JIT、sodium、`ext-msgpack`、`ext-brotli`)、.NET 10 SDK/Runtime + BouncyCastle + MessagePack-CSharp、JDK 25 (Maven ビルド、temurin JRE ランタイム、Jackson MessagePack)、Dart 3.14（`dart compile exe` による AOT）、Ruby 3.4、Swift 6.2（AOT `swift build -c release`）、hyperfine 2.0.0; `run.py` は `data/events.ndjson` を読み取り専用で `/data/events.ndjson` にマウントします。計算と hyperfine はコンテナ内で実行されます (hyperfine はバインドマウント `/results` 経由で `results/hyperfine-<lang>.json` に書き込み、run.py はホストの `--user` でコンテナを開始してファイルにアクセスできるようにします)。`run.py` は両モードで同じ方法で中央値を計算し、生の結果をマージします。`mode: docker` または `local host` を `results/raw.json` と `summary.md` に書きます。必要なのは `docker` と `python3` だけです。

増分モード (`--only a,b`、`--langs x,y`): 実装は `MICRO_ONLY` を読み、選択されていないワークロードをスキップします。`run.py` は5回の実行結果を行ごとに `results/raw.json` にマージし、古いベンチと言語を保持します。マージされた生データから中央値を再計算し、`summary.md` と `../index.html` を自動的に更新します。`hyperfine` は計算一式全体を測定するため、部分実行ではスキップします。強制するには `--hyperfine` を渡します。`--langs` と一緒に使うと、`--hyperfine` はそれらの言語についてのみ hyperfine を再実行します。

必要なもの: `go`、`cargo`、`dart`、`g++` + OpenSSL/zlib/libbrotli/PCRE2/rapidjson/msgpack-cxx (C++ 用)、`node`、`bun`、`deno`、`elixir`、`python3`、`php`、`dotnet` 10、`mvn`/JDK 25、`libpcre2`、`libbrotli`、任意で `hyperfine`。ローカルの `bun-aot` ビルドにも `bun` が必要です。`run.py` がローカルで `bun compile --trim --no-compile-function-source --obfuscate` を呼び出すためです。`bun` がなければ `--docker` を選ぶか、`--langs` から `bun-aot` を外します。`micro/` で `bun install` を実行すると、Node、Bun JIT、Bun AOT 用の `@msgpack/msgpack` が提供されます。Python には `python3 -m venv .venv && .venv/bin/pip install msgpack cryptography brotli` で `msgpack` と `cryptography` をインストールします。そのファイルが存在する場合、`run.py` は `.venv/bin/python` を使用します。ローカル PHP には `pecl install msgpack brotli && docker-php-ext-enable msgpack brotli` を実行します。`micro/compute/elixir` で `mix deps.get` を実行して `Msgpax` と `brotli` を取得します。Docker モードはこれらすべてをイメージ内に自動的にインストールします。手早い実行には: `COMPUTE_RUNS=1 python3 run.py` (Python は遅く実行されます: フルセットは16実装 × 5回の実行と hyperfine をカバーします)。結果: `results/summary.md`、`raw.json`、`hyperfine.json`。

制限: このベンチマークは M1 Pro マシンで実行されました。 すべての言語は同じ入力を受け取り、共通のチェックサムを確認しました。 各ワークロードはプロセス内で一度だけ実行されます。 タイマーは最初の呼び出しの前に開始するため、各測定には JIT ウォームアップと初回呼び出しの影響が含まれます。 プロセスをまたぐ中央値にもこのコールドスタートのコストが含まれます。 `results/summary.md` と `../index.html` に実行間のばらつきが公表されています。 Bun AOT は `bun compile --trim --no-compile-function-source --obfuscate` で同じ TypeScript をコンパイルします。 レポートの表では、hyperfine のウォール時間、ピーク RSS、ワークロードごとの中央値で Bun AOT と Bun JIT を比較します。 AOT バイナリには `libstdc++` が必要です。 このベンチマークは CPU と CLI の作業をカバーし、ネットワークとデータベースの作業は対象外です。

AES-256-GCM: Go は `crypto/aes` と `crypto/cipher` を呼びます。 Python、PHP、Elixir、Node、C++ は OpenSSL を呼びます。 .NET、JVM、Bun はプラットフォームが提供する場合にハードウェア AES の経路を使います。 このビルドでは RustCrypto `aes-gcm` が arm64 でソフトウェアの経路を使います。 `../index.html` に言語ごとの中央値が示されています。

Brotli q4: Bun は独自の Brotli エンコーダを使用します。 この入力では Bun と Bun AOT が他の実装より大きい圧縮出力を書きます。 Go は CGO なしで純 Go の `andybalholm/brotli` ライブラリを実行するため、Go の中央値はその純 Go の経路を反映します。 `../index.html` に言語ごとの中央値と圧縮サイズが示されています。

gzip: 実装は API がレベルを許す場合にレベル 6 を明示的に設定します。 C# は `CompressionLevel.Optimal` だけを設定します。 `../index.html` に言語ごとの中央値と圧縮サイズが示されています。

URL と query/form のパース: C++ は独自のパーサで URL をパースします。 C# は標準ライブラリでデコードし、`+` から空白への変換を含めてペアを手作業で分割します。 他の言語は組み込みのフォームパーサを使用します。 `../index.html` に言語ごとの中央値が示されています。

エンコーディング、HTML、HMAC、行列: ほとんどの言語は組み込みコーデックで base64 をエンコードおよびデコードします。 Rust は `base64` クレートを使用し、C++ は独自のコーデックを提供します。 すべての実装は組み込みバリデータで UTF-8 を検証しますが、C++ は手書きのバリデータを使用します。 `hmac` は各言語の HMAC-SHA256 ライブラリを呼びます。 `matmul` は BLAS なしで素朴な i-j-k ループを実行します。 `../index.html` に `base64`、`html`、`hmac`、`matmul` の中央値が示されています。

非同等性: これらのワークロードは異なるバックエンドと API を比較します。`../index.html` は「実装が同等でない箇所」セクションに各差異を列挙します:

- `sha256`、`hmac`、`aesgcm`: 暗号バックエンドが異なります。Rust `sha2` は `asm` を使用します。Python、PHP、Elixir、JS は OpenSSL を呼びます。Rust `aesgcm` は ARMv8 暗号拡張付きの `ring` を呼びます。PHP `hash` と `hash_hmac` は遅い標準ライブラリを呼びます。
- `brotli`、`gzip`: 実装と API が異なります。Bun 1.5 は独自の Rust エンコーダで Brotli をエンコードし、この入力では他の実装より大きい出力を書きます。C# `BrotliStream` と `CompressionLevel.Optimal` は明示的な q4 レベルを設定しません。gzip は API が許す場合にレベル6を明示的に設定します。Deno と C# は依然としてここでの最小結果より大きい gzip 出力を書きます。レポートの表にサイズが示されています。
- `url`: C# は標準ライブラリでデコードし、ペアを手作業で分割します。`+` を空白へ変換するのも手作業です。他の実装は組み込みのフォームパーサを使用します。
- `json`/`ndjson`/`msgpack`/`regex`/`ed25519`/`spawn`/`matmul`: 各エコシステムが独自の組み込みライブラリとタスクモデルを提供します。`matmul` はチェックサムを 1e-3 に丸め、BLAS なしで実行されます。

Docker モードでは、コンテナは Docker または OrbStack VM の vCPU で実行されます (Linux arm64/amd64)。そのため絶対ミリ秒はローカルの macOS 実行と異なります。コンテナは VM のすべての CPU を見て、cgroup の制限はありません。hyperfine は wait4 を通じて RSS を測定します。`../index.html` にチャートと表があり、`bun run ../report/src/main.tsx` でレポートをビルドします。

共有ホストのバックグラウンド負荷により、スレッドが E コアに移動することがあります。重いバックグラウンド負荷は、特に Bun JIT `hash` に影響します。macOS は負荷時にスレッドを配置し、スケジューラのコストが測定時間に入ります。そのため Bun JIT `hash` の中央値は遅いモードに落ちることがあります。Go regex はバックトラッキングなしで RE2 を実行します。 PHP `sha256` は遅い標準ライブラリのハッシュを呼びます。 Python と PHP は完全な入力に対してインタプリタループで `hash` を実行するため、中央値にインタプリタのオーバーヘッドが含まれます。 `../index.html` に中央値が示されています。

