---
name: ai-disclosure
description: Mount AI instructions and copyable setup prompts only after an explicit click, never inside hidden DOM nodes on initial load, with a static check for CI and deployment.
license: MIT
---

# AI disclosure

Copy [ai-disclosure.js](ai-disclosure.js) and [check-ai-disclosures.mjs](check-ai-disclosures.mjs) with the license. See [the demo](demo.html).

## Markup

Keep every `<details class="footnote-ai">` empty except for its `<summary>`, and every prompt fold empty except for its toggle button:

```html
<details class="footnote-ai" data-ai-disclosure="catalog">
  <summary>Use this with your AI</summary>
</details>

<div class="ai-use" data-ai-fold="salt-map">
  <button type="button" class="fold-toggle" aria-expanded="false">
    <span class="tri" aria-hidden="true">▸</span>Use it with your AI
  </button>
</div>
```

## Runtime

```html
<script src="ai-disclosure.js"></script>
<script>
  const ai = AiDisclosure.install({
    disclosures: {
      catalog: [
        ['Ask your AI to inspect ', { code: 'catalog.json' }, '. ', { label: 'Catalog (JSON)', href: 'catalog.json', external: true }],
      ],
    },
    prompts: {
      'salt-map': {
        text: 'Read https://example.com/use/salt-map.md and walk me through setup step by step.',
        guideHref: 'use/salt-map.md',
      },
    },
  });
</script>
```

Bodies mount only when the control is visible and explicitly opened, and unmount on close, `hashchange`, or `pagehide`. Prompt folds use a model-agnostic copy button (`Copy prompt to send to your AI`) with a `window.prompt` fallback when clipboard access is unavailable.

Call `ai.unmountAll()` before switching routes if your router swaps visibility without firing `hashchange`. Call `ai.destroy()` when tearing down listeners.

## Static check

Run `checkAiDisclosures` from Node during tests, CI, and deployment checks:

```js
import { checkAiDisclosures } from './check-ai-disclosures.mjs';

checkAiDisclosures({
  root: process.cwd(),
  html: 'index.html',
  expectedDisclosures: ['catalog'],
  guidePaths: ['use/salt-map.md'],
  scanFiles: ['js/content.js', 'js/ai-disclosure.js'],
});
```

It rejects:

- `<details class="footnote-ai">` or `[data-ai-disclosure]` elements that start `open`, lack a key, duplicate a key, or contain markup outside `<summary>`.
- Static `.ai-prompt`, `.ai-explain`, `.fold-body` inside `.ai-use` / `[data-ai-fold]`, or `aria-expanded="true"` in initial HTML.
- Vendor-locked prompt links (`claude.ai/new`, `chatgpt.com/?q=`, `Send to Claude`) in HTML or `scanFiles`.
- Missing, empty, or symlinked guide files and inputs.

## Keyboard and accessibility

Native `<details>` `<summary>` and `<button type="button">` support Enter and Space activation, focus rings, and `aria-expanded`. The copy button exposes `aria-live="polite"` so screen readers announce `Copied: paste into your AI`.
