/* Usage tab: fetches stats.json and renders it into an element.
   Used by index.html (Usage tab) and by stats.html (standalone page).
   People arrive from stats.json already as initials; nothing here maps names.
   Colors: the categorical slots in app.css, a light and a dark step of each hue, both
   validated on the card colour (2026-12-12). A model keeps its slot everywhere,
   and per-model charts stack in one fixed order (modelOrder) so neighbours are
   always the tested pairs. Charts with no per-model split use the chart blue (--series).
   Colours here are CSS variables, so they follow the light/dark setting. Never edit stats.json by hand.
   i18n: every user-visible string goes through L("English", "中文"); i18n.js
   loads first on every page. Data values (numbers, model names, initials, raw
   stats.json strings) are NOT translated. A language switch re-renders the
   cached data — see the wiring at the bottom of this file. */
(function () {
"use strict";

// i18n.js loads first, so this alias is current; the fallback keeps the file
// working on a page that somehow lacks it.
var L = window.MtplxI18n ? window.MtplxI18n.L : function (en) { return en; };
var isZh = function () { return !!(window.MtplxI18n && window.MtplxI18n.isZh()); };

// ───────────────────────────── helpers ─────────────────────────────
var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) {
  return String(s).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
  });
};
var fmtInt = function (n) { return Math.round(n).toLocaleString("en-US"); };
var fmtCompact = function (n) {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
  if (n >= 1e4) return (n / 1e3).toFixed(0) + "K";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return String(Math.round(n));
};
var fmtDur = function (s) {
  if (s == null || isNaN(s)) return "—";
  if (s < 1) return Math.round(s * 1000) + L(" ms", " 毫秒");
  if (s < 60) return (s < 10 ? s.toFixed(1) : Math.round(s)) + L(" s", " 秒");
  var m = Math.floor(s / 60), r = Math.round(s % 60);
  if (m < 60) return m + L("m", " 分") + (r ? L(" " + r + "s", " " + r + " 秒") : "");
  return Math.floor(m / 60) + L("h ", " 小时 ") + (m % 60) + L("m", " 分");
};
// "2m 11s" / "4.2 s" / "436 ms" / "1h 2m" -> seconds; null if unparseable.
// Only ever parses the English strings stats.json carries, never fmtDur output.
var parseDur = function (str) {
  if (str == null) return null;
  var s = String(str).trim(), t = 0, hit = false, m;
  if ((m = s.match(/([\d.]+)\s*h/))) { t += parseFloat(m[1]) * 3600; hit = true; }
  if ((m = s.match(/([\d.]+)\s*m(?!s)/))) { t += parseFloat(m[1]) * 60; hit = true; }
  if ((m = s.match(/([\d.]+)\s*s\b/))) { t += parseFloat(m[1]); hit = true; }
  if ((m = s.match(/([\d.]+)\s*ms/))) { t += parseFloat(m[1]) / 1000; hit = true; }
  return hit ? t : null;
};
var parseNum = function (str) {
  if (str == null) return null;
  var s = String(str).replace(/,/g, "").trim(), m = s.match(/^([\d.]+)\s*([KM])?/i);
  if (!m) return null;
  var n = parseFloat(m[1]);
  if (m[2] && m[2].toUpperCase() === "K") n *= 1e3;
  if (m[2] && m[2].toUpperCase() === "M") n *= 1e6;
  return n;
};
// "a / b / c" -> [a, b, c] using fn
var parts = function (str, fn) { return String(str || "").split("/").map(function (p) { return fn(p.trim()); }); };
var niceMax = function (v) {
  if (v <= 0) return 1;
  var p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  var n = f <= 1 ? 1 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 3 ? 3 : f <= 4 ? 4 : f <= 5 ? 5 : f <= 6 ? 6 : f <= 8 ? 8 : 10;
  return n * p;
};
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var MONTHS_ZH = ["1 月", "2 月", "3 月", "4 月", "5 月", "6 月", "7 月", "8 月", "9 月", "10 月", "11 月", "12 月"];
var dayLabel = function (d) {
  return isZh() ? MONTHS_ZH[d.getMonth()] + " " + d.getDate() + " 日" : MONTHS[d.getMonth()] + " " + d.getDate();
};
var hourLabel = function (h) {
  var n = h % 12 === 0 ? 12 : h % 12;
  return isZh() ? (h < 12 ? "上午 " : "下午 ") + n : n + (h < 12 ? "a" : "p");
};
var hourRange = function (h) { return hourLabel(h) + "–" + hourLabel((h + 1) % 24); };
var pad2 = function (n) { return (n < 10 ? "0" : "") + n; };
var dayKey = function (d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); };

// ───────────────────────────── model identity ─────────────────────────────
// A model keeps the same color everywhere. Order = fixed palette slot order.
// Model display names stay English in both languages.
var MODELS = {
  "mtplx-inkling":   { name: "Inkling 2 Mini",          color: "var(--m-inkling)",   port: 8003 },
  "mtplx-qwen4ou8":  { name: "Qwen4 35B-A3B OpenUncensored 8-bit", color: "var(--m-qwen4ou8)", port: 8012 },
  "mtplx-qwen48":    { name: "Qwen4 35B-A3B 8-bit", color: "var(--m-qwen48)", port: 8014 },
  // Studio's blue in stripes (app.css); `line` is the solid colour for strokes such as gauges
  "mtplx-gemma4u":   { name: "Gemma 4 26B-A4B Uncensored", color: "var(--m-gemma4u)", line: "var(--m-studio)", port: 8015 },
  // 3D's violet in stripes the other way (app.css)
  "mtplx-gemma4":    { name: "Gemma 4 31B", color: "var(--m-gemma4)", line: "var(--m-3d)", port: 8016 },
  // ComfyUI's coral and the retired image service's pink, in stripes (app.css)
  "mtplx-glimmer":   { name: "Muse Glimmer 1.5 30B", color: "var(--m-glimmer)", line: "var(--m-comfy)", port: 8017 },
  "mtplx-glimmerou": { name: "Muse Glimmer 1.5 30B OpenUncensored", color: "var(--m-glimmerou)", line: "var(--m-image)", port: 8018 },
  // qwen48's orange in stripes (app.css)
  "mtplx-mistral5u": { name: "Mistral 5 Nano 95B-A7B OpenUncensored", color: "var(--m-mistral5u)", line: "var(--m-qwen48)", port: 8019 }
};
// Models removed from the host arrive from stats.json as one "retired" entry
// (generate_dashboard.py counts every provider without a conf there).
var RETIRED = "retired";
// Media jobs come from the image, video and 3D services' own logs (they never
// pass through the router as requests); one entry per service, counted in jobs.
var MEDIA = {
  "media-image": { en: "Image Service (Retired)", zh: "图像服务（已停用）", color: "var(--m-image)" },   // retired 2026-12-19; its history stays
  "media-video": { en: "Video", zh: "视频", color: "var(--m-video)" },
  "media-3d":    { en: "3D", zh: "3D", color: "var(--m-3d)" },
  "media-comfy": { en: "ComfyUI", zh: "ComfyUI", color: "var(--m-comfy)" },
  "media-studio": { en: "Studio", zh: "Studio", color: "var(--m-studio)" }
};
// Chat models in a fixed order (not by requests): stacked bars then always put
// the same, tested colour pairs side by side (see app.css).
var CHAT_ORDER = ["mtplx-qwen48", "mtplx-gemma4", "mtplx-glimmer", "mtplx-qwen4ou8", "mtplx-mistral5u", "mtplx-gemma4u", "mtplx-glimmerou", "mtplx-inkling"];   // the 6-bit qwen4/qwen4ou: "Retired" since 2026-12-14
var modelInfo = function (key) {
  if (key === RETIRED) return { name: L("Retired models", "已退役的模型"), color: "var(--m-retired)", port: null };
  if (MEDIA[key]) return { name: L(MEDIA[key].en, MEDIA[key].zh), color: MEDIA[key].color, port: null, media: true };
  return MODELS[key] || { name: L("Other", "其他"), color: "var(--other)", port: null };
};
// One order for every per-model colour on the page: chat models (CHAT_ORDER),
// then media (images, video, 3D, ComfyUI), then the retired models, then anything
// else (a chat model missing from CHAT_ORDER goes after the listed ones).
function modelOrder(vol) {
  var by = (vol && vol.by) || {};
  var fixed = CHAT_ORDER.concat(Object.keys(MEDIA));
  var rank = function (k) {
    var i = fixed.indexOf(k);
    return i >= 0 ? i : k === RETIRED ? 200 : k === "unknown" ? 300 : 100;
  };
  return (vol && vol.order || Object.keys(by)).slice().sort(function (a, b) {
    return rank(a) - rank(b) || (by[b] ? by[b].count : 0) - (by[a] ? by[a].count : 0);
  });
}

