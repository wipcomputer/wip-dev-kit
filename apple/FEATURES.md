<!-- MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Apple Kit. -->
# WIP Computer Apple Kit: features

For people and agents. Every web feature the kit gives you today, one line each, with the file it lives in. How to add it to a site: [tools/web-player/SKILL.md](tools/web-player/SKILL.md). What each element looks like and why: [DESIGN.md](DESIGN.md).

The tables use short names for files under `tools/web-player/`. `player.js` and `player.css` mean `player/aptik-player.js` and `player/aptik-player.css`. The examples open the same page with `?popout` for the player window. Optional catalog and token tools live in `integrations/scripts/`.

"Phone" means the phone player: a touch screen with no hover, or any window narrower than 834 px (`(hover: none) and (pointer: coarse), (max-width: 833px)`). "Desktop" means everything else.

The three players: the embedded player (the track lists in a page), the mini player (the desktop bar or the phone pill), and the pop-out player (the full sheet on a phone, the pop-up window on desktop).

## The module (start here)

These sit under `tools/web-player/`. Every feature below now runs from `player/aptik-player.js` and `player/aptik-player.css`, the same two files the working site loads.

| Feature | Where |
|---|---|
| One player, loaded with a plain script tag and started with `AptikPlayer.mount(options)`; nothing runs until then, and a second mount does nothing. | `player/aptik-player.js` |
| Everything it needs from a site is an option with a default: data, entry ids, previews (a URL or the object), owner, API name, MusicKit, release lines, storage prefix, wordmark, where entries live, links to an entry, the pop-out's address. | `player/aptik-player.js` (header) |
| Albums from plain data (title, artist, year, cover, release lines, links, tracks with an audio link and a length): drawn as the markup the player reads, and turned into its previews, so no `previews.json` is needed. | `player/aptik-lists.js` |
| One-album example and a second, made-up three-page site; play on one page, keep listening on the others. No network needed. | `examples/one-album/`, `examples/second-site/` |
| Headless checks for both examples: plays, next, pill to full player and back keeping its place, playing across pages, Share link, More by, no page errors. | `tests/run.mjs` |

## Embedded player (track lists in the page)

