---
name: infinite-ui
description: Choose photo viewing, page gestures or the player handoff pattern.
license: MIT
---

# Infinite UI

Install only the interaction you need. [Photo viewer](photo-viewer/SKILL.md) and [page gestures](gestures/SKILL.md) each include one script, one stylesheet and a standalone demo. [Player handoff](player-handoff/SKILL.md) is an interaction reference for [Aptik](../../apple/tools/web-player/SKILL.md).

For an integrated site, pass the same optional `api` object to the viewer and gestures. It can expose the player, `nearPlayer(x,y)` and `playerBusy()`. Gestures adds `holdSnap(ms)` and `pageTop()`. Keep route, share, caption and track lookup logic on the host. Test a photo swipe while playing audio and ensure the menu stays closed.
