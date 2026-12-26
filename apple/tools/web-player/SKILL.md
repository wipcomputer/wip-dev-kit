---
name: web-player
description: Make a site's records, DJ mixes and playlists playable in its own design from Apple Music, with the Aptik Music Player. Track lists with play buttons and lengths (30-second previews, no account), a resizable desktop bar, a one-page pop-out player on phones (release lines, album rows, share, film posters), a pop-up big player on desktop, player cards, lock-screen controls, tracks hosted on the site streamed in pieces, links to one track, and optional Sign in with Apple Music for full tracks. Use when your person wants their music to play on their own site instead of in Apple's embed.
license: MIT
---

# web-player (Aptik Music Player)

Status: in progress. The player is now one module, `player/aptik-player.js` with `player/aptik-player.css`, the same two files the working site it came from loads. Start there (next section). The older `reference/example-site/` is the hand-synced copy from before the module; it is kept until the examples cover everything it shows (player cards, playlists, hosted tracks, sign-in), then retired.

Check first: if an Apple Music embed (`embed.music.apple.com`) is enough, use Apple's player.

What each element looks like and why: [DESIGN.md](../../DESIGN.md). Every feature with its file: [FEATURES.md](../../FEATURES.md).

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

- `player/aptik-player.js`: the player. `AptikPlayer.mount(options)` builds it once the track lists are in the page. Every option and its default is in the file's header: `data` (`albums`, `mixes`, `soundtracks`, `playlists`), `idOf`, `previews` (a URL or the object), `owner`, `global` (default `SITE_API`), `musicKit`, `appName`, `release`, `storagePrefix` (default `player-`), `wordmark`, `entries`, `linkTo`, `popoutUrl`. Make shared changes in this module and distribute it unchanged to each site.
- `player/aptik-player.css`: its styles, with the CSS variables listed in its header.
- `player/aptik-lists.js`: draws albums from plain data as the markup the player reads (`.credit-entry` with a cover, title, artist, year and an empty `.ce-previews` list), and turns the same data into the previews object, so a site needs no `previews.json`. The album shape is in its header. Use it, or draw the markup in "How to add it to a site" yourself.
- `examples/one-album/`: the smallest page: one album from plain data. `examples/second-site/`: a made-up label with three pages and its own design; play an album on one page and it keeps playing on the others. Both run with no network (generated tones, drawn covers). Serve `tools/web-player/` and open them.
- The pop-out: the bar's expand arrows open `popoutUrl` (the same page with `?popout`) in its own window. The page marks `<html class="is-popout">` in its head before anything draws (see the examples' first script).
- Checks: `node tools/web-player/tests/run.mjs` (Node 22+, Google Chrome).

## What it does

- Draws each album, mix or playlist as a track list: number, play button, title, length. One track plays at a time; a list carries on to its next track. Always in order (no shuffle). Repeat: off, list, one. Previous and next go grey at the ends. The whole row plays and pauses.
- Desktop (834 px and wider, with a mouse): a flat bar at the bottom centre that resizes from its edges (340 to 1100 px; it starts at 810 px with every control), seek, an upright volume capsule (a click on the speaker mutes), sign-in, close. Its cover, words and expand arrows open the pop-up big player (`player.html`).
- Phones, tablets and any window narrower than 834 px (`(hover: none) and (pointer: coarse), (max-width: 833px)`): a grey pill; a tap slides up the pop-out player, a dark sheet that is one page: the cover, title and artist with a ⋯ menu, a scrubber with the audio format (AAC 256, never Lossless), controls, Connect to Apple Music, then the track list, the release lines (date, songs and minutes, ℗), the gallery and in-site links, and album rows (More by, Also in Discography, Soundtracks & Scores, or DJ Mixes (A&R) while a mix plays). Share and the ⋯ float at the top right; scrolled, the mini player fades up inside it. Swipe the cover between tracks, pull down or swipe right to close, swipe the pill left to stop.
- Film posters: an entry's `playerBackdrop` fills the top of the pop-out with parallax; `playerArt` is a cover for the players only.
- A Share card (Copy link, Open Apple share pane) with the entry's own link on the site.
- Player cards: a small card (cover, title, artist, list button, play) for a DJ mix, the home page, or any album drawn as a card entry. The card plays and pauses; its cover plays and opens the player.
- Lock screen and Control Center through `navigator.mediaSession`, with a 512 px cover and previous and next track buttons.
- The level bars by the playing track follow the music (five bands read from a silent decoded copy, never the audio you hear).
- After five idle minutes paused, the mini player resets. On phones a reload keeps the pill, paused.
- Tracks hosted on the site stream as 20-second pieces through Media Source.
- `#page/entry/tN` links land on one track, highlighted and cued, paused.
- Sign in with Apple Music (MusicKit on the Web) for full tracks, once your person has a MusicKit token. Log In and Log Out sit at the foot of the ⋯ menu.

