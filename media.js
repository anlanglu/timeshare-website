/* "Media" tab: how image, video and 3D generation work, with small interactive
   explainers. Like learn.js, everything runs in the browser from numbers copied
   out of the host's code and benchmark (mtplx-host/mtplx-*-service.py and
   benchmark/results/M5Max-128GB). They are teaching approximations, not live
   data: if the host changes, update the tables below.

   Style list and upscaler numbers match the host (mtplx-host README, the live
   /v1/capabilities catalog and benchmark). Things not on the host yet keep
   a "soon" tag via badge("soon"). When the catalog changes, edit STYLES and
   INSTALLED below.
   Started lazily by index.html the first time the tab is opened. */
(function () {
"use strict";

var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) {
  return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
};
var fmtSec = function (s) {
  if (s < 60) return Math.round(s) + " s";
  if (s < 3600) { var m = Math.floor(s / 60), r = Math.round(s % 60); return m + " min" + (r ? " " + r + " s" : ""); }
  var h = Math.floor(s / 3600), mm = Math.round((s % 3600) / 60);
  return h + " h" + (mm ? " " + mm + " min" : "");
};
var badge = function (kind) {
  return kind === "soon" ? '<span class="bd soon">coming soon</span>' : '<span class="bd live">live</span>';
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
var CHAT = [ // weights only; a long conversation reserves extra on top
  { name: "9B (small helper)", gb: 17 },
  { name: "Inkling 2 Mini",    gb: 34.5 },
  { name: "Qwen4 Uncensored",  gb: 38 },
  { name: "Qwen4 35B-A3B (the default)", gb: 58 },
  { name: "Flash-Next Uncensored", gb: 71.5 },
  { name: "Flash-Next 125B",   gb: 87 }
];
var TOOLS = {
  image: {
    label: "Image", tool: "generate_image", status: "live",
    give: "A description. Optionally up to 16 pictures to edit or remix, a size (256–4096 px, multiples of 32), a seed to reproduce a result, and a model.",
    get: "A PNG saved on your computer, plus the seed and which model drew it. Every call is a new file; your source picture is never overwritten.",
    good: "Pictures, edits, drafts, posters with text, textures, props on plain backgrounds.",
    tips: ["Be concrete: subject, style, lighting, composition.", "To change a picture, hand it back as a reference and describe only the change.", "Put wording you need drawn as text in quotes; the default model is the best at lettering.", "Short prompt? Ask the agent to “improve my prompt first”: it rewrites it with the model you are already chatting with, shows you the rewrite, and falls back to your words if that fails."],
    variants: [
      { v: "h3", label: "H3 (default)", lease: 52, sec: 33, note: "MiniMax H3-Image. Best quality and best at text in the picture. About 18 s at 512 px, 33 s at 1024 px once it is running." },
      { v: "qwen", label: "Qwen (fast)", lease: 11, sec: 16, note: "Qwen Image 2.1 turbo. About 15–18 s, much lighter on memory, great for drafts and variations; compositions stay similar from seed to seed." }
    ]
  },
  upscale: {
    label: "Upscale", tool: "upscale_image", status: "live",
    give: "A picture file and a scale, 2× or 4×.",
    get: "A new, larger PNG next to the original, which is left untouched. Pixels are added by an AI upscaler (Real-ESRGAN), not just stretched.",
    good: "Taking a good 1024 px result to print or poster size, or sharpening a draft you like.",
    tips: ["Generate small and cheap first; upscale only the one you keep.", "4× of a 1024 px picture is 4096 px; the result is capped at 64 megapixels.", "It sharpens detail; it will not fix a wrong composition."],
    variants: [
      { v: "2", label: "2×", lease: 4, sec: 7, note: "About 7 seconds for 1024 px to 2048 px once running; light on memory (4 GB set aside)." },
      { v: "4", label: "4×", lease: 6, sec: 11, note: "About 11 seconds for 1024 px to 4096 px; even a very large result takes under half a minute (6 GB set aside)." }
    ]
  },
  video: {
    label: "Video", tool: "generate_video", status: "live",
    give: "A description of the clip: subject, motion, camera, sound. Optionally an aspect ratio and a picture to animate as the first or last frame.",
    get: "A 5-second MP4 with sound, saved on your computer, plus a still of the first frame so a model that can see pictures can check the clip cheaply. The job keeps running if you close your session; the job id lets it be picked up again.",
    good: "A short, special clip. Not for iterating: one clip takes hours.",
    tips: ["Your agent should ask before starting one; it ties up the Mac for hours.", "Animate a picture you already like (a keyframe) instead of hoping for a fresh result.", "16×9 renders 1344×768; 9×16 is vertical."],
    variants: [
      { v: "clip", label: "5-second clip", lease: 92, sec: 8300, note: "MiniMax H3-Video. About 2.2–2.5 hours once running, plus any wait. It reserves 92 GB for the whole time, so chat models are stopped while it runs." }
    ]
  },
  comfy: {
    label: "ComfyUI", tool: "comfyui · run_workflow", status: "live",
    give: "A workflow name (or a preset) and its settings: prompt, size, steps, seed. Pictures you want it to use go up first with comfy_upload; an earlier result is passed as its handle.",
    get: "A job id, then handles like job:<id>/<file> for the results. comfy_download saves them on your computer (default ~/.mtplx/comfy-out/). Results are locked to your key on the host.",
    good: "Workflows the built-in tools do not have: Sean’s kit of image, edit, inspiration, masking, upscale, audio and video workflows.",
    tips: ["Download a result as soon as it is done: the host deletes it 1 hour after your first download, 48 hours at the latest.", "Long workflows: start without waiting and check back with get_job_status instead of one long call.", "It needs the restricted class on your key."],
    variants: [
      { v: "image", label: "Image workflows", lease: 32, sec: 120, note: "Sets aside 32 GB and keeps it between jobs for up to 10 minutes, but gives it back within seconds if anything else is waiting. Measured on this host: Qwen turbo about 30 s, Qwen quality 1.5–2 min, Krea 2–3 min, Fibo about 6 min (faster bf16 versions are being added)." },
      { v: "video", label: "Video workflows", lease: 64, sec: 1800, note: "Sets aside 64 GB. Not timed on this host yet; the wait below assumes about half an hour." }
    ]
  },
  review: {
    label: "Review", tool: "review_image", status: "live",
    give: "A picture: a file path, or a ComfyUI handle as-is. Optionally a reference picture (to score likeness) or your own question.",
    get: "A written review from one of the host’s vision models, ending with VERDICT: ok or problem (with a reference: ARTIFACTS and LIKENESS 0–10).",
    good: "Checking a keyframe before an hours-long video, comparing a likeness, or letting a chat model that cannot see judge a picture.",
    tips: ["If your chat model can see pictures (every Qwen4 and Flash-Next Uncensored can), it can just look itself.", "The same question about the same picture within 10 minutes returns the first answer.", "Not a job: it does not wait in the image line."],
    variants: [
      { v: "loaded", label: "A vision model is loaded", lease: 0, sec: 10, note: "Uses a vision model that is already loaded, often the one you are chatting with: seconds, nothing new loads." },
      { v: "cold", label: "None loaded", lease: 38, sec: 40, note: "Loads the smallest vision model (Qwen4 Uncensored, 38 GB), about half a minute, then answers." }
    ]
  },
  "3d": {
    label: "3D", tool: "generate_3d", status: "live",
    give: "A picture of one object, ideally on a plain background. Optionally a resolution (512, 1024, or 1024 cascade), texture size and a seed.",
    get: "A textured 3D model (.glb file) saved on your computer, ready for a viewer, a game engine or Blender.",
    good: "Props, products, game assets, anything you can show from one clear angle.",
    tips: ["One object, centred, plain background, whole object visible.", "No picture yet? Have the agent draw one first and pass its file path along.", "512 is fastest; 1024 gives denser geometry."],
    variants: [
      { v: "512", label: "512", lease: 24, sec: 63, note: "About a minute once running. Fastest, lightest geometry." },
      { v: "1024", label: "1024", lease: 34, sec: 144, note: "About 2½ minutes. Denser geometry." },
      { v: "1024_cascade", label: "1024 cascade", lease: 37, sec: 147, note: "About 2½ minutes. Densest geometry." }
    ]
  }
};

function initTools(root) {
  var tool = "image", vi = {};
  Object.keys(TOOLS).forEach(function (k) { vi[k] = TOOLS[k].variants[0].v; });
  var ahead = 0;
  root.innerHTML =
    '<div class="plabel" style="margin-bottom:.35rem">Tool</div><div id="mt-tools"></div>' +
    '<div id="mt-body"></div>';
  function draw() {
    var t = TOOLS[tool];
    var toolRow = '<div class="pick">' + Object.keys(TOOLS).map(function (k) {
      return '<button type="button" class="chip' + (k === tool ? " on" : "") + '" data-tool="' + k + '">' + esc(TOOLS[k].label) + '</button>';
    }).join("") + '</div>';
    $("#mt-tools", root).innerHTML = toolRow;
    var v = t.variants.filter(function (x) { return x.v === vi[tool]; })[0] || t.variants[0];
    var wait = (ahead + 0.5) * v.sec + v.sec; // running job's remaining half, one job per other person ahead, then ours
    var stays = CHAT.map(function (c) {
      var ok = c.gb + v.lease <= BUDGET;
      return '<li class="' + (ok ? "ok" : "no") + '"><b>' + (ok ? "stays loaded" : "gets stopped") + '</b> ' + esc(c.name) +
        ' <small>' + c.gb + ' + ' + v.lease + ' = ' + (Math.round((c.gb + v.lease) * 10) / 10) + ' GB</small></li>';
    }).join("");
    $("#mt-body", root).innerHTML =
      '<div class="tool-head"><b class="tn">' + esc(t.tool) + '</b> ' + badge(t.status) + '</div>' +
      (t.variants.length > 1 ? '<div class="plabel" style="margin:.5rem 0 .35rem">Option</div>' + chips(t.variants.map(function (x) { return { v: x.v, label: x.label }; }), vi[tool]) : "") +
      '<p class="vnote">' + esc(v.note) + '</p>' +
      '<div class="two">' +
        '<div><div class="label">You give it</div><p>' + esc(t.give) + '</p></div>' +
        '<div><div class="label">You get</div><p>' + esc(t.get) + '</p></div>' +
      '</div>' +
      '<div class="two">' +
        '<div><div class="label">Good for</div><p>' + esc(t.good) + '</p></div>' +
        '<div><div class="label">Tips</div><ul class="tips">' + t.tips.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="box"><div class="label">Does it stop my chat model?</div>' +
          '<p class="small muted">The router sets aside <b>' + v.lease + ' GB</b> of its ' + BUDGET + ' GB budget while this job runs. A chat model stays loaded only if both fit (model weights only; a long conversation reserves a bit more).</p>' +
          '<ul class="stays">' + stays + '</ul></div>' +
        '<div class="box"><div class="label">How long would I wait?</div>' +
          '<label class="slider">Other people with jobs waiting: <b id="mt-n">' + ahead + '</b>' +
          '<input type="range" id="mt-r" min="0" max="8" step="1" value="' + ahead + '"></label>' +
          '<div class="kpi"><div class="label">Done in about</div><div class="value">' + fmtSec(wait) + '</div>' +
          '<div class="sub">' + (ahead === 0 ? "the running job finishes, then yours" : "each person ahead gets one job before you; your own earlier jobs go first") + '</div></div></div>' +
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
    if (sub) sub.textContent = ahead === 0 ? "the running job finishes, then yours" : "each person ahead gets one job before you; your own earlier jobs go first";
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
var STYLES = [
  { g: "art", name: "Anime", when: "a Japanese anime or illustration look for a new picture", words: /\b(anime|manga|cel[- ]shaded|waifu)\b/i },
  { g: "art", name: "Clay Sculpture", when: "a claymation, sculpted-clay look", words: /\b(clay|claymation|plasticine|sculpted)\b/i },
  { g: "art", name: "Voxel", when: "blocky isometric voxel art", words: /\b(voxel|minecraft|blocky|lego[- ]style)\b/i },
  { g: "art", name: "Outrun", when: "80s neon synthwave", words: /\b(outrun|synthwave|retrowave|vaporwave|80s neon|neon grid)\b/i },
  { g: "photo", name: "Dot Film", when: "a direct-flash 35 mm point-and-shoot film look, hard flash and coarse grain", words: /\b(35 ?mm|film (photo|grain|look|still)|disposable camera|point[- ]and[- ]shoot|direct flash|analog|analogue|kodak|polaroid)\b/i },
  { g: "photo", name: "Natural Exposure", when: "rebalancing an over- or under-exposed photo toward natural light (an edit)", words: /\b(natural (light|lighting|exposure)|fix (the )?exposure|too (dark|bright)|over-?exposed|under-?exposed)\b/i },
  { g: "cam", name: "Multiple Angles", when: "re-shooting a picture’s subject from a named camera position (an edit)", words: /\b(multiple angles|turnaround|character sheet|from (another|different|several) angles?|front,? side|quarter view)\b/i },
  { g: "cam", name: "AnyAngle", when: "moving a picture to a new camera angle from a rough second reference (niche, an edit)", words: /\b(from (above|below|behind|the side)|new angle|different angle|rotate the (camera|view))\b/i },
  { g: "edit", name: "Edit Consistency", when: "edits that keep the picture lined up with the original", words: /\b(keep (the )?(same|everything|it)|same (person|face|character|subject)|consisten(t|cy))\b/i },
  { g: "edit", name: "Outpaint", when: "extending a picture past its edges", words: /\b(outpaint|extend (the )?(picture|image|background|canvas)|zoom out|widen)\b/i },
  { g: "edit", name: "Object Remover", when: "taking a highlighted object out of a picture", words: /\b(remove (the|this|that|an?)|erase|get rid of|take out)\b/i }
];
var GROUPS = [
  { v: "art", label: "Art styles" }, { v: "photo", label: "Photo looks" }, { v: "cam", label: "Camera angles" }, { v: "edit", label: "Edit helpers" }
];
var INSTALLED = {}; // every style in the list is on the host (11, validated and test-rendered)
STYLES.forEach(function (x) { INSTALLED[x.name] = true; });
var STYLE_ID = { "Anime": "anime", "Clay Sculpture": "clay-sculpture", "Voxel": "voxel", "Outrun": "outrun", "Dot Film": "dot-film",
  "Natural Exposure": "natural-exposure", "Multiple Angles": "multiple-angles", "AnyAngle": "anyangle", "Edit Consistency": "consistency",
  "Outpaint": "outpaint-v2", "Object Remover": "object-remover" }; // names the agent passes as style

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
    out.fields.push(["image", picture ? "the picture you gave it" : "a picture it draws first with generate_image (one object, plain background)"]);
    out.fields.push(["pipeline_type", has(/\b(detailed|high[- ]res|dense|print)\b/i) ? "1024" : "512 (fastest)"]);
    why.push("You asked for a 3D model, and the 3D tool turns a picture of one object into a .glb file.");
    if (!picture) why.push("There is no picture yet, so the agent draws one first, then passes its file path to the 3D tool.");
    out.note = "Takes about 1–3 minutes once running.";
    return out;
  }
  // video
  if (has(/\b(video|clip|animate|animation|footage|moving|in motion)\b/i)) {
    out.tool = "generate_video";
    out.fields.push(["canvas", has(/\b(vertical|9:16|9x16|tiktok|reel|story|portrait (orientation|format|mode))\b/i) ? "9x16" : has(/\b(square|1:1|1x1)\b/i) ? "1x1" : "16x9"]);
    if (picture || has(/\banimate\b/i)) out.fields.push(["keyframe", picture || has(/\banimate this\b/i) ? "the picture you gave it (first frame)" : "optional"]);
    why.push("You asked for motion, which only the video tool makes: a 5-second clip with sound.");
    why.push("Each clip takes about 2–2.5 hours, so a good agent asks you to confirm before starting one.");
    out.note = "Runs for hours and keeps going if you close your session.";
    return out;
  }
  // upscale
  if (has(/\b(upscale|up-scale|enlarge|higher[- ]res(olution)?|hi[- ]?res|\d ?x (bigger|larger|resolution)|[24]k|sharper|more pixels)\b/i)) {
    out.tool = "upscale_image";
    out.fields.push(["scale", has(/\b(4 ?x|4k|four)\b/i) ? "4" : "2"]);
    out.fields.push(["image", picture ? "the picture you gave it" : "the file from the last generate_image result"]);
    why.push("You asked for a larger or sharper copy, which is what the upscaler adds; the original stays as it is.");
    out.note = "A new file is written; nothing is overwritten.";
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
    why.push("“" + style.name + "” is a style add-on (LoRA) for Qwen, so a style means the Qwen model. If you say “use H3”, the style is dropped and the result tells you.");
    if (styles.length > 1) why.push("Several styles matched; the agent picks the closest (here “" + style.name + "”) and can mention the others.");
    if (textInImg) why.push("There is wording to draw, which H3 does best. Redo it with H3 if the lettering looks off.");
  } else if (textInImg && !fast) {
    model = "h3"; why.push("The picture contains wording, and H3 is the best at drawing text correctly.");
  } else if (fast) {
    model = "qwen"; why.push("You want something quick or many options, which is what Qwen is for: about 15 seconds, and light on memory.");
  } else if (hands) {
    model = "h3"; why.push("Hands and feet are hard for every model. H3 may be the best at them (still being tested), so it stays the default; Qwen with a negative prompt is the fallback.");
  } else {
    why.push("Nothing says “quick”, “style”, or “text”, so the default stays: H3, the best quality.");
  }
  out.fields.push(["model", model]);
  if (style) out.fields.push(["style", STYLE_ID[style.name]]);
  if (edit) {
    out.fields.push(["references", picture ? "the picture you gave it" : "the file from the last result"]);
    why.push("You are changing an existing picture, so it is handed back as a reference and the prompt describes only the change.");
    if (model === "qwen") out.fields.push(["reference_mode", "edit"]);
  }
  var w = 1024, h = 1024;
  if (has(/\b(wide|landscape|banner|widescreen|16:9|panorama|header)\b/i)) { w = 1536; h = 1024; }
  else if (has(/\b(portrait (orientation|format|mode)|vertical|9:16|phone wallpaper|tall|story)\b/i)) { w = 1024; h = 1536; }
  out.fields.push(["size", w + " × " + h]);
  out.note = model === "qwen" ? "About 15–20 s once running." : "About 20–35 s once running at this size.";
  return out;
}

function initRouter(root) {
  root.innerHTML =
    '<label class="plabel" for="mr-in" style="display:block;margin-bottom:.35rem">What you tell your agent</label>' +
    '<textarea id="mr-in" class="ta" rows="2" placeholder="e.g. a quick draft of a cozy cabin at dusk" maxlength="300"></textarea>' +
    '<div class="plabel" style="margin:.6rem 0 .35rem">Or try one</div><div class="pick" id="mr-ex"></div>' +
    '<div id="mr-out"></div>' +
    '<div class="foot">This is an illustration. Your AI agent makes the real choice by reading the tool descriptions (shown below); this demo applies the same hints with simple word matching, so a real agent may differ. You can always say it outright: “use Qwen”, “use the anime style”, “redo that with H3”.</div>';
  $("#mr-ex", root).innerHTML = EXAMPLES.map(function (x, i) {
    return '<button type="button" class="chip ex" data-i="' + i + '">' + esc(x.length > 38 ? x.slice(0, 36) + "…" : x) + '</button>';
  }).join("");
  var input = $("#mr-in", root);
  function draw() {
    var d = decide(input.value), out = $("#mr-out", root);
    if (!d) { out.innerHTML = '<div class="tc idle">Type something, or tap an example, to see which tool and settings an agent would likely choose.</div>'; return; }
    out.innerHTML =
      '<div class="tc"><div class="tc-h"><span class="muted small">agent calls</span> <b>' + esc(d.tool) + '</b></div>' +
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
    '<div class="plabel" style="margin-bottom:.35rem">Family</div><div id="ms-g"></div><div id="ms-list" class="cast"></div>' +
    '<div class="lora-demo"><div class="label">What a style add-on does</div>' +
    '<p>The model is a huge set of numbers. A style add-on (a <b>LoRA</b>) is a small extra layer that nudges some of them, a bit like a lens on a camera. It is cheap to add, you can swap it per picture, and a <b>strength</b> sets how hard it pushes.</p>' +
    '<label class="slider">Style strength: <b id="ms-v"></b></label><input type="range" id="ms-r" min="0" max="12" step="1" value="8" aria-label="style strength">' +
    '<div class="lbar"><div class="lb-base"><span>Qwen (the model)</span></div><div class="lb-add" id="ms-bar"><span>style</span></div></div>' +
    '<p id="ms-t" class="small muted"></p></div>';
  function band(s) {
    if (s === 0) return "Off: this is plain Qwen, no style.";
    if (s < 0.4) return "Subtle: a hint of the style; the picture mostly looks like plain Qwen.";
    if (s < 0.7) return "Moderate: clearly in the style but still follows your description closely.";
    if (s <= 1.0) return "As trained: the style as its author intended. This is the usual setting.";
    return "Exaggerated: past what the style was trained for; expect strange shapes and artifacts.";
  }
  function drawScale() {
    $("#ms-v", root).textContent = scale.toFixed(1);
    $("#ms-bar", root).style.width = Math.min(100, scale / 1.2 * 100) + "%";
    $("#ms-bar", root).classList.toggle("hot", scale > 1.0);
    $("#ms-t", root).textContent = band(scale);
  }
  function drawList() {
    $("#ms-g", root).innerHTML = chips(GROUPS, g);
    $("#ms-list", root).innerHTML = STYLES.filter(function (s) { return s.g === g; }).map(function (s) {
      var live = INSTALLED[s.name];
      return '<div class="cast-i"><b>' + esc(s.name) + '</b> ' + badge(live ? "live" : "soon") +
        '<p>Used when you want ' + esc(s.when) + '. <span class="muted small">Passed as <code>style: ' + esc(STYLE_ID[s.name]) + '</code>.</span></p>' +
        '<p class="muted small">Your agent chooses it from wording like “' + esc(sample(s)) + '”.</p></div>';
    }).join("");
  }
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
var LOOP = [
  { t: "Generate", p: "Your agent calls generate_image with your description. The host picks a seed (here 4812) and reports it.", files: [["v1.png", "seed 4812, H3"]],
    a: "generate_image(prompt: “a red fox in a snowy forest, soft morning light”)" },
  { t: "Look", p: "If your model can see pictures, the agent opens v1.png and checks it. If it cannot, you look and tell it what to change.", files: [["v1.png", "seed 4812, H3"]],
    a: "(opens v1.png, sees the fox, but the light is too harsh)" },
  { t: "Edit", p: "The agent hands v1.png back as a reference and describes only the change. A new file is written; v1.png stays exactly as it was.", files: [["v1.png", "seed 4812, H3"], ["v2.png", "edit of v1, H3"]],
    a: "generate_image(prompt: “soften the light, add fog”, references: [v1.png])" },
  { t: "Try variations", p: "Want options? Same words, different seeds, ideally on the fast model. Or keep a seed and change one setting to compare fairly.", files: [["v1.png", "seed 4812, H3"], ["v2.png", "edit of v1, H3"], ["v3.png", "seed 77, Qwen"], ["v4.png", "seed 903, Qwen"]],
    a: "generate_image(model: “qwen”, seed: 77) · generate_image(model: “qwen”, seed: 903)" },
  { t: "Upscale", p: "Happy with v2? Upscale just that one. A new, larger file is saved; the original is untouched.", files: [["v1.png", "seed 4812, H3"], ["v2.png", "edit of v1, H3"], ["v3.png", "seed 77, Qwen"], ["v4.png", "seed 903, Qwen"], ["v2-4x.png", "4× of v2"]],
    a: "upscale_image(image: v2.png, scale: 4)" }
];
function initLoop(root) {
  var i = 0;
  root.innerHTML = '<div class="stages" id="ml-st"></div><div id="ml-body" class="loop-b"></div>' +
    '<div class="pick" style="margin-top:.7rem"><button type="button" class="chip" id="ml-prev">Back</button><button type="button" class="chip on" id="ml-next">Next step</button></div>';
  function draw() {
    $("#ml-st", root).innerHTML = LOOP.map(function (s, k) {
      return '<span class="stage' + (k === i ? " on" : k < i ? " done" : "") + '">' + (k + 1) + " " + esc(s.t) + '</span>';
    }).join("");
    var s = LOOP[i];
    $("#ml-body", root).innerHTML =
      '<p><b>' + esc(s.t) + '</b> ' + (s.soon ? badge("soon") : "") + ' ' + esc(s.p) + '</p>' +
      '<div class="tc"><div class="tc-h"><span class="muted small">the agent does</span></div><code>' + esc(s.a) + '</code></div>' +
      '<div class="files">' + s.files.map(function (f, k) {
        var fresh = k === s.files.length - 1;
        return '<span class="file' + (fresh ? " new" : "") + '"><b>' + esc(f[0]) + '</b><small>' + esc(f[1]) + '</small></span>';
      }).join("") + '</div>';
    $("#ml-prev", root).disabled = i === 0;
    $("#ml-next", root).textContent = i === LOOP.length - 1 ? "Start over" : "Next step";
  }
  $("#ml-prev", root).addEventListener("click", function () { if (i > 0) { i--; draw(); } });
  $("#ml-next", root).addEventListener("click", function () { i = i === LOOP.length - 1 ? 0 : i + 1; draw(); });
  draw();
}

// ───────────────────────── 5. taking turns ─────────────────────────
// Same rule as the services: of the queued jobs, the one whose owner was served
// longest ago goes next; queue order breaks ties. Each person may have 8 queued or running.
var PEOPLE = { P: { name: "Phil", color: "#d55181" }, Y: { name: "You", color: "#3987e5" }, S: { name: "Sam", color: "#0ca30c" } };
function initTurns(root) {
  var queue, running, served, n, nextId;
  function reset() { queue = []; running = null; served = {}; n = 0; nextId = 1; log = "Phil’s pipeline has just started."; add("P", 6); runNext(true); }
  var log = "";
  function count(who) { return queue.filter(function (j) { return j.who === who; }).length + (running && running.who === who ? 1 : 0); }
  function add(who, k) {
    var added = 0;
    for (var i = 0; i < k; i++) { if (count(who) >= 8) break; queue.push({ id: nextId++, who: who }); added++; }
    if (who !== "P" || k !== 6) log = added < k ? PEOPLE[who].name + " already has 8 jobs queued or running, so the rest are refused." : PEOPLE[who].name + " adds " + (added > 1 ? added + " jobs" : "a job") + ".";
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
    if (!quiet) log = PEOPLE[nxt.who].name + "’s job starts. It was the next in turn, not the next in line.";
  }
  function pill(j, extra) {
    var p = PEOPLE[j.who];
    return '<span class="qc ' + (extra || "") + '" style="--c:' + p.color + '"><i></i>' + esc(p.name) + '</span>';
  }
  root.innerHTML =
    '<div class="pick"><button type="button" class="chip" data-a="P">Phil adds 6 jobs</button><button type="button" class="chip on" data-a="Y">Add my job</button>' +
    '<button type="button" class="chip" data-a="S">Add Sam’s job</button><button type="button" class="chip" data-a="run">Finish the running job</button>' +
    '<button type="button" class="chip" data-a="reset">Reset</button></div>' +
    '<div class="turns"><div><div class="label">Running now</div><div id="mt2-run"></div></div>' +
    '<div><div class="label">Next up, in turn order</div><div id="mt2-q" class="qline"></div></div></div>' +
    '<p id="mt2-log" class="small" style="margin-top:.7rem"></p>' +
    '<div class="foot">Without turn-taking, “my job” would wait behind all of Phil’s. With it, it waits for the running job and at most one job per other person. Each person can have up to 8 jobs queued or running; the line itself has no limit. Chat messages are separate: a chat request waits at most for the one job already running.</div>';
  function draw() {
    $("#mt2-run", root).innerHTML = running ? pill(running, "run") : '<span class="muted small">nothing running</span>';
    var o = order();
    $("#mt2-q", root).innerHTML = o.length ? o.map(function (j, i) { return pill(j) + (i < o.length - 1 ? '<em>›</em>' : ""); }).join("") : '<span class="muted small">empty</span>';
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
var PIPES = {
  prop: { label: "Prop → 3D", steps: [
    ["generate_image", "“Single game prop, a crowbar, worn blue paint, three-quarter view, plain white background”", "A clean picture of one object on white."],
    ["generate_3d", "image: the file from step 1 · pipeline_type 512", "A textured .glb in about a minute. No need for the agent to look at the picture; it only passes the path."]
  ] },
  clip: { label: "Picture → clip", steps: [
    ["generate_image", "your scene, 16:9", "Find a frame you like first: cheap and fast to iterate."],
    ["generate_video", "keyframe: the file from step 1 · “camera slowly pushes in, waves roll across the shore”", "A 5-second clip that starts from your picture. About 2.5 hours, so the agent asks first."]
  ] },
  polish: { label: "Draft → polish", steps: [
    ["generate_image", "model: qwen · three drafts with different seeds", "About 15 s each: pick your favourite composition."],
    ["generate_image", "model: h3 · same prompt, the seed of your favourite", "The same idea, redrawn with the best quality."],
    ["upscale_image", "scale: 4", "A large print-ready version; the originals stay."]
  ] }
};
function initPipes(root) {
  var cur = "prop";
  root.innerHTML = '<div id="mp-c"></div><ol class="pipe" id="mp-s"></ol>';
  function draw() {
    $("#mp-c", root).innerHTML = chips(Object.keys(PIPES).map(function (k) { return { v: k, label: PIPES[k].label }; }), cur);
    $("#mp-s", root).innerHTML = PIPES[cur].steps.map(function (s) {
      return '<li><b>' + esc(s[0]) + '</b><code>' + esc(s[1]) + '</code><span>' + esc(s[2]) + '</span></li>';
    }).join("");
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    cur = b.dataset.v; draw();
  });
  draw();
}

var JOBSTEPS = [
  ["Agent calls a tool", "You ask in plain words, for example “draw a lighthouse at dusk”. Your agent reads the tool descriptions and calls the one that fits, with a size, a model and a seed. Your key is checked here: restricted tools need a key that was given them."],
  ["Job joins the line", "The job is added to that tool’s own line. Lines are fair between people: whoever was served least recently goes next, so one person with many jobs cannot block everyone else. You can have 8 image jobs, 8 3D jobs or 2 video jobs waiting at once."],
  ["Memory is set aside", "The router reserves memory for the job (an H3 image about 52 GB, Qwen about 11 GB, video about 92 GB). Idle chat models are stopped if they are in the way. A chat message that arrived earlier still goes first."],
  ["The Mac generates", "The host draws the picture, renders the clip or builds the model. Typical times: an image 15–35 seconds, 3D one to three minutes, video a couple of hours."],
  ["File lands on your computer", "Your agent downloads the finished file into your project folder and tells you where it is."]
];
function initSteps(root) {
  var cur = 0;
  function draw() {
    root.innerHTML = '<div class="stages" style="margin-top:.8rem">' + JOBSTEPS.map(function (s, k) {
      return '<button type="button" class="stage' + (k === cur ? " on" : k < cur ? " done" : "") + '" data-k="' + k + '" aria-pressed="' + (k === cur) + '">' + (k + 1) + " " + esc(s[0]) + '</button>';
    }).join("") + '</div><div class="explain"><h3>' + (cur + 1) + ". " + esc(JOBSTEPS[cur][0]) + '</h3><p>' + esc(JOBSTEPS[cur][1]) + '</p></div>';
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".stage"); if (!b) return;
    cur = +b.dataset.k; draw();
  });
  draw();
}

var started = false;
window.MtplxMedia = {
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
})();
