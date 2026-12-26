/* Page Dictate: go through a page item by item and dictate to the agent what to change.
 *
 * MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit. Made generic from a working
 * site's admin tool (Dec 7). Drop-in, no dependencies. Injects its own styles.
 *
 * The kit does the interaction; the site supplies its items and their ids. What it needs from the host:
 *
 *   PageDictate.install({
 *     mount: document.getElementById('page-dictate'),   // required: where the page goes (it fills it)
 *     token: 'from ?k= in the address',                  // serve.py's token for this run; sent on every request
 *     load: async () => ({ items, notes, title }),       // default: GET /api/items (serve.py)
 *     send: async note => savedNote,                     // default: POST /api/notes (serve.py)
 *     picture: item => url,                              // default: '/media?p=' + item.picture + '&k=' + token
 *     renderLabel: item => html,                         // default: item.label as lines, the first one stronger
 *     lang: 'en-US',                                     // speech recognition language (desktop)
 *     refreshMs: 20000,                                  // reload items and notes while the pop-up is closed
 *     storage: 'page-dictate',                           // prefix for the localStorage keys
 *   });
 *
 * An item: { id, page, title, picture?, quote?, label?, link? }. id is required, stable and unique.
 * A note, the shape WIP Computer Writer's page notes use too:
 *   { id, kind: 'change', page, item, quote, text, createdAt, sentAt, doneAt, done }
 * text is the owner's words, verbatim, at most 4000 characters. Times are milliseconds (Date.now()). The agent
 * sets doneAt and done (what it did). This script makes kind, page, item, quote, text and createdAt; the server
 * adds id and sentAt.
 *
 * CSS variables it reads when the host sets them: --bg, --fg, --fg-heading, --fg-muted, --rule, --font-sans,
 * --font-serif, --font-mono. localStorage: <storage>:at (the item on screen), <storage>:draft:<item id>.
 */
