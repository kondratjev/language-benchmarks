// Shapes of realworld/results/raw.json and micro/results/raw.json as consumed
// by the report generator. Loaded dynamically so a missing raw file renders
// empty sections instead of a crash,
// crashing the whole generator at module load.
import { existsSync } from "node:fs";

export interface Median {
  rps: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  mean_ms?: number;
  errors: number;
  requests: number;
  peak_anon_mib: number | null;
  [k: string]: unknown;
}

export interface RunRow {
  requests?: number;
  errors?: number;
  rps?: number;
  p50_ms?: number;
  p95_ms?: number;
  p99_ms?: number;
  mean_ms?: number;
  peak_anon_mib?: number | null;
  peak_total_mib?: number | null;
  invalid?: boolean;
  [k: string]: unknown;
}

export interface RouteStats {
  requests: number;
  errors: number;
  mean_ms: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  [k: string]: unknown;
}

export interface Endpoint {
  runs: RunRow[];
  median: Median;
  post_anon_mib?: number | null;
  cache_db_queries?: number;
  routes?: Record<string, RouteStats>;
  invalid?: boolean;
}

export interface SweepRow {
  concurrency: number;
  rps: number;
  p50_ms?: number;
  p95_ms?: number;
  p99_ms: number;
  errors: number;
  requests: number;
  error_rate?: number | null;
  peak_anon_mib: number | null;
  [k: string]: unknown;
}

export interface RampStep {
  target_rps: number;
  attempted: number;
  requests: number;
  errors: number;
  sla_misses?: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  rps?: number;
  availability_pct?: number;
  clean?: boolean;
  [k: string]: unknown;
}

export interface Ramp {
  steps: RampStep[];
  max_clean_rps: number;
  breaking_rps: number;
  break_error_pct?: number;
  [k: string]: unknown;
}

export interface LangEntry {
  idle_anon_mib: number;
  cold_start_ms: number;
  endpoints: Record<string, Endpoint>;
  sweep: SweepRow[];
  ramp?: Ramp;
  cache_stats?: { db_queries?: number; [k: string]: unknown };
  [k: string]: unknown;
}

export interface RealworldRaw {
  meta: { date?: string; languages: string[]; [k: string]: unknown };
  languages: Record<string, LangEntry>;
  [k: string]: unknown;
}

const base = new URL("../../", import.meta.url).pathname;

function loadJson(rel: string): Record<string, any> | null {
  const path = base + rel;
  if (!existsSync(path)) return null;
  return JSON.parse(require("fs").readFileSync(path, "utf8"));
}

export const RW_RAW: RealworldRaw | null = loadJson("realworld/results/raw.json") as RealworldRaw | null;
export const MICRO_RAW: Record<string, any> | null = loadJson("micro/results/raw.json");
