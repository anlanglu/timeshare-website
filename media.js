/* "Media" tab: how pictures (ComfyUI), video, 3D and Studio work, with small interactive
   explainers. Like learn.js, everything runs in the browser from numbers copied
   out of the host's code and benchmark (mtplx-host/mtplx-*-service.py,
   mtplx-comfy-mcp.py, mtplx-studio.py and benchmark/results/M5Max-128GB). They are
   teaching approximations, not live data: if the host changes, update the tables below.

   The host's own image service (generate_image, upscale_image, its styles and its
   review_image) was retired on 2026-12-19; its cards (the agent-pick demo, Styles, the
   Edit Loop) went with it. Pictures and reviews are ComfyUI's now.
   Started lazily by index.html the first time the tab is opened.
   i18n: translatable table fields are [English, 中文] pairs read at draw time
   via T() (or S(), which also accepts a plain string); inline strings use L()
   directly (see i18n.js). */
(function () {
"use strict";

var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) {
  return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
};
var L = window.MtplxI18n.L, isZh = window.MtplxI18n.isZh;
// Read an [English, 中文] pair NOW (at draw time), so a language switch re-renders it.
var T = function (v) { return L(v[0], v[1]); };
// Same, but a field may also be a plain string (code, prompts, file names).
var S = function (v) { return typeof v === "string" ? v : T(v); };
var fmtSec = function (s) {
  var sec = L(" s", " 秒"), min = L(" min", " 分钟"), h = L(" h", " 小时");
  if (s < 60) return Math.round(s) + sec;
  if (s < 3600) { var m = Math.floor(s / 60), r = Math.round(s % 60); return m + min + (r ? " " + r + sec : ""); }
  var h2 = Math.floor(s / 3600), mm = Math.round((s % 3600) / 60);
  return h2 + h + (mm ? " " + mm + min : "");
};
// Only what is NOT on the host yet gets a tag; a "live" tag on everything was noise.
var badge = function (kind) {
  return kind === "soon" ? '<span class="bd soon">' + esc(L("coming soon", "即将推出")) + '</span>' : "";
};
function chips(items, cur) {
  return '<div class="pick">' + items.map(function (b) {
    return '<button type="button" class="chip' + (b.v === cur ? " on" : "") + '" data-v="' + esc(b.v) + '">' + esc(b.label) + '</button>';
  }).join("") + '</div>';
}

// ───────────────────────── 1. pick a tool ─────────────────────────
// lease = GB the router sets aside while the job runs (LEASE_GB in the services);
// sec = typical time once the job is running (benchmark/results/M5Max-128GB).
var BUDGET = 100;
var CHAT = [ // weights only; a long conversation reserves extra on top (retired models left out)
  { name: "Inkling 2 Mini",    gb: 34.5 },
  { name: "Qwen4 35B-A3B 8-bit", def: true, gb: 69 },
  { name: "Qwen4 OpenUncensored 8-bit", gb: 68 },
  { name: "Gemma 4 Uncensored", gb: 58.5 },
  { name: "Gemma 4 31B", gb: 79.5 },
  { name: "Muse Glimmer 1.5", gb: 67.5 },
  { name: "Muse Glimmer Uncensored", gb: 67.5 },
  { name: "Mistral 5 Nano Uncensored", gb: 66.5 }
];
var TOOLS = {
  video: {
    label: ["Video", "视频"], tool: "generate_video", status: "live",
    give: ["A description of the clip: subject, motion, camera, sound. Optionally an aspect ratio and a picture to animate as the first or last frame.", "对视频的描述：主体、动作、镜头运动、声音。可选：画面比例，以及一张作为首帧或尾帧的图片。"],
    get: ["A 5-second MP4 with sound, plus a still of the first frame, so a model that can see can check it cheaply. The job keeps running if you close your session; pick it up later with the job id.", "一段 5 秒、带声音的 MP4，外加一张首帧截图，方便能看图的模型低成本检查。关掉会话后任务仍会继续，之后凭任务 ID 取回。"],
    good: ["A short clip worth waiting for. Check it with a draft first: a full clip takes hours.", "值得等待的一段短片。先用草稿检查：完整视频要好几个小时。"],
    tips: [
      ["Your agent should ask before starting one; it ties up the Mac for hours.", "智能体在开始之前应该先征得你的同意，因为它会占用 Mac 好几个小时。"],
      ["Animate a picture you already like (a keyframe) instead of hoping for a fresh result.", "与其碰运气重新生成，不如让一张你已经满意的图片（关键帧）动起来。"],
      ["16×9 renders 1344×768; 9×16 is vertical.", "16×9 输出 1344×768；9×16 是竖屏。"]
    ],
    variants: [
      { v: "draft", label: ["Draft Preview", "草稿预览"], lease: 92, sec: 1000, note: ["MiniMax H3-Video at about half the size: about 15–20 minutes once running. Draft quality on purpose: for checking motion and framing before a full clip.", "MiniMax H3-Video，画面约为一半大小：开始运行后约 15–20 分钟。画质刻意是草稿级的，用来在做完整视频之前检查动作和构图。"] },
      { v: "clip", label: ["Full 5-Second Clip", "完整 5 秒视频"], lease: 92, sec: 7200, note: ["MiniMax H3-Video. About 1.5–2.5 hours once running, plus any wait. It needs 92 GB, so chat models are stopped while it runs; when someone’s chat needs the memory, it steps aside and carries on afterwards.", "MiniMax H3-Video。开始运行后约 1.5–2.5 小时，另加排队时间。需要 92 GB，所以运行期间聊天模型会被停掉；有人的聊天需要内存时，它会让路，之后接着做。"] }
    ]
  },
  comfy: {
    label: ["ComfyUI", "ComfyUI"], tool: "comfyui · run_workflow", status: "live",
    give: ["A workflow name (or a preset) and its settings: prompt, size, steps, seed. Upload any pictures it should use with comfy_upload first; pass an earlier result by its handle.", "工作流名称（或预设）及其设置：提示词、尺寸、步数、种子。要用到的图片先用 comfy_upload 上传；之前的结果直接传它的句柄。"],
    get: ["A job id, then handles like job:<id>/<file> for the results. comfy_download saves them on your computer (default ~/.mtplx/comfy-out/). Results are locked to your key on the host.", "先返回任务 ID，再返回 job:<id>/<文件> 形式的结果句柄。comfy_download 会把结果保存到你的电脑上（默认在 ~/.mtplx/comfy-out/）。结果在主机上用你的密钥加密。"],
    good: ["Every picture: drawing from a description, edits, changing one thing with a mask, upscaling, inspiration; plus sound, music and video workflows.", "所有图片相关的事：根据描述画图、修图、用蒙版只改一处、放大、找灵感；还有音效、音乐和视频工作流。"],
    tips: [
      ["Download a result as soon as it is done: the host deletes it 1 hour after your first download, 48 hours at the latest.", "结果一出来就及时下载：主机会在你首次下载 1 小时后删除，最长保留 48 小时。"],
      ["Long workflows: start without waiting and check back with get_job_status instead of one long call.", "耗时长的工作流：发起后不用一直等，可以用 get_job_status 回头查看进度，不必在一次调用里等到结束。"],
      ["Your key needs restricted access.", "你的密钥需要有受限权限。"]
    ],
    variants: [
      { v: "image", label: ["Qwen Image", "Qwen 图像"], lease: 54, sec: 60, note: ["Sets aside 54 GB, what Qwen Image 2.1 was measured to use here. Other image workflows set aside 32–46 GB, and MiniMax H3 the whole 100 GB. It keeps the memory between jobs; when a chat needs it, it hands it back once the picture in progress is done. Measured here: Qwen turbo about 30 s, Qwen quality about 1 min, Krea 2–3 min, Fibo 4–6 min.", "预留 54 GB，即本机实测 Qwen Image 2.1 的用量。其他图像工作流预留 32–46 GB，MiniMax H3 占满全部 100 GB。任务之间会保留内存；聊天需要时，等手上这张图做完就让出来。本机实测：Qwen turbo 约 30 秒，Qwen 高质量档约 1 分钟，Krea 2–3 分钟，Fibo 4–6 分钟。"] },
      { v: "audio", label: ["Audio Workflows", "音频工作流"], lease: 16, sec: 10, note: ["Sets aside 16 GB, little enough that a chat model can usually stay loaded beside it. A sound effect takes about 2 seconds, a piece of music about 7.", "预留 16 GB，通常聊天模型可以同时留在内存里。一个音效约 2 秒，一段音乐约 7 秒。"] },
      { v: "video", label: ["Video Workflows", "视频工作流"], lease: 85, sec: 1800, note: ["Sets aside 85 GB (LTX 2.5; MiniMax H3 video the whole 100 GB), so chat models stop while it runs. A chat that needs the memory waits for the video in progress: ComfyUI can't stop one part-way without losing it. Not timed on this host with the files it runs; the wait below assumes about half an hour.", "预留 85 GB（LTX 2.5；MiniMax H3 视频占满全部 100 GB），运行时聊天模型会停下。需要内存的聊天要等手上这段视频做完：ComfyUI 没法中途停下而不丢掉进度。还没用本机实际运行的文件计过时；下面的等待时间按半小时左右估算。"] }
    ]
  },
  studio: {
    label: ["Studio", "Studio"], tool: "studio · transcribe, speak, make_sound, make_music, read_text, look_at_video, smooth_video", status: "live",
    give: ["What to do, and a file when it needs one: audio or video to transcribe, a text to speak, a description of a sound or song (with lyrics if you like), an image or PDF to read, a video to describe or smooth. Send local files with studio_upload; pass an earlier result by its handle.",
           "要做什么，以及需要的文件：要转写的音频或视频、要朗读的文字、对声音或歌曲的描述（可附歌词）、要识别文字的图片或 PDF、要描述或补帧的视频。本地文件用 studio_upload 上传；之前的结果直接传句柄。"],
    get: ["Text right away (a transcript, the text read, a description of the video), or audio and video files: WAV + MP3 for speech, sound and music, MP4 for smoothed video. studio_download saves them on your computer (default ~/.mtplx/studio-out/). Results are locked to your key on the host.",
          "直接返回文字（转写稿、识别出的文字、视频描述），或返回音视频文件：语音、音效和音乐是 WAV + MP3，补帧视频是 MP4。studio_download 会把它们保存到你的电脑上（默认在 ~/.mtplx/studio-out/）。结果在主机上用你的密钥加密。"],
    good: ["Meeting notes with who said what, a voice-over in a described voice, sound effects or a song for a video, text from a scan or screenshot, a quick summary of a clip.",
           "带发言人的会议记录、用描述出来的声音配音、给视频配音效或歌曲、从扫描件或截图中提取文字、快速了解一段视频的内容。"],
    tips: [
      ["Give the language for speech that isn't in a European language, especially with speaker labels.", "如果语音不是欧洲语言，请注明语言，尤其是需要区分发言人时。"],
      ["For tables, formulas or layout, ask for the paddle reader; the default is instant but reads tables column by column.", "表格、公式或排版内容请用 paddle 识别；默认识别很快，但会按列读取表格。"],
      ["Everything runs on the Mac's GPU with MLX; your key needs restricted access.", "全部用 MLX 在 Mac 的 GPU 上运行；你的密钥需要有受限权限。"]
    ],
    variants: [
      { v: "transcribe", label: ["Transcribe", "转写"], lease: 7, sec: 8, note: ["Parakeet or Whisper: a few minutes of speech in 2–12 seconds; who-spoke-when adds a few more (pyannote).", "Parakeet 或 Whisper：几分钟的语音只需 2–12 秒；区分发言人再多几秒（pyannote）。"] },
      { v: "speak", label: ["Speak", "朗读"], lease: 12, sec: 10, note: ["Qwen3-TTS: a described voice, a copied voice or a plain one, faster than real time.", "Qwen3-TTS：描述出来的声音、复刻的声音或普通声音，比实时还快。"] },
      { v: "sound", label: ["Sound", "音效"], lease: 12, sec: 2, note: ["Stable Audio 3: an effect, short instrumental music or a soundscape in a second or two.", "Stable Audio 3：一两秒生成音效、短器乐或环境声。"] },
      { v: "music", label: ["Song", "歌曲"], lease: 30, sec: 30, note: ["ACE-Step 1.5: a 30-second song with your lyrics in about half a minute.", "ACE-Step 1.5：约半分钟生成一首 30 秒、用你歌词的歌。"] },
      { v: "read", label: ["Read Text", "识别文字"], lease: 5, sec: 3, note: ["Apple Vision (instant) or PaddleOCR-VL (tables and formulas, a few seconds a page).", "Apple Vision（即时）或 PaddleOCR-VL（表格和公式，每页几秒）。"] },
      { v: "look", label: ["Look at Video", "看视频"], lease: 7, sec: 35, note: ["8 frames and the transcript, read by the default chat model (already loaded, so nothing new loads).", "取 8 帧画面加转写稿，由默认聊天模型阅读（它已在内存中，不用加载新模型）。"] },
      { v: "smooth", label: ["Smooth Video", "补帧"], lease: 12, sec: 20, note: ["RIFE doubles the frame rate: about 20 seconds for 12 seconds of 720p.", "RIFE 把帧率翻倍：12 秒的 720p 视频约 20 秒。"] }
    ]
  },
  review: {
    label: ["Review", "看图"], tool: "comfyui · review_image", status: "live",
    give: ["A ComfyUI handle: a result (job:<id>/<file>), or a picture from your computer sent with comfy_upload (upload:<id>/<file>). Optionally a reference picture (to score likeness) or your own question.", "一个 ComfyUI 句柄：某个结果（job:<id>/<文件>），或用 comfy_upload 从你电脑上传的图片（upload:<id>/<文件>）。可选：一张参考图（用来评估相似度），或者你自己的问题。"],
    get: ["A written review from one of the host’s vision models, ending with VERDICT: ok or problem (with a reference: ARTIFACTS and LIKENESS 0–10).", "主机上的视觉模型给出一段文字评价，最后给出结论 VERDICT: ok 或 problem（提供参考图时，还会给出 ARTIFACTS 和 0–10 分的 LIKENESS）。"],
    good: ["Checking a keyframe before an hours-long video, comparing a likeness, or letting a chat model that can't see judge a picture.", "在开始耗时几小时的视频之前检查关键帧、比较相似度，或者让不能看图的聊天模型也能判断一张图片。"],
    tips: [
      ["If your chat model can see pictures (every Qwen4 and Gemma 4 model can), it can just look for itself.", "如果你的聊天模型本身就能看图（所有 Qwen4 和 Gemma 4 模型都可以），让它直接看就行。"],
      ["The same question about the same picture within 10 minutes returns the first answer.", "10 分钟内对同一张图提出同样的问题，会直接返回第一次的答案。"],
      ["Not a job: it doesn't wait in ComfyUI's line. Your key needs restricted access.", "它不算任务：不用在 ComfyUI 的队列里排队。你的密钥需要有受限权限。"]
    ],
    variants: [
      { v: "loaded", label: ["A vision model is loaded", "已有视觉模型在内存中"], lease: 0, sec: 10, note: ["Uses a vision model that is already loaded, often the one you are chatting with: seconds, nothing new loads.", "使用已经加载的视觉模型，通常就是你正在聊天的那个：只要几秒，不用加载新模型。"] },
      { v: "cold", label: ["None loaded", "没有加载任何视觉模型"], lease: 69, sec: 40, note: ["Loads Qwen4 35B-A3B 8-bit (69 GB, the default chat model), about half a minute, then answers.", "加载 Qwen4 35B-A3B 8-bit（69 GB，默认聊天模型），约半分钟后给出回答。"] }
    ]
  },
  "3d": {
    label: ["3D", "3D"], tool: "generate_3d", status: "live",
    give: ["A picture of one object, ideally on a plain background. Optionally a resolution (512, 1024, or 1024 cascade), texture size and a seed.", "一张单个物体的图片，最好是纯色背景。可选：分辨率（512、1024 或 1024 cascade）、纹理尺寸和种子。"],
    get: ["A textured 3D model (.glb file) saved on your computer, ready for a viewer, a game engine or Blender.", "一个带纹理的 3D 模型（.glb 文件），保存在你的电脑上，可以直接用于 3D 查看器、游戏引擎或 Blender。"],
    good: ["Props, products, game assets, anything you can show from one clear angle.", "道具、产品、游戏素材，任何从一个清晰角度就能展示完整的东西。"],
    tips: [
      ["One object, centred, plain background, whole object visible.", "单个物体、居中、纯色背景、物体完整可见。"],
      ["No picture yet? The agent can draw one with ComfyUI, save it with comfy_download and pass its path along.", "还没有图片？智能体可以先用 ComfyUI 画一张，用 comfy_download 存下来，再把路径传过去。"],
      ["512 is fastest; 1024 gives denser geometry.", "512 最快；1024 生成的几何细节更多。"]
    ],
    variants: [
      { v: "512", label: "512", lease: 24, sec: 170, note: ["About 3 minutes once running (1–6 measured here). Fastest, lightest geometry.", "开始运行后约 3 分钟（本机实测 1–6 分钟）。速度最快，几何细节最少。"] },
      { v: "1024", label: "1024", lease: 34, sec: 400, note: ["About 7 minutes, sometimes much longer for a detailed object. Denser geometry.", "约 7 分钟，细节多的物体有时要久得多。几何细节更多。"] },
      { v: "1024_cascade", label: "1024 cascade", lease: 37, sec: 340, note: ["About 6 minutes. Densest geometry.", "约 6 分钟。几何细节最多。"] }
    ]
  }
};

// chip order: pictures first
var TOOL_ORDER = ["comfy", "review", "video", "3d", "studio"];
function initTools(root) {
  var tool = "comfy", vi = {};
  Object.keys(TOOLS).forEach(function (k) { vi[k] = TOOLS[k].variants[0].v; });
  var ahead = 0;
  root.innerHTML =
    '<div class="plabel" style="margin-bottom:.35rem">' + esc(L("Tool", "工具")) + '</div><div id="mt-tools"></div>' +
    '<div id="mt-body"></div>';
  function draw() {
    var t = TOOLS[tool];
    var toolRow = '<div class="pick">' + TOOL_ORDER.map(function (k) {
      return '<button type="button" class="chip' + (k === tool ? " on" : "") + '" data-tool="' + k + '">' + esc(T(TOOLS[k].label)) + '</button>';
    }).join("") + '</div>';
    $("#mt-tools", root).innerHTML = toolRow;
    var v = t.variants.filter(function (x) { return x.v === vi[tool]; })[0] || t.variants[0];
    var wait = (ahead + 0.5) * v.sec + v.sec; // running job's remaining half, one job per other person ahead, then ours
    var stays = CHAT.map(function (c) {
      var ok = c.gb + v.lease <= BUDGET;
      return '<li class="' + (ok ? "ok" : "no") + '"><b>' + esc(ok ? L("stays loaded", "继续加载") : L("gets stopped", "会被停掉")) + '</b> ' + esc(c.name) + (c.def ? esc(L(" (the default)", "（默认）")) : "") +
        ' <small>' + c.gb + ' + ' + v.lease + ' = ' + (Math.round((c.gb + v.lease) * 10) / 10) + ' GB</small></li>';
    }).join("");
    $("#mt-body", root).innerHTML =
      '<div class="tool-head"><b class="tn">' + esc(t.tool) + '</b> ' + badge(t.status) + '</div>' +
      (t.variants.length > 1 ? '<div class="plabel" style="margin:.5rem 0 .35rem">' + esc(L("Option", "选项")) + '</div>' + chips(t.variants.map(function (x) { return { v: x.v, label: S(x.label) }; }), vi[tool]) : "") +
      '<p class="vnote">' + esc(T(v.note)) + '</p>' +
      '<div class="two">' +
        '<div><div class="label">' + esc(L("You Give It", "你提供")) + '</div><p>' + esc(T(t.give)) + '</p></div>' +
        '<div><div class="label">' + esc(L("You Get", "你会得到")) + '</div><p>' + esc(T(t.get)) + '</p></div>' +
      '</div>' +
      '<div class="two">' +
        '<div><div class="label">' + esc(L("Good For", "适合")) + '</div><p>' + esc(T(t.good)) + '</p></div>' +
        '<div><div class="label">' + esc(L("Tips", "提示")) + '</div><ul class="tips">' + t.tips.map(function (x) { return "<li>" + esc(T(x)) + "</li>"; }).join("") + '</ul></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="box"><div class="label">' + esc(L("Does It Stop My Chat Model?", "会停掉我正在用的聊天模型吗？")) + '</div>' +
          '<p class="small muted">' + (isZh()
            ? '任务运行期间，路由器会从 ' + BUDGET + ' GB 预算中为它预留 <b>' + v.lease + ' GB</b>。只有两者都放得下，聊天模型才能继续加载着（这里只算模型权重；长对话还会多占一点）。'
            : 'The router sets aside <b>' + v.lease + ' GB</b> of its ' + BUDGET + ' GB budget while this job runs. A chat model stays loaded only if both fit (model weights only; a long conversation reserves a bit more).') + '</p>' +
          '<ul class="stays">' + stays + '</ul></div>' +
        '<div class="box"><div class="label">' + esc(L("How Long Would I Wait?", "我要等多久？")) + '</div>' +
          '<label class="slider">' + esc(L("Other people with jobs waiting: ", "有任务在排队的其他人数：")) + '<b id="mt-n">' + ahead + '</b>' +
          '<input type="range" id="mt-r" min="0" max="8" step="1" value="' + ahead + '"></label>' +
          '<div class="kpi"><div class="label">' + esc(L("Done in about", "预计完成时间")) + '</div><div class="value">' + fmtSec(wait) + '</div>' +
          '<div class="sub">' + esc(waitSub()) + '</div></div></div>' +
      '</div>';
    var r = $("#mt-r", root);
    r.addEventListener("input", function () { ahead = +r.value; $("#mt-n", root).textContent = ahead; redrawWait(); });
  }
  function waitSub() { // media is background work: a job waits while chats are going (router lease_promote_s)
    return (ahead === 0 ? L("the running job finishes, then yours", "等正在运行的任务完成，就轮到你") : L("each person ahead gets one job before you; your own earlier jobs go first", "排在你前面的每个人先各跑一个任务；你自己更早提交的任务也会先跑")) +
      L(". Chats go first: while people are chatting, a job can wait up to 15 minutes.", "。聊天优先：有人在聊天时，任务最多可能等 15 分钟。");
  }
  function redrawWait() { // update the estimate without rebuilding (keeps slider focus)
    var t = TOOLS[tool];
    var v = t.variants.filter(function (x) { return x.v === vi[tool]; })[0] || t.variants[0];
    var wait = (ahead + 0.5) * v.sec + v.sec;
    var val = $("#mt-body .kpi .value", root); if (val) val.textContent = fmtSec(wait);
    var sub = $("#mt-body .kpi .sub", root);
    if (sub) sub.textContent = waitSub();
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    if (b.dataset.tool) tool = b.dataset.tool; else if (b.dataset.v) vi[tool] = b.dataset.v; else return;
    draw();
  });
  draw();
}

