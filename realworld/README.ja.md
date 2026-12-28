# Real-world benchmark: Go vs Rust vs Kotlin vs Node vs Bun JIT vs Bun AOT vs Deno vs Elixir vs Python vs PHP vs C# vs Java

[English](README.md) | [Русский](README.ru.md) | [Ελληνικά](README.el.md) | [Español](README.es.md) | [中文](README.zh.md) | [한국어](README.ko.md) | **日本語**

Mayank Chaubey がこの Docker ベンチを考案した。リソース制限の下でアプリケーション シナリオを実行する。レイテンシのテール、メモリ使用量、コールド スタート、並行時の低下を記録する。`../micro` には CPU と CLI の測定値が入っている。`bun run ../report/src/main.tsx` は `../index.html` をビルドする。`results/summary.md`、`results/raw.json`、`results/run.log` には表と生の数値が入っている。

## スタック: フレームワークと ORM なしの最小ライブラリ

| 言語 | HTTP | DB | Redis / singleflight | QR / bcrypt / Argon2id | fan-out |
|---|---|---|---|---|---|
| Go | `net/http` | `pgx/v5` + `pgxpool` | `go-redis/v9` + `x/sync/singleflight` | 手書きの QR v2-M (mask 0) + 1-bit PNG (`sync.Pool`、`zlib` BestSpeed、CRC32); `x/crypto/bcrypt`; `alexedwards/argon2id` + `x/crypto/argon2` (PHC hash/verify)、セマフォ 8 | goroutine + `net/http` クライアント |
| Rust | `axum` | `deadpool-postgres` (20、`prepare_cached`) | `redis` (ConnectionManager) + キーごとの tokio mutex | 手書きの QR v2-M (mask 0) + 1-bit PNG (`flate2` fast); `bcrypt` クレート (`spawn_blocking`); `argon2` クレート (`spawn_blocking`、`Semaphore` 8、glibc が 16 MiB を返すための `mallopt`) | `reqwest` + `tokio::join!` |
| Kotlin 2.5.0 | `Ktor` Netty (単一プロセス) | `HikariCP` + pgjdbc (20、prepared statements) | `Jedis` (20) + プロセス内 singleflight | 手書きの QR v2-M (mask 0) + 1-bit PNG (`java.util.zip.Deflater` level 1); `jbcrypt` (cost 10); Spring Crypto `Argon2PasswordEncoder` (内部は BouncyCastle)、コルーチン リミッター 8; Ktor multipart; Nimbus JOSE JWT; AWS SDK Java v2 S3 | コルーチンで bench-slow へ3回の並列呼び出し (async/await) |
| Node | `node:http` + `node:cluster` (2) | `postgres.js` (10/ワーカー) | `redis` + Map の進行中 promise | 手書きの QR v2-M (mask 0) + 1-bit PNG (`deflateSync` level 1); 非同期 `bcrypt`; `busboy` アップロード; `argon2` パッケージ (argon2id+PHC hash/verify)、リミッター 4/プロセス | `fetch` + `Promise.all` |
| Bun JIT | `Bun.serve` (2プロセス、`reusePort`) | `Bun.sql` (10/プロセス) | `Bun.RedisClient` + Map の進行中 promise | 手書きの QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `Bun.password` bcrypt; `Bun.password` argon2id、リミッター 4/プロセス | `fetch` + `Promise.all` |
| Bun AOT | `bun compile --trim --no-compile-function-source --obfuscate` 1.5.0 (AOT バイナリの2プロセス、`reusePort`、`alpine:3.20` + `libstdc++`) | `Bun.sql` (10/プロセス) | `Bun.RedisClient` + Map の進行中 promise | Bun JIT と同じ TypeScript (手書き QR/PNG、`Bun.password` bcrypt/Argon2id、リミッター 4/プロセス) | `fetch` + `Promise.all` |
| Deno 2 | `Deno.serve` (2プロセス、reusePort、Rust/Hyper) | npm `postgres` (10接続) | npm `redis` + Map の進行中 promise | 手書きの QR v2-M (mask 0) + 1-bit PNG (`node:zlib` `deflateSync` level 1); `hash-wasm` (WASM、bcrypt + Argon2id) を8つの Web Worker で実行 | `fetch` + `Promise.all` |
| Elixir 1.19 | `Bandit` + `Plug` + `Plug.Parsers` (単一 BEAM プロセス) | `Postgrex` (20) | `Redix` + GenServer singleflight | 手書きの QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1/CRC32); `bcrypt_elixir`; `argon2_elixir` (m_cost=14 → 16384 KiB、PHC hash/verify) を8つの dirty CPU スケジューラで実行 (`+SDcpu 8`); `Joken` JWT | `Req`/`Finch` (3並列) |
| Python | `aiohttp.web` (2プロセス、`reuse_port`) | `asyncpg` (プロセスごとのプール) | `redis.asyncio` + `asyncio.Task` の dict | 手書きの QR v2-M (mask 0、GF 表 + 事前計算したレイアウト) + 1-bit PNG (`zlib` level 1) を `to_thread` で; `bcrypt` を `to_thread` で; `argon2-cffi`、`asyncio.Semaphore(4)`/プロセス | `ClientSession` + `asyncio.gather` |
| PHP | `FrankenPHP` worker モード (8ワーカー、OPcache+JIT) | `PDO pgsql` + prepared statements | ext-`redis` + 分散 `SET NX PX` ロック | 手書きの QR v2-M (mask 0) + 1-bit PNG (`gzcompress` level 1/CRC32); `password_hash` bcrypt; `password_hash` `PASSWORD_ARGON2ID`、8スロットに `flock` セマフォ | `Guzzle` 非同期 (`Utils::settle`) |
| C# / .NET 10 | `ASP.NET Core` Minimal API (Kestrel) | `Npgsql` 10 + `NpgsqlBatch`/自動 prepare (20) | `StackExchange.Redis` (3.6) + `ConcurrentDictionary<string, Lazy<Task>>` singleflight | 手書きの QR v2-M (mask 0) + 1-bit PNG (`ZLibStream` Fastest/CRC32); `BCrypt.Net-Next`; `libargon2` Argon2id + PHC (ネイティブ、P/Invoke)、`SemaphoreSlim(8)` | `HttpClient` + `Task.WhenAll` |
| Java 25 | JDK `com.sun.net.httpserver.HttpServer` + 仮想スレッド (`Executors.newVirtualThreadPerTaskExecutor`) | `HikariCP` 7 + `pgjdbc` 42.7 (20)、prepared statements + `pipeline20` 向けパイプライン バッチ (内部 `QueryExecutor` API) | `Jedis` 8 + `CompletableFuture` singleflight | 手書きの QR v2-M (mask 0) + 1-bit PNG (`Deflater` BestSpeed/CRC32); `jBCrypt`; `BouncyCastle` Argon2id + PHC、`Semaphore(8)` | `java.net.http.HttpClient` + `CompletableFuture.allOf` |
| C++ | `Drogon` 1.9 (2つの I/O ループ; 非同期 ORM/Redis/HttpClient + KDF/アップロード向けブロッキング プール 16) | Drogon ORM/`libpq` (20、非同期; prepared キャッシュ) + `libpq` pipeline (生接続 20、`PQenterPipelineMode`) | `Drogon RedisClient` (20、非同期) + プロセス内 singleflight | 手書きの QR v2-M (mask 0) + 1-bit PNG (`zlib` level 1); `libargon2` Argon2id + PHC; `libxcrypt` bcrypt; `libjwt` HS256; Drogon `MultiPartParser` | `drogon::HttpClient` (fan-out 3×75 ms と S3 SigV4) |

