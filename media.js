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
var badge = function (kind) {
  return kind === "soon" ? '<span class="bd soon">' + esc(L("coming soon", "即将推出")) + '</span>'
                         : '<span class="bd live">' + esc(L("live", "已上线")) + '</span>';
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
  { name: "Qwen4 OpenUncensored", def: true, gb: 54 },
  { name: "Qwen4 35B-A3B",     gb: 58 },
  { name: "Qwen4 OpenUncensored 8-bit", gb: 68 }
];
var TOOLS = {
  image: {
    label: ["Image", "图像"], tool: "generate_image", status: "live",
    give: ["A description. Optionally up to 16 pictures to edit or remix, a size (256–4096 px, multiples of 32), a seed to reproduce a result, and a model.",
           "一段描述。可选:最多 16 张用来编辑或再创作的图片、一个尺寸(256–4096 像素,32 的倍数)、一个复现结果的种子,以及一个模型。"],
    get: ["A PNG saved on your computer, plus the seed and which model drew it. Every call is a new file; your source picture is never overwritten.",
          "一张保存到你电脑上的 PNG,外加种子和画图用的模型。每次调用都是新文件;你的原图永远不会被覆盖。"],
    good: ["Pictures, edits, drafts, posters with text, textures, props on plain backgrounds.",
           "出图、改图、草稿、带文字的海报、纹理、纯色背景上的道具。"],
    tips: [
      ["Be concrete: subject, style, lighting, composition.", "具体一点:主体、风格、光线、构图。"],
      ["To change a picture, hand it back as a reference and describe only the change.", "要改一张图,就把它作为参考图交回去,只描述要改的地方。"],
      ["Put wording you need drawn as text in quotes; the default model is the best at lettering.", "需要画成文字的措辞请加引号;默认模型最擅长写字。"],
      ["Short prompt? Ask the agent to “improve my prompt first”: it rewrites it with the model you are already chatting with, shows you the rewrite, and falls back to your words if that fails.",
       "提示词太短?让代理“先帮我润色提示词”:它会用你正在聊天的模型改写,给你看改写结果,失败就用你的原话。"]
    ],
    variants: [
      { v: "h3", label: ["H3 (default)", "H3(默认)"], lease: 52, sec: 33, note: ["MiniMax H3-Image. Best quality and best at text in the picture. About 18 s at 512 px, 33 s at 1024 px once it is running.", "MiniMax H3-Image。质量最好,图中的文字也最好。跑起来后 512 像素约 18 秒,1024 像素约 33 秒。"] },
      { v: "qwen", label: ["Qwen (fast)", "Qwen(快)"], lease: 11, sec: 16, note: ["Qwen Image 2.1 turbo. About 15–18 s, much lighter on memory, great for drafts and variations; compositions stay similar from seed to seed.", "Qwen Image 2.1 turbo。约 15–18 秒,内存占用轻得多,适合草稿和变体;不同种子的构图会很相似。"] }
    ]
  },
  upscale: {
    label: ["Upscale", "放大"], tool: "upscale_image", status: "live",
    give: ["A picture file and a scale, 2× or 4×.", "一张图片文件和一个倍数,2× 或 4×。"],
    get: ["A new, larger PNG next to the original, which is left untouched. Pixels are added by an AI upscaler (Real-ESRGAN), not just stretched.", "在原图旁边生成一张更大的新 PNG,原图原封不动。像素是 AI 放大器(Real-ESRGAN)补出来的,不只是拉伸。"],
    good: ["Taking a good 1024 px result to print or poster size, or sharpening a draft you like.", "把一张不错的 1024 像素结果放大到打印或海报尺寸,或者把喜欢的草稿变清晰。"],
    tips: [
      ["Generate small and cheap first; upscale only the one you keep.", "先小而便宜地生成;只放大你留下的那张。"],
      ["4× of a 1024 px picture is 4096 px; the result is capped at 64 megapixels.", "1024 像素的图放大 4× 是 4096 像素;结果上限 6400 万像素。"],
      ["It sharpens detail; it will not fix a wrong composition.", "它能锐化细节,但修不了错误的构图。"]
    ],
    variants: [
      { v: "2", label: "2×", lease: 4, sec: 7, note: ["About 7 seconds for 1024 px to 2048 px once running; light on memory (4 GB set aside).", "跑起来后从 1024 到 2048 像素约 7 秒;内存占用很轻(预留 4 GB)。"] },
      { v: "4", label: "4×", lease: 6, sec: 11, note: ["About 11 seconds for 1024 px to 4096 px; even a very large result takes under half a minute (6 GB set aside).", "跑起来后从 1024 到 4096 像素约 11 秒;再大的结果也不到半分钟(预留 6 GB)。"] }
    ]
  },
  video: {
    label: ["Video", "视频"], tool: "generate_video", status: "live",
    give: ["A description of the clip: subject, motion, camera, sound. Optionally an aspect ratio and a picture to animate as the first or last frame.", "一段对片段的描述:主体、动作、镜头、声音。可选:画幅比例,以及一张作为首帧或尾帧去动起来的图。"],
    get: ["A 5-second MP4 with sound, saved on your computer, plus a still of the first frame so a model that can see pictures can check the clip cheaply. The job keeps running if you close your session; the job id lets it be picked up again.", "一段 5 秒带声音的 MP4,保存到你的电脑,外加一张首帧静图,让看得见图形的模型可以便宜地检查这个片段。关掉会话任务也照跑;凭任务 id 可以把它找回来。"],
    good: ["A short, special clip. Not for iterating: one clip takes hours.", "短小而特别的片段。不适合反复迭代:一个片段要几个小时。"],
    tips: [
      ["Your agent should ask before starting one; it ties up the Mac for hours.", "代理开始之前应该先问你;它会占用 Mac 好几个小时。"],
      ["Animate a picture you already like (a keyframe) instead of hoping for a fresh result.", "动起来一张你已经喜欢的图(关键帧),而不是指望重新抽一张。"],
      ["16×9 renders 1344×768; 9×16 is vertical.", "16×9 渲染为 1344×768;9×16 是竖屏。"]
    ],
    variants: [
      { v: "clip", label: ["5-second clip", "5 秒片段"], lease: 92, sec: 8300, note: ["MiniMax H3-Video. About 2.2–2.5 hours once running, plus any wait. It reserves 92 GB for the whole time, so chat models are stopped while it runs.", "MiniMax H3-Video。跑起来后约 2.2–2.5 小时,外加排队等待。全程预留 92 GB,所以它跑的时候聊天模型会被停掉。"] }
    ]
  },
  comfy: {
    label: ["ComfyUI", "ComfyUI"], tool: "comfyui · run_workflow", status: "live",
    give: ["A workflow name (or a preset) and its settings: prompt, size, steps, seed. Pictures you want it to use go up first with comfy_upload; an earlier result is passed as its handle.", "一个工作流名字(或预设)和它的设置:提示词、尺寸、步数、种子。要用的图片先用 comfy_upload 上传;早先的结果直接传它的句柄。"],
    get: ["A job id, then handles like job:<id>/<file> for the results. comfy_download saves them on your computer (default ~/.mtplx/comfy-out/). Results are locked to your key on the host.", "一个任务 id,然后是 job:<id>/<文件> 这样的结果句柄。comfy_download 把它们保存到你的电脑(默认 ~/.mtplx/comfy-out/)。结果在主机上用你的密钥加锁。"],
    good: ["Workflows the built-in tools do not have: Sean’s kit of image, edit, inspiration, masking, upscale, audio and video workflows.", "内置工具没有的工作流:Sean 的一整套图像、编辑、灵感、遮罩、放大、音频和视频工作流。"],
    tips: [
      ["Download a result as soon as it is done: the host deletes it 1 hour after your first download, 48 hours at the latest.", "结果一出来就下载:主机在你首次下载 1 小时后删除它,最多保留 48 小时。"],
      ["Long workflows: start without waiting and check back with get_job_status instead of one long call.", "长工作流:发起后别干等,用 get_job_status 回来查看,而不是一个调用等到底。"],
      ["It needs the restricted class on your key.", "它需要你的密钥有所属的受限(restricted)类别。"]
    ],
    variants: [
      { v: "image", label: ["Image workflows", "图像工作流"], lease: 32, sec: 120, note: ["Sets aside 32 GB and keeps it between jobs for up to 10 minutes, but gives it back within seconds if anything else is waiting. Measured on this host: Qwen turbo about 30 s, Qwen quality 1.5–2 min, Krea 2–3 min, Fibo about 6 min (faster bf16 versions are being added).", "预留 32 GB,任务之间最多保留 10 分钟,但有别的在等时几秒内就还回去。本机实测:Qwen turbo 约 30 秒,Qwen 质量档 1.5–2 分钟,Krea 2–3 分钟,Fibo 约 6 分钟(更快的 bf16 版本正在加)。"] },
      { v: "video", label: ["Video workflows", "视频工作流"], lease: 64, sec: 1800, note: ["Sets aside 64 GB. Not timed on this host yet; the wait below assumes about half an hour.", "预留 64 GB。本机还没计时;下面的等待按约半小时估算。"] }
    ]
  },
  review: {
    label: ["Review", "审看"], tool: "review_image", status: "live",
    give: ["A picture: a file path, or a ComfyUI handle as-is. Optionally a reference picture (to score likeness) or your own question.", "一张图:文件路径,或原样的 ComfyUI 句柄。可选:一张参考图(用来打相似度分),或你自己的问题。"],
    get: ["A written review from one of the host’s vision models, ending with VERDICT: ok or problem (with a reference: ARTIFACTS and LIKENESS 0–10).", "主机的视觉模型写的一段审看,以 VERDICT: ok 或 problem 结尾(带参考图时还有 ARTIFACTS 和 0–10 的 LIKENESS)。"],
    good: ["Checking a keyframe before an hours-long video, comparing a likeness, or letting a chat model that cannot see judge a picture.", "在几个小时的视频之前检查关键帧,比对相似度,或者让看不到图的聊天模型来评判一张图。"],
    tips: [
      ["If your chat model can see pictures (every Qwen4 model can), it can just look itself.", "如果你的聊天模型看得见图(每个 Qwen4 模型都可以),它自己看就行。"],
      ["The same question about the same picture within 10 minutes returns the first answer.", "10 分钟内对同一张图问同样的问题,直接返回第一次的答案。"],
      ["Not a job: it does not wait in the image line.", "它不是任务:不排在图像队列里等。"]
    ],
    variants: [
      { v: "loaded", label: ["A vision model is loaded", "已有视觉模型在内存中"], lease: 0, sec: 10, note: ["Uses a vision model that is already loaded, often the one you are chatting with: seconds, nothing new loads.", "用已经加载的视觉模型,往往就是你正在聊的那个:几秒,不用新加载。"] },
      { v: "cold", label: ["None loaded", "都没有加载"], lease: 54, sec: 40, note: ["Loads Qwen4 OpenUncensored (54 GB, the default chat model), about half a minute, then answers.", "加载 Qwen4 OpenUncensored(54 GB,默认聊天模型),约半分钟,然后回答。"] }
    ]
  },
  "3d": {
    label: ["3D", "3D"], tool: "generate_3d", status: "live",
    give: ["A picture of one object, ideally on a plain background. Optionally a resolution (512, 1024, or 1024 cascade), texture size and a seed.", "一个物体的图片,最好是纯色背景。可选:分辨率(512、1024 或 1024 cascade)、纹理尺寸和种子。"],
    get: ["A textured 3D model (.glb file) saved on your computer, ready for a viewer, a game engine or Blender.", "一个带纹理的 3D 模型(.glb 文件),保存到你的电脑,可直接用于查看器、游戏引擎或 Blender。"],
    good: ["Props, products, game assets, anything you can show from one clear angle.", "道具、产品、游戏素材,任何从一个清楚角度就能展示的东西。"],
    tips: [
      ["One object, centred, plain background, whole object visible.", "一个物体、居中、纯色背景、整体完整可见。"],
      ["No picture yet? Have the agent draw one first and pass its file path along.", "还没有图?让代理先画一张,再把它的文件路径传过来。"],
      ["512 is fastest; 1024 gives denser geometry.", "512 最快;1024 的几何更密。"]
    ],
    variants: [
      { v: "512", label: "512", lease: 24, sec: 63, note: ["About a minute once running. Fastest, lightest geometry.", "跑起来后约一分钟。最快,几何最轻。"] },
      { v: "1024", label: "1024", lease: 34, sec: 144, note: ["About 2½ minutes. Denser geometry.", "约 2½ 分钟。几何更密。"] },
      { v: "1024_cascade", label: "1024 cascade", lease: 37, sec: 147, note: ["About 2½ minutes. Densest geometry.", "约 2½ 分钟。几何最密。"] }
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
      return '<li class="' + (ok ? "ok" : "no") + '"><b>' + esc(ok ? L("stays loaded", "保持加载") : L("gets stopped", "会被停止")) + '</b> ' + esc(c.name) + (c.def ? esc(L(" (the default)", "(默认)")) : "") +
        ' <small>' + c.gb + ' + ' + v.lease + ' = ' + (Math.round((c.gb + v.lease) * 10) / 10) + ' GB</small></li>';
    }).join("");
    $("#mt-body", root).innerHTML =
      '<div class="tool-head"><b class="tn">' + esc(t.tool) + '</b> ' + badge(t.status) + '</div>' +
      (t.variants.length > 1 ? '<div class="plabel" style="margin:.5rem 0 .35rem">' + esc(L("Option", "选项")) + '</div>' + chips(t.variants.map(function (x) { return { v: x.v, label: S(x.label) }; }), vi[tool]) : "") +
      '<p class="vnote">' + esc(T(v.note)) + '</p>' +
      '<div class="two">' +
        '<div><div class="label">' + esc(L("You give it", "你提供")) + '</div><p>' + esc(T(t.give)) + '</p></div>' +
        '<div><div class="label">' + esc(L("You get", "你拿到")) + '</div><p>' + esc(T(t.get)) + '</p></div>' +
      '</div>' +
      '<div class="two">' +
        '<div><div class="label">' + esc(L("Good for", "适合")) + '</div><p>' + esc(T(t.good)) + '</p></div>' +
        '<div><div class="label">' + esc(L("Tips", "提示")) + '</div><ul class="tips">' + t.tips.map(function (x) { return "<li>" + esc(T(x)) + "</li>"; }).join("") + '</ul></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="box"><div class="label">' + esc(L("Does it stop my chat model?", "会停掉我的聊天模型吗?")) + '</div>' +
          '<p class="small muted">' + (isZh()
            ? '任务运行期间,路由器从它的 ' + BUDGET + ' GB 预算里预留 <b>' + v.lease + ' GB</b>。只有两者都放得下,聊天模型才保持加载(只算模型权重;长对话会多预留一点)。'
            : 'The router sets aside <b>' + v.lease + ' GB</b> of its ' + BUDGET + ' GB budget while this job runs. A chat model stays loaded only if both fit (model weights only; a long conversation reserves a bit more).') + '</p>' +
          '<ul class="stays">' + stays + '</ul></div>' +
        '<div class="box"><div class="label">' + esc(L("How long would I wait?", "我要等多久?")) + '</div>' +
          '<label class="slider">' + esc(L("Other people with jobs waiting: ", "还有多少人的任务在排队:")) + '<b id="mt-n">' + ahead + '</b>' +
          '<input type="range" id="mt-r" min="0" max="8" step="1" value="' + ahead + '"></label>' +
          '<div class="kpi"><div class="label">' + esc(L("Done in about", "大约多久完成")) + '</div><div class="value">' + fmtSec(wait) + '</div>' +
          '<div class="sub">' + (ahead === 0 ? L("the running job finishes, then yours", "正在跑的任务先完成,然后是你的") : L("each person ahead gets one job before you; your own earlier jobs go first", "排在你前面的每人先跑一个任务;你自己更早的任务优先")) + '</div></div></div>' +
      '</div>';
    var r = $("#mt-r", root);
    r.addEventListener("input", function () { ahead = +r.value; $("#mt-n", root).textContent = ahead; redrawWait(); });
  }
  function redrawWait() { // update the estimate without rebuilding (keeps slider focus)
    var t = TOOLS[tool];
    var v = t.variants.filter(function (x) { return x.v === vi[tool]; })[0] || t.variants[0];
    var wait = (ahead + 0.5) * v.sec + v.sec;
    var val = $("#mt-body .kpi .value", root); if (val) val.textContent = fmtSec(wait);
    var sub = $("#mt-body .kpi .sub", root);
    if (sub) sub.textContent = ahead === 0 ? L("the running job finishes, then yours", "正在跑的任务先完成,然后是你的") : L("each person ahead gets one job before you; your own earlier jobs go first", "排在你前面的每人先跑一个任务;你自己更早的任务优先");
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
  { g: "art", name: "Anime", when: ["a Japanese anime or illustration look for a new picture", "给新图一个日式动漫或插画的样子"], words: /\b(anime|manga|cel[- ]shaded|waifu)\b/i },
  { g: "art", name: "Clay Sculpture", when: ["a claymation, sculpted-clay look", "黏土定格动画、雕塑黏土的质感"], words: /\b(clay|claymation|plasticine|sculpted)\b/i },
  { g: "art", name: "Voxel", when: ["blocky isometric voxel art", "方块状的等距视角体素艺术"], words: /\b(voxel|minecraft|blocky|lego[- ]style)\b/i },
  { g: "art", name: "Outrun", when: ["80s neon synthwave", "80 年代霓虹合成波"], words: /\b(outrun|synthwave|retrowave|vaporwave|80s neon|neon grid)\b/i },
  { g: "photo", name: "Dot Film", when: ["a direct-flash 35 mm point-and-shoot film look, hard flash and coarse grain", "直闪 35 mm 傻瓜胶片机的质感,硬闪光和粗颗粒"], words: /\b(35 ?mm|film (photo|grain|look|still)|disposable camera|point[- ]and[- ]shoot|direct flash|analog|analogue|kodak|polaroid)\b/i },
  { g: "photo", name: "Natural Exposure", when: ["rebalancing an over- or under-exposed photo toward natural light (an edit)", "把过曝或欠曝的照片调回自然光(一次编辑)"], words: /\b(natural (light|lighting|exposure)|fix (the )?exposure|too (dark|bright)|over-?exposed|under-?exposed)\b/i },
  { g: "cam", name: "Multiple Angles", when: ["re-shooting a picture’s subject from a named camera position (an edit)", "从指定的相机机位重拍图中的主体(一次编辑)"], words: /\b(multiple angles|turnaround|character sheet|from (another|different|several) angles?|front,? side|quarter view)\b/i },
  { g: "cam", name: "AnyAngle", when: ["moving a picture to a new camera angle from a rough second reference (niche, an edit)", "凭一张粗略的第二参考图把画面转到新机位(小众,一次编辑)"], words: /\b(from (above|below|behind|the side)|new angle|different angle|rotate the (camera|view))\b/i },
  { g: "edit", name: "Edit Consistency", when: ["edits that keep the picture lined up with the original", "让画面和原图对得上的编辑"], words: /\b(keep (the )?(same|everything|it)|same (person|face|character|subject)|consisten(t|cy))\b/i },
  { g: "edit", name: "Outpaint", when: ["extending a picture past its edges", "把图向外扩出原来的边界"], words: /\b(outpaint|extend (the )?(picture|image|background|canvas)|zoom out|widen)\b/i },
  { g: "edit", name: "Object Remover", when: ["taking a highlighted object out of a picture", "把选中的物体从图里拿走"], words: /\b(remove (the|this|that|an?)|erase|get rid of|take out)\b/i }
];
var GROUPS = [
  { v: "art", label: ["Art styles", "美术风格"] }, { v: "photo", label: ["Photo looks", "照片质感"] }, { v: "cam", label: ["Camera angles", "相机角度"] }, { v: "edit", label: ["Edit helpers", "编辑助手"] }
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
    out.fields.push(["image", picture ? L("the picture you gave it", "你给的图") : L("a picture it draws first with generate_image (one object, plain background)", "先由 generate_image 画一张(一个物体、纯色背景)")]);
    out.fields.push(["pipeline_type", has(/\b(detailed|high[- ]res|dense|print)\b/i) ? "1024" : L("512 (fastest)", "512(最快)")]);
    why.push(L("You asked for a 3D model, and the 3D tool turns a picture of one object into a .glb file.", "你要一个 3D 模型,而 3D 工具会把一个物体的图片变成 .glb 文件。"));
    if (!picture) why.push(L("There is no picture yet, so the agent draws one first, then passes its file path to the 3D tool.", "还没有图,所以代理先画一张,再把它的文件路径传给 3D 工具。"));
    out.note = L("Takes about 1–3 minutes once running.", "跑起来后约 1–3 分钟。");
    return out;
  }
  // video
  if (has(/\b(video|clip|animate|animation|footage|moving|in motion)\b/i)) {
    out.tool = "generate_video";
    out.fields.push(["canvas", has(/\b(vertical|9:16|9x16|tiktok|reel|story|portrait (orientation|format|mode))\b/i) ? "9x16" : has(/\b(square|1:1|1x1)\b/i) ? "1x1" : "16x9"]);
    if (picture || has(/\banimate\b/i)) out.fields.push(["keyframe", picture || has(/\banimate this\b/i) ? L("the picture you gave it (first frame)", "你给的图(作为首帧)") : L("optional", "可选")]);
    why.push(L("You asked for motion, which only the video tool makes: a 5-second clip with sound.", "你要的是动态,只有视频工具能做:一段 5 秒带声音的片段。"));
    why.push(L("Each clip takes about 2–2.5 hours, so a good agent asks you to confirm before starting one.", "每个片段约 2–2.5 小时,所以好的代理会先请你确认再开始。"));
    out.note = L("Runs for hours and keeps going if you close your session.", "要跑几个小时,关掉会话也会继续。");
    return out;
  }
  // upscale
  if (has(/\b(upscale|up-scale|enlarge|higher[- ]res(olution)?|hi[- ]?res|\d ?x (bigger|larger|resolution)|[24]k|sharper|more pixels)\b/i)) {
    out.tool = "upscale_image";
    out.fields.push(["scale", has(/\b(4 ?x|4k|four)\b/i) ? "4" : "2"]);
    out.fields.push(["image", picture ? L("the picture you gave it", "你给的图") : L("the file from the last generate_image result", "上一次 generate_image 结果的文件")]);
    why.push(L("You asked for a larger or sharper copy, which is what the upscaler adds; the original stays as it is.", "你要的是更大或更清晰的副本,这正是放大器补出来的;原图保持不变。"));
    out.note = L("A new file is written; nothing is overwritten.", "写入新文件;什么都不覆盖。");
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
    why.push(L("“", "「") + style.name + L("” is a style add-on (LoRA) for Qwen, so a style means the Qwen model. If you say “use H3”, the style is dropped and the result tells you.", "」是 Qwen 的风格附加层(LoRA),所以提到风格就意味着用 Qwen 模型。你要是说“用 H3”,风格会被丢掉,结果里会告诉你。"));
    if (styles.length > 1) why.push(L("Several styles matched; the agent picks the closest (here “", "匹配到了好几个风格;代理会挑最接近的(这里是「") + style.name + L("”) and can mention the others.", "」),并可以提到其他的。"));
    if (textInImg) why.push(L("There is wording to draw, which H3 does best. Redo it with H3 if the lettering looks off.", "有要画出来的文字,这是 H3 最擅长的。如果字写得不对,用 H3 重画。"));
  } else if (textInImg && !fast) {
    model = "h3"; why.push(L("The picture contains wording, and H3 is the best at drawing text correctly.", "图里含有文字,而 H3 最擅长把字写对。"));
  } else if (fast) {
    model = "qwen"; why.push(L("You want something quick or many options, which is what Qwen is for: about 15 seconds, and light on memory.", "你想要快的或要很多选项,这正是 Qwen 的用处:约 15 秒,内存也省。"));
  } else if (hands) {
    model = "h3"; why.push(L("Hands and feet are hard for every model. H3 may be the best at them (still being tested), so it stays the default; Qwen with a negative prompt is the fallback.", "手脚对每个模型都难。H3 可能最擅长(还在测试),所以它仍是默认;带负向提示词的 Qwen 是备选。"));
  } else {
    why.push(L("Nothing says “quick”, “style”, or “text”, so the default stays: H3, the best quality.", "没有任何地方说“快”“风格”或“文字”,所以保持默认:H3,质量最好。"));
  }
  out.fields.push(["model", model]);
  if (style) out.fields.push(["style", STYLE_ID[style.name]]);
  if (edit) {
    out.fields.push(["references", picture ? L("the picture you gave it", "你给的图") : L("the file from the last result", "上一次结果的文件")]);
    why.push(L("You are changing an existing picture, so it is handed back as a reference and the prompt describes only the change.", "你在改一张已有的图,所以把它作为参考图交回去,提示词只描述改动。"));
    if (model === "qwen") out.fields.push(["reference_mode", "edit"]);
  }
  var w = 1024, h = 1024;
  if (has(/\b(wide|landscape|banner|widescreen|16:9|panorama|header)\b/i)) { w = 1536; h = 1024; }
  else if (has(/\b(portrait (orientation|format|mode)|vertical|9:16|phone wallpaper|tall|story)\b/i)) { w = 1024; h = 1536; }
  out.fields.push(["size", w + " × " + h]);
  out.note = model === "qwen" ? L("About 15–20 s once running.", "跑起来后约 15–20 秒。") : L("About 20–35 s once running at this size.", "这个尺寸跑起来后约 20–35 秒。");
  return out;
}

