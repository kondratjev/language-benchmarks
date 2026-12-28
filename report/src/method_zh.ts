import { LANGS } from "./data.ts";
// Static methodology section.
export const method_zh = `<section id="method">
  <h2>方法论与局限性</h2>
  <p class="lead">基准的搭建方式、确切测量内容，以及各语言实现之间的差异。简短的场景定义见图表和行标题说明。</p>

  <div class="method-grid">
<div class="method-card">
  <h3>基准与运行</h3>
  <ul>
    <li><b>最小的符合惯例的技术栈原则：</b>我们不会从零手写 TCP 协议栈或 PostgreSQL 驱动，但会避开臃肿的重量级框架和异乎寻常的 hack。如果某种语言有强大的标准库（Go 的 <code>net/http</code>、Java 的 <code>HttpServer</code>、Node 的 <code>node:http</code>），就使用标准库；如果标准库缺少某个基本原语（Rust 的 async、C++ 的 HTTP、DB/Redis 驱动），我们就选用该生态中最轻的标准工具。允许使用生态中标准的优化（<code>simdjson</code>、<code>sonic-rs</code>、<code>ring</code>、<code>goccy/go-json</code>）；不允许针对基准的特殊技巧。</li>
    <li>一台机器（M1 Pro），通过 OrbStack 使用 Docker；负载生成器和应用共享虚拟机的 CPU 与网络。</li>
    <li>限制：应用 2 vCPU / 512 MiB，PostgreSQL 17 —— 2 vCPU / 1 GiB，MinIO —— 1 vCPU / 256 MiB。</li>
    <li>Realworld：c=64，预热 1 s，测量 3 s，取 3 次运行的中位数；数字在各次运行之间会漂移——某些场景的漂移可达数十个百分点（见离散度表）。</li>
    <li>Micro：全部 ${LANGS.length} 种语言使用相同的输入和校验和；对各次运行取中位数（次数见 micro 离散度表）；每种负载在每个进程中只计时一次，因此包含 JIT/首次调用的成本（冷启动 CLI，而非稳态）；运行间的离散度见离散度表；Python —— 单线程，未使用绕过 GIL 的手段。</li>
  </ul>
</div>
<div class="method-card">
  <h3>工作进程与 HTTP</h3>
  <ul>
    <li>Go、Rust、Kotlin 使用两个 vCPU。</li>
    <li>Node、Bun JIT、Python —— 2 个工作进程，使用 <code>SO_REUSEPORT</code>。</li>
    <li>Bun AOT —— 编译后二进制文件的 2 个进程（<code>bun compile --trim --no-compile-function-source --obfuscate</code>，Bun 1.5.0）。</li>
    <li>C++ —— Drogon：2 个 I/O 循环 + 异步 <code>DbClient</code>/<code>RedisClient</code>/<code>HttpClient</code>；<code>pipeline20</code> 使用 libpq 的 pipeline（<code>PQenterPipelineMode</code>），一个 16 线程的线程池仅处理 KDF/上传。</li>
    <li>Deno —— 2 个进程（SO_REUSEPORT），Elixir —— 一个进程；PHP —— FrankenPHP 工作进程模式，8 个工作进程（20 个工作进程空闲 anon 达 421 MiB（上限 512 MiB）且在负载下崩溃；8 个工作进程 + 惰性 GraphQL 模式 + 32M 内存上限保持稳定）。</li>
    <li>Dart —— 共享端口上的 2 个 HTTP isolate（<code>shared:true</code>），AOT 二进制文件（<code>dart compile exe</code>）；gRPC 在主 isolate 中运行。</li>
    <li>Ruby —— Puma 集群，2 个工作进程（GVL：线程可重叠 I/O，原生 gem 可能释放它）。</li>
    <li>Swift —— 一个进程，SwiftNIO 事件循环（每核一个）。</li>
  </ul>
</div>
<div class="method-card">
  <h3>指标的计算方式</h3>
  <ul>
    <li>CPU：每 150 ms 通过 cgroup v2 轮询应用（<code>cpu.stat</code>、<code>RAM.stat</code>、<code>RAM.current</code>）。</li>
    <li>CPU ms/请求 = 忙碌核数 / RPS；利用率 = 核数 / 2 vCPU × 100（<code>--cpus=2</code> 限制）；节流 = <code>throttled_usec / elapsed</code>（上限 100%）。</li>
    <li>RAM：负载下的匿名内存峰值，以及负载结束后 2 s 时的剩余量；表格分别显示峰值和负载后的数值。</li>
    <li>在 micro 中，<code>CPU/wall</code> = hyperfine 的平均进程 CPU 时间 / 总经过时间（≈1 —— 单线程）。</li>
  </ul>
</div>
<div class="method-card">
  <h3>场景：哪些因素重要</h3>
  <ul>
    <li><code>upload</code>、<code>stream</code>、<code>parse</code> 是合成场景（固定测试数据）；<code>aggregate</code>（扇出）—— 向一个慢服务并行发出 3 次调用，每次 75 ms。</li>
    <li><code>db_join</code> —— <code>GET /top-links</code>：联接 <code>links</code> 和 <code>link_stats</code>，按点击量排序的 100 行（索引 \`link_stats(clicks DESC, link_id)\`）；<code>batch_write</code> —— <code>POST /batch-write</code>：用一条参数化多行 INSERT 向 <code>batch_items</code> 写入 20 行，含 40 个参数。</li>
    <li><code>media_read</code> —— <code>GET /media/read</code>，一个现成的 256 KB 对象，经 S3 客户端从 MinIO 读取；<code>large_json</code> —— <code>GET /large-json</code>，2000 个 JSON 对象（约 175 KB），会校验响应大小。</li>
    <li><code>cache_read</code> —— Redis 缓存旁路（TTL 100 ms）+ PostgreSQL 上的请求合并；<code>cache_mixed</code> —— 每第二个请求访问热门的 <code>code-0001</code>（命中），其余请求循环访问 20,000 个冷键（未命中），因此约一半的请求会命中 PostgreSQL；原始数据中的 <code>cache_db_queries</code> 是 <code>/cache/stats</code> 在该场景前后的差值。</li>
    <li><code>qr</code> —— 自研的 v2-M v19 算法（payload <code>https://example.com/bench</code>、mask 0、RS(28+16)）以及 1-bit PNG 396×396、zlib 级别 1（Go BestSpeed）—— 在全部 ${LANGS.length} 种语言中保持一致。</li>
    <li><code>password</code> —— bcrypt cost 10，哈希 + 验证；<code>argon2</code> —— Argon2id v19、m=16 MiB、t=2、p=1、8 个并发 KDF。</li>
    <li><code>mixed</code> —— 70% DB 读 / 15% 缓存 / 10% DB 写 / 5% QR；p50/p95/p99 仅涵盖该混合场景内部的 DB 读，劣化程度 = mixed 读取 p99 / 独立的 <code>db_read</code> p99。</li>
    <li><code>pipeline20</code> —— 20 条 SELECT，在一次 HTTP 调用中返回；<code>step-load</code> —— 从 1k→120k RPS 逐级加压，每步 2 s（512 个工作进程、客户端超时 250 ms、SLA 100 ms）：最大干净 RPS 是最后一个错误数为 0 且 p99 &lt; 50 ms 的步级；临界点是第一个错误率 &gt;1% 或响应 &gt;100 ms 的步级。</li>
  </ul>
</div>
  </div>

  <h3 id="method-concept">概念层面：执行模型与平台</h3>
  <p class="lead">相同的场景为何会产生不同的数字：各个平台执行代码、管理 RAM 以及扩展并发的方式各不相同。</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>平台与语言</th><th>执行模型</th><th>RAM 与停顿</th><th>对数字意味着什么</th></tr></thead>
<tbody>
  <tr><td><b>原生二进制文件</b><br>Go, Rust, C++</td><td>编译为机器码。Go —— OS 线程上的 goroutine；Rust —— Tokio（async/await + 线程池），运行于 epoll 之上；C++ —— Drogon（2 个 I/O 循环）+ 异步的 PG/Redis/HTTP 客户端，阻塞型的 KDF/上传放在一个小型的线程池中。</td><td>Rust 和 C++ —— 无 GC（所有权/手动 RAM 管理），Go —— 低停顿的并发 GC。</td><td>冷启动最短、空闲 RAM 低、CPU 效率高。语言之间的大部分差异来自 HTTP 层、驱动和内存分配。</td></tr>
  <tr><td><b>JS/TS 运行时</b><br>Node, Bun JIT, Bun AOT, Deno</td><td>每个工作进程一个事件循环线程：Node —— V8 + libuv，Deno —— Rust 中的 V8 + Hyper，Bun —— JavaScriptCore + 原生 HTTP/SQL/Redis/S3/Image/password。Bun AOT —— 带有相同运行时的预编译二进制文件（micro 中无 JIT）。</td><td>V8/JSC 的垃圾回收；JIT 预热并将代码保留在 RAM 中；峰值和保留 RAM 明显高于原生语言。</td><td>每种语言使用 2 个工作进程/进程；冷启动和 RAM 保留更高。Bun 凭借内置的原生 API（SQL、S3、QR 图片、password）以及更少的层级取胜。</td></tr>
  <tr><td><b>BEAM</b><br>Elixir</td><td>带有轻量进程和抢占式调度器的虚拟机；一个 OS 进程，多个调度器。bcrypt/Argon2 是运行在 8 个 dirty CPU 调度器上的 NIF。</td><td>每个进程有隔离的堆和各自的 GC；长时间运行的 NIF 不会被调度器抢占，并会占用 RAM。</td><td>在单个进程内部通过任务扩展，无需 OS 线程。冷启动和空闲 RAM 高于原生语言；Argon2/bcrypt 的 RAM 峰值是 NIF 与队列的代价。</td></tr>
  <tr><td><b>CLR / JVM</b><br>C#, Java</td><td>带分层 JIT 和 GC 的托管运行时。C# —— ASP.NET Core（Kestrel、async/await、线程池）；Java —— JDK <code>HttpServer</code> + 载体线程之上的虚拟线程。</td><td>JIT 在启动时预热，CLR/JVM 将元数据和代码保留在 RAM 中；GC 停顿和堆保留决定了峰值与负载后数值。</td><td>冷启动最高、空闲 RAM 明显；预热之后 —— 吞吐量高、CPU 利用均匀。虚拟线程简化了阻塞式驱动调用，但不会加快 CPU 密集型场景。</td></tr>
  <tr><td><b>解释器</b><br>Python, PHP</td><td>Python —— CPython 字节码 + asyncio，2 个进程、每进程一个线程（不绕过 GIL）；PHP —— FrankenPHP 工作进程模式：8 个常驻工作进程、OPcache + JIT，应用在请求之间保持存活。</td><td>Python —— GIL 以及到处都是包装对象；PHP —— 一个请求存活于常驻工作进程中、复用 RAM，JIT 仅用于热点路径。</td><td>Python 在 CPU 密集型工作（QR、JSON、Argon2）上比在 I/O 上损失更多；PHP 凭借常驻工作进程和 OPcache 缩小了 I/O 差距，但在 CPU 上仍是解释器。</td></tr>
</tbody>
  </table></div>

  <h3 id="method-stack">关键差异：技术栈与工作进程</h3>
  <p class="lead">输入和协议相同，但 HTTP 层、驱动和库均来自各自语言的生态。</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>语言</th><th>HTTP / 工作进程</th><th>PostgreSQL</th><th>Redis · S3 · multipart · JWT · crypto</th></tr></thead>
<tbody>
%%STACK_ROWS%%
  </tbody>
  </table></div>

  <h3 id="method-diff">实现不完全等价的地方</h3>
  <p class="lead">这些差异会影响比较——阅读数字时请留意。</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>领域</th><th>语言之间的差异</th><th>如何解读</th></tr></thead>
<tbody>
  <tr><td><code>upload</code></td><td>multipart 库缓冲请求体的方式不同（放在 RAM 中或写到磁盘上）。</td><td>上传较小（2×100 KB）；更大的文件会显示出更大的差距。</td></tr>
  <tr><td><code>media</code></td><td>S3 客户端不同：C++ 在 HTTP 客户端之上手动签名 SigV4，其余语言使用官方 SDK（aws-sdk-go-v2/Java/Kotlin/C#/JS/PHP、boto3、aws-sdk-s3 (Ruby)、Soto (Swift）、rust-s3 crate、aws_client（Dart）或内置的 Bun.S3Client；SDK 的重试/校验处理不同。</td><td><code>media</code> 受限于 MinIO 的 1 vCPU / 256 MiB；数字同时取决于 SDK 和基准搭建方式。</td></tr>
  <tr><td><code>auth</code></td><td>JWT 库不同：<code>golang-jwt</code>、<code>jsonwebtoken</code>、<code>libjwt</code>、<code>jose</code>、<code>Joken</code>、<code>PyJWT</code>、<code>firebase/php-jwt</code>、<code>Microsoft.IdentityModel</code>、Nimbus、dart_jsonwebtoken (Dart)、jwt (Ruby)、JWTKit (Swift)；单一流程：<code>GET /auth/token</code>（HS256 签名，<code>sub</code> + <code>exp</code> + 当前 <code>iat</code>）→ 带 <code>Bearer</code> 的 <code>GET /auth</code>（验证），两者都必须返回 200。</td><td>RPS 按流程计数（每个流程 2 次 HTTP 调用）；不再单独测量签名/验证耗时。</td></tr>
  <tr><td><code>db_join</code></td><td>查询和排序相同；驱动解码 100 行及整数类型（int8/int4）的方式不同。</td><td>比较的是行解码和响应序列化，而不是 SQL。</td></tr>
  <tr><td><code>batch_write</code></td><td>全部 ${LANGS.length} 种语言都发送一条参数化多行 <code>INSERT INTO batch_items(n, payload) VALUES (…), …</code>，包含 20 个元组（40 个参数），且无显式事务：Go/Rust/Kotlin/C++/Node/Bun/Deno/Elixir/Python —— <code>$1..$40</code>，PHP —— <code>?</code>（PDO），C# —— <code>@p1..@p40</code>，Java —— <code>?</code>；<code>n</code> 和 <code>payload</code> 的值一致。</td><td>一条 SQL 语句、一次原子插入；比较的是驱动、语句准备以及 40 个参数的绑定。</td></tr>
  <tr><td><code>media_read</code></td><td>全部 ${LANGS.length} 种语言都缓冲 256 KB 对象（Go —— <code>io.ReadAll</code>，Bun/Node —— <code>arrayBuffer()</code>，Rust/Python/PHP/Java/C#/C++/Elixir/Deno/Kotlin —— 字节数组）；S3 SDK 以及缓冲成本不同。</td><td>会校验响应大小（262144 字节）；比较方式是同等缓冲的。</td></tr>
  <tr><td><code>large_json</code></td><td>每种语言都使用其标准 JSON 序列化器：键的顺序和空白不同，响应约为 175 KB。</td><td>会校验状态和最小大小（120,000 字节）；比较的是序列化器和分配成本。</td></tr>
  <tr><td><code>parse</code></td><td>生态中的 JSON 解析器：Go 的 <code>goccy/go-json</code>、C++ 的 <code>simdjson</code>、Rust 的 <code>sonic-rs</code>（SIMD）、Node/Bun/Deno 的 <code>JSON.parse</code>、Elixir 内置的 <code>JSON</code>、Python 的 <code>json</code>、PHP 的 <code>json_decode</code>、Kotlin 的 <code>kotlinx.serialization</code>、C# 的 <code>System.Text.Json</code>、Java 的 Jackson <code>readTree</code>。</td><td>同一份包含 2000 个对象的 JSON，校验和 <code>999000</code>；比较的是解析器和内存分配。</td></tr>
  <tr><td><code>pipeline20</code></td><td>Go（<code>pgx.Batch</code>）、C#（<code>NpgsqlBatch</code>）、C++（<code>PQenterPipelineMode</code> + 预备语句）、Kotlin（在 HikariCP 之上的协程扇出）和 Rust（<code>try_join_all</code>）在单个连接上进行 pipeline 查询；Node/Bun/Deno —— 预留连接 + <code>Promise.all</code>；Java —— 在 HikariCP 之上的并行虚拟线程（pgjdbc 没有供 SELECT 批处理使用的公开 pipeline API）；Elixir/Python/PHP —— 顺序执行或使用连接池；Dart —— 顺序执行：package:postgres 不支持协议级 pipelining。</td><td>差距来自驱动和批处理；未做对齐——该场景展示的是各技术栈能做到何种程度的 pipeline。</td></tr>
  <tr><td><code>sse</code></td><td>并发流的容量因执行模型而异：PHP 在 8002 端口的专用旁路进程中提供 SSE（8 个标准的 FrankenPHP 工作进程无法承载长连接流），Java 在 8003 端口的专用 Netty 服务器上提供（JDK HttpServer 在 5000 路流时会崩溃），C++ 在专用 8001 端口提供（Drogon 1.9 没有连接劫持 API）。</td><td>把建立连接时的错误当作技术栈容量数据，而不是噪声；TTFB 包含在 5000 路并发连接下的 accept 队列等待。</td></tr>
  <tr><td><code>ws</code></td><td>并发连接容量因执行模型而异：Kotlin —— 每连接一个协程（Ktor WebSocket），但在 5000 路并发建立时握手会错过看门狗（2000 路可以工作），PHP —— 手写的 RFC6455 旁路进程，位于端口 8001（SO_REUSEPORT ×8，每个 select 循环约 1000 个连接），Java —— 专用端口 8002（Java-WebSocket 库；gRPC 占用 8001），C++ —— 原生的 Drogon WebSocket 支持，但反复的 5000 连接突发会使建立速率下降。</td><td>建立错误和性能下降是技术栈容量数据；每个套件协议对三次运行取中位数。</td></tr>
  <tr><td><code>ws_broadcast</code></td><td>Dart —— 两个 HTTP isolate 共享端口（shared:true），通过 Redis pub/sub 同步广播：每个 isolate 有自己的连接注册表，与多进程 Node/Bun/Deno/Python 栈一样需要桥接。PHP 没有桥接：广播只发生在一个 side-process 内部，其他连接收不到消息（诚实的零）。</td><td>延迟包含 Redis 跳转；没有桥接时，多进程栈的每个 worker 只能看到自己的连接。</td></tr>
  <tr><td><code>grpc</code></td><td>8001 端口上的 gRPC 服务器流式传输（C++ 在 8002：8001 被其 SSE 服务器占用；Java WebSocket 移至 8002）；Kotlin 在与 Java 相同的生成存根之上实现 gRPC（基于协程的服务实现）；PHP 没有 gRPC——这种模型下的 ext-grpc 会在第一路无尽的流上阻塞其轮询循环并永久楔住（已实证验证；宁可不启动服务器，也不伪造该场景）；C++ 使用回调式 reactor（同步处理程序会把并发流限制在轮询器上限）。负载生成器用 LINGER=0 关闭 gRPC 连接（流取消后发 RST）：否则反复的 5000 连接突发会耗尽客户端 netns 的 TIME_WAIT 端口，并在 Netty/Kestrel 技术栈（Java/Kotlin/C#）上产生假零值。Python —— grpc.aio（流以协程形式实现；带线程池的同步 grpcio 无法处理 5000 路流）。</td><td>PHP 的建立零值意味着没有可行的服务器技术栈，而不是噪声；TTFB 包含负载生成器中每路流的客户端连接建立（5000 个 ClientConn）。</td></tr>
  <tr><td><code>argon2</code> / <code>password</code></td><td>KDF 既有内置的也有第三方的：<code>Bun.password</code>、npm 的 <code>argon2</code>（Node）、<code>argon2-cffi</code>、<code>password_hash</code>、<code>alexedwards/argon2id</code>、<code>argon2_elixir</code>、<code>hash-wasm</code>、<code>BouncyCastle</code>（Java）、Spring Crypto Argon2 + <code>jBCrypt</code>（Kotlin）、<code>libargon2</code> P/Invoke + <code>BCrypt.Net</code>（C#）、<code>libargon2</code> + libxcrypt bcrypt（C++）。Dart —— 纯 Dart 的 <code>argon2</code> + <code>bcrypt</code>，运行于 KDF isolate 池中。Ruby —— 原生 bcrypt/argon2 gem；Swift —— libargon2 FFI + libxcrypt bcrypt。Bun 使用 32 字节的盐，且没有并行选项（会校验 <code>p=1</code> 的 PHC 前缀）；Elixir 设置 <code>m_cost=14</code>（= 16384 KiB）。</td><td>参数一致：bcrypt cost 10；Argon2id v19 16 MiB、t=2、p=1、8 个并发 KDF。</td></tr>
  <tr><td><code>qr</code></td><td>全部 ${LANGS.length} 种语言都使用自研的 QR v2-M v19（mask 0、RS(28+16)）和 1-bit PNG 396×396、zlib 级别 1。</td><td>算法和像素完全一致（1:1）；比较的是实现。</td></tr>
  <tr><td>micro JSON</td><td>每种语言都使用 DOM 解析和动态结构，不使用流式 API；C++ —— RapidJSON，Java —— Jackson，JS —— JSON.parse/stringify。</td><td>在 DOM 模式下比较解析器和 JSON 构建。</td></tr>
  <tr><td>micro NDJSON</td><td>逐行流式解析；Java —— Jackson，C++ —— RapidJSON。</td><td>同一个 850k 行的文件和共享的校验和。</td></tr>
  <tr><td>micro MessagePack</td><td>真实的生态库，API 和缓冲策略各不相同。</td><td>比较的是现成的库。</td></tr>
  <tr><td>micro regex</td><td>不同的引擎：Go —— 无回溯的 RE2，其余语言 —— 各自的语言库。</td><td>简单的模式（16 个邮箱正则）展示了引擎与 FFI 的成本。</td></tr>
  <tr><td>micro Ed25519 / spawn</td><td>不同的签名库和轻量任务模型：goroutine、BEAM 进程、线程池、异步运行时。</td><td>反映了语言生态及其原语成本。</td></tr>
  <tr><td>micro FNV</td><td>PHP 没有标准的 FNV-1a——实现为手动编写。</td><td>校验和在全部 ${LANGS.length} 种语言中一致；算法相同。</td></tr>
  <tr><td>micro base64</td><td>标准编解码器或生态 crate：Rust 使用 <code>base64</code> crate（不在 std 中）。</td><td>64 KiB × 200 轮编码+解码，校验和在全部 ${LANGS.length} 种语言中一致。</td></tr>
  <tr><td>micro html</td><td>UTF-8 由标准验证器校验（Go 的 <code>utf8.Valid</code>、Rust 的 <code>str::from_utf8</code>、C# 的 <code>Utf8.IsValid</code>、Java 的 <code>CharsetDecoder</code>、Python 的 <code>decode</code>、Elixir 的 <code>String.valid?</code>、PHP 的 <code>preg_match('//u')</code>、JS 的 <code>TextDecoder</code>）；转义使用字节循环或 <code>strtr</code>/<code>replace</code>。</td><td>64 KiB × 1000 轮；比较验证器和转义的速度。</td></tr>
  <tr><td>micro hmac</td><td>来自标准库/crypto 的 HMAC-SHA256（Go 的 <code>crypto/hmac</code>、C++ 的 OpenSSL、JS 的 <code>node:crypto</code>、Python 的 <code>hmac</code>、PHP 的 <code>hash_hmac</code>、Java 的 <code>Mac</code>、C# 的 <code>HMACSHA256</code>、Elixir 的 <code>:crypto</code>、Kotlin (JVM) 的 <code>Mac</code>）；Rust 使用 <code>hmac</code> 和 <code>sha2</code> crate。</td><td>20,000 × 4 KiB；差异在于调用和分配成本。</td></tr>
  <tr><td>micro sha256</td><td>不同的加密后端：Rust 的 <code>sha2</code>（带 <code>asm</code> 特性）、Go 的 <code>crypto/sha256</code>、C++ 的 OpenSSL、JS 的 <code>node:crypto</code>（OpenSSL/BoringSSL）、Python 的 <code>hashlib</code>、PHP 的 <code>hash</code>、C# 的 <code>SHA256</code>、Java 的 <code>MessageDigest</code>、Elixir 的 <code>:crypto</code>、Kotlin (JVM) 的 <code>MessageDigest</code>。</td><td>64 MiB，校验和相同；比较的是各语言的自带实现，而不是同一后端；PHP 因解释执行路径而更慢。</td></tr>
  <tr><td>micro matmul</td><td>朴素的 120×120 float64 乘法、3 次迭代、相同的 i-j-k 顺序；不使用 BLAS。</td><td>比较自动向量化和 JIT；校验和四舍五入到 1e-3。</td></tr>
  <tr><td>micro brotli</td><td>Brotli q4、lgwin 22，通用设置：Go 的 <code>andybalholm/brotli</code>（纯 Go）、Rust 的 <code>brotli</code> crate、Kotlin (JVM) 的 <code>brotli4j</code>、Node/Deno 的 <code>node:zlib</code>、Bun —— 其自带的 Rust 编码器、Elixir 的 <code>:brotli</code>（C 的 NIF）、Python 的 <code>brotli</code> 包（C）、PHP 的 <code>brotli</code> 扩展（C）、Java 的 <code>brotli4j</code>（原生 libbrotli）、C# —— 带 <code>CompressionLevel.Optimal</code> 的 <code>BrotliStream</code>（无显式 q4；其大小在此输入上与 q4 移植版一致）。</td><td>200× 64 KiB（与 gzip 相同的重复文本）压缩+解压；校验和是解压输出的 FNV-1a <code>1002184871:13107200</code>（内容，而不仅仅是长度）；每种语言的压缩大小都写入 <code>size</code> 字段（brotli：除 Bun/Bun AOT 外每个堆栈均为 60 B（Bun/Bun AOT 为 80 B））。Go 是唯一的纯 Go、无 CGO 移植版：它的耗时反映的是纯 Go 路径，而不是基准错误。</td></tr>
  <tr><td>micro gzip</td><td>只要 API 允许，就显式使用级别 6：Go 的 <code>gzip.NewWriterLevel(…,6)</code>、Rust 的 <code>Compression::new(6)</code>、Node/Bun/Deno 的 <code>gzipSync({ level: 6 })</code>、Python/PHP 的 <code>compresslevel=6</code>、Elixir 的 <code>deflateInit(…,6,…,31,…)</code>、Java 的 <code>Gzip6OutputStream</code>（<code>def.setLevel(6)</code>）；C# 仅提供 <code>CompressionLevel.Optimal</code>（API 中没有数字级别）。</td><td>200× 64 KiB 压缩+解压；大小 278–483 B（Bun/Bun AOT 278、Rust 281、其余大多数堆栈 282、Go 287、Deno/C# 483），校验和是解压输出的 FNV-1a <code>1002184871:13107200</code>；这里比较的是默认 gzip，而不是同一级别。</td></tr>
  <tr><td><code>cache_read</code> / <code>cache_mixed</code></td><td>singleflight 不同：Go/Rust/Kotlin/Elixir/C#/Java/Swift —— 一个进程；Node/Bun/Python/Deno/Dart/Ruby —— 各有 2 个工作进程/进程/isolate，各自有自己的在途集合；PHP —— 8 个工作进程，用分布式的 Redis 锁（<code>SET NX PX 2000</code> + 轮询）代替进程内合并。</td><td>对于固定键，这会影响 TTL 过期时的 DB 查询和尾延迟；<code>cache_mixed</code> 大多绕过了 singleflight，但 PHP 在每次未命中时都要付出锁的代价；未做对齐——这是工作进程模型决定的。</td></tr>
  <tr><td><code>cache_db_queries</code></td><td>它是整个场景前后 <code>/cache/stats</code> 的差值：1 s 预热 + 3 次各 3 s 的测量运行，而表格中的 <code>requests</code> 仅是测量运行的总和。</td><td>db_queries 包含预热（大约为 requests 的 ×1.33，按每 3 s 计）；在 <code>cache_mixed</code> 中约一半的请求会到达 PostgreSQL，在 <code>cache_read</code> 中每个 TTL 过期只有少数请求会到达。</td></tr>
  <tr><td><code>HTTP / workers</code></td><td>Go/Rust/Kotlin —— 单个进程使用两个 vCPU；Node/Bun JIT/Python/Deno —— 2 个工作进程/进程；Dart —— 共享端口上的 2 个 HTTP isolate；Ruby —— 2 个 Puma 工作进程；Swift —— 1 个进程（NIO 循环）；Elixir —— 一个进程；PHP —— 8 个 FrankenPHP 工作进程；C#/Java —— 线程池 / 虚拟线程。</td><td>未做对齐：这是技术栈架构；它对吞吐量和尾延迟的影响大于局部代码优化。</td></tr>
  <tr><td>Deno processes</td><td>在 shell 监督进程之下运行的 2 个 <code>Deno.serve</code> 进程（reusePort、<code>--unstable-net</code>），该监督进程会把它们重新拉起：在 hash-wasm KDF 突发期间被 OOM 杀死的进程会重新加入进程池，而不是悄无声息地把应用减半。</td><td>没有监督进程时，sweep 以及 argon2 之后的一切都会退化为单核；重新拉起是基准基础设施，而不是语言属性。</td></tr>
  <tr><td>micro crypto (Dart)</td><td>Dart —— 纯 Dart AOT，无原生绑定：sha256/hmac 使用 package:crypto，aesgcm/ed25519 使用 package:cryptography（软件 AES/GHASH 与曲线运算），与其他语言的原生 OpenSSL/ring/BoringSSL 模块不同（最接近的类比是 JVM/C# 上托管的 BouncyCastle，但没有 JIT intrinsics，与原生的差距是几十到几百倍）。</td><td>Dart 的加密数字是服务器 Dart 无 FFI 的代价；不为追求对等而接入 libsodium。</td></tr>
  <tr><td>micro aesgcm</td><td>通过标准 crypto/FFI 实现 AES-256-GCM：Go 的 <code>crypto/aes</code> + <code>crypto/cipher</code>、C++ 的 OpenSSL EVP、Rust 的 <code>ring</code>、Kotlin (JVM) 的 <code>Cipher</code>（SunJCE）、JS 的 <code>node:crypto</code>（OpenSSL/BoringSSL）、Elixir 的 <code>:crypto</code>、Python 的 <code>cryptography</code>、PHP 的 <code>openssl_encrypt</code>、C# 的 <code>AesGcm</code>、Java 的 <code>Cipher</code>（SunJCE）；每条消息都使用唯一的 nonce（前 8 字节固定，后 4 字节为计数器）。</td><td>20,000 × 4 KiB 带 AAD 的加密+解密；Go、OpenSSL（Python/PHP/Elixir/Node）、.NET、JVM、Bun 和 Rust（<code>ring</code>）使用硬件 AES；校验和是最后一条消息的 tag，在全部 ${LANGS.length} 种语言中一致。</td></tr>
  <tr><td>micro url</td><td>标准的 URL 和 form-urlencoded 解析器：Go 的 <code>net/url</code>、C++ 的自研解析器、Rust 的 <code>url</code>、JS 的 <code>URL</code>/<code>URLSearchParams</code>、Elixir 的 <code>URI</code>、Python 的 <code>urllib.parse</code>、PHP 的 <code>parse_url</code> + <code>parse_str</code>、Java 的 <code>URI</code> + <code>URLDecoder</code>、C# 的 <code>Uri</code> + <code>WebUtility.UrlDecode</code>（BCL）、Kotlin (JVM) 的 <code>URI</code> + <code>URLDecoder</code>；C# 中拆分键值对和把 <code>+</code> → 空格仍需手动完成。</td><td>8 个 URL 和 4 个表单体 × 2000 次迭代；会校验 scheme、host、port、path 以及解码后的键/值长度；校验和 <code>136780000</code>。</td></tr>
</tbody>
  </table></div>
</section>`;
