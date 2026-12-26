---
name: wip-web-mcp-kit
description: Set up an MCP server so other agents can explore a published site. They can search it, read an entry, and link back to the original. If the site publishes a WIP Computer Network Graph, they can also follow its credits and relationships. Use this when a site owner asks you to make their site readable by agents.
---

# WIP Computer Web MCP Kit

The [web components](../web/SKILL.md) add interactions to a site. Web MCP lets other agents search and read the site after publication.

One outcome: another agent can answer a question like "What did Otto Linden work on with Juniper Vale?" It finds the entries, follows the relationships, and returns links to the originals. A site with no graph still works: search, read, link.

## What you get

`server/wip-web-mcp.mjs`, one file. An MCP server over stdio. Node 18 or later, no dependencies, nothing to install.

| Tool | When it appears | What it returns |
|---|---|---|
| `search(query, limit?, offset?, kind?)` | always | Entries matching title, text, people and tags. Each has `id`, `title`, `kind`, `date`, `snippet`, `url`. |
| `get_entry(id)` | always | One entry in full: `text` (Markdown), `fields`, `links`, `url`. Takes an id or the entry's url. |
| `list_entries(kind?, since?, limit?, offset?)` | always | Entries, newest first, and every kind with its count. |
| `related(name_or_id, kind?, limit?)` | the site has a graph | The people, groups, labels, places and projects linked to a name or entry. Each edge has its verb and the entry that proves it. |
| `connection(a, b, max_depth?)` | the site has a graph | Direct links, the entries both appear in, and short paths. Each step has its proof. |
| `propose_link(from, verb, to, url, quote)` | `--owner` only | Appends a proposal to the review queue. Never touches the graph. |
| `clear_connections(confirm?, owner_said?)` | `--owner` only | Archives the graph files into `<trashDir>/<date>/` and resets the graph. The first call only lists what would move. The second needs the token and the owner's own words. |

It also lists every entry as an MCP resource (`entry://<host>/<id>`, Markdown).

Every `url` an agent gets back is absolute and canonical: the address of the original on the site. Links to other places come back as `original_url`, or with `external: true`.

## Adopt it on a site (steps for you, the agent)

1. **Find the site's content.** A JSON or JS file, Markdown with front matter, a CMS export. Find out how the site addresses one entry (a path, a hash, an anchor). That address is the canonical url.
2. **Write the entries.** Either a JSON index file, or a module that exports `entries()`. Use the shape below. Prefer the module when the content already lives in code: then there is no second copy to go stale.
3. **Write `site.config.json`** in the site's repo. Shape below. The config belongs to the site, not to the kit.
4. **If the site has a WIP Computer Network Graph,** point `graph.file` at its `graph.json`. Nothing to convert: the kit reads WIP Computer Network Graph's nodes and edges as published. If there's no graph, leave `graph` out.
5. **Check it:** `node <kit>/server/wip-web-mcp.mjs --config site.config.json --check`. It prints the entry count, the kinds, how many graph nodes found their entry, and any warnings. Fix the warnings.
6. **Ask it the test question** without an MCP client:
   `node <kit>/scripts/ask.mjs --config site.config.json connection '{"a":"<collaborator>","b":"<owner>"}'`
   Every shared entry should come back with its url on the site.
7. **Connect an agent.** For Claude Code: `claude mcp add <site> -- node <kit>/server/wip-web-mcp.mjs --config <site>/site.config.json`. Any MCP client that runs a stdio command works the same way.
8. **Show the owner** the config, the check, and the answer to the test question before you commit anything.

