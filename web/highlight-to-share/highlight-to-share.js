/* highlight-to-share v1.1.0 (wip-wip-kit@72b4e87). MIT License. Copyright (c) 2026 WIP Computer, Inc. */
/* Highlight to Share: select text on a page and get a link to the place it came from.
 *
 * A footer switch, "Highlight to share", on by default (green dot), off (red dot), remembered
 * in localStorage like wip.computer's "Local passkeys" switch. While it's on, selecting text inside
 * the page shows a small "Copy link to section" button next to the selection. The link points to the nearest
 * entry (an article), else the nearest section, else the top of the page. It copies the link, or
 * opens the share sheet on phones that have one.
 *
 * The link also carries the words that were selected (?hl=…). Whoever opens it lands on the same place,
 * and those words show in a selection-blue highlight (#c9dbfa; option highlight to change it) until they leave or refresh: the ?hl=
 * is taken out of the address as soon as it's read, so a refresh shows the page plain. Option quote: false
 * turns this off.
 *
 * Drop-in, no dependencies. The site tells it how to find targets:
 *
 *   HighlightToShare.install({
 *     toggleMount: document.querySelector('#hts-slot'),   // where the footer switch goes
 *     root: document,                                      // where selections count
 *     resolve(node) { return { page, id, label } | null }, // the target for a selected node
 *     url({ page, id }) { return location.origin + location.pathname + '#' + page + (id ? '/' + id : ''); },
 *   });
 *
 * Part of WIP Computer Dev Kit (wip-dev-kit).
 */
