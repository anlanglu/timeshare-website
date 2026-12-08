/* "How it works" tab: small interactive explainers. Everything here runs in the
   browser from numbers copied out of the host's configs and the 2026-12-02
   benchmark (see mtplx-host/README.md). They are teaching approximations, not
   live data: if the host's configs change, update the tables below.
   Started lazily by index.html the first time the tab is opened. */
(function () {
"use strict";

var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) {
  return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
};
var fmtTok = function (n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(n); };
// context windows are binary "k" (96k = 98,304 tokens), as in the configs and docs
var fmtWin = function (n) { return Math.round(n / 1024) + "k"; };
var fmtSec = function (s) {
  if (s < 1) return Math.round(s * 1000) + " ms";
  if (s < 60) return (s < 10 ? s.toFixed(1) : Math.round(s)) + " s";
  var m = Math.floor(s / 60), r = Math.round(s % 60);
  return m + " min" + (r ? " " + r + " s" : "");
};
var gb = function (n) { return (Math.round(n * 10) / 10).toFixed(1) + " GB"; };

// base = GB a loaded model takes under load, kib = extra KiB per token of conversation
// (BASE_GB / KV_KIB / CONTEXT_WINDOW in the host's model-config), pre = prompt tokens
// read per second at 8k and 128k tokens, dec = tokens written per second.
var MODELS = [
  { k: "inkling",   name: "Inkling 2 Mini",       base: 34.5, kib: 41,  ctx: 196608, color: "var(--m-inkling)",   pre: [2322, 1817], dec: 120 },
  { k: "qwen4",     name: "Qwen4 35B-A3B",                  base: 58, kib: 45, ctx: 458752, color: "var(--m-qwen4)",    pre: [5470, 3880], dec: 202.7 },
  { k: "qwen4ou",   name: "Qwen4 35B-A3B OpenUncensored",   base: 54, kib: 45, ctx: 458752, color: "var(--m-qwen4ou)",  pre: [5662, 4339], dec: 126.2 },
  { k: "qwen4ou8",  name: "Qwen4 35B-A3B OpenUncensored 8-bit", base: 68, kib: 48, ctx: 458752, color: "var(--m-qwen4ou8)", pre: [2184, 3237], dec: 97.5 },
  { k: "qwen35u",   name: "Qwen3.5 9B Uncensored (fast lane)", base: 9, kib: 32, ctx: 65536, color: "var(--m-qwen35u)", pre: [3685, 1685], dec: 101.3, fast: true }
];
var BY = {}; MODELS.forEach(function (m) { BY[m.k] = m; });
var BUDGET = 100;
var JOBS = {
  image: { name: "Image job", gb: 52, ms: 4000 },
  "3d":  { name: "3D job",    gb: 34, ms: 6000 },
  video: { name: "Video job", gb: 92, ms: 9000 }
};
// KV cache reservation the router makes for a conversation of n tokens.
var kvGb = function (n, m) { return (n * m.kib * 1024 * 1.10 + 256 * 1024 * 1024) / 1e9; };

function btnRow(items, cls) {
  return '<div class="pick ' + (cls || "") + '">' + items.map(function (b) {
    return '<button type="button" class="chip' + (b.on ? " on" : "") + '" data-v="' + esc(b.v) + '">' + b.label + '</button>';
  }).join("") + '</div>';
}

// ───────────────────────── 1. the parts, and where each one lives ─────────────────────────
// zone: where it runs. Facts about the host (chip, cores, memory) are from the
// host's own hardware report; update them if the machine changes.
var NODES = [
  { id: "you", zone: "you", label: "OpenCode + tools", sub: "your editor and agent",
    where: "Your computer: a Mac or Windows machine, wherever you are.",
    text: "Your editor or agent runs here, with your files. The installer also adds three tools to it (image, video and 3D generation). When it needs a model it sends the conversation so far (every earlier message plus tool results) to the host. Your files never leave your computer; only the text of the conversation and the tokens that come back travel.",
    see: "Not visible on this site, by design." },
  { id: "net", zone: "net", label: "Tailscale + Funnel", sub: "the road between",
    where: "Between your computer and the host. The host has a fixed HTTPS address on Tailscale’s network.",
    text: "Tailscale gives the host a stable HTTPS address and encrypted connections from invited machines. The host is also published through Tailscale Funnel, so that address works from anywhere on the internet; that is how this page and clients outside the private network reach it. The protection is the key: a model request without a valid key is turned away (HTTP 401) before it reaches any model. If the client says “NeedsLogin” or “Could not connect”, the connection is the first place to look.",
    see: "Client Setup tab: step 3 and Troubleshooting." },
  { id: "router", zone: "host", label: "Router", sub: "the front desk",
    where: "The host, as one always-running program.",
    text: "Every model request goes through it. It checks your key, estimates how much memory the request will need, lines requests up first-in first-out, starts the right model if it is not running, stops idle ones to make room, passes the answer back as it is written, and writes one log line with timings and sizes.",
    see: "Live tab: queue, active requests and memory. Usage tab: waiting in line." },
  { id: "models", zone: "host", label: "Chat models", sub: "six language models",
    where: "The host: each model is its own server process holding its weights in the Mac’s memory.",
    text: "The Mac’s 128 GB is shared between its CPU and GPU, and the router lets models use up to a 100 GB budget, so only some models fit at once. They are started when a request needs them. An idle model is stopped after 15 minutes, except the fast lane: a small model that stays loaded and steps aside when a big job needs its memory.",
    see: "Live tab: Models table. Usage tab: Models." },
  { id: "media", zone: "host", label: "Image, video, 3D", sub: "slow, memory-hungry jobs",
    where: "The host: separate job services that run on the Mac’s GPU, one job at a time.",
    text: "These are jobs, not chats: you submit one, wait, and download a file. They need a lot of memory for a while (tens of GB), so each asks the router for a memory lease first. The router stops idle chat models to make room, and chat requests wait while a lease holds the memory.",
    see: "Live tab: the last three rows of the Models table." },
  { id: "site", zone: "host", label: "Website server + data jobs", sub: "feeds this page",
    where: "The host: a small file server and two scheduled jobs.",
    text: "One job copies the router’s state to a file every minute, another rolls the logs up into usage numbers every hour, and the file server hands them (and this page) out. A third job pulls updated page code from GitHub every ten minutes. People appear as initials, and nothing here can change how the models behave.",
    see: "Live and Usage tabs." },
  { id: "page", zone: "browser", label: "This page", sub: "runs in your browser",
    where: "Your browser, right now. It can be any device, including your phone.",
    text: "The page is plain HTML and JavaScript. Your browser downloads it from the host, then fetches the status and stats files and draws everything you see, including the little simulations on this tab. It only reads; it cannot change anything on the server.",
    see: "You are looking at it." }
];
function nodeBtn(id) {
  var n = NODES.filter(function (x) { return x.id === id; })[0];
  return '<button type="button" class="node" data-v="' + n.id + '"><b>' + esc(n.label) + '</b><small>' + esc(n.sub) + '</small></button>';
}
function initMap(root) {
  var html =
    '<div class="zones">' +
      '<div class="zone z-you"><div class="zone-h"><b>Your computer</b><small>a friend’s Mac or Windows machine</small></div>' +
        '<div class="zone-b one">' + nodeBtn("you") + '</div></div>' +
      '<div class="link"><span class="vline" aria-hidden="true"></span>' + nodeBtn("net") + '<span class="vline" aria-hidden="true"></span></div>' +
      '<div class="zone z-host"><div class="zone-h"><b>The host</b><small>a MacBook Pro · Apple M5 Max</small>' +
        '<div class="specs"><span>18 CPU cores</span><span>40-core GPU</span><span>128 GB memory, shared</span></div></div>' +
        '<div class="zone-b">' + nodeBtn("router") + nodeBtn("models") + nodeBtn("media") + nodeBtn("site") + '</div>' +
        '<div class="mempool" aria-label="128 GB of memory: up to 100 GB for models and jobs, the rest for macOS"><div class="mp-m" style="flex:100"><span>up to 100 GB: models and jobs</span></div><div class="mp-o" style="flex:28"><span>macOS</span></div></div>' +
      '</div>' +
      '<div class="link"><span class="vline" aria-hidden="true"></span><span class="linknote">the same address, over the internet</span><span class="vline" aria-hidden="true"></span></div>' +
      '<div class="zone z-browser"><div class="zone-h"><b>Any browser</b><small>yours, right now</small></div>' +
        '<div class="zone-b one">' + nodeBtn("page") + '</div></div>' +
    '</div><div class="explain" id="map-out"></div>';
  root.insertAdjacentHTML("beforeend", html);
  function show(id, scroll) {
    var n = NODES.filter(function (x) { return x.id === id; })[0];
    var out = $("#map-out", root);
    out.innerHTML = '<h3>' + esc(n.label) + '</h3><p>' + esc(n.text) + '</p><p class="muted small"><b>Where it lives:</b> ' + esc(n.where) + '</p><p class="muted small"><b>Where to see it:</b> ' + esc(n.see) + '</p>';
    root.querySelectorAll(".node").forEach(function (b) { b.classList.toggle("on", b.dataset.v === id); });
    root.querySelectorAll(".zone").forEach(function (z) { z.classList.toggle("lit", z.contains(root.querySelector('.node.on'))); });
    if (scroll && window.innerWidth < 760 && out.scrollIntoView) out.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  root.addEventListener("click", function (e) { var b = e.target.closest(".node"); if (b) show(b.dataset.v, true); });
  show("router", false);
}

// ───────────────────────── 2. follow a request ─────────────────────────
var STEPS = [
  { stage: 0, t: "You press enter", p: "OpenCode sends the whole conversation to the host through the Tailscale tunnel. A long agent session sends a lot of text every time, which is why request sizes matter later." },
  { stage: 1, t: "The key is checked", p: "The router looks at your key. A wrong or removed key gets an immediate error (HTTP 401); a key that may not use that model gets a 403. Some models and the image, video and 3D tools are restricted to certain keys." },
  { stage: 2, t: "The router sizes the request", p: "It guesses the number of tokens (roughly one per 2.8 characters, on purpose a little pessimistic) and adds room for the answer. Memory needed ≈ the model’s weights if it is not loaded yet, plus a “conversation memory” (KV cache) that grows with every token." },
  { stage: 3, t: "You wait your turn", p: "Requests are served strictly first-in first-out; nobody can skip ahead. While you wait the router keeps the connection alive, so the client shows “queued” instead of failing. It gives up after an hour." },
  { stage: 4, t: "Memory is made ready", p: "If the model is not loaded, it is started (seconds to a minute). If the budget is too full, the router stops the least-recently-used idle model first. The biggest model today, Qwen4 OpenUncensored 8-bit, takes about 68 GB, so loading it usually means the other idle models are stopped first." },
  { stage: 5, t: "The model reads, then writes", p: "First it reads your prompt (“prefill”), which is quick if the same conversation was read a moment ago and cached. Then it writes the answer one token at a time (“decode”), and each token is passed back to you as soon as it exists." },
  { stage: 6, t: "Memory is released and the request is logged", p: "The conversation memory is freed and the next request in line can start. One log line records who (as initials on the site), which model, how big, how long it waited and how fast it ran. That is where the Usage tab comes from." }
];
var STAGES = ["Your machine", "Key check", "Size estimate", "Queue", "Memory", "Model", "Log"];
function initJourney(root) {
  var i = 0, timer = null;
  root.insertAdjacentHTML("beforeend",
    '<div class="stages" id="stages">' + STAGES.map(function (s, k) { return '<span class="stage" data-i="' + k + '">' + esc(s) + '</span>'; }).join("") + '</div>' +
    '<div class="explain" id="step-out"></div>' +
    '<div class="pick"><button type="button" class="chip" id="step-prev">Back</button><button type="button" class="chip on" id="step-next">Next step</button><button type="button" class="chip" id="step-play">Play</button></div>');
  function draw() {
    var s = STEPS[i];
    root.querySelectorAll(".stage").forEach(function (el, k) { el.classList.toggle("on", k === s.stage); el.classList.toggle("done", k < s.stage); });
    $("#step-out", root).innerHTML = '<h3>' + (i + 1) + '. ' + esc(s.t) + '</h3><p>' + esc(s.p) + '</p>';
    $("#step-prev", root).disabled = i === 0;
    $("#step-next", root).textContent = i === STEPS.length - 1 ? "Start over" : "Next step";
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; $("#step-play", root).textContent = "Play"; } }
  function next() { i = (i + 1) % STEPS.length; draw(); }
  $("#step-prev", root).addEventListener("click", function () { stop(); if (i > 0) { i--; draw(); } });
  $("#step-next", root).addEventListener("click", function () { stop(); next(); });
  $("#step-play", root).addEventListener("click", function () {
    if (timer) { stop(); return; }
    $("#step-play", root).textContent = "Pause";
    timer = setInterval(function () { if (i === STEPS.length - 1) { stop(); return; } next(); }, 3800);
  });
  draw();
}

// ───────────────────────── 3. the memory budget ─────────────────────────
function initMemory(root) {
  var timers = [], S;
  var CHAT_MS = 2600, LOAD_MS = 1600;
  root.insertAdjacentHTML("beforeend",
    '<div class="membar" id="membar" role="img" aria-label="Memory budget"></div>' +
    '<div class="memnote" id="memnote"></div>' +
    '<div class="two"><div><div class="label">Waiting in line</div><div id="memq" class="qchips"></div></div>' +
    '<div><div class="label">What the router just did</div><ul id="memlog" class="log"></ul></div></div>' +
    '<div class="pick"><span class="plabel">Try a story</span>' +
      '<button type="button" class="chip" data-story="small">Friends share small models</button>' +
      '<button type="button" class="chip" data-story="big">The big model arrives</button>' +
      '<button type="button" class="chip" data-story="image">Image while chatting</button>' +
      '<button type="button" class="chip" data-story="reset">Reset</button></div>' +
    '<div class="pick" id="mem-models"></div>' +
    '<div class="pick" id="mem-jobs"></div>' +
    '<div class="pick"><span class="plabel">Conversation size</span>' +
      '<button type="button" class="chip on" data-size="2000">Short (2k tokens)</button>' +
      '<button type="button" class="chip" data-size="64000">Long (64k tokens)</button></div>' +
    '<div class="foot">Time is sped up: a chat takes about 3 s here, an image job 4 s, 3D 6 s and video 9 s. In real life they take seconds, about half a minute, a couple of minutes and hours. Sizes are the real memory estimates from the host’s config.</div>');
  $("#mem-models", root).innerHTML = '<span class="plabel">Send a request to</span>' + MODELS.map(function (m) {
    return '<button type="button" class="chip m" data-model="' + m.k + '"><i class="sw" style="background:' + m.color + '"></i>' + esc(m.name) + '</button>';
  }).join("");
  $("#mem-jobs", root).innerHTML = '<span class="plabel">Or start a job</span>' + Object.keys(JOBS).map(function (k) {
    return '<button type="button" class="chip j" data-job="' + k + '">' + JOBS[k].name + ' · ' + JOBS[k].gb + ' GB</button>';
  }).join("");

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  // The fast lane (FAST in MODELS) starts loaded and behaves like the router's: it is never
  // stopped for idling, its requests may skip the line into memory the front one does not
  // need, it is stopped first when that alone makes room, and it comes back afterwards.
  var FAST = MODELS.filter(function (m) { return m.fast; })[0];
  function reset() {
    clearTimers();
    S = { res: FAST ? [{ k: FAST.k, last: 0, busy: 0, loading: false }] : [], run: [], q: [], log: [], id: 0, tokens: 2000 };
    draw();
  }
  function used() {
    return S.res.reduce(function (a, r) { return a + BY[r.k].base; }, 0) + S.run.reduce(function (a, r) { return a + r.gb; }, 0);
  }
  function note(msg) { S.log.unshift(msg); S.log = S.log.slice(0, 7); }
  function victim(exceptKey, need) {
    var c = S.res.filter(function (r) { return r.busy === 0 && !r.loading && r.k !== exceptKey; });
    var fast = c.filter(function (r) { return FAST && r.k === FAST.k; })[0];
    var others = c.filter(function (r) { return r !== fast; });
    if (fast && used() - FAST.base + need <= BUDGET) return fast;   // that alone makes room
    if (!others.length) return null;
    return others.reduce(function (a, b) { return a.last <= b.last ? a : b; });
  }
  function headNeed() {
    var h = S.q[0];
    if (!h) return 0;
    if (h.job) return JOBS[h.job].gb;
    var m = BY[h.model], r = S.res.filter(function (x) { return x.k === h.model; })[0];
    return kvGb(h.tokens, m) + (r ? 0 : m.base);
  }
  function fastJump() {
    // the first fast-lane request behind the front one, if it fits beside what the front needs
    if (!FAST) return false;
    var r = S.res.filter(function (x) { return x.k === FAST.k && !x.loading; })[0];
    if (!r) return false;
    for (var i = 1; i < S.q.length; i++) {
      if (S.q[i].model === FAST.k) {
        var need = kvGb(S.q[i].tokens, FAST);
        if (used() + headNeed() + need > BUDGET) return false;
        var h = S.q.splice(i, 1)[0];
        note(FAST.name + " skipped the line");
        admit(h, r, need);
        return true;
      }
    }
    return false;
  }
  function reloadFast() {
    if (!FAST || S.q.length || S.res.some(function (x) { return x.k === FAST.k; })) return;
    if (used() + FAST.base + 8 > BUDGET) return;
    S.res.push({ k: FAST.k, last: 0, busy: 0, loading: true });
    note("Reloaded the fast lane (" + gb(FAST.base) + ")");
    later(function () { S.res.forEach(function (x) { if (x.k === FAST.k) x.loading = false; }); draw(); }, LOAD_MS);
  }
  function pump() {
    var guard = 0;
    while (S.q.length && guard++ < 50) {
      var h = S.q[0], need, r, who;
      if (h.job) { need = JOBS[h.job].gb; who = JOBS[h.job].name; }
      else {
        var m = BY[h.model]; r = S.res.filter(function (x) { return x.k === h.model; })[0];
        need = kvGb(h.tokens, m) + (r ? 0 : m.base); who = m.name;
      }
      if (used() + need <= BUDGET) { S.q.shift(); admit(h, r, need); continue; }
      if (fastJump()) continue;
      var v = victim(h.job ? "" : h.model, need);
      if (!v) break;                                   // everything left is busy: keep waiting
      S.res.splice(S.res.indexOf(v), 1);
      note("Stopped " + BY[v.k].name + (FAST && v.k === FAST.k ? " (the fast lane steps aside first)" : " (idle)") + " to make room for " + who);
    }
    reloadFast();
    draw();
  }
  function admit(h, r, need) {
    var id = ++S.id;
    if (h.job) {
      S.run.push({ id: id, gb: need, job: h.job });
      note(JOBS[h.job].name + " holds " + need + " GB");
      later(function () { finish(id, null); }, JOBS[h.job].ms);
      return;
    }
    var m = BY[h.model], kv = kvGb(h.tokens, m), ms = CHAT_MS;
    if (!r) { r = { k: h.model, last: Date.now(), busy: 0, loading: true }; S.res.push(r); ms += LOAD_MS; note("Loaded " + m.name + " (" + gb(m.base) + ")"); later(function () { r.loading = false; draw(); }, LOAD_MS); }
    r.busy++; r.last = Date.now();
    S.run.push({ id: id, gb: kv, model: h.model });
    note(m.name + " answers (conversation memory " + gb(kv) + ")");
    later(function () { finish(id, r); }, ms);
  }
  function finish(id, r) {
    var i = S.run.map(function (x) { return x.id; }).indexOf(id);
    if (i < 0) return;
    var item = S.run.splice(i, 1)[0];
    if (r) { r.busy--; r.last = Date.now(); }
    else note(JOBS[item.job].name + " finished, memory freed");
    pump();
  }
  function ask(k) { S.q.push({ model: k, tokens: S.tokens }); pump(); }
  function job(k) { S.q.push({ job: k }); pump(); }

  function draw() {
    var parts = [];
    S.res.forEach(function (r) {
      var m = BY[r.k];
      var label = m.fast ? "Fast lane" : m.base >= 15 ? (m.k === "flashnext" ? "Flash-Next" : m.k === "sushi" ? "Uncensored" : m.name.replace("Qwen", "Q").replace(" 2 Mini", "")) : "";
      parts.push('<div class="seg-m' + (r.loading ? " ld" : "") + (m.fast ? " fast" : "") + '" style="width:' + m.base / BUDGET * 100 + '%;background:' + m.color + '" title="' + esc(m.name) + (m.fast ? ", always loaded" : "") + '"><span>' + esc(label) + '</span></div>');
      S.run.filter(function (x) { return x.model === r.k; }).forEach(function (x) {
        parts.push('<div class="seg-m kv" style="width:' + x.gb / BUDGET * 100 + '%;background:' + m.color + '" title="conversation memory"></div>');
      });
    });
    S.run.filter(function (x) { return x.job; }).forEach(function (x) {
      parts.push('<div class="seg-m lease" style="width:' + x.gb / BUDGET * 100 + '%" title="' + esc(JOBS[x.job].name) + '"><span>' + esc(JOBS[x.job].name.replace(" job", "")) + '</span></div>');
    });
    $("#membar", root).innerHTML = parts.join("");
    var u = used();
    $("#memnote", root).innerHTML = '<b>' + gb(u) + '</b> of ' + BUDGET + ' GB reserved · <b>' + gb(Math.max(0, BUDGET - u)) + '</b> free' +
      '<span class="key"><i class="sw" style="background:var(--muted)"></i>model weights <i class="sw kvsw"></i>conversation memory <i class="sw leasesw"></i>media job' +
      (FAST ? ' <i class="sw fastsw" style="background:' + FAST.color + '"></i>fast lane, always loaded' : '') + '</span>';
    $("#memq", root).innerHTML = S.q.length ? S.q.map(function (h, i) {
      return '<span class="qchip">#' + (i + 1) + ' ' + esc(h.job ? JOBS[h.job].name : BY[h.model].name) + '</span>';
    }).join("") : '<span class="muted small">nobody waiting</span>';
    $("#memlog", root).innerHTML = S.log.length ? S.log.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") : '<li class="muted">Send a request to begin.</li>';
  }
  var stories = {
    small: [["inkling", 0], ["qwen4ou", 700], ["inkling", 1400]],
    big: [["inkling", 0], ["qwen4ou", 800], ["qwen4ou8", 4200]],
    image: [["qwen4ou", 0], ["job:image", 5200], ["qwen4ou", 10500]]
  };
  root.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.model) ask(b.dataset.model);
    else if (b.dataset.job) job(b.dataset.job);
    else if (b.dataset.size) {
      S.tokens = +b.dataset.size;
      root.querySelectorAll("[data-size]").forEach(function (x) { x.classList.toggle("on", x === b); });
    } else if (b.dataset.story) {
      if (b.dataset.story === "reset") { reset(); return; }
      reset();
      stories[b.dataset.story].forEach(function (s) {
        later(function () { if (s[0].indexOf("job:") === 0) job(s[0].slice(4)); else ask(s[0]); }, s[1]);
      });
    }
  });
  reset();
}