function initRouter(root) {
  root.innerHTML =
    '<label class="plabel" for="mr-in" style="display:block;margin-bottom:.35rem">' + esc(L("What you tell your agent", "你会对代理说什么")) + '</label>' +
    '<textarea id="mr-in" class="ta" rows="2" placeholder="' + esc(L("e.g. a quick draft of a cozy cabin at dusk", "例如:黄昏里林间小屋的快速草稿")) + '" maxlength="300"></textarea>' +
    '<div class="plabel" style="margin:.6rem 0 .35rem">' + esc(L("Or try one", "或试一试")) + '</div><div class="pick" id="mr-ex"></div>' +
    '<div id="mr-out"></div>' +
    '<div class="foot">' + esc(L("This is an illustration. Your AI agent makes the real choice by reading the tool descriptions (shown below); this demo applies the same hints with simple word matching, so a real agent may differ. You can always say it outright: “use Qwen”, “use the anime style”, “redo that with H3”.", "这只是演示。你的 AI 代理是读工具描述(见下)来做真正选择的;这个演示用简单的词语匹配套用同样的线索,所以真实的代理可能不一样。你随时可以直接说:“用 Qwen”“用动漫风格”“那张用 H3 重画”。")) + '</div>';
  $("#mr-ex", root).innerHTML = EXAMPLES.map(function (x, i) {
    return '<button type="button" class="chip ex" data-i="' + i + '">' + esc(x.length > 38 ? x.slice(0, 36) + "…" : x) + '</button>';
  }).join("");
  var input = $("#mr-in", root);
  function draw() {
    var d = decide(input.value), out = $("#mr-out", root);
    if (!d) { out.innerHTML = '<div class="tc idle">' + esc(L("Type something, or tap an example, to see which tool and settings an agent would likely choose.", "输入点什么,或点一个例子,看看代理大概率会选什么工具和设置。")) + '</div>'; return; }
    out.innerHTML =
      '<div class="tc"><div class="tc-h"><span class="muted small">' + esc(L("agent calls", "代理调用")) + '</span> <b>' + esc(d.tool) + '</b></div>' +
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
    '<div class="lora-demo"><div class="label">' + esc(L("What a style add-on does", "风格附加层是什么")) + '</div>' +
    '<p>' + (isZh()
      ? '模型是一大堆数字。风格附加层(一个 <b>LoRA</b>)是一小层额外的数字,去轻轻推动其中一些,就像相机上加个镜头。加它很便宜,可以每张图单独换,而一个<b>强度</b>决定它推得多用力。'
      : 'The model is a huge set of numbers. A style add-on (a <b>LoRA</b>) is a small extra layer that nudges some of them, a bit like a lens on a camera. It is cheap to add, you can swap it per picture, and a <b>strength</b> sets how hard it pushes.') + '</p>' +
    '<label class="slider">' + esc(L("Style strength: ", "风格强度:")) + '<b id="ms-v"></b></label><input type="range" id="ms-r" min="0" max="12" step="1" value="8" aria-label="' + esc(L("style strength", "风格强度")) + '">' +
    '<div class="lbar"><div class="lb-base"><span>' + esc(L("Qwen (the model)", "Qwen(模型)")) + '</span></div><div class="lb-add" id="ms-bar"><span>' + esc(L("style", "风格")) + '</span></div></div>' +
    '<p id="ms-t" class="small muted"></p></div>';
  function band(s) {
    if (s === 0) return L("Off: this is plain Qwen, no style.", "关闭:就是纯 Qwen,没有风格。");
    if (s < 0.4) return L("Subtle: a hint of the style; the picture mostly looks like plain Qwen.", "微弱:只有一点风格的味道;画面大体还是纯 Qwen 的样子。");
    if (s < 0.7) return L("Moderate: clearly in the style but still follows your description closely.", "中等:风格很明显,但依然很贴合你的描述。");
    if (s <= 1.0) return L("As trained: the style as its author intended. This is the usual setting.", "训练值:作者设计的样子。这是常用设置。");
    return L("Exaggerated: past what the style was trained for; expect strange shapes and artifacts.", "夸张:超出了这个风格训练时的范围;会出现奇怪的形状和瑕疵。");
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
        '<p>' + (isZh() ? '当你想要 ' + esc(T(s.when)) + ' 时使用。' : 'Used when you want ' + esc(T(s.when)) + '. ') + '<span class="muted small">' + (isZh() ? '以 ' : 'Passed as ') + '<code>style: ' + esc(STYLE_ID[s.name]) + '</code>' + (isZh() ? ' 传入。' : '.') + '</span></p>' +
        '<p class="muted small">' + (isZh() ? '你的代理会从“' + esc(sample(s)) + '”这样的措辞里选中它。' : 'Your agent chooses it from wording like “' + esc(sample(s)) + '”.') + '</p></div>';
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
  { t: ["Generate", "生成"], p: ["Your agent calls generate_image with your description. The host picks a seed (here 4812) and reports it.", "你的代理用你的描述调用 generate_image。主机挑一个种子(这里是 4812)并报告出来。"], files: [["v1.png", ["seed 4812, H3", "种子 4812,H3"]]],
    a: "generate_image(prompt: “a red fox in a snowy forest, soft morning light”)" },
  { t: ["Look", "查看"], p: ["If your model can see pictures, the agent opens v1.png and checks it. If it cannot, you look and tell it what to change.", "如果你的模型看得见图,代理会打开 v1.png 检查。看不到的话,就你来看,告诉它改什么。"], files: [["v1.png", ["seed 4812, H3", "种子 4812,H3"]]],
    a: ["(opens v1.png, sees the fox, but the light is too harsh)", "(打开 v1.png,看到了狐狸,但光线太硬了)"] },
  { t: ["Edit", "编辑"], p: ["The agent hands v1.png back as a reference and describes only the change. A new file is written; v1.png stays exactly as it was.", "代理把 v1.png 作为参考图交回去,只描述要改的地方。写入新文件;v1.png 原封不动。"], files: [["v1.png", ["seed 4812, H3", "种子 4812,H3"]], ["v2.png", ["edit of v1, H3", "v1 的编辑,H3"]]],
    a: "generate_image(prompt: “soften the light, add fog”, references: [v1.png])" },
  { t: ["Try variations", "试试变体"], p: ["Want options? Same words, different seeds, ideally on the fast model. Or keep a seed and change one setting to compare fairly.", "想要多个选项?同样的词、不同的种子,最好用快模型。或者固定一个种子、只改一个设置,公平对比。"], files: [["v1.png", ["seed 4812, H3", "种子 4812,H3"]], ["v2.png", ["edit of v1, H3", "v1 的编辑,H3"]], ["v3.png", ["seed 77, Qwen", "种子 77,Qwen"]], ["v4.png", ["seed 903, Qwen", "种子 903,Qwen"]]],
    a: "generate_image(model: “qwen”, seed: 77) · generate_image(model: “qwen”, seed: 903)" },
  { t: ["Upscale", "放大"], p: ["Happy with v2? Upscale just that one. A new, larger file is saved; the original is untouched.", "满意 v2 了?只放大它。保存一张更大的新文件;原图不动。"], files: [["v1.png", ["seed 4812, H3", "种子 4812,H3"]], ["v2.png", ["edit of v1, H3", "v1 的编辑,H3"]], ["v3.png", ["seed 77, Qwen", "种子 77,Qwen"]], ["v4.png", ["seed 903, Qwen", "种子 903,Qwen"]], ["v2-4x.png", ["4× of v2", "v2 的 4×"]]],
    a: "upscale_image(image: v2.png, scale: 4)" }
];
function initLoop(root) {
  var i = 0;
  root.innerHTML = '<div class="stages" id="ml-st"></div><div id="ml-body" class="loop-b"></div>' +
    '<div class="pick" style="margin-top:.7rem"><button type="button" class="chip" id="ml-prev">' + esc(L("Back", "上一步")) + '</button><button type="button" class="chip on" id="ml-next">' + esc(L("Next step", "下一步")) + '</button></div>';
  function draw() {
    $("#ml-st", root).innerHTML = LOOP.map(function (s, k) {
      return '<span class="stage' + (k === i ? " on" : k < i ? " done" : "") + '">' + (k + 1) + " " + esc(T(s.t)) + '</span>';
    }).join("");
    var s = LOOP[i];
    $("#ml-body", root).innerHTML =
      '<p><b>' + esc(T(s.t)) + '</b> ' + (s.soon ? badge("soon") : "") + ' ' + esc(T(s.p)) + '</p>' +
      '<div class="tc"><div class="tc-h"><span class="muted small">' + esc(L("the agent does", "代理执行")) + '</span></div><code>' + esc(S(s.a)) + '</code></div>' +
      '<div class="files">' + s.files.map(function (f, k) {
        var fresh = k === s.files.length - 1;
        return '<span class="file' + (fresh ? " new" : "") + '"><b>' + esc(f[0]) + '</b><small>' + esc(T(f[1])) + '</small></span>';
      }).join("") + '</div>';
    $("#ml-prev", root).disabled = i === 0;
    $("#ml-next", root).textContent = i === LOOP.length - 1 ? L("Start over", "重新开始") : L("Next step", "下一步");
  }
  $("#ml-prev", root).addEventListener("click", function () { if (i > 0) { i--; draw(); } });
  $("#ml-next", root).addEventListener("click", function () { i = i === LOOP.length - 1 ? 0 : i + 1; draw(); });
  draw();
}

// ───────────────────────── 5. taking turns ─────────────────────────
// Same rule as the services: of the queued jobs, the one whose owner was served
// longest ago goes next; queue order breaks ties. Each person may have 8 queued or running.
var PEOPLE = { P: { name: "Phil", color: "#d55181" }, Y: { name: "You", zh: "你", color: "#3987e5" }, S: { name: "Sam", color: "#0ca30c" } };
function pname(w) { return isZh() && PEOPLE[w].zh ? PEOPLE[w].zh : PEOPLE[w].name; }
function initTurns(root) {
  var queue, running, served, n, nextId;
  function reset() { queue = []; running = null; served = {}; n = 0; nextId = 1; log = L("Phil’s pipeline has just started.", "Phil 的管线刚刚开始。"); add("P", 6); runNext(true); }
  var log = "";
  function count(who) { return queue.filter(function (j) { return j.who === who; }).length + (running && running.who === who ? 1 : 0); }
  function add(who, k) {
    var added = 0;
    for (var i = 0; i < k; i++) { if (count(who) >= 8) break; queue.push({ id: nextId++, who: who }); added++; }
    if (who !== "P" || k !== 6) log = added < k
      ? pname(who) + L(" already has 8 jobs queued or running, so the rest are refused.", " 已经有 8 个任务在排队或运行,多出来的被拒绝了。")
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
    if (!quiet) log = pname(nxt.who) + (isZh() ? " 的任务开始运行。轮到它是因为轮转,不是因为排在最前。" : "’s job starts. It was the next in turn, not the next in line.");
  }
  function pill(j, extra) {
    var p = PEOPLE[j.who];
    return '<span class="qc ' + (extra || "") + '" style="--c:' + p.color + '"><i></i>' + esc(pname(j.who)) + '</span>';
  }
  root.innerHTML =
    '<div class="pick"><button type="button" class="chip" data-a="P">' + esc(L("Phil adds 6 jobs", "Phil 加 6 个任务")) + '</button><button type="button" class="chip on" data-a="Y">' + esc(L("Add my job", "加我的任务")) + '</button>' +
    '<button type="button" class="chip" data-a="S">' + esc(L("Add Sam’s job", "加 Sam 的任务")) + '</button><button type="button" class="chip" data-a="run">' + esc(L("Finish the running job", "完成正在跑的任务")) + '</button>' +
    '<button type="button" class="chip" data-a="reset">' + esc(L("Reset", "重置")) + '</button></div>' +
    '<div class="turns"><div><div class="label">' + esc(L("Running now", "正在运行")) + '</div><div id="mt2-run"></div></div>' +
    '<div><div class="label">' + esc(L("Next up, in turn order", "接下来(按轮转顺序)")) + '</div><div id="mt2-q" class="qline"></div></div></div>' +
    '<p id="mt2-log" class="small" style="margin-top:.7rem"></p>' +
    '<div class="foot">' + esc(L("Without turn-taking, “my job” would wait behind all of Phil’s. With it, it waits for the running job and at most one job per other person. Each person can have up to 8 jobs queued or running; the line itself has no limit. Chat messages are separate: a chat request waits at most for the one job already running.", "没有轮转的话,“我的任务”就得排在 Phil 的全部任务后面。有了轮转,它只等正在跑的那一个,以及其他每人最多一个。每人最多 8 个任务在排队或运行;队列本身没有上限。聊天消息是另一条线:一个聊天请求最多只等正在跑的那一个任务。")) + '</div>';
  function draw() {
    $("#mt2-run", root).innerHTML = running ? pill(running, "run") : '<span class="muted small">' + esc(L("nothing running", "没有任务在跑")) + '</span>';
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
    ["generate_image", "“Single game prop, a crowbar, worn blue paint, three-quarter view, plain white background”", ["A clean picture of one object on white.", "白底上一个物体的干净图片。"]],
    ["generate_3d", ["image: the file from step 1 · pipeline_type 512", "image:第 1 步的文件 · pipeline_type 512"], ["A textured .glb in about a minute. No need for the agent to look at the picture; it only passes the path.", "一分钟左右出一个带纹理的 .glb。代理不需要看图;它只传路径。"]]
  ] },
  clip: { label: ["Picture → clip", "图片 → 视频片段"], steps: [
    ["generate_image", ["your scene, 16:9", "你的场景,16:9"], ["Find a frame you like first: cheap and fast to iterate.", "先找到一帧你喜欢的:便宜,迭代也快。"]],
    ["generate_video", ["keyframe: the file from step 1 · “camera slowly pushes in, waves roll across the shore”", "keyframe:第 1 步的文件 · “camera slowly pushes in, waves roll across the shore”"], ["A 5-second clip that starts from your picture. About 2.5 hours, so the agent asks first.", "从你的图片出发的 5 秒片段。约 2.5 小时,所以代理会先问。"]]
  ] },
  polish: { label: ["Draft → polish", "草稿 → 精修"], steps: [
    ["generate_image", ["model: qwen · three drafts with different seeds", "model: qwen · 用不同种子画三张草稿"], ["About 15 s each: pick your favourite composition.", "每张约 15 秒:挑出你最喜欢的构图。"]],
    ["generate_image", ["model: h3 · same prompt, the seed of your favourite", "model: h3 · 同样的提示词,用你喜欢那张的种子"], ["The same idea, redrawn with the best quality.", "同一个想法,用最好的质量重画。"]],
    ["upscale_image", "scale: 4", ["A large print-ready version; the originals stay.", "一张可打印的大图;原图都还在。"]]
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
  [["Agent calls a tool", "代理调用工具"], ["You ask in plain words, for example “draw a lighthouse at dusk”. Your agent reads the tool descriptions and calls the one that fits, with a size, a model and a seed. Your key is checked here: restricted tools need a key that was given them.", "你用大白话提要求,比如“画一座黄昏里的灯塔”。你的代理读工具描述,选出合适的那个,带上尺寸、模型和种子调用。密钥在这里被检查:受限工具需要被授权过的密钥。"]],
  [["Job joins the line", "任务入队"], ["The job is added to that tool’s own line. Lines are fair between people: whoever was served least recently goes next, so one person with many jobs cannot block everyone else. You can have 8 image jobs, 8 3D jobs or 2 video jobs waiting at once.", "任务被加进那个工具自己的队列。队列对人公平:最久没被服务过的人排下一个,所以一个人任务再多也堵不住别人。你可以同时有 8 个图像任务、8 个 3D 任务或 2 个视频任务在排队。"]],
  [["Memory is set aside", "预留内存"], ["The router reserves memory for the job (an H3 image about 52 GB, Qwen about 11 GB, video about 92 GB). Idle chat models are stopped if they are in the way. A chat message that arrived earlier still goes first.", "路由器为任务预留内存(H3 图像约 52 GB,Qwen 约 11 GB,视频约 92 GB)。挡路的闲置聊天模型会被停掉。更早到达的聊天消息仍然优先。"]],
  [["The Mac generates", "Mac 生成"], ["The host draws the picture, renders the clip or builds the model. Typical times: an image 15–35 seconds, 3D one to three minutes, video a couple of hours.", "主机画出图片、渲染片段或构建模型。典型耗时:图像 15–35 秒,3D 一到三分钟,视频两个小时左右。"]],
  [["File lands on your computer", "文件落到你的电脑上"], ["Your agent downloads the finished file into your project folder and tells you where it is.", "你的代理把完成文件下载到你的项目文件夹,并告诉你在哪里。"]]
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
