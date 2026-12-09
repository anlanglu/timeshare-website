/* Chat with the host's models in the browser: luckysourdough.com/chat.html, and the
   host's own copy at https://mtplx-host.taild96075.ts.net/status/chat.html.

   Sign-in   An mtplx key, checked with GET /v1/models (which also says which models the
             key may use). Kept in sessionStorage, or localStorage with "Remember me".
   Storage   Conversations live in this browser only (localStorage, one list per key, so
             two people sharing a browser do not see each other's chats), like OpenCode on
             your own computer. The host keeps no transcript.
   Replies   Streamed from the router (/<provider>/v1/chat/completions). With "Keep replies
             going" on (the default) each reply is a resumable chat (x-mtplx-resume): if the
             connection drops or a phone sleeps, the page retries with the same resume key
             and the host replays the whole reply instead of generating it again. Leaving
             the page marks the reply "background" so it finishes; Stop cancels it
             (POST /v1/chat/jobs/background and /cancel, by conversation id).
   Tools     With "Tools" on (the default when the key may use agent mode), a message runs as
             an agent task on the host's task server (/tasks/v1/agent, mtplx_agent.py): a
             real OpenCode agent in a sandbox with a shell, files, web search and fetch, and
             ComfyUI for keys that have it. The task gets the conversation so far as text and
             the previous agent reply's files (inherit); the page polls its progress (tool
             calls), then shows the answer, pictures inline and other files as downloads.
             The task runs on the host, so a sleeping phone or a reload picks it up again.
   Servers   Settings lists the person's connected MCP servers (any https address on the
             public internet) and adds new ones: sign-in automatic (OAuth on the service's own
             page, or paste the localhost address it ends on), an API key/header, or none; and
             access read-only or full, changeable later. Everything is sealed to the key on the
             host (mtplx_connect.py); the task gateway adds the credentials, and for read-only
             connections refuses tools that change things.
   Compaction When a conversation gets long (half the model's window in plain chat, 45,000
             characters once tools are in use) the page starts a background chat job on the
             host (POST /v1/chat/jobs) that summarises the older part, and moves on. The job
             waits behind live chats and survives the page closing; the page collects it on
             the next message, the next visit, or while open, and never waits for it. The
             model then gets the summary (in the system message) plus the newest messages
             word for word; the browser keeps the full chat. Near the hard limit with no
             summary yet, the oldest messages are left out of that one request.
   Models    The ones the key may use; status.json says which are loaded right now.
   Safety    Model output goes through a small Markdown renderer that escapes everything
             first (no raw HTML); links must be http(s) or mailto. chat.html's CSP blocks
             inline script. The router allows this origin (mtplx-router.py CORS_ORIGINS). */
(function () {
"use strict";

var L = window.MtplxI18n.L;   // i18n.js loads first; L reads the live language

// Chinese words for the raw status keys this file renders; unknown keys fall through
var STATUS = {loaded: "已加载", loading: "加载中", ready: "就绪", "not loaded": "未加载",
              starting: "启动中", stopping: "停止中", idle: "空闲", running: "运行中",
              stopped: "已停止", interrupted: "已中断", error: "错误"};
function statWord(x) { return L(x, STATUS[x] || x); }
// an Error that keeps both languages, so the sign-in page can re-render after a switch
function bErr(en, zh) { var e = new Error(L(en, zh)); e.en = en; e.zh = zh; return e; }

var HOST = "https://mtplx-host.taild96075.ts.net";
var API = location.origin === HOST ? "" : HOST;
var TASKS = HOST + "/tasks";                 // the task server (agent mode)
var PREFERRED = ["mtplx-qwen4-35b-a3b-openuncensored", "mtplx-qwen4-35b-a3b",
                 "mtplx-qwen4-35b-a3b-openuncensored-8bit", "mtplx-inkling-2-mini-optimized-quality"];
var KEY_NAME = "mtplx.chat.key", SETTINGS_NAME = "mtplx.chat.settings";
// The router's queue notice; older replies may contain it, so it is also removed from history.
var QUEUE_NOTICE = /\[mtplx\] Queued for [^\n]*?\(position (\d+) in queue\)[^\n]*?once it is admitted\.\s*/;
var QUEUE_NOTICE_ALL = /\[mtplx\] Queued for [^\n]*?once it is admitted\.\s*/g;
function cleanReply(s) { return (s || "").replace(QUEUE_NOTICE_ALL, ""); }
var MAX_IMAGES = 4, IMAGE_EDGE = 1568, RETRIES = 6;
var COMPACT_SHARE = 0.5, COMPACT_TOOLS_CHARS = 45000, KEEP_TAIL_CHARS = 24000,
    MIN_SUMMARISE_CHARS = 8000, HARD_SHARE = 0.85, TOOLS_TRANSCRIPT_CHARS = 60000;
function summaryAsk() {
  // model-facing; resolved at call time so a summary matches the current language
  return L("[A note from the chat page, not from the person.] Summarise the conversation " +
    "above so it can continue after the older messages are removed. Keep what matters: who the " +
    "person is and what they want, decisions and conclusions, facts, numbers, names, code and file " +
    "names, open questions, and anything they asked you to remember. If an earlier summary is " +
    "included above, fold it in. Use compact bullet points, at most about 800 words. Write only the " +
    "summary.",
    "[这是聊天页面附加的说明，不是用户写的。] 请总结上面的对话，以便删除较早的消息后对话还能继续。" +
    "保留重要内容：用户是谁、想要什么；做出的决定和结论；事实、数字、名称、代码和文件名；尚未解决的问题；" +
    "以及用户要求你记住的任何事情。如果上面已经有一份旧摘要，请把它合并进来。用简洁的要点列出，最多约 1500 字。" +
    "只输出摘要。");
}

var $ = function (s) { return document.querySelector(s); };
var S = {key: "", tag: "", models: [], byId: {}, convs: [], cur: null, busy: null, images: [],
         loaded: {}, agent: {agent: false}, blobs: {}, watching: {}, signinErr: null,
         settings: {resume: true, model: "", tools: true, minutes: 20}};

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c];
  });
}
function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  var a = new Uint8Array(16); crypto.getRandomValues(a);
  return Array.from(a, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function fmtDur(s) {
  s = Math.max(0, Math.round(s));
  if (s < 60) return s + L("s", " 秒");
  if (s < 3600) return Math.floor(s / 60) + L("m ", " 分 ") + (s % 60) + L("s", " 秒");
  return Math.floor(s / 3600) + L("h ", " 小时 ") + String(Math.floor(s % 3600 / 60)).padStart(2, "0") + L("m", " 分");
}
function ago(t) {
  var s = (Date.now() - t) / 1000;
  if (s < 60) return L("now", "刚刚");
  if (s < 3600) return Math.floor(s / 60) + L("m", " 分钟前");
  if (s < 86400) return Math.floor(s / 3600) + L("h", " 小时前");
  return new Date(t).toLocaleDateString(undefined, {month: "short", day: "numeric"});
}
function fmtSize(n) {
  n = +n || 0;
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
  return (n / 1048576).toFixed(1) + " MB";
}
function toast(text) {
  var t = $("#toast"); t.textContent = text; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(function () { t.hidden = true; }, 4000);
}
async function sha256hex(s) {
  var d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
}

// ---------------------------------------------------------------- storage

function convKey() { return "mtplx.chat.convs." + S.tag; }
function loadJSON(store, k, def) {
  try { var v = store.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; }
}
function saveSettings() { try { localStorage.setItem(SETTINGS_NAME, JSON.stringify(S.settings)); } catch (e) {} }
function stripImages(conv) {
  var n = 0;
  conv.messages.forEach(function (m) {
    if (m.images && m.images.length) { n += m.images.length; m.dropped = (m.dropped || 0) + m.images.length; m.images = []; }
  });
  return n;
}
function saveConvs() {
  var data = function () {
    return JSON.stringify(S.convs.map(function (c) {
      return Object.assign({}, c, {messages: c.messages.map(function (m) {
        var o = Object.assign({}, m); delete o.note;
        if (o.status === "waiting" || o.status === "streaming") o.status = "interrupted";
        return o;
      })});
    }));
  };
  try { localStorage.setItem(convKey(), data()); return; } catch (e) { /* quota: drop pictures */ }
  var dropped = 0;
  S.convs.slice().sort(function (a, b) { return a.updated - b.updated; }).forEach(function (c) {
    if (c !== S.cur) dropped += stripImages(c);
  });
  try { localStorage.setItem(convKey(), data()); } catch (e) {
    if (S.cur) dropped += stripImages(S.cur);
    try { localStorage.setItem(convKey(), data()); } catch (e2) { toast(L("This browser's storage is full: delete some chats.", "这个浏览器的存储空间已满，请删除一些对话。")); return; }
  }
  if (dropped) toast(L("Storage was full: pictures in older chats were removed from this browser.", "存储空间已满：较早对话里的图片已从这个浏览器中移除。"));
}
var saveTimer = 0;
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveConvs, 1500); }

// ---------------------------------------------------------------- API

function authHeaders(extra) {
  return Object.assign({"Authorization": "Bearer " + S.key}, extra || {});
}
async function errText(resp) {
  try {
    var j = await resp.json();
    var e = j && j.error;
    return (e && (e.message || e)) || "";
  } catch (e2) { return ""; }
}
function post(path, body, keepalive) {
  return fetch(API + path, {method: "POST", keepalive: !!keepalive,
    headers: authHeaders({"Content-Type": "application/json"}), body: JSON.stringify(body)})
    .catch(function () {});
}

