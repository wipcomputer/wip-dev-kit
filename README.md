# WIP Computer Dev Kit

**Things we wanted websites to do. Yours can do them too.**

Play a record while you browse photographs. Share a link to the exact sentence you highlighted. Explore the connections between people and their work. Ask a website a question.

We built these features at WIP Computer for [parkertoddbrooks.com](https://parkertoddbrooks.com/). We are sharing the code, examples, and agent guides under the [MIT License](LICENSE) so you can use any single feature on your own website with your own design and content.

Try a feature. If you like it, give the instructions to your AI coding assistant or take the source code yourself.

[Explore the features (`kit.wip.computer`)](https://kit.wip.computer/) · [Give this to your AI (`SKILL.md`)](SKILL.md) · [Machine-readable catalog (`catalog.json`)](catalog.json) · [Recipes (`RECIPES.md`)](RECIPES.md) · [Raw agent guide](https://raw.githubusercontent.com/wipcomputer/wip-dev-kit/main/SKILL.md) · [Download ZIP](https://github.com/wipcomputer/wip-dev-kit/archive/refs/heads/main.zip)

## Every feature at a glance

Readiness tiers distinguish what adopting each feature actually requires: **Ready to use** (drop-in files), **Requires integration** (wire host data, selectors, or layout), **Requires a server** (Node or local Python process), **Design specification** (written contract, no standalone code), and **Experimental** (unfinished, outside the supported catalog).

| Feature | Readiness | What it does | See it live |
| --- | --- | --- | --- |
| [Highlight to Share](#highlight-to-share) | Ready to use | Select text and copy a link that opens straight to that passage, highlighted. | [Blog](https://parkertoddbrooks.com/#blog) |
| [Lēsa Web Orb](#lēsa-web-orb) | Requires integration | Floating 3D orb: highlight text + tap to copy a link, send a note to the owner, or jump to graph connections; tap alone for guide bubbles. | [Home](https://parkertoddbrooks.com/#home) |
| [Ask](#ask-reader-and-agent-inbox) | Requires a server | Account-free question/note inbox with shareable reply links, AI/MCP intake, and an isolated owner inbox. | [Ask Parker](https://parkertoddbrooks.com/ask) |
| [∞ Infinite UI: Photo Viewer](#photo-viewer) | Ready to use | Full-screen photo gallery with single-gallery or whole-site ∞ browsing, light/dark themes, captions, and swipes. | [Through the years](https://parkertoddbrooks.com/#profile/profile-years/1) |
| [∞ Infinite UI: Page Gestures](#page-gestures-infinite-page-scroll-and-swipe-menu) | Requires integration | Scroll past the bottom of a page to slide into the next page, scroll above the top to go back, plus a swipeable phone menu. | [Home](https://parkertoddbrooks.com/#home) |
| [∞ Infinite UI: Player Handoff](#player-handoff-design-spec) | Design specification | Interaction spec for switching between mini bar, phone pill, full sheet, pop-out window, and cards without stopping playback. | [Discography](https://parkertoddbrooks.com/#works/works-in-country) |
| [Gallery Badge](#gallery-badge) | Ready to use | Subtle corner icon on cover photos that morphs between stacked photos and a play triangle to show it opens a gallery. | [Home](https://parkertoddbrooks.com/#home) · [Emerge](https://parkertoddbrooks.com/#works/works-emerge) |
| [Type Size](#type-size) | Ready to use | One CSS variable (`--ts`) that scales every font size on the site together (1.06x on phones/tablets). | [Any page](https://parkertoddbrooks.com/) |
| [Aptik Music Player](#aptik-music-player) | Requires integration | Play albums, DJ mixes, playlists, and hosted tracks in your own design across pages and photo swipes. | [In Country](https://parkertoddbrooks.com/#works/works-in-country) · [Playlists](https://parkertoddbrooks.com/#playlists) |
| [Phone Handoff](#phone-handoff) | Requires integration | Pair a browser origin with a native iPhone app via WebCrypto ECDSA P-256, mutual 6-digit matching codes, MIT SVG QR codes, and short authenticated polling. | [Demo](web/phone-handoff/demo.html) |
| [Network Graph](#network-graph) | Requires integration | Searchable SVG map of people, works, places, photos, and playlists with a timeline scrubber (plus sourced connection proofs in prepared site graphs). | [Connections](https://parkertoddbrooks.com/#connections) |
| [Playlist Insights](#playlist-insights) | Requires integration | Four-script Node pipeline that turns public Apple Music playlists into an enriched stats dataset (taste kept separate from Replay). | [Playlist Insights](https://parkertoddbrooks.com/#playlist-insights) |
| [Web MCP and Machine-Readable Surfaces](#web-mcp-and-machine-readable-site-surfaces) | Requires a server | Zero-dependency read-only MCP server so AI assistants can search your site and trace graph connections, plus static discovery files (`api.json`, `sitemap.md`, `skills.md`, `rss.xml`, and optional `connections.md`). | [MCP](https://parkertoddbrooks.com/mcp) · [API JSON](https://parkertoddbrooks.com/api) · [Site Markdown](https://parkertoddbrooks.com/index.md) |
| [Connect MCP Widget](#connect-mcp-widget) | Ready to use | Drop-in multi-client MCP setup guide with tabs and one-click copy buttons for Claude, ChatGPT, Gemini, Grok, VS Code, and CLI agents (pairs Web MCP and Ask side by side). | [Ask Connect](https://parkertoddbrooks.com/ask/connect) |
| [AI Disclosure](#ai-disclosure-click-to-mount-prompts) | Ready to use | Mount "Use this with your AI" notes and copyable prompts only after an explicit click (never hidden in initial HTML), with a CI checker. | [On This Site](https://parkertoddbrooks.com/#tech/sec-on-this-site) |
| [Generated Files Freshness Checker](#generated-files-freshness-checker) | Ready to use | Pre-deploy Node check verifying generated Markdown, JSON, and discovery files match a fresh build. | [Site Markdown](https://parkertoddbrooks.com/index.md) |
| [Page Dictate](#page-dictate-owner-only-local-tool) | Requires a server | Local-only admin tool for stepping through items on your site and dictating edit notes to your AI coding agent. | Local owner tool only (never public) |
| [Barbary](#barbary) | Requires a server | Pure Node 24 zero-password **Barbary** (`role: 'hub'` + `role: 'room'` with `hubUrl`, or single-host), **Switchboard** agent skill (`/switch`, `/switch/SKILL.md`, `probe.mjs`, plus `/switchboard` alias), public or private **Exchange** directory (`/exchange`, per-Barbary Lantern, Lightship, Lighthouse age badges), and public **Foundry** build shop (`/foundry`, `/build.md`) behind an isolated Tailscale Serve sidecar. | Self-hosted server kit (local demo included) |

Looking to combine features (for example Highlight to Share + Lēsa + Ask for reader corrections, or Aptik + Photo Viewer + Page Gestures for continuous listening while browsing photos)? See [RECIPES.md](RECIPES.md). For one-read agent discovery, see [catalog.json](catalog.json).

---

## Highlighting, sharing, and notes

### Highlight to Share

- **What it does:** When a visitor highlights any passage of text on your site, a frosted pill appears right beside the selection reading **Copy link to section** with the name of that section, entry, photo, or track. Clicking it copies a deep link (or opens the native share sheet on phones) carrying the highlighted words (`?hl=...`). Anyone who opens that link lands straight on the exact entry, photo, or track with those words highlighted. On iPhones, the pill positions itself next to iOS’s own Copy bar without covering it and stays clear of bottom players. Includes an on/off toggle in the footer (on by default, remembered in `localStorage`).
- **Where you can see it:** Go to [parkertoddbrooks.com/#blog](https://parkertoddbrooks.com/#blog) (or any page on the site) and highlight a sentence. Tap or click the pill to copy the link, then open it in a new tab to see it jump straight back to that highlighted text.
- **How to use it on your site:** Copy [highlight-to-share.js](web/highlight-to-share/highlight-to-share.js) and [LICENSE](LICENSE), pass a `resolve(node)` function that maps a DOM element to your site’s anchor/route, and wire your router to scroll to it. Try the standalone [single-page example](web/highlight-to-share/example.html), read the reference host wiring in [site-glue.js](web/highlight-to-share/site-glue.js), and follow [web/highlight-to-share/SKILL.md](web/highlight-to-share/SKILL.md).

### Lēsa Web Orb

- **What it does:** A floating, zero-dependency 3D Dymaxion crystal orb (`20↔80` faces on Canvas 2D) that gives readers two deliberate interactions without cluttering the native Copy menu:
  1. **Highlight text, then tap the orb (Copy link, Send a note, Explore connections):** Opens a frosted-glass action card quoting the exact passage you selected. From that card, a visitor can **copy a deep link** to that passage, **send a note, correction, or memory directly to the site owner** (submitting to [Ask](#ask-reader-and-agent-inbox) and returning a shareable reply link, or falling back to copying a formatted note), jump to how that subject connects in the **Network Graph**, or open a related photo gallery or play a track.
  2. **Tap the orb with nothing selected (Site guide):** Spins and morphs the crystal; repeated taps open short, playful guide bubbles pointing readers to records, photo galleries, or pages.
  - Turning the orb on automatically suppresses Highlight to Share’s separate pill so readers never see two selection pop-ups; turning it off restores Highlight to Share immediately. Supports swipe-to-dismiss on phones and `prefers-reduced-motion`.
- **Where you can see it:** Open [parkertoddbrooks.com/#home](https://parkertoddbrooks.com/#home), tap the icosahedron orb icon in the header (or the **Lēsa & Bucky** switch in the footer) to turn it on, then either select a passage and tap the floating orb to open the action card, or tap the orb twice with nothing selected to see guide bubbles.
- **How to use it on your site:** Copy [lesa-orb.js](lesa/lesa-orb.js), [lesa-orb.css](lesa/lesa-orb.css), and [LICENSE](LICENSE), then call `LesaWebKit.install({ resolve, getGuideLines, getMoves, onNoteSubmit })` (or `LesaWebKit.mount()` for the animated orb button alone). Try the standalone [Ferry Press demo](lesa/demo.html) and read [lesa/README.md](lesa/README.md) and [lesa/SKILL.md](lesa/SKILL.md).

### Ask (Reader and Agent Inbox)

- **What it does:** Lets readers and AI agents send you questions, memories, comments, or suggested edits with **no accounts and no third-party dependencies** (Node 24 + built-in `node:sqlite`). It runs as two strictly isolated listeners:
  - **Public intake (`/ask`):** A simple web form (with honeypot, validation, and flood caps) where any visitor can write to you.
  - **Shareable reply-by-link exchanges (`/ask/<uuid>`):** Every submission generates an unguessable UUID URL. Anyone with that link can check back for your reply and start a linked follow-up exchange (`follow_up_of`) rather than an open public comment thread.
  - **Ask via AI / MCP (`/ask/mcp` and `/ask/connect`):** Visitors can connect Claude, ChatGPT, Gemini, Grok, VS Code, or CLI agents to send a question (`ask`, after user confirmation), learn how it works (`about`), and check for your answer (`check_answer`).
  - **Isolated owner inbox (`/ask/inbox` on a separate loopback port):** Your private inbox (never exposed on the public listener) with status filters (`pending`, `answered`, `passed`, `hidden`), reply editing, pass/hide controls, draft preservation, live SSE updates, and optional signed webhook alerts.
  - Pairs directly with the [Lēsa Web Orb](#lēsa-web-orb) so highlighted passages submit straight into your inbox with the exact section, link, and quote attached.
- **Where you can see it:** Open [parkertoddbrooks.com/ask](https://parkertoddbrooks.com/ask) to see the live intake form, and [parkertoddbrooks.com/ask/connect](https://parkertoddbrooks.com/ask/connect) to see the AI/MCP connection guide. *(Note: that is Parker’s real inbox; anyone with a submission’s reply link can read the exchange.)*
- **How to use it on your site:** Run the local invented-data demo (`node ask/examples/tiny-site/run-demo.mjs`), then start [ask/server/server.mjs](ask/server/server.mjs) with your own `ask.config.json` (and optional static site shell JSON to wrap pages in your site’s header and footer). Keep the owner inbox port strictly behind private auth or VPN. Read [ask/SKILL.md](ask/SKILL.md) and [ask/examples/tiny-site/README.md](ask/examples/tiny-site/README.md).

### Phone Handoff

- **What it does:** Pairs a browser origin with a native iPhone app using a non-extractable WebCrypto ECDSA P-256 keypair in IndexedDB, an out-of-band QR fingerprint, a mutual 6-digit confirmation code, and short authenticated HTTP polling. Sends trusted item IDs rather than arbitrary playback URLs and falls back with a **Resume here** action if declined, expired, or unreachable.
- **How to use it on your site:** Copy [qr-svg.js](web/phone-handoff/qr-svg.js), [phone-handoff.js](web/phone-handoff/phone-handoff.js), [phone-handoff.css](web/phone-handoff/phone-handoff.css), and [LICENSE](LICENSE), then call `WipHandoff.install({ appId, appName, relayUrl })` and wire `opts.handoff` on `AptikPlayer.mount(...)` (or call `WipHandoff.send(...)` directly). Try the standalone [Harbor Tape demo](web/phone-handoff/demo.html), walk through the mock flow at [kit.wip.computer/aptik/#phone-handoff](https://kit.wip.computer/aptik/#phone-handoff), and read [web/phone-handoff/SKILL.md](web/phone-handoff/SKILL.md).

### Barbary

- **What it does:** Puts a private, word-of-mouth **Barbary** (live SSE chat lounge and read-only Room MCP), an installable **Switchboard** visitor agent skill (`/switch`, `/switch/SKILL.md`, and `barbary/switchboard/probe.mjs` to detect Barbarys and draft invite knocks; `/switchboard` and `/switchboard/SKILL.md` remain `200` aliases), a self-hostable **Exchange** directory (Public browsing by default or Private members-only mode via `exchangeVisibility: 'private'`, with automatic per-Barbary **Lantern** -> **Lightship** -> **Lighthouse** age badges based on each Barbary's `createdAt`: 0-89 days, 90 days-1 year, 1+ year), and a public **Foundry** build shop (`/foundry` and `/build.md`, no access required) behind your website using an isolated `tailscale serve` sidecar with zero npm dependencies (Node 24 + `node:sqlite`, no Go binaries in v0). Run the hub (`role: 'hub'`) on one origin and each Barbary Room (`role: 'room'` with `hubUrl`) on its own origin, or run everything together on a single host.
  - **Three isolated listeners:** Public front porch discovery + minimal bearer-only `POST /api/heartbeat`, owner-only Unix-socket guest Door (`0600` in `0700` dir) failing closed on missing or unconfirmed `Tailscale-User-Login`, and a strictly loopback owner console with immediate SSE stream termination on revoke.
  - **Self-serve Proof-of-Room registration:** Authenticated members request a 15-minute challenge bound to their login and origin, publish it in `/room.json`, and pass a bounded OWASP SSRF-safe HTTPS check (no redirects, full IPv4/IPv6 check, pinned-IP TLS SNI verification, 32 KB cap).
  - **Status-only Ask pairing:** Keep [Ask](#ask-reader-and-agent-inbox) replies strictly status-only; deliver single-use invites out-of-band and confirm each member login explicitly on the owner console.
- **How to use it on your site:** Run the local invented-data demo (`node barbary/examples/tiny-barbary/run-demo.mjs`), read [barbary/SKILL.md](barbary/SKILL.md) and [barbary/door/sidecar.md](barbary/door/sidecar.md), and verify offline with `node barbary/tests/run.mjs`. Copy [barbary/LICENSE](barbary/LICENSE) with the source files.

---

## ∞ Infinite UI (browsing, photos, and layout)

∞ Infinite UI is the set of browsing interactions that make a multi-section personal site feel continuous, so you can keep listening to a record while moving through pages and swiping through photos. Every piece below is packaged separately so you can install only what you need. See the overview in [web/infinite-ui/SKILL.md](web/infinite-ui/SKILL.md).

### Photo Viewer

- **What it does:** Turns ordinary image links into a full-screen photo and video viewer. Readers can stay inside one gallery or switch to **∞ continuous mode** to swipe through every photograph across the entire site in order. Includes black and white background modes, museum-label captions and quiet notes, keyboard navigation (arrow keys and Escape), phone swipes (swipe past an end to reveal a large round `×` to close), and hooks so music keeps playing while browsing.
- **Where you can see it:** Open [parkertoddbrooks.com/#profile/profile-years/1](https://parkertoddbrooks.com/#profile/profile-years/1) (or click any photo in [Selected Works](https://parkertoddbrooks.com/#works)). Swipe or press arrow keys, toggle the background color, or tap the **∞** icon to keep stepping across galleries.
- **How to use it on your site:** Copy [photo-viewer.js](web/infinite-ui/photo-viewer/photo-viewer.js), [photo-viewer.css](web/infinite-ui/photo-viewer/photo-viewer.css), and [LICENSE](LICENSE), add `class="pic-link"` and `data-gallery="..."` to your links, and call `PhotoViewer.install()`. Try [web/infinite-ui/photo-viewer/demo.html](web/infinite-ui/photo-viewer/demo.html) and read [web/infinite-ui/photo-viewer/SKILL.md](web/infinite-ui/photo-viewer/SKILL.md).

### Page Gestures (Infinite Page Scroll and Swipe Menu)

- **What it does:** Lets readers move seamlessly from one full page to the next without clicking the navigation bar. Keep scrolling past the footer into a **Next** runway and the next page slides smoothly up into place (stopping cleanly under the header instead of coasting past the top). Scroll up above a page’s title into a **Previous** runway to bring the previous page down (keeping clear of Safari’s pull-to-refresh). Also adds floating up/down navigation arrows, generous touch targets, and a swipe-to-open phone menu that yields automatically when touching the music player or photo viewer.
- **Where you can see it:** Open [parkertoddbrooks.com/#home](https://parkertoddbrooks.com/#home) and scroll past the footer into the **Next** area (or tap the floating down arrow). On a phone, swipe from the edge to open and close the navigation shelf.
- **How to use it on your site:** Copy [gestures.js](web/infinite-ui/gestures/gestures.js), [gestures.css](web/infinite-ui/gestures/gestures.css), and [LICENSE](LICENSE), wrap each page in `<section data-page="...">`, and call `PageGestures.install()`. Try [web/infinite-ui/gestures/demo.html](web/infinite-ui/gestures/demo.html) and read [web/infinite-ui/gestures/SKILL.md](web/infinite-ui/gestures/SKILL.md).

### Player Handoff (Design Spec)

- **What it does:** A written interaction contract (no code of its own; implemented in [Aptik Music Player](#aptik-music-player)) specifying how one audio element stays continuous across every player view: in-page track lists and player cards, the desktop mini bar, the phone pill, the swipe-up full player sheet, the desktop pop-out window, page turns, photo viewer opens, and lock-screen Media Session controls. Also defines touch ownership (`nearPlayer`, `playerBusy`) so swiping the player never triggers page scroll or menu gestures.
- **Where you can see it:** Start any album at [parkertoddbrooks.com/#works/works-in-country](https://parkertoddbrooks.com/#works/works-in-country), tap the mini bar/pill to expand the full player, close it back to the mini player, and browse to another page or open a photo gallery while the music keeps playing uninterrupted.
- **How to use it on your site:** Read [web/infinite-ui/player-handoff/SKILL.md](web/infinite-ui/player-handoff/SKILL.md) alongside [apple/tools/web-player/SKILL.md](apple/tools/web-player/SKILL.md), and try playback across pages in the [three-page Aptik example](apple/tools/web-player/examples/second-site/index.html).

### Gallery Badge

- **What it does:** Adds a quiet, translucent corner badge to a cover image whose vector icon slowly morphs between a stack of pictures and a play triangle (staying still under `prefers-reduced-motion`). It tells visitors at a glance that clicking the image opens a playable gallery or series.
- **Where you can see it:** Look at the corner of the **Art** cover photo on [parkertoddbrooks.com/#home](https://parkertoddbrooks.com/#home) or the lead piece in [parkertoddbrooks.com/#works/works-emerge](https://parkertoddbrooks.com/#works/works-emerge).
- **How to use it on your site:** Copy [gallery-badge.js](web/gallery-badge/gallery-badge.js), [gallery-badge.css](web/gallery-badge/gallery-badge.css), and [LICENSE](LICENSE), put `data-gallery-badge` on any cover link, and call `GalleryBadge.install()`. Try [web/gallery-badge/demo.html](web/gallery-badge/demo.html) and read [web/gallery-badge/SKILL.md](web/gallery-badge/SKILL.md).

### Type Size

- **What it does:** A lightweight CSS pattern that scales every font size across your site from a single custom property, `--ts` (`1` on desktop, `1.06` below `834px` for phones and tablets), by writing font sizes as `calc(Npx * var(--ts, 1))`. Makes mobile text 6% easier to read without interfering with the browser’s own text-size setting, and makes adding a reader text-size control a one-line change.
- **Where you can see it:** Active across every page of [parkertoddbrooks.com](https://parkertoddbrooks.com/) (resize a desktop window below `834px` or open on a phone to see `--ts` switch to `1.06`).
- **How to use it on your site:** Copy the rules from [web/type-size/type-size.css](web/type-size/type-size.css) into your stylesheet and wrap pixel font sizes in `calc(... * var(--ts, 1))`. Try [web/type-size/demo.html](web/type-size/demo.html) and read [web/type-size/SKILL.md](web/type-size/SKILL.md).

---

## Music

### Aptik Music Player

- **What it does:** Plays albums, DJ mixes, playlists, and self-hosted audio right inside your own website design instead of an iframe embed.
  - **Track lists and player cards:** Numbered track rows with play buttons, durations, and optional video drawers; clicking any row plays/pauses and advances through the list in order.
  - **Mini player:** Resizable flat bar at the bottom center on desktop (`340px` to `1100px`, draggable, seek bar on hover, upright volume capsule) and a floating pill on phones (swipe cover to skip tracks, swipe left to reveal red `×` to close).
  - **Full player sheet (phones) and pop-out window (desktop):** On phones and narrow windows, tapping the pill slides up a full player sheet (large cover or parallax film poster, scrubber, live 5-band level bars, track queue, release metadata, gallery link, and related album rows). On desktop, clicking the mini bar’s cover, words, or expand arrows opens a pop-out player window (`?popout`) that shares the same audio without restarting playback (the sheet is also available on desktop via `AptikPlayback.openPlayer()`).
  - **Lock screen and deep links:** Integrates with `navigator.mediaSession` for lock-screen / Control Center controls and supports `#page/entry/tN` deep links to a single track.
  - **Audio sources:** Plays 30-second previews from Apple Music’s public catalog with no account needed, plus tracks hosted on your own site streamed in 20-second segments. Optional MusicKit Apple Music sign-in for full tracks is wired in code but **remains unverified**.
- **Where you can see it:** Start any album in [Discography (`In Country`)](https://parkertoddbrooks.com/#works/works-in-country) or open any playlist in [Playlists](https://parkertoddbrooks.com/#playlists), then browse to another page or swipe through photos while the music continues.
- **How to use it on your site:** Copy `aptik-player.js`, `aptik-player.css`, and optionally `aptik-lists.js` from `apple/tools/web-player/player/` with [apple/LICENSE](apple/LICENSE), render your album data (use `AptikLists.card()` for configurable embedded constraints: hamburger, tucked drawer puller, visible tracks cap with overlay scroll thumb, closed-state media cue, Liner notes toggle, muted video hover preview, and canonical `data-share-work` self-exclusion), and call `AptikPlayer.mount(...)`. Explore every option live in the [Aptik Player docs & constraint playground (`kit.wip.computer/aptik/`)](https://kit.wip.computer/aptik/), try the offline [one-album example](apple/tools/web-player/examples/one-album/index.html) and [three-page second-site example](apple/tools/web-player/examples/second-site/index.html), and read [apple/tools/web-player/SKILL.md](apple/tools/web-player/SKILL.md), [apple/FEATURES.md](apple/FEATURES.md), and [apple/DESIGN.md](apple/DESIGN.md).

---

## Data, connections, and playlists

### Network Graph

- **What it does:** Draws an interactive, searchable SVG map of everything on your site and how it connects: people, bands, records, films, photos, places, projects, and playlists. Hover or click any node to bring its connections forward, search by name, and scrub the timeline to filter by year. Prepared site graphs (`graph.json`, such as `parkertoddbrooks.com` and the Northwind Audio sample) also attach an inspectable **proof/source** to every connection line so no link is invented.
- **Where you can see it:** Explore [parkertoddbrooks.com/#connections](https://parkertoddbrooks.com/#connections). Pick any person, record, or project to trace what links them together and see the source entry for each edge.
- **How to use it on your site:** Two ways depending on how big your site is:
  - **Quick path (no build step):** Copy [network-graph.js](network-graph/network-graph.js) and [network-graph/LICENSE](network-graph/LICENSE), add a `<div data-network-graph></div>` container (or pass an explicit `container` element), pass a JSON array of records (`id`, `label`, `kind`, `year`, `links`) to `NetworkGraph.install({ records })`, and open [network-graph/demo.html](network-graph/demo.html). Standalone records use labeled links without edge source objects. Follow [network-graph/docs/use/network-graph.md](network-graph/docs/use/network-graph.md).
  - **Full site catalog path:** Adapt the reference site builder documented in [network-graph/reference/example-site/README.md](network-graph/reference/example-site/README.md) to read your site’s content, sourced link files, and `tracklists.json` into `graph.json`, or inspect the larger fictional [Northwind Audio sample](network-graph/sample/index.html). Read [network-graph/README.md](network-graph/README.md) and [network-graph/SKILL.md](network-graph/SKILL.md).

### Playlist Insights

- **What it does:** If you have a collection of public Apple Music playlists, Playlist Insights gives you a four-script Node pipeline to connect them, enrich matching tracks and artists from open music databases, and build a structured stats dataset (`tracklists.json` and `playlist-stats.json`) with **no Apple Music account and no API keys required**. It calculates top artists, labels, records, genres, eras, how new the music was when you picked it, and which artists last year after year, always keeping your curated playlists (**taste**) counted separately from Apple Music Replay (**listening**).
  - Step 1: [fetch-tracklists.mjs](network-graph/reference/example-site/scripts/fetch-tracklists.mjs) saves each playlist’s tracklist into `tracklists.json` from its public Apple Music page (marking incomplete pages honestly as *partial*, never guessing).
  - Step 2: [enrich-tracklists.mjs](network-graph/reference/example-site/scripts/enrich-tracklists.mjs) adds record label, genre, and release date where tracks match Apple’s public catalog lookup.
  - Step 3: [enrich-open-data.mjs](network-graph/reference/example-site/scripts/enrich-open-data.mjs) adds ISRC, tempo (BPM), and related artists where tracks match Deezer, plus artist origin and style where artists match MusicBrainz (cached so reruns only look up new items).
  - Step 4: [build-playlist-stats.mjs](network-graph/reference/example-site/scripts/build-playlist-stats.mjs) aggregates everything into `playlist-stats.json` to power an Insights page or AI queries. You can also feed `tracklists.json` directly into the reference [Network Graph](#network-graph) site builder.
- **Where you can see it:** Open [parkertoddbrooks.com/#playlist-insights](https://parkertoddbrooks.com/#playlist-insights) to explore Parker’s playlist statistics (and inspect the live JSON datasets linked in its Technical note at the bottom of the page).
- **How to use it on your site:** Point the four scripts (Node 18+) at your list of public Apple Music playlist URLs (separating curated playlists from Replay playlists), put your own contact info in the MusicBrainz `User-Agent`, and run them in order. Follow the step-by-step guide in [network-graph/docs/use/playlist-insights.md](network-graph/docs/use/playlist-insights.md).

---

## AI assistants and machine readability

### Web MCP and Machine-Readable Site Surfaces

- **What it does:** Makes your published website directly searchable and queryable by AI assistants over the Model Context Protocol (MCP), with zero third-party dependencies (Node 18+, Node 24 LTS recommended for hosted servers).
  - **MCP server (`wip-web-mcp.mjs`):** Runs locally over stdio or hosted as read-only Streamable HTTP (`--http`). Exposes `search`, `get_entry`, and `list_entries` on any site, and automatically adds `related` and `connection` when you connect a [Network Graph](#network-graph) `graph.json`. Every answer returns canonical URLs pointing straight back to the original pages on your site. (An optional local-only `--owner` stdio mode supports queuing link proposals and safe archive/reset; HTTP mode strictly refuses `--owner`.)
  - **Static agent discovery files (`agent-surfaces.mjs`):** Deterministic generator (zero wall-clock timestamps) that builds `api.json`, `sitemap.md`, `skills.md`, `rss.xml`, and `entries.json`, plus optional `connections.md` and `data/connections-summary.json` graph summaries, `throughLines`, `themes`, entry annotations, and MCP query examples so crawlers and web-only AIs can read your whole site cleanly without running a server (paired with a single-file Markdown archive like `index.md`).
- **Where you can see it:** Open [parkertoddbrooks.com/mcp](https://parkertoddbrooks.com/mcp) to see the live read-only Streamable HTTP MCP endpoint and browser guide, or inspect the generated discovery files at [api.json (`/api`)](https://parkertoddbrooks.com/api), [sitemap.md](https://parkertoddbrooks.com/sitemap.md), [skills.md](https://parkertoddbrooks.com/skills.md), and [index.md](https://parkertoddbrooks.com/index.md).
- **How to use it on your site:** Create a `site.config.json` and an `entries.json` (plus optional `graph.json`), run `node web-mcp/server/wip-web-mcp.mjs --config site.config.json --check`, and either connect locally via stdio, host with `--http`, or run `--build-surfaces` in your build script. Try the fictional [tiny-site example](web-mcp/examples/tiny-site/README.md) and read [web-mcp/README.md](web-mcp/README.md) and [web-mcp/SKILL.md](web-mcp/SKILL.md).

### Connect MCP Widget

- **What it does:** A drop-in, zero-dependency connection guide UI for websites that expose one or more MCP endpoints (for example **Explore the archive** and **Ask a question**). Shows capability picker cards, monochrome pill tabs for **Claude, ChatGPT, Gemini, Grok Bot, Grok Build, VS Code, and CLI Agents**, exact setup steps, copyable URLs/JSON/CLI commands with inline copy buttons, and full WAI-ARIA keyboard navigation.
- **Where you can see it:** Open [parkertoddbrooks.com/ask/connect](https://parkertoddbrooks.com/ask/connect) or [parkertoddbrooks.com/mcp](https://parkertoddbrooks.com/mcp) and click across the client tabs.
- **How to use it on your site:** Copy [connect-mcp.js](web/connect-mcp/connect-mcp.js), [connect-mcp.css](web/connect-mcp/connect-mcp.css), and [LICENSE](LICENSE), add an empty container element, and call `ConnectMcp.install(el, { capabilities: [...] })` with only the endpoints live in your environment. Try [web/connect-mcp/demo.html](web/connect-mcp/demo.html) and read [web/connect-mcp/SKILL.md](web/connect-mcp/SKILL.md).

### AI Disclosure (Click-to-Mount Prompts)

- **What it does:** Lets you offer **Use this with your AI** footnotes and copyable setup prompts on your site without ever placing hidden prompt instructions inside the initial HTML DOM. The `<details>` or fold stays empty on page load, mounts its prompt and copy button only when a human explicitly clicks to open it, and unmounts automatically on close or route change. Includes a static Node CI checker ([check-ai-disclosures.mjs](web/ai-disclosure/check-ai-disclosures.mjs)) that fails builds if hidden prompts or vendor-locked AI links (`claude.ai/new`, `chatgpt.com/?q=`) sneak into your site.
- **Where you can see it:** Open [parkertoddbrooks.com/#tech/sec-on-this-site](https://parkertoddbrooks.com/#tech/sec-on-this-site) and click **Use it with your AI**, or scroll to the Technical note at the bottom of [Playlist Insights](https://parkertoddbrooks.com/#playlist-insights) and click **Use this with your AI**.
- **How to use it on your site:** Copy [ai-disclosure.js](web/ai-disclosure/ai-disclosure.js), [check-ai-disclosures.mjs](web/ai-disclosure/check-ai-disclosures.mjs), and [LICENSE](LICENSE), call `AiDisclosure.install({ disclosures, prompts })`, and run `checkAiDisclosures(...)` in your tests. Try [web/ai-disclosure/demo.html](web/ai-disclosure/demo.html) and read [web/ai-disclosure/SKILL.md](web/ai-disclosure/SKILL.md).

### Generated Files Freshness Checker

- **What it does:** A small Node build check (Node 22+) that copies your generator script and inputs into a clean temporary directory, runs the build, and verifies that every committed generated file (`index.md`, `llms.txt`, `api.json`, `sitemap.md`, derived JSON, or in-place stamped HTML) matches a fresh build byte for byte before you publish.
- **Where you can see it:** Used in the `parkertoddbrooks.com` test and release pipeline to guarantee files like [index.md](https://parkertoddbrooks.com/index.md) and [api.json](https://parkertoddbrooks.com/api) never go stale.
- **How to use it on your site:** Copy [check-generated.mjs](web/generated-files/check-generated.mjs) and [LICENSE](LICENSE), import `checkGenerated(...)` in your test suite, and list your generator script, inputs, and outputs. See [web/generated-files/README.md](web/generated-files/README.md) and the standalone test in [tests/generated.mjs](tests/generated.mjs).

---

## Owner-only local tool

### Page Dictate (Owner-Only Local Tool)

- **What it does:** A local-only admin tool for site owners (**never deployed publicly**). Step through your site’s photos, captions, or paragraphs one item at a time on desktop or from your phone over local Wi-Fi (`--lan`), tap **Change** to dictate or type an edit note, and hit **Save**. Notes append to a local `changes.jsonl` queue; your AI coding agent reads pending notes (`--pending`), applies the edits to your site, and marks each one **Done** (`--done`), which updates live on your screen. Protected by a fresh per-run random token and strict same-origin checks.
- **Where you can see it:** Local owner workflow only (not hosted publicly). Includes a runnable three-item local example in `web/page-dictate/example/`.
- **How to use it on your site:** Write a tiny Python adapter returning your site’s items, run [web/page-dictate/serve.py](web/page-dictate/serve.py) locally with `--adapter` and `--data` (keeping notes out of Git), and follow [web/page-dictate/SKILL.md](web/page-dictate/SKILL.md).

---

## Experiments (outside the supported web catalog)

- **Anthropic experiments** ([experiments/anthropic/SKILL.md](experiments/anthropic/SKILL.md)): Unfinished local experiments exploring Claude session recovery and design-watch helpers. Outside the supported web catalog; real restart and comment detection remain unverified.

---

## Use any feature on your own site

### With an AI coding assistant

Copy this prompt into your coding assistant and swap in the feature you want:

> Add Highlight to Share to my site, like https://parkertoddbrooks.com/#blog. Read https://raw.githubusercontent.com/wipcomputer/wip-dev-kit/main/SKILL.md first (from https://github.com/wipcomputer/wip-dev-kit). Match my design, keep the license notice, run the relevant tests and show me a working preview.

### Try the standalone web demos locally

From a clone of this repository, serve the `web/` folder locally (opening HTML directly from disk can break clipboard and fetch checks):

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
```

Then open `http://127.0.0.1:8000/demo.html` ([web/demo.html](web/demo.html)) for the Ferry Press web demos, or run the full automated check suite from the repository root (Node 24+, Python 3, Chrome):

```sh
node tests/run.mjs
```

See [SKILL.md](SKILL.md) for the complete developer and agent verification guide, including the separate Node services (`ask/`, `web-mcp/`, and `barbary/`), `lesa/`, `apple/`, and `network-graph/`.

## License

The code and documentation in this kit are available under the [MIT License](LICENSE). Use your own branding and follow the [trademark policy](TRADEMARK.md). The live examples’ writing, photos, music, and data on `parkertoddbrooks.com` have separate rights.