// ───────────────────────── 4. what a conversation costs ─────────────────────────
function initContext(root) {
  var cur = "qwen4ou";
  root.insertAdjacentHTML("beforeend",
    btnRow(MODELS.map(function (m) { return { v: m.k, label: esc(m.name), on: m.k === cur }; }), "m") +
    '<label class="slider"><span>Conversation length: <b id="ctx-n"></b> tokens <small id="ctx-w"></small></span><input id="ctx-r" type="range" min="0" max="100" value="40" aria-label="Conversation length"></label>' +
    '<div class="membar" id="ctx-bar" role="img" aria-label="Memory reserved"></div>' +
    '<div class="explain" id="ctx-out"></div>');
  function tokens(m) {                                       // log scale: 1k .. model's window
    var f = +$("#ctx-r", root).value / 100;
    return Math.round(Math.exp(Math.log(1000) + f * (Math.log(m.ctx) - Math.log(1000))) / 100) * 100;
  }
  function draw() {
    var m = BY[cur], n = tokens(m), kv = kvGb(n, m), tot = m.base + kv, left = BUDGET - tot;
    $("#ctx-n", root).textContent = n.toLocaleString("en-US");
    $("#ctx-w", root).textContent = "(about " + Math.round(n * 2.8 / 5).toLocaleString("en-US") + " words; this model’s limit is " + fmtWin(m.ctx) + ")";
    $("#ctx-bar", root).innerHTML =
      '<div class="seg-m" style="width:' + m.base / BUDGET * 100 + '%;background:' + m.color + '"><span>weights</span></div>' +
      '<div class="seg-m kv" style="width:' + kv / BUDGET * 100 + '%;background:' + m.color + '"></div>';
    var others = MODELS.filter(function (o) { return o.k !== cur && o.base <= left; }).map(function (o) { return o.name; });
    $("#ctx-out", root).innerHTML = '<p>Reserved for this request: <b>' + gb(tot) + '</b> = ' + gb(m.base) + ' for the model plus <b>' + gb(kv) + '</b> to remember the conversation.</p>' +
      '<p>That leaves <b>' + gb(left) + '</b> of the ' + BUDGET + ' GB budget. ' +
      (others.length ? 'Models that could still be loaded next to it: ' + esc(others.join(", ")) + '.' : 'No other chat model fits next to it.') + '</p>' +
      '<p class="muted small">Why it grows: the model keeps a few numbers for every token it has read, so it does not re-read the conversation to write each word. Longer conversations cost more, and a model with a big window cannot be allowed to reserve more than the whole budget, which is why the retired Flash-Next was limited to 96k.</p>';
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    cur = b.dataset.v;
    root.querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("on", x === b); });
    draw();
  });
  $("#ctx-r", root).addEventListener("input", draw);
  draw();
}

