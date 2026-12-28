// Build index.html (EN, default) / index.ru.html (RU) / index.{el,zh,ko,ja,es}.html.
// Run: bun run src/main.tsx   (from repo root: bun run report/src/main.tsx)
import { LANGS, LANG_NAMES, LANG_COLOR_CSS, LANG_REGISTRY, RUNTIME_BADGE } from "./data.ts";
import { CSS } from "./css.ts";
import { mainScript, themeInitScript } from "./jsblock.ts";
import { buildRealworld } from "./realworld.tsx";
import { buildMicro } from "./micro.tsx";
import { method_ru } from "./method_ru.ts";
import { method_en } from "./method_en.ts";
import { method_zh } from "./method_zh.ts";
import { method_ko } from "./method_ko.ts";
import { method_ja } from "./method_ja.ts";
import { method_el } from "./method_el.ts";
import { method_es } from "./method_es.ts";
import enLoc from "../locales/en.json" with { type: "json" };
import ruLoc from "../locales/ru.json" with { type: "json" };
import zhLoc from "../locales/zh.json" with { type: "json" };
import koLoc from "../locales/ko.json" with { type: "json" };
import jaLoc from "../locales/ja.json" with { type: "json" };
import elLoc from "../locales/el.json" with { type: "json" };
import esLoc from "../locales/es.json" with { type: "json" };
import { capitalizeTableHeaders, esc, fmtFixed, setLang, t } from "./format.ts";
import data from "./data.json" with { type: "json" };
import { fileURLToPath } from "node:url";

const USD_EUR: number = data.USD_EUR;
const RUB_EUR: number = data.RUB_EUR;
if (!Number.isFinite(USD_EUR) || USD_EUR <= 0 || !Number.isFinite(RUB_EUR) || RUB_EUR <= 0) {
  throw new Error(`invalid currency rates: USD_EUR=${USD_EUR} RUB_EUR=${RUB_EUR}`);
}

interface LangBranch {
  titleTxt: string;
  seoTitle: string;
  descTxt: string;
  keywords: string;
  ogLocale: string;
  canonical: string;
  subTxt: string;
  methodHtml: string;
  tabAria: string;
  tabOverview: string;
  tabRealworld: string;
  tabMicro: string;
  tabCost: string;
  langAria: string;
  filterAria: string;
  allLabel: string;
  themeLabel: string;
  ghTitle: string;
  footerTxt: string;
  chartPngTip: string;
  tablePngTip: string;
  scrollHint: string;
  themeLight: string;
  themeDark: string;
  ariaLight: string;
  ariaDark: string;
  runtimeLabel: string;
  runtimeAria: string;
}

const BRANCHES: Record<string, LangBranch> = {
  en: { ...enLoc.branch, methodHtml: method_en } as unknown as LangBranch,
  ru: { ...ruLoc.branch, methodHtml: method_ru } as unknown as LangBranch,
  zh: { ...zhLoc.branch, methodHtml: method_zh } as unknown as LangBranch,
  ko: { ...koLoc.branch, methodHtml: method_ko } as unknown as LangBranch,
  ja: { ...jaLoc.branch, methodHtml: method_ja } as unknown as LangBranch,
  el: { ...elLoc.branch, methodHtml: method_el } as unknown as LangBranch,
  es: { ...esLoc.branch, methodHtml: method_es } as unknown as LangBranch,
};

