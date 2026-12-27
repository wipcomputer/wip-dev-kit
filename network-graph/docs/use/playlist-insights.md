# Use Playlist Insights for your own playlists

> **What this page is.** A setup guide, written to be read by you and by the AI you choose to work with. It's plain text. Nothing on this site sends it anywhere or runs it for you. If you paste it into your AI, it asks for one thing only: help running the scripts below on your own public playlists, with you approving each step.

**Playlist Insights** works out stats for a set of playlists: top artists, labels and records, genres, eras, how new the music was, and what lasts year after year. It keeps the playlists you made (taste) apart from Apple Music Replay (listening).

- **License:** MIT. Copyright (c) 2026 WIP Computer, Inc. It's part of WIP Computer Network Graph.
- **Module:** [Network Graph](../../README.md) in WIP Computer Dev Kit.
- **Needs:** Node 18 or later, and public Apple Music playlist links. No accounts and no API keys.

## The scripts

These are adapted from the scripts that run it on a working site, with the owner's name and playlists taken out, copied into this repo under [`reference/example-site/README.md`](../../reference/example-site/README.md). Run them in this order.

| Script | What it does |
|---|---|
| [`scripts/fetch-tracklists.mjs`](../../reference/example-site/scripts/fetch-tracklists.mjs) | Saves each playlist's tracks from its public Apple Music page. |
| [`scripts/enrich-tracklists.mjs`](../../reference/example-site/scripts/enrich-tracklists.mjs) | Adds label, genre and release date from Apple's public catalog lookup. |
| [`scripts/enrich-open-data.mjs`](../../reference/example-site/scripts/enrich-open-data.mjs) | Adds ISRC, tempo and related artists (Deezer), and artist origin and style (MusicBrainz). |
| [`scripts/build-playlist-stats.mjs`](../../reference/example-site/scripts/build-playlist-stats.mjs) | Works out the stats into `playlist-stats.json`. |

Each script caches what it looks up, so a rerun only asks about new songs.

## Steps (for you and your AI)

1. **List your playlists.** Give the AI your public Apple Music playlist links, and say which are yours (taste) and which are Apple Music Replay (listening). The fetch script reads the list from the site's content file (`js/content.js`), so the AI points it at yours. If you name a playlist series after places, set `CITY_PREFIX` and `CITIES` in `build-playlist-stats.mjs`.
2. **Set your contact for MusicBrainz.** Its rules ask every app to send a User-Agent with contact details. Put in your own; never anyone else's.
3. **Run the four scripts in order.** A playlist whose page holds fewer tracks than its count is marked *partial*, never guessed.
4. **Use the results.** Ask your AI questions of `playlist-stats.json` and `tracklists.json` ("Which artists keep coming back?"), or build a page from them.

**What the AI should do along the way:** show each change before making it, keep everything on your machine, and keep taste and listening apart unless you ask to see them together.

## Ask for help

Include a minimal example and the relevant module path when reporting a problem. Remove personal data and credentials.
