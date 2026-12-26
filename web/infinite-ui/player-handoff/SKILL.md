---
name: player-handoff
description: How a site's music player moves between its views without stopping the music, written up as an interaction. The small player (a desktop bar, a phone pill), the full player that swipes up on phones and desktop, the pop-up big player, and player cards in the page all drive one audio element. Use when you build or change any of those views, or add a new way into them. The code is in WIP Computer Apple Kit.
license: MIT
---

# player-handoff

Part of Infinite UI ([../SKILL.md](../SKILL.md)). This folder holds no code. The player is in WIP Computer Apple Kit: https://github.com/wipcomputer/wip-dev-kit/tree/main/apple, `tools/web-player` (read its `SKILL.md` first). This file is the interaction the code has to keep.

## The rule

One player, several views. Every view drives the same audio and the same current row, so opening, closing or switching a view never stops, restarts or skips the music. Changing page does not stop it either. The small player and the full player are two views of the same thing: open the full player to spend time with a record, close it and the music stays with you while you browse.

## The views

| View | Where | What it is |
|---|---|---|
| Small player | desktop: a bar at the bottom centre; phones: a grey pill | Always there once something has played. |
| Full player | phones and desktop | A dark sheet that slides up over the page (320 ms): the cover, scrubber, controls, the queue. On desktop its content sits in a 440 px column. |
| Big player | desktop only, `player.html` in a pop-up | A remote for the site's player when opened from the bar; plays by itself when opened alone. |
| Player card | in the page (a DJ mix, Home, an album drawn as a card) | Cover, title, artist, list button, play. |

## The handoffs

| From | Action | Result |
|---|---|---|
| Phone pill | tap (not on a button) | The full player slides up. `html.is-sheet-open`; the page behind does not scroll. |
| Full player (phone) | swipe down past a third of the screen, or a flick, or the chevron | Back to the pill. |
| Desktop bar | click the cover or the words (any width), or the middle of the small bar | The full player slides up; the bar fades out (`.mini-player.is-sheet`). |
| Full player (desktop) | chevron, ×, or Esc | The bar comes back in the same place and width; focus goes back where it was. Space plays and pauses while it is open. |
| Desktop bar, wide | the expand arrows | The pop-up big player opens as a remote; the bar steps aside (`.is-big`). |
| Big player | close it, or Small player | The bar comes back where it was, the same width. |
| A song hosted on the site | the expand arrows | It has no pop-up, so the full player opens instead. |
| Player card | tap the card | Plays or pauses that entry from its first track; the card shows a pause icon (`.is-playing`) while it plays. |
| Player card | tap the cover | Plays (or resumes) and opens the full player, on phones and desktop alike. |
| Player card | the list button | The tracks open below the card, on the page, and close again; it never starts or stops the music. |
| Card entry | tap the entry's cover | Plays or pauses, like the card. |
| Phone pill | swipe left | It slides with the finger and a red round × shows on its right. Past 40% of its width, or a tap on the ×, stops and closes; a short swipe springs back. |
| Desktop bar | its own × | Stops, closes, and forgets the bar's width and place. |
| Any view | the photo viewer or the side menu opens | The small player hides (`html.is-pic-open`, `html.is-menu-open`); the music keeps playing. |
| Any view | the lock screen or Control Center | The same track, controls and position (`navigator.mediaSession`). |

## Touches that belong to the player

- A touch on the pill, or within 16 px of it, belongs to the player for the whole touch: the side menu's swipe and the page pull ignore it (`window.SITE_API.nearPlayer(x, y)` on touchstart).
- While the pill is being swiped, shows its ×, is closing, or the full player is open, the site's gestures stand down (`window.SITE_API.playerBusy()` on touchmove).
- The red × is a 64 x 60 px target around a 44 px mark: bigger than what you see.
- The page-to-page down arrow sits 12 px above the pill while the pill shows.

See `infinite-ui/gestures` for the site's side of these guards.

## How to test it

Use the checks in WIP Computer Apple Kit's `tools/web-player/SKILL.md`. The handoff ones, in headless Chrome:
- Desktop: play, click `.mini-player .mp-art`: `.p-sheet.is-open`, the bar at opacity 0, `SITE_API.player.state().playing` still true; Esc: the bar back at opacity 1, still playing.
- Desktop: `.mp-big` opens `player.html` as a pop-up and adds `.is-big`; closing the pop-up removes it.
- A card's cover: playing, `.p-sheet.is-open`, no pop-up. A card's list button: the list opens, nothing plays.
- Phone: `SITE_API.openPlayer()` opens the sheet and `SITE_API.playerBusy()` is true; `SITE_API.nearPlayer` is true on the pill and false 40 px above it.

By hand on an iPhone: swipe the sheet down, swipe the pill away, and change page while it plays.

## Known limits

- On desktop the full player and the pop-up big player do similar jobs (two ways to a bigger player).
- The handoffs live inside one large `player.js`; there is no event others can listen to when a view opens or closes.

## How to improve

- Emit events (`player:open`, `player:close`, `player:view`) so other parts of a site (gestures, the photo viewer) can react without class names.
- Decide whether the desktop pop-up stays now that the full player opens on desktop.
- Hand the place in a track to a new page load (keep the music across a full reload).
- A test page that walks every row of the table above.
