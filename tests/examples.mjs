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
      await b.ev("document.querySelector('.prev-runway .nr-arrow').click()");
      await sleep(1650);
      assert.equal(await b.ev("document.querySelector('[data-page].is-active').dataset.page"), 'salt');
    }, phone);
    await run('web/type-size/demo.html', ['type-size.css'], async b => {
      assert.equal(await b.ev('parseFloat(getComputedStyle(document.documentElement).fontSize)'), phone ? 16.96 : 16);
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
