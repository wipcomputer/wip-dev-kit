---
name: wip-dev-kit
description: Find a WIP Computer Dev Kit feature, reuse its MIT source in a project, and verify the result. Includes web UI, Network Graph, Web MCP, Apple playback, Lēsa and Anthropic experiments.
license: MIT
---

# WIP Computer Dev Kit

1. Read [catalog.json](catalog.json) first to inspect all 18 supported features, readiness tiers, compatibility assumptions, source file paths, verification commands, and 7 cross-feature recipes in one pass (or browse the [feature catalog](#feature-catalog) below and [RECIPES.md](RECIPES.md) for multi-feature combinations).
2. Use the published implementation directly under the [MIT License](LICENSE). Copy the license with the selected files. Record the upstream revision and paths so the owner can compare updates.
3. Adapt selectors, routing, content and configuration to the destination project. Use the owner's data and assets. Check [branding](TRADEMARK.md) and third-party dependencies separately.
4. Run the smallest relevant example first. Test the interaction on the destination, including touch and keyboard behavior where applicable. Report what was exercised and any missing credentials or unverified behavior.
5. Scope installation to the chosen feature. Editing a site requires no global installer. Starting owner-mode services, enabling hooks, scheduling background jobs and deploying are separate actions.

## Compatibility and environment assumptions

Every feature in [catalog.json](catalog.json) carries explicit compatibility statuses (`verified`, `requires-adaptation`, `unsupported`, `unknown`) instead of guessing:

- **Static HTML sites:** All browser UI components (`Highlight to Share`, `Lēsa Web Orb`, `Photo Viewer`, `Page Gestures`, `Gallery Badge`, `Type Size`, `Aptik Music Player`, `Network Graph`, `Connect MCP`, `AI Disclosure`) are verified on plain static HTML with zero build step and zero runtime dependencies.
- **React, Vue, Astro, Next.js, and SPAs:** `Type Size` and build/server kits (`Playlist Insights`, `Web MCP`, `Generated Files`) work directly. Browser UI scripts that attach document listeners or overlays require a small mount/unmount adapter tied to your framework lifecycle (`ctrl.destroy()`, `unmountAll()`, or host route hooks) so listeners do not leak across client-side navigation.
- **WordPress and CMS themes:** `Type Size` works directly; self-contained UI scripts (`Highlight to Share`, `Photo Viewer`, `Gallery Badge`, `Connect MCP`, `AI Disclosure`) require enqueueing the asset and wiring host selectors; `Page Gestures` is unsupported on traditional server-rendered multi-page themes.
- **Servers vs. static components:** `Ask` (Node 24+ `node:sqlite`), live `Web MCP --http` (Node 18+), and local-only `Page Dictate` (Python 3) require server processes. Keep read-only `Web MCP` and write-capable `Ask` as separate servers and display them side by side with `Connect MCP`.

For changes to the kit itself, keep each module independently usable. Run its checks from that module’s folder and verify relative links from a clean checkout.

## Verification

Run `node tests/run.mjs` from the repository root with Node 24+, Python 3 and Chrome. Use `CHROME_PATH` for a nonstandard installation. The tests copy the advertised files to empty folders before exercising the examples. For individual checks run `node tests/run.mjs` inside web, network-graph, lesa, apple, web-mcp, ask or barbary.

## Preview a web example

From the repository root, serve the web examples on your machine.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
```

Open [the demo index](http://127.0.0.1:8000/demo.html). GitHub shows HTML source, and opening a file directly can break clipboard or data loading. Stop the server with Control-C. Use the module guides for the separate Node services.

## Feature catalog

| Feature | Source and setup |
| --- | --- |
| Check generated Markdown and other files before publishing | [Generated files](web/generated-files/README.md) · [Live Markdown](https://parkertoddbrooks.com/index.md) · [Discovery JSON](https://parkertoddbrooks.com/api) |
| Mount AI instructions and copyable prompts only on click | [AI disclosure](web/ai-disclosure/SKILL.md) · [Demo](web/ai-disclosure/demo.html) |
| Show a multi-client MCP connection guide with copyable endpoints | [Connect MCP](web/connect-mcp/SKILL.md) · [Demo](web/connect-mcp/demo.html) |
| Select text and share a link to the passage | [Highlight to Share](web/highlight-to-share/SKILL.md) · [Single-page example](web/highlight-to-share/example.html) |
| Browse photos or move between sections | [Photo viewer](web/infinite-ui/photo-viewer/SKILL.md) · [Gestures](web/infinite-ui/gestures/SKILL.md) · [Player handoff design](web/infinite-ui/player-handoff/SKILL.md) |
| Mark gallery covers or adjust text size | [Gallery badge](web/gallery-badge/SKILL.md) · [Type size](web/type-size/SKILL.md) |
| Dictate edits as the site owner | [Page Dictate reference](web/page-dictate/SKILL.md) |
| Explore connections between people and projects | [Network Graph](network-graph/SKILL.md) · [Playlist Insights](network-graph/docs/use/playlist-insights.md) |
| Search a site and publish agent surfaces | [Web MCP](web-mcp/SKILL.md) · [Local example](web-mcp/examples/tiny-site/README.md). Read-only stdio or Streamable HTTP; deterministic `api.json`, `sitemap.md`, `skills.md`, `rss.xml`. |
| Accept reader and agent notes with shareable reply links and an isolated owner inbox | [Ask](ask/SKILL.md) · [Local demo](ask/examples/tiny-site/README.md). Zero-dependency Node 24 + `node:sqlite`, Streamable HTTP MCP, split public and owner listeners. |
| Pair a browser origin with a native iPhone app for Face ID handoff | [Phone handoff](web/phone-handoff/SKILL.md) · [Demo](web/phone-handoff/demo.html). WebCrypto ECDSA P-256 in IndexedDB, mutual confirmation code, MIT SVG QR encoder, short polling. |
| Run a zero-password Barbary, Switchboard agent skill, public or private Exchange directory (per-Barbary Lantern, Lightship, Lighthouse age badges), and public Foundry build shop behind an isolated Tailscale Serve sidecar | [Barbary](barbary/SKILL.md) · [Switchboard skill](barbary/switchboard/SKILL.md) · [Sidecar guide](barbary/door/sidecar.md) · [Local demo](barbary/examples/tiny-barbary/README.md). Zero-dependency Node 24 + `node:sqlite`, Unix-socket Door, Proof-of-Room verifier, bearer-only heartbeats, live SSE revocation. |
| Play music across pages and player views | [Apple web player](apple/tools/web-player/SKILL.md) · [Interactive docs & playground](https://kit.wip.computer/aptik/) · [One-album example](apple/tools/web-player/examples/one-album/index.html) · [Second-site example](apple/tools/web-player/examples/second-site/index.html). Supports `AptikLists.card()` constraints (hamburger, puller, track cap, cue timer, Liner notes, hover preview, `shareWork`) and optional Phone Handoff. MusicKit sign-in remains unverified. |
| Add an interactive orb and selection menu | [Lēsa web component](lesa/SKILL.md) · [Demo](lesa/demo.html) |

### Experiments (outside the supported web catalog)

- Explore Claude session recovery and design updates: [Anthropic experiments](experiments/anthropic/SKILL.md). Real restart and comment detection remain unverified.

## Use one feature

For a standalone example, run these commands from a clone of this repository in a directory where `share-demo` does not exist.

```sh
mkdir share-demo &&
cp LICENSE web/highlight-to-share/example.html web/highlight-to-share/highlight-to-share.js share-demo/ &&
python3 -m http.server 8000 --bind 127.0.0.1 --directory share-demo
```

Open [the example](http://127.0.0.1:8000/example.html), select text and copy the link. Open it in another tab to check that it returns to the selected passage. Stop the server with Control-C. For your own site, adapt the two functions in the example to your headings and URLs. [See all options](web/highlight-to-share/SKILL.md).

## Work from source

Use GitHub’s **Fork** to maintain your own version, or **Code → Download ZIP** to get a snapshot. For a local Git checkout, use **Code → HTTPS** and run `git clone` with the copied address. Each module has its own setup. Run its commands from the module folder unless the instructions specify another directory. No repository-wide installation is required.

The license covers the kit code and documentation. Use your own content, credentials and [branding](TRADEMARK.md). A site that uses this code can contain separate writing, photos, recordings and data. Check those permissions separately.