Node、Bun JIT、Bun AOT、Python、Deno はそれぞれ2プロセスを実行する。C# は Kestrel プロセス一つを実行する。Java は仮想スレッドと SerialGC を備えたプロセス一つを実行する (`-Xmx256m`、`MaxMetaspaceSize=80m`、`ReservedCodeCacheSize=48m`)。C++ は2つの I/O ループを備えた Drogon プロセス一つを実行する。非同期の ORM、Redis、HTTP クライアントは、KDF とアップロード作業向けのブロッキング プールと並んで実行される。別の20スレッド プールが libpq pipeline と transfer クエリを実行する。Deno は `Deno.serve` プロセス一つとハッシュ ワーカー8つを実行する。Elixir は BEAM プロセス一つと dirty CPU スケジューラ8つを bcrypt と Argon2 NIF 向けに実行する。各言語は DB コネクション プール20を使用する。C++ は libpq pipeline、transfer、media 作業向けに生接続20を追加する。ベンチは8ワーカーを保持する：20ワーカーはアイドル時421 MiB anon（上限512 MiB）を消費し負荷下で崩壊した；遅延GraphQLスキーマ＋メモリ制限32Mで安定する。

Bun AOTは、Bun JITと同じ `server.ts` と依存関係をビルドする。ビルドは Bun 1.5.0 で `bun compile --trim --no-compile-function-source --obfuscate` を実行する。`Dockerfile.aot` は出力をスタンドアロン バイナリとしてパッケージ化する。ランタイム イメージは `libstdc++` と `libgcc` を備えた `alpine:3.20` である。ベンチは二つのAOTプロセスを実行する。AOTはアイドルメモリを少なく使い、起動も速い。c=1000 のスイープでは両ビルドとも似た結果になる。AOTは `db_write`、`auth`、`upload`、`media_read`、`large_json`、`parse`、`db_join`、`batch_write`、`transfer`、`mixed` および `qr` でリードする。JITは `db_read`、`media`、`stream`、`cache_read`、`cache_mixed` および `pipeline20` でリードする。`../micro` では AOT がほぼ全項目でリードする。JITは `gzip`、`msgpack`、`ed25519`、`base64` および `html` でリードする。

