# WIP Computer Network Graph

Explore the people, projects and places behind a website. Select a connection to see where it came from. [See a live example](https://parkertoddbrooks.com/#connections).

## Start with a small JSON list

Open [demo.html](demo.html) directly. Copy [network-graph.js](network-graph.js) and follow the [three steps](docs/use/network-graph.md). The full site builder is a reference.

## Try the larger sample

From the `network-graph/` directory, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [the sample](http://127.0.0.1:8000/sample/). Choose **Northwind Audio** to follow its connections. The people, companies and sources are fictional. Stop the server with Control-C.

The sample uses the [viewer](network-graph.js) and [example data](reference/example-site/data/graph-example.json) directly. It needs no build, playlist data or Questions service. The [sample settings](sample/wip-network-graph.json) illustrate a site configuration. Questions is off and the sample never connects to the optional port 8765.

## Use it with your site

- [Network Graph](docs/use/network-graph.md)
- [Playlist Insights](docs/use/playlist-insights.md)
- [Inputs for the reference build](reference/example-site/README.md#graph-build-inputs)

[MIT License](LICENSE) · [Trademark and branding](TRADEMARK.md)

The viewer includes icons adapted from Lucide and Feather. Keep the embedded ISC and MIT notices when copying the [viewer](network-graph.js).
