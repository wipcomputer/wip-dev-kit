# WIP Computer Dev Kit: Recipes

Each component in [WIP Computer Dev Kit](README.md) works on its own, and the machine-readable [catalog.json](catalog.json) lists all 18 supported features individually. Some of the most useful website experiences happen when two or three components are combined.

These seven recipes show tested, concrete ways to wire components together without adopting a full framework. Keep your own visual design, routes, and content.

---

## Let readers correct something I wrote

**Components:** [Highlight to Share](web/highlight-to-share/SKILL.md) + [Lēsa Web Orb](lesa/SKILL.md) + [Ask](ask/SKILL.md)  
**Readiness:** Requires a server (Node 24+ for Ask; browser-only fallback if you only copy formatted notes)

### How they fit together

1. **Highlight to Share** runs on by default so any visitor who selects a sentence gets a lightweight pill to copy a deep link (`?hl=...`) to that passage.
2. **Lēsa Web Orb** installs on the same document. When a visitor toggles the orb on, it automatically suppresses Highlight to Share's separate pill so two pop-ups never fight over the same selection.
3. Pass an `onNoteSubmit(payload)` callback into `LesaWebKit.install(...)` that `POST`s `{ source: 'orb', section, url, quote, message }` to your **Ask** public listener (`/ask/api/submissions`) and returns `{ replyUrl }`.
4. Ask stores the quoted passage in its owner-only SQLite database (`0600`), returns a shareable `/ask/<uuid>` link to the visitor immediately, and surfaces the note in your isolated owner inbox (`/ask/inbox`).

### Verification

- Select a passage with the orb off: Highlight to Share's pill appears and copies a `?hl=...` deep link.
- Toggle the orb on and select a passage: only the orb responds, the action card quotes the passage, and submitting returns a live `/ask/<uuid>` link (or copies a formatted fallback note if Ask is omitted).
- Run `node web/tests/run.mjs`, `node lesa/tests/run.mjs`, and `node ask/tests/run.mjs`.

---

## Let people listen while browsing photographs

**Components:** [Aptik Music Player](apple/tools/web-player/SKILL.md) + [Photo Viewer](web/infinite-ui/photo-viewer/SKILL.md) + [Page Gestures](web/infinite-ui/gestures/SKILL.md) + [Gallery Badge](web/gallery-badge/SKILL.md) + [Player Handoff (Design Spec)](web/infinite-ui/player-handoff/SKILL.md)  
**Readiness:** Requires integration

> **Note:** Player Handoff is a written design specification, not separate JavaScript. Its continuity and touch-ownership rules are implemented directly by Aptik Music Player and Page Gestures.

### How they fit together

1. Mark cover thumbnails with `class="pic-link" data-gallery="..."` and `data-gallery-badge`, then call `GalleryBadge.install()` and `PhotoViewer.install()`.
2. Render your track lists with `AptikLists.render(...)` and mount one persistent `AptikPlayer.mount({ data, owner, previews, storagePrefix })` on the document.
3. Wrap your top-level sections in `<section data-page="...">` and call `PageGestures.install()`. Page Gestures automatically yields touch events when a finger starts inside the player (`nearPlayer`) or while the Photo Viewer overlay is open.
4. Keep one audio element alive across section turns and photo swipes; on desktop, `?popout` hands off playback cleanly to a pop-out window.

### Verification

- Start playback on track 1, open a cover in Photo Viewer, swipe through photos, close the viewer, and scroll past the bottom runway into the next page: playback continues without restarting.
- Run `node apple/tests/run.mjs` and `node web/tests/run.mjs`.

---

## Let AI answer questions about my work

**Components:** [Web MCP](web-mcp/SKILL.md) + [Network Graph](network-graph/SKILL.md) + [Generated Files Freshness Checker](web/generated-files/README.md) + [Connect MCP](web/connect-mcp/SKILL.md) + optional [Ask](ask/SKILL.md)  
**Readiness:** Requires a server (or static-only if you skip live `/mcp` and pass `agents.mcp = false`)

