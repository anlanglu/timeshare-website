# TimeShare Website

Static frontend for the Local AI server status page. This repo contains only
what gets served; the backend (router, model servers, generator scripts)
lives in `~/repos/local-ai-host`.

## Files

- `index.html` — the status page: six tabs (Live Status, Usage Stats, Client
  Setup, How It Works, Media Tools, Privacy & Security) in one document. Polls `status.json` every 30 s; the Usage tab is
  rendered in place (no iframe) and loads `stats.json` the first time it is
  opened. The chosen tab is kept in the URL hash (`#usage`, `#setup`, `#how`, `#media`, `#privacy`).
- `i18n.js` — the EN/中文 language toggle (loaded first on every page). See
  "Language" below.
- `app.css` — the one stylesheet for every tab. Start here for look and feel.
  Look (2026-12-12): Apple's Human Interface Guidelines, like the chat. Its `:root` has the colours in
  dark and light (the device's setting picks): Apple's system colours, cards on the grouped page
  colour, and the chart colours as a light and a dark step of each model's hue (both validated on the
  card colour; see the comment). Scripts use these variables, never hex, so charts follow the mode.
  The tabs are a segmented control on a glass bar; buttons are capsules; labels and column names are
  not upper-cased. Wording follows the Apple Style Guide (title case for headings, tabs, buttons,
  labels and column names; contractions). `app.css` and the scripts carry `?v=` like the chat.
  Phone rules: nothing may be wider than the screen (grids use `minmax(0, ..)`,
  code blocks wrap), and tables marked `class="rt"` become stacked cards under
  640 px (each cell needs a `data-label`).
- `usage.js` — renders `stats.json` into an element (`LocalAiUsage.start(el)`).
  It is hand-written, not generated: commit changes from any computer and the
  host's sync job picks them up.
- `learn.js` — the interactive explainers in the "How it works" tab (memory
  budget game, request stepper, conversation cost and reading-time calculators).
  Their numbers are copied from the host's model configs and the 2026-12-02
  benchmark, so update the tables at the top if those change.
- `media.js` — the interactive explainers in the "Images, video & 3D" tab (tool
  picker with wait and memory estimates, a which-model-would-the-agent-pick demo,
  the planned LoRA styles, edit-loop stepper, fair-turns queue demo, pipelines).
  Numbers come from the services' `LEASE_GB` and `benchmark/results/`; tools and
  the upscaler and all 11 catalog styles are live; the style list (`STYLES`/`STYLE_ID`) and upscaler numbers mirror the host README and `/v1/capabilities`, so edit them when the catalog changes (a "coming soon" tag is `badge("soon")`).
- `stats.html` — the same Usage view as a standalone page (kept so old links
  work). It only wires `app.css` and `usage.js` together.
