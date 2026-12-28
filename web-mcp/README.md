# WIP Computer Web MCP Kit

Let other agents explore your site after it's published. They can search it, read an entry, and link back to the original. If your site has a WIP Computer Network Graph, they can also follow its credits and relationships.

Made at WIP Computer. MIT licensed.

## What it is

A small MCP server. Your coding agent sets it up from one config file in your site's repo. Then any agent that speaks MCP can ask your site questions like "What did Otto Linden work on with Juniper Vale?" and get back the entries, how they connect, and a link to each original.

- Small zero-dependency Node modules (`Node >=18`; recommended Node 24 LTS for hosted servers, tested on Node 22+).
- Supports **stdio** and **read-only Streamable HTTP** (`--http`, supporting both `2026-07-28` stateless `server/discover` and `2025-11-25` / `2025-06-18` / `2025-03-26` `initialize`).
- Read-only by default. `--http` hard-refuses `--owner` and JS module loaders (`entries.module` / `graph.module`).
- Generates deterministic static agent discovery files (`api.json`, `sitemap.md`, `skills.md`, `rss.xml`, `entries.json`, plus optional `connections.md` and `data/connections-summary.json`) with zero wall-clock timestamps.
- The graph part is optional. Without a graph you still get search, read and links.

## Server modules

| File | Purpose |
| --- | --- |
| `server/wip-web-mcp.mjs` | Thin CLI entrypoint (`--config`, `--http`, `--owner`, `--check`, `--build-surfaces`). |
| `server/core.mjs` | Shared read-only engine, tools, resources, `server/discover` + `initialize`, symlink-aware reload. |
| `server/http.mjs` | Strictly read-only Streamable HTTP `/mcp`, Origin validation, browser HTML guide, self-documenting 405 JSON, `/healthz`. |
| `server/agent-surfaces.mjs` | Pure deterministic generator for `api.json`, `sitemap.md`, `skills.md`, `rss.xml`, `entries.json` (safe to copy into consumer sites). |
| `server/owner.mjs` | Owner-only tools, dynamically imported only for local stdio `--owner`. |

## Owner mode

Only start a separate local stdio process with `--owner` for a trusted client. Any client connected to that process can queue proposed links and request an archive and reset of the graph. The server checks a token and phrase that it supplies to the client. It cannot verify who typed the phrase. Keep this process out of shared agent configurations. HTTP mode never imports or exposes owner tools.

## Pairing with Ask (separate servers by design)

Keep Web MCP (`/mcp`) and [Ask](../ask/SKILL.md) (`/ask/mcp`) as separate services instead of merging them into one server. Hosted Web MCP enforces a strict read-only boundary and refuses extra or owner tools at startup, while Ask owns its own SQLite database, rate limits, and isolated owner inbox. Use [Connect MCP](../web/connect-mcp/SKILL.md) to show both endpoints side by side on your site.

## Hosted read-only HTTP

Pin `web-mcp/server/` as a root-owned runtime (for example `/opt/wip-web-mcp/<kit-sha>/`) and run one unprivileged loopback service per site and environment:

```sh
node /opt/wip-web-mcp/<kit-sha>/wip-web-mcp.mjs \
  --config /srv/site/mcp/current/site.config.json \
  --http --host 127.0.0.1 --port 8787 \
  --serving-origin https://dev.example.com
```

Keep canonical `baseUrl` set to the site's production origin so entry links stay canonical while `--serving-origin` validates browser `Origin` headers for Dev or Live. Place a reverse proxy (nginx) in front for TLS, access rules, per-client rate limiting (the server's built-in loopback quota is a service-wide safety cap), MIME types (`text/markdown; charset=utf-8` for `.md`, `application/json` for `/api`, `application/rss+xml; charset=utf-8` for `/rss.xml`), and `404` on `/mcp/`.

## Use it

Point your coding agent at this repo and ask it to set up the kit for your site. It reads [SKILL.md](SKILL.md), which says what to write and how to check it.

From the repository root, run `cd web-mcp` once. Run the example and tests below from that directory.

```sh
node scripts/ask.mjs --config examples/tiny-site/site.config.json connection '{"a":"Otto Linden","b":"Juniper Vale"}'
```

More in [examples/tiny-site/README.md](examples/tiny-site/README.md).

## Test it

```sh
node tests/run.mjs
```

## License

MIT. Copyright (c) 2026 WIP Computer, Inc. See [LICENSE](LICENSE).

[Trademark and branding](TRADEMARK.md)
