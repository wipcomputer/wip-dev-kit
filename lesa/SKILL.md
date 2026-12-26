---
name: lesa
description: Add a floating guide or just its canvas renderer.
license: MIT
---

# Lēsa orb

Load [lesa-orb.css](lesa-orb.css) and [lesa-orb.js](lesa-orb.js) once with the license. Open [Ferry Press](demo.html) and select a sentence. Call `LesaWebKit.install()` after markup for the guide. Set `voiceName`, `toggleLabel` and `getGuideLines` for your own identity. Use trusted guide content. Supply your own note handler only if needed. See [options](README.md).

For the animated button alone, use `LesaWebKit.mount({ label: 'Guide' })`. A host with custom selection logic can pass `managed: true` to control visibility, clicks, position and bubbles. The surface returns `orb`, `bubble`, `fieldSvg`, `scrim`, `kickOrb` and `destroy`. Use one surface per document. Run `node tests/run.mjs` here.
