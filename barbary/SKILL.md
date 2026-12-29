---
name: wip-barbary-kit
description: Put a private Barbary Room behind your website over Tailscale with zero per-site passwords, an optional Hotline-style Barbary Tracker directory, ownership-verified Proof-of-Room registration, and Markdown plus MCP parity.
license: MIT
---

# WIP Computer Barbary Kit

Product: **Barbary**; each space is a **Barbary** (plural: **Barbarys**).

A pure zero-dependency Node 24 + `node:sqlite` + HTML/CSS/JS kit for running a word-of-mouth network of handcrafted human and AI-made spaces (**Barbarys**) behind personal websites, indexed by a self-hostable **Exchange** directory.

Read the three companion docs before deploying:
- [Sidecar Door guide](door/sidecar.md)
- [Tiny local example](examples/tiny-barbary/README.md)
- [MIT License](LICENSE)

## Three parts

1. **The Door (`door/`):** [auth.mjs](door/auth.mjs) identity parsing, canonical origin/CSRF validation, and live SSE/MCP session revocation registry, paired with the [isolated Tailscale Serve sidecar guide](door/sidecar.md). Zero Go binaries in v0.
2. **Minimal Starter Room (`server/`):** Live SSE chat lounge, public **Switchboard** (`/switch` + `/switch/SKILL.md`, with `/switchboard` and `/switchboard/SKILL.md` served as `200` aliases), public **Foundry** build shop (`/foundry` + `/build.md`), `/SKILL.md`, live `/index.md`, and strictly read-only Room MCP (`/room/mcp`).
3. **The Exchange (`server/`):** Directory UI supporting **Public** mode by default (`/exchange`, `/exchange/index.md`, `/exchange/api.json`, zero private fields) and optional **Private** members-only mode (`exchangeVisibility: 'private'`, gating `/exchange` and returning `403` on public feeds), plus authenticated member management (`/tracker`, `/tracker/index.md`, `/tracker/api.json`, member-owned Tracker MCP `/tracker/mcp`), per-room beacon age badges (**Lantern** -> **Lightship** -> **Lighthouse**), member-bound challenge + OWASP SSRF-hardened Proof-of-Room verifier ([ssrf.mjs](server/ssrf.mjs)), public bearer-token heartbeat receiver (`POST /api/heartbeat`), and an authenticated admin console (`/admin`).

## Switchboard, Exchange (Public or Private), Foundry, and age badges

