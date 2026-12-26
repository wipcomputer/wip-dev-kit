---
name: gallery-badge
description: A quiet, translucent badge in the corner of a picture whose mark slowly morphs from a stack of pictures into a play button and back, saying the picture opens a gallery you can play through. One function returns the HTML. Use on any picture that opens a set in a viewer.
license: MIT
---

# gallery-badge

Status: shipped on a working site.

## What it does

- `window.SITE_API.galleryBadge()` returns `<span class="gallery-badge" aria-hidden="true"><svg>...</svg></span>`.
- A 34 px circle, `rgba(0,0,0,.26)` with a white mark, 12 px in from the bottom right corner. It ignores the pointer, so clicks go to the picture's link.
- The mark: a square with a corner line behind it (a stack of pictures) morphs into a play triangle and back every 7 seconds. Both shapes use the same four points, so SVG `<animate>` moves one into the other smoothly; the corner line fades out while it is a triangle.
- Reduced motion: the CSS hides the `<animate>` elements (`display: none`), meant to stop the morph. Chrome ignores that and keeps animating (see Known limits).

## Files

| File | Role |
|---|---|
| `gallery-badge.js` | The function, copied from the site's `index.html` at 816eebe, with its namespace renamed to `SITE_API`. |
| `gallery-badge.css` | Its styles, and the site's rule that positions one picture link. |

## How to add it to a site

1. Load `gallery-badge.css`. Run `gallery-badge.js` after `window.SITE_API` exists (`window.SITE_API = window.SITE_API || {}`), or rename the namespace.
2. Put the badge inside the link that opens the gallery, after the image:
   ```js
   link.innerHTML = `<img src="lead.jpg" alt="...">${window.SITE_API.galleryBadge()}`;
   ```
3. Give that link `position: relative` (the site does it for `.home-hero .home-art-pic` and `.credit-entry .ce-cover.is-lead`).
4. No CSS variables needed. No data needed.

## How to test it

- `SITE_API.galleryBadge()` returns a string starting `<span class="gallery-badge"` with two `<animate>` elements.
- Headless Chrome: the picture's link holds `.gallery-badge svg animate` (two), and `getComputedStyle(badge).pointerEvents` is `none`; a click on the badge opens the gallery.
- Emulate `prefers-reduced-motion: reduce` and sample the square's computed `d` every 500 ms for 4 s: it should not change. Today it fails in headless Chrome (the shape keeps morphing); with normal motion it changes, as it should.
- `node --check gallery-badge.js`.

## Known limits

- Fixed size and colours; on a very light or busy picture the circle can be hard to see.
- Uses SVG SMIL `<animate>`, which CSS can't stop: the reduced-motion rule (`.gallery-badge animate { display: none; }`) has no effect in Chrome, so the badge still morphs for readers who asked for less motion.

## How to improve

- Honour reduced motion for real: when `matchMedia('(prefers-reduced-motion: reduce)')` matches, leave the `<animate>` elements out of the HTML (or call `svg.pauseAnimations()`), and listen for changes.
- Options for size, corner and colour, or CSS variables for them.
- A CSS or Web Animations version that can be paused and synced with others on the page.
- Start the morph only when the badge is on screen.
