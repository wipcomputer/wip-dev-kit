---
name: web-player
description: Make a site's records, DJ mixes and playlists playable in its own design from Apple Music, with the Aptik Music Player. Track lists with play buttons and lengths (30-second previews, no account), a resizable desktop bar, a one-page pop-out player on phones (release lines, album rows, share, film posters), a pop-up big player on desktop, player cards, lock-screen controls, tracks hosted on the site streamed in pieces, links to one track, and optional Sign in with Apple Music for full tracks. Use when your person wants their music to play on their own site instead of in Apple's embed.
license: MIT
---

# web-player (Aptik Music Player)

Status: standalone preview playback. MusicKit sign-in remains unverified. The player is one module, `player/aptik-player.js` with `player/aptik-player.css`, the same two files the working site it came from loads. Start there (next section). Optional catalog preview and MusicKit token helper scripts live in `integrations/`.

Check first: if an Apple Music embed (`embed.music.apple.com`) is enough, use Apple's player.

What each element looks like and why: [DESIGN.md](../../DESIGN.md). Every feature with its file: [FEATURES.md](../../FEATURES.md). Interactive documentation and live constraint playground: [kit.wip.computer/aptik/](https://kit.wip.computer/aptik/).

## Start here: the module

```html
<link rel="stylesheet" href="player/aptik-player.css">
<div id="albums"></div>
<script src="player/aptik-player.js"></script>
<script src="player/aptik-lists.js"></script>
<script>
  const data = { owner: 'Example Artist', albums: [{ title: 'First Light', artist: 'Example Artist', year: 2026, cover: 'covers/first-light.jpg',
    tracks: [{ title: 'Morning', src: 'audio/morning.m4a', duration: 182 }] }] };
  AptikLists.render(document.getElementById('albums'), data.albums);
  AptikPlayer.mount({ data, owner: data.owner, previews: AptikLists.previews(data) });
</script>
```

- `player/aptik-player.js`: the player. `AptikPlayer.mount(options)` builds it once the track lists are in the page. Every option and its default is in the file's header: `data` (`albums`, `scores`, `mixes`, `soundtracks`, `playlists`), `idOf`, `previews` (a URL or the object), `owner`, `global` (default `AptikPlayback`), `musicKit`, `appName`, `release`, `storagePrefix` (default `player-`), `wordmark`, `entries`, `linkTo`, `popoutUrl`, `handoff` (optional `{ label, subtitle, canSend(ctx), onSend(ctx) }` adding a handoff row to the `...` menu on mobile and pop-out; also updatable via `AptikPlayback.setHandoff(cfg)`), and `cueReturnMs` (default `15000`, milliseconds paused before a card's closed-state media pill fades back in). Also exposes `refresh(scope)`, `setPreviews(data)`, `syncCards(scope)`, and `syncTrackCaps(scope)` for dynamic pages. Make shared changes in this module and distribute it unchanged to each site.
- `player/aptik-player.css`: its styles, with the CSS variables listed in its header.
- `player/aptik-lists.js`: draws albums from plain data as the markup the player reads (`render` / `entry` for open `.credit-entry` lists, and `card(album, options)` / `renderCard(el, album, options)` for configurable player cards with `.ap-card-shell`), and turns the same data into the previews object, so a site needs no `previews.json`. The album shape is in its header. Use it, or draw the markup yourself.

### Embedded card constraints (`AptikLists.card(album, options)`)

| Option | Default | Effect |
| --- | --- | --- |
| `tray` | `true` | Connected grey card drawer (`.ce-tray-drawer > .ce-audio-tray`) vs. open hairline list. |
| `menu` | `true` | Show or hide the hamburger list button (`.hm-list`). |
| `puller` | `true` | Show the centered `78x10px` tucked drawer puller (`:hover` / `:has(:focus-visible)` on desktop, quiet on touch). |
| `open` | `false` | Start with the drawer open (`data-open="1"`) or closed. |
| `tracks` | `null` | Positive integer cap (`1..N-1`) measuring exact row height with hidden scrollbars and fading macOS overlay thumb (`.ap-scroll-thumb`). |
| `cue` | `true` | `22x17px` icon-only audio/video pill (`.ap-media-pill`): dissolves over `1.2s` on play, returns after `cueReturnMs` paused. |
| `notes` | `false` | Show or hide Liner notes and "Also on" links (`.ce-release-tl`) below an open drawer. |
| `hoverPreview` | `true` (video) | Muted looping hover preview on closed `16:9` thumbnails and open video posters (desktop fine-pointer only). |
| `shareWork` | `""` | Canonical `data-share-work` ID for shared URLs, metadata/backdrop lookup, and self-exclusion from "More by / Also in" rows. |
| `connect` | `!!album.preview` | Show the optional *Connect to Apple Music* row inside the audio tray when signed out. |

### Phone Handoff (`Send to Aptik Music`)