(function () {
  const KEY = 'hts:on';
  const isOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };   // on by default (Dec 5); turning it off is remembered
  const setOn = v => { try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch (e) {} };

  const CSS = `
  .hts-toggle { color: inherit; background: none; border: 0; padding: 0; font: inherit; letter-spacing: inherit; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
  .hts-toggle:hover { opacity: .7; }
  .hts-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #D32F2F; opacity: .45; }
  .hts-toggle[aria-pressed="true"] .hts-dot { background: #2E7D32; opacity: 1; }
  /* A light grey pill, like Claude's "Copy private link": dark text, soft edge, a check when it's copied. With a mark (option
     mark: { src, bg }), the site's mark sits first inside the pill, a small circle about 0.4 of the pill's height (like Siri's mark):
     ( [mark] Copy link to section | where ). The pill is 25% see-through, with a light blur behind it, like Apple's glass. */
  .hts-pop { position: absolute; z-index: 90; display: none; font: 500 calc(13px * var(--ts, 1))/1 var(--font-sans, -apple-system, BlinkMacSystemFont, sans-serif); letter-spacing: 0;
    color: var(--hts-ink, #1a1a1a); background: none; border: 0; padding: 0; cursor: pointer; white-space: nowrap; text-align: center; -webkit-tap-highlight-color: transparent; }
  .hts-pop.is-shown { display: inline-flex; align-items: center; gap: 8px; }
  .hts-pop .hts-pill { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 38px; box-sizing: border-box; padding: 0 18px;
    background: var(--hts-bg, rgba(244,244,244,.75)); -webkit-backdrop-filter: blur(14px) saturate(1.4); backdrop-filter: blur(14px) saturate(1.4); border: .5px solid var(--hts-border, rgba(0,0,0,.12)); border-radius: 999px; box-shadow: 0 6px 20px var(--hts-shadow, rgba(0,0,0,.10)); }
  .hts-pop.has-mark .hts-pill { padding-left: 11px; gap: 10px; }   /* like Siri's pill: the mark small, centred in a square at the left end ((38 - 16) / 2 = 11px in), a roomier gap before the words */   /* the shape of Apple's edit menu (a capsule, a hairline between parts) */
  .hts-pop:hover .hts-pill { background: var(--hts-bg-hover, rgba(228,228,228,.85)); }
  .hts-pop .hts-sep { width: .5px; align-self: stretch; margin: 9px 2px; background: var(--hts-sep, rgba(0,0,0,.16)); }
  .hts-pop .hts-sep:empty:last-child, .hts-pop .hts-where:empty, .hts-pop .hts-where:empty ~ * { display: none; }
  .hts-pop .hts-mark { flex: none; display: none; width: 16px; height: 16px; border-radius: 50%; background: var(--hts-mark-bg, #000); align-items: center; justify-content: center; }
  .hts-pop.has-mark .hts-mark { display: inline-flex; }
  .hts-pop .hts-mark i { width: 10px; height: 10px; background: #fff; -webkit-mask: var(--hts-mark) center / contain no-repeat; mask: var(--hts-mark) center / contain no-repeat; }   /* the mark well inside its circle */
  .hts-pop .hts-pill { max-width: calc(100vw - 16px); min-width: 0; }

  .hts-pop .hts-text { flex: none; }
  .hts-pop .hts-where { display: block; flex: 0 1 auto; min-width: 0; max-width: 46vw; overflow: hidden; text-overflow: ellipsis; }   /* a long name ends in an ellipsis */
  .hts-pop small { color: var(--hts-muted, #6b6b6b); font-size: calc(12px * var(--ts, 1)); font-weight: 400; }
  .hts-pop svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  :root[data-theme="dark"], :root[data-theme="slate"], :root[data-theme="black"], :root.dark {
    --hts-ink: #f2f4f8; --hts-muted: #a6aebf; --hts-bg: rgba(36,40,48,.82);
    --hts-bg-hover: rgba(48,53,64,.90); --hts-border: rgba(255,255,255,.16);
    --hts-sep: rgba(255,255,255,.18); --hts-shadow: rgba(0,0,0,.38);
  }
  /* The shared words, where the link lands: three slow 45 BPM (1.333s) pulses of selection blue (#c9dbfa), then fades off */
  @keyframes hts-pulse { 0%, 100% { background: transparent; } 38% { background: var(--hts-hl, #c9dbfa); } }
  mark.hts-hl { color: inherit; background: transparent; border-radius: 2px; box-decoration-break: clone; -webkit-box-decoration-break: clone; animation: hts-pulse 1.333s ease-in-out 3 forwards; }
  @media (prefers-reduced-motion: reduce) { mark.hts-hl { background: var(--hts-hl, #c9dbfa); animation: none; } }`;

  /* Find the shared words inside root (whitespace and letter case don't matter, so CSS capitals and line breaks still match) and mark them. */
  function markQuote(root, q) {
    const want = q.replace(/\s+/g, ' ').trim().toLowerCase(); if (!want || !root) return null;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement && !n.parentElement.closest('script, style, noscript, .hts-pop, [hidden]') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    let flat = '', map = [], prevSpace = true;   /* flat: the text with runs of whitespace as one space; map[i]: the node and offset of flat[i] */
    for (let n; (n = walk.nextNode());) { const t = n.nodeValue; for (let i = 0; i < t.length; i++) { const sp = /\s/.test(t[i]); if (sp && prevSpace) continue; flat += sp ? ' ' : t[i].toLowerCase(); map.push([n, i]); prevSpace = sp; } }
    const at = flat.indexOf(want); if (at < 0) return null;
    const end = at + want.length - 1, parts = new Map();
    for (let i = at; i <= end; i++) { const [n, off] = map[i]; const r = parts.get(n); if (r) r[1] = off + 1; else parts.set(n, [off, off + 1]); }
    let first = null;
    for (const [n, [a, b]] of parts) { const rg = document.createRange(); rg.setStart(n, a); rg.setEnd(n, b); const m = document.createElement('mark'); m.className = 'hts-hl'; try { rg.surroundContents(m); first = first || m; } catch (e) {} }
    return first;
  }

  function install(opts) {
    const o = Object.assign({ root: document, url: t => location.origin + location.pathname + '#' + t.page + (t.id ? '/' + t.id : '') }, opts || {});
    if (!o.resolve) throw new Error('HighlightToShare: resolve(node) is required');
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);

    // Landing from a shared link: read ?hl=, take it out of the address (so a refresh shows the page plain), then mark the
    // words once the site has drawn the place the link points to (the element named after the last part of the #address).
    const hl = o.quote === false ? null : new URLSearchParams(location.search).get('hl');
    if (hl) {
      const landId = decodeURIComponent((location.hash.split('/').pop() || '').replace(/^#/, ''));   /* read now: a site may shorten the #address once it has scrolled there */
      try { const u = new URL(location.href); u.searchParams.delete('hl'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) {}
      if (o.highlight) document.documentElement.style.setProperty('--hts-hl', o.highlight);   /* a site may pick its own highlight colour */
      let tries = 0; const find = () => {
        const el = landId && document.getElementById(landId);
        const root = el || document.querySelector('[data-page].is-active') || document.body;
        const hit = markQuote(root, hl) || markQuote(document.body, hl);
        if (hit) {
          if (o.scrollToHighlight !== false) {
            try { hit.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); } catch (e) {}
          }
          return;
        }
        if (++tries > 25) return; setTimeout(find, 200); };
      setTimeout(find, 300);
    }

    // The switch, in each place the site asks for (a site may have two footers: desktop and phone)
    const mounts = [].concat(o.toggleMount || []).filter(Boolean);
    const buttons = mounts.map(m => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'hts-toggle';
      b.innerHTML = '<span class="hts-dot" aria-hidden="true"></span><span class="hts-label"></span>';
      m.appendChild(b); return b;
    });
    const paint = () => buttons.forEach(b => { const on = isOn(); b.setAttribute('aria-pressed', String(on)); b.querySelector('.hts-label').textContent = 'Highlight to share ' + (on ? 'on' : 'off'); });
    buttons.forEach(b => b.addEventListener('click', () => { setOn(!isOn()); paint(); if (!isOn()) hide(); }));
    paint();

    // The pop-up
    const pop = document.createElement('button'); pop.type = 'button'; pop.className = 'hts-pop';
    pop.innerHTML = '<span class="hts-pill"><span class="hts-mark" aria-hidden="true"><i></i></span><span class="hts-text" style="display:inline-flex;align-items:center;gap:6px">Copy link to section</span><span class="hts-sep" aria-hidden="true"></span><small class="hts-where"></small></span>';
    if (o.mark && o.mark.src) { pop.classList.add('has-mark'); pop.style.setProperty('--hts-mark', `url("${o.mark.src}")`); if (o.mark.bg) pop.style.setProperty('--hts-mark-bg', o.mark.bg); }
    document.body.appendChild(pop);
    let target = null;
    const hide = () => { pop.classList.remove('is-shown'); target = null; };

    const place = () => {
      if (!isOn() || document.documentElement.classList.contains('has-lesa-bucky')) return hide();
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !String(sel).trim()) { if (Date.now() < pressing) return; return hide(); }   /* a phone clears the selection as the pill is tapped: keep it up for the tap */
      const range = sel.getRangeAt(0);
      const start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      if (!start || (o.root !== document && !o.root.contains(start))) return hide();
      if (start.closest('input, textarea, [contenteditable="true"], .hts-pop, .hts-toggle')) return hide();
      const t = o.resolve(start);
      if (!t) return hide();
      target = t; target.quote = String(sel).replace(/\s+/g, ' ').trim().slice(0, 300);   /* the selected words travel with the link */
      pop.querySelector('.hts-text').textContent = 'Copy link to section';
      pop.querySelector('.hts-where').textContent = t.label || '';   /* the place's name alone, after the hairline (no › before it) */
      pop.querySelector('.hts-sep').hidden = !t.label;
      const rects = range.getClientRects(); const r = rects.length ? rects[rects.length - 1] : range.getBoundingClientRect();
      pop.classList.add('is-shown');
      const w = pop.offsetWidth;
      // Phones: the system's own menu (Copy, Look Up…) always comes up beside the selection, and the page can't ask where.
      // iOS puts it just above the selection when there's room, else just below. So the pill sits next to it, always in
      // the same relation: above the menu when the menu is above, below the menu when the menu is below (a selection near
      // the top). If there's no room above (the header), the pill goes just below the selection instead. It stays clear of
      // anything marked data-hts-avoid (such as a mini player) and is centred on the selection.
      if (touch.matches) {
        const vv = window.visualViewport, vh = vv ? vv.height : window.innerHeight, vTop = vv ? vv.offsetTop : 0, sb = range.getBoundingClientRect(), h = pop.offsetHeight;
        const MENU = 48, GAP_SEL = 18, GAP = 12;   /* the iOS edit menu's height and its distance from the selection (past the handles), with room to spare (Dec 6: it touched at 44, 14, 8) */
        const cs = getComputedStyle(document.documentElement), head = (parseFloat(cs.getPropertyValue('--tb-h')) || 0) + (parseFloat(cs.getPropertyValue('--crumbs-h')) || 0);
        let floor = vTop + vh - 8; document.querySelectorAll('[data-hts-avoid]').forEach(el => { const b = el.getBoundingClientRect(); if (b.height && getComputedStyle(el).visibility !== 'hidden' && b.top < window.innerHeight) floor = Math.min(floor, b.top - 8); });
        const menuAbove = sb.top - GAP_SEL - MENU >= vTop + 6, above = sb.top - GAP_SEL - MENU - GAP - h, belowSel = sb.bottom + GAP_SEL + GAP;
        let top = menuAbove ? above : sb.bottom + GAP_SEL + MENU + GAP;
        if (menuAbove && top < head + 6) top = belowSel;
        if (top + h > floor) top = Math.max(head + 6, Math.min(above, floor - h));
        const cx = sb.left + sb.width / 2;
        pop.classList.add('is-dock'); pop.style.position = 'fixed'; pop.style.bottom = 'auto'; pop.style.top = Math.round(top) + 'px';
        pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2)) + 'px'; pop.dataset.cx = String(cx);
        return;
      }
      pop.classList.remove('is-dock'); pop.style.position = ''; pop.style.bottom = '';
      const x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      pop.style.left = (x + window.scrollX) + 'px'; pop.dataset.cx = String(r.left + r.width / 2 + window.scrollX);
      pop.style.top = (r.bottom + window.scrollY + 10) + 'px';   // desktop: just below the selection
    };
    const touch = matchMedia('(hover: none) and (pointer: coarse)');
    let t0 = null;
    document.addEventListener('selectionchange', () => { clearTimeout(t0); t0 = setTimeout(place, 180); });
    window.addEventListener('scroll', () => { if (pop.classList.contains('is-shown')) place(); }, { passive: true });
    if (window.visualViewport) ['scroll', 'resize'].forEach(ev => window.visualViewport.addEventListener(ev, () => { if (pop.classList.contains('is-shown')) place(); }, { passive: true }));   /* iOS pans the view while selecting */
    window.addEventListener('hashchange', hide);
    pop.addEventListener('mousedown', e => e.preventDefault());   // keep the selection while clicking the button
    let pressing = 0; pop.addEventListener('pointerdown', () => { pressing = Date.now() + 900; }, true);
    pop.addEventListener('click', async () => {
      if (!target) return;
      let link = o.url(target);
      if (o.quote !== false && target.quote) { try { const u = new URL(link, location.href); u.searchParams.set('hl', target.quote); link = u.href; } catch (e) {} }
      const done = msg => {
        const t = pop.querySelector('.hts-text'); t.innerHTML = msg === 'Link copied' ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''; t.append(msg);
        pop.querySelector('.hts-where').textContent = ''; pop.querySelector('.hts-sep').hidden = true;
        const w = pop.offsetWidth, cx = +pop.dataset.cx || (pop.offsetLeft + w / 2);   // stay centred on the selection
        if (pop.classList.contains('is-dock')) pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2)) + 'px';
        else pop.style.left = Math.max(window.scrollX + 8, Math.min(window.scrollX + window.innerWidth - w - 8, cx - w / 2)) + 'px';
        setTimeout(hide, 1400); };
      try {
        if (navigator.share && matchMedia('(hover: none)').matches) { await navigator.share({ url: link }); return hide(); }
        await navigator.clipboard.writeText(link); done('Link copied');
      } catch (e) { if (e && e.name === 'AbortError') return hide();
        const ta = document.createElement('textarea'); ta.value = link; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0'; document.body.appendChild(ta); ta.select();
        let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} ta.remove(); done(ok ? 'Link copied' : link); }   // older browsers: copy without a dialog
    });
    return { isOn, setOn: v => { setOn(v); paint(); } };
  }
  window.HighlightToShare = { install };
})();
