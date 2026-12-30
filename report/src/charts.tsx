// Chart/table builders (fit_label_w .. card).
// JSX children are NOT escaped by @kitajs/html unless `safe`, so every
// user-controlled value goes through esc() explicitly. Attribute values are
// passed through esc() too (Kita only escapes `"` in attrs, leaving entities intact).
import data from "./data.json" with { type: "json" };
import { COLORS, LANG_NAMES, LANGS } from "./data.ts";
import { esc, fmtFixed, n, t } from "./format";

const LANG_SET = new Set(LANGS);

export const HEAT_COLORS: string[] = data.HEAT_COLORS;

// Float rendering: integral floats render as "147.0", others shortest repr.
function floatRepr(x: number): string {
  if (Object.is(x, -0)) return "-0.0";
  return Number.isInteger(x) ? `${x}.0` : String(x);
}

// Counts code points (JS length counts UTF-16 units).
const cpLen = (s: string): number => [...s].length;

const langName = (label: string): string => LANG_NAMES[label] ?? label;

export function fitLabelW(entries: ReadonlyArray<readonly unknown[]>, base = 62): number {
  let longest = 0;
  for (const e of entries) {
    const key = e[0];
    const name = LANG_NAMES[key as string] ?? key;
    longest = Math.max(longest, cpLen(String(name)));
  }
  return Math.max(base, Math.trunc(longest * 9.8) + 16);
}

export type HbarEntry = readonly [label: string, value: number | null, color: string, display?: string];

export interface HbarOptions {
  fmt?: (v: number | null) => string;
  log?: boolean;
  unit?: string;
  rowH?: number;
  width?: number;
  labelW?: number;
  valueW?: number;
  subTip?: string | null;
  tipDesc?: string | null;
}

