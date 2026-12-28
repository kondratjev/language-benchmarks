import { LANGS } from "./data.ts";
// Static methodology section.
export const method_ja = `<section id="method">
  <h2>方法論と制限</h2>
  <p class="lead">ベンチの構成、正確に何を測定するか、言語実装同士がどう異なるか。シナリオの簡潔な定義はチャートと行のキャプションにあります。</p>

  <div class="method-grid">
<div class="method-card">
  <h3>ベンチと実行</h3>
  <ul>
    <li><b>最小の慣用的なスタックの原則：</b>TCPスタックやPostgreSQLドライバをゼロから手書きすることはしませんが、重いメガフレームワークや奇妙なハックは避けます。言語に強力な標準ライブラリがある場合（Go の <code>net/http</code>、Java の <code>HttpServer</code>、Node の <code>node:http</code>）それを使い；プリミティブが標準ライブラリにない場合（Rust async、C++ HTTP、DB/Redisドライバ）はエコシステムで最も軽い標準ツールを取ります。エコシステム標準の最適化は許可されます（<code>simdjson</code>、<code>sonic-rs</code>、<code>ring</code>、<code>goccy/go-json</code>）；ベンチ固有のトリックは許可されません。</li>
    <li>一台のマシン（M1 Pro）、OrbStack経由のDocker；ロードジェネレータとアプリケーションはVMのCPUとネットワークを共有します。</li>
    <li>制限：app 2 vCPU / 512 MiB、PostgreSQL 17 — 2 vCPU / 1 GiB、MinIO — 1 vCPU / 256 MiB。</li>
    <li>Realworld：c=64、ウォームアップ 1 s、測定 3 s、実行3回の中央値；数値は実行間でドリフトします — 一部のシナリオでは数十％に達します（分散表を参照）。</li>
    <li>Micro：${LANGS.length}言語すべてで同一の入力とチェックサム；実行に対する中央値（件数はmicro分散表に記載）；各ワークロードはプロセス当たり一回計測されるため、JIT/初回呼び出しコストが含まれます（cold-CLI、定常状態ではありません）；実行間分散は分散表にあります；Python — GIL回避策なしの一スレッド。</li>
  </ul>
</div>
<div class="method-card">
  <h3>ワーカーとHTTP</h3>
  <ul>
    <li>Go、Rust、Kotlin は両方のvCPUを使用します。</li>
    <li>Node、Bun JIT、Python — <code>SO_REUSEPORT</code> で2ワーカー。</li>
    <li>Bun AOT — コンパイル済みバイナリの2プロセス（<code>bun compile --trim --no-compile-function-source --obfuscate</code>、Bun 1.5.0）。</li>
    <li>C++ — Drogon：2 I/Oループ + 非同期 <code>DbClient</code>/<code>RedisClient</code>/<code>HttpClient</code>；<code>pipeline20</code> はlibpqパイプライン（<code>PQenterPipelineMode</code>）を使用し、16スレッドプールはKDF/uploadのみを処理します。</li>
    <li>Deno — 2プロセス（SO_REUSEPORT）、Elixir — 一プロセス；PHP — FrankenPHPワーカー模式、8ワーカー（20ワーカーはアイドル時421 MiB anon（上限512 MiB）を消費し負荷下で崩壊した；8ワーカー＋遅延GraphQLスキーマ＋メモリ制限32Mで安定）。</li>
    <li>Dart — 共有ポート(<code>shared:true</code>)の HTTP isolate 2基、AOT バイナリ（<code>dart compile exe</code>）；gRPC はメイン isolate で動作します。</li>
    <li>Ruby — Puma クラスタ、2 ワーカー（GVL：スレッドがI/Oを重ね、ネイティブgemがそれを解放することがあります）。</li>
    <li>Swift — 一プロセス、SwiftNIOイベントループ（コアごとに1つ）。</li>
  </ul>
</div>
<div class="method-card">
  <h3>指標の計算方法</h3>
  <ul>
    <li>CPU：appを150 msごとに cgroup v2（<code>cpu.stat</code>、<code>RAM.stat</code>、<code>RAM.current</code>）経由でポーリングします。</li>
    <li>CPU ms/request = ビジーコア / RPS；使用率 = コア / 2 vCPU × 100（<code>--cpus=2</code> 制限）；スロットリング = <code>throttled_usec / elapsed</code>（上限100%）。</li>
    <li>RAM：負荷下のピーク anon と、2 s 後に残るもの；表ではピークと負荷後を個別に示します。</li>
    <li>microでは <code>CPU/wall</code> = hyperfine平均プロセスCPU時間 / 総経過時間（≈1 — 一スレッド）。</li>
  </ul>
</div>
<div class="method-card">
  <h3>シナリオ：重要な点</h3>
  <ul>
    <li><code>upload</code>、<code>stream</code>、<code>parse</code> は合成です（固定フィクスチャ）；<code>aggregate</code>（ファンアウト）— 遅いサービスへの並列呼び出し3回、各75 ms。</li>
    <li><code>db_join</code> — <code>GET /top-links</code>：<code>links</code> と <code>link_stats</code> のJOIN、クリック数順ソート100行（インデックス \`link_stats(clicks DESC, link_id)\`）；<code>batch_write</code> — <code>POST /batch-write</code>：パラメータ化されたマルチ行INSERT一回で <code>batch_items</code> へ20行、パラメータ40件。</li>
    <li><code>media_read</code> — <code>GET /media/read</code>、MinIOから準備済みの256 KBオブジェクトをS3クライアント経由で；<code>large_json</code> — <code>GET /large-json</code>、JSONオブジェクト2000件（~175 KB）、レスポンスサイズを検証します。</li>
    <li><code>cache_read</code> — PostgreSQL上のRedisキャッシュアサイド（TTL 100 ms）+ リクエスト合体；<code>cache_mixed</code> — 隔回のリクエストがホットな <code>code-0001</code> へ行き（ヒット）、残りが20,000冷キーを循環します（ミス）、そのためリクエストの約半分がPostgreSQLに届きます；生データの <code>cache_db_queries</code> は <code>/cache/stats</code> のシナリオ当たりデルタです。</li>
    <li><code>qr</code> — 自作 v2-M v19 アルゴリズム（ペイロード <code>https://example.com/bench</code>、mask 0、RS(28+16)）と1ビットPNG 396×396、zlibレベル1（Go BestSpeed）— ${LANGS.length}すべてで同一です。</li>
    <li><code>password</code> — bcrypt cost 10、ハッシュ + 検証；<code>argon2</code> — Argon2id v19、m=16 MiB、t=2、p=1、並行KDF 8件。</li>
    <li><code>mixed</code> — DB読み取り70% / キャッシュ15% / DB書き込み10% / QR 5%；p50/p95/p99はミックス内のDB読み取りのみをカバーし、劣化 = mixed読み取りp99 / 単独 <code>db_read</code> p99 です。</li>
    <li><code>pipeline20</code> — HTTP呼び出し一回で20 SELECT；<code>step-load</code> — 1k→120k RPSステップ各2 s（512ワーカー、クライアントタイムアウト250 ms、SLA 100 ms）：最大クリーンRPSはエラー0件かつp99 &lt; 50 msの最後のステップ；破綻点はエラー &gt;1% または応答 &gt;100 ms の最初のステップです。</li>
  </ul>
</div>
  </div>

  <h3 id="method-concept">概念：実行モデルとプラットフォーム</h3>
  <p class="lead">同一シナリオでも数値が異なる理由：プラットフォームはコード実行、RAM管理、並行性スケーリングの方法が異なります。</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>プラットフォームと言語</th><th>実行モデル</th><th>RAMとポーズ</th><th>数値への意味</th></tr></thead>
<tbody>
  <tr><td><b>ネイティブバイナリ</b><br>Go、Rust、C++</td><td>マシンコードにコンパイル。Go — OSスレッド上のgoroutine；Rust — epoll上のTokio（async/await + スレッドプール）；C++ — Drogon（2 I/Oループ）+ 非同期PG/Redis/HTTPクライアント、小規模プールでのブロッキングKDF/upload。</td><td>RustとC++ — GCなし（所有権/手動RAM管理）、Go — ポーズの小さい並行GC。</td><td>最小のコールドスタート、低アイドルRAM、高CPU効率。言語間の分散の大部分はHTTP層、ドライバ、割当てから生じます。</td></tr>
  <tr><td><b>JS/TSランタイム</b><br>Node、Bun JIT、Bun AOT、Deno</td><td>ワーカー当たり一つのイベントループスレッド：Node — V8 + libuv、Deno — Rust上のV8 + Hyper、Bun — JavaScriptCore + ネイティブHTTP/SQL/Redis/S3/Image/password。Bun AOT — 同一ランタイムのプリビルトバイナリ（microではJITなし）。</td><td>V8/JSCガベージコレクション；JITはウォームアップしコードをRAMに保持します；ピークと保持RAMはネイティブ言語より著しく高くなります。</td><td>言語当たり2ワーカー/プロセス；コールドスタートとRAM保持が高くなります。Bunは組み込みネイティブAPI（SQL、S3、QR画像、password）と層の少なさで勝ちます。</td></tr>
  <tr><td><b>BEAM</b><br>Elixir</td><td>軽量プロセスとプリエンプティブスケジューラを持つVM；一つのOSプロセスに多数のスケジューラ。bcrypt/Argon2は8 dirty CPUスケジューラ上のNIFです。</td><td>各プロセスは隔離ヒープと独自GCを持ちます；長いNIFはスケジューラにプリエンプトされずRAMを保持します。</td><td>OSスレッドなしに一プロセス内タスクでスケールします。コールドスタートとアイドルRAMはネイティブより高く；Argon2/bcryptのRAMピークはNIFとキューのコストです。</td></tr>
  <tr><td><b>CLR / JVM</b><br>C#、Java</td><td>階層型JITとGCを持つマネージドランタイム。C# — ASP.NET Core（Kestrel、async/await、スレッドプール）；Java — JDK <code>HttpServer</code> + キャリアスレッド上の仮想スレッド。</td><td>起動時にJITがウォームアップし、CLR/JVMはメタデータとコードをRAMに保持します；GCポーズとヒープ保持がピーク/postを形作ります。</td><td>最高のコールドスタートと目立つアイドルRAM；ウォームアップ後は高スループットと均一なCPU。仮想スレッドはブロッキングドライバ呼び出しを単純化しますがCPU律速シナリオを速くはしません。</td></tr>
  <tr><td><b>インタプリタ</b><br>Python、PHP</td><td>Python — CPythonバイトコード + asyncio、各一スレッドの2プロセス（GIL回避策なし）；PHP — FrankenPHPワーカー模式：8永続ワーカー、OPcache + JIT、appはリクエスト間に生存します。</td><td>Python — GILとすべてのラッパオブジェクト；PHP — リクエストは永続ワーカー内に生存し、RAMは再利用され、JITはホットパスのみです。</td><td>PythonはI/OよりCPU律速作業（QR、JSON、Argon2）でより負け；PHPは永続ワーカーとOPcacheでI/Oギャップを狭めますがCPUではインタプリタのままです。</td></tr>
</tbody>
  </table></div>

  <h3 id="method-stack">主な違い：スタックとワーカー</h3>
  <p class="lead">入力とプロトコルは同一ですが、HTTP層、ドライバ、ライブラリは各言語のエコシステム由来です。</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>言語</th><th>HTTP / ワーカー</th><th>PostgreSQL</th><th>Redis · S3 · multipart · JWT · crypto</th></tr></thead>
<tbody>
%%STACK_ROWS%%
  </tbody>
  </table></div>

  <h3 id="method-diff">実装が同等でない箇所</h3>
  <p class="lead">これらの違いは比較に影響します — 数値を読む際は念頭に置いてください。</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>領域</th><th>言語間の違い</th><th>読み方</th></tr></thead>
<tbody>
  <tr><td><code>upload</code></td><td>multipartライブラリはボディを異なる方法でバッファします（RAM上またはディスク上）。</td><td>アップロードは小さいです（2×100 KB）；より大きなファイルではギャップが大きくなります。</td></tr>
  <tr><td><code>media</code></td><td>S3クライアントが異なります：C++はHTTPクライアント上でSigV4を手書き署名し、他は公式SDK（aws-sdk-go-v2/Java/Kotlin/C#/JS/PHP、boto3、aws-sdk-s3 (Ruby)、Soto (Swift）、rust-s3クレート、aws_client(Dart)、または組み込みのBun.S3Clientを使用します；SDKのリトライ/チェックサム処理が異なります。</td><td><code>media</code> はMinIO 1 vCPU / 256 MiBに律速され；数値はSDKとベンチ構成の両方に依存します。</td></tr>
  <tr><td><code>auth</code></td><td>JWTライブラリが異なります：<code>golang-jwt</code>、<code>jsonwebtoken</code>、<code>libjwt</code>、<code>jose</code>、<code>Joken</code>、<code>PyJWT</code>、<code>firebase/php-jwt</code>、<code>Microsoft.IdentityModel</code>、Nimbus、dart_jsonwebtoken (Dart)、jwt (Ruby)、JWTKit (Swift)；一つのフロー：<code>GET /auth/token</code>（HS256署名、<code>sub</code> + <code>exp</code> + 現在の <code>iat</code>）→ <code>Bearer</code> 付き <code>GET /auth</code>（検証）、両方とも200を返さなければなりません。</td><td>RPSはフローで数えます（フロー当たりHTTP呼び出し2回）；署名/検証の個別計測はもう行いません。</td></tr>
  <tr><td><code>db_join</code></td><td>クエリと順序は同一で；ドライバは100行と整数型（int8/int4）を異なる方法でデコードします。</td><td>比較されるのはSQLではなく行デコードとレスポンスシリアライズです。</td></tr>
  <tr><td><code>batch_write</code></td><td>${LANGS.length}すべてが、20タプル（パラメータ40件）のパラメータ化マルチ行 <code>INSERT INTO batch_items(n, payload) VALUES (…), …</code> を明示的トランザクションなしに送ります：Go/Rust/Kotlin/C++/Node/Bun/Deno/Elixir/Python — <code>$1..$40</code>、PHP — <code>?</code>（PDO）、C# — <code>@p1..@p40</code>、Java — <code>?</code>；<code>n</code> と <code>payload</code> の値は一致します。</td><td>一つのSQL文と一回の原子的挿入；ドライバ、文の準備、40パラメータのバインディングを比較します。</td></tr>
  <tr><td><code>media_read</code></td><td>${LANGS.length}すべてが256 KBオブジェクトをバッファします（Go — <code>io.ReadAll</code>、Bun/Node — <code>arrayBuffer()</code>、Rust/Python/PHP/Java/C#/C++/Elixir/Deno/Kotlin — バイト配列）；S3 SDKとバッファコストが異なります。</td><td>レスポンスサイズを検証します（262144バイト）；比較は同じ方法でバッファされます。</td></tr>
  <tr><td><code>large_json</code></td><td>各言語は標準JSONシリアライザを使用します：鍵順と空白が異なり、レスポンスは約175 KBです。</td><td>ステータスと最小サイズを検証します（120,000バイト）；シリアライザと割当てコストを比較します。</td></tr>
  <tr><td><code>parse</code></td><td>エコシステムJSONパーサ：Go <code>goccy/go-json</code>、C++ <code>simdjson</code>、Rust <code>sonic-rs</code>（SIMD）、Node/Bun/Deno <code>JSON.parse</code>、Elixir組み込み <code>JSON</code>、Python <code>json</code>、PHP <code>json_decode</code>、Kotlin <code>kotlinx.serialization</code>、C# <code>System.Text.Json</code>、Java Jackson <code>readTree</code>。</td><td>オブジェクト2000件の同一JSON、チェックサム <code>999000</code>；パーサと割当てを比較します。</td></tr>
  <tr><td><code>pipeline20</code></td><td>Go（<code>pgx.Batch</code>）、C#（<code>NpgsqlBatch</code>）、C++（<code>PQenterPipelineMode</code> + プリペアドステートメント）、Kotlin（HikariCP上のコルーチンファンアウト）、Rust（<code>try_join_all</code>）が一接続上でクエリをパイプラインします；Node/Bun/Deno — reserve + <code>Promise.all</code>；Java — HikariCP上の並列仮想スレッド（pgjdbcにはSELECTバッチ用の公開パイプラインAPIがありません）；Elixir/Python/PHP — 逐次またはプール。Dart は逐次実行: package:postgres はプロトコル pipelining をサポートしません。</td><td>ギャップはドライバとバッチ処理から生じます；揃えていません — シナリオは各スタックのパイプライン能力を示します。</td></tr>
  <tr><td><code>sse</code></td><td>同時ストリーム容量は実行モデルで異なります：PHPはポート8002の専用サイドプロセスからSSEを提供します（8標準FrankenPHPワーカーでは長寿命ストリームを保持できません）、Javaはポート8003の専用Nettyサーバから（JDK HttpServerは5000ストリームで崩壊します）、C++は専用ポート8001から（Drogon 1.9には接続ハイジャックAPIがありません）。</td><td>確立エラーをノイズではなくスタック容量データとして扱ってください；TTFBには5000同時接続時のacceptキューイングが含まれます。</td></tr>
  <tr><td><code>ws</code></td><td>同時接続容量は実行モデルで異なります：Kotlin — 接続当たり一コルーチン（Ktor WebSocket）、しかし5000同時確立ではハンドシェイクがウォッチドッグに間に合いません（2000は動作します）、PHP — 手書きRFC6455サイドプロセス（ポート8001、SO_REUSEPORT ×8、selectループ当たり~1000接続）、Java — 専用ポート8002（Java-WebSocketライブラリ；gRPCが8001を占有）、C++ — ネイティブDrogon WebSocketサポート、しかし5000接続バーストの繰り返しでは確立レートが劣化します。</td><td>確立エラーと劣化はスタック容量データです；スイートプロトコルに従い三実行の中央値。</td></tr>
  <tr><td><code>ws_broadcast</code></td><td>Dart — 共有ポート(shared:true)の HTTP isolate 2基が Redis pub/sub 経由でブロードキャストを同期します。各 isolate に独自のコネクションレジストリがあり、マルチプロセスの Node/Bun/Deno/Python スタック同様ブリッジが必要です。PHP にはブリッジがなく、ブロードキャストは side-process 内に留まり、他のコネクションには届きません(正直なゼロ)。</td><td>レイテンシには Redis 経由のホップが含まれます。ブリッジがないとマルチプロセス スタックの各 worker は自身のコネクションしか見えません。</td></tr>
  <tr><td><code>grpc</code></td><td>ポート8001でのgRPCサーバーストリーミング（C++は8002：8001はそのSSEサーバが占有；Java WebSocketは8002へ移動）；KotlinはJavaと同じ生成スタブでgRPCを実装します（コルーチンベースのサービス）；PHPにはgRPCがありません — ext-grpcはこのモデルでは最初の無限ストリームでポーリングループをブロックし永久に固まります（実証済み；シナリオを偽造せずサーバを起動しません）；C++はコールバックリアクタを使用します（同期ハンドラでは同時ストリーム数がポーラ制限に頭打ちになります）。ロードジェネレータはLINGER=0でgRPC接続を閉じます（ストリーム取消後RST）：そうでないと5000接続バーストの繰り返しでクライアントnetnsのTIME_WAITポートを使い果たし、Netty/Kestrelスタック（Java/Kotlin/C#）で偽のゼロが生じます。Python — grpc.aio（ストリームはコルーチンとして；スレッドプール付き同期grpcioでは5000ストリームを処理できません）。</td><td>PHPの確立ゼロはノイズではなく実用サーバスタックがないことを意味します；TTFBにはストリーム当たりのクライアント接続設定（ロードジェネレータの5000 ClientConns）が含まれます。</td></tr>
  <tr><td><code>argon2</code> / <code>password</code></td><td>KDFは組み込みまたはサードパーティです：<code>Bun.password</code>、npm <code>argon2</code>（Node）、<code>argon2-cffi</code>、<code>password_hash</code>、<code>alexedwards/argon2id</code>、<code>argon2_elixir</code>、<code>hash-wasm</code>、<code>BouncyCastle</code>（Java）、Spring Crypto Argon2 + <code>jBCrypt</code>（Kotlin）、<code>libargon2</code> P/Invoke + <code>BCrypt.Net</code>（C#）、libxcrypt bcrypt付き <code>libargon2</code>（C++）。Dart — 純粋な Dart の <code>argon2</code> + <code>bcrypt</code> を KDF isolate プールで実行します。Ruby — ネイティブの bcrypt/argon2 gem；Swift — libargon2 FFI + libxcrypt bcrypt。Bunは32バイトソルトを使用し並列オプションがありません（<code>p=1</code> PHCプレフィックスを検証）；Elixirは <code>m_cost=14</code>（= 16384 KiB）を設定します。</td><td>パラメータは一致します：bcrypt cost 10；Argon2id v19 16 MiB、t=2、p=1、並行KDF 8件。</td></tr>
  <tr><td><code>qr</code></td><td>${LANGS.length}すべてが自作QR v2-M v19（mask 0、RS(28+16)）と1ビットPNG 396×396、zlibレベル1を使用します。</td><td>アルゴリズムとピクセルは1:1同一で；実装を比較します。</td></tr>
  <tr><td>micro JSON</td><td>すべての言語がDOMパースと動的構造を使用し、ストリーミングAPIはありません；C++ — RapidJSON、Java — Jackson、JS — JSON.parse/stringify。</td><td>DOMモードでパーサとJSON構築を比較します。</td></tr>
  <tr><td>micro NDJSON</td><td>ストリーミング行単位パース；Java — Jackson、C++ — RapidJSON。</td><td>同一の850k行ファイルと共有チェックサム。</td></tr>
  <tr><td>micro MessagePack</td><td>異なるAPIとバッファを持つ実エコシステムライブラリ。</td><td>既製ライブラリを比較します。</td></tr>
  <tr><td>micro regex</td><td>異なるエンジン：Go — バックトラッキングなしRE2、他 — 各言語ライブラリ。</td><td>単純パターン（メール正規表現16件）がエンジンとFFIコストを示します。</td></tr>
  <tr><td>micro Ed25519 / spawn</td><td>異なる署名ライブラリと軽量タスクモデル：goroutine、BEAMプロセス、プール、非同期ランタイム。</td><td>言語エコシステムとそのプリミティブコストを反映します。</td></tr>
  <tr><td>micro FNV</td><td>PHPには標準FNV-1aがありません — 実装は手書きです。</td><td>${LANGS.length}すべてでチェックサムが一致し；アルゴリズムは同じです。</td></tr>
  <tr><td>micro base64</td><td>標準コーデックまたはエコシステムクレート：Rustは <code>base64</code> クレートを使用します（stdにはありません）。</td><td>64 KiB × 200 エンコード+デコードラウンド、${LANGS.length}すべてでチェックサム一致。</td></tr>
  <tr><td>micro html</td><td>UTF-8は標準バリデータで検証します（Go <code>utf8.Valid</code>、Rust <code>str::from_utf8</code>、C# <code>Utf8.IsValid</code>、Java <code>CharsetDecoder</code>、Python <code>decode</code>、Elixir <code>String.valid?</code>、PHP <code>preg_match('//u')</code>、JS <code>TextDecoder</code>）；エスケープはバイトループまたは <code>strtr</code>/<code>replace</code> を使用します。</td><td>64 KiB × 1000ラウンド；バリデータとエスケープ速度を比較します。</td></tr>
  <tr><td>micro hmac</td><td>stdlib/cryptoからのHMAC-SHA256（Go <code>crypto/hmac</code>、C++ OpenSSL、JS <code>node:crypto</code>、Python <code>hmac</code>、PHP <code>hash_hmac</code>、Java <code>Mac</code>、C# <code>HMACSHA256</code>、Elixir <code>:crypto</code>、Kotlin (JVM) <code>Mac</code>）；Rustは <code>hmac</code> と <code>sha2</code> クレートを使用します。</td><td>20,000 × 4 KiB；差は呼び出しと割当てコストです。</td></tr>
  <tr><td>micro sha256</td><td>異なる暗号バックエンド：<code>asm</code> フィーチャ付きRust <code>sha2</code>、Go <code>crypto/sha256</code>、C++ OpenSSL、JS <code>node:crypto</code>（OpenSSL/BoringSSL）、Python <code>hashlib</code>、PHP <code>hash</code>、C# <code>SHA256</code>、Java <code>MessageDigest</code>、Elixir <code>:crypto</code>、Kotlin (JVM) <code>MessageDigest</code>。</td><td>64 MiB、同一チェックサム；単一バックエンドではなく標準実装を比較します；PHPはインタプリタ経路のため遅いです。</td></tr>
  <tr><td>micro matmul</td><td>素朴な120×120 float64乗算、イテレーション3回、同一のi-j-k順；BLASなし。</td><td>自動ベクトル化とJITを比較します；チェックサムは1e-3に丸めます。</td></tr>
  <tr><td>micro brotli</td><td>Brotli q4、lgwin 22、汎用：Go <code>andybalholm/brotli</code>（純Go）、Rust <code>brotli</code>クレート、Kotlin (JVM) <code>brotli4j</code>、Node/Deno <code>node:zlib</code>、Bun — 自作Rustエンコーダ、Elixir <code>:brotli</code>（C上のNIF）、Python <code>brotli</code>パッケージ（C）、PHP <code>brotli</code>拡張（C）、Java <code>brotli4j</code>（ネイティブlibbrotli）、C# — <code>CompressionLevel.Optimal</code> 付き <code>BrotliStream</code>（明示的q4なし；この入力ではサイズがq4ポートに一致）。</td><td>200× 64 KiB（gzipと同じ繰り返しテキスト）圧縮+解凍；チェックサムは解凍出力のFNV-1a <code>1002184871:13107200</code>（長さだけでなく内容）；各言語の圧縮サイズは <code>size</code> フィールドに入ります（brotli：Bun/Bun AOTを除くすべてのスタックで60 B（Bun/Bun AOTは80 B））。Goは唯一の純Go/CGOなしポートです：その時間は純Go経路を反映し、ベンチエラーではありません。</td></tr>
  <tr><td>micro gzip</td><td>APIが許す箇所ではレベル6を明示：Go <code>gzip.NewWriterLevel(…,6)</code>、Rust <code>Compression::new(6)</code>、Node/Bun/Deno <code>gzipSync({ level: 6 })</code>、Python/PHP <code>compresslevel=6</code>、Elixir <code>deflateInit(…,6,…,31,…)</code>、Java <code>Gzip6OutputStream</code>（<code>def.setLevel(6)</code>）；C#は <code>CompressionLevel.Optimal</code> のみを公開します（APIに数値レベルなし）。</td><td>200× 64 KiB圧縮+解凍；サイズ278–483 B（Bun/Bun AOT 278、Rust 281、その他のほとんどのスタック 282、Go 287、Deno/C# 483）、チェックサムは解凍出力のFNV-1a <code>1002184871:13107200</code>；単一レベルではなく既定gzipを比較します。</td></tr>
  <tr><td><code>cache_read</code> / <code>cache_mixed</code></td><td>singleflightが異なります：Go/Rust/Kotlin/Elixir/C#/Java/Swift — 一プロセス；Node/Bun/Python/Deno/Dart/Ruby — 各自のinflight集合を持つ2ワーカー/プロセス/isolate；PHP — 8ワーカー、プロセス内合体の代わりに分散Redisロック（<code>SET NX PX 2000</code> + ポーリング）付き。</td><td>固定キーではTTL期限時のDBクエリと尾部レイテンシに影響し；<code>cache_mixed</code> は概ねsingleflightを迂回しますが、PHPはミス毎にロックの代価を払います；揃えていません — ワーカーモデルから従います。</td></tr>
  <tr><td><code>cache_db_queries</code></td><td>シナリオ全体を囲む <code>/cache/stats</code> のデルタです：ウォームアップ1 s + 3 sの測定実行3回、その一方で表の <code>requests</code> は測定実行のみの合計です。</td><td>db_queriesはウォームアップを含みます（リクエスト比でおおよそ×1.33、3 s当たり）；<code>cache_mixed</code> では全リクエストの約半分がPostgreSQLに届き、<code>cache_read</code> ではTTL期限当たり数件のみです。</td></tr>
  <tr><td><code>HTTP / workers</code></td><td>Go/Rust/Kotlin — 一プロセスで両方のvCPU；Node/Bun JIT/Python/Deno — 2ワーカー/プロセス；Dart — 共有ポートの HTTP isolate 2基；Ruby — 2 Puma ワーカー；Swift — 1 プロセス（NIOループ）；Elixir — 一プロセス；PHP — 8 FrankenPHPワーカー；C#/Java — スレッドプール / 仮想スレッド。</td><td>揃えていません：これはスタックアーキテクチャです；局所コード最適化よりスループットと尾部に影響します。</td></tr>
  <tr><td>Denoプロセス</td><td>シェルsupervisedの下で再起動する2 <code>Deno.serve</code> プロセス（reusePort、<code>--unstable-net</code>）：hash-wasm KDFバースト中にOOM-killされたプロセスがプールに復帰し、appが静かに半分になることを防ぎます。</td><td>supervisorなしではsweepとargon2以降のすべてが一コアに劣化しました；再起動はベンチインフラであり、言語特性ではありません。</td></tr>
  <tr><td>micro crypto (Dart)</td><td>Dart — ネイティブバインディングなしの純粋Dart AOT: sha256/hmacはpackage:crypto、aesgcm/ed25519はpackage:cryptography(ソフトウェアAES/GHASHと曲線演算)で、他の言語のネイティブOpenSSL/ring/BoringSSLモジュールとは異なります(JVM/C#のマネージドBouncyCastleが最も近い類推ですが、JIT intrinsicsがない分ネイティブとの差は数十倍から数百倍です)。</td><td>Dartの暗号数値はサーバーDartにFFIがない代償です。パリティのためにlibsodiumは追加しません。</td></tr>
  <tr><td>micro aesgcm</td><td>標準暗号/FFI経由のAES-256-GCM：Go <code>crypto/aes</code> + <code>crypto/cipher</code>、C++ OpenSSL EVP、Rust <code>ring</code>、Kotlin (JVM) <code>Cipher</code>（SunJCE）、JS <code>node:crypto</code>（OpenSSL/BoringSSL）、Elixir <code>:crypto</code>、Python <code>cryptography</code>、PHP <code>openssl_encrypt</code>、C# <code>AesGcm</code>、Java <code>Cipher</code>（SunJCE）；各メッセージは一意nonceを受け取ります（最初の8バイト固定、最後の4バイトがカウンタ）。</td><td>AAD付き20,000 × 4 KiB暗号化+復号；Go、OpenSSL（Python/PHP/Elixir/Node）、.NET、JVM、Bun、Rust（<code>ring</code>）はハードウェアAESを使用し；チェックサムは最終メッセージのタグで、${LANGS.length}すべてで一致します。</td></tr>
  <tr><td>micro url</td><td>標準URLとform-urlencodedパーサ：Go <code>net/url</code>、C++自作パーサ、Rust <code>url</code>、JS <code>URL</code>/<code>URLSearchParams</code>、Elixir <code>URI</code>、Python <code>urllib.parse</code>、PHP <code>parse_url</code> + <code>parse_str</code>、Java <code>URI</code> + <code>URLDecoder</code>、C# <code>Uri</code> + <code>WebUtility.UrlDecode</code>（BCL）、Kotlin (JVM) <code>URI</code> + <code>URLDecoder</code>；ペア分割と <code>+</code> → 空白はC#では手作業のままです。</td><td>8 URLとフォームボディ4件 × 2000イテレーション；スキーム、ホスト、ポート、パス、デコード済み鍵/値長を検証；チェックサム <code>136780000</code>。</td></tr>
</tbody>
  </table></div>
</section>`;
