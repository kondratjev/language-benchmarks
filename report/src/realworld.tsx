// Realworld section builder.
import { curToken, esc, fmtFixed, labelDigits, localizeNotes, moneyHtml, n, t, currentLang } from "./format";
import {
  compositeAxesChart,
  groupedLatencyChart,
  groupedPostChart,
  hbarChart,
  htmlTable,
  lineChart,
  scatterChart,
  stackedMemChart,
  tailHeatmap,
} from "./charts";
import { COST_PROVIDERS, costComponents, costComputePer1m, costPer1m, ptext } from "./cost";
import {
  COLORS,
  LANGS,
  LANG_NAMES,
  SCENARIOS,
  SCENARIO_DESC_EN,
  SCENARIO_GROUPS,
  SCENARIO_DESC_ZH,
  SCENARIO_GROUP_TITLE_ZH,
  SCENARIO_TITLE_ZH,
  SCENARIO_TITLE_RU,
  SCENARIO_TITLE_KO,
  SCENARIO_DESC_KO,
  SCENARIO_GROUP_TITLE_KO,
  SCENARIO_TITLE_JA,
  SCENARIO_DESC_JA,
  SCENARIO_GROUP_TITLE_JA,
  SCENARIO_GROUP_TITLE_EL,
  SCENARIO_GROUP_TITLE_ES,
  SCENARIO_TITLE_EL,
  SCENARIO_DESC_EL,
  SCENARIO_WHY_RU,
  SCENARIO_WHY_EN,
  SCENARIO_WHY_EL,
  SCENARIO_WHY_ZH,
  SCENARIO_WHY_KO,
  SCENARIO_WHY_JA,
  SCENARIO_TITLE_ES,
  SCENARIO_DESC_ES,
  SCENARIO_WHY_ES,
} from "./data";
import { MICRO_RAW, RW_RAW } from "./raw";
import type { TableCell } from "./charts";

// SCENARIO_GROUPS in data.json is [id, ru, en, names[]] (data.ts type is lossy).
const GROUPS = SCENARIO_GROUPS as unknown as [string, string, string, string[]][];
const GROUP_OF: Record<string, [string, string, string]> = {};
const SCEN_ORDER: Record<string, number> = {};
GROUPS.forEach((g, gi) => {
  g[3].forEach((name) => {
    GROUP_OF[name] = [g[0], g[1], g[2]];
    // name -> group index, so the stable sort keeps SCENARIOS order within a group.
    SCEN_ORDER[name] = gi;
  });
});

