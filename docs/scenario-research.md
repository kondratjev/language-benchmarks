# Scenario research — what other suites measure, and what is worth adding here

Date: 2026-12-27. Scope: candidates **not** in this suite's current 29 realworld + 22 micro
scenarios, and not in the already-discussed/excluded list (fortunes, plaintext/minimal routing,
TLS, HTTP/2 h2c, HTTP/3, compression, static files, WS echo + pipelined/short-lived variants,
limited-conn churn, CRUD cycle, JSON analytics, gateway/production-stack, soak/leak, WS broadcast,
gRPC client-streaming/bidi, slow-client backpressure, session lookup, 8gbit echo — none of those
are re-proposed below; where a source profile overlaps one of them it is marked as such).

Every factual claim about an external suite carries its primary-source URL inline.

## 1. Inventory — what the cited suites measure

### TechEmpower FrameworkBenchmarks (7 test types)

JSON serialization, single DB query, multiple DB queries (1–20 queries/request, explicitly
*not* one `IN (...)` query), fortunes (fetch + in-request add + sort by message + HTML template
with escaping), database updates (read N rows then update each, bulk *updates* allowed but bulk
reads not), plaintext (sent with HTTP pipelining), and caching (in-process or separate-process
cache library, explicitly not a plain map)
([wiki: Project Information Framework Tests Overview](https://github.com/TechEmpower/FrameworkBenchmarks/wiki/Project-Information-Framework-Tests-Overview)).

Overlap with this suite: single/multiple queries ≈ `db_read`/`pipeline20`; fortunes, plaintext,
compression done/discussed. Genuinely different residue here: (a) variable-count
read-then-update as a *sweep* (candidate C16), (b) an in-process-cache test type where the cache
choice itself is the variable (this suite always uses Redis + singleflight — see C3 note).

### HttpArena (profile index: https://http-arena.com/docs/test-profiles/)

HTTP/1.1: baseline (GET + POST with Content-Length + POST chunked mixed, 4,096 conns)
([implementation](https://http-arena.com/docs/test-profiles/h1/baseline/implementation/)),
JSON (15 s, dataset of 50 items), async delay, async-db (below), fortunes, held connections
CON-1M, latency-1M and latency-10k (fixed-rate), uneven-con, pipelined (16×, reference-only),
short-lived connections, static-tls, json-tls, 8gbit, TLS hardening. Plus H/2, H/3, gateway/
production-stack, gRPC unary, WS echo/echo-pipelined/echo-short-lived, a separate **Database
board** (async-db + fortunes only), a **compliance** suite (Http11Probe/h2spec/h3spec/Autobahn
against a `/spec` echo route) ([compliance](https://http-arena.com/docs/test-profiles/compliance/)),
and an opt-in **resilience** suite (43 adversarial attacks in a capped box; explicitly *not*
scored, runs only on request) ([resilience](https://http-arena.com/docs/test-profiles/resilience/)).

Key profiles used below:

- **async-db**: `GET /async-db?min&max&limit` over a 100,000-row `items` table, no index on
  `price` (forced seq scan), `WHERE price BETWEEN $1 AND $2 LIMIT $3` (limit clamped 1–50),
  JSONB `tags` restructured into a nested `rating` object, pool ≤ `DATABASE_MAX_CONN`=256,
  1,024 connections ([implementation](https://http-arena.com/docs/test-profiles/h1/async-database/implementation/)).
  HttpArena itself puts this on a separate board because "the database and its driver dominate…
  far more than the framework" ([database profiles](https://http-arena.com/docs/test-profiles/database/)).
- **uneven-con**: 64,000 keep-alive conns go quiet except 1,024 on two CPUs (chosen via
  `SO_INCOMING_CPU`); measures whether a per-CPU-loop server stalls at 2 busy loops while a
  work-stealing/shared-queue server keeps all CPUs busy ([uneven-con](https://http-arena.com/docs/test-profiles/h1/uneven-con/),
  [implementation](https://http-arena.com/docs/test-profiles/h1/uneven-con/implementation/)). Reference-only, unscored.
- **CON-1M**: fleet ramped 1,024 → 1,000,000 connections, one request per connection per 4 s,
  scored on connections held × CPU/mem-per-connection/p50/p99; needs wildcard listen, no
  connection cap, ≥5 s idle timeout, ~2M FDs ([connections](https://http-arena.com/docs/test-profiles/h1/connections/),
  [implementation](https://http-arena.com/docs/test-profiles/h1/connections/implementation/)).
- **latency-10k**: same endpoint/cpuset/connections as latency-1M but 10,000 req/s fixed rate;
  measures standing cost (busy-poll, timer wheels, GC/JIT background threads, oversized pools)
  that saturation runs amortise away ([latency-10k](https://http-arena.com/docs/test-profiles/h1/latency-10k/),
  [implementation](https://http-arena.com/docs/test-profiles/h1/latency-10k/implementation/)).
- **pipelined**: 16 requests back-to-back per connection to a fixed `ok` endpoint; HttpArena
  keeps it reference-only because "HTTP/1.1 pipelining is disabled in modern browsers and
  unsupported by mainstream proxies" ([pipelined](https://http-arena.com/docs/test-profiles/h1/pipelined/),
  [implementation](https://http-arena.com/docs/test-profiles/h1/pipelined/implementation/)).

### the-benchmarker/web-frameworks — SCENARIO.md

v1 contract: `GET /`, `GET /user/{id}` (echo id), `POST /user` (empty). v2 (default): six routes —
static routing, dynamic routing (8-digit ASCII id, leading zeros preserved, percent-decoded,
400/404 on invalid), method dispatch, JSON serialization (exactly 100 `{"seed":…}` objects,
strict query validation incl. repeated/percent-encoded parameter names), JSON deserialization
(exactly 100 items, `id` integral 0–1,000,000, `2` and `2.0` both valid, content-type gated
with 415 before parsing), multipart upload (exactly one `file` part, SHA-256 of file bytes,
chunked or Content-Length, temp-file cleanup). No DB/auth/session/external service; no
compression; responses data-dependent per request
([SCENARIO.md](https://github.com/the-benchmarker/web-frameworks/blob/master/SCENARIO.md)).

Overlap here: serialization/deserialization/upload ≈ `parse`, `large_json`, `upload` — but
v2's *strict validation semantics* (repeated params, `2.0` integral check, 415-before-parse,
chunked multipart) are a correctness axis this suite does not score. That residue is folded
into C10/C17 rather than proposed as a throughput scenario.

### NpgsqlRest benchmark blog (Nov 2026 round, 31 services)

Nine test kinds, 44 tests/service: data types (23 PostgreSQL types, 16 typed params, 1/10/100/500
rows), minimal request, POST body (JSON in, echo rows out), nested JSON (depth 1–3), large
payload (100/500 KB), many parameters (20 typed), table lookup (1 row by PK from 500,000 rows),
**table list page (20 rows of one category after a given id, through an index — keyset
pagination)**, table insert-returning
([blog](https://npgsqlrest.github.io/blog/benchmarks-2026-11/),
[tables page](https://npgsqlrest.github.io/blog/benchmarks-2026-11/tables.html),
[repo](https://github.com/NpgsqlRest/pg_function_load_tests)).
Two fairness notes from the source worth stealing: every service calls the *same* SQL, so
remaining differences are runtime/driver/serialization; and eight services returned the echoed
`jsonb` as a *string* instead of a nested object — they "do a little less work" and are flagged
with † ([post-body page](https://npgsqlrest.github.io/blog/benchmarks-2026-11/post-body.html)).

### YCSB (Yahoo Cloud Serving Benchmark) — CoreWorkload family

Operation mix is parameterised by `read/update/insert/scan/readmodifywrite` proportions plus a
request distribution (uniform/zipfian/latest/hotspot/…), default record 1 KB
([CoreWorkload.java](https://github.com/brianfrankcooper/YCSB/blob/0.17.0/core/src/main/java/site/ycsb/workloads/CoreWorkload.java),
[ycsb.site](https://ycsb.site)). The six named mixes:

| Mix | Mix | Distribution | Example | Already covered here? |
|---|---|---|---|---|
| A | 50% read / 50% update | zipfian | session store | Partly — `mixed` is 70/15/10/5 incl. QR; no 50/50 KV mix |
| B | 95% read / 5% update | zipfian | photo tagging | Yes — `cache_mixed`/`mixed` approximate it |
| C | 100% read | zipfian | profile cache | Yes — `db_read`/`cache_read` |
| D | 95% read / 5% insert | latest | status updates | No — latest-key reads ≈ newest-page reads (C5 variant) |
| E | 95% scan / 5% insert | zipfian start, uniform length ≤100 | threaded conversations | **No — C2** |
| F | 50% read / 50% read-modify-write | zipfian | user DB activity | Mostly — `transfer` is RMW but on 10 hot accounts with `FOR UPDATE`, not zipfian 1 KB records |

Sources: [workloada](https://github.com/brianfrankcooper/YCSB/blob/master/workloads/workloada),
[workloadb](https://github.com/brianfrankcooper/YCSB/blob/master/workloads/workloadb),
[workloadd](https://github.com/brianfrankcooper/YCSB/blob/master/workloads/workloadd),
[workloade](https://github.com/brianfrankcooper/YCSB/blob/master/workloads/workloade),
[workloadf](https://raw.githubusercontent.com/brianfrankcooper/YCSB/master/workloads/workloadf).
Caution copied from a secondary analysis, not YCSB itself: several shipped `workload*` files
comment "zipfian" but set `requestdistribution=uniform`, and `workloade` comments must be read
against `maxscanlength=100` — copy proportions + distributions explicitly, do not trust the
shipped files verbatim.

### Other first-party suites found

- **the-benchmarker/graphql-benchmarks**: GraphQL throughput + normal-load latency (rate ≈
  1,000 req/s median latency), 1,000 connections, 20 s; implementation set is 2021-era and the
  query is a single fixed one ([repo](https://github.com/the-benchmarker/graphql-benchmarks)).
  LinGBM (academic, [arXiv:2208.04784](https://arxiv.org/abs/2208.04784)) generalises this into
  16 query templates over choke points: multi-attribute retrieval, 1:N/1:1/cyclic traversal,
  paging with/without offset, ordering, string/date matching, subquery filtering, aggregation.
- **sourcemeta-research/jsonschema-benchmark**: validator-only (not HTTP) suite; measures
  cold/warm validation, schema compilation excluded, parse time reported separately; ~40
  implementations across languages incl. PHP (Opis), Elixir (JSV/JSONSchex), Rust, Go
  ([repo](https://github.com/sourcemeta-research/jsonschema-benchmark)). No web-framework
  suite among TechEmpower/HttpArena/the-benchmarker/NpgsqlRest measures schema validation.
- **HttpArena compliance**: Http11Probe against `/spec` (HEAD/OPTIONS 200, body echo, header
  echo), scored pass/total, never part of composite
  ([compliance](https://http-arena.com/docs/test-profiles/compliance/)).

## 2. Ranked candidates

Usefulness = expected discrimination across the 13 stacks at 2 vCPU/512 MiB, weighted by
fairness (same work per stack) and non-overlap with existing/discussed scenarios. Scores /5.
Cost: **E** = endpoint-only (existing PG/Redis/MinIO, existing loadgen), **L** = new loadgen
mode, **I** = new infra service/dependency.

| # | Candidate | Novelty vs existing + discussed | Usefulness | Cost |
|---|---|---|---|---|
| C1 | `csv_import_export` — multipart CSV import (parse+validate+bulk insert, checksum) and streamed CSV export (RFC 4180 quoting) | New axis; micro `ndjson` covers streaming parse only, no HTTP/DB/quoting | **5** | E |
| C2 | `range_scan` (YCSB-E-adapted) — short range scan, zipfian start key, uniform length ≤100, 5% insert | New vs `db_join` (fixed top-100) and point reads | **4** | E |
| C3 | `kv_mix_ycsb_a` — 50/50 read/update zipfian over ~1 KB records via HTTP | Partial: `mixed` exists but different proportions/shape; B/C covered, F ≈ `transfer` | 3 | E (+ L if zipfian generator needed in loadgen) |
| C4 | `pg_types` — 23-column typed row(s), 16 typed params, 1–500 rows (NpgsqlRest `perf_test`) | New vs `large_json` (uniform ints/strings only) | **4** | E |
| C5 | `keyset_page` — 20-row page after a given id through an index, distinct page per request (+ optional deep-OFFSET variant) | New vs `db_join`; D-workload "latest" is its variant | 3 | E |
| C6 | `latency_floor` — fixed low offered rate on an existing endpoint, CPU/req + p99 (Latency-10K adapted) | New vs saturated RPS/sweep; close to existing step-load ramp | **4** | L (small; reuse ramp) |
| C7 | `uneven_con` scaled — quiet all but one CPU's connections, keep ~256 busy on 2 vCPU | Genuinely new architectural axis; unscored/reference at HttpArena too | 3 | L (large) |
| C8 | `held_conns` scaled — e.g. 10k idle conns, 1 req/4 s each; mem/conn + p99 | New vs `delay` (c=1000 *busy* timers) and `ws` tick | 3 | L |
| C9 | `graphql_nested` — fixed schema, 2–3 fixed nested queries (traversal + paging + filter) | Wholly new axis; no current scenario parses a client query | 3 | E (but 13 hand implementations) |
| C10 | `json_schema_validate` — validate POSTed docs against one fixed moderate schema (micro-first) | New CPU axis; validator suites exist, no HTTP suite measures it | 3 | E |
| C11 | `async_db_range` (HttpArena async-db verbatim) | Low honesty: ≈ `db_read`+`db_join` with PG seq scan dominating | 2 | E (+ 100k-row seed) |
| C12 | `ts_aggregate` — app-side time-bucket aggregation over streamed rows | No established suite — own proposal; adj. to async-db range | 2 | E |
| C13 | `fulltext` — keyword search + ranking over seeded corpus | No established HTTP suite — own proposal | 2 | E (PG FTS) or E+seed (app-side) |
| C14 | `image_resize` — decode + resize + re-encode a fixed JPEG/PNG | No established web suite — own proposal; `media` is S3 passthrough, QR is encoder-only | 2 | I (image libs per stack) |
| C15 | `http_pipelined_16` | HttpArena itself: reference-only, obsolete in browsers/proxies | 1 — **reject** | L |
| C16 | `updates_sweep` — read-then-update N=1/5/20 rows (TechEmpower updates) | Mostly covered by `db_write`+`transfer`; CRUD cycle already discussed | 2 | E |
| C17 | `spec_echo` compliance gate — HEAD/OPTIONS/body+header echo checks, pass/total not RPS | New correctness axis (HttpArena compliance), not a throughput scenario | 3 (as gate) | E |

### Candidate notes (measures / why here / fairness risks)

**C1 `csv_import_export` (own proposal — no established suite measures this).** Import: multipart
CSV (~10k rows, quoted fields, embedded commas/newlines, UTF-8) → parse, validate row shape,
bulk-insert, return count + checksum. Export: stream N rows from PG as CSV with RFC 4180
quoting. Measures streaming text parsing + quoting rules + bulk write + response streaming in
one realistic shape; every stack has a platform CSV facility (the suite's documented philosophy
counts platform libraries as part of the result). Discrimination should be wide: hand-rolled
parsers in Go/Rust/C++ vs `fgetcsv`/league-csv-class libs in PHP, csv-parser in Python, etc.
Risks: pin quoting/escaping rules exactly (checksum over output bytes), cap row size, forbid
loading whole file *and* whole output in memory if streaming is the point — or explicitly allow
it and say so; PHP shared-nothing workers handle this fine, Deno via built-in streams. Adjacent
prior art (not a suite): micro `ndjson` proves the checksum-verification pattern already works here.

**C2 `range_scan` (YCSB-E adapted to HTTP/PG).** `GET /thread/{start}/posts?len=N`: zipfian-chosen
start id, `WHERE id >= start ORDER BY id LIMIT len` (len uniform 1–100), plus 5% inserts mixed by
the loadgen ([workloade](https://github.com/brianfrankcooper/YCSB/blob/master/workloads/workloade)).
Variable-length range reads through a B-tree are structurally different from point reads and
from `db_join`'s fixed sorted top-100: row-count variance stresses driver materialisation and
JSON encoding per-request. PG does the index work for everyone — honest expectation is a
compressed spread (NpgsqlRest's table tests show the same effect: "13 services within 15%… the
database does more of the work" ([tables](https://npgsqlrest.github.io/blog/benchmarks-2026-11/tables.html))) —
still useful because it is the shape of comment/feed/thread APIs, and inserts-under-scan expose
write-path interference `db_read` cannot. Endpoint-only; needs an indexed sequential id space
(the existing link/thread tables suffice).

**C3 `kv_mix_ycsb_a`.** 50% read / 50% blind update, zipfian keys, ~1 KB records, through HTTP
against PG (optionally Redis-backed reads). Honest novelty accounting vs YCSB family: B (95/5)
≈ `cache_mixed`/`mixed`, C (read-only) = `db_read`/`cache_read`, F (RMW) ≈ `transfer` (different
contention shape: 10 hot accounts vs zipfian spread). Only A is not already approximated, and
`mixed` (70/15/10/5 incl. QR) partially covers even that. Value: a *pure* KV mix with a
published, comparable definition instead of a bespoke blend; zipfian skew specifically stresses
Redis/PG cache locality that uniform-random `db_read` does not. Cost is endpoint-only if the
loadgen can emit zipfian keys — if not, it is a loadgen change and usefulness drops.

**C4 `pg_types` (NpgsqlRest `perf_test`).** One row type with 23 PG types (text, int2/4/8,
numeric, bool, date/time/timestamptz, uuid, jsonb, arrays, …), 16 typed query params, at
1/10/100/500 rows ([blog table](https://npgsqlrest.github.io/blog/benchmarks-2026-11/),
[repo scenario list](https://github.com/NpgsqlRest/pg_function_load_tests)). This suite's
`large_json` uses only ints/strings, so type-conversion cost (numeric→decimal, timestamptz
formatting, UUID, array/JSONB handling) is currently invisible — and it is exactly where drivers
diverge (strict-typed drivers even fail on `float8` vs `int4` mismatches, a trap HttpArena's
async-db guide calls out explicitly ([implementation](https://http-arena.com/docs/test-profiles/h1/async-database/implementation/))).
Fairness: pin the JSON encoding per type contractually (ISO timestamps, numeric as string or
number — pick one), or stacks will "differ" by silently encoding differently, the exact †-flag
problem NpgsqlRest hit with `jsonb`-as-string
([post-body](https://npgsqlrest.github.io/blog/benchmarks-2026-11/post-body.html)).
Endpoint-only; seed is one function/table.

**C5 `keyset_page` (NpgsqlRest table-list; YCSB-D is its "latest" variant).** Page of 20 rows
`WHERE category=? AND id>? ORDER BY id LIMIT 20`, distinct page per request, over a large indexed
table ([tables](https://npgsqlrest.github.io/blog/benchmarks-2026-11/tables.html)).
Cheap and realistic (every list API), but expect PG-index dominance and a tight spread — rank
accordingly. The more discriminating sibling is a *deep* `OFFSET 10000` variant, which punishes
drivers/frameworks that materialise-then-slice in app code; but if the contract requires the
offset in SQL, PG equalises everyone again. Worth doing only as a cheap add-on to C2's seed data,
not standalone.

**C6 `latency_floor` (HttpArena latency-10k, adapted).** Fixed offered rate (pick a rate the
slowest stack sustains, e.g. a few hundred rps on `db_read`, not their 10k on 64 cores) over an
existing endpoint; report CPU/req and p99 ([latency-10k implementation](https://http-arena.com/docs/test-profiles/h1/latency-10k/implementation/)).
What it isolates — busy-poll loops, timer-wheel cadence, GC/JIT background threads, oversized
pools, wake-every-worker amplification — is invisible in every saturated RPS number this suite
publishes, and most production services live near this regime. Fairness is good (same endpoint,
same rate); risk is rate choice (±: too high re-enters saturation for PHP/Deno, too low is pure
noise). Cost: small loadgen change (paced/fixed-rate mode) and the existing step-load ramp
already gestures at this — novelty is therefore real but narrower than the HttpArena framing.

**C7 `uneven_con` scaled.** HttpArena's version needs 64,000 conns, `SO_INCOMING_CPU` attribution
and gcannon skew logic on a 64-CPU host ([implementation](https://http-arena.com/docs/test-profiles/h1/uneven-con/implementation/));
at 2 vCPU the scaled version (open ~2–4k conns, quiet all but those on one CPU, keep ~256 busy)
tests the same property: per-core-loop servers (SO_REUSEPORT/`SO_INCOMING_CPU`-pinned accepts)
collapse to one busy loop, shared-queue/work-stealing servers don't. This suite's own docs
already flag worker model as the biggest shaping factor (1 process vs 2 workers vs 8 FrankenPHP
workers vs JVM pools), so the *signal* is uniquely relevant here — but effect size on 2 CPUs is
small, the loadgen work is the largest on this list, and HttpArena itself leaves it unscored.
Rank 6th: first choice if a new loadgen mode is ever funded for another reason.

**C8 `held_conns` scaled (CON-1M adapted).** Hold e.g. 10,000 mostly-idle keep-alive
connections, 1 request per connection per 4 s, score = held × (mem/conn, CPU/req, p99)
([connections-1m](https://http-arena.com/docs/test-profiles/h1/connections/implementation/)).
Distinct from `delay` (1,000 *busy* 10 ms timers at c=1000) and from `ws` server-tick push:
here the fleet is idle and the cost is per-connection state + poll-set wakeup cost — very
relevant to this suite's memory-parity theme (idle RAM is already a headline metric).
Fairness work: raise per-stack connection caps/idle timeouts explicitly (HttpArena requires
≥5 s idle timeout and wildcard listen; stacks with low defaults must be told, per
[implementation](https://http-arena.com/docs/test-profiles/h1/connections/implementation/)),
and at 512 MiB the fleet size must be chosen so JVM/GC stacks OOM *informatively*, not all at
step 1. New paced loadgen mode; medium cost.

**C9 `graphql_nested`.** One fixed schema over existing tables (e.g. links → stats → owner),
2–3 fixed queries: nested traversal with paging, a filtered/searched variant, maybe a cyclic
one — LinGBM's choke-point list is a ready-made checklist
([arXiv:2208.04784](https://arxiv.org/abs/2208.04784)); the-benchmarker/graphql-benchmarks proves
cross-language GraphQL throughput is measurable but with a single fixed query and a stale
implementation set ([repo](https://github.com/the-benchmarker/graphql-benchmarks)).
Wholly new axis: client-driven query parsing, field selection, resolver fan-out / N+1 vs
batching — nothing current touches it. Fairness is the problem, in both directions: mandating
one library per language imports wildly uneven ecosystem maturity (PHP/Deno/Elixir GraphQL
support is thin vs platform libs elsewhere), while hand-rolling 13 mini-executors measures the
authors, not the stacks. The suite's philosophy ("platform libraries are part of the result")
can absorb the first horn, but implementation cost across 13 stacks is the highest here and
query-shape choice will dominate results. Novel, worth prototyping on 2–3 stacks first.

**C10 `json_schema_validate` (micro-first).** POST a fixed document set against one fixed
moderate schema (nested objects, arrays, patterns, formats, cross-field rules) and return
valid/invalid + error count; or as a hyperfine micro workload like `ndjson`. Validator-only
suites exist and are mature ([jsonschema-benchmark](https://github.com/sourcemeta-research/jsonschema-benchmark))
but **no established HTTP/framework suite measures this — as an HTTP scenario it is an own
proposal**, grounded in that validator literature. Discrimination: compiled-schema vs interpreted
validators differ by orders of magnitude in that literature. Fairness: pin a schema subset every
stack can implement with its mainstream library (ajv-class JS, python jsonschema, Rust
jsonschema-rs, Go, .NET JsonSchema.Net, PHP opis, Elixir JSV all exist per the benchmark's
implementation list); forbid hand-rolled partial validators by requiring the mainstream lib.
Cheap as micro; as HTTP it mostly re-measures the micro result plus parse cost already covered
by `parse`.

**C11 `async_db_range` (HttpArena async-db verbatim).** Honest assessment: **low novelty**.
`price BETWEEN … LIMIT 50` over an unindexed 100k table is a seq scan whose cost is PG's, with
nested-JSON reshaping on top — close cousins `db_read` (point) and `db_join` (sorted join)
already bracket it, and HttpArena segregates it to a Database board precisely because it
"mostly reports which Postgres driver a language has"
([database](https://http-arena.com/docs/test-profiles/database/)).
In this suite's 2-vCPU-PG topology the seq scan saturates PG first and compresses stack
differences further. The one new ingredient — pool sizing under 1,024 connections with a
≤256 pool cap ([implementation](https://http-arena.com/docs/test-profiles/h1/async-database/implementation/)) —
is real but already exercised by `delay` at c=1000 and the concurrency sweep. Only worth it if
run as a *driver* comparison with PG given a dedicated core budget.

**C12 `ts_aggregate` (own proposal — no established suite measures this).** Time-bucketed
aggregates (count/avg/p95 per minute over a range). Design decides everything: SQL-side
`GROUP BY time_bucket` makes it a PG benchmark (see C11's problem); app-side aggregation over
rows streamed from PG makes it measure streaming + numeric code in the stack, which is the
interesting axis — but then it overlaps the spirit of the already-discussed JSON-analytics
idea. If done, do the app-side form with a fixed bucket spec and checksum. Ranked low on
novelty-vs-discussed, not on merit.

**C13 `fulltext` (own proposal — no established HTTP suite measures this).** Search + ranking
over a seeded corpus. PG `tsvector`/`tsquery` or `LIKE '%…%'` variants measure PG (and its
index choice) more than the stack — same trap as C11. An app-side variant (tokenise + score in
process over a fixed corpus) measures string/regex/ranking code and would discriminate, but
seed corpus + relevance definition + checksum all have to be invented, and it drifts toward
C12/C10 territory. Only pursue app-side, and only after C1/C10.

**C14 `image_resize` (own proposal — no established web-framework suite measures this).**
`media` is S3 passthrough and `qr` is encode-only (both hand-rolled in this suite); decode +
resize + re-encode is a genuinely different CPU+memory shape. Fairness/cost are the killers:
image libraries per stack range from excellent (libvips/ImageMagick bindings) to absent-in-
default-build (PHP needs GD/Imagick in the image; Deno would need WASM; Elixir has no stdlib
image codec), turning the scenario into a dependency-availability test and adding a new infra
dependency per Dockerfile. Defer unless the suite ever admits per-stack native deps for a
scenario.

**C15 `http_pipelined_16` — assessed and rejected.** HttpArena's own verdict: reference-only,
unscored, because pipelining is disabled in browsers and unsupported by mainstream proxies/CDNs
([pipelined](https://http-arena.com/docs/test-profiles/h1/pipelined/)).
Several stacks here (manual HTTP servers, FrankenPHP) would fail or silently serialise;
TechEmpower's plaintext pipelining is the historical version of the same idea and plaintext is
already discussed/excluded. Do not add.

**C16 `updates_sweep` (TechEmpower updates).** Read-then-update N∈{1,5,20} random rows per
request ([wiki](https://github.com/TechEmpower/FrameworkBenchmarks/wiki/Project-Information-Framework-Tests-Overview)).
Honest overlap: `db_write` covers single insert, `transfer` covers contended RMW, `batch_write`
covers multi-row write; CRUD cycle is already in the discussed/excluded list. The sweep's only
new signal is per-row round-trip cost as N grows (driver pipelining of updates) — `pipeline20`
already measures the read-side equivalent. Low priority; YCSB-F's zipfian RMW variant is better
served by extending C3 if zipfian loadgen work is done anyway.

**C17 `spec_echo` compliance gate (HttpArena compliance adapted).** A `/spec`-style route:
HEAD/OPTIONS → 200, body echo, header echo; run Http11Probe-class checks and publish pass/total
beside RPS, never as RPS ([compliance](https://http-arena.com/docs/test-profiles/compliance/)).
Not a performance scenario, but the cheapest correctness discrimination available against the
hand-written servers in this set (JDK `HttpServer`, Drogon, FrankenPHP/Caddy behaviours on
chunked/malformed input are exactly what probes catch). Endpoint-only, no loadgen. Recommend
adopting as a gate/column, not a ranked scenario. (HttpArena's resilience suite is *not*
recommended for revival here: slow-client/idle-flood attacks overlap the already-discussed
slow-client backpressure item.)

## 3. Top-5 recommendation

**1. C1 `csv_import_export` — the only candidate that is simultaneously new, cheap, fair, and
wide-spread.** It combines three things this suite currently measures only in isolation
(micro `ndjson` streaming parse, `upload` multipart, `batch_write` bulk insert) plus one thing
it never measures (quoting-correct streamed output), in the shape real admin/import/export APIs
actually have. Endpoint-only cost, deterministic byte-checksum verification fits existing
patterns, every stack has a credible path (no new infra, no exotic dependency), and manual
parsers vs library parsers is a legitimate platform difference under this suite's stated
philosophy. No established suite measures it, so the suite would own the scenario definition —
pin RFC 4180 + exact checksum rules up front.

**2. C2 `range_scan` (YCSB-E adapted) — the strongest database-shape gap.** Point reads,
fixed top-100 joins, and bulk writes are covered; variable-length zipfian-start range scans
with inserts interleaved are not, and YCSB-E is a published, citable definition rather than an
invented one ([workloade](https://github.com/brianfrankcooper/YCSB/blob/master/workloads/workloade)).
Endpoint-only on existing indexed tables. Expect a compressed spread (PG does the index work —
NpgsqlRest's table tests show this openly), but the ranking under scan+insert interference is
still information `db_read` cannot provide, and it doubles as the honest home for YCSB-E
instead of importing the whole YCSB family (B/C/F are already approximated by `cache_mixed`,
`db_read`, and `transfer`).

**3. C4 `pg_types` — cheapest driver-discrimination win available.** Twenty-three typed columns
and sixteen typed parameters exercise conversions (numeric, timestamptz, uuid, arrays, JSONB)
that the current all-int/all-string `large_json` never touches, and strict drivers failing on
type mismatches is a documented real-world trap in exactly this class of benchmark
([NpgsqlRest](https://npgsqlrest.github.io/blog/benchmarks-2026-11/),
[async-db guide](https://http-arena.com/docs/test-profiles/h1/async-database/implementation/)).
Endpoint-only, one seed function, and the fairness risk is known and manageable: contractually
pin per-type JSON encoding and flag any stack that quietly encodes less (the `jsonb`-as-string
† lesson from NpgsqlRest's post-body test).

**4. C6 `latency_floor` (Latency-10K adapted) — measures the regime production actually lives in.**
Every headline number in this suite is saturation throughput; HttpArena's latency-10k shows the
standing cost (busy-poll, timer cadence, GC/JIT background threads, pool wakeups) is a separate,
measurable axis that saturation hides
([implementation](https://http-arena.com/docs/test-profiles/h1/latency-10k/implementation/)).
It reuses existing endpoints, needs only a small paced-rate extension to the existing ramp
infrastructure, and is fair by construction (same rate, same endpoint, CPU from cgroup — already
collected). Main work is choosing an offered rate the slowest stacks sustain; publish rate_ratio
as the validity gate like HttpArena does.

**5. C9 `graphql_nested` — highest novelty, accepted cost.** It is the only candidate measuring
client-driven query parsing, field selection, and resolver fan-out (N+1 vs batching) —
an entire API style absent from the suite, with ready-made design guidance in LinGBM's choke
points (traversal, paging, filtering, aggregation) and a precedent cross-language suite
([LinGBM](https://arxiv.org/abs/2208.04784),
[graphql-benchmarks](https://github.com/the-benchmarker/graphql-benchmarks)).
Ranked fifth, not higher, because implementation cost across 13 stacks is the largest here and
library-maturity variance (especially PHP/Deno/Elixir) is a fairness risk that must be accepted
explicitly under the suite's "platform libraries are part of the result" rule. Prototype on
Go/Rust/PHP first with 2 fixed queries; promote only if the spread looks like stack signal
rather than library-availability noise. (`uneven_con` scaled, C7, is the runner-up: more
relevant to this suite's worker-model thesis than to most suites, but its loadgen cost is
disproportionate at 2 vCPU.)

## 4. Explicitly not recommended

- `http_pipelined_16` (C15): reference-only even at HttpArena; obsolete on the modern web.
- `async_db_range` verbatim (C11): PG/driver-dominated by its own authors' admission; low
  novelty vs `db_read`/`db_join` in a shared-2-vCPU-PG topology.
- YCSB B/C/F as separate scenarios: already approximated by `cache_mixed`/`db_read`/`transfer`;
  importing the family wholesale would duplicate coverage.
- Resilience/attack suite: overlaps the already-discussed slow-client backpressure item;
  HttpArena runs it opt-in and unscored for good reason.

## 5. Discussed in chat, outside C1–C17 (status log, appended 2026-12-27)

Scenarios debated during the suite's own development and intentionally excluded from the
C1–C17 candidate set above. Status as of this writing (38 realworld scenarios):

Implemented after this research (or independently of it):

- `delay` (async-delay): GET /delay?ms=10 at c=1000 — async scalability vs blocking workers.
  Implemented in all 13 stacks with idiomatic timers (tokio sleep, Ktor delay, asyncio.sleep,
  Task.Delay, usleep on PHP's 8 FrankenPHP workers). PHP worker-bound (~1.3k rps vs 55–75k
  for async stacks); c=2000 was tried first and PHP degraded across repeated runs, so the
  scenario pins c=1000. Counted in the transport profile group.
- `graphql` (C9 above): implemented in all 13 stacks on canonical libraries — graphql-go (Go),
  async-graphql (Rust), graphql-java (Java/Kotlin), graphql-yoga (Node/Bun/Deno), Strawberry
  (Python), webonyx/graphql-php (PHP), HotChocolate (C#), Absinthe (Elixir). C++ has no canonical
  GraphQL library for its minimal Drogon stack, so it links the real libgraphqlparser
  (facebook/graphql) built from source and walks the AST generically — no string matching.
  Fixed query `link(code:"code-0042") { code url stats { clicks updatedAt link { code stats { clicks } } } }`;
  parsed responses are semantically identical across stacks. PHP/webonyx is the outlier under
  the 512 MiB container cap (schema graph per worker; ~7 rps vs 10–17k elsewhere at the time) —
  accepted as honest ecosystem cost, same philosophy as PHP gRPC = 0.
- `pg_types` (C4 above): implemented in all 13 stacks. GET /pg-types: one query over
  generate_series(1,50) returning 18 typed PG columns (smallint/int/bigint, numeric(14,3),
  real/float8, bool, text/varchar/char(8), uuid, date, timestamp, timestamptz, jsonb,
  int/text arrays, bytea) decoded into native driver types and JSON-encoded under a pinned
  contract (numeric raw scale-preserved, ISO dates, timestamptz UTC `Z`, jsonb compacted
  preserving PG key order, bytea as `\x` hex) — 17207 B byte-identical everywhere
  (sha256 `cfc6ac20…54c8c`). Rust casts numeric via `::text` (postgres-types 0.2 has no
  rust_decimal integration); Elixir casts jsonb via `::text` for key order. Measured
  spread ~×480 (cpp/rust ~11k rps top, php 23 rps degraded-median bottom).
- `range_scan` (C2 above): implemented in all 13 stacks. GET /range?start=&len= over the seeded
  links (zipfian start ids 1..19901, uniform len 1..100, 5% POST /links inserts from a new
  loadgen `-range` mode that validates row count and first id). Byte-identical responses
  (sha256-verified on fixed samples). Measured spread ~×107 (rust/bun-aot ~30k rps top,
  php 282 rps degraded-median bottom).
- `ws_broadcast`: implemented in all stacks (PHP in-process within its side
  processes, so fan-out reaches only same-process subscribers — recorded as-is).
  200 connections, barrier release, each sends one message fanned out to all.
- `static_file`: implemented in all 13 stacks. GET /static.bin serves a 256 KiB
  deterministic file generated to /tmp at startup, streamed from disk per request
  (Go ServeContent, Drogon newFileResponse, aiohttp FileResponse, ASP.NET Results.File,
  Plug send_file, Bun.file, etc.). Byte-identical (sha256-verified) everywhere.
- `latency_floor` (C6 above): implemented for all 13 stacks with no app changes. Loadgen
  `-floor` mode paces a fixed offered rate (1000 rps) on db_read with per-worker slots
  (no burst catch-up); report reads p99 + CPU/req at the floor. PHP degrades below the
  offered rate in the runner (median ~380 rps achieved) as with its other scenarios.
- `grpc_client_stream`: implemented in all stacks except PHP (honest 0, as for all gRPC).
  Proto `Upload(stream Chunk) returns (UploadSummary)`; loadgen `-grpc-client-stream`
  sends 10 chunks n=1..10 per call and validates count=10/sum=55. Go/Python/Java/Kotlin/
  Elixir stubs regenerated (checked-in generated code in those stacks).
- Already in the suite before this research and therefore not candidates: `grpc_unary`,
  `nested` (depth-7 width-4 JSON tree, byte-identical 68,353 B everywhere), `fortunes`
  (byte-identical 908 B, sha256-verified), `compression` (gzip on /large-json only when
  Accept-Encoding: gzip, level 6; loadgen validates Content-Encoding).

Still pending (discussed, not implemented), with the reasoning recorded at discussion time:

| Scenario | Measures | Cost / fairness note |
|---|---|---|
| Plaintext / minimal routing (TFB plaintext, benchmarker GET /) | Pure routing + keep-alive floor with no DB/JSON | Cheap (existing /health-style route); low novelty vs db_read |
| TLS variant (HttpArena json-tls/static-tls, 8gbit) | Handshake CPU (ECDHE + cert verify) + record-layer cost per stack TLS lib | Medium: certs, TLS in loadgen; resumption/ALPN defaults differ per stack — noisy fairness |
| HTTP/2 h2c (HttpArena baseline-h2c/json-h2c) | HTTP/2 framing, HPACK, multiplexing without TLS cost | Support uneven across minimal stacks (Go needs explicit h2c) |
| HTTP/3 (QUIC) (HttpArena baseline-h3/static-h3) | QUIC transport vs TCP+TLS | Expensive; several minimal stacks lack QUIC servers — out-of-scope lean |
| WS echo + pipelined/short-lived echo (HttpArena echo-ws*) | Request-response WS, frame batching, upgrade-handshake churn | Loadgen WS mode exists (tick push); echo needs new mode |
| Limited-conn churn (HttpArena limited-conn) | Accept path: reconnect every N requests vs keep-alive | Loadgen transport variant; partly covered by sweep |
| CRUD cycle / JSON analytics (HttpArena crud/async-db; WFB) | Realistic combined REST + aggregation cost | Larger design surface; async-db ≈ existing db scenarios (see C11) |
| Gateway / production-stack (HttpArena) | Multi-service stack (proxy+auth+cache+server) | Measures architecture, not language — out of scope for this suite |
| Soak / leak endurance (own proposal) | RSS slope + error drift over ~2 min mixed load | Runner mode only, no app changes; operational, not a scored scenario |
| gRPC bidi | Chat RPC shape (completes the gRPC square) | Proto + loadgen modes; PHP already 0 on gRPC generally |
| Slow-client backpressure (own proposal) | Server buffering vs flow control when consumer stalls | Loadgen throttled-reader variant of stream |
| Session lookup (own proposal) | Redis-backed session fetch per request (vs stateless JWT auth) | Cheap endpoint; overlaps cache_read mechanics |
| Large-payload echo, 8gbit-style (HttpArena) | Bulk transfer both directions at paced rate | Cheap endpoint; memory pressure per stack is the signal |

Net assessment from the discussion: the remaining high-value gaps are fortunes-grade
representativeness (SSR, now done), transport security (TLS/h2c, deferred on fairness
noise), and the soak mode (unique, zero app changes). Everything else is either niche
(bidi, backpressure, session) or measures architecture above the language (gateway).
