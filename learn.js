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
  { k: "qwen4ou8",  name: "Qwen4 35B-A3B OpenUncensored 8-bit", base: 68, kib: 48, ctx: 458752, color: "var(--m-qwen4ou8)", pre: [5400, 4500], dec: 138 },
  { k: "qwen48",    name: "Qwen4 35B-A3B 8-bit",                base: 69, kib: 48, ctx: 458752, color: "var(--m-qwen48)",   pre: [5698, 3268], dec: 138 },
  { k: "gemma4u",   name: "Gemma 4 26B-A4B Uncensored",         base: 58.5, kib: 64, ctx: 262144, color: "var(--m-gemma4u)", pre: [3212, 1741], dec: 64 },
  { k: "gemma4",    name: "Gemma 4 31B",                        base: 79.5, kib: 160, ctx: 98304, color: "var(--m-gemma4)", pre: [643, 325], dec: 23 },
  { k: "glimmer",   name: "Muse Glimmer 1.5 30B",               base: 67.5, kib: 9, ctx: 131072, color: "var(--m-glimmer)", pre: [770, 603], dec: 26 },
  { k: "glimmerou", name: "Muse Glimmer 1.5 30B OpenUncensored", base: 67.5, kib: 9, ctx: 131072, color: "var(--m-glimmerou)", pre: [770, 603], dec: 26 },
  { k: "mistral5u", name: "Mistral 5 Nano 95B-A7B OpenUncensored", base: 66.5, kib: 12, ctx: 458752, color: "var(--m-mistral5u)", pre: [3117, 1910], dec: 98 }
];
var BY = {}; MODELS.forEach(function (m) { BY[m.k] = m; });
var BUDGET = 100;
var JOBS = {
  "3d":  { name: ["3D Job", "3D 任务"],    short: ["3D", "3D"],    gb: 34, ms: 6000 },
  comfy: { name: ["ComfyUI Job", "ComfyUI 任务"], short: ["ComfyUI", "ComfyUI"], gb: 54, ms: 5000 },   // Qwen Image 2.1, the most used; 16–100 GB by workflow (the image service, 52 GB, was retired 2026-12-19)
  studio: { name: ["Studio Job", "Studio 任务"], short: ["Studio", "Studio"], gb: 12, ms: 2500 },   // 5–30 GB per step; 12 = a sound or a transcript
  video: { name: ["Video Job", "视频任务"], short: ["Video", "视频"], gb: 92, ms: 9000 }
};
// KV cache reservation the router makes for a conversation of n tokens.
var kvGb = function (n, m) { return (n * m.kib * 1024 * 1.10 + 256 * 1024 * 1024) / 1e9; };

function btnRow(items, cls) {
  return '<div class="pick ' + (cls || "") + '">' + items.map(function (b) {
    return '<button type="button" class="chip' + (b.on ? " on" : "") + '" data-v="' + esc(b.v) + '">' + b.label + '</button>';
  }).join("") + '</div>';
}

