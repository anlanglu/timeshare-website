/* "Media" tab: how image, video and 3D generation work, with small interactive
   explainers. Like learn.js, everything runs in the browser from numbers copied
   out of the host's code and benchmark (mtplx-host/mtplx-*-service.py and
   benchmark/results/M5Max-128GB). They are teaching approximations, not live
   data: if the host changes, update the tables below.

   Style list and upscaler numbers match the host (mtplx-host README, the live
   /v1/capabilities catalog and benchmark). Things not on the host yet keep
   a "soon" tag via badge("soon"). When the catalog changes, edit STYLES and
   INSTALLED below.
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
  { name: "Qwen4 OpenUncensored 8-bit", gb: 68 }
];
var TOOLS = {
  image: {
    label: ["Image", "图像"], tool: "generate_image", status: "live",
    give: ["A description. Optionally up to 16 pictures to edit or remix, a size (256–4096 px, multiples of 32), a seed to reproduce a result, and a model.",
           "一段描述。可选：最多 16 张要编辑或重新创作的图片、尺寸（256–4096 像素，须为 32 的倍数）、用于复现结果的种子，以及模型。"],
    get: ["A PNG saved on your computer, plus the seed and which model drew it. Every call is a new file; your source picture is never overwritten.",
          "保存在你电脑上的一张 PNG，附带种子和所用的模型。每次调用都会生成新文件，不会覆盖你的原图。"],
    good: ["Pictures, edits, drafts, posters with text, textures, props on plain backgrounds.",
           "生成图片、修改图片、出草稿、带文字的海报、纹理贴图、纯色背景的道具图。"],
    tips: [
      ["Be concrete: subject, style, lighting, composition.", "描述要具体：主体、风格、光线、构图。"],
      ["To change a picture, hand it back as a reference and describe only the change.", "要修改一张图，就把它作为参考图传回去，只描述需要改的地方。"],
      ["Put any words you want drawn in the picture in quotes; the default model is the best at lettering.", "需要在图里出现的文字请加上引号；默认模型最擅长渲染文字。"],
      ["Short prompt? Ask the agent to “improve my prompt first”: it rewrites it with the model you are already chatting with, shows you the rewrite, and falls back to your words if that fails.",
       "提示词太简短？让智能体“先帮我改进一下提示词”：它会用你正在聊天的模型改写，把改写结果给你看；改写失败就用你的原话。"]
    ],
    variants: [
      { v: "h3", label: ["H3 (default)", "H3（默认）"], lease: 52, sec: 33, note: ["MiniMax H3-Image. Best quality and best at text in the picture. About 18 s at 512 px, 33 s at 1024 px once it is running.", "MiniMax H3-Image。质量最好，图中的文字也最清晰。开始运行后，512 像素约 18 秒，1024 像素约 33 秒。"] },
      { v: "qwen", label: ["Qwen (fast)", "Qwen（快速）"], lease: 11, sec: 16, note: ["Qwen Image 2.1 turbo. About 15–18 s, much lighter on memory, great for drafts and variations; compositions stay similar from seed to seed.", "Qwen Image 2.1 turbo。约 15–18 秒，内存占用小得多，适合出草稿和多个版本；换种子时构图变化不大。"] }
    ]
  },
  upscale: {
    label: ["Upscale", "放大"], tool: "upscale_image", status: "live",
    give: ["A picture file and a scale, 2× or 4×.", "一张图片和放大倍数：2× 或 4×。"],
    get: ["A new, larger PNG next to the original, which is left untouched. Pixels are added by an AI upscaler (Real-ESRGAN), not just stretched.", "在原图旁边生成一张更大的新 PNG，原图保持不变。新增的像素由 AI 放大模型（Real-ESRGAN）生成，而不是简单拉伸。"],
    good: ["Taking a good 1024 px result to print or poster size, or sharpening a draft you like.", "把一张满意的 1024 像素图片放大到可打印或做海报的尺寸，或者让喜欢的草稿更清晰。"],
    tips: [
      ["Generate small and cheap first; upscale only the one you keep.", "先用小尺寸低成本地生成，只放大最终选定的那张。"],
      ["4× of a 1024 px picture is 4096 px; the result is capped at 64 megapixels.", "1024 像素的图片放大 4× 是 4096 像素；结果最大 6400 万像素。"],
      ["It sharpens detail; it won't fix a wrong composition.", "它能让细节更清晰，但改变不了构图上的问题。"]
    ],
    variants: [
      { v: "2", label: "2×", lease: 4, sec: 7, note: ["About 7 seconds for 1024 px to 2048 px once running; light on memory (4 GB set aside).", "开始运行后，从 1024 放大到 2048 像素约 7 秒；内存占用很小（预留 4 GB）。"] },
      { v: "4", label: "4×", lease: 6, sec: 11, note: ["About 11 seconds for 1024 px to 4096 px; even a very large result takes under half a minute (6 GB set aside).", "从 1024 放大到 4096 像素约 11 秒；即使输出很大，也不到半分钟（预留 6 GB）。"] }
    ]
  },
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
      { v: "clip", label: ["Full 5-Second Clip", "完整 5 秒视频"], lease: 92, sec: 7200, note: ["MiniMax H3-Video. About 1.5–2.5 hours once running, plus any wait. It keeps 92 GB the whole time, so chat models are stopped while it runs.", "MiniMax H3-Video。开始运行后约 1.5–2.5 小时，另加排队时间。全程占用 92 GB，所以运行期间聊天模型会被停掉。"] }
    ]
  },
  comfy: {
    label: ["ComfyUI", "ComfyUI"], tool: "comfyui · run_workflow", status: "live",
    give: ["A workflow name (or a preset) and its settings: prompt, size, steps, seed. Upload any pictures it should use with comfy_upload first; pass an earlier result by its handle.", "工作流名称（或预设）及其设置：提示词、尺寸、步数、种子。要用到的图片先用 comfy_upload 上传；之前的结果直接传它的句柄。"],
    get: ["A job id, then handles like job:<id>/<file> for the results. comfy_download saves them on your computer (default ~/.mtplx/comfy-out/). Results are locked to your key on the host.", "先返回任务 ID，再返回 job:<id>/<文件> 形式的结果句柄。comfy_download 会把结果保存到你的电脑上（默认在 ~/.mtplx/comfy-out/）。结果在主机上用你的密钥加密。"],
    good: ["Workflows the built-in tools don't have: a kit of image, edit, inspiration, masking, upscale, audio and video workflows.", "内置工具没有的工作流：一整套图像、编辑、灵感、蒙版、放大、音频和视频工作流。"],
    tips: [
      ["Download a result as soon as it is done: the host deletes it 1 hour after your first download, 48 hours at the latest.", "结果一出来就及时下载：主机会在你首次下载 1 小时后删除，最长保留 48 小时。"],
      ["Long workflows: start without waiting and check back with get_job_status instead of one long call.", "耗时长的工作流：发起后不用一直等，可以用 get_job_status 回头查看进度，不必在一次调用里等到结束。"],
      ["Your key needs restricted access.", "你的密钥需要有受限权限。"]
    ],
    variants: [
      { v: "image", label: ["Image Workflows", "图像工作流"], lease: 32, sec: 120, note: ["Sets aside 32 GB and keeps it between jobs, but gives it back within seconds when a chat starts or anything else is waiting. Measured here: Qwen turbo about 30 s, Qwen quality 1.5–2 min, Krea 2–3 min, Fibo about 6 min.", "预留 32 GB，任务之间会保留，但只要有聊天开始或有其他任务在等，几秒内就会释放。本机实测：Qwen turbo 约 30 秒，Qwen 高质量档 1.5–2 分钟，Krea 2–3 分钟，Fibo 约 6 分钟。"] },
      { v: "video", label: ["Video Workflows", "视频工作流"], lease: 64, sec: 1800, note: ["Sets aside 64 GB. Not timed on this host yet; the wait below assumes about half an hour.", "预留 64 GB。还没在本机实测过耗时；下面的等待时间按半小时左右估算。"] }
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
      { v: "speak", label: ["Speak", "朗读"], lease: 20, sec: 10, note: ["Qwen3-TTS: a described voice, a copied voice or a plain one, faster than real time.", "Qwen3-TTS：描述出来的声音、复刻的声音或普通声音，比实时还快。"] },
      { v: "sound", label: ["Sound", "音效"], lease: 12, sec: 2, note: ["Stable Audio 3: an effect, short instrumental music or a soundscape in a second or two.", "Stable Audio 3：一两秒生成音效、短器乐或环境声。"] },
      { v: "music", label: ["Song", "歌曲"], lease: 30, sec: 30, note: ["ACE-Step 1.5: a 30-second song with your lyrics in about half a minute.", "ACE-Step 1.5：约半分钟生成一首 30 秒、用你歌词的歌。"] },
      { v: "read", label: ["Read Text", "识别文字"], lease: 5, sec: 3, note: ["Apple Vision (instant) or PaddleOCR-VL (tables and formulas, a few seconds a page).", "Apple Vision（即时）或 PaddleOCR-VL（表格和公式，每页几秒）。"] },
      { v: "look", label: ["Look at Video", "看视频"], lease: 7, sec: 35, note: ["8 frames and the transcript, read by the default chat model (already loaded, so nothing new loads).", "取 8 帧画面加转写稿，由默认聊天模型阅读（它已在内存中，不用加载新模型）。"] },
      { v: "smooth", label: ["Smooth Video", "补帧"], lease: 12, sec: 20, note: ["RIFE doubles the frame rate: about 20 seconds for 12 seconds of 720p.", "RIFE 把帧率翻倍：12 秒的 720p 视频约 20 秒。"] }
    ]
  },
  review: {
    label: ["Review", "看图"], tool: "review_image", status: "live",
    give: ["A picture: a file path, or a ComfyUI handle as-is. Optionally a reference picture (to score likeness) or your own question.", "一张图片：文件路径，或直接传 ComfyUI 句柄。可选：一张参考图（用来评估相似度），或者你自己的问题。"],
    get: ["A written review from one of the host’s vision models, ending with VERDICT: ok or problem (with a reference: ARTIFACTS and LIKENESS 0–10).", "主机上的视觉模型给出一段文字评价，最后给出结论 VERDICT: ok 或 problem（提供参考图时，还会给出 ARTIFACTS 和 0–10 分的 LIKENESS）。"],
    good: ["Checking a keyframe before an hours-long video, comparing a likeness, or letting a chat model that can't see judge a picture.", "在开始耗时几小时的视频之前检查关键帧、比较相似度，或者让不能看图的聊天模型也能判断一张图片。"],
    tips: [
      ["If your chat model can see pictures (every Qwen4 model can), it can just look for itself.", "如果你的聊天模型本身就能看图（所有 Qwen4 模型都可以），让它直接看就行。"],
      ["The same question about the same picture within 10 minutes returns the first answer.", "10 分钟内对同一张图提出同样的问题，会直接返回第一次的答案。"],
      ["Not a job: it doesn't wait in the image line.", "它不算任务：不用在图像队列里排队。"]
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
      ["No picture yet? Have the agent draw one first and pass its file path along.", "还没有图片？先让智能体画一张，再把文件路径传过去。"],
      ["512 is fastest; 1024 gives denser geometry.", "512 最快；1024 生成的几何细节更多。"]
    ],
    variants: [
      { v: "512", label: "512", lease: 24, sec: 170, note: ["About 3 minutes once running (1–6 measured here). Fastest, lightest geometry.", "开始运行后约 3 分钟（本机实测 1–6 分钟）。速度最快，几何细节最少。"] },
      { v: "1024", label: "1024", lease: 34, sec: 400, note: ["About 7 minutes, sometimes much longer for a detailed object. Denser geometry.", "约 7 分钟，细节多的物体有时要久得多。几何细节更多。"] },
      { v: "1024_cascade", label: "1024 cascade", lease: 37, sec: 340, note: ["About 6 minutes. Densest geometry.", "约 6 分钟。几何细节最多。"] }
    ]
  }
};

function initTools(root) {
  var tool = "image", vi = {};
  Object.keys(TOOLS).forEach(function (k) { vi[k] = TOOLS[k].variants[0].v; });
  var ahead = 0;
  root.innerHTML =
    '<div class="plabel" style="margin-bottom:.35rem">' + esc(L("Tool", "工具")) + '</div><div id="mt-tools"></div>' +
    '<div id="mt-body"></div>';
  function draw() {
    var t = TOOLS[tool];
    var toolRow = '<div class="pick">' + Object.keys(TOOLS).map(function (k) {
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

// ───────────────────────── 2. which tool and model would my agent pick? ─────────────────────────
// Styles (LoRAs). "when" is the one-line "use when" the agent reads from the host.
// Style NAMES are catalog names and stay English; their descriptions translate.
var STYLES = [
  { g: "art", name: "Anime", when: ["a Japanese anime or illustration look for a new picture", "为新图片加上日式动漫或插画风格"], words: /\b(anime|manga|cel[- ]shaded|waifu)\b/i },
  { g: "art", name: "Clay Sculpture", when: ["a claymation, sculpted-clay look", "黏土定格动画般的手捏黏土质感"], words: /\b(clay|claymation|plasticine|sculpted)\b/i },
  { g: "art", name: "Voxel", when: ["blocky isometric voxel art", "方块风格的等距视角体素画"], words: /\b(voxel|minecraft|blocky|lego[- ]style)\b/i },
  { g: "art", name: "Outrun", when: ["80s neon synthwave", "80 年代霓虹合成波风格"], words: /\b(outrun|synthwave|retrowave|vaporwave|80s neon|neon grid)\b/i },
  { g: "photo", name: "Dot Film", when: ["a direct-flash 35 mm point-and-shoot film look, hard flash and coarse grain", "35 mm 傻瓜胶片机直闪的效果：生硬的闪光和粗颗粒"], words: /\b(35 ?mm|film (photo|grain|look|still)|disposable camera|point[- ]and[- ]shoot|direct flash|analog|analogue|kodak|polaroid)\b/i },
  { g: "photo", name: "Natural Exposure", when: ["rebalancing an over- or under-exposed photo toward natural light (an edit)", "把过曝或欠曝的照片调整到自然光效果（编辑类）"], words: /\b(natural (light|lighting|exposure)|fix (the )?exposure|too (dark|bright)|over-?exposed|under-?exposed)\b/i },
  { g: "cam", name: "Multiple Angles", when: ["re-shooting a picture’s subject from a named camera position (an edit)", "从指定的机位重新拍摄图中的主体（编辑类）"], words: /\b(multiple angles|turnaround|character sheet|from (another|different|several) angles?|front,? side|quarter view)\b/i },
  { g: "cam", name: "AnyAngle", when: ["moving a picture to a new camera angle from a rough second reference (niche, an edit)", "参照一张粗略的辅助参考图，把画面转到新的机位（用途较窄，编辑类）"], words: /\b(from (above|below|behind|the side)|new angle|different angle|rotate the (camera|view))\b/i },
  { g: "edit", name: "Edit Consistency", when: ["edits that keep the picture lined up with the original", "保持画面与原图对齐的编辑"], words: /\b(keep (the )?(same|everything|it)|same (person|face|character|subject)|consisten(t|cy))\b/i },
  { g: "edit", name: "Outpaint", when: ["extending a picture past its edges", "向外扩展画面，超出原来的边界"], words: /\b(outpaint|extend (the )?(picture|image|background|canvas)|zoom out|widen)\b/i },
  { g: "edit", name: "Object Remover", when: ["taking a highlighted object out of a picture", "把选中的物体从图片里去掉"], words: /\b(remove (the|this|that|an?)|erase|get rid of|take out)\b/i }
];
var GROUPS = [
  { v: "art", label: ["Art Styles", "美术风格"] }, { v: "photo", label: ["Photo Looks", "照片质感"] }, { v: "cam", label: ["Camera Angles", "相机角度"] }, { v: "edit", label: ["Edit Helpers", "编辑辅助"] }
];
var INSTALLED = {}; // every style in the list is on the host (11, validated and test-rendered)
STYLES.forEach(function (x) { INSTALLED[x.name] = true; });
var STYLE_ID = { "Anime": "anime", "Clay Sculpture": "clay-sculpture", "Voxel": "voxel", "Outrun": "outrun", "Dot Film": "dot-film",
  "Natural Exposure": "natural-exposure", "Multiple Angles": "multiple-angles", "AnyAngle": "anyangle", "Edit Consistency": "consistency",
  "Outpaint": "outpaint-v2", "Object Remover": "object-remover" }; // names the agent passes as style

// Example prompts stay English in both languages: they are typed into the demo
// input and matched by decide()'s English word patterns.
var EXAMPLES = [
  "a quick draft of a cozy cabin in the woods at dusk",
  "a poster that says \"GRAND OPENING\" in bold red letters",
  "make the sky in this photo a stormy sunset",
  "anime portrait of a girl with silver hair",
  "a candid phone snapshot of two friends at a street market",
  "turn this picture of my chair into a 3D model",
  "animate this picture: waves rolling in, camera slowly pulling back, vertical",
  "make it 4x bigger and sharper",
  "a close-up of hands holding a coffee cup"
];

function decide(text) {
  var t = text.trim(), why = [], out = { fields: [], why: why, note: "" };
  if (!t) return null;
  var has = function (re) { return re.test(t); };
  var picture = has(/\b(this|my|the attached|attached|that) (photo|picture|image|pic|drawing|sketch|chair|object|logo|screenshot)\b|\bin this (photo|picture|image)\b/i);
  // 3D
  if (has(/\b(3d|glb|mesh|3-d|three[- ]d|printable model|game asset model)\b/i)) {
    out.tool = "generate_3d";
    out.fields.push(["image", picture ? L("the picture you gave it", "你提供的图片") : L("a picture it draws first with generate_image (one object, plain background)", "先用 generate_image 画一张（单个物体、纯色背景）")]);
    out.fields.push(["pipeline_type", has(/\b(detailed|high[- ]res|dense|print)\b/i) ? "1024" : L("512 (fastest)", "512（最快）")]);
    why.push(L("You asked for a 3D model, and the 3D tool turns a picture of one object into a .glb file.", "你要的是 3D 模型，而 3D 工具能把单个物体的图片转成 .glb 文件。"));
    if (!picture) why.push(L("There is no picture yet, so the agent draws one first, then passes its file path to the 3D tool.", "现在还没有图片，所以智能体会先画一张，再把文件路径传给 3D 工具。"));
    out.note = L("Takes about 1–3 minutes once running.", "开始运行后约 1–3 分钟。");
    return out;
  }
  // video
  if (has(/\b(video|clip|animate|animation|footage|moving|in motion)\b/i)) {
    out.tool = "generate_video";
    out.fields.push(["canvas", has(/\b(vertical|9:16|9x16|tiktok|reel|story|portrait (orientation|format|mode))\b/i) ? "9x16" : has(/\b(square|1:1|1x1)\b/i) ? "1x1" : "16x9"]);
    if (picture || has(/\banimate\b/i)) out.fields.push(["keyframe", picture || has(/\banimate this\b/i) ? L("the picture you gave it (first frame)", "你提供的图片（作为首帧）") : L("optional", "可选")]);
    why.push(L("You asked for motion, which only the video tool makes: a 5-second clip with sound.", "你要的是动态画面，只有视频工具能做到：一段 5 秒、带声音的视频。"));
    why.push(L("Each clip takes about 2–2.5 hours, so a good agent asks you to confirm before starting one.", "每段视频大约要 2–2.5 小时，所以靠谱的智能体会先请你确认再开始。"));
    out.note = L("Runs for hours and keeps going if you close your session.", "要运行好几个小时，即使关掉会话也会继续。");
    return out;
  }
  // upscale
  if (has(/\b(upscale|up-scale|enlarge|higher[- ]res(olution)?|hi[- ]?res|\d ?x (bigger|larger|resolution)|[24]k|sharper|more pixels)\b/i)) {
    out.tool = "upscale_image";
    out.fields.push(["scale", has(/\b(4 ?x|4k|four)\b/i) ? "4" : "2"]);
    out.fields.push(["image", picture ? L("the picture you gave it", "你提供的图片") : L("the file from the last generate_image result", "上一次 generate_image 生成的文件")]);
    why.push(L("You asked for a larger or sharper copy, which is what the upscaler is for; the original stays as it is.", "你要的是更大或更清晰的版本，这正是放大工具的作用；原图保持不变。"));
    out.note = L("A new file is written; nothing is overwritten.", "会写入新文件，不会覆盖任何文件。");
    return out;
  }
  // image: style first, then model
  var styles = STYLES.filter(function (s) { return s.words.test(t); });
  var edit = picture || has(/\b(edit|change|replace|swap|remove|erase|recolou?r|make (it|the|him|her|them)|add (a|an|some)|fix the)\b/i);
  var textInImg = has(/\b(text|sign|poster|logo|title|caption|lettering|label|banner|says|reads|words?)\b|"[^"]{2,}"|“[^”]{2,}”/i);
  var fast = has(/\b(quick|fast|draft|sketch|rough|variations?|several|a few|ideas|thumbnails?|iterate|brainstorm|many)\b/i);
  var hands = has(/\b(hands?|fingers?|feet|foot|toes?)\b/i);
  out.tool = "generate_image";
  var model = "h3", style = null;
  if (styles.length) {
    style = styles[0];
    model = "qwen";
    why.push(L("“", "“") + style.name + L("” is a style add-on (LoRA) for Qwen, so a style means the Qwen model. If you say “use H3”, the style is dropped and the result tells you.", "”是 Qwen 的风格插件（LoRA），所以只要用风格，就意味着用 Qwen 模型。如果你说“用 H3”，风格就会被去掉，结果里会注明。"));
    if (styles.length > 1) why.push(L("Several styles matched; the agent picks the closest (here “", "匹配到了好几种风格；智能体会选最接近的一种（这里是“") + style.name + L("”) and can mention the others.", "”），也可能顺便提到其他几种。"));
    if (textInImg) why.push(L("There is text to draw, which H3 does best. Redo it with H3 if the lettering looks off.", "图里有需要画出的文字，这是 H3 最擅长的。如果文字看起来不对，换 H3 重新生成。"));
  } else if (textInImg && !fast) {
    model = "h3"; why.push(L("The picture contains text, and H3 is the best at drawing text correctly.", "图片里包含文字，而 H3 最擅长把文字画对。"));
  } else if (fast) {
    model = "qwen"; why.push(L("You want something quick or many options, which is what Qwen is for: about 15 seconds, and light on memory.", "你想快点出图，或者想多要几个版本，这正是 Qwen 的强项：约 15 秒，内存占用也小。"));
  } else if (hands) {
    model = "h3"; why.push(L("Hands and feet are hard for every model. H3 may be the best at them (still being tested), so it stays the default; Qwen with a negative prompt is the fallback.", "手和脚对所有模型来说都很难。H3 可能是最擅长的（还在测试中），所以仍作为默认；Qwen 加上负面提示词是备选方案。"));
  } else {
    why.push(L("Nothing says “quick”, “style”, or “text”, so the default stays: H3, the best quality.", "描述里没有提到“快”“风格”或“文字”，所以沿用默认：H3，质量最好。"));
  }
  out.fields.push(["model", model]);
  if (style) out.fields.push(["style", STYLE_ID[style.name]]);
  if (edit) {
    out.fields.push(["references", picture ? L("the picture you gave it", "你提供的图片") : L("the file from the last result", "上一次生成的文件")]);
    why.push(L("You are changing an existing picture, so it is handed back as a reference and the prompt describes only the change.", "你要修改一张已有的图片，所以把它作为参考图传回去，提示词只描述需要改动的地方。"));
    if (model === "qwen") out.fields.push(["reference_mode", "edit"]);
  }
  var w = 1024, h = 1024;
  if (has(/\b(wide|landscape|banner|widescreen|16:9|panorama|header)\b/i)) { w = 1536; h = 1024; }
  else if (has(/\b(portrait (orientation|format|mode)|vertical|9:16|phone wallpaper|tall|story)\b/i)) { w = 1024; h = 1536; }
  out.fields.push(["size", w + " × " + h]);
  out.note = model === "qwen" ? L("About 15–20 s once running.", "开始运行后约 15–20 秒。") : L("About 20–35 s once running at this size.", "这个尺寸下，开始运行后约 20–35 秒。");
  return out;
}

function initRouter(root) {
  root.innerHTML =
    '<label class="plabel" for="mr-in" style="display:block;margin-bottom:.35rem">' + esc(L("What You Tell Your Agent", "你想对智能体说的话")) + '</label>' +
    '<textarea id="mr-in" class="ta" rows="2" placeholder="' + esc(L("e.g. a quick draft of a cozy cabin at dusk", "比如：快速画一张黄昏时温馨小木屋的草稿")) + '" maxlength="300"></textarea>' +
    '<div class="plabel" style="margin:.6rem 0 .35rem">' + esc(L("Or try one", "或者试试这些例子")) + '</div><div class="pick" id="mr-ex"></div>' +
    '<div id="mr-out"></div>' +
    '<div class="foot">' + esc(L("This is an illustration: your agent makes the real choice from the tool descriptions (below), while this demo uses simple word matching. You can always say it outright: “use Qwen”, “use the anime style”, “redo that with H3”.", "这只是演示：真正的选择由智能体根据工具说明（见下方）做出，这里只用了简单的关键词匹配。你随时可以直接说：“用 Qwen”、“用动漫风格”、“用 H3 重画一遍”。")) + '</div>';
  $("#mr-ex", root).innerHTML = EXAMPLES.map(function (x, i) {
    return '<button type="button" class="chip ex" data-i="' + i + '">' + esc(x.length > 38 ? x.slice(0, 36) + "…" : x) + '</button>';
  }).join("");
  var input = $("#mr-in", root);
  function draw() {
    var d = decide(input.value), out = $("#mr-out", root);
    if (!d) { out.innerHTML = '<div class="tc idle">' + esc(L("Type something, or tap an example, to see which tool and settings an agent would likely choose.", "输入一句话，或者点一个例子，看看智能体可能会选什么工具和设置。")) + '</div>'; return; }
    out.innerHTML =
      '<div class="tc"><div class="tc-h"><span class="muted small">' + esc(L("agent calls", "智能体调用")) + '</span> <b>' + esc(d.tool) + '</b></div>' +
      '<dl>' + d.fields.map(function (f) { return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join("") + '</dl>' +
      (d.note ? '<div class="small muted">' + esc(d.note) + '</div>' : "") + '</div>' +
      '<ul class="why">' + d.why.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + '</ul>';
  }
  input.addEventListener("input", draw);
  $("#mr-ex", root).addEventListener("click", function (e) {
    var b = e.target.closest(".ex"); if (!b) return;
    input.value = EXAMPLES[+b.dataset.i]; draw();
  });
  input.value = EXAMPLES[0]; draw();
}

// ───────────────────────── 3. styles (LoRAs) ─────────────────────────
function initStyles(root) {
  var g = "art", scale = 0.8;
  root.innerHTML =
    '<div class="plabel" style="margin-bottom:.35rem">' + esc(L("Family", "类别")) + '</div><div id="ms-g"></div><div id="ms-list" class="cast"></div>' +
    '<div class="lora-demo"><div class="label">' + esc(L("What a Style Add-On Does", "风格插件的作用")) + '</div>' +
    '<p>' + (isZh()
      ? '模型本质上是一大组数字。风格插件（<b>LoRA</b>）是额外的一小组数字，会对其中一部分做轻微调整，有点像给相机加一枚滤镜。加载它的成本很低，每张图都可以换不同的风格，<b>强度</b>则决定调整的幅度。'
      : 'The model is a huge set of numbers. A style add-on (a <b>LoRA</b>) is a small extra layer that nudges some of them, a bit like a lens on a camera. It is cheap to add, you can swap it per picture, and a <b>strength</b> sets how hard it pushes.') + '</p>' +
    '<label class="slider">' + esc(L("Style strength: ", "风格强度：")) + '<b id="ms-v"></b></label><input type="range" id="ms-r" min="0" max="12" step="1" value="8" aria-label="' + esc(L("style strength", "风格强度")) + '">' +
    '<div class="lbar"><div class="lb-base"><span>' + esc(L("Qwen (the model)", "Qwen（模型本身）")) + '</span></div><div class="lb-add" id="ms-bar"><span>' + esc(L("style", "风格")) + '</span></div></div>' +
    '<p id="ms-t" class="small muted"></p></div>';
  function band(s) {
    if (s === 0) return L("Off: this is plain Qwen, no style.", "关闭：就是原本的 Qwen，没有任何风格。");
    if (s < 0.4) return L("Subtle: a hint of the style; the picture mostly looks like plain Qwen.", "轻微：只带一点风格，画面基本还是原本 Qwen 的样子。");
    if (s < 0.7) return L("Moderate: clearly in the style but still follows your description closely.", "适中：风格很明显，但仍然紧扣你的描述。");
    if (s <= 1.0) return L("As trained: the style as its author intended. This is the usual setting.", "标准：风格作者设定的效果。这是常用的设置。");
    return L("Exaggerated: past what the style was trained for; expect strange shapes and artifacts.", "过强：超出了风格训练时的范围，可能会出现怪异的形状和瑕疵。");
  }
  function drawScale() {
    $("#ms-v", root).textContent = scale.toFixed(1);
    $("#ms-bar", root).style.width = Math.min(100, scale / 1.2 * 100) + "%";
    $("#ms-bar", root).classList.toggle("hot", scale > 1.0);
    $("#ms-t", root).textContent = band(scale);
  }
  function drawList() {
    $("#ms-g", root).innerHTML = chips(GROUPS.map(function (x) { return { v: x.v, label: T(x.label) }; }), g);
    $("#ms-list", root).innerHTML = STYLES.filter(function (s) { return s.g === g; }).map(function (s) {
      var live = INSTALLED[s.name];
      return '<div class="cast-i"><b>' + esc(s.name) + '</b> ' + badge(live ? "live" : "soon") +
        '<p>' + (isZh() ? '适用于：' + esc(T(s.when)) + '。' : 'For ' + esc(T(s.when)) + '.') + '</p>' +
        '<p class="muted small">' + (isZh() ? '比如说“' : 'Say “') + esc(sample(s)) + '” · <code>style: ' + esc(STYLE_ID[s.name]) + '</code></p></div>';
    }).join("");
  }
  // Sample wording stays English: it quotes the trigger words decide() matches.
  function sample(s) {
    var m = { "Anime": "anime portrait of…", "Clay Sculpture": "claymation figure of…", "Voxel": "a voxel art castle…", "Outrun": "synthwave sunset, 80s neon…",
      "Dot Film": "a 35mm direct-flash photo of…", "Natural Exposure": "fix the exposure on this photo…", "Multiple Angles": "show this chair from the front-right…",
      "AnyAngle": "the same room from above…", "Edit Consistency": "change the shirt, keep the same person…", "Outpaint": "extend the picture to the left…", "Object Remover": "remove the lamp from this photo…" };
    return m[s.name] || s.name;
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b || !b.dataset.v) return;
    g = b.dataset.v; drawList();
  });
  $("#ms-r", root).addEventListener("input", function () { scale = +this.value / 10; drawScale(); });
  drawList(); drawScale();
}

// ───────────────────────── 4. the edit loop ─────────────────────────
// "a" is a code-like line: kept as a plain string except where it is prose.
var LOOP = [
  { t: ["Generate", "生成"], p: ["Your agent calls generate_image with your description. The host picks a seed (here 4812) and reports it.", "智能体用你的描述调用 generate_image。主机选定一个种子（这里是 4812）并告诉你。"], files: [["v1.png", ["seed 4812, H3", "种子 4812，H3"]]],
    a: "generate_image(prompt: “a red fox in a snowy forest, soft morning light”)" },
  { t: ["Look", "查看"], p: ["If your model can see pictures, the agent opens v1.png and checks it. If it can't, you look and tell it what to change.", "如果你的模型能看图，智能体会打开 v1.png 检查。如果不能，就由你来看，再告诉它要改什么。"], files: [["v1.png", ["seed 4812, H3", "种子 4812，H3"]]],
    a: ["(opens v1.png, sees the fox, but the light is too harsh)", "（打开 v1.png，狐狸画出来了，但光线太硬）"] },
  { t: ["Edit", "编辑"], p: ["The agent hands v1.png back as a reference and describes only the change. A new file is written; v1.png stays exactly as it was.", "智能体把 v1.png 作为参考图传回去，只描述需要改的地方。结果写入新文件，v1.png 保持原样。"], files: [["v1.png", ["seed 4812, H3", "种子 4812，H3"]], ["v2.png", ["edit of v1, H3", "基于 v1 修改，H3"]]],
    a: "generate_image(prompt: “soften the light, add fog”, references: [v1.png])" },
  { t: ["Try Variations", "多试几个版本"], p: ["Want options? Same words, different seeds, ideally on the fast model. Or keep a seed and change one setting to compare fairly.", "想多几个选择？用同样的描述、不同的种子，最好用快速模型。也可以固定种子、只改一个设置，做公平对比。"], files: [["v1.png", ["seed 4812, H3", "种子 4812，H3"]], ["v2.png", ["edit of v1, H3", "基于 v1 修改，H3"]], ["v3.png", ["seed 77, Qwen", "种子 77，Qwen"]], ["v4.png", ["seed 903, Qwen", "种子 903，Qwen"]]],
    a: "generate_image(model: “qwen”, seed: 77) · generate_image(model: “qwen”, seed: 903)" },
  { t: ["Upscale", "放大"], p: ["Happy with v2? Upscale just that one. A new, larger file is saved; the original is untouched.", "对 v2 满意了？只放大这一张。会保存为一张更大的新文件，原图不变。"], files: [["v1.png", ["seed 4812, H3", "种子 4812，H3"]], ["v2.png", ["edit of v1, H3", "基于 v1 修改，H3"]], ["v3.png", ["seed 77, Qwen", "种子 77，Qwen"]], ["v4.png", ["seed 903, Qwen", "种子 903，Qwen"]], ["v2-4x.png", ["4× of v2", "v2 放大 4×"]]],
    a: "upscale_image(image: v2.png, scale: 4)" }
];
function initLoop(root) {
  var i = 0;
  root.innerHTML = '<div class="stages" id="ml-st"></div><div id="ml-body" class="loop-b"></div>' +
    '<div class="pick" style="margin-top:.7rem"><button type="button" class="chip" id="ml-prev">' + esc(L("Back", "上一步")) + '</button><button type="button" class="chip on" id="ml-next">' + esc(L("Next Step", "下一步")) + '</button></div>';
  function draw() {
    $("#ml-st", root).innerHTML = LOOP.map(function (s, k) {
      return '<span class="stage' + (k === i ? " on" : k < i ? " done" : "") + '">' + (k + 1) + " " + esc(T(s.t)) + '</span>';
    }).join("");
    var s = LOOP[i];
    $("#ml-body", root).innerHTML =
      '<p><b>' + esc(T(s.t)) + '</b> ' + (s.soon ? badge("soon") : "") + ' ' + esc(T(s.p)) + '</p>' +
      '<div class="tc"><div class="tc-h"><span class="muted small">' + esc(L("the agent does", "智能体执行")) + '</span></div><code>' + esc(S(s.a)) + '</code></div>' +
      '<div class="files">' + s.files.map(function (f, k) {
        var fresh = k === s.files.length - 1;
        return '<span class="file' + (fresh ? " new" : "") + '"><b>' + esc(f[0]) + '</b><small>' + esc(T(f[1])) + '</small></span>';
      }).join("") + '</div>';
    $("#ml-prev", root).disabled = i === 0;
    $("#ml-next", root).textContent = i === LOOP.length - 1 ? L("Start Over", "重新开始") : L("Next Step", "下一步");
  }
  $("#ml-prev", root).addEventListener("click", function () { if (i > 0) { i--; draw(); } });
  $("#ml-next", root).addEventListener("click", function () { i = i === LOOP.length - 1 ? 0 : i + 1; draw(); });
  draw();
}

// ───────────────────────── 5. taking turns ─────────────────────────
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

// ───────────────────────── 6. pipelines ─────────────────────────
// steps: [tool name (code, stays English), settings (pair or plain), what happens (pair)]
var PIPES = {
  prop: { label: ["Prop → 3D", "道具 → 3D"], steps: [
    ["generate_image", "“Single game prop, a crowbar, worn blue paint, three-quarter view, plain white background”", ["A clean picture of one object on white.", "白色背景上单个物体的干净图片。"]],
    ["generate_3d", ["image: the file from step 1 · pipeline_type 512", "image：第 1 步的文件 · pipeline_type 512"], ["A textured .glb in a few minutes. The agent doesn't need to look at the picture; it only passes the path.", "几分钟后得到一个带纹理的 .glb。智能体不需要看图，只要传递文件路径。"]]
  ] },
  clip: { label: ["Picture → Clip", "图片 → 视频"], steps: [
    ["generate_image", ["your scene, 16:9", "你的场景，16:9"], ["Find a frame you like first: cheap and fast to iterate.", "先找到一帧满意的画面：成本低，修改起来也快。"]],
    ["generate_video", ["keyframe: the file from step 1 · “camera slowly pushes in, waves roll across the shore”", "keyframe：第 1 步的文件 · “camera slowly pushes in, waves roll across the shore”"], ["A 5-second clip that starts from your picture. Try a draft first (15–20 minutes); the full clip takes hours, so the agent asks before starting one.", "一段从你的图片开始的 5 秒视频。先做草稿（15–20 分钟）；完整视频要好几个小时，所以智能体会先问你再开始。"]]
  ] },
  polish: { label: ["Draft → Polish", "草稿 → 精修"], steps: [
    ["generate_image", ["model: qwen · three drafts with different seeds", "model: qwen · 用三个不同的种子画三张草稿"], ["About 15 s each: pick your favourite composition.", "每张约 15 秒：挑出你最喜欢的构图。"]],
    ["generate_image", ["model: h3 · same prompt, the seed of your favourite", "model: h3 · 同样的提示词，用你最喜欢那张的种子"], ["The same idea, redrawn with the best quality.", "同一个创意，用最高质量重新画一遍。"]],
    ["upscale_image", "scale: 4", ["A large print-ready version; the originals stay.", "一张适合打印的大图；原来的图都还在。"]]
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
  [["Agent Calls a Tool", "智能体调用工具"], ["You ask in plain words, like “draw a lighthouse at dusk”. Your agent picks the tool that fits and calls it with a size, a model and a seed. Your key is checked here: restricted tools need a key with access.", "你用日常语言提要求，比如“画一座黄昏时的灯塔”。智能体选出合适的工具，带上尺寸、模型和种子去调用。密钥在这一步检查：受限工具需要已开通的密钥。"]],
  [["Job Joins the Line", "任务进入队列"], ["The job joins that tool’s line. The line takes turns between people (whoever was served longest ago goes next), so one person with many jobs can't block everyone. Per person: 8 image, 8 3D, 2 video, 1 ComfyUI and 8 Studio jobs at once.", "任务进入该工具的队列。队列在不同的人之间轮流（最久没轮到的人先走），所以一个人提交再多也挡不住别人。每人同时最多 8 个图像、8 个 3D、2 个视频、1 个 ComfyUI 和 8 个 Studio 任务。"]],
  [["Memory Is Set Aside", "预留内存"], ["The router reserves memory for the job (an H3 image about 52 GB, Qwen 11 GB, ComfyUI 32 GB, Studio 5–30 GB, video 92 GB) and stops idle chat models that are in the way. Media is background work: while chats are going, the job waits, for up to 15 minutes.", "路由器为任务预留内存（H3 图像约 52 GB，Qwen 11 GB，ComfyUI 32 GB，Studio 5–30 GB，视频 92 GB），并停掉挡路的闲置聊天模型。媒体任务属于后台任务：有聊天在进行时，任务会等待，最多 15 分钟。"]],
  [["The Mac Generates", "Mac 开始生成"], ["The host draws the picture, renders the clip or builds the model. Typical times: an image 15–35 seconds, 3D three to seven minutes, a draft video 15–20 minutes, a full one hours.", "主机生成图片、渲染视频或构建 3D 模型。一般耗时：图片 15–35 秒，3D 三到七分钟，草稿视频 15–20 分钟，完整视频几个小时。"]],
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
    initRouter($("#media-router"));
    initStyles($("#media-styles"));
    initLoop($("#media-loop"));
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
  ["media-steps", "media-tools", "media-router", "media-styles", "media-loop", "media-turns", "media-pipes"].forEach(function (id) {
    var old = document.getElementById(id);
    if (old) old.parentNode.replaceChild(old.cloneNode(false), old);
  });
  started = false;
  var p = document.getElementById("panel-media");
  if (p && !p.hidden) api.start();
});
})();
