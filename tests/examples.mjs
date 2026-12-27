// Run each example outside the source tree with only the advertised files.
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, sleep } from '../apple/tools/web-player/tests/lib/chrome.mjs';

const browser = await launch();
async function run(example, files, check, phone = false) {
  const module = process.argv[1].split(/[\\/]/).at(-3);
  if (['web', 'network-graph', 'lesa'].includes(module) && !example.startsWith(module + '/')) return;
  const dir = mkdtempSync(join(tmpdir(), 'dev-kit-test-'));
  const src = new URL('../' + example, import.meta.url);
  const page = await browser.page(phone ? { width: 390, height: 844, mobile: true, touch: true } : { width: 1280, height: 800 });
  try {
    let html = readFileSync(src, 'utf8');
    for (const file of files) {
      copyFileSync(new URL(file, src), join(dir, basename(file)));
      html = html.replace(file, basename(file));
    }
    writeFileSync(join(dir, 'index.html'), html);
    await page.nav(pathToFileURL(join(dir, 'index.html')).href, 450);
    assert.equal(await page.ev('!!(window.SITE || window.SITE_CONNECTIONS || window.PTB || window.SITE_API || window.lucide)'), false);
    await check(page);
    assert.deepEqual(page.errors, []);
    console.log('PASS', example, phone ? 'phone' : 'desktop');
  } catch (error) {
    console.error(example, page.errors);
    throw error;
  } finally {
    await page.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  for (const phone of [false, true]) {
    await run('web/infinite-ui/photo-viewer/demo.html', ['photo-viewer.js', 'photo-viewer.css'], async b => {
      await b.ev("document.querySelector('.pic-link').click()");
      await sleep(280);
      assert.equal(await b.ev("document.querySelector('.pic-view.is-on .pv-title').textContent"), 'Salt Almanac');
      assert.equal(await b.ev("document.querySelector('.pic-view img').naturalWidth"), 600);
      await b.key('ArrowRight');
      await sleep(400);
      assert.equal(await b.ev("document.querySelector('.pv-title').textContent"), 'Mist Atlas');
      await b.key('Escape');
      assert.equal(await b.ev("!!document.querySelector('.pic-view.is-on')"), false);
    }, phone);
    await run('web/infinite-ui/gestures/demo.html', ['gestures.js', 'gestures.css'], async b => {
      await b.ev("document.querySelector('.nav-toggle').click()");
      assert.equal(await b.ev("getComputedStyle(document.querySelector('nav')).display"), 'block');
      await b.key('Escape');
      await b.ev("document.querySelector('.next-runway .nr-arrow').click()");
      await sleep(1650);
      assert.equal(await b.ev("document.querySelector('[data-page].is-active').dataset.page"), 'mist');
      // Forward snap from page 2 must keep the Previous runway off-screen instead of teleporting it into view.
      await b.ev("document.querySelector('footer.site').scrollIntoView({ behavior: 'instant', block: 'end' })");
      await b.ev("document.querySelector('.next-runway .nr-arrow').click()");
      await sleep(400);
      assert.equal(await b.ev("document.querySelector('.prev-runway').getBoundingClientRect().bottom <= 0"), true);
      await sleep(1300);
      assert.equal(await b.ev("document.querySelector('[data-page].is-active').dataset.page"), 'salt');
      await b.ev("document.querySelector('.next-runway .nr-arrow').click()");
      await sleep(1650);
      assert.equal(await b.ev("document.querySelector('[data-page].is-active').dataset.page"), 'mist');
      await b.ev("document.querySelector('.prev-runway .nr-arrow').click()");
      await sleep(1650);
      assert.equal(await b.ev("document.querySelector('[data-page].is-active').dataset.page"), 'salt');
    }, phone);
    await run('web/type-size/demo.html', ['type-size.css'], async b => {
      assert.equal(await b.ev('parseFloat(getComputedStyle(document.documentElement).fontSize)'), phone ? 16.96 : 16);
    }, phone);
    await run('web/ai-disclosure/demo.html', ['ai-disclosure.js'], async b => {
      // Initial load: zero mounted bodies, zero prompt text in DOM, hidden toggle refuses to mount.
      const init = await b.ev(`(() => {
        const d = document.querySelector('details[data-ai-disclosure="catalog"]');
        const f = document.querySelector('[data-ai-fold="salt-map"]');
        return {
          mounted: document.querySelectorAll('[data-ai-mounted]').length,
          prompts: document.querySelectorAll('.ai-prompt, .ai-explain').length,
          open: d.open,
          expanded: f.querySelector('.fold-toggle').getAttribute('aria-expanded'),
          hasText: [...document.querySelectorAll('section')].some(s => s.textContent.includes('Ferry Press Salt Map')),
        };
      })()`);
      assert.deepEqual(init, { mounted: 0, prompts: 0, open: false, expanded: 'false', hasText: false });

      // Attempting to open a control inside a display:none section refuses to mount.
      await b.ev("document.querySelector('[data-ai-fold=\"salt-map\"] .fold-toggle').click()");
      const hiddenFold = await b.ev("({ mounted: document.querySelectorAll('[data-ai-mounted]').length, expanded: document.querySelector('[data-ai-fold=\"salt-map\"] .fold-toggle').getAttribute('aria-expanded') })");
      assert.deepEqual(hiddenFold, { mounted: 0, expanded: 'false' });

      await b.ev("(() => { const d = document.querySelector('details[data-ai-disclosure=\"catalog\"]'); d.open = true; })()");
      await sleep(80);
      const programmaticVisible = await b.ev("(() => { const d = document.querySelector('details[data-ai-disclosure=\"catalog\"]'); return { open: d.open, mounted: d.querySelectorAll('[data-ai-mounted]').length }; })()");
      assert.deepEqual(programmaticVisible, { open: false, mounted: 0 });

      // Clicking an interactive descendant inside <summary> or a prevented summary click must not arm programmatic open.
      await b.ev(`(() => {
        const s = document.querySelector('details[data-ai-disclosure="catalog"] summary');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'inner-btn';
        btn.textContent = 'Info';
        s.appendChild(btn);
        btn.click();
      })()`);
      await sleep(60);
      await b.ev("document.querySelector('details[data-ai-disclosure=\"catalog\"]').open = true");
      await sleep(80);
      const afterInnerBtn = await b.ev("(() => { const d = document.querySelector('details[data-ai-disclosure=\"catalog\"]'); d.querySelector('.inner-btn')?.remove(); return { open: d.open, mounted: d.querySelectorAll('[data-ai-mounted]').length }; })()");
      assert.deepEqual(afterInnerBtn, { open: false, mounted: 0 });

      await b.ev(`(() => {
        const s = document.querySelector('details[data-ai-disclosure="catalog"] summary');
        s.addEventListener('click', e => e.preventDefault(), { once: true });
        s.click();
      })()`);
      await sleep(60);
      await b.ev("document.querySelector('details[data-ai-disclosure=\"catalog\"]').open = true");
      await sleep(80);
      const afterPrevented = await b.ev("(() => { const d = document.querySelector('details[data-ai-disclosure=\"catalog\"]'); return { open: d.open, mounted: d.querySelectorAll('[data-ai-mounted]').length }; })()");
      assert.deepEqual(afterPrevented, { open: false, mounted: 0 });

      // A document click listener registered after install() that cancels default followed synchronously by details.open = true must not mount.
      await b.ev(`(() => {
        const d = document.querySelector('details[data-ai-disclosure="catalog"]');
        const s = d.querySelector('summary');
        const cancel = e => e.preventDefault();
        document.addEventListener('click', cancel, { once: true });
        s.click();
        d.open = true;
      })()`);
      await sleep(80);
      const afterLateCancel = await b.ev("(() => { const d = document.querySelector('details[data-ai-disclosure=\"catalog\"]'); return { open: d.open, mounted: d.querySelectorAll('[data-ai-mounted]').length }; })()");
      assert.deepEqual(afterLateCancel, { open: false, mounted: 0 });

      await b.ev("(() => { const d = document.querySelector('details[data-ai-disclosure=\"catalog\"]'); d.hidden = true; d.open = true; })()");
      await sleep(80);
      const hiddenDetails = await b.ev("(() => { const d = document.querySelector('details[data-ai-disclosure=\"catalog\"]'); const r = { open: d.open, mounted: d.querySelectorAll('[data-ai-mounted]').length }; d.hidden = false; return r; })()");
      assert.deepEqual(hiddenDetails, { open: false, mounted: 0 });

      // Click summary on visible page mounts, close unmounts, keyboard Enter and Space mount.
      await b.ev("document.querySelector('details[data-ai-disclosure=\"catalog\"] summary').click()");
      await sleep(80);
      assert.equal(await b.ev("document.querySelectorAll('details[data-ai-disclosure=\"catalog\"] [data-ai-mounted]').length"), 1);
      assert.equal(await b.ev("document.querySelector('details[data-ai-disclosure=\"catalog\"]').textContent.includes('catalog.json')"), true);
      await b.ev("document.querySelector('details[data-ai-disclosure=\"catalog\"] summary').click()");
      await sleep(80);
      assert.equal(await b.ev("document.querySelectorAll('[data-ai-mounted]').length"), 0);
      await b.ev("document.querySelector('details[data-ai-disclosure=\"catalog\"] summary').focus()");
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await sleep(80);
      assert.equal(await b.ev("document.querySelectorAll('details[data-ai-disclosure=\"catalog\"] [data-ai-mounted]').length"), 1);
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      await sleep(80);
      assert.equal(await b.ev("document.querySelectorAll('[data-ai-mounted]').length"), 0);
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      await sleep(80);
      assert.equal(await b.ev("document.querySelectorAll('details[data-ai-disclosure=\"catalog\"] [data-ai-mounted]').length"), 1);

      // Route switch unmounts catalog disclosure; tools fold starts empty.
      await b.ev("location.hash = '#tools'");
      await sleep(80);
      assert.equal(await b.ev("document.querySelectorAll('[data-ai-mounted]').length"), 0);
      assert.equal(await b.ev("document.querySelector('details[data-ai-disclosure=\"catalog\"]').open"), false);

      // Hidden toggle button inside visible fold must refuse to mount.
      const hiddenBtn = await b.ev(`(() => {
        const btn = document.querySelector('[data-ai-fold="salt-map"] .fold-toggle');
        btn.hidden = true;
        btn.click();
        const r = { mounted: document.querySelectorAll('[data-ai-mounted]').length, expanded: btn.getAttribute('aria-expanded') };
        btn.hidden = false;
        return r;
      })()`);
      assert.deepEqual(hiddenBtn, { mounted: 0, expanded: 'false' });

      // Click opens fold, mounts explain, prompt, copy button, and guide link.
      await b.ev("document.querySelector('[data-ai-fold=\"salt-map\"] .fold-toggle').click()");
      const openState = await b.ev(`(() => ({
        expanded: document.querySelector('[data-ai-fold="salt-map"] .fold-toggle').getAttribute('aria-expanded'),
        explain: !!document.querySelector('.ai-explain'),
        prompt: document.querySelector('.ai-prompt')?.textContent || '',
        copyText: document.querySelector('.ai-copy')?.textContent || '',
        guideHref: document.querySelector('.ai-guide')?.getAttribute('href') || '',
      }))()`);
      assert.equal(openState.expanded, 'true');
      assert.equal(openState.explain, true);
      assert.equal(openState.prompt.includes('Ferry Press Salt Map'), true);
      assert.equal(openState.copyText, 'Copy prompt to send to your AI');
      assert.equal(openState.guideHref, 'https://example.com/use/salt-map.md');

      // Clipboard success path.
      const copied = await b.ev(`(async () => {
        const out = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => out.push(t) } });
        document.querySelector('.ai-copy').click();
        await Promise.resolve();
        await Promise.resolve();
        return { out, label: document.querySelector('.ai-copy').textContent };
      })()`);
      assert.equal(copied.out.length, 1);
      assert.equal(copied.out[0].includes('Ferry Press Salt Map'), true);
      assert.equal(copied.label, 'Copied: paste into your AI');

      // Clipboard failure fallback uses window.prompt.
      const fallback = await b.ev(`(async () => {
        let seen = null;
        window.prompt = (title, text) => { seen = { title, text }; };
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
        document.querySelector('.ai-copy').click();
        await Promise.resolve();
        await Promise.resolve();
        return seen;
      })()`);
      assert.equal(fallback.title, 'Copy this prompt to send to your AI');
      assert.equal(fallback.text.includes('Ferry Press Salt Map'), true);

      // Stale async clipboard rejection after closing the fold must not call window.prompt.
      const staleFallback = await b.ev(`(async () => {
        let called = false;
        let rejectCopy;
        window.prompt = () => { called = true; };
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => new Promise((_, rej) => { rejectCopy = rej; }) } });
        document.querySelector('.ai-copy').click();
        document.querySelector('[data-ai-fold="salt-map"] .fold-toggle').click();
        rejectCopy(new Error('late denial'));
        await Promise.resolve();
        await Promise.resolve();
        return { called, mounted: document.querySelectorAll('[data-ai-mounted]').length };
      })()`);
      assert.deepEqual(staleFallback, { called: false, mounted: 0 });

      // Click closes and removes body; Enter reopens; route exit unmounts.
      await b.ev("document.querySelector('[data-ai-fold=\"salt-map\"] .fold-toggle').focus()");
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await sleep(80);
      assert.equal(await b.ev("document.querySelectorAll('.ai-prompt').length"), 1);
      await b.ev("location.hash = '#catalog'");
      await sleep(80);
      assert.equal(await b.ev("document.querySelectorAll('[data-ai-mounted]').length"), 0);
      assert.equal(await b.ev("document.querySelector('[data-ai-fold=\"salt-map\"] .fold-toggle').getAttribute('aria-expanded')"), 'false');
    }, phone);
    await run('web/connect-mcp/demo.html', ['connect-mcp.js', 'connect-mcp.css'], async b => {
      const init = await b.ev(`(() => ({
        caps: document.querySelectorAll('.cmcp-cap').length,
        tabs: document.querySelectorAll('.cmcp-tab').length,
        activeCap: window.__connectDemo.getState().capabilityId,
        activeClient: window.__connectDemo.getState().clientId,
        endpointBoxHidden: document.querySelector('.cmcp-endpoint-box').hidden,
        endpoint: document.querySelector('.cmcp-endpoint-footer .cmcp-code-text').textContent,
        tools: document.querySelector('.cmcp-tools').textContent,
        hasVendorLock: /claude\\.ai\\/new|chatgpt\\.com\\/\\?q=/.test(document.body.innerHTML),
      }))()`);
      assert.deepEqual(init, {
        caps: 2,
        tabs: 7,
        activeCap: 'explore',
        activeClient: 'claude',
        endpointBoxHidden: true,
        endpoint: 'https://harbor-atlas.example/mcp',
        tools: 'Tools: search_archive · get_log · list_connections',
        hasVendorLock: false,
      });

      // Keyboard navigation across all 7 tabs: chat/app tabs (Claude/ChatGPT/Gemini/Grok Bot) hide bottom MCP Endpoint; coding agents (Grok Build/VS Code/CLI) show it.
      await b.ev("document.querySelector('.cmcp-tab[data-cmcp-client=\"claude\"]').focus()");
      await b.key('ArrowRight');
      assert.equal(await b.ev("window.__connectDemo.getState().clientId"), 'chatgpt');
      assert.equal(await b.ev("document.querySelector('.cmcp-tab[data-cmcp-client=\"chatgpt\"]').getAttribute('aria-selected')"), 'true');
      assert.equal(await b.ev("document.querySelector('.cmcp-endpoint-box').hidden"), true);
      await b.key('ArrowRight');
      assert.equal(await b.ev("window.__connectDemo.getState().clientId"), 'gemini');
      assert.equal(await b.ev("document.querySelector('.cmcp-endpoint-box').hidden"), true);
      await b.key('ArrowRight');
      assert.equal(await b.ev("window.__connectDemo.getState().clientId"), 'grok-bot');
      assert.equal(await b.ev("document.querySelector('.cmcp-endpoint-box').hidden"), true);
      await b.key('ArrowRight');
      assert.equal(await b.ev("window.__connectDemo.getState().clientId"), 'grok-build');
      assert.equal(await b.ev("document.querySelector('.cmcp-endpoint-box').hidden"), false);
      assert.equal(await b.ev("!!document.querySelector('[data-cmcp-panel=\"grok-build\"] a[href=\"https://grok.com/product/build\"]')"), true);
      await b.key('ArrowRight');
      assert.equal(await b.ev("window.__connectDemo.getState().clientId"), 'vscode');
      assert.equal(await b.ev("document.querySelector('.cmcp-endpoint-box').hidden"), false);
      assert.equal(await b.ev("(() => { const j = JSON.parse(document.querySelector('[data-cmcp-panel=\"vscode\"] .cmcp-code-text').textContent); return Boolean(j.servers && !j.mcpServers); })()"), true);
      assert.equal(await b.ev("getComputedStyle(document.querySelector('.cmcp-tools')).marginTop"), '0px');
      await b.key('End');
      assert.equal(await b.ev("window.__connectDemo.getState().clientId"), 'cli');
      assert.equal(await b.ev("document.querySelector('.cmcp-endpoint-box').hidden"), false);
      assert.equal(await b.ev("document.querySelector('[data-cmcp-panel=\"cli\"] .cmcp-code-text').textContent.includes(\"harbor-atlas 'https://harbor-atlas.example/mcp'\")"), true);
      await b.key('Home');
      assert.equal(await b.ev("window.__connectDemo.getState().clientId"), 'claude');
      assert.equal(await b.ev("document.querySelector('.cmcp-endpoint-box').hidden"), true);

      // Switch capability to 'ask' via card button and verify tab + footer update live.
      await b.ev("document.querySelector('[data-cmcp-cap=\"ask\"] .cmcp-cap-pick').click()");
      const afterAsk = await b.ev(`(() => ({
        state: window.__connectDemo.getState(),
        endpoint: document.querySelector('.cmcp-endpoint-footer .cmcp-code-text').textContent,
        cliCmd: document.querySelector('[data-cmcp-panel="cli"] .cmcp-code-text').textContent,
        tools: document.querySelector('.cmcp-tools').textContent,
      }))()`);
      assert.deepEqual(afterAsk.state, { capabilityId: 'ask', clientId: 'claude' });
      assert.equal(afterAsk.endpoint, 'https://harbor-atlas.example/ask/mcp');
      assert.equal(afterAsk.cliCmd.includes("ask-harbor-atlas 'https://harbor-atlas.example/ask/mcp'"), true);
      assert.equal(afterAsk.tools, 'Tools: about_editor · ask_editor · check_answer. Every submission returns a shareable link.');

      // Hash navigation switches back to 'explore', then select CLI tab so bottom MCP Endpoint box is visible for copy tests.
      await b.ev("location.hash = '#explore'");
      await sleep(60);
      assert.equal(await b.ev("window.__connectDemo.getState().capabilityId"), 'explore');
      await b.ev("document.querySelector('.cmcp-tab[data-cmcp-client=\"cli\"]').click()");
      assert.equal(await b.ev("document.querySelector('.cmcp-endpoint-box').hidden"), false);

      // Confirmed clipboard write sets is-copied and announces copy.
      const copySuccess = await b.ev(`(async () => {
        let written = null;
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (v) => { written = v; return Promise.resolve(); } } });
        const btn = document.querySelector('.cmcp-endpoint-footer .cmcp-copy-btn');
        btn.click();
        await new Promise(r => setTimeout(r, 30));
        return { written, copiedClass: btn.classList.contains('is-copied'), live: document.querySelector('.cmcp-sr').textContent };
      })()`);
      assert.deepEqual(copySuccess, {
        written: 'https://harbor-atlas.example/mcp',
        copiedClass: true,
        live: 'Copied to clipboard',
      });

      // Same-button rejection within 1.5s of prior success clears copied state/label before fallback prompt.
      const copyFallback = await b.ev(`(async () => {
        let prompted = null;
        window.prompt = (_msg, val) => { prompted = val; return null; };
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
        const btn = document.querySelector('.cmcp-endpoint-footer .cmcp-copy-btn');
        btn.click();
        await new Promise(r => setTimeout(r, 30));
        return {
          prompted,
          copiedClass: btn.classList.contains('is-copied'),
          ariaLabel: btn.getAttribute('aria-label'),
          live: document.querySelector('.cmcp-sr').textContent,
        };
      })()`);
      assert.deepEqual(copyFallback, {
        prompted: 'https://harbor-atlas.example/mcp',
        copiedClass: false,
        ariaLabel: 'Copy MCP endpoint',
        live: '',
      });

      // Delayed clipboard rejection after destroy() must NOT open a stale prompt.
      const stalePrompt = await b.ev(`(async () => {
        let prompted = false;
        let rejectCopy;
        window.prompt = () => { prompted = true; };
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => new Promise((_, rej) => { rejectCopy = rej; }) } });
        document.querySelector('.cmcp-endpoint-footer .cmcp-copy-btn').click();
        window.__connectDemo.destroy();
        rejectCopy(new Error('late denial'));
        await Promise.resolve();
        await Promise.resolve();
        return { prompted, remaining: document.querySelectorAll('.cmcp').length };
      })()`);
      assert.deepEqual(stalePrompt, { prompted: false, remaining: 0 });

      // Security & edge cases: unique ARIA IDs for colliding slugs, backslash href rejected, & shell-quoted, invalid endpoint rejected.
      const edgeChecks = await b.ev(`(() => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        let invalidRejected = false;
        try {
          ConnectMcp.install(host, { capabilities: [{ id: 'bad', endpoint: 'javascript:alert(1)' }] });
        } catch { invalidRejected = true; }
        const ctrl = ConnectMcp.install(host, {
          capabilities: [{
            id: 'q',
            title: 'Query Test',
            endpoint: 'https://harbor-atlas.example/mcp?a=1&b=2',
            action: { label: 'Bad', href: '/\\\\evil.example' },
          }],
          clients: [
            { id: 'my_client', label: 'A', render: (c) => ({ steps: [['ok']], blocks: [{ label: 'URL', value: c.endpoint }] }) },
            { id: 'my-client', label: 'B', render: (c) => ({ steps: [['ok']], blocks: [{ label: 'URL', value: c.endpoint }] }) },
          ],
        });
        const tabIds = [...host.querySelectorAll('.cmcp-tab')].map(el => el.id);
        const panelIds = [...host.querySelectorAll('.cmcp-panel')].map(el => el.id);
        const badLinks = host.querySelectorAll('a.cmcp-link').length;
        ctrl.destroy();
        const cliHost = ConnectMcp.install(host, {
          capabilities: [{ id: 'q', endpoint: 'https://harbor-atlas.example/mcp?a=1&b=2', mcpName: 'harbor' }],
        });
        const noToolsHiddenOnClaude = host.querySelector('.cmcp-endpoint-footer').offsetHeight === 0;
        cliHost.selectClient('cli');
        const noToolsEmptyWrapHidden = getComputedStyle(host.querySelector('.cmcp-tools-wrap')).display === 'none';
        const cliQuoted = host.querySelector('[data-cmcp-panel="cli"] .cmcp-code-text').textContent.includes("'https://harbor-atlas.example/mcp?a=1&b=2'");
        cliHost.destroy();
        const hiddenSummary = ConnectMcp.install(host, {
          capabilities: [{ id: 'q', endpoint: 'https://harbor-atlas.example/mcp', tools: ['ping'] }],
          showEndpointSummary: false,
        });
        const summaryDisabledHeight = host.querySelector('.cmcp-endpoint-footer').offsetHeight;
        hiddenSummary.destroy();
        host.remove();
        return {
          invalidRejected,
          uniqueTabIds: new Set(tabIds).size === 2,
          uniquePanelIds: new Set(panelIds).size === 2,
          badLinks,
          cliQuoted,
          noToolsHiddenOnClaude,
          noToolsEmptyWrapHidden,
          summaryDisabledHeight,
        };
      })()`);
      assert.deepEqual(edgeChecks, {
        invalidRejected: true,
        uniqueTabIds: true,
        uniquePanelIds: true,
        badLinks: 0,
        cliQuoted: true,
        noToolsHiddenOnClaude: true,
        noToolsEmptyWrapHidden: true,
        summaryDisabledHeight: 0,
      });
    }, phone);
  }
  await run('web/gallery-badge/demo.html', ['gallery-badge.js', 'gallery-badge.css'], async b => {
    assert.equal(await b.ev("GalleryBadge.install(); document.querySelectorAll('.gallery-badge svg').length"), 2);
    assert.equal(await b.ev("document.querySelector('.gallery-badge').offsetWidth"), 34);
  });
  await run('lesa/demo.html', ['lesa-orb.js', 'lesa-orb.css'], async b => {
    assert.equal(await b.ev("document.querySelector('.hal-orb.is-on canvas').width > 0"), true);
    await b.ev("getSelection().selectAllChildren(document.querySelector('#mist p'))");
    await sleep(500);
    await b.ev("document.querySelector('.hal-orb').click()");
    await sleep(850);
    assert.equal(await b.ev("!!document.querySelector('.orb-sheet.on')"), true);
  });
  await run('network-graph/demo.html', ['network-graph.js'], async b => {
    assert.equal(await b.ev("document.querySelectorAll('.cxo-n').length"), 4);
    await b.ev("document.querySelector('[data-cxo-go=mara]').click()");
    assert.equal(await b.ev("document.querySelector('.cxo-name').textContent"), 'Mara Quill');
    assert.equal(await b.ev("!!document.querySelector('[data-cxo-go=salt]')"), true);
    await b.ev("const input = document.querySelector('.cxo-search input'); input.value = 'Mist'; input.dispatchEvent(new Event('input'))");
    await sleep(150);
    await b.ev("document.querySelector('.cxo-results [data-cxo-go=mist]').click()");
    assert.equal(await b.ev("document.querySelector('.cxo-name').textContent"), 'Mist Atlas');
    for (const invalid of [[], [{ id: 'a', label: 'A', links: [{ to: 'missing', label: 'knows' }] }],
      [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }]]) {
      assert.equal(await b.ev('(() => { try { NetworkGraph.fromJSON(' + JSON.stringify(invalid) + '); return false } catch { return true } })()'), true);
    }
  });
  await run('web/highlight-to-share/example.html', ['highlight-to-share.js'], async b => {
    await b.ev("getSelection().selectAllChildren(document.querySelector('#dawn p'))");
    await sleep(500);
    assert.equal(await b.ev("!!document.querySelector('.hts-pop.is-shown')"), true);
  });
} finally {
  await browser.close();
}