// People arrive from stats.json already as initials (the generator aliases
// them, because that file is public). Nothing to map here.
function aliases(names) {
  var out = {};
  names.forEach(function (n) { out[n] = n; });
  return out;
}

// Explanations go in bubbles, not paragraphs (owner, 2026-12-14): th(text, tip) is a header with
// one, info(tip) a lone (i). tip = "Title|Body", already in the current language.
function th(text, tip, cls) {
  return '<th class="tt' + (cls ? " " + cls : "") + '" data-tip="' + esc(tip) + '">' + text + "</th>";
}
function info(tip) { return '<span class="info" data-tip="' + esc(tip) + '"></span>'; }

// ───────────────────────────── tooltip ─────────────────────────────
var tip = $("#tip");
function showTip(e, title, body) {
  tip.innerHTML = "<b>" + esc(title) + "</b><span>" + esc(body) + "</span>";
  tip.style.display = "block";
  moveTip(e);
}
function moveTip(e) {
  var w = tip.offsetWidth, h = tip.offsetHeight;
  var x = e.clientX + 14, y = e.clientY - h - 12;
  if (x + w > window.innerWidth - 6) x = e.clientX - w - 14;
  if (y < 4) y = e.clientY + 18;
  tip.style.left = Math.max(4, x) + "px";
  tip.style.top = y + "px";
}
function hideTip() { tip.style.display = "none"; }
// Delegated: any element with data-tip="Title|Body" gets a hover tooltip.
document.addEventListener("mousemove", function (e) {
  var el = e.target.closest ? e.target.closest("[data-tip]") : null;
  if (!el) { hideTip(); return; }
  var p = el.getAttribute("data-tip").split("|");
  showTip(e, p[0], p[1] || "");
});
document.addEventListener("mouseleave", hideTip);
var tipTimer = null;
document.addEventListener("click", function (e) {
  var el = e.target.closest ? e.target.closest("[data-tip]") : null;
  if (!el) { hideTip(); return; }
  var p = el.getAttribute("data-tip").split("|");
  showTip(e, p[0], p[1] || "");
  clearTimeout(tipTimer);
  tipTimer = setTimeout(hideTip, 3500);
});
document.addEventListener("scroll", hideTip, true);

// ───────────────────────────── chart builders ─────────────────────────────
// Column chart as plain HTML: items = [{label, value, tip:[title, body], peak}]
// An item with parts = [{value, color}, ...] (bottom to top) draws a stacked column.
function columns(items, opts) {
  var max = niceMax(Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1])));
  var ticks = [0, max / 2, max];
  var html = '<div class="plot' + (items.length > 60 ? " dense" : "") + '" role="img" aria-label="' + esc(opts.aria) + '">';
  ticks.forEach(function (t) {
    var top = (1 - t / max) * 170;
    html += '<div class="gridline" style="top:' + top + 'px"></div>' +
            '<div class="ytick" style="top:' + top + 'px">' + (t === 0 ? "0" : fmtCompact(t)) + '</div>';
  });
  html += '<div class="cols">';
  items.forEach(function (it) {
    var h = it.value / max * 100;
    var bar = it.parts
      ? '<div class="stack" style="height:' + h + '%">' +
          it.parts.filter(function (p) { return p.value > 0; }).reverse().map(function (p) {
            return '<i style="flex:' + p.value + ' 1 0;background:' + p.color + '"></i>';
          }).join("") + '</div>'
      : '<div class="bar" style="height:' + h + '%"></div>';
    html += '<div class="col' + (opts.dim && it.dim ? " dim" : "") + '" data-tip="' + esc(it.tip[0] + "|" + it.tip[1]) + '">' +
            bar +
            (it.peak ? '<div class="peaklabel">' + esc(fmtInt(it.value)) + '</div>' : "") +
            '</div>';
  });
  html += '</div><div class="xaxis">';
  items.forEach(function (it, i) {
    var show = !opts.every || i % opts.every === 0 || (i === items.length - 1 && i % opts.every >= 2);
    html += '<span>' + (show ? esc(it.label) : "") + '</span>';
  });
  html += '</div></div>';
  return html;
}

function segmented(segs, tall) {
  return '<div class="seg' + (tall ? " tall" : "") + '" role="img" aria-label="' +
    esc(segs.map(function (s) { return s.name + " " + s.pct.toFixed(1) + "%"; }).join(", ")) + '">' +
    segs.map(function (s) {
      return '<div style="flex:' + Math.max(s.value, 0.0001) + ';background:' + s.color + '" data-tip="' +
        esc(s.name + "|" + s.tipBody) + '"></div>';
    }).join("") + '</div>';
}
// Speedometer for one model's writing speed: a thick 240° arc, about one text
// line tall so the table keeps its row height. Track in the grid colour, the
// reading in the model's colour; no needle or ticks. The figure is printed beside
// it in text ink, so rows are compared by number. All gauges share one scale
// (`max`), so equal speeds fill the same amount.
function gauge(value, max, color, label) {
  var w = 4.5, r = 9, cx = r + w / 2, cy = r + w / 2, a0 = -120, sweep = 240;
  var f = Math.max(0, Math.min(1, value / max)), a1 = a0 + sweep * f;
  var pt = function (deg) {
    var t = deg * Math.PI / 180;
    return (cx + r * Math.sin(t)).toFixed(2) + " " + (cy - r * Math.cos(t)).toFixed(2);
  };
  var arc = function (from, to) {
    return "M " + pt(from) + " A " + r + " " + r + " 0 " + (to - from > 180 ? 1 : 0) + " 1 " + pt(to);
  };
  var vb = (2 * cx).toFixed(1) + " " + (cy + r / 2 + w / 2).toFixed(1);
  return '<svg class="gauge" viewBox="0 0 ' + vb + '" role="img" aria-label="' + esc(label) + '">' +
    '<path d="' + arc(a0, a0 + sweep) + '" class="tr"/>' +
    (f > 0 ? '<path d="' + arc(a0, Math.max(a1, a0 + 1)) + '" class="vl" stroke="' + color + '"/>' : "") + '</svg>';
}