// ───────────────────────── 1. the parts, and how they connect ─────────────────────────
// owner, 2026-12-14: "i dont see homebase on there, how the keys are passed around, how the homebase
// interacts with the local client, and how that gets send to the host". Three places (your devices,
// your home base, the shared host); every line says what it carries and what opens it: your key,
// a code made from your key (the home base), or an agent's own token (line style AND colour, so it is
// never colour alone). Tap a part for what it does; pick a journey to trace it step by step.
// Facts: MEMORY_AND_SCHEDULES.md (client), SECURITY.md and STUDIO.md (host). Host hardware from its
// own report; update both if they change.
var PARTS = {
  chat: { label: ["Chat Page", "聊天页面"], sub: ["a browser on any device", "任何设备上的浏览器"],
    text: ["A chat in your browser, phones included. You sign in with your key. Messages go straight to the host's router, not through your home base; with Tools on, a message runs as an agent task on the host. Without a home base your chats and memory stay in that browser; with one, they are kept there and are the same on every device.",
           "浏览器里的聊天页面，手机也能用。用你的密钥登录。消息直接发给主机的路由器，不经过家庭基地；打开“工具”后，消息会在主机上作为智能体任务运行。没有家庭基地时，对话和记忆只留在这个浏览器里；有了家庭基地，就保存在家庭基地上，每台设备都一样。"],
    where: ["Your browser. The page itself comes from GitHub Pages.", "你的浏览器。页面本身来自 GitHub Pages。"],
    see: ["The Chat button at the top of this page.", "本页顶部的“聊天”按钮。"] },
  oc: { label: ["OpenCode", "OpenCode"], sub: ["on your computer, with your files", "在你的电脑上，带着你的文件"],
    text: ["Your editor and agent run on your computer, next to your files. The client installer saves your key in OpenCode's settings and adds the host's models, the media tools (video, 3D), ComfyUI (pictures), Studio and the memory plugin. Only the conversation, and any file you hand a tool, travel to the host.",
           "你的编辑器和智能体在你的电脑上运行，文件也在那里。客户端安装脚本把你的密钥存进 OpenCode 的设置，并加上主机的模型、媒体工具（视频、3D）、ComfyUI（图片）、Studio 和记忆插件。只有对话内容，以及你交给工具的文件，才会传到主机。"],
    where: ["Your Mac or Windows PC.", "你的 Mac 或 Windows 电脑。"],
    see: ["Client Setup tab.", "“客户端设置”页。"] },
  agents: { label: ["Claude and Other Agents", "Claude 等智能体"], sub: ["claude.ai, Claude Code, Codex…", "claude.ai、Claude Code、Codex…"],
    text: ["Other AI agents can use your setup in two ways: ask Everything on your home base (the request is filed into your chats), or hand a whole task to the host's task server. Either way they sign in once with your key and get their own token; they never keep your key.",
           "其他 AI 智能体有两种用法：向家庭基地上的“总管”提问（请求会归入你的对话），或者把整个任务交给主机的任务服务器。两种方式都只需用你的密钥登录一次，之后用它们自己的令牌，不会保存你的密钥。"],
    where: ["Wherever that agent runs.", "那个智能体运行的地方。"],
    see: ["Client Setup tab, step 5.", "“客户端设置”页第 5 步。"] },
  store: { label: ["Memory and Chats", "记忆和对话"], sub: ["kept here, the same everywhere", "保存在这里，各处一致"],
    text: ["What the models know about you (your profile and notes) and your chat history, kept on your home base so every device sees the same. Your devices open it with a code made from your key, not the key itself. The host never stores any of it: your memory travels inside each chat request, like anything you type.",
           "模型对你的了解（个人资料和笔记）以及你的对话记录，保存在家庭基地上，所以每台设备看到的都一样。你的设备用一个由密钥算出的代码打开它，而不是密钥本身。主机从不保存这些：记忆随每次聊天请求一起发送，和你输入的内容一样。"],
    where: ["Your home base: an always-on Mac or PC of yours, on your own Tailscale (or public, if you chose that).", "你的家庭基地：一台你自己的、一直开着的 Mac 或电脑，在你自己的 Tailscale 上（如果你选了公开，也可以从公网访问）。"],
    see: ["Chat page → Settings → Home Base.", "聊天页面 → 设置 → 家庭基地。"] },
  sched: { label: ["Schedules", "定时任务"], sub: ["run at any hour, notify you", "随时运行，完成后通知你"],
    text: ["Tasks set to run at a time (“every morning at 7, sum up…”). Your home base runs them even when your other devices are off: it sends each run to the host's background queue with your key (chats go first), saves the result in a chat and sends your phone a notification.",
           "按时间运行的任务（“每天早上 7 点，总结一下……”）。即使你的其他设备都关着，家庭基地也会运行它们：用你的密钥把每次运行发到主机的后台队列（聊天优先），把结果存进一个对话，并给你的手机发通知。"],
    where: ["Your home base.", "你的家庭基地。"],
    see: ["Chat page → Settings → Home Base → Schedules.", "聊天页面 → 设置 → 家庭基地 → 定时任务。"] },
  every: { label: ["Everything", "总管"], sub: ["files a request in the right chat", "把请求放进合适的对话"],
    text: ["The chat at the top of your list. It reads a short card for each of your chats, puts a request in the chat it belongs in and runs it there, with that chat's history and memory. Claude and other agents can ask it too, with their own token.",
           "列表最上面的那个对话。它读取每个对话的简短卡片，把请求放进它所属的对话，并结合那个对话的历史和记忆来运行。Claude 等智能体也可以用它们自己的令牌向它提问。"],
    where: ["Your home base.", "你的家庭基地。"],
    see: ["The first chat in the chat page's list, once a home base is connected.", "连上家庭基地后，聊天页面列表里的第一个对话。"] },
  net: { label: ["Tailscale Funnel", "Tailscale Funnel"], sub: ["the host's one public address", "主机唯一的公开地址"],
    text: ["Funnel publishes the host at one HTTPS address that works from anywhere. The real gate is your key: a request without a valid key is turned away (HTTP 401) before it reaches anything.",
           "Funnel 把主机发布在一个 HTTPS 地址上，在哪里都能访问。真正把关的是你的密钥：没有有效密钥的请求，在到达任何服务之前就会被拒绝（HTTP 401）。"],
    where: ["Tailscale's network, in front of the host.", "Tailscale 的网络，位于主机前面。"],
    see: ["Client Setup tab: Troubleshooting.", "“客户端设置”页：故障排查。"] },
  router: { label: ["Router", "路由器"], sub: ["checks keys, queues, loads models", "检查密钥、排队、加载模型"],
    text: ["Every chat request goes through it, and every media job asks it for memory first. It checks your key against the fingerprints it keeps (never the keys themselves), estimates the memory needed, keeps the line in order, and starts or stops models to make room. It owns the 100 GB budget: media tools ask it for memory before each job, and the task server's agents send their model calls through it like everyone else. It streams the answer back and logs one line per request, without the message text.",
           "所有聊天请求都经过它，每个媒体任务也要先向它申请内存。它用保存的指纹核对你的密钥（从不保存密钥本身），估算所需内存，维持排队秩序，并启动或停掉模型来腾出空间。100 GB 预算归它管：媒体工具每个任务开始前都向它申请内存，任务服务器里的智能体也和其他人一样通过它调用模型。它把回答实时传回，每个请求记一行日志，不含消息内容。"],
    where: ["The host: one always-running program.", "主机上一个一直在运行的程序。"],
    see: ["Live tab: queue and memory. Usage tab: waiting times.", "“实时状态”页：队列和内存。“用量统计”页：等待时间。"] },
  models: { label: ["Chat Models", "聊天模型"], sub: ["8 models, 34.5–79.5 GB", "8 个模型，34.5–79.5 GB"],
    text: ["Each model takes 34.5–79.5 GB. Only some fit in the 100 GB budget at once, so a model is started when a request needs it and stopped after 2 idle hours, or sooner if its memory is needed.",
           "每个模型占 34.5–79.5 GB。100 GB 预算一次只装得下其中一部分，所以有请求需要时才启动，闲置 2 小时后停掉；如果内存要用，会更早停掉。"],
    where: ["The host: each model is its own server holding its weights in memory.", "在主机上：每个模型都是一个独立的服务，权重放在内存里。"],
    see: ["Live tab: Models table. Usage tab: Models.", "“实时状态”页：模型表格。“用量统计”页：模型。"] },
  media: { label: ["Media Tools", "媒体工具"], sub: ["ComfyUI (pictures), video, 3D, Studio", "ComfyUI（图片）、视频、3D、Studio"],
    text: ["Separate services on the Mac's GPU. Before each job they ask the router for memory (5–92 GB), and while chats are running a job waits (15 minutes at most). The finished files are locked to your key until you download them.",
           "在 Mac 的 GPU 上运行的几个独立服务。每个任务开始前先向路由器申请内存（5–92 GB）；有聊天在进行时任务会等待（最多 15 分钟）。完成的文件用你的密钥加密，等你下载。"],
    where: ["The host.", "主机。"],
    see: ["Media Tools tab. Live tab: the media rows of the Models table.", "“媒体工具”页。“实时状态”页：模型表格里的媒体行。"] },
  tasks: { label: ["Task Server", "任务服务器"], sub: ["runs agents, in a sandbox", "在沙盒里运行智能体"],
    text: ["Runs agent tasks in a sandbox that can't read the rest of the machine: chat-page messages with Tools on, runs from your home base, and tasks other agents hand it. An agent loops: ask a model, run code or a tool, ask again. It is a client, not a manager: every model step waits in the router's line, every picture or sound goes to the media tools, all with your key; it can't load models or hand out memory. Answers and files come back locked to your key.",
           "在读不到机器其他部分的沙盒里运行智能体任务：打开“工具”的聊天消息、家庭基地发来的运行，以及其他智能体交来的任务。智能体会循环：问模型、运行代码或工具、再问模型。它是使用者，不是管理者：每一步模型调用都在路由器的队列里排队，图片或声音交给媒体工具，全部用你的密钥；它不能加载模型，也不能分配内存。答案和文件用你的密钥加密后返回。"],
    where: ["The host.", "主机。"],
    see: ["Client Setup tab, step 5. Privacy tab.", "“客户端设置”页第 5 步。“隐私与安全”页。"] },
  site: { label: ["Status Files", "状态文件"], sub: ["this website reads them", "本网站读取它们"],
    text: ["Every minute a job writes the live status, and every hour another rolls the logs up into usage numbers. This website (plain HTML on GitHub Pages) reads both, with no key, and can't change anything. People appear as initials.",
           "一个任务每分钟写一次实时状态，另一个每小时把日志汇总成用量统计。本网站（GitHub Pages 上的普通 HTML）读取这两个文件，不需要密钥，也不能改动任何东西。用户只显示姓名首字母。"],
    where: ["The host.", "主机。"],
    see: ["Live and Usage tabs.", "“实时状态”和“用量统计”页。"] }
};
// geometry, viewBox 1300 x 680: x, y, width, height. The host has two columns: at the front (just past the
// public entrance) the router and the media tools; behind them the chat models and the task server (owner,
// 2026-12-14: "put router in front (or to the left) of the task server ... make it visually more clear what
// the flow is"). Requests from the home base and agents still reach the task server straight through the
// entrance (their lines run under the front column), and it calls the router like any other client.
var BOX = {
  chat: [20, 70, 220, 72], oc: [20, 206, 220, 72], agents: [20, 478, 220, 72],
  store: [400, 358, 240, 60], sched: [400, 428, 240, 60], every: [400, 498, 240, 60],
  router: [800, 96, 236, 72], media: [800, 280, 236, 72], site: [800, 520, 236, 50],
  models: [1094, 96, 184, 72], tasks: [1094, 280, 184, 72]
};
var LINKS = [
  { id: "chat-router", kind: "key", d: "M240,100 C520,100 560,118 800,118", label: ["chats", "聊天"], at: [520, 96] },
  { id: "oc-router", kind: "key", d: "M240,232 C460,232 580,146 800,146", label: ["model requests", "模型请求"], at: [700, 136] },
  { id: "oc-media", kind: "key", d: "M240,254 C460,254 580,316 800,316", label: ["media, ComfyUI, Studio jobs", "媒体、ComfyUI、Studio 任务"], at: [500, 245] },
  // both ways (read and write), in two channels so they never cross each other
  { id: "chat-store", kind: "code", two: true, d: "M240,124 L316,124 Q330,124 330,138 L330,364 Q330,378 344,378 L400,378" },
  { id: "oc-store", kind: "code", two: true, d: "M240,266 L286,266 Q300,266 300,280 L300,384 Q300,398 314,398 L400,398",
    label: ["memory, chats", "记忆、对话"], at: [292, 332], anchor: "end" },
  { id: "agents-every", kind: "token", d: "M240,514 C320,514 320,528 400,528", label: ["requests", "请求"], at: [318, 506] },
  { id: "hb-tasks", kind: "key", d: "M660,470 L1124,470 Q1138,470 1138,456 L1138,352", label: ["runs", "运行"], at: [720, 462] },
  { id: "agents-tasks", kind: "token", d: "M130,550 L130,622 Q130,634 142,634 L1222,634 Q1236,634 1236,622 L1236,352", label: ["whole tasks, straight to the host", "整个任务，直接交给主机"], at: [560, 626] },
  // inside the host (grey): who calls whom
  { id: "router-models", kind: "inner", d: "M1036,124 L1094,124" },
  { id: "media-router", kind: "inner", d: "M918,280 L918,168", label: ["asks for memory", "申请内存"], at: [926, 230], anchor: "start" },
  { id: "tasks-router", kind: "inner", d: "M1110,280 L1036,162", label: ["model calls", "模型调用"], at: [1086, 216], anchor: "start" },
  { id: "tasks-media", kind: "inner", d: "M1094,322 L1036,322", label: ["tool calls", "工具调用"], at: [1065, 312] }
];
var JOURNEYS = [
  { v: "all", chip: ["All", "全部"], label: ["All Connections", "全部连接"] },
  { v: "phone", chip: ["Phone Chat", "手机聊天"], label: ["Chat on Your Phone", "在手机上聊天"], links: ["chat-store", "chat-router", "router-models"], parts: ["chat", "store", "router", "models", "net"],
    steps: [["The chat page opens your home base with a code made from your key, and loads your memory and chat list. (Without a home base, they stay in this browser.)", "聊天页面用一个由你的密钥算出的代码打开家庭基地，载入你的记忆和对话列表。（没有家庭基地时，它们只留在这个浏览器里。）"],
            ["You send a message: the page sends the conversation, with your memory, straight to the host, with your key. Your home base is not in the way.", "你发出消息：页面用你的密钥把对话连同你的记忆直接发给主机，不经过家庭基地。"],
            ["The router checks the key, queues the request and streams the answer back from the model.", "路由器核对密钥、排队，并把模型的回答实时传回。"],
            ["The page saves the finished chat to your home base, so your other devices see it. The host keeps nothing.", "页面把完成的对话存到家庭基地，你的其他设备也能看到。主机什么都不保存。"]] },
  { v: "oc", chip: ["OpenCode", "OpenCode"], label: ["OpenCode on Your Computer", "电脑上的 OpenCode"], links: ["oc-store", "oc-router", "oc-media", "router-models", "media-router"], parts: ["oc", "store", "router", "models", "media", "net"],
    steps: [["With /memory on, the memory plugin reads your memory from your home base (a code made from your key), or from files on this computer if you have no home base.", "打开 /memory on 后，记忆插件从家庭基地读取你的记忆（用由密钥算出的代码），没有家庭基地时从这台电脑上的文件读取。"],
            ["Each turn, OpenCode sends the conversation to the router with your key, which the installer saved in OpenCode's settings.", "每一轮，OpenCode 用你的密钥把对话发给路由器；密钥是安装脚本存在 OpenCode 设置里的。"],
            ["When the agent makes a picture, video or 3D model, or uses ComfyUI or Studio, that job goes to the host with the same key.", "当智能体生成图片、视频或 3D 模型，或使用 ComfyUI、Studio 时，任务用同一个密钥发给主机。"],
            ["The results come back locked to your key, and the plugin saves them on your computer.", "结果用你的密钥加密后返回，插件把它们保存到你的电脑上。"]] },
  { v: "claude", chip: ["Claude → Everything", "Claude → 总管"], label: ["Claude Asks Everything", "Claude 问总管"], links: ["agents-every", "hb-tasks", "tasks-router", "router-models"], parts: ["agents", "every", "store", "tasks", "router", "models", "net"],
    steps: [["Claude (claude.ai, Claude Code…) sends a request to Everything on your home base with its own token. You signed it in once with your key; it never kept the key.", "Claude（claude.ai、Claude Code……）用它自己的令牌向家庭基地上的“总管”发送请求。你曾用密钥给它登录过一次，它并没有保存密钥。"],
            ["Everything picks the chat the request belongs in and runs it there, with that chat's history and memory.", "“总管”找出请求所属的对话，结合那个对话的历史和记忆来运行。"],
            ["Your home base sends it to the host with your key (it keeps a copy for this). With tools it becomes an agent task on the task server, which sends each model step through the router.", "家庭基地用你的密钥（它为此保存了一份）把请求发给主机。需要工具时，它会成为任务服务器上的智能体任务，每一步模型调用都经过路由器。"],
            ["The answer goes back to Claude and is saved in that chat, where you see it on all your devices.", "回答返回给 Claude，同时存进那个对话，你在所有设备上都能看到。"]] },
  { v: "sched", chip: ["A Schedule", "定时任务"], label: ["A Schedule Runs", "定时任务运行"], links: ["hb-tasks", "tasks-router", "router-models"], parts: ["sched", "store", "tasks", "router", "models", "net"],
    steps: [["At the set time your home base starts the run, even when your other devices are off.", "到了设定的时间，家庭基地开始运行，即使你的其他设备都关着。"],
            ["It sends the run to the host with your key, as background work: its model steps go through the router after anyone's chat, so it never makes anyone wait.", "它用你的密钥把运行发到主机，作为后台工作：它的模型调用排在别人的聊天之后经过路由器，所以不会让任何人等待。"],
            ["The result is saved in a chat on your home base, and your phone gets a notification.", "结果存进家庭基地上的一个对话，你的手机会收到通知。"]] },
  { v: "handoff", chip: ["Agent → Task Server", "智能体 → 任务服务器"], label: ["An Agent Hands Off a Task", "智能体交出任务"], links: ["agents-tasks", "tasks-router", "router-models", "tasks-media", "media-router"], parts: ["agents", "tasks", "router", "models", "media", "net"],
    steps: [["An agent connected to the host's task server sends it a whole task. It signed in once with your key and uses its own token from then on.", "连接到主机任务服务器的智能体把整个任务交给它。它曾用你的密钥登录过一次，之后都用自己的令牌。"],
            ["The task server runs an OpenCode agent in a sandbox. Each of its model steps waits in the router's line like everyone else's; a picture or a sound goes to the media tools, which ask the router for memory first.", "任务服务器在沙盒里运行一个 OpenCode 智能体。它的每一步模型调用都和其他人一样在路由器的队列里排队；生成图片或声音时交给媒体工具，媒体工具先向路由器申请内存。"],
            ["The answer and files go back to that agent, locked to your key until it fetches them.", "答案和文件返回给那个智能体，在它取走之前都用你的密钥加密。"]] }
];
var KIND = { key: ["your key", "你的密钥"], code: ["a code made from your key", "由密钥算出的代码"],
             token: ["an agent's own token", "智能体自己的令牌"], inner: ["inside the host", "主机内部"] };