// ───────────────────────── 2. taking turns ─────────────────────────
// Same rule as the services: of the queued jobs, the one whose owner was served
// longest ago goes next; queue order breaks ties. Each person may have 8 queued or running.
var PEOPLE = { P: { name: "Mia", color: "var(--m-image)" }, Y: { name: "You", zh: "你", color: "var(--m-qwen4ou)" }, S: { name: "Theo", color: "var(--m-video)" } };
function pname(w) { return isZh() && PEOPLE[w].zh ? PEOPLE[w].zh : PEOPLE[w].name; }
function initTurns(root) {
  var queue, running, served, n, nextId;
  function reset() { queue = []; running = null; served = {}; n = 0; nextId = 1; log = L("Mia’s batch has just started.", "Mia 的一批任务刚开始运行。"); add("P", 6); runNext(true); }
  var log = "";
  function count(who) { return queue.filter(function (j) { return j.who === who; }).length + (running && running.who === who ? 1 : 0); }
  function add(who, k) {
    var added = 0;
    for (var i = 0; i < k; i++) { if (count(who) >= 8) break; queue.push({ id: nextId++, who: who }); added++; }
    if (who !== "P" || k !== 6) log = added < k
      ? pname(who) + L(" already has 8 jobs queued or running, so the rest are refused.", " 已经有 8 个任务在排队或运行，多出来的会被拒绝。")
      : pname(who) + L(" adds ", " 添加了 ") + (added > 1 ? L(added + " jobs", added + " 个任务") : L("a job", "一个任务")) + L(".", "。");
  }
  function order() {
    var pend = queue.slice(), sv = {}, c = n, out = [];
    Object.keys(served).forEach(function (k) { sv[k] = served[k]; });
    while (pend.length) {
      var best = pend[0];
      pend.forEach(function (j) { if ((sv[j.who] || 0) < (sv[best.who] || 0)) best = j; });
      pend.splice(pend.indexOf(best), 1); c++; sv[best.who] = c; out.push(best);
    }
    return out;
  }
  function runNext(quiet) {
    if (!queue.length) { running = null; return; }
    var nxt = order()[0];
    queue.splice(queue.indexOf(nxt), 1); n++; served[nxt.who] = n; running = nxt;
    if (!quiet) log = pname(nxt.who) + (isZh() ? " 的任务开始运行。它是按轮流顺序轮到的，而不是因为排在队伍最前面。" : "’s job starts. It was the next in turn, not the next in line.");
  }
  function pill(j, extra) {
    var p = PEOPLE[j.who];
    return '<span class="qc ' + (extra || "") + '" style="--c:' + p.color + '"><i></i>' + esc(pname(j.who)) + '</span>';
  }
  root.innerHTML =
    '<div class="pick"><button type="button" class="chip" data-a="P">' + esc(L("Mia Adds 6 Jobs", "Mia 添加 6 个任务")) + '</button><button type="button" class="chip on" data-a="Y">' + esc(L("Add My Job", "添加我的任务")) + '</button>' +
    '<button type="button" class="chip" data-a="S">' + esc(L("Add Theo’s Job", "添加 Theo 的任务")) + '</button><button type="button" class="chip" data-a="run">' + esc(L("Finish the Running Job", "完成正在运行的任务")) + '</button>' +
    '<button type="button" class="chip" data-a="reset">' + esc(L("Reset", "重置")) + '</button></div>' +
    '<div class="turns"><div><div class="label">' + esc(L("Running Now", "正在运行")) + '</div><div id="mt2-run"></div></div>' +
    '<div><div class="label">' + esc(L("Next Up, in Turn Order", "接下来（按轮流顺序）")) + '</div><div id="mt2-q" class="qline"></div></div></div>' +
    '<p id="mt2-log" class="small" style="margin-top:.7rem"></p>' +
    '<div class="foot">' + esc(L("Without turn-taking, “my job” would wait behind all of Mia’s. With it, it waits for the running job plus at most one job per other person. Each person can have up to 8 jobs waiting or running. Chats are separate and never stuck behind this line.", "如果不轮流，“我的任务”要等 Mia 的所有任务跑完。轮流之后，它只需等正在运行的任务，加上其他每人最多一个任务。每人最多可以有 8 个任务在排队或运行。聊天是分开的，不会卡在这条队列后面。")) + '</div>';
  function draw() {
    $("#mt2-run", root).innerHTML = running ? pill(running, "run") : '<span class="muted small">' + esc(L("nothing running", "没有正在运行的任务")) + '</span>';
    var o = order();
    $("#mt2-q", root).innerHTML = o.length ? o.map(function (j, i) { return pill(j) + (i < o.length - 1 ? '<em>›</em>' : ""); }).join("") : '<span class="muted small">' + esc(L("empty", "空")) + '</span>';
    $("#mt2-log", root).textContent = log;
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    var a = b.dataset.a;
    if (a === "reset") reset();
    else if (a === "run") runNext(false);
    else { add(a, a === "P" ? 6 : 1); if (!running) runNext(true); }
    draw();
  });
  reset(); draw();
}