## Older reference files

| File | Role |
|---|---|
| `reference/example-site/js/player.js` | The whole player: lists, bar, pop-out (sheet), pill, cards, share and ⋯ menus, album rows, level bars, big-player remote, streaming, sign-in. A site helper (the music-note mark) comes first; the site glue (one-track links, touch hooks) is quoted at the end. The header comment lists everything it needs. |
| `reference/example-site/css/player.css` | Its styles. Phone player under `(hover: none) and (pointer: coarse), (max-width: 833px)`; desktop bar under `(min-width: 834px) and (hover: hover)`; the sheet under `(hover: none) and (pointer: coarse), (hover: hover) and (pointer: fine)`, with desktop's column under `(hover: hover) and (pointer: fine) and (min-width: 834px)`. Player-card, Connect and gallery-link styles and the mark at the end. |
| `reference/example-site/player.html` | The pop-up big player. Opened from the bar it is a remote for the site's player; opened alone it plays by itself (an album, a playlist, or a song hosted on the site with `?audio=`). |
| `reference/example-site/js/musickit-config.js` | `window.MUSICKIT_CONFIG = null` until a token exists. While null, sign-in stays greyed and previews play. |
| `reference/example-site/scripts/fetch-previews.mjs` | Builds `data/previews.json` from Apple's public catalog lookup (no key) and the public pages of continuous DJ mixes, with each album's release date and copyright line. Builds a release that isn't on Apple Music from songs on other Apple albums (`appleTracks`). `ONLY=<pattern>` refreshes only matching entries. Saves each cover at 3000 px and a 512 px copy (macOS `sips`). |
| `reference/example-site/scripts/make-musickit-token.mjs` | Makes the MusicKit developer token from your person's own key, on their computer. `--origin` for each public address; `--dev` for a one-day local token (git-ignored). |
| `reference/example-site/data/previews-example.json` | The shape of `previews.json`, with placeholder albums, tracks, ids and preview links (not real Apple ids or recordings), including an `appleTracks` release. |

## How to add it to a site

These steps describe the legacy reference. For a new site, start with the module above.

