// Headless Chrome over the DevTools protocol, no dependencies. MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Apple Kit.
//
//   const browser = await launch({ log });
//   const b = await browser.page({ width: 390, height: 844, dpr: 3, mobile: true, touch: true, ua });
//   await b.send('Page.navigate', { url }); await b.ev('document.title'); await b.tap(x, y); await b.shot(file);
//   await b.close();          // closes this page and its own storage (each page is a fresh browser context)
//   await browser.close();    // Browser.close, wait for Chrome to exit, then remove its code-sign clone
//
// Chrome makes a ~2 GB "code-sign clone" each time it starts and removes it only on a clean exit. Killing Chrome
// once left 507 of them behind, so close() always asks Chrome to quit, waits for it, and then cleans up.

import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ];
  for (const candidate of candidates) {
    try { if (fs.existsSync(candidate)) return candidate; } catch {}
  }
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    for (const dir of pathDirs) {
      const full = path.join(dir, name);
      try { if (fs.existsSync(full)) return full; } catch {}
    }
  }
  return candidates[0];
}

export const CHROME = findChrome();

const cloneDir = (() => { try { return path.join(execFileSync('getconf', ['DARWIN_USER_TEMP_DIR']).toString().trim(), '..', 'X', 'com.google.Chrome.code_sign_clone'); } catch { return ''; } })();
const listClones = () => { try { return cloneDir ? fs.readdirSync(cloneDir).filter(n => n.startsWith('code_sign_clone')) : []; } catch { return []; } };
// Every running Chrome main process (headless or not), by pid
export const chromePids = () => { try { return execFileSync('pgrep', ['-f', 'Google Chrome.app/Contents/MacOS/Google Chrome']).toString().trim().split('\n').filter(Boolean).map(Number); } catch { return []; } };

