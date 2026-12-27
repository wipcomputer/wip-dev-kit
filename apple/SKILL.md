---
name: wip-apple-kit
description: Stopgap tools for putting Apple Music on your person's own website, in their own design. Today one tool, the web player (the Aptik Music Player): track lists with play buttons (30-second previews, no account), a desktop bar, a one-page pop-out player on phones, a pop-up big player on desktop, player cards, links to one track, and Sign in with Apple Music for full tracks. Use when your person wants their records, mixes or playlists to play on their site.
license: MIT
interface: [skill]
metadata:
  display-name: "WIP Computer Apple Kit"
  version: "0.0.0"
  homepage: "https://github.com/wipcomputer/wip-dev-kit/tree/main/apple"
  author: "WIP Computer, Inc."
  category: web
compatibility: Any static website. Node 18 or later for the scripts. Full tracks need an Apple Developer account (a MusicKit key) and listeners with Apple Music.
---

# WIP Computer Apple Kit

Features Apple Music on the web does not give a website yet. Each tool is a stopgap: when Apple ships its own, use theirs.

## Catalog

| Tool | What it does | Status | Read |
|---|---|---|---|
| web-player | The Aptik Music Player: track lists that play, a desktop bar, the pop-out player (a one-page sheet on phones, a pop-up window on desktop) with release lines, album rows, share and film posters, player cards, lock-screen controls, hosted tracks streamed in pieces, links to one track | source module with two runnable examples | [tools/web-player/SKILL.md](tools/web-player/SKILL.md) |
| previews and track lists | `fetch-previews.mjs`: tracks, lengths, preview links, covers, release dates and copyright lines from Apple's public catalog, continuous DJ mixes from their public Apple Music pages, and releases built from songs on other Apple albums | in progress: part of web-player | [tools/web-player/SKILL.md](tools/web-player/SKILL.md) |
| sign in for full tracks | `make-musickit-token.mjs` and MusicKit on the Web | built, untested until a key exists | [tools/web-player/SKILL.md](tools/web-player/SKILL.md) |

## How to pick

- Your person wants music on their site to play there, in their design: web-player.
- An Apple Music embed (`embed.music.apple.com`) is enough for them: use Apple's, not this.
- They only need track lists and covers as data: run `fetch-previews.mjs` and stop there.

## Before you start

- Start with [the web player guide](tools/web-player/SKILL.md) and the examples ([one-album](tools/web-player/examples/one-album/index.html) and [second-site](tools/web-player/examples/second-site/index.html)). The examples use local test tones and illustrations. No package install or Apple account is needed.
- Optional catalog and token helpers live in `tools/web-player/integrations/`. MusicKit sign-in and full-track playback still need an end-to-end test with a key.
- Never ask for, write or commit a MusicKit key (`*.p8`). Your person makes the token on their own computer.

## Working in this repo

See the [WIP Computer Dev Kit guide](../SKILL.md).
