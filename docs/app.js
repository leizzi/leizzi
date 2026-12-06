"use strict";
(() => {
  // Anti-clickjacking frame guard: refuse to render inside unauthorized third-party iframes
  if (window.top !== window.self) {
    return;
  }
  document.documentElement.setAttribute("data-frame-ok", "1");

  function deepFreeze(obj) {
    if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
      Object.freeze(obj);
      Object.keys(obj).forEach((k) => deepFreeze(obj[k]));
    }
    return obj;
  }

  const RAW_DATA = deepFreeze(window.__TELEMETRY_DATA__ || {});
  const RAW_TOPICS = deepFreeze(window.__TOPIC_DATA__ || []);
  const RAW_PORTFOLIO_META = deepFreeze(window.__PORTFOLIO_META__ || {});
  const RAW_POSTS = deepFreeze(window.__POSTS_DATA__ || []);
  const SHIELD = window.__LEIZZI_SHIELD__ || null;

  const DECOY_DATA = deepFreeze({
    updated_date: "2026-12-01",
    total_sessions: 64,
    total_turns: 512,
    totals: {
      total_tokens: 48200000,
      total_input_tokens: 46800000,
      fresh_input_tokens: 6800000,
      cache_read_tokens: 40000000,
      output_tokens: 1400000,
      cache_hit_rate_pct: 85.5
    },
    models: [
      { model: "Synthetic Queue A", share_pct: 62.5, total_tokens: 30125000, turns: 320, cache_hit_rate_pct: 86.0 },
      { model: "Synthetic Queue B", share_pct: 37.5, total_tokens: 18075000, turns: 192, cache_hit_rate_pct: 84.5 }
    ],
    working_time: {
      seven_day_hours: 14.0,
      daily_avg_hours: 2.0,
      streak_days: 4,
      daily_7d: [
        { date: "2026-11-25", hours: 2.0 },
        { date: "2026-11-26", hours: 1.5 },
        { date: "2026-11-27", hours: 2.5 },
        { date: "2026-11-28", hours: 2.0 },
        { date: "2026-11-29", hours: 2.0 },
        { date: "2026-11-30", hours: 2.0 },
        { date: "2026-12-01", hours: 2.0 }
      ]
    },
    kline_7d: [
      { date: "2026-11-25", open: 6100000, high: 7200000, low: 5800000, close: 6900000, change_pct: 4.2, bullish: true, cache_hit_rate_pct: 85.0, cache_read_tokens: 5800000, fresh_input_tokens: 900000, output_tokens: 200000 },
      { date: "2026-11-26", open: 6900000, high: 7100000, low: 6200000, close: 6500000, change_pct: -5.8, bullish: false, cache_hit_rate_pct: 84.2, cache_read_tokens: 5400000, fresh_input_tokens: 900000, output_tokens: 200000 },
      { date: "2026-11-27", open: 6500000, high: 7600000, low: 6400000, close: 7300000, change_pct: 12.3, bullish: true, cache_hit_rate_pct: 86.1, cache_read_tokens: 6200000, fresh_input_tokens: 900000, output_tokens: 200000 },
      { date: "2026-11-28", open: 7300000, high: 7400000, low: 6600000, close: 6800000, change_pct: -6.8, bullish: false, cache_hit_rate_pct: 85.4, cache_read_tokens: 5700000, fresh_input_tokens: 900000, output_tokens: 200000 },
      { date: "2026-11-29", open: 6800000, high: 7500000, low: 6700000, close: 7100000, change_pct: 4.4, bullish: true, cache_hit_rate_pct: 85.9, cache_read_tokens: 6000000, fresh_input_tokens: 900000, output_tokens: 200000 },
      { date: "2026-11-30", open: 7100000, high: 7300000, low: 6500000, close: 6700000, change_pct: -5.6, bullish: false, cache_hit_rate_pct: 85.0, cache_read_tokens: 5600000, fresh_input_tokens: 900000, output_tokens: 200000 },
      { date: "2026-12-01", open: 6700000, high: 7200000, low: 6600000, close: 6900000, change_pct: 3.0, bullish: true, cache_hit_rate_pct: 86.4, cache_read_tokens: 5900000, fresh_input_tokens: 800000, output_tokens: 200000 }
    ]
  });

  const DECOY_TOPICS = deepFreeze([
    { ticker: "$SYN1", topic: "Async Buffer Scheduling", share_pct: 40 },
    { ticker: "$SYN2", topic: "Sparse Stride Indexing", share_pct: 35 },
    { ticker: "$SYN3", topic: "Snapshot Verification", share_pct: 25 }
  ]);

  function isDecoyMode() {
    return Boolean(SHIELD && SHIELD.getMode && SHIELD.getMode() === "decoy");
  }

  function activeData() {
    return isDecoyMode() ? DECOY_DATA : RAW_DATA;
  }

  function activeTopics() {
    return isDecoyMode() ? DECOY_TOPICS : RAW_TOPICS;
  }

  function activePosts() {
    return isDecoyMode() ? [] : RAW_POSTS;
  }

  function activePortfolioMeta() {
    return isDecoyMode() ? { has_dynamic_highlights: false, summary_highlight: "" } : RAW_PORTFOLIO_META;
  }

  const state = {
    compact: true,
    theme: window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark",
    indicators: { ma3: true, ma5: true, boll: true, cache: true },
    hoverIdx: -1,
    mouseX: 0,
    mouseY: 0,
    activeTopic: -1,
    animProgress: 0,
    _donutArcs: [],
  };

  const PALETTE_DARK = ["#38bdf8", "#10b981", "#f59e0b", "#a855f7", "#f43f5e", "#14b8a6", "#6366f1", "#eab308"];
  const PALETTE_LIGHT = ["#0284c7", "#059669", "#d97706", "#7c3aed", "#e11d48", "#0d9488", "#4f46e5", "#ca8a04"];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtTokens(n, forceExact = false) {
    const val = Number(n || 0);
    if (forceExact || !state.compact) return val.toLocaleString("en-US");
    if (val >= 1e9) return (val / 1e9).toFixed(2) + "B";
    if (val >= 1e6) return (val / 1e6).toFixed(2) + "M";
    if (val >= 1e3) return (val / 1e3).toFixed(1) + "K";
    return String(val);
  }

  function getColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      bgCard: cs.getPropertyValue("--bg-card").trim(),
      grid: cs.getPropertyValue("--grid").trim(),
      border: cs.getPropertyValue("--border").trim(),
      textPrimary: cs.getPropertyValue("--text-primary").trim(),
      textSecondary: cs.getPropertyValue("--text-secondary").trim(),
      textMuted: cs.getPropertyValue("--text-muted").trim(),
      bull: cs.getPropertyValue("--bull").trim(),
      bullSoft: cs.getPropertyValue("--bull-soft").trim(),
      bear: cs.getPropertyValue("--bear").trim(),
      ma3: cs.getPropertyValue("--ma3").trim(),
      ma5: cs.getPropertyValue("--ma5").trim(),
      boll: cs.getPropertyValue("--boll").trim(),
      bollLine: cs.getPropertyValue("--boll-line").trim(),
      cyan: cs.getPropertyValue("--cyan").trim(),
      violet: cs.getPropertyValue("--violet").trim(),
      palette: state.theme === "dark" ? PALETTE_DARK : PALETTE_LIGHT,
    };
  }

  function getSeries() {
    const raw = activeData().kline_7d || [];
    return raw.slice(-7);
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    const btn = document.getElementById("theme-toggle");
    if (btn) btn.textContent = "THEME: " + theme.toUpperCase();
    renderSidebar();
    renderTemporalPanel();
    renderTopicRows();
    renderDispatches();
    drawKline();
    drawDonut();
  }

  function updateHud(candle) {
    if (!candle) return;
    document.getElementById("hud-date").textContent = candle.date;
    document.getElementById("hud-o").textContent = fmtTokens(candle.open);
    document.getElementById("hud-h").textContent = fmtTokens(candle.high);
    document.getElementById("hud-l").textContent = fmtTokens(candle.low);
    document.getElementById("hud-c").textContent = fmtTokens(candle.close);
    const chgEl = document.getElementById("hud-chg");
    const sign = candle.change_pct >= 0 ? "+" : "";
    chgEl.textContent = `(${sign}${Number(candle.change_pct || 0).toFixed(1)}%)`;
    chgEl.className = candle.bullish ? "chg-bull" : "chg-bear";
    document.getElementById("hud-hit").textContent = `${Number(candle.cache_hit_rate_pct || 0).toFixed(1)}%`;
  }

  function renderSidebar() {
    const D = activeData();
    const totals = D.totals || {};
    document.getElementById("sync-badge").textContent = `SYNC ${D.updated_date || "--"}`;
    document.getElementById("sessions-tag").textContent = `${(D.total_sessions || 0).toLocaleString()} SESSIONS`;
    document.getElementById("turns-tag").textContent = `${(D.total_turns || 0).toLocaleString()} TURNS`;
    document.getElementById("global-hit-badge").textContent = `${Number(totals.cache_hit_rate_pct || 0).toFixed(1)}% HIT`;
    document.getElementById("hero-exact").textContent = `${Number(totals.total_tokens || 0).toLocaleString("en-US")} tokens`;
    document.getElementById("input-window-foot").textContent = `Input Window: ${fmtTokens(totals.total_input_tokens)} total`;

    const series = getSeries();
    const winSum = series.reduce((acc, item) => acc + Number(item.close || 0), 0);
    const wt = D.working_time || {};
    const hSuffix = wt.seven_day_hours ? ` · ~${wt.seven_day_hours}h (7D)` : "";
    document.getElementById("window-flow").textContent = `7D: ${fmtTokens(winSum)}${hSuffix}`;

    const denom = Math.max(1, Number(totals.total_tokens || 1));
    const depthSpecs = [
      { name: "Cache Read", val: totals.cache_read_tokens || 0, cls: "fill-bull" },
      { name: "Fresh Input", val: totals.fresh_input_tokens || 0, cls: "fill-cyan" },
      { name: "Output Tokens", val: totals.output_tokens || 0, cls: "fill-violet" },
    ];
    const depthList = document.getElementById("depth-list");
    depthList.replaceChildren();
    depthSpecs.forEach((d) => {
      const pct = Math.max(2, (Number(d.val) / denom) * 100);
      const row = el("div", "depth-item");
      row.title = `${Number(d.val).toLocaleString("en-US")} tokens (${pct.toFixed(1)}%)`;
      const fill = el("div", `depth-fill ${d.cls}`);
      fill.style.width = `${pct.toFixed(1)}%`;
      row.appendChild(fill);
      row.appendChild(el("span", "depth-name", d.name));
      row.appendChild(el("span", "depth-val", fmtTokens(d.val)));
      depthList.appendChild(row);
    });

    const models = (D.models && D.models.length ? D.models : D.platforms) || [];
    const venueBar = document.getElementById("venue-bar");
    const venueList = document.getElementById("venue-list");
    venueBar.replaceChildren();
    venueList.replaceChildren();
    const mCols = getColors().palette;

    models.forEach((m, idx) => {
      const col = mCols[idx % mCols.length];
      const seg = el("div", "venue-seg");
      seg.style.width = `${Math.max(0.4, Number(m.share_pct || 0))}%`;
      seg.style.backgroundColor = col;
      venueBar.appendChild(seg);

      const name = m.model || m.label || "Model";
      const pct = Number(m.share_pct || 0);
      const pctLbl = pct >= 0.1 ? `${pct.toFixed(1)}%` : "<0.1%";
      const vRow = el("div", "venue-row");
      vRow.title = `${m.harness ? m.harness + " · " : ""}${Number(m.turns || 0).toLocaleString()} turns · ${Number(m.cache_hit_rate_pct || 0).toFixed(1)}% cache hit`;
      const left = el("span", "venue-left");
      const dot = el("span", "dot");
      dot.style.backgroundColor = col;
      left.appendChild(dot);
      left.appendChild(document.createTextNode(name));
      vRow.appendChild(left);
      vRow.appendChild(el("span", "venue-right", `${fmtTokens(m.total_tokens)} (${pctLbl})`));
      venueList.appendChild(vRow);
    });
  }

  function animateHeroCounter() {
    const heroEl = document.getElementById("hero-total");
    const t0 = performance.now();
    const dur = 900;
    function tick(now) {
      const D = activeData();
      const target = Number((D.totals && D.totals.total_tokens) || 0);
      const p = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      state.animProgress = ease;
      heroEl.textContent = fmtTokens(Math.round(target * ease));
      drawKline();
      drawDonut();
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function drawSmoothLine(ctx, pts, color, width = 2) {
    if (!pts.length) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      ctx.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) / 6,
        p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6,
        p2[1] - (p3[1] - p1[1]) / 6,
        p2[0],
        p2[1]
      );
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawKline() {
    const canvas = document.getElementById("kline-canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;
    const c = getColors();
    const series = getSeries();
    ctx.clearRect(0, 0, W, H);
    if (!series.length) return;

    const padL = 16;
    const padR = 66;
    const kTop = 14;
    const kBot = Math.floor(H * 0.68);
    const vTop = kBot + 24;
    const vBot = H - 24;
    const plotW = W - padL - padR;
    const kH = kBot - kTop;
    const vH = vBot - vTop;

    let maxVal = 1e6;
    series.forEach((d) => {
      maxVal = Math.max(maxVal, d.high || 0, d.ma3 || 0, d.ma5 || 0);
    });
    maxVal *= 1.12;
    const maxVol = Math.max(1, ...series.map((d) => d.volume || 0));

    const valToY = (v) => kBot - (Math.max(0, Math.min(maxVal, v)) / maxVal) * kH;
    const stepX = plotW / series.length;
    const idxToX = (i) => padL + stepX * (i + 0.5);
    const bodyW = Math.max(5, Math.min(24, stepX * 0.56));

    ctx.font = "10.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    ctx.textAlign = "right";
    for (let s = 0; s <= 4; s++) {
      const frac = s / 4;
      const gy = kBot - frac * kH;
      ctx.strokeStyle = c.grid;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(W - padR, gy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = c.textMuted;
      const lbl = s === 0 ? "0" : fmtTokens(maxVal * frac, false);
      ctx.fillText(lbl, W - 6, gy + 3.5);
    }

    ctx.strokeStyle = c.border;
    ctx.beginPath();
    ctx.moveTo(0, kBot + 10);
    ctx.lineTo(W, kBot + 10);
    ctx.stroke();

    if (state.indicators.boll && series.length > 2) {
      const upper = [];
      const lower = [];
      series.forEach((d, i) => {
        const win = series.slice(Math.max(0, i - 4), i + 1).map((x) => x.close || 0);
        const mean = win.reduce((a, b) => a + b, 0) / win.length;
        const std = Math.sqrt(win.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / win.length);
        upper.push([idxToX(i), valToY(mean + 1.35 * std)]);
        lower.push([idxToX(i), valToY(Math.max(0, mean - 1.35 * std))]);
      });
      ctx.fillStyle = c.boll;
      ctx.beginPath();
      upper.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(lower[i][0], lower[i][1]);
      ctx.closePath();
      ctx.fill();
      drawSmoothLine(ctx, upper, c.bollLine, 1);
      drawSmoothLine(ctx, lower, c.bollLine, 1);
    }

    const ma3Pts = [];
    const ma5Pts = [];
    const cachePts = [];
    const prog = state.animProgress || 1;

    series.forEach((d, i) => {
      const cx = idxToX(i);
      const bull = d.close >= d.open;
      const col = bull ? c.bull : c.bear;

      ctx.strokeStyle = c.grid;
      ctx.beginPath();
      ctx.moveTo(cx, kTop);
      ctx.lineTo(cx, vBot);
      ctx.stroke();

      const yo = valToY(d.open * prog);
      const yc = valToY(d.close * prog);
      const yh = valToY(d.high * prog);
      const yl = valToY(d.low * prog);

      if (i === state.hoverIdx) {
        ctx.fillStyle = bull ? "rgba(16,185,129,0.08)" : "rgba(244,63,94,0.08)";
        ctx.fillRect(cx - stepX / 2, kTop, stepX, vBot - kTop);
      }

      ctx.strokeStyle = col;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(cx, yh);
      ctx.lineTo(cx, yl);
      ctx.stroke();

      const bTop = Math.min(yo, yc);
      const bH = Math.max(3, Math.abs(yc - yo));
      ctx.fillStyle = bull ? c.bullSoft : col;
      ctx.fillRect(cx - bodyW / 2, bTop, bodyW, bH);
      ctx.strokeRect(cx - bodyW / 2, bTop, bodyW, bH);

      ma3Pts.push([cx, valToY((d.ma3 || 0) * prog)]);
      ma5Pts.push([cx, valToY((d.ma5 || 0) * prog)]);

      const vh = Math.max(2, ((d.volume || 0) / maxVol) * vH * prog);
      ctx.save();
      ctx.globalAlpha = i === state.hoverIdx ? 0.85 : 0.5;
      ctx.fillStyle = col;
      ctx.fillRect(cx - bodyW / 2, vBot - vh, bodyW, vh);
      ctx.restore();

      const chy = vBot - (Math.max(0, Math.min(100, d.cache_hit_rate_pct || 0)) / 100) * vH;
      cachePts.push([cx, chy]);

      ctx.fillStyle = i === series.length - 1 ? c.cyan : c.textMuted;
      ctx.textAlign = "center";
      ctx.fillText((d.date || "").slice(5), cx, H - 6);
    });

    if (state.indicators.ma5) drawSmoothLine(ctx, ma5Pts, c.ma5, 1.9);
    if (state.indicators.ma3) drawSmoothLine(ctx, ma3Pts, c.ma3, 2.0);
    if (state.indicators.cache) {
      drawSmoothLine(ctx, cachePts, c.cyan, 1.6);
      cachePts.forEach(([px, py]) => {
        ctx.fillStyle = c.cyan;
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    const last = series[series.length - 1];
    const lastY = valToY(last.close * prog);
    const lastCol = last.close >= last.open ? c.bull : c.bear;
    ctx.save();
    ctx.strokeStyle = lastCol;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, lastY);
    ctx.lineTo(W - padR + 2, lastY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = lastCol;
    const tagY = Math.max(kTop, Math.min(kBot - 18, lastY - 9));
    ctx.fillRect(W - padR + 2, tagY, padR - 4, 18);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    ctx.fillText(fmtTokens(last.close, false), W - padR / 2 + 1, tagY + 12.5);
    ctx.restore();

    if (state.hoverIdx >= 0 && state.hoverIdx < series.length) {
      const hx = idxToX(state.hoverIdx);
      const hy = Math.max(kTop, Math.min(vBot, state.mouseY));
      ctx.save();
      ctx.strokeStyle = c.textSecondary;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(hx, kTop);
      ctx.lineTo(hx, vBot);
      ctx.moveTo(padL, hy);
      ctx.lineTo(W - padR, hy);
      ctx.stroke();
      ctx.restore();
    }
  }

  function addTipRow(parent, labelText, valText, valCls) {
    const r = el("div", "tip-row");
    r.appendChild(el("span", "", labelText));
    r.appendChild(el("b", valCls || "", valText));
    parent.appendChild(r);
  }

  function setupKlineInteractions() {
    const canvas = document.getElementById("kline-canvas");
    const tip = document.getElementById("kline-tooltip");
    const wrap = document.getElementById("kline-wrap");

    canvas.addEventListener("mousemove", (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const series = getSeries();
      if (!series.length) return;

      const padL = 16;
      const padR = 66;
      const plotW = rect.width - padL - padR;
      const idx = Math.max(0, Math.min(series.length - 1, Math.floor(((x - padL) / plotW) * series.length)));

      state.hoverIdx = idx;
      state.mouseX = x;
      state.mouseY = y;
      const d = series[idx];
      updateHud(d);
      drawKline();

      const sign = d.change_pct >= 0 ? "+" : "";
      tip.replaceChildren();
      addTipRow(tip, "Date", d.date);
      addTipRow(tip, "Close (Vol)", fmtTokens(d.close));
      addTipRow(tip, "Hours", `~${Number(d.active_hours || 0).toFixed(1)}h`);
      addTipRow(tip, "Open / High", `${fmtTokens(d.open)} / ${fmtTokens(d.high)}`);
      addTipRow(tip, "Change", `${sign}${Number(d.change_pct).toFixed(1)}%`, d.bullish ? "tip-bull" : "tip-bear");
      addTipRow(tip, "Cache Read", `${fmtTokens(d.cache_read_tokens)} (${Number(d.cache_hit_rate_pct).toFixed(1)}%)`);
      addTipRow(tip, "Fresh / Out", `${fmtTokens(d.fresh_input_tokens)} / ${fmtTokens(d.output_tokens)}`);

      tip.classList.remove("hidden");
      const tipW = 195;
      const leftPos = x + 18 + tipW > wrap.clientWidth - 70 ? Math.max(12, x - tipW - 14) : x + 16;
      tip.style.left = `${leftPos}px`;
      tip.style.top = `${Math.max(10, Math.min(wrap.clientHeight - 145, y - 24))}px`;
    });

    canvas.addEventListener("mouseleave", () => {
      state.hoverIdx = -1;
      tip.classList.add("hidden");
      const series = getSeries();
      if (series.length) updateHud(series[series.length - 1]);
      drawKline();
    });
  }

  function renderTemporalPanel() {
    const wt = activeData().working_time || {};
    const streak = Number(wt.streak_days || 0);
    const h7 = Number(wt.seven_day_hours || 0);
    const avg = Number(wt.daily_avg_hours || 0);
    document.getElementById("streak-badge").textContent = `${streak}D STREAK`;

    const kpiGrid = document.getElementById("temporal-kpis");
    kpiGrid.replaceChildren();
    [
      ["7D HOURS", `~${h7}h`],
      ["DAILY AVG", `~${avg.toFixed(1)}h`],
      ["WORKING DAYS", `${streak}d`],
    ].forEach(([lbl, val]) => {
      const box = el("div", "tkpi-box");
      const top = el("div", "tkpi-top");
      top.appendChild(el("span", "sec-label", lbl));
      box.appendChild(top);
      box.appendChild(el("div", "tkpi-val", val));
      kpiGrid.appendChild(box);
    });

    const d7 =
      wt.daily_7d && wt.daily_7d.length
        ? wt.daily_7d
        : getSeries().map((s) => ({ date: s.date, hours: s.active_hours || 0 }));
    const maxH = Math.max(1, ...d7.map((x) => Number(x.hours || 0)));
    const barRow = document.getElementById("bar7-row");
    barRow.replaceChildren();
    const c = getColors();

    d7.forEach((slot, i) => {
      const h = Number(slot.hours || 0);
      const pct = Math.max(6, (h / maxH) * 100);
      const col = el("div", "bcol");
      col.title = `${slot.date} · ~${h}h`;
      const bar = el("div", "bcol-bar");
      bar.style.height = `${pct.toFixed(1)}%`;
      bar.style.backgroundColor = i === d7.length - 1 ? c.bull : c.cyan;
      bar.style.opacity = h > 0 ? "0.85" : "0.22";
      col.appendChild(bar);
      col.appendChild(el("span", "bcol-lbl", (slot.date || "").slice(5)));
      barRow.appendChild(col);
    });
  }

  function renderTopicRows() {
    const c = getColors();
    const list = document.getElementById("topic-list");
    list.replaceChildren();

    const curTopics = activeTopics();
    const badgeEl = document.getElementById("tracks-badge");
    if (badgeEl) badgeEl.textContent = `${curTopics.length} TRACKS · 100%`;

    const pulseBox = document.getElementById("portfolio-pulse");
    const meta = activePortfolioMeta();
    if (pulseBox) {
      pulseBox.replaceChildren();
      if (meta && meta.has_dynamic_highlights && meta.summary_highlight) {
        pulseBox.classList.remove("hidden");
        pulseBox.appendChild(el("span", "pulse-badge", "HIGHLIGHT"));
        pulseBox.appendChild(el("span", "pulse-text", meta.summary_highlight));
      } else {
        pulseBox.classList.add("hidden");
      }
    }

    const maxShare = Math.max(30, ...curTopics.map((x) => Number(x.share_pct || 0)));

    curTopics.forEach((t, i) => {
      const col = c.palette[i % c.palette.length];
      const row = el("div", state.activeTopic === i ? "topic-row active" : "topic-row");
      const pill = el("span", "ticker-pill", t.ticker);
      pill.style.color = col;
      row.appendChild(pill);

      const nameWrap = el("span", "topic-name", t.topic);
      if (t.active) {
        row.appendChild(el("span", "topic-live-dot"));
      }
      row.appendChild(nameWrap);

      const track = el("div", "topic-bar-track");
      const fill = el("div", "topic-bar-fill");
      fill.style.width = `${Math.min(100, (Number(t.share_pct) / maxShare) * 100).toFixed(1)}%`;
      fill.style.backgroundColor = col;
      track.appendChild(fill);
      row.appendChild(track);

      row.appendChild(el("span", "topic-pct", `${t.share_pct}%`));

      row.addEventListener("mouseenter", () => {
        state.activeTopic = i;
        renderTopicRows();
        drawDonut();
      });
      row.addEventListener("mouseleave", () => {
        state.activeTopic = -1;
        renderTopicRows();
        drawDonut();
      });
      list.appendChild(row);
    });
  }

  function renderDispatches() {
    const sec = document.getElementById("dispatches-section");
    const list = document.getElementById("dispatches-list");
    const badge = document.getElementById("dispatches-badge");
    if (!sec || !list) return;
    list.replaceChildren();
    const posts = activePosts();
    if (!Array.isArray(posts) || posts.length === 0) {
      sec.classList.add("hidden");
      return;
    }
    sec.classList.remove("hidden");
    if (badge) badge.textContent = posts.length + (posts.length === 1 ? " NOTE" : " NOTES");

    posts.forEach((p) => {
      const href = String(p.href || "");
      if (href.indexOf("./posts/") !== 0) return;
      const link = el("a", "dispatch-row");
      link.setAttribute("href", href);
      const main = el("div", "dispatch-main");
      main.appendChild(el("div", "dispatch-title", p.title || "Untitled Note"));
      if (p.summary) main.appendChild(el("div", "dispatch-sub", p.summary));
      const meta = el("span", "dispatch-meta", (p.date || "") + " · READ ↗");
      link.appendChild(main);
      link.appendChild(meta);
      list.appendChild(link);
    });
  }

  function drawDonut() {
    const canvas = document.getElementById("donut-canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;
    const cx = W / 2;
    const cy = H / 2;
    const rOut = 74;
    const rIn = 46;
    const c = getColors();
    const prog = state.animProgress || 1;

    ctx.clearRect(0, 0, W, H);
    const curTopics = activeTopics();
    const total = curTopics.reduce((a, b) => a + Number(b.share_pct || 0), 0) || 100;
    let angle = -Math.PI / 2;
    const gap = 0.045;

    state._donutArcs = [];
    curTopics.forEach((t, i) => {
      const sweep = (Number(t.share_pct) / total) * Math.PI * 2 * prog;
      const a0 = angle + gap / 2;
      const a1 = angle + Math.max(gap, sweep - gap / 2);
      const mid = (a0 + a1) / 2;
      const isAct = state.activeTopic === i;
      const push = isAct ? 7 : 0;
      const ox = cx + Math.cos(mid) * push;
      const oy = cy + Math.sin(mid) * push;

      ctx.fillStyle = c.palette[i % c.palette.length];
      ctx.beginPath();
      ctx.arc(ox, oy, isAct ? rOut + 3 : rOut, a0, a1);
      ctx.arc(ox, oy, rIn, a1, a0, true);
      ctx.closePath();
      ctx.fill();

      state._donutArcs.push({ a0, a1, idx: i });
      angle += sweep;
    });

    ctx.textAlign = "center";
    if (state.activeTopic >= 0 && curTopics[state.activeTopic]) {
      const sel = curTopics[state.activeTopic];
      ctx.fillStyle = c.palette[state.activeTopic % c.palette.length];
      ctx.font = "700 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillText(sel.ticker, cx, cy - 4);
      ctx.fillStyle = c.textPrimary;
      ctx.font = "700 20px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillText(`${sel.share_pct}%`, cx, cy + 18);
    } else {
      ctx.fillStyle = c.textPrimary;
      ctx.font = "700 21px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillText("100%", cx, cy + 3);
      ctx.fillStyle = c.textSecondary;
      ctx.font = "600 9.5px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
      ctx.fillText("WEIGHT", cx, cy + 18);
    }
  }

  function setupDonutInteractions() {
    const canvas = document.getElementById("donut-canvas");
    canvas.addEventListener("mousemove", (e) => {
      const rect = canvas.getBoundingClientRect();
      const dx = e.clientX - rect.left - rect.width / 2;
      const dy = e.clientY - rect.top - rect.height / 2;
      const dist = Math.hypot(dx, dy);
      if (dist < 42 || dist > 84) {
        if (state.activeTopic !== -1) {
          state.activeTopic = -1;
          renderTopicRows();
          drawDonut();
        }
        return;
      }
      let ang = Math.atan2(dy, dx);
      if (ang < -Math.PI / 2) ang += Math.PI * 2;
      const hit = (state._donutArcs || []).find((arc) => ang >= arc.a0 && ang <= arc.a1);
      const nextIdx = hit ? hit.idx : -1;
      if (nextIdx !== state.activeTopic) {
        state.activeTopic = nextIdx;
        renderTopicRows();
        drawDonut();
      }
    });
    canvas.addEventListener("mouseleave", () => {
      state.activeTopic = -1;
      renderTopicRows();
      drawDonut();
    });
  }

  function init() {
    applyTheme(state.theme);
    const series = getSeries();
    if (series.length) updateHud(series[series.length - 1]);

    document.querySelectorAll(".ind-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-ind");
        state.indicators[key] = !state.indicators[key];
        btn.classList.toggle("active", state.indicators[key]);
        drawKline();
      });
    });

    document.getElementById("theme-toggle").addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    const toggleCompact = () => {
      state.compact = !state.compact;
      document.getElementById("unit-toggle").textContent = state.compact ? "FMT: COMPACT" : "FMT: EXACT";
      document.getElementById("hero-total").textContent = fmtTokens((activeData().totals || {}).total_tokens || 0);
      renderSidebar();
      renderTemporalPanel();
      const s = getSeries();
      if (s.length) updateHud(s[state.hoverIdx >= 0 ? state.hoverIdx : s.length - 1]);
      drawKline();
    };
    document.getElementById("unit-toggle").addEventListener("click", toggleCompact);
    document.getElementById("hero-total").addEventListener("click", toggleCompact);

    if (SHIELD && SHIELD.onChange) {
      SHIELD.onChange(() => {
        document.getElementById("hero-total").textContent = fmtTokens((activeData().totals || {}).total_tokens || 0);
        applyTheme(state.theme);
        const s = getSeries();
        if (s.length) updateHud(s[s.length - 1]);
      });
    }

    setupKlineInteractions();
    setupDonutInteractions();
    window.addEventListener("resize", () => {
      drawKline();
      drawDonut();
    });
    animateHeroCounter();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
