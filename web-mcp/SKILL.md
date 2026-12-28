---
name: wip-web-mcp-kit
description: Set up an MCP server so other agents can explore a published site. They can search it, read an entry, and link back to the original. If the site publishes a WIP Computer Network Graph, they can also follow its credits and relationships. Use this when a site owner asks you to make their site readable by agents.
---

# WIP Computer Web MCP Kit

The [web components](../web/SKILL.md) add interactions to a site. Web MCP lets other agents search and read the site after publication.

One outcome: another agent can answer a question like "What did Otto Linden work on with Juniper Vale?" It finds the entries, follows the relationships, and returns links to the originals. A site with no graph still works: search, read, link.

## What you get

`server/wip-web-mcp.mjs` with zero-dependency modules (`core.mjs`, `http.mjs`, `agent-surfaces.mjs`, `owner.mjs`). Runs over stdio or read-only Streamable HTTP (`--http`). Node 18 or later (Node 24 LTS recommended for hosted servers; tested on Node 22+), nothing to install.

| Tool | When it appears | What it returns |
|---|---|---|
| `search(query, limit?, offset?, kind?)` | always | Entries matching title, text, people and tags. Each has `id`, `title`, `kind`, `date`, `snippet`, `url`. |
| `get_entry(id)` | always | One entry in full: `text` (Markdown), `fields`, `links`, `url`. Takes an id or the entry's url. |
| `list_entries(kind?, since?, limit?, offset?)` | always | Entries, newest first, and every kind with its count. |
| `related(name_or_id, kind?, limit?)` | the site has a graph | The people, groups, labels, places and projects linked to a name or entry. Each edge has its verb and the entry that proves it. |
| `connection(a, b, max_depth?)` | the site has a graph | Direct links, the entries both appear in, and short paths. Each step has its proof. |
| `propose_link(from, verb, to, url, quote)` | stdio `--owner` only | Appends a proposal to the review queue. Never touches the graph. |
| `clear_connections(confirm?, owner_said?)` | stdio `--owner` only | Archives the graph files into `<trashDir>/<date>/` and resets the graph. The first call only lists what would move. The second needs the token and the owner's own words. |

It lists every entry as an MCP resource (`entry://<host>/<id>`, Markdown) and advertises the URI template `entry://<host>/{id}` in `resources/templates/list`.

In `--http` mode it supports both the `2026-07-28` stateless MCP spec (`server/discover`, `_meta`, `MCP-Protocol-Version` / `Mcp-Method` / `Mcp-Name` validation) and the `2025-11-25` / `2025-06-18` / `2025-03-26` `initialize` handshake. Browser `GET /mcp` (`Accept: text/html`) returns a self-contained HTML connection guide; SSE probes return `405`; plain JSON probes return `405` with self-documenting example payloads; `DELETE /mcp` returns `405`; `GET /healthz` returns release identity and counts.

Every `url` an agent gets back is absolute and canonical: the address of the original on the site. Links to other places come back as `original_url`, or with `external: true`.

## Pairing with Ask

Web MCP (`/mcp`) and [Ask](../ask/SKILL.md) (`/ask/mcp`) are intentionally separate servers: hosted Web MCP stays strictly read-only and refuses extra or owner tools, while Ask owns SQLite storage and its isolated owner inbox. Use [Connect MCP](../web/connect-mcp/SKILL.md) to present both capabilities side by side on your site rather than combining the two processes.

## Static agent surfaces (`agent-surfaces.mjs`)

`server/agent-surfaces.mjs` is pure and deterministic (zero wall-clock timestamps). Pass `agents.mcp = false` (and optionally `agents.apiPath = '/api.json'`) on static-only sites that do not host a live `/mcp` server so `api.json`, `sitemap.md`, and `skills.md` omit `/mcp`. Copy it into a site's build or run `--build-surfaces <dir>` to generate:

