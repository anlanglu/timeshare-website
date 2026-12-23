/* "Privacy" tab: how the host protects prompts and generated files.
   Mirrors local-ai-host/SECURITY.md (the technical version) and local_ai_vault.py;
   if the scheme changes, update both and the numbers below (48 h, 1 h).
   Background chat jobs (local_ai_chatjobs.py) use the same vault and the 48 h cap
   but no 1 h post-download clock; the Privacy tab text in index.html says so.
   Started lazily by index.html the first time the tab is opened.
   i18n: translatable table fields are [English, 中文] pairs read at draw time
   via T(); inline strings use L() directly (see i18n.js). */
(function () {
"use strict";
var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) {
  return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
};
var L = window.LocalAiI18n.L;
// Read an [English, 中文] pair NOW (at draw time), so a language switch re-renders it.
var T = function (v) { return L(v[0], v[1]); };

var STEPS = [
  { name: ["You Send It", "提交请求"], lock: "open",
    t: ["You ask for a picture, video or 3D model", "你请智能体生成一张图片、一段视频或一个 3D 模型"],
    p: ["Your agent sends the request with your key. The host checks your key and keeps only the public half of a key pair made from it. Nothing is locked yet, because the host has to read the prompt to make the picture.",
        "智能体带着你的密钥发出请求。主机验证密钥后，只保存由它生成的一对密钥中的公钥。此时还没有加密任何内容，因为主机需要读取提示词才能生成图片。"],
    files: [["job.json", ["prompt, key name, size, seed", "提示词、密钥名称、尺寸、种子"], false], ["refs/photo.png", ["a picture you attached", "你附上的图片"], false]] },
  { name: ["It Waits and Runs", "排队与生成"], lock: "open",
    t: ["The job waits its turn, then the Mac makes it", "任务排队等候，轮到后由 Mac 生成"],
    p: ["This is the only stage where your prompt and attached pictures are ordinary files (in a folder only the host’s account can open), because the program making the result has to read them. It lasts from seconds (an image) to hours (a video). A video also keeps its unfinished work there, so it can step aside for someone’s chat and carry on; that copy is deleted when the job ends.",
        "只有在这个阶段，你的提示词和附图才是普通文件（放在只有主机账户能打开的文件夹里），因为生成结果的程序必须读到它们。这个阶段从几秒（图片）到几小时（视频）不等。视频还会把未完成的中间结果存在这里，以便给别人的聊天让路、之后接着做；任务结束时这份副本会被删除。"],
    files: [["job.json", ["prompt, key name, size, seed", "提示词、密钥名、尺寸、种子"], false], ["refs/photo.png", ["a picture you attached", "你附上的图片"], false], ["resume/rows-3.safetensors", ["a video’s unfinished work, until the job ends", "视频未完成的中间结果，任务结束即删除"], false]] },
  { name: ["It Finishes", "任务完成"], lock: "sealed",
    t: ["The Moment It Finishes, Everything Is Sealed", "完成的那一刻，所有内容立即加密"],
    p: ["The host locks your prompt, pictures and result with the public half of your key pair, then deletes the plain copies. Locking needs only the public half, so nothing left on the host can unlock the job, not even the admin key.",
        "主机用你密钥对中的公钥加密提示词、图片和结果，然后删除未加密的副本。加密只需要公钥，所以主机上没有任何东西能解开这个任务，管理员密钥也不行。"],
    files: [["job.json", ["only: id, status, who owns it (a name), times, model, size, seed", "只剩：ID、状态、所有者（名称）、时间、模型、尺寸、种子"], false], ["output.png.sealed", ["your result, locked", "你的结果（已加密）"], true], ["refs/photo.png.sealed", ["your attached picture, locked", "你的附图（已加密）"], true]] },
  { name: ["You Download It", "下载结果"], lock: "sealed",
    t: ["Your agent fetches the result with your key", "智能体用你的密钥取回结果"],
    p: ["Your key rebuilds the private half for a moment, the host unlocks the file in memory and sends it to you. Nothing unlocked is written back to disk. The first download starts a one-hour clock.",
        "你的密钥临时重建出私钥，主机在内存中解密文件并发送给你。解密后的内容不会写回硬盘。第一次下载后，开始一小时倒计时。"],
    files: [["output.png.sealed", ["still locked on disk", "仍以加密形式存放在硬盘上"], true], ["job.json", ["now also records when you downloaded it", "另外记录了你的下载时间"], false]] },
  { name: ["It Is Deleted", "删除"], lock: "gone",
    t: ["One hour after you download it, or 48 hours after it finished", "下载一小时后，或完成 48 小时后"],
    p: ["Whichever comes first, the whole folder is deleted. A job you never download is deleted after 48 hours. Save what you want to keep on your own computer, which your agent does for you when it downloads.",
        "以先到者为准，整个文件夹都会被删除。从未下载的任务会在 48 小时后删除。想保留的内容请存到自己的电脑上；智能体下载时会自动帮你保存。"],
    files: [] }
];

function initFollow(root) {
  var cur = 0;
  function draw() {
    var s = STEPS[cur];
    var lockTxt = s.lock === "open" ? L("Readable by the host’s account", "主机账户可读取") : s.lock === "sealed" ? L("Locked: only your key opens it", "已加密：只有你的密钥能打开") : L("Gone", "已删除");
    root.innerHTML =
      '<div class="stages" role="group" aria-label="' + esc(L("Steps in a Job", "任务的各个阶段")) + '">' + STEPS.map(function (x, k) {
        return '<button type="button" class="stage' + (k === cur ? " on" : k < cur ? " done" : "") + '" data-k="' + k + '" aria-pressed="' + (k === cur) + '">' + (k + 1) + " " + esc(T(x.name)) + '</button>';
      }).join("") + '</div>' +
      '<div class="explain"><h3>' + (cur + 1) + ". " + esc(T(s.t)) + '</h3><p>' + esc(T(s.p)) + '</p>' +
      '<p style="margin-top:.5rem"><span class="bd ' + (s.lock === "sealed" ? "live" : s.lock === "open" ? "soon" : "live") + '">' + esc(lockTxt) + '</span></p>' +
      (s.files.length ? '<div class="files">' + s.files.map(function (f) {
        return '<span class="file"><b>' + (f[2] ? "🔒 " : "") + esc(f[0]) + '</b><small>' + esc(T(f[1])) + '</small></span>';
      }).join("") + '</div>' : '<p class="muted small" style="margin-top:.6rem">' + esc(L("Nothing left in that folder.", "文件夹里已经什么都不剩了。")) + '</p>') +
      '</div>';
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
    initFollow($("#privacy-follow"));
  }
};
window.LocalAiPrivacy = api;

// Language switch: swap the container for a fresh empty one (cloneNode(false)
// keeps the id, drops the children AND the click listener bound on it, so it
// never double-binds), reset the guard, and rebuild now if this tab is on
// screen. If it is hidden, the next showTab() call to start() rebuilds it.
LocalAiI18n.onChange(function () {
  var old = document.getElementById("privacy-follow");
  if (old) old.parentNode.replaceChild(old.cloneNode(false), old);
  started = false;
  var p = document.getElementById("panel-privacy");
  if (p && !p.hidden) api.start();
});
})();
