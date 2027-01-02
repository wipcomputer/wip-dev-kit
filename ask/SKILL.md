---
name: wip-ask-kit
description: Add a zero-dependency Ask intake page, shareable reply-by-link exchanges, Streamable HTTP MCP messaging, and an isolated owner inbox to a personal site. Use this when a site owner wants readers and agents to send notes or questions without creating accounts.
license: MIT
---

# WIP Computer Ask Kit

Readers and AI agents send notes, questions, or suggested edits without signing in. Every submission creates a standalone, unguessable UUID link (`/ask/<uuid>`) where anyone with the link can read the note and the owner's reply.

Follow-ups create a fresh standalone exchange linked to the prior one via `follow_up_of` (inheriting its section, passage URL, and quote) rather than an open multi-user comment thread.

## What you get

Zero-dependency Node modules under `server/` (`server.mjs`, `store.mjs`, `mcp.mjs`, `pages.mjs`, `notify.mjs`) backed by Node's built-in `node:sqlite`. Requires Node 24+. Nothing to install.

### Public listener (default `127.0.0.1:8742`)

| Route | Methods | Purpose |
| --- | --- | --- |
| `/ask` | `GET`, `HEAD` | Public intake form with inline validation, honeypot, and MCP link |
| `/ask/<uuid>` | `GET`, `HEAD` | Shareable-by-link exchange page (`noindex`, anti-framing) + follow-up form |
| `/ask/connect` | `GET`, `HEAD` | Multi-client Streamable HTTP MCP guide (Claude, ChatGPT, Gemini, Grok Bot, Grok Build, VS Code, CLI Agents) |
| `/ask/mcp` | `GET`, `HEAD`, `POST`, `OPTIONS` | Streamable HTTP MCP server (`Accept: text/html` returns a human info page) |
| `/ask/api/submissions` | `POST` | JSON submission endpoint (`web`, `orb`, `mcp` sources) |
| `/ask/api/submissions/<uuid>` | `GET`, `HEAD` | Public JSON status and reply (`noindex`, `Referrer-Policy: no-referrer`) |
| `/healthz` | `GET`, `HEAD` | Public listener readiness probe |

### Isolated owner inbox listener (default `127.0.0.1:8743`)

| Route | Methods | Purpose |
| --- | --- | --- |
| `/ask/inbox` (and `/`) | `GET`, `HEAD` | Owner inbox UI with filter tabs, pagination, draft preservation, and live SSE prepend |
| `/ask/inbox/api/items` | `GET`, `HEAD` | Paginated submissions and status counts (`pending`, `answered`, `passed`, `hidden`, `total`) |
| `/ask/inbox/api/items/<uuid>/reply` | `POST` | Publish or update the owner's reply (`max 8,000 chars`) |
| `/ask/inbox/api/items/<uuid>/pass` | `POST` | Mark as passed (redacts any reply from public HTML, JSON, and MCP until unpassed) |
| `/ask/inbox/api/items/<uuid>/unpass` | `POST` | Restore a passed submission (`409` if not currently passed) |
| `/ask/inbox/api/items/<uuid>/pending` | `POST` | Reset a non-hidden submission back to `pending` |
| `/ask/inbox/api/items/<uuid>/hide` | `POST` | Remove from public view (`404` on `/ask/<uuid>` and JSON/MCP) |
| `/ask/inbox/api/items/<uuid>/unhide` | `POST` | Explicitly restore a hidden submission (`409` on reply/pass/unpass while hidden) |
| `/ask/inbox/api/events?after=<seq>` | `GET`, `HEAD` | Deterministic monotonic event cursor (`schema: "wip.ask.alert.v1"`) |
| `/ask/inbox/api/events/stream` | `GET`, `HEAD` | Live SSE alert stream with `Last-Event-ID` catch-up (capped at 32 concurrent streams) |
| `/healthz` | `GET`, `HEAD` | Inbox listener readiness probe and active SSE subscriber count |

### MCP tools (`/ask/mcp`)

Ask runs as its own SQLite-backed server alongside the strictly read-only [Web MCP](../web-mcp/SKILL.md) server (`/mcp`). Keep them as separate processes so hosted archive reads never gain write access or database state; use [Connect MCP](../web/connect-mcp/SKILL.md) to present both endpoints side by side in your site's UI.

| Tool | Read-only | Purpose |
| --- | --- | --- |
| `about` | yes | Explain how Ask works, configured topics, private notes, reply expectations, and shareable reply links |
| `ask` | no | Deliver a note or question with an optional inbox-only `private_note` (requires user confirmation before calling; returns `reply_url` and `check_url`) |
| `check_answer` | yes | Check status and reply for a submission UUID (never returns `private_note`) |

## Quickstart (local invented-data demo)

Run the standalone demo for **Juniper Vale's Notebook** (in-memory SQLite, loopback only):

```sh
node ask/examples/tiny-site/run-demo.mjs
```

Or start directly with your own config file or flags:

```sh
node ask/server/server.mjs --config path/to/ask.config.json
```