| Feature | Where |
|---|---|
| An album's track list drawn from data: number, play button, title, length. | `player.js` (`.ce-previews[data-album]`), `player.css` |
| A DJ mix's rows also name each track's artist. | `player.js`, `fetch-previews.mjs` |
| Playlist rows get a play button between the number and the title, with the artist under the title. | `player.js` (`addPlayButtons`, `li[data-song]`) |
| A row without a preview keeps its place with a blank gap and does not play. | `player.js` (`.tp-gap`) |
| One list can show a single track by name (`data-only`). | `player.js` |
| The whole row plays and pauses: the number, the button, the name, the length and the space between. A link in a row keeps its own click. | `player.js`, `player.css` |
| The playing row shows a pause icon; button labels switch between "Play a preview of …" and "Pause". | `player.js` (`label`), `player.css` |
| One track plays at a time, and a list carries on to its next track. | `player.js` |
| Every row shows its length; a hosted track's length is its pieces added up. | `player.js` (`trackLen`) |
| A list with no tracks in the data stays hidden, and so does its player link. | `player.js` |
| A player link (`.ce-aptik`, `.pl-web`) loads its list in the mini player, paused on track one. | `player.js` |
| A title that links to Apple Music opens the kit's player instead, when the entry has a player link. | `player.js` |
| A white play button on a cover (desktop, on hover) plays that list from track one, and pauses it. | `player.js` (`addArtPlay`), `player.css` (`.art-play`) |
| `data-play-now` on any element plays or pauses an entry's first track. | `player.js` |
| `data-play-also` starts an entry and still follows its link. | `player.js` |
| `data-play-entry` loads an entry in the mini player, paused. | `player.js` |
| `data-play-open` (a card entry's title) plays an entry and opens the pop-out player. | `player.js` |
| A link to one track (`#page/entry/tN`) lands on that row, highlighted and loaded, paused. | `player.js` (`openTrack`, site glue), `player.css` (`.is-target`) |
| Changing page in a one-page site keeps the music going. | `player.js` |
| Very long words in track names wrap on narrow screens instead of widening the page. | `player.css` |
| A list under a player card is spaced like Apple Music's album list: tall rows, no rules between them, a hairline above and below. | `player.css` |
| Signed out, with sign-in possible, the list under a card opens with Connect to Apple Music, centred in the column. | `player.js` (`.ce-connect`, `html.am-can`), `player.css` |
| A track starts loading the moment a finger lands on it, and the next track is fetched while one plays. | `player.js` (`warm`) |

## Player cards

| Feature | Where |
| --- | --- |
| A small card (cover, title, artist, play) for a mix, the home page, or an album drawn as a card. | `player.js`, `player.css`, `player/aptik-lists.js` (`AptikLists.card`) |
| Configurable embedded card constraints via `AptikLists.card(album, options)`: connected tray vs. open hairline (`tray`), hamburger toggle (`menu`), centered tucked drawer puller (`puller`), initial drawer state (`open`), visible tracks cap (`tracks`), closed-state media cue (`cue`), Liner notes & Also on toggle (`notes`), muted video hover preview (`hoverPreview`), canonical share/self-exclusion (`shareWork`), and optional Connect row (`connect`). | `player/aptik-lists.js`, `player.js`, `player.css` |
| Closed-state playback cue: square `48x48` audio vs. `84x48` (`16:9`) video thumbnails and a `22x17` icon-only audio/video pill (`.ap-media-pill`) that dissolves over `1.2s` on play and returns after `cueReturnMs` paused (default `15s`; resuming cancels the timer). | `player.js` (`syncCardCue`), `player.css` (`.ap-media-pill`) |
| Seamless tucked drawer puller: `78x10px` tab tucked `4px` behind the `z-index: 2` card/tray (zero seam) with a `106x24px` hit target (`.ap-drawer-puller-hit`). Desktop reveals on `:hover` or `:has(:focus-visible)` only (never `:focus-within`); touch displays quietly. | `player.js` (`syncPullerFor`), `player.css` (`.ap-drawer-puller`) |
| Visible tracks cap (`data-track-cap`): measures exact N-row height in multi-track audio trays, keeps all tracks scrollable, hides native scrollbars, and shows a fading macOS-style overlay scroll thumb (`.ap-scroll-thumb`). | `player.js` (`syncTrackCaps`), `player.css` (`.ap-tracks-capped`, `.ap-scroll-thumb`) |
| Muted video hover preview (`data-hover-preview="1"`): fine-pointer desktop plays a silent looping preview on closed `16:9` thumbnails and open video posters; blocked by reduced motion, lightbox, sheet, or active playback. | `player.js` (`bindHoverPreviews`), `player.css` (`.ap-hover-video`) |
| Canonical `data-share-work` ID: mirrored cards (such as Home) share the canonical release URL, inherit release metadata and film backdrop, and exclude their canonical self from "More by / Also in" rows. | `player.js` (`shareTarget`, `paintAbout`, `entryArtist`) |
| Interactive documentation and live constraint playground for all options above plus Phone Handoff. | `https://kit.wip.computer/aptik/` (`../site/aptik/index.html`) |
| The card plays and pauses; its cover plays and opens the pop-out player (the sheet on a phone, the pop-up on desktop). | `player.js` |
| A list button opens and closes the tracks (or video drawer, for `data-video` cards) below the card without playing. It shows for two tracks or more, or for a single-track card that carries a release block, gallery link, or service links below it. | `player.js` (`toggleCardList`), `player.css` |
| Video cards (`data-video`) open a downward video drawer on both the list button and Play (no track row shown), and move the live `<video>` element seamlessly into the pop-up sheet or hand off playback to the pop-out window. | `player.js` (`placeVideo`, `attachVideo`, `openVideoDrawer`), `player.css` (`.ce-video-drawer`, `.p-sheet.is-video`) |
| `data-open="1"` loads a card with its tracks showing. | `player.js` |
| A mix card stays hidden until the data has tracks for it, then takes the album's cover. | `player.js` |
| A card entry's own cover plays and pauses like the card. | `player.js` |
| The track list under a card is as wide as the card. | `player.css` |

## Mini player: desktop bar

| Feature | Where |
|---|---|
| A flat bar at the bottom centre that shows once a track is loaded: cover, track, artist, list. | `player.js` (`.mini-player`), `player.css` |
| Play and pause, previous, next, repeat, sign-in, pop-out, volume and close. | `player.js`, `player.css` |
| Resize from either edge, 340 to 1100 px. It starts at 810 px with every control showing. | `player.js` (`.mp-rz`), `player.css` |
| Controls come in as it widens: previous, repeat, the seek line, volume, sign-in, close. | `player.js` (`TIERS`), `player.css` (`w-*` classes) |
| The width is remembered. The bar's own close forgets it, so next time it starts full size. | `player.js` (`player-bar-width-2`) |
| Drag the bar anywhere by its empty space or words. The spot lasts while the page is open. | `player.js` (`place`) |
| A drag or a resize never counts as a click. | `player.js` |
| Rest on the middle and the words give way to a seek line with elapsed and remaining time. Click or drag to seek. | `player.js` (`.mp-seek`), `player.css` |
| A line too long to fit scrolls slowly sideways, faded at the edges. | `player.js` (`marquee`), `player.css` |
| The idle bar shows the site's wordmark. | `player.js` (`.mp-mark`) |
| The cover, the words, or the small bar's middle open the pop-up big player. | `player.js` (`openFull`, `openBig`) |
| The expand arrows open the pop-up big player too. | `player.js` (`openBig`) |
| The bar hides while the site's picture viewer or menu is open. | `player.css` (`is-pic-open`, `is-menu-open`) |
| A thin line of progress along the bar. | `player.js` (`.mp-bar`), `player.css` |

## Mini player: phone pill

| Feature | Where |
|---|---|
| The phone player shows wherever the site shows its menu button: phones, tablets and any window narrower than 834 px. | `player.js` (`phone`), `player.css` |
| A floating light grey pill with a hairline border: cover, track and artist, play and pause, next. | `player.js`, `player.css` |
| A tap on the pill (not its buttons) slides up the pop-out player. | `player.js` |
| A title too long for the pill scrolls sideways after a rest. | `player.js` (`phMarquee`), `player.css` |
| The desktop extras step aside on phones. | `player.css` (`.mp-dk`) |
| A reload keeps the pill, paused on the same track and moment, never playing by itself. A real close or the end of the list forgets it. | `player.js` (`restoreNow`, `player-now`) |

## Pop-out player: desktop window

| Feature | Where |
|---|---|
| Desktop: a pop-up window (`the pop-out page?album=ID&i=N`, 440 by 760) for one album or playlist. | `player.js` (`openBig`), `the pop-out page` |
| Opened from the bar, it is a remote: the music keeps playing in the page, so switching never stops it. | `the pop-out page`, `player.js` (`AptikPlayback.player`) |
| Opened alone, it plays the previews by itself. | `the pop-out page` |
| It plays a song hosted on the site too (`?audio=`, a relative path on the site only). | `the pop-out page`, `player.js` (`specOf`) |
| It follows the page: play another album, mix or playlist and the open window reloads with it. | `player.js` (`syncBig`) |
| Drawn like the bar: cover, title, deck with progress and times, repeat, previous, play, next, volume, then the track rows. | `the pop-out page` |
| Small player hands the track back to the bar at the same moment and closes the window. | `the pop-out page`, `player.js` (`miniPlay`) |
| The bar steps aside while the window is open and comes back when it closes. | `player.js` (`backToSmall`), `player.css` (`.is-big`) |
| Repeat and volume work the bar's own controls, so both players agree. | `the pop-out page` |
| Previous and next go grey at the ends, as on the bar. | `the pop-out page` (`paintEnds`) |
| A hosted song shows no sign-in and no Apple Music words. | `the pop-out page` |

## Pop-out player: phone sheet

| Feature | Where |
|---|---|
| A dark sheet that slides up over the page from the pill. | `player.js` (`.p-sheet`), `player.css` |
| One page: the player, then its track list, the release lines, the links and the album rows. Scroll for the rest; no queue button. | `player.js` (`.ps-now`, `.ps-queue`), `player.css` |
| It holds a large cover, track and artist, a scrubber with times, previous, play and pause, next, and Connect to Apple Music. No list title at the top. | `player.js`, `player.css` |
| Paused, the cover steps back a little. | `player.css` |
| Pull down at the top or swipe right to close. Within the list a downward swipe scrolls back toward the top. | `player.js` (`endDrag`), `player.css` |
| A share pill floats at the top right; at rest only share shows. | `player.js` (`.ps-float`), `player.css` |
| As the page rises, the ⋯ by the title fades and, halfway up, joins share in the pill. | `player.js` (`paintOver`), `player.css` (`.is-more-up`) |
| At that same moment the mini player fades up at the bottom of the sheet, quickly, at full strength. | `player.js`, `player.css` (`.is-over`) |
| Inside the sheet, a tap on the mini player plays and pauses; its swipes still change track. | `player.js` |
| Inside the sheet, the mini player's swipe to the red × closes only the sheet. The music carries on in the mini player on the page. | `player.js` (`closePill`) |
| Scrolled, there is no solid band at the top: a soft shade under the status bar, and the floating buttons turn to dark glass. | `player.css` (`.is-scrolled`) |
| The tap that opens the sheet never lands on what is now under the finger. | `player.js` |
| The title and the artist each scroll sideways on their own, only when that line does not fit. | `player.js` (`phMarquee`), `player.css` |
| The audio format under the scrubber: AAC 256 for previews, AAC 256 or AAC 64 for full tracks, a hosted song's `data-quality`. Never Lossless. | `player.js` (`qualityOf`), `player.css` (`.ps-q`) |
| The track list: numbers in line with the album name, hairlines from the title to short of the edge, the playing row not highlighted. | `player.js` (`paintQueue`), `player.css` |
| The album name over the track list scrolls sideways when it is long. | `player.js` |
| A single shows its one-row track list. | `player.js` (`paintQueue`) |
| A tap on a row plays it; a tap on the playing row plays and pauses. | `player.js` |
| Five level bars by the playing track follow the music, bass to highs, read from a silent decoded copy (never the audio you hear). | `player.js` (`levelBars`), `player.css` (`.ps-eq`) |
| Release lines under the tracks: the date, songs and minutes (hours as Apple writes them), and the ℗ line, from Apple's catalog. | `player.js` (`paintAbout`), `fetch-previews.mjs` |
| An entry not in Apple's catalog can state its own date and ℗ line; otherwise the lines stay blank. | `player.js` |
| With no release lines, the same room stays before the album rows. | `player.css` |
| The gallery link, always named after the album ("Example Album Gallery"), opens the photo viewer. | `player.js` (`.ps-agal`) |
| Links to pages on the site under the release lines (`playerLinks`). They close the sheet and go to that section. | `player.js` (`.ps-alink`) |
| A DJ mix with notes gets a Liner Notes link to the top of its own entry. | `player.js` |
| A small offset between the release lines and the links; the links spaced like the lines. | `player.css` |
| Album rows: More by the artist, then a small Also in over Discography, Scores & Sound Design (when `scores` data is supplied), and Soundtracks (or Soundtracks & Scores when `scores` is omitted). | `player.js` (`.ps-albums`), `player.css` |
| While a DJ mix plays: only Also in DJ Mixes (A&R), the other mixes. | `player.js` |
| Every row in date order, newest first, whatever the release. | `player.js` |
| Films and scores sit only in Scores & Sound Design or Soundtracks, never in More by. | `player.js` |
| Each album card reads three lines: artist, album, year. A film that plays an album's songs takes that album's artist. | `player.js` (`.ps-acard`), `player.css` |
| A tap on an album card moves the page to that album and loads it, paused. | `player.js` |
| The gap between album rows sits only between two rows that both show. | `player.js` (`.is-after`) |
| Album rows scroll sideways and snap to each card. | `player.css` (`.ps-arow`) |
| Room at the end, so the mini player never covers the last links. | `player.css` |
| A film poster (`playerBackdrop`) fills the top at the poster's own shape, full width, fading into the dark. | `player.js` (`.ps-backdrop`), `player.css` |
| Parallax: the poster drifts up at half the scroll speed and dims as the list covers it; a pull down at the top stretches it. | `player.js` (`plx`) |
| Over a poster: a soft shade at the top, the share pill on dark glass, a brighter pull bar. | `player.css` (`.has-backdrop`) |
| `playerArt`: artwork for the players only, never shown on the page. | `player.js` (`artOf`) |
| The ⋯ menu: Open Gallery, Available on (the services the entry links to, one per row), and Log In or Log Out at the foot. | `player.js` (`paintMore`), `player.css` (`.ps-menu`) |
| Open Gallery closes the sheet, opens the photo viewer, and brings the sheet back when the viewer closes. | `player.js` (`backToSheet`) |
| The Share card: Copy link and Open Apple share pane, with the link to the release on the site, never Apple Music. | `player.js` (`shareMenu`) |
| No share pane (a desktop browser): the link is copied and a note says so. | `player.js` |
| Both menus grow out of their button with a small spring, and shrink back into it on close. | `player.css` (`.ps-menu`) |
| A tap outside or Esc closes a menu; opening one closes the other; scrolling closes the ⋯. | `player.js` |
| Safari's status bar and toolbar go dark while the sheet is up; with no theme colour otherwise, they follow the page. | `player.js` (`browserTint`), `player.css` |
| Short notes (Link copied, sign-in results) show in the middle of the cover. | `player.js` (`amNote`), `player.css` (`#am-note`) |
| Back from the lock screen with the music still playing, the sheet is up. | `player.js` |
| The page behind does not scroll while it is open; the sheet does. | `player.js` |
| It closes by itself when playback stops for good. | `player.js` (`nowPaint`) |
| Covers: `playerArt`, then Apple's artwork, else the entry's own cover, else a dark square with a music note. | `player.js` (`artOf`) |
| Desktop: the same sheet, in a phone-wide column (440 px), through `AptikPlayback.openPlayer()`; the bar hides until it closes. | `player.css`, `player.js` |

## Playback

| Feature | Where |
|---|---|
| 30-second previews from Apple's public catalog, for anyone, with no account. | `player.js`, `fetch-previews.mjs` |
| A preview reads "Title (preview)"; signed in, or a song hosted on the site, the title alone. | `player.js` (`shownTitle`) |
| Always in order, no shuffle. An old saved shuffle setting is cleared. | `player.js` |
| Repeat cycles off, the list, one. A one-track list offers only off and one. Remembered. | `player.js` (`player-repeat`), `the pop-out page` |
| Previous and next go grey by position on the bar, the pill and the sheet. Greyed, not disabled, so a hold still scrubs. | `player.js` (`paintModes`) |
| Hold previous or next to scrub back or forward, faster the longer it is held. A quick press still changes track. | `player.js` (`holdScrub`), `the pop-out page` |
| After five minutes paused with nobody using the site, the mini player resets. Sign-in stays; an open pop-out is left alone. | `player.js` (`idleCheck`) |
| Volume on the desktop bar: an upright capsule over the speaker, below the bar when it is near the top. | `player.js`, `player.css` (`.mp-volcard`) |
| A click on the speaker mutes; another brings the level back. The saved level stays as it was. | `player.js`, `the pop-out page` |
| The mouse wheel changes the volume. The level is remembered. | `player.js` (`player-volume`), `the pop-out page` |
| No volume control on phones (a web page cannot set it on iOS). | `player.css`, `the pop-out page` |
| Tracks hosted on the site stream in 20-second pieces through Media Source, about a minute ahead. | `player.js` (`attach`) |
| Safari plays an AAC piece list natively; where nothing streams, the pieces play back to back. | `player.js` |
| MP3 pieces kept exactly as the original, or AAC in fMP4. | `player.js`, `tools/web-player/SKILL.md` |
| Remote playback (casting) is turned off on the audio element. | `player.js` |

## Apple Music sign-in (MusicKit)

| Feature | Where |
|---|---|
| Sign in with Apple Music on the bar and the pop-out window: full tracks, in order. | `player.js` (`signIn`), `the pop-out page` |
| Phone: Connect to Apple Music under the controls in the sheet, one line, its icon level with the words. | `player.js` (`.ps-connect`) |
| One sign-in for both players. The pop-out window signs in, then the page picks it up. | `player.js`, `the pop-out page` |
| An earlier sign-in connects by itself on the next visit, without asking. It waits, paused, for a tap. | `player.js` (`signIn('silent')`) |
| MusicKit loads ahead of time, so the click goes straight to Apple's window and is not blocked. | `player.js` (`loadMK`), `the pop-out page` |
| Signed in, the person turns solid blue and its tooltip says so. | `player.js`, `player.css` (`.is-signed`) |
| Signed in, a row in the same list moves Apple's queue; a different list builds a new one. | `player.js` (`mkGo`) |
| Signed in, songs hosted on the site still play from the site. | `player.js` (`onApple`) |
| Sign out from the blue person on the bar or Log Out in the ⋯ menu. The same track carries on as a preview, paused. | `player.js` (`signOut`, `amSignedNote`) |
| Apple's own error box is off; a short note of the kit's own says what happened. | `player.js` (`suppressErrorDialog`, `amNote`), `the pop-out page` |
| A sign-in says why when it fails, and confirms when it works. | `player.js` (`signInNow`) |
| No token yet: sign-in is greyed with a "coming soon" note, and previews still play. | `player.js`, `musickit-config.js` |
| A song hosted on the site hides every sign-in and Connect. | `player.js` (`is-hosted`), `player.css` |
| Repeat and volume carry over to MusicKit. | `player.js` (`mkModes`) |
| Makes the developer token on the person's own computer, from their key. 180 days. | `make-musickit-token.mjs` |
| A published token names only https addresses with a real domain. `--dev` makes a one-day local token. | `make-musickit-token.mjs` |
| A local token loads only on localhost or a `.local` address. | `the pop-out page`, `make-musickit-token.mjs` |

## Previews and track data

| Feature | Where |
|---|---|
| Builds `previews.json`: tracks, lengths and preview links from Apple's public catalog lookup. No key. | `fetch-previews.mjs` |
| Each album's release date and copyright line, as Apple lists them. | `fetch-previews.mjs` |
| A release not on Apple Music plays from the same songs on other Apple albums (`appleTracks`), under its own name and date. | `fetch-previews.mjs`, `player.js` |
| `ONLY=<pattern>` refreshes only the entries whose title matches, and keeps the rest. | `fetch-previews.mjs` |
| Continuous DJ mixes: tracks read from their public Apple Music page. | `fetch-previews.mjs` (`fromPage`) |
| Saves each cover once at 3000 px and a 512 px copy (macOS `sips`). | `fetch-previews.mjs` |
| Playlist songs looked up 150 at a time, and kept from the last run. | `fetch-previews.mjs` |
| A placeholder data file shows the shape. | `data/previews-example.json` |

## Lock screen and Control Center (Media Session)

| Feature | Where |
|---|---|
| Track, artist, list and cover on the lock screen and in Control Center. | `player.js` (`setMeta`) |
| Play, pause, previous, next and seek from there. | `player.js` (`msSet`) |
| Previous and next track buttons, never Apple's ±10 seconds; set again after MusicKit loads and plays. | `player.js` (`msWire`) |
| The position updates as it plays. | `player.js` (`msPos`) |
| The cover is offered as a 512 px copy with its size and type, then the large one. | `player.js` (`artSet`) |
| Metadata is set again once playback starts, since Safari can drop it. | `player.js` |

## Gestures

| Feature | Where |
|---|---|
| Swipe the pill left from play or next, as in iOS Mail: a red round × shows. Swipe far or tap it to stop and close. | `player.js`, `player.css` (`.mp-x`) |
| A short swipe springs back or stays open on the ×. A tap elsewhere, a scroll or a swipe back puts it away. | `player.js` |
| Swipe the pill's cover and words sideways to change track. They follow the finger, clipped short of play. | `player.js` (`tSlide`), `player.css` |
| Swipe the sheet down to close (past a third of the screen, or a flick), from the top of the page. | `player.js` (`endDrag`) |
| Swipe right, away from the cover, to close the sheet. | `player.js` (`endDrag`) |
| Swipe the cover sideways for the next or previous track. Toward a greyed end it springs back. | `player.js` (`slideStep`) |
| Swipe the title and artist like the cover. | `player.js` |
| Drag the scrubber to seek; the times follow the finger. | `player.js` |
| Hooks for the site's own gestures: `nearPlayer(x, y)` and `playerBusy()`. | `player.js` |

## Motion

| Feature | Where |
|---|---|
| Pressing a control: a soft circle fades in behind, the icon shrinks and dims, then springs back past full size. | `player.css` (`.ps-ctl`, `.mp-btn`) |
| Previous and next give a push their way; play and pause pop as they switch. | `player.js` (`is-tap`), `player.css` |
| The cover swells or steps back with a bounce. | `player.css` |

## Keyboard

| Feature | Where |
|---|---|
| Esc closes an open menu first, then the sheet. | `player.js` |
| Space plays and pauses while the sheet is open (desktop), and in the pop-out window. | `player.js` (`sheetSpace`), `the pop-out page` |
| Left and Right arrows seek 5 seconds on every seek line. | `player.js`, `the pop-out page` |
| Enter or Space on a card's list button opens and closes its tracks. | `player.js` |
| The volume slider takes the arrow keys. | `player.js`, `the pop-out page` |

## Accessibility

| Feature | Where |
|---|---|
| The bar is a labelled region ("Now playing"). | `player.js` |
| The sheet is a modal dialog, inert and hidden from screen readers while closed. | `player.js` |
| Focus moves into the sheet and goes back where it was on close (desktop). | `player.js` |
| Seek lines are sliders with their current and total values. | `player.js`, `the pop-out page` |
| Every button has a label that follows its state (Play or Pause, Mute or Unmute, Repeat: off, all, one). | `player.js`, `the pop-out page` |
| Greyed ends carry `aria-disabled`. | `player.js`, `the pop-out page` |
| The ⋯ and Share menus are `role="menu"` with menu items, and their buttons carry `aria-expanded`. | `player.js` |
| The track list marks the playing track with `aria-current`. | `player.js` |
| Visible focus rings on keyboard focus only. | `player.css`, `the pop-out page` |
| Every icon is drawn in the kit, share and the music-note mark included, with no Apple logos, symbols or fonts. | `player.js`, `the pop-out page` |

## Reduced motion

| Feature | Where |
|---|---|
| Long titles stop scrolling and end with an ellipsis. | `player.js`, `player.css` |
| The sheet opens and closes without the slide. | `player.css` |
| The level bars stay still. | `player.js`, `player.css` |
| Button motion is off. | `player.css` |
| Menus open without growing. | `player.css` |

## Phone Handoff (`Send to Aptik Music`)

Paired with [web/phone-handoff/SKILL.md](../web/phone-handoff/SKILL.md). Interactive mock walkthrough at [kit.wip.computer/aptik/#phone-handoff](https://kit.wip.computer/aptik/#phone-handoff).

| Feature | Where |
| --- | --- |
| Optional `Send to Aptik Music` row inside the `...` menu on phones and desktop pop-out (configured via `opts.handoff` or `AptikPlayback.setHandoff(cfg)`). Automatically hidden on video entries. | `player.js` (`paintSignRow`, `setHandoff`, `.ps-mphone`) |
| `AptikPlayback.player.captureAndPause(entryId)` captures absolute millisecond position (delegating to `?popout` when open), pauses local playback only when active, and returns a track-fenced `resume()`. | `player.js` (`captureAndPause`) |
| Non-extractable WebCrypto ECDSA P-256 browser keypair in per-origin IndexedDB, MIT SVG QR fingerprint scan, mutual 6-digit confirmation code (`pair.confirm`), signed `wip.handoff.*.v1` requests with trusted `mediaId` + `positionMs`, short polling, and Face ID decision verification. | `../web/phone-handoff/phone-handoff.js`, `../web/phone-handoff/qr-svg.js`, `../web/phone-handoff/phone-handoff.css` |
| Declined, expired, tampered, or revoked requests preserve **Resume here** without losing playback position. | `../web/phone-handoff/phone-handoff.js` |

## Other

| Feature | Where |
|---|---|
| Optional `--ts` on `:root` scales every font size. | `player.css` |
| Classes on `<html>` for the site: `is-sheet-open`, `is-bar-resizing`, `am-can`. | `player.js` |
| An API on `window.AptikPlayback`: `openPlayer`, `openPopout`, `cueTrack`, `miniPlay`, `signInNow`, `signOut`, `amNote`, `player.state()` and more. | `player.js` |
| The mini player carries `data-hts-avoid`, so a highlight-to-share pill keeps clear of it. | `player.js` |
| In the pop-out window, a selected track can link to that track on the site, if the site has a highlight-to-share script. | `the pop-out page` |

## On the site, not in the kit

- The highlight-to-share script itself (the pill that copies a link to a selection, now placed next to the iPhone's Copy bar). It is a separate script; the kit only marks its mini player with `data-hts-avoid`.
- The site's phone layout for card entries that moves an entry's outside links to the foot of its track list (`.ce-tl-links`). It is page layout, not the player.
- The site's own data, covers and film posters.
