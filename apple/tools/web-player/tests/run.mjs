#!/usr/bin/env node
// Checks that the shared player runs on the kit's two example sites. MIT License. Copyright (c) 2026 WIP Computer, Inc.
// Part of WIP Computer Apple Kit. No dependencies: Node 22+ and Google Chrome (headless, muted). No network: the examples'
// tracks are files in examples/media.
//
//   node tools/web-player/tests/run.mjs            # every check
//   node tools/web-player/tests/run.mjs --keep     # leave the screenshots in tools/web-player/tests/out/
//
// It serves tools/web-player/ on a free port (python3 -m http.server), runs each check in a fresh page, prints PASS or
// FAIL per check and a summary, and exits 1 if anything failed. Chrome is always closed properly (lib/chrome.mjs).

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './lib/chrome.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');   // tools/web-player
const OUT = path.join(HERE, 'out'); fs.mkdirSync(OUT, { recursive: true });
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const PHONE = { width: 390, height: 844, dpr: 3, mobile: true, touch: true, ua: UA, visible: true };
const DESK = { width: 1440, height: 900, visible: true };

const results = [];
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond }); console.log(`  ${cond ? 'PASS' : 'FAIL'} ${name}${extra ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''}`); };

// The player's state, read from the page
const STATE = `(() => { const m = document.querySelector('.mini-player'), s = document.querySelector('.p-sheet'), a = window.AptikPlayback && window.AptikPlayback.player && window.AptikPlayback.player.audio;
  const txt = q => ((m.querySelector(q) || {}).textContent || '').trim();
  return { on: m.classList.contains('is-on'), track: txt('.mp-track'), artist: txt('.mp-artist'), open: s.classList.contains('is-open'), title: (s.querySelector('.ps-title').textContent || '').trim(),
    paused: a ? a.paused : null, t: a ? +a.currentTime.toFixed(2) : null, src: a ? a.src.split('/').pop() : null, playingRow: (document.querySelector('.tp-list li.is-playing .tp-name') || {}).textContent || '' }; })()`;
const centre = (b, sel) => b.ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.offsetParent !== null || x.closest('.p-sheet, .mini-player')); if (!e) return null;
  if (!e.closest('.p-sheet, .mini-player')) e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);

const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.unref(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const port = await freePort();
const server = spawn('python3', ['-I', '-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', ROOT], { stdio: 'ignore' });
const BASE = `http://127.0.0.1:${port}`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE + '/examples/one-album/')).ok) break; } catch {} await sleep(100); }

