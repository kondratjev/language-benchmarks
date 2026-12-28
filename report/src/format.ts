import ruLoc from "../locales/ru.json" with { type: "json" };
import enLoc from "../locales/en.json" with { type: "json" };
import zhLoc from "../locales/zh.json" with { type: "json" };
import koLoc from "../locales/ko.json" with { type: "json" };
import jaLoc from "../locales/ja.json" with { type: "json" };
import elLoc from "../locales/el.json" with { type: "json" };
import esLoc from "../locales/es.json" with { type: "json" };

// Number/text formatting helpers (n, eur_num, money_html, ...).
// Float formatting uses round-half-even on the exact binary value (see
// fmtFixed below). Grouping separator is rendered as a plain space.

export type ReportLang = "ru" | "en" | "zh" | "ko" | "ja" | "el" | "es";
export let currentLang: ReportLang = "ru";
export function setLang(l: ReportLang): void {
  currentLang = l;
}

const STRINGS: Record<string, Record<string, string>> = {
  ru: ruLoc.strings as Record<string, string>,
  en: enLoc.strings as Record<string, string>,
  zh: zhLoc.strings as Record<string, string>,
  ko: koLoc.strings as Record<string, string>,
  ja: jaLoc.strings as Record<string, string>,
  el: elLoc.strings as Record<string, string>,
  es: esLoc.strings as Record<string, string>,
};

// Locale lookup by key; {0}, {1}, ... are filled from args in order.
export function t(key: string, ...args: unknown[]): string {
  let s = STRINGS[currentLang]?.[key] ?? STRINGS.en[key] ?? key;
  args.forEach((a, i) => {
    s = s.split(`{${i}}`).join(String(a));
  });
  return s;
}

// Fixed formatting: round-half-even on the exact binary
// value, via a guard-digit decimal expansion (toFixed exposes the exact
// decimal digits of the double; rounding is then done in decimal).
export function fmtFixed(x: number, digits: number, group = false): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  const neg = x < 0 || Object.is(x, -0);
  if (Math.abs(x) >= 1e21) {
    // toFixed switches to exponential notation here; doubles this large are
    // integers, so render the exact integer digits via BigInt.
    const intStr = BigInt(Math.trunc(Math.abs(x))).toString();
    const grouped = group ? intStr.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : intStr;
    return (neg ? "-" : "") + grouped + (digits > 0 ? "." + "0".repeat(digits) : "");
  }
  const ax = Math.abs(x);
  const GUARD = 20;
  let dec = ax.toFixed(digits + GUARD);
  if (dec.includes("e") || dec.includes("E")) {
    // Magnitude >= 1e21: not expected for report values; degrade gracefully.
    dec = ax.toFixed(digits);
    const [ip, fp = ""] = dec.split(".");
    const grouped = group ? ip.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : ip;
    return (neg ? "-" : "") + grouped + (digits > 0 ? "." + fp.padEnd(digits, "0").slice(0, digits) : "");
  }
  let [intPart, fracPart = ""] = dec.split(".");
  fracPart = fracPart.padEnd(digits + GUARD, "0");
  let keep = fracPart.slice(0, digits);
  const rest = fracPart.slice(digits);
  let roundUp = false;
  if (rest.length > 0) {
    const first = rest[0];
    if (first > "5") roundUp = true;
    else if (first === "5") {
      if (/[1-9]/.test(rest.slice(1))) roundUp = true;
      else {
        const lastKept = digits > 0 ? keep[digits - 1] : intPart[intPart.length - 1];
        if (parseInt(lastKept, 10) % 2 === 1) roundUp = true;
      }
    }
  }
  if (roundUp) {
    const combined = (intPart + keep).split("");
    let i = combined.length - 1;
    while (i >= 0 && combined[i] === "9") {
      combined[i] = "0";
      i--;
    }
    if (i < 0) combined.unshift("1");
    else combined[i] = String(parseInt(combined[i], 10) + 1);
    const all = combined.join("");
    if (digits > 0) {
      const padded = all.padStart(digits + 1, "0");
      intPart = padded.slice(0, -digits) || "0";
      keep = padded.slice(-digits);
    } else {
      intPart = all;
      keep = "";
    }
  }
  const grouped = group ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : intPart;
  return (neg ? "-" : "") + grouped + (digits > 0 ? "." + keep : "");
}

