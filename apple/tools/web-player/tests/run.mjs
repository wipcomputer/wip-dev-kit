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
    const cap = await b.ev(`(() => {
      const inactive = window.AptikPlayback.player.captureAndPause('does-not-exist');
      const activeId = document.querySelector('.tp-list li.is-playing')?.closest('.credit-entry')?.id || null;
      const active = window.AptikPlayback.player.captureAndPause(activeId);
      const pausedAfter = window.AptikPlayback.player.audio.paused;
      active.resume();
      return { inactiveActive: inactive.active, inactivePos: inactive.positionMs, activeActive: active.active, activePos: active.positionMs, wasPlaying: active.wasPlaying, pausedAfter };
    })()`);
    await sleep(300);
    const resumed = await b.ev(`!window.AptikPlayback.player.audio.paused`);
    ok('captureAndPause pauses active track with position and resumes cleanly', !cap.inactiveActive && cap.inactivePos === 0 && cap.activeActive && cap.activePos > 0 && cap.wasPlaying && cap.pausedAfter && resumed, { ...cap, resumed });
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
    // Optional handoff row inside the ... menu on mobile and pop-out (.is-ph), including hosted tracks.
    const handoffCheck = await b.ev(`(() => {
      let seen = null;
      window.AptikPlayback.setHandoff({
        label: 'Send to Aptik Music',
        subtitle: 'iPhone',
        canSend: ctx => !ctx.video && ctx.workId === 'works-tidal-rooms',
        onSend: ctx => {
          const snap = ctx.capture();
          const pm = document.querySelector('.p-sheet .ps-pmore');
          seen = { workId: ctx.workId, active: snap.active, pos: snap.positionMs, wasPlaying: snap.wasPlaying, pausedAfter: window.AptikPlayback.player.audio.paused, focusOnTrigger: document.activeElement === pm };
          snap.resume();
        },
      });
      const pm = document.querySelector('.p-sheet .ps-pmore');
      const moreVisible = !!pm && !pm.hidden;
      const isPh = document.querySelector('.p-sheet').classList.contains('is-ph');
      if (pm) pm.click();
      const row = document.querySelector('.p-sheet .ps-mphone');
      const rowVisible = !!row && !row.hidden && /Send to Aptik Music/.test(row.textContent || '');
      const btn = document.querySelector('.p-sheet .ps-msend');
      if (btn) btn.click();
      return { moreVisible, isPh, rowVisible, seen };
    })()`);
    await sleep(300);
    const handoffResumed = await b.ev(`!window.AptikPlayback.player.audio.paused`);
    ok('handoff row shows in ... menu, captures/pauses active track, and resumes cleanly', handoffCheck.isPh && handoffCheck.moreVisible && handoffCheck.rowVisible && handoffCheck.seen && handoffCheck.seen.workId === 'works-tidal-rooms' && handoffCheck.seen.active && handoffCheck.seen.pos > 0 && handoffCheck.seen.wasPlaying && handoffCheck.seen.pausedAfter && handoffCheck.seen.focusOnTrigger && handoffResumed, { ...handoffCheck, handoffResumed });
    await b.shot(OUT + '/second-site-phone-sheet.png');
    ok('no page errors', !b.errors.length, b.errors.slice(0, 3).join(' | '));
    await b.close(); }

  // 5. Embedded card constraints via AptikLists.card(): hamburger, puller, track cap + overlay scroll thumb, cue dissolve/return, notes, and shareWork self-exclusion
  console.log('embedded card constraints');
  { const b = await browser.page(DESK);
    await b.nav(`${BASE}/examples/second-site/#catalogue`, 1200);
    const setup = await b.ev(`(async () => {
      const wrap = document.createElement('div');
      wrap.id = 'card-constraint-test';
      document.body.appendChild(wrap);
      const alb = {
        id: 'mirrored-tidal',
        title: 'Tidal Rooms',
        artist: 'Harbour Set',
        year: 2026,
        cover: '../media/covers/cover-1.jpg',
        released: '2026-04-01',
        copyright: '℗ 2026 Harbour',
        notes: [{ label: 'Liner Notes', href: '#about' }],
        tracks: [
          { title: 'Breakwater', src: '../media/audio/tone-1.m4a', duration: 14 },
          { title: 'Low Tide', src: '../media/audio/tone-2.m4a', duration: 14 },
          { title: 'Foghorn', src: '../media/audio/tone-3.m4a', duration: 14 },
          { title: 'Harbour Bell', src: '../media/audio/tone-4.m4a', duration: 14 },
        ],
      };
      AptikLists.renderCard(wrap, alb, { tray: true, menu: true, puller: true, open: false, tracks: 2, cue: true, notes: false, shareWork: 'works-tidal-rooms' });
      const pData = AptikLists.previews({ albums: [alb] });
      window.AptikPlayback.P.albums['mirrored-tidal'] = pData.albums['mirrored-tidal'];
      window.AptikPlayback.refresh(wrap);
      await new Promise(r => setTimeout(r, 80));
      const puller = wrap.querySelector('.ap-drawer-puller-hit');
      const drawer = wrap.querySelector('.ce-tray-drawer');
      const initiallyHidden = drawer.hidden;
      puller.click();
      await new Promise(r => setTimeout(r, 80));
      const ol = wrap.querySelector('ol.ce-tracks');
      const pausedAfterPuller = window.AptikPlayback.player.audio.paused;
      const openAfterPuller = !drawer.hidden;
      const capped = ol.classList.contains('ap-tracks-capped') && ol.scrollHeight > ol.clientHeight;
      ol.scrollTop = 18; ol.dispatchEvent(new Event('scroll'));
      const thumbOn = !!wrap.querySelector('.ap-scroll-thumb.is-scrolling');
      const notesHidden = getComputedStyle(wrap.querySelector('.ce-release-tl')).display === 'none';
      // Click card to play -> cue dissolves, open sheet -> shareWork excludes canonical works-tidal-rooms from recommendations
      wrap.querySelector('.play-card').click();
      await new Promise(r => setTimeout(r, 250));
      const cueDissolved = wrap.querySelector('.ap-card-shell').classList.contains('is-cue-hidden');
      window.AptikPlayback.openPlayer();
      await new Promise(r => setTimeout(r, 550));
      const recIds = [...document.querySelectorAll('.p-sheet .ps-albums .ps-acard')].map(c => c._id);
      const shareHref = (() => {
        document.querySelector('.p-sheet .ps-share')?.click();
        return document.querySelector('.ps-smenu .ps-scopy')?.getAttribute('href') || '';
      })();
      return { initiallyHidden, pausedAfterPuller, openAfterPuller, capped, thumbOn, notesHidden, cueDissolved, recIds, shareHref, hasHamburger: !!wrap.querySelector('.hm-list') };
    })()`);
    ok('card puller opens tray without playing', setup.initiallyHidden && setup.openAfterPuller && setup.pausedAfterPuller && setup.hasHamburger, setup);
    ok('track cap constrains height and shows fading overlay scroll thumb', setup.capped && setup.thumbOn && setup.notesHidden, setup);
    ok('playing card dissolves closed-state media cue', setup.cueDissolved, setup);
    ok('data-share-work shares canonical URL and excludes canonical self from recommendations', /#catalogue\/works-tidal-rooms$/.test(setup.shareHref) && !setup.recIds.includes('works-tidal-rooms'), { shareHref: setup.shareHref, recIds: setup.recIds });
    ok('no page errors', !b.errors.length, b.errors.slice(0, 3).join(' | '));
    await b.close(); }

  // 6. Security, accessibility, Connect gating, numeric/punctuated IDs, and setPreviews() replacement + race safety
  console.log('card hardening & setPreviews');
  { const b = await browser.page(DESK);
    await b.nav(`${BASE}/examples/second-site/#catalogue`, 1200);
    const checks = await b.ev(`(async () => {
      const host = document.createElement('div');
      host.id = 'hardening-host';
      document.body.appendChild(host);

      // Unsafe video URL + malicious aspect ratio + HTML chars in track id
      const badVid = {
        id: 'bad-vid',
        title: 'Unsafe Video',
        artist: 'Test',
        video: { src: 'javascript:alert(1)', poster: 'data:text/html,<script>', aspect: '16/9;background:url(javascript:alert(1))' },
      };
      const badEl = document.createElement('div');
      AptikLists.renderCard(badEl, badVid, { open: true });
      const badAnchor = badEl.querySelector('.ce-video-open');
      const badPoster = badEl.querySelector('img');

      const badAspectVid = {
        id: 'bad-aspect',
        title: 'Safe Video Bad Aspect',
        artist: 'Test',
        video: { src: '../media/audio/tone-1.m4a', poster: '../media/covers/cover-1.jpg', aspect: '16/9;background:url(javascript:1)' },
      };
      const badAspectEl = document.createElement('div');
      AptikLists.renderCard(badAspectEl, badAspectVid, { open: true });
      const sanitizedAspect = badAspectEl.querySelector('.ce-video-slot')?.style.getPropertyValue('--va');
      const nestedBadVid = badAspectEl.querySelectorAll('button button, button [role="button"]').length;

      // Also test protocol-relative URL rejection
      const protoEl = document.createElement('div');
      AptikLists.renderCard(protoEl, {
        id: 'proto-vid',
        title: 'Proto Rel',
        artist: 'Test',
        video: { src: '//evil.example/video.mp4', poster: '//evil.example/p.jpg' },
      });
      const protoAnchor = protoEl.querySelector('.ce-video-open');

      // Sibling buttons + am-can Connect gating + numeric/punctuated ID
      const specialAlb = {
        id: '123.album:demo',
        title: 'Numeric ID Album',
        artist: 'Test Artist',
        year: 2026,
        preview: true,
        cover: '../media/covers/cover-1.jpg',
        tracks: [
          { id: 't"1<x>', title: 'Track One', src: '../media/audio/tone-1.m4a', duration: 14 },
          { id: 't-2', title: 'Track Two', src: '../media/audio/tone-2.m4a', duration: 14 },
        ],
      };
      AptikLists.renderCard(host, specialAlb, { tray: true, menu: true, puller: true, open: true });
      const nestedAudio = host.querySelectorAll('button button, button [role="button"]').length;
      const pData = AptikLists.previews({ albums: [specialAlb] });
      const nextP = JSON.parse(JSON.stringify(window.AptikPlayback.P));
      nextP.albums['123.album:demo'] = pData.albums['123.album:demo'];
      window.AptikPlayback.setPreviews(nextP);
      await new Promise(r => setTimeout(r, 80));

      // Verify escaped data-id attribute (no broken attribute or injected element)
      const firstLi = host.querySelector('ol.ce-tracks li');
      const escapedAttrOk = firstLi?.getAttribute('data-id') === 't"1<x>';

      // Connect hidden without html.am-can, visible when html.am-can is on
      const connectBtn = host.querySelector('.ce-connect');
      const connectWithout = connectBtn ? getComputedStyle(connectBtn).display : 'missing';
      document.documentElement.classList.add('am-can');
      const connectWith = connectBtn ? getComputedStyle(connectBtn).display : 'missing';
      document.documentElement.classList.remove('am-can');

      // Hover warm on numeric/punctuated ID card without selector errors
      const playCard = host.querySelector('.play-card');
      playCard.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));

      return {
        badAnchor: !badAnchor,
        badPoster: !badPoster,
        protoAnchor: !protoAnchor,
        sanitizedAspect,
        nestedBadVid,
        nestedAudio,
        escapedAttrOk,
        connectWithout,
        connectWith,
      };
    })()`);
    // Play numeric/punctuated ID card via real pointer click so autoplay user-gesture policy permits playback
    const hmPt = await centre(b, '#hardening-host .hm-main');
    await b.click(hmPt.x, hmPt.y);
    await sleep(300);
    const numericCheck = await b.ev(`(() => {
      const playCard = document.querySelector('#hardening-host .play-card');
      const numericPlaying = !!(playCard && playCard.classList.contains('is-playing'));
      const cap = window.AptikPlayback.player.captureAndPause('123.album:demo');
      return { numericPlaying, numericCapActive: cap.active, pausedAfterCap: window.AptikPlayback.player.audio.paused };
    })()`);
    // Play track 2 via real pointer click, then replace album data via setPreviews() and verify active row rebinds cleanly
    const row2Pt = await b.ev(`(() => { const el = document.querySelectorAll('#hardening-host ol.ce-tracks li .tp')[1]; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await b.click(row2Pt.x, row2Pt.y);
    await sleep(300);
    const replaceCheck = await b.ev(`(async () => {
      const beforePaused = window.AptikPlayback.player.audio.paused;
      const updatedP = JSON.parse(JSON.stringify(window.AptikPlayback.P));
      updatedP.albums['123.album:demo'].tracks = [
        { n: 1, id: 't-new-0', name: 'Renamed Intro', preview: '../media/audio/tone-3.m4a', ms: 14000 },
        { n: 2, id: 't-2', name: 'Track Two Updated', preview: '../media/audio/tone-2.m4a', ms: 14000 },
      ];
      window.AptikPlayback.setPreviews(updatedP);
      await new Promise(r => setTimeout(r, 150));
      const host = document.getElementById('hardening-host');
      const replacedFirst = host.querySelectorAll('ol.ce-tracks li .tp-name')[0]?.textContent || '';
      const replacedSecond = host.querySelectorAll('ol.ce-tracks li')[1];
      return {
        beforePaused,
        replacedFirst,
        reboundPlaying: !!(replacedSecond && replacedSecond.classList.contains('is-playing') && replacedSecond.isConnected),
        drawerStillOpen: !host.querySelector('ol.ce-tracks').hidden,
        stillPlaying: !window.AptikPlayback.player.audio.paused,
      };
    })()`);
    ok('unsafe video/poster/protocol-relative URLs and malicious aspect ratios are sanitized', checks.badAnchor && checks.badPoster && checks.protoAnchor && checks.sanitizedAspect === '16 / 9' && checks.escapedAttrOk, checks);
    ok('generated audio and video cards have zero nested interactive controls', checks.nestedBadVid === 0 && checks.nestedAudio === 0, checks);
    ok('Connect button stays hidden without html.am-can and shows when enabled', checks.connectWithout === 'none' && checks.connectWith === 'inline-flex', checks);
    ok('numeric/punctuated entry IDs work for hover, play, and captureAndPause', numericCheck.numericPlaying && numericCheck.numericCapActive && numericCheck.pausedAfterCap, numericCheck);
    ok('setPreviews replaces rows, keeps drawer open, and rebinds active playback row', !replaceCheck.beforePaused && /Renamed Intro/.test(replaceCheck.replacedFirst) && replaceCheck.reboundPlaying && replaceCheck.drawerStillOpen && replaceCheck.stillPlaying, replaceCheck);
    ok('no page errors', !b.errors.length, b.errors.slice(0, 3).join(' | '));
    await b.close(); }

  // 7. Round 3 regression coverage: t.n HTML injection, album removal pause, hosted single setPreviews,
  // atomic handoff identity/position capture, live metadata refresh, encoded album popout query,
  // blob: media support without blob anchor, canonical shareWork fallback, and hairline scroll thumb.
  console.log('round 3 regressions');
  { const b = await browser.page(DESK);
    await b.nav(`${BASE}/examples/second-site/#catalogue`, 1200);
    const setup = await b.ev(`(async () => {
      // (a) blob: media accepted by previews() and video card, but no navigable blob: anchor emitted
      const blobUrl = URL.createObjectURL(new Blob([''], { type: 'audio/mp4' }));
      const blobPreviews = AptikLists.previews({ albums: [{ id: 'blob-alb', title: 'Blob Album', artist: 'Test', tracks: [{ title: 'Blob Track', src: blobUrl, duration: 5 }] }] });
      const blobCardDiv = document.createElement('div');
      AptikLists.renderCard(blobCardDiv, { id: 'blob-vid', title: 'Blob Vid', artist: 'Test', video: { src: blobUrl, poster: '../media/covers/cover-1.jpg' } }, { open: true });
      const blobPreviewKept = blobPreviews.albums['blob-alb']?.tracks[0]?.preview === blobUrl;
      const blobVideoKept = blobCardDiv.querySelector('ol[data-video]')?.dataset.video === blobUrl;
      const blobAnchorOmitted = !blobCardDiv.querySelector('a.ce-video-open');

      // (b) Hairline mode (tray: false) still shows overlay scroll thumb when capped and scrolled
      const hlDiv = document.createElement('div');
      hlDiv.id = 'hairline-cap-host';
      document.body.appendChild(hlDiv);
      const hlAlb = {
        id: 'hl-cap-alb', title: 'Hairline Cap', artist: 'Test', year: 2026, cover: '../media/covers/cover-1.jpg',
        tracks: [
          { id: 'h1', title: 'One', src: '../media/audio/tone-1.m4a', duration: 14 },
          { id: 'h2', title: 'Two', src: '../media/audio/tone-2.m4a', duration: 14 },
          { id: 'h3', title: 'Three', src: '../media/audio/tone-3.m4a', duration: 14 },
        ],
      };
      AptikLists.renderCard(hlDiv, hlAlb, { tray: false, open: true, tracks: 1 });

      // (c) Album ID with + and & encodes cleanly in popout URL
      const encDiv = document.createElement('div');
      encDiv.id = 'enc-alb-host';
      document.body.appendChild(encDiv);
      const encAlb = {
        id: 'a+b&c', title: 'Encoded Album', artist: 'Test', year: 2026, cover: '../media/covers/cover-1.jpg',
        tracks: [{ id: 'e1', title: 'Enc One', src: '../media/audio/tone-1.m4a', duration: 14 }],
      };
      AptikLists.renderCard(encDiv, encAlb, { open: true });

      // (d) Hosted single row preserved across setPreviews()
      const singleDiv = document.createElement('div');
      singleDiv.id = 'hosted-single-host';
      document.body.appendChild(singleDiv);
      AptikLists.renderCard(singleDiv, {
        id: 'single-r3', title: 'Hosted R3', artist: 'Test', year: 2026, cover: '../media/covers/cover-2.jpg',
        audio: { src: '../media/audio/tone-2.m4a', name: 'Hosted R3', duration: 14, quality: 'AAC 48' },
      }, { open: true });

      // (e) Mirrored card with shareWork and no local released/copyright falls back to canonical release metadata
      const mirrorDiv = document.createElement('div');
      mirrorDiv.id = 'mirror-meta-host';
      document.body.appendChild(mirrorDiv);
      AptikLists.renderCard(mirrorDiv, {
        id: 'mirror-r3', title: 'Mirror R3', artist: 'Harbour Set', cover: '../media/covers/cover-1.jpg',
        tracks: [{ id: 'm1', title: 'Breakwater', src: '../media/audio/tone-1.m4a', duration: 14 }],
      }, { open: true, shareWork: 'works-tidal-rooms' });

      const nextP = JSON.parse(JSON.stringify(window.AptikPlayback.P));
      nextP.albums['hl-cap-alb'] = AptikLists.previews({ albums: [hlAlb] }).albums['hl-cap-alb'];
      nextP.albums['a+b&c'] = AptikLists.previews({ albums: [encAlb] }).albums['a+b&c'];
      nextP.albums['mirror-r3'] = { name: 'Mirror R3', artist: 'Harbour Set', tracks: [{ n: 1, id: 'm1', name: 'Breakwater', preview: '../media/audio/tone-1.m4a', ms: 14000 }] };
      // Malicious t.n must not create DOM nodes
      nextP.albums['hl-cap-alb'].tracks[0].n = '<img src=x onerror=window.__tnXss=1>';
      window.AptikPlayback.setPreviews(nextP);
      await new Promise(r => setTimeout(r, 80));

      const hlOl = hlDiv.querySelector('ol.ce-tracks');
      hlOl.scrollTop = 20;
      hlOl.dispatchEvent(new Event('scroll'));
      const hlThumbOn = !!hlDiv.querySelector('.ce-tl > .ap-scroll-thumb.is-scrolling');
      const tnInjected = !!hlOl.querySelector('.n img') || !!window.__tnXss;
      const tnText = hlOl.querySelector('.n')?.textContent || '';

      return { blobPreviewKept, blobVideoKept, blobAnchorOmitted, hlThumbOn, tnInjected, tnText };
    })()`);

    // Play encoded album a+b&c and verify window.open receives encoded album=a%2Bb%26c
    const encPt = await centre(b, '#enc-alb-host .hm-main');
    await b.click(encPt.x, encPt.y);
    await sleep(250);
    const encPopUrl = await b.ev(`(() => {
      const orig = window.open;
      let opened = '';
      window.open = u => { opened = String(u); return null; };
      try { window.AptikPlayback.openPopout(); } finally { window.open = orig; }
      return opened;
    })()`);

    // Play mirrored card and check canonical metadata fallback in .ps-about
    const mirPt = await centre(b, '#mirror-meta-host .hm-main');
    await b.click(mirPt.x, mirPt.y);
    await sleep(250);
    const mirrorAbout = await b.ev(`(() => {
      window.AptikPlayback.openPlayer();
      return document.querySelector('.p-sheet .ps-about')?.textContent || '';
    })()`);
    await sleep(550);
    await b.ev(`document.querySelector('.p-sheet .ps-down')?.click()`);
    await sleep(450);

    // Play hosted single, call setPreviews(), verify single stays active and playing
    const sgPt = await centre(b, '#hosted-single-host .hm-main');
    await b.click(sgPt.x, sgPt.y);
    await sleep(250);
    const singleAfter = await b.ev(`(async () => {
      window.AptikPlayback.setPreviews(JSON.parse(JSON.stringify(window.AptikPlayback.P)));
      await new Promise(r => setTimeout(r, 120));
      const st = window.AptikPlayback.player.state();
      return { active: !!st, entryId: st && st.entryId, playing: !!(st && st.playing), paused: window.AptikPlayback.player.audio.paused };
    })()`);

    // Play hairline track 1 -> rename track 1 via setPreviews() -> verify titles refresh without pausing
    const hlPt = await centre(b, '#hairline-cap-host ol.ce-tracks li:nth-child(1) .tp');
    await b.click(hlPt.x, hlPt.y);
    await sleep(250);
    const renameCheck = await b.ev(`(async () => {
      const p1 = JSON.parse(JSON.stringify(window.AptikPlayback.P));
      p1.albums['hl-cap-alb'].tracks[0].name = 'One Renamed';
      window.AptikPlayback.setPreviews(p1);
      await new Promise(r => setTimeout(r, 120));
      const mpTrack = document.querySelector('.mini-player .mp-track')?.textContent || '';
      const psTitle = document.querySelector('.p-sheet .ps-title')?.textContent || '';
      const playingAfterRename = !window.AptikPlayback.player.audio.paused;
      return { mpTrack, psTitle, playingAfterRename };
    })()`);
    // Switch playback to track 2, then captureAndPause on the album entry -> must return h2 atomically
    const hlPt2 = await centre(b, '#hairline-cap-host ol.ce-tracks li:nth-child(2) .tp');
    await b.click(hlPt2.x, hlPt2.y);
    await sleep(250);
    const capCheck = await b.ev(`(() => {
      const cap = window.AptikPlayback.player.captureAndPause('hl-cap-alb');
      return { capTrackId: cap.trackId, capIdx: cap.trackIndex, capActive: cap.active };
    })()`);

    // Play track 1 on hl-cap-alb, then remove album from previews via setPreviews() -> must pause audio and null state
    const hlPt1Again = await centre(b, '#hairline-cap-host ol.ce-tracks li:nth-child(1) .tp');
    await b.click(hlPt1Again.x, hlPt1Again.y);
    await sleep(300);
    const removeCheck = await b.ev(`(async () => {
      const beforePaused = window.AptikPlayback.player.audio.paused;
      const pDrop = JSON.parse(JSON.stringify(window.AptikPlayback.P));
      delete pDrop.albums['hl-cap-alb'];
      window.AptikPlayback.setPreviews(pDrop);
      await new Promise(r => setTimeout(r, 120));
      return { beforePaused, afterState: window.AptikPlayback.player.state(), afterPaused: window.AptikPlayback.player.audio.paused };
    })()`);

    ok('blob media accepted by previews/video without emitting blob anchor', setup.blobPreviewKept && setup.blobVideoKept && setup.blobAnchorOmitted, setup);
    ok('malicious t.n is validated/escaped without injecting DOM', !setup.tnInjected && setup.tnText === '01', setup);
    ok('hairline mode shows fading overlay scroll thumb when capped', setup.hlThumbOn, setup);
    ok('album ID with + and & encodes cleanly in popout query', /album=a%2Bb%26c(?:&|$)/.test(encPopUrl), encPopUrl);
    ok('shareWork mirrored card falls back to canonical release metadata', /2026/.test(mirrorAbout) && /Northbound Tapes/i.test(mirrorAbout), mirrorAbout);
    ok('hosted single remains active and playing across setPreviews', singleAfter.active && singleAfter.entryId === 'single-r3' && singleAfter.playing && !singleAfter.paused, singleAfter);
    ok('setPreviews rename updates mini bar and sheet titles without pausing, and captureAndPause returns live trackId', /One Renamed/.test(renameCheck.mpTrack) && /One Renamed/.test(renameCheck.psTitle) && renameCheck.playingAfterRename && capCheck.capActive && capCheck.capTrackId === 'h2' && capCheck.capIdx === 1, { ...renameCheck, ...capCheck });
    ok('removing active album via setPreviews pauses audio and clears state', !removeCheck.beforePaused && removeCheck.afterState === null && removeCheck.afterPaused === true, removeCheck);
    ok('no page errors', !b.errors.length, b.errors.slice(0, 3).join(' | '));
    await b.close(); }

  // 8. Round 4 regressions: immediate attach invalidation on removal, recommendations refresh after multi-album replace,
  // and dynamic hoverPreview disable after listener bind.
  console.log('round 4 regressions');
  { const b = await browser.page(DESK);
    await b.nav(`${BASE}/examples/second-site/#catalogue`, 1200);
    const hoverCheck = await b.ev(`(() => {
      const div = document.createElement('div');
      div.id = 'hover-toggle-host';
      document.body.appendChild(div);
      AptikLists.renderCard(div, {
        id: 'hover-vid-r4', title: 'Hover Vid', artist: 'Test',
        video: { src: '../media/audio/tone-1.m4a', poster: '../media/covers/cover-2.jpg', aspect: '16 / 9' },
      }, { hoverPreview: true });
      window.AptikPlayback.syncCards(div);
      const shell = div.querySelector('.ap-card-shell');
      delete shell.dataset.hoverPreview;
      window.AptikPlayback.syncCards(div);
      const art = div.querySelector('.hm-art.is-wide');
      art.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true, pointerType: 'mouse' }));
      return { createdVideo: !!div.querySelector('video.ap-hover-video') };
    })()`);

    // Play Salt Roads, open sheet, replace both Salt Roads and Tidal Rooms via setPreviews(), then click Tidal Rooms rec card
    const srPt = await centre(b, '#works-salt-roads .tp-list li .tp');
    await b.click(srPt.x, srPt.y);
    await sleep(300);
    await b.ev(`window.AptikPlayback.openPlayer()`);
    await sleep(550);
    const recCheck = await b.ev(`(async () => {
      const nextP = JSON.parse(JSON.stringify(window.AptikPlayback.P));
      nextP.albums['works-tidal-rooms'].tracks[0].name = 'Breakwater Fresh';
      window.AptikPlayback.setPreviews(nextP);
      await new Promise(r => setTimeout(r, 120));
      const card = [...document.querySelectorAll('.p-sheet .ps-albums .ps-acard')].find(c => c._id === 'works-tidal-rooms');
      const connected = !!(card && card._row && card._row.isConnected);
      if (card) card.click();
      await new Promise(r => setTimeout(r, 200));
      const st = window.AptikPlayback.player.state();
      const title = document.querySelector('.p-sheet .ps-title')?.textContent || '';
      return { foundCard: !!card, connected, entryId: st && st.entryId, title };
    })()`);

    // Immediate equivalent setPreviews() while attach() is pending must preserve playback;
    // immediate removal while attach() is pending must cancel playback after genuinely requesting it.
    await sleep(550);
    await b.ev(`document.querySelector('.p-sheet .ps-down')?.click()`);
    await sleep(450);

    // Pause audio first and use synchronous DOM .click() so setPreviews() runs before attach().then() settles
    const eqStarted = await b.ev(`(() => {
      window.AptikPlayback.player.audio.pause();
      const btn = document.querySelector('#works-salt-roads .tp-list li .tp');
      btn.click();
      const st = window.AptikPlayback.player.state();
      const started = !!(st && st.entryId === 'works-salt-roads' && window.AptikPlayback.player.audio.src && window.AptikPlayback.player.audio.paused === true);
      window.AptikPlayback.setPreviews(JSON.parse(JSON.stringify(window.AptikPlayback.P)));
      return started;
    })()`);
    await sleep(350);
    const eqCheck = await b.ev(`({ started: ${JSON.stringify(eqStarted)}, state: window.AptikPlayback.player.state(), paused: window.AptikPlayback.player.audio.paused, t: window.AptikPlayback.player.audio.currentTime })`);

    const immStarted = await b.ev(`(() => {
      window.AptikPlayback.player.audio.pause();
      const btn = document.querySelector('#works-tidal-rooms .tp-list li .tp');
      btn.click();
      const st = window.AptikPlayback.player.state();
      const started = !!(st && st.entryId === 'works-tidal-rooms' && window.AptikPlayback.player.audio.src && window.AptikPlayback.player.audio.paused === true);
      const pDrop = JSON.parse(JSON.stringify(window.AptikPlayback.P));
      delete pDrop.albums['works-tidal-rooms'];
      window.AptikPlayback.setPreviews(pDrop);
      return started;
    })()`);
    await sleep(350);
    const immCheck = await b.ev(`({ started: ${JSON.stringify(immStarted)}, state: window.AptikPlayback.player.state(), paused: window.AptikPlayback.player.audio.paused, t: window.AptikPlayback.player.audio.currentTime })`);

    ok('toggling hoverPreview off prevents pointerenter from creating or playing hover video', !hoverCheck.createdVideo, hoverCheck);
    ok('setPreviews refreshes recommendation row bindings across multi-album replacement', recCheck.foundCard && recCheck.connected && recCheck.entryId === 'works-tidal-rooms' && /Breakwater Fresh/.test(recCheck.title), recCheck);
    ok('equivalent setPreviews during pending attach preserves playback', eqCheck.started && eqCheck.state && eqCheck.state.entryId === 'works-salt-roads' && eqCheck.paused === false && eqCheck.t > 0, eqCheck);
    ok('removing album immediately after click cancels genuine pending playback start', immCheck.started && immCheck.state === null && immCheck.paused === true && immCheck.t === 0, immCheck);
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
