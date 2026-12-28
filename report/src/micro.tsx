// Returns [body, date] tuple.
import { hbarChart, htmlTable } from "./charts";
import { COLORS, LANGS, LANG_NAMES, MICRO_BENCHES } from "./data";
import { currentLang, esc, fmtFixed, labelDigits, n, t } from "./format";
import enLoc from "../locales/en.json" with { type: "json" };
import ruLoc from "../locales/ru.json" with { type: "json" };
import zhLoc from "../locales/zh.json" with { type: "json" };
import koLoc from "../locales/ko.json" with { type: "json" };
import jaLoc from "../locales/ja.json" with { type: "json" };
import elLoc from "../locales/el.json" with { type: "json" };
import { MICRO_RAW } from "./raw";
import type { TableCell } from "./charts";

type Num = number | null | undefined;

const MICRO_DESCS: Record<string, Record<string, string>> = {
  ru: ruLoc.microDescs as Record<string, string>,
  en: enLoc.microDescs as Record<string, string>,
  zh: zhLoc.microDescs as Record<string, string>,
  ko: koLoc.microDescs as Record<string, string>,
  ja: jaLoc.microDescs as Record<string, string>,
  el: elLoc.microDescs as Record<string, string>,
};

const MICRO_WHY: Record<string, Record<string, string>> = {
  ru: ruLoc.microWhy as Record<string, string>,
  en: enLoc.microWhy as Record<string, string>,
  zh: zhLoc.microWhy as Record<string, string>,
  ko: koLoc.microWhy as Record<string, string>,
  ja: jaLoc.microWhy as Record<string, string>,
  el: elLoc.microWhy as Record<string, string>,
};

