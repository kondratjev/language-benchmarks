import { LANGS } from "./data.ts";
// Static methodology section.
export const method_ko = `<section id="method">
  <h2>방법론과 한계</h2>
  <p class="lead">벤치가 어떻게 구성되고 정확히 무엇을 측정하며 언어 구현체가 어떻게 다른지. 짧은 시나리오 정의는 차트와 행 캡션에 있습니다.</p>

  <div class="method-grid">
<div class="method-card">
  <h3>벤치와 실행</h3>
  <ul>
    <li><b>최소 관용 스택 원칙:</b> TCP 스택이나 PostgreSQL 드라이버를 처음부터 손으로 작성하지 않지만, 무거운 메가 프레임워크와 이국적인 해킹은 피합니다. 언어에 강력한 stdlib가 있는 경우 (Go <code>net/http</code>, Java <code>HttpServer</code>, Node <code>node:http</code>) 이를 사용하고, stdlib에 기본 요소가 없는 경우 (Rust async, C++ HTTP, DB/Redis 드라이버) 생태계의 가장 가벼운 표준 도구를 사용합니다. 생태계 표준 최적화는 허용됩니다 (<code>simdjson</code>, <code>sonic-rs</code>, <code>ring</code>, <code>goccy/go-json</code>); 벤치마크 전용 트릭은 허용되지 않습니다.</li>
    <li>기계 한 대 (M1 Pro), OrbStack을 통한 Docker; loadgen과 애플리케이션이 VM CPU와 네트워크를 공유합니다.</li>
    <li>제한: 앱 2 vCPU / 512 MiB, PostgreSQL 17 — 2 vCPU / 1 GiB, MinIO — 1 vCPU / 256 MiB.</li>
    <li>Realworld: c=64, 워밍업 1 s, 측정 3 s, 실행 3회의 중앙값; 수치는 실행마다 달라집니다 — 일부 시나리오에서는 수십 퍼센트까지 (분산 표 참조).</li>
    <li>Micro: 전체 ${LANGS.length}개 언어에서 동일한 입력과 체크섬; 실행 중앙값 (횟수는 micro 분산 표); 각 워크로드가 프로세스당 한 번만 측정되므로 JIT/첫 호출 비용이 포함됩니다 (콜드 CLI, 정상 상태 아님); 실행 간 분산은 분산 표에 있습니다; Python — GIL 우회 없는 단일 스레드.</li>
  </ul>
</div>
<div class="method-card">
  <h3>워커와 HTTP</h3>
  <ul>
    <li>Go, Rust, Kotlin은 두 vCPU를 모두 사용합니다.</li>
    <li>Node, Bun JIT, Python — <code>SO_REUSEPORT</code>를 사용하는 워커 2개.</li>
    <li>Bun AOT — 컴파일된 바이너리의 프로세스 2개 (<code>bun compile --trim --no-compile-function-source --obfuscate</code>, Bun 1.5.0).</li>
    <li>C++ — Drogon: I/O 루프 2개 + 비동기 <code>DbClient</code>/<code>RedisClient</code>/<code>HttpClient</code>; <code>pipeline20</code>은 libpq pipeline (<code>PQenterPipelineMode</code>)을 사용하고, 16스레드 풀이 KDF/업로드만 처리합니다.</li>
    <li>Deno — 프로세스 2개 (SO_REUSEPORT), Elixir — 프로세스 하나; PHP — FrankenPHP 워커 모드, 워커 8개 (워커 20개는 아이들 시 421 MiB anon(제한 512 MiB)을 유지하며 부하 시 붕괴했습니다; 워커 8개 + 지연 GraphQL 스키마 + 메모리 제한 32M은 안정적입니다).</li>
    <li>Dart — 공유 포트(<code>shared:true</code>)의 HTTP isolate 2개, AOT 바이너리(<code>dart compile exe</code>); gRPC는 메인 isolate에서 실행됩니다.</li>
    <li>Ruby — Puma 클러스터, 워커 2개 (GVL: 스레드가 I/O를 겹치고, 네이티브 gem이 이를 해제할 수 있습니다).</li>
    <li>Swift — 프로세스 하나, SwiftNIO 이벤트 루프(코어당 하나).</li>
  </ul>
</div>
<div class="method-card">
  <h3>지표 계산 방법</h3>
  <ul>
    <li>CPU: 앱을 150 ms마다 cgroup v2를 통해 폴링합니다 (<code>cpu.stat</code>, <code>RAM.stat</code>, <code>RAM.current</code>).</li>
    <li>CPU ms/요청 = 사용 코어 / RPS; 활용률 = 코어 / 2 vCPU × 100 (<code>--cpus=2</code> 제한); 스로틀링 = <code>throttled_usec / elapsed</code> (상한 100%).</li>
    <li>RAM: 부하 하 최대 익명 메모리와 2 s 후 남는 양; 표는 최대값과 부하 후를 별도로 표시합니다.</li>
    <li>Micro에서 <code>CPU/wall</code> = hyperfine 평균 프로세스 CPU 시간 / 전체 경과 시간 (≈1 — 스레드 하나).</li>
  </ul>
</div>
<div class="method-card">
  <h3>시나리오: 중요한 사항</h3>
  <ul>
    <li><code>upload</code>, <code>stream</code>, <code>parse</code>는 합성 시나리오입니다 (고정 픽스처); <code>aggregate</code> (팬아웃) — 병렬 호출 3개, 각 75 ms인 느린 서비스로.</li>
    <li><code>db_join</code> — <code>GET /top-links</code>: <code>links</code>와 <code>link_stats</code>의 JOIN, 클릭 수로 정렬한 100행 (인덱스 \`link_stats(clicks DESC, link_id)\`); <code>batch_write</code> — <code>POST /batch-write</code>: 파라미터화된 다중 행 INSERT 하나로 <code>batch_items</code>에 20행, 파라미터 40개.</li>
    <li><code>media_read</code> — <code>GET /media/read</code>, MinIO에서 준비된 256 KB 객체를 S3 클라이언트로; <code>large_json</code> — <code>GET /large-json</code>, JSON 객체 2000개 (~175 KB), 응답 크기를 확인합니다.</li>
    <li><code>cache_read</code> — PostgreSQL 위 Redis cache-aside (TTL 100 ms) + 요청 병합; <code>cache_mixed</code> — 두 번째 요청마다 핫 <code>code-0001</code>로 가고 (히트), 나머지는 콜드 키 20,000개를 순환합니다 (미스). 따라서 요청의 약 절반이 PostgreSQL에 닿습니다; raw의 <code>cache_db_queries</code>는 <code>/cache/stats</code>의 시나리오별 델타입니다.</li>
    <li><code>qr</code> — 자체 v2-M v19 알고리즘 (페이로드 <code>https://example.com/bench</code>, mask 0, RS(28+16))과 1비트 PNG 396×396, zlib level 1 (Go BestSpeed) — 전체 ${LANGS.length}개에서 동일합니다.</li>
    <li><code>password</code> — bcrypt cost 10, 해시 + 검증; <code>argon2</code> — Argon2id v19, m=16 MiB, t=2, p=1, 동시 KDF 8개.</li>
    <li><code>mixed</code> — DB 읽기 70% / 캐시 15% / DB 쓰기 10% / QR 5%; p50/p95/p99는 혼합 내 DB 읽기만 다루며, 저하 = mixed 읽기 p99 / 격리된 <code>db_read</code> p99입니다.</li>
    <li><code>pipeline20</code> — 하나의 HTTP 호출에 SELECT 20개; <code>step-load</code> — 1k→120k RPS 단계를 각 2 s씩 (워커 512개, 클라이언트 타임아웃 250 ms, SLA 100 ms): 최대 클린 RPS는 오류 0개이고 p99 &lt; 50 ms인 마지막 단계이며, 중단점은 >1% 오류 또는 응답 >100 ms가 처음 나타나는 단계입니다.</li>
  </ul>
</div>
  </div>

  <h3 id="method-concept">개념적으로: 실행 모델과 플랫폼</h3>
  <p class="lead">동일한 시나리오는 왜 다른 수치를 만들까요: 플랫폼마다 코드를 실행하고, RAM을 관리하고, 동시성을 확장하는 방식이 다릅니다.</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>플랫폼과 언어</th><th>실행 모델</th><th>RAM과 일시 중단</th><th>수치에 대한 의미</th></tr></thead>
<tbody>
  <tr><td><b>네이티브 바이너리</b><br>Go, Rust, C++</td><td>기계 코드로 컴파일됩니다. Go — OS 스레드 위 고루틴; Rust — epoll 위 Tokio (async/await + 스레드 풀); C++ — Drogon (I/O 루프 2개) + 비동기 PG/Redis/HTTP 클라이언트, 작은 풀에서 차단형 KDF/업로드.</td><td>Rust와 C++ — GC 없음 (소유권/수동 RAM 관리), Go — 낮은 일시 중단을 갖는 동시 GC.</td><td>최소 콜드 스타트, 낮은 유휴 RAM, 높은 CPU 효율. 언어 간 분산의 대부분은 HTTP 계층, 드라이버, 할당에서 옵니다.</td></tr>
  <tr><td><b>JS/TS 런타임</b><br>Node, Bun JIT, Bun AOT, Deno</td><td>워커당 하나의 이벤트 루프 스레드: Node — V8 + libuv, Deno — Rust의 V8 + Hyper, Bun — JavaScriptCore + 네이티브 HTTP/SQL/Redis/S3/Image/password. Bun AOT — 동일한 런타임을 갖춘 사전 빌드 바이너리 (micro에서 JIT 없음).</td><td>V8/JSC 가비지 컬렉션; JIT는 워밍업되고 코드를 RAM에 유지합니다; 최대 RAM과 유지되는 RAM이 네이티브 언어보다 현저히 높습니다.</td><td>언어당 워커/프로세스 2개; 더 높은 콜드 스타트와 RAM 유지. Bun은 내장 네이티브 API (SQL, S3, QR 이미지, password)와 적은 계층으로 승리합니다.</td></tr>
  <tr><td><b>BEAM</b><br>Elixir</td><td>경량 프로세스와 선점형 스케줄러를 갖춘 VM; OS 프로세스 하나, 스케줄러 다수. bcrypt/Argon2 NIF는 dirty CPU 스케줄러 8개에서 실행됩니다.</td><td>각 프로세스는 격리된 힙과 자체 GC를 가집니다; 긴 NIF는 스케줄러에 의해 선점되지 않고 RAM을 유지합니다.</td><td>OS 스레드 없이 한 프로세스 내 태스크로 확장됩니다. 콜드 스타트와 유휴 RAM이 네이티브보다 높으며, Argon2/bcrypt RAM 최대값은 NIF와 큐의 비용입니다.</td></tr>
  <tr><td><b>CLR / JVM</b><br>C#, Java</td><td>계층형 JIT와 GC를 갖춘 관리형 런타임. C# — ASP.NET Core (Kestrel, async/await, 스레드 풀); Java — 캐리어 스레드 위 JDK <code>HttpServer</code> + 가상 스레드.</td><td>JIT는 시작 시 워밍업되고, CLR/JVM은 메타데이터와 코드를 RAM에 유지합니다; GC 일시 중단과 힙 유지가 최대/post를 결정합니다.</td><td>가장 높은 콜드 스타트와 눈에 띄는 유휴 RAM; 워밍업 후에는 높은 처리량과 균일한 CPU를 보입니다. 가상 스레드는 차단형 드라이버 호출을 단순화하지만 CPU 바운드 시나리오는 가속하지 않습니다.</td></tr>
  <tr><td><b>인터프리터</b><br>Python, PHP</td><td>Python — CPython 바이트코드 + asyncio, 각 스레드 하나인 프로세스 2개 (GIL 우회 없음); PHP — FrankenPHP 워커 모드: 영속 워커 8개, OPcache + JIT, 앱이 요청 사이에 살아 있습니다.</td><td>Python — 모든 것의 GIL과 래퍼 객체; PHP — 요청이 영속 워커 안에서 살고, RAM을 재사용하며, JIT는 핫 경로에만 사용됩니다.</td><td>Python은 I/O보다 CPU 바운드 작업 (QR, JSON, Argon2)에서 더 많이 잃습니다; 영속 워커와 OPcache를 갖춘 PHP는 I/O 격차를 좁히지만 CPU에서는 여전히 인터프리터입니다.</td></tr>
</tbody>
  </table></div>

  <h3 id="method-stack">핵심 차이: 스택과 워커</h3>
  <p class="lead">입력과 프로토콜은 동일하지만, HTTP 계층, 드라이버, 라이브러리는 각 언어 생태계에서 옵니다.</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>언어</th><th>HTTP / 워커</th><th>PostgreSQL</th><th>Redis · S3 · multipart · JWT · crypto</th></tr></thead>
<tbody>
%%STACK_ROWS%%
  </tbody>
  </table></div>

  <h3 id="method-diff">구현체가 동등하지 않은 지점</h3>
  <p class="lead">이러한 차이가 비교에 영향을 미칩니다 — 수치를 읽을 때 유의하세요.</p>
  <div class="table-wrap"><table class="text-table">
<thead><tr><th>영역</th><th>언어 간 차이</th><th>읽는 방법</th></tr></thead>
<tbody>
  <tr><td><code>upload</code></td><td>multipart 라이브러리마다 본문을 다르게 버퍼링합니다 (RAM에 또는 디스크에).</td><td>업로드는 작습니다 (2×100 KB); 더 큰 파일에서는 격차가 커질 것입니다.</td></tr>
  <tr><td><code>media</code></td><td>S3 클라이언트가 다릅니다: C++는 HTTP 클라이언트 위에서 SigV4를 수동으로 서명하고, 나머지는 공식 SDK (aws-sdk-go-v2/Java/Kotlin/C#/JS/PHP, boto3, aws-sdk-s3 (Ruby), Soto (Swift)), rust-s3 crate, aws_client(Dart) 또는 내장 Bun.S3Client를 사용합니다; SDK 재시도/체크섬 처리 방식이 다릅니다.</td><td><code>media</code>는 MinIO 1 vCPU / 256 MiB에 묶여 있습니다; 수치는 SDK와 벤치 구성 모두에 의존합니다.</td></tr>
  <tr><td><code>auth</code></td><td>JWT 라이브러리가 다릅니다: <code>golang-jwt</code>, <code>jsonwebtoken</code>, <code>libjwt</code>, <code>jose</code>, <code>Joken</code>, <code>PyJWT</code>, <code>firebase/php-jwt</code>, <code>Microsoft.IdentityModel</code>, Nimbus, dart_jsonwebtoken (Dart), jwt (Ruby), JWTKit (Swift); 단일 흐름: <code>GET /auth/token</code> (HS256 서명, <code>sub</code> + <code>exp</code> + 현재 <code>iat</code>) → <code>Bearer</code>를 사용하는 <code>GET /auth</code> (검증), 둘 모두 200을 반환해야 합니다.</td><td>RPS는 플로우 단위로 셉니다 (플로우당 HTTP 호출 2회); 별도 서명/검증 타이밍은 더 이상 측정하지 않습니다.</td></tr>
  <tr><td><code>db_join</code></td><td>쿼리와 정렬은 동일하며, 드라이버가 100행과 정수 타입 (int8/int4)을 다르게 디코드합니다.</td><td>SQL이 아니라 행 디코딩과 응답 직렬화를 비교합니다.</td></tr>
  <tr><td><code>batch_write</code></td><td>전체 ${LANGS.length}개가 명시적 트랜잭션 없이 20개 튜플 (파라미터 40개)에 대해 하나의 파라미터화된 다중 행 <code>INSERT INTO batch_items(n, payload) VALUES (…), …</code>을 보냅니다: Go/Rust/Kotlin/C++/Node/Bun/Deno/Elixir/Python — <code>$1..$40</code>, PHP — <code>?</code> (PDO), C# — <code>@p1..@p40</code>, Java — <code>?</code>; <code>n</code>과 <code>payload</code> 값은 일치합니다.</td><td>하나의 SQL 문과 하나의 원자적 삽입; 드라이버, 문 준비, 파라미터 40개 바인딩을 비교합니다.</td></tr>
  <tr><td><code>media_read</code></td><td>전체 ${LANGS.length}개가 256 KB 객체를 버퍼링합니다 (Go — <code>io.ReadAll</code>, Bun/Node — <code>arrayBuffer()</code>, Rust/Python/PHP/Java/C#/C++/Elixir/Deno/Kotlin — 바이트 배열); S3 SDK와 버퍼링 비용이 다릅니다.</td><td>응답 크기를 확인합니다 (262144 bytes); 비교는 동일한 방식으로 버퍼링됩니다.</td></tr>
  <tr><td><code>large_json</code></td><td>각 언어는 표준 JSON 직렬화기를 사용합니다: 키 순서와 공백이 다르고, 응답은 약 175 KB입니다.</td><td>상태와 최소 크기를 확인합니다 (120,000 bytes); 직렬화기와 할당 비용을 비교합니다.</td></tr>
  <tr><td><code>parse</code></td><td>생태계 JSON 파서: Go <code>goccy/go-json</code>, C++ <code>simdjson</code>, Rust <code>sonic-rs</code> (SIMD), Node/Bun/Deno <code>JSON.parse</code>, Elixir 내장 <code>JSON</code>, Python <code>json</code>, PHP <code>json_decode</code>, Kotlin <code>kotlinx.serialization</code>, C# <code>System.Text.Json</code>, Java Jackson <code>readTree</code>.</td><td>객체 2000개인 동일한 JSON, 체크섬 <code>999000</code>; 파서와 할당을 비교합니다.</td></tr>
  <tr><td><code>pipeline20</code></td><td>Go (<code>pgx.Batch</code>), C# (<code>NpgsqlBatch</code>), C++ (<code>PQenterPipelineMode</code> + 준비된 문), Kotlin (HikariCP 위 코루틴 팬아웃), Rust (<code>try_join_all</code>)는 하나의 연결에서 쿼리를 파이프라인합니다; Node/Bun/Deno — reserve + <code>Promise.all</code>; Java — HikariCP 위 병렬 가상 스레드 (pgjdbc에는 SELECT 배치용 공개 파이프라인 API가 없습니다); Elixir/Python/PHP — 순차 또는 풀 방식입니다. Dart는 순차 방식입니다: package:postgres는 프로토콜 pipelining을 지원하지 않습니다.</td><td>격차는 드라이버와 배칭에서 옵니다; 정렬되지 않았습니다 — 시나리오는 각 스택이 파이프라인할 수 있는 것을 보여줍니다.</td></tr>
  <tr><td><code>sse</code></td><td>동시 스트림 용량은 실행 모델마다 다릅니다: PHP는 포트 8002의 전용 사이드 프로세스에서 SSE를 제공합니다 (표준 FrankenPHP 워커 8개로는 장기 스트림을 유지할 수 없습니다), Java는 포트 8003의 전용 Netty 서버에서 제공합니다 (JDK HttpServer는 스트림 5000개에서 무너집니다), C++는 전용 포트 8001에서 제공합니다 (Drogon 1.9에는 연결 하이재킹 API가 없습니다).</td><td>설립 오류를 노이즈가 아니라 스택 용량 데이터로 취급하세요; TTFB에는 동시 연결 5000개의 수락 큐잉이 포함됩니다.</td></tr>
  <tr><td><code>ws</code></td><td>동시 연결 용량은 실행 모델마다 다릅니다: Kotlin — 연결당 코루틴 하나 (Ktor WebSocket), 그러나 동시 설립 5000개에서는 핸드셰이크가 워치독을 놓칩니다 (2000개는 작동), PHP — 수제 RFC6455 사이드 프로세스, 포트 8001 (SO_REUSEPORT ×8, select 루프당 연결 약 1000개), Java — 전용 포트 8002 (Java-WebSocket 라이브러리; gRPC가 8001을 소유), C++ — 네이티브 Drogon WebSocket 지원, 그러나 반복되는 연결 5000개 버스트에서는 설립 속도가 저하됩니다.</td><td>설립 오류와 저하는 스택 용량 데이터입니다; 스위트 프로토콜상 실행 세 번의 중앙값입니다.</td></tr>
  <tr><td><code>ws_broadcast</code></td><td>Dart — 공유 포트(shared:true)의 HTTP isolate 2개가 Redis pub/sub로 브로드캐스트를 동기화합니다: 각 isolate마다 자체 연결 레지스트리가 있으며, 다중 프로세스 Node/Bun/Deno/Python 스택처럼 브리지가 필요합니다. PHP에는 브리지가 없습니다: 브로드캐스트는 side-process 하나 안에만 머물고 나머지 연결은 메시지를 받지 못합니다(정직한 0).</td><td>지연에는 Redis 홉이 포함됩니다. 브리지가 없으면 다중 프로세스 스택의 각 worker는 자기 연결만 볼 수 있습니다.</td></tr>
  <tr><td><code>grpc</code></td><td>포트 8001에서의 gRPC 서버 스트리밍 (C++는 8002: 8001은 자체 SSE 서버가 점유합니다; Java WebSocket은 8002로 이동했습니다); Kotlin은 Java와 동일한 생성 스텁 위에서 gRPC를 구현합니다 (코루틴 기반 서비스); PHP에는 gRPC가 없습니다 — 이 모델의 ext-grpc는 첫 무기한 스트림에서 폴 루프를 차단하고 영구히 멈춥니다 (실증 검증됨; 시나리오를 조작하지 않고 서버를 시작하지 않습니다); C++는 콜백 리액터를 사용합니다 (동기 핸들러는 동시 스트림을 폴러 제한으로 제한합니다). loadgen은 LINGER=0으로 gRPC 연결을 종료합니다 (스트림 취소 후 RST): 그렇지 않으면 반복되는 연결 5000개 버스트가 클라이언트 netns의 TIME_WAIT 포트 고갈을 일으켜 Netty/Kestrel 스택 (Java/Kotlin/C#)에서 잘못된 영 값을 만듭니다. Python — grpc.aio (스트림을 코루틴으로 취급; 스레드 풀을 사용하는 동기 grpcio는 스트림 5000개를 처리할 수 없습니다).</td><td>PHP 설립 영은 노이즈가 아니라 실행 가능한 서버 스택이 없다는 의미입니다; TTFB에는 스트림당 클라이언트 연결 설정이 포함됩니다 (loadgen의 ClientConn 5000개).</td></tr>
  <tr><td><code>argon2</code> / <code>password</code></td><td>KDF는 내장형이거나 타사입니다: <code>Bun.password</code>, npm <code>argon2</code> (Node), <code>argon2-cffi</code>, <code>password_hash</code>, <code>alexedwards/argon2id</code>, <code>argon2_elixir</code>, <code>hash-wasm</code>, <code>BouncyCastle</code> (Java), Spring Crypto Argon2 + <code>jBCrypt</code> (Kotlin), <code>libargon2</code> P/Invoke + <code>BCrypt.Net</code> (C#), <code>libargon2</code> + libxcrypt bcrypt (C++). Dart — 순수 Dart <code>argon2</code> + <code>bcrypt</code>를 KDF isolate 풀에서 실행합니다. Ruby — 네이티브 bcrypt/argon2 gem; Swift — libargon2 FFI + libxcrypt bcrypt. Bun은 32바이트 솔트를 사용하고 병렬 옵션은 없습니다 (<code>p=1</code> PHC 접두사를 확인합니다); Elixir는 <code>m_cost=14</code> (= 16384 KiB)를 설정합니다.</td><td>매개변수가 일치합니다: bcrypt cost 10; Argon2id v19, 16 MiB, t=2, p=1, 동시 KDF 8개.</td></tr>
  <tr><td><code>qr</code></td><td>전체 ${LANGS.length}개가 자체 QR v2-M v19 (mask 0, RS(28+16))와 1비트 PNG 396×396, zlib level 1을 사용합니다.</td><td>알고리즘과 픽셀이 1:1 동일합니다; 구현체를 비교합니다.</td></tr>
  <tr><td>micro JSON</td><td>모든 언어는 DOM 파싱과 동적 구조를 사용하며, 스트리밍 API는 사용하지 않습니다; C++ — RapidJSON, Java — Jackson, JS — JSON.parse/stringify.</td><td>DOM 모드에서 파서와 JSON 빌딩을 비교합니다.</td></tr>
  <tr><td>micro NDJSON</td><td>스트리밍 줄별 파싱; Java — Jackson, C++ — RapidJSON.</td><td>동일한 850k 줄 파일과 공유 체크섬입니다.</td></tr>
  <tr><td>micro MessagePack</td><td>서로 다른 API와 버퍼링을 갖춘 실제 생태계 라이브러리입니다.</td><td>기성 라이브러리를 비교합니다.</td></tr>
  <tr><td>micro regex</td><td>서로 다른 엔진: Go — 백트래킹 없는 RE2, 나머지 — 각 언어 라이브러리.</td><td>단순 패턴 (이메일 정규식 16개)이 엔진과 FFI 비용을 보여줍니다.</td></tr>
  <tr><td>micro Ed25519 / spawn</td><td>서로 다른 서명 라이브러리와 경량 태스크 모델: 고루틴, BEAM 프로세스, 풀, 비동기 런타임.</td><td>언어 생태계와 그 기본 요소 비용을 반영합니다.</td></tr>
  <tr><td>micro FNV</td><td>PHP에는 표준 FNV-1a가 없습니다 — 구현은 수동입니다.</td><td>전체 ${LANGS.length}개에서 체크섬이 일치합니다; 알고리즘은 동일합니다.</td></tr>
  <tr><td>micro base64</td><td>표준 코덱이거나 생태계 crate입니다: Rust는 <code>base64</code> crate를 사용합니다 (std에는 없습니다).</td><td>64 KiB × 200 인코드+디코드 라운드, 전체 ${LANGS.length}개에서 체크섬이 일치합니다.</td></tr>
  <tr><td>micro html</td><td>UTF-8는 표준 검증기로 확인합니다 (Go <code>utf8.Valid</code>, Rust <code>str::from_utf8</code>, C# <code>Utf8.IsValid</code>, Java <code>CharsetDecoder</code>, Python <code>decode</code>, Elixir <code>String.valid?</code>, PHP <code>preg_match('//u')</code>, JS <code>TextDecoder</code>); 이스케이프는 바이트 루프나 <code>strtr</code>/<code>replace</code>를 사용합니다.</td><td>64 KiB × 1000 라운드; 검증기와 이스케이프 속도를 비교합니다.</td></tr>
  <tr><td>micro hmac</td><td>stdlib/crypto의 HMAC-SHA256 (Go <code>crypto/hmac</code>, C++ OpenSSL, JS <code>node:crypto</code>, Python <code>hmac</code>, PHP <code>hash_hmac</code>, Java <code>Mac</code>, C# <code>HMACSHA256</code>, Elixir <code>:crypto</code>, Kotlin (JVM) <code>Mac</code>); Rust는 <code>hmac</code>과 <code>sha2</code> crate를 사용합니다.</td><td>20,000 × 4 KiB; 차이는 호출과 할당 비용입니다.</td></tr>
  <tr><td>micro sha256</td><td>서로 다른 암호화 백엔드: Rust <code>sha2</code> (<code>asm</code> feature 사용), Go <code>crypto/sha256</code>, C++ OpenSSL, JS <code>node:crypto</code> (OpenSSL/BoringSSL), Python <code>hashlib</code>, PHP <code>hash</code>, C# <code>SHA256</code>, Java <code>MessageDigest</code>, Elixir <code>:crypto</code>, Kotlin (JVM) <code>MessageDigest</code>.</td><td>64 MiB, 동일한 체크섬; 하나의 백엔드가 아니라 스톡 구현체를 비교합니다; PHP는 인터프리터 경로 때문에 더 느립니다.</td></tr>
  <tr><td>micro matmul</td><td>단순한 120×120 float64 곱셈, 반복 3회, 동일한 i-j-k 순서; BLAS 없음.</td><td>자동 벡터화와 JIT를 비교합니다; 체크섬은 1e-3으로 반올림합니다.</td></tr>
  <tr><td>micro brotli</td><td>Brotli q4, lgwin 22, 일반 구현: Go <code>andybalholm/brotli</code> (순수 Go), Rust <code>brotli</code> crate, Kotlin (JVM) <code>brotli4j</code>, Node/Deno <code>node:zlib</code>, Bun — 자체 Rust 인코더, Elixir <code>:brotli</code> (C 위 NIF), Python <code>brotli</code> 패키지 (C), PHP <code>brotli</code> 확장 (C), Java <code>brotli4j</code> (네이티브 libbrotli), C# — <code>CompressionLevel.Optimal</code>을 사용하는 <code>BrotliStream</code> (명시적 q4 없음; 이 입력에서는 크기가 q4 포트와 일치했습니다).</td><td>200× 64 KiB (gzip과 동일한 반복 텍스트) 압축+압축 해제; 체크섬은 압축 해제된 출력의 FNV-1a <code>1002184871:13107200</code>입니다 (길이만이 아닌 내용); 각 언어의 압축 크기는 <code>size</code> 필드에 들어갑니다 (brotli: Bun/Bun AOT를 제외한 모든 스택 60 B (Bun/Bun AOT 80 B)). Go는 유일한 순수 Go/CGO 없는 포트입니다: 그 시간은 순수 Go 경로를 반영하며 벤치 오류가 아닙니다.</td></tr>
  <tr><td>micro gzip</td><td>API가 허용하는 어디에서든 level 6이 명시적입니다: Go <code>gzip.NewWriterLevel(…,6)</code>, Rust <code>Compression::new(6)</code>, Node/Bun/Deno <code>gzipSync({ level: 6 })</code>, Python/PHP <code>compresslevel=6</code>, Elixir <code>deflateInit(…,6,…,31,…)</code>, Java <code>Gzip6OutputStream</code> (<code>def.setLevel(6)</code>); C#는 <code>CompressionLevel.Optimal</code>만 노출합니다 (API에 수치 레벨 없음).</td><td>200× 64 KiB 압축+압축 해제; 크기 278–483 B (Bun/Bun AOT 278, Rust 281, 나머지 대부분의 스택 282, Go 287, Deno/C# 483), 체크섬은 압축 해제된 출력의 FNV-1a <code>1002184871:13107200</code>입니다; 이는 하나의 레벨이 아니라 기본 gzip을 비교합니다.</td></tr>
  <tr><td><code>cache_read</code> / <code>cache_mixed</code></td><td>singleflight가 다릅니다: Go/Rust/Kotlin/Elixir/C#/Java/Swift — 프로세스 하나; Node/Bun/Python/Deno/Dart/Ruby — 각자 자체 inflight 집합을 가진 워커/프로세스/isolate 2개; PHP — 워커 8개가 프로세스 내 병합 대신 분산 Redis 잠금 (<code>SET NX PX 2000</code> + 폴링)을 사용합니다.</td><td>고정 키에서는 TTL 만료 시 DB 쿼리와 꼬리 지연 시간에 영향을 줍니다; <code>cache_mixed</code>는 주로 singleflight를 우회하지만, PHP는 미스마다 잠금 비용을 냅니다; 정렬되지 않았습니다 — 워커 모델에서 도출됩니다.</td></tr>
  <tr><td><code>cache_db_queries</code></td><td>이는 전체 시나리오 주변의 <code>/cache/stats</code> 델타입니다: 워밍업 1 s + 각 3 s인 측정 실행 3회, 반면 표의 <code>requests</code>는 측정 실행만의 합계입니다.</td><td>db_queries에는 워밍업이 포함됩니다 (대략 ×1.33, 요청 3 s당); <code>cache_mixed</code>에서는 전체 요청의 약 절반이 PostgreSQL에 도달하고, <code>cache_read</code>에서는 TTL 만료당 극히 일부만 도달합니다.</td></tr>
  <tr><td><code>HTTP / workers</code></td><td>Go/Rust/Kotlin — 한 프로세스의 두 vCPU; Node/Bun JIT/Python/Deno — 워커/프로세스 2개; Dart — 공유 포트의 HTTP isolate 2개; Ruby — Puma 워커 2개; Swift — 프로세스 1개(NIO 루프); Elixir — 프로세스 하나; PHP — FrankenPHP 워커 8개; C#/Java — 스레드 풀 / 가상 스레드.</td><td>정렬되지 않았습니다: 이는 스택 아키텍처입니다; 국소 코드 최적화보다 처리량과 꼬리에 더 영향을 줍니다.</td></tr>
  <tr><td>Deno processes</td><td><code>Deno.serve</code> 프로세스 2개 (reusePort, <code>--unstable-net</code>)를 셸 슈퍼바이저 하에 실행합니다. hash-wasm KDF 버스트 중 OOM으로 종료된 프로세스는 조용히 절반으로 줄어드는 대신 풀에 다시 합류합니다.</td><td>슈퍼바이저가 없으면 스윕과 argon2 이후의 모든 것이 코어 하나로 저하되었습니다; 재기동은 벤치 인프라이며 언어 특성이 아닙니다.</td></tr>
  <tr><td>micro crypto (Dart)</td><td>Dart — 네이티브 바인딩 없는 순수 Dart AOT: sha256/hmac는 package:crypto, aesgcm/ed25519는 package:cryptography(소프트웨어 AES/GHASH 및 곡선 연산)로, 다른 언어들의 네이티브 OpenSSL/ring/BoringSSL 모듈과 다릅니다(JVM/C#의 관리형 BouncyCastle과 가장 유사하지만 JIT intrinsic이 없어 네이티브와의 격차가 수십~수백 배입니다).</td><td>Dart 암호화 숫자는 서버 Dart에 FFI가 없는 대가입니다. 패리티를 위해 libsodium을 붙이지 않습니다.</td></tr>
  <tr><td>micro aesgcm</td><td>표준 crypto/FFI를 통한 AES-256-GCM: Go <code>crypto/aes</code> + <code>crypto/cipher</code>, C++ OpenSSL EVP, Rust <code>ring</code>, Kotlin (JVM) <code>Cipher</code> (SunJCE), JS <code>node:crypto</code> (OpenSSL/BoringSSL), Elixir <code>:crypto</code>, Python <code>cryptography</code>, PHP <code>openssl_encrypt</code>, C# <code>AesGcm</code>, Java <code>Cipher</code> (SunJCE); 모든 메시지는 고유 논스를 받습니다 (처음 8바이트 고정, 마지막 4바이트는 카운터).</td><td>AAD를 사용하는 20,000 × 4 KiB 암호화+복호화; Go, OpenSSL (Python/PHP/Elixir/Node), .NET, JVM, Bun, Rust (<code>ring</code>)는 하드웨어 AES를 사용합니다; 체크섬은 마지막 메시지의 태그이며 전체 ${LANGS.length}개에서 일치합니다.</td></tr>
  <tr><td>micro url</td><td>표준 URL 및 form-urlencoded 파서: Go <code>net/url</code>, C++ 자체 파서, Rust <code>url</code>, JS <code>URL</code>/<code>URLSearchParams</code>, Elixir <code>URI</code>, Python <code>urllib.parse</code>, PHP <code>parse_url</code> + <code>parse_str</code>, Java <code>URI</code> + <code>URLDecoder</code>, C# <code>Uri</code> + <code>WebUtility.UrlDecode</code> (BCL), Kotlin (JVM) <code>URI</code> + <code>URLDecoder</code>; 쌍 분해와 <code>+</code> → 공백은 C#에서 수동으로 남아 있습니다.</td><td>URL 8개와 폼 본문 4개 × 반복 2000회; 스킴, 호스트, 포트, 경로와 디코드된 키/값 길이를 확인합니다; 체크섬 <code>136780000</code>.</td></tr>
</tbody>
  </table></div>
</section>`;
