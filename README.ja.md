# Benchmarks: Go vs Rust vs Kotlin vs C++ vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java vs Dart vs Ruby vs Swift

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | **日本語**

![License](https://img.shields.io/badge/License-MIT-green) ![Languages](https://img.shields.io/badge/Languages-16-blue) ![Tests](https://img.shields.io/badge/Tests-42-blue) ![Offline](https://img.shields.io/badge/Offline-no_CDN-lightgrey)

十六件の実装が 42 件のテストに合格します。十五言語がそれぞれ一件の実装を提供し、Bun AOT が Bun コードのコンパイル済みバリアントを加えます。`realworld/` のスタンドは PostgreSQL、Redis、MinIO S3 上で HTTP アプリケーションを実行します。`micro/` のセットは CPU と CLI タスクを実行します。インタラクティブレポートは [`index.html`](index.html)（EN）と [`index.ru.html`](index.ru.html)（RU）にあります。レポートは CDN なしでオフラインで動作します。ローカルビルドは `bun run report/src/main.tsx` によって実行されます。`benchmarks` リポジトリが公開された後、GitHub Pages が [EN](https://kondratjev.github.io/language-benchmarks/index.html) と [RU](https://kondratjev.github.io/language-benchmarks/index.ru.html) ページを提供します。生データは `*/results/raw.json` にあります。

## ナビゲーション

| 内容 | 場所 | 中身 |
|---|---|---|
| **レポート** | [`index.html`](index.html) / [`index.ru.html`](index.ru.html) · [ブラウザで開く](https://kondratjev.github.io/language-benchmarks/index.html)（`bun run report/src/main.tsx`）| ヘッダーのフラグ切替; 実装 16 件 × テスト 42 件; 表、SVG チャート、コンパクトなシナリオ行、言語フィルター、ツールチップ、チャートや表の PNG エクスポート; 通貨切替 € / $ / ₽ を備えた 16 プロバイダーの CPU 利用率、リソース同等性、フルスタックコスト（CIS を含む: Selectel、Timeweb Cloud、Yandex Cloud、VK Cloud; 各プロバイダーの出身国が示されます）|
| **Real-world** | [`realworld/`](realworld/README.md) | Docker: 15 言語 + Bun AOT、HTTP + PostgreSQL 17 + Redis 7 + MinIO S3、38 シナリオ、アプリケーションあたり 2 vCPU / 512 MiB の制限 |
| **Micro / CLI** | [`micro/`](micro/README.md) | 同一の CPU ワークロード 25 件 + hyperfine（wall/CPU/RSS）、ローカルまたは Linux コンテナ内 |
| **サマリー** | `realworld/results/summary.md`、`micro/results/summary.md` | 最新実行の Markdown 表 |
| **生データ** | `realworld/results/raw.json`、`micro/results/raw.json` | 全実行、中央値、メモリ、CPU（`cpu.stat`）、sweep、hyperfine |

## クイックスタート

```sh
# realworld（Docker / OrbStack が必要）
cd realworld && python3 run.py               # すべて、約 40 分
python3 run.py --only argon2 --langs go,rust  # 単一シナリオ、約 1 分
python3 run.py --ramp-only --langs go,rust   # 選択した言語に対する step-load（SLA 100 ms）

# micro: ローカルツールチェーンなし（Docker のみ）
cd micro && python3 run.py --docker           # 15 イメージ + compute + hyperfine
python3 run.py --docker --only ndjson --langs go  # 増分実行
python3 run.py --docker --langs rust --hyperfine

# micro ローカル: go、cargo、kotlin (mvn)、node、bun、python3、php、hyperfine
cd micro && python3 run.py

# レポート（index.html EN + index.ru.html RU）
bun run report/src/main.tsx
```

両ランナーは個別シナリオと言語を再実行でき（`--only`、`--langs`）、結果を `results/raw.json` に追記し、`summary.md` と `index.html` を再構築します。

## コードの読み方

両部分ともエントリーポイントから詳細へ、同じドメインに従います:

| レイヤー | Real-world（`realworld/apps/<language>/`）| Micro（`micro/compute/<language>/`）|
|---|---|---|
| エントリとルート | `main` / `server` / `index` / `router` / `Program` / `Main`: セットアップ、クライアント、ルートインデックス | `main` / `bench` / `Program` / `Main`: `MICRO_ONLY`、実行順序、`report` |
| ドメイン | `db`、`cache`、`auth`、`media`、`compute`、`qr`、`kdf` | `math`、`crypto`、`text`、`compression`、`runtime` |
| 共通 | `http`: JSON レスポンスとエラー | — |

Go 実装（`realworld/apps/go/` と `micro/compute/go/`）ではこれが参照となります: `main.go` にはセットアップとルート/ベンチマークの一覧のみがあり、その後はドメインごとに一ファイルです。他の言語は各自の慣習に従って同じ名前を繰り返します（`Program.cs`/`Main.java`、Rust/JS モジュール、Elixir の `Bench.Router`）。Python では `web_util.py`、`math_bench.py`、`compression_bench.py` が stdlib を隠さないよう名付けられ、Java micro では `java.lang.Math`/`Runtime` と衝突しないよう `MathBench`/`RuntimeBench` が使われます。

## 測定対象

### Real-world（Docker、アプリケーションあたり 2 vCPU / 512 MiB）

`realworld/` では 16 件の実装が一つの HTTP アプリケーションを実行します。ほとんどのスタックは最小限のライブラリを使います。C++ は非同期の `DbClient`、`RedisClient`、`HttpClient` とともに Drogon 1.9 を使います。データベース層は libpq と prepared statement キャッシュを組み合わせます。libpq の pipeline モードが `pipeline20` を提供します。`drogon::HttpClient` は fan-out と S3 SigV4 リクエストを処理します。OpenSSL、`libargon2`、`libxcrypt` が暗号プリミティブを提供します。C++ は独自の QR と PNG コードも提供します。Go は `net/http` と `pgxpool` を使います。Rust は `axum` と `deadpool-postgres` を使います。Kotlin は Netty 上のコルーチンとともに `Ktor`、`HikariCP`、`Jedis`、`java.net.http` 上の手書き SigV4、`kotlinx.serialization` を使います。Node は `node:http` と `postgres.js` を使います。Bun JIT は `Bun.serve` と `Bun.sql` を使います。Bun AOT は `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 で同じコードを二つのプロセスにコンパイルします。Deno 2 は npm パッケージ `postgres` と `redis`、bcrypt と Argon2id 用の `hash-wasm` とともに `Deno.serve` 上で動作します。Elixir 1.19 は `Postgrex` と `Redix`、そして `bcrypt_elixir` と `argon2_elixir` とともに `Bandit` と `Plug` を使います。Python は `aiohttp` と `asyncpg` を使います。PHP 8.6 は `PDO` とともに worker モードで FrankenPHP を実行します。C# は .NET 10 上で ASP.NET Core Minimal API、`Npgsql`、`StackExchange.Redis`、`BCrypt.Net`、ネイティブ `libargon2` を使います。Java 25 は仮想スレッドとともに `HikariCP`、`pgjdbc`、`Jedis`、`jBCrypt` を使う JDK `HttpServer` を使います。 Dart 3.14 は共有ポートで 2 つの HTTP isolate とともに `shelf` を使い、`postgres` Pool、`redis`、`graphql_server2`、S3 用の `aws_client`、`shelf_multipart`、そして純粋な Dart の `argon2`/`bcrypt`/`cryptography` を使います。Ruby 3.4 は Puma（2 ワーカー）上の Sinatra と、`pg`、`redis`、`graphql-ruby`、`jwt`、公式の `aws-sdk-s3`、ネイティブの `bcrypt`/`argon2` gem を使います。 Swift 6.2 は SwiftNIO 上の Hummingbird と、`postgres-nio`、`valkey-swift`、`graphql-swift`、`grpc-swift`、`jwt-kit`、Soto S3、そしてパスワードハッシュ用の libargon2/libxcrypt FFI を使います。 完全なライブラリツリーは [`realworld/README.md`](realworld/README.md) にあります。

`/media` シナリオは 256 KB を MinIO RELEASE.2025-09-07（`bench-s3`、イメージ `elestio/minio:latest`、バケット `bench`）へ標準 S3 クライアントを通じて送り、メタデータを PostgreSQL に挿入します。クライアント: Bun.S3Client、Go/Node/Deno/C#/Java の AWS SDK、rust-s3、ExAws.S3、boto3、aws-sdk-php。ライブラリは JWT HS256 と multipart `/upload` も処理します: golang-jwt、jsonwebtoken、libjwt、jose、Joken、PyJWT、firebase/php-jwt、Microsoft.IdentityModel、Nimbus; axum::Multipart、wardrobe、req.formData()、Plug.Parsers、Mime4j、busboy、aiohttp、MultipartReader。Kotlin は `Jedis` 経由で Redis と通信し、Elixir は `Req`/`Finch` 経由で fan-out を計算します。

38 シナリオ: `db_read`、`db_write`、`db_join`（`GET /top-links`: `links` と `link_stats` の JOIN、ソート付き 100 行、インデックス `link_stats(clicks DESC, link_id)`）、`batch_write`（`POST /batch-write`: 一回の multi-row INSERT に 20 行を、40 パラメータで）、`auth`（一つのフロー: `GET /auth/token` HS256 署名 → `Bearer` 付き `GET /auth` 検証、HTTP 呼び出し 2 回）、`upload`（multipart 2×100 KB）、`media`（256 KB → S3 PUT + PostgreSQL へのメタデータ INSERT）、`media_read`（MinIO から用意済み 256 KB オブジェクトの GET）、`stream`（1 MiB）、`parse`（2000 オブジェクトの JSON、チェックサム 999000）、`large_json`（`GET /large-json`、2000 オブジェクトの JSON、応答約 175 KB）、`aggregate`（fan-out 3×75 ms）、`cache_read`（Redis TTL 100 ms + singleflight）、`cache_mixed`（リクエストの 50% がホットキー `code-0001` にヒットし、50% が 20 000 件のコールドキーをミスし、Redis TTL 100 ms）、`qr`（QR v2-M → 1 ビット PNG 396×396）、`password`（bcrypt cost 10）、`argon2`（Argon2id m=16384 KiB、t=2、p=1、セマフォ 8）、`mixed`（読み取り 70% / キャッシュ読み取り 15% / 書き込み 10% / QR 5%、c=64）、`pipeline20`（一つのクエリ中の 20 SELECT、`sum=531`）、`transfer`（10 件のホット口座に対する並行 `FOR UPDATE`）、加えて `hash`、`nested`、`sse`、`ws`、`grpc`、`grpc_unary`、`grpc_client_stream`、`delay`、`fortunes`、`compression`、`graphql`、`csv_import`、`csv_export`、`pg_types`、`range_scan`、`latency_floor`、`static_file`、`ws_broadcast`。

指標: RPS と p50/p95/p99（loadgen c=64、ウォームアップ 1 s、測定 3 s、3 実行の中央値; argon2 はウォームアップ 2 s と測定 5 s を使用）、cgroup からのピーク/負荷後匿名メモリ、CPU（`cpu.stat`: 2 vCPU 利用率、リクエストあたり CPU ms、スロットリング）、コールドスタート、idle RAM、並行度 100/500/1000 に対する sweep（ウォームアップ 1 s、測定 3 s）と step-load（RPS ステップ 1k→120k、2 s 間隔、SLA 100 ms）: Max Clean RPS と Breaking Point（エラー/SLA ミスが 1% を超える最初のステップ）。実行間のばらつきは `realworld/results/summary.md` とレポート（`Run-to-run spread`）で公開され、パラメータは `RW_RUNS`/`RW_DURATION`/`RW_WARMUP`/`RW_RAMP_DUR` で上書きします。

### Micro / CLI（25 ワークロード）

`fib(38)`、`sieve 50M`、`hash` FNV-1a 64 MiB×4、`sha256` 64 MiB、`gzip` 200×64 KiB、`brotli` Brotli q4 圧縮+解凍 200×64 KiB、`regex` 100k×16、`sort` 2M u32、`alloc` 500k、`json` 100k、`msgpack` 200k、`spawn` 100k タスク、`dot` 4M float64、`lru` 500k、`ed25519` 10k 署名+検証、`base64` 64 KiB × 200 エンコード+デコード、`html` UTF-8 検証 + HTML エスケープ 64 KiB × 1000、`hmac` HMAC-SHA256 4 KiB × 20 000、`matmul` 120×120 float64 × 3、`aesgcm` AES-256-GCM 4 KiB × 20 000 暗号化+復号、`url` URL と query/form パース（8 URL + 4 form ボディ × 2000）、`ndjson` ストリーミングパーサ 850k 行（65.34 MiB、チェックサム `738462:313846546141:922703641`）、`datetime`、`bigint`、`jsonschema`。5 実行の中央値; 全チェックサムが 16 件の実装（15 言語 + Bun AOT）で一致します。各ワークロードはプロセス内で一回実行されるため、JIT と初回呼び出しが測定時間に入ります。測定はコールド CLI の挙動を対象とします。5 実行のばらつきは `micro/results/summary.md` とレポートにあります。

## 測定結果が示すもの

- コンパイル系スタックと JS ランタイムはデータベース読み取りで互いに近接しています。`db_read` では Rust が先行し、次に Bun JIT, Bun AOT, Go が続きます。`db_write` では Kotlin が先行します。高並行 sweep では Bun JIT と Bun AOT が先行します。`upload` では Bun AOT が先行し、次に Bun JIT と Rust が続きます。正確な数値は `index.html` と以下の表にあります。
- `cache_mixed` では Rust が先行し、次に Bun JIT, Bun AOT, Java, C# が続きます。末尾遅延のばらつきはスループットよりはるかに大きく広がります。リクエストの約半分はキャッシュをミスして PostgreSQL へ向かい、残りはホットキーにヒットします。PHP は自身のワーカー間で分散 Redis ロックでホットキーを保護するため、ミスごとにネットワーク往復コストを払います。その他の実装はプロセス内で singleflight を使います。`cache_read` では Rust が先行し、次に Deno, Bun JIT, Bun AOT が続きます。このシナリオは エラーなし の状態で実行されました。
- `mixed` では Rust が先行し、次に Bun AOT, Bun JIT, Go が続きます。ここでは p99 末尾劣化を混合シナリオと単独の `db_read` の比として計算します。C# と C++ が最も低い劣化を示します。idle RAM は Rust が最も低く、次が Go です。PHP が最も高い idle RAM を示します。
- `pipeline20` ではドライバが結果を形作ります。Go が先行し、次に C#, C++, Deno が続きます。`transfer` の先頭グループは密接しています: Java, Kotlin, PHP, Bun AOT, Rust. Ruby がグループを締めます。`aggregate` では Bun AOT が先行します。そこでは PHP, Swift が最も低いグループです。
- Argon2id はセマフォの下で hash と verify を実行します。Elixir, C# が先行し、次に Ruby, Bun AOT, Bun JIT が続きます。Dart がグループを締めます。すべての実装がこの負荷のメモリ制限内に収まります。Bun AOT が最も低いピークメモリを示し、Ruby が最も高い値を示します。負荷後に最も多くのメモリを保持するのは C#, Swift, Kotlin で、最も少ないのは Rust です。Python は `MALLOC_ARENA_MAX=2` でアリーナを制限します。Elixir は `argon2_elixir` を `m_cost=14` とともに使います。Deno は Argon2id を 8 個の WASM ワーカーで計算します。このシナリオは エラーが発生し、正確な数値はレポートにあります の状態で実行されました。
- QR PNG: すべての実装が QR コードと PNG を自身で計算しエンコードします。すべての実装が同一のピクセルを生成します。QR シナリオでは Dart が先行し、次に Rust, Bun AOT, C++ が続き、PHP がグループを締めます。bcrypt では Elixir が先行し、次に Bun AOT, Bun JIT が続きます。
- .NET の Kestrel と Npgsql を使う C# は Rust に次いで QR で二位です。このスタックは auth と cache_read で先頭グループに留まります。`pipeline20` では C# が Go の後に続きます。`mixed` における C# の末尾劣化はサンプル中で最も低くなっています。ピークメモリは上位グループに属する一方、idle RAM は低く保たれます。
- JDK HttpServer と仮想スレッドを使う Java は `mixed`、auth、高並行 sweep で上位グループに留まります。このスタックは `pipeline20` で下位グループに属します。Java の Argon2id は先頭グループより目に見えて遅く実行されます。JVM は大きな idle メモリを使い、コールドスタートはサンプル中の遅いグループに属します。
- Rust/Hyper 上の `Deno.serve` を使う Deno は cache_read で二位を保ちます。このスタックは upload と QR で下位グループに属します。Deno は Argon2id を `hash-wasm` を通じて 8 個の Web Worker で計算し、Argon2id グループの最下位に位置します。Deno は高い idle RAM を示し、コールドスタートは遅いグループに属します。
- Postgrex と Redix を伴う Bandit と Plug 上の Elixir が Argon2id と bcrypt をリードします。このスタックが QR グループを締めます。`pipeline20` と parse では Elixir が下位グループに属します。NIF `bcrypt_elixir` と `argon2_elixir` は 8 個の dirty CPU スケジューラで実行されます。micro では Elixir が最も遅いグループに属します。
- Bun AOT は同じコードを `bun compile --trim --no-compile-function-source --obfuscate` で二つのプロセスにコンパイルします。AOT は JIT より idle RAM が少なくなります。AOT のコールドスタートは速いグループに属します。micro では AOT が JIT より速く終了し、より多くのメモリを使います。Argon2id では AOT が上位グループにあり、そのシナリオで低いピークメモリを示します。AOT が JIT をリードするシナリオ: db_write, auth, upload, media_read, large_json, parse, db_join, batch_write, transfer, mixed, qr. JIT が AOT をリードするシナリオ: db_read, media, stream, cache_read, cache_mixed, pipeline20.
- JWT auth は HS256 に署名し2回の HTTP 呼び出しで検証します。Rust が先行し、次に C++, Kotlin, Bun AOT, Bun JIT が続き、Ruby がグループを締めます。このシナリオは エラーなし の状態で実行されました。
- 多くの行に対する JOIN を使う複雑な SELECT は結果を密にまとめます。Python が先行し、次に Kotlin, Node, Java が続き、Swift がグループを締めます。バッチ書き込みでは Java が先行し、PHP が大きな差でグループを締めます。両シナリオのエラー: エラーなし.
- S3 に格納されたオブジェクトを読むと上位グループが密にまとまります。Bun AOT が先行し、次に Bun JIT, Java, C++, C# が続きます。大きな JSON では C++ が先行し、次に Bun AOT, Bun JIT, Java が続き、Elixir が JSON グループを締めます。両シナリオのエラー: エラーなし.
- URL と query/form のパースでは C++ が先行します。ここで最も遅いグループは Ruby と Elixir です。
- base64 では PHP が先行します。HTML エスケープと UTF-8 検証では Rust が先行し、Elixir がそのグループを締めます。HMAC-SHA256 では Go が先行します。行列乗算では C++ が先行し、Python が大きな差でグループを締めます。
- AES-256-GCM では Go が先行します。Deno はその他の実装から大きな差を開いてグループを締めます。Go、OpenSSL、.NET、JVM、Bun はハードウェア AES を使います。このビルドの RustCrypto `aes-gcm` は arm64 でソフトウェア経路を取ります。すべての実装でタグチェックサムが一致しました。
- Brotli q4 では Bun AOT が先行し、次に Bun JIT が続きます。Go が大きな差でグループを締めます。Bun と Bun AOT はその他の実装より大きな圧縮結果を出します。すべての実装で解凍出力の FNV-1a チェックサムが一致しました。Node と Deno は `node:zlib` を通ります。Go は CGO なしの純粋 Go ポート `andybalholm/brotli` を使い、ソフトウェア経路のコストを払います。
- gzip では Bun AOT が先行し、次に Bun JIT と C# が続きます。Go がグループを締めます。実装は API が許す箇所で圧縮レベルを明示的に設定します。C# は `CompressionLevel.Optimal` のみを使います。言語別の圧縮サイズは micro 表にあります。すべての実装で解凍出力の FNV-1a チェックサムが一致しました。
- media では MinIO がボトルネックとなり、実装のスループットが収束します。Bun JIT, Bun AOT がグループをリードします。PHP がグループを締めます。すべての実装が `media` に同じオブジェクトを書きます。リクエストあたり最も低いアプリケーション CPU 使用量を示すのは Bun JIT です。SDK クライアントは CPU 使用量に目に見える割合を加えます。このシナリオは エラーなし の状態で実行されました。
- step-load では Rust が最も高いクリーン RPS を示し、次に Bun JIT, Go, Bun AOT が続きます。破断点はエラーや遅い応答が SLA しきい値を超える最初のステップにあります。Ruby がこのグループのクリーン RPS リストを締めます。
- Linux VM の Docker における Micro: 総合最速は Rust で、次に Bun AOT, C++, Go が続きます。Dart がリストを締め、その前は Python です。ワークロード別の先頭: fib: C++, sieve: C++, regex: Bun AOT, sort: Bun AOT, json: Bun AOT, spawn: Bun AOT, ndjson: Bun AOT, alloc: C++, msgpack: Rust, lru: Swift, ed25519: Rust, gzip: Bun AOT, sha256: Bun AOT.

## 平準化しない非等価性

完全な表は `index.html` / `index.ru.html`（`#method-diff`）にあります。以下の箇条書きは各非等価性を直接名指しします:

- **HTTP とワーカー:** Go、Rust、Kotlin は 2 vCPU 上で一プロセスを実行します。Node、Bun JIT、Python、Deno は 2 ワーカーまたはプロセスを実行します。Elixir は一プロセスを実行します。PHP は 8 FrankenPHP ワーカーを実行します。C# と Java はスレッドプールと仮想スレッドを使います。ワーカーモデルはスタックに属し、スループットと末尾遅延を最も強く形作ります。
- **キャッシュ singleflight:** Go、Rust、Kotlin、Deno、Elixir、C#、Java は singleflight をプロセス内に保持します。Node、Bun、Python はワーカーごとに inflight マップを保持します。PHP はポーリング付きで分散 Redis ロック（`SET NX PX 2000`）を使います。`cache_db_queries` は方法セクションのウォームアップと測定ウィンドウに対するデルタを数えます。
- **`pipeline20`:** Go は `pgx.Batch` を使います。C# は `NpgsqlBatch` を使います。C++ は prepared statement とともに `PQenterPipelineMode` 経由の libpq pipeline を使います。Rust は `try_join_all` を使います。Node、Bun、Deno は接続を予約し `Promise.all` で promise を組み合わせます。Java と Kotlin は HikariCP 上で仮想スレッドとコルーチンを並行実行します。Elixir、Python、PHP はクエリを逐次実行するかプール経由で実行します。このシナリオは各ドライバを独自の pipeline スタイルで測定します。
- **暗号バックエンド（`aesgcm`、`sha256`、`hmac`）:** Go、OpenSSL（C++ を含む）、.NET、JVM、Bun は AES と SHA をハードウェア命令に回します。このビルドでは RustCrypto `aes-gcm` が arm64 でソフトウェア経路を取ります。Rust は `asm` で `sha2` をビルドします。PHP は標準ライブラリで計算します。比較中はこれらのネイティブバックエンドを保持します。共通の OpenSSL バックエンドは検証対象のプラットフォーム差異を隠してしまいます。 Dart はネイティブバインディングなしで純粋な Dart 暗号を実行します（package:crypto のハッシュ、cryptography の AES-GCM/Ed25519）— どこもソフトウェア経路で、ハードウェア AES/SHA スタックからは数十倍から数百倍の開きがあります。 Ruby（ネイティブ OpenSSL）と Swift（swift-crypto/BoringSSL）もネイティブ経路を使います。
- **Brotli/gzip:** Bun 1.5 は独自の Rust Brotli エンコーダを提供し、他のスタックより大きな結果を出します。C# `BrotliStream` は明示的な q4 をサポートせず `CompressionLevel.Optimal` を使います。実装は API が許す箇所で gzip レベル 6 を明示的に設定します。Deno と C# は依然として他のスタックの範囲外の gzip 出力サイズを生成します。
- **JSON（`parse`、`large_json`、micro JSON/NDJSON）、S3 SDK（`media`/`media_read`）、JWT ライブラリ（`auth`）、KDF（`argon2`/`password`）、QR、regex、MessagePack、Ed25519/spawn:** 比較は各エコシステムのプラットフォームライブラリを使います。API、バッファリング、アロケーションの差異が結果の一部を成します。
- **`url`:** C# はデコードに `WebUtility.UrlDecode` を使います。ペア分割と `+` から空白への変換は C# では手書きのままです。他のスタックは標準の form パーサを使います。
- **`batch_write`:** 統一後は 16 件すべてが明示的トランザクションなしで 40 パラメータに対する一回のパラメータ付き multi-row `INSERT` を行います。残るのはパラメータ構文（`$n`、`?`、`@pN`）とドライバのみです。

## どのスタックがどこで勝つか

| タスククラス / シナリオ | 今回の実行での勝者 | 選ぶべき対象 |
|---|---|---|
| 純粋 I/O とデータベース（`db_read`、`db_write`、`auth`、`cache_read`）| **Bun AOT**: db_read 64.5k; **Bun JIT**: db_write 14.9k; **Rust**: cache_read 93.6k; **Rust**: auth 51.7k | Bun AOT/JIT: 最大 RPS を狙う TypeScript/BFF; Rust/Go: 予測可能な末尾、メモリ密度、速い auth フロー |
| Mixed 70/15/10/5 と末尾耐性 | **Rust** 62.1k （劣化 0.75×), **Bun AOT** 55.4k (0.79×), **Go** 51.6k (1.12×), **Bun JIT** 55.2k (0.74×) | Rust/Go: 密な本番負荷; Bun: JS ランタイムで最大スループット |
| SQL pipeline、stream、parse | **Go**: `pipeline20` 7 744 (p99 71 ms), stream 15.6k, parse 7.5k; C# `NpgsqlBatch` 6 613; Bun AOT parse 11.4k | Go: 汎用 I/O+CPU バックエンドとストリーミング処理 |
| QR PNG、bcrypt、Argon2id | QR: **Dart** 51.9k, Rust 51.6k, Bun AOT 41.8k. Argon2id: **Elixir** 64.8 rps, C# 58.6, Ruby 58.2; bcrypt: Elixir 17.0, Bun AOT 15.6 | Rust/Elixir: QR/暗号/CPU; Bun: ネイティブ password モジュール |
| Upload と Media S3+PG | Upload: **Bun AOT** 17.6k, Bun JIT 15.5k, Rust 14.7k; Media (MinIO 1 vCPU): **Bun JIT** 223, Bun AOT 223, Rust 203 RPS（範囲 69–223) | Bun: upload/media; Rust/Go: 速い multipart と予測可能性 |
| Step-load / 破断点（SLA 100 ms）| **Rust** 70k→80k, Bun JIT 65k→70k, Go 60k→70k, Bun AOT 55k→65k, C++ 55k→60k, Java 40k→45k | Bun: ピーク RPS; Rust/Go: 予測可能な劣化; PHP/Deno は早く飽和します |
| Transfer FOR UPDATE（ホット口座 10件）| **Java** 2 376, Kotlin 2 288, PHP 2 145, Bun AOT 2 001, Rust 1 952 | Rust/Go: 似た PostgreSQL ロック上限; FrankenPHP の PHP バリアントも競争力があります |
| メモリとコールドスタート | idle: **Rust** 2.3 MiB, Go 2.7 MiB, C++ 11.4 MiB, Bun AOT 13.3 MiB; cold start: Dart 113 ms （最良）, Rust 137; QR peak Rust 33.2 MiB | Rust/Go/Kotlin: 密な K8s ポッドと厳しい 512 MiB 制限 |
| Micro CPU/CLI（hyperfine ウォール）| **Rust** 2.210 秒, Bun AOT 2.477 秒, C++ 3.162 秒, Go 3.622 秒, C# 3.933 秒, Bun JIT 4.105 秒; NDJSON Bun AOT 171 ms; チェックサム 25/25 | Bun AOT: CPU/CLI; Rust: 予測可能な CPU とメモリ |
| エンタープライズスタック | **C#**: auth 38.2k, cache_read 63.5k, QR 36.8k, pipeline20 6 613; **Java**: mixed 44.6k, sweep c=1000 42.7k, auth 33.2k | C#/.NET: .NET チームを持つ Windows/Azure/K8s; Java: 既存の JVM インフラ |

### リソース同等性（CPU × RAM、混合負荷、Rust = 1.0×）

指標: `CPU× = cpu_ms_per_req / Rust`、`RAM× = (peak − idle) / Rust (peak − idle)`、指数 `√(CPU× · RAM×)`（小さいほど良い）。負荷後は負荷終了2秒後の匿名メモリです。Go のピークには Argon2id 後に残るアリーナが含まれます。

| スタック | CPU ms/リクエスト | CPU× | peak anon、MiB | RAM× | post、MiB | 指数 |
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

## スタックの肖像

| スタック | 強み | 弱み | 使いどころ |
|---|---|---|---|
| **Rust** (`axum` + `deadpool-postgres`) | auth、cache_read、cache_mixed で先行。QR で先行。`mixed` と transfer に強い。micro 総合最速。サンプル中で最も低い idle RAM と最速のコールドスタート | 参入障壁が高い。開発は Go より遅い | ゲートウェイ、暗号、プロキシ、RAM 制限の厳しい密な K8s ポッド |
| **Go** (`net/http` + `pgx`) | `pipeline20` で先行。均一な末尾を持つ強い `mixed`。強い stream と parse。速いコールドスタート | RE2 正規表現はバックトラッキングなし。GC が Argon2id 後にアリーナを保持する | 混合 I/O+CPU 負荷の汎用バックエンドとマイクロサービス、CLI、ストリーミング処理 |
| **Bun JIT** (`Bun.serve` + `Bun.sql`) | db_read と高並行 sweep で先行。強い media。ネイティブモジュールが json、gzip、password、formData、S3Client をカバーする | idle メモリが Rust と Go より高い。micro は Rust と Bun AOT より遅い。バックグラウンド負荷下で hash のばらつきが目立つ | 同じ JS エコシステム内で TypeScript による I/O 中心の BFF と API |
| **Bun AOT** (`bun compile --trim --no-compile-function-source --obfuscate`) | 低い idle RAM と速いコールドスタート。強い upload と parse。micro 総合二位。JIT に後れを取るシナリオ: db_read, media, stream, cache_read, cache_mixed, pipeline20 | コンパイル済みバイナリが大きく `libstdc++` を必要とする。micro でのメモリ使用量は JIT より高い | コールドスタートと idle RAM が重要な CLI、ワーカー、エッジ展開。その他のケースでは JIT が引き続き適する |
| **Kotlin** (`Ktor` + `HikariCP` + コルーチン) | 均一な auth と cache_read。中位の QR。Redis、S3、multipart、JWT はスレッドではなくコルーチンで Java と同じスタックを使う | 弱い db_read、parse、aggregate、`pipeline20`。負荷後に JVM がほぼ全メモリを保持する | コルーチンがスレッドより合う Java スタックのチームにおける Ktor JVM サービス |
| **Deno 2** (`Deno.serve` + npm `postgres`/`redis`) | cache_read 二位。均一な db_read と auth。`pipeline20` は上位グループ。独自の QR と PNG 実装 | upload と QR は下位グループ。単一の `Deno.serve` プロセスが並行性を制限する。WASM `hash-wasm` の Argon2id は最下位でピークメモリが高い | npm エコシステム内で Rust/Hyper HTTP を使う現代ランタイム上の TS と JS サービス |
| **Elixir 1.19** (`Bandit` + `Plug` + `Postgrex`/`Redix` + Joken/ExAws) | BEAM スタックとして強い db_read と auth。Argon2id と bcrypt で先行。適度な idle RAM | Plug.Parsers 経由の upload は下位グループ。parse、QR、`pipeline20` は下位グループ。micro は時間とメモリの両方で下位 | 並行 I/O の BEAM サービス。重い CPU と JSON 作業には NIF やポートが合う |
| **Node.js** (`node:http` + `postgres.js`) | 強い cache_read を持つ安定した I/O とキャッシュ。均一な `pipeline20`。成熟した npm エコシステム | idle RAM は上位グループ。高並行で末尾が広がる。`mixed` は下位グループ。micro の LRU は最も遅いグループ | メモリ節約より npm と LTS サポートが重要な古典的な Web サービスと BFF |
| **PHP 8.4** (FrankenPHP worker) | PDO を使う worker モードは競争力のある transfer を示す。`pipeline20` は均一な末尾で中位グループ | DB 書き込みは下位グループ。aggregate がグループを締める。idle RAM はサンプル最高でコールドスタートは遅い | トランザクションロジックを持つ既存の Web アプリと API。FrankenPHP への移行はここでは書き直しを避ける |
| **Python** (`aiohttp` + `asyncpg`) | インタプリタスタックとして強い aggregate。Argon2id はグループの上中位。micro の SHA-256 は速いグループ | idle とピークメモリは上位グループ。コールドスタートは遅い。micro 時間リストを締める。sweep の末尾はサンプルで最も広い | AI と ML の接着コード、API オーケストレーション、重い作業を C と Rust ライブラリに置くサービス |
| **C# / .NET 10** (`ASP.NET Core` + `Npgsql`) | QR 二位。強い auth と cache_read。`pipeline20` は Go に続く。`mixed` の末尾劣化が低い。micro は速いグループ | db_read はグループの下中位。ピークメモリは上位グループ。コールドスタートは Go と Rust より遅い | 用意された .NET スタックを持つチームの Windows、Azure、Kubernetes でのエンタープライズバックエンド |
| **Java 25** (`HttpServer` + 仮想スレッド) | 均一な auth を持つ強い `mixed`。強い db_read。高並行 sweep の性能は上位グループ | idle RAM、ピークメモリ、コールドスタートはサンプルの上位または遅いグループ。`pipeline20` は下位グループ。micro の CPU 時間が高い | エンタープライズ JVM サービス。仮想スレッドは JVM メモリを代償に混合・並行 I/O を平滑化する |
| **C++** (`Drogon` + `libpq` + `hiredis`) | 強い db_read、auth、db_write。QR 二位。末尾劣化の低い強い `mixed`。micro は最速グループ。低い idle RAM | Drogon、非同期 ORM、Redis、HttpClient、libpq pipeline は手作業が必要。multipart と S3 SigV4 は手書きのまま。CPU と CLI シナリオは I/O シナリオより弱い | C++ がプロセスに合うシステムゲートウェイ、プロキシ、高負荷サービス |

## 実務上の選択ルール

- 密なポッドと低いクラウドコストは Rust を指します。このスタックは QR、`mixed`、cache_read をリードします。Rust はサンプル中で最も低い idle RAM を示します。正確な値はレポート表にあります。
- Go は汎用バックエンドの役割で混合負荷を支えます。このスタックは `pipeline20` をリードします。stream と parse は Go の強いシナリオに属します。
- I/O 負荷を担う TypeScript チームは Bun を見ます。JIT は db_read と高並行 sweep をリードします。AOT は upload をリードし低い idle RAM を示します。transfer では AOT が JIT を上回ります。
- 既存の Python や PHP プロジェクトは CRUD 作業のために書き直す必要はありません。Python は重い作業をネイティブ C と Rust モジュールへ移すことで利を得ます。PHP は FrankenPHP worker モードへの移行で利を得ます。
- .NET インフラを持つエンタープライズチームは C# を選びます。このスタックは Rust に次いで QR で二位を保ちます。auth と cache_read は C# の先頭グループに属します。
- JVM インフラを持つ企業は、混合・並行 I/O が重要なときに Java を選びます。仮想スレッドは `mixed` 負荷を平滑化します。その代償は JVM メモリです。
- Rust/Hyper 上の `Deno.serve` TypeScript ランタイムは npm エコシステム内のチームに合います。cache_read は Deno の強いシナリオに属します。upload、QR、Argon2id は遅いグループに属します。
- Bandit、Plug、Postgrex、Redix、Joken、Req 上の BEAM スタックは並行 I/O サービスに合います。Elixir は Argon2id をリードします。upload、parse、QR は下位グループに属します。
- CPU とメモリの上限は Drogon を使う C++ が示します。このスタックは db_read と auth で強く出ます。手作業のメモリ、ドライバ、ビルド作業が代償です。
- エコシステムの成熟度と LTS サポートがメモリ使用量や高並行時の広い末尾より重要であるとき、チームは Node.js を選びます。
- Kotlin は用意された Java スタックを持つチームの Ktor JVM サービスに合います。コルーチンはそれらのサービスにおける並行コードを簡素化します。

## 方法と限界

- 一台のマシン（Apple M1 Pro）。realworld の Docker/OrbStack では、アプリケーション 2 vCPU / 512 MiB、PostgreSQL 17 2 vCPU / 1 GiB、Redis 1 vCPU / 256 MiB、MinIO S3 1 vCPU / 256 MiB。Micro はホスト上で実行されるか、Docker VM の Linux コンテナ（`--docker`、cgroup 制限なし）で実行されます。
- 一部のシナリオでは実行間のばらつきが数十パーセントに達します（サマリー/レポートの `Run-to-run spread` 参照）。ホストや VM のバックグラウンド負荷は末尾とスケジューラに影響します（例: micro の Bun JIT hash）。
- すべてのスタンドは同じコントラクトとチェックサムを検証します。詳細、留意事項、完全な表は [`realworld/README.md`](realworld/README.md)、[`micro/README.md`](micro/README.md)、[`index.html`](index.html)、`*/results/` にあります。

## 言語の追加

レジストリはリポジトリルートの `langs.json` です: 実装ごとに一エントリ（id、表示名、色、ランタイムバッジ、アプリディレクトリ、micro コマンド、全言語のスタック表の行）。その他すべてはここから派生します: ランナーの言語一覧とイメージ構築、レポートの名前/色/バッジ、README の名前表。

言語を追加するには:

1. `langs.json` にエントリを追加します。
2. `Dockerfile` とともに `realworld/apps/<dir>` 配下にアプリケーションを追加します（またはレジストリで `dockerfile` を設定します）。
3. `micro/compute/<dir>` のソースと `micro/run.py` のビルドブロックを追加します（ビルドはツールチェーン固有で手書きのままです）。
4. 任意で言語固有の文章を追加します: レポートのスタックノート、ルート README 生成器のポートレート。

言語がランナー、レポート、色、バッジ、スタック表に現れるために他のファイルを編集する必要はありません。
