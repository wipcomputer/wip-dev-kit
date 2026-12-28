# Example site files

These files are adapted from the ones that run WIP Computer Network Graph and Playlist Insights on a working site, copied here so the setup guides in `docs/use/` can point to them. The site owner's name, data and examples are replaced with made-up ones: set `OWNER_NAME` in the graph build to your own name. They are wired into that site (its page shell, its styles, its photo viewer), so treat them as a model to adapt, not a package to install. For a drop-in standalone viewer, start with [network-graph.js](../../network-graph.js) and [network-graph/SKILL.md](../../SKILL.md).

| File | What it does |
|---|---|
| `../../network-graph.js` | The graph viewer: plain SVG and JavaScript, no libraries. |
| `scripts/build-graph-claude-opus-5-5.mjs` | The graph build: reads the site's content and writes `graph.json`. |
| `data/graph-example.json` | A small made-up example of the output: one dot (Northwind Audio) and what links to it from the site and public sources, each line with its source. Every name and source in it is invented. |
| `scripts/fetch-tracklists.mjs` | Playlist Insights, step 1: each playlist's tracks from its public Apple Music page. |
| `scripts/enrich-tracklists.mjs` | Step 2: label, genre and release date from Apple's public catalog lookup. |
| `scripts/enrich-open-data.mjs` | Step 3: ISRC, tempo and related artists (Deezer), artist origin and style (MusicBrainz). Put your own contact in its User-Agent. |
| `scripts/build-playlist-stats.mjs` | Step 4: the stats, into `playlist-stats.json`. |

MIT License. Copyright (c) 2026 WIP Computer, Inc.

## Graph build inputs

The [sample page](../../sample/index.html) reads the finished example JSON. To adapt the build script instead, work in a copy of this directory. Supply these files relative to this folder.

| Path | Contents |
| --- | --- |
| `js/content.js` | Trusted site code that sets `window.SITE`. The script reads works, photography, profile chapters and photos, blog entries, tech projects and playlist collections. |
| `data/tracklists.json` | A `playlists` array. Use `{"playlists":[]}` for a site without playlists. |
| `data/connections/claude-opus-5-5/story-links.json` | A `links` array for relationships stated in your writing. |
| `data/connections/claude-opus-5-5/public-links.json` | A `links` array and a `sources` object for published evidence. |
| `data/connections/claude-opus-5-5/firsthand.json` | A `links` array for accounts you have permission to publish. |

These inputs belong to your site. The script executes `content.js`, so only use code you trust. Adapt the property names to your data and set `OWNER_NAME` before running `node scripts/build-graph-claude-opus-5-5.mjs`. It writes `graph.json` and `playlists.json` alongside the three link files. Check the output for private material before sharing it.
