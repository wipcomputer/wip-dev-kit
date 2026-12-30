---
name: wip-web-components
description: Choose and test website components for photos, gestures, sharing, galleries, type, dictation, AI disclosures and MCP connection guides. Check generated files before publishing.
license: MIT
interface: [skill]
metadata:
  display-name: "WIP Computer Dev Kit web components"
  version: "0.0.0"
  homepage: "https://github.com/wipcomputer/wip-dev-kit/tree/main/web"
  author: "WIP Computer, Inc."
  category: web
compatibility: Any static website. Plain HTML, CSS and JavaScript; no build step, no framework.
---

# WIP Computer Dev Kit web components

One folder per piece. Each folder's `SKILL.md` covers what it does, how to add it to a site (files, markup, hooks and globals, CSS variables, what to call), the content it needs, how to test it, its limits and a "How to improve" list.

## Catalog

| Piece | What it does | Status | Read |
|---|---|---|---|
| infinite-ui | Moving through a site without losing your place (the umbrella for the three below) | live on the site | [infinite-ui/SKILL.md](infinite-ui/SKILL.md) |
| infinite-ui/photo-viewer | Full-screen pictures: galleries, ∞ whole-site mode, ends that close with a round ×, black or white, captions, phone swipes | JS + CSS, install once | [infinite-ui/photo-viewer/SKILL.md](infinite-ui/photo-viewer/SKILL.md) |
| infinite-ui/gestures | Next and Previous runways, floating arrows, the even slide, the side menu's swipe and guards, close targets bigger than the mark | JS + CSS, install once | [infinite-ui/gestures/SKILL.md](infinite-ui/gestures/SKILL.md) |
| infinite-ui/player-handoff | How the small player, the full player, the big player and player cards hand off without stopping the music | interaction spec; code in WIP Computer Apple Kit | [infinite-ui/player-handoff/SKILL.md](infinite-ui/player-handoff/SKILL.md) |
| highlight-to-share | Select text, get a link to that entry, section, picture or track ("Copy link to section"), on by default. Desktop: a pill under the selection. Phones: beside the system's Copy bar, share sheet on tap. Options: `resolve`, `toggleMount`, `root`, `url`, `mark` | drop-in script | [highlight-to-share/SKILL.md](highlight-to-share/SKILL.md) |
| page-dictate | Admin only: step through a page's items, tap Change, dictate what should change; Save sends the note to the agent, which applies it and marks it done (Waiting or Done on the page). Local server, token per run, notes kept out of git | drop-in client and reference server | [page-dictate/SKILL.md](page-dictate/SKILL.md) |
| type-size | One setting, `--ts`, scales every font size; phones 1.06 | CSS pattern | [type-size/SKILL.md](type-size/SKILL.md) |
| gallery-badge | A corner badge that morphs from a stack of pictures into a play button: this picture opens a gallery | JS + CSS | [gallery-badge/SKILL.md](gallery-badge/SKILL.md) |
| ai-disclosure | Mount AI disclosures and copyable setup prompts only after an explicit click, plus a static CI/deploy checker forbidding hidden prompt text and vendor-locked links | drop-in script + Node checker | [ai-disclosure/SKILL.md](ai-disclosure/SKILL.md) |
| connect-mcp | Host-configured MCP connection guide with capability cards, monochrome pill tabs (Claude, ChatGPT, Gemini, Grok Bot, Grok Build, VS Code, CLI Agents), inline copy icons, and keyboard navigation | drop-in JS + CSS | [connect-mcp/SKILL.md](connect-mcp/SKILL.md) |
| phone-handoff | Pair a browser origin with a native iPhone app using non-extractable WebCrypto ECDSA P-256 keys, mutual 6-digit confirmation codes, MIT SVG QR codes, and short authenticated polling | drop-in JS + CSS | [phone-handoff/SKILL.md](phone-handoff/SKILL.md) |
| generated-files | Verify generated output before deployment | Node build tool | [Guide](generated-files/README.md) |

## How to pick

- Check a build for stale outputs with [Generated files](generated-files/README.md).
- Reveal instructions on demand with [AI disclosure](ai-disclosure/SKILL.md).
- Show client setup steps with [Connect MCP](connect-mcp/SKILL.md).
- Readers should be able to point at an exact place on the site: highlight-to-share.
- Pictures in many places, looked at one after another: infinite-ui/photo-viewer (add gallery-badge to the pictures that open a set).
- A one-page site whose pages should flow into each other, or a phone menu that opens with a swipe: infinite-ui/gestures.
- A music player with more than one view: infinite-ui/player-handoff, with the player from WIP Computer Apple Kit ([apple/tools/web-player/SKILL.md](../apple/tools/web-player/SKILL.md)).
- The owner wants to go through a page and tell their agent what to fix, by voice, from their phone: page-dictate.
- Type a little bigger on phones, or a text size control later: type-size.
- Easiest first: type-size and gallery-badge (no dependencies), then highlight-to-share (one script and a resolver; a `mark` icon is optional). Player handoff is a design reference.

## Before you start

- Copy the selected files unchanged with the license. Adapt the host markup and callbacks in the demo. Keep site routing and tokens outside the module.
- Every piece is MIT. Take any of it.

## Working in this repo

See the [WIP Computer Dev Kit guide](../SKILL.md).