1. Copy `js/player.js`, `css/player.css`, `js/musickit-config.js` and `player.html` into the site. Load `musickit-config.js` before `player.js`, and `player.js` after the markup below exists.
2. Provide the globals `player.js` reads:
   - `window.SITE_API`: an object the player hangs its API on (the site's shared script makes it).
   - `window.SITE.works` with `discography`, `djMixes` and `soundtracks` arrays, and `window.SITE.playlists`.
   - Optional `window.SITE.owner`: your person's artist name. An entry whose `alias` contains it counts as theirs in More by.
   - `autoAnchor(item, prefix, title)`: returns an entry's id, such as `works-example-album`.
   - `.topbar .wordmark`: text the idle bar shows.
3. Entry fields the players read, all optional:
   - `artist`, `alias`: the name in the players and album rows.
   - `playerArt`: a cover for the players only (never shown on the page).
   - `coverMotion`: an optional looping muted `.mp4` rendered as `<video class="art-motion">` in `.ce-cover`, `.play-card .hm-art`, `.mp-art`, and `.ps-art` that plays while the entry is playing (paused otherwise, and always paused under `prefers-reduced-motion: reduce`).
   - `playerBackdrop`: a poster that isn't square; it fills the top of the pop-out, fades into the dark and moves with the scroll.
   - `playerLinks: [{ label, page, section }]`: links to pages on the site under the release lines (liner notes, say). They close the player and go to `#page/section`.
   - `released` (`YYYY-MM-DD`) and `copyright`: the release lines for an entry not in Apple's catalog. Apple's own come from `previews.json`.
   - `story` on a DJ mix: it gets a Liner Notes link to its own entry.
   - `href`, `altHref`, `extraLinks`, `links`: the services listed in the ⋯ menu (Apple Music, Spotify, Bandcamp, [untitled]).
   - `appleTracks: { key, ids, released }`: a release not on Apple Music, built from the same songs on other Apple albums. Its list uses `data-album="KEY"`.
4. Draw the markup it looks for:
   - Album list: `<ol class="ce-previews" data-album="APPLE_ALBUM_ID" hidden></ol>` inside `.credit-entry[id]`, cover in `.ce-cover img`, title in `.ce-title`, year in `.ce-year`, artist in `.ce-meta strong`. The player fills the rows (`.tp-list`, `li` with a `.tp` button). Album rows in the pop-out come from the `.credit-entry` elements inside `[data-page="works"]`.
   - `player.js` options: `data` accepts `{ albums, scores, mixes, soundtracks, playlists }`. When `scores` is non-empty, the pop-out `Also in` area splits into **Scores & Sound Design** and **Soundtracks** (omitting `scores` keeps the single **Soundtracks & Scores** row).
   - Hosted track: `<ol class="ce-tracks ce-previews" data-audio="path/index.m3u8" data-name="Song" data-quality="AAC 112" hidden></ol>`. `data-quality` is the measured format shown under the scrubber.
   - Hosted video card: place `<div class="ce-tl ce-tl-quiet ce-video-drawer" hidden>` right after `.play-card.mix-card`, wrapping `.ce-video-slot` (poster `<img>`, `.ce-video-hit`, optional `.ce-video-open`, `.ce-video-bar`) inside `<div class="ce-video-tray">` so the open drawer fuses into the card above as one light grey shell below an inset hairline, followed by `<ol class="ce-tracks ce-previews" data-video="path/clip.mp4" data-name="Title" data-poster="path/poster.jpg" data-aspect="16/9" data-quality="H.264 · AAC" data-collapsed="1" data-whole="1" hidden></ol>`, and optional `.ce-release-tl`. Both `.hm-list` and Play open `.ce-video-drawer` downward while keeping `<ol>` hidden; opening the pop-up moves the live `<video>` into `.ps-art`, and opening `?popout` hands off time and play state via `?video=...&entry=...&t=...&play=1`. When an entry provides `.ce-video-open`, `.p-sheet.is-video .ps-art` also shows a matching top-right `.ps-vopen` button that triggers `.ce-video-open` directly so the site's Aptik full-screen video viewer opens rather than native OS fullscreen; both `.ce-video-open` and `.ps-vopen` stay softly translucent on touch devices and fade in on hover (or keyboard focus) on desktop. Tapping or clicking the video toggles play/pause in both `.ce-video-slot` and `.p-sheet.is-video .ps-art`, and on desktop rollover (`hover: hover` and `pointer: fine`) a centered `.ap-vplay` Play/Pause indicator fades in (hidden when hovering the expand button and hidden on touch devices).
   - Playlist: `.playlist-card` with `.pl-tracks-toggle`, cover `.pl-thumb` or `.pl-thumb-wide`, Aptik link `.pl-web`.
   - Aptik Music Player link (loads the list paused on track one): `<a class="ce-aptik" data-album="ID">`.
   - Player card: `<button class="play-card mix-card" data-play-now="ENTRY_ID" data-album="ID" hidden>` holding `.hm-art > img`, `.hm-text > .hm-title + .hm-artist`, an optional list button `<span class="hm-list" role="button" tabindex="0" aria-expanded="false" hidden>`, and `.hm-pp` with `.i-play` and `.i-pause` SVGs. Right after it: `<div class="ce-tl ce-tl-quiet" hidden><button type="button" class="ce-connect">…Connect to Apple Music</button><ol class="ce-tracks ce-previews" data-album="ID" data-collapsed="1" hidden></ol></div>`. Add `data-open="1"` to that `ol` (and `aria-expanded="true"` on the list button) to load with the tracks showing. To use the optional connected light grey tray instead of the open hairline track list, add `ce-tray-drawer` to `.ce-tl.ce-tl-quiet` and wrap `.ce-connect` and `<ol>` inside `<div class="ce-audio-tray">`, leaving `.ce-release-tl` and outside links below the tray. To keep release and copyright lines inside either `.ce-audio-tray` or `.ce-video-tray`, place `<div class="ce-release ce-release-tray" data-rb="ENTRY_ID" data-rb-part="lines"></div>` at the foot of the tray and add `data-rb-part="links"` on `.ce-release-tl` below. The player unhides the card once `previews.json` has tracks for it. The Connect button shows while `html.am-can` is set (signed out, sign-in possible) and the tracks are open.
   - Card entry (an album drawn as a card): the same card and hidden list, an optional gallery link (`<p class="ce-gallery-link"><a class="pic-link" href="..." data-gallery-start="...">...</a></p>`), the entry's cover as `<a class="ce-cover" data-play-now="ENTRY_ID">` so the cover plays and pauses, and its title as `<a data-play-open="ENTRY_ID">`, which plays it and opens the player.
   - Anywhere: `[data-play-now="ENTRY_ID"]` plays or pauses that entry's first track; `[data-play-also="ENTRY_ID"]` starts it and still follows its link; `[data-play-open="ENTRY_ID"]` plays it and opens the player.
5. CSS variables the styles use: `--font-sans`, `--font-mono`, `--fg`, `--fg-heading`, `--fg-muted`, `--fg-faint`, `--surface`, `--ease`, `--bg`, `--ink`, `--ink-2`, `--ink-3`, `--border` (and `--font-serif` in `player.html`). Optional `--ts` on `:root` scales every font size (`calc(Npx * var(--ts, 1))`).
6. Covers: `images/covers/ID.jpg` and a 512 px copy at `images/covers/512/ID.jpg` (`sips -Z 512 ID.jpg --out 512/ID.jpg`). The player does not check that the copy exists.
7. Wire the site:
   - Router: for `#page/entry/tN` call `window.SITE_API.openTrack(entry, N)` (the glue at the end of `player.js`). Optional `window.SITE_API.openShared(el)` opens the entry first.
   - Touch gestures (if the site swipes a side menu or pulls between pages): skip touches inside `.p-sheet`, `.mini-player`, `.mp-x` or while `html.is-sheet-open`; on touchstart return if `window.SITE_API.nearPlayer(x, y)`; on touchmove stop if `window.SITE_API.playerBusy()`. The site's lines are quoted in the glue.
   - Photo viewer (optional): Open Gallery clicks the entry's gallery link and expects the site's viewer to set `html.is-pic-open` while it is open. When it closes, the pop-out comes back.
8. What it hands back on `window.SITE_API`: `openPlayer()` (slides up the pop-out sheet), `openTrack`, `cueTrack(li)`, `miniPlay(spec, i, t, how)`, `addPlayButtons`, `addArtPlay`, `trackLen`, `player` (the remote `player.html` drives; `state()` returns `{ key, index, time, duration, playing, full }`), `nearPlayer(x, y)`, `playerBusy()`, `signInNow()`, `signOut()`, `signedIn()`, `amNote(text)` (a short note by the player), `closeShare()`, and for testing `levelBars`.
9. State: `localStorage` keys `player-bar-width-2`, `player-repeat`, `player-volume`, `player-now` (the phone pill's track and moment, for a reload; dropped after five minutes), and it removes the old `player-shuffle`. Classes it sets on `<html>`: `is-sheet-open`, `is-bar-resizing`, `am-can`. While the pop-out is up it adds `<meta name="theme-color" content="#1c1c1e">` and removes it on close. Its CSS hides the bar while the site sets `is-pic-open` or `is-menu-open`. The mini player carries `data-hts-avoid`, so a highlight-to-share pill (a separate script) keeps clear of it.

`player.html` loads the site's `css/tokens.css`, `js/content.js`, `js/highlight-to-share.js`, `data/tracklists.json` and `data/previews.json`, and MusicKit from Apple's CDN once there is a token. Point those at your site's files. `?audio=` takes only a relative path on the site (no scheme, no leading slash, no `..`).

## Required content and data

- `data/previews.json` from `fetch-previews.mjs`: `albums[ID] = { title, art, released, copyright, tracks: [{ n, id, name, artist, art, ms, preview }] }`, and `songs` for playlist tracks. Optional per-track `art` sets `data-art` on the track `<li>`, switching artwork in `.play-card`, the mini player, the full player/pop-out, and lock-screen metadata while static album shelf cards keep the release cover. See `previews-example.json`. Adapt the script to read your site's list of albums, mixes and playlists with their Apple Music links. `ONLY='title pattern' node scripts/fetch-previews.mjs` refreshes just those entries.
- A hosted track: an HLS-style playlist of 20-second pieces. MP3 without re-encoding: `ffmpeg -i in.mp3 -map 0:a -c copy -f segment -segment_time 20 -segment_list index.m3u8 -segment_list_type m3u8 s%03d.mp3`. AAC in fMP4: `ffmpeg -i in.wav -c:a aac -b:a 256k -f hls -hls_time 20 -hls_segment_type fmp4 -hls_playlist_type vod index.m3u8`. Every piece on a static host is public; say so to your person.
- Full tracks (optional): your person makes a MusicKit key in their Apple Developer account and runs `make-musickit-token.mjs --team TEAMID --key KEYID --p8 AuthKey.p8 --origin https://their.site` themselves. It refuses localhost in a published token. The `.p8` never enters the repo (`*.p8` is git-ignored).

## How to test it

From the `apple/` directory, run `node tools/web-player/tests/run.mjs` with Node 22+ and Chrome. The two examples use generated audio tones and drawn covers. The checks exercise local playback, navigation and touch gestures. Swiping up scrolls into the track list. A downward swipe scrolls back, and a fresh pull at the top closes the sheet without pausing playback. They do not test Apple Music authorization or full-track streaming.

### Additional reference-site checks

Serve the folder (`python3 -m http.server 8492`) and drive headless Chrome over the DevTools protocol with `--headless=new --mute-audio --autoplay-policy=no-user-gesture-required`. Close it with `Browser.close`. On macOS, Chrome leaves copies in `$(getconf DARWIN_USER_TEMP_DIR)/../X/com.google.Chrome.code_sign_clone`; list that folder before the run and, once Chrome has exited, remove only the new entries.

A minimal harness: one page with a `[data-page="works"]` holding `.credit-entry` elements: an album with a `.ce-aptik[data-album]`, its `.ce-previews[data-album]`, `.ce-year`, `.ce-meta strong` and a gallery link; an `appleTracks` EP whose `alias` contains `SITE.owner`; a film with `playerBackdrop` and a one-song list (`data-only`); and a DJ mix card with a `story`, inside `#works-djmixes`. A `previews.json` with local audio files as previews, `window.SITE_API = {}`, a stub `window.SITE` and an `autoAnchor` function. Then check, reading the DOM:

Desktop (1440 x 900, not mobile):
- `.ce-aptik` turns the bar on (`.mini-player.is-on`); previous has `.is-end` on track one and is not `disabled` (a hold still scrubs).
- A click on `.mini-player .mp-art` opens `player.html?album=ID&i=N` as a pop-up and adds `.is-big` to the bar.
- `.mp-vol` click: `aria-pressed="true"`, label Unmute, range at 0, saved `player-volume` unchanged; a second click restores the level.
- A hosted track hides `.mp-apple` (`.mini-player.is-hosted`).
- `player.html?album=ID` alone shows the rows with previous greyed; `player.html?audio=audio/x.wav&name=Song` plays one hosted song; an `https://` value for `audio` is refused.
- No console errors or unhandled rejections.

Phone (390 x 844, mobile, touch, `hover: none`, `pointer: coarse`):
- `SITE_API.openPlayer()` opens `.p-sheet.is-open`, sets `html.is-sheet-open` and `meta[name=theme-color]` `#1c1c1e`.
- `.ps-about` reads the date, "N songs, M minutes", the ℗ line and "<Album> Gallery"; `.ps-q` reads `AAC 256`.
- `.ps-amore` heads "More by <owner>" and holds the EP; the film sits only in `.ps-asnd`; `.ps-amix` is hidden while an album plays.
- `.ps-share` opens `.ps-smenu.is-open` with Copy link and Open Apple share pane; Esc closes it.
- Scrolling `.ps-in` sets `.is-scrolled` and `.is-more-up` on the sheet and `.is-over` on the mini player.
- An album card cues that album paused; the EP shows its own date, no ℗, and its `playerLinks`.
- The film sets `.has-backdrop`, uses `playerArt` as the cover, shows a one-row list, and a tap on its playing row pauses.
- A DJ mix shows a Liner Notes link and no album rows when there is no other mix.
- No console errors.

Run `node --check` on every `.js` and `.mjs` file (and on `player.html`'s inline scripts). By hand on a real iPhone: the swipe gestures, the lock screen and Dynamic Island cover, the dark Safari bars, the share pane, the level bars, and Connect Apple Music once a token exists.

## Known limits

- The older reference reads the site's globals, class names and section labels (Discography, Soundtracks & Scores, DJ Mixes (A&R)), and its `localStorage` keys are prefixed `player-`.
- A web page cannot set volume on iOS; the phone players have no volume control.
- Sign-in is built but untested until a MusicKit key exists.
- Hosted pieces on a static host can be downloaded by a determined listener; only short-lived signed links prevent that.
- `fetch-previews.mjs` makes the 512 px covers only on macOS (`sips`).
- Continuous DJ mixes depend on the markup of Apple Music's public pages.
- The level bars need previews that allow cross-origin reads (Apple's do). Apple Music full songs are protected, so they keep the drawn animation.
- Desktop reaches the pop-out sheet only through `SITE_API.openPlayer()`; the bar opens the pop-up window. The desktop sheet has no ⋯ menu yet.
- The `.mix-card-dj` class that `addArtPlay` skips is not set by the site yet; DJ mixes are skipped by their `#works-djmixes` section instead.

## How to improve

- Package it: one `install({ root, data, hooks })` call, a single namespace, prefixed class names, configurable `localStorage` keys and section labels.
- Split `player.js` into list, bar, sheet, cards, menus, album rows, level bars and streaming modules.
- Extend the example checks to cover the remaining reference-site interactions.
- Make the 512 px covers with a cross-platform resizer, and fall back when a copy is missing.
- Test Sign in with Apple Music end to end once a key exists.
- A keyboard and screen-reader pass on the sheet, the menus and the album rows.

## Related

How the small player, the full player and the cards hand off is written up as an interaction in WIP Computer Dev Kit (`infinite-ui/player-handoff`).