Wire `web/phone-handoff/` (`qr-svg.js`, `phone-handoff.js`, `phone-handoff.css`) into `opts.handoff` or `AptikPlayback.setHandoff(cfg)` to place **Send to Aptik Music** inside the `...` menu on mobile and pop-out. Video entries are automatically excluded. Full security properties and pairing contract: [phone-handoff SKILL.md](../../../web/phone-handoff/SKILL.md). Interactive mock demo: [kit.wip.computer/aptik/#phone-handoff](https://kit.wip.computer/aptik/#phone-handoff).
- `examples/one-album/`: the smallest page: one album from plain data. `examples/second-site/`: a made-up label with three pages and its own design; play an album on one page and it keeps playing on the others. Both run with no network (generated tones, drawn covers). Serve `tools/web-player/` and open them.
- The pop-out: the bar's expand arrows open `popoutUrl` (the same page with `?popout`) in its own window. The page marks `<html class="is-popout">` in its head before anything draws (see the examples' first script).
- Checks from `apple/`: `node tools/web-player/tests/run.mjs` (Node 22+, Google Chrome).

## What it does

- Draws each album, mix or playlist as a track list: number, play button, title, length. One track plays at a time; a list carries on to its next track. Always in order (no shuffle). Repeat: off, list, one. Previous and next go grey at the ends. The whole row plays and pauses.
- Desktop (834 px and wider, with a mouse): a flat bar at the bottom centre that resizes from its edges (340 to 1100 px; it starts at 810 px with every control), seek, an upright volume capsule (a click on the speaker mutes), sign-in, close. Its cover, words and expand arrows open the pop-up big player (`the pop-out page`).
- Phones, tablets and any window narrower than 834 px (`(hover: none) and (pointer: coarse), (max-width: 833px)`): a grey pill; a tap slides up the pop-out player, a dark sheet that is one page: the cover, title and artist with a ⋯ menu, a scrubber with the audio format (AAC 256, never Lossless), controls, Connect to Apple Music, then the track list, the release lines (date, songs and minutes, ℗), the gallery and in-site links, and album rows (More by, Also in Discography, Soundtracks & Scores, or DJ Mixes (A&R) while a mix plays). Share and the ⋯ float at the top right; scrolled, the mini player fades up inside it. Swipe the cover between tracks, pull down or swipe right to close, swipe the pill left to stop.
- Film posters: an entry's `playerBackdrop` fills the top of the pop-out with parallax; `playerArt` is a cover for the players only.
- A Share card (Copy link, Open Apple share pane) with the entry's own link on the site.
- Player cards: a small card (cover, title, artist, list button, play) for a DJ mix, the home page, or any album drawn as a card entry. The card plays and pauses; its cover plays and opens the player.
- Lock screen and Control Center through `navigator.mediaSession`, with a 512 px cover and previous and next track buttons.
- The level bars by the playing track follow the music (five bands read from a silent decoded copy, never the audio you hear).
- After five idle minutes paused, the mini player resets. On phones a reload keeps the pill, paused.
- Tracks hosted on the site stream as 20-second pieces through Media Source.
- `#page/entry/tN` links land on one track, highlighted and cued, paused.

## Optional helpers

Copy the relevant helper and its output folders into your own site. Preview lookup expects a site-specific catalog. Keep signing keys outside the site.

| File | Purpose |
|---|---|
| `integrations/js/musickit-config.js` | `window.MUSICKIT_CONFIG = null` until a token exists. While null, sign-in stays greyed and previews play. |
| `integrations/scripts/fetch-previews.mjs` | Builds `data/previews.json` from Apple's public catalog lookup (no key) and the public pages of continuous DJ mixes, with each album's release date and copyright line. Builds a release that isn't on Apple Music from songs on other Apple albums (`appleTracks`). `ONLY=<pattern>` refreshes only matching entries. Saves each cover at 3000 px and a 512 px copy (macOS `sips`). |
| `integrations/scripts/make-musickit-token.mjs` | Makes the MusicKit developer token from your person's own key, on their computer. `--origin` for each public address; `--dev` for a one-day local token (git-ignored). |
| `integrations/data/previews-example.json` | The shape of `previews.json`, with placeholder albums, tracks, ids and preview links (not real Apple ids or recordings), including an `appleTracks` release. |

## How to test it

From the `apple/` directory, run `node tools/web-player/tests/run.mjs` with Node 22+ and Chrome. The two examples use generated audio tones and drawn covers. The checks exercise local playback, navigation and touch gestures. Swiping up scrolls into the track list. A downward swipe scrolls back, and a fresh pull at the top closes the sheet without pausing playback. They do not test Apple Music authorization or full-track streaming.

## Known limits

- A web page cannot set volume on iOS; the phone players have no volume control.
- Sign-in is built but untested until a MusicKit key exists.
- Hosted pieces on a static host can be downloaded by a determined listener; only short-lived signed links prevent that.
- `fetch-previews.mjs` makes the 512 px covers only on macOS (`sips`).
- Continuous DJ mixes depend on the markup of Apple Music's public pages.
- The level bars need previews that allow cross-origin reads (Apple's do). Apple Music full songs are protected, so they keep the drawn animation.
