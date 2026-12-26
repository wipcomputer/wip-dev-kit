# highlight-to-share

For agents: select text on a page, get a link to the place it came from. Read [SKILL.md](SKILL.md) for what it does, how to add it, how to test it and how to improve it.

Try the [single-page example](example.html) with just the script and a local HTTP server.

In short:
- One script, `highlight-to-share.js`, no dependencies. Call `HighlightToShare.install({ resolve, toggleMount, root, url, mark })`. Only `resolve` is required.
- Footer switch (`toggleMount`): "Highlight to share on" with a green dot, on by default (remembered in `localStorage` under `hts:on`).
- Desktop: a frosted-glass pill just below the selection; a click copies the link and says "Link copied".
- Phones: the pill sits beside the system's own Copy bar, centred on the selection, clear of anything marked `data-hts-avoid`. A tap opens the share sheet (falling back to copy on plain `http`).
- Quote highlight (`?hl=`): links carry the selected words in `?hl=...`, highlight and scroll them into view on arrival (`scrollToHighlight: false` to disable auto-scroll), and strip `?hl=` from the URL on read (`quote: false` to disable, `highlight` to customize).
- Themeable pill colours: customize via `--hts-ink`, `--hts-muted`, `--hts-bg`, `--hts-bg-hover`, `--hts-border`, `--hts-sep`, and `--hts-shadow`. Dark glass defaults activate automatically for `:root[data-theme="dark"]`, `:root[data-theme="slate"]`, `:root[data-theme="black"]`, and `:root.dark` (leaving light-only sites unchanged).
- Selection handoff: the existing `html.has-lesa-bucky` class suppresses the pill when another selection interface is active. No other component is required.
- `mark: { src, bg }` puts a white mark in a coloured circle first in the pill.
