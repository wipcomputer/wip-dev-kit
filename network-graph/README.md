# WIP Computer Network Graph

Explore the people, projects and places behind a website. Select a connection to see where it came from. [See a live example](https://parkertoddbrooks.com).

## Try the sample

From the `network-graph/` directory, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [the sample](http://127.0.0.1:8000/sample/). Choose **Northwind Audio** to follow its connections. The people, companies and sources are fictional. Stop the server with Control-C.

The sample uses the [reference viewer](reference/example-site/js/connections-claude-opus-5-5.js) and [example data](reference/example-site/data/graph-example.json) directly. It needs no build, playlist data or Questions service. The [sample settings](sample/wip-network-graph.json) illustrate a site configuration. Questions is off and the sample never connects to the optional port 8765.

## Use it with your site

- [Network Graph](docs/use/network-graph.md)
- [Playlist Insights](docs/use/playlist-insights.md)
- [Inputs for the reference build](reference/example-site/README.md#graph-build-inputs)

[MIT License](LICENSE) · [Trademark and branding](TRADEMARK.md)

The viewer includes icons adapted from Lucide and Feather. Keep the embedded ISC and MIT notices when copying the [viewer](reference/example-site/js/connections-claude-opus-5-5.js).
