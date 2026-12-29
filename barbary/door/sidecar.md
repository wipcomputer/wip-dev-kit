# Barbary Door: Isolated Tailscale Serve Sidecar Guide

The Door puts a Barbary Room and/or Barbary Tracker behind a **dedicated Tailscale node identity** using `tailscale serve`. This keeps v0 pure Node 24 with zero custom Go proxy binaries.

Read [barbary/SKILL.md](../SKILL.md) for the full 3-part architecture and [barbary/door/auth.mjs](auth.mjs) for the Node identity and CSRF enforcement middleware.

## 1. Isolation rules (mandatory)

- **Never share your personal laptop or main admin VPS node directly.** Node sharing grants network reachability to every port served on that shared node.
- Run a dedicated `tailscaled` container or isolated daemon with its own separate machine identity, used solely for guest Barbary traffic.
- Bind the Node guest listener (`guestSocketPath`) to an **owner-only Unix domain socket** (`0600` inside a `0700` runtime directory) shared only with the guest sidecar process. `server.mjs` validates directory ownership and permissions, rejects symlinks, and refuses to replace an active socket.
- Bind the **owner console** (`ownerSocketPath`) to a separate owner-only Unix domain socket behind your **private admin** `tailscale serve` (never on the shared guest sidecar and never publicly), with `ownerLogins` listing the exact allowed owner `Tailscale-User-Login` values.

## 2. Configure `tailscale serve`

Start `barbary/server/server.mjs` with `guestSocketPath`, `ownerSocketPath`, `ownerBase`, and `ownerLogins` configured (via `--config <file.json>`), then expose each socket only on its own node identity. Browser `POST` mutations on the owner console check exact origin equality, so `ownerBase` (or `ownerAllowedOrigins`) must match the admin node's HTTPS origin instead of the default `https://owner.example.invalid` placeholder:

```sh
# Guest sidecar node (shared with confirmed visitors):
tailscale serve --bg --https=443 unix:/run/barbary-guest/guest.sock

# Separate private admin node (NOT shared with guests):
tailscale serve --bg --https=443 unix:/run/barbary-owner/owner.sock
```

Verify from `tailscale serve status` that only the Barbary guest listener is exposed on the shared guest sidecar. `tailscale serve` terminates tailnet TLS and automatically sanitizes and injects `Tailscale-User-Login`, `Tailscale-User-Name`, and `Tailscale-User-Profile-Pic` (including for external node-share recipients).

## 3. Fail-closed identity and per-surface access

In [auth.mjs](auth.mjs) and [server.mjs](../server/server.mjs):

- Every private guest and owner request requires a non-empty `Tailscale-User-Login`. Tagged clients lack user identity and are rejected with `403`.
- Owner routes additionally require `Tailscale-User-Login` membership in `ownerLogins` (`403` otherwise).
- Network reachability alone never grants application access. First-time visitors receive a minimal `403` pending screen showing their signed-in login until the owner explicitly confirms that exact `Tailscale-User-Login` on the authenticated owner console.
- Room access (`canRoom`) and Tracker access (`canTracker`) are checked independently on every route and re-verified after async reads and before writes.
- Browser mutations and MCP calls carrying an `Origin` header must match the configured origin allowlist and pass `Sec-Fetch-Site` checks.

## 4. Invitations and two-layer revocation (v0 manual default)

1. **Status-only Ask intake:** Readers knock via your public Ask Kit `/ask` or `/ask/mcp` endpoint and leave a private contact channel. Never put Tailscale invite links, credentials, or secrets into Ask replies, SQLite, logs, or MCP output, because anyone with the `/ask/<uuid>` URL can read the reply.
2. **Manual single-use invite delivery:** In the Tailscale admin console for the isolated sidecar node, create a single-use share link (no exit node) and send it through an independently verified private channel (email, DM, or encrypted chat).
3. **Confirm identity:** Once the guest accepts and hits your configured `privateBase` URL, click **Confirm Both**, **Room Only**, or **Tracker Only** next to their exact `Tailscale-User-Login` on the owner console.
4. **Two-layer revocation and downgrades:**
   - **Layer 1 (immediate, guaranteed):** Clicking **Revoke** on the owner console blocks all HTTP/MCP routes (`403`), terminates active SSE streams, invalidates outstanding challenges, delists owned rooms, and invalidates heartbeat credentials inside one atomic transaction. Removing `canRoom` immediately terminates active SSE streams; removing `canTracker` immediately invalidates challenges and heartbeat credentials.
   - **Layer 2 (network):** Remove the shared user in the Tailscale admin console.

## 5. Ask Kit `onInboxRequest` warning

If you extend Ask Kit's isolated owner inbox using `onInboxRequest`, note that Ask invokes `onInboxRequest` **before** its built-in mutation and CSRF guards. Any custom route mounted there must enforce its own authentication, exact HTTP method check, `Sec-Fetch-Site`, and exact `Origin` allowlist. Barbary Kit v0 ships its own standalone authenticated owner console listener so Ask Kit stays untouched.

## 6. Deployment configuration placeholders

Never commit real Tailscale hostnames or private URLs into a public repository or kit fork. The CLI (`barbary/server/server.mjs --config <file.json>`) reads a JSON configuration file and does **not** consume `BARBARY_*` environment variables directly; deployment or wrapper scripts must map any environment variables into that gitignored JSON file:

- `publicBase` (deployment env placeholder `BARBARY_PUBLIC_BASE`, canonical origin, example: `https://room.example.invalid`)
- `privateBase` (deployment env placeholder `BARBARY_PRIVATE_BASE`, canonical origin, example: `https://barbary.example.invalid`; leave unset on standalone `role: 'foundry'` or `role: 'switchboard'`, or pass `null` during public-first launches before the Tailscale sidecar is attached)
- `ownerBase` (deployment env placeholder `BARBARY_OWNER_BASE`, canonical origin, example: `https://owner.example.invalid`; required for browser `POST` mutations on the owner console, or set `ownerAllowedOrigins`; pass `null` during public-first launches)
- `hubUrl` (optional canonical origin for a `role: 'room'` outpost linked to a separate `role: 'hub'` origin, example: `https://hub.example.invalid`)
- `overviewUrl` / `foundryUrl` / `switchboardUrl` / `trackerUrl` (optional canonical origins with no path, query, fragment, or credentials, examples: `https://hub.example.invalid`, `https://foundry.example.invalid`, `https://switch.example.invalid`, and `https://exchange.example.invalid`)
- `guestSocketPath` (deployment env placeholder `BARBARY_GUEST_SOCKET`, example: `/run/barbary-guest/guest.sock`)
- `ownerSocketPath` (deployment env placeholder `BARBARY_OWNER_SOCKET`, example: `/run/barbary-owner/owner.sock`)
- `ownerLogins` (deployment env placeholder `BARBARY_OWNER_LOGINS`, example: `["owner@example.invalid"]`)
