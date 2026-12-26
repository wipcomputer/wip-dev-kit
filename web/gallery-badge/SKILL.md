---
name: gallery-badge
description: Mark a gallery cover with an animated indicator.
license: MIT
---

# Gallery badge

Copy [gallery-badge.js](gallery-badge.js) and [gallery-badge.css](gallery-badge.css) with the license. See [the demo](demo.html).

```html
<link rel="stylesheet" href="gallery-badge.css">
<a data-gallery-badge href="album.html" style="position:relative;display:inline-block"><img src="cover.jpg" alt="Open album"></a>
<script src="gallery-badge.js"></script>
<script>const badge = GalleryBadge.install()</script>
```

The returned function `badge()` supplies HTML for dynamically rendered covers. The badge ignores pointer input. Its mark stays still when reduced motion is requested. Supply your own destination or use the [viewer](../infinite-ui/photo-viewer/SKILL.md).
