# Put a graph on a static site

1. Copy [network-graph.js](../../network-graph.js), [demo.html](../../demo.html) and [LICENSE](../../LICENSE) into one folder. Open the HTML file. Select Mara Quill and follow the link to Salt Almanac.
2. Replace the invented records with your own. Each record needs a unique ID (letters, digits, underscores, hyphens or colons) and a label. Optional fields are a four-digit numeric year, a kind such as `person`, `company`, `work` or `project`, and a list of labeled links to other IDs. Keep your data in a separate JSON file when it contains untrusted text.
3. Install once per page after the container. Use the inline data in the demo or fetch a JSON array from your static host.

```html
<div data-network-graph></div>
<script src="network-graph.js"></script>
<script>
  NetworkGraph.install({ records: [
    { id: 'mara', label: 'Mara Quill', kind: 'person', links: [{ to: 'salt', label: 'edited' }] },
    { id: 'salt', label: 'Salt Almanac', kind: 'work', year: 2024 }
  ] });
</script>
```

The adapter lays out small catalogs in a circle. Search by name and verify that the labels, connections and dates match. For custom placement, pass a trusted prepared `graph` as in [Northwind Audio](../../sample/index.html). It supplies nodes with coordinates and edges. The returned promise resolves to a controller with `focus(id)` for deep links.

The [reference build](../../reference/example-site/README.md) requires site-specific inputs and Node. It is optional. The standalone path does not install a photo viewer, playlist service or Questions backend.
