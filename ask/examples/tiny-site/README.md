# Tiny Site Ask Demo

Invented-data local demo for **Juniper Vale's Notebook** (`127.0.0.1`, in-memory SQLite, zero external dependencies).

## Run locally

From the repository root (Node 24+):

```sh
node ask/examples/tiny-site/run-demo.mjs
```

Open:

- Public intake form: `http://127.0.0.1:8742/ask`
- Multi-client MCP guide: `http://127.0.0.1:8742/ask/connect`
- Streamable HTTP MCP endpoint: `http://127.0.0.1:8742/ask/mcp`
- Isolated owner inbox (local demo only): `http://127.0.0.1:8743/ask/inbox`

Two sample notes are pre-seeded in memory (one answered, one pending) so you can inspect both the public shareable link and the owner inbox immediately. Press `Control-C` to stop; nothing is written to disk.