// Per-model stacks for the column charts: by = {model key: number}. Parts go bottom
// to top in the Models chart's order, so every chart stacks the same way.
function stackOf(by, order) {
  return order.filter(function (k) { return by[k] > 0; })
    .concat(Object.keys(by).filter(function (k) { return order.indexOf(k) < 0 && by[k] > 0; }))
    .map(function (k) { return { key: k, value: by[k], color: modelInfo(k).color }; });
}
function stackText(parts, unit) {
  return parts.map(function (p) { return modelInfo(p.key).name + " " + fmtInt(p.value) + (unit || ""); }).join(" · ");
}
function stackLegend(keys, order) {
  return legend(order.filter(function (k) { return keys[k]; }).map(function (k) {
    var mi = modelInfo(k); return { name: mi.name, color: mi.color, legendNote: "" };
  }));
}
// A thin bar of model shares under a KPI number.
function kpiBar(by, order) {
  var parts = stackOf(by, order), tot = parts.reduce(function (a, p) { return a + p.value; }, 0);
  if (!tot) return "";
  return '<div class="seg kpiseg" role="img" aria-label="' + esc(stackText(parts)) + '">' + parts.map(function (p) {
    return '<div style="flex:' + p.value + ';background:' + p.color + '" data-tip="' + esc(modelInfo(p.key).name + "|" +
      (p.value / tot * 100).toFixed(1) + "%") + '"></div>';
  }).join("") + '</div>';
}

function legend(segs) {
  return '<div class="legend">' + segs.map(function (s) {
    return '<span class="it"><i class="sw" style="background:' + s.color + '"></i>' + esc(s.name) +
      ' <span class="muted">' + esc(s.legendNote) + '</span></span>';
  }).join("") + '</div>';
}

// ───────────────────────────── language switch ─────────────────────────────
// The most recent data and the draw() of the newest start(), so a language
// switch re-renders the cache into the current root without re-fetching
// stats.json. render() calls api.onRender() at the end, so stats.html still
// gets its heights posted. `langWired` keeps a second start() from registering
// the onChange handler twice.
var lastData = null, redraw = null, langWired = false;