// ───────────────────────── 5. how long until the first word ─────────────────────────
function initSpeed(root) {
  var cur = "qwen4ou";
  root.insertAdjacentHTML("beforeend",
    btnRow(MODELS.map(function (m) { return { v: m.k, label: esc(m.name), on: m.k === cur }; }), "m") +
    '<label class="slider"><span>Conversation so far: <b id="sp-n"></b> tokens</span><input id="sp-r" type="range" min="0" max="100" value="55" aria-label="Conversation length"></label>' +
    '<label class="check"><input type="checkbox" id="sp-c"> This is a follow-up: the same conversation was read a moment ago</label>' +
    '<div class="two" id="sp-out"></div>' +
    '<div class="foot">Estimates from our 2026-12-02 benchmark (prompt reading speed measured at 8k and 128k tokens, writing speed after a short prompt). Real speed also depends on what else the Mac is doing.</div>');
  function speed(m, n) {
    var lo = Math.log(8000), hi = Math.log(128000), t = Math.min(1, Math.max(0, (Math.log(Math.max(n, 1)) - lo) / (hi - lo)));
    return Math.exp(Math.log(m.pre[0]) + t * (Math.log(m.pre[1]) - Math.log(m.pre[0])));
  }
  function draw() {
    var m = BY[cur], f = +$("#sp-r", root).value / 100;
    var n = Math.round(Math.exp(Math.log(1000) + f * (Math.log(Math.min(m.ctx, 131072)) - Math.log(1000))) / 100) * 100;
    var cached = $("#sp-c", root).checked, sp = speed(m, n);
    var cold = n / sp, first = cached ? 0.3 + 300 / sp : cold;
    var answer = 700 / m.dec;
    $("#sp-n", root).textContent = n.toLocaleString("en-US");
    $("#sp-out", root).innerHTML =
      '<div class="kpi"><div class="label">First word after</div><div class="value">≈ ' + fmtSec(first) + '</div><div class="sub">' +
        (cached ? 'only the new part is read' : 'reading ' + n.toLocaleString("en-US") + ' tokens at about ' + Math.round(sp).toLocaleString("en-US") + ' per second') + '</div></div>' +
      '<div class="kpi"><div class="label">Then a 500-word answer</div><div class="value">≈ ' + fmtSec(answer) + '</div><div class="sub">about ' + m.dec + ' tokens per second</div></div>';
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    cur = b.dataset.v;
    root.querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("on", x === b); });
    draw();
  });
  $("#sp-r", root).addEventListener("input", draw);
  $("#sp-c", root).addEventListener("change", draw);
  draw();
}

var started = false;
window.MtplxLearn = {
  start: function () {
    if (started) return; started = true;
    initMap($("#learn-map"));
    initJourney($("#learn-journey"));
    initMemory($("#learn-memory"));
    initContext($("#learn-context"));
    initSpeed($("#learn-speed"));
  }
};
})();
