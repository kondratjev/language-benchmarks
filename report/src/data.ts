import data from "./data.json" with { type: "json" };
import langsData from "../../langs.json" with { type: "json" };
import ruLoc from "../locales/ru.json" with { type: "json" };
import enLoc from "../locales/en.json" with { type: "json" };
import zhLoc from "../locales/zh.json" with { type: "json" };
import koLoc from "../locales/ko.json" with { type: "json" };
import jaLoc from "../locales/ja.json" with { type: "json" };
import elLoc from "../locales/el.json" with { type: "json" };
import esLoc from "../locales/es.json" with { type: "json" };

export interface LangEntry {
  id: string;
  name: string;
  badgeName: string;
  color: string;
  colorDark: string;
  runtimeVersion: string;
  runtimeDesc: string;
  dir: string;
  dockerfile: string;
  microCmd: string[];
  stack: {
    server: { ru: string; en: string };
    db: { ru: string; en: string };
    misc: { ru: string; en: string };
  };
}

export const LANG_REGISTRY: LangEntry[] = langsData.langs;
export const LANGS: string[] = LANG_REGISTRY.map((e) => e.id);
export const LANG_NAMES: Record<string, string> = Object.fromEntries(LANG_REGISTRY.map((e) => [e.id, e.name]));
export const COLORS: Record<string, string> = Object.fromEntries(LANG_REGISTRY.map((e) => [e.id, `var(--c-${e.id})`]));
export const RUNTIME_BADGE: [string, string, string][] = LANG_REGISTRY.map((e) => [
  e.badgeName,
  e.runtimeVersion,
  e.runtimeDesc,
]);
export const SCENARIOS: [string, string, string][] = data.SCENARIOS as [string, string, string][];
export const SCENARIO_GROUPS: [string, string, string[]][] = data.SCENARIO_GROUPS as [string, string, string[]][];
export const SCENARIO_TITLE_RU: Record<string, string> = ruLoc.scenarios.titles;
export const SCENARIO_GROUP_TITLE_ZH: Record<string, string> = zhLoc.scenarios.groups;
export const SCENARIO_TITLE_ZH: Record<string, string> = zhLoc.scenarios.titles;
export const SCENARIO_DESC_ZH: Record<string, string> = zhLoc.scenarios.descs;
export const SCENARIO_DESC_EN: Record<string, string> = enLoc.scenarios.descs;
export const SCENARIO_GROUP_TITLE_KO: Record<string, string> = koLoc.scenarios.groups;
export const SCENARIO_TITLE_KO: Record<string, string> = koLoc.scenarios.titles;
export const SCENARIO_DESC_KO: Record<string, string> = koLoc.scenarios.descs;
export const SCENARIO_GROUP_TITLE_JA: Record<string, string> = jaLoc.scenarios.groups;
export const SCENARIO_TITLE_JA: Record<string, string> = jaLoc.scenarios.titles;
export const SCENARIO_DESC_JA: Record<string, string> = jaLoc.scenarios.descs;
export const SCENARIO_GROUP_TITLE_EL: Record<string, string> = elLoc.scenarios.groups;
export const SCENARIO_TITLE_EL: Record<string, string> = elLoc.scenarios.titles;
export const SCENARIO_DESC_EL: Record<string, string> = elLoc.scenarios.descs;
export const SCENARIO_GROUP_TITLE_ES: Record<string, string> = esLoc.scenarios.groups;
export const SCENARIO_TITLE_ES: Record<string, string> = esLoc.scenarios.titles;
export const SCENARIO_DESC_ES: Record<string, string> = esLoc.scenarios.descs;
export const SCENARIO_WHY_RU: Record<string, string> = ruLoc.scenarios.why;
export const SCENARIO_WHY_EN: Record<string, string> = enLoc.scenarios.why;
export const SCENARIO_WHY_EL: Record<string, string> = elLoc.scenarios.why;
export const SCENARIO_WHY_ZH: Record<string, string> = zhLoc.scenarios.why;
export const SCENARIO_WHY_KO: Record<string, string> = koLoc.scenarios.why;
export const SCENARIO_WHY_JA: Record<string, string> = jaLoc.scenarios.why;
export const SCENARIO_WHY_ES: Record<string, string> = esLoc.scenarios.why;
export const MICRO_BENCHES: [string, string][] = data.MICRO_BENCHES as [string, string][];

/** CSS custom properties for per-language colors (light + dark), generated
 * from the registry so a new language needs no CSS edits. */
export const LANG_COLOR_CSS: string =
  ":root{" +
  LANG_REGISTRY.map((e) => `--c-${e.id}:${e.color};`).join("") +
  "}" +
  'html[data-theme="dark"]{' +
  LANG_REGISTRY.map((e) => `--c-${e.id}:${e.colorDark};`).join("") +
  "}";
