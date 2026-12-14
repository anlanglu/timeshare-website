/* "How it works" tab: small interactive explainers. Everything here runs in the
   browser from numbers copied out of the host's configs and benchmarks
   (mtplx-host/model-config/*.conf, benchmark/results/M5Max-128GB). They are teaching approximations, not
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
// "k" means thousand everywhere on the site (the Usage tab measures sizes the same way),
// so a 458,752-token window shows as 459k, not the configs' binary 448k
var fmtWin = function (n) { return Math.round(n / 1000) + "k"; };
// a rough word count, rounded so it does not look more precise than it is
var fmtWords = function (n) { var w = n * 2.8 / 5; return (w >= 1000 ? Math.round(w / 100) * 100 : Math.round(w / 10) * 10).toLocaleString("en-US"); };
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
// read per second at 8k and 128k tokens, dec = tokens written per second on ordinary
// prose, one request at a time, MTP as configured (decode_prose / decode_after_30k in
// the benchmark results; Inkling's from its probe). Long agent sessions write slower.
var MODELS = [
  { k: "inkling",   name: "Inkling 2 Mini",       base: 34.5, kib: 41,  ctx: 196608, color: "var(--m-inkling)",   pre: [2322, 1817], dec: 65 },
  { k: "qwen4",     name: "Qwen4 35B-A3B",                  base: 58, kib: 45, ctx: 458752, color: "var(--m-qwen4)",    pre: [5470, 3880], dec: 150 },
  { k: "qwen4ou",   name: "Qwen4 35B-A3B OpenUncensored",   base: 56, kib: 45, ctx: 458752, color: "var(--m-qwen4ou)",  pre: [5662, 4339], dec: 134 },
  { k: "qwen4ou8",  name: "Qwen4 35B-A3B OpenUncensored 8-bit", base: 68, kib: 48, ctx: 458752, color: "var(--m-qwen4ou8)", pre: [5400, 4500], dec: 138 },
  { k: "qwen48",    name: "Qwen4 35B-A3B 8-bit",                base: 69, kib: 48, ctx: 458752, color: "var(--m-qwen48)",   pre: [5698, 3268], dec: 138 }
];
var BY = {}; MODELS.forEach(function (m) { BY[m.k] = m; });
var BUDGET = 100;
var JOBS = {
  image: { name: ["Image Job", "图像任务"], short: ["Image", "图像"], gb: 52, ms: 4000 },
  "3d":  { name: ["3D Job", "3D 任务"],    short: ["3D", "3D"],    gb: 34, ms: 6000 },
  comfy: { name: ["ComfyUI Job", "ComfyUI 任务"], short: ["ComfyUI", "ComfyUI"], gb: 32, ms: 5000 },
  video: { name: ["Video Job", "视频任务"], short: ["Video", "视频"], gb: 92, ms: 9000 }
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
  { id: "you", label: ["OpenCode", "OpenCode"], sub: ["editor and agent, with your files", "编辑器和智能体，带着你的文件"],
    where: ["Your computer: Mac or Windows.", "你的电脑：Mac 或 Windows。"],
    text: ["Your editor and agent run on your computer, next to your files. The installer adds the host’s models and tools (image, video, 3D, ComfyUI, image review). Only the conversation text and the replies travel, never your files.", "你的编辑器和智能体在你的电脑上运行，文件也在那里。安装脚本会加上主机的模型和工具（图像、视频、3D、ComfyUI、看图）。传输的只有对话文字和回复，你的文件不会离开电脑。"],
    see: ["Client Setup tab.", "“客户端设置”页。"] },
  { id: "chat", label: ["Chat Page", "聊天页面"], sub: ["any browser, no install", "任何浏览器，无需安装"],
    where: ["Any browser, phones included.", "任何浏览器，包括手机。"],
    text: ["A chat in your browser. You sign in with your key; the page talks to the router directly and keeps your conversations in that browser only. With Tools switched on, a message runs as an agent task on the host.", "浏览器里的聊天页面。用你的密钥登录；页面直接和路由器通信，对话只保存在当前浏览器里。打开“工具”后，每条消息会在主机上作为智能体任务运行。"],
    see: ["The Chat button at the top of this page.", "本页顶部的“聊天”按钮。"] },
  { id: "agents", label: ["Other Agents", "其他智能体"], sub: ["Claude, Codex and others, over MCP", "Claude、Codex 等，通过 MCP"],
    where: ["Wherever that agent runs: claude.ai, Claude Code and so on.", "那个智能体运行的地方：claude.ai、Claude Code 等。"],
    text: ["Another AI agent can hand a whole task to the host’s task server, which works on it with these models and sends back the answer and any files.", "其他 AI 智能体可以把整个任务交给主机上的任务服务器，由它用这些模型完成，再把答案和文件发回来。"],
    see: ["Client Setup tab, step 5.", "“客户端设置”页第 5 步。"] },
  { id: "net", label: ["Tailscale Funnel", "Tailscale Funnel"], sub: ["one public HTTPS address", "一个公开的 HTTPS 地址"],
    where: ["Tailscale’s network, in front of the host.", "Tailscale 的网络，位于主机前面。"],
    text: ["Funnel publishes the host at one HTTPS address that works from anywhere. The real gate is your key: a request without a valid key is turned away (HTTP 401) before it reaches anything.", "Funnel 把主机发布在一个 HTTPS 地址上，在哪里都能访问。真正把关的是你的密钥：没有有效密钥的请求，在到达任何服务之前就会被拒绝（HTTP 401）。"],
    see: ["Client Setup tab: Troubleshooting.", "“客户端设置”页：故障排查。"] },
  { id: "router", label: ["Router", "路由器"], sub: ["the front desk: every request and every memory claim", "总服务台：所有请求和内存申请都经过它"],
    where: ["The host: one always-running program.", "主机上一个一直在运行的程序。"],
    text: ["Every chat request goes through it, and every media job asks it for memory first. It checks your key, estimates the memory needed, keeps the line in order, and starts or stops models to make room. It streams the answer back and logs one line per request, without the message text.", "所有聊天请求都经过它，每个媒体任务也要先向它申请内存。它检查密钥、估算所需内存、维持排队秩序，并启动或停掉模型来腾出空间。它把回答实时传回，每个请求记一行日志，不含消息内容。"],
    see: ["Live tab: queue and memory. Usage tab: waiting times.", "“实时状态”页：队列和内存。“用量统计”页：等待时间。"] },
  { id: "models", label: ["Chat Models", "聊天模型"], sub: ["five language models", "五个语言模型"],
    where: ["The host: each model is its own server holding its weights in memory.", "在主机上：每个模型都是一个独立的服务，权重放在内存里。"],
    text: ["Each model takes 34.5–69 GB. Only some fit in the 100 GB budget at once, so a model is started when a request needs it and stopped after 2 idle hours, or sooner if its memory is needed.", "每个模型占 34.5–69 GB。100 GB 预算一次只装得下其中一部分，所以有请求需要时才启动，闲置 2 小时后停掉；如果内存要用，会更早停掉。"],
    see: ["Live tab: Models table. Usage tab: Models.", "“实时状态”页：模型表格。“用量统计”页：模型。"] },
  { id: "media", label: ["Media Tools", "媒体工具"], sub: ["image, video, 3D, ComfyUI", "图像、视频、3D、ComfyUI"],
    where: ["The host: separate services on the Mac’s GPU, one job at a time.", "在主机上：几个独立的服务，在 Mac 的 GPU 上一次运行一个任务。"],
    text: ["Before each job they ask the router for a memory lease (11–92 GB), and the router stops idle chat models to make room. A waiting job lets chats go first, for up to 3 minutes. The finished file is locked to your key until you download it.", "每个任务开始前都要向路由器申请内存预留（11–92 GB），路由器会停掉闲置的聊天模型腾出空间。排队中的任务会让聊天先走，最多 3 分钟。完成的文件用你的密钥加密，等你下载。"],
    see: ["Live tab: the last four rows of the Models table. Media tools tab.", "“实时状态”页：模型表格的最后四行。“媒体工具”页。"] },
  { id: "tasks", label: ["Task Server", "任务服务器"], sub: ["agents that run on the host", "在主机上运行的智能体"],
    where: ["The host, in a sandbox that can't read the rest of the machine.", "在主机上，运行在读不到机器其他部分的沙盒里。"],
    text: ["Takes a task from another agent or from the chat page, runs an OpenCode agent on these models, and sends back the answer and files, locked to your key.", "接收其他智能体或聊天页面发来的任务，用这些模型运行一个 OpenCode 智能体，再把答案和文件发回去，用你的密钥加密。"],
    see: ["Client Setup tab, step 5. Privacy tab.", "“客户端设置”页第 5 步。“隐私与安全”页。"] },
  { id: "site", label: ["Status Data", "状态数据"], sub: ["feeds this page", "为这个页面提供数据"],
    where: ["The host: two scheduled jobs and a small file server.", "在主机上：两个定时任务和一个小型文件服务器。"],
    text: ["One job writes the live status every minute, another rolls the logs up into usage numbers every hour, and a small server hands both files out. People appear as initials, and nothing here can change how the models behave.", "一个任务每分钟写一次实时状态，另一个每小时把日志汇总成用量统计，再由一个小服务器把这两个文件提供出去。用户只显示姓名首字母，这部分也无法改变模型的任何行为。"],
    see: ["Live and Usage tabs.", "“实时状态”和“用量统计”页。"] },
  { id: "page", label: ["This Website", "这个网站"], sub: ["luckysourdough.com", "luckysourdough.com"],
    where: ["Your browser, on any device. The page itself is hosted on GitHub Pages.", "你的浏览器，任何设备都行。页面本身托管在 GitHub Pages 上。"],
    text: ["Plain HTML and JavaScript. Your browser loads it from GitHub Pages, then reads the status and usage files from the host and draws everything here, including these simulations. It only reads; it can't change anything on the host.", "普通的 HTML 和 JavaScript。浏览器从 GitHub Pages 加载页面，再从主机读取状态和用量文件，画出这里的一切，包括这些模拟。它只读取，不能改动主机上的任何东西。"],
    see: ["You are looking at it.", "你正在看的就是它。"] }
];
function nodeBtn(id) {
  var n = NODES.filter(function (x) { return x.id === id; })[0];
  return '<button type="button" class="node" data-v="' + n.id + '"><b>' + esc(T(n.label)) + '</b><small>' + esc(T(n.sub)) + '</small></button>';
}
function initMap(root) {
  var html =
    '<div class="zones">' +
      '<div class="zone z-you"><div class="zone-h"><b>' + esc(L("Your Devices", "你的设备")) + '</b><small>' + esc(L("a computer or phone, anywhere", "任何地方的电脑或手机")) + '</small></div>' +
        '<div class="zone-b three">' + nodeBtn("you") + nodeBtn("chat") + nodeBtn("agents") + '</div></div>' +
      '<div class="link"><span class="vline" aria-hidden="true"></span>' + nodeBtn("net") + '<span class="vline" aria-hidden="true"></span></div>' +
      '<div class="zone z-host"><div class="zone-h"><b>' + esc(L("The Host", "主机")) + '</b><small>' + esc(L("a MacBook Pro · Apple M5 Max", "一台 MacBook Pro · Apple M5 Max")) + '</small>' +
        '<div class="specs"><span>' + esc(L("18 CPU cores", "18 个 CPU 核心")) + '</span><span>' + esc(L("40-core GPU", "40 核 GPU")) + '</span><span>' + esc(L("128 GB memory, shared", "128 GB 共享内存")) + '</span></div></div>' +
        '<div class="zone-b wide">' + nodeBtn("router") + '</div>' +
        '<div class="hostlink" aria-hidden="true"><span></span><span></span><span></span><span></span></div>' +
        '<div class="zone-b">' + nodeBtn("models") + nodeBtn("media") + nodeBtn("tasks") + nodeBtn("site") + '</div>' +
        '<div class="mempool" aria-label="' + esc(L("128 GB of memory: up to 100 GB for models and jobs, the rest for macOS", "128 GB 内存：最多 100 GB 用于模型和任务，其余留给 macOS")) + '"><div class="mp-m" style="flex:100"><span>' + esc(L("up to 100 GB: models and jobs", "最多 100 GB：模型和任务")) + '</span></div><div class="mp-o" style="flex:28"><span>macOS</span></div></div>' +
      '</div>' +
      '<div class="link"><span class="vline" aria-hidden="true"></span><span class="linknote">' + esc(L("live data, read only", "实时数据，只读")) + '</span><span class="vline" aria-hidden="true"></span></div>' +
      '<div class="zone z-browser"><div class="zone-h"><b>' + esc(L("Your Browser", "你的浏览器")) + '</b><small>' + esc(L("on any device", "任何设备")) + '</small></div>' +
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
  { stage: 0, t: ["You Press Enter", "你按下回车"], p: ["OpenCode sends the whole conversation to the host over HTTPS. A long agent session sends a lot of text every time, which is why request sizes matter later.", "OpenCode 通过 HTTPS 把整段对话发送给主机。智能体会话很长时，每次都要发送大量文本，所以请求的大小在后面的步骤里很关键。"] },
  { stage: 1, t: ["The Key Is Checked", "检查密钥"], p: ["The router looks at your key. A wrong or removed key gets an immediate error (HTTP 401); a key that may not use that model gets a 403. Some models and the image, video, 3D and ComfyUI tools are restricted to certain keys.", "路由器检查你的密钥。密钥错误或已被删除，会立即返回错误（HTTP 401）；密钥没有使用该模型的权限，会返回 403。有些模型以及图像、视频、3D 和 ComfyUI 工具只对特定的密钥开放。"] },
  { stage: 2, t: ["The Router Sizes the Request", "路由器估算请求大小"], p: ["It estimates the tokens (about one per 2.8 characters, on the high side) and adds room for the answer. Memory needed ≈ the model’s weights, if it isn't loaded yet, plus “conversation memory” (KV cache) that grows with every token.", "它估算 token 数（大约每 2.8 个字符一个，故意偏多），再为回答留出空间。所需内存 ≈ 模型权重（如果还没加载）加上随 token 增长的“对话记忆”（KV 缓存）。"] },
  { stage: 3, t: ["You Wait Your Turn", "排队等待"], p: ["Requests are served strictly first-in first-out; nobody can skip ahead. While you wait the router keeps the connection alive, so the client shows “queued” instead of failing. It gives up after an hour.", "请求严格按先来后到处理，谁也不能插队。等待期间，路由器会保持连接，所以客户端显示的是“排队中”，而不是报错。最多等一小时。"] },
  { stage: 4, t: ["The Model Is Made Ready", "准备好模型"], p: ["If the model isn't loaded, it is started (10–15 seconds). If the budget is full, the router first stops the idle model used longest ago. The biggest model, Qwen4 OpenUncensored 8-bit (68 GB), usually means the other idle models must go.", "如果模型还没加载，就先启动它（10–15 秒）。预算满了的话，路由器会先停掉最久没用的闲置模型。最大的模型 Qwen4 OpenUncensored 8-bit（68 GB）一来，其他闲置模型通常都得让位。"] },
  { stage: 5, t: ["The Model Reads, Then Writes", "模型先读后写"], p: ["First it reads your prompt (“prefill”), which is quick if the same conversation was read a moment ago and cached. Then it writes the answer one token at a time (“decode”), and each token is passed back to you as soon as it is written.", "它先读取你的提示词（“预填充”）；如果同一段对话刚刚读过、还有缓存，这一步会很快。然后它一个 token 一个 token 地写出回答（“解码”），每生成一个 token 就立即传回给你。"] },
  { stage: 6, t: ["Memory is released and the request is logged", "释放内存并记录日志"], p: ["The conversation memory is freed and the next request can start. One log line records who (initials on this site), which model, how big, how long it waited and how fast it ran. The Usage tab is built from these lines.", "对话记忆被释放，下一个请求就可以开始了。一行日志记下用户（本站只显示首字母）、模型、请求大小、等待时长和运行速度。“用量统计”页就是用这些日志生成的。"] }
];
var STAGES = [["Your Machine", "你的电脑"], ["Key Check", "检查密钥"], ["Size Estimate", "估算大小"], ["Queue", "排队"], ["Memory", "内存"], ["Model", "模型"], ["Log", "日志"]];
function initJourney(root) {
  var i = 0, timer = null;
  root.insertAdjacentHTML("beforeend",
    '<div class="stages" id="stages">' + STAGES.map(function (s, k) { return '<span class="stage" data-i="' + k + '">' + esc(T(s)) + '</span>'; }).join("") + '</div>' +
    '<div class="explain" id="step-out"></div>' +
    '<div class="pick"><button type="button" class="chip" id="step-prev">' + esc(L("Back", "上一步")) + '</button><button type="button" class="chip on" id="step-next">' + esc(L("Next Step", "下一步")) + '</button><button type="button" class="chip" id="step-play">' + esc(L("Play", "播放")) + '</button></div>');
  function draw() {
    var s = STEPS[i];
    root.querySelectorAll(".stage").forEach(function (el, k) { el.classList.toggle("on", k === s.stage); el.classList.toggle("done", k < s.stage); });
    $("#step-out", root).innerHTML = '<h3>' + (i + 1) + '. ' + esc(T(s.t)) + '</h3><p>' + esc(T(s.p)) + '</p>';
    $("#step-prev", root).disabled = i === 0;
    $("#step-next", root).textContent = i === STEPS.length - 1 ? L("Start Over", "重新开始") : L("Next Step", "下一步");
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
    '<div class="membar" id="membar" role="img" aria-label="' + esc(L("Memory Budget", "内存预算")) + '"></div>' +
    '<div class="memnote" id="memnote"></div>' +
    '<div class="two"><div><div class="label">' + esc(L("Waiting in Line", "排队等待")) + '</div><div id="memq" class="qchips"></div></div>' +
    '<div><div class="label">' + esc(L("What the Router Just Did", "路由器刚刚做了什么")) + '</div><ul id="memlog" class="log"></ul></div></div>' +
    '<div class="pick"><span class="plabel">' + esc(L("Try a story", "试试这些场景")) + '</span>' +
      '<button type="button" class="chip" data-story="small">' + esc(L("Friends Share Small Models", "朋友们共用小模型")) + '</button>' +
      '<button type="button" class="chip" data-story="big">' + esc(L("The Big Model Arrives", "大模型来了")) + '</button>' +
      '<button type="button" class="chip" data-story="image">' + esc(L("Image While Chatting", "边聊天边生成图片")) + '</button>' +
      '<button type="button" class="chip" data-story="reset">' + esc(L("Reset", "重置")) + '</button></div>' +
    '<div class="pick" id="mem-models"></div>' +
    '<div class="pick" id="mem-jobs"></div>' +
    '<div class="pick"><span class="plabel">' + esc(L("Conversation size", "对话长度")) + '</span>' +
      '<button type="button" class="chip on" data-size="2000">' + esc(L("Short (2k Tokens)", "短（2k token）")) + '</button>' +
      '<button type="button" class="chip" data-size="64000">' + esc(L("Long (64k Tokens)", "长（64k token）")) + '</button></div>' +
    '<div class="foot">' + esc(L("Time is sped up: here a chat takes about 3 s and a job 4–9 s. Real chats take seconds; real jobs take half a minute (images) to hours (a full video). The memory sizes are the host’s real numbers.", "时间经过了加速：这里一次聊天约 3 秒，一个任务 4–9 秒。实际的聊天只要几秒；实际的任务从半分钟（图像）到几个小时（完整视频）不等。内存大小用的是主机的真实数值。")) + '</div>');
  $("#mem-models", root).innerHTML = '<span class="plabel">' + esc(L("Send a request to", "发请求给")) + '</span>' + MODELS.map(function (m) {
    return '<button type="button" class="chip m" data-model="' + m.k + '"><i class="sw" style="background:' + m.color + '"></i>' + esc(m.name) + '</button>';
  }).join("");
  $("#mem-jobs", root).innerHTML = '<span class="plabel">' + esc(L("Or start a job", "或者启动一个任务")) + '</span>' + Object.keys(JOBS).map(function (k) {
    return '<button type="button" class="chip j" data-job="' + k + '">' + esc(T(JOBS[k].name)) + ' · ' + JOBS[k].gb + ' GB</button>';
  }).join("");

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  // A fast lane (a model with fast: true in MODELS; none since the 9B was retired on 2026-12-08) starts loaded and behaves like the router's: it is never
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
      var label = m.fast ? L("Fast Lane", "快速通道") : m.base >= 15 ? m.name.replace("Qwen", "Q").replace(" 2 Mini", "") : "";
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
    '<div class="membar" id="ctx-bar" role="img" aria-label="' + esc(L("Memory Reserved", "预留的内存")) + '"></div>' +
    '<div class="explain" id="ctx-out"></div>');
  function tokens(m) {                                       // log scale: 1k .. model's window
    var f = +$("#ctx-r", root).value / 100;
    return Math.round(Math.exp(Math.log(1000) + f * (Math.log(m.ctx) - Math.log(1000))) / 100) * 100;
  }
  function draw() {
    var m = BY[cur], n = tokens(m), kv = kvGb(n, m), tot = m.base + kv, left = BUDGET - tot;
    $("#ctx-n", root).textContent = n.toLocaleString("en-US");
    $("#ctx-w", root).textContent = isZh()
      ? "（约 " + fmtWords(n) + " 个英文单词；这个模型的上限是 " + fmtWin(m.ctx) + "）"
      : "(about " + fmtWords(n) + " words; this model’s limit is " + fmtWin(m.ctx) + ")";
    $("#ctx-bar", root).innerHTML =
      '<div class="seg-m" style="width:' + m.base / BUDGET * 100 + '%;background:' + m.color + '"><span>' + esc(L("weights", "权重")) + '</span></div>' +
      '<div class="seg-m kv" style="width:' + kv / BUDGET * 100 + '%;background:' + m.color + '"></div>';
    var others = MODELS.filter(function (o) { return o.k !== cur && o.base <= left; }).map(function (o) { return o.name; });
    $("#ctx-out", root).innerHTML = isZh()
      ? '<p>这个请求需要预留 <b>' + gb(tot) + '</b>：模型本身 ' + gb(m.base) + '，加上记住对话所需的 <b>' + gb(kv) + '</b>。</p>' +
        '<p>这样一来，' + BUDGET + ' GB 预算里还剩 <b>' + gb(left) + '</b>。' +
        (others.length ? '还能同时加载的模型：' + esc(others.join("、")) + '。' : '没有其他聊天模型还能放得下。') + '</p>' +
        '<p class="muted small">为什么会增长：模型会为读过的每个 token 保存一组数字，这样每写一个词，就不用把整段对话重读一遍。对话越长，占用的内存越多。所以每个模型的窗口都有上限：一个请求不能预留超过整个预算的内存。</p>'
      : '<p>Reserved for this request: <b>' + gb(tot) + '</b> = ' + gb(m.base) + ' for the model plus <b>' + gb(kv) + '</b> to remember the conversation.</p>' +
        '<p>That leaves <b>' + gb(left) + '</b> of the ' + BUDGET + ' GB budget. ' +
        (others.length ? 'Models that could still be loaded next to it: ' + esc(others.join(", ")) + '.' : 'No other chat model fits next to it.') + '</p>' +
        '<p class="muted small">Why it grows: the model keeps a few numbers for every token it has read, so it does not re-read the conversation to write each word. Longer conversations cost more, which is why every model has a window limit: one request may never reserve more than the whole budget.</p>';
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
    '<div class="foot">' + esc(L("Estimates from the host’s benchmarks: reading speed measured at 8k and 128k tokens, writing speed on ordinary prose with one request at a time. Long agent sessions write slower; the Usage tab shows the live speeds.", "估算值来自主机的基准测试：读取速度在 8k 和 128k token 下测得，生成速度是一次一个请求、写普通文字时测得。长时间的智能体会话写得更慢；“用量统计”页有实时速度。")) + '</div>');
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