- `api.json` (served at `/api`): static JSON discovery document pointing to `/mcp`, `/index.md`, `/sitemap.md`, `/sitemap.xml`, `/llms.txt`, `/skills.md`, `/rss.xml`, optional `/connections.md` and `/data/connections-summary.json`, plus optional `throughLines`, `themes`, `mcp.examples`, sections, data, and skills.
- `sitemap.md`: compact Markdown index of discovery URLs, optional through-lines, sections, optional themes, and entries (with optional inline theme labels, short outcome summaries, and related links).
- `skills.md`: YAML frontmatter + curated catalog of reusable guides and components.
- `rss.xml`: valid RSS 2.0 XML with stable GUIDs and genuine publication dates only (omitting undated entries and year ranges).
- `entries.json`: deterministic entry snapshot for hosted `--http` mode (no `built` timestamp).
- `connections.md` and `data/connections-summary.json` (optional, emitted when graph data is provided and `agents.connectionsSummary !== false`): compact, deterministic summaries of clusters, top hubs, verified proof-URL cross-cluster bridges, and notable connections (excluding raw layout coordinates, quotes, and build timestamps).

Helper exports for `llms.txt` generators:

- `formatThroughLinesLlmsSection({ throughLines, baseUrl })`: renders the `## Key connections (through-lines)` block from `agents.throughLines`.
- `formatMcpLlmsSection({ baseUrl, hasGraph, exampleQueries })`: renders the `## How to access this site via MCP` block with optional `agents.mcpExamples`.

Pair these outputs with `web/generated-files/check-generated.mjs` (passing `inPlace` only for rewritten templates like `index.html`) so stale or skipped outputs block release.

## Adopt it on a site (steps for you, the agent)

1. **Find the site's content.** A JSON or JS file, Markdown with front matter, a CMS export. Find out how the site addresses one entry (a path, a hash, an anchor). That address is the canonical url.
2. **Write the entries.** Either a JSON index file, or a module that exports `entries()`. Use the shape below. For hosted `--http` mode, emit a deterministic `entries.json` snapshot during the site build (HTTP mode refuses JS modules).
3. **Write `site.config.json`** in the site's repo. Shape below. Include optional `agents` metadata (`sections`, `data`, `skills`, `rssKinds`, `throughLines`, `themes`, `entryAnnotations`, `mcpExamples`, `connectionsSummary`) to populate `/api`, `/sitemap.md`, `/skills.md`, `/rss.xml`, `/connections.md`, and `/data/connections-summary.json`.
4. **If the site has a WIP Computer Network Graph,** point `graph.file` at its `graph.json`. Nothing to convert: the kit reads WIP Computer Network Graph's nodes and edges as published. If there's no graph, leave `graph` out.
5. **Check it:** `node <kit>/server/wip-web-mcp.mjs --config site.config.json --check`. It prints the entry count, the kinds, how many graph nodes found their entry, and any warnings. Fix the warnings.
6. **Ask it the test question** without an MCP client:
   `node <kit>/scripts/ask.mjs --config site.config.json connection '{"a":"<collaborator>","b":"<owner>"}'`
   Every shared entry should come back with its url on the site.
7. **Connect an agent.** For local stdio Claude Code: `claude mcp add <site> -- node <kit>/server/wip-web-mcp.mjs --config <site>/site.config.json`. For hosted HTTP: `claude mcp add --transport http <site> https://<host>/mcp`.
8. **Show the owner** the config, the check, and the answer to the test question before you commit anything.

Reference the kit by path for stdio, pin `server/` at a root-owned path (e.g. `/opt/wip-web-mcp/<kit-sha>/`) for hosted `--http`, and copy `server/agent-surfaces.mjs` only if the site build imports it directly (recording the kit commit).

## Hosting rules for `--http`

- `--http` and `--owner` are mutually exclusive; the CLI refuses the combination.
- `--http` refuses `entries.module` and `graph.module` so no site JS executes on the server.
- Keep canonical `baseUrl` on the production origin and pass `--serving-origin` for staging/Dev hosts. Supplied `Origin` headers must match `--serving-origin` exactly (`403` otherwise); requests with no `Origin` are allowed with no wildcard CORS header.
- Store private snapshots (`entries.json`, `graph.json`, sanitized `site.config.json`) outside the nginx document root, resolved once per reload via `realpathSync` so symlink switches reload atomically.
- Never log request bodies or query strings. Enforce a 64 KB body cap and a service-wide loopback rate cap, plus per-client rate limits at the reverse proxy (nginx).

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