`lib/bench.ex` は一つの BEAM プロセスで Bandit、Postgrex (20)、Redix、256接続の Finch プールを起動する。`ERL_FLAGS="+S 2:2 +SDcpu 8 +SDio 8"` は Elixir に通常スケジューラ2つと dirty CPU スケジューラ8つを与える。`bcrypt_elixir` と `argon2_elixir` (m_cost=14、すなわち 16384 KiB、PHC hash と verify) は dirty スケジューラ上で並列に実行される。KDF 制限は8で、他のスタックのセマフォ制限と一致する。`/aggregate` fan-out は Finch 上の Req で3回の並列リクエストを使う。GenServer が singleflight を実装する。ETS は `db_queries` 統計を保持する。

Ktor (Netty) は Kotlin で HTTP を提供する。ブロッキングの JDBC と Redis 呼び出しは制限64の `Dispatchers.IO` 上で実行される。`/aggregate` fan-out は bench-slow へ3つの async/await コルーチンを送る。`pipeline20` は HikariCP の prepared statements 上で非同期コルーチンを実行する。Jedis が Redis を処理する。AWS SDK Java v2 が S3 を処理する。Ktor multipart がアップロードをパースする。Nimbus JOSE が JWT を処理する。

各スタックは標準ライブラリで HS256 JWT を検証する。Go は `golang-jwt/jwt/v5` を使う。Rust は `jsonwebtoken` を使う。Kotlin と Java は Nimbus JOSE+JWT を使う。Node、Bun JIT、Bun AOT、Deno は `jose` を使う。Elixir は `Joken` を使う。Python は `PyJWT` を使う。PHP は `firebase/php-jwt` を使う。C# は `Microsoft.IdentityModel.JsonWebTokens` を使う。各スタックは34バイトのシークレットを使う。`/upload` のパースはスタックごとに異なる。Rust は `axum::Multipart` を使う。Kotlin は `Ktor multipart` を使う。Bun JIT、Bun AOT、Deno は `req.formData()` を呼び出す。Elixir は `Plug.Parsers` を使う。Java は Apache Mime4j を使う。Go は `http.Request.MultipartReader` を使う。Node は `busboy` を使う。Python は `aiohttp.multipart()` を使う。C# は `IFormFile` でフォームをバインドする。PHP は `$_FILES` を読む。