- `chat.html`, `chat.js`, `chat.css` — the browser chat: sign in with a Local AI key,
  talk to the models your key allows, chats saved in that browser, or, with the person's
  own home base, there: the browser then keeps two days ("two days here, the rest at home" in
  `chat.js`; the iPhone app does the same, `TwoDays.swift`).
  Look (2026-12-12): Apple's Human Interface Guidelines and Style Guide. `chat.css` sets its
  own colours (Apple's neutral system colours, light and dark by the device's setting; `app.css`
  has the same ones for the other tabs), glass only on the top bar and message field (the chat
  scrolls under them: `chat.js` keeps `--head-h`/`--comp-h` set to their heights), capsule
  controls, switches, and Settings as a sheet of grouped rows. On phones the chat list is its
  own screen and a chat slides in over it (Back); swipe a chat left for Pin, Rename and
  Delete. Wording: title case for buttons, tabs, titles and switch rows; sentence case for
  everything else; contractions; no period after a fragment ("Copied"); schedules in words
  ("every day at 6:27 AM", `whenText`). app.css already has a `.sw` class (chart swatches),
  so the switches are `label.check.toggle`.
  Settings is one page per kind of setting (Chats, Tools, Memory, Home Base, Schedules, Notifications,
  Key), the same pages in the same order as in the iPhone app: a list beside the page, or on a phone the
  list first. Only what counts for every chat goes there. What is one chat's own (model, effort,
  instructions) is at the top of that chat.
  Keys come from the host's owner: an invite link (Settings → Key → Invite) gives whoever opens it first a
  key made in their own browser. The owner sees the list of keys there, turns them off, changes what they
  may use, removes them, and reads reports about friends' messages. Everyone can delete their own key.
  Only where a host lets strangers ask (not ours): "Request one" makes the key in the browser and sends the host only its
  SHA-256, a name and a note; an approver (a key marked so on the host) approves it in
  Settings → Key after comparing a check code, and the page signs in. Settings → Key also
  replaces a key (a new one made in the browser; the host swaps the hash, the home base and
  this browser's own data follow). Both save the new key in `localStorage` before asking the
  host (`mtplx.keyreq`, `mtplx.keyreplace`), so a lost answer never loses a key: a request is
  sent again with the same key, and a replacement is settled by asking whether the new key
  works. See "Keys" in the header of `chat.js` and
  `local-ai-host/local_ai_keys.py`. Replies
  stream straight from the router (which allows this site's origin through CORS,
  `CORS_ORIGINS` in `local-ai-router.py`) and run as resumable chats, so a reply
  survives a phone going to sleep. Model output is rendered by a small Markdown
  renderer that escapes everything first; the page's CSP blocks inline script.
  Chats can be renamed in the list (✎, or double-click the name) and pinned (the pin button:
  pinned chats come first, under "Pinned"); a renamed or pinned chat otherwise keeps its place
  (the list is ordered by the last message), and both sync through the home base.
  Long conversations are compacted in the background: the page starts a summary job on
  the host (`POST /v1/chat/jobs`), never waits for it, and then sends the summary plus
  the newest messages. The full chat stays in the browser, or on the home base.
  Several tabs share one stored chat list: each save merges what another tab stored, and
  deleted chats are remembered (`mtplx.chat.gone.<tag>`) so a merge never brings one back. A
  plain reply that was being written when the page closed is saved as it streams and, if this
  device started it, picked up again at the next start by its resume id. Memory and schedule
  tags count only outside code, at the start of a line or the end of the reply.
  Memory and the home base (both opt-in, in Settings): a short profile and project notes,
  kept in the browser or on the person's own home base (`local-ai-assist.py` in the client
  repo; how-to in its `MEMORY_AND_SCHEDULES.md`). A chat's memory is rendered once when it
  starts (`conv.memory`), so the host's prompt cache keeps working. With a home base, chats
  sync to it, schedules can be added there, and a reply being written on one device can be
  followed on another. The CSP's `connect-src` allows `https://*.ts.net` for home bases.
  With a home base and Tools on, the agent can suggest schedules: the host gives it
  schedule tools and returns what it asked for, and the page shows each suggestion with its
  task and Add / Skip; nothing is set up until the person presses Add, then Undo (see
  "Schedules" in the header of `chat.js`). With Tools off, or no home base, the model is told
  it cannot schedule and how to. Old replies' `<schedule>` tags are only hidden.
  Each schedule's results go to a chat the person picks in Settings
  (one made from a chat picks that chat), or a new chat each run.
  A Mac home base can also run a browser for the agent (Settings → Home base → Browser):
  `/browser/mcp` on the home base, added to Tools with a browser key. It stays on the allowed
  sites, and a click that books, pays or cancels waits for the person's OK, shown as a bar
  above the message box. The Browser button next to Tools opens Watch or take over: a picture
  of the page about once a second from the home base, and with Take over, taps and typing go to
  the page while the agent waits (see "Browser" in the header of `chat.js`).
  With a home base, a device can also get a notification when a schedule finishes (Web
  Push): `chat-sw.js` is the service worker that shows it (no fetch handler, so the site
  loads as before) and `chat.webmanifest` lets an iPhone add the page to its Home Screen,
  which Safari requires for notifications.
  With a home base, the list starts with **Everything**: one chat that knows the others. What is
  asked there goes to the home base, which files it into the chat it belongs in and answers it
  there (that chat's memory, history, files and way of answering), adds the request and answer to
  that chat, and shows the answer in Everything with "Filed in …". Other AI agents can ask it over
  MCP (Settings → Home Base → Everything makes their key). How it works: "Everything (home base)"
  in `local-ai-assist.py`; how to use it: `MEMORY_AND_SCHEDULES.md` in the client repo.
  The note rules match the OpenCode plugin's and `local-ai-assist.py`'s: change them together.
  Read the header of `chat.js` before changing it.
- `local-ai-host.json` — which host this site means, for the iPhone app: people type the site's name instead of the
  host's address. `setup/set-host-url.sh` in the host repo changes it with everything else when the host moves.
- `status.json` — live snapshot written every 60 s by
  `~/repos/local-ai-host/update_status.py` via the launchd job
  `com.anlanglu.local-ai-status-refresh`.
- `stats.json` — generated usage data written hourly by
  `~/repos/local-ai-host/generate_dashboard.py` via the launchd job
  `com.anlanglu.local-ai-stats-gen`.

`status.json` and `stats.json` are gitignored generated artifacts — never
commit them and never edit them by hand; the host regenerates them from
its router/model logs.

## Language (EN/中文)

`i18n.js` (loaded first on every page) switches the whole UI between English
and Simplified Chinese. The choice lives in `localStorage` as `mtplx-lang`;
the first visit follows the browser language (zh* → 中文). The toggle button
mounts into every `<span class="lang-slot"></span>` (site header, chat
sidebar/footer); a page with no slot gets one small fixed button (stats.html).
Nothing about the models or the data changes with the language — only UI
strings.

How to add a translatable string:

- **Static HTML with children** — paired elements, one per language; the CSS
  hides the inactive side and the shown side keeps its own classes (this is
  how the responsive `.long`/`.short` tab labels work):
  `<span data-lang="en">Live Status</span><span data-lang="zh">实时状态</span>`
  (same for `<p>`, `<div>`, `<li>`, `<h2>`, `<summary>`, …; inside an `<td>`
  of an `.rt` table keep ONE cell and pair spans inside it).
- **Plain-text elements, `<option>`, `<title>`** — `data-en="…" data-zh="…"`
  attributes; `i18n.js` sets their text.
- **Attributes** — `data-en-title`/`data-zh-title`, `data-en-ph`/`data-zh-ph`
  (placeholder), `data-en-aria`/`data-zh-aria` (aria-label),
  `data-en-label`/`data-zh-label` (data-label, the stacked .rt card labels).
- **JS-built strings** — `L("English", "中文")` (`var L = LocalAiI18n.L` at the
  top of the IIFE; `i18n.js` loads first). Data values (model names, initials,
  numbers, model output) are never translated.
- **Re-render on switch** — `LocalAiI18n.onChange(fn)`: usage.js re-renders its
  cached data, learn/media/privacy rebuild when their tab is (re)opened,
  chat.js rebuilds the chrome around its state, index.html just calls
  `refresh()`.

Check a language switch on a phone-sized screen too — the paired spans must
not break the no-sideways-scroll rule.

## How it is served

- launchd job `com.anlanglu.local-ai-site` runs
  `python3 -m http.server 8198 --directory <this repo>` (plist kept in
  `~/repos/local-ai-host/launchd/`).
- Tailscale serve/funnel maps `https://mtplx-host.taild96075.ts.net/status/`
  to `http://127.0.0.1:8198`, so the page and its `status.json` /
  `stats.json` fetches are reachable over the tailnet and via Funnel.
- `luckysourdough.com` is GitHub Pages serving this repo (`CNAME`); `www`
  redirects to it. The same files are also served by the host at `/status/`.
- launchd job `com.anlanglu.local-ai-sync` runs `sync-website.sh` (in
  `~/repos/local-ai-host`) every 10 minutes: it hard-resets both checkouts
  to `origin/main` and regenerates the data files, so committed changes
  made from any other computer show up within one interval.

## Editing

Check a change on a phone-sized screen (about 420 px wide) as well as a desktop
one, and make sure no tab scrolls sideways.

Source of truth is this repo (for formatting) — edit `index.html`,
`app.css` or `usage.js`, commit, and push; the host's sync job pulls it in within
~10 minutes. Don't edit generated data (`status.json`, `stats.json`)
anywhere; it comes from the host's logs.
- `privacy.js` — the Privacy tab’s “follow one job” stepper. The tab mirrors `local-ai-host/SECURITY.md`; update both together (numbers: 48 h cap, 1 h after download).