async function loadModels() {
  var r = await fetch(API + "/v1/models", {headers: authHeaders()});
  if (r.status === 401 || r.status === 403) throw bErr("That key was not accepted.", "密钥没有被接受。");
  if (!r.ok) throw bErr("The host answered " + r.status + ". Try again in a moment.",
                       "主机返回了 " + r.status + "。稍后再试。");
  var mine = (await r.json()).data || [];
  var cat = {};
  try {
    var c = await (await fetch(API + "/router/models")).json();
    (c.providers || []).forEach(function (p) { cat[p.id] = p; });
  } catch (e) {}
  S.models = mine.map(function (m) {
    var p = cat[m.id] || {};
    return {id: m.id, prefix: p.prefix || "", name: p.display || m.id,
            context: m.context_length || p.context_length || 0,
            maxOut: m.max_output_tokens || p.max_output_tokens || 16384,
            vision: p.vision !== false, fast: !!p.fast_lane};
  }).sort(function (a, b) {
    var ia = PREFERRED.indexOf(a.id), ib = PREFERRED.indexOf(b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name);
  });
  S.byId = {};
  S.models.forEach(function (m) { S.byId[m.id] = m; });
}

async function loadAgentInfo() {
  try {
    var r = await fetch(TASKS + "/v1/agent/info", {headers: authHeaders()});
    S.agent = r.ok ? await r.json() : {agent: false, why: "the host's task server answered " + r.status};
  } catch (e) { S.agent = {agent: false, why: "the host's task server did not answer"}; }
}
function toolsOn() { return !!(S.agent.agent && S.settings.tools); }

function isLoaded(id) { var st = S.loaded[id]; return !!st && st !== "stopped" && st !== "error"; }
async function pollStatus() {
  try {
    var d = await (await fetch(HOST + "/status/status.json?_=" + Date.now())).json();
    var loaded = {};
    Object.keys(d.models || {}).forEach(function (k) {
      var m = d.models[k]; if (m && m.model_id) loaded[m.model_id] = m.status;
    });
    S.loaded = loaded;
    renderModels();
  } catch (e) {}
  clearTimeout(pollStatus.timer);
  pollStatus.timer = setTimeout(pollStatus, 30000);
}

function defaultModel() {
  // the chosen model, else a loaded one, else the first preferred one; the fast
  // lane is always loaded, so it is the default only when it is the only model
  if (S.settings.model && S.byId[S.settings.model]) return S.settings.model;
  var big = S.models.filter(function (m) { return !m.fast; });
  var loaded = big.filter(function (m) { return isLoaded(m.id); });
  return (loaded[0] || big[0] || S.models[0] || {}).id || "";
}

// ---------------------------------------------------------------- Markdown (escape first)

function inline(s) {
  var codes = [];
  s = s.replace(/`([^`\n]+)`/g, function (m, c) { codes.push(c); return "\u0001" + (codes.length - 1) + "\u0001"; });
  s = esc(s);
  s = s.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, function (m, t, u) {
    return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + t + "</a>";
  });
  s = s.split(/(<a [^>]*>.*?<\/a>)/).map(function (part, i) {
    if (i % 2) return part;
    return part.replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"&])/g, function (m, pre, u) {
      return pre + '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + "</a>";
    });
  }).join("");
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
       .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
       .replace(/~~([^~\n]+)~~/g, "<del>$1</del>")
       .replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?!\w)/g, "$1<em>$2</em>");
  return s.replace(/\u0001(\d+)\u0001/g, function (m, i) { return "<code>" + esc(codes[+i]) + "</code>"; });
}
function codeBlock(b) {
  return '<div class="code"><div class="code-head"><span>' + esc(b.lang || L("code", "代码")) +
    '</span><button type="button" class="copy-code">' + esc(L("Copy", "复制")) + "</button></div><pre><code>" +
    esc(b.code) + "</code></pre></div>";
}
function cells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); });
}
function md(src) {
  var blocks = [];
  src = String(src || "").replace(/\r\n/g, "\n").replace(/[\u0000\u0001]/g, "");
  // fenced code; an unclosed fence (still streaming) runs to the end
  src = src.replace(/(^|\n)```([^\n`]*)\n([\s\S]*?)(?:\n```[ \t]*(?=\n|$)|$)/g, function (m, pre, lang, code) {
    blocks.push({lang: lang.trim(), code: code});
    return pre + "\u0000" + (blocks.length - 1) + "\u0000";
  });
  var lines = src.split("\n"), html = "", para = [], list = null, m, i;
  function flushPara() { if (para.length) { html += "<p>" + para.map(inline).join("<br>") + "</p>"; para = []; } }
  function flushList() {
    if (!list) return;
    html += (list.type === "ol" && list.start !== 1 ? '<ol start="' + list.start + '">' : "<" + list.type + ">") +
      list.items.map(function (it) { return "<li>" + inline(it) + "</li>"; }).join("") + "</" + list.type + ">";
    list = null;
  }
  for (i = 0; i < lines.length; i++) {
    var line = lines[i];
    if ((m = line.match(/^\u0000(\d+)\u0000$/))) { flushPara(); flushList(); html += codeBlock(blocks[+m[1]]); continue; }
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      flushPara(); flushList();
      var lvl = Math.min(6, m[1].length + 2);
      html += "<h" + lvl + ">" + inline(m[2]) + "</h" + lvl + ">"; continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushPara(); flushList(); html += "<hr>"; continue; }
    if (/^\s*>/.test(line)) {
      flushPara(); flushList();
      var q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
      i--; html += "<blockquote>" + md(q.join("\n")) + "</blockquote>"; continue;
    }
    if (line.indexOf("|") >= 0 && i + 1 < lines.length &&
        /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      flushPara(); flushList();
      var head = cells(line), rows = [];
      i += 2;
      while (i < lines.length && lines[i].indexOf("|") >= 0 && lines[i].trim()) { rows.push(cells(lines[i])); i++; }
      i--;
      html += '<div class="table-wrap"><table><thead><tr>' +
        head.map(function (c) { return "<th>" + inline(c) + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + inline(c) + "</td>"; }).join("") + "</tr>"; }).join("") +
        "</tbody></table></div>";
      continue;
    }
    if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) {
      flushPara();
      if (!list || list.type !== "ul") { flushList(); list = {type: "ul", items: []}; }
      list.items.push(m[1]); continue;
    }
    if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) {
      flushPara();
      if (!list || list.type !== "ol") { flushList(); list = {type: "ol", items: [], start: +m[1]}; }
      list.items.push(m[2]); continue;
    }
    if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += " " + line.trim(); continue; }
    flushList(); para.push(line);
  }
  flushPara(); flushList();
  return html;
}

// ---------------------------------------------------------------- rendering

