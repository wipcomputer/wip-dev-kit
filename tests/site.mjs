// End-to-end verification of the WIP Computer Dev Kit showcase site (kit.wip.computer).
// Builds into temporary directories, checks determinism and static AI disclosure rules,
// serves over loopback HTTP, and exercises desktop + phone views in headless Chrome.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeOutDir, buildShowcase } from '../site/build.mjs';
import { checkAiDisclosures } from '../web/ai-disclosure/check-ai-disclosures.mjs';
import { launch, sleep } from '../apple/tools/web-player/tests/lib/chrome.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.m4a': 'audio/mp4',
  '.svg': 'image/svg+xml',
};

function walkFiles(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, base, out);
    else if (ent.isFile()) out.push(path.relative(base, full));
  }
  return out.sort();
}

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = path.resolve(rootDir, rel);
      if (!full.startsWith(rootDir + path.sep) && full !== rootDir) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
}

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-kit-site-test-'));
const distA = path.join(tmpBase, 'a');
const distB = path.join(tmpBase, 'b');

let server;
let browser;
try {
  // 1. Safe --out guard: exercise pure guard directly for repo paths (never passing real checkout into rmSync)
  // and test disposable fixtures for unrecognized directories, nested .git, and dangling/valid symlinks.
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  assert.throws(() => assertSafeOutDir(repoRoot), /overlapping repository/);
  assert.throws(() => assertSafeOutDir(path.join(repoRoot, 'site')), /overlapping repository/);
  const unrelatedDir = path.join(tmpBase, 'dist');
  fs.mkdirSync(unrelatedDir, { recursive: true });
  const keepFile = path.join(unrelatedDir, 'keep.txt');
  fs.writeFileSync(keepFile, 'preserve me\n');
  assert.throws(() => buildShowcase({ outDir: unrelatedDir }), /unrecognized directory/);
  assert.equal(fs.readFileSync(keepFile, 'utf8'), 'preserve me\n');

  const nestedGitDir = path.join(tmpBase, 'nested-git');
  fs.mkdirSync(path.join(nestedGitDir, 'kit'), { recursive: true });
  fs.mkdirSync(path.join(nestedGitDir, '.git'), { recursive: true });
  fs.writeFileSync(path.join(nestedGitDir, 'catalog.json'), '{}');
  fs.writeFileSync(path.join(nestedGitDir, 'site.js'), '');
  fs.writeFileSync(path.join(nestedGitDir, 'kit', 'highlight-to-share.js'), '');
  assert.throws(() => buildShowcase({ outDir: nestedGitDir }), /unrecognized directory/);
  assert.ok(fs.existsSync(path.join(nestedGitDir, '.git')), 'nested .git must remain intact');

  const danglingLink = path.join(tmpBase, 'dangling-link');
  fs.symlinkSync(path.join(tmpBase, 'does-not-exist'), danglingLink);
  assert.throws(() => buildShowcase({ outDir: danglingLink }), /symlink/);
  assert.ok(fs.lstatSync(danglingLink).isSymbolicLink(), 'dangling symlink must not be deleted');

  const dirTarget = path.join(tmpBase, 'real-dir');
  fs.mkdirSync(dirTarget, { recursive: true });
  const dirLink = path.join(tmpBase, 'dir-link');
  fs.symlinkSync(dirTarget, dirLink);
  assert.throws(() => buildShowcase({ outDir: dirLink }), /symlink/);
  assert.ok(fs.lstatSync(dirLink).isSymbolicLink(), 'directory symlink must not be deleted');

  // 2. Determinism across independent builds
  buildShowcase({ outDir: distA });
  buildShowcase({ outDir: distB });
  const filesA = walkFiles(distA);
  const filesB = walkFiles(distB);
  assert.deepEqual(filesA, filesB, 'showcase build file lists must be deterministic');
  for (const rel of filesA) {
    assert.ok(
      fs.readFileSync(path.join(distA, rel)).equals(fs.readFileSync(path.join(distB, rel))),
      `non-deterministic build output for ${rel}`
    );
  }

  // 2. Static-only agent discovery validation (zero false /mcp claims)
  const apiJson = JSON.parse(fs.readFileSync(path.join(distA, 'api.json'), 'utf8'));
  assert.equal(apiJson.discovery.api, '/api.json');
  assert.equal('mcp' in apiJson.discovery, false, 'static showcase must not advertise /mcp in discovery');
  assert.equal('mcp' in apiJson, false, 'static showcase must not advertise mcp block');
  assert.ok(fs.existsSync(path.join(distA, 'connections.md')), 'connections.md must be generated');
  assert.equal(fs.readFileSync(path.join(distA, 'connections.md'), 'utf8').includes('/mcp'), false, 'static connections.md must not advertise /mcp');
  assert.ok(fs.existsSync(path.join(distA, 'data/connections-summary.json')), 'connections-summary.json must be generated');
  assert.ok(fs.readFileSync(path.join(distA, 'llms.txt'), 'utf8').includes('/catalog.json'));

  // 3. Static AI disclosure verification on every HTML file in the built showcase
  checkAiDisclosures({
    root: distA,
    html: 'index.html',
    expectedDisclosures: ['agent-index'],
    guidePaths: ['SKILL.md', 'RECIPES.md'],
    scanFiles: ['site.js', 'catalog.json'],
  });
  for (const html of [
    'demos/gestures.html', 'demos/aptik.html', 'demos/network-graph.html',
    'themes/photographer.html', 'themes/musician.html', 'themes/newspaper.html',
  ]) {
    checkAiDisclosures({ root: distA, html });
  }

  // 4. Browser tests over loopback HTTP on desktop and phone
  const started = await startStaticServer(distA);
  server = started.server;
  const origin = started.origin;
  browser = await launch();

  for (const phone of [false, true]) {
    const page = await browser.page(phone ? { width: 390, height: 844, mobile: true, touch: true } : { width: 1280, height: 860 });
    try {
      await page.nav(`${origin}/`, 450);
      for (let i = 0; i < 40 && !(await page.ev('!!window.__kitShowcaseReady')); i++) await sleep(50);
      assert.equal(await page.ev('!!window.__kitShowcaseReady'), true, 'showcase must initialize cleanly');

      // Initial state: 16 features, 5 recipes, zero mounted prompts, every trigger collapsed
      const init = await page.ev(`(() => ({
        features: document.querySelectorAll('.feature-card').length,
        recipes: document.querySelectorAll('.recipe-card').length,
        triggers: document.querySelectorAll('[data-ai-fold] .fold-toggle').length,
        expanded: [...document.querySelectorAll('[data-ai-fold] .fold-toggle')].filter(b => b.getAttribute('aria-expanded') === 'true').length,
        mounted: document.querySelectorAll('[data-ai-mounted], .ai-prompt, .ai-explain').length,
        badges: document.querySelectorAll('.gallery-badge svg').length,
      }))()`);
      assert.deepEqual(init, {
        features: 16,
        recipes: 5,
        triggers: 22, // 1 hero + 16 features + 5 recipes
        expanded: 0,
        mounted: 0,
        badges: 2, // 1 SVG icon x 2 badge covers
      });

      // Open per-feature prompt for Highlight to Share, verify content + clipboard copy
      await page.ev(`document.querySelector('[data-ai-fold="feature-highlight-to-share"] .fold-toggle').click()`);
      const htsPrompt = await page.ev(`(async () => {
        const copied = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => copied.push(t) } });
        const promptText = document.querySelector('[data-ai-fold="feature-highlight-to-share"] .ai-prompt')?.textContent || '';
        const count = document.querySelectorAll('.ai-prompt').length;
        document.querySelector('[data-ai-fold="feature-highlight-to-share"] .ai-copy').click();
        await Promise.resolve();
        await Promise.resolve();
        return { count, promptText, copied };
      })()`);
      assert.equal(htsPrompt.count, 1, 'opening one feature prompt must mount only that prompt');
      assert.ok(htsPrompt.promptText.includes('web/highlight-to-share/highlight-to-share.js'));
      assert.ok(htsPrompt.promptText.includes('web/highlight-to-share/SKILL.md'));
      assert.ok(htsPrompt.promptText.includes('https://parkertoddbrooks.com/#blog'));
      assert.equal(htsPrompt.copied.length, 1);
      assert.equal(htsPrompt.copied[0], htsPrompt.promptText);

      // Viewport overflow check on both desktop and phone (no horizontal overflow)
      const overflow = await page.ev(`({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })`);
      assert.ok(overflow.scrollWidth <= overflow.clientWidth, `horizontal overflow on ${phone ? 'phone' : 'desktop'}: ${JSON.stringify(overflow)}`);

      // Filtering by readiness unmounts any open prompts and actually hides non-matching cards visually
      await page.ev(`document.querySelector('.filter-btn[data-filter="requires-server"]').click()`);
      const filtered = await page.ev(`({
        mounted: document.querySelectorAll('[data-ai-mounted]').length,
        visibleAttr: [...document.querySelectorAll('.feature-card')].filter(c => !c.hidden).length,
        visibleRendered: [...document.querySelectorAll('.feature-card')].filter(c => getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().height > 0).length,
      })`);
      assert.deepEqual(filtered, { mounted: 0, visibleAttr: 3, visibleRendered: 3 });
      await page.ev(`document.querySelector('.filter-btn[data-filter="all"]').click()`);

      // Keyboard open + close on a recipe prompt
      await page.ev(`document.querySelector('[data-ai-fold="recipe-reader-corrections"] .fold-toggle').focus()`);
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await sleep(60);
      assert.equal(await page.ev(`document.querySelectorAll('[data-ai-fold="recipe-reader-corrections"] .ai-prompt').length`), 1);
      await page.ev(`document.querySelector('[data-ai-fold="recipe-reader-corrections"] .fold-toggle').click()`);
      assert.equal(await page.ev(`document.querySelectorAll('[data-ai-mounted]').length`), 0);

      // Header CTA reveal threshold: synchronized inert, pointer-events, and full opacity when interactive
      const ctaTop = await page.ev(`(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        window.dispatchEvent(new Event('scroll'));
        const h = document.getElementById('site-header');
        const c = h.querySelector('.site-header__cta');
        const cs = getComputedStyle(c);
        return { hasCta: h.classList.contains('has-cta'), inert: c.inert, pe: cs.pointerEvents, opacity: cs.opacity };
      })()`);
      assert.deepEqual(ctaTop, { hasCta: false, inert: true, pe: 'none', opacity: '0' });
      const ctaScrolled = await page.ev(`(() => {
        const heroBtn = document.querySelector('.hero__ctas .btn-primary');
        const y = heroBtn.getBoundingClientRect().bottom + window.scrollY - 60;
        window.scrollTo({ top: Math.max(y, 400), behavior: 'instant' });
        window.dispatchEvent(new Event('scroll'));
        const h = document.getElementById('site-header');
        const c = h.querySelector('.site-header__cta');
        const cs = getComputedStyle(c);
        return { hasCta: h.classList.contains('has-cta'), inert: c.inert, pe: cs.pointerEvents, opacity: cs.opacity };
      })()`);
      assert.deepEqual(ctaScrolled, { hasCta: true, inert: false, pe: 'auto', opacity: '1' });
      await page.ev(`window.scrollTo({ top: 0, behavior: 'instant' }); window.dispatchEvent(new Event('scroll'));`);

      // Highlight to Share selection on hero passage (with Lesa orb off by default) + cobalt #0033FF circle mark
      await page.ev(`getSelection().selectAllChildren(document.getElementById('hero-passage'))`);
      await sleep(450);
      const htsState = await page.ev(`(() => {
        const pop = document.querySelector('.hts-pop.is-shown');
        const markBg = pop ? getComputedStyle(pop.querySelector('.hts-mark')).backgroundColor : '';
        const spriteBg = getComputedStyle(document.getElementById('brandIcon')).backgroundImage;
        const rootStyle = getComputedStyle(document.documentElement);
        return {
          shown: !!pop,
          hasMark: !!pop?.classList.contains('has-mark'),
          markBg,
          wordmark: document.querySelector('.site-header__wordmark')?.textContent?.trim(),
          hasSprite: spriteBg.includes('wip.computer/assets/sprites.png'),
          noCustomMark: !document.querySelector('.brand-mark') && !document.querySelector('.site-header__sub'),
          serif: rootStyle.getPropertyValue('--font-serif').includes('Instrument Serif'),
          sans: rootStyle.getPropertyValue('--font-sans').includes('Inter Tight'),
          mono: rootStyle.getPropertyValue('--font-mono').includes('JetBrains Mono'),
        };
      })()`);
      assert.deepEqual(htsState, {
        shown: true,
        hasMark: true,
        markBg: 'rgb(0, 51, 255)',
        wordmark: 'WORK IN PROGRESS',
        hasSprite: true,
        noCustomMark: true,
        serif: true,
        sans: true,
        mono: true,
      });
      await page.ev(`getSelection().removeAllRanges()`);

      // Toggle Lesa Web Orb on, select text, tap orb -> action card opens, then toggle off
      await page.ev(`document.querySelector('.lesa-toggle').click()`);
      await sleep(200);
      assert.equal(await page.ev(`document.documentElement.classList.contains('has-lesa-bucky')`), true);
      await page.ev(`getSelection().selectAllChildren(document.getElementById('demo-lesa-passage'))`);
      await sleep(450);
      await page.ev(`document.querySelector('.hal-orb').click()`);
      await sleep(650);
      assert.equal(await page.ev(`!!document.querySelector('.orb-sheet.on')`), true);
      await page.ev(`document.querySelector('.lesa-toggle').click()`);
      await page.ev(`getSelection().removeAllRanges()`);
      await sleep(120);
      assert.equal(await page.ev(`document.documentElement.classList.contains('has-lesa-bucky')`), false);

      // Photo Viewer open & Escape close
      await page.ev(`document.querySelector('#feature-photo-viewer .pic-link').click()`);
      await sleep(250);
      assert.equal(await page.ev(`!!document.querySelector('.pic-view.is-on')`), true);
      await page.key('Escape');
      await sleep(120);
      assert.equal(await page.ev(`!!document.querySelector('.pic-view.is-on')`), false);

      // Type Size interactive control
      await page.ev(`document.querySelector('[data-demo-ts="1.22"]').click()`);
      assert.equal(await page.ev(`document.getElementById('type-size-sample').style.getPropertyValue('--demo-ts')`), '1.22');

      // Theme switcher transitions cleanly
      await page.ev(`document.querySelector('.theme-tab[data-theme="musician"]').click()`);
      await sleep(80);
      assert.ok((await page.ev(`document.getElementById('theme-frame').getAttribute('src')`)).endsWith('themes/musician.html'));
      await page.ev(`document.querySelector('.theme-tab[data-theme="newspaper"]').click()`);
      await sleep(80);
      assert.ok((await page.ev(`document.getElementById('theme-frame').getAttribute('src')`)).endsWith('themes/newspaper.html'));

      // Footnote disclosure click mount & close unmount
      await page.ev(`document.querySelector('details[data-ai-disclosure="agent-index"] summary').click()`);
      await sleep(80);
      assert.equal(await page.ev(`document.querySelectorAll('details[data-ai-disclosure="agent-index"] [data-ai-mounted]').length`), 1);
      await page.ev(`document.querySelector('details[data-ai-disclosure="agent-index"] summary').click()`);
      await sleep(80);
      assert.equal(await page.ev(`document.querySelectorAll('[data-ai-mounted]').length`), 0);

      assert.deepEqual(page.errors, [], `unexpected browser errors (${phone ? 'phone' : 'desktop'})`);
      console.log('PASS site showcase', phone ? 'phone' : 'desktop');
    } finally {
      await page.close();
    }
  }

  // 5. Verify all 3 standalone themed websites and 3 isolated demos directly
  for (const [route, expr, expected] of [
    ['/themes/photographer.html', `document.querySelectorAll('.gallery-badge svg').length === 3 && !!window.PhotoViewer && !!window.HighlightToShare`, true],
    ['/themes/musician.html', `document.querySelectorAll('.ce-tracks li').length === 4 && !!window.AptikPlayback && !!window.HighlightToShare`, true],
    ['/themes/newspaper.html', `document.querySelectorAll('.cxo-n').length === 5 && !!window.HighlightToShare`, true],
    ['/demos/aptik.html', `document.querySelectorAll('.ce-tracks li').length === 4 && !!window.AptikPlayback`, true],
    ['/demos/network-graph.html', `document.querySelectorAll('.cxo-n').length === 7`, true],
    ['/demos/gestures.html', `document.querySelectorAll('section[data-page]').length === 3`, true],
  ]) {
    const p = await browser.page({ width: 1200, height: 800 });
    try {
      await p.nav(`${origin}${route}`, 400);
      assert.equal(await p.ev(expr), expected, `check failed on ${route}`);
      assert.deepEqual(p.errors, [], `unexpected errors on ${route}`);
      console.log('PASS site subpage', route);
    } finally {
      await p.close();
    }
  }
} finally {
  if (browser) await browser.close();
  if (server) server.close();
  fs.rmSync(tmpBase, { recursive: true, force: true });
}
