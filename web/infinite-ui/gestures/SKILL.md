---
name: gestures
description: Scroll between full pages and optionally swipe to open a menu.
license: MIT
---

# Page gestures

Copy [gestures.js](gestures.js) and [gestures.css](gestures.css) with the license. Try the [two-book demo](demo.html).

```html
<link rel="stylesheet" href="gestures.css">
<main>
  <section data-page="salt"><h1>Salt</h1></section>
  <section data-page="mist"><h1>Mist</h1></section>
</main>
<script src="gestures.js"></script>
<script>PageGestures.install()</script>
```

Install once after markup on a page where this component owns vertical navigation. Use unique URL-safe IDs. The default router uses hashes. Scroll past the footer and back above the next page. The first page has no previous page. The last wraps to the start.

Optional menu markup uses a `.nav-toggle` button and `#mobile-menu[data-gesture-menu]`. Try Escape, tap and a left swipe on a phone. Exclude an interactive region with `data-no-menu-swipe`.

For your own router, pass `order` (page IDs) and set one section to `.is-active` on load and hash changes. Provide `labels` keyed by ID, `api` for player hooks and `onArrowChange(visible)` to reposition an overlay as needed. Existing `.prev-runway`, `.next-runway` and `footer.site` elements are reused.