function convTitle(c) {
  var first = c.messages.find(function (m) { return m.role === "user" && m.content; });
  if (!first) return "New chat";
  var t = first.content.split("\n")[0].trim();
  return t.length > 48 ? t.slice(0, 47) + "…" : t;
}
// display title: the stored "New chat" sentinel is chrome, so it follows the language
function convLabel(c) {
  return (!c.title || c.title === "New chat") ? L("New chat", "新建对话") : c.title;
}
function renderList() {
  var list = $("#conv-list");
  var convs = S.convs.slice().sort(function (a, b) { return b.updated - a.updated; });
  list.innerHTML = convs.length ? convs.map(function (c) {
    return '<div class="conv' + (c === S.cur ? " on" : "") + '" data-id="' + esc(c.id) + '">' +
      '<button type="button" class="conv-open">' + esc(convLabel(c)) +
      '<span class="muted">' + esc(ago(c.updated)) + "</span></button>" +
      '<button type="button" class="conv-del" aria-label="' + esc(L("Delete this chat", "删除此对话")) +
      '" title="' + esc(L("Delete", "删除")) + '">×</button></div>';
  }).join("") : '<p class="muted small side-empty">' + L("No chats yet.", "还没有对话。") + "</p>";
}
function renderModels() {
  var sel = $("#model");
  var cur = (S.cur && S.cur.model) || defaultModel();
  sel.innerHTML = S.models.map(function (m) {
    return '<option value="' + esc(m.id) + '"' + (m.id === cur ? " selected" : "") + ">" +
      esc(m.name) + (isLoaded(m.id) ? " ●" : "") + "</option>";
  }).join("");
  var st = $("#model-state"), hint = $("#hint");
  var m = S.byId[cur];
  if (!m) { st.textContent = ""; hint.textContent = ""; return; }
  var loaded = isLoaded(m.id), other = S.models.find(function (x) { return x.id !== m.id && isLoaded(x.id); });
  st.className = "model-state " + (loaded ? "ok" : "off");
  st.textContent = loaded ? "● " + statWord("ready") : statWord("not loaded");
  var conns = (S.agent.connections || []).filter(function (c) {
    return typeof c === "string" || modelLevel(c, m.id) !== "none";
  }).map(function (c) { return typeof c === "string" ? c : c.name; });
  var base = toolsOn()
    ? L("Tools on: the agent can run code and search the web", "工具已开启：智能体可以运行代码、上网搜索") +
      (S.agent.comfy ? L(", and make pictures", "、生成图片") : "") +
      (conns.length ? L(", and use ", "、使用 ") + conns.join(L(", ", "、")) : "") +
      L(". Slower than plain chat.", "。速度会比普通聊天慢一些。")
    : L("Chats are saved in this browser only.", "对话记录只保存在这个浏览器里。");
  if (m.fast) base = L("Fast lane: a small model that stays loaded and skips the queue. Quick, but " +
    "weaker on hard problems", "快速通道：一个常驻内存、无需排队的小模型。响应快，但处理难题的能力弱一些") +
    (m.vision ? L(".", "。") : L(", and it reads text only.", "，而且只能处理文字。")) +
    (toolsOn() ? L(" Tools are on.", " 工具已开启。") : "");
  hint.textContent = loaded || !Object.keys(S.loaded).length ? base :
    L("This model is not loaded: the first reply waits while it loads (often 15–60 s)",
      "这个模型还没有加载：第一条回复要等它加载完（通常需要 15–60 秒）") +
    (other ? L(", or switch to ", "，或者换用已经加载的 ") + other.name + L(", which is.", "。") : L(".", "。"));
  if (S.cur && S.cur.compacting) hint.textContent += L(" Summarising older messages in the background.",
    " 正在后台总结较早的消息。");
  renderTools();
}
function renderTools() {
  var b = $("#tools");
  b.hidden = !S.agent.agent;
  b.setAttribute("aria-pressed", toolsOn() ? "true" : "false");
  var tlist = S.agent.tools || "";
  b.title = !S.agent.agent ? "" : toolsOn()
    ? L("Tools on. With tools, the agent has " + tlist, "工具已开启。开启后，智能体可以使用：" + tlist)
    : L("Tools off. With tools, the agent has " + tlist, "工具已关闭。开启后，智能体可以使用：" + tlist);
}
function toolLi(x) {
  return '<li' + (x.status === "error" ? ' class="bad"' : "") + '><span class="tool-name">' + esc(x.tool || "?") +
    "</span> " + esc(x.input || "") + "</li>";
}
function filesHTML(m) {
  var id = m.agent.id;
  return '<div class="files">' + m.agent.files.map(function (f) {
    var k = id + "|" + f.path, attrs = ' data-task="' + esc(id) + '" data-path="' + esc(f.path) + '"';
    if (/\.(png|jpe?g|webp|gif)$/i.test(f.path)) {
      var b = S.blobs[k];
      return '<button type="button" class="file-img"' + attrs + ' title="' + esc(L("Download", "下载") + " " + f.path) + '">' +
        (b && b !== "expired" ? '<img alt="' + esc(f.path) + '" src="' + esc(b) + '">' :
         '<span class="muted small">' + (b === "expired" ? L("expired: ", "已过期：") : L("loading ", "加载中 ")) + esc(f.path) + "</span>") + "</button>";
    }
    return '<button type="button" class="file-chip"' + attrs + '>⬇ ' + esc(f.path) +
      ' <span class="muted">' + esc(fmtSize(f.size)) + "</span></button>";
  }).join("") + "</div>";
}
function agentHTML(m, live) {
  var h = "", a = m.agent || {};
  var tools = live ? a.recent || [] : a.tools || [];
  if (live) {
    h += '<div class="waiting"><span class="dot pulse"></span> ' +
      esc(m.note || (a.id ? (tools.length ? L("Working", "正在处理") : L("Starting the agent", "正在启动智能体")) : L("Sending", "正在发送"))) + "… " +
      fmtDur((Date.now() - (m.started || Date.now())) / 1000) +
      (a.toolCalls ? " · " + a.toolCalls + L(a.toolCalls > 1 ? " tool calls" : " tool call", " 次工具调用") : "") + "</div>";
    if (tools.length) h += '<ul class="tool-list">' + tools.slice(-8).map(toolLi).join("") + "</ul>";
  } else if (tools.length) {
    h += '<details class="think"' + (m.thinkOpen ? " open" : "") + "><summary>" +
      L("Used " + tools.length + " tool" + (tools.length > 1 ? "s" : ""), "已使用 " + tools.length + " 个工具") +
      '</summary><ul class="tool-list">' + tools.map(toolLi).join("") + "</ul></details>";
  }
  if (m.content) h += '<div class="md">' + md(m.content) + "</div>";
  if (!live && a.files && a.files.length) h += filesHTML(m);
  return h;
}
function msgHTML(m) {
  if (m.role === "user") {
    return '<div class="msg user" data-id="' + esc(m.id) + '"><div class="bubble">' +
      (m.images && m.images.length ? '<div class="imgs">' + m.images.map(function (u) {
        return '<img alt="' + esc(L("attached picture", "附图")) + '" src="' + esc(u) + '">'; }).join("") + "</div>" : "") +
      (m.dropped ? '<p class="muted small">' + L("(" + m.dropped + " picture" + (m.dropped > 1 ? "s" : "") +
        " removed from this browser's storage)",
        "（" + m.dropped + " 张图片已从这个浏览器的存储中移除）") + "</p>" : "") +
      '<div class="text">' + esc(m.content).replace(/\n/g, "<br>") + "</div></div></div>";
  }
  var live = m.status === "waiting" || m.status === "streaming";
  var h = '<div class="msg asst' + (live ? " live" : "") + '" data-id="' + esc(m.id) + '">';
  if (m.kind === "agent") {
    h += agentHTML(m, live);
  } else {
  if (m.reasoning) {
    var secs = ((m.contentAt || (live ? Date.now() : m.ended || Date.now())) - (m.started || Date.now())) / 1000;
    h += '<details class="think"' + (m.thinkOpen ? " open" : "") + "><summary>" +
      (live && !m.content ? L("Thinking… ", "思考中… ") + fmtDur(secs) : L("Thought for ", "思考了 ") + fmtDur(secs)) +
      '</summary><div class="think-body">' + esc(m.reasoning).replace(/\n/g, "<br>") + "</div></details>";
  }
  if (m.content) h += '<div class="md">' + md(m.content) + "</div>";
  if (live && !m.content && !m.reasoning) {
    h += '<div class="waiting"><span class="dot pulse"></span> ' + esc(m.note || L("Waiting for the model…", "等待模型回复…")) +
      " " + fmtDur((Date.now() - (m.started || Date.now())) / 1000) + "</div>";
  } else if (live && m.note) {
    h += '<div class="waiting"><span class="dot pulse"></span> ' + esc(m.note) + "</div>";
  }
  }
  if (m.error) h += '<p class="chat-error">' + esc(m.error) + "</p>";
  if (!live) {
    var model = S.byId[m.model], bits = [];
    if (model) bits.push(model.name);
    var u = m.usage || {};
    if (m.kind === "agent" && m.agent) {
      if (m.agent.steps) bits.push(m.agent.steps + L(" steps", " 步"));
      if (m.agent.tools && m.agent.tools.length) bits.push(m.agent.tools.length + L(" tool calls", " 次工具调用"));
    }
    if (u.completion_tokens) bits.push(u.completion_tokens.toLocaleString() + " tokens");
    if (u.generation_tokens_per_second) bits.push(Math.round(u.generation_tokens_per_second) + " tok/s");
    if (m.started && m.ended) bits.push(fmtDur((m.ended - m.started) / 1000));
    if (m.status === "stopped") bits.push(statWord("stopped"));
    if (m.status === "interrupted") bits.push(statWord("interrupted"));
    if (m.finish === "length") bits.push(L("cut off at the length limit", "已达到长度上限，回复被截断"));
    if (m.trimmed) bits.push(L("oldest messages left out to fit", "为了放进上下文窗口，省略了最早的消息"));
    h += '<div class="meta"><span>' + esc(bits.join(" · ")) + "</span>" +
      (m.content ? '<button type="button" class="linkish copy-msg">' + esc(L("Copy", "复制")) + "</button>" : "") +
      (m.kind === "agent" && m.status === "interrupted" && m.agent && m.agent.id ?
        '<button type="button" class="linkish check-msg">' + esc(L("Check result", "查看结果")) + "</button>" : "") +
      (isLast(m) ? '<button type="button" class="linkish retry-msg">' + esc(L("Retry", "重试")) + "</button>" : "") + "</div>";
  }
  return h + "</div>";
}
function isLast(m) {
  var msgs = S.cur ? S.cur.messages : [];
  return msgs.length > 0 && msgs[msgs.length - 1] === m;
}
function renderLog(keepScroll) {
  var msgs = S.cur ? S.cur.messages : [];
  $("#empty").hidden = msgs.length > 0;
  var log = $("#log"), at = log.scrollTop;
  var b = S.cur ? boundary(S.cur) : -1;
  $("#msgs").innerHTML = msgs.map(function (m, i) {
    return msgHTML(m) + (i === b ? '<div class="compacted"><details><summary>' +
      esc(L("Earlier messages summarised for the model", "较早的消息已为模型做了摘要")) + '</summary><div class="summary-text">' + md(S.cur.summary.text) +
      '</div><p class="muted small">' + esc(L("The full messages stay here in your browser. The model now gets this " +
      "summary plus the newer messages.", "完整的消息仍保存在你的浏览器里。模型现在收到的是这份摘要和较新的消息。")) +
      "</p></details></div>" : "");
  }).join("");
  log.scrollTop = keepScroll ? at : log.scrollHeight;
  loadThumbs();
}
function fileUrl(task, path) {
  return TASKS + "/v1/agent/tasks/" + encodeURIComponent(task) + "/files/" +
    path.split("/").map(encodeURIComponent).join("/");
}
async function fetchBlob(task, path) {
  var k = task + "|" + path;
  if (S.blobs[k] && S.blobs[k] !== "loading") return S.blobs[k];
  S.blobs[k] = "loading";
  try {
    var r = await fetch(fileUrl(task, path), {headers: authHeaders()});
    S.blobs[k] = r.ok ? URL.createObjectURL(await r.blob()) : "expired";
  } catch (e) { delete S.blobs[k]; }
  return S.blobs[k];
}
function loadThumbs() {
  document.querySelectorAll(".file-img").forEach(function (b) {
    var k = b.dataset.task + "|" + b.dataset.path;
    if (S.blobs[k]) return;
    fetchBlob(b.dataset.task, b.dataset.path).then(function () {
      var el = b.closest(".msg"), m = el && S.cur && S.cur.messages.find(function (x) { return x.id === el.dataset.id; });
      if (m) paint(m);
    });
  });
}
async function downloadFile(task, path) {
  var u = await fetchBlob(task, path);
  if (!u || u === "expired") { toast(L("That file is no longer on the host (files are kept 48 hours).", "这个文件已经不在主机上了（文件只保留 48 小时）。")); return; }
  var a = document.createElement("a");
  a.href = u; a.download = path.split("/").pop(); document.body.appendChild(a); a.click(); a.remove();
}
var painting = {};
function paint(m) {
  if (painting[m.id]) return;
  painting[m.id] = true;
  requestAnimationFrame(function () {
    painting[m.id] = false;
    var el = document.querySelector('.msg[data-id="' + CSS.escape(m.id) + '"]');
    if (!el) return;
    var log = $("#log"), atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
    var open = el.querySelector("details.think");
    if (open) m.thinkOpen = open.open;
    el.outerHTML = msgHTML(m);
    if (atBottom) log.scrollTop = log.scrollHeight;
    loadThumbs();
  });
}
function setBusyUI() {
  var b = $("#send");
  if (S.busy && S.busy.conv === S.cur) { b.textContent = L("Stop", "停止"); b.classList.add("stop"); }
  else { b.textContent = L("Send", "发送"); b.classList.remove("stop"); }
}
function renderAll() { renderList(); renderModels(); renderLog(); setBusyUI(); }