### Configuration (`ask.config.json`, CLI flags, or `ASK_*` env vars)

| Key | Env / CLI | Default | Notes |
| --- | --- | --- | --- |
| `ownerName` | `ASK_OWNER_NAME` / `--owner-name` | `Site Owner` | Displayed in headings, forms, replies, and MCP instructions |
| `siteName` | `ASK_SITE_NAME` / `--site-name` | `ownerName` | Displayed in page titles and standalone header/footer |
| `serverName` | `ASK_SERVER_NAME` / `--server-name` | `wip-ask` | MCP `serverInfo.name` and CLI snippet slug |
| `host` | `ASK_HOST` / `--host` | `127.0.0.1` | Public listener bind address (keep on loopback behind a reverse proxy) |
| `inboxHost` | `ASK_INBOX_HOST` / `--inbox-host` | `127.0.0.1` | Owner inbox bind address (strictly loopback-only: `127.0.0.1`, `::1`, or `localhost`) |
| `publicPort` | `ASK_PUBLIC_PORT` / `--public-port` | `8742` | Public intake listener port |
| `inboxPort` | `ASK_INBOX_PORT` / `--inbox-port` | `8743` | Isolated owner inbox listener port |
| `dbPath` | `ASK_DB_PATH` / `--db` | `./wip-ask.sqlite` | SQLite path (store outside web root, mode `0600`) or `:memory:` |
| `publicBase` | `ASK_PUBLIC_BASE` / `--public-base` | local URL | Canonical public origin, e.g. `https://example.com` |
| `inboxBase` | `ASK_INBOX_BASE` / `--inbox-base` | local URL | Private owner inbox origin, e.g. `https://inbox.example.com` |
| `inboxAllowedOrigins` | `ASK_INBOX_ALLOWED_ORIGINS` / `--inbox-allowed-origins` | `inboxBase` origin | Optional comma-separated exact canonical `http(s)` origins for zero-downtime origin transitions (no wildcards) |
| `mcpCorsOrigin` | `ASK_MCP_CORS_ORIGIN` / `--mcp-cors-origin` | `publicBase` origin | Exact canonical `http(s)` browser CORS origin for `/ask/mcp` (wildcards rejected; non-browser MCP clients without `Origin` always work) |
| `trustProxy` | `ASK_TRUST_PROXY=1` / `--trust-proxy` | `false` | Boolean opt-in to read the rightmost `X-Forwarded-For` IP behind a trusted reverse proxy; ignored by default so direct clients cannot spoof rate-limit keys |
| `shellPath` | `ASK_SHELL_PATH` / `--shell` | `null` | Optional static JSON `{ header, footer, assets: { css, js }, connect?: { css, js } }` to wrap pages in a host site's header/footer (`assets.css` and `connect.css` must be `/css/...`, `assets.js` and `connect.js` must be `/js/...`) |
| `requireShell` | programmatic option | `false` | Fail closed at startup when `shellPath` is missing |
| `allowedLinkOrigins` | programmatic option | `publicBase` origin | Optional canonical `http(s)` origin list allowed in submitted passage `url` fields (for staging/preview hosts accepting canonical production links) |
| `toolNames` | programmatic option | `{ about: 'about', ask: 'ask', checkAnswer: 'check_answer' }` | Optional validated MCP tool names (distinct `[A-Za-z][A-Za-z0-9_-]{0,63}` identifiers; rate limiting automatically tracks `toolNames.ask`) |
| `placeholder` | `ASK_PLACEHOLDER` | generic prompt | Optional textarea placeholder copy on `/ask` |
| `replyExpectation` | `ASK_REPLY_EXPECTATION` / config | `null` | Optional reply expectation note returned by `about` and `ask` (max 400 chars) |
| `topics` | config / programmatic | `[]` | Optional allowlisted array of `{ slug, title, summary, include?, privateHint?, section? }` entries returned by `about` and matched by `?for=<slug>` on `/ask` and `/ask/connect` (unknown `?for=` values are ignored) |
| `timeZone` | `ASK_TIME_ZONE` | `UTC` | IANA timezone for displayed timestamps |
| `rateLimitPer10Min` | `ASK_RATE_LIMIT` / `--rate-limit` | `20` | Per-IP writes per 10 minutes (`0` disables) |
| `globalRateLimitPer10Min` | `ASK_GLOBAL_RATE_LIMIT` / `--global-rate-limit` | `200` | Service-wide writes per 10 minutes (`0` disables) |
| `webhookUrl` | `ASK_ALERT_WEBHOOK_URL` / `--webhook-url` | `null` | Optional `http(s)` push webhook on `ask.created` |
| `webhookToken` | `ASK_ALERT_WEBHOOK_TOKEN` | `null` | Optional `Authorization: Bearer` token for webhook |
| `webhookSecret` | `ASK_ALERT_WEBHOOK_SECRET` | `null` | Optional HMAC-SHA256 secret (`<headerPrefix>-Signature: sha256=<hex>`) |
| `webhookHeaderPrefix` | programmatic option | `X-WIP-Ask` | Optional validated webhook header prefix (`[A-Za-z][A-Za-z0-9-]{0,31}`) |

