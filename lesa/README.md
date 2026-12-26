# WIP Computer Lēsa Web Kit

Zero-dependency drop-in web kit for the **Lēsa & Bucky** 3D Dymaxion crystal orb, selection seam card, and playful site-guide bubbles. MIT licensed, built at [WIP Computer, Inc.](https://wip.computer).

First built for `parkertoddbrooks.com`, designed to drop into any static site, single-page guide, or Kaleidoscope web embed.

## What's inside

- **3D 20↔80 Dymaxion crystal orb (`lesa-orb.js`):** Pure Canvas 2D renderer with translucent-to-solid breathing (~5.5s cycle), iridescent Fresnel edges, HAL-style selection swell, 3D soap-bubble wander with harmonic ripple rebound, overdamped rubber-band mouse braking, startled 3D UI bump recoil, billiard-cue tap physics, and `prefers-reduced-motion` support.
- **Scroll reveal & idle fade:** Optionally hidden on first landing, grows/fades in (`620ms`) when scrolling or selecting text, and shrinks/fades out after 3 seconds idle.
- **Two interactions:**
  1. **Highlight text -> tap orb (deliberate, never auto-popped):** Native OS/Safari selection & Copy menu stay undisturbed. Tapping the orb opens Lēsa's frosted-glass seam card above a 33% scrim with context-aware actions (share link with `?hl=` highlight, send comment/edit, plus any custom host moves).
  2. **Tap orb (no selection):** Billiard-cue spin + 20↔80 morph; repeated taps pop playful Lēsa & Bucky guide bubbles with iridescent links.
- **Highlight to Share handoff:** Sets `html.has-lesa-bucky` while ON so [Highlight to Share](https://github.com/wipcomputer/wip-dev-kit/tree/main/web) automatically hides its duplicate pill; turning Lēsa & Bucky OFF in the footer restores the plain Highlight to Share pill immediately.
- **Responsive dismissal (matching Aptik Music Player):**
  - **Desktop (`>= 834px`):** No drag grab-bar / small pill; click anywhere outside the dialog or press `Escape` to close.
  - **Mobile (`< 834px`):** Top grab pill + 4-way swipe-to-dismiss (left/right reveals the round `×`, up/down dismisses, plus tap outside).

## Quick install (single-page site)

Try [Ferry Press](demo.html) or the [original interaction demo](original.html). Load both the stylesheet and script. The default label and voice are Guide. Set `toggleLabel` and `voiceName` for your site.

```html
<link rel="stylesheet" href="lesa-orb.css">
<script src="lesa-orb.js"></script>
<div class="lesa-slot"></div>
<script>
  const orb = LesaWebKit.install({
    toggleMount: [...document.querySelectorAll('.lesa-slot')],
    resolve(node) {
      const sec = node.closest('section[id], article[id]');
      const id = sec ? sec.id : '';
      const label = sec?.querySelector('h1, h2')?.textContent?.trim() || document.title;
      return {
        page: '',
        id,
        label,
        url: new URL('#' + id, location.href).href
      };
    },
    getGuideLines() {
      return [
        ['Lēsa', 'Highlight any paragraph, then tap me to share a direct link or leave a note.'],
        ['Bucky', 'Twenty faces at rest, eighty at full spin.']
      ];
    }
  });
</script>
```

> `window.KaleidoscopeOrb` is exported as an alias of `window.LesaWebKit`.

## Options

| Option | Default | Description |
|---|---|---|
| `toggleMount` | `[]` | Element or array of elements where the `Lēsa & Bucky on/off` footer toggle mounts. |
| `overlayMount` | `document.body` | Container for the orb, scrim, bubble, and sheet. |
| `storageKey` | `'site-guide:on'` | `localStorage` key remembering on/off state. |
| `defaultOn` | `true` | Enabled by default unless the reader turns it off. |
| `autoRevealOnScroll` | `false` | Hidden on landing; reveals on scroll/selection and fades after `idleFadeMs`. |
| `idleFadeMs` | `3000` | Milliseconds of inactivity before the orb fades away. |
| `resolve(node)` | nearest `section[id]` | Returns `{ page, id, label, url, kind?, commentPrompt? }` for the selected DOM node (`kind` tailors default Share/Comment copy). |
| `getMoves(picked, helpers)` | `null` | Optional sync/async function returning `[{ title, sub, act(helpers) }]` to customize the seam card's numbered actions (e.g. gating graph links on `> 2` distinct connections). |
| `getGuideLines()` | built-in lines | Returns `[[who, text, href?, cta?, playId?], ...]` for standalone orb taps. |
| `onNoteSubmit(payload)` | copies suggestion | Optional async handler for `{ ...picked, text }`; return `false` to keep the draft open. |
| `onNavigate(href, anchor)` | native link | Optional SPA/hash navigation hook for bubble links. |
| `onPlay(trackId)` | `null` | Optional audio player hook for bubble CTAs with a `playId`. |
| `isSuppressed()` | `() => false` | Return `true` to hide the orb while another overlay (full player, bottom arrow) owns the viewport. |
| `getBottomOffset()` | `() => 0` | Extra bottom offset in `px` (e.g. to float above a mini-player). |

## Controller API

`LesaWebKit.install(...)` returns `{ sync, wake, hideBubble, close, isOn, setOn, getState, destroy }`. Call `ctrl.sync()` when host layout changes (such as a mini-player opening or closing) and `ctrl.destroy()` for full teardown.

## Local demo

Links copied from disk point to local files. Use a hosted page to share with other people. Open `demo.html` in a browser (or serve this directory with `python3 -m http.server`).

## License

MIT. Copyright (c) 2026 WIP Computer, Inc.
