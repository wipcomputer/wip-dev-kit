---
name: gestures
description: Moving between the pages of a one-page site by scrolling on, the way a feed does. A Next runway under the footer and a Previous one above each page (nine tenths of a screen to commit), floating round arrows that go there at once, an even slide, a side menu that opens with a swipe and leaves other swipes alone, and close targets bigger than the mark you see. Use when a site's pages should flow into each other on phones and desktop.
license: MIT
---

# gestures

Part of Infinite UI ([../SKILL.md](../SKILL.md)). Status: runs on a working site; the code here is that site's working copy, not a package.

## What it does

- Runways: a `.next-runway` (100vh tall) under the footer names the next page; a `.prev-runway` above each page names the previous one. Each page opens scrolled just past its Previous runway. Scroll nine tenths of a screen into either and that page slides in. Home is the floor (no Previous); the last page wraps to Home. Desktop does the same since Dec 5; its older wheel pull stands down while the runways show.
- The slide is even: no snap at the start, no spring at the end.
- Arrows: a round down arrow fades up at the bottom centre over the first fifth of a screen past the footer, and sits 12 px above the small player when the player shows. A round up arrow is pinned under the top bar while the Previous runway shows, and resets on a page change. A tap on either goes now.
- The top bar's nav underline fills as you pull (`--progress`, `--progress-origin`).
- While the site moves you (a page change, an in-site link's smooth scroll), the page move is held (`window.SITE_API.holdSnap(ms)`), so it never reads as a pull.
- Side menu (phones, the shelf): the menu button opens it; a swipe from right to left opens it too, the bars following the finger and turning into an ×; a quarter of the screen width commits, less springs back. A tap anywhere in the open panel, Esc or a page change closes it.
- Swipe guards: the menu swipe ignores the left 24 px (Safari's back gesture), vertical scrolls (the first 10 px decide), the photo viewer, inputs, anything that scrolls sideways, `[data-no-menu-swipe]`, the Network Graph map, the player (`.p-sheet`, `.mini-player`, `.mp-x`, `html.is-sheet-open`), and touches on or near the small player (`window.SITE_API.nearPlayer(x, y)`, `window.SITE_API.playerBusy()`). The page pull ignores the same player touches and pauses while the menu, the viewer or the full player is open.
- Swipe-to-close targets are bigger than the mark: the photo viewer's round × is a 64 px holder around a 44 px circle, and the small player's red × a 64 x 60 px holder around a 44 px circle. You should not have to stop looking at a picture to aim.

## Files

| File | Role |
|---|---|
| `page-to-page.js` | The site's `snapScroll()` block: runways, arrows, the slide, wheel and touch, the nav underline. |
| `side-menu.js` | The site's `mobileMenu()` block: the button, the swipe to open, the guards. |
| `runways.css` | The nav underline and the runways with their arrows. |
| `runways.html` | The two runway elements and where they go. |

## How to add it to a site

1. The site is one page with a hash router: each page is `<section data-page="<route>">`, one `.is-active` at a time, shown for `location.hash`. Nav links are `<a data-nav="<route>">` inside `.topbar nav`.
2. Edit `ORDER`, a constant near the top of `page-to-page.js`, to your routes in page order. Set `window.SITE.nav = [{ id, label }, ...]`: the runways show each page's `label`.
3. Put the Previous runway first inside `<main>`, before the pages, and the Next runway right after `footer.site` (see `runways.html`).
4. Load `runways.css` and run `page-to-page.js` after the markup. For the side menu, add a `.nav-toggle` button with `.nt-top` and `.nt-bottom` bars and a `#mobile-menu` panel, and run `side-menu.js`.
5. CSS variables: `--font-mono`, `--font-serif`, `--fg-faint`, `--fg-heading`, `--fg-muted`, `--border`, `--bg`, `--ts`. The script sets `--nr-show`, `--nr-bottom` and `--topbar-h` on the arrows.
6. Hooks it hands back on `window.SITE_API`: `holdSnap(ms)` (call it before any scroll the site makes for the reader) and `pageTop()` (where a page starts, past its Previous runway; scroll there for "the top").
7. Hooks it reads if present: `window.SITE_API.nearPlayer(x, y)` and `window.SITE_API.playerBusy()` from the player in WIP Computer Apple Kit. Without a player, leave them undefined.
8. State classes it reads: `html.is-menu-open` (set by `side-menu.js`), `html.is-pic-open` (photo-viewer), `html.is-sheet-open` (the player's full player).

Names from the source site, made generic where they were its own: `SITE_API` (the shared namespace), `SITE.nav`, `ORDER` (example routes ending with `extra`; edit it to yours), `.topbar`, `footer.site`, the `extra` runway name (an example of a route outside the menu), and in `side-menu.js` `.cxo-map` (the Network Graph map) and `#site-lightbox`.

## How to test it

Headless Chrome (`--headless=new --mute-audio`), closed with `Browser.close`:

Desktop (1440 x 900):
- On Home, click `.next-runway .nr-arrow`: the active `[data-page]` becomes the next route in `ORDER`.
- On that page: `.next-runway` is `display: flex`, `.prev-runway.is-on`, `SITE_API.pageTop() > 0`, `typeof SITE_API.holdSnap === 'function'`.
- Scroll to the bottom and keep going: `--nr-show` on the down arrow rises toward 1, and nine tenths of a screen past the footer the next page is active.

Phone (390 x 844, mobile, touch, `hover: none`, `pointer: coarse`), with `Input.dispatchTouchEvent`:
- Drag from x 330 to x 150 across the middle: `html.is-menu-open`.
- Click `#mobile-menu`: closed. Drag from x 10 to x 200: still closed (the edge belongs to Safari).
- No exceptions.

By hand on a phone: the even slide both ways, the arrows over the small player, and a page pull that starts on the player (it must not move the page).

## Known limits

- Built for one page with a hash router; a multi-page site needs its own page loading.
- The page order is a constant in the code (`ORDER`); pages outside it do not move.
- The old wheel pull (a fifth of a screen) is still in the code, unused while the runways show.
- `page-to-page.js` is long and mixes the wheel, scroll, touch and nav underline in one closure.

## How to improve

- Split it: runways and arrows, the slide, the nav underline, the touch and wheel input.
- Remove the old desktop wheel pull now that desktop uses the runways.
- One `install({ pages, order, labels, onChange, guards })` call, with the order passed in instead of `ORDER`, and the site registering its own swipe guards instead of class names in the code.
- A keyboard way to the next page (for example Space at the end of a page).
- Respect reduced motion in the slide.

## Related

The player's red × is in WIP Computer Apple Kit (`tools/web-player`).