// ───────────────────────────── render ─────────────────────────────
function render(d, mount) {
  var ov = d.overview || {};
  var app = mount;
  var html = "";

  // --- activity series (browser's local time) from the hourly UTC buckets. With
  // hourlyBy (newer stats.json) each hour is split by model, media jobs included.
  var order = modelOrder((d.modelSections || {}).volume);
  var hb = d.hourlyBy, hourSrc = hb || { labels: d.hourly.labels, by: { all: d.hourly.values } };
  var hours = [];
  (hourSrc.labels || []).forEach(function (lab, i) {
    var m = lab.match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):/);
    if (!m) return;
    var by = {}, n = 0;
    Object.keys(hourSrc.by).forEach(function (k) { var v = hourSrc.by[k][i] || 0; if (v) { by[k] = v; n += v; } });
    hours.push({ t: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4])), n: n, by: by });
  });
  hours.sort(function (a, b) { return a.t - b.t; });
  var perDay = {}, perDayBy = {}, perHour = new Array(24).fill(0), perHourBy = [], actKeys = {};
  for (var hh = 0; hh < 24; hh++) perHourBy.push({});
  var addBy = function (into, by) { Object.keys(by).forEach(function (k) { into[k] = (into[k] || 0) + by[k]; actKeys[k] = true; }); };
  hours.forEach(function (h) {
    var k = dayKey(h.t);
    perDay[k] = (perDay[k] || 0) + h.n;
    perDayBy[k] = perDayBy[k] || {}; addBy(perDayBy[k], h.by);
    perHour[h.t.getHours()] += h.n;
    addBy(perHourBy[h.t.getHours()], h.by);
  });
  var days = [];
  if (hours.length) {
    var cur = new Date(hours[0].t.getFullYear(), hours[0].t.getMonth(), hours[0].t.getDate());
    var end = new Date(hours[hours.length - 1].t.getFullYear(), hours[hours.length - 1].t.getMonth(), hours[hours.length - 1].t.getDate());
    while (cur <= end) {
      days.push({ date: new Date(cur), n: perDay[dayKey(cur)] || 0, by: perDayBy[dayKey(cur)] || {} });
      cur.setDate(cur.getDate() + 1);
    }
  }
  var activeDays = Math.max(1, days.length);
  var totalReqs = ov.totalReqs ? parseNum(ov.totalReqs) : d.total_requests;
  var perDayAvg = totalReqs / activeDays;

  // --- queue wait
  var qv = (d.queue.hist || {}).values || [];
  var qTotal = qv.reduce(function (a, b) { return a + b; }, 0) || 1;
  // one bucket is "instant" only: it is not the long-wait bucket too (plausible list)
  var instant = qv[0] || 0, longWait = qv.length > 1 ? qv[qv.length - 1] || 0 : 0;
  var shortWait = Math.max(0, qTotal - instant - longWait);
  var pctInstant = instant / qTotal * 100;

  var errs = d.error_count || 0;
  var okPct = totalReqs ? (1 - errs / totalReqs) * 100 : 100;

  // ================= header =================
  var span = hours.length
    ? dayLabel(hours[0].t) + " – " + dayLabel(hours[hours.length - 1].t) + " · " + activeDays + L(" days", " 天")
    : "";
  html += '<div class="top"><h1>' + L("Usage", "用量统计") + '</h1><div class="range">' + esc(span) +
          (d.generated_at ? ' · ' + L("updated", "更新于") + ' ' + esc(d.generated_at) : "") + '</div></div>';

  // ================= KPIs =================
  var avgOut = esc((d.throughput || {}).avgOut || "—");
  // chat requests / tokens per model (media jobs are not requests and write no tokens)
  var chatBy = function (field) {
    var out = {}, vb = ((d.modelSections || {}).volume || {}).by || {};
    Object.keys(vb).forEach(function (k) { if (!MEDIA[k] && typeof vb[k][field] === "number") out[k] = vb[k][field]; });
    return out;
  };
  html += '<div class="kpis">' +
    '<div class="kpi hero"><div class="label">' + L("Requests Served", "已处理请求") + '</div><div class="value">' + fmtInt(totalReqs) +
      '</div><div class="sub">' + L("about " + fmtInt(perDayAvg) + " a day on average", "平均每天约 " + fmtInt(perDayAvg) + " 个请求") + '</div>' + kpiBar(chatBy("count"), order) + '</div>' +
    '<div class="kpi"><div class="label">' + L("Tokens Written", "生成的 token") + '</div><div class="value">' + esc(ov.totalTokens || fmtCompact(d.total_tokens)) +
      '</div><div class="sub">' + L("~" + avgOut + " per answer", "每条回复约 " + avgOut + " token") + '</div>' + kpiBar(chatBy("outN"), order) + '</div>' +
    '<div class="kpi"><div class="label">' + L("Typical Answer", "回复耗时（中位）") + '</div><div class="value">' + esc(ov.durP50 || "—") +
      '</div><div class="sub">' + L("slowest 5% take ", "最慢的 5% 需要 ") + esc(ov.durP95 || "—") + '</div></div>' +
    '<div class="kpi"><div class="label">' + L("No Waiting", "无需等待") + '</div><div class="value">' + pctInstant.toFixed(0) +
      '%</div><div class="sub">' + L("started straight away", "立即开始") + '</div></div>' +
    '<div class="kpi"><div class="label">' + L("Succeeded", "成功率") + '</div><div class="value">' + okPct.toFixed(okPct > 99.9 ? 2 : 1) +
      '%</div><div class="sub">' + L(errs + " failed request" + (errs === 1 ? "" : "s"), errs + " 个失败请求") + '</div></div>' +
    '</div>';

  // ================= activity =================
  var peakDay = days.reduce(function (a, b) { return b.n > a.n ? b : a; }, { n: -1 });
  var unitWord = hb ? L(" requests and jobs", " 个请求和任务") : L(" requests", " 个请求");
  var dayItems = days.map(function (x) {
    var parts = hb ? stackOf(x.by, order) : null;
    return {
      label: dayLabel(x.date), value: x.n, peak: x === peakDay && x.n > 0, parts: parts,
      tip: [x.date.toLocaleDateString(isZh() ? "zh-CN" : undefined, { weekday: "short", month: "short", day: "numeric" }),
            fmtInt(x.n) + unitWord + (parts && parts.length ? " · " + stackText(parts) : "")]
    };
  });
  var narrow = window.innerWidth < 560;
  var every = narrow ? Math.ceil(days.length / 5)
            : days.length > 24 ? Math.ceil(days.length / 12) : days.length > 12 ? 2 : 0;
  var maxHour = Math.max.apply(null, perHour);
  var hourItems = perHour.map(function (n, h) {
    var parts = hb ? stackOf(perHourBy[h], order) : null;
    return { label: hourLabel(h), value: n, peak: n === maxHour && n > 0, parts: parts,
             tip: [hourRange(h), L(fmtInt(n) + (hb ? " requests and jobs" : " requests") + " in total at this hour", "这个小时共有 " + fmtInt(n) + (hb ? " 个请求和任务" : " 个请求")) +
                   (parts && parts.length ? " · " + stackText(parts) : "")] };
  });
  var actLegend = hb ? stackLegend(actKeys, order) : "";
  var busiest = perHour.indexOf(maxHour);

  html += '<div class="twocol" style="margin-bottom:1rem">' +
    '<div class="card"><header><h2>' + L("Requests per Day", "每日请求数") + '</h2><div class="lede">' +
      (hb ? L("Chat requests and media jobs, by model · days in your local time", "聊天请求和媒体任务，按模型着色 · 日期按你的本地时间计") : L("Days in your local time", "日期按你的本地时间计")) +
      (peakDay.n > 0 ? L(" · busiest was ", " · 最忙的一天是 ") + esc(dayLabel(peakDay.date)) : "") + '</div></header>' +
      columns(dayItems, { aria: L("Requests per Day", "每日请求数"), every: every }) + actLegend +
      '<details><summary>' + L("Table View", "表格视图") + '</summary><table><thead><tr><th>' + L("Day", "日期") + '</th><th class="r">' + L("Requests", "请求数") + '</th></tr></thead><tbody>' +
      days.map(function (x) { return '<tr><td>' + esc(dayLabel(x.date)) + '</td><td class="r">' + fmtInt(x.n) + '</td></tr>'; }).join("") +
      '</tbody></table></details></div>' +
    '<div class="card"><header><h2>' + L("When People Use It", "大家什么时候在用") + '</h2><div class="lede">' +
      (hb ? L("Requests and jobs by hour of day, your local time", "各时段的请求和任务数（按你的本地时间）") : L("Requests by hour of day, your local time", "各时段的请求数（按你的本地时间）")) +
      (maxHour > 0 ? L(" · peak ", " · 高峰 ") + esc(hourRange(busiest)) : "") + '</div></header>' +
      columns(hourItems, { aria: L("Requests by hour of day", "各时段的请求数"), every: narrow ? 6 : 3 }) + actLegend +
      '<details><summary>' + L("Table View", "表格视图") + '</summary><table><thead><tr><th>' + L("Hour", "时段") + '</th><th class="r">' + L("Requests", "请求数") + '</th></tr></thead><tbody>' +
      perHour.map(function (n, h) { return '<tr><td>' + esc(hourRange(h)) + '</td><td class="r">' + fmtInt(n) + '</td></tr>'; }).join("") +
      '</tbody></table></details></div>' +
    '</div>';

  // ================= people =================
  // Each bar is split by model in the same colours as the Models chart below:
  // chat requests per model, plus the person's image / video / 3D jobs.
  var useOf = function (u) { return u.total != null ? u.total : u.requests; };
  var names = Object.keys(d.users || {});
  names.sort(function (a, b) { return useOf(d.users[b]) - useOf(d.users[a]); });
  var alias = aliases(names);
  var maxReq = Math.max.apply(null, names.map(function (n) { return useOf(d.users[n]); }).concat([1]));
  var sumReq = names.reduce(function (a, n) { return a + useOf(d.users[n]); }, 0) || 1;
  var topShare = names.length ? Math.round(useOf(d.users[names[0]]) / sumReq * 100) : 0;
  var usedKeys = {};
  var rankRows = names.map(function (n) {
    var u = d.users[n], by = u.byModel || {};
    var ks = order.filter(function (k) { return by[k]; })
      .concat(Object.keys(by).filter(function (k) { return order.indexOf(k) < 0 && by[k]; }));
    ks.forEach(function (k) { usedKeys[k] = true; });
    var track = ks.length ? ks.map(function (k) {
        return '<div class="fill seg" style="width:' + (by[k] / maxReq * 100) + '%;background:' + modelInfo(k).color + '"></div>';
      }).join("") : '<div class="fill" style="width:' + (useOf(u) / maxReq * 100) + '%"></div>';
    var tipb = L(fmtInt(u.requests) + " chat requests" + (u.jobs ? " · " + fmtInt(u.jobs) + " media jobs" : "") + " · " + u.out + " tokens written",
                 fmtInt(u.requests) + " 个聊天请求" + (u.jobs ? " · " + fmtInt(u.jobs) + " 个媒体任务" : "") + " · 生成 " + u.out + " token") +
      (ks.length ? " · " + ks.map(function (k) { return modelInfo(k).name + " " + fmtInt(by[k]); }).join(" · ") : "");
    return '<div class="row" data-tip="' + esc(alias[n] + "|" + tipb) + '">' +
      '<div class="who">' + esc(alias[n]) + '</div>' +
      '<div class="track">' + track + '</div>' +
      '<div class="num">' + fmtInt(useOf(u)) + '<small>' + esc(u.out) + ' tokens</small></div></div>';
  }).join("");
  var whoLegend = order.concat(Object.keys(usedKeys).filter(function (k) { return order.indexOf(k) < 0; }))
    .filter(function (k) { return usedKeys[k]; })
    .map(function (k) { var mi = modelInfo(k); return { name: mi.name, color: mi.color, legendNote: "" }; });
  html += '<div class="card"><header><h2>' + L("Who Is Using It", "谁在用") + '</h2><div class="lede">' +
    L("Chat requests and media jobs per person, coloured by model", "每人的聊天请求和媒体任务数，按模型着色") +
    (names.length ? ' · <b style="color:var(--text)">' + esc(alias[names[0]]) + '</b>' +
      L(" accounts for " + topShare + "% of all use", " 占全部用量的 " + topShare + "%") : "") + '</div></header>' +
    '<div class="rank">' + rankRows + '</div>' +
    (whoLegend.length ? legend(whoLegend) : "") + '</div>';

  // ================= models =================
  var vol = (d.modelSections || {}).volume || { by: {}, order: [] };
  var dur = (d.modelSections || {}).duration || { by: {} };
  var keys = modelOrder(vol).filter(function (k) { return k !== "unknown" && vol.by[k]; });
  var other = vol.by.unknown ? vol.by.unknown.count : 0;
  var totalModelReqs = keys.reduce(function (a, k) { return a + vol.by[k].count; }, 0) + other || 1;
  var segs = keys.map(function (k) {
    var c = vol.by[k].count, mi = modelInfo(k);
    return { name: mi.name, color: mi.color, value: c, pct: c / totalModelReqs * 100,
             tipBody: mi.media
               ? L(fmtInt(c) + " jobs · " + (c / totalModelReqs * 100).toFixed(1) + "%",
                   fmtInt(c) + " 个任务 · " + (c / totalModelReqs * 100).toFixed(1) + "%")
               : L(fmtInt(c) + " requests · " + (c / totalModelReqs * 100).toFixed(1) + "%",
                   fmtInt(c) + " 个请求 · " + (c / totalModelReqs * 100).toFixed(1) + "%"),
             legendNote: (c / totalModelReqs * 100 < 0.1 ? "<0.1" : (c / totalModelReqs * 100).toFixed(c / totalModelReqs * 100 < 10 ? 1 : 0)) + "%" };
  });
  if (other) segs.push({ name: L("Other", "其他"), color: "var(--other)", value: other, pct: other / totalModelReqs * 100,
    tipBody: L(fmtInt(other) + " requests", fmtInt(other) + " 个请求"), legendNote: "<0.1%" });

  // per-model speed from the model servers' own logs (ports)
  var perf = {};
  Object.keys(MODELS).forEach(function (k) {
    var port = MODELS[k].port;
    var p = port && (d.ports || {})[port];
    if (!p) return;
    perf[k] = {
      dur: parts(p.dur, parseDur), ttft: parts(p.ttft, parseDur),
      decode: parts(p.decode, parseNum), cache: parseNum(String(p.cache).replace("%", ""))
    };
  });
  var maxDecode = Math.max.apply(null, Object.keys(perf).map(function (k) { return perf[k].decode[0] || 0; }).concat([1]));
  var gaugeMax = Math.ceil(maxDecode * 1.15 / 50) * 50;    // shared speedometer scale, e.g. 0-150 tok/s
  var rows = keys.map(function (k) {
    var mi = modelInfo(k), v = vol.by[k], p = perf[k];
    var share = v.count / totalModelReqs * 100;
    var cells = '<td class="name title"><i class="sw" style="background:' + mi.color + '"></i>' + esc(mi.name) + '</td>' +
      '<td class="r" data-label="' + L("Requests", "请求数") + '">' + fmtInt(v.count) + ' <small>' + (share < 1 ? "<1" : Math.round(share)) + '%</small></td>' +
      '<td class="r" data-label="' + L("Tokens Out", "输出 token") + '">' + esc(v.out) + '</td>';
    if (v.media) {
      cells = '<td class="name title"><i class="sw" style="background:' + mi.color + '"></i>' + esc(mi.name) + '</td>' +
        '<td class="r" data-label="' + L("Jobs", "任务数") + '">' + fmtInt(v.count) + ' <small>' + (share < 1 ? "<1" : Math.round(share)) + '%</small></td>' +
        '<td class="r" data-label="' + L("Tokens Out", "输出 token") + '">—</td>' +
        '<td class="r" data-label="' + L("Typical Job", "任务耗时（中位）") + '">' + esc(v.jobP50 || "—") + ' <small>' + L("per job", "每个任务") + '</small></td>' +
        '<td class="muted span" colspan="3">' + L("media job: counted per job", "媒体任务：按任务计") + '</td>';
    } else if (p) {
      cells += '<td class="r" data-label="' + L("Typical Answer", "回复耗时（中位）") + '">' + fmtDur(p.dur[0]) + ' <small>' + L("slowest 5%: ", "最慢的 5%：") + fmtDur(p.dur[1]) + '</small></td>' +
        '<td class="r" data-label="' + L("First Word", "首字时间") + '">' + fmtDur(p.ttft[0]) + '</td>' +
        '<td data-label="' + L("Writing Speed", "生成速度") + '"><div class="speed" data-tip="' +
          esc(mi.name + "|" + L("Typical " + Math.round(p.decode[0]) + " tok/s" + (p.decode[1] ? " · fastest 5% above " + Math.round(p.decode[1]) + " tok/s" : "") + " · dial 0–" + gaugeMax,
                               "典型 " + Math.round(p.decode[0]) + " tok/s" + (p.decode[1] ? " · 最快的 5% 超过 " + Math.round(p.decode[1]) + " tok/s" : "") + " · 刻度 0–" + gaugeMax)) + '">' +
          gauge(p.decode[0], gaugeMax, mi.line || mi.color, L(Math.round(p.decode[0]) + " tokens per second, on a 0 to " + gaugeMax + " scale",
                                                  "每秒 " + Math.round(p.decode[0]) + " 个 token，刻度 0 到 " + gaugeMax)) +
          '<div class="v">' + Math.round(p.decode[0]) + ' <small>tok/s</small></div></div></td>' +
        '<td data-label="' + L("Prompt Reuse", "提示词复用") + '"><div class="minibar"><div class="t"><i style="width:' + Math.min(100, p.cache) + '%;background:' + mi.color + '"></i></div><div class="v">' + Math.round(p.cache) + '%</div></div></td>';
    } else {
      cells += '<td class="muted span" colspan="4">' + (k === RETIRED
        ? L("removed from the host; speed is shown for current models only", "已从主机移除；只显示现有模型的速度")
        : L("no speed data yet", "暂无速度数据")) + '</td>';
    }
    return '<tr>' + cells + '</tr>';
  }).join("");

  html += '<div class="card"><header><h2>' + L("Models", "模型") + '</h2><div class="lede">' +
    L("Requests and speed per model", "各模型的请求数和速度") +
    info(L("Where the numbers come from|Speeds come from the model servers’ logs, request counts from the router.",
           "数据来源|速度来自各模型服务器的日志，请求数来自路由器。")) + '</div></header>' +
    segmented(segs, true) + legend(segs) +
    '<div class="spacer"></div><table class="rt"><thead><tr>' +
    '<th>' + L("Model", "模型") + '</th><th class="r">' + L("Requests", "请求数") + '</th><th class="r">' + L("Tokens Out", "输出 token") + '</th><th class="r">' + L("Typical Answer", "回复耗时（中位）") + '</th>' +
    th(L("First Word", "首字时间"), L("First word|How long until the answer starts.", "首字时间|回复开始前要等多久。"), "r") +
    th(L("Writing Speed", "生成速度"), L("Writing speed|Typical tokens per second once the answer starts.", "生成速度|开始后每秒生成的 token 数（中位数）。")) +
    th(L("Prompt Reuse", "提示词复用"), L("Prompt reuse|The share of each prompt already cached, so not read again.", "提示词复用|每条提示词中已有缓存、无需重读的比例。")) +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>';

  // ================= responsiveness =================
  var waitSegs = [
    { name: L("Started straight away", "立即开始"), color: "var(--wait-1)", value: instant, pct: instant / qTotal * 100 },
    { name: L("Waited under 9 s", "等待不到 9 秒"), color: "var(--wait-2)", value: shortWait, pct: shortWait / qTotal * 100 },
    { name: L("Waited 9 s or more", "等待 9 秒以上"), color: "var(--wait-3)", value: longWait, pct: longWait / qTotal * 100 }
  ].map(function (s) {
    s.tipBody = L(fmtInt(s.value) + " requests · " + s.pct.toFixed(1) + "%",
                  fmtInt(s.value) + " 个请求 · " + s.pct.toFixed(1) + "%");
    s.legendNote = (s.pct < 0.1 ? "<0.1" : s.pct.toFixed(s.pct < 10 ? 1 : 0)) + "%";
    return s;
  });
  var dur = d.duration || {}, dh = dur.hist || {};
  var dvals = dh.values || [], dlabs = dh.labels || [];
  var dtotal = dvals.reduce(function (a, b) { return a + b; }, 0) || 1;
  // Each column split by whether the request started straight away (blue) or waited in line first
  // (white). Older stats.json files have no split: plain columns then.
  var DUR_QUICK = "var(--series)", DUR_WAITED = "var(--dur-waited)";   // light and dark steps in app.css
  var split = !!(dur.quick && dur.waited && dur.quick.length === dvals.length);
  var durBy = dur.byModel, durKeys = {};
  var durStep = (+dlabs[1] - +dlabs[0]) || 2;
  var durItems = dvals.map(function (v, i) {
    // a stats.json without labels (or with fewer) would show "NaN s" (plausible list)
    var lo = dlabs[i] !== undefined && dlabs[i] !== "" && isFinite(+dlabs[i]) ? +dlabs[i] : i * durStep;
    var last = i === dvals.length - 1, hi = lo + durStep;
    var body = L(fmtInt(v) + " requests · " + (v / dtotal * 100).toFixed(1) + "%",
                 fmtInt(v) + " 个请求 · " + (v / dtotal * 100).toFixed(1) + "%");
    if (split) body += L(" · " + fmtInt(dur.quick[i]) + " started straight away, " + fmtInt(dur.waited[i]) + " waited in line first",
                         " · " + fmtInt(dur.quick[i]) + " 个立即开始，" + fmtInt(dur.waited[i]) + " 个先排队");
    var it = { label: last ? (isZh() ? lo + " 秒以上" : lo + "s+") : (isZh() ? lo + " 秒" : lo + "s"), value: v,
               tip: [last ? L(lo + " s or longer", lo + " 秒或更长") : L(lo + "–" + hi + " s", lo + "–" + hi + " 秒"), body] };
    if (durBy) {
      var byI = {};
      Object.keys(durBy).forEach(function (k) { if (durBy[k][i]) { byI[k] = durBy[k][i]; durKeys[k] = true; } });
      it.parts = stackOf(byI, order);
      if (it.parts.length) it.tip[1] += " · " + stackText(it.parts);
    } else if (split) it.parts = [{ value: dur.quick[i], color: DUR_QUICK }, { value: dur.waited[i], color: DUR_WAITED }];
    return it;
  });
  var durLegend = "";
  if (durBy) durLegend = stackLegend(durKeys, order);
  else if (split) {
    var nQuick = dur.quick.reduce(function (a, b) { return a + b; }, 0);
    var nWaited = dur.waited.reduce(function (a, b) { return a + b; }, 0);
    var share = function (n) { var p = n / ((nQuick + nWaited) || 1) * 100; return (p < 0.1 && n ? "<0.1" : p.toFixed(p < 10 ? 1 : 0)) + "%"; };
    durLegend = legend([
      { name: L("Started straight away", "立即开始"), color: DUR_QUICK, legendNote: share(nQuick) },
      { name: L("Waited in line first", "先排队"), color: DUR_WAITED, legendNote: share(nWaited) }
    ]);
  }
  var under10 = 0;
  dvals.forEach(function (v, i) { if (+dlabs[i] < 10) under10 += v; });

  html += '<div class="twocol">' +
    '<div class="card"><header><h2>' + L("Waiting in Line", "排队等待") + '</h2><div class="lede">' +
      L("How long requests waited to start", "请求等了多久才开始") +
      info(L("Why requests wait|Requests are served in order. One waits when its model is still loading or memory has to be freed first; the longest waits are mostly a model loading.",
             "为什么要等|请求按顺序处理。所需模型还在加载、或要先腾出内存时，请求就要等；等得最久的大多是在等模型加载。")) + '</div></header>' +
      '<div class="bigstat">' + pctInstant.toFixed(0) + '%<small>' + L("started straight away", "立即开始") + '</small></div><div class="spacer"></div>' +
      segmented(waitSegs, false) + legend(waitSegs) +
      '<div class="facts"><span>' + L("Median wait ", "等待中位数 ") + '<b>' + esc(d.queue.p50) + '</b></span><span>' +
      L("Slowest 5% waited ", "最慢的 5% 等待了 ") + '<b>' + esc(d.queue.p95) +
      '</b></span><span>' + L("Longest ", "最长 ") + '<b>' + esc(d.queue.max) + '</b></span></div></div>' +
    '<div class="card"><header><h2>' + L("How Long Answers Take", "回复需要多久") + '</h2><div class="lede">' +
      (split ? L("Send to last word, wait included · ", "从发出到最后一个字（含排队）· ")
             : L("Time to finish one request · ", "完成一个请求的时间 · ")) +
      Math.round(under10 / dtotal * 100) + L("% finish within 10 s", "% 在 10 秒内完成") + '</div></header>' +
      columns(durItems, { aria: L("Distribution of request durations", "请求时长分布") + (durBy ? L(", split by model", "，按模型拆分") : split ? L(", split by whether the request had to wait", "，按是否需要排队拆分") : ""), every: 5 }) +
      durLegend +
      '<details><summary>' + L("Table View", "表格视图") + '</summary><table><thead><tr><th>' + L("Duration", "时长") + '</th><th class="r">' + L("Requests", "请求数") + '</th>' +
      (split ? '<th class="r">' + L("Started straight away", "立即开始") + '</th><th class="r">' + L("Waited First", "先排队") + '</th>' : '') + '</tr></thead><tbody>' +
      durItems.map(function (x, i) {
        return '<tr><td>' + esc(x.label) + '</td><td class="r">' + fmtInt(x.value) + '</td>' +
          (split ? '<td class="r">' + fmtInt(dur.quick[i]) + '</td><td class="r">' + fmtInt(dur.waited[i]) + '</td>' : '') + '</tr>';
      }).join("") +
      '</tbody></table></details></div>' +
    '</div>';

  // ================= request sizes =================
  var cx = d.context;
  if (cx && cx.count > 0) {
    var cxKeys = {};
    var cxItems = cx.labels.map(function (lab, i) {
      var v = cx.buckets[i], byI = {};
      Object.keys(cx.models || {}).forEach(function (k) { var b = (cx.models[k].buckets || [])[i]; if (b) { byI[k] = b; cxKeys[k] = true; } });
      var parts = stackOf(byI, order);
      return { label: lab, value: v, parts: parts.length ? parts : null,
               tip: [lab + " tokens", L(fmtInt(v) + " requests · " + (v / cx.count * 100).toFixed(1) + "%",
                                       fmtInt(v) + " 个请求 · " + (v / cx.count * 100).toFixed(1) + "%") + (parts.length ? " · " + stackText(parts) : "")] };
    });
    var cxNames = Object.keys(cx.models).sort(function (a, b) {
      return (a === RETIRED) - (b === RETIRED) || cx.models[b].n - cx.models[a].n;
    });
    var tk = function (n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(n); };
    html += '<div class="card"><header><h2>' + L("How Much Each Request Carries", "每个请求带了多少内容") + '</h2><div class="lede">' +
        L("Size of the conversation sent with each request (tokens), since ", "每个请求随附的对话长度（token），统计自 ") +
        esc(cx.since) + ' · ' + fmtInt(cx.count) + L(" requests", " 个请求") + '</div></header>' +
      columns(cxItems, { aria: L("Requests by prompt size", "各提示词长度的请求数"), every: 1 }) + stackLegend(cxKeys, order) +
      '<div class="facts"><span>' + L("Model had to load ", "模型需要加载 ") + '<b>' + fmtInt(cx.coldStarts) + '</b>' + L(" times", " 次") + '</span><span>' +
      L("Other models stopped to make room ", "为腾出空间而停掉其他模型 ") + '<b>' + fmtInt(cx.evictions) + '</b>' + L(" times", " 次") +
      '</span><span>' + L("Requests with images ", "带图片的请求 ") + '<b>' + fmtInt(cx.withImages) + '</b>' + L("", " 个") + '</span></div>' +
      '<details open><summary>' + L("By Model", "按模型") + '</summary><table class="rt"><thead><tr><th>' + L("Model", "模型") + '</th><th class="r">' + L("Requests", "请求数") + '</th><th class="r">' + L("Typical", "典型值") + '</th>' +
      '<th class="r">' + L("Largest 5%", "最大的 5%") + '</th><th class="r">' + L("Largest", "最大值") + '</th><th class="r">' + L("Limit", "上限") + '</th>' + th(L("Near Limit", "接近上限"), L("Near limit|Requests that used 80% or more of the model’s window. Zero means the window is bigger than anyone needs.", "接近上限|用掉模型窗口 80% 及以上的请求。为零说明窗口比任何人用到的都大。"), "r") + '<th class="r">' + L("Reused from cache", "缓存复用") + '</th></tr></thead><tbody>' +
      cxNames.map(function (m) {
        var x = cx.models[m], mi = modelInfo(m);
        return '<tr><td class="name title">' + esc(MODELS[m] || m === RETIRED ? mi.name : m) + '</td><td class="r" data-label="' + L("Requests", "请求数") + '">' + fmtInt(x.n) +
          '</td><td class="r" data-label="' + L("Typical", "典型值") + '">' + tk(x.p50) + '</td><td class="r" data-label="' + L("Largest 5%", "最大的 5%") + '">' + tk(x.p95) +
          '</td><td class="r" data-label="' + L("Largest", "最大值") + '">' + tk(x.max) + '</td><td class="r" data-label="' + L("Limit", "上限") + '">' + (x.limit == null ? "—" : tk(x.limit)) +
          '</td><td class="r" data-label="' + L("Near Limit", "接近上限") + '">' + (x.over80 == null ? "—" : fmtInt(x.over80)) +
          '</td><td class="r" data-label="' + L("Reused from cache", "缓存复用") + '">' + (x.cachePct == null ? "—" : x.cachePct + "%") + '</td></tr>';
      }).join("") + '</tbody></table></details></div>';
  }

  // ================= host load =================
  var hs = d.host;
  if (hs && hs.hours && hs.hours.length) {
    var hLabel = function (h) { return h.slice(5, 10) + " " + h.slice(11, 13) + L("h", " 时"); };
    // What was using it (generate_dashboard.host_parts): per hour, {model key: GB or %}.
    // Same colours and order as the Models chart; "other" is macOS and everything else.
    var HOST_OTHER = "other";
    var hostOrder = modelOrder((d.modelSections || {}).volume).filter(function (k) { return k !== "unknown"; });
    [RETIRED].concat(Object.keys(MEDIA)).forEach(function (k) { if (hostOrder.indexOf(k) < 0) hostOrder.push(k); });
    hostOrder.push(HOST_OTHER);
    var hostInfo = function (k) {
      return k === HOST_OTHER ? { name: L("macOS and other", "macOS 及其他"), color: "var(--host-other)" } : modelInfo(k);
    };
    var hostKeys = function (parts) {
      return hostOrder.filter(function (k) { return parts && parts[k] > 0; })
        .concat(Object.keys(parts || {}).filter(function (k) { return hostOrder.indexOf(k) < 0 && parts[k] > 0; }));
    };
    var hostStack = function (parts) {
      return parts ? hostKeys(parts).map(function (k) { return { value: parts[k], color: hostInfo(k).color }; }) : null;
    };
    var hostBreak = function (parts, unit) {
      return parts ? hostKeys(parts).map(function (k) { return hostInfo(k).name + " " + parts[k] + unit; }).join(" · ") : "";
    };
    var hostLegend = function (all) {
      var seen = {};
      (all || []).forEach(function (p) { Object.keys(p || {}).forEach(function (k) { if (p[k] > 0) seen[k] = true; }); });
      var ks = hostOrder.filter(function (k) { return seen[k]; });
      return ks.length ? legend(ks.map(function (k) { var i = hostInfo(k); return { name: i.name, color: i.color, legendNote: "" }; })) : "";
    };
    var memParts = hs.memParts || [], gpuParts = hs.gpuParts || [];
    var memItems = hs.hours.map(function (h, i) {
      return { label: hLabel(h), value: hs.memUsedPeak[i], parts: hostStack(memParts[i]), tip: [hLabel(h) + " (UTC)",
        L("Memory in use: peak " + hs.memUsedPeak[i] + " GB · average " + hs.memUsedAvg[i] + " GB",
          "内存占用：峰值 " + hs.memUsedPeak[i] + " GB · 平均 " + hs.memUsedAvg[i] + " GB") +
        (memParts[i] ? L(" · at the peak: ", " · 峰值时：") + hostBreak(memParts[i], " GB") : "")] };
    });
    var gpuItems = hs.hours.map(function (h, i) {
      return { label: hLabel(h), value: hs.gpuAvg[i], parts: hostStack(gpuParts[i]), tip: [hLabel(h) + " (UTC)",
        L("GPU busy: average " + hs.gpuAvg[i] + "% · peak " + hs.gpuPeak[i] + "% · CPU average " + hs.cpuAvg[i] + "%",
          "GPU 占用：平均 " + hs.gpuAvg[i] + "% · 峰值 " + hs.gpuPeak[i] + "% · CPU 平均 " + hs.cpuAvg[i] + "%") +
        (gpuParts[i] ? L(" · by what was running: ", " · 按当时运行的任务：") + hostBreak(gpuParts[i], "%") : "")] };
    });
    var every2 = Math.max(1, Math.round(hs.hours.length / (narrow ? 4 : 8)));   // full-width cards: about 8 labels
    var sm = hs.summary;
    // one chart per row: ~160 hourly columns need the full width to stay visible
    html += '<div>' +
      '<div class="card"><header><h2>' + L("Memory in Use", "内存占用") + '</h2><div class="lede">' +
        L("Peak GB each hour, out of ", "每小时的内存占用峰值（GB），总内存 ") + hs.ramGb + ' GB · ' + esc(hs.chip) +
        (hs.memParts ? L(" · coloured by the models and jobs loaded at the peak", " · 按峰值时加载的模型和任务着色") : "") + '</div></header>' +
        columns(memItems, { aria: L("Memory in use per hour", "每小时内存占用"), every: every2 }) + hostLegend(hs.memParts) +
        '<div class="facts"><span>' + L("Highest ", "最高 ") + '<b>' + sm.memUsedMax + ' GB</b></span><span>' +
        L("95% of the time under ", "95% 的时间低于 ") + '<b>' + sm.memUsedP95 +
        ' GB</b></span><span>' + L("Swap peak ", "交换空间峰值 ") + '<b>' + sm.swapMax + ' GB</b></span><span>' +
        L("Memory-pressure warnings ", "内存压力告警 ") + '<b>' + fmtInt(sm.pressureSamples) + '</b></span></div></div>' +
      '<div class="card"><header><h2>' + L("GPU Busy", "GPU 占用") + '</h2><div class="lede">' +
        L("Hourly average · busy ", "每小时平均 · 有 ") + sm.busyPct + L("% of the time", "% 的时间在忙") +
        info(L("GPU busy|The average each hour, shared among what was running then.", "GPU 占用|每小时的平均值，按当时运行的任务分摊。")) + '</div></header>' +
        columns(gpuItems, { aria: L("GPU busy per hour", "每小时 GPU 占用"), every: every2 }) + hostLegend(hs.gpuParts) +
        '<div class="facts"><span>' + L("Router reservation peak ", "路由器预留峰值 ") + '<b>' + sm.reservedMax +
        (sm.budget ? L(" of ", " / ") + sm.budget : '') + ' GB</b></span><span>' + L("Throttled by heat ", "因高温降频 ") + '<b>' +
        fmtInt(sm.throttledSamples) + '</b>' + L(" samples", " 次采样") + '</span></div></div>' +
      '</div>';
  }

  html += '<div class="foot">' + L("Server logs since ", "服务器日志统计自 ") + esc(d.data_start || "—") + ' · ' + fmtInt(d.total_log_entries || 0) +
          L(' log entries · people appear as initials. An agent sends many requests per conversation, so requests outnumber conversations.',
            ' 条日志记录 · 用户以首字母显示。智能体每段对话会发出很多请求，所以请求数多于对话数。') +
          (d.enhancer && d.enhancer.calls ? L(' Automatic prompt rewrites (image enhancer): ', '自动提示词改写（图像增强器）：') + fmtInt(d.enhancer.calls) +
            L(' calls, excluded from request counts.', ' 次调用，未计入请求数。') : '') +
          '</div>';

  app.innerHTML = html;
  if (api.onRender) api.onRender();
}