export function hbarChart(
  title: string,
  subtitle: string,
  entries: ReadonlyArray<HbarEntry>,
  opts: HbarOptions = {},
): string {
  if (!entries.length) return "";
  const fmt = opts.fmt ?? ((v: number | null) => n(v));
  const log = opts.log ?? false;
  const unit = opts.unit ?? "";
  const rowH = opts.rowH ?? 22;
  const width = opts.width ?? 600;
  let labelW = opts.labelW ?? 62;
  let valueW = opts.valueW ?? 74;
  const subTip = opts.subTip ?? null;
  const tipDesc = opts.tipDesc ?? null;

  const rows = entries.length;
  const top = 10;
  const displays = entries.map((item) => (item.length > 3 ? (item[3] as string) : `${fmt(item[1])}${unit}`));
  valueW = Math.max(valueW, Math.min(176, Math.trunc(Math.max(...displays.map(cpLen)) * 8.8) + 16));
  labelW = fitLabelW(entries, labelW);
  const height = top + rows * rowH + 8;
  const plotW = width - labelW - valueW - 12;
  const vals = entries.map((e) => e[1]).filter((v): v is number => v !== null && v > 0 && Number.isFinite(v));
  let scale: (v: number) => number;
  if (log && vals.length) {
    let lo = Math.log10(Math.min(...vals));
    let hi = Math.log10(Math.max(...vals));
    if (hi - lo < 0.05) {
      lo -= 0.5;
      hi += 0.5;
    }
    scale = (v) => (Math.log10(Math.max(v, 1e-9)) - lo) / (hi - lo);
  } else {
    const mx = vals.length ? Math.max(...vals) : 1;
    scale = (v) => (mx ? v / mx : 0);
  }
  const subAttr = subTip ? esc(subTip) : tipDesc ? esc(tipDesc) : undefined;

  return (
    <div class="chart-card">
      <div class="chart-head">
        <h4 title={subAttr}>{esc(title)}</h4>
        <span class="chart-sub" title={subAttr}>
          {esc(subtitle)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        class="chart hbar"
        data-row-h={rowH}
        data-top={top}
        data-width={width}
        role="img"
        aria-label={esc(title)}
      >
        {entries.map((item, i) => {
          const [label, value, color] = item;
          const display = displays[i];
          const y = top + i * rowH;
          const w = value ? Math.max(1.5, plotW * Math.min(1.0, scale(value))) : 0;
          const labelCol = COLORS[label] ?? "var(--ink-2)";
          const disp = langName(label);
          return (
            <g data-lang={esc(label)} data-rank={i}>
              <text class="cl" x={labelW - 8} y={y + 13} text-anchor="end" font-size="12" fill={labelCol} font-weight="700">
                {esc(disp)}
              </text>
              <rect x={labelW} y={y + 3} width={plotW} height={rowH - 8} rx="3" fill="var(--track)" />
              <rect x={labelW} y={y + 3} width={fmtFixed(w, 1)} height={rowH - 8} rx="3" fill={color}>
                <title>{`${esc(disp)}: ${esc(display)}`}</title>
              </rect>
              <text
                x={width - 8}
                y={y + 13}
                text-anchor="end"
                class="cv" font-size="11.5"
                fill="var(--ink)"
                font-weight="600"
                font-variant-numeric="tabular-nums"
              >
                {esc(display)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  ) as string;
}

export type LatencyRow = readonly [string, number | null, number | null, number | null];

export function groupedLatencyChart(
  title: string,
  subtitle: string,
  rows: ReadonlyArray<LatencyRow>,
  opts: { fmt?: (v: number | null) => string; tipDesc?: string } = {},
): string {
  const fmt = opts.fmt ?? ((v: number | null) => n(v, 2));
  const width = 600;
  const rowH = 46;
  const labelW = fitLabelW(rows, 62);
  const valueW = 58;
  const plotW = width - labelW - valueW - 12;
  const top = 22;
  const height = top + rows.length * rowH + 8;
  const allv = rows.flatMap((r) => [r[1], r[2], r[3]].filter((v): v is number => !!v && v > 0 && Number.isFinite(v)));
  let lo = allv.length ? Math.log10(Math.min(...allv)) : 0;
  let hi = allv.length ? Math.log10(Math.max(...allv)) : 1;
  if (hi - lo < 0.05) {
    lo -= 0.5;
    hi += 0.5;
  }
  const scale = (v: number) => (Math.log10(Math.max(v, 1e-9)) - lo) / (hi - lo);
  const bars: ReadonlyArray<readonly [string, number]> = [
    ["p50", 0.34],
    ["p95", 0.62],
    ["p99", 1.0],
  ];

  return (
    <div class="chart-card">
      <div class="chart-head">
        <h4>{esc(title)}</h4>
        <span class="chart-sub">{`${esc(subtitle)} · ${t("chart001")}`}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} class="chart glat" role="img" aria-label={esc(title)}>
        {rows.map((row, i) => {
          const [label, p50, p95, p99] = row;
          const vals = [p50, p95, p99];
          const y0 = top + i * rowH;
          const col = COLORS[label] ?? "var(--ink-2)";
          const disp = langName(label);
          return (
            <g data-lang={esc(label)}>
              <text class="cl" x={labelW - 8} y={y0 + 24} text-anchor="end" font-size="12" fill={col} font-weight="700">
                {esc(disp)}
              </text>
              {bars.map(([name, op], j) => {
                const val = vals[j];
                const y = y0 + j * 13;
                const w = val ? plotW * Math.min(1.0, Math.max(0, scale(val))) : 0;
                return (
                  <>
                    <rect x={labelW} y={y} width={plotW} height="10" rx="2" fill="var(--track)" />
                    <rect
                      x={labelW}
                      y={y}
                      width={fmtFixed(w, 1)}
                      height="10"
                      rx="2"
                      fill={col}
                      fill-opacity={floatRepr(op)}
                    >
                      <title>{`${esc(disp)} ${name}: ${esc(fmt(val))} ms`}</title>
                    </rect>
                    <text
                      class="cv" x={width - 8}
                      y={y + 9}
                      text-anchor="end"
                      font-size="10.5"
                      fill="var(--muted)"
                      font-variant-numeric="tabular-nums"
                    >
                      {esc(fmt(val))}
                    </text>
                  </>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  ) as string;
}

export type MemRow = readonly [string, number, number];

export function stackedMemChart(
  title: string,
  subtitle: string,
  rows: ReadonlyArray<MemRow>,
  opts: { width?: number; rowH?: number; labelW?: number; valueW?: number; tipDesc?: string } = {},
): string {
  const sorted = [...rows].sort((a, b) => b[2] - a[2]);
  if (!sorted.length) return "";
  const width = opts.width ?? 600;
  const rowH = opts.rowH ?? 25;
  let labelW = opts.labelW ?? 62;
  const valueW = opts.valueW ?? 126;
  labelW = fitLabelW(sorted, labelW);
  labelW = fitLabelW(sorted, labelW);
  const top = 10;
  const height = top + sorted.length * rowH + 8;
  const plotW = width - labelW - valueW - 12;
  const mx = Math.max(...sorted.map((r) => r[2])) || 1.0;

  return (
    <div class="chart-card">
      <div class="chart-head">
        <h4>{esc(title)}</h4>
        <span class="chart-sub">{esc(subtitle)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} class="chart stkmem" role="img" aria-label={esc(title)}>
        {sorted.map((row, i) => {
          const [lang, idle, peak] = row;
          const y = top + i * rowH;
          const col = COLORS[lang] ?? "var(--ink)";
          const disp = langName(lang);
          const idleW = Math.max(0.0, (plotW * idle) / mx);
          const delta = Math.max(peak - idle, 0.0);
          const deltaW = Math.max(0.0, (plotW * delta) / mx);
          return (
            <g data-lang={esc(lang)}>
              <text class="cl" x={labelW - 8} y={y + 14} text-anchor="end" font-size="12" fill={col} font-weight="700">
                {esc(disp)}
              </text>
              <rect x={labelW} y={y + 4} width={plotW} height={rowH - 9} rx="2" fill="var(--track)" />
              {idleW > 0 ? (
                <rect x={labelW} y={y + 4} width={fmtFixed(idleW, 1)} height={rowH - 9} fill="var(--idle-fill)">
                  <title>{`${esc(disp)} idle: ${esc(n(idle, 1))} MiB`}</title>
                </rect>
              ) : null}
              {deltaW > 0 ? (
                <rect
                  x={fmtFixed(labelW + idleW, 1)}
                  y={y + 4}
                  width={fmtFixed(deltaW, 1)}
                  height={rowH - 9}
                  fill={col}
                >
                  <title>{`${esc(disp)} load delta: +${esc(n(delta, 1))} MiB`}</title>
                </rect>
              ) : null}
              <text
                class="cv" x={width - 8}
                y={y + 14}
                text-anchor="end"
                font-size="10.5"
                fill="var(--ink)"
                font-weight="600"
                font-variant-numeric="tabular-nums"
              >
                {`${esc(n(peak, 1))} (+${esc(n(delta, 1))})`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  ) as string;
}

export function groupedPostChart(
  title: string,
  subtitle: string,
  rows: ReadonlyArray<MemRow>,
  opts: { width?: number; rowH?: number; labelW?: number; valueW?: number; tipDesc?: string } = {},
): string {
  const sorted = [...rows].sort((a, b) => b[2] - a[2]);
  if (!sorted.length) return "";
  const width = opts.width ?? 600;
  const rowH = opts.rowH ?? 36;
  const labelW = opts.labelW ?? 62;
  const valueW = opts.valueW ?? 96;
  const top = 10;
  const height = top + sorted.length * rowH + 8;
  const plotW = width - labelW - valueW - 12;
  const mx = Math.max(...sorted.map((r) => r[2])) || 1.0;
  const bars: ReadonlyArray<readonly [string, number]> = [
    ["peak", 0.3],
    ["post-load", 1.0],
  ];

  return (
    <div class="chart-card">
      <div class="chart-head">
        <h4>{esc(title)}</h4>
        <span class="chart-sub">{esc(subtitle)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} class="chart gpost" role="img" aria-label={esc(title)}>
        {sorted.map((row, i) => {
          const [lang, post, peak] = row;
          const vals = [peak, post];
          const y0 = top + i * rowH;
          const col = COLORS[lang] ?? "var(--ink)";
          const disp = langName(lang);
          const pct = peak > 0 ? (post / peak) * 100.0 : 0.0;
          return (
            <g data-lang={esc(lang)}>
              <text class="cl" x={labelW - 8} y={y0 + 18} text-anchor="end" font-size="12" fill={col} font-weight="700">
                {esc(disp)}
              </text>
              {bars.map(([name, op], j) => {
                const val = vals[j];
                const y = y0 + j * 13;
                const w = (plotW * val) / mx;
                return (
                  <>
                    <rect x={labelW} y={y} width={plotW} height="10" rx="2" fill="var(--track)" />
                    <rect
                      x={labelW}
                      y={y}
                      width={fmtFixed(w, 1)}
                      height="10"
                      rx="2"
                      fill={col}
                      fill-opacity={floatRepr(op)}
                    >
                      <title>{`${esc(disp)} ${name}: ${esc(n(val, 1))} MiB`}</title>
                    </rect>
                  </>
                );
              })}
              <text
                class="cv" x={width - 10}
                y={y0 + 9}
                text-anchor="end"
                font-size="10.5"
                fill="var(--ink)"
                font-weight="600"
                font-variant-numeric="tabular-nums"
              >
                {`${esc(n(post, 1))} / ${esc(n(peak, 1))}`}
              </text>
              <text x={width - 10} y={y0 + 22} text-anchor="end" font-size="9.5" fill="var(--muted)">
                {`${fmtFixed(pct, 0)}%`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  ) as string;
}

export type CompositeRow = readonly [string, number, number, number, number];

export function compositeAxesChart(
  title: string,
  subtitle: string,
  rows: ReadonlyArray<CompositeRow>,
  opts: { legend: string[] },
): string {
  if (!rows.length) return "";
  const { legend } = opts;
  const width = 600;
  const labelW = 104;
  const valueW = 44;
  const plotW = width - labelW - valueW - 12;
  const barH = 13;
  const groupH = 3 * barH + 2 * 3 + 14;
  const legendH = 22;
  const top = 8;
  const height = top + legendH + rows.length * groupH + 22;
  const axisColors = ["#3FB68B", "#E8A33D", "#5B8DEF"];
  const x = (v: number) => labelW + plotW * Math.min(Math.max(v, 0.0), 1.0);

  let lx = labelW;
  let lxFloat = false;
  const legendEls = legend.map((lab, li) => {
    const x0 = lxFloat ? floatRepr(lx) : String(lx);
    const x1 = lxFloat ? floatRepr(lx + 15) : String(lx + 15);
    lx += 16 + cpLen(lab) * 8.8 + 20;
    lxFloat = true;
    return (
      <>
        <rect x={x0} y={top + 2} width="10" height="10" fill={axisColors[li]} />
        <text class="cl" x={x1} y={top + 12} font-size="11" fill="var(--ink)">
          {esc(lab)}
        </text>
      </>
    );
  });

  return (
    <div class="chart-card">
      <div class="chart-head">
        <h4>{esc(title)}</h4>
        <span class="chart-sub">{esc(subtitle)}</span>
      </div>
      <svg class="chart comp" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={esc(title)}>
        {legendEls}
        {[0.0, 0.25, 0.5, 0.75, 1.0].map((gv) => {
          const gx = x(gv);
          return (
            <>
              <line
                x1={fmtFixed(gx, 1)}
                y1={top + legendH}
                x2={fmtFixed(gx, 1)}
                y2={height - 22}
                stroke="var(--rule)"
                stroke-width="1"
              />
              <text x={fmtFixed(gx, 1)} y={height - 6} text-anchor="middle" font-size="10" fill="var(--muted)">
                {fmtFixed(gv, 2)}
              </text>
            </>
          );
        })}
        {rows.map((row, i) => {
          const [lang, comp, perf, cpu, mem] = row;
          const disp = langName(lang);
          const gy = top + legendH + i * groupH;
          const mid = gy + groupH / 2 - 3;
          const axes = [perf, cpu, mem];
          return (
            <g data-lang={esc(lang)}>
              <text
                class="cl" x={labelW - 8}
                y={floatRepr(mid - 1)}
                text-anchor="end"
                font-size="12"
                font-weight="700"
                fill="var(--ink)"
              >
                {esc(disp)}
              </text>
              <text class="cs" x={labelW - 8} y={floatRepr(mid + 13)} text-anchor="end" font-size="10.5" fill="var(--muted)">
                {n(comp, 2)}
              </text>
              {axes.map((v, j) => {
                const by = gy + j * (barH + 3);
                return (
                  <rect
                    x={labelW}
                    y={by}
                    width={fmtFixed(Math.max(1.5, x(v) - labelW), 1)}
                    height={barH}
                    fill={axisColors[j]}
                  />
                );
              })}
              <line
                x1={fmtFixed(x(comp), 1)}
                y1={gy}
                x2={fmtFixed(x(comp), 1)}
                y2={gy + 3 * barH + 6}
                stroke="var(--ink)"
                stroke-width="2"
              />
              {axes.map((v, j) => {
                const by = gy + j * (barH + 3);
                return (
                  <text class="cv" x={floatRepr(x(v) + 5)} y={by + barH - 2} font-size="10.5" fill="var(--muted)">
                    {n(v, 2)}
                  </text>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  ) as string;
}

// Rounding is half-even.
function roundHalfEvenInt(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

export type LineSeries = readonly [string, ReadonlyArray<number | null>];

export function lineChart(
  title: string,
  subtitle: string,
  xs: ReadonlyArray<number | string>,
  series: ReadonlyArray<LineSeries>,
  opts: { log?: boolean; fmt?: (v: number) => string; tipDesc?: string } = {},
): string {
  const log = opts.log ?? false;
  const fmt = opts.fmt ?? ((v: number) => n(v, 1));
  const width = 600;
  const height = 300;
  const left = 58;
  const right = 96;
  const top = 26;
  const bottom = 46;
  const pw = width - left - right;
  const ph = height - top - bottom;
  const vals = series.flatMap((s) => s[1].filter((v): v is number => v !== null && v > 0 && Number.isFinite(v)));
  let lo: number;
  let hi: number;
  let linTicks: number;
  let sy: (v: number) => number;
  if (log && vals.length) {
    lo = Math.floor(Math.log10(Math.min(...vals)));
    hi = Math.ceil(Math.log10(Math.max(...vals)));
    if (hi === lo) hi += 1;
    linTicks = Math.max(1, hi - lo);
    sy = (v) => top + ph - ((Math.log10(Math.max(v, 1e-9)) - lo) / (hi - lo)) * ph;
  } else {
    lo = 0.0;
    const rawMax = vals.length ? Math.max(...vals) : 1.0;
    const rawStep = rawMax / 4;
    const mag = rawStep > 0 ? 10 ** Math.floor(Math.log10(rawStep)) : 1;
    const frac = rawStep / mag;
    const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
    const step = nice * mag;
    hi = Math.ceil(rawMax / step) * step;
    linTicks = Math.max(1, roundHalfEvenInt(hi / step));
    sy = (v) => top + ph - ((v - lo) / (hi - lo)) * ph;
  }
  const xt = (i: number) => left + (pw * i) / Math.max(1, xs.length - 1);
  const ticks = log ? 4 : linTicks;

  return (
    <div class="chart-card wide">
      <div class="chart-head">
        <h4>{esc(title)}</h4>
        <span class="chart-sub">{esc(subtitle)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} class="chart has-legend" role="img" aria-label={esc(title)}>
        {Array.from({ length: ticks + 1 }, (_, k) => {
          const frac = k / ticks;
          const y = top + ph - ph * frac;
          let label: string;
          if (log) {
            const tv = 10 ** (lo + (hi - lo) * frac);
            label = n(tv, tv >= 10 ? 0 : 1);
          } else {
            const tv = lo + (hi - lo) * frac;
            label = n(tv, 0);
          }
          return (
            <>
              <line x1={left} y1={fmtFixed(y, 1)} x2={left + pw} y2={fmtFixed(y, 1)} stroke="var(--grid)" />
              <text x={left - 8} y={fmtFixed(y + 4, 1)} text-anchor="end" font-size="10.5" fill="var(--muted)">
                {esc(label)}
              </text>
            </>
          );
        })}
        {xs.map((xv, i) => (
          <text x={fmtFixed(xt(i), 1)} y={top + ph + 20} text-anchor="middle" font-size="11" fill="var(--muted)">
            {`c=${esc(xv)}`}
          </text>
        ))}
        {series.map((s, li) => {
          const [lang, ys] = s;
          const col = COLORS[lang] ?? "var(--ink)";
          const disp = langName(lang);
          const segs: Array<Array<[number, number, number]>> = [];
          let cur: Array<[number, number, number]> = [];
          for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
            const v = ys[i];
            if (v === null || v === undefined || !(v > 0)) {
              if (cur.length) {
                segs.push(cur);
                cur = [];
              }
              continue;
            }
            cur.push([xt(i), sy(v), v]);
          }
          if (cur.length) segs.push(cur);
          const ly = top + 4 + li * 17;
          return (
            <g data-lang={esc(lang)}>
              {segs.map((seg) =>
                seg.length > 1 ? (
                  <path
                    d={seg
                      .map((pt, i) => `${i === 0 ? "M" : "L"}${fmtFixed(pt[0], 1)},${fmtFixed(pt[1], 1)}`)
                      .join(" ")}
                    fill="none"
                    stroke={col}
                    stroke-width="2.2"
                    stroke-linejoin="round"
                    stroke-linecap="round"
                  />
                ) : null,
              )}
              {segs.flatMap((seg) =>
                seg.map(([cx, cy, v]) => (
                  <circle
                    cx={fmtFixed(cx, 1)}
                    cy={fmtFixed(cy, 1)}
                    r="3.4"
                    fill={col}
                    stroke="var(--surface)"
                    stroke-width="1"
                  >
                    <title>{`${esc(disp)} c: ${esc(fmt(v))}`}</title>
                  </circle>
                )),
              )}
              <rect x={left + pw + 14} y={ly - 7} width="9" height="9" rx="2" fill={col} />
              <text x={left + pw + 27} y={ly + 1} font-size="11" fill="var(--ink-2)">
                {esc(disp)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  ) as string;
}

export type ScatterPoint = readonly [number, number, number];
export type ScatterSeries = readonly [string, ReadonlyArray<ScatterPoint>];

export function scatterChart(
  title: string,
  subtitle: string,
  series: ReadonlyArray<ScatterSeries>,
  opts: { width?: number; height?: number; tipDesc?: string } = {},
): string {
  const width = opts.width ?? 600;
  const height = opts.height ?? 390;
  const left = 60;
  const right = 104;
  const top = 30;
  const bottom = 46;
  const pw = width - left - right;
  const ph = height - top - bottom;
  const allX = series.flatMap((s) => s[1].map((p) => p[0]).filter((v) => v > 0 && Number.isFinite(v)));
  const allY = series.flatMap((s) => s[1].map((p) => p[1]).filter((v) => v > 0 && Number.isFinite(v)));
  const xmax = allX.length ? Math.max(...allX) * 1.08 : 1.0;
  const lo = allY.length ? Math.floor(Math.log10(Math.min(...allY))) : 0;
  let hi = allY.length ? Math.ceil(Math.log10(Math.max(...allY))) : 1;
  if (hi === lo) hi += 1;
  const sx = (v: number) => left + (pw * v) / xmax;
  const sy = (v: number) => top + ph - ((Math.log10(Math.max(v, 1e-9)) - lo) / (hi - lo)) * ph;

  return (
    <div class="chart-card wide">
      <div class="chart-head">
        <h4>{esc(title)}</h4>
        <span class="chart-sub">{esc(subtitle)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} class="chart has-legend" role="img" aria-label={esc(title)}>
        {Array.from({ length: hi - lo + 1 }, (_, idx) => {
          const k = lo + idx;
          const y = sy(10 ** k);
          return (
            <>
              <line x1={left} y1={fmtFixed(y, 1)} x2={left + pw} y2={fmtFixed(y, 1)} stroke="var(--grid)" />
              <text x={left - 8} y={fmtFixed(y + 4, 1)} text-anchor="end" font-size="10.5" fill="var(--muted)">
                {esc(n(10 ** k))}
              </text>
            </>
          );
        })}
        {[1, 2, 3, 4].map((k) => {
          const v = (xmax * k) / 4;
          const x = sx(v);
          return (
            <>
              <line x1={fmtFixed(x, 1)} y1={top} x2={fmtFixed(x, 1)} y2={top + ph} stroke="var(--grid)" />
              <text x={fmtFixed(x, 1)} y={top + ph + 18} text-anchor="middle" font-size="10.5" fill="var(--muted)">
                {esc(n(v))}
              </text>
            </>
          );
        })}
        <text x={left + pw} y={height - 8} text-anchor="end" font-size="10.5" fill="var(--muted)">
          {"RPS →"}
        </text>
        <text x={left} y={top - 10} font-size="10.5" fill="var(--muted)">
          {"p99, ms (log) ↓"}
        </text>
        <text x={left + pw - 6} y={top + ph - 8} text-anchor="end" font-size="10.5" fill="var(--muted)">
          {t("chart002")}
        </text>
        {series.map((s, li) => {
          const [lang, pts] = s;
          const col = COLORS[lang] ?? "var(--ink)";
          const disp = langName(lang);
          const maxC = pts.length ? Math.max(...pts.map((p) => p[2])) : 0;
          const ordered = [...pts].sort((a, b) => a[2] - b[2]);
          const coords = ordered.filter((p) => p[0] > 0 && p[1] > 0).map((p) => [sx(p[0]), sy(p[1])] as const);
          const ly = top + 4 + li * 17;
          return (
            <g data-lang={esc(lang)}>
              {coords.length > 1 ? (
                <path
                  d={coords
                    .map(([cx, cy], i) => `${i === 0 ? "M" : "L"}${fmtFixed(cx, 1)},${fmtFixed(cy, 1)}`)
                    .join(" ")}
                  fill="none"
                  stroke={col}
                  stroke-width="1.6"
                  stroke-opacity="0.5"
                  stroke-linejoin="round"
                  stroke-linecap="round"
                />
              ) : null}
              {ordered.map((p) => {
                if (p[0] <= 0 || p[1] <= 0) return null;
                const last = p[2] === maxC;
                const r = last ? 4.6 : 3.0;
                const op = last ? 1.0 : 0.65;
                return (
                  <circle
                    cx={fmtFixed(sx(p[0]), 1)}
                    cy={fmtFixed(sy(p[1]), 1)}
                    r={floatRepr(r)}
                    fill={col}
                    fill-opacity={floatRepr(op)}
                    stroke="var(--surface)"
                    stroke-width="1"
                  >
                    <title>{`${esc(disp)} c=${esc(p[2])}: ${esc(n(p[0]))} rps, p99 ${esc(n(p[1], 1))} ms`}</title>
                  </circle>
                );
              })}
              <rect x={left + pw + 14} y={ly - 7} width="9" height="9" rx="2" fill={col} />
              <text x={left + pw + 27} y={ly + 1} font-size="11" fill="var(--ink-2)">
                {esc(disp)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  ) as string;
}

export function heatFactorColor(factorIn: number): string {
  let factor = factorIn;
  if (factor < 1) factor = 1.0;
  let r: number, g: number, b: number;
  if (factor < 2) {
    const t = factor - 1.0;
    r = 99 + (255 - 99) * t;
    g = 191 + (236 - 191) * t;
    b = 124 + (132 - 124) * t;
  } else {
    const t = Math.min((factor - 2.0) / 2.0, 1.0);
    r = 255 + (249 - 255) * t;
    g = 236 + (105 - 236) * t;
    b = 132 + (108 - 132) * t;
  }
  return `rgba(${fmtFixed(r, 0)},${fmtFixed(g, 0)},${fmtFixed(b, 0)},.62)`;
}

export function heatColor(r: number): string {
  if (r < 2) return HEAT_COLORS[0];
  if (r < 4) return HEAT_COLORS[1];
  if (r < 8) return HEAT_COLORS[2];
  if (r < 16) return HEAT_COLORS[3];
  if (r < 32) return HEAT_COLORS[4];
  return HEAT_COLORS[5];
}

export type TailCell = readonly [string, number | null, number | null];

export function tailHeatmap(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<readonly [string, ReadonlyArray<TailCell>]>,
): string {
  const legend = (
    <div class="heat-legend">
      <span>p99 / p50:</span>
      <span>
        <i class="swatch" style="background:rgba(34,197,94,.16)"></i>
        {"&lt;2×"}
      </span>
      <span>
        <i class="swatch" style="background:rgba(132,204,22,.18)"></i>
        {"2–4×"}
      </span>
      <span>
        <i class="swatch" style="background:rgba(234,179,8,.22)"></i>
        {"4–8×"}
      </span>
      <span>
        <i class="swatch" style="background:rgba(249,115,22,.26)"></i>
        {"8–16×"}
      </span>
      <span>
        <i class="swatch" style="background:rgba(239,68,68,.30)"></i>
        {"16–32×"}
      </span>
      <span>
        <i class="swatch" style="background:rgba(220,38,38,.42)"></i>
        {"32×+"}
      </span>
    </div>
  );

  const body = (
    <div class="table-wrap">
      <table class="heatmap">
        <thead>
          <tr>
            <th>{esc(t("chart003"))}</th>
            {headers.map((h) => (
              <th class="num">{esc(langName(h))}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const [label, cells] = row;
            return (
              <tr>
                <td>{esc(label)}</td>
                {cells.map((cell) => {
                  const [lang, p50, p99] = cell;
                  if (p50 && p99 && p50 > 0) {
                    const r = p99 / p50;
                    const cls = r >= 16 ? "num heat strong" : "num heat";
                    const title = `${lang}: p50 ${n(p50, 2)} ms, p99 ${n(p99, 2)} ms, p99/p50 ${fmtFixed(r, 2)}×`;
                    return (
                      <td class={cls} data-lang={esc(lang)} style={`background:${heatColor(r)}`} title={esc(title)}>
                        {`${fmtFixed(r, 1)}×`}
                      </td>
                    );
                  }
                  return <td class="num">{"—"}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (<>{[body, legend]}</>) as string;
}

export type TableCell = string | number | null | readonly [raw: number | null, text: string | number];

export type BestMode = "max" | "min" | null | undefined;

export interface HtmlTableOptions {
  best?: BestMode | ((nums: number[]) => number);
  numericFrom?: number;
  fmt?: (v: number) => string;
  bestRows?: ReadonlyArray<BestMode> | null;
  colBest?: ReadonlyArray<BestMode> | null;
  rawHtml?: boolean;
  rawHeaders?: boolean;
  cls?: string;
}

export function htmlTable(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<TableCell>>,
  opts: HtmlTableOptions = {},
): string {
  const best = opts.best ?? null;
  const numericFrom = opts.numericFrom ?? 1;
  const fmt = opts.fmt ?? ((v: number) => n(v));
  const bestRows = opts.bestRows ?? null;
  const colBest = opts.colBest ?? null;
  const rawHtml = opts.rawHtml ?? false;
  const rawHeaders = opts.rawHeaders ?? false;
  const cls = opts.cls ?? "";

  const unpack = (cell: TableCell): { raw: number | null; text: string | number } => {
    if (cell === null || cell === undefined) return { raw: null, text: "—" };
    if (Array.isArray(cell)) return { raw: cell[0] ?? null, text: cell[1] ?? "—" };
    if (typeof cell === "number") return { raw: cell, text: fmt(cell) };
    return { raw: null, text: cell as string };
  };

  const parsedRows = rows.map((row) => row.map(unpack));
  const marks = new Map<string, [number, boolean, boolean]>();

  const mark = (vals: ReadonlyArray<readonly [[number, number], number]>, mode: BestMode): void => {
    if (mode !== "max" && mode !== "min") return;
    const nums = vals.map((v) => v[1]).filter((raw) => raw !== null && !Number.isNaN(raw));
    if (nums.length < 2) return;
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    if (lo === hi) {
      for (const [key] of vals) marks.set(key.join(","), [1.0, true, false]);
      return;
    }
    const bestv = mode === "max" ? hi : lo;
    const worstv = mode === "max" ? lo : hi;
    for (const [key, raw] of vals) {
      if (raw === null || Number.isNaN(raw)) continue;
      let factor: number;
      if (mode === "min") {
        factor = bestv > 0 ? raw / bestv : raw === bestv ? 1.0 : 4.0;
      } else {
        factor = raw > 0 ? bestv / raw : raw === bestv ? 1.0 : 4.0;
      }
      marks.set(key.join(","), [factor, raw === bestv, raw === worstv]);
    }
  };

  if (colBest !== null) {
    for (let ci = numericFrom; ci < headers.length; ci++) {
      const mode = ci < colBest.length ? colBest[ci] : null;
      const vals: Array<readonly [[number, number], number]> = [];
      parsedRows.forEach((row, ri) => {
        if (row[ci] && row[ci].raw !== null) vals.push([[ri, ci], row[ci].raw as number]);
      });
      mark(vals, mode);
    }
  } else if (bestRows !== null) {
    parsedRows.forEach((row, ri) => {
      const mode = ri < bestRows.length ? bestRows[ri] : null;
      const vals: Array<readonly [[number, number], number]> = [];
      row.forEach((cell, ci) => {
        if (ci >= numericFrom && cell.raw !== null) vals.push([[ri, ci], cell.raw]);
      });
      mark(vals, mode);
    });
  } else {
    parsedRows.forEach((row, ri) => {
      const vals: Array<readonly [[number, number], number]> = [];
      row.forEach((cell, ci) => {
        if (ci >= numericFrom && cell.raw !== null) vals.push([[ri, ci], cell.raw]);
      });
      if (typeof best === "function") {
        const nums = vals.map((v) => v[1]);
        if (nums.length > 1) {
          const bv = best(nums);
          for (const [key, raw] of vals) {
            if (raw === bv) marks.set(key.join(","), [1.0, true, false]);
          }
        }
        return;
      }
      mark(vals, best);
    });
  }

  const langCols = new Map<number, string>();
  headers.forEach((h, ci) => {
    const key = String(h).trim().toLowerCase();
    if (LANG_SET.has(key)) langCols.set(ci, key);
  });

  return (
    <div class="table-wrap">
      <table class={cls ? cls : undefined}>
        <thead>
          <tr>
            {headers.map((h, i) => {
              const disp = langName(h);
              return (
                <th class={i >= numericFrom ? "num" : undefined} data-lang={langCols.get(i)}>
                  {rawHeaders ? disp : esc(disp)}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {parsedRows.map((row, ri) => {
            let rowLang: string | undefined;
            if (row.length) {
              const k = String(row[0].text).trim().toLowerCase();
              if (LANG_SET.has(k)) rowLang = k;
            }
            return (
              <tr data-lang={rowLang}>
                {row.map((cell, i) => {
                  const names: string[] = [];
                  if (i >= numericFrom) names.push("num");
                  const m = marks.get(`${ri},${i}`);
                  let style: string | undefined;
                  if (m) {
                    const [factor, isBest, isWorst] = m;
                    if (isBest) names.push("best");
                    else if (isWorst) names.push("worst");
                    style = `background:${heatFactorColor(factor)}`;
                  }
                  const disp = i === 0 ? (LANG_NAMES[String(cell.text).trim().toLowerCase()] ?? cell.text) : cell.text;
                  const content = rawHtml && i >= numericFrom && cell.raw !== null ? cell.text : esc(disp);
                  return (
                    <td class={names.length ? names.join(" ") : undefined} data-lang={langCols.get(i)} style={style}>
                      {content}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  ) as string;
}

export function card(title: string, value: string | number, sub: string, color = "var(--ink)"): string {
  return (
    <div class="card" style={`--accent:${color}`}>
      <div class="card-title">{esc(title)}</div>
      <div class="card-value">{esc(value)}</div>
      <div class="card-sub">{esc(sub)}</div>
    </div>
  ) as string;
}