Denoは、最初の `/password` または `/argon2` 呼び出しで八つの Web Worker（`hash_worker.ts`、WASM `hash-wasm`、bcrypt および Argon2id）を作成する。アイドル タイマーはシナリオの間に `gc()` を呼び出し、アイドル状態のワーカーを解放する。Denoは `--v8-flags=--expose-gc` で実行される。解放により、次の KDF バーストは 512 MiB 以内に収まる。他のシナリオはワーカーなしで実行される。

Python イメージは `MALLOC_ARENA_MAX=2` を設定する。そうでなければ Glibc はプール スレッドごとに小さなアリーナを保持する。`ThreadPoolExecutor` はここではプロセスごとに最大14スレッドを実行する。`/password` の後、Argon2id がメモリを 512 MiB の制限を超えるまで押し上げる。

ベンチの起動時に `loadgen -mkbucket` がバケットを作成する。`media-fixture.bin` (256 KiB、バイト `(i*31+7)&0xff`) をバケットに入れる。`GET /media/read` はそのオブジェクトを読む。MinIO RELEASE.2025-09-07 が `elestio/minio:latest` から `bench-s3` で実行される。1 vCPU と 256 MiB を得る。Docker Hub は公式の `minio/minio` イメージを提供しない。`dl.min.io` は410を返す。起動時に `loadgen -mkbucket` が署名付き `PUT /bench` で `bench` バケットを作成する。SigV4 資格情報はリージョン `us-east-1` の `minioadmin/minioadmin` である。`POST /media` では12実装が標準 S3 クライアントを使う。Bun JIT と Bun AOT は組み込みの `Bun.S3Client` を使う。Go は `aws-sdk-go-v2/service/s3` を使う。Rust は `rust-s3` を使う。Kotlin と Java は AWS SDK Java v2 `software.amazon.awssdk:s3` を使う。Node と Deno は `@aws-sdk/client-s3` を使う。Elixir は `ExAws.S3` を使う。Python は `boto3` を使う。PHP は `aws/aws-sdk-php` を使う。C# は `AWSSDK.S3` を使う。C++ は `drogon::HttpClient` を呼び出し、SigV4 を手作業で署名する。C++ は AWS SDK を使わない。クライアントは生の 256 KiB 本体を読む。パス スタイルで MinIO へ `PUT media-<pid>-<n>.bin` を送る。成功すると `(object_key, bytes)` を PostgreSQL の `media` 表に挿入する。

## コードの読み方

各実装は `realworld/apps/<language>/` にある。一つのドメイン順序を繰り返す:

1. エントリ ポイント: `main.go` / `main.rs` / `Main.kt` / `server.js|ts` / `router.ex` / `server.py` / `index.php` / `Program.cs` / `Main.java`。エントリ ポイントは環境を設定する。PostgreSQL、Redis、S3 プールを開く。ルートを列挙してサーバーを起動する。ルート一覧は全38シナリオをマッピングする。
2. `http`: コードは統一された JSON と生のレスポンスを提供する。リクエスト本体をパースする。例: `http.go`、`web_util.py`、`Http.cs`。
3. `db`: コードは links、`/queries`、`/transfer`、`/top-links`、`/batch-write` を処理する。
4. `cache`: コードは Redis と singleflight または分散ロックを処理する。`/cache/{code}` と `/cache/stats` を提供する。
5. `auth`: コードは `/auth/token` と `/auth` を通じて HS256 JWT を処理する。
6. `media`: コードは multipart `/upload`、S3 `/media`、`/media/read`、`/stream` を処理する。
7. `compute`: コードは `/parse`、`/large-json`、fan-out `/aggregate` を処理する。
8. `qr`: コードは QR v2-M (mask 0) と 1-bit PNG を 396×396 で生成する。Go はバッファ プールも使い zlib も使う。
9. `kdf`: コードは `/password` で bcrypt を、`/argon2` で Argon2id を実行する。セマフォは KDF 作業を8スロットに制限する。

