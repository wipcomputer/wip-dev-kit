---
name: highlight-to-share
description: Select text on a page and get a link to the place it came from. A "Copy link to section" pill appears by the selection with where the link points; it copies the link (or opens the share sheet on phones). On phones it sits beside the system's own Copy bar. The link goes to the nearest entry, section or page, or to a picture in the photo viewer or a track in a list. An optional mark (a white icon in a coloured circle) leads the pill. On by default, with a footer switch. Use when your person wants readers to share exact places on their site.
license: MIT
---

# highlight-to-share

Status: shipped on a working site. `highlight-to-share.js` is a drop-in script with no dependencies; the site supplies a `resolve(node)` function and a router that understands the links.

## What it does

- A footer switch: "Highlight to share on" with a green dot, the default; a click turns it off (red dot). The choice is remembered in `localStorage` (key `hts:on`, value `on` or `off`; anything but `off` counts as on).
- While on, selecting text inside the page shows a pill: "Copy link to section", a hairline, then where it points ("› Art"). The shape follows Apple's edit menu: a light grey capsule 38 px tall (`border-radius: 999px`, a .5 px hairline border, a soft shadow), dark text. It is 25% see-through (`rgba(244,244,244,.75)`) with a blur behind it (`backdrop-filter: blur(14px) saturate(1.4)`).
- A long section name ends in an ellipsis (`.hts-where` is at most 46vw). The pill never gets wider than the screen less 16 px.
- With the `mark` option, a coloured circle with a white mark comes first inside the pill: `( [mark] Copy link to section | › where )`. The circle is 30 px, a little shorter than the pill; the mark is 18 px.
- A click copies the link; the pill reads "Link copied" with a check, re-centred on the selection, then goes after 1.4 s. On a touch device with a share sheet it opens the share sheet instead. Without clipboard access it copies through a hidden field; if that fails too, the pill shows the link.
- The link goes to the closest place with an address: the entry the text is in, else the section, else the top of the page. The site can also point it at a picture in the photo viewer or a track in a list.
- It follows the selection on scroll, and hides when the selection clears or the page changes.
- Font sizes follow `--ts` (see `type-size/`) when the site sets it; the font is the site's `--font-sans` when present.
- Host pages using a separate selection interface can suppress the pill with the existing `has-lesa-bucky` class on the document element.

## Where the pill goes

Desktop (anything with hover or a fine pointer): just below the selection's last line, 10 px under it, centred on that line. Positioned `absolute`, so it scrolls with the page.

Phones (`(hover: none) and (pointer: coarse)`): beside the system's own Copy bar (Copy, Look Up, Share...). Why: the page can't ask iOS where that bar is, and the pill must not cover it. iOS follows a fixed rule: the bar goes just above the selection when there is room, else just below it. The pill computes the same rule and keeps the same relation to the bar every time:

