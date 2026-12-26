---
name: infinite-ui
description: Moving through a website without losing your place. Pictures open in a viewer that can run through every photo on the site, pages flow into each other as you scroll on, the side menu and the closes are where a thumb lands, and music keeps playing through all of it. Use when your person wants their site to feel like one continuous thing to move through instead of separate pages. Pick a sub-piece below.
license: MIT
---

# infinite-ui (∞ Infinite UI)

The idea: you can put on a record, open a photo, swipe through the photos while the music plays, close the gallery, and be right where you left off. Nothing you do should make you lose your place or stop the music.

Status: runs on a working site. The code in each sub-folder is that site's working copy, with a header saying what it needs from the host page. Not packaged yet.

## The pieces

| Piece | What it does | Has code |
|---|---|---|
| [photo-viewer](photo-viewer/SKILL.md) | Full-screen pictures: galleries, ∞ whole-site mode, Standard and Continuous, the round × past the first and last picture, black or white, captions, the mode note with its pointer, press and hold on phones | yes |
| [gestures](gestures/SKILL.md) | Next and Previous runways at nine tenths of a screen, the floating arrows, the even slide, the side menu's swipe and its guards, close targets bigger than the mark | yes |
| [player-handoff](player-handoff/SKILL.md) | How the small player, the full player (phones and desktop), the pop-up big player and the player cards hand off without stopping the music | no: the player is in WIP Computer Apple Kit |

## How to pick

- Pictures in many places, looked at one after another: photo-viewer.
- A one-page site whose pages should flow into each other, or a phone menu that opens with a swipe: gestures.
- A music player with more than one view: player-handoff (and the player itself in WIP Computer Apple Kit, `tools/web-player`).
- All three together give the whole feel. They share a namespace (`window.SITE_API`) and talk through a few hooks:

| Hook | Made by | Used by |
|---|---|---|
| `window.SITE_API.holdSnap(ms)` | gestures | photo-viewer, the site's router and links: hold the page move while the site scrolls you |
| `window.SITE_API.pageTop()` | gestures | anything that sends the reader to "the top" |
| `window.SITE_API.nearPlayer(x, y)`, `window.SITE_API.playerBusy()` | the player (WIP Computer Apple Kit) | gestures: a touch on the player is the player's |
| `window.SITE_API.viewerShareTarget()`, `openPicture(id, n)` | photo-viewer | highlight-to-share, the router (`#page/entry/n`) |
| `html.is-pic-open`, `is-menu-open`, `is-sheet-open` | photo-viewer, side menu, player | every piece: pause gestures and hide the small player while another view is up |

## Shared rules

- Never lose the reader's place: closing anything returns to where they were (or, in the ∞ viewer, to where the last picture lives).
- Never wrap round: the end of a set closes it.
- Touch targets bigger than the marks you see; nobody should have to stop looking at a picture to aim.
- One thing owns a touch from start to end; the others stand down.
- Music never stops because a view opened or closed.

## How to improve

- One shared event bus (`ui:open`, `ui:close`) instead of `html` classes, so pieces do not need each other's class names.
- Package each piece behind one `install()` call with options, keeping the site's version as the reference.
- A demo page that loads all three pieces with sample content, and one test script for all of them.