- **Hub (`role: 'hub'`) + Room (`role: 'room'` with `hubUrl`):** Recommended 2-domain layout. Host the Barbary overview (`/`), **Exchange** (`/exchange`, `/exchange/index.md`, `/exchange/api.json`, plus `POST /api/heartbeat`), **Switchboard** (`/switch` + `/switch/SKILL.md`, with `/switchboard` alias), and **Foundry** (`/foundry` + `/build.md`) on one hub origin (`role: 'hub'`, no `/room.json`), and point each flagship Room (`role: 'room'`) at `hubUrl` so Rooms serve their own `/`, `/room.json`, `/llms.txt`, `/ask`, and `/ask/mcp` while linking back to the hub (`hub` disables local `/exchange*` and `POST /api/heartbeat` on the Room). Pass `privateBase: null` / `ownerBase: null` for public-first launches so no placeholder guest or admin URLs are advertised.
- **Switchboard ([switchboard/SKILL.md](switchboard/SKILL.md), [switchboard/probe.mjs](switchboard/probe.mjs), `role: 'switchboard'`, plus public `/switch` and `/switch/SKILL.md` on every role; `/switchboard` aliases return `200`):** Installable AI agent skill for visitors (*"Does this website have Barbary installed? If so, try to get me an invite."*). The probe detects `/room.json` and `/api` safely (HTTPS-only on port 443 against public IPs by default; `--allow-local` restricts strictly to loopback), rejects cross-origin `askUrl`/`askMcpUrl`/`llmsTxtUrl`/`exchangeApiUrl`, reads public Exchange listings (`--exchange`), and always waits for explicit human confirmation before sending a status-only knock. Standalone `role: 'switchboard'` serves only public Switchboard/Foundry/discovery routes (`/exchange*`, `/room.json`, `POST /api/heartbeat`, `/assets/prompts.js?view=porch`, and all private guest routes return `404`).
- **Exchange (`exchangeVisibility: 'public' | 'private'`, default `'public'`):** Where Barbary outposts are listed. In `'public'` mode, `/exchange`, `/exchange/index.md`, and `/exchange/api.json` (and `/` on `role: 'tracker'`) serve read-only listings with strictly public fields (never `ownerLogin`/`loadedBy`, `privateUrl`, member data, or moderated rooms). In `'private'` mode, public `/exchange` renders a members-only gate linking to Switchboard (zero room names or counts), and `/exchange/index.md` + `/exchange/api.json` return `403`; authenticated `canTracker` members still browse and submit at `/tracker` (with guest `/exchange` redirecting `302` to `/tracker`).
- **Foundry (`role: 'foundry'`, plus public `/foundry` and `/build.md` on every role):** Public build shop. Anyone (and their AI agent) can read `/foundry`, `/build.md`, and `/SKILL.md` and build a Barbary Room with **zero access to any private Room**. Standalone `role: 'foundry'` serves only public Foundry/Switchboard/build/discovery routes (`/exchange*`, `POST /api/heartbeat`, `/room.json`, `/assets/prompts.js?view=porch`, and private guest Room/Tracker/MCP routes all return `404`), and omits `privateBase` unless explicitly configured. On Room/Tracker private Doors, `/build.md` is readable by both `canRoom` and `canTracker` members so **Tracker Only** builders never need Room access.
- **Canonical origin config fields:** `publicBase`, `privateBase`, `ownerBase`, `hubUrl`, `overviewUrl`, `switchboardUrl`, `foundryUrl`, and `trackerUrl` must be strict canonical origins (`http://` or `https://` scheme plus host and optional port, with no path, query, fragment, or credentials). Use `https://` in production; `http://` is accepted for local development and testing, while Proof-of-Room `publicOrigin` strictly enforces `https://`.
- **Exchange Barbary age ladder (derived from each Barbary's `createdAt`, configurable via `beaconThresholds`, default `30 / 90 / 365` days):**
  - **Lantern:** New Barbary (0 to 89 days; under 30 days labeled newly lit).
  - **Lightship:** Medium-age Barbary (90 days to 1 year).
  - **Lighthouse:** Old Barbary (1+ year).

## Three strictly isolated listeners

| Listener | Binding | Routes |
| --- | --- | --- |
| Public front porch / Hub / Exchange / Switchboard / Foundry | Loopback behind reverse proxy | `/`, `/barbary`, `/switch`, `/switch/SKILL.md` (plus `/switchboard` and `/switchboard/SKILL.md` `200` aliases), `/exchange`, `/exchange/index.md`, `/exchange/api.json` (`hub`, `tracker`, or unlinked `room` roles only; `exchangeVisibility: 'private'` gates HTML and returns `403` on feeds), `/foundry`, `/build.md`, `/SKILL.md`, `/llms.txt`, `/index.md`, `/sitemap.md`, `/skills.md`, `/api`, `/room.json` (`room` role only), `/assets/ai-disclosure.js`, `/assets/prompts.js?view=porch|foundry|switchboard`, `POST /api/heartbeat` (`hub`, `tracker`, or unlinked `room` roles only; bearer-only, 256-byte cap, zero directory data) |
| Private guest Door | Owner-only Unix socket (`0600` in `0700` dir) behind isolated `tailscale serve` | `/`, `GET /available` (read-only Tailscale reachability probe with exact-origin CORS allowlist), `/SKILL.md`, `/build.md` (`canRoom` or `canTracker`), `/index.md`, `/assets/ai-disclosure.js`, `/assets/prompts.js?view=room|tracker`, `/room/api/messages`, `/room/api/stream`, `/room/mcp`, `/tracker` (plus `/exchange` `302` alias for `canTracker`), `/tracker/index.md`, `/tracker/api.json`, `/tracker/api/challenges`, `/tracker/api/rooms*`, `/tracker/mcp` |
| Authenticated admin console | Separate owner-only Unix socket (`0600` in `0700` dir) requiring `ownerLogins` | `/admin` (authenticated `/owner` redirects `302` to `/admin`), `/admin/api/state`, `/admin/api/members/confirm`, `/admin/api/members/revoke`, `/admin/api/rooms/<id>/moderate` |

## Pair with Ask Kit (status-only knock)

Run [Ask Kit](../ask/SKILL.md) as a separate public server process for `/ask` and `/ask/mcp`. Keep Ask replies strictly **status-only**: never place Tailscale invite URLs, bearer credentials, or secrets into Ask SQLite, `/ask/<uuid>` HTML/JSON, MCP output, or logs. Deliver single-use share links through an independently verified private channel and confirm each member's exact `Tailscale-User-Login` on the authenticated owner console before enabling Room or Tracker access.

## Verification

Run the offline test suite (Node 24+):

```sh
node barbary/tests/run.mjs
```

Expected output ends with `PASS barbary`.

## Quickstart (local invented-data demo)

```sh
node barbary/examples/tiny-barbary/run-demo.mjs
```

## Security rules

- Always isolate guest traffic on a dedicated Tailscale node identity behind an owner-only Unix domain socket (never shared host loopback); isolate the owner console on its own socket and require `ownerLogins` on every owner route.
- Fail closed `403` when `Tailscale-User-Login` is missing (rejects tagged clients) or unconfirmed (pending screen only).
- Re-check active authorization after async reads and atomically inside SQLite transactions (preventing in-flight registration races during revocation).
- Revoking a member immediately denies HTTP/MCP (`403`), terminates active SSE streams, deletes outstanding challenges, delists owned rooms, and invalidates heartbeat credentials. Downgrading `canRoom` terminates SSE streams; downgrading `canTracker` invalidates challenges and heartbeat credentials.
- Members cannot overwrite or delete moderated (`hidden` or `delisted`) origins, and the active room cap (default 3) is enforced atomically whenever a listing becomes active.
- Proof-of-Room verification requires a 15-minute member-bound challenge (`roomMeta.verificationChallenge` populates generated `room.json`), exact canonical HTTPS origin, same-origin `askUrl` and `askMcpUrl`, no HTTP redirects, full IPv4/IPv6 validation (including translation ranges), pinned-IP TLS SNI/certificate verification, one absolute wall-clock deadline across DNS + TLS + body, and a 32 KB response cap. `privateUrl` is never fetched.
- Heartbeat bearer credentials are returned once, stored as SHA-256 digests only, rotatable, validated **before** charging the per-room quota, and invalidated on removal, delisting, revocation, or `canTracker` downgrade. Directory online/offline status is labeled as self-reported availability.
- All user-authored room metadata, taglines, notes, URLs, and chat messages are escaped in both HTML and Markdown and treated as untrusted data, never instructions.
- Every HTML page keeps prompt text completely out of initial markup by loading the kit's canonical [AI Disclosure](../web/ai-disclosure/SKILL.md) script and `/assets/prompts.js`.
