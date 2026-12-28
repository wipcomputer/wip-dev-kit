---
name: connect-mcp
description: Drop-in MCP connection guide with capability cards, monochrome pill tabs (Claude, ChatGPT, Gemini, Grok Bot, Grok Build, VS Code, CLI Agents), inline copy buttons, and keyboard navigation.
license: MIT
---

# Connect MCP

Copy [connect-mcp.js](connect-mcp.js) and [connect-mcp.css](connect-mcp.css) with the license. See [the demo](demo.html).

## Markup

Add an empty container inside your site's existing header and footer layout:

```html
<link rel="stylesheet" href="connect-mcp.css">
<div id="connect-root"></div>
<script src="connect-mcp.js"></script>
```

## Runtime

Pass only the capabilities deployed in the current environment so Dev, Live, and Local never advertise unavailable endpoints. When a site runs both read-only [Web MCP](../../web-mcp/SKILL.md) (`/mcp`) and write-capable [Ask](../../ask/SKILL.md) (`/ask/mcp`), keep them as separate servers and list both as side-by-side capabilities here:

```html
<script>
  const ctrl = ConnectMcp.install(document.getElementById('connect-root'), {
    capabilities: [
      {
        id: 'explore',
        title: 'Explore the archive',
        summary: 'Search essays, music, projects, and connections.',
        note: 'Read-only · No sign-in required',
        endpoint: 'https://example.com/mcp',
        mcpName: 'example-site',
        tools: ['search_site', 'get_page'],
      },
      {
        id: 'ask',
        title: 'Ask a question',
        summary: 'Send a question through your AI and check back for a reply.',
        note: 'Requires confirmation before sending',
        endpoint: 'https://example.com/ask/mcp',
        mcpName: 'ask-example',
        tools: ['about', 'ask', 'check_answer'],
        toolsNote: 'Every submission returns an unguessable, shareable link.',
        action: { label: 'Send directly on the website', href: '/ask' },
      },
    ],
  });
</script>
```

## Options

| Option | Purpose |
| --- | --- |
| `capabilities` | Required non-empty array of `{ id, title, summary, note, endpoint, mcpName, tools, toolsNote, action }`. |
| `clients` | Optional override for `ConnectMcp.defaultClients()` (Claude, ChatGPT, Gemini, Grok Bot, Grok Build, VS Code, CLI Agents). |
| `initialCapability` | Initial capability `id` when no matching URL hash (`#ask`) is present. |
| `initialClient` | Initial client tab `id` (defaults to `claude`). |
| `guideHeading` | Heading above the client tabs (defaults to `Connect your agent`). |
| `showCapabilities` | Set `false` for a single-capability page that only needs the tabbed setup guide and endpoint footer. |
| `showEndpointSummary` | Set `false` to omit the bottom `MCP Endpoint` summary block. |
| `onCapabilityChange` | Optional callback receiving the newly selected capability object. |
| `onClientChange` | Optional callback receiving the newly selected client `id`. |

Call `ctrl.selectCapability(id)`, `ctrl.selectClient(id)`, or `ctrl.destroy()` to update or tear down the mounted widget cleanly.

## Styling

`connect-mcp.css` inherits standard site tokens (`--bg`, `--fg`, `--fg-heading`, `--fg-muted`, `--fg-faint`, `--border`, `--surface`, `--font-sans`, `--font-mono`, `--font-serif`, `--ts`) with monochrome defaults. Keep site navigation, typography, and domains in the host page.

## Keyboard and accessibility

- Client tabs implement WAI-ARIA `tablist` / `tab` / `tabpanel` semantics with `ArrowLeft`, `ArrowRight`, `Home`, and `End` navigation.
- Every copyable endpoint, JSON snippet, and CLI block includes an inline copy button with `aria-live="polite"` status feedback and a `window.prompt` fallback when clipboard access is unavailable.
- No hidden prompt text, no vendor-locked deep links, and no site globals.