function mapSvg() {
  var s = '<svg class="pmap" viewBox="0 0 1300 680" role="group" aria-label="' +
    esc(L("How your devices, your home base and the shared host connect", "你的设备、家庭基地和共享主机如何连接")) + '">' +
    '<defs>' + ["key", "code", "token", "inner"].map(function (k) {
      return '<marker id="pm-ah-' + k + '" class="pm-ah ' + k + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker>';
    }).join("") + '</defs>';
  // places
  s += '<text class="pm-zh" x="20" y="34">' + esc(L("Your Devices", "你的设备")) + '</text>' +
       '<text class="pm-zs" x="20" y="54">' + esc(L("phone or computer, anywhere", "任何地方的手机或电脑")) + '</text>';
  s += '<rect class="pm-zone hb" x="380" y="300" width="280" height="278" rx="16"/>' +
       '<text class="pm-zh" x="400" y="328">' + esc(L("Your Home Base", "你的家庭基地")) + '</text>' +
       '<text class="pm-zs" x="400" y="346">' + esc(L("optional · your always-on Mac or PC", "可选 · 你一直开着的 Mac 或电脑")) + '</text>';
  s += '<rect class="pm-zone host" x="740" y="20" width="550" height="642" rx="16"/>' +
       '<text class="pm-zh" x="800" y="52">' + esc(L("The Shared Host", "共享主机")) + '</text>' +
       '<text class="pm-zs" x="800" y="72">' + esc(L("MacBook Pro · M5 Max · 128 GB · the router is the hub", "MacBook Pro · M5 Max · 128 GB · 路由器是中枢")) + '</text>';
  // the funnel: the host's front door, tappable
  s += '<g class="pm-node pm-net" data-v="net" tabindex="0" role="button" aria-label="' + esc(T(PARTS.net.label)) + '">' +
       '<rect x="752" y="92" width="26" height="558" rx="8"/>' +
       '<text class="pm-bandtext" transform="translate(770 371) rotate(-90)" text-anchor="middle">' +
       esc(L("Tailscale Funnel · one public HTTPS address", "Tailscale Funnel · 唯一的公开 HTTPS 地址")) + '</text></g>';
  // lines (under the boxes)
  LINKS.forEach(function (ln) {
    s += '<g class="pm-edge ' + ln.kind + '" data-l="' + ln.id + '"><path d="' + ln.d + '" marker-end="url(#pm-ah-' + ln.kind + ')"' +
         (ln.two ? ' marker-start="url(#pm-ah-' + ln.kind + ')"' : '') + '/>' +
         (ln.label ? '<text x="' + ln.at[0] + '" y="' + ln.at[1] + '" text-anchor="' + (ln.anchor || "middle") + '">' + esc(T(ln.label)) + '</text>' : '') + '</g>';
  });
  Object.keys(BOX).forEach(function (id) {
    var b = BOX[id], p = PARTS[id];
    s += '<g class="pm-node" data-v="' + id + '" tabindex="0" role="button" aria-label="' + esc(T(p.label)) + '">' +
         '<rect x="' + b[0] + '" y="' + b[1] + '" width="' + b[2] + '" height="' + b[3] + '" rx="12"/>' +
         '<text class="t" x="' + (b[0] + 14) + '" y="' + (b[1] + (b[3] > 56 ? 29 : 22)) + '">' + esc(T(p.label)) + '</text>' +
         '<text class="s" x="' + (b[0] + 14) + '" y="' + (b[1] + (b[3] > 56 ? 50 : 40)) + '">' + esc(T(p.sub)) + '</text></g>';
  });
  return s + '</svg>';
}
function legend() {
  return '<div class="pm-legend">' + ["key", "code", "token", "inner"].map(function (k) {
    return '<span><svg width="34" height="10" aria-hidden="true"><line class="pm-sample ' + k + '" x1="1" y1="5" x2="33" y2="5"/></svg>' +
      esc(T(KIND[k])) + '</span>';
  }).join("") + '</div>';
}
function initMap(root) {
  root.insertAdjacentHTML("beforeend",
    btnRow(JOURNEYS.map(function (j, i) { return { v: j.v, label: esc(T(j.chip)), on: i === 0 }; }), "pm-journeys") +
    legend() +
    '<p class="muted small pm-swipe">' + esc(L("Swipe sideways to see the whole picture.", "左右滑动查看完整图。")) + '</p>' +
    '<div class="pmap-wrap">' + mapSvg() + '</div>' +
    '<div class="explain" id="map-out"></div>');
  var svg = root.querySelector(".pmap"), out = $("#map-out", root);
  function trace(v) {
    var j = JOURNEYS.filter(function (x) { return x.v === v; })[0];
    root.querySelectorAll(".pm-journeys .chip").forEach(function (b) { b.classList.toggle("on", b.dataset.v === v); });
    svg.classList.toggle("focus", !!j.links);
    svg.querySelectorAll(".pm-edge").forEach(function (e) { e.classList.toggle("hot", !!j.links && j.links.indexOf(e.dataset.l) >= 0); });
    svg.querySelectorAll(".pm-node").forEach(function (n) { n.classList.toggle("hot", !!j.parts && j.parts.indexOf(n.dataset.v) >= 0); n.classList.remove("on"); });
    if (!j.steps) {
      out.innerHTML = '<h3>' + esc(L("Three places", "三个地方")) + '</h3><p>' +
        esc(L("Your devices talk to the shared host for anything a model does, and to your home base (if you have one) for your memory, chats and schedules. Your home base also talks to the host, for schedules and Everything. Inside the host the router is the hub: it answers every model request and hands out the memory, and the media tools and the task server are its clients (the grey lines). Tap a part, or pick a journey above.",
              "你的设备在需要模型做事时和共享主机通信，在需要记忆、对话和定时任务时和家庭基地（如果有）通信。家庭基地也会为定时任务和“总管”和主机通信。在主机内部，路由器是中枢：它处理每个模型请求并分配内存，媒体工具和任务服务器都是它的使用者（灰色的线）。点一个部分，或在上面选一条路线。")) + '</p>';
      return;
    }
    out.innerHTML = '<h3>' + esc(T(j.label)) + '</h3><ol class="pm-steps">' + j.steps.map(function (st) { return '<li>' + esc(T(st)) + '</li>'; }).join("") + '</ol>';
  }
  function show(id, scroll) {
    var p = PARTS[id];
    svg.querySelectorAll(".pm-node").forEach(function (n) { n.classList.toggle("on", n.dataset.v === id); });
    out.innerHTML = '<h3>' + esc(T(p.label)) + '</h3><p>' + esc(T(p.text)) + '</p><p class="muted small"><b>' + esc(L("Where it lives:", "运行位置：")) + '</b> ' + esc(T(p.where)) + '</p><p class="muted small"><b>' + esc(L("Where to see it:", "在本站哪里看：")) + '</b> ' + esc(T(p.see)) + '</p>';
    if (scroll && window.innerWidth < 760 && out.scrollIntoView) out.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  root.addEventListener("click", function (e) {
    var c = e.target.closest(".pm-journeys .chip");
    if (c) { trace(c.dataset.v); return; }
    var n = e.target.closest(".pm-node");
    if (n) show(n.dataset.v, true);
  });
  root.addEventListener("keydown", function (e) {
    var n = e.target.closest && e.target.closest(".pm-node");
    if (n && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); show(n.dataset.v, false); }
  });
  trace("all");
}

