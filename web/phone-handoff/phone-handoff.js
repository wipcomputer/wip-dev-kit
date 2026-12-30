// Reusable per-origin phone handoff client (WebCrypto ECDSA P-256 + IndexedDB + short polling).
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
(function (root) {
  'use strict';

  const STORE_NAME = 'identity';
  const IDENTITY_KEY = 'current';
  const enc = new TextEncoder();

  function toB64u(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let bin = '';
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64u(str) {
    if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str)) throw new Error('Invalid base64url');
    const pad = str.length % 4;
    const norm = str.replace(/-/g, '+').replace(/_/g, '/') + (pad ? '='.repeat(4 - pad) : '');
    const bin = atob(norm);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function canonicalStringify(value) {
    if (value === null) return 'null';
    const t = typeof value;
    if (t === 'boolean') return value ? 'true' : 'false';
    if (t === 'number') {
      if (!Number.isSafeInteger(value)) throw new Error('Canonical JSON allows safe integers only');
      return String(value);
    }
    if (t === 'string') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonicalStringify).join(',') + ']';
    if (t === 'object') {
      const keys = Object.keys(value)
        .filter(k => value[k] !== undefined)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalStringify(value[k])).join(',') + '}';
    }
    throw new Error('Unsupported canonical JSON type: ' + t);
  }

  async function sha256(bytes) {
    return new Uint8Array(await root.crypto.subtle.digest('SHA-256', bytes));
  }

  async function computeFingerprint(pubB64u) {
    const raw = fromB64u(pubB64u);
    return toB64u((await sha256(raw)).slice(0, 16));
  }

  async function computeMatchCode(pairId, browserPubKey, phoneApprovalPubKey) {
    const digest = await sha256(enc.encode(`wip.handoff.match.v1|${pairId}|${browserPubKey}|${phoneApprovalPubKey}`));
    const num = ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
    return String(num % 1000000).padStart(6, '0');
  }

  async function verifyCanonical(pubB64u, msg, sigB64u) {
    try {
      const key = await root.crypto.subtle.importKey(
        'raw', fromB64u(pubB64u), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']
      );
      return await root.crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' }, key, fromB64u(sigB64u), enc.encode(canonicalStringify(msg))
      );
    } catch {
      return false;
    }
  }

  async function signCanonical(privateKey, msg) {
    const sig = await root.crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' }, privateKey, enc.encode(canonicalStringify(msg))
    );
    return toB64u(sig);
  }

  function randomNonce() {
    const bytes = new Uint8Array(24);
    root.crypto.getRandomValues(bytes);
    return toB64u(bytes);
  }

  function defaultBrowserLabel() {
    const ua = (navigator && navigator.userAgent) || '';
    const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const os = /Mac OS X/.test(ua) ? 'Mac' : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Computer';
    return `${browser} on ${os}`;
  }

  function openDb(name) {
    return new Promise((resolve, reject) => {
      const req = root.indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadRecord(dbName, key) {
    const db = await openDb(dbName);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const r = tx.objectStore(STORE_NAME).get(key);
      r.onsuccess = () => { db.close(); resolve(r.result || null); };
      r.onerror = () => { db.close(); reject(r.error); };
    });
  }

  async function updateRecord(dbName, key, mutator) {
    const db = await openDb(dbName);
    return new Promise((resolve, reject) => {
      let settled = false;
      let result;
      const finish = (fn, arg) => {
        if (settled) return;
        settled = true;
        try { db.close(); } catch {}
        fn(arg);
      };
      let tx;
      try {
        tx = db.transaction(STORE_NAME, 'readwrite');
      } catch (err) {
        finish(reject, err);
        return;
      }
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        try {
          const out = mutator(getReq.result || null);
          result = out;
          if (out && out.write) store.put(out.value, key);
        } catch (err) {
          try { tx.abort(); } catch {}
          finish(reject, err);
        }
      };
      getReq.onerror = () => finish(reject, getReq.error || new Error('idb_read_failed'));
      tx.oncomplete = () => finish(resolve, result);
      tx.onerror = () => finish(reject, tx.error || new Error('idb_tx_failed'));
      tx.onabort = () => finish(reject, tx.error || new Error('idb_tx_aborted'));
    });
  }

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  let instance = null;

  function install(opts) {
    opts = opts || {};
    const cfg = {
      appId: opts.appId || 'aptik-music',
      appName: opts.appName || 'Aptik Music',
      relayUrl: String(opts.relayUrl || '').replace(/\/+$/, ''),
      installUrl: opts.installUrl || '',
      browserLabel: opts.browserLabel || defaultBrowserLabel(),
      storageName: opts.storageName || `wip-phone-handoff-${opts.appId || 'default'}`,
      pollIntervalMs: Number(opts.pollIntervalMs || 1200),
      fetchFn: opts.fetch || ((u, i) => root.fetch(u, i)),
      onStatusChange: opts.onStatusChange || (() => {}),
    };

    let pollTimer = null;
    let dialog = null;
    let lastFocus = null;
    let activeResume = null;
    let activeSend = null;
    let dialogSession = 0;

    function stopPolling() {
      if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    }

    function samePairing(a, b) {
      return !!(a && b && a.pairId === b.pairId && (a.rev || 0) === (b.rev || 0));
    }

    function captureOpenerFocus() {
      if (!dialog || dialog.hidden) {
        const ae = document.activeElement;
        lastFocus = (ae && ae !== document.body && (!dialog || !dialog.contains(ae))) ? ae : null;
      }
    }

    async function getIdentity() {
      const rec = await loadRecord(cfg.storageName, IDENTITY_KEY);
      if (rec && rec.privateKey && rec.browserPubKey) return rec;
      const kp = await root.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
      const rawPub = await root.crypto.subtle.exportKey('raw', kp.publicKey);
      const res = await updateRecord(cfg.storageName, IDENTITY_KEY, current => {
        if (current && current.privateKey && current.browserPubKey) return { write: false, value: current };
        return {
          write: true,
          value: { privateKey: kp.privateKey, browserPubKey: toB64u(rawPub), pairing: null, pairingRev: 0, attemptSeq: 0 },
        };
      });
      return res.value;
    }

    function isExpired(expSec) {
      return Math.floor(Date.now() / 1000) >= expSec;
    }

    function cancelledError() {
      const err = new Error('session_cancelled');
      err.code = 'session_cancelled';
      return err;
    }

    async function postSigned(path, id, msg, opts) {
      const { deadlineMs, isCancelled } = opts || {};
      if (isCancelled && isCancelled()) throw cancelledError();
      if (!cfg.relayUrl) throw new Error('No relay URL is configured for this site yet.');
      const sig = await signCanonical(id.privateKey, msg);
      if (isCancelled && isCancelled()) throw cancelledError();
      let controller = null;
      let timer = null;
      if (typeof deadlineMs === 'number' && Number.isFinite(deadlineMs)) {
        const remaining = deadlineMs - Date.now();
        if (remaining <= 0) {
          const err = new Error('request_deadline_exceeded');
          err.code = 'deadline_exceeded';
          throw err;
        }
        if (typeof AbortController === 'function') {
          controller = new AbortController();
          timer = setTimeout(() => controller.abort(), remaining);
        }
      }
      try {
        const fetchOpts = {
          method: 'POST',
          redirect: 'error',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ msg, sig }),
        };
        if (controller) fetchOpts.signal = controller.signal;
        const res = await cfg.fetchFn(`${cfg.relayUrl}${path}`, fetchOpts);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          const err = new Error(json.error || `relay_http_${res.status}`);
          err.status = res.status;
          throw err;
        }
        return json;
      } catch (err) {
        if (err && err.name === 'AbortError' && typeof deadlineMs === 'number') {
          const e = new Error('request_deadline_exceeded');
          e.code = 'deadline_exceeded';
          throw e;
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    function isValidRawPubKey(b64u) {
      try { const raw = fromB64u(b64u); return raw.length === 65 && raw[0] === 0x04; } catch { return false; }
    }

    function ensureDialog() {
      if (dialog) return dialog;
      dialog = document.createElement('div');
      dialog.className = 'wph-backdrop';
      dialog.hidden = true;
      dialog.innerHTML = `<div class="wph-dialog" role="dialog" aria-modal="true" aria-labelledby="wph-title"><button type="button" class="wph-close" aria-label="Close">&times;</button><div class="wph-body"></div></div>`;
      document.body.appendChild(dialog);
      dialog.querySelector('.wph-close').addEventListener('click', close);
      dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
      document.addEventListener('keydown', e => {
        if (!dialog || dialog.hidden) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); close(); return; }
        if (e.key === 'Tab') {
          const focusable = [...dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
            .filter(el => !el.disabled && el.offsetParent !== null);
          if (!focusable.length) return;
          const first = focusable[0], last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }, true);
      return dialog;
    }

    function restoreFocus() {
      if (!dialog || dialog.hidden) return;
      if (!dialog.contains(document.activeElement)) {
        const target = dialog.querySelector('.wph-primary') || dialog.querySelector('[data-wph-action]') || dialog.querySelector('.wph-close');
        if (target && target.focus) target.focus();
      }
    }

    function render(html) {
      const el = ensureDialog();
      el.querySelector('.wph-body').innerHTML = html;
      if (el.hidden) el.hidden = false;
      restoreFocus();
    }

    function close() {
      dialogSession++;
      stopPolling();
      activeResume = null;
      activeSend = null;
      if (dialog) dialog.hidden = true;
      const target = lastFocus;
      lastFocus = null;
      if (target && target.isConnected && target.focus) { try { target.focus(); } catch {} }
    }

    async function renderUnpaired(message, expectedSession, opts) {
      let session;
      if (expectedSession === undefined) {
        captureOpenerFocus();
        session = ++dialogSession;
        stopPolling();
        activeResume = null;
        activeSend = null;
      } else {
        session = expectedSession;
      }
      let id, fp;
      try {
        id = await getIdentity();
        if (session !== dialogSession) return;
        fp = await computeFingerprint(id.browserPubKey);
        if (session !== dialogSession) return;
        if (expectedSession !== undefined) {
          id = await getIdentity();
          if (session !== dialogSession) return;
          const allowPairing = opts && opts.allowPairing;
          if (id.pairing && !samePairing(id.pairing, allowPairing)) {
            activeSend = null;
            renderReconciled(
              `Connected to ${id.pairing.phoneName}`,
              `This browser is now connected to ${id.pairing.phoneName}. Start a fresh send to play there.`,
              session
            );
            return;
          }
        }
      } catch (err) {
        if (session === dialogSession && (!dialog || dialog.hidden)) lastFocus = null;
        throw err;
      }
      const basePairing = expectedSession === undefined ? (id.pairing || null) : ((opts && opts.allowPairing) || null);
      const installBlock = cfg.installUrl && root.WipQrSvg
        ? `<div class="wph-qr">${root.WipQrSvg.toSvg(cfg.installUrl, { margin: 3 })}</div><p class="wph-small"><a href="${esc(cfg.installUrl)}" target="_blank" rel="noopener">Open download link</a></p>`
        : `<p class="wph-small">Install ${esc(cfg.appName)} from Xcode or your private TestFlight invite.</p>`;
      const resumeBlock = activeResume
        ? `<div class="wph-actions"><button type="button" class="wph-btn" data-wph-action="resume">Resume here</button></div>`
        : '';

      render(`
        <h2 id="wph-title">Connect ${esc(cfg.appName)} on iPhone</h2>
        <p class="wph-lead">${esc(message || `You haven't connected ${cfg.appName} on your iPhone to this browser yet.`)}</p>
        ${resumeBlock}
        <div class="wph-steps">
          <section class="wph-step">
            <div class="wph-step-num">1. Get ${esc(cfg.appName)}</div>
            ${installBlock}
          </section>
          <section class="wph-step">
            <div class="wph-step-num">2. Sync this computer</div>
            <div class="wph-pair-area"><p class="wph-small">Generate a short-lived QR code and scan it inside ${esc(cfg.appName)}.</p>
            <button type="button" class="wph-btn wph-primary" data-wph-action="start-pair">Show sync QR code</button></div>
          </section>
        </div>
      `);
      const resumeBtn = dialog.querySelector('[data-wph-action="resume"]');
      if (resumeBtn) resumeBtn.addEventListener('click', () => { if (session !== dialogSession) return; const fn = activeResume; activeResume = null; close(); if (fn) fn(); });
      dialog.querySelector('[data-wph-action="start-pair"]').addEventListener('click', () => { if (session !== dialogSession) return; startPairing(id, fp, session, basePairing); });
    }

    function renderReconciled(title, lead, session) {
      render(`
        <h2 id="wph-title">${esc(title)}</h2>
        <p class="wph-lead">${esc(lead)}</p>
        <div class="wph-actions">
          ${activeResume ? `<button type="button" class="wph-btn" data-wph-action="resume">Resume here</button>` : ''}
          <button type="button" class="wph-btn wph-primary" data-wph-action="done">Close</button>
        </div>
      `);
      const resumeBtn = dialog.querySelector('[data-wph-action="resume"]');
      if (resumeBtn) resumeBtn.addEventListener('click', () => { if (session !== dialogSession) return; const fn = activeResume; activeResume = null; close(); if (fn) fn(); });
      dialog.querySelector('[data-wph-action="done"]').addEventListener('click', () => { if (session !== dialogSession) return; close(); });
    }

    async function startPairing(id, fp, expectedSession, basePairing) {
      const session = expectedSession === undefined ? dialogSession : expectedSession;
      if (session !== dialogSession || !dialog || dialog.hidden) return;
      stopPolling();
      const area = dialog.querySelector('.wph-pair-area');
      if (!area) return;
      area.innerHTML = `<p class="wph-small">Creating pairing session...</p>`;
      restoreFocus();
      try {
        const claim = await updateRecord(cfg.storageName, IDENTITY_KEY, current => {
          if (!current || session !== dialogSession || !dialog || dialog.hidden) {
            return { write: false, attemptSeq: null };
          }
          const attemptSeq = (current.attemptSeq || 0) + 1;
          return { write: true, value: { ...current, attemptSeq }, attemptSeq };
        });
        const pairAttempt = claim && claim.attemptSeq;
        if (!pairAttempt || session !== dialogSession || !dialog || dialog.hidden) return;
        const now = Math.floor(Date.now() / 1000);
        const res = await postSigned('/v1/pair/start', id, {
          v: 1,
          type: 'wip.handoff.pair.start.v1',
          appId: cfg.appId,
          origin: root.location.origin,
          browserLabel: cfg.browserLabel,
          browserPubKey: id.browserPubKey,
          iat: now,
          nonce: randomNonce(),
        }, { isCancelled: () => session !== dialogSession || !dialog || dialog.hidden });
        if (session !== dialogSession || !dialog || dialog.hidden) return;
        if (res.fp && res.fp !== fp) {
          throw new Error('relay_fp_mismatch');
        }
        const qrText = JSON.stringify({ v: 1, relay: cfg.relayUrl, token: res.token, fp });
        const qrSvg = root.WipQrSvg ? root.WipQrSvg.toSvg(qrText, { margin: 3 }) : `<pre class="wph-small">${esc(qrText)}</pre>`;
        area.innerHTML = `
          <div class="wph-qr">${qrSvg}</div>
          <p class="wph-small">Open ${esc(cfg.appName)} on iPhone, tap <strong>Scan Computer QR Code</strong>, and approve with Face ID.</p>
          <p class="wph-status">Waiting for iPhone scan...</p>
        `;
        restoreFocus();
        pollPairing(id, res.pairId, session, pairAttempt, basePairing);
      } catch (err) {
        if ((err && err.code === 'session_cancelled') || session !== dialogSession || !dialog || dialog.hidden) return;
        area.innerHTML = `<p class="wph-error">Could not reach the relay (${esc(err.message)}).</p>
          <button type="button" class="wph-btn" data-wph-action="retry-pair">Try again</button>`;
        area.querySelector('[data-wph-action="retry-pair"]').addEventListener('click', () => { if (session !== dialogSession) return; startPairing(id, fp, session, basePairing); });
        restoreFocus();
      }
    }

    async function sendAfterConfirm(pending, expectedPairing) {
      const expectedSession = dialogSession + 1;
      try {
        await send(pending, expectedPairing);
      } catch (err) {
        if (!dialog || dialog.hidden || dialogSession !== expectedSession) return;
        render(`
          <h2 id="wph-title">Connected to ${esc(expectedPairing.phoneName)}</h2>
          <p class="wph-error">Connected, but could not send to phone (${esc(err && err.message ? err.message : 'storage error')}).</p>
          <div class="wph-actions">
            <button type="button" class="wph-btn wph-primary" data-wph-action="retry-send">Try again</button>
            <button type="button" class="wph-btn" data-wph-action="done">Close</button>
          </div>
        `);
        const retrySession = dialogSession;
        dialog.querySelector('[data-wph-action="retry-send"]').addEventListener('click', () => {
          if (retrySession !== dialogSession) return;
          sendAfterConfirm(pending, expectedPairing);
        });
        dialog.querySelector('[data-wph-action="done"]').addEventListener('click', () => {
          if (retrySession !== dialogSession) return;
          close();
        });
      }
    }

    async function pollPairing(id, pairId, expectedSession, pairAttempt, basePairing) {
      const session = expectedSession === undefined ? dialogSession : expectedSession;
      if (session !== dialogSession || !dialog || dialog.hidden) return;
      stopPolling();
      try {
        const now = Math.floor(Date.now() / 1000);
        const st = await postSigned('/v1/pair/status', id, {
          v: 1, type: 'wip.handoff.pair.status.v1', pairId, iat: now, nonce: randomNonce(),
        }, { isCancelled: () => session !== dialogSession || !dialog || dialog.hidden });
        if (session !== dialogSession || !dialog || dialog.hidden) return;
        if (st.status === 'awaiting_confirm' && st.matchCode && st.phoneApprovalPubKey && st.phoneDevicePubKey) {
          if (!isValidRawPubKey(st.phoneApprovalPubKey) || !isValidRawPubKey(st.phoneDevicePubKey)) {
            render(`<h2 id="wph-title">Pairing check failed</h2><p class="wph-error">Invalid phone public key. Close and try again.</p>`);
            return;
          }
          const localCode = await computeMatchCode(pairId, id.browserPubKey, st.phoneApprovalPubKey);
          if (session !== dialogSession || !dialog || dialog.hidden) return;
          if (localCode !== st.matchCode) {
            render(`<h2 id="wph-title">Pairing check failed</h2><p class="wph-error">The confirmation code did not match. Close and try again.</p>`);
            return;
          }
          render(`
            <h2 id="wph-title">Confirm ${esc(st.phoneName || 'your iPhone')}</h2>
            <p class="wph-lead">Make sure this 6-digit code matches what ${esc(cfg.appName)} shows on your iPhone.</p>
            <div class="wph-code" aria-label="Confirmation code">${esc(localCode)}</div>
            <div class="wph-actions">
              <button type="button" class="wph-btn wph-primary" data-wph-action="confirm-pair">Codes match: Confirm</button>
              <button type="button" class="wph-btn" data-wph-action="cancel-pair">Cancel</button>
            </div>
          `);
          const confirmBtn = dialog.querySelector('[data-wph-action="confirm-pair"]');
          let confirming = false;
          confirmBtn.addEventListener('click', async () => {
            if (confirming || session !== dialogSession || !dialog || dialog.hidden) return;
            confirming = true;
            const confirmSession = session;
            confirmBtn.disabled = true;
            let saved;
            try {
              await postSigned('/v1/pair/confirm', id, {
                v: 1, type: 'wip.handoff.pair.confirm.v1', pairId,
                matchCode: localCode, phoneApprovalPubKey: st.phoneApprovalPubKey,
                iat: Math.floor(Date.now() / 1000), nonce: randomNonce(),
              }, { isCancelled: () => confirmSession !== dialogSession || !dialog || dialog.hidden });
              saved = await updateRecord(cfg.storageName, IDENTITY_KEY, current => {
                if (!current || (current.attemptSeq || 0) !== pairAttempt) {
                  return { write: false, persisted: false, currentPairing: current ? (current.pairing || null) : null };
                }
                const rev = (current.pairingRev || 0) + 1;
                const nextPairing = {
                  pairId,
                  phoneName: st.phoneName || 'iPhone',
                  phoneDevicePubKey: st.phoneDevicePubKey,
                  phoneApprovalPubKey: st.phoneApprovalPubKey,
                  relayUrl: cfg.relayUrl,
                  pairedAt: Date.now(),
                  rev,
                  attemptId: pairAttempt,
                };
                return { write: true, value: { ...current, pairing: nextPairing, pairingRev: rev }, persisted: true, pairing: nextPairing, currentPairing: nextPairing };
              });
            } catch (err) {
              if ((err && err.code === 'session_cancelled') || confirmSession !== dialogSession || !dialog || dialog.hidden) return;
              render(`<h2 id="wph-title">Could not confirm</h2><p class="wph-error">${esc(err.message)}</p>`);
              return;
            }
            if (saved && saved.persisted) cfg.onStatusChange({ connected: true, phoneName: saved.pairing.phoneName });
            if (confirmSession !== dialogSession || !dialog || dialog.hidden) return;
            if (!saved || !saved.persisted) {
              activeSend = null;
              if (saved && saved.currentPairing) {
                renderReconciled(
                  `Connected to ${saved.currentPairing.phoneName}`,
                  `Another pairing replaced this code. This browser is now connected to ${saved.currentPairing.phoneName}.`,
                  confirmSession
                );
              } else {
                await renderUnpaired('This pairing code was replaced by another session. Generate a fresh code to continue.', confirmSession);
              }
              return;
            }
            if (activeSend) {
              const pending = activeSend;
              activeSend = null;
              await sendAfterConfirm(pending, saved.pairing);
            } else {
              render(`<h2 id="wph-title">Connected to ${esc(saved.pairing.phoneName)}</h2><p class="wph-lead">Tap the phone button on any supported track to send it to ${esc(cfg.appName)}.</p>`);
            }
          });
          dialog.querySelector('[data-wph-action="cancel-pair"]').addEventListener('click', () => { if (session !== dialogSession) return; close(); });
          return;
        }
        if (st.status === 'expired' || st.status === 'revoked') {
          await renderUnpaired('That pairing code expired. Generate a fresh code to continue.', session, { allowPairing: basePairing });
          return;
        }
        pollTimer = setTimeout(() => pollPairing(id, pairId, session, pairAttempt, basePairing), cfg.pollIntervalMs);
      } catch (err) {
        if ((err && err.code === 'session_cancelled') || session !== dialogSession || !dialog || dialog.hidden) return;
        const statusEl = dialog.querySelector('.wph-status');
        if (statusEl) statusEl.textContent = `Retrying... (${err.message})`;
        pollTimer = setTimeout(() => pollPairing(id, pairId, session, pairAttempt, basePairing), cfg.pollIntervalMs * 2);
      }
    }

    function renderFallback(title, note, phoneName, canDisconnect, id, targetPairing, session) {
      render(`
        <h2 id="wph-title">${esc(title)}</h2>
        <p class="wph-lead">${esc(note)}</p>
        <div class="wph-actions">
          ${activeResume ? `<button type="button" class="wph-btn wph-primary" data-wph-action="resume">Resume here</button>` : ''}
          ${canDisconnect ? `<button type="button" class="wph-btn" data-wph-action="disconnect">Disconnect ${esc(phoneName || 'iPhone')}</button>` : ''}
        </div>
      `);
      const resumeBtn = dialog.querySelector('[data-wph-action="resume"]');
      if (resumeBtn) resumeBtn.addEventListener('click', () => { if (session !== dialogSession) return; const fn = activeResume; activeResume = null; close(); if (fn) fn(); });
      const discBtn = dialog.querySelector('[data-wph-action="disconnect"]');
      if (discBtn && id) discBtn.addEventListener('click', () => { if (session !== dialogSession) return; disconnect(id, targetPairing); });
    }

    async function disconnect(id, explicitPairing) {
      const session = ++dialogSession;
      stopPolling();
      activeSend = null;
      const target = explicitPairing || (id && id.pairing) || null;
      const baseRev = (id && id.pairingRev) || 0;
      const baseAttempt = (id && id.attemptSeq) || 0;
      if (dialog && !dialog.hidden) {
        const btn = dialog.querySelector('[data-wph-action="disconnect"]');
        if (btn) btn.disabled = true;
        const oldResume = dialog.querySelector('[data-wph-action="resume"]');
        if (oldResume && activeResume) {
          const newResume = oldResume.cloneNode(true);
          oldResume.replaceWith(newResume);
          newResume.addEventListener('click', () => {
            if (session !== dialogSession) return;
            const fn = activeResume;
            activeResume = null;
            close();
            if (fn) fn();
          });
        }
      }
      let res = null;
      if (id) {
        res = await updateRecord(cfg.storageName, IDENTITY_KEY, current => {
          if (!current) return { write: false, cleared: false, currentPairing: null };
          if (target) {
            if (!current.pairing || current.pairing.pairId !== target.pairId || (current.pairing.rev || 0) !== (target.rev || 0)) {
              return { write: false, cleared: false, currentPairing: current.pairing || null };
            }
            const nextAttempt = (current.attemptSeq || 0) === (target.attemptId || 0)
              ? (current.attemptSeq || 0) + 1
              : (current.attemptSeq || 0);
            return {
              write: true,
              value: { ...current, pairing: null, pairingRev: (current.pairingRev || 0) + 1, attemptSeq: nextAttempt },
              cleared: true,
              currentPairing: null,
            };
          }
          if (current.pairing || (current.pairingRev || 0) !== baseRev || (current.attemptSeq || 0) !== baseAttempt) {
            return { write: false, cleared: false, currentPairing: current.pairing || null };
          }
          return {
            write: true,
            value: { ...current, pairing: null, attemptSeq: baseAttempt + 1 },
            cleared: false,
            currentPairing: null,
          };
        });
        if (res && res.cleared) {
          cfg.onStatusChange({ connected: false });
          postSigned('/v1/pair/revoke', id, {
            v: 1, type: 'wip.handoff.revoke.v1', pairId: target.pairId, role: 'browser',
            iat: Math.floor(Date.now() / 1000), nonce: randomNonce(),
          }, { deadlineMs: Date.now() + 10000 }).catch(() => {});
        }
      }
      if (session !== dialogSession || !dialog || dialog.hidden) return;
      if (res && !res.cleared && res.currentPairing) {
        renderReconciled(
          `Connected to ${res.currentPairing.phoneName}`,
          `This browser is now connected to ${res.currentPairing.phoneName}.`,
          session
        );
        return;
      }
      await renderUnpaired('Disconnected from your iPhone.', session);
    }

    async function verifyDecision(pairing, st, requestId, ctx) {
      const dm = st.decisionMsg;
      if (!dm || typeof st.decisionSig !== 'string') return false;
      if (
        dm.v !== 1 ||
        dm.type !== 'wip.handoff.decision.v1' ||
        dm.pairId !== pairing.pairId ||
        dm.requestId !== requestId ||
        dm.requestDigest !== ctx.expectedDigest ||
        dm.appId !== cfg.appId ||
        dm.action !== ctx.expectedAction ||
        dm.exp !== ctx.expectedExp ||
        dm.decision !== st.status
      ) {
        return false;
      }
      if (await verifyCanonical(pairing.phoneApprovalPubKey, dm, st.decisionSig)) return true;
      if ((st.status === 'declined' || st.status === 'failed') && pairing.phoneDevicePubKey) {
        return await verifyCanonical(pairing.phoneDevicePubKey, dm, st.decisionSig);
      }
      return false;
    }

    async function pollRequest(id, pairing, requestId, title, ctx, expectedSession) {
      const session = expectedSession === undefined ? dialogSession : expectedSession;
      if (session !== dialogSession || !dialog || dialog.hidden) return;
      stopPolling();
      if (isExpired(ctx.expectedExp)) {
        renderFallback('Request expired', 'Your iPhone did not respond before the deadline.', pairing.phoneName, true, id, pairing, session);
        return;
      }
      try {
        const st = await postSigned('/v1/requests/status', id, {
          v: 1, type: 'wip.handoff.req_status.v1', pairId: pairing.pairId,
          requestId, iat: Math.floor(Date.now() / 1000), nonce: randomNonce(),
        }, { deadlineMs: ctx.expectedExp * 1000, isCancelled: () => session !== dialogSession || !dialog || dialog.hidden });
        if (session !== dialogSession || !dialog || dialog.hidden) return;
        if (isExpired(ctx.expectedExp)) {
          renderFallback('Request expired', 'Your iPhone did not respond before the deadline.', pairing.phoneName, true, id, pairing, session);
          return;
        }
        if (st.status === 'approved' || st.status === 'declined' || st.status === 'failed') {
          const valid = await verifyDecision(pairing, st, requestId, ctx);
          if (session !== dialogSession || !dialog || dialog.hidden) return;
          if (isExpired(ctx.expectedExp)) {
            renderFallback('Request expired', 'Your iPhone did not respond before the deadline.', pairing.phoneName, true, id, pairing, session);
            return;
          }
          if (!valid) {
            renderFallback('Response could not be verified', 'The phone signature did not match this request.', pairing.phoneName, true, id, pairing, session);
            return;
          }
          if (st.status === 'approved') {
            activeResume = null;
            render(`
              <h2 id="wph-title">Playing on ${esc(pairing.phoneName)}</h2>
              <p class="wph-lead">${esc(title || 'Track')} was approved with Face ID and confirmed playing in ${esc(cfg.appName)}.</p>
              <div class="wph-actions">
                <button type="button" class="wph-btn wph-primary" data-wph-action="done">Done</button>
                <button type="button" class="wph-btn" data-wph-action="disconnect">Disconnect</button>
              </div>
            `);
            dialog.querySelector('[data-wph-action="done"]').addEventListener('click', () => { if (session !== dialogSession) return; close(); });
            dialog.querySelector('[data-wph-action="disconnect"]').addEventListener('click', () => { if (session !== dialogSession) return; disconnect(id, pairing); });
            return;
          }
          if (st.status === 'failed') {
            renderFallback('Playback failed on iPhone', 'Aptik could not start playback after approval.', pairing.phoneName, true, id, pairing, session);
            return;
          }
          renderFallback('Declined on iPhone', 'Playback was declined on your iPhone.', pairing.phoneName, true, id, pairing, session);
          return;
        }
        if (st.status === 'expired' || st.status === 'revoked') {
          renderFallback('Request expired', 'Your iPhone did not approve in time.', pairing.phoneName, true, id, pairing, session);
          return;
        }
        pollTimer = setTimeout(() => pollRequest(id, pairing, requestId, title, ctx, session), cfg.pollIntervalMs);
      } catch (err) {
        if ((err && err.code === 'session_cancelled') || session !== dialogSession || !dialog || dialog.hidden) return;
        if ((err && err.code === 'deadline_exceeded') || isExpired(ctx.expectedExp)) {
          renderFallback('Request expired', 'Your iPhone did not respond before the deadline.', pairing.phoneName, true, id, pairing, session);
          return;
        }
        renderFallback('Connection interrupted', `Could not check status (${err.message}).`, pairing.phoneName, true, id, pairing, session);
      }
    }

    async function send(req, expectedPairing) {
      req = req || {};
      captureOpenerFocus();
      const session = ++dialogSession;
      stopPolling();
      if (!expectedPairing) {
        activeResume = null;
        activeSend = null;
      }
      let id;
      try {
        id = await getIdentity();
      } catch (err) {
        if (session === dialogSession && (!dialog || dialog.hidden)) lastFocus = null;
        throw err;
      }
      if (session !== dialogSession) return { ok: false, reason: 'closed' };
      if (expectedPairing) {
        const same = id.pairing && id.pairing.pairId === expectedPairing.pairId && (id.pairing.rev || 0) === (expectedPairing.rev || 0);
        if (!same) {
          if (dialog && !dialog.hidden && session === dialogSession) {
            if (id.pairing) {
              renderReconciled(
                `Connected to ${id.pairing.phoneName}`,
                `Your connected iPhone changed. Start a fresh send to play on ${id.pairing.phoneName}.`,
                session
              );
            } else {
              await renderUnpaired(`This computer is no longer connected to ${expectedPairing.phoneName}.`, session);
            }
          }
          return { ok: false, reason: 'pairing_changed' };
        }
      }
      if (!id.pairing) {
        activeSend = req;
        await renderUnpaired(undefined, session);
        return { ok: false, reason: 'unpaired' };
      }
      const pairing = id.pairing;

      // Capture state and pause only when paired (never pause local playback on unpaired clicks).
      let payload = req.payload;
      let resumeFn = null;
      let displayTitle = req.title;
      let displaySubtitle = req.subtitle;
      if (typeof req.capture === 'function') {
        const snap = req.capture() || {};
        if (snap.payload !== undefined) payload = snap.payload;
        if (snap.title !== undefined) displayTitle = snap.title;
        if (snap.subtitle !== undefined) displaySubtitle = snap.subtitle;
        if (snap.wasPlaying && typeof snap.resume === 'function') resumeFn = snap.resume;
      } else {
        if (typeof req.onPause === 'function') req.onPause();
        if (typeof req.onResume === 'function') resumeFn = req.onResume;
      }
      activeResume = resumeFn || (expectedPairing ? activeResume : null);

      const now = Math.floor(Date.now() / 1000);
      const requestId = `req_${randomNonce()}`;
      const action = req.action || 'play';
      const exp = now + 90;
      const envelope = {
        v: 1,
        type: 'wip.handoff.request.v1',
        requestId,
        pairId: pairing.pairId,
        appId: cfg.appId,
        action,
        origin: root.location.origin,
        iat: now,
        exp,
        payload,
      };
      const expectedDigest = toB64u(await sha256(enc.encode(canonicalStringify(envelope))));
      if (session !== dialogSession) return { ok: false, reason: 'closed' };

      render(`
        <h2 id="wph-title">Sending to ${esc(pairing.phoneName)}...</h2>
        <p class="wph-lead">${esc(displayTitle || cfg.appName)}${displaySubtitle ? ` · ${esc(displaySubtitle)}` : ''}</p>
        <p class="wph-status">Waiting for Face ID approval on your iPhone.</p>
        <div class="wph-actions">
          ${activeResume ? `<button type="button" class="wph-btn" data-wph-action="resume">Resume here</button>` : ''}
          <button type="button" class="wph-btn" data-wph-action="disconnect">Disconnect</button>
        </div>
      `);
      const resumeBtn = dialog.querySelector('[data-wph-action="resume"]');
      if (resumeBtn) resumeBtn.addEventListener('click', () => { if (session !== dialogSession) return; const fn = activeResume; activeResume = null; close(); if (fn) fn(); });
      dialog.querySelector('[data-wph-action="disconnect"]').addEventListener('click', () => { if (session !== dialogSession) return; disconnect(id, pairing); });

      try {
        const res = await postSigned('/v1/requests', id, envelope, {
          deadlineMs: exp * 1000,
          isCancelled: () => session !== dialogSession || !dialog || dialog.hidden,
        });
        if (session !== dialogSession || !dialog || dialog.hidden) return { ok: false, reason: 'closed' };
        if (isExpired(exp)) {
          renderFallback('Request expired', 'Your iPhone did not respond before the deadline.', pairing.phoneName, true, id, pairing, session);
          return { ok: false, reason: 'expired' };
        }
        const statusEl = dialog.querySelector('.wph-status');
        if (statusEl) {
          statusEl.textContent = res.apns && res.apns.ok
            ? `Alert sent. Approve with Face ID in ${cfg.appName}.`
            : `Waiting for ${cfg.appName}. Open the app on your iPhone to approve with Face ID.`;
        }
        pollRequest(id, pairing, requestId, displayTitle, { expectedDigest, expectedAction: action, expectedExp: exp }, session);
        return { ok: true, requestId };
      } catch (err) {
        if (err && err.code === 'session_cancelled') return { ok: false, reason: 'closed' };
        if (err.status === 403 && /pair_not_active|revoked/.test(err.message)) {
          const res = await updateRecord(cfg.storageName, IDENTITY_KEY, current => {
            if (!current || !current.pairing) return { write: false, cleared: false, currentPairing: current ? (current.pairing || null) : null };
            if (current.pairing.pairId !== pairing.pairId || (current.pairing.rev || 0) !== (pairing.rev || 0)) {
              return { write: false, cleared: false, currentPairing: current.pairing || null };
            }
            return {
              write: true,
              value: { ...current, pairing: null, pairingRev: (current.pairingRev || 0) + 1 },
              cleared: true,
              currentPairing: null,
            };
          });
          if (res && res.cleared) cfg.onStatusChange({ connected: false });
          if (session === dialogSession && dialog && !dialog.hidden) {
            if (res && !res.cleared && res.currentPairing) {
              renderReconciled(
                `Connected to ${res.currentPairing.phoneName}`,
                `The previous connection ended, and this browser is now connected to ${res.currentPairing.phoneName}. Start a fresh send to play there.`,
                session
              );
            } else {
              activeSend = req;
              await renderUnpaired('This computer was disconnected from your iPhone.', session);
            }
          }
          return { ok: false, reason: 'revoked' };
        }
        if (session !== dialogSession || !dialog || dialog.hidden) return { ok: false, reason: 'closed' };
        if ((err && err.code === 'deadline_exceeded') || isExpired(exp)) {
          renderFallback('Request expired', 'Your iPhone did not respond before the deadline.', pairing.phoneName, true, id, pairing, session);
          return { ok: false, reason: 'expired' };
        }
        renderFallback('Could not send to phone', `The relay rejected the request (${err.message}).`, pairing.phoneName, true, id, pairing, session);
        return { ok: false, reason: err.message };
      }
    }

    async function state() {
      const id = await getIdentity();
      return {
        connected: !!id.pairing,
        phoneName: id.pairing ? id.pairing.phoneName : null,
        pairId: id.pairing ? id.pairing.pairId : null,
        browserPubKey: id.browserPubKey,
      };
    }

    instance = { send: req => send(req), state, openPairing: () => renderUnpaired(), disconnect: async () => disconnect(await getIdentity()), close };
    return instance;
  }

  root.WipHandoff = {
    install,
    send: req => { if (!instance) throw new Error('Call WipHandoff.install() first'); return instance.send(req); },
    state: () => { if (!instance) throw new Error('Call WipHandoff.install() first'); return instance.state(); },
    openPairing: () => { if (!instance) throw new Error('Call WipHandoff.install() first'); return instance.openPairing(); },
    crypto: { toB64u, fromB64u, canonicalStringify, computeFingerprint, computeMatchCode, verifyCanonical, signCanonical },
  };
})(typeof window !== 'undefined' ? window : globalThis);
