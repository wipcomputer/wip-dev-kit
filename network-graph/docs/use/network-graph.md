# Use WIP Computer Network Graph on your own site

> **What this page is.** A setup guide, written to be read by you and by the AI you choose to work with. It's plain text. Nothing on this site sends it anywhere or runs it for you. If you paste it into your AI, it asks for one thing only: help setting up the software below on your own site, with you approving each step.

**WIP Computer Network Graph** draws a map of everything on a site and how it connects: people, works, places, photos and playlists, with every line carrying its source. Point at a dot to bring its connections forward, click to follow them, and scrub the timeline to see a year.

- **License:** MIT. Copyright (c) 2026 WIP Computer, Inc.
- **Module:** [Network Graph](../../README.md) in WIP Computer Dev Kit.
- **Needs:** a static website (any host), and Node 18 or later for the build step. No server, no database, no accounts.

## The files

These are adapted from the files that run it on a working site, with the owner's name, data and examples replaced by made-up ones, copied into this repo under [`reference/example-site/`](../../reference/example-site/). Each one carries the MIT line.

| File | What it does |
|---|---|
| [`js/connections-claude-opus-5-5.js`](../../reference/example-site/js/connections-claude-opus-5-5.js) | The viewer: plain SVG and JavaScript, no libraries. |
| [`scripts/build-graph-claude-opus-5-5.mjs`](../../reference/example-site/scripts/build-graph-claude-opus-5-5.mjs) | The build: reads the site's content and writes `graph.json`. |
| [`data/graph-example.json`](../../reference/example-site/data/graph-example.json) | A made-up example of the output: one dot and everything linked to it, `nodes` and `edges`, each with its source. |

Today the viewer is still wired into the site it came from: its page shell, its styles and its photo viewer. Setting it up on your site means lifting it out and pointing it at your own data, as in the steps below. A standalone viewer and build are coming in this repo.

## Steps (for you and your AI)

1. **Find your content.** Where does your site keep its work, people and places? A JSON or JavaScript file, Markdown files with front matter, or a CMS export all work.
2. **Map it to the graph format.** Write a small script that turns your content into:
   - `nodes`: `{ id, kind, label, year, img }`, where `kind` is one of person, group, work, company, place, photo, writing, project.
   - `edges`: `{ s, t, label, kind, src }`, where `src` names where the connection comes from (a page on your site, a URL, or your own account with a date).
3. **Never invent a connection.** Every line needs a source. If something isn't written down, the AI should ask you, not guess.
4. **Build `graph.json`** with that script, using `scripts/build-graph-claude-opus-5-5.mjs` as the model. Set `OWNER_NAME` at its top to your name, as your site's credits print it.
5. **Add the viewer.** Copy `js/connections-claude-opus-5-5.js`, give it a page and a mount point, point it at your `graph.json`, and rename `window.SITE_CONNECTIONS` if your site already uses that name.
6. **Check it in a browser:** dots, lines, the panel, the timeline. Then publish.

**What the AI should do along the way:** show each change before making it, keep everything on your machine and your site, and leave your existing pages alone unless you say otherwise.

## Ask for help

Include a minimal example and the relevant module path when reporting a problem. Remove personal data and credentials.