### How they fit together

1. Export your published entries (`entries.json`) and optional sourced relationships (`graph.json`), then run `web-mcp/server/agent-surfaces.mjs` (or `wip-web-mcp.mjs --build-surfaces`) in your build script to emit deterministic `api.json`, `sitemap.md`, `skills.md`, `rss.xml`, `entries.json`, and optional `connections.md` + `data/connections-summary.json`.
2. Add `checkGenerated(...)` from [check-generated.mjs](web/generated-files/check-generated.mjs) to CI so committed static surfaces can never drift from a fresh build.
3. Run `wip-web-mcp.mjs --http` on a loopback port behind nginx at `/mcp` for strictly read-only archive and graph queries (`search`, `get_entry`, `list_entries`, `related`, `connection`).
4. **Keep Web MCP and Ask as separate servers by design.** Hosted Web MCP enforces read-only boundaries and refuses extra or owner tools at startup, while Ask owns SQLite writes and its isolated owner inbox. Mount [Connect MCP](web/connect-mcp/SKILL.md) with both capabilities so visitors and agents see **Explore the archive (`/mcp`)** and **Ask a question (`/ask/mcp`)** side by side.

### Verification

- Run `node web-mcp/server/wip-web-mcp.mjs --config site.config.json --check` and confirm zero warnings.
- Run `node web-mcp/tests/run.mjs`, `node tests/generated.mjs`, and `node network-graph/tests/run.mjs`.

---

## Let me edit my website by walking through it on my phone

**Components:** [Page Dictate](web/page-dictate/SKILL.md) + [Generated Files Freshness Checker](web/generated-files/README.md) + your AI coding agent  
**Readiness:** Requires a server (strictly local owner-only tool; never deployed publicly)

### How they fit together

1. Write a tiny Python adapter returning your site's editable items (photos, captions, paragraphs, or entries).
2. Start `python3 web/page-dictate/serve.py --adapter adapter.py --data /path/outside/git --lan` on your laptop, open the token-protected URL on your phone over local Wi-Fi, and dictate edits item by item into `changes.jsonl`.
3. Ask your coding agent to read pending notes (`--pending`), apply each edit in a feature branch, rebuild and verify with `checkGenerated(...)`, and mark completed notes with `--done`.

### Verification

- Confirm `changes.jsonl` is outside Git and `serve.py` is never included in public deployment archives.
- Confirm requests without the per-run token or from cross-origin pages are rejected.

---

## Let visitors take features from my website

**Components:** [AI Disclosure](web/ai-disclosure/SKILL.md) + [catalog.json](catalog.json) + [SKILL.md](SKILL.md)  
**Readiness:** Ready to use

### How they fit together

1. Place a collapsed `<div data-ai-fold="feature-id"><button type="button" class="fold-toggle" aria-expanded="false">Use this on my website</button></div>` beside each open-source feature on your site (never put prompt text in the initial HTML).
2. At runtime, pass a per-feature prompt map into `AiDisclosure.install({ prompts })` generated from `catalog.json` (naming the exact source files, raw `SKILL.md` guide, live example, and acceptance criteria for that single feature).
3. Keep a separate collection-level prompt for visitors who want to browse the whole kit.
4. Run `checkAiDisclosures(...)` in CI so no static `.ai-prompt` markup or vendor-locked AI URLs can ever sneak into HTML.

### Verification

- Run `node tests/ai-disclosure.mjs` and confirm zero prompt nodes exist in initial HTML before a human clicks.
- Click a feature trigger, verify only that feature's prompt mounts and copies cleanly, and verify closing or changing routes removes the mounted DOM nodes.

---

## Host a Barbary Room behind your website

