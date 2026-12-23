/* i18n.js — English/中文 for the whole site. Load it FIRST (in <head>, before
   usage.js / learn.js / media.js / privacy.js / chat.js and the inline script):
   it sets <html lang> at parse time so paired text never flashes the wrong
   language.

   How a string gets translated
   - Paired markup (anything with children):
       <span data-lang="en">English</span><span data-lang="zh">中文</span>
     Works for blocks too (<p>, <div>, <li>, <h2>, <td> …). app.css hides the
     inactive side; the shown side keeps its own display, so flex/grid and the
     responsive .long/.short tab rules compose with it. Inside <td> of an .rt
     table, prefer paired spans INSIDE one cell (paired <td>s would double the
     column count on desktop).
   - Plain-text elements, <option> and <title>: data-en="…" data-zh="…"
     attributes — this file sets their textContent.
   - Attributes: data-en-title/data-zh-title (title), data-en-ph/data-zh-ph
     (placeholder), data-en-aria/data-zh-aria (aria-label), data-en-label/
     data-zh-label (data-label, which drives the stacked .rt table cards),
     data-en-tip/data-zh-tip (data-tip: the hover/tap bubble, "Title|Body").
   - JS-built strings: L("English", "中文") (window.L, or the local alias
     var L = LocalAiI18n.L at the top of an IIFE). Data values (model names,
     user initials, numbers, model output) are NOT translated.
   - Re-rendering after a switch: LocalAiI18n.onChange(fn) — fn(lang) runs after
     every switch; re-render whatever fn built (or just re-run the builder).

   The language lives in localStorage as "mtplx-lang" ("en"|"zh"). First visit:
   the browser language decides (zh* → 中文, everything else → English); a
   manual switch is remembered.

   The toggle button: drop <span class="lang-slot"></span> wherever the button
   should sit (site header, chat sidebar). A page with no slot gets one small
   fixed button in the top-right corner (that is stats.html's case). */
(function () {
  "use strict";
  var KEY = "mtplx-lang";

  function stored() {
    try { var v = localStorage.getItem(KEY); return (v === "en" || v === "zh") ? v : null; }
    catch (e) { return null; }
  }
  function detect() {
    var n = "en";
    try { n = String(navigator.language || navigator.userLanguage || "en").toLowerCase(); } catch (e) {}
    return n.indexOf("zh") === 0 ? "zh" : "en";
  }

  var lang = stored() || detect();
  var listeners = [];
  var buttons = [];

  function isZh() { return lang === "zh"; }
  function L(en, zh) { return isZh() ? zh : en; }

  function applyAttrs() {
    document.documentElement.lang = isZh() ? "zh-Hans" : "en";
    var els, el, v, i, j;
    els = document.querySelectorAll("[data-en],[data-zh]");
    for (i = 0; i < els.length; i++) {
      el = els[i];
      v = isZh() ? el.getAttribute("data-zh") : el.getAttribute("data-en");
      if (v != null && el.textContent !== v) el.textContent = v;
    }
    var pairs = [
      ["data-en-title", "data-zh-title", "title"],
      ["data-en-ph", "data-zh-ph", "placeholder"],
      ["data-en-aria", "data-zh-aria", "aria-label"],
      ["data-en-label", "data-zh-label", "data-label"],
      ["data-en-tip", "data-zh-tip", "data-tip"]          // the hover/tap bubble ("Title|Body", usage.js)
    ];
    for (i = 0; i < pairs.length; i++) {
      els = document.querySelectorAll("[" + pairs[i][0] + "],[" + pairs[i][1] + "]");
      for (j = 0; j < els.length; j++) {
        el = els[j];
        v = isZh() ? el.getAttribute(pairs[i][1]) : el.getAttribute(pairs[i][0]);
        if (v != null) el.setAttribute(pairs[i][2], v);
      }
    }
  }

  function paintButton(b) {
    b.textContent = isZh() ? "EN" : "中文";
    b.title = isZh() ? "Switch to English" : "切换为中文";
    b.setAttribute("aria-label", b.title);
  }
  function makeButton(floating) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "btn small lang-btn" + (floating ? " lang-float" : "");
    paintButton(b);
    b.addEventListener("click", function () { api.toggle(); });
    return b;
  }
  function mountButtons() {
    var slots = document.querySelectorAll(".lang-slot");
    for (var i = 0; i < slots.length; i++) {
      buttons.push(makeButton(false));
      slots[i].appendChild(buttons[buttons.length - 1]);
    }
    if (!slots.length && !buttons.length) {
      buttons.push(makeButton(true));
      document.body.appendChild(buttons[0]);
    }
  }

  function fire() {
    applyAttrs();
    for (var i = 0; i < buttons.length; i++) paintButton(buttons[i]);
    for (var j = 0; j < listeners.length; j++) { try { listeners[j](lang); } catch (e) {} }
    try { document.dispatchEvent(new CustomEvent("mtplx-lang", { detail: { lang: lang } })); } catch (e) {}
  }

  var api = {
    lang: function () { return lang; },
    isZh: isZh,
    L: L,
    set: function (l) {
      l = (l === "zh") ? "zh" : "en";
      if (l === lang) return;
      lang = l;
      try { localStorage.setItem(KEY, lang); } catch (e) {}
      fire();
    },
    toggle: function () { api.set(isZh() ? "en" : "zh"); },
    onChange: function (fn) {
      listeners.push(fn);
      return function () { var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
    }
  };
  window.LocalAiI18n = api;
  window.L = L;

  /* <html lang> immediately (this file is in <head>); the DOM work waits. */
  document.documentElement.lang = isZh() ? "zh-Hans" : "en";
  function boot() { applyAttrs(); mountButtons(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