// ───────────────────────── inside the workflows ─────────────────────────
// What runs on the host between a request and its file, drawn as a graph. Checked against the code:
// ComfyUI graphs in ~/.mtplx/comfyui-kit-v3/api_workflows (node names in the tags), Studio steps in
// mtplx_studio_engine.py / mtplx-studio.py (STEPS: engine + lease GB). Times: comfy-usage.jsonl and
// studio-usage.jsonl / STUDIO.md. Node: t title, s line, p tags (plain or [en, zh]), m more (on tap),
// opt = runs only sometimes (dashed). Column: k "or" (one of) / "and" (both), n nodes.
var LEVEL = function () {
  return { t: ["Level and convert", "调整音量并转换"], s: ["peaks at −1 dB, then WAV and MP3", "峰值限制在 −1 dB，再输出 WAV 和 MP3"], p: ["ffmpeg"],
           m: ["A limiter keeps the loudest moment at −1 dB so nothing clips, then the WAV is also saved as an MP3.", "限幅器把最响的地方控制在 −1 dB，避免爆音，然后把 WAV 另存一份 MP3。"] };
};
var FLOWS = {
  comfy: {
    label: ["ComfyUI", "ComfyUI"],
    hh: ["Inside ComfyUI", "ComfyUI 内部"],
    hs: ["One graph of nodes, run by PyTorch on the Mac’s GPU. The job sets aside what its workflow needs (16–100 GB) and hands it back when a chat needs it, once the job in progress is done. The tags are the ComfyUI nodes.",
         "一张由节点组成的图，由 PyTorch 在 Mac 的 GPU 上运行。任务按工作流预留内存（16–100 GB），聊天需要时，等手上的任务做完就归还。标签是 ComfyUI 的节点名。"],
    flows: [
      { v: "image", label: ["Make an Image", "生成图像"],
        give: [{ t: ["Your prompt", "你的提示词"], s: ["plus size, steps and a seed", "以及尺寸、步数和种子"] }],
        cols: [
          { n: [{ t: ["Text encoder", "文本编码器"], s: ["a Qwen3-VL model reads your prompt", "由 Qwen3-VL 模型读取提示词"],
                  m: ["Turns your prompt into numbers the image model follows. Fibo uses a 4B Qwen3-VL, Qwen Image an 8B one.", "把提示词变成图像模型能遵循的数字。Fibo 用 4B 的 Qwen3-VL，Qwen Image 用 8B 的。"] }] },
          { k: "or", n: [
            { t: ["Fibo 2.0 dev", "Fibo 2.0 dev"], s: ["the kit’s default: careful but slow, 50 steps", "套件默认：细致但慢，50 步"], p: ["KSampler"],
              m: ["Starts from random noise (set by the seed) and removes it in 50 steps, following your prompt. The slowest here, minutes rather than seconds. Fibo likes a structured (JSON) prompt.", "从随机噪声开始（由种子决定），按提示词分 50 步去噪。这里最慢的模型，要几分钟。Fibo 喜欢结构化（JSON）的提示词。"] },
            { t: ["Qwen Image 2.1", "Qwen Image 2.1"], s: ["turbo for speed, quality for detail", "turbo 求快，quality 求细"], p: ["SamplerCustomAdvanced"],
              m: ["Turbo takes a few steps and is the fastest here; quality takes more steps for finer detail.", "turbo 步数少，是这里最快的；quality 步数多，细节更好。"] },
            { t: ["Other models", "其他模型"], s: ["your agent can list the ones this Mac runs", "智能体可以列出这台 Mac 能跑的模型"],
              m: ["The kit has more image models, but some ship in formats the Mac’s GPU can’t run. Your agent can list the ones that work here (list_model_profiles) and switch when you name one.", "套件里还有更多图像模型，但有些格式 Mac 的 GPU 跑不了。智能体可以列出这里能用的（list_model_profiles），你说出名字它就会切换。"] }] },
          { n: [{ t: ["VAE decoder", "VAE 解码器"], s: ["turns the result into pixels", "把结果变成像素"], p: ["VAEDecode"],
                  m: ["The model works in a small compressed space; the decoder turns its result into a full-size picture.", "模型在一个压缩过的小空间里工作；解码器把结果还原成全尺寸图片。"] }] }
        ],
        get: [{ t: ["A picture", "一张图片"], s: ["PNG, as a handle like job:<id>/<file>", "PNG，以 job:<id>/<文件> 句柄返回"] }],
        sum: ["Every picture request goes to ComfyUI (the built-in image tool was retired on 19 December). Name a model or its settings if you want a particular one.",
              "所有画图请求都走 ComfyUI（内置的图像工具已于 12 月 19 日停用）。想用某个模型或某些设置时，直接说出来。"],
        ask: ["Use ComfyUI with Qwen Image turbo: a poster of a lighthouse at dusk.", "用 ComfyUI 的 Qwen Image turbo 画一张黄昏灯塔的海报。"] },
      { v: "edit", label: ["Edit a Picture", "修改图片"],
        give: [{ t: ["A picture", "一张图片"], s: ["uploaded, or an earlier result’s handle", "上传的图片，或之前结果的句柄"] },
               { t: ["An instruction", "一句指令"], s: ["“make it a rainy evening”", "“改成雨夜”"] }],
        cols: [
          { n: [{ t: ["Encoder", "编码器"], s: ["reads the picture and the instruction together", "同时读取图片和指令"],
                  m: ["A vision-language model looks at your picture and reads your instruction, so the edit model knows what to keep and what to change.", "视觉语言模型看图并读指令，让编辑模型知道哪些保留、哪些修改。"] }] },
          { k: "or", n: [
            { t: ["Fibo Edit", "Fibo Edit"], s: ["the kit’s default", "套件默认"], p: ["KSampler"] },
            { t: ["Qwen Image 2.1 edit", "Qwen Image 2.1 edit"], s: ["turbo or quality; up to two pictures", "turbo 或 quality；最多两张图"], p: ["SamplerCustomAdvanced"] }] },
          { n: [{ t: ["VAE decoder", "VAE 解码器"], s: ["turns the result into pixels", "把结果变成像素"], p: ["VAEDecode"] }] }
        ],
        get: [{ t: ["The edited picture", "修改后的图片"], s: ["PNG", "PNG"] }],
        sum: ["The whole picture is redrawn following your instruction, so small things outside the change can shift too. To keep everything else exactly as it was, use Change One Thing.",
              "整张图会按指令重画，所以改动之外的小细节也可能变。想让其他部分完全不变，请用“只改一处”。"],
        ask: ["With ComfyUI, edit portrait.png: make it a rainy evening.", "用 ComfyUI 修改 portrait.png：改成雨夜。"] },
      { v: "mask", label: ["Change One Thing", "只改一处"],
        give: [{ t: ["A picture", "一张图片"], s: ["uploaded, or an earlier result’s handle", "上传的图片，或之前结果的句柄"] },
               { t: ["What to change", "要改什么"], s: ["“the coat”, and what it should become", "比如“外套”，以及要改成什么"] }],
        cols: [
          { n: [{ t: ["Find and outline", "找到并描出轮廓"], s: ["Grounding DINO finds the coat, SAM traces its shape", "Grounding DINO 找到外套，SAM 描出它的形状"], p: ["LocalGroundedSAMMask"],
                  m: ["Grounding DINO finds the thing you named and draws a box around it; SAM then traces its exact outline inside that box. The result is a mask: white where the coat is, black everywhere else.", "Grounding DINO 找到你说的东西并框出来；SAM 再在框里描出精确的轮廓。结果是一张蒙版：外套的位置是白色，其他地方是黑色。"] }] },
          { n: [{ t: ["Soften the edge", "柔化边缘"], s: ["the mask grows a little and blurs, so no seam shows", "蒙版略微扩大并模糊，看不出接缝"], p: ["GrowMask", "ImageBlur"] }] },
          { k: "or", n: [
            { t: ["FLUX Fill", "FLUX Fill"], s: ["repaints only inside the mask, 24 steps", "只重画蒙版里面，24 步"], p: ["KSampler"],
              m: ["FLUX Fill wants a description of the new thing (“a red wool coat matching the light”), not an instruction.", "FLUX Fill 需要描述新东西（“一件与光线相配的红色羊毛外套”），而不是一句指令。"] },
            { t: ["Qwen Image edit", "Qwen Image edit"], s: ["the same, with an instruction", "同样的事，用指令来改"] }] },
          { n: [{ t: ["Paste it back", "贴回原图"], s: ["through the same mask: nothing else changes", "按同一个蒙版贴回：其他地方不变"], p: ["ImageCompositeMasked"] }] }
        ],
        get: [{ t: ["The edited picture", "修改后的图片"], s: ["and the mask, to reuse for the next edit", "以及蒙版，下次修改可以复用"] }],
        sum: ["The surest way to change one thing: only the masked part is repainted, and everything else is pasted back exactly as it was. These are the kit’s masked_fill and masked_qwen chains.",
              "只改一处最稳妥的办法：只重画蒙版里的部分，其他地方原样贴回。对应套件里的 masked_fill 和 masked_qwen 流程。"],
        ask: ["In photo.jpg, change only the coat to a red wool coat.", "把 photo.jpg 里的外套换成红色羊毛外套，其他都别动。"] },
      { v: "animate", label: ["Animate a Picture", "让图片动起来"],
        give: [{ t: ["A picture and the motion", "一张图片和动作描述"], s: ["the first frame; “the camera slowly pushes in”", "作为第一帧；“镜头缓缓推近”"] }],
        cols: [
          { n: [{ t: ["Text encoder", "文本编码器"], s: ["Gemma 12B reads the motion", "Gemma 12B 读取动作描述"], p: ["CLIPTextEncode"] }] },
          { n: [{ t: ["LTX 2.5, first pass", "LTX 2.5 第一遍"], s: ["picture and sound together, at half size", "同时生成画面和声音，半尺寸"], p: ["SamplerCustomAdvanced"],
                  m: ["LTX 2.5 (22B) starts from your picture and makes the frames and a matching soundtrack in one go, at half the final size to save time.", "LTX 2.5（22B）从你的图片出发，一次生成画面和相配的声音，先用一半尺寸以节省时间。"] }] },
          { n: [{ t: ["Upscale, second pass", "放大，第二遍"], s: ["2× larger, then refined", "放大 2 倍再细化"], p: ["LTXVLatentUpsampler"] }] },
          { n: [{ t: ["Decoders", "解码器"], s: ["frames and sound", "画面和声音"], p: ["VAEDecodeTiled", "LTXVAudioVAEDecode"] }] }
        ],
        get: [{ t: ["A video", "一段视频"], s: ["MP4 with sound", "带声音的 MP4"] }],
        sum: ["A heavy workflow: it sets aside 85 GB, so chat models stop while it runs. Text to video works the same way, without the picture.",
              "很重的工作流：预留 85 GB，运行时聊天模型会停下。文字生成视频也是同样的流程，只是没有图片。"],
        ask: ["With ComfyUI, animate keyframe.png: the camera slowly pushes in as waves roll in.", "用 ComfyUI 让 keyframe.png 动起来：镜头缓缓推近，海浪涌来。"] },
      { v: "sfx", label: ["Sound Effect", "音效"],
        give: [{ t: ["A description", "一段描述"], s: ["what it sounds like, and how long", "听起来什么样，多长"] }],
        cols: [
          { n: [{ t: ["Text encoder", "文本编码器"], s: ["T5Gemma reads your description", "T5Gemma 读取你的描述"], p: ["CLIPTextEncode"] }] },
          { k: "or", n: [
            { t: ["Stable Audio 3 small-SFX", "Stable Audio 3 small-SFX"], s: ["sound effects, 8 steps", "音效，8 步"], p: ["KSampler"],
              m: ["Starts from random noise and shapes it into your sound in 8 steps. The same seed and words give the same sound.", "从随机噪声开始，用 8 步变成你描述的声音。同样的种子和描述会得到同样的声音。"] },
            { t: ["Stable Audio 3 medium", "Stable Audio 3 medium"], s: ["soundscapes: longer, layered", "环境声：更长、更多层次"], p: ["KSampler"] }] },
          { n: [{ t: ["Audio decoder", "音频解码器"], s: ["turns the result into sound, then sets the volume", "把结果变成声音，再调整音量"], p: ["VAEDecodeAudio"] }] }
        ],
        get: [{ t: ["A sound", "一段声音"], s: ["a FLAC file", "FLAC 文件"] }],
        sum: ["The most used ComfyUI workflow here: hundreds of jobs, about 2 seconds each. Studio’s Sound tool runs the same Stable Audio 3 models in MLX.",
              "这里用得最多的 ComfyUI 工作流：已经跑了几百次，每次约 2 秒。Studio 的“音效”工具用 MLX 运行同样的 Stable Audio 3 模型。"],
        ask: ["Use ComfyUI to make a 2-second sound of a coin dropping on a wooden table.", "用 ComfyUI 生成一段 2 秒的音效：硬币掉在木桌上。"] },
      { v: "song", label: ["Song", "歌曲"],
        give: [{ t: ["A style", "风格"], s: ["genre, instruments, voice", "曲风、乐器、嗓音"] }, { t: ["Lyrics", "歌词"], s: ["or none, for instrumental", "不写就是纯音乐"] }],
        cols: [
          { n: [{ t: ["Text encoder", "文本编码器"], s: ["reads the style and the lyrics together", "同时读取风格和歌词"] }] },
          { n: [{ t: ["ACE-Step 1.5 turbo", "ACE-Step 1.5 turbo"], s: ["shapes music and singing from noise, 8 steps", "从噪声生成音乐和歌声，8 步"], p: ["KSampler"] }] },
          { n: [{ t: ["Audio decoder", "音频解码器"], s: ["turns the result into sound, then sets the volume", "把结果变成声音，再调整音量"], p: ["VAEDecodeAudio"] }] }
        ],
        get: [{ t: ["A song", "一首歌"], s: ["a FLAC file", "FLAC 文件"] }],
        sum: ["About 8 seconds here. Studio’s Song tool runs ACE-Step in MLX, with a planner that drafts the song first.",
              "这里大约 8 秒。Studio 的“歌曲”工具用 MLX 运行 ACE-Step，还会先用规划模型起草歌曲。"],
        ask: ["With ComfyUI, make a 30-second lo-fi song with these lyrics: …", "用 ComfyUI 做一首 30 秒的 lo-fi 歌曲，歌词是：……"] }
    ]
  },
  studio: {
    label: ["Studio", "Studio"],
    hh: ["Inside Studio", "Studio 内部"],
    hs: ["Each step is its own small program, mostly MLX on the Mac’s GPU. A step sets aside only the memory it needs (the GB tags) and gives it back as soon as it ends.",
         "每一步都是单独的小程序，大多用 MLX 在 Mac 的 GPU 上运行。每步只预留自己需要的内存（标着 GB 的标签），结束就立刻归还。"],
    flows: [
      { v: "transcribe", label: ["Transcribe", "转写"],
        give: [{ t: ["Audio or video", "音频或视频"], s: ["a meeting, a voice note, a clip", "会议录音、语音备忘、视频片段"] }],
        cols: [
          { n: [{ t: ["Pull out the sound", "提取声音"], s: ["16 kHz mono, what both speech models expect", "16 kHz 单声道，两种语音模型都用这个格式"], p: ["ffmpeg"],
                  m: ["Any audio or video file becomes plain 16 kHz mono sound first. Video is fine: only its sound is used.", "任何音频或视频文件都先转成普通的 16 kHz 单声道声音。视频也可以：只用其中的声音。"] }] },
          { k: "or", n: [
            { t: ["Parakeet TDT 0.6B", "Parakeet TDT 0.6B"], s: ["European languages, and any speech with speakers", "欧洲语言，以及需要区分发言人的语音"], p: ["MLX", "7 GB"],
              m: ["NVIDIA’s Parakeet TDT 0.6B v3: 25 European languages, very fast, with precise word timings. Used whenever you want speakers and don’t name a language.", "NVIDIA 的 Parakeet TDT 0.6B v3：支持 25 种欧洲语言，速度很快，词级时间很准。需要区分发言人又没注明语言时，就用它。"] },
            { t: ["Whisper large-v3 turbo", "Whisper large-v3 turbo"], s: ["every other language: name it", "其他语言：请注明语言"], p: ["MLX", "7 GB"],
              m: ["OpenAI’s Whisper large-v3 turbo: about 100 languages. Name the language for the best result, especially with speakers.", "OpenAI 的 Whisper large-v3 turbo：支持约 100 种语言。注明语言效果最好，尤其是需要区分发言人时。"] }] },
          { n: [{ t: ["Who spoke when", "谁在什么时候说话"], s: ["pyannote, then each word goes to its speaker", "pyannote 分段，再把每个词分给对应的发言人"], p: ["PyTorch", "8 GB"], opt: true,
                  m: ["Only when you ask for speakers. pyannote’s community-1 model marks who speaks from when to when; each word then goes to whoever was speaking at that moment, so a quick back-and-forth stays split correctly.", "只在你要求区分发言人时运行。pyannote 的 community-1 模型标出谁在什么时间段说话，然后把每个词分给当时正在说话的人，所以快速的你来我往也能分得准。"] }] }
        ],
        get: [{ t: ["A transcript", "转写稿"], s: ["text right away; .txt, .srt and .json with times", "立即返回文字；另有 .txt、.srt 和带时间的 .json"] }],
        sum: ["A few minutes of speech takes 2–12 seconds; who-spoke-when adds a few more. The dashed step runs only when you ask for speakers.",
              "几分钟的语音只需 2–12 秒；区分发言人再多几秒。虚线框的步骤只在你要求区分发言人时才运行。"],
        ask: ["Transcribe meeting.m4a and label who is speaking.", "转写 meeting.m4a，并标出每段是谁在说话。"] },
      { v: "speak", label: ["Speak", "朗读"],
        give: [{ t: ["Your text and a voice", "文字和声音"], s: ["a voice described in words, or a short recording", "用文字描述声音，或给一段短录音"] }],
        cols: [
          { k: "or", n: [
            { t: ["Qwen3-TTS VoiceDesign", "Qwen3-TTS VoiceDesign"], s: ["1.7B: makes the voice you describe", "1.7B：生成你描述的声音"], p: ["MLX", "12 GB"],
              m: ["Describe the voice (age, tone, accent, mood) and the model makes it up.", "描述声音（年龄、音色、口音、情绪），模型就会生成这样的声音。"] },
            { t: ["Qwen3-TTS Base", "Qwen3-TTS Base"], s: ["0.6B: copies a recording’s voice, or a plain one", "0.6B：复刻录音里的声音，或用普通声音"], p: ["MLX", "12 GB"],
              m: ["Give a few seconds of a voice, ideally with what is said in it, and it reads your text in that voice. Only copy voices you have permission to use. With no recording it uses a plain voice.", "给几秒钟的录音（最好附上录音里说的话），它就用这个声音读你的文字。只复刻你有权使用的声音。没有录音时用普通声音。"] }] },
          { n: [LEVEL()] }
        ],
        get: [{ t: ["Speech", "语音"], s: ["speech.wav + speech.mp3", "speech.wav + speech.mp3"] }],
        sum: ["Faster than real time: 2–15 seconds for a paragraph.", "比实时还快：一段话 2–15 秒。"],
        ask: ["Read this paragraph aloud in a calm, deep voice.", "用沉稳低沉的声音朗读这段话。"] },
      { v: "sound", label: ["Sound", "音效"],
        give: [{ t: ["A description", "一段描述"], s: ["and a length, up to 120 s", "以及时长，最长 120 秒"] }],
        cols: [
          { k: "or", n: [
            { t: ["Stable Audio 3 small-SFX", "Stable Audio 3 small-SFX"], s: ["kind: effect (the default)", "类型：effect（默认）"], p: ["MLX", "12 GB"] },
            { t: ["Stable Audio 3 small-music", "Stable Audio 3 small-music"], s: ["kind: music, instrumental", "类型：music，纯器乐"], p: ["MLX", "12 GB"] },
            { t: ["Stable Audio 3 medium", "Stable Audio 3 medium"], s: ["kind: soundscape", "类型：soundscape（环境声）"], p: ["MLX", "12 GB"] }] },
          { n: [LEVEL()] }
        ],
        get: [{ t: ["A sound", "一段声音"], s: ["WAV + MP3", "WAV + MP3"] }],
        sum: ["About 1–2 seconds. The same Stable Audio 3 models as ComfyUI’s sound workflows, run in MLX.", "约 1–2 秒。和 ComfyUI 音效工作流是同样的 Stable Audio 3 模型，用 MLX 运行。"],
        ask: ["Make a 6-second sound of a heavy wooden door creaking open, then slamming shut.", "做一段 6 秒的音效：沉重的木门吱呀打开，然后砰地关上。"] },
      { v: "song", label: ["Song", "歌曲"],
        give: [{ t: ["A style", "风格"], s: ["genre, instruments, voice", "曲风、乐器、嗓音"] }, { t: ["Lyrics", "歌词"], s: ["with [Verse] and [Chorus], or none", "带 [Verse]、[Chorus] 标记，或不写"] }],
        cols: [
          { n: [{ t: ["Planner", "规划模型"], s: ["1.7B: turns style and lyrics into a blueprint", "1.7B：把风格和歌词变成蓝图"], p: ["MLX", "30 GB"],
                  m: ["ACE-Step’s 1.7B language model drafts the song first: tempo, key and structure, which the renderer then follows. The planner and the renderer share one 30 GB lease.", "ACE-Step 的 1.7B 语言模型先起草歌曲：速度、调性和结构，再交给生成模型照着做。规划模型和生成模型共用一份 30 GB 的预留。"] }] },
          { n: [{ t: ["ACE-Step 1.5 turbo", "ACE-Step 1.5 turbo"], s: ["renders music and singing from the blueprint", "按蓝图生成音乐和歌声"], p: ["MLX"] }] },
          { n: [LEVEL()] }
        ],
        get: [{ t: ["A song", "一首歌"], s: ["music.wav + music.mp3, 10–240 s", "music.wav + music.mp3，10–240 秒"] }],
        sum: ["About as long as the song: a 30-second song takes about 30 seconds. Without lyrics it is instrumental.", "耗时和歌曲长度差不多：30 秒的歌大约 30 秒。不写歌词就是纯音乐。"],
        ask: ["Write a 30-second cheerful folk song about coming home, with these lyrics: …", "写一首 30 秒、欢快的民谣，关于回家，歌词是：……"] },
      { v: "read", label: ["Read Text", "识别文字"],
        give: [{ t: ["An image or PDF", "图片或 PDF"], s: ["a scan, a screenshot, a photo of a page", "扫描件、截图、页面照片"] }],
        cols: [
          { n: [{ t: ["PDF pages to pictures", "PDF 页面转成图片"], s: ["only for PDFs, up to 30 pages", "仅 PDF，最多 30 页"], p: ["macOS"], opt: true }] },
          { k: "or", n: [
            { t: ["Apple Vision", "Apple Vision"], s: ["the default: instant, plain text", "默认：即时，纯文字"], p: ["macOS", "5 GB"],
              m: ["The Mac’s own text recognition: instant and good for plain text, but it reads tables column by column.", "Mac 自带的文字识别：即时，适合普通文字，但表格会按列读取。"] },
            { t: ["PaddleOCR-VL 1.6", "PaddleOCR-VL 1.6"], s: ["engine: paddle; tables, formulas, layout", "engine: paddle；表格、公式、排版"], p: ["MLX", "5 GB"],
              m: ["A small vision-language model that writes the page as Markdown, keeping tables, formulas and layout. A few seconds a page.", "一个小型视觉语言模型，把页面写成 Markdown，保留表格、公式和排版。每页几秒。"] }] }
        ],
        get: [{ t: ["The text", "文字"], s: ["Markdown right away, and text.md", "立即返回 Markdown，另存 text.md"] }],
        sum: ["Under a second to about 3 seconds a page. Ask for the paddle reader when tables or layout matter.", "每页不到 1 秒到约 3 秒。表格或排版重要时，请用 paddle。"],
        ask: ["Read the table in invoice.pdf with the paddle reader.", "用 paddle 识别 invoice.pdf 里的表格。"] },
      { v: "look", label: ["Look at Video", "看视频"],
        give: [{ t: ["A video", "一段视频"], s: ["and, if you like, a question", "可以附一个问题"] }],
        cols: [
          { k: "and", n: [
            { t: ["8 frames", "8 帧画面"], s: ["evenly spaced; up to 16", "均匀截取，最多 16 帧"], p: ["ffmpeg"] },
            { t: ["The transcript", "转写稿"], s: ["Parakeet or Whisper, if it has sound", "有声音时用 Parakeet 或 Whisper"], p: ["MLX", "7 GB"] }] },
          { n: [{ t: ["Qwen4 35B-A3B 8-bit", "Qwen4 35B-A3B 8-bit"], s: ["looks at the frames, reads the transcript, answers", "看画面、读转写稿，然后回答"], p: [["router", "路由器"]],
                  m: ["The default chat model, asked through the router with your own key, like any chat. It is usually loaded already, so nothing new has to load.", "默认聊天模型，用你自己的密钥通过路由器提问，和普通聊天一样。它通常已经在内存里，不用加载新模型。"] }] }
        ],
        get: [{ t: ["An answer", "回答"], s: ["what happens and what is said; answer.md", "发生了什么、说了什么；answer.md"] }],
        sum: ["About 30 seconds. Frames and transcript set aside 7 GB; the chat model needs nothing new.", "约 30 秒。截帧和转写预留 7 GB；聊天模型不需要额外内存。"],
        ask: ["What happens in clip.mp4, and what does the narrator say?", "clip.mp4 里发生了什么？旁白说了什么？"] },
      { v: "smooth", label: ["Smooth Video", "补帧"],
        give: [{ t: ["A video", "一段视频"], s: ["up to 2,400 frames (100 s at 24 fps)", "最多 2400 帧（24 fps 下 100 秒）"] }],
        cols: [
          { n: [{ t: ["Read the frames", "读取画面"], s: ["its sound is kept for the end", "声音留到最后再用"], p: ["PyAV"] }] },
          { n: [{ t: ["RIFE 4.25", "RIFE 4.25"], s: ["draws 1 or 3 new frames between each pair", "在每两帧之间画出 1 或 3 帧"], p: ["MLX", "12 GB"],
                  m: ["RIFE estimates how everything moves between two frames and draws the frames in between: 1 for 2×, 3 for 4×.", "RIFE 估算两帧之间所有东西怎么移动，再画出中间的帧：2 倍画 1 帧，4 倍画 3 帧。"] }] },
          { n: [{ t: ["Write the video", "写出视频"], s: ["2× or 4× the frame rate, with the original sound", "帧率变为 2 倍或 4 倍，保留原声"], p: ["PyAV"] }] }
        ],
        get: [{ t: ["A smoother video", "更流畅的视频"], s: ["smooth.mp4", "smooth.mp4"] }],
        sum: ["About 10–25 seconds for 12 seconds of 720p.", "12 秒的 720p 视频约 10–25 秒。"],
        ask: ["Make clip.mp4 smoother, at twice the frame rate.", "把 clip.mp4 补帧到两倍帧率，让它更流畅。"] }
    ]
  }
};
function initFlows(root) {
  var eng = "comfy", cur = { comfy: "image", studio: "transcribe" }, sel = null, vert = null;
  var NS = "http://www.w3.org/2000/svg";
  function flow() { return FLOWS[eng].flows.filter(function (f) { return f.v === cur[eng]; })[0]; }
  // the columns in order: what you give, the host's steps, what you get
  function seq(f) { return [{ n: f.give, io: true, k: "and" }].concat(f.cols, [{ n: f.get, io: true, k: "and" }]); }
  function node(nd, c, i) {
    var pills = (nd.p || []).map(function (p) {
      var txt = S(p), code = eng === "comfy" && !/GB$/.test(txt);
      // a ComfyUI node name may only break between its words (LocalGrounded|SAMMask)
      return '<span class="wf-pill' + (/GB$/.test(txt) ? " gb" : code ? " code" : "") + '">' + (code ? esc(txt).replace(/([a-z0-9])([A-Z])/g, "$1<wbr>$2") : esc(txt)) + '</span>';
    }).join("");
    var on = sel && sel[0] === c && sel[1] === i;
    return '<button type="button" class="wf-node' + (nd.opt ? " opt" : "") + (on ? " on" : "") + '" data-c="' + c + '" data-i="' + i + '" aria-pressed="' + on + '">' +
      '<span class="t">' + esc(T(nd.t)) + '</span>' + (nd.s ? '<span class="s">' + esc(T(nd.s)) + '</span>' : "") +
      (pills ? '<span class="wf-pills">' + pills + '</span>' : "") + '</button>';
  }
  function col(cl, c, cls, cap) {
    var sep = cl.k === "and" ? "+" : L("or", "或");
    var boxes = cl.n.map(function (nd, i) { return (i ? '<span class="wf-or">' + esc(sep) + '</span>' : "") + node(nd, c, i); }).join("");
    return '<div class="wf-col' + (cls ? " " + cls : "") + '">' + (cap ? '<div class="wf-cap">' + esc(cap) + '</div><div class="wf-ion">' + boxes + '</div>' : boxes) + '</div>';
  }
  function explain() {
    var f = flow(), box = $(".explain", root);
    if (sel) {
      var nd = seq(f)[sel[0]].n[sel[1]];
      box.innerHTML = '<h3>' + esc(T(nd.t)) + '</h3><p>' + esc(T(nd.m || nd.s || ["", ""])) + '</p>';
    } else {
      box.innerHTML = '<h3>' + esc(T(f.label)) + '</h3><p>' + esc(T(f.sum)) + '</p><p><b>' + esc(L("Try: ", "可以这样说：")) + '</b>' +
        esc(L("“", "“")) + esc(T(f.ask)) + esc(L("”", "”")) + '</p>';
    }
  }
  function draw() {
    var F = FLOWS[eng], f = flow(), s = seq(f), last = s.length - 1;
    root.innerHTML =
      '<div class="pick"><span class="plabel">' + esc(L("Engine", "引擎")) + '</span>' +
        chips(Object.keys(FLOWS).map(function (k) { return { v: k, label: T(FLOWS[k].label) }; }), eng).replace('<div class="pick">', "").replace(/<\/div>$/, "") + '</div>' +
      '<div class="wf-flows">' + chips(F.flows.map(function (x) { return { v: x.v, label: T(x.label) }; }), cur[eng]) + '</div>' +
      // a grid: row 1 holds the host's header, row 2 the boxes, so what you give and what you get line
      // up with the steps; the host's frame spans both rows (stacked on phones)
      '<div class="wf-stage"><svg class="wf-wires" aria-hidden="true"></svg>' +
      '<div class="wf-row" style="grid-template-columns:minmax(0,1fr) minmax(0,' + (last - 1) + 'fr) minmax(0,1fr)">' +
        col(s[0], 0, "io g", L("You give", "你提供")) +
        '<div class="wf-hostbox" data-label="' + esc(T(F.hh)) + '"></div><div class="wf-head"><div class="wf-hh">' + esc(T(F.hh)) + '</div><div class="wf-hs">' + esc(T(F.hs)) + '</div></div>' +
        '<div class="wf-cols">' + s.slice(1, last).map(function (cl, k) { return col(cl, k + 1); }).join("") + '</div>' +
        col(s[last], last, "io r", L("You get", "你得到")) +
      '</div></div><div class="explain"></div>';
    root.querySelector(".pick").setAttribute("data-g", "eng");
    explain(); wires();
  }
  // Wires: measured from the laid-out boxes, every box in a column to every box in the next one.
  function wires() {
    var stage = $(".wf-stage", root), svg = $(".wf-wires", root);
    if (!stage || !stage.offsetWidth) return;
    var v = root.clientWidth < 760;
    if (v !== vert) { vert = v; root.classList.toggle("vert", v); }
    var o = stage.getBoundingClientRect(), cols = [];
    root.querySelectorAll(".wf-node").forEach(function (el) {
      var r = el.getBoundingClientRect(), c = +el.dataset.c;
      (cols[c] = cols[c] || []).push({ el: el, c: c, i: +el.dataset.i, l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top });
    });
    var out = '<defs><marker id="wf-ah" class="wf-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker>' +
              '<marker id="wf-ahh" class="wf-ah hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>';
    for (var c = 0; c + 1 < cols.length; c++) {
      cols[c].forEach(function (a) {
        cols[c + 1].forEach(function (b) {
          var d, x1, y1, x2, y2, k;
          if (vert) { x1 = (a.l + a.r) / 2; y1 = a.b; x2 = (b.l + b.r) / 2; y2 = b.t - 1.5; k = (y2 - y1) / 2; d = "M" + x1 + "," + y1 + " C" + x1 + "," + (y1 + k) + " " + x2 + "," + (y2 - k) + " " + x2 + "," + y2; }
          else { x1 = a.r; y1 = (a.t + a.b) / 2; x2 = b.l - 1.5; y2 = (b.t + b.b) / 2; k = (x2 - x1) / 2; d = "M" + x1 + "," + y1 + " C" + (x1 + k) + "," + y1 + " " + (x2 - k) + "," + y2 + " " + x2 + "," + y2; }
          var nodeA = seq(flow())[a.c].n[a.i], nodeB = seq(flow())[b.c].n[b.i];
          var hot = sel && ((sel[0] === a.c && sel[1] === a.i) || (sel[0] === b.c && sel[1] === b.i));
          out += '<path class="wf-wire' + (nodeA.opt || nodeB.opt ? " opt" : "") + (hot ? " hot" : "") + '" d="' + d + '" marker-end="url(#' + (hot ? "wf-ahh" : "wf-ah") + ')"/>';
        });
      });
    }
    // a column whose steps run only sometimes (dashed) also gets solid wires around it, for when it is skipped:
    // over it or under it (left or right of it when stacked), whichever side the two ends lean to
    for (c = 1; c + 1 < cols.length; c++) {
      var sc = seq(flow())[c];
      if (!sc.n.every(function (nd) { return nd.opt; })) continue;
      var bx = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
      cols[c].forEach(function (q) { bx.l = Math.min(bx.l, q.l); bx.r = Math.max(bx.r, q.r); bx.t = Math.min(bx.t, q.t); bx.b = Math.max(bx.b, q.b); });
      cols[c - 1].forEach(function (a) {
        cols[c + 1].forEach(function (b) {
          var d, x1, y1, x2, y2, side;
          if (vert) {
            x1 = (a.l + a.r) / 2; y1 = a.b; x2 = (b.l + b.r) / 2; y2 = b.t - 1.5;
            side = (x1 + x2) / 2 <= (bx.l + bx.r) / 2 ? bx.l - 9 : bx.r + 9;
            d = "M" + x1 + "," + y1 + " C" + x1 + "," + (y1 + 14) + " " + side + "," + (y1 + 4) + " " + side + "," + (bx.t + 6) +
                " L" + side + "," + (bx.b - 6) + " C" + side + "," + (y2 - 4) + " " + x2 + "," + (y2 - 14) + " " + x2 + "," + y2;
          } else {
            x1 = a.r; y1 = (a.t + a.b) / 2; x2 = b.l - 1.5; y2 = (b.t + b.b) / 2;
            side = (y1 + y2) / 2 <= (bx.t + bx.b) / 2 ? Math.min(bx.t, y1, y2) - 12 : Math.max(bx.b, y1, y2) + 12;
            d = "M" + x1 + "," + y1 + " C" + (x1 + 14) + "," + y1 + " " + (x1 + 4) + "," + side + " " + (bx.l + 6) + "," + side +
                " L" + (bx.r - 6) + "," + side + " C" + (x2 - 4) + "," + side + " " + (x2 - 14) + "," + y2 + " " + x2 + "," + y2;
          }
          var hot = sel && ((sel[0] === a.c && sel[1] === a.i) || (sel[0] === b.c && sel[1] === b.i));
          out += '<path class="wf-wire skip' + (hot ? " hot" : "") + '" d="' + d + '" marker-end="url(#' + (hot ? "wf-ahh" : "wf-ah") + ')"/>';
        });
      });
    }
    svg.setAttribute("width", o.width); svg.setAttribute("height", o.height);
    svg.setAttribute("viewBox", "0 0 " + o.width + " " + o.height);
    svg.innerHTML = out;
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".chip");
    if (b) {
      if (b.closest('[data-g="eng"]')) eng = b.dataset.v; else cur[eng] = b.dataset.v;
      sel = null; draw(); return;
    }
    var n = e.target.closest(".wf-node"); if (!n) return;
    var c = +n.dataset.c, i = +n.dataset.i;
    sel = sel && sel[0] === c && sel[1] === i ? null : [c, i];
    root.querySelectorAll(".wf-node").forEach(function (el) {
      var on = !!sel && +el.dataset.c === sel[0] && +el.dataset.i === sel[1];
      el.classList.toggle("on", on); el.setAttribute("aria-pressed", on);
    });
    explain(); wires();
  });
  var ro = new ResizeObserver(function () {
    if (!root.isConnected) { ro.disconnect(); return; }
    // the vertical layout changes the boxes' sizes: lay out first, then measure
    var v = root.clientWidth < 760;
    if (v !== vert) { vert = v; root.classList.toggle("vert", v); }
    window.requestAnimationFrame(wires);
  });
  ro.observe(root);
  draw();
}

