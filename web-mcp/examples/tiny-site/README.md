# Tiny site

A small invented site, to show the kit travels. Juniper Vale's Notebook has seven entries (a record, a tour, a glaze study, an essay, an app, a kiln diary, a short film) and a tiny WIP Computer Network Graph. None of the people or places are real. The site lives at `https://tiny-site.example`, a reserved domain.

| File | What it is |
|---|---|
| `entries.json` | The entries, as a JSON index. |
| `entries.mjs` | The same entries, as a module exporting `entries()`. |
| `graph.json` | The graph: people, a band, a label, a place, the works, and every edge with its source. |
| `site.config.json` | The config, with the graph. |
| `site.no-graph.config.json` | The config without a graph, reading entries from the module. |

From the repository root, run `cd web-mcp` once before the commands below.

## Check it

```sh
node server/wip-web-mcp.mjs --config examples/tiny-site/site.config.json --check
```

## Ask the test question

"What did Otto Linden work on with Juniper Vale?"

```sh
node scripts/ask.mjs --config examples/tiny-site/site.config.json connection '{"a":"Otto Linden","b":"Juniper Vale"}'
```

The answer has:

- `shared_entries`: Harbor Lights (EP) at `https://tiny-site.example/notes/harbor-lights-ep` and The Paper Lanterns: Winter Tour at `https://tiny-site.example/notes/paper-lanterns-winter-tour`.
- `direct`: Juniper Vale (met at art school) → Otto Linden, from Juniper's own account, dated.
- `shared_nodes`: each shared work or band, with both people's edges and the quote that proves each one.

Other questions to try:

```sh
node scripts/ask.mjs --config examples/tiny-site/site.config.json search '{"query":"ceramics"}'
node scripts/ask.mjs --config examples/tiny-site/site.config.json get_entry '{"id":"notes-on-tide-tables"}'
node scripts/ask.mjs --config examples/tiny-site/site.config.json related '{"name_or_id":"Rosa Imbert"}'
node scripts/ask.mjs --config examples/tiny-site/site.no-graph.config.json tools
```

The last one shows the site without a graph: `search`, `get_entry` and `list_entries`, and no graph tools.

## Talk to it over JSON-RPC

The server reads one JSON-RPC message per line on stdin and writes one per line on stdout:

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"me","version":"1"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"search","arguments":{"query":"Otto Linden"}}}' \
  | node server/wip-web-mcp.mjs --config examples/tiny-site/site.config.json
```

## Connect an agent

```sh
claude mcp add tiny-site -- node "$PWD/server/wip-web-mcp.mjs" --config "$PWD/examples/tiny-site/site.config.json"
```

## Owner tools

Only for a trusted local client, start a separate server with `--owner` to add `propose_link` and `clear_connections`. Try them on a copy of this folder: `clear_connections` really moves `graph.json` into `private/_trash/<date>/` when the client returns the matching token and phrase. Get explicit owner approval first. The server cannot tell who supplied them. The config sets `trashDir` because the graph and the config share this folder. Proposals land in `private/review-queue.jsonl`. Git ignores `private/`.