Java は全クラスを `src/main/java/` (`Main`、`Http`、`Db`、`Cache`、`Auth`、`Media`、`Compute`、`Qr`、`Kdf`) に置く。C# はコードを `Program` と `Http`、`Db`、`Cache`、`Auth`、`Media`、`Compute`、`Qr`、`Kdf` ファイルに分ける。Java Pipeline20 は `org.postgresql.jdbc` の `QueryExecutor` と `CollectingBatchHandler` を通じてパイプライン処理された pgjdbc バッチを送る。Bun AOT は Bun JIT の `server.ts` ファイルを再利用する。Elixir の `Bench.Router` はルートだけを登録する。作業を `Bench.Db`、`Bench.Cache`、`Bench.Auth`、`Bench.Media`、`Bench.Compute`、`Bench.Qr`、`Bench.Kdf` に委譲する。

## シナリオ

- `GET /health`、`GET /links/code-0001`、`POST /links`、`GET /top-links` (`links` と `link_stats` の JOIN、クリック数でソートした100行)、`POST /batch-write` (`{"count":20}` → パラメータ化された multi-row INSERT 一つで `batch_items` に20行、パラメータ40個)、`GET /auth/token` (HS256 署名: `sub`、`exp`、現在の `iat`) → `GET /auth` (`Bearer` で HS256 検証; loadgen の `auth` シナリオは一つのフローで両方の呼び出しを行う)、`POST /upload`、`POST /media` (256 KiB → 標準 SDK で S3 PUT + `INSERT INTO media`)、`GET /media/read` (事前構築済みオブジェクト `media-fixture.bin` 256 KiB を MinIO から S3 クライアントで読む; レスポンス サイズを検証)、`GET /stream` (1 MiB)、`POST /parse` (チェックサム 999000)、`GET /large-json` (2000オブジェクトの JSON `{id, name, email, active, score}`、レスポンス約 175 KiB、最小 120 000バイトを検証)、`GET /aggregate` (3×75 ms)、`GET /cache/code-0001` (Redis TTL 100 ms + singleflight; `GET /cache/stats`) および `GET /cache/code-0001..code-20000` (cache_mixed: loadgen が 20 000コード `code-%04d` を辿る; 二回に一度のリクエストはヒットするホットな `code-0001` で、残りはミスするコールド キー、TTL 100 ms; `links` に 20 000行をシード)、`GET /qr` (QR v2-M → PNG 396×396、libqrencode なし)、`POST /password` (bcrypt cost 10、hash+verify)、`POST /argon2` (Argon2id v19 m=16384 KiB、t=2、p=1、salt 16、hash 32、PHC 文字列と KDF 8個で共有するセマフォで hash+verify; Bun では `Bun.password` の salt が32バイト固定で p=1。これは API が salt と並列性のオプションを提供しないためで、コードは `p=1` プレフィクスを検証する; loadgen は64クライアントで 5 s 計測)、`GET /queries?count=20` (pipeline20: 20件の SELECT `code-0001..0020`、レスポンス `{"count":20,"sum":531}`)、`POST /transfer` (`{"from":1..10,"to":1..10,"amount":1}`: ホット アカウント10件に対する同時トランザクション)。
- `POST /transfer`: `BEGIN → SELECT balance … FOR UPDATE` (増加順の id でロック、デッドロックなし) `→ UPDATE -amount/+amount → COMMIT`; `accounts` (10行、開始 1e9)、残高合計は不変; loadgen の `-tx` 自体がローカル PCG でアカウント ペアを生成する。
- `mixed` (c=64): DB 読み取り70%、キャッシュ読み取り15%、書き込み10%、QR 5%。各ゴルーチンはローカル `math/rand/v2` PCG を実行する。混合シナリオは DB 読み取りについてだけ p50、p95、p99 を報告する。
- 指標: loadgen は c=64、ウォームアップ 1 s、計測 3 s を使う。3実行の中央値を取る。Argon2 はウォームアップ 2 s、計測 5 s を使う。`results/summary.md` とレポートは実行間のばらつきを `Run-to-run spread` の下に公開する。一部のシナリオではばらつきが数十パーセントに達する。オペレーターは `RW_RUNS`、`RW_DURATION`、`RW_WARMUP`、`RW_RAMP_DUR` でタイミングを上書きする。ベンチは150 msごとに cgroup から `anon` をサンプリングする。アプリ CPU は `cpu.stat` (`usage_usec`、`throttled_usec`) から来る。2 vCPU に対して `cpu_ms_per_req`、`cpu_util_pct`、`cpu_rps_per_sec` を導出する。ベンチはコールド スタートも記録する。スイープは c=100、500、1000 でウォームアップ 1 s、計測 3 s で実行する。Step-load (`--ramp-only` またはフル実行) はオープン ループの `GET /links/code-0001` リクエストを送る。ステップは `1k,2k,4k,8k,12k…120k` RPS を 2 s 間隔で登る (`loadgen -ramp -ramp-steps ... -ramp-dur 2s -sla 100ms`)。loadgen は512ワーカーと 250 ms のクライアント タイムアウトを使う。各ステップは `rps`、`p50/p95/p99`、`errors`、100 ms 超の `sla_misses`、`availability_pct` を記録する。Max Clean RPS はエラー0件で p99 < 50 ms の最後のステップをマークする。Breaking Point はエラーが1%を超えるかレスポンスが 100 ms SLA より遅い最初のステップをマークする。upload、media、parse、cache_read、cache_mixed、qr、mixed、argon2 では `post_anon_mib` がアイドル 2 s 後のメモリを記録する。インフラ制限: アプリ 2 vCPU / 512 MiB、PostgreSQL 17、Redis 7、S3 1 vCPU / 256 MiB。ベンチは `bench-tools` と `bench-slow` も実行する。

