# WIP Computer Web MCP Kit

Let other agents explore your site after it's published. They can search it, read an entry, and link back to the original. If your site has a WIP Computer Network Graph, they can also follow its credits and relationships.

Made at WIP Computer. MIT licensed.

## What it is

A small MCP server. Your coding agent sets it up from one config file in your site's repo. Then any agent that speaks MCP can ask your site questions like "What did Otto Linden work on with Juniper Vale?" and get back the entries, how they connect, and a link to each original.

- One file, Node 18 or later, no dependencies.
- Read-only by default. Leave `--owner` off for normal use.
- The graph part is optional. Without a graph you still get search, read and links.

## Owner mode

Only start a separate local process with `--owner` for a trusted client. Any client connected to that process can queue proposed links and request an archive and reset of the graph. The server checks a token and phrase that it supplies to the client. It cannot verify who typed the phrase. Keep this process out of shared agent configurations.

## Use it

Point your coding agent at this repo and ask it to set up the kit for your site. It reads [SKILL.md](SKILL.md), which says what to write and how to check it.

To see it work first, run the invented example:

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
