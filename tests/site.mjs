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
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let full = path.resolve(rootDir, rel);
      if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
        rel = path.join(rel, 'index.html');
        full = path.resolve(rootDir, rel);
      }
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
  // 1. Safe --out guard: exercise pure guard directly for repo paths and disposable fixtures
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

  // 3. Static-only agent discovery validation (zero false /mcp claims)
  const apiJson = JSON.parse(fs.readFileSync(path.join(distA, 'api.json'), 'utf8'));
  assert.equal(apiJson.discovery.api, '/api.json');
  assert.equal('mcp' in apiJson.discovery, false, 'static showcase must not advertise /mcp in discovery');
  assert.equal('mcp' in apiJson, false, 'static showcase must not advertise mcp block');
  assert.ok(fs.existsSync(path.join(distA, 'connections.md')), 'connections.md must be generated');
  assert.equal(fs.readFileSync(path.join(distA, 'connections.md'), 'utf8').includes('/mcp'), false, 'static connections.md must not advertise /mcp');
  assert.ok(fs.existsSync(path.join(distA, 'data/connections-summary.json')), 'connections-summary.json must be generated');
  assert.ok(fs.readFileSync(path.join(distA, 'llms.txt'), 'utf8').includes('/catalog.json'));

  // 4. Static AI disclosure verification on every HTML file in the built showcase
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
  checkAiDisclosures({
    root: distA,
    html: 'aptik/index.html',
    scanFiles: ['aptik/aptik-docs.js'],
  });

  // 5. Browser tests over loopback HTTP on desktop and phone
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

      // Verify 5-act section order: intro -> three-websites -> features -> recipes -> for-developers
      const sectionOrder = await page.ev(`[...document.querySelectorAll('main > section')].map(s => s.id)`);
      assert.deepEqual(sectionOrder, ['intro', 'three-websites', 'features', 'recipes', 'for-developers']);

      // Initial state: 18 features in DOM (1 visible at a time), 6 goal tabs, 7 recipes, 18 developer rows, zero mounted prompts
      const init = await page.ev(`(() => ({
        features: document.querySelectorAll('.feature-stage').length,
        visibleFeatures: [...document.querySelectorAll('.feature-stage')].filter(c => !c.hidden && getComputedStyle(c).display !== 'none').length,
        goalTabs: document.querySelectorAll('.goal-tab').length,
        recipes: document.querySelectorAll('.recipe-card').length,
        devRows: document.querySelectorAll('.dev-row').length,
        triggers: document.querySelectorAll('[data-ai-fold] .fold-toggle').length,
        expanded: [...document.querySelectorAll('[data-ai-fold] .fold-toggle')].filter(b => b.getAttribute('aria-expanded') === 'true').length,
        mounted: document.querySelectorAll('[data-ai-mounted], .ai-prompt, .ai-explain').length,
        badges: document.querySelectorAll('.gallery-badge svg').length,
        aptikTracks: document.querySelectorAll('#showcase-aptik-albums .ce-tracks li').length,
      }))()`);
      assert.deepEqual(init, {
        features: 18,
        visibleFeatures: 1,
        goalTabs: 6,
        recipes: 7,
        devRows: 18,
        triggers: 26, // 1 hero + 18 features + 7 recipes
        expanded: 0,
        mounted: 0,
        badges: 3, // 3 plates in gallery-badge panel
        aptikTracks: 4, // Live Aptik player mounted directly on showcase
      });

      // Open explicit "Copy AI prompt" button for Highlight to Share, verify content + clipboard copy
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

      // Switching goal tab + keyboard navigation: focus stays on tabs/pills, ARIA linkage valid
      const kbdGoal = await page.ev(`(() => {
        const first = document.querySelector('.goal-tab[data-goal-tab="reading-sharing"]');
        first.focus();
        first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        const active = document.activeElement;
        const panelId = active?.getAttribute('aria-controls');
        const panel = panelId ? document.getElementById(panelId) : null;
        return {
          focusedGoal: active?.dataset?.goalTab,
          panelVisible: !!panel && !panel.hidden,
          panelLabelledBy: panel?.getAttribute('aria-labelledby'),
        };
      })()`);
      assert.deepEqual(kbdGoal, {
        focusedGoal: 'photos-galleries',
        panelVisible: true,
        panelLabelledBy: 'pill-photo-viewer',
      });

      const kbdPill = await page.ev(`(() => {
        const p = document.querySelector('.feature-pill[data-feature-pill="photo-viewer"]');
        p.focus();
        p.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        const next = document.activeElement;
        return {
          focusedPill: next?.dataset?.featurePill,
          selected: next?.getAttribute('aria-selected'),
          notBody: document.activeElement !== document.body,
        };
      })()`);
      assert.deepEqual(kbdPill, {
        focusedPill: 'gallery-badge',
        selected: 'true',
        notBody: true,
      });

      // Clicking a feature pill preserves focus (never drops to BODY)
      const clickPillFocus = await page.ev(`(() => {
        const p = document.querySelector('.feature-pill[data-feature-pill="photo-viewer"]');
        p.focus();
        p.click();
        return document.activeElement === p;
      })()`);
      assert.equal(clickPillFocus, true, 'clicking a feature pill must retain focus');

      // Open Connections goal tab -> mounts inline 8-node Network Graph and unmounts open AI prompts
      await page.ev(`document.querySelector('.goal-tab[data-goal-tab="connections"]').click()`);
      await sleep(120);
      const afterGoal = await page.ev(`({
        mounted: document.querySelectorAll('[data-ai-mounted]').length,
        activeId: [...document.querySelectorAll('.feature-stage')].find(s => !s.hidden)?.dataset.featureId,
        graphNodes: document.querySelectorAll('#showcase-network-graph .cxo-n').length,
      })`);
      assert.equal(afterGoal.mounted, 0);
      assert.equal(afterGoal.activeId, 'network-graph');
      assert.equal(afterGoal.graphNodes, 8, 'inline Network Graph must mount with 8 nodes when Connections opens');

      // Viewport overflow check on both desktop and phone (no horizontal overflow)
      const overflow = await page.ev(`({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })`);
      assert.ok(overflow.scrollWidth <= overflow.clientWidth, `horizontal overflow on ${phone ? 'phone' : 'desktop'}: ${JSON.stringify(overflow)}`);

      // Developer catalog readiness filter hides non-matching rows cleanly
      await page.ev(`document.querySelector('.filter-btn[data-filter="requires-server"]').click()`);
      const filtered = await page.ev(`({
        visibleAttr: [...document.querySelectorAll('.dev-row')].filter(r => !r.hidden).length,
        visibleRendered: [...document.querySelectorAll('.dev-row')].filter(r => getComputedStyle(r).display !== 'none' && r.getBoundingClientRect().height > 0).length,
      })`);
      assert.deepEqual(filtered, { visibleAttr: 4, visibleRendered: 4 });
      await page.ev(`document.querySelector('.filter-btn[data-filter="all"]').click()`);

      // Keyboard open + close on a recipe prompt
      await page.ev(`document.querySelector('[data-ai-fold="recipe-reader-corrections"] .fold-toggle').focus()`);
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await sleep(60);
      assert.equal(await page.ev(`document.querySelectorAll('[data-ai-fold="recipe-reader-corrections"] .ai-prompt').length`), 1);
      await page.ev(`document.querySelector('[data-ai-fold="recipe-reader-corrections"] .fold-toggle').click()`);
      assert.equal(await page.ev(`document.querySelectorAll('[data-ai-mounted]').length`), 0);

      // Header CTA reveal threshold: synchronized inert, pointer-events, and synchronous opacity: 1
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

      // Highlight to Share selection on hero passage + exact WIP header + fonts + cobalt mark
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

      // Toggle Lesa Web Orb inside Navigation -> Lēsa Web Orb, select text, tap orb -> action card opens
      await page.ev(`document.querySelector('.goal-tab[data-goal-tab="navigation"]').click()`);
      await page.ev(`document.querySelector('.feature-pill[data-feature-pill="lesa-web-orb"]').click()`);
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

      // Photo Viewer open & Escape close inside Photos & galleries
      await page.ev(`document.querySelector('.goal-tab[data-goal-tab="photos-galleries"]').click()`);
      await page.ev(`document.querySelector('#feature-photo-viewer .pic-link').click()`);
      await sleep(250);
      assert.equal(await page.ev(`!!document.querySelector('.pic-view.is-on')`), true);
      await page.key('Escape');
      await sleep(120);
      assert.equal(await page.ev(`!!document.querySelector('.pic-view.is-on')`), false);

      // Type Size interactive control inside Reading & sharing -> Type Size
      await page.ev(`document.querySelector('.goal-tab[data-goal-tab="reading-sharing"]').click()`);
      await page.ev(`document.querySelector('.feature-pill[data-feature-pill="type-size"]').click()`);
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

      // Deep-link to a feature hash reveals it and scrolls it into view
      await page.nav(`${origin}/#feature-aptik-music-player`, 450);
      for (let i = 0; i < 40 && !(await page.ev('!!window.__kitShowcaseReady')); i++) await sleep(50);
      await sleep(300);
      const deepAptik = await page.ev(`(() => {
        const el = document.getElementById('feature-aptik-music-player');
        const r = el.getBoundingClientRect();
        return { hidden: el.hidden, inView: r.top < window.innerHeight && r.bottom > 0 };
      })()`);
      assert.deepEqual(deepAptik, { hidden: false, inView: true }, 'deep link #feature-aptik-music-player must reveal and scroll into view');

      // Shared highlight link to a nested passage (#demo-lesa-passage) reveals its panel and marks the quote
      await page.nav(`${origin}/?hl=shortest+crossing#demo-lesa-passage`, 450);
      for (let i = 0; i < 40 && !(await page.ev('!!window.__kitShowcaseReady')); i++) await sleep(50);
      await sleep(450);
      const sharedLesa = await page.ev(`(() => {
        const stage = document.getElementById('feature-lesa-web-orb');
        const passage = document.getElementById('demo-lesa-passage');
        const mark = passage?.querySelector('mark.hts-hl');
        const r = passage.getBoundingClientRect();
        return {
          stageHidden: stage.hidden,
          markedText: mark?.textContent?.trim(),
          inView: r.top < window.innerHeight && r.bottom > 0,
        };
      })()`);
      assert.deepEqual(sharedLesa, {
        stageHidden: false,
        markedText: 'shortest crossing',
        inView: true,
      }, 'shared highlight link to nested #demo-lesa-passage must reveal panel, scroll into view, and highlight words');

      assert.deepEqual(page.errors, [], `unexpected browser errors (${phone ? 'phone' : 'desktop'})`);
      console.log('PASS site showcase', phone ? 'phone' : 'desktop');
    } finally {
      await page.close();
    }
  }

  // 6. Verify dedicated Aptik Player docs & live Constraint Playground page (/aptik/) on desktop and phone
  const centerOf = (pg, sel) => pg.ev(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => {
      const r = x.getBoundingClientRect();
      const cs = getComputedStyle(x);
      return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
    });
    if (!el) return null;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  const pointerActivate = async (pg, sel, phoneMode) => {
    const pt = await centerOf(pg, sel);
    assert.ok(pt, `expected visibly rendered element for ${sel}`);
    if (phoneMode) await pg.tap(pt.x, pt.y);
    else await pg.click(pt.x, pt.y);
    return pt;
  };
  const waitForText = async (pg, sel, pattern, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      const txt = await pg.ev(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`);
      if (pattern.test(txt)) return txt;
      await sleep(80);
    }
    return await pg.ev(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`);
  };

  for (const phone of [false, true]) {
    const p = await browser.page(phone ? { width: 390, height: 844, mobile: true, touch: true } : { width: 1280, height: 860 });
    try {
      await p.nav(`${origin}/aptik/`, 450);
      for (let i = 0; i < 40 && !(await p.ev('!!window.__aptikDocsReady')); i++) await sleep(50);
      assert.equal(await p.ev('!!window.__aptikDocsReady'), true, 'aptik docs page must initialize cleanly');

      const overflow = await p.ev(`({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })`);
      assert.ok(overflow.scrollWidth <= overflow.clientWidth, `horizontal overflow on /aptik/ (${phone ? 'phone' : 'desktop'}): ${JSON.stringify(overflow)}`);

      // Zero static mounted AI prompts and zero nested interactive controls
      assert.equal(await p.ev(`document.querySelectorAll('[data-ai-mounted], .ai-prompt, .ai-explain').length`), 0);
      assert.equal(await p.ev(`document.querySelectorAll('button button, button [role="button"]').length`), 0);

      // Generated Phone Handoff snippet actually calls WipHandoff.install() and returns a track-specific payload
      const snippetCheck = await p.ev(`(() => {
        const code = document.getElementById('ap-config-output')?.textContent || '';
        let installed = null;
        let sent = null;
        let captured = null;
        const fakeCtx = {
          entryId: 'works-first-light',
          workId: 'works-first-light',
          trackId: 'first-light-t1',
          trackIndex: 0,
          title: 'Morning',
          artist: 'Harbor Ensemble',
          video: false,
          capture: () => ({ active: true, workId: 'works-first-light', trackId: 'first-light-t2', trackIndex: 1, title: 'Low Sun', artist: 'Harbor Ensemble', wasPlaying: true, positionMs: 4200, resume: () => {} }),
        };
        const fakeLists = { renderCard() {}, previews: () => ({ albums: {}, songs: {} }) };
        let mountedOpts = null;
        const fakePlayer = { mount: o => { mountedOpts = o; } };
        const fakeHandoff = {
          install: cfg => { installed = cfg; },
          send: req => { sent = req; captured = req.capture(); },
        };
        const fn = new Function('AptikLists', 'AptikPlayer', 'WipHandoff', 'data', 'entry', 'document', code);
        fn(fakeLists, fakePlayer, fakeHandoff, { owner: 'Harbor Ensemble', albums: [] }, { id: 'works-first-light' }, { getElementById: () => ({}) });
        mountedOpts.handoff.onSend(fakeCtx);
        return {
          installed: !!(installed && installed.appId),
          hasPayload: !!(captured && captured.payload && captured.payload.v === 1),
          mediaId: captured && captured.payload && captured.payload.mediaId,
          title: captured && captured.title,
          subtitle: captured && captured.subtitle,
          positionMs: captured && captured.payload && captured.payload.positionMs,
          wasPlaying: captured && captured.wasPlaying,
          hasResume: typeof (captured && captured.resume) === 'function',
        };
      })()`);
      assert.deepEqual(snippetCheck, {
        installed: true,
        hasPayload: true,
        mediaId: 'first-light-t2',
        title: 'Low Sun',
        subtitle: 'Harbor Ensemble',
        positionMs: 4200,
        wasPlaying: true,
        hasResume: true,
      }, 'generated Phone Handoff snippet must install WipHandoff and capture live track identity and title atomically');

      // Toggle hamburger menu off and on
      await p.ev(`document.querySelector('[data-opt="menu"][data-val="false"]').click()`);
      assert.equal(await p.ev(`!!document.querySelector('#ap-playground-card .hm-list')`), false);
      await p.ev(`document.querySelector('[data-opt="menu"][data-val="true"]').click()`);
      assert.equal(await p.ev(`!!document.querySelector('#ap-playground-card .hm-list')`), true);

      // Toggle puller off and back on, then verify puller opens drawer without starting playback
      await p.ev(`document.querySelector('[data-opt="puller"][data-val="false"]').click()`);
      assert.equal(await p.ev(`!!document.querySelector('#ap-playground-card .ap-drawer-puller-hit')`), false);
      await p.ev(`document.querySelector('[data-opt="puller"][data-val="true"]').click()`);
      assert.equal(await p.ev(`document.querySelector('#ap-playground-card .ce-tray-drawer').hidden`), true);
      await p.ev(`document.querySelector('#ap-playground-card .ap-drawer-puller-hit').click()`);
      await sleep(80);
      assert.equal(await p.ev(`document.querySelector('#ap-playground-card .ce-tray-drawer').hidden`), false);
      assert.equal(await p.ev(`window.AptikPlayback.player.audio.paused`), true);

      // Visible tracks cap = 2 with overlay scroll thumb on scroll
      await p.ev(`document.querySelector('[data-opt="open"][data-val="true"]').click()`);
      await p.ev(`document.querySelector('[data-opt="tracks"][data-val="2"]').click()`);
      await sleep(120);
      const capState = await p.ev(`(() => {
        const ol = document.querySelector('#ap-playground-card ol.ce-tracks');
        ol.scrollTop = 20;
        ol.dispatchEvent(new Event('scroll'));
        const thumb = document.querySelector('#ap-playground-card .ap-scroll-thumb');
        return {
          capped: ol.classList.contains('ap-tracks-capped'),
          overflows: ol.scrollHeight > ol.clientHeight,
          thumbScrolling: !!(thumb && thumb.classList.contains('is-scrolling')),
          notesHidden: getComputedStyle(document.querySelector('#ap-playground-card .ce-release-tl')).display === 'none',
        };
      })()`);
      assert.deepEqual(capState, { capped: true, overflows: true, thumbScrolling: true, notesHidden: true });

      // Start track 2 with a real pointer click, verify it is playing, then toggle presentation options and verify track 2 stays connected & playing
      await pointerActivate(p, '#ap-playground-card ol.ce-tracks li:nth-child(2) .tp', phone);
      await sleep(350);
      const beforeToggles = await p.ev(`({ state: window.AptikPlayback.player.state(), paused: window.AptikPlayback.player.audio.paused, src: window.AptikPlayback.player.audio.src })`);
      await p.ev(`document.querySelector('[data-opt="notes"][data-val="true"]').click()`);
      await p.ev(`document.querySelector('[data-opt="tracks"][data-val="3"]').click()`);
      await p.ev(`document.querySelector('[data-opt="menu"][data-val="false"]').click()`);
      await p.ev(`document.querySelector('[data-opt="menu"][data-val="true"]').click()`);
      await p.ev(`document.querySelector('[data-opt="puller"][data-val="false"]').click()`);
      await p.ev(`document.querySelector('[data-opt="puller"][data-val="true"]').click()`);
      await p.ev(`document.querySelector('[data-opt="tray"][data-val="false"]').click()`);
      await p.ev(`document.querySelector('[data-opt="tray"][data-val="true"]').click()`);
      await sleep(120);
      const preserved = await p.ev(`(() => {
        const row2 = document.querySelectorAll('#ap-playground-card ol.ce-tracks li')[1];
        const st = window.AptikPlayback.player.state();
        return {
          rowConnected: !!(row2 && row2.isConnected),
          rowPlaying: !!(row2 && row2.classList.contains('is-playing')),
          idx: st && st.index,
          entryId: st && st.entryId,
          playing: !!(st && st.playing),
          notesVisible: getComputedStyle(document.querySelector('#ap-playground-card .ce-release-tl')).display !== 'none',
          cueHidden: document.querySelector('#ap-playground-card .ap-card-shell').classList.contains('is-cue-hidden'),
        };
      })()`);
      assert.equal(beforeToggles.paused, false, `track 2 must start playing before toggles: ${JSON.stringify(beforeToggles)}`);
      assert.deepEqual(preserved, {
        rowConnected: true,
        rowPlaying: true,
        idx: 1,
        entryId: 'works-first-light',
        playing: true,
        notesVisible: true,
        cueHidden: true,
      }, 'presentation toggles must preserve active track 2 playback');

      // Video card preset renders 16:9 thumbnail, camera pill, honest layout fixture caption, and configurable hoverPreview
      await p.ev(`document.querySelector('[data-opt="mode"][data-val="video"]').click()`);
      await sleep(120);
      await p.ev(`document.querySelector('[data-opt="hoverPreview"][data-val="false"]').click()`);
      const vidOffAttr = await p.ev(`document.querySelector('#ap-playground-card .ap-card-shell').dataset.hoverPreview || ''`);
      const vidOffCode = await p.ev(`document.getElementById('ap-config-output').textContent`);
      await p.ev(`document.querySelector('[data-opt="hoverPreview"][data-val="true"]').click()`);
      const vidState = await p.ev(`({
        wide: !!document.querySelector('#ap-playground-card .hm-art.is-wide'),
        drawer: !!document.querySelector('#ap-playground-card .ce-video-drawer'),
        cue: !!document.querySelector('#ap-playground-card .ap-media-pill'),
        hoverOn: document.querySelector('#ap-playground-card .ap-card-shell').dataset.hoverPreview === '1',
        honestBadge: /layout fixture/i.test(document.getElementById('ap-stage-badge')?.textContent || ''),
      })`);
      assert.equal(vidOffAttr, '');
      assert.ok(vidOffCode.includes('hoverPreview: false'));
      assert.deepEqual(vidState, { wide: true, drawer: true, cue: true, hoverOn: true, honestBadge: true });

      // Switching mode to Hosted single while Open=true opens the single's drawer to match snippet and control
      await p.ev(`document.querySelector('[data-opt="mode"][data-val="single"]').click()`);
      await sleep(100);
      assert.equal(await p.ev(`document.querySelector('#ap-playground-card .ce-tray-drawer').hidden`), false, 'switching to Hosted single while open=true must open its drawer');

      // Switch back to Album mode, verify shareWork toggle updates DOM and snippet cleanly
      await p.ev(`document.querySelector('[data-opt="mode"][data-val="album"]').click()`);
      await sleep(120);
      await p.ev(`document.querySelector('[data-opt="shareWork"][data-val="works-salt-roads"]').click()`);
      assert.equal(await p.ev(`document.querySelector('#ap-playground-card article').dataset.shareWork`), 'works-salt-roads');
      assert.ok((await p.ev(`document.getElementById('ap-config-output').textContent`)).includes("shareWork: 'works-salt-roads'"));
      await p.ev(`document.querySelector('[data-opt="shareWork"][data-val=""]').click()`);
      assert.equal(await p.ev(`document.querySelector('#ap-playground-card article').dataset.shareWork || ''`), '');
      await pointerActivate(p, '#ap-open-handoff-btn', phone);

      if (!phone) {
        const pop1 = await p.popup({ width: 440, height: 820 });
        assert.ok(pop1, 'desktop Phone Handoff walkthrough must open the real ?popout window');
        try {
          for (let i = 0; i < 40 && !(await pop1.ev(`!!document.querySelector('.p-sheet.is-ph.is-open')`)); i++) await sleep(60);
          await sleep(600);
          const popTrack1 = await pop1.ev(`document.querySelector('.p-sheet .ps-title')?.textContent || ''`);
          assert.match(popTrack1, /Low Sun/, 'pop-out must keep track 2 without resetting to track 1');
          await pointerActivate(pop1, '.p-sheet .ps-pmore', false);
          await sleep(250);
          await pointerActivate(pop1, '.p-sheet .ps-msend', false);
          await sleep(200);
          assert.equal(await pop1.ev(`(() => { const b = document.querySelector('.wph-backdrop'); return !!b && !b.hidden; })()`), true, '.wph-backdrop must exist and be visible');
          await pointerActivate(pop1, '[data-wph-action="start-pair"]', false);
          for (let i = 0; i < 40 && !(await pop1.ev(`!!document.querySelector('[data-wph-action="confirm-pair"]')`)); i++) await sleep(80);
          assert.match(await pop1.ev(`document.querySelector('.wph-code')?.textContent || ''`), /^\d{6}$/);
          await pointerActivate(pop1, '[data-wph-action="confirm-pair"]', false);
          assert.match(await waitForText(pop1, '#wph-title', /Playing on Demo iPhone/), /Playing on Demo iPhone/);
          await pointerActivate(pop1, '[data-wph-action="done"]', false);
          assert.deepEqual(pop1.errors, [], 'unexpected errors in desktop pop-out (Approve)');
        } finally {
          await pop1.close();
        }

        // Reload /aptik/, choose Decline, play track 2, open pop-out again, and send WITHOUT re-pairing
        await p.nav(`${origin}/aptik/`, 450);
        for (let i = 0; i < 40 && !(await p.ev('!!window.__aptikDocsReady')); i++) await sleep(50);
        await pointerActivate(p, '[data-opt="decision"][data-val="declined"]', false);
        await pointerActivate(p, '[data-opt="open"][data-val="true"]', false);
        await sleep(100);
        await pointerActivate(p, '#ap-playground-card ol.ce-tracks li:nth-child(2) .tp', false);
        await sleep(250);
        await pointerActivate(p, '#ap-open-handoff-btn', false);
        const pop2 = await p.popup({ width: 440, height: 820 });
        assert.ok(pop2, 'second desktop ?popout after reload must open');
        try {
          for (let i = 0; i < 40 && !(await pop2.ev(`!!document.querySelector('.p-sheet.is-ph.is-open')`)); i++) await sleep(60);
          await sleep(600);
          await pointerActivate(pop2, '.p-sheet .ps-pmore', false);
          await sleep(250);
          await pointerActivate(pop2, '.p-sheet .ps-msend', false);
          assert.match(await waitForText(pop2, '#wph-title', /Declined on iPhone/), /Declined on iPhone/, 'second send after reload must stay paired and verify Declined signature');
          await pointerActivate(pop2, '[data-wph-action="resume"]', false);
          await sleep(250);
          assert.equal(await p.ev(`window.AptikPlayback.player.audio.paused`), false, 'Resume here must resume playback after Declined');
          assert.deepEqual(pop2.errors, [], 'unexpected errors in desktop pop-out (Decline after reload)');
        } finally {
          await pop2.close();
        }

        // Verify toggling Handoff Off propagates to desktop ?popout (.ps-mphone stays hidden)
        await pointerActivate(p, '[data-opt="handoff"][data-val="false"]', false);
        await pointerActivate(p, '#ap-open-sheet-btn', false);
        const popOff = await p.popup({ width: 440, height: 820 });
        assert.ok(popOff, 'desktop ?popout with handoff off must open');
        try {
          for (let i = 0; i < 40 && !(await popOff.ev(`!!document.querySelector('.p-sheet.is-ph.is-open')`)); i++) await sleep(60);
          await sleep(600);
          assert.equal(await popOff.ev(`!!document.querySelector('.p-sheet .ps-mphone')?.hidden`), true, 'desktop ?popout must respect Handoff Off');
          assert.deepEqual(popOff.errors, [], 'unexpected errors in desktop pop-out (Handoff Off)');
        } finally {
          await popOff.close();
        }
        await pointerActivate(p, '[data-opt="handoff"][data-val="true"]', false);

        // Verify shareWork propagates to desktop ?popout (canonical share URL and self-exclusion) and deferred title displays captured track
        await pointerActivate(p, '[data-opt="decision"][data-val="approved"]', false);
        await pointerActivate(p, '[data-opt="shareWork"][data-val="works-salt-roads"]', false);
        await pointerActivate(p, '#ap-open-sheet-btn', false);
        const popSw = await p.popup({ width: 440, height: 820 });
        assert.ok(popSw, 'desktop ?popout with shareWork must open');
        try {
          for (let i = 0; i < 40 && !(await popSw.ev(`!!document.querySelector('.p-sheet.is-ph.is-open')`)); i++) await sleep(60);
          await sleep(600);
          await pointerActivate(popSw, '.p-sheet .ps-share', false);
          await sleep(200);
          const swCheck = await popSw.ev(`({
            shareHref: document.querySelector('.ps-smenu .ps-scopy')?.getAttribute('href') || '',
            recIds: [...document.querySelectorAll('.p-sheet .ps-albums .ps-acard')].map(c => c._id),
          })`);
          assert.match(swCheck.shareHref, /#works-salt-roads$/, 'desktop ?popout must share canonical shareWork URL');
          assert.equal(swCheck.recIds.includes('works-salt-roads'), false, 'desktop ?popout must exclude canonical shareWork from recommendations');
          // Live update while Share menu remains open must refresh the anchor href without reopening
          await pointerActivate(p, '[data-opt="shareWork"][data-val=""]', false);
          await sleep(250);
          const updatedShareHref = await popSw.ev(`document.querySelector('.ps-smenu.is-open .ps-scopy')?.getAttribute('href') || ''`);
          assert.match(updatedShareHref, /#works-first-light$/, 'open Share menu anchor must refresh live on shareWork change');
          // Verify deferred handoff confirmation displays the captured track title instead of the stale trigger title
          await popSw.ev(`window.WipHandoff.send({
            action: 'play',
            title: 'Morning',
            subtitle: 'Harbor Ensemble',
            capture: () => ({ wasPlaying: false, title: 'Low Sun', subtitle: 'Harbor Ensemble', payload: { v: 1, mediaId: 'first-light-t2', positionMs: 1200 } }),
          })`);
          assert.match(await waitForText(popSw, '.wph-lead', /Low Sun/), /Low Sun/, 'deferred confirmation must display captured track title');
          assert.deepEqual(popSw.errors, [], 'unexpected errors in desktop pop-out (shareWork & captured title)');
        } finally {
          await popSw.close();
        }

        // Verify ?popout resolves hosted single and video presets cleanly via findRow()
        for (const [query, expected] of [
          ['?popout&audio=../media/audio/tone-2.m4a&i=0', /Signal Lantern/],
          ['?popout&video=../media/audio/tone-1.m4a&entry=pg-studio-film&i=0', /Boatyard Session/],
        ]) {
          const pp = await browser.page({ width: 440, height: 820 });
          try {
            await pp.nav(`${origin}/aptik/${query}`, 500);
            for (let i = 0; i < 40 && !(await pp.ev(`!!document.querySelector('.p-sheet.is-open')`)); i++) await sleep(60);
            assert.match(await pp.ev(`document.querySelector('.p-sheet .ps-title')?.textContent || ''`), expected, `?popout ${query} must resolve via findRow()`);
            assert.deepEqual(pp.errors, [], `unexpected errors in standalone ${query}`);
          } finally {
            await pp.close();
          }
        }
      } else {
        for (let i = 0; i < 40 && !(await p.ev(`!!document.querySelector('.p-sheet.is-ph.is-open')`)); i++) await sleep(60);
        await sleep(600);
        const sheetTrack1 = await p.ev(`document.querySelector('.p-sheet .ps-title')?.textContent || ''`);
        assert.match(sheetTrack1, /Low Sun/, 'phone sheet must keep track 2 without resetting to track 1');
        await pointerActivate(p, '.p-sheet .ps-pmore', true);
        await sleep(250);
        await pointerActivate(p, '.p-sheet .ps-msend', true);
        await sleep(200);
        assert.equal(await p.ev(`(() => { const b = document.querySelector('.wph-backdrop'); return !!b && !b.hidden; })()`), true, '.wph-backdrop must exist and be visible');
        await pointerActivate(p, '[data-wph-action="start-pair"]', true);
        for (let i = 0; i < 40 && !(await p.ev(`!!document.querySelector('[data-wph-action="confirm-pair"]')`)); i++) await sleep(80);
        assert.match(await p.ev(`document.querySelector('.wph-code')?.textContent || ''`), /^\d{6}$/);
        await pointerActivate(p, '[data-wph-action="confirm-pair"]', true);
        assert.match(await waitForText(p, '#wph-title', /Playing on Demo iPhone/), /Playing on Demo iPhone/);
        await pointerActivate(p, '[data-wph-action="done"]', true);

        // Reload /aptik/, toggle Decline, play track 2, send again WITHOUT re-pairing, then Resume here
        await p.nav(`${origin}/aptik/`, 450);
        for (let i = 0; i < 40 && !(await p.ev('!!window.__aptikDocsReady')); i++) await sleep(50);
        await pointerActivate(p, '[data-opt="decision"][data-val="declined"]', true);
        await pointerActivate(p, '[data-opt="open"][data-val="true"]', true);
        await sleep(100);
        await pointerActivate(p, '#ap-playground-card ol.ce-tracks li:nth-child(2) .tp', true);
        await sleep(250);
        await pointerActivate(p, '#ap-open-handoff-btn', true);
        for (let i = 0; i < 40 && !(await p.ev(`!!document.querySelector('.p-sheet.is-ph.is-open')`)); i++) await sleep(60);
        await sleep(600);
        await pointerActivate(p, '.p-sheet .ps-pmore', true);
        await sleep(250);
        await pointerActivate(p, '.p-sheet .ps-msend', true);
        assert.match(await waitForText(p, '#wph-title', /Declined on iPhone/), /Declined on iPhone/, 'second phone send after reload must stay paired and verify Declined signature');
        await pointerActivate(p, '[data-wph-action="resume"]', true);
        await sleep(250);
        assert.equal(await p.ev(`window.AptikPlayback.player.audio.paused`), false, 'Resume here must resume playback after Declined on phone');
        await p.ev(`document.querySelector('.p-sheet .ps-down')?.click()`);
        await sleep(120);
      }

      // Click-to-mount AI prompt works cleanly on /aptik/
      await p.ev(`document.querySelector('[data-ai-fold="aptik-configured-prompt"] .fold-toggle').click()`);
      assert.equal(await p.ev(`document.querySelectorAll('.ai-prompt').length`), 1);
      assert.ok((await p.ev(`document.querySelector('.ai-prompt').textContent`)).includes('AptikLists.renderCard'));

      assert.deepEqual(p.errors, [], `unexpected errors on /aptik/ (${phone ? 'phone' : 'desktop'})`);
      console.log('PASS site /aptik/', phone ? 'phone' : 'desktop');
    } finally {
      await p.close();
    }
  }

  // 7. Verify all 3 standalone themed websites and 3 isolated demos directly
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
