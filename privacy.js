/* "Privacy" tab: how the host protects prompts and generated files.
   Mirrors mtplx-host/SECURITY.md (the technical version) and mtplx_vault.py;
   if the scheme changes, update both and the numbers below (48 h, 1 h).
   Background chat jobs (mtplx_chatjobs.py) use the same vault and the 48 h cap
   but no 1 h post-download clock; the Privacy tab text in index.html says so.
   Started lazily by index.html the first time the tab is opened. */
(function () {
"use strict";
var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) {
  return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
};

var STEPS = [
  { name: "You send it", lock: "open",
    t: "You ask for a picture, video or 3D model",
    p: "Your agent sends the request with your key. The host checks your key and keeps only the public half of a key pair made from it. Nothing is locked yet, because the host has to read the prompt to make the picture.",
    files: [["job.json", "prompt, key name, size, seed", false], ["refs/photo.png", "a picture you attached", false]] },
  { name: "It waits and runs", lock: "open",
    t: "The job waits its turn, then the Mac makes it",
    p: "This is the one stage where your prompt and any pictures you attached sit on the host as ordinary files, in a folder only the host’s own account can open. The program making the result has to read them. It is the shortest stage: seconds for an image, a couple of hours for video.",
    files: [["job.json", "prompt, key name, size, seed", false], ["refs/photo.png", "a picture you attached", false]] },
  { name: "It finishes", lock: "sealed",
    t: "The moment it finishes, everything is sealed",
    p: "The host locks your prompt, your attached pictures and the result with the public half of your key pair, then deletes the plain copies. Locking needs only the public half, so the host no longer holds anything that can unlock the job. The admin key cannot open it either.",
    files: [["job.json", "only: id, status, who owns it (a name), times, model, size, seed", false], ["output.png.sealed", "your result, locked", true], ["refs/photo.png.sealed", "your attached picture, locked", true]] },
  { name: "You download it", lock: "sealed",
    t: "Your agent fetches the result with your key",
    p: "Your key rebuilds the private half for a moment, the host unlocks the file in memory and sends it to you. Nothing unlocked is written back to disk. The first download starts a one-hour clock.",
    files: [["output.png.sealed", "still locked on disk", true], ["job.json", "now also records when you downloaded it", false]] },
  { name: "It is deleted", lock: "gone",
    t: "One hour after you download it, or 48 hours after it finished",
    p: "Whichever comes first, the whole folder is deleted. A job you never download is deleted after 48 hours. Save what you want to keep on your own computer, which your agent does for you when it downloads.",
    files: [] }
];

function initFollow(root) {
  var cur = 0;
  function draw() {
    var s = STEPS[cur];
    var lockTxt = s.lock === "open" ? "Readable by the host’s account" : s.lock === "sealed" ? "Locked: only your key opens it" : "Gone";
    root.innerHTML =
      '<div class="stages" role="group" aria-label="Steps in a job">' + STEPS.map(function (x, k) {
        return '<button type="button" class="stage' + (k === cur ? " on" : k < cur ? " done" : "") + '" data-k="' + k + '" aria-pressed="' + (k === cur) + '">' + (k + 1) + " " + esc(x.name) + '</button>';
      }).join("") + '</div>' +
      '<div class="explain"><h3>' + (cur + 1) + ". " + esc(s.t) + '</h3><p>' + esc(s.p) + '</p>' +
      '<p style="margin-top:.5rem"><span class="bd ' + (s.lock === "sealed" ? "live" : s.lock === "open" ? "soon" : "live") + '">' + lockTxt + '</span></p>' +
      (s.files.length ? '<div class="files">' + s.files.map(function (f) {
        return '<span class="file"><b>' + (f[2] ? "🔒 " : "") + esc(f[0]) + '</b><small>' + esc(f[1]) + '</small></span>';
      }).join("") + '</div>' : '<p class="muted small" style="margin-top:.6rem">Nothing left in that folder.</p>') +
      '</div>';
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest(".stage"); if (!b) return;
    cur = +b.dataset.k; draw();
  });
  draw();
}

var started = false;
window.MtplxPrivacy = {
  start: function () {
    if (started) return; started = true;
    initFollow($("#privacy-follow"));
  }
};
})();