// ───────────────────────── 2. follow a request ─────────────────────────
var STEPS = [
  { stage: 0, t: ["You Press Enter", "你按下回车"], p: ["OpenCode (or the chat page) sends the whole conversation to the host over HTTPS, with your key. A long agent session sends a lot of text every time, which is why request sizes matter later.", "OpenCode（或聊天页面）带着你的密钥，通过 HTTPS 把整段对话发送给主机。智能体会话很长时，每次都要发送大量文本，所以请求的大小在后面的步骤里很关键。"] },
  { stage: 1, t: ["The Key Is Checked", "检查密钥"], p: ["The router looks at your key. A wrong or removed key gets an immediate error (HTTP 401); a key that may not use that model gets a 403. Some models and the image, video, 3D, ComfyUI and Studio tools are restricted to certain keys.", "路由器检查你的密钥。密钥错误或已被删除，会立即返回错误（HTTP 401）；密钥没有使用该模型的权限，会返回 403。有些模型以及图像、视频、3D、ComfyUI 和 Studio 工具只对特定的密钥开放。"] },
  { stage: 2, t: ["The Router Sizes the Request", "路由器估算请求大小"], p: ["It estimates the tokens (about one per 2.8 characters, on the high side) and adds room for the answer. Memory needed ≈ the model’s weights, if it isn't loaded yet, plus “conversation memory” (KV cache) that grows with every token.", "它估算 token 数（大约每 2.8 个字符一个，故意偏多），再为回答留出空间。所需内存 ≈ 模型权重（如果还没加载）加上随 token 增长的“对话记忆”（KV 缓存）。"] },
  { stage: 3, t: ["You Wait Your Turn", "排队等待"], p: ["Requests are served strictly first-in first-out; nobody can skip ahead. While you wait the router keeps the connection alive, so the client shows “queued” instead of failing. It gives up after an hour.", "请求严格按先来后到处理，谁也不能插队。等待期间，路由器会保持连接，所以客户端显示的是“排队中”，而不是报错。最多等一小时。"] },
  { stage: 4, t: ["The Model Is Made Ready", "准备好模型"], p: ["If the model isn't loaded, it is started (10–15 seconds). If the budget is full, the router first stops the idle model used longest ago. The biggest model, Gemma 4 31B (79.5 GB), always means the other idle models must go; Qwen4 35B-A3B 8-bit (69 GB) usually does.", "如果模型还没加载，就先启动它（10–15 秒）。预算满了的话，路由器会先停掉最久没用的闲置模型。最大的模型 Gemma 4 31B（79.5 GB）一来，其他闲置模型都得让位；Qwen4 35B-A3B 8-bit（69 GB）一来，通常也是如此。"] },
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
    small: [["inkling", 0], ["inkling", 700], ["inkling", 1400]],
    big: [["inkling", 0], ["qwen48", 800], ["qwen4ou8", 4200]],
    image: [["qwen48", 0], ["job:comfy", 5200], ["qwen48", 10500]]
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
  var cur = "qwen48";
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
  var cur = "qwen48";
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