// ───────────────────────── 3. pipelines ─────────────────────────
// steps: [tool name (code, stays English), settings (pair or plain), what happens (pair)]
var PIPES = {
  prop: { label: ["Prop → 3D", "道具 → 3D"], steps: [
    ["comfyui · run_workflow", "Qwen Image · “Single game prop, a crowbar, worn blue paint, three-quarter view, plain white background”", ["A clean picture of one object on white, kept on the host as job:<id>/<file>.", "白色背景上单个物体的干净图片，以 job:<id>/<文件> 的形式留在主机上。"]],
    ["comfy_download", ["the job from step 1", "第 1 步的任务"], ["Saves the picture on your computer and gives its path.", "把图片存到你的电脑上，并给出路径。"]],
    ["generate_3d", ["image: the file from step 2 · pipeline_type 512", "image：第 2 步的文件 · pipeline_type 512"], ["A textured .glb in a few minutes. The agent doesn't need to look at the picture; it only passes the path.", "几分钟后得到一个带纹理的 .glb。智能体不需要看图，只要传递文件路径。"]]
  ] },
  clip: { label: ["Picture → Clip", "图片 → 视频"], steps: [
    ["comfyui · run_workflow", ["your scene at 1344 × 768 (16:9)", "你的场景，1344 × 768（16:9）"], ["Find a frame you like first: cheap and fast to iterate.", "先找到一帧满意的画面：成本低，修改起来也快。"]],
    ["comfyui · review_image", ["the handle from step 1", "第 1 步的句柄"], ["A host vision model checks it for artifacts before hours of video.", "在花几个小时做视频之前，先让主机上的视觉模型检查有没有瑕疵。"]],
    ["generate_video", ["keyframe: step 1’s file, saved with comfy_download · “camera slowly pushes in, waves roll across the shore”", "keyframe：用 comfy_download 存下的第 1 步文件 · “camera slowly pushes in, waves roll across the shore”"], ["A 5-second clip that starts from your picture. Try a draft first (15–20 minutes); the full clip takes hours, so the agent asks before starting it.", "一段从你的图片开始的 5 秒视频。先试草稿（15–20 分钟）；完整视频要几个小时，所以智能体会先问你。"]]
  ] },
  polish: { label: ["Draft → Polish", "草稿 → 精修"], steps: [
    ["comfyui · run_workflow", ["Qwen Image turbo · three drafts with different seeds", "Qwen Image turbo · 用三个不同的种子画三张草稿"], ["Seconds each once it's loaded: pick your favourite composition.", "模型加载后每张只要几秒：挑出你最喜欢的构图。"]],
    ["comfyui · run_workflow", ["Qwen Image quality · same prompt, the seed of your favourite", "Qwen Image quality · 同样的提示词，用你最喜欢那张的种子"], ["The same idea, redrawn with more steps for finer detail.", "同一个创意，用更多步数重画，细节更好。"]],
    ["comfyui · postprocess_saved_output", ["upscale the handle from step 2", "放大第 2 步的句柄"], ["A larger version; the original stays.", "一张更大的版本；原图还在。"]]
  ] }
};
function initPipes(root) {
  var cur = "prop";
  root.innerHTML = '<div id="mp-c"></div><ol class="pipe" id="mp-s"></ol>';
  function draw() {
    $("#mp-c", root).innerHTML = chips(Object.keys(PIPES).map(function (k) { return { v: k, label: T(PIPES[k].label) }; }), cur);
    $("#mp-s", root).innerHTML = PIPES[cur].steps.map(function (s) {
      return '<li><b>' + esc(s[0]) + '</b><code>' + esc(S(s[1])) + '</code><span>' + esc(T(s[2])) + '</span></li>';
    }).join("");
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    cur = b.dataset.v; draw();
  });
  draw();
}

