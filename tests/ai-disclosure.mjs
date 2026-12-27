import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkAiDisclosures } from '../web/ai-disclosure/check-ai-disclosures.mjs';

const root = mkdtempSync(join(tmpdir(), 'ai-disclosure-'));
const write = (rel, text) => {
  mkdirSync(join(root, rel, '..'), { recursive: true });
  writeFileSync(join(root, rel), text);
};

const VALID_HTML = `<!doctype html>
<html>
<head><style>.ai-use .ai-prompt { color: #111; }</style></head>
<body>
  <details class="footnote-ai" data-ai-disclosure="catalog"><summary>Use this with your AI</summary></details>
  <div class="tech-note fold ai-use" data-ai-fold="salt-map">
    <button type="button" class="fold-toggle" aria-expanded="false">Use it with your AI</button>
  </div>
  <a href="https://claude.ai">Anthropic</a>
  <a href="data/connections/claude-opus-5-5/graph.json">Graph</a>
</body>
</html>`;

try {
  write('index.html', VALID_HTML);
  write('use/salt-map.md', '# Salt Map\n\nSetup guide.\n');
  write('js/content.js', 'window.SITE = { note: "Works with any AI" };\n');
  assert.deepEqual(
    checkAiDisclosures({
      root,
      html: 'index.html',
      expectedDisclosures: ['catalog'],
      guidePaths: ['use/salt-map.md'],
      scanFiles: ['js/content.js'],
    }),
    { disclosures: 1, guides: 1, filesChecked: 2 }
  );

  // Raw body text inside <details class="footnote-ai"> must fail.
  write('index.html', VALID_HTML.replace('</summary></details>', '</summary><p>Hidden AI text</p></details>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /must be empty outside <summary>/
  );

  // Nested disclosures inside an ordinary <details> must still be rejected.
  write('index.html', VALID_HTML.replace('</body>', '<details><summary>Outer</summary><details class="footnote-ai" data-ai-disclosure="nested" open><summary>AI</summary><p>Hidden</p></details></details></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /must not start open/
  );

  write('index.html', VALID_HTML.replace('</body>', '<details><summary>Outer</summary><details class="footnote-ai" data-ai-disclosure="nested"><summary>AI</summary><p>Hidden</p></details></details></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /must be empty outside <summary>/
  );

  // Non-<details> elements marked with data-ai-disclosure or .footnote-ai must be rejected.
  write('index.html', VALID_HTML.replace('</body>', '<div data-ai-disclosure="bad"><p>Hidden</p></div></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /must use <details>, found <div>/
  );

  write('index.html', VALID_HTML.replace('</body>', '<div class="footnote-ai"><p>Hidden</p></div></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /must use <details>, found <div>/
  );

  // Quoted '>' in attributes must not truncate tag parsing; prefix-only attribute names must be allowed.
  write('index.html', VALID_HTML.replace('</body>', '<div title="A > B" data-ai-disclosure="bad"><p>Hidden</p></div></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /must use <details>, found <div>/
  );

  write('index.html', VALID_HTML.replace('</body>', '<details title="A > B" class="footnote-ai" data-ai-disclosure="quoted"><summary>AI</summary><p>Hidden</p></details></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /must be empty outside <summary>/
  );

  write('index.html', VALID_HTML.replace('</body>', '<div class="ai-use" data-ai-fold="quoted"><button title="A > B" aria-expanded="true">Open</button></div></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /aria-expanded="false"/
  );

  write('index.html', VALID_HTML.replace('</body>', '<div data-ai-disclosure-label="Use this with your AI" data-ai-fold-label="Use it">Ok</div></body>'));
  assert.deepEqual(
    checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    { disclosures: 1, guides: 0, filesChecked: 1 }
  );

  // <details open> must fail.
  write('index.html', VALID_HTML.replace('<details class="footnote-ai"', '<details open class="footnote-ai"'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /must not start open/
  );

  // Static .ai-prompt / .ai-explain / .fold-body inside .ai-use must fail.
  write('index.html', VALID_HTML.replace('</body>', '<blockquote class="ai-prompt">Prompt</blockquote></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /ai-prompt/
  );

  write('index.html', VALID_HTML.replace('</body>', '<p class="ai-explain">Explain</p></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /ai-explain/
  );

  write('index.html', VALID_HTML.replace('</button>', '</button><div class="fold-body" hidden>x</div>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /fold-body/
  );

  write('index.html', VALID_HTML.replace('aria-expanded="false"', 'aria-expanded="true"'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /aria-expanded="false"/
  );

  // Vendor-locked links / labels fail in HTML and scanFiles.
  write('index.html', VALID_HTML.replace('</body>', '<script>const u = "https://claude.ai/new?q=hi";</script></body>'));
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'] }),
    /Forbidden vendor prompt pattern in index\.html/
  );

  write('index.html', VALID_HTML);
  write('js/content.js', 'const label = "Send to Claude";\n');
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'], scanFiles: ['js/content.js'] }),
    /Forbidden vendor prompt pattern in js\/content\.js/
  );

  write('js/content.js', 'const url = "https://chatgpt.com/?q=hello";\n');
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'], scanFiles: ['js/content.js'] }),
    /Forbidden vendor prompt pattern in js\/content\.js/
  );

  // Missing expected disclosures.
  write('js/content.js', 'window.SITE = {};\n');
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog', 'missing'] }),
    /Missing expected AI disclosures.*missing/
  );

  // Empty guide file.
  write('use/empty.md', '   \n');
  assert.throws(
    () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'], guidePaths: ['use/empty.md'] }),
    /empty/
  );

  // Symlinked guide file.
  const ext = mkdtempSync(join(tmpdir(), 'ai-disclosure-ext-'));
  try {
    writeFileSync(join(ext, 'guide.md'), '# Outside\n');
    symlinkSync(join(ext, 'guide.md'), join(root, 'use/link.md'));
    assert.throws(
      () => checkAiDisclosures({ root, expectedDisclosures: ['catalog'], guidePaths: ['use/link.md'] }),
      /Unexpected symlink/
    );
  } finally {
    rmSync(ext, { recursive: true, force: true });
  }

  console.log('PASS tests/ai-disclosure.mjs');
} finally {
  rmSync(root, { recursive: true, force: true });
}