export async function launch({ log = () => {} } = {}) {
  const clonesBefore = new Set(listClones());
  const pidsBefore = new Set(chromePids());
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aptik-tests-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=user-gesture-required', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let exited = false; chrome.once('exit', () => { exited = true; });

  // Chrome writes its port to DevToolsActivePort in the profile once it is ready
  let wsPath = null;
  for (let i = 0; i < 120 && !wsPath && !exited; i++) {
    try { const [port, p] = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').trim().split('\n'); if (port && p) wsPath = `ws://127.0.0.1:${port}${p}`; } catch {}
    if (!wsPath) await sleep(100);
  }
  if (!wsPath) { try { chrome.kill('SIGKILL'); } catch {} throw new Error('Chrome did not start'); }

  // Which clone is ours: macOS Chrome creates a ~2 GB code-sign clone while starting; skip on non-macOS.
  let ownClone = null;
  if (cloneDir) {
    let newClones = [];
    for (let i = 0; i < 50 && !newClones.length; i++) { newClones = listClones().filter(c => !clonesBefore.has(c)); if (!newClones.length) await sleep(100); }
    await sleep(200); newClones = listClones().filter(c => !clonesBefore.has(c));
    const othersStarted = chromePids().filter(p => p !== chrome.pid && !pidsBefore.has(p));
    ownClone = newClones.length === 1 && !othersStarted.length ? newClones[0] : null;
  }

  const ws = new WebSocket(wsPath);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map(); const sessions = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); clearTimeout(p.timer); p.resolve(m.error ? { error: m.error } : (m.result || {})); return; }
    if (m.sessionId && sessions.has(m.sessionId)) sessions.get(m.sessionId)(m);
  };
  const bsend = (method, params = {}, sessionId, timeout = 20000) => new Promise(resolve => {
    if (ws.readyState !== 1) return resolve({ error: { message: 'socket closed' } });
    const id = ++seq;
    const timer = setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve({ timeout: true, error: { message: 'timeout ' + method } }); } }, timeout);
    pending.set(id, { resolve, timer });
    ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
  });

  async function page(opts = {}) {
    const { browserContextId } = await bsend('Target.createBrowserContext', {});
    const { targetId } = await bsend('Target.createTarget', { url: 'about:blank', browserContextId });
    return wire(targetId, browserContextId, opts);
  }
  // A page (or a window a page opened) on its own session: send, ev, click, tap, swipe, shot, frames, nav, close, and
  // popup() for the next window this one opens (window.open), wired the same way. A popup's close leaves the context alone.
  async function wire(targetId, browserContextId, { width = 1440, height = 900, mobile = false, dpr = 1, touch = false, ua = null, visible = false } = {}, ownContext = true) {
    const { sessionId } = await bsend('Target.attachToTarget', { targetId, flatten: true });
    const logs = [];    // page errors and console output, in order
    const errors = [];  // only the errors: exceptions, console.error, failed loads
    sessions.set(sessionId, m => {
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; const t = 'EXC ' + (d.exception?.description || d.text); logs.push(t); errors.push(t); }
      else if (m.method === 'Runtime.consoleAPICalled') { const t = m.params.type + ' ' + m.params.args.map(a => a.value ?? a.description).join(' '); logs.push(t); if (m.params.type === 'error' || m.params.type === 'assert') errors.push(t); }
      else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') { const t = 'LOG ' + m.params.entry.text + (m.params.entry.url ? ' ' + m.params.entry.url : ''); logs.push(t); errors.push(t); }
    });
    const send = (method, params = {}) => bsend(method, params, sessionId).then(r => { if (r.timeout) logs.push('TIMEOUT ' + method); return r; });
    const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: false }); if (r.error) return { error: r.error.message }; return r.exceptionDetails ? { error: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result?.value; };
    await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
    await bsend('Target.activateTarget', { targetId });
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
    if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    if (ua) await send('Emulation.setUserAgentOverride', { userAgent: ua, platform: /iPhone/.test(ua) ? 'iPhone' : undefined });
    // Headless Chrome reports the page as hidden; a check that needs a visible page asks for this
    if (visible) await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });` });
    const click = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
    const tap = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    const swipe = async (x, y0, y1, steps = 12, ms = 240) => {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      for (let k = 1; k <= steps; k++) { await sleep(ms / steps); await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * k / steps }] }); }
      await sleep(30); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const shot = async file => { const r = await send('Page.captureScreenshot', { format: 'png' }); if (r.data) fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
    // Headless Chrome only draws frames when asked; touch moves and transitions need frames. While fn runs, keep
    // capturing tiny screenshots so the page keeps drawing.
    const frames = async fn => { let on = true; const loop = (async () => { while (on) { await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 4, height: 4, scale: 1 } }); await sleep(16); } })();
      try { return await fn(); } finally { on = false; await loop; } };
    const nav = async (url, wait = 3500) => { await send('Page.navigate', { url }); await sleep(wait); };
    const close = async () => { sessions.delete(sessionId); await bsend('Target.closeTarget', { targetId }, undefined, 5000); if (ownContext) await bsend('Target.disposeBrowserContext', { browserContextId }, undefined, 5000); };
    const key = async (k, code = k, keyCode = 0) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: keyCode, text: type === 'keyDown' && k.length === 1 ? k : undefined }); };
    const seen = new Set();
    const popup = async (o = {}, ms = 8000) => { for (let n = 0; n < ms / 100; n++) { const { targetInfos = [] } = await bsend('Target.getTargets', {});
        const t = targetInfos.find(x => x.type === 'page' && x.openerId === targetId && !seen.has(x.targetId)); if (t) { seen.add(t.targetId); return wire(t.targetId, browserContextId, o, false); } await sleep(100); } return null; };
    const alive = async () => { const { targetInfos = [] } = await bsend('Target.getTargets', {}); return targetInfos.some(x => x.targetId === targetId); };
    return { send, ev, click, tap, swipe, shot, frames, nav, close, key, popup, alive, logs, errors, chrome, targetId };
  }

  let closed = false;
  async function close() {
    if (closed) return closed; closed = (async () => {
      const notes = [];
      await bsend('Browser.close', {}, undefined, 5000);
      const waitExit = ms => new Promise(r => { if (exited || chrome.exitCode !== null) return r(true); const t = setTimeout(() => r(false), ms); chrome.once('exit', () => { clearTimeout(t); r(true); }); });
      let ok = await waitExit(10000);
      if (!ok) { notes.push('Chrome did not quit after Browser.close; sent SIGTERM'); try { chrome.kill('SIGTERM'); } catch {} ok = await waitExit(5000); }
      if (!ok) { notes.push('sent SIGKILL'); try { chrome.kill('SIGKILL'); } catch {} await waitExit(5000); }
      try { ws.close(); } catch {}
      // The code-sign clone: remove what this run made, only when it is safe
      const fresh = listClones().filter(c => !clonesBefore.has(c));
      const others = chromePids().filter(p => p !== chrome.pid);
      // A Chrome makes its clone as it starts, so one that was already running before this run can't own a new clone:
      // only a Chrome started during the run (and still running) might.
      const startedDuring = others.filter(p => !pidsBefore.has(p));
      let removed = [];
      if (!others.length) removed = fresh;
      else if (!startedDuring.length) { removed = fresh; if (fresh.length) notes.push(`${others.length} other Chrome process(es) running, all started before this run: removed this run's clone(s)`); }
      else if (ownClone && fresh.includes(ownClone)) { removed = [ownClone]; notes.push(`${others.length} other Chrome process(es) running: removed only this run's own clone`); }
      else if (fresh.length) notes.push(`${others.length} other Chrome process(es) running and started during this run and this run's clone is unknown: left ${fresh.length} new clone(s) in ${cloneDir}`);
      for (const c of removed) { try { fs.rmSync(path.join(cloneDir, c), { recursive: true, force: true }); } catch {} }
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
      const left = listClones().filter(c => !clonesBefore.has(c));
      const res = { exited: exited || chrome.exitCode !== null || chrome.signalCode !== null, exitCode: chrome.exitCode, signal: chrome.signalCode, freshClones: fresh.length, removed: removed.length, clonesLeft: left.length, notes };
      log(`chrome closed: ${JSON.stringify(res)}`);
      return res;
    })(); return closed;
  }

  return { page, close, pid: chrome.pid, chrome };
}