## 結果

全16実装の表は [`results/summary.md`](results/summary.md) と [`../index.html`](../index.html) にある。表は RPS、p50/p95/p99、メモリ、CPU、スイープ、step-load、キャッシュ統計をカバーする。以下の抜粋は `results/raw.json` から来ており、16実装、38シナリオをカバーする。以下の表は ws と grpc における php と kotlin のストリーミング確立エラーを示す。deno の argon2 タイムアウトも示す。

### スループット、RPS（中央値）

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

### Argon2id（m=16384 KiB、t=2、p=1、PHC hash+verify、セマフォ 8、c=64）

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

八つのスロットとメモリ帯域幅が Argon2 のスループットを制限する。上表には RPS、p50、p99、ピークメモリ、ロード後メモリが記載されている。512 MiB の制限を超えた実行はなかった。

### 混合ワークロード: DB read p99 の劣化

| lang | total RPS | db_read p99 単独 | mixed read p99 | 劣化 | mixed read p50/p95 | mixed QR p99 |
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

### Transfer FOR UPDATE（ホット アカウント 10 件）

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

## 観察結果

- `mixed` では Rust、Bun AOT、Bun JIT、Go がスループット表をリードする。C++ がそれに続く。劣化は mixed read p99 を単独の db_read p99 で割った値である。1× 未満は mixed 実行がより滑らかだったことを意味する。JIT のウォームアップとノイズがその形を作ることがある。1× 超はイベント ループまたは CPU の飽和を示す。
- `transfer` はすべての残高合計を変えずに保つ。ホット行10件に対する PostgreSQL の行ロックが作業を直列化する。Java が transfer 表のトップである。Ruby が最後を閉じる。完全な順序は上の transfer 表にある。
- `pipeline20` は Go を首位に置く。Python が表を閉じる。上の pipeline 表がすべての結果を列挙する。
- キャッシュ読み取りは `cache_read` で singleflight を通じて Redis に当たる。`cache_mixed` はホット キー一つと多数のコールド キーを混ぜる。Rust が `cache_read` をリードする。Rust が `cache_mixed` をリードする。Ruby は両方のキャッシュ シナリオで遅れる。PHP は8ワーカーにわたる分散 Redis ロックでキャッシュ ミスを処理する。ネットワーク往復がその経路を遅くする。他のスタックはプロセス内でミスを解決する。上の表はキャッシュ スループットと p99 値を列挙する。
- Step-load はオープン ループ トラフィックをステップ状に登らせる。Rust が最高の Max Clean RPS を出す。Ruby が最低である。Breaking Point はエラーが1%を超えるかレスポンスが 100 ms SLA より遅い最初のステップをマークする。Step-load の値は `results/summary.md` と `../index.html` にある。
- Media 書き込みは MinIO S3 PUT と PostgreSQL への挿入を実行する。Bun JIT が media 表をリードする。PHP が遅れる。MinIO はシナリオを 1 vCPU と 256 MiB に制限する。SDK クライアントは MinIO の作業の上に CPU オーバーヘッドを加える。範囲とスタックごとの値は `results/summary.md` と `../index.html` の media 行にある。
- JWT auth は HS256 に2回の HTTP 呼び出しで署名し検証する。Rust が auth 表をリードする。Ruby が遅れる。上の表は秒あたりのフロー、p99、ピークメモリを列挙する。
- `db_join` は100行にわたって `links` と `link_stats` を結合する。Python が join 表をリードする。Swift が遅れる。
- `batch_write` は multi-row INSERT 一つで20行を書き、パラメータは40個である。Java が batch 表をリードする。PHP が遅れる。
- `media_read` は各スタックの S3 クライアントを通じて MinIO からシード済みオブジェクトを読む。Bun AOT が表をリードする。PHP が遅れる。
- `large_json` は2000オブジェクトを直列化する。C++ が表をリードする。Elixir が遅れる。直列化がこのシナリオを支配する。
- 各スタックは QR コードを自分で生成する。各スタックは QR v2-M（mask 0）と 1-bit PNG を作る。デコードしたピクセルはスタック間で一致する。制限事項の節のピクセル ハッシュが共有イメージを識別する。Dart が qr 表をリードする。PHP が遅れる。Python は GF 表とレイアウトを事前計算する。Go はバッファをプールし zlib BestSpeed で圧縮する。
- エラーは `upload`, `large_json`, `parse`, `password`, `argon2`, `hash`, `sse`, `ws`, `grpc`, `grpc_unary`, `csv_import`, `csv_export`, `grpc_client_stream`, `ws_broadcast` のストリーミング確立時に発生する。表と `../index.html` にはシナリオごとのエラーとピークメモリが記載されている。512 MiB の制限を超えた実行はなかった。