const browser = await launch();
const t0 = Date.now();
try {
  // 1. One album, desktop: the list fills from plain data, a click plays, next moves on, nothing reaches for a site's globals
  console.log('one album, desktop');
  { const b = await browser.page(DESK);
    await b.nav(`${BASE}/examples/one-album/`, 1500);
    const rows = await b.ev(`document.querySelectorAll('#albums .tp-list li .tp').length`);
    ok('the track list fills from plain data (4 rows with a play button)', rows === 4, `${rows} rows`);
    ok('no site content global needed (window.SITE is absent)', await b.ev(`typeof window.SITE === 'undefined'`));
    ok('mount() hangs the API on window.AptikPlayback', await b.ev(`!window.SITE_API && typeof window.AptikPlayback.openPlayer === 'function' && typeof window.AptikPlayback.miniPlay === 'function'`));
    ok('a second mount() changes nothing', await b.ev(`AptikPlayer.mount({}) === window.AptikPlayback && document.querySelectorAll('.mini-player').length === 1`));
    const r1 = await centre(b, '#albums .tp-list li .tp'); await b.click(r1.x, r1.y); await sleep(1500);
    let s = await b.ev(STATE);
    ok('a click plays the first track', s.on && s.paused === false && s.src === 'tone-1.m4a' && s.t > 0, s);
    ok('the bar names the track and artist', /Morning/.test(s.track) && /Example Artist/.test(s.artist), `${s.track} / ${s.artist}`);
    const nx = await centre(b, '.mini-player .mp-next');
    await b.ev(`document.querySelectorAll('#albums .tp-list li')[1].dataset.art = '../media/covers/cover-2.jpg'`);
    await b.click(nx.x, nx.y); await sleep(1200);
    s = await b.ev(STATE);
    ok('next plays the second track', s.src === 'tone-2.m4a' && s.paused === false && /Low Sun/.test(s.playingRow), s);
    ok('the release lines come from the data (date, songs, ℗)', await b.ev(`(() => { window.AptikPlayback.openPlayer(); const t = document.querySelector('.p-sheet .ps-about').textContent; return /2026/.test(t) && /4 songs/.test(t) && /Example Records/.test(t); })()`));
    ok('per-track data-art switches artwork in mini player and full player', await b.ev(`(() => { const mp = document.querySelector('.mini-player .mp-art img'), ps = document.querySelector('.p-sheet .ps-art img'); return !!(mp && /cover-2\\.jpg$/.test(mp.getAttribute('src') || '') && ps && /cover-2\\.jpg$/.test(ps.getAttribute('src') || '')); })()`));
    await b.shot(OUT + '/one-album-desktop.png');
    ok('no page errors', !b.errors.length, b.errors.slice(0, 3).join(' | '));
    await b.close(); }

  // 2. One album, phone: the pill, the full player, and back to the pill without losing the place
  console.log('one album, phone');
  { const b = await browser.page(PHONE);
    await b.nav(`${BASE}/examples/one-album/`, 1500);
    const r1 = await centre(b, '#albums .tp-list li .tp'); await b.tap(r1.x, r1.y); await sleep(1500);
    let s = await b.ev(STATE);
    ok('a tap plays and the pill shows', s.on && s.paused === false && /Morning/.test(s.track), s);
    await b.shot(OUT + '/one-album-phone-pill.png');
    const pill = await centre(b, '.mini-player'); await b.frames(async () => { await b.tap(pill.x, pill.y); await sleep(700); });
    s = await b.ev(STATE);
    ok('a tap on the pill opens the full player on the same track', s.open && /Morning/.test(s.title) && s.paused === false, s);
    await b.shot(OUT + '/one-album-phone-sheet.png');
    // Restore the emulated viewport after cropped captures before testing native scrolling.
    await b.send('Emulation.setDeviceMetricsOverride', { width: PHONE.width, height: PHONE.height, deviceScaleFactor: PHONE.dpr, mobile: true });
    await sleep(500);
    const scrollY = () => b.ev(`document.querySelector('.p-sheet .ps-in').scrollTop`);
    await b.swipe(195, 310, 120, 14, 480); await sleep(450);
    const scrolled = await scrollY();
    ok('a swipe up scrolls into the list with the player open', scrolled > 8 && (await b.ev(STATE)).open, { scrolled });
    // Even a small offset needs native scrolling back, before the toolbar changes appearance at 8px.
    await b.ev(`document.querySelector('.p-sheet .ps-in').scrollTop = 4`); await sleep(300);
    const offset = await scrollY();
    await b.swipe(195, 300, 470, 12, 420); await sleep(350);
    ok('pulling from inside the list returns to the top without closing', offset > 0 && await scrollY() === 0 && (await b.ev(STATE)).open);
    const before = (await b.ev(STATE)).t;
    // pull it down to close, as on an iPhone (the phone sheet has no back button)
    await b.ev(`document.querySelector('.p-sheet .ps-in').scrollTop = 0`); await sleep(300);
    await b.frames(async () => { await b.swipe(195, 300, 760, 12, 300); await sleep(700); });
    await sleep(300); s = await b.ev(STATE);
    ok('pulling it down hands back to the pill: same track, still playing, further on', !s.open && s.on && /Morning/.test(s.track) && s.paused === false && s.t > before, { before, after: s.t, open: s.open, playing: !s.paused, track: s.track });
    ok('no page errors', !b.errors.length, b.errors.slice(0, 3).join(' | '));
    await b.close(); }

  // 3. The second site: find an album, play it, keep listening while moving between pages
  console.log('second site');
  { const b = await browser.page(DESK);
    await b.nav(`${BASE}/examples/second-site/#catalogue`, 1500);
    ok('the catalogue lists two albums and a mix', await b.ev(`document.querySelectorAll('#albums .credit-entry').length === 2 && document.querySelectorAll('#mixes .credit-entry').length === 1`));
    const r1 = await centre(b, '#works-tidal-rooms .tp-list li .tp'); await b.click(r1.x, r1.y); await sleep(1500);
    let s = await b.ev(STATE);
    ok('Tidal Rooms plays', s.paused === false && /Breakwater/.test(s.track) && /Harbour Set/.test(s.artist), s);
    const t1 = s.t;
    await b.ev(`location.hash = '#about'`); await sleep(1500);
    s = await b.ev(STATE);
    ok('it keeps playing on another page (About)', s.paused === false && s.on && /Breakwater/.test(s.track) && s.t > t1 && await b.ev(`document.querySelector('[data-page="about"]').hidden === false`), `${t1} -> ${s.t}`);
    await b.ev(`location.hash = '#home'`); await sleep(800);
    const nx = await centre(b, '.mini-player .mp-next'); await b.click(nx.x, nx.y); await sleep(1200);
    s = await b.ev(STATE);
    ok('the bar moves on to the next track from any page', s.paused === false && s.src === 'tone-2.m4a', s);
    await b.shot(OUT + '/second-site-desktop.png');
    ok('no page errors', !b.errors.length, b.errors.slice(0, 3).join(' | '));
    await b.close(); }

  // 4. The second site on a phone: the full player's Share link and album rows
  console.log('second site, phone');
  { const b = await browser.page(PHONE);
    await b.nav(`${BASE}/examples/second-site/#catalogue`, 1500);
    const r1 = await centre(b, '#works-tidal-rooms .tp-list li .tp'); await b.tap(r1.x, r1.y); await sleep(1500);
    const pill = await centre(b, '.mini-player'); await b.frames(async () => { await b.tap(pill.x, pill.y); await sleep(700); });
    const sh = await centre(b, '.p-sheet .ps-share'); await b.frames(async () => { await b.tap(sh.x, sh.y); await sleep(500); });
    const link = await b.ev(`document.querySelector('.ps-smenu .ps-scopy').getAttribute('href')`);
    ok("Share gives the album's place on this site", /#catalogue\/works-tidal-rooms$/.test(link || ''), link);
    ok('a whole song hosted on the site shows no "(preview)"', await b.ev(`!/preview/.test(document.querySelector('.p-sheet .ps-title').textContent)`));
    ok("the format under the scrubber is the album's own (AAC 48), not Apple's", await b.ev(`document.querySelector('.p-sheet .ps-q').textContent.trim()`) === 'AAC 48', await b.ev(`document.querySelector('.p-sheet .ps-q').textContent.trim()`));
    ok('More by lists the other album by the same artist', await b.ev(`(() => { const m = document.querySelector('.p-sheet .ps-amore'); return !m.hidden && /Salt Roads/.test(m.textContent); })()`));
    await b.shot(OUT + '/second-site-phone-sheet.png');
    ok('no page errors', !b.errors.length, b.errors.slice(0, 3).join(' | '));
    await b.close(); }
} catch (e) { ok('the run finished', false, e.stack); }
finally {
  await browser.close();
  server.kill('SIGTERM');
}
const failed = results.filter(r => !r.pass);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (!process.argv.includes('--keep')) fs.rmSync(OUT, { recursive: true, force: true });
process.exit(failed.length ? 1 : 0);
