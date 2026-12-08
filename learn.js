/* "How it works" tab: small interactive explainers. Everything here runs in the
   browser from numbers copied out of the host's configs and the 2026-12-02
   benchmark (see mtplx-host/README.md). They are teaching approximations, not
   live data: if the host's configs change, update the tables below.
   Started lazily by index.html the first time the tab is opened.
   i18n: translatable table fields are [English, 中文] pairs read at draw time
   via T(); inline strings use L() directly (see i18n.js). */
(function () {
"use strict";

var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) {
  return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
};
var L = window.MtplxI18n.L, isZh = window.MtplxI18n.isZh;
// Read an [English, 中文] pair NOW (at draw time), so a language switch re-renders it.
var T = function (v) { return L(v[0], v[1]); };
var fmtTok = function (n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(n); };
// context windows are binary "k" (96k = 98,304 tokens), as in the configs and docs
var fmtWin = function (n) { return Math.round(n / 1024) + "k"; };
var fmtSec = function (s) {
  var ms = L(" ms", " 毫秒"), sec = L(" s", " 秒"), min = L(" min", " 分钟");
  if (s < 1) return Math.round(s * 1000) + ms;
  if (s < 60) return (s < 10 ? s.toFixed(1) : Math.round(s)) + sec;
  var m = Math.floor(s / 60), r = Math.round(s % 60);
  return m + min + (r ? " " + r + sec : "");
};
var gb = function (n) { return (Math.round(n * 10) / 10).toFixed(1) + " GB"; };

// base = GB a loaded model takes under load, kib = extra KiB per token of conversation
// (BASE_GB / KV_KIB / CONTEXT_WINDOW in the host's model-config), pre = prompt tokens
// read per second at 8k and 128k tokens, dec = tokens written per second.
var MODELS = [
  { k: "inkling",   name: "Inkling 2 Mini",       base: 34.5, kib: 41,  ctx: 196608, color: "var(--m-inkling)",   pre: [2322, 1817], dec: 120 },
  { k: "qwen4",     name: "Qwen4 35B-A3B",                  base: 58, kib: 45, ctx: 458752, color: "var(--m-qwen4)",    pre: [5470, 3880], dec: 202.7 },
  { k: "qwen4ou",   name: "Qwen4 35B-A3B OpenUncensored",   base: 56, kib: 45, ctx: 458752, color: "var(--m-qwen4ou)",  pre: [5662, 4339], dec: 202.1 },
  { k: "qwen4ou8",  name: "Qwen4 35B-A3B OpenUncensored 8-bit", base: 68, kib: 48, ctx: 458752, color: "var(--m-qwen4ou8)", pre: [2184, 3237], dec: 193.0 },
  { k: "qwen35u",   name: "Qwen3.5 9B Uncensored (fast lane)", base: 9, kib: 32, ctx: 65536, color: "var(--m-qwen35u)", pre: [3685, 1685], dec: 101.3, fast: true }
];
var BY = {}; MODELS.forEach(function (m) { BY[m.k] = m; });
var BUDGET = 100;
var JOBS = {
  image: { name: ["Image job", "图像任务"], short: ["Image", "图像"], gb: 52, ms: 4000 },
  "3d":  { name: ["3D job", "3D 任务"],    short: ["3D", "3D"],    gb: 34, ms: 6000 },
  video: { name: ["Video job", "视频任务"], short: ["Video", "视频"], gb: 92, ms: 9000 }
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
  { id: "you", zone: "you", label: ["OpenCode + tools", "OpenCode + 工具"], sub: ["your editor and agent", "你的编辑器和智能体"],
    where: ["Your computer: a Mac or Windows machine, wherever you are.", "你的电脑：Mac 或 Windows 都可以，在哪里都行。"],
    text: ["Your editor or agent runs here, with your files. The installer also adds three tools to it (image, video and 3D generation). When it needs a model it sends the conversation so far (every earlier message plus tool results) to the host. Your files never leave your computer; only the text of the conversation and the tokens that come back travel.",
           "你的编辑器或智能体在这里运行，你的文件也在这里。安装脚本还会给它加上三个工具（图像、视频和 3D 生成）。需要用模型时，它会把目前为止的对话（之前的每条消息，加上工具返回的结果）发给主机。你的文件从不离开你的电脑，在网络上传输的只有对话文本和模型返回的 token。"],
    see: ["Not visible on this site, by design.", "出于设计考虑，本站不显示这部分。"] },
  { id: "net", zone: "net", label: ["Tailscale + Funnel", "Tailscale + Funnel"], sub: ["the road between", "中间的连接"],
    where: ["Between your computer and the host. The host has a fixed HTTPS address on Tailscale’s network.", "位于你的电脑和主机之间。主机在 Tailscale 网络上有一个固定的 HTTPS 地址。"],
    text: ["Tailscale gives the host a stable HTTPS address and encrypted connections from invited machines. The host is also published through Tailscale Funnel, so that address works from anywhere on the internet; that is how this page and clients outside the private network reach it. The real protection is your API key: a model request without a valid key is turned away (HTTP 401) before it reaches any model. If the client says “NeedsLogin” or “Could not connect”, the connection is the first place to look.",
           "Tailscale 为主机提供一个稳定的 HTTPS 地址，并为受邀设备提供加密连接。主机还通过 Tailscale Funnel 对外发布，所以在互联网上任何地方都能访问这个地址；这个页面和私有网络之外的客户端就是这样连上主机的。真正起保护作用的是密钥：没有有效密钥的模型请求，在到达任何模型之前就会被拒绝（HTTP 401）。如果客户端提示 “NeedsLogin” 或 “Could not connect”，首先要检查的就是这段连接。"],
    see: ["Client Setup tab: step 3 and Troubleshooting.", "“客户端设置”页：第 3 步和“故障排查”。"] },
  { id: "router", zone: "host", label: ["Router", "路由器"], sub: ["the front desk", "总服务台"],
    where: ["The host, as one always-running program.", "主机上一个一直在运行的程序。"],
    text: ["Every model request goes through it. It checks your key, estimates how much memory the request will need, lines requests up first-in first-out, starts the right model if it is not running, stops idle ones to make room, passes the answer back as it is written, and writes one log line with timings and sizes.",
           "所有模型请求都要经过它。它会检查你的密钥，估算请求需要多少内存，按先来后到排队；需要的模型没在运行就启动它，空间不够就停掉闲置的模型；模型一边生成，它一边把回答传回给你；最后记下一行日志，包含耗时和请求大小。"],
    see: ["Live tab: queue, active requests and memory. Usage tab: time spent waiting in line.", "“实时状态”页：队列、进行中的请求和内存。“用量统计”页：排队等待时间。"] },
  { id: "models", zone: "host", label: ["Chat models", "聊天模型"], sub: ["six language models", "六个语言模型"],
    where: ["The host: each model is its own server process holding its weights in the Mac’s memory.", "在主机上：每个模型都是一个独立的服务进程，模型权重放在 Mac 的内存里。"],
    text: ["The Mac’s 128 GB is shared between its CPU and GPU, and the router lets models use up to a 100 GB budget, so only some models fit at once. They are started when a request needs them. An idle model is stopped after 2 hours, or sooner if another model needs its memory.",
           "Mac 的 128 GB 内存由 CPU 和 GPU 共用，路由器最多允许模型使用 100 GB，所以同一时间只能装下其中几个模型。有请求需要时才启动模型，闲置 2 小时后自动停止；如果其他模型需要它的内存，会更早停掉。"],
    see: ["Live tab: Models table. Usage tab: Models.", "“实时状态”页：模型表格。“用量统计”页：模型。"] },
  { id: "media", zone: "host", label: ["Image, video, 3D", "图像、视频、3D"], sub: ["slow, memory-hungry jobs", "耗时长、占内存多的任务"],
    where: ["The host: separate job services that run on the Mac’s GPU, one job at a time.", "在主机上：几个独立的任务服务，在 Mac 的 GPU 上运行，一次只处理一个任务。"],
    text: ["These are jobs, not chats: you submit one, wait, and download a file. They need a lot of memory for a while (tens of GB), so each asks the router for a memory lease first. The router stops idle chat models to make room, and chat requests wait while a lease holds the memory. While a job is still waiting for its lease, chats go first: for up to 3 minutes it waits behind queued chats and does not stop a chat model that answered in the last 30 seconds.",
           "它们是任务，不是聊天：提交之后等它完成，再下载生成的文件。它们需要在一段时间内占用大量内存（几十 GB），所以每个任务都要先向路由器申请内存预留。路由器会停掉闲置的聊天模型来腾出空间；在预留占用内存期间，聊天请求需要排队等待。任务还在等待预留时，聊天先走：最多 3 分钟内，它排在已在排队的聊天后面，也不会停掉 30 秒内刚回答过的聊天模型。"],
    see: ["Live tab: the last three rows of the Models table.", "“实时状态”页：模型表格的最后三行。"] },
  { id: "site", zone: "host", label: ["Website server + data jobs", "网站服务器 + 数据任务"], sub: ["feeds this page", "为这个页面提供数据"],
    where: ["The host: a small file server and two scheduled jobs.", "在主机上：一个小型文件服务器和两个定时任务。"],
    text: ["One job copies the router’s state to a file every minute, another rolls the logs up into usage numbers every hour, and the file server hands them (and this page) out. A third job pulls updated page code from GitHub every ten minutes. People appear as initials, and nothing here can change how the models behave.",
           "一个任务每分钟把路由器的状态写入文件，另一个每小时把日志汇总成用量统计，文件服务器负责把它们（以及这个页面）提供给浏览器。还有第三个任务每十分钟从 GitHub 拉取最新的页面代码。页面上的用户只显示姓名首字母，这部分也无法改变模型的任何行为。"],
    see: ["Live and Usage tabs.", "“实时状态”和“用量统计”页。"] },
  { id: "page", zone: "browser", label: ["This page", "这个页面"], sub: ["runs in your browser", "在你的浏览器里运行"],
    where: ["Your browser, right now. It can be any device, including your phone.", "就是你现在用的浏览器，任何设备都可以，包括手机。"],
    text: ["The page is plain HTML and JavaScript. Your browser downloads it from the host, then fetches the status and stats files and draws everything you see, including the little simulations on this tab. It only reads; it cannot change anything on the server.",
           "这个页面只是普通的 HTML 和 JavaScript。浏览器从主机下载它，再获取状态和统计文件，绘制出你看到的所有内容，包括这一页里的小模拟。它只读取数据，无法改动服务器上的任何东西。"],
    see: ["You are looking at it.", "你正在看的就是它。"] }
];
function nodeBtn(id) {
  var n = NODES.filter(function (x) { return x.id === id; })[0];
  return '<button type="button" class="node" data-v="' + n.id + '"><b>' + esc(T(n.label)) + '</b><small>' + esc(T(n.sub)) + '</small></button>';
}
function initMap(root) {
  var html =
    '<div class="zones">' +
      '<div class="zone z-you"><div class="zone-h"><b>' + esc(L("Your computer", "你的电脑")) + '</b><small>' + esc(L("a friend’s Mac or Windows machine", "朋友的 Mac 或 Windows 电脑")) + '</small></div>' +
        '<div class="zone-b one">' + nodeBtn("you") + '</div></div>' +
      '<div class="link"><span class="vline" aria-hidden="true"></span>' + nodeBtn("net") + '<span class="vline" aria-hidden="true"></span></div>' +
      '<div class="zone z-host"><div class="zone-h"><b>' + esc(L("The host", "主机")) + '</b><small>a MacBook Pro · Apple M5 Max</small>' +
        '<div class="specs"><span>' + esc(L("18 CPU cores", "18 个 CPU 核心")) + '</span><span>' + esc(L("40-core GPU", "40 核 GPU")) + '</span><span>' + esc(L("128 GB memory, shared", "128 GB 共享内存")) + '</span></div></div>' +
        '<div class="zone-b">' + nodeBtn("router") + nodeBtn("models") + nodeBtn("media") + nodeBtn("site") + '</div>' +
        '<div class="mempool" aria-label="' + esc(L("128 GB of memory: up to 100 GB for models and jobs, the rest for macOS", "128 GB 内存：最多 100 GB 用于模型和任务，其余留给 macOS")) + '"><div class="mp-m" style="flex:100"><span>' + esc(L("up to 100 GB: models and jobs", "最多 100 GB：模型和任务")) + '</span></div><div class="mp-o" style="flex:28"><span>macOS</span></div></div>' +
      '</div>' +
      '<div class="link"><span class="vline" aria-hidden="true"></span><span class="linknote">' + esc(L("the same address, over the internet", "同一个地址，通过互联网访问")) + '</span><span class="vline" aria-hidden="true"></span></div>' +
      '<div class="zone z-browser"><div class="zone-h"><b>' + esc(L("Any browser", "任何浏览器")) + '</b><small>' + esc(L("yours, right now", "就是你现在用的这个")) + '</small></div>' +
        '<div class="zone-b one">' + nodeBtn("page") + '</div></div>' +
    '</div><div class="explain" id="map-out"></div>';
  root.insertAdjacentHTML("beforeend", html);
  function show(id, scroll) {
    var n = NODES.filter(function (x) { return x.id === id; })[0];
    var out = $("#map-out", root);
    out.innerHTML = '<h3>' + esc(T(n.label)) + '</h3><p>' + esc(T(n.text)) + '</p><p class="muted small"><b>' + esc(L("Where it lives:", "运行位置：")) + '</b> ' + esc(T(n.where)) + '</p><p class="muted small"><b>' + esc(L("Where to see it:", "在本站哪里看：")) + '</b> ' + esc(T(n.see)) + '</p>';
    root.querySelectorAll(".node").forEach(function (b) { b.classList.toggle("on", b.dataset.v === id); });
    root.querySelectorAll(".zone").forEach(function (z) { z.classList.toggle("lit", z.contains(root.querySelector('.node.on'))); });
    if (scroll && window.innerWidth < 760 && out.scrollIntoView) out.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  root.addEventListener("click", function (e) { var b = e.target.closest(".node"); if (b) show(b.dataset.v, true); });
  show("router", false);
}

// ───────────────────────── 2. follow a request ─────────────────────────
var STEPS = [
  { stage: 0, t: ["You press enter", "你按下回车"], p: ["OpenCode sends the whole conversation to the host through the Tailscale tunnel. A long agent session sends a lot of text every time, which is why request sizes matter later.", "OpenCode 通过 Tailscale 把整段对话发送给主机。智能体会话很长时，每次都要发送大量文本，所以请求的大小在后面的步骤里很关键。"] },
  { stage: 1, t: ["The key is checked", "检查密钥"], p: ["The router looks at your key. A wrong or removed key gets an immediate error (HTTP 401); a key that may not use that model gets a 403. Some models and the image, video and 3D tools are restricted to certain keys.", "路由器检查你的密钥。密钥错误或已被删除，会立即返回错误（HTTP 401）；密钥没有使用该模型的权限，会返回 403。有些模型以及图像、视频、3D 工具只对特定的密钥开放。"] },
  { stage: 2, t: ["The router sizes the request", "路由器估算请求大小"], p: ["It guesses the number of tokens (roughly one per 2.8 characters, deliberately a little high) and adds room for the answer. Memory needed ≈ the model’s weights if it is not loaded yet, plus a “conversation memory” (KV cache) that grows with every token.", "它会估算 token 数（大约每 2.8 个字符算一个 token，故意估得偏多一些），再为回答留出空间。所需内存 ≈ 模型权重（如果还没加载），再加上一块随 token 增加而增长的“对话记忆”（KV 缓存）。"] },
  { stage: 3, t: ["You wait your turn", "排队等待"], p: ["Requests are served strictly first-in first-out; nobody can skip ahead. While you wait the router keeps the connection alive, so the client shows “queued” instead of failing. It gives up after an hour.", "请求严格按先来后到处理，谁也不能插队。等待期间，路由器会保持连接，所以客户端显示的是“排队中”，而不是报错。最多等一小时。"] },
  { stage: 4, t: ["The model is made ready", "准备好模型"], p: ["If the model is not loaded, it is started (seconds to a minute). If the budget is too full, the router stops the least-recently-used idle model first. The biggest model today, Qwen4 OpenUncensored 8-bit, takes about 68 GB, so loading it usually means the other idle models are stopped first.", "如果模型还没加载，就先启动它（几秒到一分钟）。如果预算不够，路由器会先停掉最久没用的闲置模型。目前最大的模型 Qwen4 OpenUncensored 8-bit 约占 68 GB，所以加载它时通常要先停掉其他闲置模型。"] },
  { stage: 5, t: ["The model reads, then writes", "模型先读后写"], p: ["First it reads your prompt (“prefill”), which is quick if the same conversation was read a moment ago and cached. Then it writes the answer one token at a time (“decode”), and each token is passed back to you as soon as it is written.", "它先读取你的提示词（“预填充”）；如果同一段对话刚刚读过、还有缓存，这一步会很快。然后它一个 token 一个 token 地写出回答（“解码”），每生成一个 token 就立即传回给你。"] },
  { stage: 6, t: ["Memory is released and the request is logged", "释放内存并记录日志"], p: ["The conversation memory is freed and the next request in line can start. One log line records who (as initials on the site), which model, how big, how long it waited and how fast it ran. That is where the Usage tab comes from.", "对话记忆被释放，队列里的下一个请求就可以开始了。一行日志记下用户（本站只显示姓名首字母）、模型、请求大小、等待时长和运行速度。“用量统计”页的数据就来自这里。"] }
];
var STAGES = [["Your machine", "你的电脑"], ["Key check", "检查密钥"], ["Size estimate", "估算大小"], ["Queue", "排队"], ["Memory", "内存"], ["Model", "模型"], ["Log", "日志"]];
function initJourney(root) {
  var i = 0, timer = null;
  root.insertAdjacentHTML("beforeend",
    '<div class="stages" id="stages">' + STAGES.map(function (s, k) { return '<span class="stage" data-i="' + k + '">' + esc(T(s)) + '</span>'; }).join("") + '</div>' +
    '<div class="explain" id="step-out"></div>' +
    '<div class="pick"><button type="button" class="chip" id="step-prev">' + esc(L("Back", "上一步")) + '</button><button type="button" class="chip on" id="step-next">' + esc(L("Next step", "下一步")) + '</button><button type="button" class="chip" id="step-play">' + esc(L("Play", "播放")) + '</button></div>');
  function draw() {
    var s = STEPS[i];
    root.querySelectorAll(".stage").forEach(function (el, k) { el.classList.toggle("on", k === s.stage); el.classList.toggle("done", k < s.stage); });
    $("#step-out", root).innerHTML = '<h3>' + (i + 1) + '. ' + esc(T(s.t)) + '</h3><p>' + esc(T(s.p)) + '</p>';
    $("#step-prev", root).disabled = i === 0;
    $("#step-next", root).textContent = i === STEPS.length - 1 ? L("Start over", "重新开始") : L("Next step", "下一步");
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; $("#step-play", root).textContent = L("Play", "播放"); } }
  function next() { i = (i + 1) % STEPS.length; draw(); }
  $("#step-prev", root).addEventListener("click", function () { stop(); if (i > 0) { i--; draw(); } });
  $("#step-next", root).addEventListener("click", function () { stop(); next(); });
  $("#step-play", root).addEventListener("click", function () {
    if (timer) { stop(); return; }
    $("#step-play", root).textContent = L("Pause", "暂停");
    timer = setInterval(function () { if (i === STEPS.length - 1) { stop(); return; } next(); }, 3800);
  });
  draw();
}

// ───────────────────────── 3. the memory budget ─────────────────────────
function initMemory(root) {
  var timers = [], S;
  var CHAT_MS = 2600, LOAD_MS = 1600;
  root.insertAdjacentHTML("beforeend",
    '<div class="membar" id="membar" role="img" aria-label="' + esc(L("Memory budget", "内存预算")) + '"></div>' +
    '<div class="memnote" id="memnote"></div>' +
    '<div class="two"><div><div class="label">' + esc(L("Waiting in line", "排队等待")) + '</div><div id="memq" class="qchips"></div></div>' +
    '<div><div class="label">' + esc(L("What the router just did", "路由器刚刚做了什么")) + '</div><ul id="memlog" class="log"></ul></div></div>' +
    '<div class="pick"><span class="plabel">' + esc(L("Try a story", "试试这些场景")) + '</span>' +
      '<button type="button" class="chip" data-story="small">' + esc(L("Friends share small models", "朋友们共用小模型")) + '</button>' +
      '<button type="button" class="chip" data-story="big">' + esc(L("The big model arrives", "大模型来了")) + '</button>' +
      '<button type="button" class="chip" data-story="image">' + esc(L("Image while chatting", "边聊天边生成图片")) + '</button>' +
      '<button type="button" class="chip" data-story="reset">' + esc(L("Reset", "重置")) + '</button></div>' +
    '<div class="pick" id="mem-models"></div>' +
    '<div class="pick" id="mem-jobs"></div>' +
    '<div class="pick"><span class="plabel">' + esc(L("Conversation size", "对话长度")) + '</span>' +
      '<button type="button" class="chip on" data-size="2000">' + esc(L("Short (2k tokens)", "短（2k token）")) + '</button>' +
      '<button type="button" class="chip" data-size="64000">' + esc(L("Long (64k tokens)", "长（64k token）")) + '</button></div>' +
    '<div class="foot">' + esc(L("Time is sped up: a chat takes about 3 s here, an image job 4 s, 3D 6 s and video 9 s. In real life they take seconds, about half a minute, a couple of minutes and hours. Sizes are the real memory estimates from the host’s config.", "时间经过了加速：这里一次聊天约 3 秒，图像任务 4 秒，3D 6 秒，视频 9 秒；实际分别需要几秒、半分钟左右、几分钟和几个小时。内存大小用的是主机配置里的真实估算值。")) + '</div>');
  $("#mem-models", root).innerHTML = '<span class="plabel">' + esc(L("Send a request to", "发请求给")) + '</span>' + MODELS.map(function (m) {
    return '<button type="button" class="chip m" data-model="' + m.k + '"><i class="sw" style="background:' + m.color + '"></i>' + esc(m.name) + '</button>';
  }).join("");
  $("#mem-jobs", root).innerHTML = '<span class="plabel">' + esc(L("Or start a job", "或者启动一个任务")) + '</span>' + Object.keys(JOBS).map(function (k) {
    return '<button type="button" class="chip j" data-job="' + k + '">' + esc(T(JOBS[k].name)) + ' · ' + JOBS[k].gb + ' GB</button>';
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
        note(FAST.name + L(" skipped the line", " 插队了"));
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
    note(L("Reloaded the fast lane (", "重新加载了快速通道（") + gb(FAST.base) + ")");
    later(function () { S.res.forEach(function (x) { if (x.k === FAST.k) x.loading = false; }); draw(); }, LOAD_MS);
  }
  function pump() {
    var guard = 0;
    while (S.q.length && guard++ < 50) {
      var h = S.q[0], need, r, who;
      if (h.job) { need = JOBS[h.job].gb; who = T(JOBS[h.job].name); }
      else {
        var m = BY[h.model]; r = S.res.filter(function (x) { return x.k === h.model; })[0];
        need = kvGb(h.tokens, m) + (r ? 0 : m.base); who = m.name;
      }
      if (used() + need <= BUDGET) { S.q.shift(); admit(h, r, need); continue; }
      if (fastJump()) continue;
      var v = victim(h.job ? "" : h.model, need);
      if (!v) break;                                   // everything left is busy: keep waiting
      S.res.splice(S.res.indexOf(v), 1);
      note(L("Stopped ", "停止了 ") + BY[v.k].name +
        (FAST && v.k === FAST.k ? L(" (the fast lane steps aside first)", "（快速通道优先让出）") : L(" (idle)", "（闲置）")) +
        (isZh() ? "，为 " + who + " 腾出空间" : " to make room for " + who));
    }
    reloadFast();
    draw();
  }
  function admit(h, r, need) {
    var id = ++S.id;
    if (h.job) {
      S.run.push({ id: id, gb: need, job: h.job });
      note(T(JOBS[h.job].name) + L(" holds ", " 占用 ") + need + " GB");
      later(function () { finish(id, null); }, JOBS[h.job].ms);
      return;
    }
    var m = BY[h.model], kv = kvGb(h.tokens, m), ms = CHAT_MS;
    if (!r) { r = { k: h.model, last: Date.now(), busy: 0, loading: true }; S.res.push(r); ms += LOAD_MS; note(L("Loaded ", "加载了 ") + m.name + " (" + gb(m.base) + ")"); later(function () { r.loading = false; draw(); }, LOAD_MS); }
    r.busy++; r.last = Date.now();
    S.run.push({ id: id, gb: kv, model: h.model });
    note(m.name + L(" answers (conversation memory ", " 开始回答（对话记忆 ") + gb(kv) + ")");
    later(function () { finish(id, r); }, ms);
  }
  function finish(id, r) {
    var i = S.run.map(function (x) { return x.id; }).indexOf(id);
    if (i < 0) return;
    var item = S.run.splice(i, 1)[0];
    if (r) { r.busy--; r.last = Date.now(); }
    else note(T(JOBS[item.job].name) + L(" finished, memory freed", " 已完成，内存已释放"));
    pump();
  }
  function ask(k) { S.q.push({ model: k, tokens: S.tokens }); pump(); }
  function job(k) { S.q.push({ job: k }); pump(); }

  function draw() {
    var parts = [];
    S.res.forEach(function (r) {
      var m = BY[r.k];
      var label = m.fast ? L("Fast lane", "快速通道") : m.base >= 15 ? (m.k === "flashnext" ? "Flash-Next" : m.k === "sushi" ? "Uncensored" : m.name.replace("Qwen", "Q").replace(" 2 Mini", "")) : "";
      parts.push('<div class="seg-m' + (r.loading ? " ld" : "") + (m.fast ? " fast" : "") + '" style="width:' + m.base / BUDGET * 100 + '%;background:' + m.color + '" title="' + esc(m.name) + (m.fast ? esc(L(", always loaded", "，常驻内存")) : "") + '"><span>' + esc(label) + '</span></div>');
      S.run.filter(function (x) { return x.model === r.k; }).forEach(function (x) {
        parts.push('<div class="seg-m kv" style="width:' + x.gb / BUDGET * 100 + '%;background:' + m.color + '" title="' + esc(L("conversation memory", "对话记忆")) + '"></div>');
      });
    });
    S.run.filter(function (x) { return x.job; }).forEach(function (x) {
      parts.push('<div class="seg-m lease" style="width:' + x.gb / BUDGET * 100 + '%" title="' + esc(T(JOBS[x.job].name)) + '"><span>' + esc(T(JOBS[x.job].short)) + '</span></div>');
    });
    $("#membar", root).innerHTML = parts.join("");
    var u = used(), free = Math.max(0, BUDGET - u);
    $("#memnote", root).innerHTML =
      (isZh() ? "已预留 <b>" + gb(u) + "</b> / " + BUDGET + " GB · 空闲 <b>" + gb(free) + "</b>"
              : "<b>" + gb(u) + "</b> of " + BUDGET + " GB reserved · <b>" + gb(free) + "</b> free") +
      '<span class="key"><i class="sw" style="background:var(--muted)"></i>' + esc(L("model weights", "模型权重")) +
      ' <i class="sw kvsw"></i>' + esc(L("conversation memory", "对话记忆")) +
      ' <i class="sw leasesw"></i>' + esc(L("media job", "媒体任务")) +
      (FAST ? ' <i class="sw fastsw" style="background:' + FAST.color + '"></i>' + esc(L("fast lane, always loaded", "快速通道，常驻内存")) : '') + '</span>';
    $("#memq", root).innerHTML = S.q.length ? S.q.map(function (h, i) {
      return '<span class="qchip">#' + (i + 1) + ' ' + esc(h.job ? T(JOBS[h.job].name) : BY[h.model].name) + '</span>';
    }).join("") : '<span class="muted small">' + esc(L("nobody waiting", "没有人在排队")) + '</span>';
    $("#memlog", root).innerHTML = S.log.length ? S.log.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") : '<li class="muted">' + esc(L("Send a request to begin.", "发一个请求，开始演示。")) + '</li>';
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
    '<label class="slider"><span>' + esc(L("Conversation length: ", "对话长度：")) + '<b id="ctx-n"></b> ' + esc(L("tokens", "token")) + ' <small id="ctx-w"></small></span><input id="ctx-r" type="range" min="0" max="100" value="40" aria-label="' + esc(L("Conversation length", "对话长度")) + '"></label>' +
    '<div class="membar" id="ctx-bar" role="img" aria-label="' + esc(L("Memory reserved", "预留的内存")) + '"></div>' +
    '<div class="explain" id="ctx-out"></div>');
  function tokens(m) {                                       // log scale: 1k .. model's window
    var f = +$("#ctx-r", root).value / 100;
    return Math.round(Math.exp(Math.log(1000) + f * (Math.log(m.ctx) - Math.log(1000))) / 100) * 100;
  }
  function draw() {
    var m = BY[cur], n = tokens(m), kv = kvGb(n, m), tot = m.base + kv, left = BUDGET - tot;
    $("#ctx-n", root).textContent = n.toLocaleString("en-US");
    $("#ctx-w", root).textContent = isZh()
      ? "（约 " + Math.round(n * 2.8 / 5).toLocaleString("en-US") + " 个英文单词；这个模型的上限是 " + fmtWin(m.ctx) + "）"
      : "(about " + Math.round(n * 2.8 / 5).toLocaleString("en-US") + " words; this model’s limit is " + fmtWin(m.ctx) + ")";
    $("#ctx-bar", root).innerHTML =
      '<div class="seg-m" style="width:' + m.base / BUDGET * 100 + '%;background:' + m.color + '"><span>' + esc(L("weights", "权重")) + '</span></div>' +
      '<div class="seg-m kv" style="width:' + kv / BUDGET * 100 + '%;background:' + m.color + '"></div>';
    var others = MODELS.filter(function (o) { return o.k !== cur && o.base <= left; }).map(function (o) { return o.name; });
    $("#ctx-out", root).innerHTML = isZh()
      ? '<p>这个请求需要预留 <b>' + gb(tot) + '</b>：模型本身 ' + gb(m.base) + '，加上记住对话所需的 <b>' + gb(kv) + '</b>。</p>' +
        '<p>这样一来，' + BUDGET + ' GB 预算里还剩 <b>' + gb(left) + '</b>。' +
        (others.length ? '还能同时加载的模型：' + esc(others.join("、")) + '。' : '没有其他聊天模型还能放得下。') + '</p>' +
        '<p class="muted small">为什么会增长：模型会为读过的每个 token 保存一组数字，这样每写一个词，就不用把整段对话重读一遍。对话越长，占用的内存越多；而上下文窗口很大的模型，不能让它预留超过整个预算的内存，所以已退役的 Flash-Next 被限制在 96k。</p>'
      : '<p>Reserved for this request: <b>' + gb(tot) + '</b> = ' + gb(m.base) + ' for the model plus <b>' + gb(kv) + '</b> to remember the conversation.</p>' +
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
    '<label class="slider"><span>' + esc(L("Conversation so far: ", "到目前为止的对话：")) + '<b id="sp-n"></b> ' + esc(L("tokens", "token")) + '</span><input id="sp-r" type="range" min="0" max="100" value="55" aria-label="' + esc(L("Conversation length", "对话长度")) + '"></label>' +
    '<label class="check"><input type="checkbox" id="sp-c"> ' + esc(L("This is a follow-up: the same conversation was read a moment ago", "这是一次追问：同一段对话刚刚读过")) + '</label>' +
    '<div class="two" id="sp-out"></div>' +
    '<div class="foot">' + esc(L("Estimates from our 2026-12-02 benchmark (prompt reading speed measured at 8k and 128k tokens, writing speed after a short prompt). Real speed also depends on what else the Mac is doing.", "估算值来自我们 2026-12-02 的基准测试（读取提示词的速度在 8k 和 128k token 下测得，生成速度在短提示词之后测得）。实际速度还取决于 Mac 当时在做的其他事情。")) + '</div>');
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
      '<div class="kpi"><div class="label">' + esc(L("First word after", "第一个字出来要等")) + '</div><div class="value">≈ ' + fmtSec(first) + '</div><div class="sub">' +
        (cached ? L("only the new part is read", "只需读取新增的部分")
                : isZh() ? "要读取 " + n.toLocaleString("en-US") + " 个 token，速度约每秒 " + Math.round(sp).toLocaleString("en-US") + " 个"
                : "reading " + n.toLocaleString("en-US") + " tokens at about " + Math.round(sp).toLocaleString("en-US") + " per second") + '</div></div>' +
      '<div class="kpi"><div class="label">' + esc(L("Then a 500-word answer", "然后写一段约 500 词的回答")) + '</div><div class="value">≈ ' + fmtSec(answer) + '</div><div class="sub">' +
        (isZh() ? "每秒约 " + m.dec + " 个 token" : "about " + m.dec + " tokens per second") + '</div></div>';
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
var api = {
  start: function () {
    if (started) return; started = true;
    initMap($("#learn-map"));
    initJourney($("#learn-journey"));
    initMemory($("#learn-memory"));
    initContext($("#learn-context"));
    initSpeed($("#learn-speed"));
  }
};
window.MtplxLearn = api;

// Language switch: swap every container for a fresh empty one (cloneNode(false)
// keeps the id, drops the children AND the listeners bound on them, so nothing
// double-binds), reset the guard, and rebuild now if this tab is on screen.
// If it is hidden, the next showTab() call to start() rebuilds it anyway.
MtplxI18n.onChange(function () {
  ["learn-map", "learn-journey", "learn-memory", "learn-context", "learn-speed"].forEach(function (id) {
    var old = document.getElementById(id);
    if (old) old.parentNode.replaceChild(old.cloneNode(false), old);
  });
  started = false;
  var p = document.getElementById("panel-learn");
  if (p && !p.hidden) api.start();
});
})();