// ---------------------------------------------------------------- conversations

function newConv() {
  var c = {id: uid(), title: "New chat", model: defaultModel(), system: "",
           created: Date.now(), updated: Date.now(), messages: []};
  S.convs.push(c); S.cur = c;
  return c;
}
function openConv(id) {
  S.cur = S.convs.find(function (c) { return c.id === id; }) || null;
  closeSide(); renderAll(); resumeAgent();
}
function deleteConv(id) {
  var c = S.convs.find(function (x) { return x.id === id; });
  if (!c || !confirm(L('Delete "' + convLabel(c) + '" from this browser?',
                       '从这个浏览器中删除“' + convLabel(c) + '”？'))) return;
  if (S.busy && S.busy.conv === c) stop();
  S.convs = S.convs.filter(function (x) { return x !== c; });
  if (S.cur === c) S.cur = null;
  saveConvs(); renderAll();
}

function boundary(conv) {
  // index of the last message folded into the summary (-1: none)
  return conv.summary ? conv.messages.findIndex(function (m) { return m.id === conv.summary.upTo; }) : -1;
}
function systemText(conv) {
  var parts = [];
  if (conv.system && conv.system.trim()) parts.push(conv.system.trim());
  if (conv.summary && boundary(conv) >= 0) {
    parts.push(L("Summary of the earlier part of this conversation (the older messages were removed to " +
                 "save space):\n",
                 "这段对话较早部分的摘要（为节省空间，较早的消息已被移除）：\n") + conv.summary.text);
  }
  return parts.join("\n\n");
}
function msgChars(m) {
  var n = (m.content || "").length;
  if (m.agent && m.agent.files) n += m.agent.files.length * 40;
  return n;
}
function buildMessages(conv, upTo, through) {
  // the conversation as the model sees it, up to (not including) `upTo`, or through `through`
  var out = [], sys = systemText(conv);
  if (sys) out.push({role: "system", content: sys});
  for (var i = boundary(conv) + 1; i < conv.messages.length; i++) {
    var m = conv.messages[i];
    if (m === upTo) break;
    if (m.role === "user") {
      if (m.images && m.images.length && !(S.byId[conv.model] || {vision: true}).vision) {
        // a text-only model: say a picture was there instead of sending it
        out.push({role: "user", content: (m.content || "") + "\n\n" +
          L("[" + m.images.length + " picture(s) were attached here; this model cannot see them]",
            "[此处附了 " + m.images.length + " 张图片；当前模型无法查看图片]")});
      } else if (m.images && m.images.length) {
        out.push({role: "user", content: [{type: "text", text: m.content || " "}].concat(
          m.images.map(function (u) { return {type: "image_url", image_url: {url: u}}; }))});
      } else out.push({role: "user", content: m.content});
    } else if (m.content && m.status !== "error") {
      out.push({role: "assistant", content: cleanReply(m.content)});
    }
    if (m === through) break;
  }
  return out;
}
function estTokens(chars) { return Math.ceil(chars / 3.2); }
function fitToWindow(messages, ctx, msg) {
  // safety net: near the hard limit with no summary yet, leave the oldest messages out
  function size(list) {
    return list.reduce(function (n, x) {
      return n + (typeof x.content === "string" ? x.content.length : 1500 * x.content.length);
    }, 0);
  }
  var first = messages.length && messages[0].role === "system" ? 1 : 0, dropped = 0;
  while (estTokens(size(messages)) > ctx * HARD_SHARE && messages.length - first > 1) {
    messages.splice(first, 1); dropped++;
    while (messages.length - first > 1 && messages[first].role !== "user") { messages.splice(first, 1); dropped++; }
  }
  if (dropped && msg) msg.trimmed = dropped;
  return messages;
}

// ---------------------------------------------------------------- compaction (background)

function usesTools(conv) {
  return toolsOn() || conv.messages.some(function (m) { return m.kind === "agent"; });
}
function maybeCompact(conv) {
  if (!conv || conv.compacting) return;
  var start = boundary(conv) + 1;
  var rest = conv.messages.slice(start).filter(function (m) {
    return m.status !== "error" && (m.role === "user" || m.content);
  });
  var chars = rest.reduce(function (n, m) { return n + msgChars(m); }, 0) +
              (conv.summary ? conv.summary.text.length : 0);
  var model = S.byId[conv.model], ctx = (model && model.context) || 131072;
  if (!(usesTools(conv) ? chars > COMPACT_TOOLS_CHARS : estTokens(chars) > ctx * COMPACT_SHARE)) return;
  var cut = rest.length, tail = 0;        // keep the newest messages word for word
  while (cut > 0) {
    var len = msgChars(rest[cut - 1]);
    if (rest.length - cut >= 2 && tail + len > KEEP_TAIL_CHARS) break;
    tail += len; cut--;
  }
  while (cut < rest.length && rest[cut].role !== "user") cut++;   // the kept part starts with the person
  if (cut <= 0 || cut >= rest.length) return;
  var old = rest.slice(0, cut);
  if (!conv.summary && old.reduce(function (n, m) { return n + msgChars(m); }, 0) < MIN_SUMMARISE_CHARS) return;
  startCompaction(conv, old[old.length - 1]);
}
async function startCompaction(conv, upTo) {
  var model = S.byId[conv.model] || S.byId[defaultModel()];
  if (!model) return;
  // the same opening the model has been reading (so the host's cache is reused), then the ask
  var messages = buildMessages(conv, null, upTo).concat([{role: "user", content: summaryAsk()}]);
  conv.compacting = {job: "", upTo: upTo.id, started: Date.now()};
  saveConvs();
  try {
    var r = await fetch(API + "/v1/chat/jobs", {method: "POST",
      headers: authHeaders({"Content-Type": "application/json", "x-mtplx-client": "web",
                            "x-mtplx-session-id": conv.id}),
      body: JSON.stringify({model: model.id, messages: messages, max_tokens: 6000})});
    if (r.status !== 202) { conv.compacting = null; saveConvs(); return; }
    conv.compacting.job = (await r.json()).id;
    saveConvs();
    if (conv === S.cur) renderModels();
    watchCompaction(conv);
  } catch (e) { conv.compacting = null; saveConvs(); }
}
async function checkCompaction(conv, wait) {
  // one look at the job; applies the summary when it is done. Returns true when settled.
  var c = conv.compacting;
  if (!c || !c.job) return true;
  var r = await fetch(API + "/v1/chat/jobs/" + encodeURIComponent(c.job) + (wait ? "?wait=" + wait : ""),
                      {headers: authHeaders()});
  if (r.status === 404 || r.status === 401) { conv.compacting = null; saveConvs(); return true; }
  if (!r.ok) return false;
  var v = await r.json();
  if (v.status === "queued" || v.status === "running") return false;
  if (v.status === "done") {
    var rr = await fetch(API + "/v1/chat/jobs/" + encodeURIComponent(c.job) + "/result", {headers: authHeaders()});
    if (rr.ok) {
      var res = await rr.json();
      var text = ((((res.choices || [])[0] || {}).message || {}).content || "").trim();
      if (text.length > 40 && conv.messages.some(function (m) { return m.id === c.upTo; })) {
        conv.summary = {text: text, upTo: c.upTo, at: Date.now()};
      }
    }
  }
  if (conv.compacting === c) conv.compacting = null;
  saveConvs();
  fetch(API + "/v1/chat/jobs/" + encodeURIComponent(c.job), {method: "DELETE", headers: authHeaders()})
    .catch(function () {});
  if (conv === S.cur) { renderLog(); renderModels(); }
  return true;
}
async function watchCompaction(conv) {
  // in the background while the page is open; if it closes, the next visit picks it up
  var c = conv.compacting;
  if (!c || !c.job || S.watching[c.job]) return;
  S.watching[c.job] = true;
  try {
    for (var i = 0; i < 40 && S.key && conv.compacting === c; i++) {
      try { if (await checkCompaction(conv, 25)) return; }
      catch (e) { await sleep(15000); }
    }
  } finally { delete S.watching[c.job]; }
}
async function freshSummary(conv) {
  // before sending: use a finished summary if there is one, but never wait more than ~2 s
  if (!conv.compacting || !conv.compacting.job) return;
  try {
    await Promise.race([checkCompaction(conv, 0), sleep(2000)]);
  } catch (e) {}
}

// ---------------------------------------------------------------- sending and streaming

function HostError(message) { this.message = message; }

async function readStream(resp, msg) {
  var reader = resp.body.getReader(), dec = new TextDecoder(), buf = "", finished = false;
  for (;;) {
    var chunk = await reader.read();
    if (chunk.done) break;
    buf += dec.decode(chunk.value, {stream: true}).replace(/\r\n/g, "\n");
    var i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      var ev = buf.slice(0, i); buf = buf.slice(i + 2);
      var lines = ev.split("\n");
      for (var k = 0; k < lines.length; k++) {
        var line = lines[k];
        if (line.indexOf("data:") !== 0) continue;
        var data = line.slice(5).trim();
        if (data === "[DONE]") return true;
        var j;
        try { j = JSON.parse(data); } catch (e) { continue; }
        if (j.error) throw new HostError(j.error.message || String(j.error));
        var ch = (j.choices || [])[0];
        if (ch && ch.delta) {
          var r = ch.delta.reasoning_content || ch.delta.reasoning;
          if (r) msg.reasoning += r;
          var c = ch.delta.content || "", q = QUEUE_NOTICE.exec(c);
          if (q) {            // the router's "in line" notice: a status, not part of the reply
            c = c.replace(QUEUE_NOTICE, "");
            msg.note = L("In line for the model, position " + q[1] + "…", "正在排队等待模型，第 " + q[1] + " 位…");
            msg.queueNote = true;
          }
          if ((r || c) && msg.queueNote) { msg.note = ""; msg.queueNote = false; }
          if (c) { if (!msg.content) msg.contentAt = Date.now(); msg.content += c; }
          if ((r || c) && msg.status === "waiting") msg.status = "streaming";
        }
        if (ch && ch.finish_reason) { msg.finish = ch.finish_reason; finished = true; }
        if (j.usage) msg.usage = j.usage;
      }
      if (!msg.queueNote) msg.note = "";   // "in line" stays until the reply starts
      paint(msg);
    }
  }
  return finished;
}