function median(vals: ReadonlyArray<number>): number {
  if (!vals.length) throw new Error("median of empty data");
  const s = [...vals].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function mean(vals: ReadonlyArray<number>): number {
  if (!vals.length) throw new Error("mean of empty data");
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

// Population stdev (statistics.pstdev).
function pstdev(vals: ReadonlyArray<number>, m: number): number {
  if (!vals.length) throw new Error("pstdev of empty data");
  return Math.sqrt(vals.reduce((a, v) => a + (v - m) * (v - m), 0) / vals.length);
}

export function buildMicro(): [body: string, date: string] {
  const raw: Record<string, any> | null = MICRO_RAW;
  if (!raw) return ["", ""];
  const med: Record<string, number> = raw.compute?.median_ms ?? {};
  const langs = LANGS.filter((l) => `${l}:fib` in med);
  const date: string = raw.meta?.date ?? "";

  const charts: string[] = [];
  for (const [bench, descRu] of MICRO_BENCHES) {
    const desc = MICRO_DESCS[currentLang]?.[bench] ?? MICRO_DESCS.en[bench] ?? descRu;
    const entries: Array<readonly [string, number, string]> = langs
      .filter((l) => `${l}:${bench}` in med)
      .map((l) => [l, med[`${l}:${bench}`], COLORS[l]] as const)
      .sort((a, b) => a[1] - b[1]);
    const vals = entries.map((e) => e[1]).filter((v) => v > 0);
    const useLog = vals.length > 0 && Math.max(...vals) / Math.min(...vals) > 30;
    const digits = labelDigits(
      entries.map((e) => e[1]),
      2,
      1,
    );
    charts.push(
      hbarChart(bench, desc + (useLog ? t("micro001") : ""), entries, {
        fmt: (v) => n(v, digits),
        log: useLog,
        unit: " ms",
        rowH: 22,
        labelW: 58,
        tipDesc: MICRO_WHY[currentLang]?.[bench] ?? MICRO_WHY.en[bench] ?? desc,
      }),
    );
  }
  const grid = charts.join("");

  const rows: TableCell[][] = MICRO_BENCHES.map(([bench]) => [
    bench,
    ...langs.map((l) => med[`${l}:${bench}`] ?? null),
  ]);
  const table = htmlTable([t("micro002"), ...langs], rows, {
    best: "min",
    fmt: (v) => n(v, 1),
  });

  // checksums
  const checksums = new Map<string, Map<string, Set<string>>>();
  for (const [lang, runs] of Object.entries<any>(raw.compute?.raw ?? {})) {
    if (!runs) continue;
    for (const run of runs) {
      for (const row of run) {
        if (!checksums.has(row.bench)) checksums.set(row.bench, new Map());
        const byLang = checksums.get(row.bench) as Map<string, Set<string>>;
        if (!byLang.has(lang)) byLang.set(lang, new Set());
        (byLang.get(lang) as Set<string>).add(String(row.checksum));
      }
    }
  }
  let allBenches = new Set(Object.keys(med).map((k) => k.slice(k.indexOf(":") + 1)));
  if (!allBenches.size) allBenches = new Set(checksums.keys());
  let ok = 0;
  for (const b of allBenches) {
    const byLang = checksums.get(b);
    if (!byLang) continue;
    const union = new Set<string>();
    for (const s of byLang.values()) for (const v of s) union.add(v);
    if (
      [...byLang.values()].every((v) => v.size === 1) &&
      union.size === 1 &&
      byLang.size === langs.filter((l) => `${l}:${b}` in med).length
    )
      ok++;
  }
  const total = allBenches.size;
  const checksumBadge =
    total && ok === total
      ? `<span class="badge ok">${t("micro003")}: ${ok}/${total}</span>`
      : `<span class="badge bad">${t("micro004")}: ${ok}/${total}</span>`;

  const hf = raw.hyperfine || {};
  const results: any[] = hf.results || [];
  const hfRows: TableCell[][] = [];
  const hfEntries: Array<readonly [string, number, string]> = [];
  const hfStats = new Map<string, [number, number, number | null, number | null]>();
  if (results.length) {
    const byName = new Map<string, any>();
    for (const item of results) {
      const name = item.name || "";
      if (LANGS.includes(name)) byName.set(name, item);
    }
    for (const l of langs) {
      const item = byName.get(l);
      if (!item) continue;
      const ms: any[] = item.measurements || [];
      const walls = ms.map((m) => m?.time_wall_clock?.value).filter((v): v is number => v !== null && v !== undefined);
      const cpus = ms.map((m) => m?.time_cpu?.value).filter((v): v is number => v !== null && v !== undefined);
      const rsss = ms
        .map((m) => m?.memory_peak_resident?.value)
        .filter((v): v is number => v !== null && v !== undefined);
      const wallMean = walls.length ? mean(walls) : null;
      const wallSd = walls.length > 1 ? pstdev(walls, wallMean as number) : 0.0;
      const cpuMean = cpus.length ? mean(cpus) : null;
      const rss = rsss.length ? Math.max(...rsss) / (1024 * 1024) : null;
      const cores = cpuMean !== null && wallMean ? cpuMean / wallMean : null;
      hfRows.push([
        l,
        [wallMean, n(wallMean, 3)],
        [wallSd, n(wallSd, 3)],
        [cpuMean, n(cpuMean, 3)],
        cores !== null ? [cores, n(cores, 2)] : "—",
        [rss, n(rss, 1)],
      ]);
      if (wallMean !== null) {
        hfEntries.push([l, wallMean, COLORS[l]]);
        hfStats.set(l, [wallMean, wallSd, rss, cores]);
      }
    }
  }
  hfEntries.sort((a, b) => a[1] - b[1]);
  const hfChart = hfEntries.length
    ? hbarChart(t("micro005"), t("micro006"), hfEntries, { fmt: (v) => n(v, 3), unit: " s", tipDesc: t("micro006") })
    : "";
  const hfTable = hfRows.length
    ? htmlTable([t("micro007"), t("micro008"), t("micro009"), t("micro010"), t("micro011"), t("micro012")], hfRows, {
        colBest: [null, "min", "min", "min", "min", "min"],
      })
    : "";

  function ranked(bench: string, unit = "", digits = 1): string {
    const vals: Array<[string, number]> = langs
      .filter((l) => `${l}:${bench}` in med)
      .map((l) => [l, med[`${l}:${bench}`]] as [string, number])
      .sort((a, b) => a[1] - b[1]);
    const groups: Array<[string, string[]]> = [];
    for (const [l, v] of vals) {
      const shown = n(v, digits);
      if (groups.length && groups[groups.length - 1][0] === shown) {
        groups[groups.length - 1][1].push(l);
      } else {
        groups.push([shown, [l]]);
      }
    }
    return groups.map(([shown, ls]) => `${ls.map((l) => LANG_NAMES[l]).join("/")} ${shown}${unit}`).join(" → ");
  }

  const leaderGroups: Array<[string[], Array<[string, number]>]> = [];
  const leaderIdx = new Map<string, number>();
  for (const [bench] of MICRO_BENCHES) {
    const vals = new Map<string, number>();
    for (const l of langs) {
      const v = med[`${l}:${bench}`];
      if (typeof v === "number" && Number.isFinite(v)) vals.set(l, v);
    }
    if (!vals.size) continue;
    const lo = Math.min(...vals.values());
    const w = langs.filter((l) => vals.get(l) === lo);
    const key = w.join("\u0000");
    if (!leaderIdx.has(key)) {
      leaderIdx.set(key, leaderGroups.length);
      leaderGroups.push([w, []]);
    }
    leaderGroups[leaderIdx.get(key) as number][1].push([bench, lo]);
  }
  const leadersTxt = leaderGroups
    .map(
      ([w, items]) =>
        `<b>${w.map((l) => LANG_NAMES[l]).join("/")}</b> — ` + items.map(([b, v]) => `${b} (${n(v, 1)})`).join(", "),
    )
    .join("; ");

  const hfOrder = [...hfStats.keys()].sort((a, b) => (hfStats.get(a) as any)[0] - (hfStats.get(b) as any)[0]);
  let hfWallTxt = "";
  if (hfOrder.length) {
    const topWall = (hfStats.get(hfOrder[0]) as any)[0] as number;
    const wallWins = hfOrder.filter((l) => (hfStats.get(l) as any)[0] === topWall);
    hfWallTxt = t(
      "micro013",
      wallWins.map((l) => LANG_NAMES[l]).join("/"),
      n(topWall, 3),
      n((hfStats.get(wallWins[0]) as any)[2], 1),
    );
    const parts: string[] = [];
    for (const l of hfOrder) {
      if (wallWins.includes(l)) continue;
      const [w, sd, rss] = hfStats.get(l) as [number, number, number | null, number | null];
      const sdNote = sd >= 0.05 ? ` (stddev ${n(sd, 3)})` : "";
      parts.push(`<b>${LANG_NAMES[l]}</b> ${n(w, 3)} s / ${n(rss, 1)} MiB${sdNote}`);
    }
    if (parts.length) hfWallTxt += "; " + parts.join("; ");
    hfWallTxt += ".";
  }

  const coresBy: Array<[string, number]> = [...hfStats.entries()]
    .filter(([, v]) => (v[3] || 0) > 0)
    .map(([l, v]) => [l, v[3] as number] as [string, number])
    .sort((a, b) => b[1] - a[1]);
  const coresTxt = coresBy.length ? coresBy.map(([l, v]) => `${LANG_NAMES[l]} ${n(v, 2)}`).join(", ") : "—";
  const envNote = raw.meta?.docker ? t("micro028") : t("micro029");
  const pyHash: Num = med["python:hash"];
  const anomalyTxt = t(
    "micro014",
    n(med["bun:hash"], 1),
    envNote,
    n(med["go:regex"], 1),
    pyHash !== null && pyHash !== undefined ? n(pyHash / 1000, 1) : "—",
    n(med["php:sha256"], 1),
    ok,
    total,
    langs.length,
  );

  const brotliSizes = new Map<string, number>();
  const gzipSizes = new Map<string, number>();
  for (const lang of langs) {
    const runs: any[] = raw.compute?.raw?.[lang] || [];
    if (runs.length) {
      for (const row of runs[0]) {
        if (row.bench === "brotli" && typeof row.size === "number") brotliSizes.set(lang, Math.trunc(row.size));
        if (row.bench === "gzip" && typeof row.size === "number") gzipSizes.set(lang, Math.trunc(row.size));
      }
    }
  }

  const microShort: string[] = [];
  if (hfOrder.length) {
    const bestL = hfOrder[0];
    const worstL = hfOrder[hfOrder.length - 1];
    // First key wins ties (insertion order).
    let cpuL = hfOrder[0];
    for (const l of hfStats.keys()) if ((hfStats.get(l) as any)[3] > (hfStats.get(cpuL) as any)[3]) cpuL = l;
    let rssL = hfOrder[0];
    for (const l of hfStats.keys())
      if (((hfStats.get(l) as any)[2] || 0) > ((hfStats.get(rssL) as any)[2] || 0)) rssL = l;
    microShort.push(
      t(
        "micro015",
        LANG_NAMES[bestL],
        n((hfStats.get(bestL) as any)[0], 3),
        n((hfStats.get(bestL) as any)[2], 1),
        LANG_NAMES[worstL],
        n((hfStats.get(worstL) as any)[0], 3),
        LANG_NAMES[cpuL],
        n((hfStats.get(cpuL) as any)[3], 2),
        LANG_NAMES[rssL],
        n((hfStats.get(rssL) as any)[2], 1),
      ),
    );
  }
  const leadersShort = leaderGroups
    .map(([w, items]) => `<b>${w.map((x) => LANG_NAMES[x]).join("/")}</b> — ${items.map(([b]) => b).join(", ")}`)
    .join("; ");
  if (leadersShort) {
    microShort.push(t("micro016", leadersShort));
  }

  function sizeGroups(sizes: Map<string, number>, unit: string): string {
    const bySize = new Map<number, string[]>();
    for (const [l, sz] of sizes) {
      if (!bySize.has(sz)) bySize.set(sz, []);
      (bySize.get(sz) as string[]).push(l);
    }
    const parts: string[] = [];
    for (const sz of [...bySize.keys()].sort((a, b) => a - b)) {
      const ls = langs.filter((l) => (bySize.get(sz) as string[]).includes(l));
      parts.push(`${ls.map((l) => LANG_NAMES[l]).join("/")} — ${n(sz, 0)} ${unit}`);
    }
    return parts.join("; ");
  }

  if (brotliSizes.size && langs.some((l) => `${l}:brotli` in med)) {
    const gzUnit = t("micro026");
    const msUnit = t("micro027");
    const gzClause = gzipSizes.size ? t("micro024", sizeGroups(gzipSizes, gzUnit)) : "";
    const gzTimeClause = gzipSizes.size ? t("micro025", ranked("gzip", msUnit)) : "";
    microShort.push(t("micro023", sizeGroups(brotliSizes, gzUnit), gzClause, ranked("brotli", msUnit), gzTimeClause));
  }
  microShort.push(t("micro017", n(med["bun:hash"], 1), envNote, n(med["go:regex"], 1), ok, total, langs.length));

  const computeRaw: Record<string, any> = raw.compute?.raw ?? {};
  const spreadRows: string[][] = [];
  let nRuns = 0;
  for (const l of langs) {
    const runs: any[] = computeRaw[l] || [];
    nRuns = Math.max(nRuns, runs.length);
    const per: Array<[number, string]> = [];
    for (const [bench] of MICRO_BENCHES) {
      const vals: number[] = [];
      for (const run of runs)
        for (const row of run) if (row.bench === bench && Number(row.ms ?? 0) > 0) vals.push(Number(row.ms));
      if (vals.length >= 2) {
        const m = median(vals);
        per.push([((Math.max(...vals) - Math.min(...vals)) / m) * 100.0, bench]);
      }
    }
    if (per.length) {
      const medS = median(per.map((p) => p[0]));
      // Tuple order: spread first, bench name breaks ties.
      let worst = per[0];
      for (const p of per) if (p[0] > worst[0] || (p[0] === worst[0] && p[1] > worst[1])) worst = p;
      spreadRows.push([l, fmtFixed(medS, 1), `${fmtFixed(worst[0], 1)} (${worst[1]})`]);
    }
  }
  spreadRows.sort((a, b) => Number(b[1]) - Number(a[1]));
  let spreadHtml = "";
  if (spreadRows.length) {
    const spreadTable = htmlTable([t("micro018"), t("micro019"), t("micro020")], spreadRows);
    spreadHtml =
      `<h3 id="micro-spread">${t("micro021")} <span class="hint">` +
      t("micro022", nRuns) +
      `</span></h3>\n  ${spreadTable}`;
  }

  let body: string;
  if (currentLang === "en") {
    body = (
      <section id="micro" class="tab-panel">
        <h2>Micro / CLI (CPU only)</h2>
        <p class="lead">
          {MICRO_BENCHES.length} identical workloads, the same input; each language lives in{" "}
          <code>{"micro/compute/&lt;lang&gt;/"}</code>. Median of {nRuns} runs, hyperfine — process-level metrics. Date:{" "}
          {esc(date)}. {checksumBadge}
        </p>
        <p class="lead">
          NDJSON: file <code>data/events.ndjson</code> — 850,000 lines (65.34 MiB by the spec format; checksum{" "}
          <code>738462:313846546141:922703641</code> identical across all {langs.length}).
        </p>
        <h3 id="micro-workloads">
          Workloads — median ms <span class="hint">(lower is better)</span>
        </h3>
        <div class="grid two">{grid}</div>
        {table}
        {spreadHtml}
        <h3 id="micro-hf">Process-level (hyperfine)</h3>
        <div class="grid two">
          {hfChart}
          {hfTable}
        </div>
        <div class="notes-card">
          <h3>What stands out</h3>
          <ul class="notes">
            {microShort.map((b) => (
              <li>{b}</li>
            ))}
          </ul>
          <details class="fold">
            <summary>Full details and all numbers</summary>
            <ul class="notes">
              <li>{hfWallTxt}</li>
              <li>
                <b>Process CPU utilization</b> (CPU mean / wall mean, cores; hyperfine): {coresTxt}. ≈1 — one thread;{" "}
                {"&gt;1"} — JIT compilation, GC and background threads (e.g. Java).
              </li>
              <li>Workload leaders differ: {leadersTxt}.</li>
              <li>
                <b>NDJSON stream</b> (actually 850k lines ≈ 65.34 MiB by the spec generator; checksum
                `738462:313846546141:922703641` is identical across all {langs.length}; the spec's claimed
                `...5792108...706019` does not match this generator): {ranked("ndjson", " ms")}. The file is never read
                whole: streaming line parser + JSON.
              </li>
              <li>
                <b>Ed25519 sign+verify ×10k</b> (signature checksum 1830844481): {ranked("ed25519", " ms")}.
              </li>
              <li>
                <b>Vector dot</b> (4M float64): {ranked("dot", " ms")}. <b>LRU</b> (500k): {ranked("lru", " ms")}.
              </li>
              <li>
                <b>MessagePack</b> (200k): {ranked("msgpack")}. <b>100k tasks</b>: {ranked("spawn")}.
              </li>
              <li>{anomalyTxt}</li>
              <li>
                Each language runs one thread here — this is a pure CPU/CLI measurement, not HTTP load (see the section
                above).
              </li>
            </ul>
          </details>
        </div>
      </section>
    ) as string;
  } else if (currentLang === "zh") {
    body = (
      <section id="micro" class="tab-panel">
        <h2>微基准 / CLI（仅 CPU）</h2>
        <p class="lead">
          {MICRO_BENCHES.length} 个相同负载，相同输入；每种语言位于 <code>{"micro/compute/&lt;lang&gt;/"}</code>.
          中位数，{nRuns} 次运行，hyperfine — 进程级指标。日期： {esc(date)}. {checksumBadge}
        </p>
        <p class="lead">
          NDJSON：文件 <code>data/events.ndjson</code> — 850,000 行（按规范格式 65.34 MiB；校验和{" "}
          <code>738462:313846546141:922703641</code> 在全部 {langs.length} 种语言中一致）。
        </p>
        <h3 id="micro-workloads">
          各负载 — 中位数，毫秒 <span class="hint">（越低越好）</span>
        </h3>
        <div class="grid two">{grid}</div>
        {table}
        {spreadHtml}
        <h3 id="micro-hf">进程级指标 (hyperfine)</h3>
        <div class="grid two">
          {hfChart}
          {hfTable}
        </div>
        <div class="notes-card">
          <h3>要点</h3>
          <ul class="notes">
            {microShort.map((b) => (
              <li>{b}</li>
            ))}
          </ul>
          <details class="fold">
            <summary>完整细节与全部数字</summary>
            <ul class="notes">
              <li>{hfWallTxt}</li>
              <li>
                <b>进程 CPU 利用率</b>（CPU 均值 / wall 均值，核数；hyperfine）： {coresTxt}. ≈1 — 单线程； {"&gt;1"} —
                JIT 编译、GC 与后台线程（例如 Java）。
              </li>
              <li>各负载领先者不同： {leadersTxt}.</li>
              <li>
                <b>NDJSON 流</b>（实际上 850k 行 ≈ 65.34 MiB，按规范生成器；校验和 `738462:313846546141:922703641`
                在全部 {langs.length} 种语言中一致；规范声称的 `...5792108...706019` 与本生成器不符）：{" "}
                {ranked("ndjson", " ms")}. 文件从不整体读取 流式逐行解析 + JSON。
              </li>
              <li>
                <b>Ed25519 签名+验证 ×10k</b>（签名校验和 1830844481）： {ranked("ed25519", " ms")}.
              </li>
              <li>
                <b>向量点积</b>（4M float64）： {ranked("dot", " ms")}. <b>LRU</b> (500k): {ranked("lru", " ms")}.
              </li>
              <li>
                <b>MessagePack</b>（200k）： {ranked("msgpack")}. <b>100k 任务</b>： {ranked("spawn")}.
              </li>
              <li>{anomalyTxt}</li>
              <li>每种语言在此使用单个线程 — 这是纯 CPU/CLI 测量，不是 HTTP 负载（见上节） 。</li>
            </ul>
          </details>
        </div>
      </section>
    ) as string;
  } else if (currentLang === "ko") {
    body = (
      <section id="micro" class="tab-panel">
        <h2>마이크로벤치마크 / CLI (CPU 전용)</h2>
        <p class="lead">
          {MICRO_BENCHES.length}개의 동일한 워크로드, 동일한 입력; 각 언어는{" "}
          <code>{"micro/compute/&lt;lang&gt;/"}</code>에 있습니다. {nRuns}회 실행의 중앙값, hyperfine — 프로세스 수준
          지표. 날짜: {esc(date)}. {checksumBadge}
        </p>
        <p class="lead">
          NDJSON: 파일 <code>data/events.ndjson</code> — 850,000줄 (사양 형식 기준 65.34 MiB; 체크섬{" "}
          <code>738462:313846546141:922703641</code>은(는) {langs.length}개 전체에서 동일합니다).
        </p>
        <h3 id="micro-workloads">
          워크로드 — 중앙값, ms <span class="hint">(낮을수록 좋음)</span>
        </h3>
        <div class="grid two">{grid}</div>
        {table}
        {spreadHtml}
        <h3 id="micro-hf">프로세스 수준 (hyperfine)</h3>
        <div class="grid two">
          {hfChart}
          {hfTable}
        </div>
        <div class="notes-card">
          <h3>주목할 점</h3>
          <ul class="notes">
            {microShort.map((b) => (
              <li>{b}</li>
            ))}
          </ul>
          <details class="fold">
            <summary>전체 세부 정보와 모든 수치</summary>
            <ul class="notes">
              <li>{hfWallTxt}</li>
              <li>
                <b>프로세스 CPU 사용률</b> (CPU 평균 / wall 평균, 코어; hyperfine): {coresTxt}. ≈1 — 단일 스레드;{" "}
                {"&gt;1"} — JIT 컴파일, GC 및 백그라운드 스레드(예: Java).
              </li>
              <li>워크로드별 리더는 다릅니다: {leadersTxt}.</li>
              <li>
                <b>NDJSON 스트림</b> (실제로는 850k줄 ≈ 사양 생성기 기준 65.34 MiB; 체크섬
                `738462:313846546141:922703641`은(는) {langs.length}개 전체에서 동일하며, 사양에서 주장하는
                `...5792108...706019`는 이 생성기와 일치하지 않습니다): {ranked("ndjson", " ms")}. 파일은 통째로 읽지
                않습니다: 스트리밍 줄 파서 + JSON.
              </li>
              <li>
                <b>Ed25519 서명+검증 ×10k</b> (서명 체크섬 1830844481): {ranked("ed25519", " ms")}.
              </li>
              <li>
                <b>벡터 내적</b> (4M float64): {ranked("dot", " ms")}. <b>LRU</b> (500k): {ranked("lru", " ms")}.
              </li>
              <li>
                <b>MessagePack</b> (200k): {ranked("msgpack")}. <b>100k 태스크</b>: {ranked("spawn")}.
              </li>
              <li>{anomalyTxt}</li>
              <li>
                각 언어는 여기서 단일 스레드로 실행됩니다 — 이는 순수 CPU/CLI 측정이며, HTTP 부하가 아닙니다(위 섹션
                참조).
              </li>
            </ul>
          </details>
        </div>
      </section>
    ) as string;
  } else if (currentLang === "ja") {
    body = (
      <section id="micro" class="tab-panel">
        <h2>マイクロベンチマーク / CLI（CPUのみ）</h2>
        <p class="lead">
          {MICRO_BENCHES.length} 件の同一ワークロード、同じ入力；各言語は <code>{"micro/compute/&lt;lang&gt;/"}</code>{" "}
          にあります。{nRuns} 回実行の中央値、hyperfine — プロセスレベルの指標。日付： {esc(date)}. {checksumBadge}
        </p>
        <p class="lead">
          NDJSON：ファイル <code>data/events.ndjson</code> — 850,000 行（仕様形式で 65.34 MiB；チェックサム{" "}
          <code>738462:313846546141:922703641</code> は {langs.length} 件すべてで同一）。
        </p>
        <h3 id="micro-workloads">
          ワークロード — 中央値、ms <span class="hint">（低いほど良い）</span>
        </h3>
        <div class="grid two">{grid}</div>
        {table}
        {spreadHtml}
        <h3 id="micro-hf">プロセスレベル (hyperfine)</h3>
        <div class="grid two">
          {hfChart}
          {hfTable}
        </div>
        <div class="notes-card">
          <h3>注目点</h3>
          <ul class="notes">
            {microShort.map((b) => (
              <li>{b}</li>
            ))}
          </ul>
          <details class="fold">
            <summary>詳細とすべての数値</summary>
            <ul class="notes">
              <li>{hfWallTxt}</li>
              <li>
                <b>プロセス CPU 使用率</b>（CPU 平均 / wall 平均、コア；hyperfine）：{coresTxt}. ≈1 — 単一スレッド；{" "}
                {"&gt;1"} — JIT コンパイル、GC、およびバックグラウンドスレッド（例：Java）。
              </li>
              <li>ワークロードのリーダーは異なります：{leadersTxt}.</li>
              <li>
                <b>NDJSON ストリーム</b>（実際には 850k 行 ≈ 仕様の生成器で 65.34 MiB；チェックサム
                `738462:313846546141:922703641` は {langs.length} 件すべてで同一であり、仕様が主張する
                `...5792108...706019` はこの生成器と一致しません）：{ranked("ndjson", " ms")}.
                ファイルは丸ごと読み込まれません：ストリーミング行パーサー + JSON。
              </li>
              <li>
                <b>Ed25519 署名+検証 ×10k</b>（署名チェックサム 1830844481）：{ranked("ed25519", " ms")}.
              </li>
              <li>
                <b>ベクトル内積</b>（4M float64）：{ranked("dot", " ms")}. <b>LRU</b> (500k): {ranked("lru", " ms")}.
              </li>
              <li>
                <b>MessagePack</b>（200k）：{ranked("msgpack")}. <b>100k タスク</b>：{ranked("spawn")}.
              </li>
              <li>{anomalyTxt}</li>
              <li>
                各言語はここでは単一スレッドで実行されます — これは純粋な CPU/CLI 測定であり、HTTP
                負荷ではありません（上のセクション参照）。
              </li>
            </ul>
          </details>
        </div>
      </section>
    ) as string;
  } else if (currentLang === "el") {
    body = (
      <section id="micro" class="tab-panel">
        <h2>Μικρομετρήσεις / CLI (μόνο CPU)</h2>
        <p class="lead">
          {MICRO_BENCHES.length} πανομοιότυπα workloads, με την ίδια είσοδο· κάθε γλώσσα βρίσκεται στο{" "}
          <code>{"micro/compute/&lt;lang&gt;/"}</code>. Διάμεσος {nRuns} εκτελέσεων, hyperfine — μετρήσεις σε επίπεδο
          διεργασίας. Ημερομηνία: {esc(date)}. {checksumBadge}
        </p>
        <p class="lead">
          NDJSON: αρχείο <code>data/events.ndjson</code> — 850,000 γραμμές (65.34 MiB σύμφωνα με τη μορφή της
          προδιαγραφής· checksum <code>738462:313846546141:922703641</code> πανομοιότυπο και στις {langs.length}).
        </p>
        <h3 id="micro-workloads">
          Φόρτοι εργασίας — διάμεσος, ms <span class="hint">(χαμηλότερο είναι καλύτερο)</span>
        </h3>
        <div class="grid two">{grid}</div>
        {table}
        {spreadHtml}
        <h3 id="micro-hf">Σε επίπεδο διεργασίας (hyperfine)</h3>
        <div class="grid two">
          {hfChart}
          {hfTable}
        </div>
        <div class="notes-card">
          <h3>Τι ξεχωρίζει</h3>
          <ul class="notes">
            {microShort.map((b) => (
              <li>{b}</li>
            ))}
          </ul>
          <details class="fold">
            <summary>Πλήρεις λεπτομέρειες και όλοι οι αριθμοί</summary>
            <ul class="notes">
              <li>{hfWallTxt}</li>
              <li>
                <b>Χρήση CPU διεργασίας</b> (μέσος CPU / μέσος χρόνος τοίχου, πυρήνες· hyperfine): {coresTxt}. ≈1 — ένα
                νήμα· {"&gt;1"} — μεταγλώττιση JIT, συλλογή απορριμμάτων (GC) και νήματα παρασκηνίου (π.χ. Java).
              </li>
              <li>Οι επικεφαλής ανά φόρτο εργασίας διαφέρουν: {leadersTxt}.</li>
              <li>
                <b>Ροή NDJSON</b> (στην πραγματικότητα 850k γραμμές ≈ 65.34 MiB από τον δημιουργό της προδιαγραφής· το
                checksum `738462:313846546141:922703641` είναι πανομοιότυπο και στις {langs.length}· το
                `...5792108...706019` που αναφέρει η προδιαγραφή δεν συμφωνεί με αυτόν τον δημιουργό):{" "}
                {ranked("ndjson", " ms")}. Το αρχείο δεν διαβάζεται ποτέ ολόκληρο: αναλυτής γραμμών με ροή + JSON.
              </li>
              <li>
                <b>Ed25519 υπογραφή+επαλήθευση ×10k</b> (checksum υπογραφής 1830844481): {ranked("ed25519", " ms")}.
              </li>
              <li>
                <b>Εσωτερικό γινόμενο διανύσματος</b> (4M float64): {ranked("dot", " ms")}. <b>LRU</b> (500k):{" "}
                {ranked("lru", " ms")}.
              </li>
              <li>
                <b>MessagePack</b> (200k): {ranked("msgpack")}. <b>100k εργασίες</b>: {ranked("spawn")}.
              </li>
              <li>{anomalyTxt}</li>
              <li>
                Κάθε γλώσσα εκτελείται εδώ με ένα νήμα — αυτή είναι μια καθαρή μέτρηση CPU/CLI, όχι φόρτος HTTP (βλ. την
                παραπάνω ενότητα).
              </li>
            </ul>
          </details>
        </div>
      </section>
    ) as string;
  } else if (currentLang === "es") {
    body = (
      <section id="micro" class="tab-panel">
        <h2>Micro / CLI (solo CPU)</h2>
        <p class="lead">
          {MICRO_BENCHES.length} cargas de trabajo idénticas, la misma entrada; cada lenguaje vive en{" "}
          <code>{"micro/compute/&lt;lang&gt;/"}</code>. Mediana de {nRuns} ejecuciones, hyperfine: métricas a nivel de proceso. Fecha:{" "}
          {esc(date)}. {checksumBadge}
        </p>
        <p class="lead">
          NDJSON: archivo <code>data/events.ndjson</code> — 850,000 líneas (65.34 MiB según el formato de la especificación; checksum{" "}
          <code>738462:313846546141:922703641</code> idéntico en los {langs.length}).
        </p>
        <h3 id="micro-workloads">
          Cargas de trabajo — mediana, ms <span class="hint">(menor es mejor)</span>
        </h3>
        <div class="grid two">{grid}</div>
        {table}
        {spreadHtml}
        <h3 id="micro-hf">A nivel de proceso (hyperfine)</h3>
        <div class="grid two">
          {hfChart}
          {hfTable}
        </div>
        <div class="notes-card">
          <h3>Lo que destaca</h3>
          <ul class="notes">
            {microShort.map((b) => (
              <li>{b}</li>
            ))}
          </ul>
          <details class="fold">
            <summary>Detalles completos y todas las cifras</summary>
            <ul class="notes">
              <li>{hfWallTxt}</li>
              <li>
                <b>Utilización de CPU del proceso</b> (media de CPU / media wall, núcleos; hyperfine): {coresTxt}. ≈1: un hilo;{" "}
                {"&gt;1"} — compilación JIT, GC e hilos en segundo plano (p. ej. Java).
              </li>
              <li>Los líderes por carga de trabajo difieren: {leadersTxt}.</li>
              <li>
                <b>Flujo NDJSON</b> (en realidad 850k líneas ≈ 65.34 MiB según el generador de la especificación; el checksum
                `738462:313846546141:922703641` es idéntico en los {langs.length}; el declarado en la especificación
                `...5792108...706019` no coincide con este generador): {ranked("ndjson", " ms")}. El archivo nunca se lee
                completo: analizador de líneas en flujo continuo + JSON.
              </li>
              <li>
                <b>Ed25519 firma+verificación ×10k</b> (checksum de la firma 1830844481): {ranked("ed25519", " ms")}.
              </li>
              <li>
                <b>Producto escalar vectorial</b> (4M float64): {ranked("dot", " ms")}. <b>LRU</b> (500k): {ranked("lru", " ms")}.
              </li>
              <li>
                <b>MessagePack</b> (200k): {ranked("msgpack")}. <b>100k tareas</b>: {ranked("spawn")}.
              </li>
              <li>{anomalyTxt}</li>
              <li>
                Cada lenguaje ejecuta un hilo aquí: esto es una medición pura de CPU/CLI, no carga HTTP (véase la sección
                anterior).
              </li>
            </ul>
          </details>
        </div>
      </section>
    ) as string;
  } else {
    body = (
      <section id="micro" class="tab-panel">
        <h2>Микробенчмарки / CLI (только CPU)</h2>
        <p class="lead">
          {MICRO_BENCHES.length} одинаковых нагрузок, один и тот же ввод; каждый язык в своей папке{" "}
          <code>{"micro/compute/&lt;lang&gt;/"}</code>. Медиана {nRuns} запусков, hyperfine — процессные метрики. Дата:{" "}
          {esc(date)}. {checksumBadge}
        </p>
        <p class="lead">
          NDJSON: файл <code>data/events.ndjson</code> — 850 000 строк (65.34 MiB по формату из спецификации; checksum{" "}
          <code>738462:313846546141:922703641</code> одинаков у всех {langs.length}).
        </p>
        <h3 id="micro-workloads">
          Нагрузки — медиана, мс <span class="hint">(меньше — лучше)</span>
        </h3>
        <div class="grid two">{grid}</div>
        {table}
        {spreadHtml}
        <h3 id="micro-hf">Процессные метрики (hyperfine)</h3>
        <div class="grid two">
          {hfChart}
          {hfTable}
        </div>
        <div class="notes-card">
          <h3>Что видно</h3>
          <ul class="notes">
            {microShort.map((b) => (
              <li>{b}</li>
            ))}
          </ul>
          <details class="fold">
            <summary>Полные детали и все цифры</summary>
            <ul class="notes">
              <li>{hfWallTxt}</li>
              <li>
                <b>Утилизация CPU процесса</b> (среднее CPU / среднее время выполнения, ядра; hyperfine): {coresTxt}. ≈1
                — один поток; {"&gt;1"} — JIT-компиляция, GC и фоновые потоки (например Java).
              </li>
              <li>Лидеры по нагрузкам разные: {leadersTxt}.</li>
              <li>
                <b>Поток NDJSON</b> (фактически 850 тыс. строк ≈ 65.34 MiB по генератору из спецификации; checksum
                `738462:313846546141:922703641` одинаков у всех {langs.length}; заявленный в спецификации
                `...5792108...706019` с этим генератором не сходится): {ranked("ndjson", " мс")}. Файл не читается
                целиком: потоковый построчный разбор + JSON.
              </li>
              <li>
                <b>Ed25519: подпись и проверка ×10 тыс.</b> (checksum подписи 1830844481): {ranked("ed25519", " мс")}.
              </li>
              <li>
                <b>Скалярное произведение</b> (4 млн float64): {ranked("dot", " мс")}. <b>LRU-кэш</b> (500 тыс.):{" "}
                {ranked("lru", " мс")}.
              </li>
              <li>
                <b>MessagePack</b> (200 тыс.): {ranked("msgpack")}. <b>100 тыс. задач</b>: {ranked("spawn")}.
              </li>
              <li>{anomalyTxt}</li>
              <li>Один поток на язык здесь — чистый CPU/CLI-замер; HTTP-нагрузка — в секции выше.</li>
            </ul>
          </details>
        </div>
      </section>
    ) as string;
  }
  return [body, date];
}
