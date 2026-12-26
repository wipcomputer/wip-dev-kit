---
name: photo-viewer
description: A full-screen photo viewer for a whole site. Galleries step in order, an ∞ mode runs through every picture on the site, the ends close with a round × instead of wrapping, black or white background, captions with a title and detail lines, and phone swipes that follow the finger. Use when a site has pictures in many places and your person wants to look through them without losing their place.
license: MIT
---

# photo-viewer

Part of Infinite UI ([../SKILL.md](../SKILL.md)). Status: runs on a working site; the code here is that site's working copy, not a package.

## What it does

- Any `a.pic-link[data-pic]` opens the picture full screen, on black. The sun (top right; bottom right on phones) turns the background white, the moon turns it back.
- Links that share `data-gallery` form a set: arrows, ← and →, a click on the left or right half of the picture, and a row of dots (five at a time) at the top.
- Two modes, remembered in `localStorage` (`viewer-mode-2`): Standard (default) keeps to one gallery and, on desktop, past its end moves on to the next section; Continuous (∞) runs through every picture on the site, page by page in the menu's order, each picture once. Closing in ∞ takes you to where the last picture you saw lives.
- No wrapping. Past the first or last picture the viewer closes: the desktop arrow at an end is an ×, ← or → at an end closes, and on phones pulling the first picture right (or the last left) fades in a round × at that edge (white on black, black on white); letting go past 30% of the width closes, short of it springs back.
- The × target is bigger than the mark: a 64 px holder around a 44 px circle.
- Captions: `data-caption="Title · detail · detail"`. The title sits on its own line, each detail on its own line below. A detail in curly quotes is set as a quote; `data-note` adds a quieter note. Captions can be selected and never close the viewer.
- The mode buttons each have a short dark note ("Browse images across the whole site", "Browse images in this gallery only"). On desktop it shows on hover or keyboard focus. On phones a tap switches and a press and hold (450 ms) shows the note above the buttons without switching. The note stays 12 px inside the screen, and its pointer (`--ax`) stays over the middle of its button even when the note shifts.
- Controls (arrows, dots, sun, modes) fade after 2.2 s of stillness; any move, touch or key brings them back.
- Phones: the picture runs edge to edge and follows the finger; past a fifth of the screen (or a flick) it slides to the next. Only the picture moves; the words fade until the next one is in. The page underneath does not scroll.
- A gallery item can be a video (`data-motion`, with `data-controls="1"` for sound and the `.pv-vbar` pill with play/pause, scrub, mute/volume, and fullscreen). Tapping or clicking the video (whether standalone or a live `video.ap-video` borrowed from an inline `.ce-video-slot` or `.p-sheet.is-video .ps-art` via `.ce-video-open`) toggles play/pause without closing the viewer or advancing the gallery. On desktop (`hover: hover` and `pointer: fine`), a centered `.pv-vplay` Play/Pause button fades in on rollover (hidden on touch devices and while idle), and Spacebar toggles playback. Closing returns any borrowed live video element without resetting playback and hides `.pv-vplay` after the fade-out.
- `#page/entry/n` opens the nth picture of that entry's gallery (`window.SITE_API.openPicture`).

## Files

| File | Role |
|---|---|
| `photo-viewer.js` | The site's `pictures()` block, unchanged. Its header lists what it needs. |
| `photo-viewer.css` | The gallery thumbnails (`.ce-gallery`, `.ce-shot`) and the viewer (`.pic-view`). |

## How to add it to a site

1. Copy both files. Load the CSS; run the JS after the pictures' markup exists (it builds one `.pic-view` and appends it to `body`).
2. Mark each picture link:
   ```html
   <a class="pic-link" href="full.jpg" data-pic="full.jpg" data-gallery="series-name" data-index="0"
      data-caption="Title · 2026 · Place" data-alt="What the picture shows" data-note="Optional note">
     <img src="thumb.jpg" alt="">
   </a>
   ```
   A cover that opens a set: `<a class="pic-link" href="first.jpg" data-gallery-start="series-name">`, with the set's links (hidden is fine) elsewhere in the entry, for example `<div class="ce-gallery" hidden>...</div>`.