export function n(x: number | null | undefined, digits = 0): string {
  if (x === null || x === undefined || (typeof x === "number" && Number.isNaN(x))) {
    return "—";
  }
  return fmtFixed(x, digits, true);
}

export function eurNum(v: number): string {
  if (v >= 100) return n(v, 0);
  if (v >= 10) return fmtFixed(v, 1);
  if (v >= 1) return fmtFixed(v, 2);
  if (v >= 0.01) return fmtFixed(v, 3);
  if (v >= 0.001) return fmtFixed(v, 4);
  return fmtFixed(v, 5);
}

export function esc(x: unknown): string {
  return String(x)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

export const CURRENCY_SYMBOL: Record<string, string> = {
  EUR: "€",
  USD: "$",
  RUB: "RUB",
};

export function moneyHtml(
  eur: number,
  digits: number | null = null,
  unit = "",
  sym = true,
  computeEur: number | null = null,
): string {
  let initial = digits === null ? eurNum(eur) : n(eur, digits);
  if (sym) initial += " " + CURRENCY_SYMBOL["EUR"] + unit;
  const fmt = digits === null ? "auto" : String(digits);
  const computeAttr = computeEur !== null ? ` data-compute="${fmtFixed(computeEur, 8)}"` : "";
  return (
    `<span class="money" data-eur="${fmtFixed(eur, 8)}"${computeAttr} ` +
    `data-fmt="${fmt}" data-unit="${esc(unit)}" data-sym="${sym ? 1 : 0}">${initial}</span>`
  );
}

export function curToken(template: string): string {
  return (
    `<span class="cur-token" data-cur-template="${esc(template)}">` +
    `${esc(template.replace("{sym}", CURRENCY_SYMBOL["EUR"]))}</span>`
  );
}

export function labelDigits(values: (number | null | undefined)[], maxDigits = 2, minDigits = 0): number {
  const raw = [
    ...new Set(values.filter((v): v is number => v !== null && v !== undefined).map((v) => Math.round(v * 1e6) / 1e6)),
  ].sort((a, b) => a - b);
  if (raw.length <= 1) return minDigits;
  for (let d = minDigits; d <= maxDigits; d++) {
    const labels = new Set(
      values.filter((v): v is number => v !== null && v !== undefined).map((v) => n(Math.round(v * 1e6) / 1e6, d)),
    );
    if (labels.size >= raw.length || d === maxDigits) return d;
  }
  return minDigits;
}

export function capitalizeTableHeaders(doc: string): string {
  return doc.replace(/(<th\b[^>]*>)(.*?)(<\/th>)/gs, (_m, openTag, inner, close) => {
    let out = inner as string;
    let i = 0;
    while (i < out.length) {
      const ch = out[i];
      if (ch === "<") {
        const j = out.indexOf(">", i);
        if (j === -1) break;
        i = j + 1;
        continue;
      }
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (ch.toLowerCase() === ch.toUpperCase() ? false : ch === ch.toLowerCase()) {
        out = out.slice(0, i) + ch.toUpperCase() + out.slice(i + 1);
      }
      break;
    }
    return openTag + out + close;
  });
}

export const NOTE_LABELS_RU: [string, string][] = [
  ["Cache-aside", "Кэш перед БД"],
  ["db_read", "чтение БД"],
  ["db_write", "запись БД"],
  ["cache_read", "чтение кэша"],
  ["pipeline20", "конвейер из 20 SQL"],
  ["post-load", "остаток"],
  ["Post-load", "Остаток"],
  ["cold start", "холодный старт"],
  ["mixed", "смешанная"],
  ["transfer", "перевод"],
  ["upload", "загрузка"],
  ["stream", "стриминг"],
  ["parse", "разбор JSON"],
  ["aggregate", "агрегация"],
  ["media", "медиа"],
  ["argon2", "Argon2id"],
  ["password", "bcrypt"],
  ["idle", "простой"],
  ["cache", "кэш"],
  ["auth", "аутентификация"],
  ["sweep", "конкурентность"],
  ["rps", "RPS"],
  ["qr", "QR"],
];

export function localizeNotes(markup: string): string {
  if (currentLang !== "ru") return markup;
  let out = markup;
  for (const [tok, ru] of NOTE_LABELS_RU) {
    const escTok = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?<![A-Za-z0-9_./-])${escTok}(?![A-Za-z0-9_./-])`, "g"), ru);
  }
  return out;
}
