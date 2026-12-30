// Main inline script block.
// ${...} placeholders are JS-side template interpolations evaluated at render.
export function themeInitScript(): string {
  return `<script>
(() => {
  const key = "bench-report-theme";
  let saved = null;
  try { saved = localStorage.getItem(key); } catch {}
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = saved || (prefersDark ? "dark" : "light");
})();
</script>`;
}

export interface MainScriptVars {
  aria_dark: string;
  aria_light: string;
  chart_png_tip: string;
  scroll_hint: string;
  table_png_tip: string;
  theme_dark: string;
  theme_light: string;
}

export function mainScript(v: MainScriptVars, pngJson: string, usdRate: string, rubRate: string, slugJson: string): string {
  const escJs = (s: string): string =>
    s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r");
  const aria_dark = escJs(v.aria_dark);
  const aria_light = escJs(v.aria_light);
  const chart_png_tip = escJs(v.chart_png_tip);
  const scroll_hint = escJs(v.scroll_hint);
  const table_png_tip = escJs(v.table_png_tip);
  const theme_dark = escJs(v.theme_dark);
  const theme_light = escJs(v.theme_light);
  const body = `
(() => {
  const tip = document.getElementById("chart-tip");
  let tipEl = null;
  document.querySelectorAll("svg title").forEach((t) => {
    const el = t.parentNode;
    if (el && el.dataset) el.dataset.tip = t.textContent || "";
    t.remove();
  });
  document.querySelectorAll("[title]").forEach((el) => {
    const v = el.getAttribute("title");
    if (v) el.dataset.tip = v;
    el.removeAttribute("title");
  });
  const textRect = (el) => {
    try {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (node.textContent.trim()) {
          const range = document.createRange();
          range.selectNode(node);
          const r = range.getBoundingClientRect();
          if (r.width > 0) return r;
        }
      }
    } catch (_) {}
    return el.getBoundingClientRect();
  };
  const placeTip = (x, y) => {
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    if (window.innerWidth <= 700 && tipEl) {
      const r = textRect(tipEl);
      let nx = r.left + r.width / 2 - w / 2;
      let ny = r.top - h - 14;
      if (ny < 8) ny = r.bottom + 14;
      tip.style.left = Math.max(8, Math.min(nx, window.innerWidth - w - 8)) + "px";
      tip.style.top = Math.max(8, Math.min(ny, window.innerHeight - h - 8)) + "px";
      return;
    }
    let px = x + 14;
    let py = y + 14;
    if (px + w > window.innerWidth - 8) px = x - w - 12;
    if (py + h > window.innerHeight - 8) py = y - h - 12;
    tip.style.left = Math.max(8, px) + "px";
    tip.style.top = Math.max(8, py) + "px";
  };
  document.addEventListener("mouseover", (e) => {
    const t = e.target;
    const el = t && t.closest ? t.closest("[data-tip]") : null;
    if (!el) return;
    tipEl = el;
    if (el.dataset.tipHtml) tip.innerHTML = el.dataset.tipHtml; else tip.textContent = el.dataset.tip;
    tip.classList.add("show");
    placeTip(e.clientX, e.clientY);
  });
  document.addEventListener("mousemove", (e) => {
    if (tipEl) placeTip(e.clientX, e.clientY);
  });
  document.addEventListener("mouseout", (e) => {
    if (tipEl && (e.target === tipEl || !tipEl.contains(e.relatedTarget))) {
      tipEl = null;
      tip.classList.remove("show");
    }
  });
  // Touch fallback: tap fires click reliably even when synthesized mouseover does not.
  document.addEventListener("click", (e) => {
    const t = e.target;
    const el = t && t.closest ? t.closest("[data-tip]") : null;
    if (!el) {
      tipEl = null;
      tip.classList.remove("show");
      return;
    }
    if (el !== tipEl) {
      tipEl = el;
      if (el.dataset.tipHtml) tip.innerHTML = el.dataset.tipHtml;
      else tip.textContent = el.dataset.tip;
    }
    tip.classList.add("show");
    placeTip(e.clientX, e.clientY);
  });
  window.addEventListener(
    "scroll",
    () => {
      tipEl = null;
      tip.classList.remove("show");
    },
    { passive: true },
  );
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const downloadBlob = (blob, name) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1200);
  };
  const PNG_SLUGS = ${slugJson};
  const safeName = (s) => {
    const t = (s || "").trim();
    const hit = PNG_SLUGS[t];
    if (hit) return hit;
    const slug = t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
    return slug || "chart";
  };
  const PNG_SRC = ${pngJson};
  const srcFor = (el) => {
    if (el.closest("#micro")) return PNG_SRC.micro;
    if (el.closest("#method")) return PNG_SRC.method;
    if (el.closest("#cost")) return PNG_SRC.cost;
    return PNG_SRC.rw;
  };
  const fitText = (ctx, text, maxW) => {
    if (ctx.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 4 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
    return t + "…";
  };
  const loadSvgImage = (svg, cb) => {
    const vb = svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width ? svg.viewBox.baseVal : null;
    const w = vb ? vb.width : 600;
    const h = vb ? vb.height : 320;
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(w));
    clone.setAttribute("height", String(h));
    const st = document.createElementNS("http://www.w3.org/2000/svg", "style");
    st.textContent = "text{font-family:" + cssVar("--ui") + ";}";
    clone.insertBefore(st, clone.firstChild);
    let xml = new XMLSerializer().serializeToString(clone);
    xml = xml.replace(/var\\(--([A-Za-z0-9_-]+)\\)/g, (_, n) => cssVar("--" + n) || "#888");
    const img = new Image();
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    img.onload = () => { URL.revokeObjectURL(url); cb(img, w, h); };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };
  const exportChart = (card, svg, title) => {
    const head = card.querySelector(".chart-head");
    const h4 = head ? head.querySelector("h4") : null;
    const subEl = head ? head.querySelector(".chart-sub") : null;
    const titleTxt = (h4 ? h4.textContent.trim() : title) || "chart";
    const subTxt = subEl ? subEl.textContent.trim() : "";
    const srcTxt = srcFor(card);
    loadSvgImage(svg, (img, w, h) => {
      const ui = cssVar("--ui");
      const scale = 2;
      const pad = 26;
      const W = Math.max(680, w + pad * 2);
      const innerW = W - pad * 2;
      const headH = subTxt ? 62 : 44;
      const chartH = h * innerW / w;
      const footH = 30;
      const H = headH + chartH + footH + 10;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(W * scale);
      canvas.height = Math.ceil(H * scale);
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      ctx.fillStyle = cssVar("--surface") || "#ffffff";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = cssVar("--rule") || "#ddd";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      ctx.fillStyle = cssVar("--ink") || "#111";
      ctx.font = "700 17px " + ui;
      ctx.fillText(fitText(ctx, titleTxt, innerW), pad, 27);
      if (subTxt) {
        ctx.fillStyle = cssVar("--muted") || "#666";
        ctx.font = "500 12px " + ui;
        ctx.fillText(fitText(ctx, subTxt, innerW), pad, 48);
      }
      ctx.drawImage(img, pad, headH, innerW, chartH);
      ctx.strokeStyle = cssVar("--rule") || "#ddd";
      ctx.beginPath();
      ctx.moveTo(pad, H - footH + 4);
      ctx.lineTo(W - pad, H - footH + 4);
      ctx.stroke();
      ctx.fillStyle = cssVar("--muted") || "#666";
      ctx.font = "500 10.5px " + ui;
      ctx.fillText(fitText(ctx, srcTxt, innerW), pad, H - 12);
      canvas.toBlob((b) => { if (b) downloadBlob(b, safeName(titleTxt) + ".png"); }, "image/png");
    });
  };
  const exportTable = (wrap, title) => {
    const table = wrap.querySelector("table");
    if (!table) return;
    const rows = Array.from(table.rows);
    const cellsByRow = rows.map((r) => Array.from(r.cells));
    const cols = Math.max(1, ...cellsByRow.map((c) => c.length));
    const ui = cssVar("--ui");
    const fs = 12.5;
    const padX = 12;
    const meas = document.createElement("canvas").getContext("2d");
    const colW = new Array(cols).fill(48);
    cellsByRow.forEach((cells) => {
      cells.forEach((c, ci) => {
        const st = getComputedStyle(c);
        if (st.display === "none") return;
        meas.font = (st.fontWeight || "500") + " " + fs + "px " + ui;
        const tw = meas.measureText(c.textContent.trim()).width + padX * 2 + 4;
        if (tw > colW[ci]) colW[ci] = tw;
      });
    });
    const rowH = cellsByRow.map(() => 31);
    const tableW = colW.reduce((a, b) => a + b, 0) + 4;
    const tableH = rowH.reduce((a, b) => a + b, 0) + 4;
    const barTitle = wrap.querySelector(".table-bar-title");
    const titleTxt = barTitle ? barTitle.textContent.trim() : title;
    const srcTxt = srcFor(wrap);
    meas.font = "700 13px " + ui;
    const titleW = meas.measureText(titleTxt).width + 24;
    meas.font = "500 10.5px " + ui;
    const srcW = meas.measureText(srcTxt).width + 24;
    const headH = 34;
    const footH = 26;
    const W = Math.max(tableW, Math.ceil(titleW), Math.ceil(srcW));
    const H = headH + tableH + footH;
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(W * scale);
    canvas.height = Math.ceil(H * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    const surf = cssVar("--surface") || "#ffffff";
    ctx.fillStyle = surf;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = cssVar("--surface-2") || "#f3f5f0";
    ctx.fillRect(0, 0, W, headH);
    ctx.strokeStyle = cssVar("--rule") || "#ccc";
    ctx.beginPath();
    ctx.moveTo(0, headH - 0.5);
    ctx.lineTo(W, headH - 0.5);
    ctx.moveTo(0, H - footH + 0.5);
    ctx.lineTo(W, H - footH + 0.5);
    ctx.stroke();
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillStyle = cssVar("--ink-2") || "#333";
    ctx.font = "700 13px " + ui;
    ctx.fillText(fitText(ctx, titleTxt, W - 24), 12, 22);
    ctx.fillStyle = cssVar("--muted") || "#666";
    ctx.font = "500 10.5px " + ui;
    ctx.fillText(fitText(ctx, srcTxt, W - 24), 12, H - 9);
    ctx.textBaseline = "middle";
    let y = headH + 2;
    cellsByRow.forEach((cells, ri) => {
      let x = 2;
      const h = rowH[ri];
      cells.forEach((c, ci) => {
        const st = getComputedStyle(c);
        const cw = colW[ci] || 0;
        if (st.display === "none") { x += cw; return; }
        const bg = st.backgroundColor && st.backgroundColor !== "rgba(0, 0, 0, 0)" ? st.backgroundColor : surf;
        ctx.fillStyle = bg;
        ctx.fillRect(x, y, cw, h);
        ctx.strokeStyle = cssVar("--rule") || "#ccc";
        ctx.beginPath();
        ctx.moveTo(x, y + h - 0.5);
        ctx.lineTo(x + cw, y + h - 0.5);
        ctx.stroke();
        ctx.fillStyle = st.color || cssVar("--ink") || "#111";
        ctx.font = (st.fontWeight || "500") + " " + fs + "px " + ui;
        const right = c.classList.contains("num") || (ri > 0 && ci > 0);
        ctx.textAlign = right ? "right" : "left";
        ctx.fillText(c.textContent.trim(), right ? x + cw - padX : x + padX, y + h / 2 + 1);
        x += cw;
      });
      y += h;
    });
    ctx.strokeStyle = cssVar("--rule-strong") || "#999";
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    canvas.toBlob((b) => { if (b) downloadBlob(b, safeName(titleTxt) + ".png"); }, "image/png");
  };
  document.querySelectorAll(".chart-card").forEach((card) => {
    const svg = card.querySelector("svg");
    if (!svg) return;
    let head = card.querySelector(".chart-head");
    if (!head) {
      head = document.createElement("div");
      head.className = "chart-head";
      card.insertBefore(head, card.firstChild);
    }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "png-btn";
    b.textContent = "PNG";
    b.title = "${chart_png_tip}";
    b.setAttribute("aria-label", b.title + ": " + ((head.querySelector("h4") || {}).textContent || "chart"));
    b.addEventListener("click", () => exportChart(card, svg, (head.querySelector("h4") || {}).textContent || "chart"));
    head.appendChild(b);
  });
  const exportScen = (block) => {
    const head = block.querySelector(".scen-head");
    const titleTxt = head && head.querySelector("b") ? head.querySelector("b").textContent.trim() : "scenario";
    const subTxt = head && head.querySelector("span") ? head.querySelector("span").textContent.trim() : "";
    const rows = Array.from(block.querySelectorAll(".srow")).map((r) => {
      const lang = r.querySelector(".slang");
      const fill = r.querySelector(".strack i");
      const rps = r.querySelector(".srps b");
      const memSpans = r.querySelectorAll(".smem span");
      const cpuSpans = r.querySelectorAll(".scpu span");
      return {
        name: lang ? lang.textContent.trim() : "",
        color: lang ? getComputedStyle(lang).color : "",
        pct: fill ? parseFloat(fill.style.width) || 0 : 0,
        fillBg: fill ? getComputedStyle(fill).backgroundColor : "",
        rps: rps ? rps.textContent.trim() : "",
        mem: memSpans.length ? memSpans[0].textContent.trim() : "",
        cpu: Array.from(cpuSpans).map((s) => s.textContent.trim()).join(" · "),
      };
    });
    const ui = cssVar("--ui");
    const scale = 2;
    const pad = 22;
    const W = 940;
    const innerW = W - pad * 2;
    const langW = 118, rpsW = 96, memW = 104, cpuW = 176;
    const barW = innerW - langW - rpsW - memW - cpuW - 24;
    const rowH = 27;
    const headH = subTxt ? 58 : 40;
    const footH = 28;
    const H = headH + rows.length * rowH + footH + 8;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(W * scale);
    canvas.height = Math.ceil(H * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.fillStyle = cssVar("--surface") || "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = cssVar("--rule") || "#ddd";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillStyle = cssVar("--ink") || "#111";
    ctx.font = "700 16px " + ui;
    ctx.fillText(fitText(ctx, titleTxt, innerW), pad, 25);
    if (subTxt) {
      ctx.fillStyle = cssVar("--muted") || "#666";
      ctx.font = "500 11.5px " + ui;
      ctx.fillText(fitText(ctx, subTxt, innerW), pad, 44);
    }
    const trackBg = cssVar("--surface-2") || "#eee";
    rows.forEach((row, i) => {
      const y = headH + i * rowH;
      const mid = y + rowH / 2;
      ctx.textBaseline = "middle";
      ctx.font = "600 12px " + ui;
      ctx.fillStyle = row.color || cssVar("--ink") || "#111";
      ctx.fillText(fitText(ctx, row.name, langW - 8), pad, mid);
      const bx = pad + langW;
      ctx.fillStyle = trackBg;
      ctx.fillRect(bx, mid - 6, barW, 12);
      ctx.fillStyle = row.fillBg || row.color || "#888";
      ctx.fillRect(bx, mid - 6, Math.max(2, barW * row.pct / 100), 12);
      ctx.fillStyle = cssVar("--ink") || "#111";
      ctx.font = "700 12.5px " + ui;
      ctx.fillText(row.rps, bx + barW + 10, mid);
      ctx.font = "500 12px " + ui;
      ctx.fillText(row.mem, bx + barW + 10 + rpsW, mid);
      ctx.fillStyle = cssVar("--muted") || "#666";
      ctx.fillText(fitText(ctx, row.cpu, cpuW - 6), bx + barW + 10 + rpsW + memW, mid);
    });
    ctx.textBaseline = "alphabetic";
    ctx.strokeStyle = cssVar("--rule") || "#ddd";
    ctx.beginPath();
    ctx.moveTo(pad, H - footH + 4);
    ctx.lineTo(W - pad, H - footH + 4);
    ctx.stroke();
    ctx.fillStyle = cssVar("--muted") || "#666";
    ctx.font = "500 10.5px " + ui;
    ctx.fillText(fitText(ctx, srcFor(block), innerW), pad, H - 11);
    canvas.toBlob((b) => { if (b) downloadBlob(b, safeName(titleTxt) + ".png"); }, "image/png");
  };
  document.querySelectorAll(".scen-block").forEach((block) => {
    const head = block.querySelector(".scen-head");
    if (!head) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "png-btn";
    b.textContent = "PNG";
    b.title = "${chart_png_tip}";
    b.setAttribute("aria-label", b.title + ": " + ((head.querySelector("b") || {}).textContent || "scenario"));
    b.addEventListener("click", () => exportScen(block));
    head.appendChild(b);
  });
  document.querySelectorAll(".table-wrap").forEach((wrap) => {
    const table = wrap.querySelector("table");
    if (!table) return;
    let h = wrap.previousElementSibling;
    while (h && !/^H[234]$/.test(h.tagName)) h = h.previousElementSibling;
    if (!h) {
      const sec = wrap.closest("section");
      if (sec) {
        for (const cand of sec.querySelectorAll("h3,h4")) {
          if (cand.compareDocumentPosition(wrap) & 4) h = cand;
        }
      }
    }
    const title = h ? h.textContent.trim() : "table";
    wrap.classList.add("with-bar");
    const scroller = document.createElement("div");
    scroller.className = "table-scroll";
    wrap.insertBefore(scroller, table);
    scroller.appendChild(table);
    scroller.tabIndex = 0;
    scroller.setAttribute("role", "region");
    scroller.setAttribute("aria-label", title + " — ${scroll_hint}");
    const bar = document.createElement("div");
    bar.className = "table-bar";
    const titleEl = document.createElement("span");
    titleEl.className = "table-bar-title";
    titleEl.textContent = title;
    titleEl.title = title;
    const actions = document.createElement("div");
    actions.className = "table-bar-actions";
    const hint = document.createElement("span");
    hint.className = "scroll-hint";
    hint.textContent = "↔";
    hint.title = "${scroll_hint}";
    hint.setAttribute("aria-hidden", "true");
    const updHint = () => {
      const over = table.scrollWidth > scroller.clientWidth + 2;
      hint.classList.toggle("show", over);
    };
    updHint();
    if (window.ResizeObserver) new ResizeObserver(updHint).observe(scroller);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "png-btn";
    b.textContent = "PNG";
    b.title = "${table_png_tip}";
    b.addEventListener("click", () => exportTable(wrap, title));
    actions.appendChild(hint);
    actions.appendChild(b);
    bar.appendChild(titleEl);
    bar.appendChild(actions);
    wrap.insertBefore(bar, scroller);
  });
  document.querySelectorAll("table").forEach((tbl) => {
    const cols = tbl.tHead && tbl.tHead.rows[0] ? tbl.tHead.rows[0].cells.length : 0;
    if (cols < 9 || tbl.rows.length < 6) return;
    let cur = [];
    const clearCol = () => {
      cur.forEach((c) => c.classList.remove("col-hover"));
      cur = [];
    };
    tbl.addEventListener("mouseover", (e) => {
      const cell = e.target && e.target.closest ? e.target.closest("td, th") : null;
      if (!cell || cell.cellIndex < 0) return;
      if (cur.length && cur[0] === cell) return;
      clearCol();
      const idx = cell.cellIndex;
      tbl.querySelectorAll("tr").forEach((tr) => {
        const c = tr.cells[idx];
        if (c) { c.classList.add("col-hover"); cur.push(c); }
      });
    });
    tbl.addEventListener("mouseleave", clearCol);
  });
  const chips = Array.from(document.querySelectorAll(".lang-chip[data-lang]"));
  const activeLangs = new Set(chips.map((c) => c.dataset.lang));
  const applyLang = () => {
    document.body.classList.toggle("lang-filtering", activeLangs.size !== chips.length);
    document.querySelectorAll("[data-lang]").forEach((el) => {
      if (el.classList.contains("lang-chip")) return;
      el.classList.toggle("lang-off", !activeLangs.has(el.dataset.lang));
    });
    chips.forEach((c) => {
      c.classList.toggle("off", !activeLangs.has(c.dataset.lang));
      c.setAttribute("aria-pressed", String(activeLangs.has(c.dataset.lang)));
    });
  };
  chips.forEach((c) => c.addEventListener("click", () => {
    const l = c.dataset.lang;
    if (activeLangs.has(l)) activeLangs.delete(l); else activeLangs.add(l);
    if (activeLangs.size === 0) chips.forEach((x) => activeLangs.add(x.dataset.lang));
    applyLang();
  }));
  const allChip = document.querySelector(".lang-chip.all");
  if (allChip) allChip.addEventListener("click", () => {
    chips.forEach((x) => activeLangs.add(x.dataset.lang));
    applyLang();
  });
  const topbar = document.querySelector(".topbar");
  const syncTopbar = () => {
    if (topbar) document.documentElement.style.setProperty("--topbar-h", topbar.offsetHeight + "px");
  };
  syncTopbar();
  window.addEventListener("resize", syncTopbar);
  const tabBtns = Array.from(document.querySelectorAll(".report-tabs [data-tab]"));
  let activateTab = null;
  {
    const rwSec = document.getElementById("realworld");
    const microSec = document.getElementById("micro");
    if (rwSec && microSec) {
      const panels = { overview: document.getElementById("overview"), realworld: rwSec, micro: microSec, cost: document.getElementById("cost") };
      const panelOf = (el) => {
        const p = el && el.closest ? el.closest(".tab-panel") : null;
        return p ? p.id : null;
      };
      activateTab = (id, updateHash) => {
        if (!panels[id]) id = "overview";
        Object.keys(panels).forEach((key) => {
          panels[key].classList.toggle("active", key === id);
        });
        tabBtns.forEach((b) => {
          const on = b.dataset.tab === id;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", String(on));
        });
        document.querySelectorAll(".toc a").forEach((a) => {
          const tid = (a.getAttribute("href") || "").slice(1);
          const target = tid ? document.getElementById(tid) : null;
          const tp = target ? panelOf(target) : null;
          a.classList.toggle("toc-off", !!tp && tp !== id);
        });
        if (updateHash) {
          try { history.replaceState(null, "", "#" + id); } catch (e) {}
        }
      };
      tabBtns.forEach((b) => b.addEventListener("click", () => {
        activateTab(b.dataset.tab, true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }));
      const hash = (location.hash || "").slice(1);
      let initTab = "overview";
      if (panels[hash]) initTab = hash;
      else if (hash) {
        const t = document.getElementById(hash);
        const p = panelOf(t);
        if (p) initTab = p;
      }
      activateTab(initTab, false);
    }
  }
  const RW_VIEW_OF_HEADING = {
    "rw-rows": "summary",
    "rw-spread": "summary",
    "rw-rps": "rps",
    "rw-lat": "latency",
    "rw-tail": "latency",
    "rw-mem": "ram",
    "rw-eff": "ram",
    "rw-idle": "ram",
    "rw-post": "ram",
    "rw-cold": "ram",
    "rw-cpu": "cpu",
    "rw-sweep": "loads",
    "rw-cache": "loads",
    "rw-cache-mixed": "loads",
    "rw-mixed": "loads",
    "rw-ramp": "loads",
  };
  const selectRwView = (v) => {
    const b = document.querySelector('.view-switch [data-view="' + v + '"]');
    if (b) b.click();
  };
  const chartViewBtns = Array.from(document.querySelectorAll(".view-switch [data-view]"));
  if (chartViewBtns.length) {
    const VIEWS = {
      rps: ["rw-rps"],
      latency: ["rw-lat", "rw-tail"],
      ram: ["rw-mem", "rw-eff", "rw-idle", "rw-post", "rw-cold"],
      cpu: ["rw-cpu"],
      loads: ["rw-sweep", "rw-cache", "rw-cache-mixed", "rw-mixed", "rw-ramp"],
    };
    const ALL_HEADINGS = ["rw-rows", "rw-spread"].concat(...Object.values(VIEWS));
    const setSeg = (id, show) => {
      const first = document.getElementById(id);
      if (!first) return;
      const apply = (el) => {
        const wasHidden = el.style.display === "none";
        el.style.display = show ? "" : "none";
        if (!show) el.classList.remove("seg-in");
        else if (wasHidden) {
          el.classList.remove("seg-in");
          void el.offsetWidth;
          el.classList.add("seg-in");
        }
      };
      apply(first);
      if (first.tagName === "SECTION") return;
      let el = first.nextElementSibling;
      while (el) {
        apply(el);
        el = el.nextElementSibling;
        if (el && (el.tagName === "H3" || el.tagName === "H2")) break;
      }
    };
    const applyView = (v) => {
      ALL_HEADINGS.forEach((id) =>
        setSeg(
          id,
          (v === "summary" && (id === "rw-rows" || id === "rw-spread")) || (VIEWS[v] || []).includes(id),
        ),
      );
      chartViewBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === v)));
      try { localStorage.setItem("bench-report-rwview", v); } catch (e) {}
    };
    chartViewBtns.forEach((b) => b.addEventListener("click", () => applyView(b.dataset.view)));
    let savedView = "summary";
    try { savedView = localStorage.getItem("bench-report-rwview") || "summary"; } catch (e) {}
    if (savedView !== "summary" && !VIEWS[savedView]) savedView = "summary";
    applyView(savedView);
  }
  const MICRO_VIEW_OF_HEADING = {
    "micro-summary": "summary",
    "micro-time": "summary",
    "micro-time-grouped": "time",
    "micro-cpu": "cpu",
    "micro-ram": "ram",
    "micro-leaders": "summary",
    "micro-spread": "summary",
    "micro-hf": "summary",
  };
  const selectMicroView = (v) => {
    const b = document.querySelector('.micro-switch [data-micro-view="' + v + '"]');
    if (b) b.click();
  };
  const microViewBtns = Array.from(document.querySelectorAll(".micro-switch [data-micro-view]"));
  if (microViewBtns.length) {
    const MIEWS = {
      time: ["micro-time-grouped"],
      cpu: ["micro-cpu"],
      ram: ["micro-ram"],
    };
    const SUMMARY_MHEADINGS = ["micro-summary", "micro-time", "micro-leaders", "micro-spread", "micro-hf"];
    const ALL_MHEADINGS = ["micro-summary", "micro-time", "micro-time-grouped", "micro-cpu", "micro-ram", "micro-leaders", "micro-spread", "micro-hf"];
    const setSegM = (id, show) => {
      const first = document.getElementById(id);
      if (!first) return;
      const apply = (el) => {
        const wasHidden = el.style.display === "none";
        el.style.display = show ? "" : "none";
        if (!show) el.classList.remove("seg-in");
        else if (wasHidden) {
          el.classList.remove("seg-in");
          void el.offsetWidth;
          el.classList.add("seg-in");
        }
      };
      apply(first);
      if (first.tagName === "SECTION" || id === "micro-workloads") return;
      let el = first.nextElementSibling;
      while (el) {
        apply(el);
        el = el.nextElementSibling;
        if (el && (el.tagName === "H3" || el.tagName === "H2")) break;
      }
    };
    const applyMicroView = (v) => {
      ALL_MHEADINGS.forEach((id) =>
        setSegM(
          id,
          (v === "summary" && SUMMARY_MHEADINGS.includes(id)) || (MIEWS[v] || []).includes(id),
        ),
      );
      microViewBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.microView === v)));
      try { localStorage.setItem("bench-report-microview", v); } catch (e) {}
    };
    microViewBtns.forEach((b) => b.addEventListener("click", () => applyMicroView(b.dataset.microView)));
    let savedMicroView = "summary";
    try { savedMicroView = localStorage.getItem("bench-report-microview") || "summary"; } catch (e) {}
    if (savedMicroView !== "summary" && !MIEWS[savedMicroView]) savedMicroView = "summary";
    applyMicroView(savedMicroView);
  }
  document.querySelectorAll("svg.chart.has-legend").forEach((svg) => {
    const groups = Array.from(svg.children).filter((el) => el.tagName.toLowerCase() === "g" && el.dataset.lang);
    if (groups.length < 2) return;
    const setActive = (g) => {
      svg.classList.toggle("has-active", !!g);
      groups.forEach((x) => x.classList.toggle("active", x === g));
    };
    groups.forEach((g) => {
      g.addEventListener("mouseenter", () => setActive(g));
      g.addEventListener("mouseleave", () => setActive(null));
    });
    svg.addEventListener("mouseleave", () => setActive(null));
  });
  const openFold = (el) => {
    const d = el && el.closest ? el.closest("details") : null;
    if (d) d.open = true;
  };
  document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener("click", () => {
    const id = (a.getAttribute("href") || "").slice(1);
    const target = id ? document.getElementById(id) : null;
    if (target) {
      const panel = target.closest ? target.closest(".tab-panel") : null;
      if (panel && activateTab) activateTab(panel.id, false);
      const vw = RW_VIEW_OF_HEADING[id];
      if (vw) selectRwView(vw);
      const mv = MICRO_VIEW_OF_HEADING[id];
      if (mv) selectMicroView(mv);
      openFold(target);
    }
  }));
  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) {
      const panel = target.closest ? target.closest(".tab-panel") : null;
      if (panel && activateTab) activateTab(panel.id, false);
      const hv = RW_VIEW_OF_HEADING[location.hash.slice(1)];
      if (hv) selectRwView(hv);
      const mhv = MICRO_VIEW_OF_HEADING[location.hash.slice(1)];
      if (mhv) selectMicroView(mhv);
      openFold(target);
      requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    }
  }
  const provTabs = Array.from(document.querySelectorAll(".prov-tabs [data-prov]"));
  const setProv = (key) => {
    provTabs.forEach((b) => {
      const on = b.dataset.prov === key;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    document.querySelectorAll(".prov-panel").forEach((p) => p.classList.toggle("active", p.dataset.prov === key));
  };
  provTabs.forEach((b) => b.addEventListener("click", () => setProv(b.dataset.prov)));
  if (provTabs.length) setProv(provTabs[0].dataset.prov);
  const CURRENCIES = {
    EUR: { symbol: "€", rate: 1 },
    USD: { symbol: "$", rate: ${usdRate} },
    RUB: { symbol: "RUB", rate: ${rubRate} }
  };
  const curButtons = document.querySelectorAll(".currency-switch button");
  const curKey = "bench-report-currency";
  const fmtCurNum = (v, mode) => {
    let d;
    if (mode === "auto") {
      const a = Math.abs(v);
      d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 3 : a >= 0.001 ? 4 : 5;
    } else {
      d = Number(mode);
    }
    return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/,/g, " ");
  };
  let egressMode = "total";
  let curCode = "EUR";
  const applyCurrency = (code) => {
    curCode = code;
    const c = CURRENCIES[code] || CURRENCIES.EUR;
    document.querySelectorAll(".money").forEach((el) => {
      const base = egressMode === "compute" && el.dataset.compute ? Number(el.dataset.compute) : Number(el.dataset.eur);
      const v = base * c.rate;
      let txt = fmtCurNum(v, el.dataset.fmt || "auto");
      if (el.dataset.sym === "1") txt += " " + c.symbol + (el.dataset.unit || "");
      el.textContent = txt;
    });
    document.querySelectorAll(".cur-token").forEach((el) => {
      el.textContent = (el.dataset.curTemplate || "").replaceAll("{sym}", c.symbol);
    });
    curButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cur === code)));
  };
  let savedCur = "EUR";
  try { savedCur = localStorage.getItem(curKey) || "EUR"; } catch {}
  if (!CURRENCIES[savedCur]) savedCur = "EUR";
  curButtons.forEach((b) => b.addEventListener("click", () => {
    const code = b.dataset.cur;
    applyCurrency(code);
    try { localStorage.setItem(curKey, code); } catch {}
  }));
  applyCurrency(savedCur);
  const egressBtns = Array.from(document.querySelectorAll("[data-egress]"));
  egressBtns.forEach((b) => b.addEventListener("click", () => {
    egressMode = b.dataset.egress;
    egressBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    applyCurrency(curCode);
  }));
  const spyLinks = Array.from(document.querySelectorAll(".toc a[href^='#']"));
  const spySections = spyLinks
    .map((a) => ({
      a,
      t: document.getElementById((a.getAttribute("href") || "").slice(1)),
    }))
    .filter((s) => s.t);
  const onScrollSpy = () => {
    const line = window.scrollY + window.innerHeight * 0.25;
    let current = null;
    for (const s of spySections) {
      if (!s.t.getClientRects().length) continue;
      if (s.t.getBoundingClientRect().top + window.scrollY <= line) current = s.a;
    }
    spyLinks.forEach((a) => a.classList.toggle("active", a === current));
  };
  let spyTick = false;
  window.addEventListener("scroll", () => {
    if (!spyTick) {
      spyTick = true;
      requestAnimationFrame(() => {
        spyTick = false;
        onScrollSpy();
      });
    }
  }, { passive: true });
  onScrollSpy();
  const key = "bench-report-theme";
  const root = document.documentElement;
  const btn = document.getElementById("theme-toggle");
  const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const label = () => {
    const dark = root.dataset.theme === "dark";
    btn.setAttribute("title", dark ? "${theme_light}" : "${theme_dark}");
    btn.setAttribute("aria-pressed", String(dark));
    btn.setAttribute("aria-label", dark ? "${aria_light}" : "${aria_dark}");
  };
  label();
  let themeTimer = null;
  const setTheme = (next) => {
    root.classList.add("theming");
    root.dataset.theme = next;
    label();
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => root.classList.remove("theming"), 320);
  };
  btn.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    setTheme(next);
    try { localStorage.setItem(key, next); } catch {}
  });
  if (mq) {
    const onChange = (e) => {
      let saved = null;
      try { saved = localStorage.getItem(key); } catch {}
      if (!saved) setTheme(e.matches ? "dark" : "light");
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
})();
`;
  return "<script>" + body + "</script>";
}