3. Provide what it reads:
   - pages as `[data-page="<route>"]` and `window.SITE.nav = [{ id, label }, ...]` in menu order (the ∞ mode walks pages in this order);
   - `lucide(name)`: returns an icon's SVG markup for `infinity`, `gallery-horizontal`, `sun`, `moon` (any SVG source works);
   - `PIC_HOST`, a selector string inside the file: the entries a picture belongs to (`.credit-entry[id], .tech-card, ...`). Replace it with your own entry selectors;
   - optional hooks it calls if present: `window.SITE_API.holdSnap(ms)` (from gestures), `window.SITE_API.openShared(el)`, `window.SITE_API.cueTrack(li)`.
4. CSS variables: `--font-mono`, `--font-sans`, `--font-serif`, `--fg`, `--fg-heading`, `--fg-muted`, `--fg-faint`, `--ease`, `--bg`, and `--ts` (see `type-size/`).
5. What it hands back on `window.SITE_API`: `viewerShareTarget()` (`{ page, id: 'entry/n', label: 'Title · n of m' }` for the picture on screen; Highlight to share uses it), `openPicture(id, n)`, `openShared(el)`, `openTrack(id, n)`, `openCoverOf(el, src)`. `openShared` and `openTrack` are the site's (Read more, folds, the player); keep, replace or remove them.
6. State: `html.is-pic-open` and `--sb` (the scrollbar's width, held while the page can't scroll) while open; `localStorage` key `viewer-mode-2`.

Names from the source site, made generic where they were its own: `SITE_API` (the namespace), `viewer-mode-2`, `PIC_HOST`'s selectors (`#profile-photos` and `#home-col-3` are example ids), and the Photography views (`data-ph-view`) it skips so a photo shown twice counts once.

## Required content

- A full-size image per link (`data-pic`), a caption and alt text. The site keeps every image at its largest real size.
- `window.SITE.nav` for the ∞ order.

## How to test it

Headless Chrome (`--headless=new --mute-audio`), closed with `Browser.close`:

Desktop (1440 x 900):
- Click a gallery's first link: `.pic-view.is-on`, `html.is-pic-open`, `.pic-view.is-dark` (black by default), `.is-set`, `.has-modes`, the Standard button `aria-pressed="true"`, `.pv-prev.is-end` (an × at the first picture), one `.pv-dot` per picture.
- `SITE_API.viewerShareTarget().id` ends in `/1`; press → and it ends in `/2`.
- Click `.pv-theme`: `.is-dark` goes; click again: back.
- ← twice from picture 2: the viewer closes and `html.is-pic-open` is gone.
- Open a `data-motion` video item with `data-controls="1"`: `.pv-vbar` and `.pv-vplay` are unhidden (`display: flex`); hovering the video shows `.pv-vplay` (`opacity: 1`); clicking the video or pressing Spacebar pauses and resumes without closing `.pic-view`; closing hides `.pv-vplay`.

Phone (390 x 844, mobile, touch, `hover: none`, `pointer: coarse`), with `Input.dispatchTouchEvent`:
- At the first picture, drag right 20% of the width: still open (springs back).
- Drag right 60%: closed.
- `.pv-end` is 64 px wide and its `.pv-xc` 44 px.
- Open a `data-motion` video item with `data-controls="1"`: `.pv-vplay` stays hidden (`display: none`); tapping the video pauses and resumes playback without closing `.pic-view`.
- No exceptions in either run.

By hand: the ∞ mode across pages, a press and hold on a mode button, the note's pointer near a screen edge, and a borrowed `video.ap-video` handed off from an inline card or sheet.

## Known limits

- Reads the site's globals (`window.SITE.nav`, `lucide`) and its entry classes.
- The Read more and player hooks (`openShared`, `openTrack`, `openCoverOf`) live in this block though they belong to other parts of the site.
- No pinch zoom inside the viewer beyond the browser's own.
- The ∞ order is computed from the DOM on each open; pages that render late are missed until they render.

## How to improve

- One `install({ links, order, hostSelector, icons, storageKey })` call instead of globals and an inline `PIC_HOST`.
- Move `openShared`, `openTrack` and `openCoverOf` out to the site glue.
- Pinch to zoom and a double tap to fit.
- Preload the next picture in ∞ mode across pages.
- A self-contained demo page with the checks above as one script.
