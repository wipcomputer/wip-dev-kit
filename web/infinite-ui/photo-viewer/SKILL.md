---
name: photo-viewer
description: Open a full-screen image gallery from ordinary links.
license: MIT
---

# Photo viewer

Copy [photo-viewer.js](photo-viewer.js) and [photo-viewer.css](photo-viewer.css) with the license. Try [the two-cover demo](demo.html).

```html
<link rel="stylesheet" href="photo-viewer.css">
<a class="pic-link" href="dawn.jpg" data-gallery="coast" data-caption="Dawn">First</a>
<a class="pic-link" href="dusk.jpg" data-gallery="coast" data-caption="Dusk">Second</a>
<script src="photo-viewer.js"></script>
<script>PhotoViewer.install()</script>
```

Install once after the links. Use `data-pic` for a separate full-size source or dynamically inserted pictures. Add `data-alt`, `data-note` or `data-motion` for alternative text, more context or video. The gallery follows document order unless every link supplies `data-index`. Continuous mode crosses galleries. Try arrows, swipe, theme and Escape.

Optional settings include `nav` (ordered objects with an `id` matching each page), `icons(name)` for trusted icon markup, `storageKey`, `api` for a player and `onOrbChange(visible)` with `orbLabel` for a guide. Use the returned `current()` link and `title()` for sharing. `close()` dismisses the dialog.
