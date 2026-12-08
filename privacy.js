/* "Privacy" tab: how the host protects prompts and generated files.
   Mirrors mtplx-host/SECURITY.md (the technical version) and mtplx_vault.py;
   if the scheme changes, update both and the numbers below (48 h, 1 h).
   Background chat jobs (mtplx_chatjobs.py) use the same vault and the 48 h cap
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
var L = window.MtplxI18n.L;
// Read an [English, 中文] pair NOW (at draw time), so a language switch re-renders it.
var T = function (v) { return L(v[0], v[1]); };

var STEPS = [
  { name: ["You send it", "你发出它"], lock: "open",
    t: ["You ask for a picture, video or 3D model", "你要一张图、一段视频或一个 3D 模型"],
    p: ["Your agent sends the request with your key. The host checks your key and keeps only the public half of a key pair made from it. Nothing is locked yet, because the host has to read the prompt to make the picture.",
        "你的代理带着你的密钥发出请求。主机检查你的密钥,只保存由它派生出的一对密钥中的公钥。还没有任何东西被加锁,因为主机得读提示词才能画图。"],
    files: [["job.json", ["prompt, key name, size, seed", "提示词、密钥名、尺寸、种子"], false], ["refs/photo.png", ["a picture you attached", "你附上的图片"], false]] },
  { name: ["It waits and runs", "它等待并运行"], lock: "open",
    t: ["The job waits its turn, then the Mac makes it", "任务轮到之后再由 Mac 生成"],
    p: ["This is the one stage where your prompt and any pictures you attached sit on the host as ordinary files, in a folder only the host’s own account can open. The program making the result has to read them. It is the shortest stage: seconds for an image, a couple of hours for video.",
        "这是唯一一个你的提示词和附图以普通文件形式躺在主机上的阶段,在一个只有主机自己的账户能打开的文件夹里。生成结果的程序必须读到它们。这是最短的阶段:图像几秒,视频几个小时。"],
    files: [["job.json", ["prompt, key name, size, seed", "提示词、密钥名、尺寸、种子"], false], ["refs/photo.png", ["a picture you attached", "你附上的图片"], false]] },
  { name: ["It finishes", "它完成"], lock: "sealed",
    t: ["The moment it finishes, everything is sealed", "完成的那一刻,一切都被加锁封存"],
    p: ["The host locks your prompt, your attached pictures and the result with the public half of your key pair, then deletes the plain copies. Locking needs only the public half, so the host no longer holds anything that can unlock the job. The admin key cannot open it either.",
        "主机用你密钥对的公钥把你的提示词、附图和结果都锁上,然后删掉明文副本。加锁只需要公钥,所以主机不再持有能解开这个任务的任何东西。管理员密钥也打不开。"],
    files: [["job.json", ["only: id, status, who owns it (a name), times, model, size, seed", "只有:id、状态、所有者(名字)、时间、模型、尺寸、种子"], false], ["output.png.sealed", ["your result, locked", "你的结果,已加锁"], true], ["refs/photo.png.sealed", ["your attached picture, locked", "你的附图,已加锁"], true]] },
  { name: ["You download it", "你下载它"], lock: "sealed",
    t: ["Your agent fetches the result with your key", "你的代理用你的密钥取回结果"],
    p: ["Your key rebuilds the private half for a moment, the host unlocks the file in memory and sends it to you. Nothing unlocked is written back to disk. The first download starts a one-hour clock.",
        "你的密钥短暂地重建出私钥,主机在内存里解锁文件并发给你。解锁的内容不回写磁盘。第一次下载启动一小时的倒计时。"],
    files: [["output.png.sealed", ["still locked on disk", "仍在磁盘上锁定"], true], ["job.json", ["now also records when you downloaded it", "现在还记录了你下载它的时间"], false]] },
  { name: ["It is deleted", "它被删除"], lock: "gone",
    t: ["One hour after you download it, or 48 hours after it finished", "你下载后一小时,或完成后 48 小时"],
    p: ["Whichever comes first, the whole folder is deleted. A job you never download is deleted after 48 hours. Save what you want to keep on your own computer, which your agent does for you when it downloads.",
        "以先到者为准,整个文件夹被删除。从没下载过的任务在 48 小时后删除。想留的东西保存到自己的电脑上——你的代理下载时就会替你存好。"],
    files: [] }
];

function initFollow(root) {
  var cur = 0;
  function draw() {
    var s = STEPS[cur];
    var lockTxt = s.lock === "open" ? L("Readable by the host’s account", "主机账户可读") : s.lock === "sealed" ? L("Locked: only your key opens it", "已上锁:只有你的密钥能打开") : L("Gone", "已删除");
    root.innerHTML =
      '<div class="stages" role="group" aria-label="' + esc(L("Steps in a job", "任务的各个步骤")) + '">' + STEPS.map(function (x, k) {
        return '<button type="button" class="stage' + (k === cur ? " on" : k < cur ? " done" : "") + '" data-k="' + k + '" aria-pressed="' + (k === cur) + '">' + (k + 1) + " " + esc(T(x.name)) + '</button>';
      }).join("") + '</div>' +
      '<div class="explain"><h3>' + (cur + 1) + ". " + esc(T(s.t)) + '</h3><p>' + esc(T(s.p)) + '</p>' +
      '<p style="margin-top:.5rem"><span class="bd ' + (s.lock === "sealed" ? "live" : s.lock === "open" ? "soon" : "live") + '">' + esc(lockTxt) + '</span></p>' +
      (s.files.length ? '<div class="files">' + s.files.map(function (f) {
        return '<span class="file"><b>' + (f[2] ? "🔒 " : "") + esc(f[0]) + '</b><small>' + esc(T(f[1])) + '</small></span>';
      }).join("") + '</div>' : '<p class="muted small" style="margin-top:.6rem">' + esc(L("Nothing left in that folder.", "那个文件夹里什么都不剩了。")) + '</p>') +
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
window.MtplxPrivacy = api;

// Language switch: swap the container for a fresh empty one (cloneNode(false)
// keeps the id, drops the children AND the click listener bound on it, so it
// never double-binds), reset the guard, and rebuild now if this tab is on
// screen. If it is hidden, the next showTab() call to start() rebuilds it.
MtplxI18n.onChange(function () {
  var old = document.getElementById("privacy-follow");
  if (old) old.parentNode.replaceChild(old.cloneNode(false), old);
  started = false;
  var p = document.getElementById("panel-privacy");
  if (p && !p.hidden) api.start();
});
})();
