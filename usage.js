/* Usage tab: fetches stats.json and renders it into an element.
   Used by index.html (Usage tab) and by stats.html (standalone page).
   People arrive from stats.json already as initials; nothing here maps names.
   Colors: the categorical slots in app.css are the validated dark palette
   (checked against the card surface #141a2e). A model keeps its slot everywhere;
   people and counts use a single hue (blue). Never edit stats.json by hand. */
(function () {
"use strict";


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
  if (s < 1) return Math.round(s * 1000) + " ms";
  if (s < 60) return (s < 10 ? s.toFixed(1) : Math.round(s)) + " s";
  var m = Math.floor(s / 60), r = Math.round(s % 60);
  if (m < 60) return m + "m" + (r ? " " + r + "s" : "");
  return Math.floor(m / 60) + "h " + (m % 60) + "m";
};
// "2m 11s" / "4.2 s" / "436 ms" / "1h 2m" -> seconds; null if unparseable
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
  var n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 4 ? 4 : f <= 5 ? 5 : f <= 8 ? 8 : 10;
  return n * p;
};
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var dayLabel = function (d) { return MONTHS[d.getMonth()] + " " + d.getDate(); };
var hourLabel = function (h) { return (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? "a" : "p"); };
var hourRange = function (h) { return hourLabel(h) + "–" + hourLabel((h + 1) % 24); };
var pad2 = function (n) { return (n < 10 ? "0" : "") + n; };
var dayKey = function (d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); };

// ───────────────────────────── model identity ─────────────────────────────
// A model keeps the same color everywhere. Order = fixed palette slot order.
var MODELS = {
  "mtplx-flashnext": { name: "Qwen3.8 Flash-Next 125B", color: "var(--m-flashnext)", port: 8004 },
  "mtplx-27b":       { name: "Qwen3.8 27B",             color: "var(--m-27b)",       port: 8001 },
  "mtplx-35b":       { name: "Qwen3.6 35B-A3B",         color: "var(--m-35b)",       port: 8002 },
  "mtplx-inkling":   { name: "Inkling 2 Mini",          color: "var(--m-inkling)",   port: 8003 },
  "mtplx":           { name: "Qwen3.5 9B",              color: "var(--m-9b)",        port: 8000 },
  "mtplx-sushi":     { name: "Flash-Next Uncensored",   color: "var(--m-sushi)",     port: null },
  "mtplx-qwen4":     { name: "Qwen4 35B-A3B",           color: "var(--m-qwen4)",     port: 8008 },
  "mtplx-qwen4u":    { name: "Qwen4 35B-A3B Uncensored", color: "var(--m-qwen4u)",   port: 8010 },
  "mtplx-qwen4ou":   { name: "Qwen4 35B-A3B OpenUncensored", color: "var(--m-qwen4ou)", port: 8011 },
  "mtplx-qwen4ou8":  { name: "Qwen4 35B-A3B OpenUncensored 8-bit", color: "var(--m-qwen4ou8)", port: 8012 },
  "mtplx-qwen35u":   { name: "Qwen3.5 9B Uncensored (fast lane)", color: "var(--m-qwen35u)", port: 8013 }
};
var modelInfo = function (key) {
  return MODELS[key] || { name: "Other", color: "var(--other)", port: null };
};

// People arrive from stats.json already as initials (the generator aliases
// them, because that file is public). Nothing to map here.
function aliases(names) {
  var out = {};
  names.forEach(function (n) { out[n] = n; });
  return out;
}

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
  var html = '<div class="plot" role="img" aria-label="' + esc(opts.aria) + '">';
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
function legend(segs) {
  return '<div class="legend">' + segs.map(function (s) {
    return '<span class="it"><i class="sw" style="background:' + s.color + '"></i>' + esc(s.name) +
      ' <span class="muted">' + esc(s.legendNote) + '</span></span>';
  }).join("") + '</div>';
}