function medianSorted(vals: number[]): number {
  const s = [...vals].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
// Neumaier compensated summation for bit-exact float sums.
function floatSumCompensated(vals: readonly number[]): number {
  let fsum = 0;
  let csum = 0;
  for (const x of vals) {
    const t = fsum + x;
    if (Math.abs(fsum) >= Math.abs(x)) csum += fsum - t + x;
    else csum += x - t + fsum;
    fsum = t;
  }
  return fsum + csum;
}
function meanCompensated(vals: number[]): number {
  // statistics.mean is exact; compensated sum matches it on this data.
  return floatSumCompensated(vals) / vals.length;
}
// max/min with key: first wins ties.
function maxBy<T>(arr: readonly T[], key: (x: T) => number): T {
  let best = arr[0];
  for (const x of arr) if (key(x) > key(best)) best = x;
  return best;
}
function minBy<T>(arr: readonly T[], key: (x: T) => number): T {
  let best = arr[0];
  for (const x of arr) if (key(x) < key(best)) best = x;
  return best;
}
// Tuple sort on (value, lang): value then lang lexicographic.
function tupleCmp(a: readonly [number, string], b: readonly [number, string]): number {
  if (a[0] < b[0]) return -1;
  if (a[0] > b[0]) return 1;
  return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0;
}

export function buildRealworld(): [string, string, string] {
  const rw: any = RW_RAW;
  if (!rw || !rw.languages) return ["", "", ""];
  const langs: string[] = LANGS.filter((l) => l in (rw.languages ?? {}));
  const data: Record<string, any> = rw.languages;
  const date: string = rw.meta?.date ?? "";
  for (const l of langs) {
    for (const [sc, ep] of Object.entries<any>(data[l].endpoints ?? {})) {
      const pk = ep?.median?.peak_anon_mib;
      if (typeof pk !== "number" || !Number.isFinite(pk)) {
        throw new Error(`realworld raw: ${l}/${sc} median.peak_anon_mib is not a finite number (${String(pk)})`);
      }
    }
  }
  type Scen = [string, string, string];
  let scenarios: Scen[] = SCENARIOS.filter((s) => langs.every((l) => s[0] in (data[l].endpoints ?? {}))).map(
    (s) => [...s] as Scen,
  );
  scenarios.sort(
    (a, b) =>
      (SCEN_ORDER[a[0]] ?? Object.keys(SCEN_ORDER).length) - (SCEN_ORDER[b[0]] ?? Object.keys(SCEN_ORDER).length),
  );
  if (currentLang === "en") {
    scenarios = scenarios.map(([sc, label, desc]) => [sc, label, SCENARIO_DESC_EN[sc] ?? desc]);
  } else if (currentLang === "zh") {
    scenarios = scenarios.map(([sc, label, desc]) => [
      sc,
      SCENARIO_TITLE_ZH[sc] ?? label,
      SCENARIO_DESC_ZH[sc] ?? desc,
    ]);
  } else if (currentLang === "ko") {
    scenarios = scenarios.map(([sc, label, desc]) => [
      sc,
      SCENARIO_TITLE_KO[sc] ?? label,
      SCENARIO_DESC_KO[sc] ?? desc,
    ]);
  } else if (currentLang === "ja") {
    scenarios = scenarios.map(([sc, label, desc]) => [
      sc,
      SCENARIO_TITLE_JA[sc] ?? label,
      SCENARIO_DESC_JA[sc] ?? desc,
    ]);
  } else if (currentLang === "el") {
    scenarios = scenarios.map(([sc, label, desc]) => [
      sc,
      SCENARIO_TITLE_EL[sc] ?? label,
      SCENARIO_DESC_EL[sc] ?? desc,
    ]);
  } else if (currentLang === "es") {
    scenarios = scenarios.map(([sc, label, desc]) => [sc, SCENARIO_TITLE_ES[sc] ?? label, SCENARIO_DESC_ES[sc] ?? desc]);
  } else {
    scenarios = scenarios.map(([sc, label, desc]) => [sc, SCENARIO_TITLE_RU[sc] ?? label, desc]);
  }

  const SW_LBL = t("rw001");
  const MS_U = t("rw002");

  const WHY: Record<string, string> =
    currentLang === "en"
      ? SCENARIO_WHY_EN
      : currentLang === "zh"
        ? SCENARIO_WHY_ZH
        : currentLang === "ko"
          ? SCENARIO_WHY_KO
          : currentLang === "ja"
            ? SCENARIO_WHY_JA
            : currentLang === "el"
              ? SCENARIO_WHY_EL
              : currentLang === "es"
                ? SCENARIO_WHY_ES
                : SCENARIO_WHY_RU;

  const med = (lang: string, sc: string): any => data[lang].endpoints[sc].median;

  const cpu_ok = (sc: string): boolean =>
    langs.every((l) => sc in data[l].endpoints && "cpu_util_pct" in data[l].endpoints[sc].median);

  const cpu_scenarios = scenarios.filter((s) => cpu_ok(s[0]));
  const has_cpu = cpu_scenarios.length > 0;

  type Parity = {
    lang: string;
    cpu: number;
    cpu_x: number;
    peak: number;
    ram_x: number | null;
    post: number | null;
    idx: number | null;
    post_idx: number | null;
  };
  const parity: Parity[] = [];
  if ("mixed" in data[langs[0]].endpoints && cpu_ok("mixed")) {
    const ref_lang = langs.includes("rust") ? "rust" : langs[0];
    const ref_cpu = med(ref_lang, "mixed").cpu_ms_per_req;
    const ref_peak = Math.max(med(ref_lang, "mixed").peak_anon_mib, 0.1);
    const ref_post = data[ref_lang].endpoints.mixed.post_anon_mib || ref_peak;
    const ref_idle = data[ref_lang].idle_anon_mib || 0.0;
    const ref_inc = Math.max(ref_peak - ref_idle, 0.5);
    const ref_post_inc = Math.max(ref_post - ref_idle, 0.5);
    for (const l of langs) {
      const e = data[l].endpoints.mixed;
      if (!e || !("cpu_ms_per_req" in e.median)) continue;
      const m = e.median;
      const post = e.post_anon_mib ?? null;
      const cpu_x = ref_cpu ? m.cpu_ms_per_req / ref_cpu : 0.0;
      const idle_l = data[l].idle_anon_mib || 0.0;
      const _inc_l = m.peak_anon_mib - idle_l;
      const ram_x = _inc_l > 0 ? _inc_l / ref_inc : null;
      const idx = ram_x !== null ? Math.sqrt(Math.max(cpu_x, 1e-9) * Math.max(ram_x, 1e-9)) : null;
      parity.push({
        lang: l,
        cpu: m.cpu_ms_per_req,
        cpu_x,
        peak: m.peak_anon_mib,
        ram_x,
        post,
        idx,
        post_idx:
          post !== null && post - idle_l > 0
            ? Math.sqrt(Math.max(cpu_x, 1e-9) * Math.max((post - idle_l) / ref_post_inc, 1e-9))
            : null,
      });
    }
    parity.sort((a, b) => Number(a.idx === null) - Number(b.idx === null) || (a.idx || 0.0) - (b.idx || 0.0));
  }

  const kfmt = (v: number): string => (v >= 1000 ? `${fmtFixed(v / 1000, 1)}k` : fmtFixed(v, 0));

  const wcard = (kicker: string, lang: string, value: string, desc: string): string =>
    `<div class="winner" style="--accent:${COLORS[lang]}">` +
    `<div class="winner-kicker">${kicker}</div>` +
    `<div class="winner-lang">${LANG_NAMES[lang]}</div>` +
    `<div class="winner-val">${value}</div>` +
    `<div class="winner-desc">${desc}</div></div>`;

  const winners: string[] = [];

  const eff = (l: string, sc = "db_read"): number => med(l, sc).rps / Math.max(med(l, sc).peak_anon_mib, 0.1);

  const eff_best = maxBy(langs, (l) => eff(l));
  winners.push(
    wcard(
      t("rw003"),
      eff_best,
      `${n(eff(eff_best), 0)} RPS/MiB`,
      t("rw004", n(data[eff_best].idle_anon_mib, 1), n(med(eff_best, "db_read").rps)),
    ),
  );
  if ("mixed" in data[langs[0]].endpoints) {
    const mix_best = maxBy(langs, (l) => med(l, "mixed").rps);
    const iso = med(mix_best, "db_read").p99_ms;
    const rd = data[mix_best].endpoints.mixed.routes.read;
    const ratio = iso > 0 ? rd.p99_ms / iso : 0;
    winners.push(
      wcard(
        t("rw005"),
        mix_best,
        t("rw006", kfmt(med(mix_best, "mixed").rps)),
        t("rw007", fmtFixed(ratio, 2), n(data[mix_best].cold_start_ms)),
      ),
    );
  }
  const db_best = maxBy(langs, (l) => med(l, "db_read").rps);
  const sw_best = data[db_best].sweep?.length ? data[db_best].sweep[data[db_best].sweep.length - 1] : null;
  winners.push(
    wcard(
      t("rw008"),
      db_best,
      t("rw009", kfmt(med(db_best, "db_read").rps)),
      sw_best ? t("rw010", kfmt(sw_best.rps), n(sw_best.p99_ms)) : "",
    ),
  );
  if (has_cpu && cpu_ok("db_read")) {
    const cbest = minBy(langs, (l) => med(l, "db_read").cpu_ms_per_req);
    const cm = med(cbest, "db_read");
    winners.push(
      wcard(
        t("rw011"),
        cbest,
        t("rw012", n(cm.cpu_ms_per_req, 4)),
        t("rw013", n(cm.cpu_util_pct), kfmt(cm.cpu_rps_per_sec)),
      ),
    );
  }
  if (parity.length && parity[0].idx !== null) {
    const pb = parity[0];
    const pw = parity[parity.length - 1];
    winners.push(
      wcard(
        t("rw014"),
        pb.lang,
        `${fmtFixed(pb.idx as number, 2)}×`,
        t(
          "rw212",
          fmtFixed(pb.cpu_x, 3),
          fmtFixed(pb.ram_x as number, 2),
          pw.idx !== null ? t("rw213", LANG_NAMES[pw.lang], fmtFixed(pw.idx, 2)) : "",
        ),
      ),
    );
  }

  const min_ret = (l: string): number => {
    const vals: number[] = [];
    for (const [sc] of scenarios) {
      const e = data[l].endpoints[sc];
      if (e && e.post_anon_mib) {
        const pk = e.median.peak_anon_mib;
        if (pk > 0) vals.push((e.post_anon_mib / pk) * 100.0);
      }
    }
    return vals.length ? Math.min(...vals) : 999.0;
  };

  const ret_best = minBy(langs, min_ret);
  const qr_ep = data[ret_best].endpoints.qr;
  let qr_pct: number | null = null;
  if (qr_ep && qr_ep.post_anon_mib !== null && qr_ep.post_anon_mib !== undefined && qr_ep.median.peak_anon_mib > 0) {
    qr_pct = (qr_ep.post_anon_mib / qr_ep.median.peak_anon_mib) * 100.0;
  }
  if (min_ret(ret_best) < 999) {
    winners.push(
      wcard(
        t("rw015"),
        ret_best,
        t("rw016", fmtFixed(min_ret(ret_best), 0)),
        t("rw017", n(data[ret_best].idle_anon_mib, 1), qr_pct !== null ? `${fmtFixed(qr_pct, 0)}%` : "—"),
      ),
    );
  }
  const idle_best = minBy(langs, (l) => data[l].idle_anon_mib);
  const pmin = Math.min(...scenarios.map(([sc]) => med(idle_best, sc).peak_anon_mib));
  const pmax = Math.max(...scenarios.map(([sc]) => med(idle_best, sc).peak_anon_mib));
  winners.push(
    wcard(t("rw018"), idle_best, t("rw019", n(data[idle_best].idle_anon_mib, 1)), t("rw020", n(pmin, 1), n(pmax, 1))),
  );
  try {
    const hf: any = MICRO_RAW?.hyperfine || {};
    const mvals: Record<string, number> = {};
    for (const item of hf.results ?? []) {
      const name = item.name;
      const ws = (item.measurements ?? [])
        .map((x: any) => x.time_wall_clock?.value)
        .filter((v: any) => v !== null && v !== undefined);
      if (LANGS.includes(name) && ws.length) mvals[name] = meanCompensated(ws);
    }
    if (Object.keys(mvals).length) {
      const cpu_best = minBy(Object.keys(mvals), (k) => mvals[k]);
      winners.push(wcard(t("rw021"), cpu_best, `${fmtFixed(mvals[cpu_best], 3)} s`, t("rw022")));
    }
  } catch {
    /* tolerant parse: ignore endpoint errors */
  }
  const winners_html = winners.join("");

  const groupTitle = (g: readonly [string, string, string]): string =>
    currentLang === "zh"
      ? (SCENARIO_GROUP_TITLE_ZH[g[0]] ?? g[2])
      : currentLang === "ko"
        ? (SCENARIO_GROUP_TITLE_KO[g[0]] ?? g[2])
        : currentLang === "ja"
          ? (SCENARIO_GROUP_TITLE_JA[g[0]] ?? g[2])
          : currentLang === "el"
            ? (SCENARIO_GROUP_TITLE_EL[g[0]] ?? g[2])
            : currentLang === "es"
              ? (SCENARIO_GROUP_TITLE_ES[g[0]] ?? g[2])
            : currentLang === "en"
              ? g[2]
              : g[1];
  const _chart_group_header = (sc: string, seen: Set<string>): string => {
    const g = GROUP_OF[sc];
    if (g && !seen.has(g[0])) {
      seen.add(g[0]);
      return `<div class="chart-group"><h4>${esc(groupTitle(g))}</h4></div>`;
    }
    return "";
  };

  const tp_charts: string[] = [];
  const tp_seen = new Set<string>();
  for (const [sc, label, desc] of scenarios) {
    const _hdr = _chart_group_header(sc, tp_seen);
    if (_hdr) tp_charts.push(_hdr);
    const entries = langs
      .map((l) => [l, med(l, sc).rps, COLORS[l]] as [string, number, string])
      .sort((a, b) => b[1] - a[1]);
    const digits = labelDigits(
      entries.map((e) => e[1]),
      2,
    );
    tp_charts.push(
      hbarChart(`${label}`, desc, entries, { fmt: (v) => n(v, digits), unit: " rps", tipDesc: WHY[sc] ?? desc }),
    );
  }
  const throughput_html = tp_charts.join("");

  const lat_charts: string[] = [];
  const lat_seen = new Set<string>();
  for (const [sc, label, desc] of scenarios) {
    const _hdr = _chart_group_header(sc, lat_seen);
    if (_hdr) lat_charts.push(_hdr);
    const rows = langs.map(
      (l) => [l, med(l, sc).p50_ms, med(l, sc).p95_ms, med(l, sc).p99_ms] as [string, number, number, number],
    );
    lat_charts.push(groupedLatencyChart(label, desc, rows, { tipDesc: WHY[sc] ?? desc }));
  }

  const mem_charts: string[] = [];
  const mem_seen = new Set<string>();
  for (const [sc, label, desc] of scenarios) {
    const _hdr = _chart_group_header(sc, mem_seen);
    if (_hdr) mem_charts.push(_hdr);
    const entries = langs
      .map((l) => [l, med(l, sc).peak_anon_mib, COLORS[l]] as [string, number, string])
      .sort((a, b) => a[1] - b[1]);
    mem_charts.push(
      hbarChart(`${label}`, desc, entries, { fmt: (v) => n(v, 1), unit: " MiB", tipDesc: WHY[sc] ?? desc }),
    );
  }

  const cold_entries = langs
    .map((l) => [l, data[l].cold_start_ms, COLORS[l]] as [string, number, string])
    .sort((a, b) => a[1] - b[1]);
  const idle_entries = langs
    .map((l) => [l, data[l].idle_anon_mib, COLORS[l]] as [string, number, string])
    .sort((a, b) => a[1] - b[1]);
  const cold_html = hbarChart(t("rw023"), t("rw024"), cold_entries, {
    fmt: (v) => n(v),
    unit: " ms",
    tipDesc: t("rw024"),
  });
  const idle_html = hbarChart(t("rw025"), t("rw026"), idle_entries, {
    fmt: (v) => n(v, 1),
    unit: " MiB",
    tipDesc: t("rw026"),
  });

  const sweep_x: number[] = data[langs[0]].sweep.map((s: any) => s.concurrency);
  const sweep_find = (l: string, c: number) => (data[l].sweep ?? []).find((s: any) => s.concurrency === c);
  const sweep_rps = langs.map(
    (l) => [l, sweep_x.map((c) => sweep_find(l, c)?.rps ?? null)] as [string, (number | null)[]],
  );
  const sweep_p99 = langs.map(
    (l) => [l, sweep_x.map((c) => sweep_find(l, c)?.p99_ms ?? null)] as [string, (number | null)[]],
  );
  const sweep_html = lineChart(t("rw027"), "GET /links/code-0001", sweep_x, sweep_rps, {
    fmt: (v) => n(v, 0),
    tipDesc: t("rw027"),
  });
  const sweep_lat_html = lineChart(t("rw028"), t("rw029"), sweep_x, sweep_p99, {
    log: true,
    fmt: (v) => n(v, 1),
    tipDesc: t("rw029"),
  });
  const ram_series: [string, (number | null)[]][] = [];
  for (const l of langs) {
    const vals: (number | null)[] = [data[l].idle_anon_mib];
    for (const c of sweep_x) {
      const s = sweep_find(l, c);
      vals.push(s ? s.peak_anon_mib : null);
    }
    ram_series.push([l, vals]);
  }
  const ram_html = lineChart(t("rw030"), t("rw031"), [0, ...sweep_x], ram_series, {
    fmt: (v) => n(v, 0),
    tipDesc: t("rw031"),
  });

  const tp_rows: TableCell[][] = scenarios.map(([sc, label]) => [label, ...langs.map((l) => med(l, sc).rps)]);
  const tp_table = htmlTable([t("rw032"), ...langs], tp_rows, { best: "max" });

  const lat_rows: TableCell[][] = scenarios.map(([sc, label]) => [
    `${label} p95`,
    ...langs.map((l) => med(l, sc).p95_ms),
  ]);
  const lat_table = htmlTable([t("rw033"), ...langs], lat_rows, {
    best: "min",
    fmt: (v) => n(v, 2),
  });

  const mem_rows: TableCell[][] = scenarios.map(([sc, label]) => [
    label,
    ...langs.map((l) => med(l, sc).peak_anon_mib),
  ]);
  const mem_table = htmlTable([t("rw034"), ...langs], mem_rows, {
    best: "min",
    fmt: (v) => n(v, 1),
  });

  const stacked_charts: string[] = [];
  const stacked_seen = new Set<string>();
  for (const [sc, label] of scenarios) {
    if (!langs.every((l) => sc in data[l].endpoints)) continue;
    const rows = langs.map((l) => [l, data[l].idle_anon_mib, med(l, sc).peak_anon_mib] as [string, number, number]);
    const _hdr = _chart_group_header(sc, stacked_seen);
    if (_hdr) stacked_charts.push(_hdr);
    stacked_charts.push(stackedMemChart(label, t("rw035"), rows, { tipDesc: WHY[sc] ?? t("rw035") }));
  }
  const stacked_html = stacked_charts.join("");

  const post_charts: string[] = [];
  const post_seen = new Set<string>();
  for (const [sc, label] of scenarios) {
    const rows = langs
      .filter((l) => data[l].endpoints[sc]?.post_anon_mib)
      .map((l) => [l, data[l].endpoints[sc].post_anon_mib, med(l, sc).peak_anon_mib] as [string, number, number]);
    if (!rows.length) continue;
    const _hdr = _chart_group_header(sc, post_seen);
    if (_hdr) post_charts.push(_hdr);
    post_charts.push(groupedPostChart(label, t("rw036"), rows, { tipDesc: WHY[sc] ?? t("rw036") }));
  }
  const post_html = post_charts.join("");

  const cold_rows: TableCell[][] = [
    [t("rw037"), ...langs.map((l) => [data[l].cold_start_ms, n(data[l].cold_start_ms)] as TableCell)],
    [t("rw038"), ...langs.map((l) => [data[l].idle_anon_mib, n(data[l].idle_anon_mib, 1)] as TableCell)],
  ];
  const cold_table = htmlTable([t("rw039"), ...langs], cold_rows, { best: "min" });

  const sweep_rows: TableCell[][] = [];
  for (const c of sweep_x) {
    const row: TableCell[] = [`c=${c} RPS`];
    for (const l of langs) {
      const s = sweep_find(l, c);
      row.push(s ? [s.rps, n(s.rps)] : "—");
    }
    sweep_rows.push(row);
  }
  for (const c of sweep_x) {
    const row: TableCell[] = [`c=${c} p99, ms`];
    for (const l of langs) {
      const s = sweep_find(l, c);
      row.push(s ? [s.p99_ms, n(s.p99_ms, 1)] : "—");
    }
    sweep_rows.push(row);
  }
  for (const c of sweep_x) {
    const row: TableCell[] = [`c=${c} mem, MiB`];
    for (const l of langs) {
      const s = sweep_find(l, c);
      row.push(s ? [s.peak_anon_mib, n(s.peak_anon_mib, 0)] : "—");
    }
    sweep_rows.push(row);
  }
  let sweep_best: (string | null)[] = [
    ...Array<string>(sweep_x.length).fill("max"),
    ...Array<string>(sweep_x.length).fill("min"),
    ...Array<string>(sweep_x.length).fill("min"),
  ];
  if (langs.some((l) => (data[l].sweep ?? []).some((s: any) => s && "cpu_util_pct" in s))) {
    for (const c of sweep_x) {
      const row: TableCell[] = [`c=${c} CPU, % (cores)`];
      for (const l of langs) {
        const s = (data[l].sweep ?? []).find((x: any) => x.concurrency === c);
        if (s && "cpu_util_pct" in s) {
          row.push([s.cpu_util_pct, `${n(s.cpu_util_pct)}% (${n(s.cpu_cores, 2)} c)`]);
        } else {
          row.push(null);
        }
      }
      sweep_rows.push(row);
    }
    sweep_best = [...sweep_best, ...Array<null>(sweep_x.length).fill(null)];
  }
  const sweep_table = htmlTable([t("rw040"), ...langs], sweep_rows, {
    bestRows: sweep_best as any,
  });

  const ramp_langs = langs.filter((l) => data[l].ramp);
  let ramp_table = "";
  let ramp_clean_html = "";
  let ramp_break_html = "";
  if (ramp_langs.length) {
    const clean_entries = ramp_langs
      .map((l) => [l, data[l].ramp.max_clean_rps || 0, COLORS[l]] as [string, number, string])
      .sort((a, b) => b[1] - a[1]);
    ramp_clean_html = hbarChart(t("rw041"), t("rw042"), clean_entries, { tipDesc: t("rw042") });
    let max_step = 120000;
    {
      const vals: number[] = [];
      for (const l of ramp_langs) for (const step of data[l].ramp.steps ?? []) vals.push(step.target_rps || 0);
      if (vals.length) max_step = Math.max(...vals);
    }
    const break_entries: [string, number, string, string][] = [];
    for (const l of ramp_langs) {
      const b = data[l].ramp.breaking_rps || 0;
      if (b) break_entries.push([l, b, COLORS[l], n(b)]);
      else break_entries.push([l, max_step, COLORS[l], `>${n(max_step)} ${t("rw043")}`]);
    }
    break_entries.sort((a, b) => b[1] - a[1]);
    ramp_break_html = hbarChart(t("rw044"), t("rw045"), break_entries, { tipDesc: t("rw045") });
    const ramp_rows: TableCell[][] = [];
    for (const l of ramp_langs) {
      const rmp = data[l].ramp;
      const steps = rmp.steps ?? [];
      const last = steps.length ? steps[steps.length - 1] : {};
      const clean_v = rmp.max_clean_rps || 0;
      const break_v = rmp.breaking_rps || 0;
      ramp_rows.push([
        l,
        [clean_v, n(clean_v)],
        break_v ? [break_v, n(break_v)] : [max_step + 1, `>${n(max_step)}`],
        last.availability_pct !== null && last.availability_pct !== undefined
          ? [last.availability_pct, `${n(last.availability_pct, 1)}%`]
          : null,
        last.p99_ms !== null && last.p99_ms !== undefined ? [last.p99_ms, n(last.p99_ms, 1)] : null,
        steps.length,
      ] as TableCell[]);
    }
    ramp_table = htmlTable([t("rw046"), t("rw047"), t("rw048"), t("rw049"), t("rw050"), t("rw051")], ramp_rows, {
      colBest: [null, "max", "max", null, null, null] as any,
    });
  }

  const cache_dbq = (l: string, sc: string): any => {
    const ep = data[l].endpoints?.[sc] || {};
    let v = ep.cache_db_queries;
    if ((v === null || v === undefined) && sc === "cache_read") {
      v = (data[l].cache_stats || {}).db_queries;
    }
    return v;
  };

  const cache_rows: TableCell[][] = [];
  for (const l of langs) {
    const dbq = cache_dbq(l, "cache_read");
    const reqs = "cache_read" in data[l].endpoints ? med(l, "cache_read").requests : null;
    cache_rows.push([
      l,
      typeof dbq === "number" ? [dbq, n(dbq)] : "—",
      reqs !== null && reqs !== undefined ? [reqs, n(reqs)] : "—",
    ]);
  }
  const cache_table = htmlTable([t("rw052"), t("rw053"), t("rw054")], cache_rows, {
    colBest: [null, "min", "max"] as any,
  });

  const cache_mixed_rows: TableCell[][] = [];
  for (const l of langs) {
    if (!("cache_mixed" in data[l].endpoints)) continue;
    const dbq = cache_dbq(l, "cache_mixed");
    const m = med(l, "cache_mixed");
    cache_mixed_rows.push([l, typeof dbq === "number" ? [dbq, n(dbq)] : "—", m.requests, m.rps]);
  }
  const cache_mixed_table = htmlTable([t("rw055"), t("rw056"), t("rw057"), t("rw058")], cache_mixed_rows, {
    colBest: [null, null, "max", "max"] as any,
  });

  const mix_rows: TableCell[][] = [];
  for (const l of langs) {
    const eps = data[l].endpoints;
    if (!("mixed" in eps) || !("routes" in eps.mixed)) continue;
    const iso = eps.db_read.median.p99_ms;
    const read = eps.mixed.routes.read;
    const cache = eps.mixed.routes.cache;
    const write = eps.mixed.routes.write;
    const qr = eps.mixed.routes.qr;
    const ratio = iso > 0 ? read.p99_ms / iso : 0;
    mix_rows.push([
      l,
      eps.mixed.median.rps,
      iso,
      read.p99_ms,
      [ratio, `${fmtFixed(ratio, 2)}×`],
      [read.p50_ms, n(read.p50_ms, 2)],
      [read.p95_ms, n(read.p95_ms, 2)],
      cache.p99_ms,
      write.p99_ms,
      qr.p99_ms,
    ]);
  }
  const mixed_table = htmlTable(
    [
      t("rw059"),
      t("rw060"),
      t("rw061"),
      t("rw062"),
      t("rw063"),
      t("rw064"),
      t("rw065"),
      t("rw066"),
      t("rw067"),
      t("rw068"),
    ],
    mix_rows,
    {
      colBest: [null, "max", "min", "min", "min", "min", "min", "min", "min", "min"] as any,
      fmt: (v) => n(v, v < 1000 ? 2 : 0),
    },
  );

  const eff_charts: string[] = [];
  const eff_seen = new Set<string>();
  for (const [sc, label] of scenarios) {
    if (!langs.every((l) => sc in data[l].endpoints)) continue;
    const vals = langs
      .map((l) => [l, med(l, sc).rps / Math.max(med(l, sc).peak_anon_mib, 0.1), COLORS[l]] as [string, number, string])
      .sort((a, b) => b[1] - a[1]);
    const _hdr = _chart_group_header(sc, eff_seen);
    if (_hdr) eff_charts.push(_hdr);
    eff_charts.push(
      hbarChart(label, t("rw069"), vals, { fmt: (v) => n(v, 0), log: true, unit: " rps/MiB", tipDesc: WHY[sc] ?? t("rw069") }),
    );
  }
  const eff_html = eff_charts.join("");

  const _geomean = (ratios: number[]): number => {
    const vals = ratios.filter((r) => r && r > 0);
    if (!vals.length) return 0.0;
    return Math.exp(floatSumCompensated(vals.map((r) => Math.log(r))) / vals.length);
  };

  type CompRow = [string, number, number, number, number];
  const composite_rows: CompRow[] = [];
  for (const l of langs) {
    const perf_ratios: number[] = [];
    const cpu_ratios: number[] = [];
    const mem_ratios: number[] = [];
    for (const [sc] of scenarios) {
      if (!(sc in data[l].endpoints)) continue;
      if (data[l].endpoints[sc].invalid || (data[l].endpoints[sc].median ?? {}).invalid) continue;
      const m = med(l, sc);
      const present = langs.filter((x) => sc in data[x].endpoints);
      const best_rps = Math.max(...present.map((x) => med(x, sc).rps || 0));
      if (m.rps && best_rps > 0) perf_ratios.push(m.rps / best_rps);
      else if (best_rps > 0) perf_ratios.push(0.01);
      const cpu_vals = present.map((x) => med(x, sc).cpu_ms_per_req).filter((v) => v);
      if (m.cpu_ms_per_req && cpu_vals.length) {
        cpu_ratios.push(Math.min(...cpu_vals) / m.cpu_ms_per_req);
      } else if (cpu_vals.length) cpu_ratios.push(0.01);
      const peaks: Record<string, number> = {};
      for (const x of present) {
        const pv = med(x, sc).peak_anon_mib;
        if (pv) peaks[x] = pv;
      }
      if (peaks[l] && Math.min(...Object.values(peaks)) > 0) {
        const peak_ratio = Math.min(...Object.values(peaks)) / peaks[l];
        let inc: Record<string, number> = {};
        for (const x of Object.keys(peaks)) {
          inc[x] = med(x, sc).peak_anon_mib - (data[x].idle_anon_mib || 0.0);
        }
        inc = Object.fromEntries(Object.entries(inc).filter(([, v]) => v > 0));
        if (l in inc) {
          mem_ratios.push((Math.min(...Object.values(inc)) / inc[l] + peak_ratio) / 2);
        } else mem_ratios.push(peak_ratio);
      }
    }
    const perf_i = _geomean(perf_ratios);
    const cpu_i = _geomean(cpu_ratios);
    const mem_i = _geomean(mem_ratios);
    let _axes: [number, number][] = [
      [perf_i, 0.5],
      [cpu_i, 0.25],
      [mem_i, 0.25],
    ];
    _axes = _axes.filter(([v]) => v > 0);
    const comp = _axes.length
      ? Math.exp(
          floatSumCompensated(_axes.map(([v, w]) => w * Math.log(v))) / floatSumCompensated(_axes.map(([, w]) => w)),
        )
      : 0.0;
    composite_rows.push([l, comp, perf_i, cpu_i, mem_i]);
  }
  composite_rows.sort((a, b) => b[1] - a[1]);
  const composite_chart = compositeAxesChart(t("rw070"), t("rw071"), composite_rows, {
    legend: [t("rw072"), t("rw073"), t("rw074")],
  });
  const composite_table = htmlTable(
    [t("rw075"), t("rw076"), t("rw077"), t("rw078"), t("rw079")],
    composite_rows.map((r) => [...r] as TableCell[]),
    { colBest: [null, "max", "max", "max", "max"] as any, fmt: (v) => n(v, 2) },
  );
  const lead_n = scenarios.length;
  const composite_html =
    `<p class="lead">${t("rw080", lead_n)}</p>` + `<div class="grid two">${composite_chart}${composite_table}</div>`;

  const heat_rows: [string, [string, number | null, number | null][]][] = [];
  for (const [sc, label] of scenarios) {
    if (!langs.every((l) => sc in data[l].endpoints)) continue;
    const cells = langs.map((l) => [l, med(l, sc).p50_ms, med(l, sc).p99_ms] as [string, number, number]);
    heat_rows.push([label, cells]);
  }
  const heat_html = tailHeatmap(langs, heat_rows);

  const scatter_series = langs.map(
    (l) =>
      [l, (data[l].sweep ?? []).map((s: any) => [s.rps, s.p99_ms, s.concurrency] as [number, number, number])] as [
        string,
        [number, number, number][],
      ],
  );
  const scatter_html = scatterChart(t("rw081"), t("rw082"), scatter_series, { tipDesc: t("rw082") });

  let cpu_util_table = "";
  let cpu_ms_table = "";
  let cpu_charts_html = "";
  if (has_cpu) {
    const util_rows: TableCell[][] = [];
    const cpu_ms_rows: TableCell[][] = [];
    const cpu_charts: string[] = [];
    for (const [sc, label] of cpu_scenarios) {
      const util_row: TableCell[] = [label];
      const ms_row: TableCell[] = [label];
      for (const l of langs) {
        const m = med(l, sc);
        util_row.push(`${n(m.cpu_util_pct)}%`);
        ms_row.push(m.cpu_ms_per_req);
      }
      util_rows.push(util_row);
      cpu_ms_rows.push(ms_row);
    }
    cpu_util_table = htmlTable([t("rw083"), ...langs], util_rows);
    cpu_ms_table = htmlTable([t("rw084"), ...langs], cpu_ms_rows, {
      best: "min",
      fmt: (v) => n(v, v < 1 ? 4 : 2),
    });
    const cpu_seen = new Set<string>();
    for (const [sc, label] of cpu_scenarios) {
      const _hdr = _chart_group_header(sc, cpu_seen);
      if (_hdr) cpu_charts.push(_hdr);
      const entries = langs
        .map((l) => [l, med(l, sc).cpu_ms_per_req, COLORS[l]] as [string, number, string])
        .sort((a, b) => a[1] - b[1]);
      cpu_charts.push(
        hbarChart(`CPU: ${label}`, t("rw085"), entries, {
          fmt: (v) => n(v, v !== null && v < 1 ? 4 : 2),
          unit: " ms",
          rowH: 22,
          labelW: 58,
          tipDesc: WHY[sc] ?? t("rw085"),
        }),
      );
    }
    cpu_charts_html = cpu_charts.join("");
  }

  let parity_block_html = "";
  if (parity.length) {
    const prow: TableCell[][] = parity.map((x) => [
      x.lang,
      [x.cpu, n(x.cpu, x.cpu < 1 ? 4 : 2)],
      [x.cpu_x, `${fmtFixed(x.cpu_x, 3)}×`],
      [x.peak, n(x.peak, 1)],
      x.ram_x !== null ? [x.ram_x, `${fmtFixed(x.ram_x, 2)}×`] : "—",
      x.post !== null ? [x.post, n(x.post, 1)] : "—",
      x.idx !== null ? [x.idx, `${fmtFixed(x.idx, 2)}×`] : "—",
    ]);
    const parity_table = htmlTable(
      [t("rw086"), t("rw087"), t("rw088"), t("rw089"), t("rw090"), t("rw091"), t("rw092")],
      prow,
      { colBest: [null, "min", "min", "min", "min", "min", "min"] as any },
    );
    const parity_entries = parity
      .filter((x) => x.idx !== null)
      .map((x) => [x.lang, x.idx as number, COLORS[x.lang]] as [string, number, string])
      .sort((a, b) => a[1] - b[1]);
    const parity_charts = [
      hbarChart(t("rw093"), t("rw094"), parity_entries, {
        fmt: (v) => n(v, 2),
        log: true,
        unit: "×",
        rowH: 22,
        labelW: 62,
        tipDesc: t("rw094"),
      }),
      hbarChart(
        t("rw095"),
        t("rw096"),
        parity.map((x) => [x.lang, x.cpu_x, COLORS[x.lang]] as [string, number, string]).sort((a, b) => a[1] - b[1]),
        { fmt: (v) => n(v, 3), log: true, unit: "×", rowH: 22, labelW: 62, tipDesc: t("rw096") },
      ),
      hbarChart(
        t("rw097"),
        t("rw098"),
        parity
          .filter((x) => x.ram_x !== null)
          .map((x) => [x.lang, x.ram_x as number, COLORS[x.lang]] as [string, number, string])
          .sort((a, b) => a[1] - b[1]),
        { fmt: (v) => n(v, 2), log: true, unit: "×", rowH: 22, labelW: 62, tipDesc: t("rw098") },
      ),
    ];
    const parity_charts_html = parity_charts.join("");
    let retention_note = "";
    const big_diffs = parity.filter((x) => x.post !== null && x.peak - x.post > Math.max(5.0, 0.15 * x.peak));
    if (big_diffs.length) {
      const head = t("rw099");
      const post_lbl = t("rw100");
      retention_note =
        head +
        big_diffs
          .map(
            (x) =>
              t("rw101", LANG_NAMES[x.lang], n(x.peak, 1), n(x.post as number, 1)) +
              (x.post_idx !== null ? ` (${post_lbl} ≈ ${fmtFixed(x.post_idx, 2)}×)` : ""),
          )
          .join(", ") +
        ".";
    }
    const _ranked = parity.filter((x) => x.idx !== null);
    const pbest = _ranked.length ? _ranked[0] : parity[0];
    const pworst = _ranked.length ? _ranked[_ranked.length - 1] : parity[parity.length - 1];
    if (currentLang === "en") {
      parity_block_html = `
  <h3 id="rw-parity">Resource parity: CPU × RAM (Mixed, Rust = 1.0×) <span class="hint">(geomean of CPU× and RAM×; RAM× = increment over idle; lower is better)</span></h3>
  <div class="grid two">${parity_charts_html}</div>
  ${parity_table}
  <p class="lead"><b>How it is calculated:</b> baseline Rust = 1.0×; CPU× = Mixed CPU ms/request / Rust; RAM× = (Mixed peak − idle) / Rust (peak − idle);
  Index = √(CPU× · RAM×). If peak does not exceed idle (PHP's baseline varies between invocations), RAM× is undefined and the index is not computed. RAM post is for reference (2 s after load). RAM peak is the RAM limit required by the container in Mixed.
  Best index: ${LANG_NAMES[pbest.lang]} ${fmtFixed(pbest.idx as number, 2)}×, worst: ${LANG_NAMES[pworst.lang]} ${fmtFixed(pworst.idx as number, 2)}×.${retention_note}
  On single VMs with 2–4 GiB RAM the RAM headroom is often free — there the CPU factor drives the price; in K8s/Serverless with 128–256 MiB slices the RAM factor becomes decisive.</p>
`;
    } else if (currentLang === "zh") {
      parity_block_html = `
  <h3 id="rw-parity">资源等价性：CPU × RAM（混合负载，Rust = 1.0×） <span class="hint">（CPU× 与 RAM× 的几何平均；RAM× = 相对 idle 的增量；越低越好）</span></h3>
  <div class="grid two">${parity_charts_html}</div>
  ${parity_table}
  <p class="lead"><b>计算方法：</b>基准 Rust = 1.0×；CPU× = 混合负载 CPU 毫秒/请求 ÷ Rust；RAM× = (混合负载峰值 − idle) ÷ Rust (峰值 − idle)；
  指数 = √(CPU× · RAM×)。若峰值不高于 idle（PHP 基线在不同运行间浮动），RAM× 无定义且不计算指数。RAM post 为负载后 2 秒的残留，仅供参考。RAM peak 为容器在混合负载下所需的 RAM 上限。
  最佳指数： ${LANG_NAMES[pbest.lang]} ${fmtFixed(pbest.idx as number, 2)}×，最差： ${LANG_NAMES[pworst.lang]} ${fmtFixed(pworst.idx as number, 2)}×.${retention_note}
  在 2–4 GiB 内存的单机 VM 上，RAM 余量通常是免费的，此时价格由 CPU 因子决定；在 K8s/Serverless 的 128–256 MiB 切片下，RAM 因子成为决定因素。</p>
`;
    } else if (currentLang === "ko") {
      parity_block_html = `
  <h3 id="rw-parity">리소스 동등성: CPU × RAM (혼합 워크로드, Rust = 1.0×) <span class="hint">(CPU×와 RAM×의 기하평균; RAM× = idle 대비 증가량; 낮을수록 좋음)</span></h3>
  <div class="grid two">${parity_charts_html}</div>
  ${parity_table}
  <p class="lead"><b>계산 방법:</b> 기준 Rust = 1.0×; CPU× = 혼합 워크로드 CPU ms/요청 ÷ Rust; RAM× = (혼합 워크로드 피크 − idle) ÷ Rust (피크 − idle);
  지수 = √(CPU× · RAM×). 피크가 idle을 초과하지 않으면 (PHP 기준선은 실행마다 변동), RAM×는 정의되지 않고 지수는 계산되지 않습니다. RAM post는 참고용입니다 (부하 후 2 s). RAM peak는 컨테이너가 혼합 워크로드에서 필요로 하는 RAM 제한입니다.
  최고 지수: ${LANG_NAMES[pbest.lang]} ${fmtFixed(pbest.idx as number, 2)}×, 최악: ${LANG_NAMES[pworst.lang]} ${fmtFixed(pworst.idx as number, 2)}×.${retention_note}
  2–4 GiB RAM의 단일 VM에서는 RAM 여유가 종종 무료입니다 — 거기서는 CPU 요소가 가격을 결정합니다; K8s/Serverless의 128–256 MiB 슬라이스에서는 RAM 요소가 결정적 요소가 됩니다.</p>
`;
    } else if (currentLang === "ja") {
      parity_block_html = `
  <h3 id="rw-parity">リソース等価性：CPU × RAM（Mixed、Rust = 1.0×） <span class="hint">（CPU× と RAM× の幾何平均；RAM× = idle に対する増加分；低いほど良い）</span></h3>
  <div class="grid two">${parity_charts_html}</div>
  ${parity_table}
  <p class="lead"><b>計算方法：</b>基準 Rust = 1.0×；CPU× = Mixed の CPU ms/リクエスト ÷ Rust；RAM× = (Mixed のピーク − idle) ÷ Rust（ピーク − idle）;
  指数 = √(CPU× · RAM×)。ピークが idle を上回らない場合（PHP のベースラインは実行ごとに変動）、RAM× は未定義となり指数は計算されません。RAM post は参考値です（負荷後 2 s）。RAM peak はコンテナが Mixed で必要とする RAM の上限です。
  最良の指数： ${LANG_NAMES[pbest.lang]} ${fmtFixed(pbest.idx as number, 2)}×、最悪： ${LANG_NAMES[pworst.lang]} ${fmtFixed(pworst.idx as number, 2)}×.${retention_note}
  2–4 GiB RAM の単一 VM では RAM の余裕はしばしば無料です — そこでは CPU 要素が価格を決めます；K8s/Serverless の 128–256 MiB スライスでは RAM 要素が決定的になります。</p>
`;
    } else if (currentLang === "el") {
      parity_block_html = `
  <h3 id="rw-parity">Ισοτιμία πόρων: CPU × RAM (Mixed, Rust = 1.0×) <span class="hint">(γεωμετρικός μέσος CPU× και RAM×; RAM× = αύξηση έναντι idle; χαμηλότερο είναι καλύτερο)</span></h3>
  <div class="grid two">${parity_charts_html}</div>
  ${parity_table}
  <p class="lead"><b>Πώς υπολογίζεται:</b> αναφορά Rust = 1.0×; CPU× = CPU ms/αίτημα Mixed / Rust; RAM× = (κορυφή Mixed − idle) / Rust (κορυφή − idle);
  Δείκτης = √(CPU× · RAM×). Αν η κορυφή δεν υπερβαίνει το idle (η βάση του PHP ποικίλλει μεταξύ εκτελέσεων), το RAM× δεν ορίζεται και ο δείκτης δεν υπολογίζεται. Το RAM post είναι μόνο για αναφορά (2 s μετά το φορτίο). Το RAM peak είναι το όριο RAM που απαιτεί το κοντέινερ στο Mixed.
  Καλύτερος δείκτης: ${LANG_NAMES[pbest.lang]} ${fmtFixed(pbest.idx as number, 2)}×, χειρότερος: ${LANG_NAMES[pworst.lang]} ${fmtFixed(pworst.idx as number, 2)}×.${retention_note}
  Σε μεμονωμένες VM με 2–4 GiB RAM το περιθώριο RAM είναι συχνά δωρεάν — εκεί ο παράγοντας CPU καθορίζει την τιμή· στο K8s/Serverless με τμήματα 128–256 MiB ο παράγοντας RAM γίνεται καθοριστικός.</p>
`;
    } else if (currentLang === "es") {
      parity_block_html = `
  <h3 id="rw-parity">Paridad de recursos: CPU × RAM (Mixed, Rust = 1.0×) <span class="hint">(media geométrica de CPU× y RAM×; RAM× = incremento sobre idle; menor es mejor)</span></h3>
  <div class="grid two">${parity_charts_html}</div>
  ${parity_table}
  <p class="lead"><b>Cómo se calcula:</b> referencia Rust = 1.0×; CPU× = CPU en ms por solicitud en Mixed / Rust; RAM× = (pico en Mixed − idle) / Rust (pico − idle);
  Índice = √(CPU× · RAM×). Si el pico no supera el idle (la línea base de PHP varía entre invocaciones), RAM× no está definido y el índice no se calcula. RAM post es solo de referencia (2 s después de la carga). RAM peak es el límite de RAM que requiere el contenedor en Mixed.
  Mejor índice: ${LANG_NAMES[pbest.lang]} ${fmtFixed(pbest.idx as number, 2)}×, peor: ${LANG_NAMES[pworst.lang]} ${fmtFixed(pworst.idx as number, 2)}×.${retention_note}
  En VM únicas con 2–4 GiB de RAM, el margen de RAM suele ser gratuito: allí el factor CPU determina el precio; en K8s/Serverless con porciones de 128–256 MiB, el factor RAM pasa a ser decisivo.</p>
`;
    } else {
      parity_block_html = `
  <h3 id="rw-parity">Паритет ресурсов: CPU × RAM (смешанная нагрузка, Rust = 1.0×) <span class="hint">(среднее геометрическое CPU× и RAM×; RAM× — прирост к idle; меньше — лучше)</span></h3>
  <div class="grid two">${parity_charts_html}</div>
  ${parity_table}
  <p class="lead"><b>Как считается:</b> эталон — Rust = 1.0×; CPU× = CPU мс/запрос в смешанной / Rust; RAM× = (пик − idle) в смешанной / Rust (пик − idle);
  Индекс = √(CPU× · RAM×). Если пик не выше idle (baseline PHP плавает между инвокациями), RAM× не определён и индекс не считается. Столбец post — остаток через 2 с после нагрузки, peak — лимит RAM, нужный контейнеру в смешанной нагрузке.
  Лучший индекс — ${LANG_NAMES[pbest.lang]} ${fmtFixed(pbest.idx as number, 2)}×, худший — ${LANG_NAMES[pworst.lang]} ${fmtFixed(pworst.idx as number, 2)}×.${retention_note}
  На одиночных VM с 2–4 ГиБ RAM запас RAM часто «бесплатный» — там цена определяется CPU-фактором; в K8s/Serverless с нарезкой по 128–256 MiB RAM-фактор становится решающим.</p>
`;
    }
  }

  const geo_score = (ratios: (number | null)[]): number => {
    const rs = ratios
      .filter((r): r is number => r !== null && r !== undefined && Number.isFinite(r))
      .map((r) => Math.max(1e-3, Math.min(1.0, r)));
    if (!rs.length) return 0.0;
    return 100.0 * rs.reduce((a, r) => a * r, 1) ** (1.0 / rs.length);
  };

  const epr = (l: string, sc: string): number => {
    const e = data[l].endpoints[sc];
    return e ? e.median.rps : 0.0;
  };

  const micro_wall: Record<string, number> = {};
  try {
    const mraw: any = MICRO_RAW;
    for (const item of mraw.hyperfine?.results ?? []) {
      const nm =
        item.name ||
        String(item.command ?? "")
          .split(/\s+/)
          .filter(Boolean)[0] ||
        String(item.command ?? "").split(" ")[0];
      const walls = (item.measurements ?? [])
        .map((m: any) => m.time_wall_clock?.value)
        .filter((v: any) => v !== null && v !== undefined);
      if (langs.includes(nm) && walls.length) micro_wall[nm] = meanCompensated(walls);
    }
  } catch {
    for (const k of Object.keys(micro_wall)) delete micro_wall[k];
  }

  const sc_labels: Record<string, string> = Object.fromEntries(scenarios.map(([sc, label]) => [sc, label]));
  const profile_charts: string[] = [];
  const profile_groups: [string, string, string[]][] = [
    [
      t("rw102"),
      t("rw103"),
      ["db_read", "db_write", "db_join", "batch_write", "pipeline20", "transfer", "pg_types", "range_scan", "latency_floor", "cache_read", "cache_mixed", "mixed"],
    ],
    [t("rw104"), t("rw105"), ["media", "media_read", "upload", "stream", "aggregate"]],
    [t("rw106"), t("rw107"), ["sse", "ws", "ws_broadcast", "grpc", "grpc_unary", "grpc_client_stream", "delay", "static_file"]],
    [t("rw108"), t("rw109"), ["parse", "large_json", "nested", "compression", "csv_import", "csv_export", "graphql", "fortunes", "auth"]],
  ];
  for (const [title, _origDesc, origScs] of profile_groups) {
    let scs = origScs.filter((sc) => langs.every((l) => sc in data[l].endpoints));
    scs = scs.filter((sc) => Math.max(...langs.map((l) => epr(l, sc))) > 0);
    if (!scs.length) continue;
    const desc = t("rw110", scs.length);
    void _origDesc;
    const maxes: Record<string, number> = Object.fromEntries(
      scs.map((sc) => [sc, Math.max(...langs.map((l) => epr(l, sc))) || 1.0]),
    );
    const entries = langs
      .map((l) => [l, geo_score(scs.map((sc) => epr(l, sc) / maxes[sc])), COLORS[l]] as [string, number, string])
      .sort((a, b) => b[1] - a[1]);
    profile_charts.push(
      hbarChart(title, desc, entries, {
        subTip: t("rw111") + scs.map((sc) => sc_labels[sc] ?? sc).join(" · "),
        tipDesc: _origDesc,
        fmt: (v) => n(v, v !== null && v < 20 ? 1 : 0),
        rowH: 22,
        labelW: 62,
      }),
    );
  }
  if (
    langs.every((l) => "qr" in data[l].endpoints && "password" in data[l].endpoints && "argon2" in data[l].endpoints)
  ) {
    const qr_max = Math.max(...langs.map((l) => epr(l, "qr"))) || 1.0;
    const pw_max = Math.max(...langs.map((l) => epr(l, "password"))) || 1.0;
    const a2_max = Math.max(...langs.map((l) => epr(l, "argon2"))) || 1.0;
    const hash_max = langs.every((l) => "hash" in data[l].endpoints)
      ? Math.max(...langs.map((l) => epr(l, "hash"))) || 1.0
      : null;
    const wall_min = Object.keys(micro_wall).length ? Math.min(...Object.values(micro_wall)) : null;
    const entries: [string, number, string][] = [];
    for (const l of langs) {
      const ratios: number[] = [epr(l, "qr") / qr_max, epr(l, "password") / pw_max, epr(l, "argon2") / a2_max];
      if (wall_min) {
        ratios.push(l in micro_wall ? wall_min / micro_wall[l] : 1e-3);
      }
      if (hash_max) ratios.push(epr(l, "hash") / hash_max);
      entries.push([l, geo_score(ratios), COLORS[l]]);
    }
    entries.sort((a, b) => b[1] - a[1]);
    const heavy_tip_parts = ["qr", "password", "argon2"].map((sc) => sc_labels[sc] ?? sc);
    if (hash_max) heavy_tip_parts.push(sc_labels["hash"] ?? "hash");
    if (wall_min) {
      heavy_tip_parts.push(t("rw112"));
    }
    profile_charts.push(
      hbarChart(t("rw113"), t("rw114", 3 + (hash_max ? 1 : 0), wall_min ? " + micro wall" : ""), entries, {
        subTip: t("rw115") + heavy_tip_parts.join(" · "),
        tipDesc: t("rw114", 3 + (hash_max ? 1 : 0), wall_min ? " + micro wall" : ""),
        fmt: (v) => n(v, 0),
        rowH: 22,
        labelW: 62,
      }),
    );
  }
  const min_peak_sc: Record<string, number> = Object.fromEntries(
    scenarios.map(([sc]) => [
      sc,
      Math.min(...langs.filter((x) => sc in data[x].endpoints).map((x) => med(x, sc).peak_anon_mib)),
    ]),
  );
  const idleVals = langs.map((l) => data[l].idle_anon_mib).filter((v) => v);
  const min_idle = idleVals.length ? Math.min(...idleVals) : 1.0;
  const coldVals = langs.map((l) => data[l].cold_start_ms).filter((v) => v);
  const min_cold = coldVals.length ? Math.min(...coldVals) : 1.0;
  const eff_profile_entries = langs
    .map((l) => {
      const ratios: number[] = [];
      for (const [sc] of scenarios) {
        if (sc in data[l].endpoints && min_peak_sc[sc] > 0) {
          ratios.push(min_peak_sc[sc] / Math.max(med(l, sc).peak_anon_mib, 0.01));
        }
      }
      ratios.push(min_idle / Math.max(data[l].idle_anon_mib, 0.01), min_cold / Math.max(data[l].cold_start_ms, 0.01));
      return [l, geo_score(ratios), COLORS[l]] as [string, number, string];
    })
    .sort((a, b) => b[1] - a[1]);
  profile_charts.push(
    hbarChart(t("rw116"), t("rw117"), eff_profile_entries, {
      fmt: (v) => n(v, 0),
      rowH: 22,
      labelW: 62,
      tipDesc: t("rw117"),
    }),
  );
  const profile_html = profile_charts.join("");

  const scen_rows_parts: string[] = [];
  const seen_groups = new Set<string>();
  for (const [sc, label, desc] of scenarios) {
    const _grp = GROUP_OF[sc];
    if (_grp && !seen_groups.has(_grp[0])) {
      seen_groups.add(_grp[0]);
      scen_rows_parts.push(`<div class="scen-group" id="grp-${_grp[0]}"><h4>${esc(groupTitle(_grp))}</h4></div>`);
    }
    const vals: Record<string, number> = Object.fromEntries(langs.map((l) => [l, med(l, sc).rps]));
    const mx = Math.max(...Object.values(vals)) || 1.0;
    const sc_max_p99 = Math.max(...langs.map((l) => med(l, sc).p99_ms));
    const div = sc_max_p99 >= 1000 ? 1000.0 : 1.0;
    const unit = div > 1 ? "s" : "ms";
    void unit;
    const rps_digits = labelDigits(Object.values(vals), 2);
    const rows: string[] = [];
    const latf = (v: number): string => {
      const x = v / div;
      const d = x >= 100 ? 0 : x >= 10 ? 1 : 2;
      return fmtFixed(x, d);
    };
    const lat_unit = div === 1 ? t("rw118") : t("rw119");
    for (const l of [...langs].sort((a, b) => vals[b] - vals[a])) {
      const mm = med(l, sc);
      const e = data[l].endpoints[sc];
      const post = e.post_anon_mib ?? null;
      const pk = mm.peak_anon_mib;
      const post_txt =
        post && pk > 0 ? `<span class="mem-post">${t("rw120")} ${fmtFixed((post / pk) * 100.0, 0)}%</span>` : "";
      const tail = mm.p50_ms ? mm.p99_ms / mm.p50_ms : 0;
      const cpu_txt =
        "cpu_util_pct" in mm && "cpu_cores" in mm && "cpu_ms_per_req" in mm
          ? `<span>CPU ${n(mm.cpu_cores, 2)} c / ${n(mm.cpu_util_pct)}%</span>` +
            `<span class="cpu-ms">${n(mm.cpu_ms_per_req, mm.cpu_ms_per_req < 1 ? 4 : 2)} ms/req</span>`
          : "";
      const lat_tip = t(
        "rw121",
        LANG_NAMES[l],
        latf(mm.p50_ms),
        lat_unit,
        latf(mm.p95_ms),
        latf(mm.p99_ms),
        fmtFixed(tail, 1),
      );
      const _bar = (v: number): number => (mm.p99_ms ? Math.max(4.0, Math.min(100.0, (100.0 * v) / mm.p99_ms)) : 4.0);
      const lat_tip_html =
        `<span class="tip-title">${t("rw122")} · ${LANG_NAMES[l]}</span>` +
        `<span class="tip-row"><span class="tip-k">p50</span><span class="tip-v">${latf(mm.p50_ms)} ${lat_unit}</span><span class="tip-bar"><i style="width:${fmtFixed(_bar(mm.p50_ms), 1)}%;background:#3FB68B"></i></span></span>` +
        `<span class="tip-row"><span class="tip-k">p95</span><span class="tip-v">${latf(mm.p95_ms)} ${lat_unit}</span><span class="tip-bar"><i style="width:${fmtFixed(_bar(mm.p95_ms), 1)}%;background:#E8A33D"></i></span></span>` +
        `<span class="tip-row"><span class="tip-k">p99</span><span class="tip-v">${latf(mm.p99_ms)} ${lat_unit}</span><span class="tip-bar"><i style="width:${fmtFixed(_bar(mm.p99_ms), 1)}%;background:#E05656"></i></span></span>` +
        `<span class="tip-foot">p99/p50 <b>${fmtFixed(tail, 1)}×</b></span>`;
      rows.push(
        `<div class="srow" data-lang="${l}">` +
          `<span class="slang" style="color:${COLORS[l]}">${LANG_NAMES[l]}</span>` +
          `<div class="srps"><div class="strack"><i style="width:${fmtFixed(Math.max(2.0, (100.0 * vals[l]) / mx), 1)}%;background:${COLORS[l]}"></i></div><span class="srps-n"><b>${n(vals[l], rps_digits)}</b><span class="lat-hint" data-tip="${esc(lat_tip)}" data-tip-html="${esc(lat_tip_html)}" role="img" aria-label="${esc(lat_tip)}">⏱</span></span></div>` +
          `<div class="smem"><span>${pk ? n(pk, 1) : "—"}${pk ? t("rw123") : ""}</span>${post_txt}</div>` +
          `<div class="scpu">${cpu_txt}</div>` +
          `</div>`,
      );
    }
    scen_rows_parts.push(
      `<div class="scen-block"><div class="scen-head"><b>${esc(label)}</b><span title="${esc(WHY[sc] ?? desc)}">${esc(desc)}</span></div>` +
        rows.join("") +
        `</div>`,
    );
  }
  const scen_rows_html = scen_rows_parts.join("");

  const postPctStr = (l: string, sc: string): string => {
    const v = post_pct(l, sc);
    return v === null ? "—" : `${fmtFixed(v, 0)}%`;
  };
  const post_pct = (l: string, sc: string): number | null => {
    const e = data[l].endpoints[sc];
    if (!e || !e.post_anon_mib) return null;
    const pk = e.median.peak_anon_mib;
    return pk > 0 ? (e.post_anon_mib / pk) * 100.0 : null;
  };
  const best_lang = (sc: string): string => maxBy(langs, (l) => med(l, sc).rps);
  const mark = (l: string, sc: string): string => (best_lang(sc) === l ? t("rw124") : "");
  const mem_range = (l: string): string => {
    const vals = scenarios.map(([sc]) => med(l, sc).peak_anon_mib);
    return `${n(Math.min(...vals), 1)}–${n(Math.max(...vals), 1)}`;
  };
  const mix_deg = (l: string): number | null => {
    const e = data[l].endpoints;
    if (!("mixed" in e)) return null;
    const iso = med(l, "db_read").p99_ms;
    if (iso <= 0) return null;
    return e.mixed.routes.read.p99_ms / iso;
  };
  const fmt_deg = (l: string): string => {
    const v = mix_deg(l);
    return v !== null ? fmtFixed(v, 2) : "—";
  };
  let max_ramp_step_all = 120000;
  {
    const vals: number[] = [];
    for (const l of langs) for (const step of data[l].ramp?.steps ?? []) vals.push(step.target_rps || 0);
    if (vals.length) max_ramp_step_all = Math.max(...vals);
  }

  const rw_notes: string[] = [];
  if ("mixed" in data[langs[0]].endpoints) {
    const order = [...langs].sort((a, b) => med(b, "mixed").rps - med(a, "mixed").rps);
    const totals = order.map((l) => `${LANG_NAMES[l]} ${kfmt(med(l, "mixed").rps)}`).join(", ");
    const deg_parts: string[] = [];
    for (const l of langs) {
      if (!("mixed" in data[l].endpoints)) continue;
      const ratio = mix_deg(l);
      if (ratio === null) continue;
      const iso = med(l, "db_read").p99_ms;
      const mixp = data[l].endpoints.mixed.routes.read.p99_ms;
      if (["go", "rust", "kotlin", "bun"].includes(l)) {
        deg_parts.push(`${LANG_NAMES[l]} ${fmtFixed(ratio, 2)}× (${fmtFixed(iso, 2)} → ${fmtFixed(mixp, 2)} ms)`);
      } else deg_parts.push(`${LANG_NAMES[l]} ${fmtFixed(ratio, 2)}×`);
    }
    const qr_go = "mixed" in data.go.endpoints ? data.go.endpoints.mixed.routes.qr.p99_ms : 0.0;
    const qr_others = langs
      .filter((l) => l !== "go" && "mixed" in data[l].endpoints)
      .map((l) => data[l].endpoints.mixed.routes.qr.p99_ms);
    const rng = qr_others.length
      ? `${fmtFixed(Math.min(...qr_others), 2)}–${fmtFixed(Math.max(...qr_others), 2)}`
      : "—";
    rw_notes.push(t("rw125", totals, LANG_NAMES[order[0]], deg_parts.join(", "), fmtFixed(qr_go, 2), rng));
  }
  if ("transfer" in data[langs[0]].endpoints) {
    const order = [...langs].sort((a, b) => med(b, "transfer").rps - med(a, "transfer").rps);
    const txt = order
      .map((l) => `${LANG_NAMES[l]} ${n(med(l, "transfer").rps)} rps (p99 ${n(med(l, "transfer").p99_ms, 1)} ms)`)
      .join(", ");
    rw_notes.push(t("rw126", txt));
  }
  if ("pipeline20" in data[langs[0]].endpoints) {
    const tech: Record<string, string> = {
      go: "pgx.Batch",
      rust: "try_join_all",
      node: "Promise.all",
      bun: "Promise.all",
      "bun-aot": "Promise.all",
      deno: "Promise.all",
      elixir: t("rw127"),
      python: t("rw128"),
      kotlin: t("rw129"),
      php: t("rw130"),
      csharp: "NpgsqlBatch",
      java: t("rw131"),
      cpp: t("rw132"),
    };
    const order = [...langs].sort((a, b) => med(b, "pipeline20").rps - med(a, "pipeline20").rps);
    const txt = order
      .map(
        (l) =>
          `${LANG_NAMES[l]} ${n(med(l, "pipeline20").rps)} (p99 ${n(med(l, "pipeline20").p99_ms)}${t("rw133")}, ${tech[l] ?? t("rw134")})`,
      )
      .join(", ");
    rw_notes.push(`<b>Pipeline 20 SQL</b>: ${txt}.`);
  }
  if ("cache_read" in data[langs[0]].endpoints) {
    const dbqs: number[] = langs.map((l) => cache_dbq(l, "cache_read")).filter((v) => typeof v === "number");
    const reqs = langs.filter((l) => "cache_read" in data[l].endpoints).map((l) => med(l, "cache_read").requests);
    const order = [...langs].sort((a, b) => med(b, "cache_read").rps - med(a, "cache_read").rps);
    const txt = order.map((l) => `${LANG_NAMES[l]} ${kfmt(med(l, "cache_read").rps)}`).join(", ");
    rw_notes.push(
      t(
        "rw135",
        dbqs.length ? Math.min(...dbqs) : 0,
        dbqs.length ? Math.max(...dbqs) : 0,
        n(Math.min(...reqs)),
        n(Math.max(...reqs)),
        txt,
      ),
    );
  }
  if ("cache_mixed" in data[langs[0]].endpoints) {
    const dbqs: number[] = langs.map((l) => cache_dbq(l, "cache_mixed")).filter((v) => typeof v === "number");
    const order = [...langs].sort((a, b) => med(b, "cache_mixed").rps - med(a, "cache_mixed").rps);
    const txt = order.map((l) => `${LANG_NAMES[l]} ${kfmt(med(l, "cache_mixed").rps)}`).join(", ");
    const p99s = langs.map((l) => med(l, "cache_mixed").p99_ms);
    const errSum = Math.trunc(langs.reduce((a, l) => a + (med(l, "cache_mixed").errors || 0), 0));
    rw_notes.push(
      t(
        "rw136",
        fmtFixed(Math.min(...p99s), 1),
        fmtFixed(Math.max(...p99s), 1),
        errSum,
        n(dbqs.length ? Math.min(...dbqs) : 0),
        n(dbqs.length ? Math.max(...dbqs) : 0),
        txt,
      ),
    );
  }
  if (langs.every((l) => "media" in data[l].endpoints)) {
    const order = [...langs].sort((a, b) => med(b, "media").rps - med(a, "media").rps);
    const txt = order
      .map(
        (l) =>
          `${LANG_NAMES[l]} ${n(med(l, "media").rps)} (p99 ${n(med(l, "media").p99_ms, 0)} ms, ${n(med(l, "media").cpu_ms_per_req, 2)} ms CPU)`,
      )
      .join(", ");
    const media_rps = langs.filter((l) => "media" in data[l].endpoints).map((l) => med(l, "media").rps);
    const media_cpu = langs
      .filter((l) => "media" in data[l].endpoints && "cpu_ms_per_req" in med(l, "media"))
      .map((l) => med(l, "media").cpu_ms_per_req);
    const media_rng = `${fmtFixed(Math.min(...media_rps), 0)}–${fmtFixed(Math.max(...media_rps), 0)}`;
    const media_cpu_rng = `${fmtFixed(Math.min(...media_cpu), 2)}–${fmtFixed(Math.max(...media_cpu), 2)}`;
    const errSum = Math.trunc(langs.reduce((a, l) => a + (med(l, "media").errors || 0), 0));
    rw_notes.push(t("rw137", txt, media_rng, media_cpu_rng, errSum));
  }
  if ("qr" in data[langs[0]].endpoints) {
    const order = [...langs].sort((a, b) => med(b, "qr").rps - med(a, "qr").rps);
    const txt = order
      .map(
        (l) =>
          `${LANG_NAMES[l]} ${n(med(l, "qr").rps)} (p99 ${n(med(l, "qr").p99_ms, 1)} ms, ${n(med(l, "qr").peak_anon_mib, 1)} MiB)`,
      )
      .join(", ");
    const pmin_qr = Math.min(...langs.map((l) => med(l, "qr").peak_anon_mib));
    const pmax_qr = Math.max(...langs.map((l) => med(l, "qr").peak_anon_mib));
    const up_post = langs
      .filter((l) => "upload" in data[l].endpoints && post_pct(l, "upload") !== null)
      .map(
        (l) =>
          `${LANG_NAMES[l]} ${n(med(l, "upload").peak_anon_mib, 1)} MiB / ${fmtFixed(post_pct(l, "upload") as number, 0)}%`,
      )
      .join(", ");
    const qr_post = langs
      .filter((l) => post_pct(l, "qr") !== null)
      .sort((a, b) => (post_pct(a, "qr") ?? 999) - (post_pct(b, "qr") ?? 999))
      .map((l) => `${LANG_NAMES[l]} ${fmtFixed(post_pct(l, "qr") as number, 0)}%`)
      .join(", ");
    const node_up = data.node.endpoints.upload.median;
    const node_sw = data.node.sweep[data.node.sweep.length - 1];
    rw_notes.push(
      t(
        "rw138",
        langs.length,
        txt,
        n(pmin_qr, 1),
        n(pmax_qr, 1),
        n(node_up.peak_anon_mib, 1),
        n(node_up.p99_ms, 1),
        n(node_sw.p99_ms),
        kfmt(node_sw.rps),
        up_post,
        qr_post,
      ),
    );
  }

  if (langs.includes("java")) {
    const sw_j = data.java.sweep?.length ? data.java.sweep[data.java.sweep.length - 1] : null;
    rw_notes.push(
      t(
        "rw218",
        kfmt(med("java", "auth").rps),
        kfmt(med("java", "cache_read").rps),
        n(med("java", "qr").rps),
        kfmt(med("java", "db_read").rps),
        kfmt(med("java", "parse").rps),
        n(med("java", "aggregate").rps),
        n(med("java", "pipeline20").rps),
        kfmt(med("java", "mixed").rps),
        fmt_deg("java"),
        n(med("java", "transfer").rps),
        sw_j ? t("rw211", SW_LBL, kfmt(sw_j.rps), n(sw_j.p99_ms), MS_U) : "",
        n(med("java", "argon2").rps),
        n(med("java", "argon2").peak_anon_mib, 1),
        n(data.java.idle_anon_mib, 1),
        n(data.java.cold_start_ms),
      ),
    );
  }
  if (langs.includes("deno")) {
    const sw_d = data.deno.sweep?.length ? data.deno.sweep[data.deno.sweep.length - 1] : null;
    rw_notes.push(
      t(
        "rw219",
        kfmt(med("deno", "db_read").rps),
        kfmt(med("deno", "cache_read").rps),
        kfmt(med("deno", "auth").rps),
        kfmt(med("deno", "mixed").rps),
        fmt_deg("deno"),
        n(med("deno", "pipeline20").rps),
        n(med("deno", "transfer").rps),
        sw_d ? t("rw211", SW_LBL, kfmt(sw_d.rps), n(sw_d.p99_ms), MS_U) : "",
        n(med("deno", "upload").rps),
        n(med("deno", "qr").rps),
        n(med("deno", "argon2").rps),
        n(med("deno", "argon2").peak_anon_mib, 1),
        postPctStr("deno", "argon2"),
        n(data.deno.idle_anon_mib, 1),
        n(data.deno.cold_start_ms),
      ),
    );
  }
  if (langs.includes("elixir")) {
    const sw_e = data.elixir.sweep?.length ? data.elixir.sweep[data.elixir.sweep.length - 1] : null;
    rw_notes.push(
      t(
        "rw220",
        kfmt(med("elixir", "db_read").rps),
        kfmt(med("elixir", "db_write").rps),
        kfmt(med("elixir", "cache_read").rps),
        kfmt(med("elixir", "auth").rps),
        kfmt(med("elixir", "upload").rps),
        kfmt(med("elixir", "stream").rps),
        kfmt(med("elixir", "parse").rps),
        n(med("elixir", "aggregate").rps),
        n(med("elixir", "qr").rps),
        kfmt(med("elixir", "mixed").rps),
        fmt_deg("elixir"),
        n(med("elixir", "pipeline20").rps),
        n(med("elixir", "transfer").rps),
        sw_e ? t("rw211", SW_LBL, kfmt(sw_e.rps), n(sw_e.p99_ms), MS_U) : "",
        n(med("elixir", "password").rps),
        n(med("elixir", "argon2").rps),
        n(med("elixir", "argon2").peak_anon_mib, 1),
        postPctStr("elixir", "argon2"),
        n(data.elixir.idle_anon_mib, 1),
        n(data.elixir.cold_start_ms),
      ),
    );
  }
  if (langs.includes("bun-aot")) {
    const sw_ba = data["bun-aot"].sweep?.length ? data["bun-aot"].sweep[data["bun-aot"].sweep.length - 1] : null;
    const rmp_ba = data["bun-aot"].ramp || {};
    const rmp_b = data.bun.ramp || {};
    const bun_break_txt = rmp_b.breaking_rps ? n(rmp_b.breaking_rps) : `>${n(max_ramp_step_all)} ${t("rw139")}`;
    rw_notes.push(
      t(
        "rw140",
        n(data["bun-aot"].idle_anon_mib, 1),
        n(data["bun-aot"].cold_start_ms),
        n(data.bun.idle_anon_mib, 1),
        n(data.bun.cold_start_ms),
        kfmt(med("bun-aot", "db_read").rps),
        kfmt(med("bun-aot", "parse").rps),
        n(med("bun-aot", "qr").rps),
        kfmt(med("bun-aot", "mixed").rps),
        kfmt(med("bun", "mixed").rps),
        kfmt(med("bun-aot", "upload").rps),
        n(med("bun-aot", "media").rps),
        kfmt(sw_ba.rps),
        n(sw_ba.p99_ms),
        n(rmp_ba.max_clean_rps || 0),
        n(rmp_ba.breaking_rps || 0),
        n(rmp_b.max_clean_rps || 0),
        bun_break_txt,
        n(med("bun-aot", "argon2").rps),
        n(med("bun-aot", "argon2").peak_anon_mib, 1),
      ),
    );
  }
  rw_notes.push(
    t(
      "rw141",
      kfmt(med("rust", "auth").rps),
      mark("rust", "auth"),
      kfmt(med("rust", "db_write").rps),
      mark("rust", "db_write"),
      kfmt(med("rust", "db_read").rps),
      kfmt(med("rust", "cache_read").rps),
      mark("rust", "cache_read"),
      n(med("rust", "qr").rps),
      mem_range("rust"),
      n(data.rust.idle_anon_mib, 1),
      kfmt(med("bun", "db_read").rps),
      mark("bun", "db_read"),
      kfmt(med("bun", "upload").rps),
      mark("bun", "upload"),
      kfmt(med("bun", "auth").rps),
      n(med("bun", "password").rps),
      mark("bun", "password"),
      kfmt(med("bun", "cache_read").rps),
      mem_range("bun"),
      fmt_deg("bun"),
    ),
  );
  rw_notes.push(
    t(
      "rw142",
      kfmt(med("kotlin", "upload").rps),
      kfmt(med("kotlin", "cache_read").rps),
      n(med("kotlin", "qr").rps),
      kfmt(med("kotlin", "db_write").rps),
      n(med("kotlin", "transfer").rps),
      mem_range("kotlin"),
      kfmt(med("go", "stream").rps),
      kfmt(med("go", "parse").rps),
      n(med("go", "transfer").rps),
      mem_range("go"),
      kfmt(med("node", "db_read").rps),
      kfmt(med("node", "cache_read").rps),
      n(med("node", "qr").rps),
      n(med("node", "qr").p99_ms),
      kfmt(med("node", "upload").rps),
      kfmt(med("python", "db_read").rps),
      kfmt(med("python", "auth").rps),
      kfmt(med("python", "cache_read").rps),
      n(med("python", "qr").rps),
      mem_range("python"),
      kfmt(med("php", "stream").rps),
      kfmt(med("php", "cache_read").rps),
      n(med("php", "qr").rps),
      n(med("php", "pipeline20").rps),
      n(med("php", "transfer").rps),
      kfmt(med("php", "db_write").rps),
      n(med("php", "aggregate").rps),
    ),
  );
  if (langs.includes("csharp")) {
    rw_notes.push(
      t(
        "rw143",
        n(med("csharp", "qr").rps),
        mark("csharp", "qr"),
        kfmt(med("csharp", "auth").rps),
        kfmt(med("csharp", "cache_read").rps),
        n(med("csharp", "pipeline20").rps),
        kfmt(med("csharp", "mixed").rps),
        fmt_deg("csharp"),
        n(med("csharp", "aggregate").rps),
        n(med("csharp", "transfer").rps),
        mem_range("csharp"),
        n(data.csharp.idle_anon_mib, 1),
        n(data.csharp.cold_start_ms),
      ),
    );
  }
  if ("password" in data[langs[0]].endpoints) {
    const pw_rps = langs.map((l) => med(l, "password").rps);
    const pw_p99 = langs.map((l) => med(l, "password").p99_ms / 1000.0);
    const sw_ord = [...langs].sort(
      (a, b) => data[b].sweep[data[b].sweep.length - 1].rps - data[a].sweep[data[a].sweep.length - 1].rps,
    );
    const sw_txt = sw_ord
      .map((l) => {
        const s = data[l].sweep[data[l].sweep.length - 1];
        return `${LANG_NAMES[l]} ${kfmt(s.rps)} (p99 ${n(s.p99_ms)} ms)`;
      })
      .join(", ");
    rw_notes.push(
      t(
        "rw144",
        n(Math.min(...pw_rps)),
        n(Math.max(...pw_rps)),
        fmtFixed(Math.min(...pw_p99), 1),
        fmtFixed(Math.max(...pw_p99), 1),
        sw_txt,
      ),
    );
  }
  if ("argon2" in data[langs[0]].endpoints) {
    const a_rps: [number, string][] = langs
      .map((l) => [med(l, "argon2").rps, l] as [number, string])
      .sort((a, b) => tupleCmp(b, a));
    const rtxt = a_rps.map(([v, l]) => `${LANG_NAMES[l]} ${n(v)}`).join(", ");
    const p50s = langs.map((l) => med(l, "argon2").p50_ms);
    const p99s = langs.map((l) => med(l, "argon2").p99_ms);
    const peaks: [number, string][] = langs
      .map((l) => [med(l, "argon2").peak_anon_mib, l] as [number, string])
      .sort(tupleCmp);
    const post_a = langs
      .filter((l) => post_pct(l, "argon2") !== null)
      .sort((a, b) => -(post_pct(a, "argon2") || 0) - -(post_pct(b, "argon2") || 0))
      .map((l) => `${LANG_NAMES[l]} ${fmtFixed(post_pct(l, "argon2") as number, 0)}%`)
      .join(", ");
    rw_notes.push(
      t(
        "rw145",
        n(a_rps[a_rps.length - 1][0]),
        n(a_rps[0][0]),
        rtxt,
        fmtFixed(Math.min(...p50s) / 1000, 1),
        fmtFixed(Math.max(...p50s) / 1000, 1),
        fmtFixed(Math.min(...p99s) / 1000, 1),
        fmtFixed(Math.max(...p99s) / 1000, 1),
        n(peaks[0][0], 0),
        LANG_NAMES[peaks[0][1]],
        n(peaks[peaks.length - 1][0], 0),
        LANG_NAMES[peaks[peaks.length - 1][1]],
        post_a,
      ),
    );
  }
  if (has_cpu && cpu_ok("db_read")) {
    const db_ord = [...langs].sort((a, b) => med(a, "db_read").cpu_ms_per_req - med(b, "db_read").cpu_ms_per_req);
    const db_txt = db_ord.map((l) => `${LANG_NAMES[l]} ${n(med(l, "db_read").cpu_ms_per_req, 4)}`).join(", ");
    const db_utils = langs.map((l) => med(l, "db_read").cpu_util_pct);
    let thr_max = 0.0;
    {
      const vals: number[] = [];
      for (const l of langs) for (const [sc] of cpu_scenarios) vals.push(med(l, sc).cpu_throttled_pct ?? 0.0);
      if (vals.length) thr_max = Math.max(...vals);
    }
    rw_notes.push(t("rw146", db_txt, n(Math.min(...db_utils)), n(Math.max(...db_utils)), n(thr_max, 1)));
  }
  if (parity.length) {
    const top_parts = parity
      .filter((x) => x.idx !== null)
      .map((x) => `${LANG_NAMES[x.lang]} ${fmtFixed(x.idx as number, 2)}×`)
      .join(", ");
    rw_notes.push(t("rw147", top_parts));
  }
  if (ramp_langs.length) {
    const top_ramp = [...ramp_langs].sort(
      (a, b) => (data[b].ramp.max_clean_rps || 0) - (data[a].ramp.max_clean_rps || 0),
    );
    let max_ramp_step = 120000;
    {
      const vals: number[] = [];
      for (const l of ramp_langs) for (const step of data[l].ramp.steps ?? []) vals.push(step.target_rps || 0);
      if (vals.length) max_ramp_step = Math.max(...vals);
    }
    const ramp_break_txt = (l: string): string => {
      const b = data[l].ramp.breaking_rps || 0;
      return b ? n(b) : `>${n(max_ramp_step)} ${t("rw148")}`;
    };
    const txt_ramp = top_ramp
      .map((l) => `${LANG_NAMES[l]} ${n(data[l].ramp.max_clean_rps || 0)} → ${ramp_break_txt(l)}`)
      .join(", ");
    rw_notes.push(t("rw149", txt_ramp));
  }
  const rw_notes_html = localizeNotes(rw_notes.map((b) => `      <li>${b}</li>`).join("\n"));

  const _rank_ep = (ep: string, key = "rps", reverse = true): [number, string][] => {
    const arr: [number, string][] = langs
      .filter((l) => ep in data[l].endpoints && key in med(l, ep))
      .map((l) => [med(l, ep)[key], l] as [number, string]);
    arr.sort((a, b) => (reverse ? tupleCmp(b, a) : tupleCmp(a, b)));
    return arr;
  };

  const short_notes: string[] = [];
  if (langs.every((l) => "mixed" in data[l].endpoints)) {
    const mr: [number, string][] = langs
      .map((l) => [med(l, "mixed").rps, l] as [number, string])
      .sort((a, b) => tupleCmp(b, a));
    const md: [number, string][] = langs
      .map((l) => [mix_deg(l), l] as [number | null, string])
      .filter((x): x is [number, string] => x[0] !== null)
      .sort(tupleCmp as any);
    short_notes.push(
      t(
        "rw150",
        LANG_NAMES[mr[0][1]],
        n(mr[0][0]),
        LANG_NAMES[mr[mr.length - 1][1]],
        n(mr[mr.length - 1][0]),
        LANG_NAMES[md[0][1]],
        fmtFixed(md[0][0], 2),
        LANG_NAMES[md[md.length - 1][1]],
        fmtFixed(md[md.length - 1][0], 2),
      ),
    );
  }
  if (langs.every((l) => "cache_mixed" in data[l].endpoints)) {
    const cm = _rank_ep("cache_mixed");
    short_notes.push(
      t("rw151", LANG_NAMES[cm[0][1]], kfmt(cm[0][0]), LANG_NAMES[cm[cm.length - 1][1]], kfmt(cm[cm.length - 1][0])),
    );
  }
  if (langs.every((l) => "transfer" in data[l].endpoints)) {
    const tr = _rank_ep("transfer");
    short_notes.push(
      t("rw152", LANG_NAMES[tr[0][1]], n(tr[0][0]), LANG_NAMES[tr[tr.length - 1][1]], n(tr[tr.length - 1][0])),
    );
  }
  if (langs.every((l) => "pipeline20" in data[l].endpoints)) {
    const pl = _rank_ep("pipeline20");
    short_notes.push(
      t("rw153", LANG_NAMES[pl[0][1]], n(pl[0][0]), LANG_NAMES[pl[pl.length - 1][1]], n(pl[pl.length - 1][0])),
    );
  }
  if (langs.every((l) => "argon2" in data[l].endpoints)) {
    const ar = _rank_ep("argon2");
    const pk: [number, string][] = langs
      .map((l) => [med(l, "argon2").peak_anon_mib, l] as [number, string])
      .sort((a, b) => tupleCmp(b, a));
    short_notes.push(
      t(
        "rw154",
        LANG_NAMES[ar[0][1]],
        n(ar[0][0]),
        LANG_NAMES[ar[ar.length - 1][1]],
        n(ar[ar.length - 1][0]),
        n(pk[0][0], 1),
        LANG_NAMES[pk[0][1]],
        n(pk[pk.length - 1][0], 1),
        LANG_NAMES[pk[pk.length - 1][1]],
      ),
    );
  }
  if (langs.every((l) => "media" in data[l].endpoints)) {
    const md2 = _rank_ep("media");
    short_notes.push(
      t("rw155", LANG_NAMES[md2[0][1]], n(md2[0][0]), LANG_NAMES[md2[md2.length - 1][1]], n(md2[md2.length - 1][0])),
    );
  }
  if (langs.every((l) => "qr" in data[l].endpoints)) {
    const qr2 = _rank_ep("qr");
    short_notes.push(
      t(
        "rw156",
        LANG_NAMES[qr2[0][1]],
        n(qr2[0][0]),
        LANG_NAMES[qr2[qr2.length - 1][1]],
        n(qr2[qr2.length - 1][0]),
        langs.length,
      ),
    );
  }
  const ramp_short: [number, string][] = langs
    .filter((l) => data[l].ramp)
    .map((l) => [data[l].ramp.max_clean_rps || 0, l] as [number, string]);
  if (ramp_short.length) {
    ramp_short.sort((a, b) => tupleCmp(b, a));
    short_notes.push(
      t(
        "rw157",
        LANG_NAMES[ramp_short[0][1]],
        n(ramp_short[0][0]),
        LANG_NAMES[ramp_short[ramp_short.length - 1][1]],
        n(ramp_short[ramp_short.length - 1][0]),
      ),
    );
  }
  const rw_short_notes_html = localizeNotes(short_notes.map((b) => `      <li>${b}</li>`).join("\n"));

  const cost_sorted = Object.entries(COST_PROVIDERS).sort(
    (a, b) => costComponents(a[1]).monthly - costComponents(b[1]).monthly,
  );
  const provider_html_rows: string[] = [];
  for (const [key, p] of cost_sorted) {
    const c = costComponents(p);
    const disk_part = c.storage_gb > 0 ? t("rw158", n(c.storage_gb)) : t("rw159");
    const unit_h = t("rw160");
    const unit_mo = t("rw161");
    const unit_gib = t("rw162");
    const spec_cell = (spec: any): string =>
      `<td><span class="cell-price">${moneyHtml(spec[1], 4, unit_h)}</span>` +
      `<span class="cell-price">${moneyHtml(spec[2], 2, unit_mo)}</span>` +
      `<small>${esc(spec[0])}</small></td>`;
    const stack_cell =
      `<td><span class="cell-price">${moneyHtml(c.hourly, 4, unit_h)}</span>` +
      `<span class="cell-price">${moneyHtml(c.monthly, 2, unit_mo)}</span></td>`;
    const storage =
      `${moneyHtml(c.storage_m + c.backup_m, 2, unit_mo)}` + `<small>${esc(disk_part)} + ${t("rw163")}</small>`;
    const ipv4 = `${moneyHtml(c.ipv4_m, 2, unit_mo)}` + `<small>${esc(ptext(key, p, "ipv4_note"))}</small>`;
    const egress = `${moneyHtml(p.egress_eur_gb, 4, unit_gib)}` + `<small>${esc(ptext(key, p, "egress_note"))}</small>`;
    provider_html_rows.push(
      `<tr><td><b>${esc(p.name)}</b><small>${esc(ptext(key, p, "region"))}</small></td>` +
        `<td class="country">${esc(ptext(key, p, "country"))}</td>` +
        stack_cell +
        spec_cell(p.app) +
        spec_cell(p.pg) +
        spec_cell(p.redis) +
        spec_cell(p.s3) +
        `<td>${storage}</td><td>${ipv4}</td><td>${egress}</td></tr>`,
    );
  }
  const provider_table =
    '<div class="table-wrap"><table class="text-table"><thead><tr>' +
    `<th>${t("rw164")}</th>` +
    `<th class="country">${t("rw165")}</th>` +
    `<th>${t("rw166")}</th>` +
    `<th>${t("rw167")}</th>` +
    `<th>${t("rw168")}</th>` +
    `<th>${t("rw169")}</th>` +
    `<th>${t("rw170")}</th>` +
    `<th>${t("rw171")}</th>` +
    `<th>${t("rw172")}</th>` +
    `<th>${t("rw173")}</th>` +
    "</tr></thead><tbody>" +
    provider_html_rows.join("") +
    "</tbody></table></div>";

  const cost_tables: string[] = [];
  const cost_tab_buttons: string[] = [];
  cost_sorted.forEach(([key, p], idx) => {
    const rows: TableCell[][] = [];
    for (const [sc, label] of scenarios) {
      const row: TableCell[] = [label];
      for (const l of langs) {
        if (!(sc in data[l].endpoints)) {
          row.push(null);
        } else {
          const _rps = med(l, sc).rps;
          const _tot = costPer1m(p, _rps, sc);
          row.push(_tot === null ? null : [_tot, moneyHtml(_tot, null, "", false, costComputePer1m(p, _rps))]);
        }
      }
      rows.push(row);
    }
    const c = costComponents(p);
    const active = idx === 0 ? " active" : "";
    const cpu_badge = `<span class="cpu-badge ${p.cpu_type}">${p.cpu_type === "dedicated" ? t("rw174") : t("rw175")}</span>`;
    cost_tab_buttons.push(
      `<button type="button" role="tab" data-prov="${key}" aria-selected="${idx === 0 ? "true" : "false"}"` +
        ` class="${active.trim()}">${esc(p.name)}${cpu_badge}</button>`,
    );
    cost_tables.push(
      `<div class="prov-panel${active}" data-prov="${key}">` +
        `<h4 class="table-title">${esc(p.name)}${cpu_badge} — ${esc(ptext(key, p, "region"))}</h4>` +
        `<p class="lead">${t("rw176")} ${moneyHtml(c.monthly, 2, t("rw177"))} ` +
        `(${moneyHtml(c.hourly, 4, t("rw178"))}) · ` +
        `${t("rw179")} ${moneyHtml(p.egress_eur_gb, 4, t("rw180"))} · ${esc(ptext(key, p, "note"))}</p>` +
        htmlTable([curToken(t("rw181")), ...langs], rows, {
          best: "min",
          fmt: (v) => moneyHtml(v, null, "", false),
          rawHtml: true,
          rawHeaders: true,
        }) +
        "</div>",
    );
  });
  const cost_tables_html = cost_tables.join("");
  const cost_tabs_html =
    `<div class="prov-tabs" role="tablist" aria-label="${t("rw182")}">` + cost_tab_buttons.join("") + "</div>";

  let micro_cost_html = "";
  if (Object.keys(micro_wall).length) {
    const mc_rows: TableCell[][] = [];
    for (const l of langs) {
      if (!(l in micro_wall)) continue;
      mc_rows.push([l, ...cost_sorted.map(([, p]) => ((micro_wall[l] * 1e6) / 3600.0) * p.app[1])]);
    }
    if (mc_rows.length) {
      micro_cost_html =
        `<h4 class="table-title">${t("rw183")}</h4>` +
        `<p class="lead">${t("rw184")}</p>` +
        htmlTable([curToken(t("rw185")), ...cost_sorted.map(([, p]) => p.name)], mc_rows, {
          best: "min",
          fmt: (v) => moneyHtml(v, null, "", false),
          rawHtml: true,
          rawHeaders: true,
        });
    }
  }

  let mixed_best: [number, string, string] | null = null;
  if ("mixed" in data[langs[0]].endpoints) {
    for (const [, p] of cost_sorted) {
      for (const l of langs) {
        if (!("mixed" in data[l].endpoints)) continue;
        const v = costPer1m(p, med(l, "mixed").rps, "mixed");
        if (v !== null && (mixed_best === null || v < mixed_best[0])) {
          mixed_best = [v, p.name, l];
        }
      }
    }
  }
  const c_min = costComponents(cost_sorted[0][1]);
  const c_max = costComponents(cost_sorted[cost_sorted.length - 1][1]);
  const cost_lead =
    t(
      "rw214",
      moneyHtml(c_min.monthly, 2, t("rw215")),
      esc(cost_sorted[0][1].name),
      moneyHtml(c_max.monthly, 2, t("rw215")),
      esc(cost_sorted[cost_sorted.length - 1][1].name),
    ) +
    (mixed_best
      ? t("rw216", LANG_NAMES[mixed_best[2]], esc(mixed_best[1]), moneyHtml(mixed_best[0], null, t("rw217")))
      : "");
  const cur_unit_1m = curToken(t("rw186"));
  const cur_stack_mo = curToken(t("rw187"));
  const cost_bullets = [t("rw188", cur_unit_1m, cur_stack_mo), t("rw189"), t("rw190"), t("rw191"), t("rw192")];
  const cost_bullets_html = cost_bullets.map((b) => `      <li>${b}</li>`).join("\n");
  const cost_section_html = `
  <div class="cost-head">
  <h3 id="rw-cost">${t("rw193")} <span class="hint">${t("rw194")}</span></h3>
  <div class="currency-switch" role="group" aria-label="${t("rw195")}">
    <button type="button" data-cur="EUR" aria-pressed="true" title="${t("rw196")}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.4 6.6c-.9-1.4-2.3-2.2-4-2.2C10.6 4.4 7.8 7.9 7.8 12s2.8 7.6 6.6 7.6c1.7 0 3.1-.8 4-2.2"/><path d="M4.6 9.9h10.8M4.6 14h11.2"/></svg></button>
    <button type="button" data-cur="USD" aria-pressed="false" title="${t("rw197")}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M16.7 6.4c-.6-1.3-2.2-2-4.3-2-2.9 0-4.8 1.5-4.8 3.7 0 2.2 1.8 3.3 4.4 4.1 2.7.8 4.6 1.7 4.6 4 0 2.3-1.9 3.8-4.6 3.8-2.2 0-3.9-.8-4.6-2.1"/></svg></button>
    <button type="button" data-cur="RUB" aria-pressed="false" title="${t("rw198")}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.8v16.4"/><path d="M7 3.8h5.2a4.1 4.1 0 0 1 0 8.2H7"/><path d="M5.4 15.9h6.8"/></svg></button>
  </div>
  </div>
  <p class="lead">${cost_lead}</p>
  ${provider_table}
  ${micro_cost_html}
  <p><span class="view-switch" role="group" aria-label="${t("rw214")}"><button type="button" data-egress="total" aria-pressed="true">${t("rw199")}</button><button type="button" data-egress="compute" aria-pressed="false">${t("rw201")}</button></span></p>
  ${cost_tabs_html}
  <div class="prov-panels">${cost_tables_html}</div>
  <div class="notes-card">
    <h3>${t("rw205")}</h3>
    <ul class="notes">
${cost_bullets_html}
    </ul>
  </div>
`;

  const spread_rows: string[][] = [];
  for (const l of langs) {
    const per: [number, string][] = [];
    for (const [sc, label] of scenarios) {
      const e = data[l]?.endpoints?.[sc];
      if (!e) continue;
      const vals: number[] = (e.runs ?? [])
        .filter((r: any) => r.rps !== null && r.rps !== undefined)
        .map((r: any) => Number(r.rps));
      const med_rps = e.median?.rps;
      if (vals.length >= 2 && med_rps) {
        per.push([((Math.max(...vals) - Math.min(...vals)) / med_rps) * 100.0, label]);
      }
    }
    if (per.length) {
      const med_s = medianSorted(per.map(([x]) => x));
      // Tuple compare: value then label.
      let mx = per[0][0];
      let worst = per[0][1];
      for (const [v, lab] of per) {
        if (v > mx || (v === mx && lab > worst)) {
          mx = v;
          worst = lab;
        }
      }
      spread_rows.push([l, fmtFixed(med_s, 1), `${fmtFixed(mx, 1)} (${worst})`]);
    }
  }
  spread_rows.sort((a, b) => Number(b[1]) - Number(a[1]));
  let spread_html = "";
  if (spread_rows.length) {
    const spread_table = htmlTable([t("rw206"), t("rw207"), t("rw208")], spread_rows);
    spread_html =
      `<h3 id="rw-spread">${t("rw209")} <span class="hint">` + t("rw210") + `</span></h3>\n  ${spread_table}`;
  }

  let body: string;
  if (currentLang === "en") {
    body = `
<section id="overview" class="tab-panel">
  <div class="winners">${winners_html}</div>

  <h3 id="rw-profile">Combined profile by workload class <span class="hint">(geomean relative to leader, 100 = best in profile)</span></h3>
  <div class="grid two">${profile_html}</div>

  <div id="rw-composite">
  <h3>Composite index: performance × CPU × RAM <span class="hint">(axes normalized to the best in each scenario; the tick is the weighted composite)</span></h3>
  <div>${composite_html}</div>
  </div>

${parity_block_html}

  <div class="notes-card">
    <h3>What stands out</h3>
    <ul class="notes">
${rw_short_notes_html}
    </ul>
    <details class="fold">
      <summary>Full details and all numbers</summary>
      <ul class="notes">
${rw_notes_html}
      </ul>
    </details>
  </div>
</section>

<section id="realworld" class="tab-panel">
  <div class="cost-head">
  <h2>Real-world: HTTP, PostgreSQL, Redis, S3</h2>
  <div class="view-switch" role="group" aria-label="Stand charts">
    <button type="button" data-view="summary" aria-pressed="true">Summary</button>
    <button type="button" data-view="rps" aria-pressed="false">RPS</button>
    <button type="button" data-view="latency" aria-pressed="false">Latency</button>
    <button type="button" data-view="ram" aria-pressed="false">RAM</button>
    <button type="button" data-view="cpu" aria-pressed="false">CPU</button>
    <button type="button" data-view="loads" aria-pressed="false">Loads</button>
  </div>
  </div>
  <p class="lead">Docker (OrbStack): app 2 vCPU / 512 MiB, PostgreSQL 17 (2 vCPU / 1 GiB), Redis 7 (1 vCPU / 256 MiB), MinIO S3 (1 vCPU / 256 MiB), Go loadgen on network
  <code>rw-net</code>; c=64, warmup 1 s, measure 3 s, median of 3 runs. Date: ${esc(date)}.</p>

  <section id="rw-rows">
    <h3>Scenarios row by row: RPS · RAM · CPU <span class="hint">(one language per row: RPS bar, peak/post MiB, CPU; p50/p95/p99 and p99/p50 are in the ⏱ tooltip)</span></h3>
    <div class="scen-grid">${scen_rows_html}</div>
  </section>

  <div class="full-view">
  <h3 id="rw-rps">Throughput — RPS <span class="hint">(higher is better; scale within scenario)</span></h3>
  <div class="grid two">${throughput_html}</div>
  ${tp_table}
  <h3 id="rw-lat">Latency — p50 / p95 / p99, ms <span class="hint">(lower is better)</span></h3>
  <div class="grid two">${lat_charts.join("")}</div>
  ${lat_table}

  <h3 id="rw-tail">Tail amplification: p99 / p50 <span class="hint">(how much higher the tail is than the median; for mixed — DB read within the mix)</span></h3>
  ${heat_html}

  <h3 id="rw-mem">Peak anonymous RAM, MiB <span class="hint">(lower is better)</span></h3>
  <div class="grid two">${mem_charts.join("")}</div>
  ${mem_table}
  </div>



  <h3 id="rw-eff">Efficiency: RPS per 1 MiB RAM <span class="hint">(higher is better; log scale; 2 vCPU per container)</span></h3>
  <div class="grid two">${eff_html}</div>

  <h3 id="rw-cpu">CPU: 2 vCPU utilization and CPU cost per request <span class="hint">(median; CPU ms/request — lower is better; utilization — average busy cores at maximum RPS)</span></h3>
  <div class="grid two">${cpu_charts_html}</div>
  ${cpu_util_table}
  ${cpu_ms_table}

  <h3 id="rw-idle">RAM: idle baseline vs load delta <span class="hint">(runtime cost and load cost separately, MiB)</span></h3>
  <div class="grid two">${stacked_html}</div>

  <h3 id="rw-post">RAM release: peak vs post-load after 2 s <span class="hint">(lower post/peak is better; GC retention)</span></h3>
  <div class="grid two">${post_html}</div>

  <h3 id="rw-cold">Cold start and idle RAM</h3>
  <div class="grid two">${cold_html}${idle_html}</div>
  ${cold_table}

  <h3 id="rw-sweep">Concurrency sweep: GET /links/code-0001</h3>
  ${sweep_table}
  <details class="fold">
    <summary>Sweep charts: RPS, p99, RAM and RPS vs p99</summary>
    <div class="grid two">${sweep_html}${sweep_lat_html}</div>
    <div class="grid two">${ram_html}${scatter_html}</div>
  </details>

  <div class="full-view">
  <div class="grid two">
  <div style="min-width:0">
  <h3 id="rw-cache">Cache stampede: GET /cache/code-0001 (Redis TTL 100 ms)</h3>
  ${cache_table}
  </div>
  <div style="min-width:0">
  <h3 id="rw-cache-mixed">Cache mixed: 50% hot-key hits / 50% cold-key misses: GET /cache/code-%04d (20,000 keys, Redis TTL 100 ms)</h3>
  ${cache_mixed_table}
  </div>
  </div>
  <p class="hint" id="rw-singleflight-note"><b>PHP singleflight:</b> 8 FrankenPHP worker processes coordinate through a distributed Redis lock (<code>SET NX PX</code> + polling), unlike the in-process coalescing used by the other 12 implementations. In <code>cache_read</code>/<code>cache_mixed</code>, PHP therefore measures an extra Redis round-trip, not in-RAM singleflight.</p>

  <h3 id="rw-mixed">Mixed workload: 70% DB read / 15% cache / 10% DB write / 5% QR <span class="hint">(p50/p95/p99 — DB read within the mix only)</span></h3>
  ${mixed_table}

  <h3 id="rw-ramp">Step-load: ramp-up RPS until 1% errors / SLA 100 ms <span class="hint">(GET /links/code-0001; steps 1k→120k RPS for 2 s; 512 workers)</span></h3>
  <p class="lead">Max Clean RPS is the last step with 0 errors and p99 &lt; 50 ms; Breaking Point is the first step where errors or responses slower than the 100 ms SLA exceed 1%.</p>
  <div class="grid two">${ramp_clean_html}${ramp_break_html}</div>
  ${ramp_table}
  </div>
  ${spread_html}

</section>`;
  } else if (currentLang === "zh") {
    body = `
<section id="overview" class="tab-panel">
  <div class="winners">${winners_html}</div>

  <h3 id="rw-profile">按工作负载类别的综合画像 <span class="hint">（相对领先者的几何平均，画像内最优 = 100）</span></h3>
  <div class="grid two">${profile_html}</div>

  <div id="rw-composite">
  <h3>综合指数：性能 × CPU × RAM <span class="hint">（各轴按场景最优归一化；刻度为加权综合值）</span></h3>
  <div>${composite_html}</div>
  </div>

${parity_block_html}

  <div class="notes-card">
    <h3>要点</h3>
    <ul class="notes">
${rw_short_notes_html}
    </ul>
    <details class="fold">
      <summary>完整细节与全部数字</summary>
      <ul class="notes">
${rw_notes_html}
      </ul>
    </details>
  </div>
</section>

<section id="realworld" class="tab-panel">
  <div class="cost-head">
  <h2>真实场景：HTTP、PostgreSQL、Redis、S3</h2>
  <div class="view-switch" role="group" aria-label="图表视图">
    <button type="button" data-view="summary" aria-pressed="true">概览</button>
    <button type="button" data-view="rps" aria-pressed="false">RPS</button>
    <button type="button" data-view="latency" aria-pressed="false">延迟</button>
    <button type="button" data-view="ram" aria-pressed="false">RAM</button>
    <button type="button" data-view="cpu" aria-pressed="false">CPU</button>
    <button type="button" data-view="loads" aria-pressed="false">负载</button>
  </div>
  </div>
  <p class="lead">Docker (OrbStack): app 2 vCPU / 512 MiB, PostgreSQL 17 (2 vCPU / 1 GiB), Redis 7 (1 vCPU / 256 MiB), MinIO S3 (1 vCPU / 256 MiB), Go loadgen on network
  <code>rw-net</code>; c=64, warmup 1 s, measure 3 s, median of 3 runs. Date: ${esc(date)}.</p>

  <section id="rw-rows">
    <h3>逐行场景：RPS · RAM · CPU <span class="hint">（每行一种语言：RPS 条、峰值/残留 MiB、CPU；p50/p95/p99 与 p99/p50 在 ⏱ 提示中）</span></h3>
    <div class="scen-grid">${scen_rows_html}</div>
  </section>

  <div class="full-view">
  <h3 id="rw-rps">吞吐量 — RPS <span class="hint">（越高越好；场景内刻度）</span></h3>
  <div class="grid two">${throughput_html}</div>
  ${tp_table}
  <h3 id="rw-lat">延迟 — p50 / p95 / p99，毫秒 <span class="hint">（越低越好）</span></h3>
  <div class="grid two">${lat_charts.join("")}</div>
  ${lat_table}

  <h3 id="rw-tail">尾延迟放大：p99 / p50 <span class="hint">（尾部比中位数高多少；混合负载取其中 DB 读取）</span></h3>
  ${heat_html}

  <h3 id="rw-mem">匿名内存峰值，MiB <span class="hint">（越低越好）</span></h3>
  <div class="grid two">${mem_charts.join("")}</div>
  ${mem_table}
  </div>



  <h3 id="rw-eff">效率：每 1 MiB RAM 的 RPS <span class="hint">（越高越好；对数刻度；每容器 2 vCPU）</span></h3>
  <div class="grid two">${eff_html}</div>

  <h3 id="rw-cpu">CPU：2 vCPU 利用率与每请求 CPU 成本 <span class="hint">（中位数；CPU 毫秒/请求 — 越低越好；利用率 — 最大 RPS 时平均忙核数）</span></h3>
  <div class="grid two">${cpu_charts_html}</div>
  ${cpu_util_table}
  ${cpu_ms_table}

  <h3 id="rw-idle">RAM：空闲基线与负载增量 <span class="hint">（运行时成本与负载成本分开，MiB）</span></h3>
  <div class="grid two">${stacked_html}</div>

  <h3 id="rw-post">RAM 释放：2 秒后峰值与残留对比 <span class="hint">（残留/峰值比越低越好；GC 保留）</span></h3>
  <div class="grid two">${post_html}</div>

  <h3 id="rw-cold">冷启动与空闲内存</h3>
  <div class="grid two">${cold_html}${idle_html}</div>
  ${cold_table}

  <h3 id="rw-sweep">并发扫描：GET /links/code-0001</h3>
  ${sweep_table}
  <details class="fold">
    <summary>扫描图：RPS、p99、RAM 与 RPS 对 p99</summary>
    <div class="grid two">${sweep_html}${sweep_lat_html}</div>
    <div class="grid two">${ram_html}${scatter_html}</div>
  </details>

  <div class="full-view">
  <div class="grid two">
  <div style="min-width:0">
  <h3 id="rw-cache">缓存雪崩：GET /cache/code-0001 (Redis TTL 100 ms)</h3>
  ${cache_table}
  </div>
  <div style="min-width:0">
  <h3 id="rw-cache-mixed">混合缓存：50% 热点命中 / 50% 冷键未命中：GET /cache/code-%04d (20,000 键, Redis TTL 100 ms)</h3>
  ${cache_mixed_table}
  </div>
  </div>
  <p class="hint" id="rw-singleflight-note"><b>PHP singleflight：</b>8 个 FrankenPHP worker 进程通过分布式 Redis 锁 (<code>SET NX PX</code> + 轮询) 协调，与其他 12 个实现使用的进程内合并不同。因此在 <code>cache_read</code>/<code>cache_mixed</code> 中，PHP 测得的是额外的 Redis 往返，而不是内存内 singleflight。</p>

  <h3 id="rw-mixed">混合负载：70% DB 读取 / 15% 缓存 / 10% DB 写入 / 5% QR <span class="hint">（p50/p95/p99 — 仅混合中的 DB 读取）</span></h3>
  ${mixed_table}

  <h3 id="rw-ramp">阶梯负载：RPS 爬升至 1% 错误 / SLA 100 ms <span class="hint">（GET /links/code-0001；步进 1k→120k RPS，每步 2 s；512 workers）</span></h3>
  <p class="lead">Max Clean RPS 是错误为 0 且 p99 &lt; 50 ms 的最后一个步进；Breaking Point 是错误或慢于 100 ms SLA 的响应超过 1% 的第一个步进。</p>
  <div class="grid two">${ramp_clean_html}${ramp_break_html}</div>
  ${ramp_table}
  </div>
  ${spread_html}

</section>`;
  } else if (currentLang === "ko") {
    body = `
<section id="overview" class="tab-panel">
  <div class="winners">${winners_html}</div>

  <h3 id="rw-profile">워크로드 클래스별 종합 프로필 <span class="hint">(리더 대비 기하평균, 100 = 프로필 최고)</span></h3>
  <div class="grid two">${profile_html}</div>

  <div id="rw-composite">
  <h3>종합 지수: 성능 × CPU × RAM <span class="hint">(각 시나리오 최고값으로 정규화된 축; 틱은 가중 종합값)</span></h3>
  <div>${composite_html}</div>
  </div>

${parity_block_html}

  <div class="notes-card">
    <h3>주목할 점</h3>
    <ul class="notes">
${rw_short_notes_html}
    </ul>
    <details class="fold">
      <summary>전체 세부 정보와 모든 수치</summary>
      <ul class="notes">
${rw_notes_html}
      </ul>
    </details>
  </div>
</section>

<section id="realworld" class="tab-panel">
  <div class="cost-head">
  <h2>실전 워크로드: HTTP, PostgreSQL, Redis, S3</h2>
  <div class="view-switch" role="group" aria-label="차트 뷰">
    <button type="button" data-view="summary" aria-pressed="true">요약</button>
    <button type="button" data-view="rps" aria-pressed="false">RPS</button>
    <button type="button" data-view="latency" aria-pressed="false">지연</button>
    <button type="button" data-view="ram" aria-pressed="false">RAM</button>
    <button type="button" data-view="cpu" aria-pressed="false">CPU</button>
    <button type="button" data-view="loads" aria-pressed="false">부하</button>
  </div>
  </div>
  <p class="lead">Docker (OrbStack): app 2 vCPU / 512 MiB, PostgreSQL 17 (2 vCPU / 1 GiB), Redis 7 (1 vCPU / 256 MiB), MinIO S3 (1 vCPU / 256 MiB), Go loadgen on network
  <code>rw-net</code>; c=64, warmup 1 s, measure 3 s, median of 3 runs. Date: ${esc(date)}.</p>

  <section id="rw-rows">
    <h3>시나리오 행 단위: RPS · RAM · CPU <span class="hint">(행마다 언어 하나: RPS 막대, 피크/잔류 MiB, CPU; p50/p95/p99와 p99/p50은 ⏱ 툴팁에 있음)</span></h3>
    <div class="scen-grid">${scen_rows_html}</div>
  </section>

  <div class="full-view">
  <h3 id="rw-rps">처리량 — RPS <span class="hint">(높을수록 좋음; 시나리오 내 스케일)</span></h3>
  <div class="grid two">${throughput_html}</div>
  ${tp_table}
  <h3 id="rw-lat">지연 시간 — p50 / p95 / p99, ms <span class="hint">(낮을수록 좋음)</span></h3>
  <div class="grid two">${lat_charts.join("")}</div>
  ${lat_table}

  <h3 id="rw-tail">꼬리 증폭: p99 / p50 <span class="hint">(꼬리가 중앙값보다 얼마나 높은지; 혼합의 경우 혼합 내 DB 읽기)</span></h3>
  ${heat_html}

  <h3 id="rw-mem">익명 RAM 피크, MiB <span class="hint">(낮을수록 좋음)</span></h3>
  <div class="grid two">${mem_charts.join("")}</div>
  ${mem_table}
  </div>



  <h3 id="rw-eff">효율: 1 MiB RAM당 RPS <span class="hint">(높을수록 좋음; 로그 스케일; 컨테이너당 2 vCPU)</span></h3>
  <div class="grid two">${eff_html}</div>

  <h3 id="rw-cpu">CPU: 2 vCPU 사용률과 요청당 CPU 비용 <span class="hint">(중앙값; CPU ms/요청 — 낮을수록 좋음; 사용률 — 최대 RPS에서의 평균 사용 코어)</span></h3>
  <div class="grid two">${cpu_charts_html}</div>
  ${cpu_util_table}
  ${cpu_ms_table}

  <h3 id="rw-idle">RAM: idle 기준선과 부하 델타 <span class="hint">(런타임 비용과 부하 비용을 별도로, MiB)</span></h3>
  <div class="grid two">${stacked_html}</div>

  <h3 id="rw-post">RAM 해제: 2 s 후 피크 대비 잔류 <span class="hint">(post/peak 비율이 낮을수록 좋음; GC 잔류)</span></h3>
  <div class="grid two">${post_html}</div>

  <h3 id="rw-cold">콜드 스타트와 idle RAM</h3>
  <div class="grid two">${cold_html}${idle_html}</div>
  ${cold_table}

  <h3 id="rw-sweep">동시성 스윕: GET /links/code-0001</h3>
  ${sweep_table}
  <details class="fold">
    <summary>스윕 차트: RPS, p99, RAM 및 RPS 대 p99</summary>
    <div class="grid two">${sweep_html}${sweep_lat_html}</div>
    <div class="grid two">${ram_html}${scatter_html}</div>
  </details>

  <div class="full-view">
  <div class="grid two">
  <div style="min-width:0">
  <h3 id="rw-cache">캐시 스탬피드: GET /cache/code-0001 (Redis TTL 100 ms)</h3>
  ${cache_table}
  </div>
  <div style="min-width:0">
  <h3 id="rw-cache-mixed">캐시 혼합: 핫키 히트 50% / 콜드키 미스 50%: GET /cache/code-%04d (키 20,000개, Redis TTL 100 ms)</h3>
  ${cache_mixed_table}
  </div>
  </div>
  <p class="hint" id="rw-singleflight-note"><b>PHP singleflight:</b> FrankenPHP 워커 프로세스 8개는 분산 Redis 락(<code>SET NX PX</code> + 폴링)을 통해 조율되며, 이는 다른 12개 구현의 인프로세스 병합과 다릅니다. <code>cache_read</code>/<code>cache_mixed</code>에서 PHP는 따라서 RAM 내 singleflight가 아니라 추가 Redis 왕복을 측정합니다.</p>

  <h3 id="rw-mixed">혼합 워크로드: DB 읽기 70% / 캐시 15% / DB 쓰기 10% / QR 5% <span class="hint">(p50/p95/p99 — 혼합 내 DB 읽기만)</span></h3>
  ${mixed_table}

  <h3 id="rw-ramp">단계 부하: 1% 오류 / SLA 100 ms까지 RPS 램프업 <span class="hint">(GET /links/code-0001; 단계 1k→120k RPS, 단계당 2 s; 워커 512)</span></h3>
  <p class="lead">Max Clean RPS는 오류 0개이고 p99 &lt; 50 ms인 마지막 단계입니다; Breaking Point는 오류 또는 100 ms SLA보다 느린 응답이 1%를 초과하는 첫 번째 단계입니다.</p>
  <div class="grid two">${ramp_clean_html}${ramp_break_html}</div>
  ${ramp_table}
  </div>
  ${spread_html}

</section>`;
  } else if (currentLang === "ja") {
    body = `
<section id="overview" class="tab-panel">
  <div class="winners">${winners_html}</div>

  <h3 id="rw-profile">ワークロードクラス別の総合プロファイル <span class="hint">（リーダーに対する幾何平均、100 = プロファイル内最良）</span></h3>
  <div class="grid two">${profile_html}</div>

  <div id="rw-composite">
  <h3>総合指数：パフォーマンス × CPU × RAM <span class="hint">（各シナリオの最良値に正規化された軸；ティックは加重総合値）</span></h3>
  <div>${composite_html}</div>
  </div>

${parity_block_html}

  <div class="notes-card">
    <h3>注目点</h3>
    <ul class="notes">
${rw_short_notes_html}
    </ul>
    <details class="fold">
      <summary>詳細とすべての数値</summary>
      <ul class="notes">
${rw_notes_html}
      </ul>
    </details>
  </div>
</section>

<section id="realworld" class="tab-panel">
  <div class="cost-head">
  <h2>実ワークロード：HTTP、PostgreSQL、Redis、S3</h2>
  <div class="view-switch" role="group" aria-label="チャートビュー">
    <button type="button" data-view="summary" aria-pressed="true">概要</button>
    <button type="button" data-view="rps" aria-pressed="false">RPS</button>
    <button type="button" data-view="latency" aria-pressed="false">遅延</button>
    <button type="button" data-view="ram" aria-pressed="false">RAM</button>
    <button type="button" data-view="cpu" aria-pressed="false">CPU</button>
    <button type="button" data-view="loads" aria-pressed="false">負荷</button>
  </div>
  </div>
  <p class="lead">Docker (OrbStack): app 2 vCPU / 512 MiB, PostgreSQL 17 (2 vCPU / 1 GiB), Redis 7 (1 vCPU / 256 MiB), MinIO S3 (1 vCPU / 256 MiB), Go loadgen on network
  <code>rw-net</code>; c=64, warmup 1 s, measure 3 s, median of 3 runs. Date: ${esc(date)}.</p>

  <section id="rw-rows">
    <h3>シナリオ行ごと：RPS · RAM · CPU <span class="hint">（各行言語：RPS バー、ピーク/残留 MiB、CPU；p50/p95/p99 と p99/p50 は ⏱ ツールチップ）</span></h3>
    <div class="scen-grid">${scen_rows_html}</div>
  </section>

  <div class="full-view">
  <h3 id="rw-rps">スループット — RPS <span class="hint">（高いほど良い；シナリオ内スケール）</span></h3>
  <div class="grid two">${throughput_html}</div>
  ${tp_table}
  <h3 id="rw-lat">レイテンシ — p50 / p95 / p99、ms <span class="hint">（低いほど良い）</span></h3>
  <div class="grid two">${lat_charts.join("")}</div>
  ${lat_table}

  <h3 id="rw-tail">テール増幅：p99 / p50 <span class="hint">（テールが中央値よりどれだけ高いか；Mixed ではミックス内の DB 読み取り）</span></h3>
  ${heat_html}

  <h3 id="rw-mem">匿名 RAM ピーク、MiB <span class="hint">（低いほど良い）</span></h3>
  <div class="grid two">${mem_charts.join("")}</div>
  ${mem_table}
  </div>



  <h3 id="rw-eff">効率：1 MiB RAM あたりの RPS <span class="hint">（高いほど良い；対数スケール；コンテナあたり 2 vCPU）</span></h3>
  <div class="grid two">${eff_html}</div>

  <h3 id="rw-cpu">CPU：2 vCPU 使用率とリクエストあたりの CPU コスト <span class="hint">（中央値；CPU ms/リクエスト — 低いほど良い；使用率 — 最大 RPS 時の平均使用コア）</span></h3>
  <div class="grid two">${cpu_charts_html}</div>
  ${cpu_util_table}
  ${cpu_ms_table}

  <h3 id="rw-idle">RAM：idle ベースラインと負荷デルタ <span class="hint">（ランタイムコストと負荷コストを分けて表示、MiB）</span></h3>
  <div class="grid two">${stacked_html}</div>

  <h3 id="rw-post">RAM 解放：2 s 後のピークと残留の比較 <span class="hint">（post/peak が低いほど良い；GC 保持）</span></h3>
  <div class="grid two">${post_html}</div>

  <h3 id="rw-cold">コールドスタートと idle RAM</h3>
  <div class="grid two">${cold_html}${idle_html}</div>
  ${cold_table}

  <h3 id="rw-sweep">並行性スイープ：GET /links/code-0001</h3>
  ${sweep_table}
  <details class="fold">
    <summary>スイープチャート：RPS、p99、RAM と RPS 対 p99</summary>
    <div class="grid two">${sweep_html}${sweep_lat_html}</div>
    <div class="grid two">${ram_html}${scatter_html}</div>
  </details>

  <div class="full-view">
  <div class="grid two">
  <div style="min-width:0">
  <h3 id="rw-cache">キャッシュスタンピード：GET /cache/code-0001（Redis TTL 100 ms）</h3>
  ${cache_table}
  </div>
  <div style="min-width:0">
  <h3 id="rw-cache-mixed">キャッシュ混合：ホットキーヒット 50% / コールドキーミス 50%：GET /cache/code-%04d（20,000 キー、Redis TTL 100 ms）</h3>
  ${cache_mixed_table}
  </div>
  </div>
  <p class="hint" id="rw-singleflight-note"><b>PHP singleflight:</b> 8 個の FrankenPHP ワーカープロセスは分散 Redis ロック（<code>SET NX PX</code> + ポーリング）で調整され、他の 12 件の実装で使われるインプロセス統合とは異なります。<code>cache_read</code>/<code>cache_mixed</code> では、PHP は RAM 内 singleflight ではなく追加の Redis ラウンドトリップを測定します。</p>

  <h3 id="rw-mixed">Mixed ワークロード：DB 読み取り 70% / キャッシュ 15% / DB 書き込み 10% / QR 5% <span class="hint">（p50/p95/p99 — ミックス内の DB 読み取りのみ）</span></h3>
  ${mixed_table}

  <h3 id="rw-ramp">段階負荷：1% エラー / SLA 100 ms までの RPS ランプアップ <span class="hint">（GET /links/code-0001；ステップ 1k→120k RPS、各 2 s；ワーカー 512）</span></h3>
  <p class="lead">Max Clean RPS はエラー 0 件で p99 &lt; 50 ms の最後のステップです；Breaking Point はエラーまたは 100 ms SLA より遅い応答が 1% を超える最初のステップです。</p>
  <div class="grid two">${ramp_clean_html}${ramp_break_html}</div>
  ${ramp_table}
  </div>
  ${spread_html}

</section>`;
  } else if (currentLang === "el") {
    body = `
<section id="overview" class="tab-panel">
  <div class="winners">${winners_html}</div>

  <h3 id="rw-profile">Συνδυασμένο προφίλ ανά κλάση φόρτου εργασίας <span class="hint">(γεωμετρικός μέσος ως προς τον ηγέτη, 100 = καλύτερο στο προφίλ)</span></h3>
  <div class="grid two">${profile_html}</div>

  <div id="rw-composite">
  <h3>Σύνθετος δείκτης: απόδοση × CPU × RAM <span class="hint">(άξονες κανονικοποιημένοι ως προς το καλύτερο σε κάθε σενάριο; το σημάδι είναι ο σταθμισμένος σύνθετος δείκτης)</span></h3>
  <div>${composite_html}</div>
  </div>

${parity_block_html}

  <div class="notes-card">
    <h3>Τι ξεχωρίζει</h3>
    <ul class="notes">
${rw_short_notes_html}
    </ul>
    <details class="fold">
      <summary>Πλήρεις λεπτομέρειες και όλοι οι αριθμοί</summary>
      <ul class="notes">
${rw_notes_html}
      </ul>
    </details>
  </div>
</section>

<section id="realworld" class="tab-panel">
  <div class="cost-head">
  <h2>Πραγματικός κόσμος: HTTP, PostgreSQL, Redis, S3</h2>
  <div class="view-switch" role="group" aria-label="Γραφήματα">
    <button type="button" data-view="summary" aria-pressed="true">Σύνοψη</button>
    <button type="button" data-view="rps" aria-pressed="false">RPS</button>
    <button type="button" data-view="latency" aria-pressed="false">Καθυστέρηση</button>
    <button type="button" data-view="ram" aria-pressed="false">RAM</button>
    <button type="button" data-view="cpu" aria-pressed="false">CPU</button>
    <button type="button" data-view="loads" aria-pressed="false">Φορτία</button>
  </div>
  </div>
  <p class="lead">Docker (OrbStack): app 2 vCPU / 512 MiB, PostgreSQL 17 (2 vCPU / 1 GiB), Redis 7 (1 vCPU / 256 MiB), MinIO S3 (1 vCPU / 256 MiB), Go loadgen on network
  <code>rw-net</code>; c=64, warmup 1 s, measure 3 s, median of 3 runs. Date: ${esc(date)}.</p>

  <section id="rw-rows">
    <h3>Σενάρια γραμμή προς γραμμή: RPS · RAM · CPU <span class="hint">(μία γλώσσα ανά γραμμή: μπάρα RPS, κορυφή/μετά MiB, CPU; τα p50/p95/p99 και p99/p50 βρίσκονται στο tooltip ⏱)</span></h3>
    <div class="scen-grid">${scen_rows_html}</div>
  </section>

  <div class="full-view">
  <h3 id="rw-rps">Διακίνηση — RPS <span class="hint">(υψηλότερο είναι καλύτερο· κλίμακα εντός σεναρίου)</span></h3>
  <div class="grid two">${throughput_html}</div>
  ${tp_table}
  <h3 id="rw-lat">Καθυστέρηση — p50 / p95 / p99, ms <span class="hint">(χαμηλότερο είναι καλύτερο)</span></h3>
  <div class="grid two">${lat_charts.join("")}</div>
  ${lat_table}

  <h3 id="rw-tail">Ενίσχυση ουράς: p99 / p50 <span class="hint">(πόσο υψηλότερη είναι η ουρά από τη διάμεσο· για το mixed — ανάγνωση DB εντός του μείγματος)</span></h3>
  ${heat_html}

  <h3 id="rw-mem">Κορυφή ανώνυμης RAM, MiB <span class="hint">(χαμηλότερο είναι καλύτερο)</span></h3>
  <div class="grid two">${mem_charts.join("")}</div>
  ${mem_table}
  </div>



  <h3 id="rw-eff">Απόδοση: RPS ανά 1 MiB RAM <span class="hint">(υψηλότερο είναι καλύτερο· λογαριθμική κλίμακα· 2 vCPU ανά κοντέινερ)</span></h3>
  <div class="grid two">${eff_html}</div>

  <h3 id="rw-cpu">CPU: χρήση 2 vCPU και κόστος CPU ανά αίτημα <span class="hint">(διάμεσος· CPU ms/αίτημα — χαμηλότερο είναι καλύτερο· χρήση — μέσοι απασχολημένοι πυρήνες στο μέγιστο RPS)</span></h3>
  <div class="grid two">${cpu_charts_html}</div>
  ${cpu_util_table}
  ${cpu_ms_table}

  <h3 id="rw-idle">RAM: βάση idle έναντι αύξησης φορτίου <span class="hint">(κόστος χρόνου εκτέλεσης και κόστος φορτίου χωριστά, MiB)</span></h3>
  <div class="grid two">${stacked_html}</div>

  <h3 id="rw-post">Απελευθέρωση RAM: κορυφή έναντι μετά το φορτίο μετά από 2 s <span class="hint">(χαμηλότερο post/peak είναι καλύτερο· κατακράτηση GC)</span></h3>
  <div class="grid two">${post_html}</div>

  <h3 id="rw-cold">Κρύα εκκίνηση και idle RAM</h3>
  <div class="grid two">${cold_html}${idle_html}</div>
  ${cold_table}

  <h3 id="rw-sweep">Σάρωση ταυτόχρονης εκτέλεσης: GET /links/code-0001</h3>
  ${sweep_table}
  <details class="fold">
    <summary>Γραφήματα σάρωσης: RPS, p99, RAM και RPS έναντι p99</summary>
    <div class="grid two">${sweep_html}${sweep_lat_html}</div>
    <div class="grid two">${ram_html}${scatter_html}</div>
  </details>

  <div class="full-view">
  <div class="grid two">
  <div style="min-width:0">
  <h3 id="rw-cache">Έφοδος cache: GET /cache/code-0001 (Redis TTL 100 ms)</h3>
  ${cache_table}
  </div>
  <div style="min-width:0">
  <h3 id="rw-cache-mixed">Μεικτή cache: 50% επιτυχίες hot-key / 50% αστοχίες cold-key: GET /cache/code-%04d (20,000 κλειδιά, Redis TTL 100 ms)</h3>
  ${cache_mixed_table}
  </div>
  </div>
  <p class="hint" id="rw-singleflight-note"><b>PHP singleflight:</b> 8 διεργασίες εργαζομένων FrankenPHP συντονίζονται μέσω κατανεμημένου κλειδώματος Redis (<code>SET NX PX</code> + polling), σε αντίθεση με τη συγχώνευση εντός διεργασίας που χρησιμοποιούν οι άλλες 12 υλοποιήσεις. Στο <code>cache_read</code>/<code>cache_mixed</code>, το PHP μετρά επομένως ένα επιπλέον round-trip Redis, όχι singleflight στη RAM.</p>

  <h3 id="rw-mixed">Μεικτό φόρτο εργασίας: 70% ανάγνωση DB / 15% cache / 10% εγγραφή DB / 5% QR <span class="hint">(p50/p95/p99 — μόνο ανάγνωση DB εντός του μείγματος)</span></h3>
  ${mixed_table}

  <h3 id="rw-ramp">Βηματικό φορτίο: αύξηση RPS έως 1% σφαλμάτων / SLA 100 ms <span class="hint">(GET /links/code-0001; βήματα 1k→120k RPS για 2 s; 512 εργαζόμενοι)</span></h3>
  <p class="lead">Το Max Clean RPS είναι το τελευταίο βήμα με 0 σφάλματα και p99 &lt; 50 ms; το Breaking Point είναι το πρώτο βήμα όπου σφάλματα ή αποκρίσεις πιο αργές από το SLA 100 ms υπερβαίνουν το 1%.</p>
  <div class="grid two">${ramp_clean_html}${ramp_break_html}</div>
  ${ramp_table}
  </div>
  ${spread_html}

</section>`;
  } else if (currentLang === "es") {
    body = `
<section id="overview" class="tab-panel">
  <div class="winners">${winners_html}</div>

  <h3 id="rw-profile">Perfil combinado por clase de carga de trabajo <span class="hint">(media geométrica en relación con el líder, 100 = el mejor en el perfil)</span></h3>
  <div class="grid two">${profile_html}</div>

  <div id="rw-composite">
  <h3>Índice compuesto: rendimiento × CPU × RAM <span class="hint">(ejes normalizados al mejor en cada escenario; la marca es el compuesto ponderado)</span></h3>
  <div>${composite_html}</div>
  </div>

${parity_block_html}

  <div class="notes-card">
    <h3>Lo que destaca</h3>
    <ul class="notes">
${rw_short_notes_html}
    </ul>
    <details class="fold">
      <summary>Detalles completos y todas las cifras</summary>
      <ul class="notes">
${rw_notes_html}
      </ul>
    </details>
  </div>
</section>

<section id="realworld" class="tab-panel">
  <div class="cost-head">
  <h2>Mundo real: HTTP, PostgreSQL, Redis, S3</h2>
  <div class="view-switch" role="group" aria-label="Gráficos del banco">
    <button type="button" data-view="summary" aria-pressed="true">Resumen</button>
    <button type="button" data-view="rps" aria-pressed="false">RPS</button>
    <button type="button" data-view="latency" aria-pressed="false">Latencia</button>
    <button type="button" data-view="ram" aria-pressed="false">RAM</button>
    <button type="button" data-view="cpu" aria-pressed="false">CPU</button>
    <button type="button" data-view="loads" aria-pressed="false">Cargas</button>
  </div>
  </div>
  <p class="lead">Docker (OrbStack): app 2 vCPU / 512 MiB, PostgreSQL 17 (2 vCPU / 1 GiB), Redis 7 (1 vCPU / 256 MiB), MinIO S3 (1 vCPU / 256 MiB), Go loadgen on network
  <code>rw-net</code>; c=64, warmup 1 s, measure 3 s, median of 3 runs. Date: ${esc(date)}.</p>

  <section id="rw-rows">
    <h3>Escenarios fila por fila: RPS · RAM · CPU <span class="hint">(un lenguaje por fila: barra de RPS, MiB pico/post, CPU; p50/p95/p99 y p99/p50 están en el tooltip ⏱)</span></h3>
    <div class="scen-grid">${scen_rows_html}</div>
  </section>

  <div class="full-view">
  <h3 id="rw-rps">Rendimiento — RPS <span class="hint">(mayor es mejor; escala dentro del escenario)</span></h3>
  <div class="grid two">${throughput_html}</div>
  ${tp_table}
  <h3 id="rw-lat">Latencia — p50 / p95 / p99, ms <span class="hint">(menor es mejor)</span></h3>
  <div class="grid two">${lat_charts.join("")}</div>
  ${lat_table}

  <h3 id="rw-tail">Amplificación de la cola: p99 / p50 <span class="hint">(cuánto supera la cola a la mediana; para mixed, lectura de BD dentro de la mezcla)</span></h3>
  ${heat_html}

  <h3 id="rw-mem">RAM anónima pico, MiB <span class="hint">(menor es mejor)</span></h3>
  <div class="grid two">${mem_charts.join("")}</div>
  ${mem_table}
  </div>



  <h3 id="rw-eff">Eficiencia: RPS por 1 MiB de RAM <span class="hint">(mayor es mejor; escala logarítmica; 2 vCPU por contenedor)</span></h3>
  <div class="grid two">${eff_html}</div>

  <h3 id="rw-cpu">CPU: utilización de 2 vCPU y coste de CPU por solicitud <span class="hint">(mediana; CPU en ms por solicitud: menor es mejor; utilización: núcleos ocupados promedio en el RPS máximo)</span></h3>
  <div class="grid two">${cpu_charts_html}</div>
  ${cpu_util_table}
  ${cpu_ms_table}

  <h3 id="rw-idle">RAM: línea base en idle frente al delta bajo carga <span class="hint">(coste en tiempo de ejecución y coste bajo carga por separado, MiB)</span></h3>
  <div class="grid two">${stacked_html}</div>

  <h3 id="rw-post">Liberación de RAM: pico frente a post-carga tras 2 s <span class="hint">(menor post/peak es mejor; retención de GC)</span></h3>
  <div class="grid two">${post_html}</div>

  <h3 id="rw-cold">Arranque en frío y RAM en idle</h3>
  <div class="grid two">${cold_html}${idle_html}</div>
  ${cold_table}

  <h3 id="rw-sweep">Barrido de concurrencia: GET /links/code-0001</h3>
  ${sweep_table}
  <details class="fold">
    <summary>Gráficos del barrido: RPS, p99, RAM y RPS frente a p99</summary>
    <div class="grid two">${sweep_html}${sweep_lat_html}</div>
    <div class="grid two">${ram_html}${scatter_html}</div>
  </details>

  <div class="full-view">
  <div class="grid two">
  <div style="min-width:0">
  <h3 id="rw-cache">Avalancha de caché: GET /cache/code-0001 (Redis TTL 100 ms)</h3>
  ${cache_table}
  </div>
  <div style="min-width:0">
  <h3 id="rw-cache-mixed">Caché mixta: 50% aciertos de clave caliente / 50% fallos de clave fría: GET /cache/code-%04d (20,000 claves, Redis TTL 100 ms)</h3>
  ${cache_mixed_table}
  </div>
  </div>
  <p class="hint" id="rw-singleflight-note"><b>PHP singleflight:</b> 8 procesos worker de FrankenPHP se coordinan mediante un bloqueo distribuido de Redis (<code>SET NX PX</code> + sondeo), a diferencia de la coalescencia dentro del proceso que usan las demás 12 implementaciones. En <code>cache_read</code>/<code>cache_mixed</code>, PHP mide por tanto un round-trip adicional a Redis, no un singleflight dentro de la RAM.</p>

  <h3 id="rw-mixed">Carga mixta: 70% lectura de BD / 15% caché / 10% escritura en BD / 5% QR <span class="hint">(p50/p95/p99: solo lectura de BD dentro de la mezcla)</span></h3>
  ${mixed_table}

  <h3 id="rw-ramp">Carga por pasos: rampa de RPS hasta 1% de errores / SLA 100 ms <span class="hint">(GET /links/code-0001; pasos de 1k→120k RPS durante 2 s; 512 workers)</span></h3>
  <p class="lead">Max Clean RPS es el último paso con 0 errores y p99 &lt; 50 ms; Breaking Point es el primer paso en el que los errores o las respuestas más lentas que el SLA de 100 ms superan el 1%.</p>
  <div class="grid two">${ramp_clean_html}${ramp_break_html}</div>
  ${ramp_table}
  </div>
  ${spread_html}

</section>`;
  } else {
    body = `
<section id="overview" class="tab-panel">
  <div class="winners">${winners_html}</div>

  <h3 id="rw-profile">Сводный профиль по классам задач <span class="hint">(среднее геометрическое относительно лидера, 100 = лучший в профиле)</span></h3>
  <div class="grid two">${profile_html}</div>

  <div id="rw-composite">
  <h3>Сводный индекс: производительность × CPU × RAM <span class="hint">(оси нормированы к лучшему в сценарии; черта — взвешенный композит)</span></h3>
  <div>${composite_html}</div>
  </div>

${parity_block_html}

  <div class="notes-card">
    <h3>Что видно</h3>
    <ul class="notes">
${rw_short_notes_html}
    </ul>
    <details class="fold">
      <summary>Полные детали и все цифры</summary>
      <ul class="notes">
${rw_notes_html}
      </ul>
    </details>
  </div>
</section>

<section id="realworld" class="tab-panel">
  <div class="cost-head">
  <h2>Прикладной стенд: HTTP, PostgreSQL, Redis, S3</h2>
  <div class="view-switch" role="group" aria-label="Графики стенда">
    <button type="button" data-view="summary" aria-pressed="true">Сводка</button>
    <button type="button" data-view="rps" aria-pressed="false">RPS</button>
    <button type="button" data-view="latency" aria-pressed="false">Задержка</button>
    <button type="button" data-view="ram" aria-pressed="false">RAM</button>
    <button type="button" data-view="cpu" aria-pressed="false">CPU</button>
    <button type="button" data-view="loads" aria-pressed="false">Нагрузки</button>
  </div>
  </div>
  <p class="lead">Docker (OrbStack): приложение 2 vCPU / 512 MiB, PostgreSQL 17 (2 vCPU / 1 GiB), Redis 7 (1 vCPU / 256 MiB), MinIO S3 (1 vCPU / 256 MiB), Go-loadgen в сети
  <code>rw-net</code>; c=64, warmup 1 c, замер 3 c, медиана 3 прогонов. Дата: ${esc(date)}.</p>

  <section id="rw-rows">
    <h3>Сценарии построчно: RPS · RAM · CPU <span class="hint">(один язык — одна строка: шкала RPS, пик/остаток МиБ, CPU; задержки p50/p95/p99 и p99/p50 — в подсказке ⏱)</span></h3>
    <div class="scen-grid">${scen_rows_html}</div>
  </section>

  <div class="full-view">
  <h3 id="rw-rps">Пропускная способность — RPS <span class="hint">(больше — лучше; шкала внутри сценария)</span></h3>
  <div class="grid two">${throughput_html}</div>
  ${tp_table}
  <h3 id="rw-lat">Задержка — p50 / p95 / p99, мс <span class="hint">(меньше — лучше)</span></h3>
  <div class="grid two">${lat_charts.join("")}</div>
  ${lat_table}

  <h3 id="rw-tail">Хвост задержек: p99 / p50 <span class="hint">(во сколько раз p99 выше медианы; для смешанной — чтение БД)</span></h3>
  ${heat_html}

  <h3 id="rw-mem">Пиковая анонимная RAM, МиБ <span class="hint">(меньше — лучше)</span></h3>
  <div class="grid two">${mem_charts.join("")}</div>
  ${mem_table}
  </div>



  <h3 id="rw-eff">Эффективность: RPS на 1 МиБ RAM <span class="hint">(больше — лучше; лог-шкала; 2 vCPU на контейнер)</span></h3>
  <div class="grid two">${eff_html}</div>

  <h3 id="rw-cpu">CPU: загрузка 2 vCPU и стоимость запроса <span class="hint">(медиана; CPU мс/запрос — меньше лучше; загрузка — средняя занятость ядер на максимальном RPS)</span></h3>
  <div class="grid two">${cpu_charts_html}</div>
  ${cpu_util_table}
  ${cpu_ms_table}

  <h3 id="rw-idle">RAM: простой и прирост под нагрузкой <span class="hint">(рантайм и нагрузка отдельно, МиБ)</span></h3>
  <div class="grid two">${stacked_html}</div>

  <h3 id="rw-post">Возврат RAM: пик и остаток через 2 с <span class="hint">(меньше остаток/пик — лучше; удержание GC)</span></h3>
  <div class="grid two">${post_html}</div>

  <h3 id="rw-cold">Холодный старт и RAM в простое</h3>
  <div class="grid two">${cold_html}${idle_html}</div>
  ${cold_table}

  <h3 id="rw-sweep">Прогон по конкурентности: GET /links/code-0001</h3>
  ${sweep_table}
  <details class="fold">
    <summary>Графики Sweep: RPS, p99, RAM и RPS vs p99</summary>
    <div class="grid two">${sweep_html}${sweep_lat_html}</div>
    <div class="grid two">${ram_html}${scatter_html}</div>
  </details>

  <div class="full-view">
  <div class="grid two">
  <div style="min-width:0">
  <h3 id="rw-cache">Лавина запросов в кэш: GET /cache/code-0001 (Redis TTL 100 мс)</h3>
  ${cache_table}
  </div>
  <div style="min-width:0">
  <h3 id="rw-cache-mixed">Кэш: 50% попаданий / 50% промахов: GET /cache/code-%04d (20 000 ключей, Redis TTL 100 мс)</h3>
  ${cache_mixed_table}
  </div>
  </div>
  <p class="hint" id="rw-singleflight-note"><b>PHP singleflight:</b> 8 воркеров FrankenPHP координируются через распределённый Redis-lock (<code>SET NX PX</code> + polling), а не in-process склейку, как остальные 12 реализаций; в <code>cache_read</code>/<code>cache_mixed</code> PHP фактически измеряет дополнительный сетевой round-trip в Redis.</p>

  <h3 id="rw-mixed">Смешанная нагрузка: 70% чтение БД / 15% кэш / 10% запись / 5% QR <span class="hint">(p50/p95/p99 — только чтение БД внутри смеси)</span></h3>
  ${mixed_table}

  <h3 id="rw-ramp">Ступенчатая нагрузка: рост RPS до 1% ошибок / SLA 100 мс <span class="hint">(GET /links/code-0001; шаги 1k→120k RPS по 2 с; 512 воркеров)</span></h3>
  <p class="lead">Макс. чистый RPS — последний шаг с 0 ошибок и p99 &lt; 50 мс; точка отказа — первый шаг, где доля ошибок или ответов медленнее SLA 100 мс превысила 1%.</p>
  <div class="grid two">${ramp_clean_html}${ramp_break_html}</div>
  ${ramp_table}
  </div>
  ${spread_html}

</section>`;
  }
  const meta = `${date}`;
  return [body, meta, cost_section_html];
}