1. Room for the bar above the selection (the selection's top, less 18 px for the handles and 48 px for the bar, is still on screen): the bar is above, so the pill goes above the bar, 12 px clear.
2. No room above (a selection near the top): the bar is below, so the pill goes below the bar.
3. The bar is above but the pill would run into a fixed header: the pill goes just below the selection instead. The header's height is read from the CSS variables `--tb-h` and `--crumbs-h` when the page sets them (0 otherwise).
4. The pill would run past the bottom of the screen or into anything marked `data-hts-avoid` (a mini player, a bottom bar): it moves up to sit clear of it.
5. Across, it is centred on the selection and kept 8 px from the screen's edges.

On phones the pill is `position: fixed` and placed against the visual viewport. iOS pans and zooms the view while you drag the handles, so the pill is re-placed on every `visualViewport` scroll and resize, and on page scroll.

A phone clears the selection the moment a tap on the pill starts. The pill notes the `pointerdown` and stays up for 900 ms, long enough for the tap to land.

## Options

`HighlightToShare.install(options)`:

| Option | Required | What it is |
|---|---|---|
| `resolve(node)` | yes | The target for the selected node: return `{ page, id, label }`, or `null` for "no link here". `node` is the element where the selection starts. `page`: the route. `id`: the element to scroll to (`''` for the top); it can carry more after a slash, such as `entry-id/3` (a picture) or `entry-id/t2` (a track). `label`: shown after the ›; leave it empty to show no label. |
| `toggleMount` | no | Where the footer switch goes: one element or a list (a site may have a desktop and a phone footer). Without it there is no switch, and the feature follows the stored choice (on unless turned off). |
| `root` | no | Where selections count. Default `document`. Selections that start outside it show nothing. |
| `url(target)` | no | Turns a target into the link. Default: `location.origin + location.pathname + '#' + page + (id ? '/' + id : '')`. Use it for path routes or a different domain. |
| `mark` | no | `{ src, bg }`: a mark first in the pill. `src` is an image URL (a data URI works); it is used as a CSS mask, so only its shape counts and it shows white. `bg` is the circle's colour (default `#000`). |
| `quote` | no | Default `true`. Set `false` to disable `?hl=` quote links and highlight pulsing. |
| `highlight` | no | Custom highlight colour for `--hts-hl` when landing on `?hl=`. |
| `scrollToHighlight` | no | Default `true`. Scrolls the matched `<mark class="hts-hl">` to the centre on `?hl=` arrival, respecting `prefers-reduced-motion`. Set `false` to handle scrolling yourself. |

`install` returns `{ isOn(), setOn(v) }` and sets `window.HighlightToShare`. It throws if `resolve` is missing.

Page hooks the script reads:

| Hook | Effect |
|---|---|
| `[data-hts-avoid]` on an element | Phones: the pill stays above it while it is visible. |
| `--tb-h`, `--crumbs-h` on `:root` | Phones: the height of a fixed header (top bar, breadcrumbs) the pill stays below. |
| `--ts`, `--font-sans` | Font size scale and font. |
| `--hts-hl`, `--hts-ink`, `--hts-muted`, `--hts-bg`, `--hts-bg-hover`, `--hts-border`, `--hts-sep`, `--hts-shadow` | Custom highlight and pill colours. Dark glass defaults activate automatically for `:root[data-theme="dark"]`, `:root[data-theme="slate"]`, `:root[data-theme="black"]`, and `:root.dark`. |

## The mark

A white link icon in a blue circle, as a data-URI SVG. The stroke colour in the SVG doesn't matter (the mask uses its shape); `#` is written `%23`:

```js
HighlightToShare.install({
  mark: {
    src: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><path d='M10 13.5a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.2 1.2'/><path d='M14 10.5a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.2-1.2'/></svg>",
    bg: '#0033FF',
  },
  resolve,
});
```

WIP Computer's call: the mark makes the pill plainly the site's, so no one takes it for a button in the phone's own menu. Use your own icon. Don't use Apple logos or SF Symbols.

## Files

| File | Role |
|---|---|
| `highlight-to-share.js` | The script (v1.1.0), originating from the source site's `js/highlight-to-share.js` at e9528bf with MIT/provenance header, `?hl=` auto-scroll, and themeable pill CSS custom properties. Injects its own styles. |
| `site-glue.js` | A model of the site's half: the `install` call with its `mark` and `resolve(node)`, and the router that opens `#page/anchor` links. Adapt it; don't load it as is. |
| `README.md` | A short summary and a pointer to this file. |

## How to add it to a site

1. Load the script, put a slot in the footer (two slots if the site has a desktop and a phone footer) and call `install` with a resolver. A generic one: the closest `article[id]`, else the closest `section[id]`, else the top of the page:
   ```html
   <script src="highlight-to-share.js"></script>
   <div class="hts-slot"></div>
   <script>
     HighlightToShare.install({
       toggleMount: [...document.querySelectorAll('.hts-slot')],
       resolve(node) {
         const page = node.closest('[data-page]'); if (!page) return null;
         const route = page.dataset.page, text = el => (el ? el.textContent : '').replace(/\s+/g, ' ').trim().slice(0, 48);
         const entry = node.closest('article[id]');
         if (entry) return { page: route, id: entry.id, label: text(entry.querySelector('h2, h3')) };
         const section = node.closest('section[id]');
         if (section) return { page: route, id: section.id, label: text(section.querySelector('h2')) };
         return { page: route, id: '', label: text(page.querySelector('h1')) || route };
       },
     });
   </script>
   ```
2. Mark fixed things at the bottom of the screen with `data-hts-avoid` (a mini player). Set `--tb-h` (and `--crumbs-h`) if the site has a fixed header.
3. Make the router understand the links (the site's version is in `site-glue.js`, part 2):
   1. Show the page named before the first slash.
   2. Trim the address back to `#page` with `history.replaceState`, since other code reads the hash.
   3. Scroll to the element with that id once it exists (retry briefly: ids made at runtime arrive late).
   4. Then, by what follows the id:

   | Link | Means | The site calls |
   |---|---|---|
   | `#page/entry` | the entry | `window.SITE_API.openShared(el)`: opens its Read more, folds and tracklist |
   | `#page/entry/n` | the nth picture of its gallery | `window.SITE_API.openPicture(id, n)` (photo-viewer) |
   | `#page/entry/tN` | the Nth track of its list | `window.SITE_API.openTrack(id, N)` (the player, WIP Computer Apple Kit) |

4. Give entries ids. Entries without one fall back to their section, then the page.

## How the source site resolves a selection

In order (the code is `site-glue.js`, part 1):
1. Text in the photo viewer (`.pic-view`): that picture, from `window.SITE_API.viewerShareTarget()`, for example `#works/works-example-piece/2`, labelled with the picture's title and "2 of 5".
2. Text in a track row (`.tp-list li`) inside `.credit-entry[id]` or `.playlist-card[id]`: that track, `#playlists/<entry>/t3`, labelled with the track's name.
3. Text in the footer (`footer.site`, `.site-footer`): the home page from the top, `#home`, labelled with the site's name.
4. The closest entry: `.credit-entry[id]`, `.tech-card`, `.index-list li[id]`, `.playlist-card[id]`, `.chapter[id]`, or a Home block (`#home-col-1` to `#home-col-3` here; the site lists its own block ids).
5. The section the text is in, or the last section heading above it: `.credit-section[id]`, `.list-section[id]`, `.tech-group-title[id]`.
6. The top of the page.

## Edge cases

| Case | What happens |
|---|---|
| The switch is off | Nothing appears; selecting and copying work as usual. |
| A selection across two entries | The link goes to where the selection starts. |
| Text in inputs, text areas, editable areas, the pill or the switch | No pill. |
| A folded note | Closed folds can't be selected; in an open fold the link goes to its entry. |
| A link to an entry | Everything in the entry opens on arrival (DJ mix tracklists stay closed). |
| A link to a track | The tracklist opens, the row is highlighted and the track is loaded, paused. |
| "Link copied" is narrower than the pill | It re-centres on the selection. |
| A phone taps the pill | The phone clears the selection as the tap starts; the pill stays up 900 ms so the tap lands. |
| The share sheet is cancelled | The pill hides; nothing is copied. |
| The page is served over plain `http` (a preview on a local network) | Browsers give `navigator.share` and `navigator.clipboard` only to secure pages (`https`, `localhost`). So there is no share sheet, even on a phone: the pill copies through the hidden field and says "Link copied". |

## How to test it

Headless Chrome (`--headless=new --mute-audio`), closed with `Browser.close`, with a fresh profile:
- `.hts-toggle` has `aria-pressed="true"` and reads "Highlight to share on".
- Select an entry's title with a `Range` and `getSelection().addRange()`, wait 300 ms (it listens to `selectionchange` and waits 180 ms): `.hts-pop.is-shown`, `.hts-text` is "Copy link to section", `.hts-where` starts with "› ", the `.hts-pill`'s `border-radius` is `999px` and its background `rgba(244, 244, 244, 0.75)`. On desktop the pill's top is about 10 px under the selection.
- With `mark` set: `.hts-pop.has-mark`, and `.hts-mark` is shown with the `bg` colour.
- Click the pill with `navigator.clipboard.writeText` stubbed: it gets `url(resolve(node))`, and the pill reads "Link copied".
- Click the switch: `aria-pressed="false"`, `localStorage['hts:on'] === 'off'`, and a new selection shows nothing.
- Open `#page/entry` in a new load: the page shows, the address becomes `#page`, the entry is scrolled to.
- `node --check highlight-to-share.js`.

By hand on an iPhone: the share sheet (over `https`); a selection mid-page (pill above the Copy bar), one near the top (pill below the Copy bar) and one just above a mini player; drag the handles and see the pill follow; a link to a picture and to a track.

## Known limits

- No text-fragment highlight on arrival (`#:~:text=`); it conflicts with hash routing.
- No per-link titles or preview images: shared links preview as the site.
- The pill always says "section", even when the link goes to an entry, a picture or a track.
- Phone placement uses fixed sizes for the iOS Copy bar (48 px tall, 18 px from the selection). A new iOS layout, or Android's bar, may need other numbers.
- The header height comes from two named variables (`--tb-h`, `--crumbs-h`) rather than an option.

## How to improve

- Offer a host-supplied visibility callback alongside the existing class.
- Per-link previews (title, image) from a small server or prebuilt pages.
- A label that says what the link is ("Copy link to track") from the resolver.
- Link into Network Graph nodes (`#connections/<node>`).
- A `top` option (or one `--hts-top` variable) for the fixed header, in place of `--tb-h` and `--crumbs-h`.
- Measure Android's selection bar and place the pill for it too.