(function () {
  const CSS = `
.pd { --pd-bg: var(--bg, #fff); --pd-fg: var(--fg, #222); --pd-head: var(--fg-heading, #000); --pd-muted: var(--fg-muted, #777);
  --pd-rule: var(--rule, rgba(0,0,0,.12)); --pd-accent: #0a84ff; background: var(--pd-bg); color: var(--pd-fg);
  font-family: var(--font-sans, -apple-system, system-ui, sans-serif); -webkit-font-smoothing: antialiased; min-height: 100vh; }
.pd * { box-sizing: border-box; }
.pd-top { position: sticky; top: 0; z-index: 3; display: flex; align-items: center; gap: 12px; padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
  background: var(--pd-bg); border-bottom: 1px solid var(--pd-rule); }
.pd-top h1 { font: italic 400 24px var(--font-serif, Georgia, serif); margin: 0; color: var(--pd-head); flex: none; }
.pd-top select { margin-left: auto; max-width: 52vw; font: 12px var(--font-mono, ui-monospace, monospace); letter-spacing: .04em; color: var(--pd-fg);
  background: transparent; border: 1px solid var(--pd-rule); border-radius: 8px; padding: 6px 8px; }
.pd-main { max-width: 760px; margin: 0 auto; padding: 18px 16px calc(120px + env(safe-area-inset-bottom)); }
.pd-count { font: 11px var(--font-mono, ui-monospace, monospace); letter-spacing: .08em; color: var(--pd-muted); margin: 0 0 10px; display: flex; gap: 10px; align-items: baseline; }
.pd-count a { color: inherit; text-decoration: none; margin-left: auto; } .pd-count a:hover { opacity: .6; }
.pd-pic { display: block; width: 100%; max-height: 58vh; object-fit: contain; background: rgba(0,0,0,.04); border-radius: 4px; touch-action: pan-y; }
.pd-quote { margin: 0; padding: 14px 16px; border-left: 3px solid var(--pd-rule); font: 17px/1.55 var(--font-serif, Georgia, serif); color: var(--pd-head); white-space: pre-wrap; }
.pd-lbl { margin: 16px 0 0; font-size: 14px; line-height: 1.5; }
.pd-lbl div:first-child { font-weight: 500; font-size: 15px; color: var(--pd-head); }
.pd-notes { margin: 22px 0 0; padding: 0; list-style: none; }
.pd-notes li { font-size: 14px; line-height: 1.45; padding: 10px 12px; border-radius: 10px; background: rgba(0,0,0,.04); margin-top: 8px; white-space: pre-wrap; }
.pd-st { display: block; font: 10.5px var(--font-mono, ui-monospace, monospace); letter-spacing: .08em; text-transform: uppercase; color: var(--pd-muted); margin-bottom: 4px; white-space: normal; }
.pd-notes li.is-done .pd-st { color: #2e7d32; }
.pd-did { margin-top: 6px; font-size: 13px; color: var(--pd-muted); }
.pd-bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 3; display: flex; gap: 10px; justify-content: center; align-items: center;
  padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); background: var(--pd-bg); border-top: 1px solid var(--pd-rule); }
.pd button { font: 15px var(--font-sans, -apple-system, system-ui, sans-serif); border-radius: 999px; border: 1px solid var(--pd-rule); background: transparent;
  color: var(--pd-fg); padding: 12px 18px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.pd button:active { opacity: .6; }
.pd button.pd-primary { background: var(--pd-accent); border-color: var(--pd-accent); color: #fff; font-weight: 600; padding: 14px 34px; }
.pd-bar .pd-nav { width: 52px; padding: 12px 0; font-size: 20px; line-height: 1; }
.pd-sheet { position: fixed; inset: 0; z-index: 9; display: none; align-items: flex-end; justify-content: center; background: rgba(0,0,0,.35); }
.pd-sheet.is-on { display: flex; }
.pd-panel { width: 100%; max-width: 640px; background: var(--pd-bg); border-radius: 16px 16px 0 0; padding: 18px 16px calc(14px + env(safe-area-inset-bottom)); box-shadow: 0 -8px 40px rgba(0,0,0,.2); }
@media (min-width: 700px) { .pd-sheet { align-items: center; } .pd-panel { border-radius: 16px; } }
.pd-panel h2 { margin: 0 0 4px; font-size: 15px; font-weight: 600; color: var(--pd-head); }
.pd-hint { margin: 0 0 10px; font: 11px var(--font-mono, ui-monospace, monospace); letter-spacing: .04em; color: var(--pd-muted); }
.pd textarea { width: 100%; min-height: 140px; font: 17px/1.5 var(--font-sans, -apple-system, system-ui, sans-serif); color: var(--pd-head); background: rgba(0,0,0,.03);
  border: 1px solid var(--pd-rule); border-radius: 10px; padding: 12px; resize: vertical; }
.pd textarea:focus { outline: 2px solid var(--pd-accent); outline-offset: -1px; }
.pd-row { display: flex; gap: 10px; margin-top: 12px; align-items: center; }
.pd-grow { flex: 1; }
.pd button.pd-mic.is-on { color: #fff; background: #b3261e; border-color: #b3261e; }
.pd-toast { position: fixed; left: 50%; bottom: calc(90px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 10; background: #111; color: #fff;
  font-size: 13px; padding: 8px 14px; border-radius: 999px; opacity: 0; transition: opacity .2s; pointer-events: none; }
.pd-toast.is-on { opacity: 1; }`;

  const HTML = `
<div class="pd-top"><h1 class="pd-h1">Page Dictate</h1><select class="pd-go" aria-label="Go to an item"></select></div>
<main class="pd-main"><p class="pd-count">Loading…</p></main>
<div class="pd-bar">
  <button class="pd-nav pd-prev" type="button" aria-label="Previous item">‹</button>
  <button class="pd-primary pd-change" type="button">Change</button>
  <button class="pd-nav pd-next" type="button" aria-label="Next item">›</button>
</div>
<div class="pd-sheet" role="dialog" aria-modal="true">
  <div class="pd-panel">
    <h2 class="pd-sh-t"></h2>
    <p class="pd-hint">Say what should change. On an iPhone, tap the keyboard's microphone.</p>
    <textarea class="pd-t" maxlength="4000" aria-label="What should change"></textarea>
    <div class="pd-row"><button class="pd-mic" type="button" hidden>● Speak</button><span class="pd-grow"></span><button class="pd-cancel" type="button">Cancel</button><button class="pd-primary pd-save" type="button">Save</button></div>
  </div>
</div>
<div class="pd-toast" role="status"></div>`;

  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lines = l => (Array.isArray(l) ? l : String(l || '').split('\n')).map(x => String(x == null ? '' : x)).filter(x => x.trim());
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const stamp = ms => { if (!ms) return ''; const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  /* The iPhone and iPad dictate through the keyboard's microphone; the browser's own speech button is for desktops. */
  const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const defaultLabel = item => { const ls = lines(item.label); return ls.length ? `<div class="pd-lbl">${ls.map(x => `<div>${esc(x)}</div>`).join('')}</div>` : ''; };

  function install(opts) {
    const token = (opts && opts.token) || new URLSearchParams(location.search).get('k') || '';
    /* serve.py's defaults: every request carries this run's token. */
    async function defaultLoad() {
      const r = await fetch('/api/items', { cache: 'no-store', headers: { 'X-Page-Dictate-Token': token } });
      if (!r.ok) throw new Error('items ' + r.status);
      return r.json();
    }
    async function defaultSend(note) {
      const r = await fetch('/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Page-Dictate-Token': token }, body: JSON.stringify(note) });
      if (!r.ok) throw new Error('note ' + r.status);
      return (await r.json()).note;
    }
    const o = Object.assign({ load: defaultLoad, send: defaultSend, picture: it => '/media?p=' + encodeURIComponent(it.picture) + '&k=' + encodeURIComponent(token),
      renderLabel: defaultLabel, lang: 'en-US', refreshMs: 20000, storage: 'page-dictate' }, opts || {});
    if (!o.mount) throw new Error('PageDictate.install: mount is required');
    if (!document.getElementById('pd-style')) { const s = document.createElement('style'); s.id = 'pd-style'; s.textContent = CSS; document.head.append(s); }
    const root = o.mount; root.classList.add('pd'); root.innerHTML = HTML;
    const $ = s => root.querySelector(s);
    const sheet = $('.pd-sheet'), box = $('.pd-t'), main = $('.pd-main'), go = $('.pd-go'), mic = $('.pd-mic');
    const K_AT = o.storage + ':at', kDraft = id => o.storage + ':draft:' + id;
    let items = [], notes = [], i = 0, atId = store.get(K_AT), rec = null;

    const isOpen = () => sheet.classList.contains('is-on');
    const waiting = it => notes.some(n => n.item === it.id && !n.done);
    const name = it => it.title || it.id;

    async function load() {
      const d = await o.load();
      items = (d.items || []).filter(it => it && it.id); notes = d.notes || [];
      if (d.title) { $('.pd-h1').textContent = d.title; document.title = d.title; }
      const k = items.findIndex(it => it.id === atId); i = k >= 0 ? k : Math.min(i, Math.max(0, items.length - 1));
      go.innerHTML = items.map((it, n) => `<option value="${n}">${n + 1}. ${esc(name(it))}${waiting(it) ? ' ●' : ''}</option>`).join('');
      show();
    }

    function show() {
      const it = items[i];
      if (!it) { main.innerHTML = '<p class="pd-count">No items.</p>'; return; }
      atId = it.id; store.set(K_AT, it.id); go.value = String(i);
      const mine = notes.filter(n => n.item === it.id);
      main.innerHTML = `<p class="pd-count"><span>${i + 1} / ${items.length}</span>${it.link ? `<a href="${esc(it.link)}" target="_blank" rel="noopener">On the site ↗</a>` : ''}</p>`
        + (it.picture ? `<img class="pd-pic" alt="" src="${esc(o.picture(it))}">` : '')
        + (it.quote ? `<blockquote class="pd-quote">${esc(it.quote)}</blockquote>` : '')
        + o.renderLabel(it)
        + (mine.length ? `<ul class="pd-notes">${mine.map(n => `<li class="${n.done ? 'is-done' : ''}"><span class="pd-st">${n.done ? 'Done' : 'Waiting'} · ${esc(stamp(n.doneAt || n.sentAt || n.createdAt))}</span>${esc(n.text)}${typeof n.done === 'string' ? `<div class="pd-did">${esc(n.done)}</div>` : ''}</li>`).join('')}</ul>` : '');
      /* the pictures either side, ready */
      [items[i + 1], items[i - 1]].forEach(n => { if (n && n.picture) new Image().src = o.picture(n); });
    }

    const step = d => { if (!items.length) return; i = Math.max(0, Math.min(items.length - 1, i + d)); show(); window.scrollTo(0, 0); };

    /* A swipe across the item steps, like the photo viewer. */
    let x0 = null, y0 = 0;
    main.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    main.addEventListener('touchend', e => {
      if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    }, { passive: true });

    /* The pop-up opens straight from the tap, so the iPhone keyboard comes up ready for its microphone. */
    function readDraft(id) { try { return JSON.parse(store.get(kDraft(id)) || 'null'); } catch (e) { return null; } }
    function open() {
      const it = items[i]; if (!it) return;
      $('.pd-sh-t').textContent = `${i + 1}. ${name(it)}`;
      sheet.classList.add('is-on'); const d = readDraft(it.id); box.value = d ? d.text : ''; box.focus();
    }
    function close() { stopMic(); sheet.classList.remove('is-on'); box.blur(); }
    /* A draft survives a closed pop-up or a reload. Its createdAt is when the owner started it. */
    box.addEventListener('input', () => {
      const it = items[i]; if (!it) return; const d = readDraft(it.id);
      if (box.value.trim()) store.set(kDraft(it.id), JSON.stringify({ text: box.value, createdAt: d ? d.createdAt : Date.now() })); else store.del(kDraft(it.id));
    });

    async function save() {
      const it = items[i], text = box.value.trim(); if (!it) return; if (!text) { close(); return; }
      stopMic(); const btn = $('.pd-save'); btn.disabled = true;
      const d = readDraft(it.id), quote = it.quote || lines(it.label).join('\n');
      try {
        await o.send({ kind: 'change', page: it.page || '', item: it.id, quote, text, createdAt: d ? d.createdAt : Date.now() });
        store.del(kDraft(it.id)); close(); toast('Saved'); await load(); step(1);
      } catch (e) { toast('Not saved. Is the server running?'); }
      finally { btn.disabled = false; }
    }

    function toast(m) { const t = $('.pd-toast'); t.textContent = m; t.classList.add('is-on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('is-on'), 1400); }

    /* Speak: the browser's own speech recognition where it has one, not on the iPhone or iPad. */
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR && !isIOS()) mic.hidden = false;
    function startMic() {
      rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = o.lang;
      const base = box.value ? box.value.replace(/\s*$/, ' ') : ''; let fin = '';
      rec.onresult = e => {
        let mid = ''; for (let k = e.resultIndex; k < e.results.length; k++) { const r = e.results[k]; if (r.isFinal) fin += r[0].transcript; else mid += r[0].transcript; }
        box.value = base + fin + mid; box.dispatchEvent(new Event('input'));
      };
      rec.onend = () => { rec = null; mic.classList.remove('is-on'); mic.textContent = '● Speak'; };
      rec.start(); mic.classList.add('is-on'); mic.textContent = '■ Stop';
    }
    function stopMic() { if (rec) { rec.stop(); rec = null; } }

    $('.pd-change').onclick = open; $('.pd-cancel').onclick = close; $('.pd-save').onclick = save;
    mic.onclick = () => (rec ? stopMic() : startMic());
    $('.pd-prev').onclick = () => step(-1); $('.pd-next').onclick = () => step(1);
    go.onchange = e => { i = +e.target.value; show(); window.scrollTo(0, 0); };
    sheet.addEventListener('click', e => { if (e.target === sheet) close(); });
    document.addEventListener('keydown', e => {
      const on = isOpen();
      if (on && (e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(); }
      else if (on && e.key === 'Escape') close();
      else if (on || e.target === go) return;
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'c' || (e.key === 'Enter' && !(e.target.closest && e.target.closest('button, a')))) { e.preventDefault(); open(); }
    });

    /* The agent's edits and marks show up on their own: reload while the pop-up is closed and the page is in view. */
    const refresh = () => { if (!isOpen() && !document.hidden) load().catch(() => {}); };
    const timer = setInterval(refresh, o.refreshMs);
    document.addEventListener('visibilitychange', refresh);
    load().catch(() => { main.innerHTML = '<p class="pd-count">Can’t load. Is Page Dictate running? Open the address it printed, with its ?k=.</p>'; });

    return { reload: load, step, open, close, stop() { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); } };
  }

  window.PageDictate = { install };
})();