// ───────────────────────────── render ─────────────────────────────
function render(d, mount) {
  var ov = d.overview || {};
  var app = mount;
  var html = "";

  // --- activity series (browser's local time) from the hourly UTC buckets
  var hours = [];
  (d.hourly.labels || []).forEach(function (lab, i) {
    var m = lab.match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):/);
    if (!m) return;
    hours.push({ t: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4])), n: d.hourly.values[i] });
  });
  hours.sort(function (a, b) { return a.t - b.t; });
  var perDay = {}, perHour = new Array(24).fill(0);
  hours.forEach(function (h) {
    var k = dayKey(h.t);
    perDay[k] = (perDay[k] || 0) + h.n;
    perHour[h.t.getHours()] += h.n;
  });
  var days = [];
  if (hours.length) {
    var cur = new Date(hours[0].t.getFullYear(), hours[0].t.getMonth(), hours[0].t.getDate());
    var end = new Date(hours[hours.length - 1].t.getFullYear(), hours[hours.length - 1].t.getMonth(), hours[hours.length - 1].t.getDate());
    while (cur <= end) {
      days.push({ date: new Date(cur), n: perDay[dayKey(cur)] || 0 });
      cur.setDate(cur.getDate() + 1);
    }
  }
  var activeDays = Math.max(1, days.length);
  var totalReqs = ov.totalReqs ? parseNum(ov.totalReqs) : d.total_requests;
  var perDayAvg = totalReqs / activeDays;

  // --- queue wait
  var qv = (d.queue.hist || {}).values || [];
  var qTotal = qv.reduce(function (a, b) { return a + b; }, 0) || 1;
  var instant = qv[0] || 0, longWait = qv[qv.length - 1] || 0;
  var shortWait = Math.max(0, qTotal - instant - longWait);
  var pctInstant = instant / qTotal * 100;

  var errs = d.error_count || 0;
  var okPct = totalReqs ? (1 - errs / totalReqs) * 100 : 100;

  // ================= header =================
  var span = hours.length
    ? dayLabel(hours[0].t) + " – " + dayLabel(hours[hours.length - 1].t) + " · " + activeDays + " days"
    : "";
  html += '<div class="top"><h1>Usage</h1><div class="range">' + esc(span) +
          (d.generated_at ? ' · updated ' + esc(d.generated_at) : "") + '</div></div>';

  // ================= KPIs =================
  html += '<div class="kpis">' +
    '<div class="kpi hero"><div class="label">Requests served</div><div class="value">' + fmtInt(totalReqs) +
      '</div><div class="sub">about ' + fmtInt(perDayAvg) + ' a day on average</div></div>' +
    '<div class="kpi"><div class="label">Tokens written</div><div class="value">' + esc(ov.totalTokens || fmtCompact(d.total_tokens)) +
      '</div><div class="sub">~' + esc((d.throughput || {}).avgOut || "—") + ' per answer</div></div>' +
    '<div class="kpi"><div class="label">Typical answer</div><div class="value">' + esc(ov.durP50 || "—") +
      '</div><div class="sub">slowest 5% take ' + esc(ov.durP95 || "—") + '</div></div>' +
    '<div class="kpi"><div class="label">No waiting</div><div class="value">' + pctInstant.toFixed(0) +
      '%</div><div class="sub">started straight away</div></div>' +
    '<div class="kpi"><div class="label">Succeeded</div><div class="value">' + okPct.toFixed(okPct > 99.9 ? 2 : 1) +
      '%</div><div class="sub">' + errs + ' failed request' + (errs === 1 ? "" : "s") + '</div></div>' +
    '</div>';

  // ================= activity =================
  var peakDay = days.reduce(function (a, b) { return b.n > a.n ? b : a; }, { n: -1 });
  var dayItems = days.map(function (x) {
    return {
      label: dayLabel(x.date), value: x.n, peak: x === peakDay && x.n > 0,
      tip: [x.date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }),
            fmtInt(x.n) + " requests"]
    };
  });
  var narrow = window.innerWidth < 560;
  var every = narrow ? Math.ceil(days.length / 5)
            : days.length > 24 ? Math.ceil(days.length / 12) : days.length > 12 ? 2 : 0;
  var maxHour = Math.max.apply(null, perHour);
  var hourItems = perHour.map(function (n, h) {
    return { label: hourLabel(h), value: n, peak: n === maxHour && n > 0,
             tip: [hourRange(h), fmtInt(n) + " requests in total at this hour"] };
  });
  var busiest = perHour.indexOf(maxHour);

  html += '<div class="twocol" style="margin-bottom:1rem">' +
    '<div class="card"><header><h2>Requests per day</h2><div class="lede">Days in your local time' +
      (peakDay.n > 0 ? ' · busiest was ' + esc(dayLabel(peakDay.date)) : "") + '</div></header>' +
      columns(dayItems, { aria: "Requests per day", every: every }) +
      '<details><summary>Table view</summary><table><thead><tr><th>Day</th><th class="r">Requests</th></tr></thead><tbody>' +
      days.map(function (x) { return '<tr><td>' + esc(dayLabel(x.date)) + '</td><td class="r">' + fmtInt(x.n) + '</td></tr>'; }).join("") +
      '</tbody></table></details></div>' +
    '<div class="card"><header><h2>When people use it</h2><div class="lede">Requests by hour of day, your local time' +
      (maxHour > 0 ? ' · peak ' + esc(hourRange(busiest)) : "") + '</div></header>' +
      columns(hourItems, { aria: "Requests by hour of day", every: narrow ? 6 : 3 }) +
      '<details><summary>Table view</summary><table><thead><tr><th>Hour</th><th class="r">Requests</th></tr></thead><tbody>' +
      perHour.map(function (n, h) { return '<tr><td>' + esc(hourRange(h)) + '</td><td class="r">' + fmtInt(n) + '</td></tr>'; }).join("") +
      '</tbody></table></details></div>' +
    '</div>';

  // ================= people =================
  var names = Object.keys(d.users || {});
  names.sort(function (a, b) { return d.users[b].requests - d.users[a].requests; });
  var alias = aliases(names);
  var maxReq = Math.max.apply(null, names.map(function (n) { return d.users[n].requests; }).concat([1]));
  var sumReq = names.reduce(function (a, n) { return a + d.users[n].requests; }, 0) || 1;
  html += '<div class="card"><header><h2>Who is using it</h2><div class="lede">Requests per person' +
    (names.length ? ' · <b style="color:var(--text)">' + esc(alias[names[0]]) + '</b> sent ' +
      Math.round(d.users[names[0]].requests / sumReq * 100) + '% of all requests' : "") + '</div></header>' +
    '<div class="rank">' +
    names.map(function (n) {
      var u = d.users[n];
      var tipb = fmtInt(u.requests) + " requests · " + u.out + " tokens written · avg answer " + u.avgDur;
      return '<div class="row" data-tip="' + esc(alias[n] + "|" + tipb) + '">' +
        '<div class="who">' + esc(alias[n]) + '</div>' +
        '<div class="track"><div class="fill" style="width:' + (u.requests / maxReq * 100) + '%"></div></div>' +
        '<div class="num">' + fmtInt(u.requests) + '<small>' + esc(u.out) + ' tokens</small></div></div>';
    }).join("") + '</div></div>';

  // ================= models =================
  var vol = (d.modelSections || {}).volume || { by: {}, order: [] };
  var dur = (d.modelSections || {}).duration || { by: {} };
  var keys = (vol.order || Object.keys(vol.by)).filter(function (k) { return k !== "unknown" && vol.by[k]; });
  var other = vol.by.unknown ? vol.by.unknown.count : 0;
  var totalModelReqs = keys.reduce(function (a, k) { return a + vol.by[k].count; }, 0) + other || 1;
  var segs = keys.map(function (k) {
    var c = vol.by[k].count, mi = modelInfo(k);
    return { name: mi.name, color: mi.color, value: c, pct: c / totalModelReqs * 100,
             tipBody: fmtInt(c) + " requests · " + (c / totalModelReqs * 100).toFixed(1) + "%",
             legendNote: (c / totalModelReqs * 100 < 0.1 ? "<0.1" : (c / totalModelReqs * 100).toFixed(c / totalModelReqs * 100 < 10 ? 1 : 0)) + "%" };
  });
  if (other) segs.push({ name: "Other", color: "var(--other)", value: other, pct: other / totalModelReqs * 100,
    tipBody: fmtInt(other) + " requests", legendNote: "<0.1%" });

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
  var rows = keys.map(function (k) {
    var mi = modelInfo(k), v = vol.by[k], p = perf[k];
    var share = v.count / totalModelReqs * 100;
    var cells = '<td class="name title"><i class="sw" style="background:' + mi.color + '"></i>' + esc(mi.name) + '</td>' +
      '<td class="r" data-label="Requests">' + fmtInt(v.count) + ' <small>' + (share < 1 ? "<1" : Math.round(share)) + '%</small></td>' +
      '<td class="r" data-label="Tokens out">' + esc(v.out) + '</td>';
    if (p) {
      cells += '<td class="r" data-label="Typical answer">' + fmtDur(p.dur[0]) + ' <small>slowest 5%: ' + fmtDur(p.dur[1]) + '</small></td>' +
        '<td class="r" data-label="First word">' + fmtDur(p.ttft[0]) + '</td>' +
        '<td data-label="Writing speed"><div class="minibar"><div class="t"><i style="width:' + (p.decode[0] / maxDecode * 100) + '%"></i></div><div class="v">' + Math.round(p.decode[0]) + ' <small>tok/s</small></div></div></td>' +
        '<td data-label="Prompt reuse"><div class="minibar"><div class="t"><i style="width:' + Math.min(100, p.cache) + '%"></i></div><div class="v">' + Math.round(p.cache) + '%</div></div></td>';
    } else {
      cells += '<td class="muted span" colspan="4">no speed data yet</td>';
    }
    return '<tr>' + cells + '</tr>';
  }).join("");

  html += '<div class="card"><header><h2>Models</h2><div class="lede">How requests split across the models, and how fast each one answers</div></header>' +
    segmented(segs, true) + legend(segs) +
    '<div class="spacer"></div><table class="rt"><thead><tr>' +
    '<th>Model</th><th class="r">Requests</th><th class="r">Tokens out</th><th class="r">Typical answer</th><th class="r">First word</th><th>Writing speed</th><th>Prompt reuse</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div class="foot"><b style="color:var(--text2)">First word</b> is how long until the answer starts appearing. ' +
    '<b style="color:var(--text2)">Writing speed</b> is the median tokens per second once it starts. ' +
    '<b style="color:var(--text2)">Prompt reuse</b> is the share of each prompt the server already had cached, so it skipped reading it again. ' +
    'Speed columns come from the model servers\' own logs; request counts come from the router.</div></div>';

  // ================= responsiveness =================
  var waitSegs = [
    { name: "Started straight away", color: "#3987e5", value: instant, pct: instant / qTotal * 100 },
    { name: "Waited a few seconds", color: "#86b6ef", value: shortWait, pct: shortWait / qTotal * 100 },
    { name: "Waited 9 s or more", color: "#cde2fb", value: longWait, pct: longWait / qTotal * 100 }
  ].map(function (s) {
    s.tipBody = fmtInt(s.value) + " requests · " + s.pct.toFixed(1) + "%";
    s.legendNote = (s.pct < 0.1 ? "<0.1" : s.pct.toFixed(s.pct < 10 ? 1 : 0)) + "%";
    return s;
  });
  var dur = d.duration || {}, dh = dur.hist || {};
  var dvals = dh.values || [], dlabs = dh.labels || [];
  var dtotal = dvals.reduce(function (a, b) { return a + b; }, 0) || 1;
  // Each column split by whether the request started straight away (blue) or waited in line first
  // (white). Older stats.json files have no split: plain columns then.
  var DUR_QUICK = "#3987e5", DUR_WAITED = "#e6ebf5";
  var split = !!(dur.quick && dur.waited && dur.quick.length === dvals.length);
  var durItems = dvals.map(function (v, i) {
    var lo = +dlabs[i], last = i === dvals.length - 1, hi = lo + (+dlabs[1] - +dlabs[0] || 2);
    var body = fmtInt(v) + " requests · " + (v / dtotal * 100).toFixed(1) + "%";
    if (split) body += " · " + fmtInt(dur.quick[i]) + " started straight away, " + fmtInt(dur.waited[i]) + " waited in line first";
    var it = { label: last ? lo + "s+" : lo + "s", value: v,
               tip: [last ? lo + " s or longer" : lo + "–" + hi + " s", body] };
    if (split) it.parts = [{ value: dur.quick[i], color: DUR_QUICK }, { value: dur.waited[i], color: DUR_WAITED }];
    return it;
  });
  var durLegend = "";
  if (split) {
    var nQuick = dur.quick.reduce(function (a, b) { return a + b; }, 0);
    var nWaited = dur.waited.reduce(function (a, b) { return a + b; }, 0);
    var share = function (n) { var p = n / ((nQuick + nWaited) || 1) * 100; return (p < 0.1 && n ? "<0.1" : p.toFixed(p < 10 ? 1 : 0)) + "%"; };
    durLegend = legend([
      { name: "Started straight away", color: DUR_QUICK, legendNote: share(nQuick) },
      { name: "Waited in line first", color: DUR_WAITED, legendNote: share(nWaited) }
    ]);
  }
  var under10 = 0;
  dvals.forEach(function (v, i) { if (+dlabs[i] < 10) under10 += v; });

  html += '<div class="twocol">' +
    '<div class="card"><header><h2>Waiting in line</h2><div class="lede">How long a request waited before the host started on it</div></header>' +
      '<div class="bigstat">' + pctInstant.toFixed(0) + '%<small>started straight away</small></div><div class="spacer"></div>' +
      segmented(waitSegs, false) + legend(waitSegs) +
      '<div class="facts"><span>Median wait <b>' + esc(d.queue.p50) + '</b></span><span>Slowest 5% waited <b>' + esc(d.queue.p95) +
      '</b></span><span>Longest <b>' + esc(d.queue.max) + '</b></span></div>' +
      '<div class="foot" style="margin-top:1rem">Requests are served in order. A request waits when the model it needs is still loading, or when memory has to be freed first (a big model, or an image, video or 3D job). The last group is mostly waits for a model to load.</div></div>' +
    '<div class="card"><header><h2>How long answers take</h2><div class="lede">' +
      (split ? 'Time from sending a request to its last word, including any wait in line · '
             : 'Time for the model to finish one request · ') +
      Math.round(under10 / dtotal * 100) + '% finish within 10 s</div></header>' +
      columns(durItems, { aria: "Distribution of request durations" + (split ? ", split by whether the request had to wait" : ""), every: 5 }) +
      durLegend +
      '<details><summary>Table view</summary><table><thead><tr><th>Duration</th><th class="r">Requests</th>' +
      (split ? '<th class="r">Started straight away</th><th class="r">Waited first</th>' : '') + '</tr></thead><tbody>' +
      durItems.map(function (x, i) {
        return '<tr><td>' + esc(x.label) + '</td><td class="r">' + fmtInt(x.value) + '</td>' +
          (split ? '<td class="r">' + fmtInt(dur.quick[i]) + '</td><td class="r">' + fmtInt(dur.waited[i]) + '</td>' : '') + '</tr>';
      }).join("") +
      '</tbody></table></details></div>' +
    '</div>';

  // ================= request sizes =================
  var cx = d.context;
  if (cx && cx.count > 0) {
    var cxItems = cx.labels.map(function (lab, i) {
      var v = cx.buckets[i];
      return { label: lab, value: v, tip: [lab + " tokens", fmtInt(v) + " requests · " + (v / cx.count * 100).toFixed(1) + "%"] };
    });
    var cxNames = Object.keys(cx.models).sort(function (a, b) { return cx.models[b].n - cx.models[a].n; });
    var tk = function (n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(n); };
    html += '<div class="card"><header><h2>How much each request carries</h2><div class="lede">Size of the conversation sent with each request (tokens), since ' +
        esc(cx.since) + ' · ' + fmtInt(cx.count) + ' requests</div></header>' +
      columns(cxItems, { aria: "Requests by prompt size", every: 1 }) +
      '<div class="facts"><span>Model had to load <b>' + fmtInt(cx.coldStarts) + '</b> times</span><span>Other models stopped to make room <b>' +
        fmtInt(cx.evictions) + '</b> times</span><span>Requests with images <b>' + fmtInt(cx.withImages) + '</b></span></div>' +
      '<details open><summary>By model</summary><table class="rt"><thead><tr><th>Model</th><th class="r">Requests</th><th class="r">Typical</th>' +
      '<th class="r">Largest 5%</th><th class="r">Largest</th><th class="r">Limit</th><th class="r">Near limit</th><th class="r">Reused from cache</th></tr></thead><tbody>' +
      cxNames.map(function (m) {
        var x = cx.models[m], mi = modelInfo(m);
        return '<tr><td class="name title">' + esc(MODELS[m] ? mi.name : m) + '</td><td class="r" data-label="Requests">' + fmtInt(x.n) +
          '</td><td class="r" data-label="Typical">' + tk(x.p50) + '</td><td class="r" data-label="Largest 5%">' + tk(x.p95) +
          '</td><td class="r" data-label="Largest">' + tk(x.max) + '</td><td class="r" data-label="Limit">' + tk(x.limit) +
          '</td><td class="r" data-label="Near limit">' + fmtInt(x.over80) +
          '</td><td class="r" data-label="Reused from cache">' + (x.cachePct == null ? "—" : x.cachePct + "%") + '</td></tr>';
      }).join("") + '</tbody></table></details>' +
      '<div class="foot" style="margin-top:1rem">“Near limit” counts requests that used 80% or more of the model’s context window. If it stays at zero for a model, its window is larger than anyone needs.</div></div>';
  }

  // ================= host load =================
  var hs = d.host;
  if (hs && hs.hours && hs.hours.length) {
    var hLabel = function (h) { return h.slice(5, 10) + " " + h.slice(11, 13) + "h"; };
    var memItems = hs.hours.map(function (h, i) {
      return { label: hLabel(h), value: hs.memUsedPeak[i], tip: [hLabel(h) + " (UTC)", "Memory in use: peak " + hs.memUsedPeak[i] + " GB · average " + hs.memUsedAvg[i] + " GB · reserved by router, peak " + hs.reservedPeak[i] + " GB"] };
    });
    var gpuItems = hs.hours.map(function (h, i) {
      return { label: hLabel(h), value: hs.gpuAvg[i], tip: [hLabel(h) + " (UTC)", "GPU busy: average " + hs.gpuAvg[i] + "% · peak " + hs.gpuPeak[i] + "% · CPU average " + hs.cpuAvg[i] + "%"] };
    });
    var every2 = Math.max(1, Math.round(hs.hours.length / (narrow ? 4 : 8)));
    var sm = hs.summary;
    html += '<div class="twocol">' +
      '<div class="card"><header><h2>Memory in use</h2><div class="lede">Peak GB each hour, out of ' + hs.ramGb + ' GB · ' + esc(hs.chip) + '</div></header>' +
        columns(memItems, { aria: "Memory in use per hour", every: every2 }) +
        '<div class="facts"><span>Highest <b>' + sm.memUsedMax + ' GB</b></span><span>95% of the time under <b>' + sm.memUsedP95 +
        ' GB</b></span><span>Swap peak <b>' + sm.swapMax + ' GB</b></span><span>Memory-pressure warnings <b>' + fmtInt(sm.pressureSamples) + '</b></span></div></div>' +
      '<div class="card"><header><h2>GPU busy</h2><div class="lede">Average % each hour · busy with a request ' + sm.busyPct + '% of the time</div></header>' +
        columns(gpuItems, { aria: "GPU busy per hour", every: every2 }) +
        '<div class="facts"><span>Router reservation peak <b>' + sm.reservedMax + (sm.budget ? ' of ' + sm.budget : '') + ' GB</b></span><span>Throttled by heat <b>' +
        fmtInt(sm.throttledSamples) + '</b> samples</span></div></div>' +
      '</div>';
  }

  html += '<div class="foot">Server logs since ' + esc(d.data_start || "—") + ' · ' + fmtInt(d.total_log_entries || 0) +
          ' log entries · people appear as initials. Long agent sessions send many requests, so request counts overstate the number of conversations.' +
          (d.enhancer && d.enhancer.calls ? ' Automatic prompt rewrites (image enhancer): ' + fmtInt(d.enhancer.calls) + ' calls, excluded from request counts.' : '') +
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
  start: function (el) {
    var last = null, bucket = null;
    function bucketOf() { return window.innerWidth < 560 ? "s" : window.innerWidth < 900 ? "m" : "l"; }
    function draw(d) { last = d; bucket = bucketOf(); render(d, el); }
    el.innerHTML = '<div class="err">Loading usage…</div>';
    load(DATA_URL)
      .catch(function (e) {
        // Local preview: fall back to a stats.json next to this file.
        if (location.protocol === "file:" || /^(localhost|127\.)/.test(location.hostname)) return load("stats.json");
        throw e;
      })
      .then(draw)
      .catch(function (e) {
        el.innerHTML = '<div class="err">No stats data available yet — the host generates stats.json from its logs. (' + esc(e.message) + ')</div>';
        if (api.onRender) api.onRender();
      });
    // Charts thin out their labels on narrow screens: redraw when the size class changes.
    window.addEventListener("resize", function () {
      if (last && bucketOf() !== bucket) draw(last);
    });
  }
};

})();