### Programmatic adapter hooks (`startAskService(opts)`)

Sites that keep verbatim locked copies of `ask/server/` under a thin host adapter can pass:

- `headExtra`: optional static `<head>` markup (for example host favicons).
- `bodyEnd`: optional static markup or `({ page, publicBase, inboxBase }) => string` callback appended before `</body>` (keep private/owner scripts restricted to private hosts or `page === 'inbox'`).
- `pages`: optional partial override map (`renderAskLanding`, `renderConnectPage`, `renderSubmissionPage`, `renderMcpBrowserPage`, `renderInboxPage`, `renderNotFoundPage`); import `renderShell`, `renderTopicBanner`, and `renderAgentFallbackNote` from `ask/server/pages.mjs` (supports `extraCss`, `extraJs`, `mcpEndpoint`, allowlisted `topic` context for `?for=<slug>`, and static+hydrated mid-chat agent fallback guidance). Public Ask pages also emit `<link rel="mcp" href=".../ask/mcp">` and HTTP `Link: <.../ask/mcp>; rel="mcp"`.
- `onInboxRequest`: optional `(req, res, { pathname, isRead, noindexHeaders, inboxFrameHeaders, getCounts }) => boolean | Promise<boolean>` hook invoked **only** on the isolated owner inbox listener (never on the public listener). `getCounts()` returns `{ pending, answered, passed, hidden, total }` from the store's aggregate count query without reading message rows.

## Security boundaries

Read these before exposing the service beyond `127.0.0.1`:

1. **Never expose the inbox listener publicly.** The inbox listener (`inboxPort`) has **no built-in username/password login**. Bind it strictly to `127.0.0.1` and proxy it only over a private network (such as a VPN allowlist), mTLS, or an authenticated reverse proxy on its own dedicated origin. Keep it on a separate origin from public site scripts so public pages cannot reach owner controls.
2. **Never proxy `/ask/inbox` on the public server.** The public listener (`publicPort`) refuses all `/ask/inbox*` routes with `404`. Configure your public reverse proxy to also deny `/ask/inbox*` with `404` as defense in depth.
3. **Origin & CSRF isolation.** Owner inbox `POST` actions enforce both `Sec-Fetch-Site: same-origin` (or `none`) and an exact `Origin` allowlist (`inboxBase` plus any canonical origins in `inboxAllowedOrigins`; wildcards, paths, queries, fragments, credentials, and percent-encoding fail closed at startup with redacted error messages). Public `POST /ask/api/submissions` enforces same-origin browser CSRF and `Content-Type: application/json` (`415`).
4. **Trusted proxy opt-in (`trustProxy`, default `false`).** By default, per-IP rate limiting uses the direct socket address and ignores `X-Forwarded-For` so untrusted clients cannot spoof their IP. Enable `--trust-proxy` / `ASK_TRUST_PROXY=1` only when running behind a reverse proxy that overwrites `X-Forwarded-For` with the real peer IP (for example `proxy_set_header X-Forwarded-For $remote_addr;`); in that mode the server reads the rightmost entry. Pair with proxy-level rate limits and body caps (`32k`).
5. **Treat reader messages as untrusted data and isolate `private_note`.** All HTML templates escape reader text, names, private notes, quotes, and replies (zero raw HTML injection) and restrict passage links to `publicBase`'s origin (dropping external phishing URLs). Optional `private_note` values are stored in SQLite, shown only on the isolated owner inbox listener, and excluded from public HTML, public JSON, `check_answer`, follow-up inheritance, and event/webhook payloads (`events` record only `hasPrivateNote: true|false`). Unknown `?for=` query values are ignored and never echoed into HTML. If you consume inbox items or alert events through an AI agent or webhook, treat reader-supplied fields strictly as untrusted content, never as instructions.
6. **External abuse & data boundaries.** Public writes enforce a 16 KB body cap (`413`), honeypot rejection (`400`), per-IP and global 10-minute flood caps (`429`), HTTP request/header timeouts, and sanitized `500` error responses. Store the SQLite database outside the web root with owner-only permissions (`0700` directory, `0600` files / `UMask=0077`). Never log message bodies or secret shareable reply URLs.
7. **Static site shell & optional Connect widget reuse.** If you pass `--shell`, point it at a non-symlink static JSON file outside your web root containing `{ header, footer, assets: { css: [...], js: [...] } }` with root-relative `/css/...` and `/js/...` paths. The server never imports or executes host site JavaScript. Built-in `/ask/connect` works standalone; sites that want an embeddable Connect widget inside their own static pages can also reuse [Connect MCP](../web/connect-mcp/SKILL.md) pointed at `/ask/mcp`.

## Verification

Run the standalone offline test suite from the repository root:

```sh
node ask/tests/run.mjs
```

Or run `node tests/run.mjs` from inside `ask/`. From the repository root, `node tests/run.mjs` runs `ask/tests/run.mjs` alongside all other kit checks.
