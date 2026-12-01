# TimeShare Website

Static frontend for the MTPLX server status page. This repo contains only
what gets served; the backend (router, model servers, generator scripts)
lives in `~/repos/mtplx-host`.

## Files

- `index.html` — the status page (Live Status + Stats tabs). Polls
  `status.json` every 30 s.
- `stats.html` — hand-written stats formatting. It is *not* generated;
  commit changes here from any computer and the host's sync job picks
  them up. At load time it fetches `stats.json` and renders it, so
  editing this file changes the dashboard's look without touching data.
- `status.json` — live snapshot written every 60 s by
  `~/repos/mtplx-host/update_status.py` via the launchd job
  `com.anlanglu.mtplx-status-refresh`.
- `stats.json` — generated usage data written hourly by
  `~/repos/mtplx-host/generate_dashboard.py` via the launchd job
  `com.anlanglu.mtplx-stats-gen`.

`status.json` and `stats.json` are gitignored generated artifacts — never
commit them and never edit them by hand; the host regenerates them from
its router/model logs.

## How it is served

- launchd job `com.anlanglu.mtplx-site` runs
  `python3 -m http.server 8198 --directory <this repo>` (plist kept in
  `~/repos/mtplx-host/launchd/`).
- Tailscale serve/funnel maps `https://mtplx-host.taild96075.ts.net/status/`
  to `http://127.0.0.1:8198`, so the page and its `status.json` /
  `stats.json` fetches are reachable over the tailnet and via Funnel.
- `luckysourdough.com` forwards here via GoDaddy Domain Forwarding
  (301 redirect to the Funnel URL).
- launchd job `com.anlanglu.mtplx-sync` runs `sync-website.sh` (in
  `~/repos/mtplx-host`) every 10 minutes: it hard-resets both checkouts
  to `origin/main` and regenerates the data files, so committed changes
  made from any other computer show up within one interval.

## Editing

Source of truth is this repo (for formatting) — edit `index.html` or
`stats.html`, commit, and push; the host's sync job pulls it in within
~10 minutes. Don't edit generated data (`status.json`, `stats.json`)
anywhere; it comes from the host's logs.