var JOBSTEPS = [
  [["Agent Calls a Tool", "智能体调用工具"], ["You ask in plain words, like “draw a lighthouse at dusk”. Your agent picks the tool that fits (pictures go to ComfyUI) and calls it with a size, a model and a seed. Your key is checked here: restricted tools need a key with access.", "你用日常语言提要求，比如“画一座黄昏时的灯塔”。智能体选出合适的工具（图片走 ComfyUI），带上尺寸、模型和种子去调用。密钥在这一步检查：受限工具需要已开通的密钥。"]],
  [["Job Joins the Line", "任务进入队列"], ["The job joins that tool’s line. The line takes turns between people (whoever was served longest ago goes next), so one person with many jobs can't block everyone. Per person: 1 ComfyUI, 8 3D, 2 video and 8 Studio jobs at once.", "任务进入该工具的队列。队列在不同的人之间轮流（最久没轮到的人先走），所以一个人提交再多也挡不住别人。每人同时最多 1 个 ComfyUI、8 个 3D、2 个视频和 8 个 Studio 任务。"]],
  [["Memory Is Set Aside", "预留内存"], ["The router reserves memory for the job (ComfyUI 16–100 GB by workflow, Qwen Image 54, Studio 5–30 GB, 3D 24–37 GB, video 92 GB) and stops idle chat models that are in the way. Media is background work: while chats are going, the job waits, for up to 15 minutes.", "路由器为任务预留内存（ComfyUI 按工作流 16–100 GB，Qwen 图像 54 GB，Studio 5–30 GB，3D 24–37 GB，视频 92 GB），并停掉挡路的闲置聊天模型。媒体任务属于后台任务：有聊天在进行时，任务会等待，最多 15 分钟。"]],
  [["The Mac Generates", "Mac 开始生成"], ["The host draws the picture, renders the clip or builds the model. Typical times: a picture about a minute, 3D three to seven minutes, a draft video 15–20 minutes, a full one hours.", "主机生成图片、渲染视频或构建 3D 模型。一般耗时：图片约一分钟，3D 三到七分钟，草稿视频 15–20 分钟，完整视频几个小时。"]],
  [["File Lands on Your Computer", "文件保存到你的电脑上"], ["Your agent downloads the finished file to your computer (into ~/.mtplx/ unless you ask for another place) and tells you where it is.", "智能体把生成的文件下载到你的电脑上（默认放在 ~/.mtplx/ 里，也可以指定别的位置），并告诉你保存在哪里。"]]
];
function initSteps(root) {
  var cur = 0;
  function draw() {
    root.innerHTML = '<div class="stages" style="margin-top:.8rem">' + JOBSTEPS.map(function (s, k) {
      return '<button type="button" class="stage' + (k === cur ? " on" : k < cur ? " done" : "") + '" data-k="' + k + '" aria-pressed="' + (k === cur) + '">' + (k + 1) + " " + esc(T(s[0])) + '</button>';
    }).join("") + '</div><div class="explain"><h3>' + (cur + 1) + ". " + esc(T(JOBSTEPS[cur][0])) + '</h3><p>' + esc(T(JOBSTEPS[cur][1])) + '</p></div>';
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".stage"); if (!b) return;
    cur = +b.dataset.k; draw();
  });
  draw();
}

var started = false;
var api = {
  start: function () {
    if (started) return; started = true;
    initSteps($("#media-steps"));
    initTools($("#media-tools"));
    initFlows($("#media-flows"));
    initTurns($("#media-turns"));
    initPipes($("#media-pipes"));
  }
};
window.MtplxMedia = api;

// Language switch: swap every container for a fresh empty one (cloneNode(false)
// keeps the id, drops the children AND the listeners bound on them, so nothing
// double-binds), reset the guard, and rebuild now if this tab is on screen.
// If it is hidden, the next showTab() call to start() rebuilds it anyway.
MtplxI18n.onChange(function () {
  ["media-steps", "media-tools", "media-flows", "media-turns", "media-pipes"].forEach(function (id) {
    var old = document.getElementById(id);
    if (old) old.parentNode.replaceChild(old.cloneNode(false), old);
  });
  started = false;
  var p = document.getElementById("panel-media");
  if (p && !p.hidden) api.start();
});
})();