// ───────────────────────────── load ─────────────────────────────
// Absolute URL so this works when the page itself comes from somewhere that
// has only the committed files, never the generated stats.json.
// serve_site.py (8198) sends Access-Control-Allow-Origin: *.
var DATA_URL = "https://mtplx-host.taild96075.ts.net/status/stats.json";
function load(url) {
  return fetch(url, { cache: "no-store" }).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  });
}
var api = window.MtplxUsage = {
  onRender: null,
  // full display name for a router key ("qwen4ou") or a model id ("mtplx-qwen4ou"); null if unknown
  modelName: function (k) { var i = k && (MODELS[k] || MODELS["mtplx-" + k]); return i ? i.name : null; },
  start: function (el) {
    var bucket = null;
    function bucketOf() { return window.innerWidth < 560 ? "s" : window.innerWidth < 900 ? "m" : "l"; }
    function draw(d) { lastData = d; bucket = bucketOf(); render(d, el); }
    // The newest start() owns the re-render hook (see the language-switch
    // section above): it draws into THIS element.
    redraw = draw;
    el.innerHTML = '<div class="err">' + L("Loading usage…", "正在加载用量数据…") + '</div>';
    load(DATA_URL)
      .catch(function (e) {
        // Local preview: fall back to a stats.json next to this file.
        if (location.protocol === "file:" || /^(localhost|127\.)/.test(location.hostname)) return load("stats.json");
        throw e;
      })
      .then(draw)
      .catch(function (e) {
        el.innerHTML = '<div class="err">' +
          L("No stats data available yet — the host generates stats.json from its logs.",
            "还没有统计数据：主机会根据日志生成 stats.json。") + ' (' + esc(e.message) + ')</div>';
        if (api.onRender) api.onRender();
      });
    // One onChange handler per page: a language switch re-renders the cached
    // data (no re-fetch); render() calls api.onRender, so stats.html reposts heights.
    if (!langWired && window.MtplxI18n) {
      langWired = true;
      window.MtplxI18n.onChange(function () {
        if (lastData && redraw) redraw(lastData);
      });
    }
    // Charts thin out their labels on narrow screens: redraw when the size class changes.
    window.addEventListener("resize", function () {
      if (lastData && bucketOf() !== bucket) draw(lastData);
    });
  }
};

})();
