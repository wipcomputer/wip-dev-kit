# Tiny Barbary Demo (Harbor House & Exchange)

Runs the full 3-listener **Barbary Kit** locally in memory with invented data (`Harbor House` Room, `Exchange` directory, fictional members `mira@harbor.example` and `soren@ferry.example`).

```sh
node barbary/examples/tiny-barbary/run-demo.mjs
```

The demo prints the public front porch URL, the public Exchange (`/exchange`), the public Switchboard agent skill (`/switch` and `/switch/SKILL.md`, with `/switchboard` alias), the public Foundry build shop (`/foundry` and `/build.md`, readable with zero Room access), the loopback guest URL (for local demo inspection only; real deployments use an owner-only Unix socket behind an isolated `tailscale serve` sidecar), and the isolated owner console URL.

For full deployment instructions, see [sidecar.md](../../door/sidecar.md) and [SKILL.md](../../SKILL.md).