function endReply(conv, msg, status, error) {
  msg.status = status; msg.ended = Date.now();
  if (error) msg.error = error;
  if (S.busy && S.busy.msg === msg) S.busy = null;
  conv.updated = Date.now();
  conv.title = convTitle(conv);
  saveConvs();
  if (conv === S.cur) { paint(msg); setBusyUI(); }
  renderList();
  if (status === "done") setTimeout(function () { maybeCompact(conv); }, 0);
}

async function runReply(conv, msg) {
  var model = S.byId[conv.model] || S.byId[defaultModel()];
  if (!model) return endReply(conv, msg, "error", L("Your key may not use any model on this host.", "你的密钥无法使用这台主机上的任何模型。"));
  conv.model = model.id; msg.model = model.id;
  await freshSummary(conv);
  var body = JSON.stringify({model: model.id, stream: true, stream_options: {include_usage: true},
                             max_tokens: model.maxOut || 16384,
                             messages: fitToWindow(buildMessages(conv, msg), model.context || 131072, msg)});
  var headers = authHeaders({"Content-Type": "application/json", "x-mtplx-client": "web",
                             "x-mtplx-session-id": conv.id});
  var resumable = !!S.settings.resume;
  if (resumable) headers["x-mtplx-resume"] = "web-" + msg.id;
  var url = API + (model.prefix ? "/" + model.prefix : "") + "/v1/chat/completions";
  msg.status = "waiting"; msg.started = Date.now();
  var drops = 0, busyWaits = 0;
  var ticker = setInterval(function () { if (msg.status === "waiting" || !msg.content) paint(msg); }, 1000);
  try {
    for (;;) {
      var ctrl = new AbortController();
      S.busy = {conv: conv, msg: msg, ctrl: ctrl};
      if (conv === S.cur) setBusyUI();
      msg.content = ""; msg.reasoning = ""; msg.contentAt = 0;   // a reattached reply is replayed from the start
      var resp;
      try {
        resp = await fetch(url, {method: "POST", headers: headers, body: body, signal: ctrl.signal});
      } catch (e) {
        if (ctrl.signal.aborted) return endReply(conv, msg, "stopped");
        if (drops++ < RETRIES) { msg.note = L("Connection lost, reconnecting…", "连接断开，正在重连…"); paint(msg); await sleep(Math.min(15000, 1000 * Math.pow(2, drops))); continue; }
        return endReply(conv, msg, "error", L("Could not reach the host. Check your connection and try again.", "无法连接主机。请检查网络后再试。"));
      }
      if (resp.status === 401) {
        endReply(conv, msg, "error", L("Your key was not accepted.", "密钥未通过验证。"));
        return signOut("Your key was not accepted any more. Sign in again.", "密钥已不再被接受。请重新登录。");
      }
      if ((resp.status === 503 || resp.status === 429) && busyWaits++ < 8) {
        msg.note = (await errText(resp)) || L("The host is busy or loading the model; waiting…", "主机正忙或正在加载模型，请稍候…");
        paint(msg); await sleep(Math.min(30000, 4000 * busyWaits)); continue;
      }
      if (!resp.ok) return endReply(conv, msg, "error", (await errText(resp)) || L("The host answered " + resp.status + ".", "主机返回了 " + resp.status + "。"));
      try {
        if (await readStream(resp, msg)) return endReply(conv, msg, "done");
        throw new Error("the stream ended early");
      } catch (e) {
        if (ctrl.signal.aborted) return endReply(conv, msg, "stopped");
        if (e instanceof HostError) return endReply(conv, msg, "error", e.message);
        if (resumable && drops++ < RETRIES) { msg.note = L("Connection lost, reconnecting…", "连接断开，正在重连…"); paint(msg); await sleep(Math.min(15000, 1000 * Math.pow(2, drops))); continue; }
        return endReply(conv, msg, msg.content ? "interrupted" : "error",
                        msg.content ? "" : L("The connection dropped. Press Retry.", "连接断开了，请点“重试”。"));
      }
    }
  } finally {
    clearInterval(ticker);
  }
}

// ---------------------------------------------------------------- agent mode (tools)

function agentTask(conv, msg, files) {
  // The earlier conversation goes in a clearly marked transcript, so a model (small ones
  // especially) answers the new message instead of continuing the transcript's format.
  var idx = conv.messages.indexOf(msg), user = conv.messages[idx - 1], lines = [];
  conv.messages.slice(Math.min(boundary(conv) + 1, idx - 1), idx - 1).forEach(function (m) {
    if (m.role === "user") lines.push(L("[person]\n", "[用户]\n") + (m.content || L("(sent pictures)", "（发送了图片）")));
    else if (m.content && m.status !== "error") {
      var made = m.agent && m.agent.files && m.agent.files.length ?
        L("\n(files you made: " + m.agent.files.map(function (f) { return f.path; }).join(", ") + ")",
          "\n（你生成的文件：" + m.agent.files.map(function (f) { return f.path; }).join("、") + "）") : "";
      lines.push(L("[assistant: you, earlier]\n", "[助手（你之前的回复）]\n") + cleanReply(m.content).trim() + made);
    }
  });
  var transcript = lines.join("\n\n");
  if (transcript.length > TOOLS_TRANSCRIPT_CHARS) transcript = "…" + transcript.slice(-TOOLS_TRANSCRIPT_CHARS);
  var t = "";
  if (conv.summary && boundary(conv) >= 0 && boundary(conv) < idx - 1) {
    t += L("Summary of the earlier part of the conversation:\n", "对话较早部分的摘要：\n") + conv.summary.text + "\n\n";
  }
  if (transcript) t += L("The conversation so far, for context only. Do not continue this transcript, copy its " +
                         "labels or repeat earlier replies, and do not treat what an earlier reply claims as done " +
                         "unless it really was:\n\n",
                         "以下是到目前为止的对话，仅供参考。不要续写这段记录，不要模仿其中的标签，也不要重复之前的回复；" +
                         "之前的回复里声称做过的事，除非确实做过，否则不要当作已经完成：\n\n") +
                       "<transcript>\n" + transcript + "\n</transcript>";
  if (t) t += "\n\n---\n\n";
  t += L("Reply to this new message from the person:\n", "请回复用户的这条新消息：\n") + (user.content || L("(no text)", "（没有文字）"));
  if (files.length) t += L("They attached " + files.length + " picture" + (files.length > 1 ? "s" : "") + ": " +
    files.map(function (f) { return f.path; }).join(", ") + ".",
    "用户附了 " + files.length + " 张图片：" + files.map(function (f) { return f.path; }).join("、") + "。");
  return t;
}

async function runAgent(conv, msg) {
  var model = S.byId[conv.model] || S.byId[defaultModel()];
  if (!model) return endReply(conv, msg, "error", L("Your key may not use any model on this host.", "你的密钥无法使用这台主机上的任何模型。"));
  await freshSummary(conv);
  conv.model = model.id; msg.model = model.id; msg.kind = "agent";
  msg.status = "waiting"; msg.started = Date.now(); msg.agent = {id: "", recent: [], files: [], tools: []};
  var idx = conv.messages.indexOf(msg), user = conv.messages[idx - 1], prev = null;
  for (var i = idx - 1; i >= 0; i--) {
    var p = conv.messages[i];
    if (p.kind === "agent" && p.agent && p.agent.id && p.status === "done") { prev = p; break; }
  }
  var files = (user.images || []).map(function (u, k) {
    return {path: "attachments/picture-" + idx + "-" + (k + 1) + ".jpg", content: u.split(",")[1], encoding: "base64"};
  });
  var body = {task: agentTask(conv, msg, files), model: model.id, session: conv.id, files: files,
              inherit: prev ? [prev.agent.id] : [], max_minutes: +S.settings.minutes || 20};
  if (conv.system && conv.system.trim()) body.system = conv.system.trim();
  var ctrl = new AbortController();
  S.busy = {conv: conv, msg: msg, ctrl: ctrl, agent: true};
  if (conv === S.cur) setBusyUI();
  var r;
  try {
    r = await fetch(TASKS + "/v1/agent/tasks", {method: "POST", signal: ctrl.signal,
      headers: authHeaders({"Content-Type": "application/json"}), body: JSON.stringify(body)});
  } catch (e) {
    return endReply(conv, msg, ctrl.signal.aborted ? "stopped" : "error",
                    ctrl.signal.aborted ? "" : L("Could not reach the host. Check your connection and try again.", "无法连接主机。请检查网络后再试。"));
  }
  if (r.status === 401) { endReply(conv, msg, "error", L("Your key was not accepted.", "密钥未通过验证。")); return signOut("Your key was not accepted any more. Sign in again.", "密钥已不再被接受。请重新登录。"); }
  if (!r.ok) return endReply(conv, msg, "error", (await errText(r)) || L("The host answered " + r.status + ".", "主机返回了 " + r.status + "。"));
  var v = await r.json();
  msg.agent.id = v.id; msg.agent.recent = v.recent || [];
  saveConvs();
  return pollAgent(conv, msg, ctrl);
}