**Components:** [Barbary](barbary/SKILL.md) + [Ask](ask/SKILL.md) + [Web MCP](web-mcp/SKILL.md) + [Connect MCP](web/connect-mcp/SKILL.md) + [AI Disclosure](web/ai-disclosure/SKILL.md)
**Readiness:** Requires a server (Node 24+ and a dedicated Tailscale Serve sidecar node)

### How they fit together

1. Run **Ask** as a separate public knock form (`/ask` and `/ask/mcp`). Keep replies strictly status-only so no invite links or secrets ever enter Ask SQLite, logs, or MCP output.
2. Run **Barbary** with three isolated listeners: public porch discovery + minimal bearer-only `POST /api/heartbeat`, an owner-only Unix-socket guest Door (`0600` in `0700` dir) behind an isolated `tailscale serve` sidecar, and a loopback-only owner console.
3. Deliver single-use node-share invites out-of-band, then explicitly confirm each visitor's `Tailscale-User-Login` on the owner console (network reachability alone never grants Room or Tracker access).
4. Anyone can read `/foundry` and `/build.md` publicly (zero access required) to build first; with Tracker access (`Tracker Only` or `Confirm Both`), members and their agents request a 15-minute ownership challenge, publish `/room.json`, and self-load their Barbary into Exchange with zero manual pre-approval. Visitors can install Switchboard (`/switch/SKILL.md` + `barbary/switchboard/probe.mjs`, with `/switchboard/SKILL.md` alias) so their AI can detect Barbarys and draft status-only invite knocks. Each Barbary graduates automatically by age from Lantern (0-89 days) to Lightship (90 days-1 year) to Lighthouse (1+ year).

### Verification

- Run `node barbary/tests/run.mjs` and confirm `PASS barbary` (covering Unix-socket permissions, fail-closed `403` on missing or unconfirmed identity, SSRF/redirect/IPv6 checks, bearer-only heartbeats, live SSE stream termination on revoke, and `checkAiDisclosures()`).

---

## Send playback from your website to iPhone with Face ID

**Components:** [Aptik Music Player](apple/tools/web-player/SKILL.md) + [Phone Handoff](web/phone-handoff/SKILL.md)
**Readiness:** Requires integration (companion iPhone app and relay speaking `wip.handoff.*.v1`; offline mock demo included)

### How they fit together

1. Load `qr-svg.js`, `phone-handoff.js`, and `phone-handoff.css` alongside `aptik-player.js`, `aptik-player.css`, and `aptik-lists.js`.
2. Call `WipHandoff.install({ appId, appName, relayUrl })` to initialize a non-extractable WebCrypto ECDSA P-256 keypair inside per-origin IndexedDB.
3. Pass `handoff: { label, subtitle, canSend, onSend }` to `AptikPlayer.mount(...)` (or call `AptikPlayback.setHandoff(cfg)`). The row appears inside the player `...` menu on phones and desktop pop-out and hides automatically for video entries.
4. Inside `onSend(ctx)`, call `ctx.capture()` inside the `capture` callback passed to `WipHandoff.send(...)` (so unpaired sends never pause playback early), read `const src = snap.active ? snap : ctx;` so deferred sends after pairing always pair the live track identity with its captured position, and return `{ wasPlaying: snap.wasPlaying, title: src.title || ctx.title || 'Track', subtitle: src.artist || ctx.artist || '', payload: { v: 1, mediaId, positionMs: snap.positionMs }, resume: snap.resume }` with a trusted track-specific `mediaId` (`src.trackId` or `${src.workId || src.entryId}:t${(src.trackIndex || 0) + 1}`).
5. Never send arbitrary playback URLs. Signed decisions verify approval; declined, expired, tampered, or revoked requests preserve **Resume here** so playback restores smoothly.

### Verification

- Open [kit.wip.computer/aptik/#phone-handoff](https://kit.wip.computer/aptik/#phone-handoff) to walk through the live offline mock flow inside the real Aptik `...` menu.
- Run `node apple/tests/run.mjs` and `node web/tests/run.mjs`.