## 実行と制限事項

```sh
orb start
cd ~/Development/benchmarks/realworld
python3 run.py                                # すべて; または --rebuild
python3 run.py --only argon2 --langs go,rust  # 差分: 対象シナリオ/言語
python3 run.py --ramp-only --langs go,rust    # 他のシナリオを再起動せず Step-load (SLA 100 ms)
python3 run.py --langs go                     # 一言語をフルに再計測 (cold/idle/sweep/ramp/cache)
```

差分モードは `--only` と `--langs` を受け付ける。オペレーターはカンマ区切りのリストを渡すか、`--only=...` と `--langs=...` を使う。ベンチは `(language, scenario)` ごとに結果を `results/raw.json` へマージする。選択されていない行は前回の実行の値を保持する。`--only` では既存言語が `cold_start`、`idle`、`sweep`、`cache_stats`、選択されていないエンドポイントを保持する。`--only` なしで `--langs` を使うと、ベンチはその言語をフルに再計測する。ベンチは `summary.md` と `../index.html` を自動で再ビルドする。不完全な行は表にダッシュで表示される。コンテナは選択された言語についてだけ起動する。

- 一台のマシン (M1 Pro、OrbStack) がすべてを実行する。Loadgen はアプリと VM CPU とネットワークを共有する。一部のシナリオでは実行間のばらつきが数十パーセントに達する。`results/summary.md` とレポートの `Run-to-run spread` を参照。ホストのバックグラウンド負荷がフローが E-core に落ちることがある。
- cgroup 制限は 2 vCPU である。Go、Rust、Kotlin はそれぞれ一つのプロセスで両方の vCPU を実行する。Node、Bun JIT、Python、Deno はそれぞれ2ワーカーまたはプロセスを実行する。Elixir は一つのプロセスを実行する。PHP は FrankenPHP ワーカー8を実行する。
- Singleflight はスタックごとに異なる。Go、Rust、Kotlin、Elixir、C#、Java はプロセス内で singleflight を実行する。Node、Bun JIT、Python、Deno はそれぞれ2ワーカーまたはプロセスにわたってワーカーまたはプロセスごとの inflight マップを保持する。PHP は分散 Redis ロック (`SET NX PX 2000` + ポーリング) を使う。ワーカー モデルがこの違いを生む。`cache_db_queries` はウォームアップ 1 s と 3 s 計測3回にわたるデルタを計測する。そのため表の合計はカウンタより高くなる。`pipeline20` もスタックごとに異なる。一部のドライバにはパイプライン処理がない。このシナリオは各スタックがパイプライン処理をどう扱うかを示す。`post_anon_mib` は強制 GC なしでアイドル 2 s 後のメモリを記録する。
- `/qr`: 全16実装が QR v2-M v19（mask 0 固定）を生成する。1-bit グレースケール PNG を 396×396 でエンコードする。全16実装が同じ44の RS コードワード RS(28+16) と同じマスクを使う。デコードしたピクセルは 1:1 で一致する。ピクセル ハッシュは `8570d99d1623` である。圧縮は zlib level 1 を使い、Go は BestSpeed である。`/password` は bcrypt cost 10 を実行するので、hash と verify で2つの KDF が実行される。`/transfer` は id 順にアカウントをロックし、デッドロックを避ける。残高合計は不変のままである。
- `/argon2` は Argon2id v19 を実行する: m=16384 KiB、t=2、p=1、salt 16バイト、出力32バイト。Hash と verify は2つの KDF を PHC 文字列 (`$argon2id$v=19$m=16384,t=2,p=1$...`) で実行する。Bun は `Bun.password` が salt を設定しないため salt 32バイトを使う。Rust は `argon2` (`hash_password` と `verify_password`) を使う。Bun は `Bun.password` を使う。その API は並列性オプションを設定しないため、コードは `p=1` PHC プレフィクスを検証する。Python は `argon2-cffi` を使う。PHP は `password_hash` と `password_verify` を使う。Go は `alexedwards/argon2id` を使う。Kotlin は Spring Crypto `Argon2PasswordEncoder` を使う。Node は `argon2` パッケージ (argon2id + PHC) を使う。Deno は `hash-wasm` argon2id + PHC を使う。Elixir は `argon2_elixir` (`hash_pwd_salt` と `verify_pass`、m_cost=14) を使う。C# は `libargon2` + PHC を使う。Java は `BouncyCastle` + PHC を使う。C++ は `libargon2` + PHC を使う。各言語は同時スロット8つを許す。Go は `chan` を使う。Rust は `tokio::sync::Semaphore` を使う。Kotlin はコルーチン `Semaphore` を使う。C++ は `counting_semaphore<8>` を使う。Node、Bun JIT、Python はプロセスごとに4つ、2プロセスにわたって制限する。PHP は8つのロック ファイルに `flock` を使う。Deno は Web Worker 8つを使う。ピークメモリは 512 MiB の制限内に収まる。Rust は `mallopt` を呼び出す。そうでなければ Glibc は 16 MiB チャンクを保持し、コンテナは OOM で死ぬ。
