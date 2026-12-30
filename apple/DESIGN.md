<!-- MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Apple Kit. -->
# WIP Computer Apple Kit: design

For people and agents. Every element of the web player (the Aptik Music Player), what it does and why. This file is about the player, not about where its code lives; the files are about to become one shared module. What each feature is and its file today: [FEATURES.md](FEATURES.md). How to add it to a site: [tools/web-player/SKILL.md](tools/web-player/SKILL.md).

WIP Computer designed the player for its own sites. Today it follows Apple Music closely, so most choices are "as Apple Music does". Where a choice is WIP Computer's own and not Apple's, this file says "WIP Computer's call". Each element ends with a "Borrowed from:" line. For now that is Apple Music or nothing; see [Direction](#direction).

## Contents

- [The three players](#the-three-players)
- [Principles](#principles)
- [Embedded player](#embedded-player)
- [Mini player: desktop bar](#mini-player-desktop-bar)
- [Mini player: phone pill](#mini-player-phone-pill)
- [Pop-out player: phone sheet](#pop-out-player-phone-sheet)
- [Pop-out player: desktop window](#pop-out-player-desktop-window)
- [Lock screen and Control Center](#lock-screen-and-control-center)
- [Across the players](#across-the-players)
- [Copyright lines and audio format](#copyright-lines-and-audio-format)
- [Icons, type and colour](#icons-type-and-colour)
- [Direction](#direction)

## The three players

- **Embedded player (inline):** the track lists inside a page, and the small player cards that stand for a list.
- **Mini player:** the bar at the bottom centre on desktop, or the pill floating at the bottom on a phone. It shows what is on and stays while you move around the site.
- **Pop-out player:** the full player. On a phone it is a sheet that slides up over the page. On desktop it is a pop-up window.

Which set you get: the phone player (pill and sheet) shows wherever the site shows its menu button, so on phones, tablets and any window narrower than 834 px. Wider screens with a mouse get the desktop bar and the pop-up window. WIP Computer's call: "the moment it has a hamburger", it gets the full-view player.

## Principles

- **Familiar first.** The player looks and acts as Apple Music does, so people already know how to use it.
- **Drawn here.** Every icon is drawn in the kit. No SF Symbols, no SF Pro, no Apple logos.
- **Flat.** Solid fills, hairline borders and soft shadows. Glass only where a control sits over a picture.
- **The music never stops between players.** Opening, closing and switching players moves one sound, never restarts it.
- **Nothing plays by itself.** Links, reloads and album cards load a track paused. Sound starts from a tap.
- **Previews for everyone.** Anyone can hear 30-second previews with no account. Signing in only adds full songs.
- **Say only what is true.** The format shown is what is playing. The copyright line is the one Apple lists. Nothing claims Lossless.

## Embedded player

Elements in the order they appear on a page.

### Track row

- **What:** one row per track: number, play button, title (with the artist on mixes and playlists), and length on the right.
- **Does:** a tap anywhere on the row plays it; a tap on the playing row pauses. A link inside a row keeps its own click. One track plays at a time and the list carries on to the next.
- **Why:** as Apple Music's album list, the whole row is the target. A row with no preview keeps its place with a blank gap, so numbers still match the album.
- **Borrowed from:** Apple Music.

### Track list spacing

- **What:** the list under a player card has tall rows, no rules between them, and a hairline above the first and below the last.
- **Why:** as Apple Music's album list. It reads as a record, not a table.
- **Borrowed from:** Apple Music.

### Connect to Apple Music (in the list)

- **What:** a row at the top of an open track list, with a person icon, centred in the column.
- **Does:** starts Apple's sign-in. It shows only while signed out and only once sign-in is set up.
- **Why:** a website cannot tell whether someone has Apple Music, so it asks in the place they are listening. WIP Computer's call to put it where the tracks are.
- **Borrowed from:** nothing; Apple Music on the web asks for sign-in in its own header.

### Player link

- **What:** the "Aptik Music Player" link on an album, mix or playlist.
- **Does:** loads that list in the mini player, paused on track one. A title that would link out to Apple Music does the same when the entry has a player link.
- **Why:** listening stays on the site. WIP Computer's call.
- **Borrowed from:** nothing.

### Play button on a cover

- **What:** a white round play button in the middle of an album or playlist cover, on desktop, on hover.
- **Does:** plays the list from track one, or pauses it. The rest of the cover still opens the picture.
- **Why:** as Apple Music's covers, a cover is a way to play.
- **Borrowed from:** Apple Music.

### Player card

- **What:** a small light grey card with a cover, title, artist, a list button (three lines) and play. Used for DJ mixes, the home page, and albums drawn as a card.
- **Does:** a tap on the card plays and pauses. A tap on its cover plays and opens the pop-out player. The list button opens and closes the tracks below without playing. The list below is as wide as the card. Audio cards can also opt into the same connected light grey card shell (`.ce-tray-drawer` wrapping `.ce-audio-tray`) as an alternative to the open hairline track list, highlighting the playing row as a white pill. Connected audio and video trays can keep release and copyright lines inside the card footer (`.ce-release-tray` with `data-rb-part="lines"`), leaving links below the card (`data-rb-part="links"`). For a video card (`data-video`), both the list button and Play open the video drawer downward as one connected light grey card shell holding the video frame below an inset hairline (no track row), and the live `<video>` moves seamlessly into the pop-up sheet or hands off to the pop-out window.
- **Configurable constraints (`AptikLists.card`):** hosts can independently toggle the hamburger button (`menu`), the centered tucked drawer puller (`puller`), initial drawer state (`open`), connected tray vs. open hairline (`tray`), visible tracks cap (`tracks`, measuring exact row height with hidden native scrollbars and a fading macOS-style overlay thumb), closed-state media cue (`cue`, `48x48` audio vs. `84x48` `16:9` video thumbnails plus a `22x17` icon-only pill that dissolves over `1.2s` on play and returns after `15s` paused), Liner notes & Also on (`notes`, default off), muted video hover preview (`hoverPreview`), and canonical share/self-exclusion (`shareWork`). The drawer puller sits `4px` behind the `z-index: 2` card/tray so no seam line appears, uses a localized `106x24px` hit zone, and reveals on desktop only via `:hover` or `:has(:focus-visible)` (never `:focus-within`) so mouse clicks never leave it stuck open. Interactive playground: `https://kit.wip.computer/aptik/`.
- **Why:** one compact player per entry, so a long mix does not fill the page with rows until asked. WIP Computer's call.
- **Borrowed from:** Apple Music's mini player, for the shape.

### Link to one track

- **What:** a link such as `#page/entry/t3`.
- **Does:** lands on that row, lit for a few seconds, loaded in the mini player, paused.
- **Why:** sharing a moment should not start sound on someone else's phone.
- **Borrowed from:** nothing.

## Mini player: desktop bar

Elements left to right on the full-width bar.

### The bar

- **What:** a flat near-white pill at the bottom centre, 70 px tall, with a hairline border and a very soft shadow.
- **Does:** shows once a track is loaded. It starts at full width (810 px). Drag an edge to resize it from 340 to 1100 px; controls come in as it widens. Drag its empty space or words to move it; the spot lasts while the page is open. The bar's close forgets its size.
- **Why:** as Apple Music on the web, narrowed down it becomes Apple's mini player and widened it becomes Apple's full bar. Resizing and moving are WIP Computer's call, so it never covers what you are reading.
- **Borrowed from:** Apple Music on the web.

### Play and pause, previous, next

- **What:** filled, rounded shapes drawn here.
- **Does:** previous and next go grey at the ends of the list (none before the first, none after the last). Hold either to scrub back or forward, faster the longer it is held; a quick press changes track. A greyed end can still be held. Each press gives the icon a push its way, or a pop for play and pause.
- **Why:** as Apple Music, including the hold to scrub and the motion.
- **Borrowed from:** Apple Music.

### Repeat

- **What:** the repeat arrows, with a dot when on and a 1 inside for repeat one.
- **Does:** cycles off, the list, one. A one-track list offers only off and one. There is no shuffle: lists always play in order.
- **Why:** repeat as Apple Music. No shuffle is WIP Computer's call: albums and mixes are made in an order.
- **Borrowed from:** Apple Music (repeat).

### Cover and words

- **What:** the cover, the title, and the artist and list on a second line.
- **Does:** a line too long to fit scrolls slowly sideways, faded at the edges. A click on the cover or words opens the pop-up window.
- **Why:** as Apple Music on the web.
- **Borrowed from:** Apple Music.

### Seek line

- **What:** a thin line of progress along the bar, and a seek line in the middle.
- **Does:** rest on the middle and the words give way to the seek line with elapsed and remaining time. Click or drag to seek.
- **Why:** as Apple Music on the web.
- **Borrowed from:** Apple Music.

### Volume

- **What:** a speaker, and an upright grey capsule above it (below the bar when the bar is near the top of the screen).
- **Does:** drag the capsule up for louder. The wheel and arrow keys work. A click on the speaker mutes; a second click brings the level back. The level is remembered. Phones have no volume control: a web page cannot set it on iOS.
- **Why:** an upright capsule fits a bar that can be narrow, and keeps the bar's row free. WIP Computer's call.
- **Borrowed from:** nothing.

### Sign-in

- **What:** a person icon. Greyed with a "coming soon" note until the site has a MusicKit token. Solid blue once signed in.
- **Does:** opens Apple's sign-in. Signed in, a click offers Sign out.
- **Why:** a person reads as "account" without using Apple's mark.
- **Borrowed from:** nothing.

### Expand arrows and close

- **What:** two diagonal arrows, and an ×.
- **Does:** the arrows open the pop-up window. The × stops and closes, at every width.
- **Borrowed from:** Apple Music (the arrows).

### Idle bar

- **What:** with nothing loaded, pale controls and the site's wordmark in the middle.
- **Borrowed from:** nothing.

## Mini player: phone pill

### The pill

- **What:** a floating light grey pill with a hairline border: cover, title and artist, play and pause, next.
- **Does:** a tap anywhere but its buttons slides up the pop-out sheet. A title too long for the pill scrolls sideways after a rest.
- **Why:** as Apple Music on iOS, but flat and light grey so it stands out from a white page. Apple uses frosted glass; the flat fill is WIP Computer's call.
- **Borrowed from:** Apple Music on iOS.

### Swipe to change track

- **What:** a sideways swipe on the cover and words, left of play.
- **Does:** left for the next track, right for the previous. The cover and words follow the finger, clipped short of play, and the new ones slide in. Toward a greyed end, or a short swipe, they spring back.
- **Borrowed from:** Apple Music on iOS.

### Swipe to close

- **What:** a swipe left that starts over play or next.
- **Does:** the pill slides and a red round × shows on its right. Swipe far or tap the × to stop and close. A short swipe springs back or stays open on the ×; a tap elsewhere or a scroll puts it away. A tap on play or next is still a tap.
- **Why:** as a message in iOS Mail. Splitting the pill into a track zone and a close zone is WIP Computer's call, so both swipes fit on one small pill.
- **Borrowed from:** iOS Mail.

### Reload and idle

- **Does:** a reload brings the pill back on the same track and moment, paused. After five minutes paused with nobody using the site, the mini player goes away and forgets its place; the sign-in stays.
- **Why:** a phone reloads pages on its own; the music should not be lost. An old paused player should not wait forever. WIP Computer's call.
- **Borrowed from:** nothing.

## Pop-out player: phone sheet

Elements from the top of the screen down. The sheet is one page: the player first, then everything about the record as you scroll.

### The sheet

- **What:** a solid dark sheet (#1c1c1e) that slides up over the page.
- **Does:** pull down from the top, or swipe right away from the cover, to put it away. There is no back button. While it is up, Safari's status bar and toolbar turn dark with it, the page behind does not scroll, and the tap that opened it never lands on what is now under the finger.
- **Why:** as Apple Music's Now Playing and album pages, merged into one page so the tracks are a scroll away. Removing the back button is WIP Computer's call: it did not behave like iOS, and the gestures already close it.
- **Borrowed from:** Apple Music on iOS.

### Pull bar

- **What:** a short rounded bar at the very top.
- **Does:** shows the sheet can be pulled down. Over a film poster it is brighter, with a faint shadow.
- **Borrowed from:** iOS sheets.

### Floating share pill and ⋯

- **What:** a round glass button at the top right. At rest it holds only share.
- **Does:** as the page rises, the ⋯ beside the title fades and, halfway up, joins share in the pill. Scrolled, there is no solid band at the top: the page runs under the status bar, a soft shade keeps the status bar readable, and the buttons turn to dark glass.
- **Why:** as Apple Music's album pages.
- **Borrowed from:** Apple Music on iOS.

### Share card

- **What:** a small dark card that grows out of the share button: Share, then Copy link and Open Apple share pane.
- **Does:** both carry the link to the release on the site, never to Apple Music or another service. Copy link copies it. Open Apple share pane opens the phone's own share sheet; where there is none, the link is copied and a note says so.
- **Why:** the site is the place to send people. Two plain choices instead of jumping straight to the share sheet are WIP Computer's call.
- **Borrowed from:** Apple's menus, for the look.

### Film poster

- **What:** for a film, a poster that fills the top of the sheet behind the words, at its own shape, full width, fading into the dark.
- **Does:** drifts up at half the scroll speed and dims as the list covers it; a pull down at the top stretches it. A soft shade sits across its top so the controls read on light pictures. The poster shows only in the players, never on the page.
- **Why:** as Apple Music's album pages with motion art.
- **Borrowed from:** Apple Music on iOS.

### Cover

- **What:** the large cover, with rounded corners and a deep shadow. A film can carry its own artwork for the players only.
- **Does:** paused, it steps back a little; playing, it swells back with a bounce. Swipe it sideways for the next or previous track. Notes (Link copied, sign-in results) show in its middle.
- **Why:** as Apple Music's Now Playing.
- **Borrowed from:** Apple Music on iOS.

### Title, artist and ⋯

- **What:** the title in bold, the artist under it, and a round ⋯ on the right.
- **Does:** each line scrolls sideways on its own, only when it does not fit. A swipe on them changes track like the cover. A 30-second preview reads "Title (preview)"; a full song or a song hosted on the site reads the title alone.
- **Why:** as Apple Music's Now Playing. Saying "(preview)" is WIP Computer's call: no one should mistake 30 seconds for the record.
- **Borrowed from:** Apple Music on iOS.

### ⋯ menu

- **What:** a dark card that grows out of the ⋯ with a small spring, in Apple's style: icons on the left, hairlines that stop short of the edges.
- **Does:** Open Gallery (when the entry has pictures; the sheet closes, the photo viewer opens, and the sheet comes back when it closes). When Phone Handoff is configured (`opts.handoff` or `AptikPlayback.setHandoff`), **Send to Aptik Music** appears for non-video entries so listeners can pair their browser origin with a native iPhone app (QR fingerprint + mutual 6-digit code + Face ID) and move playback at the exact millisecond. Then Available on: the services the entry links to, one per row. At the foot, Log In or Log Out for Apple Music. A song hosted on the site shows neither. A tap outside, Esc or a scroll closes it.
- **Why:** as Apple Music's menus, including the grow from the button.
- **Borrowed from:** Apple Music on iOS.

### Scrubber and format

- **What:** a thin line with elapsed time on the left, remaining on the right, and the audio format between them with a small wave.
- **Does:** press and drag to seek; the line thickens and the times follow the finger. The format reads AAC 256 for Apple's previews, AAC 256 or AAC 64 for full songs after sign-in, or a hosted song's measured format (such as AAC 112 or MP3 192).
- **Why:** as Apple Music, which shows the format there. Never Lossless: see [Copyright lines and audio format](#copyright-lines-and-audio-format).
- **Borrowed from:** Apple Music on iOS.

### Controls

- **What:** previous, play and pause, next, large.
- **Does:** pressed, a soft circle fades in behind, the icon shrinks and dims, then springs back past full size. Previous and next push their way; play and pause pop as they switch. Ends go grey but can still be held to scrub.
- **Borrowed from:** Apple Music on iOS.

### Connect to Apple Music

- **What:** a rounded button under the controls: a person icon and "Connect to Apple Music" on one line.
- **Does:** one tap opens Apple's Allow sheet (once per website); after that the site connects by itself on every visit. Before the site has a token it reads "Apple Music: coming soon". Signed in, it steps aside and Log Out lives in the ⋯ menu.
- **Why:** a website cannot see which apps are installed, so the button is how it asks.
- **Borrowed from:** nothing.

### Track list

- **What:** the list the track plays from, under its name in small capitals.
- **Does:** numbers line up with the album name; hairlines run from the title to short of the edge. The playing row is not highlighted; five level bars replace its number and follow the music, bass on the left to highs on the right. A tap plays a row; a tap on the playing row plays and pauses. A single shows its one row. The name scrolls when it is long.
- **Why:** as Apple Music's album page, including the moving bars. The bars read a silent copy of the same audio, never the sound you hear, so the lock screen keeps working. Full Apple Music songs are protected and keep a drawn animation.
- **Borrowed from:** Apple Music on iOS.

### Release lines

- **What:** grey lines under the tracks: the release date, the number of songs and minutes (hours and minutes as Apple writes them), and the copyright line.
- **Does:** shown only from Apple's catalog, or from a date and line an entry states itself. Otherwise blank, with the same room kept before the album rows.
- **Why:** as Apple Music's album page.
- **Borrowed from:** Apple Music on iOS.

### Gallery and site links

- **What:** links under the release lines: the gallery, always named after the album ("Example Album Gallery"), and links to pages on the site (Liner Notes, say). Every DJ mix with notes links Liner Notes to the top of its own entry.
- **Does:** the gallery opens the photo viewer; a site link closes the sheet and goes to that section.
- **Why:** the record's story lives on the site. WIP Computer's call.
- **Borrowed from:** nothing.

### Album rows

- **What:** rows of covers that scroll sideways and snap: More by the artist, then a small "Also in" over Discography, Scores & Sound Design (when `scores` is passed), and Soundtracks (or Soundtracks & Scores when `scores` is omitted). While a DJ mix plays, only Also in DJ Mixes (A&R), the other mixes.
- **Does:** every row in date order, newest first, whatever the release. Films and scores sit only in their own rows. Each card reads three lines: artist, album, year. A tap moves the page behind to that album and loads it, paused, back at the top of the sheet.
- **Why:** as Apple Music's More by and Featured On rows. Keeping DJ mixes apart from the artist's own music, and films in their own row, are WIP Computer's calls. The cards load paused so a browse is not a play.
- **Borrowed from:** Apple Music on iOS.

### Mini player inside the sheet

- **What:** the pill, dark, at the bottom of the sheet.
- **Does:** fades up quickly, at full strength, the moment the ⋯ moves to the top, and fades away when the page goes back down. A tap plays and pauses; its swipes still change track. Its swipe to the red × closes only the sheet, and the music carries on in the mini player on the page.
- **Why:** as Apple Music's album pages, where the mini player stays in reach while you scroll.
- **Borrowed from:** Apple Music on iOS.

## Pop-out player: desktop window

- **What:** a pop-up window, 440 by 760, drawn like the bar: cover, title and artist, a flat deck with progress and times, repeat, previous, play, next, volume, then the track rows.
- **Does:** opened from the bar, it is a remote for the page's player, so switching never stops the music. It follows the page: play another list and it reloads with it. Small player hands the track back to the bar at the same moment and closes. Opened alone, it plays by itself. Space plays and pauses; previous and next hold to scrub.
- **Why:** a window can sit beside other work. The remote design is WIP Computer's call, so there is only ever one sound.
- **Borrowed from:** Apple Music's mini player window on the Mac.

The phone sheet also works on desktop in a phone-wide column, through the site's API. The bar does not open it today.

## Lock screen and Control Center

- **What:** the track, artist, list and cover, through the browser's Media Session.
- **Does:** play, pause, previous and next track, and seek. The buttons are track arrows, never Apple's ±10 seconds, and are set again after Apple's player loads. The cover is offered as a 512 px copy first. Coming back from the lock screen with the music still playing, the sheet is up.
- **Why:** as Apple Music, which opens on Now Playing.
- **Borrowed from:** Apple Music on iOS.

## Across the players

- **One sound.** All three players drive the same audio, or the same Apple player when signed in. Opening or closing a player never restarts it.
- **Signed in.** Rows play full songs in order. A row in the same list moves Apple's queue; a new list builds a new one. Songs hosted on the site still play from the site. Signing out carries on with the preview of the same track, paused.
- **Notes, not dialogs.** Apple's own error box is off. A short note by the player says what happened and what to try.
- **Quick starts.** A track starts loading when a finger lands on it, and the next one loads while one plays.
- **Songs hosted on the site.** They stream in short pieces, hide every sign-in, and list the services they are really on.
- **Reduced motion.** Titles stop scrolling and end in an ellipsis; the sheet, buttons and menus move without animation; the level bars stay still.

## Copyright lines and audio format

- **℗, not ©.** The copyright line under the tracks is ℗, the copyright in the sound recording. The player shows it exactly as Apple lists it for that album. A release of the site owner's own, not on Apple Music, states its own ℗ line. © would claim the composition or the artwork, which is not what the line is about.
- **Never Lossless.** The format under the scrubber is what is really playing: Apple's previews are AAC 256, full songs are AAC 256 or AAC 64 on a slow line, and a song hosted on the site shows its own measured format. Nothing here is lossless, so the player never says Lossless.

## Icons, type and colour

- **Icons.** Every icon is drawn in the kit as SVG: play, pause, previous, next, repeat, volume, the person, share, ⋯, the gallery mark, the globe for a service with no mark. No SF Symbols and no Apple logos. Beside Apple Music in the ⋯ menu sits a music note in a rounded square, drawn here; it is not Apple's icon, which other sites may not use.
- **Type.** The site's own fonts through its CSS variables. No SF Pro. Sizes scale with one variable (`--ts`).
- **Colour.** Light, flat players on the page (#f2f2f2 on a phone, near-white on desktop). The sheet is dark (#1c1c1e) with white text and greys at set strengths. Signed in, the person is blue. The close × on a swipe is red.

## Direction

Today the kit emulates Apple Music: nearly every element above says "Borrowed from: Apple Music". That is the first step, so the player feels known.

Next come ideas from SoundCloud, then from Spotify. Which ones has not been decided; they will be added to this file, with their own "Borrowed from:" lines, when they are chosen.

Aptik Music is where this goes: one player that combines the best of all three.