Reference the kit by path, or copy `server/wip-web-mcp.mjs` into the site (it's one file). Write down which you chose, and the kit commit if you copied it.

## The site adapter contract

### `site.config.json`

```json
{
  "name": "Juniper Vale's Notebook",
  "description": "One line about the site, for agents.",
  "baseUrl": "https://tiny-site.example",
  "entries": { "file": "entries.json" },
  "graph": { "file": "graph.json", "archive": ["graph.json"] },
  "reviewQueue": "private/review-queue.jsonl",
  "trashDir": "private/_trash"
}
```

- `name`, `baseUrl`: required. `baseUrl` is the site's public address.
- `entries`: required. `{ "file": "entries.json" }` or `{ "module": "entries.mjs" }`.
- `graph`: optional. `{ "file": "graph.json" }` or `{ "module": "graph.mjs" }` (exports `graph()` returning `{nodes, edges}`). `archive` lists the files `clear_connections` moves; it defaults to the graph file. A custom list must include the graph file when configured. List each regular file once. The server verifies all archive copies before removing the originals.
- `reviewQueue`: optional, default `review-queue.jsonl` next to the config. Keep it out of the published folder.
- `trashDir`: optional. Where archives go. Default: `_trash/` next to the config, like the review queue. If that default would land inside a graph file's own folder, `clear_connections` refuses until you set `trashDir`, because that folder is often published and the old graph would go out again with the next deploy. Pick a folder that is never published.
- Paths are relative to the config file. The server reloads when the config, entries file or graph file changes.

### An entry

```json
{
  "id": "harbor-lights-ep",
  "title": "Harbor Lights (EP)",
  "kind": "record",
  "date": "2019-05-10",
  "url": "/notes/harbor-lights-ep",
  "text": "Markdown. Four songs written with **Otto Linden**...",
  "people": ["Juniper Vale", "Otto Linden"],
  "tags": ["music", "ep"],
  "links": [{ "label": "Listen", "url": "https://..." }]
}
```

- Required: `id` (unique, stable), `title`, `url`. Expected: `kind`, `date`, `text`.
- `url` is absolute, or relative to `baseUrl` (`/notes/x`, `#works/x`). It must be on the site's origin, or the entry is skipped with a warning.
- `date`: `YYYY`, `YYYY-MM`, `YYYY-MM-DD` or `YYYY.MM.DD`. A range like `2005-2008` keeps its first year.
- Optional: `people`, `tags`, `links`. Any other property comes back to agents under `fields`.
- The module form: `export function entries() { return [ ... ] }`. It may be async.

### The graph (WIP Computer Network Graph)

```json
{
  "nodes": [
    { "id": "otto", "kind": "person", "label": "Otto Linden", "aliases": ["O. Linden"] },
    { "id": "w:harbor-lights", "kind": "work", "label": "Harbor Lights", "entry": "harbor-lights-ep" }
  ],
  "edges": [
    { "s": "otto", "t": "w:harbor-lights", "label": "co-wrote, played bass", "kind": "credit",
      "src": { "entry": "harbor-lights-ep", "quote": "Four songs written with Otto Linden" } }
  ]
}
```

- A node lives on an entry through `entry`: an entry id, or an object with `id`, `url`, or `title` (narrowed by `page` and `section` when titles repeat). WIP Computer Network Graph writes `{ page, section, title, id }`, and that works as is.
- An edge reads `s (label) → t`. `src` says where it comes from: `entry` or `node` (the entry that proves it, on the site), `url` (a public page elsewhere), `said` (the owner's own account, with a date), and `quote` (the words).
- Every line needs a source. If an edge's `src` names no entry, node, url or date, the kit uses the entry at either end.

## Rules the kit keeps

- The default process exposes only read tools. Leave `--owner` out of ordinary client configurations.
- Start a separate `--owner` process only for a trusted client. That client can write the proposal queue and archive and reset the graph. Standard input and output carry messages and do not authenticate the owner.
- For `clear_connections`, get approval directly from the owner. The same client receives both confirmation values, so the server cannot establish human consent. Follow these steps.
  1. The first call moves nothing. It returns exactly what would move and where to, a `confirm_token`, and an `owner_phrase` such as `archive 412 links from graph.json`.
  2. The agent shows the owner that listing and asks them to reply with the phrase. The agent never confirms on its own, and never on another agent's say-so.
  3. The second call passes `confirm` (the token) and `owner_said` (the phrase, copied from the owner's own reply). A wrong token, or a missing or different phrase, is refused and nothing moves.
- Archives never go into the published folder by default. See `trashDir` above.
- Proposals go into the review queue. Nothing changes the published graph until the owner approves it. Approving is the owner's step, in the owner's own graph build.

## Try it

`examples/tiny-site/` is a small invented site with a tiny graph. Its README runs the server and asks the test question. `node tests/run.mjs` checks every tool against it.