// PNG export filenames are always English slugs: map every localized
// chart/table title to the slug of its English counterpart.
const stripTags = (s: string): string => s.replace(/<[^>]*>/g, "").trim();
const slugify = (s: string): string =>
  stripTags(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
const PNG_SLUGS: Record<string, string> = {};
{
  const allLocs = [enLoc, ruLoc, zhLoc, koLoc, jaLoc, elLoc, esLoc] as any[];
  for (const loc of allLocs) {
    for (const [k, v] of Object.entries(enLoc.strings)) {
      const lv = loc.strings?.[k];
      if (typeof lv === "string" && typeof v === "string") PNG_SLUGS[stripTags(lv)] = slugify(v);
    }
  }
  for (const row of data.SCENARIOS as any[]) {
    const slug = slugify(row[1]);
    PNG_SLUGS[stripTags(row[1])] = slug;
    for (const loc of allLocs) {
      const lt = loc.scenarios?.titles?.[row[0]];
      if (typeof lt === "string") PNG_SLUGS[stripTags(lt)] = slug;
    }
  }
  for (const g of data.SCENARIO_GROUPS as any[]) {
    const slug = slugify(g[2]);
    PNG_SLUGS[stripTags(g[2])] = slug;
    for (const loc of allLocs) {
      const lt = loc.scenarios?.groups?.[g[0]];
      if (typeof lt === "string") PNG_SLUGS[stripTags(lt)] = slug;
    }
  }
}
const slugJsonEscaped = JSON.stringify(PNG_SLUGS).replace(/<\//g, "<\\/");

const LANG_SWITCH: [string, string, string][] = [
  ["en", "EN", "index.html"],
  ["ru", "RU", "index.ru.html"],
  ["el", "EL", "index.el.html"],
  ["es", "ES", "index.es.html"],
  ["zh", "ZH", "index.zh.html"],
  ["ko", "KO", "index.ko.html"],
  ["ja", "JA", "index.ja.html"],
];

const FLAG_EMOJI: Record<string, string> = {
  ru: "🇷🇺",
  en: "🇬🇧",
  zh: "🇨🇳",
  ko: "🇰🇷",
  ja: "🇯🇵",
  el: "🇬🇷",
  es: "🇪🇸",
};
const LANG_NATIVE_NAME: Record<string, string> = {
  ru: "Русский",
  en: "English",
  zh: "中文",
  ko: "한국어",
  ja: "日本語",
  el: "Ελληνικά",
  es: "Español",
};

function flagIcon(code: string) {
  return <span class="flag-emoji">{FLAG_EMOJI[code]}</span>;
}

// JSON with ensure_ascii=False-style separators (", " / ": ") and raw non-ASCII,
function pyJsonStringify(obj: Record<string, string>): string {
  const parts = Object.entries(obj).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `{${parts.join(", ")}}`;
}

export async function main(): Promise<void> {
  const ROOT = fileURLToPath(new URL("../..", import.meta.url));
  const triples: [string, string][] = [
    ["en", "index.html"],
    ["ru", "index.ru.html"],
    ["el", "index.el.html"],
    ["es", "index.es.html"],
    ["zh", "index.zh.html"],
    ["ko", "index.ko.html"],
    ["ja", "index.ja.html"],
  ];
  const written: [string, number][] = [];
  for (const [lang, fname] of triples) {
    setLang(lang as "ru" | "en" | "zh" | "ko" | "ja" | "el" | "es");
    const B = BRANCHES[lang]!;
    const [rwBody, rwDate, costSectionHtml] = buildRealworld();
    const [microBody, microDate] = buildMicro();
    const h1Txt = B.titleTxt
      .replace("Bun JIT", '<span class="nobr">Bun JIT</span>')
      .replace("Bun AOT", '<span class="nobr">Bun AOT</span>');
    const langChipsHtml = LANGS.map(
      (l) =>
        `<button type="button" class="lang-chip" data-lang="${esc(l)}" aria-pressed="true" style="--c:var(--c-${esc(l)})">${esc(LANG_NAMES[l] ?? l)}</button>`,
    ).join("");
    const pngSrc =
      lang === "el"
        ? pyJsonStringify({
            rw: `Πηγή: ${fname} · realworld/results/raw.json · ${rwDate}`,
            micro: `Πηγή: ${fname} · micro/results/raw.json · ${microDate}`,
            cost: `Πηγή: ${fname} · report/src/main.tsx · τιμοκατάλογος 25.12.2026, USD→EUR ${USD_EUR}, RUB→EUR 1/${fmtFixed(1 / RUB_EUR, 4)}`,
            method: `Πηγή: ${fname} · report/src/main.tsx · μεθοδολογία`,
          })
        : lang === "es"
          ? pyJsonStringify({
              rw: `Fuente: ${fname} · realworld/results/raw.json · ${rwDate}`,
              micro: `Fuente: ${fname} · micro/results/raw.json · ${microDate}`,
              cost: `Fuente: ${fname} · report/src/main.tsx · tarifas 25.12.2026, USD→EUR ${USD_EUR}, RUB→EUR 1/${fmtFixed(1 / RUB_EUR, 4)}`,
              method: `Fuente: ${fname} · report/src/main.tsx · metodología`,
            })
          : lang === "ko"
          ? pyJsonStringify({
              rw: `출처: ${fname} · realworld/results/raw.json · ${rwDate}`,
              micro: `출처: ${fname} · micro/results/raw.json · ${microDate}`,
              cost: `출처: ${fname} · report/src/main.tsx · 가격표 정보 25.12.2026, USD→EUR ${USD_EUR}, RUB→EUR 1/${fmtFixed(1 / RUB_EUR, 4)}`,
              method: `출처: ${fname} · report/src/main.tsx · 방법론`,
            })
          : lang === "ja"
            ? pyJsonStringify({
                rw: `出典：${fname} · realworld/results/raw.json · ${rwDate}`,
                micro: `出典：${fname} · micro/results/raw.json · ${microDate}`,
                cost: `出典：${fname} · report/src/main.tsx · 料金表情報 25.12.2026, USD→EUR ${USD_EUR}, RUB→EUR 1/${fmtFixed(1 / RUB_EUR, 4)}`,
                method: `出典：${fname} · report/src/main.tsx · 方法論`,
              })
            : lang === "zh"
              ? pyJsonStringify({
                  rw: `来源：${fname} · realworld/results/raw.json · ${rwDate}`,
                  micro: `来源：${fname} · micro/results/raw.json · ${microDate}`,
                  cost: `来源：${fname} · report/src/main.tsx · 价目表信息 25.12.2026, USD→EUR ${USD_EUR}, RUB→EUR 1/${fmtFixed(1 / RUB_EUR, 4)}`,
                  method: `来源：${fname} · report/src/main.tsx · 方法论`,
                })
              : lang === "en"
                ? pyJsonStringify({
                    rw: `Source: ${fname} · realworld/results/raw.json · ${rwDate}`,
                    micro: `Source: ${fname} · micro/results/raw.json · ${microDate}`,
                    cost: `Source: ${fname} · report/src/main.tsx · list price 25.12.2026, USD→EUR ${USD_EUR}, RUB→EUR 1/${fmtFixed(1 / RUB_EUR, 4)}`,
                    method: `Source: ${fname} · report/src/main.tsx · methodology`,
                  })
                : pyJsonStringify({
                    rw: `Источник: ${fname} · realworld/results/raw.json · ${rwDate}`,
                    micro: `Источник: ${fname} · micro/results/raw.json · ${microDate}`,
                    cost: `Источник: ${fname} · report/src/main.tsx · прайс-лист 25.12.2026, USD→EUR ${USD_EUR}, RUB→EUR 1/${fmtFixed(1 / RUB_EUR, 4)}`,
                    method: `Источник: ${fname} · report/src/main.tsx · методика`,
                  });
    const stackRowsHtml = LANG_REGISTRY.map(
      (e) =>
        `  <tr><td>${e.name}</td><td>${(e.stack.server as Record<string, string>)[lang] ?? e.stack.server.en}</td><td>${(e.stack.db as Record<string, string>)[lang] ?? e.stack.db.en}</td><td>${(e.stack.misc as Record<string, string>)[lang] ?? e.stack.misc.en}</td></tr>\n`,
    ).join("");
    const methodHtmlReady = B.methodHtml.replace("%%STACK_ROWS%%", stackRowsHtml);
    const jsonLd = JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          name: B.seoTitle,
          url: B.canonical,
          inLanguage: lang,
        },
        {
          "@type": "Dataset",
          name: B.seoTitle,
          description: B.descTxt,
          url: B.canonical,
          inLanguage: lang,
          dateModified: rwDate.slice(0, 10),
          isAccessibleForFree: true,
          creator: { "@type": "Organization", name: "kondratjev" },
        },
      ],
    });
    const runtimeStripHtml = RUNTIME_BADGE.map(([name, ver, desc]) => {
      const rows = desc
        .split("; ")
        .map((seg, i) => {
          let lbl: string;
          let val: string;
          if (seg.startsWith("micro:")) {
            lbl = t("runtime_micro_lbl");
            val = seg.slice("micro:".length).trim();
          } else if (i === 0) {
            lbl = t("runtime_stack_lbl");
            val = seg;
          } else {
            lbl = t("runtime_build_lbl");
            val = seg;
          }
          return `<span class="tip-row"><span class="tip-k rt-k">${esc(lbl)}</span><span class="tip-v rt-v">${esc(val)}</span></span>`;
        })
        .join("");
      const tipHtml = `<span class="tip-title">${esc(name)} ${esc(ver)}</span>${rows}`;
      return `<span class="rt-pill" role="listitem" data-tip-html="${esc(tipHtml)}" title="${esc(desc)}"><b>${esc(name)}</b> ${esc(ver)}</span>`;
    }).join("");
    const pngJsonEscaped = pngSrc.replace(/<\//g, "<\\/");
    const doc =
      "<!doctype html>\n" +
      (
        <html lang={lang}>
          <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
            <title>{B.seoTitle}</title>
            <meta name="description" content={B.descTxt} />
            <meta name="keywords" content={B.keywords} />
            <meta name="robots" content="index, follow" />
            <link rel="canonical" href={B.canonical} />
            <link rel="alternate" hreflang="ru" href="https://kondratjev.github.io/language-benchmarks/index.ru.html" />
            <link rel="alternate" hreflang="en" href="https://kondratjev.github.io/language-benchmarks/" />
            <link rel="alternate" hreflang="zh" href="https://kondratjev.github.io/language-benchmarks/index.zh.html" />
            <link rel="alternate" hreflang="ko" href="https://kondratjev.github.io/language-benchmarks/index.ko.html" />
            <link rel="alternate" hreflang="ja" href="https://kondratjev.github.io/language-benchmarks/index.ja.html" />
            <link rel="alternate" hreflang="el" href="https://kondratjev.github.io/language-benchmarks/index.el.html" />
            <link rel="alternate" hreflang="es" href="https://kondratjev.github.io/language-benchmarks/index.es.html" />
            <link rel="alternate" hreflang="x-default" href="https://kondratjev.github.io/language-benchmarks/" />
            <meta property="og:image" content="https://kondratjev.github.io/language-benchmarks/og-image.png" />
            <meta property="og:image:alt" content={B.seoTitle} />
            <meta property="og:type" content="website" />
            <meta property="og:site_name" content={B.seoTitle} />
            <meta property="og:title" content={B.seoTitle} />
            <meta property="og:description" content={B.descTxt} />
            <meta property="og:url" content={B.canonical} />
            <meta property="og:locale" content={B.ogLocale} />
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:image" content="https://kondratjev.github.io/language-benchmarks/og-image.png" />
            <meta name="twitter:title" content={B.seoTitle} />
            <meta name="twitter:description" content={B.descTxt} />
            <script type="application/ld+json">{jsonLd}</script>
            {themeInitScript()}
            <link rel="stylesheet" href="report.css" />
            <style>{LANG_COLOR_CSS}</style>
            <noscript>
              <style>{`.tab-panel{display:block!important}`}</style>
            </noscript>
          </head>
          <body>
            <header>
              <div class="header-row">
                <div class="header-copy">
                  <h1>{h1Txt}</h1>
                  <div class="sub">{B.subTxt}</div>
                </div>
                <div class="header-actions">
                  <div class="lang-switch" role="group" aria-label={B.langAria}>
                    {LANG_SWITCH.map(([code, _label, href]) =>
                      code === lang ? (
                        <span
                          class="active"
                          aria-current="true"
                          title={LANG_NATIVE_NAME[code]}
                          aria-label={LANG_NATIVE_NAME[code]}
                        >
                          {flagIcon(code)}
                        </span>
                      ) : (
                        <a
                          href={href}
                          hreflang={code}
                          lang={code}
                          title={LANG_NATIVE_NAME[code]}
                          aria-label={LANG_NATIVE_NAME[code]}
                        >
                          {flagIcon(code)}
                        </a>
                      ),
                    )}
                  </div>
                  <button id="theme-toggle" class="theme-toggle" type="button" title={B.themeLabel}>
                    <svg
                      class="ic-moon"
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="M20 13.6A8.4 8.4 0 1 1 10.4 4a6.9 6.9 0 0 0 9.6 9.6Z" />
                    </svg>
                    <svg
                      class="ic-sun"
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <circle cx="12" cy="12" r="4" />
                      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                    </svg>
                  </button>
                  <a
                    class="gh-link"
                    href="https://github.com/kondratjev/language-benchmarks"
                    aria-label="GitHub"
                    title={B.ghTitle}
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                      <path
                        d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.007-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.26-1.554 3.266-1.23 3.266-1.23.646 1.653.24 2.873.12 3.176.763.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
                        fill="currentColor"
                      />
                    </svg>
                  </a>
                </div>
              </div>
              <div class="runtime-strip" role="list" aria-label={B.runtimeAria}>
                <span class="rt-label">{B.runtimeLabel}</span>
                {runtimeStripHtml}
              </div>
            </header>
            <div class="topbar">
              <div class="topbar-main">
                <div class="report-tabs" role="tablist" aria-label={B.tabAria}>
                  <button type="button" role="tab" data-tab="overview" aria-selected="true">
                    {B.tabOverview}
                  </button>
                  <button type="button" role="tab" data-tab="realworld" aria-selected="false">
                    {B.tabRealworld}
                  </button>
                  <button type="button" role="tab" data-tab="micro" aria-selected="false">
                    {B.tabMicro}
                  </button>
                  <button type="button" role="tab" data-tab="cost" aria-selected="false">
                    {B.tabCost}
                  </button>
                </div>
                <div class="lang-filter" role="group" aria-label={B.filterAria}>
                  <button type="button" class="lang-chip all">
                    {B.allLabel}
                  </button>
                  {langChipsHtml}
                </div>
              </div>
            </div>
            <main>
              {rwBody}
              {microBody}
              <section id="cost" class="tab-panel">
                {costSectionHtml}
                {methodHtmlReady}
              </section>
              <footer>
                {B.footerTxt} · realworld: {esc(rwDate)} · micro: {esc(microDate)}
              </footer>
            </main>
            <div id="chart-tip" role="tooltip"></div>
            {mainScript(
              {
                aria_dark: B.ariaDark,
                aria_light: B.ariaLight,
                chart_png_tip: B.chartPngTip,
                scroll_hint: B.scrollHint,
                table_png_tip: B.tablePngTip,
                theme_dark: B.themeDark,
                theme_light: B.themeLight,
              },
              pngJsonEscaped,
              fmtFixed(1 / USD_EUR, 6),
              fmtFixed(1 / RUB_EUR, 6),
              slugJsonEscaped,
            )}
          </body>
        </html>
      );
    const finalDoc = capitalizeTableHeaders(doc);
    const outPath = ROOT + fname;
    await Bun.write(outPath, finalDoc);
    written.push([outPath, finalDoc.length]);
  }
  const seoDate = new Date().toISOString().slice(0, 10);
  await Bun.write(ROOT + "report.css", CSS);
  await Bun.write(
    ROOT + "robots.txt",
    "User-agent: *\nAllow: /\n\nSitemap: https://kondratjev.github.io/language-benchmarks/sitemap.xml\n",
  );
  await Bun.write(
    ROOT + "sitemap.xml",
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      `  <url><loc>https://kondratjev.github.io/language-benchmarks/</loc><lastmod>${seoDate}</lastmod></url>\n` +
      `  <url><loc>https://kondratjev.github.io/language-benchmarks/index.ru.html</loc><lastmod>${seoDate}</lastmod></url>\n` +
      `  <url><loc>https://kondratjev.github.io/language-benchmarks/index.el.html</loc><lastmod>${seoDate}</lastmod></url>\n` +
      `  <url><loc>https://kondratjev.github.io/language-benchmarks/index.es.html</loc><lastmod>${seoDate}</lastmod></url>\n` +
      `  <url><loc>https://kondratjev.github.io/language-benchmarks/index.zh.html</loc><lastmod>${seoDate}</lastmod></url>\n` +
      `  <url><loc>https://kondratjev.github.io/language-benchmarks/index.ko.html</loc><lastmod>${seoDate}</lastmod></url>\n` +
      `  <url><loc>https://kondratjev.github.io/language-benchmarks/index.ja.html</loc><lastmod>${seoDate}</lastmod></url>\n` +
      "</urlset>\n",
  );
  for (const [path, size] of written) {
    console.log(`wrote ${path} (${Math.round(size / 1024)} KiB)`);
  }
}

if (import.meta.main) {
  await main();
}
