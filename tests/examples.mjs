// Run each example outside the source tree with only the advertised files.
import assert from 'node:assert/strict';
import http from 'node:http';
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
  for (const phone of [false, true]) {
    await run('web/phone-handoff/demo.html', ['qr-svg.js', 'phone-handoff.js', 'phone-handoff.css'], async b => {
      const waitFor = async (expr, expected, tries = 40) => {
        let last;
        for (let i = 0; i < tries; i++) {
          last = await b.ev(expr);
          if (expected(last)) return last;
          await sleep(100);
        }
        return last;
      };
      const waitVisibleTitle = async (pred, label, tries = 40) => {
        const res = await waitFor(
          "({ hidden: document.querySelector('.wph-backdrop')?.hidden, title: (document.getElementById('wph-title') || {}).textContent || '' })",
          v => v && v.hidden === false && pred(v.title),
          tries
        );
        assert.equal(res && res.hidden === false && pred(res.title), true, `Expected visible title for ${label}, got ${JSON.stringify(res)}`);
        return res.title;
      };
      const waitVisibleCode = async (tries = 40) => {
        const res = await waitFor(
          "({ hidden: document.querySelector('.wph-backdrop')?.hidden, code: (document.querySelector('.wph-code') || {}).textContent || '' })",
          v => v && v.hidden === false && /^\d{6}$/.test(v.code),
          tries
        );
        assert.equal(res && res.hidden === false && /^\d{6}$/.test(res.code), true, `Expected visible 6-digit code, got ${JSON.stringify(res)}`);
        return res.code;
      };
      // Unpaired click opens connect modal with sibling native buttons (zero nested buttons) WITHOUT pausing playback.
      assert.equal(await b.ev("document.querySelectorAll('button button').length"), 0);
      assert.equal(await b.ev("window.__demo.isPlaying()"), true);
      await b.ev("document.getElementById('phone-btn').click()");
      const t1 = await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'initial connect');
      assert.equal(t1, 'Connect Harbor Player on iPhone');
      assert.equal(await b.ev("window.__demo.isPlaying()"), true);
      // Start pairing renders SVG QR and keeps focus inside dialog while transitioning to 6-digit matching code confirmation.
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').focus(); document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      assert.equal(await b.ev("document.querySelector('.wph-dialog').contains(document.activeElement)"), true);
      const code = await waitVisibleCode();
      assert.match(code, /^\d{6}$/);
      assert.equal(await b.ev("document.querySelector('.wph-dialog').contains(document.activeElement)"), true);
      // Confirm matching code completes pairing and sends the paused track -> signed decision verified.
      await b.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').focus(); document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      const t2 = await waitVisibleTitle(v => v === 'Playing on Demo iPhone', 'initial play');
      assert.equal(t2, 'Playing on Demo iPhone');
      assert.equal(await b.ev("document.querySelector('.wph-dialog').contains(document.activeElement)"), true);
      assert.equal(await b.ev("window.__demo.isPlaying()"), false);
      await b.ev("document.querySelector('[data-wph-action=\"done\"]').click()");
      await sleep(100);
      // Tampered decision is rejected (never reported as Playing or Declined blindly).
      await b.ev("window.__demo.setPlaying(true); window.__demo.setNextDecision('approved'); window.__demo.setTamperDecision(true)");
      await b.ev("document.getElementById('phone-btn').click()");
      const tTamper = await waitVisibleTitle(v => v === 'Response could not be verified', 'tampered decision');
      assert.equal(tTamper, 'Response could not be verified');
      await b.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(100);
      assert.equal(await b.ev("window.__demo.isPlaying()"), true);
      // Late approved response arriving after local expiry must render Request expired, never Playing.
      await b.ev(`(() => {
        window.__origDateNow = Date.now;
        window.__demo.setPlaying(true);
        window.__demo.setNextDecision('approved');
        window.__demo.setStatusDelayMs(350);
        document.getElementById('phone-btn').click();
        setTimeout(() => {
          const base = window.__origDateNow();
          Date.now = () => base + 95000;
        }, 120);
      })()`);
      const tExp = await waitVisibleTitle(v => v === 'Request expired' || v === 'Playing on Demo iPhone', 'late approval');
      await b.ev("if (window.__origDateNow) { Date.now = window.__origDateNow; delete window.__origDateNow; } window.__demo.setStatusDelayMs(0)");
      assert.equal(tExp, 'Request expired');
      await b.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(100);
      assert.equal(await b.ev("window.__demo.isPlaying()"), true);
      // Declined request signed by device key offers Resume here and restores playback.
      await b.ev("window.__demo.setNextDecision('declined')");
      await b.ev("document.getElementById('phone-btn').click()");
      const t3 = await waitVisibleTitle(v => v === 'Declined on iPhone', 'declined');
      assert.equal(t3, 'Declined on iPhone');
      await b.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(100);
      assert.equal(await b.ev("window.__demo.isPlaying()"), true);
      // Inactive track does NOT display a useless Resume here button on decline.
      await b.ev("window.__demo.setPlaying(false); window.__demo.setNextDecision('declined')");
      await b.ev("document.getElementById('phone-btn').click()");
      const t4 = await waitVisibleTitle(v => v === 'Declined on iPhone', 'inactive decline');
      assert.equal(t4, 'Declined on iPhone');
      assert.equal(await b.ev("!!document.querySelector('[data-wph-action=\"resume\"]')"), false);
      await b.ev("document.querySelector('.wph-close').click()");
      await sleep(100);
      // Stalled initial /v1/requests POST resolving past local expiry must render Request expired with Resume here.
      await b.ev(`(() => {
        window.__origDateNow = Date.now;
        window.__demo.setPlaying(true);
        window.__demo.setNextDecision('approved');
        window.__demo.setRequestDelayMs(250);
        document.getElementById('phone-btn').click();
        setTimeout(() => {
          const base = window.__origDateNow();
          Date.now = () => base + 95000;
        }, 50);
      })()`);
      const tSendExp = await waitVisibleTitle(v => v === 'Request expired' || v === 'Playing on Demo iPhone' || v === 'Could not send to phone', 'stalled POST expiry');
      await b.ev("if (window.__origDateNow) { Date.now = window.__origDateNow; delete window.__origDateNow; } window.__demo.setRequestDelayMs(0)");
      assert.equal(tSendExp, 'Request expired');
      assert.equal(await b.ev("!!document.querySelector('[data-wph-action=\"resume\"]')"), true);
      await b.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(100);
      assert.equal(await b.ev("window.__demo.isPlaying()"), true);
      // Aborted initial /v1/requests POST hitting deadline_exceeded in catch must render Request expired with Resume here.
      await b.ev("window.__demo.setPlaying(true); window.__demo.setAbortNextRequest(true)");
      await b.ev("document.getElementById('phone-btn').click()");
      const tSendAbort = await waitVisibleTitle(v => v === 'Request expired' || v === 'Could not send to phone', 'aborted POST');
      assert.equal(tSendAbort, 'Request expired');
      assert.equal(await b.ev("!!document.querySelector('[data-wph-action=\"resume\"]')"), true);
      await b.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(100);
      assert.equal(await b.ev("window.__demo.isPlaying()"), true);
      // Revoked-pair 403 during send() preserves Resume here when local playback was paused and restores playback.
      await b.ev("window.__demo.setPlaying(true); window.__demo.setRevokeNextRequest(true)");
      await b.ev("document.getElementById('phone-btn').click()");
      const tRev = await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'revoked 403');
      assert.equal(tRev, 'Connect Harbor Player on iPhone');
      assert.equal(await b.ev("!!document.querySelector('[data-wph-action=\"resume\"]')"), true);
      assert.equal(await b.ev("window.__demo.isPlaying()"), false);
      await b.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(100);
      assert.equal(await b.ev("window.__demo.isPlaying()"), true);
      // Escape during delayed /v1/pair/confirm must NOT reopen dialog, pause playback, or send /v1/requests,
      // while still persisting the confirmed pairing when no newer pairing replaces it.
      await b.ev("window.__demo.setPlaying(true); window.__demo.resetRequestCount(); window.__demo.holdNext('/v1/pair/confirm')");
      await b.ev("document.getElementById('phone-btn').click()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'solo dismiss connect');
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await b.ev("window.__demo.waitHeld('/v1/pair/confirm')");
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.ev("window.__demo.releaseHeld('/v1/pair/confirm')");
      await sleep(200);
      const afterDismiss = await b.ev("(async () => ({ hidden: document.querySelector('.wph-backdrop')?.hidden, playing: window.__demo.isPlaying(), requestCount: window.__demo.getRequestCount(), connected: (await WipHandoff.state()).connected }))()");
      assert.deepEqual(afterDismiss, { hidden: true, playing: true, requestCount: 0, connected: true });

      // Escape during delayed signing on a paired send must NOT dispatch /v1/requests after signing resolves.
      await b.ev(`(() => {
        window.__origSign = crypto.subtle.sign.bind(crypto.subtle);
        window.__signRelease = null;
        window.__signHeld = new Promise(r => { window.__signRelease = r; });
        crypto.subtle.sign = async (...args) => {
          await window.__signHeld;
          return window.__origSign(...args);
        };
        window.__demo.setPlaying(true);
        window.__demo.resetRequestCount();
        document.getElementById('phone-btn').click();
      })()`);
      await waitVisibleTitle(v => v.startsWith('Sending to '), 'delayed signing');
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.ev("window.__signRelease();");
      await sleep(150);
      const afterSignEscape = await b.ev(`(() => {
        crypto.subtle.sign = window.__origSign;
        delete window.__origSign; delete window.__signRelease; delete window.__signHeld;
        return { hidden: document.querySelector('.wph-backdrop')?.hidden, requestCount: window.__demo.getRequestCount() };
      })()`);
      assert.deepEqual(afterSignEscape, { hidden: true, requestCount: 0 });

      // Disconnect racing with a held /v1/requests/status poll and held /v1/pair/revoke must not throw or revert UI,
      // and must allow immediate Resume here while revoke is still pending.
      await b.ev("window.__demo.setPlaying(true); window.__demo.holdNext('/v1/requests/status'); window.__demo.holdNext('/v1/pair/revoke'); document.getElementById('phone-btn').click()");
      await b.ev("window.__demo.waitHeld('/v1/requests/status')");
      await b.ev("document.querySelector('[data-wph-action=\"disconnect\"]').click()");
      await b.ev("window.__demo.waitHeld('/v1/pair/revoke')");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'disconnect during poll and held revoke');
      const afterDiscRace = await b.ev("(async () => ({ title: (document.getElementById('wph-title') || {}).textContent || '', connected: (await WipHandoff.state()).connected, hasResume: !!document.querySelector('[data-wph-action=\"resume\"]') }))()");
      assert.deepEqual(afterDiscRace, { title: 'Connect Harbor Player on iPhone', connected: false, hasResume: true });
      await b.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(80);
      assert.deepEqual(await b.ev("({ hidden: document.querySelector('.wph-backdrop')?.hidden, playing: window.__demo.isPlaying() })"), { hidden: true, playing: true });
      await b.ev("window.__demo.releaseHeld('/v1/pair/revoke'); window.__demo.releaseHeld('/v1/requests/status')");
      await sleep(100);
      assert.equal(await b.ev("(async () => (await WipHandoff.state()).connected)()"), false);

      // Automatic send failure after confirm must show connected error with enabled Try again button.
      await b.ev("window.__demo.setPlaying(true); window.__demo.setNextDecision('approved'); window.__demo.setNextPhone('Phone S', 'pair_demo_S'); document.getElementById('phone-btn').click()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'send-after-confirm connect');
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev(`(() => {
        const origOpen = indexedDB.open.bind(indexedDB);
        let count = 0;
        indexedDB.open = (...args) => {
          count++;
          if (count === 2) {
            indexedDB.open = origOpen;
            throw new Error('idb_temp_failure');
          }
          return origOpen(...args);
        };
        document.querySelector('[data-wph-action="confirm-pair"]').click();
      })()`);
      await waitVisibleTitle(v => v === 'Connected to Phone S', 'auto-send failure title');
      const retryBtn = await b.ev("(() => { const el = document.querySelector('[data-wph-action=\"retry-send\"]'); return { exists: !!el, disabled: el ? el.disabled : null }; })()");
      assert.deepEqual(retryBtn, { exists: true, disabled: false });
      await b.ev("document.querySelector('[data-wph-action=\"retry-send\"]').click()");
      await waitVisibleTitle(v => v === 'Playing on Phone S', 'auto-send retry play');
      await b.ev("document.querySelector('[data-wph-action=\"done\"]').click()");
      await sleep(80);

      // Re-pairing after a revoked send whose automatic send is declined must preserve Resume here.
      await b.ev("window.__demo.setPlaying(true); window.__demo.setRevokeNextRequest(true); window.__demo.setNextDecision('declined'); document.getElementById('phone-btn').click()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'revoked before re-pair');
      assert.deepEqual(await b.ev("({ playing: window.__demo.isPlaying(), hasResume: !!document.querySelector('[data-wph-action=\"resume\"]') })"), { playing: false, hasResume: true });
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await waitVisibleTitle(v => v === 'Declined on iPhone', 'declined auto-send after re-pair');
      assert.deepEqual(await b.ev("({ playing: window.__demo.isPlaying(), hasResume: !!document.querySelector('[data-wph-action=\"resume\"]') })"), { playing: false, hasResume: true });
      await b.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(80);
      assert.deepEqual(await b.ev("({ hidden: document.querySelector('.wph-backdrop')?.hidden, playing: window.__demo.isPlaying() })"), { hidden: true, playing: true });
      await b.ev("window.__demo.setNextDecision('approved')");

      // Separate public send() while unpaired must NOT inherit the previous send's Resume callback.
      await b.ev("window.__demo.setPlaying(true); window.__demo.setRevokeNextRequest(true); window.__demo.setNextDecision('declined'); document.getElementById('phone-btn').click()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'revoked before separate send');
      assert.deepEqual(await b.ev("({ playing: window.__demo.isPlaying(), hasResume: !!document.querySelector('[data-wph-action=\"resume\"]') })"), { playing: false, hasResume: true });
      await b.ev("WipHandoff.send({ action: 'play', title: 'Other Track', capture: () => ({ wasPlaying: false, payload: { v: 1, mediaId: 'other', positionMs: 0 } }) })");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'separate unpaired send');
      assert.equal(await b.ev("!!document.querySelector('[data-wph-action=\"resume\"]')"), false);
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await waitVisibleTitle(v => v === 'Declined on iPhone', 'separate send declined after pair');
      assert.deepEqual(await b.ev("({ playing: window.__demo.isPlaying(), hasResume: !!document.querySelector('[data-wph-action=\"resume\"]') })"), { playing: false, hasResume: false });
      await b.ev("document.querySelector('.wph-close').click()");
      await sleep(80);
      await b.ev("window.__demo.setNextDecision('approved')");

      // Manual replacement pairing expiration against an unchanged existing pairing keeps retry QR option.
      await b.ev("window.__demo.setExpireNextPairStatus(true); WipHandoff.openPairing()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'manual replacement connect');
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      const expRes = await waitFor(
        "({ hidden: document.querySelector('.wph-backdrop')?.hidden, title: (document.getElementById('wph-title') || {}).textContent || '', lead: (document.querySelector('.wph-lead') || {}).textContent || '', retry: !!document.querySelector('[data-wph-action=\"start-pair\"]') && !document.querySelector('[data-wph-action=\"start-pair\"]').disabled })",
        v => v && v.hidden === false && v.title === 'Connect Harbor Player on iPhone' && v.lead.includes('expired') && v.retry === true,
        40
      );
      assert.equal(expRes && expRes.retry, true, `Expected expired manual replacement retry UI, got ${JSON.stringify(expRes)}`);
      await b.ev("document.querySelector('.wph-close').click()");
      await sleep(80);

      // Delayed confirmation A must NOT overwrite newer pairing B.
      await b.ev("window.__demo.setNextPhone('Phone A', 'pair_demo_A'); WipHandoff.openPairing()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'confirm race A connect');
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev("window.__demo.holdNext('/v1/pair/confirm'); document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await b.ev("window.__demo.waitHeld('/v1/pair/confirm')");
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(50);
      await b.ev("window.__demo.setNextPhone('Phone B', 'pair_demo_B'); WipHandoff.openPairing()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'confirm race B connect');
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await waitVisibleTitle(v => v === 'Connected to Phone B', 'confirm race B connected');
      await b.ev("window.__demo.releaseHeld('/v1/pair/confirm')");
      await sleep(150);
      const afterConfirmRace = await b.ev("(async () => { const s = await WipHandoff.state(); return { title: (document.getElementById('wph-title') || {}).textContent || '', connected: s.connected, phoneName: s.phoneName, pairId: s.pairId }; })()");
      assert.deepEqual(afterConfirmRace, { title: 'Connected to Phone B', connected: true, phoneName: 'Phone B', pairId: 'pair_demo_B' });
      await b.ev("document.querySelector('.wph-close').click()");
      await sleep(80);

      // Stale 403 revoked response for Phone B must NOT overwrite newer pairing C.
      await b.ev("window.__demo.setRevokeNextRequest(true); window.__demo.holdNext('/v1/requests'); document.getElementById('phone-btn').click()");
      await b.ev("window.__demo.waitHeld('/v1/requests')");
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(50);
      await b.ev("window.__demo.setNextPhone('Phone C', 'pair_demo_C'); WipHandoff.openPairing()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'revoke race C connect');
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await waitVisibleTitle(v => v === 'Connected to Phone C', 'revoke race C connected');
      await b.ev("window.__demo.releaseHeld('/v1/requests')");
      await sleep(150);
      const afterRevokeRace = await b.ev("(async () => { const s = await WipHandoff.state(); return { connected: s.connected, phoneName: s.phoneName, pairId: s.pairId }; })()");
      assert.deepEqual(afterRevokeRace, { connected: true, phoneName: 'Phone C', pairId: 'pair_demo_C' });
      await b.ev("document.querySelector('.wph-close').click()");
      await sleep(80);

      // Stale 403 with delayed IndexedDB open must NOT invalidate a newer in-progress pairing attempt D.
      await b.ev("window.__demo.setRevokeNextRequest(true); window.__demo.holdNext('/v1/requests'); document.getElementById('phone-btn').click()");
      await b.ev("window.__demo.waitHeld('/v1/requests')");
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.ev(`(() => {
        const origOpen = indexedDB.open.bind(indexedDB);
        const heldReady = new Promise(r => { window.__release403Open = r; });
        let held = false;
        indexedDB.open = (...args) => {
          const req = origOpen(...args);
          if (!held) {
            held = true;
            indexedDB.open = origOpen;
            let onsuccess = null;
            let fired = false;
            const proxy = {
              get result() { return req.result; },
              get error() { return req.error; },
              get onupgradeneeded() { return req.onupgradeneeded; },
              set onupgradeneeded(fn) { req.onupgradeneeded = fn; },
              get onerror() { return req.onerror; },
              set onerror(fn) { req.onerror = fn; },
              get onsuccess() { return onsuccess; },
              set onsuccess(fn) {
                onsuccess = fn;
                if (fired) heldReady.then(() => fn && fn({ target: req }));
              },
            };
            req.addEventListener('success', () => {
              fired = true;
              heldReady.then(() => onsuccess && onsuccess({ target: req }));
            });
            return proxy;
          }
          return req;
        };
        window.__demo.releaseHeld('/v1/requests');
      })()`);
      await sleep(50);
      await b.ev("window.__demo.setNextPhone('Phone D', 'pair_demo_D'); WipHandoff.openPairing()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'delayed 403 D connect');
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev("window.__release403Open(); delete window.__release403Open;");
      await sleep(100);
      await b.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await waitVisibleTitle(v => v === 'Connected to Phone D', 'delayed 403 D connected');
      const afterDelayed403 = await b.ev("(async () => { const s = await WipHandoff.state(); return { connected: s.connected, phoneName: s.phoneName, pairId: s.pairId }; })()");
      assert.deepEqual(afterDelayed403, { connected: true, phoneName: 'Phone D', pairId: 'pair_demo_D' });
      await b.ev("document.querySelector('.wph-close').click()");
      await sleep(80);

      // External openPairing() while Confirm is visible rejects a stale click on the old Confirm button.
      await b.ev("window.__demo.setPlaying(true); window.__demo.setNextDecision('approved'); document.getElementById('phone-btn').click()");
      await waitVisibleTitle(v => v === 'Playing on Phone D', 'pre-stale play');
      await b.ev("document.querySelector('[data-wph-action=\"disconnect\"]').click()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'pre-stale disconnect');
      await b.ev("document.querySelector('.wph-close').click()");
      await sleep(80);
      await b.ev("window.__demo.setNextPhone('Phone Stale', 'pair_demo_stale'); WipHandoff.openPairing()");
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'stale confirm connect');
      await b.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVisibleCode();
      await b.ev(`(() => {
        const origOpen = indexedDB.open.bind(indexedDB);
        const heldReady = new Promise(r => { window.__releaseReopen = r; });
        let held = false;
        indexedDB.open = (...args) => {
          const req = origOpen(...args);
          if (!held) {
            held = true;
            indexedDB.open = origOpen;
            let onsuccess = null;
            let fired = false;
            const proxy = {
              get result() { return req.result; },
              get error() { return req.error; },
              get onupgradeneeded() { return req.onupgradeneeded; },
              set onupgradeneeded(fn) { req.onupgradeneeded = fn; },
              get onerror() { return req.onerror; },
              set onerror(fn) { req.onerror = fn; },
              get onsuccess() { return onsuccess; },
              set onsuccess(fn) {
                onsuccess = fn;
                if (fired) heldReady.then(() => fn && fn({ target: req }));
              },
            };
            req.addEventListener('success', () => {
              fired = true;
              heldReady.then(() => onsuccess && onsuccess({ target: req }));
            });
            return proxy;
          }
          return req;
        };
        WipHandoff.openPairing();
        document.querySelector('[data-wph-action="confirm-pair"]').click();
        window.__releaseReopen();
        delete window.__releaseReopen;
      })()`);
      await waitVisibleTitle(v => v === 'Connect Harbor Player on iPhone', 'stale confirm reopened');
      await sleep(100);
      assert.equal(await b.ev("(async () => (await WipHandoff.state()).connected)()"), false);
      await b.ev("document.querySelector('.wph-close').click()");
      await sleep(80);

      // Failed IndexedDB open before render must NOT leak stale lastFocus into the next open.
      await b.ev(`(async () => {
        const btn = document.getElementById('phone-btn');
        btn.focus();
        const origOpen = indexedDB.open.bind(indexedDB);
        indexedDB.open = () => { throw new Error('idb_unavailable'); };
        try { await WipHandoff.openPairing(); } catch {}
        indexedDB.open = origOpen;
        btn.blur();
        await WipHandoff.openPairing();
      })()`);
      await waitFor("document.querySelector('.wph-backdrop')?.hidden === false", v => v === true);
      await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(80);
      const leakedFocus = await b.ev("document.activeElement === document.getElementById('phone-btn')");
      assert.equal(leakedFocus, false);
    }, phone);
  }
  const activeMod = process.argv[1].split(/[\\/]/).at(-3);
  if (!['network-graph', 'lesa'].includes(activeMod)) {
    const dir = mkdtempSync(join(tmpdir(), 'dev-kit-xwin-'));
    const src = new URL('../web/phone-handoff/demo.html', import.meta.url);
    const files = ['qr-svg.js', 'phone-handoff.js', 'phone-handoff.css'];
    const html = readFileSync(src, 'utf8');
    writeFileSync(join(dir, 'index.html'), html);
    for (const file of files) copyFileSync(new URL(file, src), join(dir, file));
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
    const srv = http.createServer((req, res) => {
      const p = (req.url || '/').split('?')[0];
      if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      const name = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
      if (!['index.html', ...files].includes(name)) { res.writeHead(404); res.end(); return; }
      const ext = name.slice(name.lastIndexOf('.'));
      res.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream' });
      res.end(readFileSync(join(dir, name)));
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const url = `http://127.0.0.1:${port}/?storage=wip-handoff-xwin-${Date.now()}`;
    const p1 = await browser.page({ width: 1280, height: 800 });
    let p2 = null;
    try {
      const waitVis = async (p, expr, pred, label) => {
        for (let i = 0; i < 40; i++) {
          const v = await p.ev(expr);
          if (pred(v)) return v;
          await sleep(100);
        }
        throw new Error(`Timed out waiting for ${label}`);
      };
      const pairPhone = async (p, name, pairId) => {
        await p.ev(`window.__demo.setNextPhone(${JSON.stringify(name)}, ${JSON.stringify(pairId)}); WipHandoff.openPairing()`);
        await waitVis(p, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', `${name} connect`);
        await p.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
        await waitVis(p, "({ h: document.querySelector('.wph-backdrop')?.hidden, c: (document.querySelector('.wph-code') || {}).textContent || '' })", v => v.h === false && /^\d{6}$/.test(v.c), `${name} code`);
        await p.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
        await waitVis(p, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === `Connected to ${name}`, `${name} connected`);
      };
      const stateOf = p => p.ev("(async () => { const s = await WipHandoff.state(); return { connected: s.connected, phoneName: s.phoneName, pairId: s.pairId }; })()");
      const disconnectAll = async p => {
        await p.ev("(async () => { await window.__demo.disconnect(); document.querySelector('.wph-close')?.click(); })()");
        await sleep(60);
        assert.equal((await stateOf(p)).connected, false);
      };
      const installOpenHold = async (p, key, targetCount) => {
        await p.ev(`(() => {
          window.__openHolds = window.__openHolds || {};
          const origOpen = indexedDB.open.bind(indexedDB);
          let count = 0;
          let resolveEntered, release;
          const entered = new Promise(r => { resolveEntered = r; });
          const heldReady = new Promise(r => { release = r; });
          window.__openHolds[${JSON.stringify(key)}] = { entered, release };
          indexedDB.open = (...args) => {
            count++;
            const req = origOpen(...args);
            if (count === ${targetCount}) {
              indexedDB.open = origOpen;
              resolveEntered();
              let onsuccess = null;
              let fired = false;
              const proxy = {
                get result() { return req.result; },
                get error() { return req.error; },
                get onupgradeneeded() { return req.onupgradeneeded; },
                set onupgradeneeded(fn) { req.onupgradeneeded = fn; },
                get onerror() { return req.onerror; },
                set onerror(fn) { req.onerror = fn; },
                get onsuccess() { return onsuccess; },
                set onsuccess(fn) {
                  onsuccess = fn;
                  if (fired) heldReady.then(() => fn && fn({ target: req }));
                },
              };
              req.addEventListener('success', () => {
                fired = true;
                heldReady.then(() => onsuccess && onsuccess({ target: req }));
              });
              return proxy;
            }
            return req;
          };
        })()`);
      };

      await p1.nav(url, 450);
      await p1.ev("window.__demo.setNextPhone('Phone A', 'pair_xwin_A'); WipHandoff.openPairing()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', 'p1 connect');
      await p1.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, c: (document.querySelector('.wph-code') || {}).textContent || '' })", v => v.h === false && /^\d{6}$/.test(v.c), 'p1 code');
      await p1.ev("window.__demo.holdNext('/v1/pair/confirm'); document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await p1.ev("window.__demo.waitHeld('/v1/pair/confirm')");
      await p1.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await p1.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });

      await p1.send('Runtime.evaluate', { expression: `window.open(${JSON.stringify(url)}, '_blank')`, userGesture: true });
      p2 = await p1.popup({ width: 1280, height: 800 });
      assert.ok(p2, 'Expected popup window sharing browser context');
      await sleep(450);
      await pairPhone(p2, 'Phone B', 'pair_xwin_B');
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone B', pairId: 'pair_xwin_B' });

      await p1.ev("window.__demo.releaseHeld('/v1/pair/confirm')");
      await sleep(200);
      assert.deepEqual(await stateOf(p1), { connected: true, phoneName: 'Phone B', pairId: 'pair_xwin_B' });
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone B', pairId: 'pair_xwin_B' });
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Finding 1a: automatic send after Confirm A1 must NOT target Phone B1 paired elsewhere.
      await disconnectAll(p1);
      await p1.ev("window.__demo.setPlaying(true); window.__demo.setNextPhone('Phone A1', 'pair_xwin_A1'); document.getElementById('phone-btn').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', 'A1 connect');
      await p1.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, c: (document.querySelector('.wph-code') || {}).textContent || '' })", v => v.h === false && /^\d{6}$/.test(v.c), 'A1 code');
      await installOpenHold(p1, 'autoSend', 2);
      await p1.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await p1.ev("window.__openHolds.autoSend.entered");
      await pairPhone(p2, 'Phone B1', 'pair_xwin_B1');
      await p1.ev("window.__demo.resetRequestCount(); window.__openHolds.autoSend.release()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone B1', 'A1 reconciled to B1');
      assert.deepEqual(await p1.ev("({ requests: window.__demo.getRequestCount(), playing: window.__demo.isPlaying() })"), { requests: 0, playing: true });
      await p1.ev("document.querySelector('[data-wph-action=\"done\"]')?.click()");
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Finding 1b: retry-send after auto-send failure must NOT target Phone R2 paired elsewhere.
      await disconnectAll(p1);
      await p1.ev("window.__demo.setPlaying(true); window.__demo.setNextPhone('Phone R1', 'pair_xwin_R1'); document.getElementById('phone-btn').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', 'R1 connect');
      await p1.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, c: (document.querySelector('.wph-code') || {}).textContent || '' })", v => v.h === false && /^\d{6}$/.test(v.c), 'R1 code');
      await p1.ev(`(() => {
        const origOpen = indexedDB.open.bind(indexedDB);
        let count = 0;
        indexedDB.open = (...args) => {
          count++;
          if (count === 2) { indexedDB.open = origOpen; throw new Error('idb_temp_failure'); }
          return origOpen(...args);
        };
        document.querySelector('[data-wph-action="confirm-pair"]').click();
      })()`);
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '', btn: !!document.querySelector('[data-wph-action=\"retry-send\"]') })", v => v.h === false && v.t === 'Connected to Phone R1' && v.btn, 'R1 retry shown');
      await pairPhone(p2, 'Phone R2', 'pair_xwin_R2');
      await p1.ev("window.__demo.resetRequestCount(); document.querySelector('[data-wph-action=\"retry-send\"]').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone R2', 'R1 retry reconciled to R2');
      assert.deepEqual(await p1.ev("({ requests: window.__demo.getRequestCount(), playing: window.__demo.isPlaying() })"), { requests: 0, playing: true });
      await p1.ev("document.querySelector('[data-wph-action=\"done\"]')?.click()");
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Finding 2: unpaired disconnect() with delayed transaction must NOT erase newer Phone E.
      await disconnectAll(p1);
      await installOpenHold(p1, 'unpairedDisc', 2);
      await p1.ev("void (window.__discP = window.__demo.disconnect())");
      await p1.ev("window.__openHolds.unpairedDisc.entered");
      await pairPhone(p2, 'Phone E', 'pair_xwin_E');
      await p1.ev("window.__openHolds.unpairedDisc.release()");
      await p1.ev("window.__discP.then(() => { delete window.__discP; })");
      assert.deepEqual(await stateOf(p1), { connected: true, phoneName: 'Phone E', pairId: 'pair_xwin_E' });
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone E', pairId: 'pair_xwin_E' });
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Finding 3: dismissed pairing claim must NOT invalidate Phone Q elsewhere.
      await p1.ev("WipHandoff.openPairing()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', 'claim connect');
      await installOpenHold(p1, 'claim', 1);
      await p1.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await p1.ev("window.__openHolds.claim.entered");
      await p1.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await p1.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await p2.ev("window.__demo.setNextPhone('Phone Q', 'pair_xwin_Q'); WipHandoff.openPairing()");
      await waitVis(p2, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', 'Q connect');
      await p2.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVis(p2, "({ h: document.querySelector('.wph-backdrop')?.hidden, c: (document.querySelector('.wph-code') || {}).textContent || '' })", v => v.h === false && /^\d{6}$/.test(v.c), 'Q code');
      await p1.ev("window.__openHolds.claim.release()");
      await sleep(80);
      await p2.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await waitVis(p2, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone Q', 'Q connected');
      assert.deepEqual(await stateOf(p1), { connected: true, phoneName: 'Phone Q', pairId: 'pair_xwin_Q' });
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone Q', pairId: 'pair_xwin_Q' });
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Finding 4: superseded Confirm C must reconcile to Phone D with enabled Close.
      await p1.ev("window.__demo.setNextPhone('Phone C', 'pair_xwin_C'); WipHandoff.openPairing()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', 'C connect');
      await p1.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, c: (document.querySelector('.wph-code') || {}).textContent || '' })", v => v.h === false && /^\d{6}$/.test(v.c), 'C code');
      await pairPhone(p2, 'Phone D', 'pair_xwin_D');
      await p1.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone D', 'C reconciled to D');
      assert.deepEqual(await p1.ev("(() => { const el = document.querySelector('[data-wph-action=\"done\"]'); return { exists: !!el, disabled: el ? el.disabled : null }; })()"), { exists: true, disabled: false });
      await p1.ev("document.querySelector('[data-wph-action=\"done\"]').click()");
      assert.deepEqual(await stateOf(p1), { connected: true, phoneName: 'Phone D', pairId: 'pair_xwin_D' });
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone D', pairId: 'pair_xwin_D' });
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Finding 6: stale 403 while dialog is open must reconcile to newer Phone Z and keep Resume here.
      await p1.ev("window.__demo.setPlaying(true); window.__demo.setRevokeNextRequest(true); window.__demo.holdNext('/v1/requests'); document.getElementById('phone-btn').click()");
      await p1.ev("window.__demo.waitHeld('/v1/requests')");
      await pairPhone(p2, 'Phone Z', 'pair_xwin_Z');
      await p1.ev("window.__demo.releaseHeld('/v1/requests')");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone Z', 'stale 403 reconciled to Z');
      assert.equal(await p1.ev("!!document.querySelector('[data-wph-action=\"resume\"]')"), true);
      await p1.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(80);
      assert.deepEqual(await p1.ev("({ hidden: document.querySelector('.wph-backdrop')?.hidden, playing: window.__demo.isPlaying() })"), { hidden: true, playing: true });
      assert.deepEqual(await stateOf(p1), { connected: true, phoneName: 'Phone Z', pairId: 'pair_xwin_Z' });
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone Z', pairId: 'pair_xwin_Z' });
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Round 5 Medium 1a: held identity read inside renderUnpaired after revoked 403 must reconcile to Phone R403.
      await p1.ev("window.__demo.setPlaying(true); window.__demo.setRevokeNextRequest(true); window.__demo.holdNext('/v1/requests'); document.getElementById('phone-btn').click()");
      await p1.ev("window.__demo.waitHeld('/v1/requests')");
      await installOpenHold(p1, 'rev403Rec', 2);
      await p1.ev("window.__demo.releaseHeld('/v1/requests')");
      await p1.ev("window.__openHolds.rev403Rec.entered");
      await pairPhone(p2, 'Phone R403', 'pair_xwin_R403');
      await p1.ev("window.__openHolds.rev403Rec.release()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone R403', '403 renderUnpaired reconciled to R403');
      assert.equal(await p1.ev("!!document.querySelector('[data-wph-action=\"resume\"]')"), true);
      await p1.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(80);
      assert.deepEqual(await p1.ev("({ hidden: document.querySelector('.wph-backdrop')?.hidden, playing: window.__demo.isPlaying() })"), { hidden: true, playing: true });
      assert.deepEqual(await stateOf(p1), { connected: true, phoneName: 'Phone R403', pairId: 'pair_xwin_R403' });
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone R403', pairId: 'pair_xwin_R403' });
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Round 5 Medium 1b: held identity read inside renderUnpaired after superseded Confirm (currentPairing: null) must reconcile to Phone SC2.
      await disconnectAll(p1);
      await p1.ev("window.__demo.setNextPhone('Phone SC1', 'pair_xwin_SC1'); WipHandoff.openPairing()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', 'SC1 connect');
      await p1.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, c: (document.querySelector('.wph-code') || {}).textContent || '' })", v => v.h === false && /^\d{6}$/.test(v.c), 'SC1 code');
      await p2.ev("window.__demo.setNextPhone('Phone SC2', 'pair_xwin_SC2'); WipHandoff.openPairing()");
      await waitVis(p2, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connect Harbor Player on iPhone', 'SC2 connect');
      await p2.ev("document.querySelector('[data-wph-action=\"start-pair\"]').click()");
      await waitVis(p2, "({ h: document.querySelector('.wph-backdrop')?.hidden, c: (document.querySelector('.wph-code') || {}).textContent || '' })", v => v.h === false && /^\d{6}$/.test(v.c), 'SC2 code');
      await installOpenHold(p1, 'supRec', 2);
      await p1.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await p1.ev("window.__openHolds.supRec.entered");
      await p2.ev("document.querySelector('[data-wph-action=\"confirm-pair\"]').click()");
      await waitVis(p2, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone SC2', 'SC2 connected');
      await p1.ev("window.__openHolds.supRec.release()");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone SC2', 'SC1 renderUnpaired reconciled to SC2');
      await p1.ev("document.querySelector('[data-wph-action=\"done\"]').click()");
      await sleep(60);
      assert.equal(await p1.ev("document.querySelector('.wph-backdrop')?.hidden"), true);
      assert.deepEqual(await stateOf(p1), { connected: true, phoneName: 'Phone SC2', pairId: 'pair_xwin_SC2' });
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone SC2', pairId: 'pair_xwin_SC2' });
      await p2.ev("document.querySelector('.wph-close')?.click()");

      // Round 6 Finding 1: held computeFingerprint() inside renderUnpaired after revoked 403 must reconcile to Phone FP.
      await p1.ev("window.__demo.setPlaying(true); window.__demo.setRevokeNextRequest(true); window.__demo.holdNext('/v1/requests'); document.getElementById('phone-btn').click()");
      await p1.ev("window.__demo.waitHeld('/v1/requests')");
      await p1.ev(`(() => {
        const origDigest = crypto.subtle.digest.bind(crypto.subtle);
        let resolveEntered, release;
        const entered = new Promise(r => { resolveEntered = r; });
        const heldReady = new Promise(r => { release = r; });
        window.__fpHold = { entered, release };
        crypto.subtle.digest = async (...args) => {
          crypto.subtle.digest = origDigest;
          resolveEntered();
          await heldReady;
          return origDigest(...args);
        };
      })()`);
      await p1.ev("window.__demo.releaseHeld('/v1/requests')");
      await p1.ev("window.__fpHold.entered");
      await pairPhone(p2, 'Phone FP', 'pair_xwin_FP');
      await p1.ev("window.__fpHold.release(); delete window.__fpHold;");
      await waitVis(p1, "({ h: document.querySelector('.wph-backdrop')?.hidden, t: (document.getElementById('wph-title') || {}).textContent || '' })", v => v.h === false && v.t === 'Connected to Phone FP', 'fingerprint hold reconciled to Phone FP');
      assert.equal(await p1.ev("!!document.querySelector('[data-wph-action=\"resume\"]')"), true);
      await p1.ev("document.querySelector('[data-wph-action=\"resume\"]').click()");
      await sleep(80);
      assert.deepEqual(await p1.ev("({ hidden: document.querySelector('.wph-backdrop')?.hidden, playing: window.__demo.isPlaying() })"), { hidden: true, playing: true });
      assert.deepEqual(await stateOf(p1), { connected: true, phoneName: 'Phone FP', pairId: 'pair_xwin_FP' });
      assert.deepEqual(await stateOf(p2), { connected: true, phoneName: 'Phone FP', pairId: 'pair_xwin_FP' });

      assert.deepEqual(p1.errors, []);
      assert.deepEqual(p2.errors, []);
      console.log('PASS web/phone-handoff/demo.html cross-window');
    } finally {
      if (p2) await p2.close();
      await p1.close();
      srv.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }
} finally {
  await browser.close();
}