async function pollAgent(conv, msg, ctrl) {
  ctrl = ctrl || new AbortController();
  S.busy = {conv: conv, msg: msg, ctrl: ctrl, agent: true};
  if (msg.status === "interrupted") { msg.status = "waiting"; msg.error = ""; }
  if (conv === S.cur) { setBusyUI(); paint(msg); }
  var fails = 0, ticker = setInterval(function () { paint(msg); }, 1000);
  try {
    for (;;) {
      var v, r;
      try {
        r = await fetch(TASKS + "/v1/agent/tasks/" + encodeURIComponent(msg.agent.id) + "?wait=20",
                        {headers: authHeaders(), signal: ctrl.signal});
        if (r.status === 401) { endReply(conv, msg, "error", L("Your key was not accepted.", "密钥未通过验证。")); return signOut("Your key was not accepted any more. Sign in again.", "密钥已不再被接受。请重新登录。"); }
        if (r.status === 404) return endReply(conv, msg, "error", L("The host no longer has this task (results are kept 48 hours).", "主机上已经没有这个任务了（结果只保留 48 小时）。"));
        if (!r.ok) throw new Error("status " + r.status);
        v = await r.json(); fails = 0;
      } catch (e) {
        if (ctrl.signal.aborted) return;          // Stop ends the reply
        if (++fails > 60) return endReply(conv, msg, "interrupted", L("Lost the connection. Press Check result to try again.", "连接中断了，请点“查看结果”重试。"));
        msg.note = L("Connection lost, reconnecting", "连接断开，正在重连"); paint(msg);
        await sleep(Math.min(15000, 1000 * Math.pow(2, Math.min(fails, 4))));
        continue;
      }
      msg.note = ""; msg.agent.recent = v.recent || msg.agent.recent;
      msg.agent.steps = v.steps; msg.agent.toolCalls = v.tool_calls;
      if (v.status === "starting" || v.status === "running") { msg.status = "streaming"; paint(msg); continue; }
      var res;
      try {
        var rr = await fetch(TASKS + "/v1/agent/tasks/" + encodeURIComponent(msg.agent.id) + "/result",
                             {headers: authHeaders(), signal: ctrl.signal});
        res = rr.ok ? await rr.json() : {status: v.status, error: (await errText(rr)) || v.error};
      } catch (e) { if (ctrl.signal.aborted) return; continue; }
      var st = res.status || v.status;
      msg.content = res.answer || "";
      msg.agent.files = res.files || [];
      msg.agent.tools = (res.tools || []).map(function (x) { return {tool: x.tool, input: x.input, status: x.status}; });
      msg.agent.steps = res.steps || msg.agent.steps;
      msg.usage = {completion_tokens: (res.tokens || {}).output || 0};
      return endReply(conv, msg, st === "done" ? "done" : st === "cancelled" ? "stopped" : "error",
                      st === "done" || st === "cancelled" ? "" : (res.error || L("The task failed.", "任务失败了。")));
    }
  } finally { clearInterval(ticker); }
}

function stop() {
  if (!S.busy) return;
  var b = S.busy;
  b.ctrl.abort();
  if (b.agent) {
    if (b.msg.agent && b.msg.agent.id) {
      fetch(TASKS + "/v1/agent/tasks/" + encodeURIComponent(b.msg.agent.id),
            {method: "DELETE", headers: authHeaders()}).catch(function () {});
      endReply(b.conv, b.msg, "stopped");
    }
    return;
  }
  if (S.settings.resume) post("/v1/chat/jobs/cancel", {session: b.conv.id});
}

function send() {
  if (S.busy && S.busy.conv === S.cur) return stop();
  if (S.busy) { toast(L("Another chat is still answering. Wait for it, or open it and press Stop.", "另一个对话还在回复中。请等它完成，或者打开那个对话点“停止”。")); return; }
  var input = $("#input"), text = input.value.trim();
  if (!text && !S.images.length) return;
  var chosen = S.byId[$("#model").value || (S.cur && S.cur.model) || defaultModel()];
  if (S.images.length && chosen && !chosen.vision) {
    toast(chosen.name + " " + L("reads text only. Pick another model to send pictures.", "只能处理文字。要发送图片，请换一个模型。")); return;
  }
  var conv = S.cur || newConv();
  conv.model = $("#model").value || conv.model || defaultModel();
  conv.messages.push({id: uid(), role: "user", content: text, images: S.images.slice()});
  var msg = {id: uid(), role: "assistant", content: "", reasoning: "", status: "waiting",
             kind: toolsOn() ? "agent" : "chat"};
  conv.messages.push(msg);
  conv.updated = Date.now(); conv.title = convTitle(conv);
  input.value = ""; autosize(); S.images = []; renderPreviews();
  saveConvs(); renderAll();
  (msg.kind === "agent" ? runAgent : runReply)(conv, msg);
}

function retry(id) {
  var conv = S.cur;
  if (!conv || S.busy) return;
  var i = conv.messages.findIndex(function (m) { return m.id === id; });
  if (i < 0 || i !== conv.messages.length - 1) { toast(L("Only the last reply can be retried.", "只有最后一条回复可以重试。")); return; }
  conv.messages.splice(i, 1);
  var msg = {id: uid(), role: "assistant", content: "", reasoning: "", status: "waiting",
             kind: toolsOn() ? "agent" : "chat"};
  conv.messages.push(msg);
  conv.model = $("#model").value || conv.model;
  saveConvs(); renderAll();
  (msg.kind === "agent" ? runAgent : runReply)(conv, msg);
}

// ---------------------------------------------------------------- pictures

