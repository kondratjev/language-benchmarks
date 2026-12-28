import data from "./data.json" with { type: "json" };
import { currentLang } from "./format.ts";

export const COST_TARGET_UTIL: number = data.COST_TARGET_UTIL;
export const COST_STORAGE_GB: number = data.COST_STORAGE_GB;
export const COST_BACKUP_GB: number = data.COST_BACKUP_GB;
export const COST_IPV4_COUNT: number = data.COST_IPV4_COUNT;
export const HOURS_PER_MONTH: number = data.HOURS_PER_MONTH;
export const EGRESS_BYTES: Record<string, number> = data.EGRESS_BYTES;
export const COST_TEXT_EN: Record<string, Record<string, string>> = data.COST_TEXT_EN;

export type Provider = {
  cpu_type?: string;
  name: string;
  country: string;
  region: string;
  app: [string, number, number];
  pg: [string, number, number];
  redis: [string, number, number];
  s3: [string, number, number];
  storage_included_gb: number;
  storage_eur_gb_m: number;
  backup_eur_gb_m: number;
  ipv4_eur_h: number;
  ipv4_note?: string;
  egress_eur_gb: number;
  egress_note?: string;
  egress_free_gb_m?: number;
  note?: string;
  [k: string]: unknown;
};

export const COST_PROVIDERS: Record<string, Provider> = data.COST_PROVIDERS as unknown as Record<string, Provider>;

export function ptext(providerKey: string, provider: Provider, field: string): string {
  if (currentLang !== "ru") {
    return COST_TEXT_EN[providerKey]?.[field] ?? (provider[field] as string);
  }
  return provider[field] as string;
}

export interface CostComponents {
  storage_gb: number;
  storage_m: number;
  backup_m: number;
  ipv4_m: number;
  fixed_m: number;
  compute_h: number;
  hourly: number;
  monthly: number;
}

export function costComponents(p: Provider): CostComponents {
  const storageGb = Math.max(0, COST_STORAGE_GB - p.storage_included_gb);
  const storageM = storageGb * p.storage_eur_gb_m;
  const backupM = COST_BACKUP_GB * p.backup_eur_gb_m;
  const ipv4M = p.ipv4_eur_h * HOURS_PER_MONTH * COST_IPV4_COUNT;
  const fixedM = storageM + backupM + ipv4M;
  const computeH = p.app[1] + p.pg[1] + p.redis[1] + p.s3[1];
  const hourly = computeH + fixedM / HOURS_PER_MONTH;
  const monthly = p.app[2] + p.pg[2] + p.redis[2] + p.s3[2] + fixedM;
  return {
    storage_gb: storageGb,
    storage_m: storageM,
    backup_m: backupM,
    ipv4_m: ipv4M,
    fixed_m: fixedM,
    compute_h: computeH,
    hourly,
    monthly,
  };
}

export function costPer1m(p: Provider, rps: number | null | undefined, scenario: string): number | null {
  if (!rps || rps <= 0) return null;
  const c = costComponents(p);
  const hours = 1e6 / rps / 3600.0 / COST_TARGET_UTIL;
  const egressGb = ((EGRESS_BYTES[scenario] ?? 0.0) * 1e6) / 1e9;
  return c.hourly * hours + egressGb * p.egress_eur_gb;
}

export function costComputePer1m(p: Provider, rps: number | null | undefined): number | null {
  if (!rps || rps <= 0) return null;
  const c = costComponents(p);
  const hours = 1e6 / rps / 3600.0 / COST_TARGET_UTIL;
  return c.hourly * hours;
}
