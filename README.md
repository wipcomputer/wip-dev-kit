# WIP Computer Dev Kit

The design and development frameworks that power WIP Computer and Parker Todd Brooks’s personal site.

## See it in action

- [wip.computer](https://wip.computer/)
- [parkertoddbrooks.com](https://parkertoddbrooks.com/)

## Find a feature

The site links point to the original interactions on [parkertoddbrooks.com](https://parkertoddbrooks.com/). While the domain redirects, [download the kit](https://github.com/wipcomputer/wip-dev-kit/archive/refs/heads/main.zip), unzip it and open an example below in your browser. GitHub shows the source.

| Feature | On the site | Example | Copy | Supply | Status |
| --- | --- | --- | --- | --- | --- |
| Check generated files | Markdown and search data | [Test](tests/generated.mjs) | [Node module](web/generated-files/check-generated.mjs) | Build script, inputs and expected files | **Build tool** |
| Mount AI disclosures on click | [View](https://parkertoddbrooks.com/#playlists) | [Demo](web/ai-disclosure/demo.html) | [JS](web/ai-disclosure/ai-disclosure.js) · [Check](web/ai-disclosure/check-ai-disclosures.mjs) | Disclosure copy and setup guide links | **Drop-in** |
| Connect an AI agent over MCP | [View](https://parkertoddbrooks.com/#tech/sec-on-this-site) | [Demo](web/connect-mcp/demo.html) | [JS](web/connect-mcp/connect-mcp.js) · [CSS](web/connect-mcp/connect-mcp.css) | Deployed MCP endpoints and tool names | **Drop-in** |
| View and swipe through photos | [View](https://parkertoddbrooks.com/#profile/profile-years/1) | [Demo](web/infinite-ui/photo-viewer/demo.html) | [JS](web/infinite-ui/photo-viewer/photo-viewer.js) · [CSS](web/infinite-ui/photo-viewer/photo-viewer.css) | Image links and captions | **Drop-in** |
| Scroll between pages | [View](https://parkertoddbrooks.com/#home) | [Demo](web/infinite-ui/gestures/demo.html) | [JS](web/infinite-ui/gestures/gestures.js) · [CSS](web/infinite-ui/gestures/gestures.css) | Sections with page IDs | **Drop-in** |
| Mark a gallery cover | [View](https://parkertoddbrooks.com/#works) | [Demo](web/gallery-badge/demo.html) | [JS](web/gallery-badge/gallery-badge.js) · [CSS](web/gallery-badge/gallery-badge.css) | A positioned link | **Drop-in** |
| Scale type on phones | [View](https://parkertoddbrooks.com/#blog) | [Demo](web/type-size/demo.html) | [CSS](web/type-size/type-size.css) | Sizes in rem or scaled pixels | **Drop-in** |
| Share selected text | [View](https://parkertoddbrooks.com/#blog) | [Demo](web/highlight-to-share/example.html) | [JS](web/highlight-to-share/highlight-to-share.js) | A link resolver | **Drop-in** |
| Open a guide from an animated orb | [View](https://parkertoddbrooks.com/#home) | [Demo](lesa/demo.html) | [JS](lesa/lesa-orb.js) · [CSS](lesa/lesa-orb.css) | Your guide text | **Drop-in** |
| Play an album with Aptik | [View](https://parkertoddbrooks.com/#works/works-in-country) | [Demo](apple/tools/web-player/examples/one-album/index.html) | [JS](apple/tools/web-player/player/aptik-player.js) · [CSS](apple/tools/web-player/player/aptik-player.css) · [Lists](apple/tools/web-player/player/aptik-lists.js) | Tracks, artwork and audio | **Drop-in** |
| Explore a network of people and projects | [View](https://parkertoddbrooks.com/#connections) | [Demo](network-graph/demo.html) | [JS](network-graph/network-graph.js) | JSON records and links | **Adapt from example** |
| Analyze a playlist | [View](https://parkertoddbrooks.com/#playlist-insights) | [Guide](network-graph/docs/use/playlist-insights.md) | [Scripts](network-graph/reference/example-site/scripts/) | Your playlist data | **Reference** |
| Search a site with Web MCP and generate agent surfaces | Local CLI & HTTP | [Guide](web-mcp/examples/tiny-site/) | [Server](web-mcp/server/) | Node, config and JSON snapshot | **Adapt from example** |

[Infinite UI](web/infinite-ui/SKILL.md) combines the viewer, gestures and a player handoff design. The full graph builder and [Page Dictate](web/page-dictate/) are site integration references. MusicKit sign-in remains unverified. [Claude Code experiments](experiments/anthropic/) are in progress and separate from the web components.

## Copy for your agent

```text
Add [feature] from [page URL] to my site.

Use the WIP Computer Dev Kit:
https://github.com/wipcomputer/wip-dev-kit

Read SKILL.md, adapt the code to my design and
content, keep the MIT license notice, and show
me a working preview.
```

[Agent guide](SKILL.md)

## License

The source code in this repository is licensed under the [MIT License](LICENSE).

## Trademarks and forks

The MIT License grants no rights to WIP Computer, Inc.’s trademarks, branding, or trade dress. These include the WIP Computer and WIP Computer Dev Kit names, wordmarks, logos, and application icons.

If you fork, redistribute, or build on WIP Computer Dev Kit, follow these guidelines.

- **Use your own branding.** Replace our names, wordmarks, logos, and application icons with your own in public forks, redistributed builds, websites, packages, and app store listings.
- **Make clear that your project is unofficial.** If you mention WIP Computer or WIP Computer Dev Kit, clearly state that your project is independent and is neither affiliated with nor endorsed by WIP Computer, Inc.

Using our branding to suggest official status or affiliation can infringe our trademark rights. WIP Computer, Inc. will pursue projects that falsely present themselves as official versions of WIP Computer Dev Kit to the full extent of the law.

See [TRADEMARK.md](TRADEMARK.md) for the full trademark and branding policy.