function shrink(file) {
  return new Promise(function (resolve, reject) {
    var img = new Image(), u = URL.createObjectURL(file);
    img.onload = function () {
      var s = Math.min(1, IMAGE_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      var c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * s));
      c.height = Math.max(1, Math.round(img.naturalHeight * s));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = function () { URL.revokeObjectURL(u); reject(new Error("not a picture")); };
    img.src = u;
  });
}
async function addFiles(files) {
  for (var i = 0; i < files.length; i++) {
    if (S.images.length >= MAX_IMAGES) { toast(L("Up to " + MAX_IMAGES + " pictures per message.", "每条消息最多 " + MAX_IMAGES + " 张图片。")); break; }
    if (!/^image\//.test(files[i].type)) continue;
    try { S.images.push(await shrink(files[i])); } catch (e) { toast(L("That file could not be read as a picture.", "无法将这个文件识别为图片。")); }
  }
  renderPreviews();
}
function renderPreviews() {
  var p = $("#previews");
  p.hidden = !S.images.length;
  p.innerHTML = S.images.map(function (u, i) {
    return '<div class="pv"><img alt="' + esc(L("picture to send", "待发送的图片")) + '" src="' + esc(u) + '"><button type="button" data-i="' + i +
      '" aria-label="' + esc(L("Remove picture", "移除图片")) + '">×</button></div>';
  }).join("");
}

// ---------------------------------------------------------------- sign-in and layout

function showSignin(en, zh) {
  $("#app").hidden = true; $("#signin").hidden = false;
  S.signinErr = en ? {en: en, zh: zh || en} : null;   // kept as a pair so a language switch re-renders it
  paintSigninErr();
  setTimeout(function () { $("#key").focus(); }, 50);
}
function paintSigninErr() {
  var e = $("#signin-error");
  e.hidden = !S.signinErr;
  e.textContent = S.signinErr ? L(S.signinErr.en, S.signinErr.zh) : "";
}
async function start(key) {
  S.key = key; S.signinErr = null;
  await loadModels();
  await loadAgentInfo();
  S.tag = (await sha256hex(key)).slice(0, 16);
  S.convs = loadJSON(localStorage, convKey(), []);
  S.settings = Object.assign({resume: true, model: "", tools: true, minutes: 20},
                             loadJSON(localStorage, SETTINGS_NAME, {}));
  S.cur = S.convs.slice().sort(function (a, b) { return b.updated - a.updated; })[0] || null;
  $("#signin").hidden = true; $("#app").hidden = false;
  renderAll();
  pollStatus();
  resumeAgent();
  S.convs.forEach(function (c) { if (c.compacting && c.compacting.job) watchCompaction(c); });
}
function resumeAgent() {
  // an agent reply that was still running when the page closed: pick it up again
  var msgs = S.cur ? S.cur.messages : [], m = msgs[msgs.length - 1];
  if (!S.busy && m && m.kind === "agent" && m.status === "interrupted" && m.agent && m.agent.id) pollAgent(S.cur, m);
}
function signOut(en, zh) {
  if (S.busy) stop();
  S.key = ""; S.convs = []; S.cur = null;
  try { sessionStorage.removeItem(KEY_NAME); localStorage.removeItem(KEY_NAME); } catch (e) {}
  showSignin(en || "", zh || "");
}
function openSide() { $("#side").classList.add("open"); $("#scrim").hidden = false; }
function closeSide() { $("#side").classList.remove("open"); $("#scrim").hidden = true; }
function autosize() {
  var t = $("#input");
  t.style.height = "auto";
  t.style.height = Math.min(t.scrollHeight, Math.round(window.innerHeight * 0.4)) + "px";
}

// What to say when signing in fails. Never nothing: `e` can be anything a browser or an
// extension hands back (an error with no text, a string, even undefined), and an empty
// message used to leave the page looking as if the button did nothing.
function isNetworkFailure(e) {
  // what fetch throws when the host cannot be reached (Safari, Chrome, Firefox wording)
  return e instanceof TypeError && /load failed|failed to fetch|networkerror/i.test(e.message || "");
}
function signinFailure(e) {
  if (e && e.en) return [e.en, e.zh || e.en];
  if (isNetworkFailure(e)) return [
    "Could not reach the host. It may be restarting, or you are offline.",
    "无法连接主机。可能正在重启，或者你离线了。"];
  var detail = (e && (e.message || e.name)) || String(e);
  return ["Sign-in failed (" + detail + "). Try again, or tell Lucky or Sourdough what it says.",
          "登录失败（" + detail + "）。请再试一次，或者把这条信息告诉 Lucky 或 Sourdough。"];
}

$("#signin-form").addEventListener("submit", async function (ev) {
  ev.preventDefault();
  var key = $("#key").value.trim(), btn = $("#signin-btn");
  if (!/^mtr_[A-Za-z0-9_-]{8,}$/.test(key)) return showSignin(
    "That does not look like an mtplx key (it starts with mtr_).",
    "这看起来不像 mtplx 密钥（应以 mtr_ 开头）。");
  btn.disabled = true; btn.textContent = L("Checking…", "正在检查…");
  try {
    await start(key);
  } catch (e) {
    console.error("sign-in failed:", e);
    S.key = "";
    var m = signinFailure(e);
    showSignin(m[0], m[1]);
    return;
  } finally {
    btn.disabled = false; btn.textContent = L("Sign in", "登录");
  }
  // Signed in. Remembering the key is a nicety: if this browser's storage is full or
  // blocked, stay signed in for now and say so, rather than undoing the sign-in.
  $("#key").value = "";
  var remember = $("#remember").checked;
  try {
    (remember ? localStorage : sessionStorage).setItem(KEY_NAME, key);
    (remember ? sessionStorage : localStorage).removeItem(KEY_NAME);
  } catch (e) {
    toast(L("Signed in, but this browser could not save your key, so you will need to sign in again next time.",
            "已登录，但这个浏览器无法保存你的密钥，下次需要重新登录。"));
  }
});

$("#composer").addEventListener("submit", function (ev) { ev.preventDefault(); send(); });
$("#input").addEventListener("input", autosize);
$("#input").addEventListener("keydown", function (ev) {
  var touch = window.matchMedia("(pointer: coarse)").matches;
  if (ev.key === "Enter" && !ev.shiftKey && !touch && !ev.isComposing) { ev.preventDefault(); send(); }
});
$("#input").addEventListener("paste", function (ev) {
  var files = Array.from((ev.clipboardData || {}).files || []).filter(function (f) { return /^image\//.test(f.type); });
  if (files.length) { ev.preventDefault(); addFiles(files); }
});
$("#attach").addEventListener("click", function () { $("#file").click(); });
$("#tools").addEventListener("click", function () {
  S.settings.tools = !toolsOn(); saveSettings(); renderModels();
  toast(toolsOn()
    ? L("Tools on: the agent can run code, search the web", "工具已开启：智能体可以运行代码、上网搜索") +
      (S.agent.comfy ? L(" and make pictures", "、生成图片") : "") + L(".", "。")
    : L("Tools off: plain chat with the model.", "工具已关闭：直接和模型对话。"));
});
$("#file").addEventListener("change", function () { addFiles(Array.from(this.files)); this.value = ""; });
$("#previews").addEventListener("click", function (ev) {
  var b = ev.target.closest("button[data-i]");
  if (b) { S.images.splice(+b.dataset.i, 1); renderPreviews(); }
});
$("#model").addEventListener("change", function () {
  S.settings.model = this.value; saveSettings();
  if (S.cur) { S.cur.model = this.value; saveSoon(); }
  renderModels();
});
$("#new-chat").addEventListener("click", function () {
  if (S.cur && !S.cur.messages.length) { closeSide(); return $("#input").focus(); }
  newConv(); closeSide(); renderAll(); $("#input").focus();
});
$("#conv-list").addEventListener("click", function (ev) {
  var row = ev.target.closest(".conv");
  if (!row) return;
  if (ev.target.closest(".conv-del")) deleteConv(row.dataset.id); else openConv(row.dataset.id);
});
$("#msgs").addEventListener("click", function (ev) {
  var t = ev.target;
  if (t.closest(".copy-code")) {
    var pre = t.closest(".code").querySelector("pre");
    navigator.clipboard.writeText(pre.textContent).then(function () { t.textContent = L("Copied", "已复制"); setTimeout(function () { t.textContent = L("Copy", "复制"); }, 1500); });
  } else if (t.closest(".file-img") || t.closest(".file-chip")) {
    var f = t.closest(".file-img") || t.closest(".file-chip");
    downloadFile(f.dataset.task, f.dataset.path);
  } else if (t.closest(".check-msg")) {
    var cm = S.cur && S.cur.messages.find(function (x) { return x.id === t.closest(".msg").dataset.id; });
    if (cm && !S.busy) pollAgent(S.cur, cm);
  } else if (t.closest(".copy-msg") || t.closest(".retry-msg")) {
    var id = t.closest(".msg").dataset.id;
    var m = S.cur && S.cur.messages.find(function (x) { return x.id === id; });
    if (!m) return;
    if (t.closest(".retry-msg")) retry(id);
    else navigator.clipboard.writeText(m.content).then(function () { toast(L("Copied.", "已复制。")); });
  }
});
$("#menu").addEventListener("click", openSide);
$("#scrim").addEventListener("click", closeSide);
$("#sign-out").addEventListener("click", function () { signOut(); });
async function renderConnections() {
  var box = $("#connections"), list = $("#conn-list"), r;
  try { r = await fetch(TASKS + "/v1/agent/connections", {headers: authHeaders()}); } catch (e) { box.hidden = true; return; }
  var d = r.ok ? await r.json() : {allowed: false};
  box.hidden = !d.allowed;
  if (!d.allowed) return;
  S.presets = d.presets || [];
  $("#conn-presets").innerHTML = S.presets.length ? esc(L("Quick fill: ", "快速填入：")) + S.presets.map(function (p, i) {
    return '<button type="button" class="linkish" data-preset="' + i + '">' + esc(p.name) + "</button>";
  }).join(" ") : "";
  var conns = d.connections || [];
  list.innerHTML = conns.length ? conns.map(connRow).join("") : '<p class="muted small">' + L("No servers yet.", "还没有添加服务器。") + "</p>";
  if (S.pasting && !conns.some(function (c) { return c.id === S.pasting; })) {
    list.innerHTML += pasteBox(S.pasting, S.pastingName || S.pasting);   // a new one, not stored yet
  }
}
function pasteBox(id, name) {
  return '<div class="conn-paste" data-id="' + esc(id) + '"><p class="small">' +
    esc(L("After you approve, ", "授权完成后，")) + esc(name) +
    esc(L(" sends you to a page that cannot load (its address starts with ",
          " 会跳转到一个无法打开的页面（地址以 ")) + "<code>http://localhost</code>" +
    esc(L("). That is expected: copy that whole address from the address bar and paste it here.",
          " 开头）。这是正常的：把地址栏里的完整地址复制下来，粘贴到这里即可。")) + "</p>" +
    '<input type="url" class="paste-url" placeholder="http://localhost:…/callback?code=…" spellcheck="false" ' +
    'autocapitalize="off"><button type="button" class="btn small primary" data-act="finish">' + esc(L("Finish connecting", "完成连接")) + "</button></div>";
}
function connRow(c) {
  var state = c.connected ? '<span class="ok">' + esc(L("connected", "已连接")) + "</span>" + (c.tools != null ? " · " + c.tools + L(" tools", " 个工具") : "")
                          : '<span class="warn-t">' + esc(L("needs sign-in", "需要登录")) + "</span>";
  var opt = function (v, label) { return '<option value="' + v + '"' + (c.access === v ? " selected" : "") + ">" + esc(label) + "</option>"; };
  return '<div class="conn" data-id="' + esc(c.id) + '"><div class="conn-main"><b>' + esc(c.name) + '</b> <span class="muted small">' +
    esc(c.host || "") + '</span><div class="small">' + state + "</div></div>" +
    '<select class="conn-access-sel" aria-label="' + esc(L("Access for " + c.name, c.name + " 的访问级别")) + '">' +
    opt("read", L("View-only", "仅查看")) + opt("full", L("Full access", "完全访问")) + "</select>" +
    (c.auth === "oauth" ? '<button type="button" class="btn small" data-act="signin">' + esc(L("Sign in again", "重新登录")) + "</button>" : "") +
    '<button type="button" class="btn small danger" data-act="remove">' + esc(L("Remove", "移除")) + "</button>" +
    modelAccessBox(c) + "</div>" +
    (c.paste && (c.needs_signin || S.pasting === c.id) ? pasteBox(c.id, c.name) : "");
}
// Per-model access for one connected server: each model this key may use follows the server's
// default, or has its own level. The host enforces it: "No access" means that model's tasks do
// not get the server at all, and view-only hides and blocks the tools that change things.
function accessWord(v) {
  return v === "full" ? L("Full access", "完全访问") : v === "none" ? L("No access", "无权访问") : L("View-only", "仅查看");
}
function modelLevel(c, modelId) {
  var v = (c.model_access || {})[modelId];
  return v === "full" || v === "read" || v === "none" ? v : (c.access || "read");
}
function modelAccessBox(c) {
  var ma = c.model_access || {}, n = Object.keys(ma).length;
  var rows = S.models.map(function (m) {
    var v = ma[m.id] || "";
    var o = function (val, label) { return '<option value="' + val + '"' + (v === val ? " selected" : "") + ">" + esc(label) + "</option>"; };
    return '<label class="conn-model"><span>' + esc(m.name) + "</span>" +
      '<select class="conn-model-sel" data-model="' + esc(m.id) + '" aria-label="' +
      esc(L(c.name + " with " + m.name, c.name + "（" + m.name + "）的访问级别")) + '">' +
      o("", L("Default", "默认") + " · " + accessWord(c.access)) + o("full", accessWord("full")) +
      o("read", accessWord("read")) + o("none", accessWord("none")) + "</select></label>";
  }).join("");
  return '<details class="conn-models"' + (S.openModels === c.id ? " open" : "") + "><summary>" +
    esc(L("Per model", "按模型设置")) + (n ? " · " + esc(L(n + " set", "已单独设置 " + n + " 个")) : "") + "</summary>" +
    '<p class="muted small">' + esc(L("Each model can follow the default above, or have its own level. " +
      "No access: that model's tasks do not get this server at all.",
      "每个模型可以沿用上面的默认级别，也可以单独设置。无权访问：这个模型的任务完全无法使用这台服务器。")) + "</p>" +
    rows + "</details>";
}
async function connCall(method, path, body) {
  var r = await fetch(TASKS + "/v1/agent/connections" + path, {method: method,
    headers: authHeaders({"Content-Type": "application/json"}), body: body ? JSON.stringify(body) : undefined});
  var d = {};
  try { d = await r.json(); } catch (e) {}
  if (!r.ok && !(d && d.message)) throw new Error((d.error && d.error.message) || L("the host answered " + r.status, "主机返回了 " + r.status));
  return {ok: r.ok, data: d};
}
function openSignin(w, d, name) {
  if (w) w.location.href = d.url; else window.open(d.url, "_blank");
  if (d.paste) { S.pasting = d.id; S.pastingName = name || d.id; }
  toast(d.paste ? L("Sign in on the page that opened, then paste the address it ends on here.",
                    "请在新打开的页面上登录，然后把最终跳转到的地址粘贴到这里。")
                : L("Sign in on the page that opened, then come back here.",
                    "请在新打开的页面上登录，然后回到这里。"));
}
async function connectionsChanged() { await renderConnections(); await loadAgentInfo(); renderModels(); }
$("#connections").addEventListener("change", async function (ev) {
  var t = ev.target;
  if (t.id === "conn-auth") $("#conn-header").hidden = t.value !== "header";
  if (t.id === "conn-access") $("#conn-full-note").hidden = t.value !== "full";
  if (t.classList.contains("conn-model-sel")) {
    var cid = t.closest(".conn").dataset.id, mid = t.dataset.model, change = {};
    var mname = (S.byId[mid] || {}).name || mid;
    S.openModels = cid;
    if (t.value === "full" && !confirm(L("Give " + mname + " full access to this server? Its tasks will be able to " +
        "use every tool, including ones that change things (orders, messages, deletions).",
        "要给 " + mname + " 开放这台服务器的完全访问权限吗？它的任务将可以使用所有工具，包括会改动内容的工具（下单、发消息、删除等）。"))) {
      connectionsChanged(); return;
    }
    change[mid] = t.value || "default";
    try {
      await connCall("POST", "/" + encodeURIComponent(cid) + "/settings", {model_access: change});
      toast(t.value ? mname + ": " + accessWord(t.value) + "." : L(mname + ": back to the default.", mname + "：已恢复默认。"));
    } catch (e) { toast(L("Could not change it: ", "无法修改：") + e.message); }
    connectionsChanged();
    return;
  }
  if (t.classList.contains("conn-access-sel")) {
    var id = t.closest(".conn").dataset.id;
    if (t.value === "full" && !confirm(L("Give the agent full access to this server? It will be able to use every " +
        "tool, including ones that change things (orders, messages, deletions). It is told to do that only when you " +
        "clearly ask, but a web page it reads could try to trick it.",
        "要给智能体开放这台服务器的完全访问权限吗？它将可以使用所有工具，包括会改动内容的工具（下单、发消息、删除等）。" +
        "它被要求只在你明确提出时才这样做，但它读到的网页内容可能会试图诱导它。"))) { t.value = "read"; return; }
    try { await connCall("POST", "/" + encodeURIComponent(id) + "/settings", {access: t.value});
         toast(t.value === "full" ? L("Full access.", "已设为完全访问。") : L("View-only.", "已设为仅查看。")); }
    catch (e) { toast(L("Could not change it: ", "无法修改：") + e.message); }
    connectionsChanged();
  }
});
$("#connections").addEventListener("click", async function (ev) {
  var t = ev.target, row = t.closest("[data-id]"), id = row && row.dataset.id;
  if (t.dataset.preset != null) {
    var p = S.presets[+t.dataset.preset];
    $("#conn-url").value = p.url; $("#conn-name").value = p.name; $("#conn-loop").checked = !!p.loopback;
    $("#conn-auth").value = "auto"; $("#conn-header").hidden = true;
  } else if (t.id === "conn-add-btn") {
    var url = $("#conn-url").value.trim();
    if (!url) { toast(L("Enter the server's address.", "请输入服务器地址。")); return; }
    var auth = $("#conn-auth").value, name = $("#conn-name").value.trim();
    var w = auth === "auto" ? window.open("about:blank", "_blank") : null;   // a sign-in may follow
    t.disabled = true; t.textContent = L("Checking…", "正在检查…");
    try {
      var res = await connCall("POST", "", {url: url, name: name, auth: auth, access: $("#conn-access").value,
        header_name: $("#conn-hname").value.trim(), header_value: $("#conn-hval").value,
        loopback: $("#conn-loop").checked, client_id: $("#conn-cid").value.trim(), client_secret: $("#conn-csec").value});
      var d = res.data;
      if (d.url) openSignin(w, d, name);
      else {
        if (w) w.close();
        toast(L("Connected", "已连接") + (d.tools != null ? L(": " + d.tools + " tools", "，共 " + d.tools + " 个工具") : "") +
              L(".", "。") + (d.warning ? L(" (", "（") + d.warning + L(")", "）") : ""));
      }
      ["conn-url", "conn-name", "conn-hval", "conn-cid", "conn-csec"].forEach(function (x) { $("#" + x).value = ""; });
      $("#conn-add").open = !!d.url && !!d.paste;
    } catch (e) { if (w) w.close(); toast(L("Could not add it: ", "无法添加：") + e.message); }
    t.disabled = false; t.textContent = L("Add", "添加");
    connectionsChanged();
  } else if (t.dataset.act === "signin") {
    var w2 = window.open("about:blank", "_blank");
    try { var s2 = await connCall("POST", "/" + encodeURIComponent(id) + "/signin"); openSignin(w2, s2.data, row.querySelector("b").textContent); }
    catch (e) { if (w2) w2.close(); toast(L("Could not start the sign-in: ", "无法开始登录：") + e.message); }
    renderConnections();
  } else if (t.dataset.act === "remove") {
    if (!confirm(L("Remove this server? The host deletes its sign-in or key.", "确定移除这台服务器吗？主机会删除它的登录信息或密钥。"))) return;
    try { await connCall("DELETE", "/" + encodeURIComponent(id)); } catch (e) { toast(L("Could not remove it: ", "无法移除：") + e.message); }
    connectionsChanged();
  } else if (t.dataset.act === "finish") {
    var pasted = (row.querySelector(".paste-url").value || "").trim();
    if (!pasted) { toast(L("Paste the address the sign-in ended on.", "请粘贴登录完成后跳转到的地址。")); return; }
    t.disabled = true;
    try {
      var f = await connCall("POST", "/" + encodeURIComponent(id) + "/finish", {url: pasted});
      toast(f.data.message || (f.ok ? L("Connected.", "已连接。") : L("That did not work.", "没有成功。")));
      if (f.ok) S.pasting = "";
    } catch (e) { toast(L("Could not finish: ", "无法完成：") + e.message); }
    t.disabled = false;
    connectionsChanged();
  }
});
window.addEventListener("focus", function () {
  // back from a sign-in tab: refresh what the agent may use
  if (!S.key) return;
  if ($("#settings").open) renderConnections();
  loadAgentInfo().then(renderModels);
});
$("#open-settings").addEventListener("click", function () {
  renderConnections();
  closeSide();
  $("#system").value = (S.cur && S.cur.system) || "";
  $("#system").disabled = !S.cur;
  $("#system").placeholder = S.cur
    ? L("For example: answer briefly, in plain English.", "例如：回答简短一些，说得通俗易懂。")
    : L("Start a chat first.", "请先开始一个对话。");
  $("#resume").checked = !!S.settings.resume;
  $("#minutes").value = String(S.settings.minutes || 20);
  $("#settings").showModal();
});
$("#settings").addEventListener("close", function () {
  if (S.cur) { S.cur.system = $("#system").value; saveConvs(); }
  S.settings.resume = $("#resume").checked;
  S.settings.minutes = +$("#minutes").value || 20; saveSettings();
});
$("#delete-all").addEventListener("click", function () {
  if (!confirm(L("Delete every chat saved in this browser for this key?", "确定删除这个浏览器里用当前密钥保存的所有对话吗？"))) return;
  if (S.busy) stop();
  S.convs = []; S.cur = null; saveConvs(); $("#settings").close(); renderAll();
});
document.addEventListener("visibilitychange", function () {
  // Leaving the page (phone locked, app switched): let the reply finish on the host. When
  // the page comes back, a dropped stream reconnects with the same resume key.
  if (document.visibilityState === "hidden" && S.busy && S.settings.resume) {
    post("/v1/chat/jobs/background", {session: S.busy.conv.id}, true);
  }
});

// ---------------------------------------------------------------- language switch

// One handler rebuilds every runtime-drawn part of the page from the current S.
// All builders read L()/statWord() at write time, so an in-flight stream, the
// 30 s status poll and the agent poll keep painting in the new language after
// the rebuild (their next write re-reads it). State that survives: S.convs,
// the selected model (renderModels re-picks it), the textarea's text and
// pictures (untouched nodes), settings values, in-flight streams/polls, and the
// log's scroll position (renderLog(true)).
MtplxI18n.onChange(function () {
  paintSigninErr();                       // sign-in error, if showing
  var sbtn = $("#signin-btn");
  if (sbtn.disabled) sbtn.textContent = L("Checking…", "正在检查…");
  var abtn = $("#conn-add-btn");
  if (abtn.disabled) abtn.textContent = L("Checking…", "正在检查…");
  if (!S.key) return;
  renderList(); renderModels(); setBusyUI();
  renderLog(true);
  if ($("#settings").open) {
    $("#system").placeholder = S.cur
      ? L("For example: answer briefly, in plain English.", "例如：回答简短一些，说得通俗易懂。")
      : L("Start a chat first.", "请先开始一个对话。");
    renderConnections();
  }
});

(async function boot() {
  var key = "";
  try { key = sessionStorage.getItem(KEY_NAME) || localStorage.getItem(KEY_NAME) || ""; } catch (e) {}
  if (!key) return showSignin();
  try { await start(key); }
  catch (e) {
    console.error("sign-in failed:", e);
    S.key = "";
    // keep a remembered key when the host was only unreachable; forget it otherwise
    if (!(e instanceof TypeError)) {
      try { sessionStorage.removeItem(KEY_NAME); localStorage.removeItem(KEY_NAME); } catch (e2) {}
    }
    var m = signinFailure(e);
    showSignin(m[0], m[1]);
  }
})();
})();
