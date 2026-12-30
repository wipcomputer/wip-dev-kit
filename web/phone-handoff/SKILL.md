---
name: phone-handoff
description: Drop-in per-origin WebCrypto pairing and Face ID phone handoff UI for sending actions (such as playing a track) from a static website to a paired native iPhone app. Zero dependencies, short authenticated polling, MIT QR SVG encoder.
license: MIT
---

# Phone Handoff (`web/phone-handoff/`)

Reusable browser-side module that lets any static website pair with a native iPhone app (like Aptik Music) using a non-extractable WebCrypto ECDSA P-256 keypair stored in per-origin IndexedDB, mutual 6-digit confirmation codes, and signed short-polling requests.

## Files

- `qr-svg.js`: zero-dependency MIT ISO/IEC 18004 QR Code SVG encoder (Byte mode, ECC M, Versions 1 to 10).
- `phone-handoff.js`: exposes `window.WipHandoff` with `install`, `send`, `state`, `openPairing`, and `crypto` helpers.
- `phone-handoff.css`: flat dialog and `.hm-phone` button styles using host CSS variables (`--bg`, `--fg`, `--fg-heading`, `--fg-muted`, `--surface`, `--border`, `--ts`, `--font-sans`, `--font-mono`).
- `demo.html`: standalone invented-data demo ("Harbor Tape") with a local in-page mock relay.

## Usage

Pass `handoff` to `AptikPlayer.mount({ ... })` (or call `AptikPlayback.setHandoff(cfg)`) to place the send trigger inside the player `...` menu on both the mobile full-screen sheet and the desktop pop-out player, or wire a standalone button directly:

```html
<link rel="stylesheet" href="phone-handoff.css">
<script src="qr-svg.js"></script>
<script src="phone-handoff.js"></script>
<script>
  WipHandoff.install({
    appId: 'aptik-music',
    appName: 'Aptik Music',
    relayUrl: 'https://relay.example.com',
    installUrl: '', // Optional HTTPS TestFlight / App Store link for Step 1 QR.
  });

  document.getElementById('send').addEventListener('click', () => {
    WipHandoff.send({
      action: 'play',
      title: 'Example Track',
      subtitle: 'Example Artist',
      payload: { v: 1, mediaId: 'example-track', positionMs: 0 },
      onPause: () => {},
      onResume: () => {},
    });
  });
</script>
```

## Security Properties

- Browser keys are non-extractable WebCrypto ECDSA P-256 keys kept alongside pairing records in origin-scoped IndexedDB.
- Pairing requires both out-of-band browser fingerprint verification on the phone (QR) and a 6-digit matching confirmation code confirmed in the browser (`pair.confirm`).
- Requests send compact trusted identifiers (`mediaId`, `positionMs`), never arbitrary playback URLs.
- Short authenticated polling only; no SSE, WebSockets, or relay secrets in client code.

## Verification

Run `node tests/run.mjs` from the repository root. The demo runs offline on both desktop and phone viewports with zero host globals.

## Limits

- Pairing is per browser origin (clearing site storage requires re-pairing).
- Requires a compatible relay speaking `wip.handoff.*.v1`.
