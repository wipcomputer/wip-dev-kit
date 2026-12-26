/* Lēsa & Bucky Web Kit (lesa-orb.js)
 * Zero-dependency drop-in 3D Dymaxion crystal orb + selection seam card + guide bubbles.
 * MIT License — WIP Computer, Inc. (https://wip.computer)
 *
 * Exports: window.LesaWebKit (and window.KaleidoscopeOrb alias)
 *
 *   const ctrl = LesaWebKit.install({
 *     toggleMount: [...document.querySelectorAll('.lesa-slot')],
 *     resolve(node) { return { page, id, label, url }; },
 *     getMoves(picked, helpers) { return [...]; },     // optional sync/async moves for seam card
 *     getGuideLines() { return [[who, text, href?, cta?, playId?], ...]; },
 *     onNoteSubmit(payload) { ... },                   // optional; default copies formatted suggestion
 *     onNavigate(href, el) { ... },                    // optional; default updates location.hash/href
 *     onPlay(trackId) { ... },                         // optional; host audio player callback
 *     isSuppressed() { return false; },                // optional; e.g. full player or bottom arrow active
 *     getBottomOffset() { return 0; },                 // optional; px above floating bottom bar
 *   });
 */
(function (root) {
  'use strict';

  const DEFAULT_GUIDE = [
    ['Lēsa', 'Highlight any sentence on this page, then tap me to share a direct link or leave a note.'],
    ['Bucky', 'Twenty equilateral triangles at rest, eighty at full spin. Dymaxion geometry appreciates a good flick.'],
    ['Lēsa', 'Turn Lēsa & Bucky off in the footer anytime if you just want the plain Highlight to Share pill.']
  ];

  const CSS = `
@keyframes lesa-iri{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
.orb-field{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom,0px));width:440px;height:240px;transform:translate(-50%,2px);pointer-events:none;z-index:87;overflow:visible;transition:bottom 920ms cubic-bezier(.22,1.08,.36,1)}
.hal-orb{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom,0px));transform:translateX(-50%) translateY(12px) scale(.62);opacity:0;pointer-events:none;z-index:88;width:44px;height:44px;border-radius:50%;border:0;background:transparent;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent;filter:drop-shadow(0 3px 10px rgba(96,162,255,.5)) drop-shadow(0 0 14px rgba(220,148,248,.28));transition:bottom 920ms cubic-bezier(.22,1.08,.36,1),transform 620ms cubic-bezier(.25,.8,.25,1),opacity 620ms cubic-bezier(.25,.8,.25,1)}
.hal-orb::before{content:"";position:absolute;inset:-5px;border-radius:50%;z-index:0;pointer-events:none;background:conic-gradient(from var(--sel-rot,0deg),#2660e8,#7c48e8,#d658b4,#e09a38,#26a8dc,#2660e8);filter:blur(6px);opacity:var(--sel-halo,0);transform:scale(var(--sel-sc,.92))}
.hal-orb.is-on{opacity:1;pointer-events:auto;transform:translateX(-50%) translateY(0) scale(1)}
.hal-orb canvas{position:relative;z-index:1;display:block;width:44px;height:44px}
.hal-orb.is-on:hover{transform:translateX(-50%) scale(1.08)}
.hal-orb.is-on:active{transform:translateX(-50%) scale(.93)}
.orb-bubble{position:fixed;left:50%;bottom:calc(76px + env(safe-area-inset-bottom,0px));transform:translateX(-50%) translateY(8px);opacity:0;pointer-events:none;z-index:89;max-width:min(320px,calc(100vw - 32px));padding:10px 14px;border-radius:16px;background:rgba(248,248,250,.92);-webkit-backdrop-filter:blur(16px) saturate(1.4);backdrop-filter:blur(16px) saturate(1.4);border:.5px solid rgba(0,0,0,.1);box-shadow:0 8px 28px rgba(0,0,0,.12);color:#1a1a1a;font:13.5px/1.45 var(--font-sans,-apple-system,BlinkMacSystemFont,sans-serif);text-align:center;transition:opacity 220ms ease,transform 220ms cubic-bezier(.22,1,.36,1),bottom 240ms cubic-bezier(.22,1,.36,1)}
.orb-bubble::after{content:"";position:absolute;left:50%;bottom:-7px;width:0;height:0;transform:translateX(-50%);border-left:7px solid transparent;border-right:7px solid transparent;border-top:7px solid rgba(248,248,250,.92);filter:drop-shadow(0 1px 0 rgba(0,0,0,.1));pointer-events:none}
.orb-bubble.on{opacity:1;pointer-events:auto;transform:translateX(-50%) translateY(0)}
.orb-bubble a{font-weight:600;text-decoration:none;white-space:nowrap;background:linear-gradient(110deg,#3b7cff,#b25cff,#e0913a,#2fa8d8,#3b7cff);background-size:240% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;animation:lesa-iri 4.2s ease-in-out infinite}
.orb-bubble .ob-who{display:block;font:700 10.5px var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);letter-spacing:.08em;text-transform:uppercase;color:#444;margin-bottom:3px}
html.has-lesa-bucky .hts-pop{display:none!important}
.orb-scrim{position:fixed;inset:0;z-index:87;background:rgba(0,0,0,.33);opacity:0;pointer-events:none;transition:opacity 220ms ease}
.orb-scrim.on{opacity:1;pointer-events:auto}
.orb-sheet{position:fixed;left:50%;bottom:calc(76px + env(safe-area-inset-bottom,0px));transform:translateX(-50%) translateY(10px);opacity:0;visibility:hidden;pointer-events:none;z-index:92;width:min(440px,calc(100vw - 24px));transition:opacity 220ms ease,transform 220ms cubic-bezier(.22,1,.36,1),bottom 240ms cubic-bezier(.22,1,.36,1),visibility 0s linear 220ms}
.orb-sheet.on{opacity:1;visibility:visible;transition:opacity 220ms ease,transform 220ms cubic-bezier(.22,1,.36,1),bottom 240ms cubic-bezier(.22,1,.36,1),visibility 0s;transform:translateX(-50%) translateY(0)}
.orb-sheet:not(.on) .orb-panel{pointer-events:none}
.orb-sheet::after{content:"";position:absolute;left:50%;bottom:-8px;width:0;height:0;transform:translateX(-50%);border-left:8px solid transparent;border-right:8px solid transparent;border-top:8px solid rgba(248,248,250,.94);filter:drop-shadow(0 1px 0 rgba(0,0,0,.12));pointer-events:none}
.orb-sheet.is-compose::after{display:none}
.orb-sheet.is-compose{inset:0;left:0;bottom:0!important;width:auto;transform:none;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.35);pointer-events:auto;z-index:110}
.orb-panel{position:relative;pointer-events:auto;width:100%;max-height:calc(100dvh - 148px);overflow-y:auto;-webkit-overflow-scrolling:touch;background:rgba(248,248,250,.94);-webkit-backdrop-filter:blur(18px) saturate(1.4);backdrop-filter:blur(18px) saturate(1.4);color:var(--fg,#111);border:.5px solid rgba(0,0,0,.12);border-radius:18px;padding:14px 14px 13px;box-shadow:0 12px 36px rgba(0,0,0,.16);font-family:var(--font-sans,-apple-system,BlinkMacSystemFont,sans-serif);box-sizing:border-box}
.orb-sheet.is-compose .orb-panel{max-width:560px;max-height:88dvh;background:var(--bg,#fff);border:0;border-radius:18px 18px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -8px 40px rgba(0,0,0,.2)}
@media(min-width:700px){.orb-sheet.is-compose{align-items:center}.orb-sheet.is-compose .orb-panel{border-radius:18px}}
.orb-sheet.is-drag{transition:none}
.orb-xc{position:absolute;top:50%;width:38px;height:38px;border-radius:50%;background:rgba(28,28,30,.72);color:#fff;display:flex;align-items:center;justify-content:center;opacity:0;transform:translateY(-50%) scale(.6);pointer-events:none;transition:opacity 140ms ease,transform 140ms ease}
.orb-xc svg{width:18px;height:18px;stroke:currentColor;stroke-width:2;stroke-linecap:round;fill:none}
.orb-xc.is-l{left:-52px}
.orb-xc.is-r{right:-52px}
.orb-grab{display:flex;justify-content:center;width:100%;border:0;background:none;padding:2px 0 10px;cursor:grab}
.orb-grab span{width:36px;height:4px;border-radius:999px;background:rgba(0,0,0,.18)}
@media(min-width:834px){.orb-grab{display:none}}
.orb-head{display:flex;align-items:center;gap:8px;margin:0 0 6px}
.orb-mini{width:14px;height:14px;border-radius:50%;flex:none;background:conic-gradient(from 40deg,#7eb6ff,#e89cff,#ffd98a,#8ee0ff,#7eb6ff);box-shadow:0 2px 8px rgba(100,150,255,.45)}
.orb-title{margin:0;font:10.5px/1.2 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--fg-muted,#6e6e73);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.orb-quote{margin:0 0 9px;font:12px/1.45 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--fg-heading,#111);white-space:pre-wrap;overflow-wrap:anywhere;max-height:8.7em;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:7px 9px;border-radius:9px;background:rgba(0,0,0,.04)}
.orb-sheet.is-compose .orb-quote{max-height:11.6em}
.orb-voice{margin:0 0 7px;font:13px/1.4 var(--font-sans,-apple-system,BlinkMacSystemFont,sans-serif);color:var(--fg-muted,#555)}
.orb-voice b{font:700 10.5px var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);letter-spacing:.08em;text-transform:uppercase;color:#444;margin-right:6px}
.orb-moves{list-style:none;margin:0 0 9px;padding:0;display:grid;gap:5px}
.orb-move{width:100%;text-align:left;display:flex;align-items:baseline;gap:9px;padding:8px 10px;border-radius:10px;border:1px solid var(--border,rgba(0,0,0,.09));background:rgba(255,255,255,.65);color:var(--fg-heading,#111);font:13.5px/1.35 var(--font-sans,-apple-system,BlinkMacSystemFont,sans-serif);cursor:pointer;transition:background 140ms ease,border-color 140ms ease}
.orb-move:hover{background:#fff;border-color:rgba(0,0,0,.2)}
.orb-move .om-n{font:11px var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--fg-muted,#888);flex:none}
.orb-move .om-t{flex:1;min-width:0}
.orb-move .om-sub{display:block;font:11px/1.3 var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);color:var(--fg-muted,#777);margin-top:2px}
.orb-compose{margin:10px 0 6px}
.orb-ta{width:100%;min-height:108px;box-sizing:border-box;font:16px/1.5 var(--font-sans,-apple-system,BlinkMacSystemFont,sans-serif);color:var(--fg-heading,#111);background:rgba(0,0,0,.03);border:1px solid var(--border,rgba(0,0,0,.14));border-radius:10px;padding:11px;resize:vertical}
.orb-ta:focus{outline:2px solid #4d88ff;outline-offset:-1px}
.orb-row{display:flex;gap:10px;margin-top:10px;justify-content:flex-end}
.orb-btn{font:14px var(--font-sans,-apple-system,BlinkMacSystemFont,sans-serif);border-radius:999px;border:1px solid var(--border,rgba(0,0,0,.16));background:transparent;color:var(--fg,#111);padding:8px 16px;cursor:pointer}
.orb-btn.primary{background:#0033FF;border-color:#0033FF;color:#fff;font-weight:600;padding:8px 22px}
.orb-toast{position:fixed;left:50%;bottom:calc(72px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:120;background:rgba(24,24,26,.9);color:#fff;font:13px var(--font-sans,-apple-system,BlinkMacSystemFont,sans-serif);padding:8px 14px;border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.22);pointer-events:none}
.hts-toggle{color:inherit;background:none;border:0;padding:0;font:inherit;letter-spacing:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.hts-toggle:hover{opacity:.7}
.hts-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#D32F2F;opacity:.45}
.hts-toggle[aria-pressed="true"] .hts-dot{background:#2E7D32;opacity:1}
@media(prefers-reduced-motion:reduce){.hal-orb,.hal-orb.is-on.has-sel,.orb-bubble a{animation:none!important}.hal-orb.is-on.has-sel{filter:drop-shadow(0 2px 12px rgba(96,170,255,.8)) drop-shadow(0 0 16px rgba(210,145,255,.5))}}
`;

  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const copyText = async str => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch (_) {}
    const t = document.createElement('textarea');
    t.value = str;
    t.setAttribute('readonly', '');
    t.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
    document.body.appendChild(t);
    t.focus();
    t.select();
    t.setSelectionRange(0, str.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) {}
    t.remove();
    return ok;
  };

  function defaultResolve(node) {
    const sec = node && node.closest ? node.closest('section[id], article[id], [data-section][id]') : null;
    const h = sec ? sec.querySelector('h1, h2, h3') : document.querySelector('h1');
    const id = sec ? sec.id : '';
    const label = (h ? h.textContent : document.title || '').replace(/\s+/g, ' ').trim();
    const url = location.origin + location.pathname + (id ? '#' + id : '');
    return { page: '', id, label, url };
  }

  function install(opts) {
    const o = Object.assign({
      storageKey: 'lesa-bucky:on',
      defaultOn: true,
      autoRevealOnScroll: true,
      idleFadeMs: 3000,
      toggleMount: [],
      overlayMount: document.body,
      toggleLabel: 'Lēsa & Bucky',
      voiceName: 'Lēsa',
      resolve: defaultResolve,
      getMoves: null,
      getGuideLines: () => DEFAULT_GUIDE,
      onNoteSubmit: null,
      onNavigate: null,
      onPlay: null,
      isSuppressed: () => false,
      getBottomOffset: () => 0
    }, opts || {});

    const cleanups = [];
    const on = (target, ev, fn, opt) => { target.addEventListener(ev, fn, opt); cleanups.push(() => target.removeEventListener(ev, fn, opt)); };

    const isOn = () => {
      try {
        const v = localStorage.getItem(o.storageKey);
        return v === null ? !!o.defaultOn : v !== 'off';
      } catch (_) { return !!o.defaultOn; }
    };
    const setOn = v => { try { localStorage.setItem(o.storageKey, v ? 'on' : 'off'); } catch (_) {} };

    const styleEl = document.createElement('style');
    styleEl.dataset.lesaWebKit = '1';
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);

    const host = o.overlayMount || document.body;
    const scrim = document.createElement('div');
    scrim.className = 'orb-scrim';
    host.appendChild(scrim);

    const fieldSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    fieldSvg.setAttribute('class', 'orb-field'); fieldSvg.setAttribute('viewBox', '0 0 440 240'); fieldSvg.setAttribute('aria-hidden', 'true');
    fieldSvg.innerHTML = '<defs>'
      + '<linearGradient id="lesa-ff-g" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#6fa8ff" stop-opacity="0"/><stop offset="18%" stop-color="#6fa8ff" stop-opacity=".6"/><stop offset="48%" stop-color="#ffffff" stop-opacity=".96"/><stop offset="76%" stop-color="#e29ce8" stop-opacity=".6"/><stop offset="100%" stop-color="#f2c478" stop-opacity="0"/></linearGradient>'
      + '<radialGradient id="lesa-ff-dome" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0"/><stop offset="76%" stop-color="#d8e8ff" stop-opacity="0"/><stop offset="90%" stop-color="#7caee8" stop-opacity=".15"/><stop offset="96%" stop-color="#ffffff" stop-opacity=".46"/><stop offset="100%" stop-color="#c892e6" stop-opacity=".28"/></radialGradient>'
      + '<filter id="lesa-ff-b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>'
      + '</defs>'
      + '<ellipse class="ff-dome" cx="220" cy="220" rx="200" ry="200" fill="url(#lesa-ff-dome)" stroke="rgba(125,158,210,.32)" stroke-width="1.1" opacity="0"/>'
      + '<path class="ff-arc-glow" fill="none" stroke="url(#lesa-ff-g)" stroke-width="7" stroke-linecap="round" filter="url(#lesa-ff-b)" opacity="0"/>'
      + '<path class="ff-arc" fill="none" stroke="url(#lesa-ff-g)" stroke-width="1.7" stroke-linecap="round" opacity="0"/>';
    host.appendChild(fieldSvg);
    const ffDome = fieldSvg.querySelector('.ff-dome'), ffArcGlow = fieldSvg.querySelector('.ff-arc-glow'), ffArc = fieldSvg.querySelector('.ff-arc');

    const orb = document.createElement('button');
    orb.type = 'button';
    orb.className = 'hal-orb';
    orb.setAttribute('aria-label', o.toggleLabel);
    orb.title = o.toggleLabel;
    const cv = document.createElement('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = 44 * dpr;
    cv.height = 44 * dpr;
    orb.appendChild(cv);
    host.appendChild(orb);

    const bubble = document.createElement('div');
    bubble.className = 'orb-bubble';
    bubble.setAttribute('aria-live', 'polite');
    bubble.inert = true;
    host.appendChild(bubble);

    let toastEl = null, toastT = null;
    const toast = msg => {
      if (toastEl) toastEl.remove();
      toastEl = document.createElement('div');
      toastEl.className = 'orb-toast';
      toastEl.textContent = msg;
      host.appendChild(toastEl);
      clearTimeout(toastT);
      toastT = setTimeout(() => { if (toastEl) { toastEl.remove(); toastEl = null; } }, 1800);
    };

    // 3D 20<->80 iridescent Dymaxion crystal-breathing renderer + billiard-cue spin physics
    let kickOrb = () => {}, rafId = 0;
    (() => {
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
      const phi = (1 + Math.sqrt(5)) / 2;
      const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; };
      const V0 = [[-1,phi,0],[1,phi,0],[-1,-phi,0],[1,-phi,0],[0,-1,phi],[0,1,phi],[0,-1,-phi],[0,1,-phi],[phi,0,-1],[phi,0,1],[-phi,0,-1],[-phi,0,1]].map(norm);
      const F0 = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
      const Vflat = V0.map(v => v.slice()), Vsph = V0.map(v => v.slice());
      const midCache = new Map();
      const mid = (a, b) => {
        const k = a < b ? a + ',' + b : b + ',' + a;
        if (midCache.has(k)) return midCache.get(k);
        const i = Vflat.length;
        const f = [(V0[a][0]+V0[b][0])/2, (V0[a][1]+V0[b][1])/2, (V0[a][2]+V0[b][2])/2];
        Vflat.push(f); Vsph.push(norm(f)); midCache.set(k, i); return i;
      };
      const F80 = [];
      for (const [a, b, c] of F0) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); F80.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      const pal = [[88,162,255],[155,140,255],[248,154,218],[255,214,132],[120,218,255]];
      const sample = t => { const u = ((t % 1) + 1) % 1 * pal.length, i = Math.floor(u), f = u - i, a = pal[i % pal.length], b = pal[(i + 1) % pal.length]; return [a[0]+(b[0]-a[0])*f, a[1]+(b[1]-a[1])*f, a[2]+(b[2]-a[2])*f]; };
      const S = cv.width, cx = S / 2, cy = S / 2, R0 = S * 0.44;
      let ax = 0.42, ay = 0, vx = 0, vy = 0.36, morph = 0, push = 0, selLin = 0, selAmt = 0, driftX = 0, driftY = 0, driftZ = 0, dvx = 0, dvy = 0, dvz = 0, wanderPhase = Math.random() * 6.28, ptrX = 0, ptrY = 0, hasPtr = false, anchorX = 0, anchorY = 0, hasAnchor = false, wasWantSel = 0, selReleased = false, selUpAt = 0, selEndX = 0, selEndY = 0, orbFrozen = false, pauseX = 0, pauseY = 0, pauseZ = 0, returning = false, reboundPhase = 0, hangT = 0, homeBlend = 0, hangX = 0, hangY = 0, hangZ = 0, wasDrifting = false, ffLife = 0, ffTheta = -Math.PI / 2, ffLast = 0, lastNow = performance.now();
      const triggerField = (theta, now) => {
        if (now - ffLast < 420) return;
        ffLast = now; ffLife = 1; ffTheta = theta;
        push = Math.max(push, 0.32);
      };
      orb._nudge = dir => {
        const up = (dir || 1) > 0;
        const side = Math.random() < 0.5 ? -1 : 1;
        if (up) {
          dvy -= 125;
          dvx += side * (42 + Math.random() * 24);
          dvz -= 24;
          push = Math.max(push, 0.28);
          vy += side * 1.9;
          vx += 0.85;
        } else {
          dvy += 30;
          dvx += side * 16;
          vy += side * 0.55;
        }
      };
      orb._isDrifting = () => Math.hypot(driftX, driftY, driftZ) > 0.5 || Math.hypot(dvx, dvy, dvz) > 4;
      orb._returnHome = snapNow => {
        orbFrozen = false; selReleased = false; hasAnchor = false; reboundPhase = 0; hangT = 0;
        if (snapNow) { driftX = 0; driftY = 0; driftZ = 0; dvx = 0; dvy = 0; dvz = 0; returning = false; wasDrifting = false; orb.style.translate = ''; }
        else returning = true;
      };
      on(window, 'pointerdown', e => { if (e.pointerType !== 'touch' && !e.target.closest('.hal-orb')) { selReleased = false; orbFrozen = false; } }, { passive: true });
      on(window, 'pointerup', e => { if (e.pointerType !== 'touch') { selEndX = e.clientX; selEndY = e.clientY; selReleased = true; selUpAt = performance.now(); } }, { passive: true });
      on(window, 'pointermove', e => {
        if (e.pointerType === 'touch') return;
        ptrX = e.clientX; ptrY = e.clientY; hasPtr = true;
        if (e.buttons === 0 && orb.classList.contains('has-sel')) {
          const r = orb.getBoundingClientRect();
          const d = Math.hypot(ptrX - (r.left + r.width / 2), ptrY - (r.top + r.height / 2));
          if (d < 130 && !orbFrozen) {
            orbFrozen = true;
            let px = driftX + dvx * 0.22, py = Math.min(0, driftY + dvy * 0.22), pz = Math.max(-110, Math.min(0, driftZ + dvz * 0.22));
            const pr = Math.hypot(px, py, pz);
            if (pr > 186) { const s = 186 / pr; px *= s; py *= s; pz *= s; }
            pauseX = px; pauseY = py; pauseZ = pz;
          }
          else if (d > 165) orbFrozen = false;
        } else {
          orbFrozen = false;
        }
      }, { passive: true });
      on(document, 'selectionchange', () => {
        orbFrozen = false; returning = false; reboundPhase = 0; hangT = 0; homeBlend = 0;
        wanderPhase = Math.random() * 6.28;
        if (hasPtr) { anchorX = ptrX; anchorY = ptrY; hasAnchor = true; }
        else {
          try {
            const s = window.getSelection();
            if (s && s.rangeCount && !s.isCollapsed) {
              const r = s.getRangeAt(0).getBoundingClientRect();
              if (r.width || r.height) { anchorX = r.left + r.width / 2; anchorY = r.top + r.height / 2; hasAnchor = true; }
            }
          } catch (_) {}
        }
      });
      kickOrb = (dx, dy) => {
        const randX = (Math.random() - 0.5) * 2.2, randY = (Math.random() - 0.5) * 2.2;
        vy += (-dx * 9.5) + (dx >= 0 ? -2.4 : 2.4) + randY;
        vx += (dy * 9.5) + (dy >= 0 ? 2.0 : -2.0) + randX;
        push = 1;
      };
      const draw = now => {
        rafId = 0;
        if (!orb.classList.contains('is-on')) { driftX = 0; driftY = 0; driftZ = 0; dvx = 0; dvy = 0; dvz = 0; orbFrozen = false; selReleased = false; orb.style.translate = ''; return; }
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001)); lastNow = now;
        const t = now * 0.001;
        const slow = reducedMotion.matches ? 0.15 : 1;
        const wantSel = orb.classList.contains('has-sel') ? 1 : 0;
        if (!wantSel && wasWantSel) { hasAnchor = false; orbFrozen = false; selReleased = false; reboundPhase = 0; hangT = 0; homeBlend = 0; }
        wasWantSel = wantSel;
        selLin = (wantSel && !returning) ? Math.min(1, selLin + dt / 1.25) : Math.max(0, selLin - dt / (returning ? 0.28 : 1.4));
        selAmt = selLin * selLin * (3 - 2 * selLin);
        const holding = !!(wantSel && orbFrozen && !returning);
        {
          let goalX = 0, goalY = 0, goalZ = 0;
          if (holding) {
            goalX = pauseX + Math.sin(t * 1.25) * 2.5;
            goalY = Math.min(0, pauseY + Math.cos(t * 1.0) * 2.2);
            goalZ = pauseZ;
          } else if (wantSel && !returning && selAmt > 0.002 && hasAnchor && !reducedMotion.matches) {
            if (reboundPhase === 0) {
              const baseBot = parseFloat(orb.style.bottom) || 14;
              const homeX = window.innerWidth / 2, homeY = window.innerHeight - baseBot - 22;
              const dx = anchorX - homeX, dy = Math.min(-18, anchorY - homeY), dist = Math.hypot(dx, dy);
              if (dist > 24) {
                const arcR = Math.min(218, dist * 0.72);
                const move = arcR * selAmt;
                goalX = Math.max(36 - homeX, Math.min(window.innerWidth - 36 - homeX, (dx / dist) * move));
                goalY = Math.max(88 - homeY, Math.min(0, (dy / dist) * move));
              }
              goalX += Math.sin(t * 1.25) * 3.5 * selAmt;
              goalY += Math.cos(t * 0.95) * 3.0 * selAmt;
              goalZ = (-48 + Math.sin(t * 0.85 + wanderPhase) * 48) * selAmt;
            } else if (reboundPhase === 1) {
              hangT -= dt;
              if (hangT <= 0) homeBlend = Math.min(1, homeBlend + dt / 3.4);
              const k = 1 - (homeBlend * homeBlend * (3 - 2 * homeBlend));
              goalX = (hangX + Math.sin(t * 1.1 + wanderPhase) * 7 + Math.cos(t * 0.65) * 3.5) * k;
              goalY = Math.min(0, (hangY + Math.cos(t * 0.9 + wanderPhase) * 6 + Math.sin(t * 0.55) * 3) * k);
              goalZ = Math.max(-115, Math.min(0, (hangZ + Math.sin(t * 0.75 + wanderPhase) * 10) * k));
              if (homeBlend >= 1) reboundPhase = 2;
            }
          }
          if (returning) {
            dvx = 0; dvy = 0; dvz = 0;
            driftX += (goalX - driftX) * Math.min(1, dt * 3.4);
            driftY += (goalY - driftY) * Math.min(1, dt * 3.4);
            driftZ += (goalZ - driftZ) * Math.min(1, dt * 3.4);
          } else {
            const ex = goalX - driftX, ey = goalY - driftY, ez = goalZ - driftZ, rem = Math.hypot(ex, ey, ez);
            const sway = holding ? 0 : Math.min(1, rem / 55);
            const wx = (Math.sin(t * 1.1 + wanderPhase) * 22 + Math.cos(t * 0.65 + wanderPhase * 1.7) * 12) * sway;
            const wy = (Math.cos(t * 0.95 + wanderPhase * 1.3) * 16 + Math.sin(t * 0.6 + wanderPhase) * 8) * sway;
            const wz = (Math.sin(t * 0.8 + wanderPhase * 2.1) * 18) * sway;
            const spring = holding ? 2.4 : ((wantSel && reboundPhase === 0) ? 1.4 : (reboundPhase === 1 ? 1.1 : (reboundPhase === 2 ? 0.85 : 1.7)));
            const damp = holding ? 3.6 : ((wantSel && reboundPhase === 0) ? 1.85 : (reboundPhase === 1 ? 1.55 : (reboundPhase === 2 ? 1.65 : 2.1)));
            dvx += ((ex + wx) * spring - dvx * damp) * dt;
            dvy += ((ey + wy) * spring - dvy * damp) * dt;
            dvz += ((ez + wz) * spring - dvz * damp) * dt;
            driftX += dvx * dt;
            driftY = Math.min(0, driftY + dvy * dt);
            driftZ = Math.max(-115, Math.min(0, driftZ + dvz * dt));
            const rNow = Math.hypot(driftX, driftY, driftZ);
            if (rNow >= 200) {
              const nx = driftX / rNow, ny = driftY / rNow, nz = driftZ / rNow;
              driftX = nx * 199.5; driftY = ny * 199.5; driftZ = nz * 199.5;
              const vOut = dvx * nx + dvy * ny + dvz * nz;
              if (vOut > 5) {
                dvx = (dvx - 1.1 * vOut * nx) * 0.35;
                dvy = (dvy - 1.1 * vOut * ny) * 0.35;
                dvz = (dvz - 1.1 * vOut * nz) * 0.35;
                vy += (nx >= 0 ? -0.55 : 0.55);
                triggerField(Math.atan2(ny, nx), now);
              } else if (vOut > 0) {
                dvx -= vOut * nx; dvy -= vOut * ny; dvz -= vOut * nz;
              }
              if (reboundPhase === 0) {
                reboundPhase = 1; hangT = 2.6; homeBlend = 0;
                hangX = nx * 176; hangY = Math.min(0, ny * 176); hangZ = Math.max(-105, Math.min(0, nz * 176));
              }
            }
          }
          const distHome = Math.hypot(driftX, driftY, driftZ);
          if (distHome > 1) wasDrifting = true;
          if (distHome < 0.8 && Math.hypot(dvx, dvy, dvz) < 4 && (!wantSel || returning)) {
            driftX = 0; driftY = 0; driftZ = 0; dvx = 0; dvy = 0; dvz = 0; returning = false;
            if (orb.style.translate) orb.style.translate = '';
            if (wasDrifting && !wantSel) { wasDrifting = false; orb._onArriveHome && orb._onArriveHome(); }
          } else {
            orb.style.translate = `${driftX.toFixed(1)}px ${driftY.toFixed(1)}px`;
          }
        }
        if (ffLife > 0) {
          ffLife = Math.max(0, ffLife - dt / 2.1);
          const p = 1 - ffLife;
          const op = Math.sin(Math.min(1, ffLife) * Math.PI);
          const wob = Math.sin(p * Math.PI * 2.0) * Math.exp(-p * 2.2);
          const pushX = Math.cos(ffTheta) * wob * 4.5, pushY = Math.sin(ffTheta) * wob * 4.5;
          const cxF = 220 + pushX, cyF = 220 + pushY;
          const rx = 200 + wob * 7, ry = 200 - wob * 5;
          const deg = ffTheta * 180 / Math.PI;
          ffDome.setAttribute('cx', cxF.toFixed(1)); ffDome.setAttribute('cy', cyF.toFixed(1));
          ffDome.setAttribute('rx', rx.toFixed(1)); ffDome.setAttribute('ry', ry.toFixed(1));
          ffDome.setAttribute('transform', `rotate(${deg.toFixed(1)} ${cxF.toFixed(1)} ${cyF.toFixed(1)})`);
          ffDome.setAttribute('opacity', (op * 0.68).toFixed(3));
          const span = 0.34 + p * 0.38;
          const Rff = 200 + wob * 6;
          const a1 = ffTheta - span, a2 = ffTheta + span;
          const x1 = cxF + Math.cos(a1) * Rff, y1 = cyF + Math.sin(a1) * Rff;
          const x2 = cxF + Math.cos(a2) * Rff, y2 = cyF + Math.sin(a2) * Rff;
          const dArc = `M${x1.toFixed(1)} ${y1.toFixed(1)} A${Rff.toFixed(1)} ${Rff.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
          ffArcGlow.setAttribute('d', dArc); ffArcGlow.setAttribute('opacity', (op * 0.62).toFixed(3));
          ffArc.setAttribute('d', dArc); ffArc.setAttribute('opacity', (op * 0.9).toFixed(3));
        } else if (ffArc.getAttribute('opacity') !== '0') {
          ffDome.setAttribute('opacity', '0'); ffArcGlow.setAttribute('opacity', '0'); ffArc.setAttribute('opacity', '0');
        }
        const breath = reducedMotion.matches ? 0.5 : (0.5 + 0.5 * Math.sin(t * 1.15));
        const targetVy = (0.36 + selAmt * 1.45) * slow;
        const targetVx = (0.08 + selAmt * 0.2) * Math.cos(t * 0.3) * slow;
        vx += (targetVx - vx) * Math.min(1, dt * 1.5);
        vy += (targetVy - vy) * Math.min(1, dt * 1.35);
        ax += vx * dt; ay += vy * dt;
        const speed = Math.hypot(vx, vy - 0.36 * slow);
        const wantMorph = reducedMotion.matches ? 0 : Math.max(0, Math.min(1, (speed - 0.45) / 2.2));
        morph += (wantMorph - morph) * Math.min(1, dt * (wantMorph > morph ? 9.0 : 3.2));
        push *= Math.exp(-dt * 9.5);
        const depthScale = Math.min(1, Math.max(0.72, 1 + driftZ / 420));
        const R = R0 * (1 - push * 0.14) * depthScale;
        const g1 = (0.46 + breath * 0.18 + selAmt * (0.1 + breath * 0.06)).toFixed(2);
        const g2 = (0.24 + breath * 0.14 + selAmt * (0.12 + breath * 0.07)).toFixed(2);
        const r1 = (9 + breath * 3.5 + selAmt * (2 + breath * 1.5)).toFixed(1);
        const r2 = (12 + breath * 4.5 + selAmt * (2.5 + breath * 2)).toFixed(1);
        orb.style.filter = `drop-shadow(0 3px ${r1}px rgba(52,116,240,${g1})) drop-shadow(0 0 ${r2}px rgba(172,92,232,${g2}))`;
        orb.style.setProperty('--sel-halo', (selAmt * (0.14 + 0.1 * breath)).toFixed(3));
        orb.style.setProperty('--sel-sc', (0.92 + selAmt * (0.04 + 0.03 * breath)).toFixed(3));
        orb.style.setProperty('--sel-rot', ((t * 36 * slow) % 360).toFixed(1) + 'deg');
        const cy1 = Math.cos(ay), sy1 = Math.sin(ay), cx1 = Math.cos(ax), sx1 = Math.sin(ax);
        const use80 = morph > 0.04, faces = use80 ? F80 : F0, vLen = use80 ? Vflat.length : 12;
        const P = new Array(vLen);
        for (let i = 0; i < vLen; i++) {
          const vf = Vflat[i], vs = Vsph[i];
          const x = vf[0] + (vs[0] - vf[0]) * morph;
          const y = vf[1] + (vs[1] - vf[1]) * morph;
          const z = vf[2] + (vs[2] - vf[2]) * morph;
          const x1 = x * cy1 + z * sy1, z1 = -x * sy1 + z * cy1;
          const y2 = y * cx1 - z1 * sx1, z2 = y * sx1 + z1 * cx1;
          P[i] = [x1, y2, z2];
        }
        ctx.clearRect(0, 0, S, S);
        const tris = [];
        for (let fi = 0; fi < faces.length; fi++) {
          const [a, b, c] = faces[fi], pa = P[a], pb = P[b], pc = P[c];
          const ux = pb[0]-pa[0], uy = pb[1]-pa[1], uz = pb[2]-pa[2];
          const vx1 = pc[0]-pa[0], vy1 = pc[1]-pa[1], vz1 = pc[2]-pa[2];
          const nx = uy*vz1 - uz*vy1, ny = uz*vx1 - ux*vz1, nz = ux*vy1 - uy*vx1;
          const nl = Math.hypot(nx, ny, nz) || 1;
          tris.push({ pa, pb, pc, z: (pa[2]+pb[2]+pc[2])/3, nx: nx/nl, ny: ny/nl, nz: nz/nl, fi });
        }
        tris.sort((a, b) => a.z - b.z);
        for (const tr of tris) {
          const { pa, pb, pc, nx, ny, nz, fi } = tr;
          const front = nz > 0;
          if (!front && breath > 0.96) continue;
          const anx = front ? nx : -nx, any = front ? ny : -ny, anz = Math.abs(nz);
          const light = Math.max(0, anx * -0.45 + any * -0.55 + anz * 0.7);
          const spec = front ? Math.pow(Math.max(0, nx * -0.3 + ny * -0.45 + nz * 0.84), 12 + breath * 2) : 0;
          const glint = front ? Math.pow(Math.max(0, Math.sin(t * 2.1 + fi * 1.37)), 16 + breath * 2) * nz * (0.75 - breath * 0.1) : 0;
          const hueT = (1 - anz) * 0.55 + anx * 0.18 + any * 0.15 + t * 0.08 * slow + morph * 0.12 + (front ? 0 : 0.35);
          let [r, g, b] = sample(hueT);
          const shade = front ? ((0.62 - breath * 0.1) + light * (0.42 + breath * 0.06)) : (0.55 + light * 0.3);
          const add = (spec * (195 - breath * 20)) + (glint * (210 - breath * 20)) + (front ? selAmt * (16 + 22 * breath) : 0);
          r = Math.min(255, Math.round(r * shade + add));
          g = Math.min(255, Math.round(g * shade + add));
          b = Math.min(255, Math.round(b * shade + add));
          const crystalA = Math.min(0.86, 0.38 + (1 - nz) * 0.24 + spec * 0.38 + glint * 0.32);
          const alpha = front ? (crystalA + (1 - crystalA) * breath) : (0.18 * (1 - breath));
          ctx.beginPath();
          ctx.moveTo(cx + pa[0]*R, cy + pa[1]*R);
          ctx.lineTo(cx + pb[0]*R, cy + pb[1]*R);
          ctx.lineTo(cx + pc[0]*R, cy + pc[1]*R);
          ctx.closePath();
          ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
          ctx.fill();
          const edgeA = front ? Math.min(0.95, (0.34 - breath * 0.16) + spec * 0.52 + glint * 0.58) : (0.16 * (1 - breath));
          ctx.strokeStyle = `rgba(255,255,255,${edgeA.toFixed(2)})`;
          ctx.lineWidth = (use80 ? 0.55 : 0.72) * dpr;
          ctx.stroke();
        }
        rafId = requestAnimationFrame(draw);
      };
      orb._kickLoop = () => { if (!rafId && orb.classList.contains('is-on')) { lastNow = performance.now(); rafId = requestAnimationFrame(draw); } };
    })();

    // State & positioning
    let state = 'idle'; // idle | guide | seam | composing
    let revealed = !o.autoRevealOnScroll, landingArmed = !!o.autoRevealOnScroll, baseY = window.scrollY;
    let settleT = null, fadeT = null, bubT = null, openT = null, tapCount = 0, lineIdx = 0;
    let sh = null, cur = null, snapSel = null;

    const positionOrb = () => {
      const px = Math.max(0, Number(o.getBottomOffset()) || 0);
      const orbBot = px ? px + 'px' : '';
      const bubBot = px ? (px + 62) + 'px' : '';
      const shBot = px ? (px + 62) + 'px' : '';
      if (orb.style.bottom !== orbBot) {
        const prevPx = parseFloat(orb.style.bottom) || 0;
        orb.style.bottom = orbBot;
        if (Math.abs(px - prevPx) > 12 && orb._nudge) orb._nudge(px > prevPx ? 1 : -1);
      }
      if (fieldSvg.style.bottom !== orbBot) fieldSvg.style.bottom = orbBot;
      if (bubble.style.bottom !== bubBot) bubble.style.bottom = bubBot;
      if (sh && !sh.classList.contains('is-compose') && sh.style.bottom !== shBot) sh.style.bottom = shBot;
    };

    const hideBubble = () => {
      clearTimeout(bubT);
      bubble.classList.remove('on');
      bubble.inert = true;
      if (state === 'guide') state = 'idle';
    };

    const orbBusy = () => {
      const sel = window.getSelection();
      const hasSel = !!(sel && !sel.isCollapsed && String(sel).trim());
      return hasSel || !!(orb._isDrifting && orb._isDrifting()) || !!(sh && sh.classList.contains('on')) || bubble.classList.contains('on');
    };

    const scheduleOrbFade = ms => {
      clearTimeout(fadeT);
      if (!o.autoRevealOnScroll || !revealed) return;
      fadeT = setTimeout(() => {
        if (orbBusy()) { scheduleOrbFade(ms); return; }
        revealed = false;
        syncVis();
      }, ms || o.idleFadeMs);
    };
    orb._onArriveHome = () => { revealed = true; scheduleOrbFade(1400); };

    const wakeOrb = () => {
      landingArmed = false;
      if (!revealed) { revealed = true; syncVis(); }
      scheduleOrbFade();
    };

    const syncVis = () => {
      const suppressed = !!o.isSuppressed();
      const sel = window.getSelection();
      let hasSel = false;
      if (sel && !sel.isCollapsed && String(sel).trim().length >= 2 && sel.rangeCount) {
        const stNode = sel.getRangeAt(0).startContainer;
        const stEl = stNode.nodeType === 1 ? stNode : stNode.parentElement;
        hasSel = !!(stEl && !stEl.closest('input, textarea, [contenteditable="true"], .orb-sheet, .hal-orb, .orb-bubble'));
      }
      const seamOn = !!(sh && sh.classList.contains('on'));
      const drifting = !!(orb._isDrifting && orb._isDrifting());
      const show = isOn() && (!suppressed || seamOn) && (revealed || hasSel || drifting || seamOn || bubble.classList.contains('on'));
      orb.classList.toggle('is-on', show);
      orb.classList.toggle('has-sel', show && hasSel && !seamOn);
      orb.inert = !show;
      if (show) { positionOrb(); orb._kickLoop && orb._kickLoop(); }
      else hideBubble();
    };

    // Footer toggles
    const slots = Array.isArray(o.toggleMount) ? o.toggleMount : (o.toggleMount ? [o.toggleMount] : []);
    const toggles = slots.map(slot => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hts-toggle';
      b.innerHTML = '<span class="hts-dot" aria-hidden="true"></span><span class="hts-label"></span>';
      slot.appendChild(b);
      cleanups.push(() => b.remove());
      return b;
    });
    const paintToggles = () => {
      const active = isOn();
      document.documentElement.classList.toggle('has-lesa-bucky', active);
      toggles.forEach(b => {
        b.setAttribute('aria-pressed', String(active));
        b.querySelector('.hts-label').textContent = o.toggleLabel + ' ' + (active ? 'on' : 'off');
      });
    };
    toggles.forEach(b => on(b, 'click', () => {
      const next = !isOn();
      setOn(next);
      paintToggles();
      if (next) wakeOrb();
      else { clearTimeout(fadeT); revealed = false; if (sh && sh.classList.contains('on')) sh._close(); syncVis(); }
    }));
    paintToggles();

    // Guide bubbles
    const showBubble = () => {
      const pool = (o.getGuideLines && o.getGuideLines()) || DEFAULT_GUIDE;
      if (!pool.length) return;
      const item = pool[lineIdx % pool.length];
      lineIdx++;
      const [who, text, href, cta, playId] = item;
      bubble.innerHTML = '<span class="ob-who">' + esc(who) + '</span>' + esc(text)
        + (href ? ' <a href="' + esc(href) + '"' + (playId ? ' data-play="' + esc(playId) + '"' : '') + '>' + esc(cta || 'Open →') + '</a>' : '');
      positionOrb();
      bubble.inert = false;
      bubble.classList.add('on');
      state = 'guide';
      clearTimeout(bubT);
      bubT = setTimeout(() => { hideBubble(); scheduleOrbFade(); }, href ? 6500 : 4200);
    };

    on(bubble, 'click', e => {
      const a = e.target.closest('a');
      if (!a) return;
      e.stopPropagation();
      const href = a.getAttribute('href'), playId = a.dataset.play;
      hideBubble();
      if (playId && o.onPlay) { e.preventDefault(); o.onPlay(playId); }
      if (href && o.onNavigate) { e.preventDefault(); o.onNavigate(href, a); }
    });

    // Selection capture
    const captureSelection = () => {
      try {
        const s = window.getSelection();
        if (!s || s.isCollapsed) return null;
        const quote = String(s).replace(/\s+/g, ' ').trim();
        if (quote.length < 2) return null;
        const rng = s.getRangeAt(0);
        const root = rng.commonAncestorContainer;
        const startEl = root.nodeType === 1 ? root : root.parentElement;
        if (!startEl || startEl.closest('input, textarea, [contenteditable="true"], .orb-sheet, .hal-orb, .orb-bubble')) return null;
        const info = (o.resolve && o.resolve(startEl)) || defaultResolve(startEl);
        let url = info.url || (location.origin + location.pathname + (info.id ? '#' + info.id : ''));
        try {
          const u = new URL(url, location.href);
          u.searchParams.set('hl', quote.slice(0, 180));
          url = u.href;
        } catch (_) {}
        return Object.assign({ kind: 'section' }, info, { quote: quote.slice(0, 320), url, startEl });
      } catch (_) { return null; }
    };

    // Seam card + compose modal
    const mountSheet = () => {
      if (sh) return sh;
      sh = document.createElement('div');
      sh.className = 'orb-sheet';
      sh.setAttribute('role', 'dialog');
      sh.setAttribute('aria-modal', 'false');
      sh.setAttribute('aria-labelledby', 'lesa-orb-title');
      sh.setAttribute('data-no-menu-swipe', '');
      sh.innerHTML = '<span class="orb-xc is-l" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg></span>'
        + '<span class="orb-xc is-r" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg></span>'
        + '<div class="orb-panel">'
        + '<button type="button" class="orb-grab" aria-label="Dismiss"><span></span></button>'
        + '<div class="orb-head"><span class="orb-mini" aria-hidden="true"></span><h2 class="orb-title" id="lesa-orb-title"></h2></div>'
        + '<p class="orb-quote"></p><p class="orb-voice"></p><ol class="orb-moves"></ol>'
        + '<div class="orb-compose" hidden><textarea class="orb-ta" placeholder="Write a comment or suggested edit…"></textarea>'
        + '<div class="orb-row"><button type="button" class="orb-btn orb-cancel">Cancel</button><button type="button" class="orb-btn primary orb-save">Send</button></div></div>'
        + '</div>';
      host.appendChild(sh);

      const panel = sh.querySelector('.orb-panel');
      const ta = sh.querySelector('.orb-ta');
      const saveBtn = sh.querySelector('.orb-save');
      const compose = sh.querySelector('.orb-compose');
      const xcL = sh.querySelector('.orb-xc.is-l'), xcR = sh.querySelector('.orb-xc.is-r');
      let dismissT = null;
      const hideXc = () => { [xcL, xcR].forEach(x => { x.style.opacity = ''; x.style.transform = ''; }); };

      const close = () => {
        clearTimeout(dismissT);
        sh.classList.remove('on', 'is-compose', 'is-drag');
        sh.setAttribute('aria-modal', 'false');
        sh.style.transform = ''; sh.style.opacity = '';
        scrim.classList.remove('on'); scrim.style.opacity = '';
        hideXc(); compose.hidden = true; ta.blur();
        state = 'idle';
        scheduleOrbFade();
      };

      const save = async () => {
        if (saveBtn.disabled) return;
        const text = ta.value.trim(), snap = cur;
        if (!text || !snap) { close(); return; }
        saveBtn.disabled = true;
        try {
          if (o.onNoteSubmit) {
            const res = await o.onNoteSubmit(Object.assign({}, snap, { text }));
            if (res !== false && cur === snap && ta.value.trim() === text) { ta.value = ''; close(); }
          } else {
            const body = 'Section: ' + (snap.label || '') + '\nLink: ' + (snap.url || '') + '\nSelected: ' + (snap.quote || '') + '\n\nNote:\n' + text;
            const ok = await copyText(body);
            toast(ok ? 'Suggestion copied' : 'Copy failed: draft kept');
            if (ok && cur === snap && ta.value.trim() === text) { ta.value = ''; close(); }
          }
        } catch (_) {
          toast('Could not send note');
        } finally {
          saveBtn.disabled = false;
        }
      };

      sh.querySelector('.orb-grab').onclick = close;
      scrim.onclick = close;
      sh.querySelector('.orb-cancel').onclick = () => {
        sh.classList.remove('is-compose');
        sh.setAttribute('aria-modal', 'false');
        scrim.classList.add('on');
        compose.hidden = true;
        ta.blur();
        state = 'seam';
        positionOrb();
      };
      saveBtn.onclick = save;

      // Mobile 4-way swipe-to-dismiss (hidden grab pill + click-outside on desktop >= 834px)
      let sx = 0, sy = 0, st0 = 0, axis = '', lastDx = 0, lastDy = 0, swiping = false, onGrab = false;
      on(panel, 'touchstart', e => {
        if (sh.classList.contains('is-compose') || e.touches.length !== 1) return;
        sx = e.touches[0].clientX; sy = e.touches[0].clientY; st0 = Date.now();
        axis = ''; lastDx = 0; lastDy = 0; swiping = true; onGrab = !!e.target.closest('.orb-grab');
      }, { passive: true });
      on(panel, 'touchmove', e => {
        if (!swiping || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
        if (!axis) {
          if (Math.hypot(dx, dy) < 8) return;
          const inQuote = e.target.closest('.orb-quote');
          if (Math.abs(dx) >= Math.abs(dy)) axis = 'x';
          else if (!onGrab && ((inQuote && inQuote.scrollHeight > inQuote.clientHeight + 2) || panel.scrollHeight > panel.clientHeight + 2)) { swiping = false; return; }
          else axis = 'y';
          sh.classList.add('is-drag');
        }
        e.preventDefault();
        lastDx = dx; lastDy = dy;
        if (axis === 'x') {
          const p = Math.min(1, Math.abs(dx) / 76);
          sh.style.transform = `translate3d(calc(-50% + ${dx}px), 0, 0)`;
          sh.style.opacity = String(Math.max(0.25, 1 - p * 0.55));
          scrim.style.opacity = String(Math.max(0, 1 - p * 0.8));
          const activeXc = dx < 0 ? xcR : xcL, otherXc = dx < 0 ? xcL : xcR;
          otherXc.style.opacity = '0';
          activeXc.style.opacity = String(p);
          activeXc.style.transform = `translateY(-50%) scale(${(0.6 + p * 0.45).toFixed(2)})`;
        } else {
          const p = Math.min(1, Math.abs(dy) / 88);
          sh.style.transform = `translate3d(-50%, ${dy}px, 0)`;
          sh.style.opacity = String(Math.max(0.2, 1 - p * 0.65));
          scrim.style.opacity = String(Math.max(0, 1 - p * 0.85));
        }
      }, { passive: false });
      const snapBack = () => { swiping = false; axis = ''; sh.classList.remove('is-drag'); sh.style.transform = ''; sh.style.opacity = ''; scrim.style.opacity = ''; hideXc(); };
      const endSwipe = () => {
        if (!swiping) return;
        swiping = false;
        if (!axis) return;
        const dt = Math.max(1, Date.now() - st0);
        sh.classList.remove('is-drag');
        const fastX = Math.abs(lastDx) / dt > 0.45, fastY = Math.abs(lastDy) / dt > 0.45;
        if (axis === 'x' && (Math.abs(lastDx) > 68 || (fastX && Math.abs(lastDx) > 28))) {
          const dir = lastDx < 0 ? -1 : 1;
          sh.style.transform = `translate3d(calc(-50% + ${dir * 120}vw), 0, 0)`;
          sh.style.opacity = '0'; scrim.style.opacity = '0';
          clearTimeout(dismissT); dismissT = setTimeout(close, 210);
        } else if (axis === 'y' && (Math.abs(lastDy) > 56 || (fastY && Math.abs(lastDy) > 24))) {
          const dir = lastDy < 0 ? -1 : 1;
          sh.style.transform = `translate3d(-50%, ${dir * 140}px, 0)`;
          sh.style.opacity = '0'; scrim.style.opacity = '0';
          clearTimeout(dismissT); dismissT = setTimeout(close, 210);
        } else {
          snapBack();
        }
        axis = '';
      };
      on(panel, 'touchend', endSwipe, { passive: true });
      on(panel, 'touchcancel', snapBack, { passive: true });

      on(document, 'keydown', e => {
        if (e.key === 'Escape' && sh.classList.contains('on')) { e.preventDefault(); e.stopPropagation(); close(); }
      }, true);
      on(sh, 'pointerdown', e => e.stopPropagation());
      on(sh, 'click', e => { e.stopPropagation(); if (e.target === sh && sh.classList.contains('is-compose')) close(); });
      on(ta, 'keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') close(); });

      sh._cancelDismiss = () => clearTimeout(dismissT);
      sh._close = close;
      sh._openCompose = placeholder => {
        compose.hidden = false;
        if (placeholder) ta.placeholder = placeholder;
        sh.classList.add('is-compose');
        sh.setAttribute('aria-modal', 'true');
        scrim.classList.remove('on');
        state = 'composing';
        setTimeout(() => ta.focus(), 40);
      };
      return sh;
    };

    const openSeam = async picked => {
      cur = picked;
      hideBubble();
      orb._returnHome && orb._returnHome(false);
      const el = mountSheet();
      const compose = el.querySelector('.orb-compose');
      const movesEl = el.querySelector('.orb-moves');
      el._cancelDismiss && el._cancelDismiss();
      el.style.transform = ''; el.style.opacity = ''; scrim.style.opacity = '';
      el.querySelector('.orb-title').textContent = 'You selected' + (picked.label ? ' · ' + picked.label : '');
      el.querySelector('.orb-quote').textContent = '“' + picked.quote + '”';
      el.querySelector('.orb-voice').innerHTML = '<b>' + esc(o.voiceName) + '</b> You can do a few things with this.';
      compose.hidden = true;
      el.classList.remove('is-compose');
      el.setAttribute('aria-modal', 'false');

      const helpers = {
        close: () => el._close(),
        openCompose: ph => el._openCompose(ph),
        copyText,
        toast
      };

      const renderMoves = list => {
        movesEl.innerHTML = '';
        (list || []).forEach((m, i) => {
          const li = document.createElement('li');
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'orb-move';
          b.innerHTML = '<span class="om-n">' + (i + 1) + '.</span><span class="om-t">' + esc(m.title) + (m.sub ? '<span class="om-sub">' + esc(m.sub) + '</span>' : '') + '</span>';
          b.onclick = () => m.act && m.act(helpers);
          li.appendChild(b);
          movesEl.appendChild(li);
        });
      };

      const kind = picked.kind || 'section';
      const defaultMoves = [
        {
          title: 'Share a link to this ' + kind,
          sub: picked.label || 'Copy direct link',
          act: async () => {
            const ok = await copyText(picked.url);
            toast(ok ? 'Link copied' : 'Copy failed');
            if (ok) el._close();
          }
        },
        {
          title: picked.commentPrompt || ('Send a comment on this ' + kind),
          sub: o.onNoteSubmit ? 'Write a note or suggested edit' : 'Copies a formatted suggestion',
          act: () => el._openCompose('Write a comment or suggested edit…')
        }
      ];

      renderMoves(defaultMoves);
      positionOrb();
      scrim.classList.add('on');
      el.classList.add('on');
      state = 'seam';
      try {
        const s = window.getSelection();
        if (s && !s.isCollapsed && String(s).replace(/\s+/g, ' ').trim() === picked.quote) s.removeAllRanges();
      } catch (_) {}
      syncVis();

      if (o.getMoves) {
        try {
          const extra = await o.getMoves(picked, helpers);
          if (cur === picked && el.classList.contains('on') && Array.isArray(extra) && extra.length) {
            renderMoves(extra);
          }
        } catch (_) {}
      }
    };

    // Global events
    on(window, 'scroll', () => {
      if (!isOn()) return;
      if (landingArmed) { if (Math.abs(window.scrollY - baseY) > 40) wakeOrb(); }
      else wakeOrb();
    }, { passive: true });
    on(window, 'resize', positionOrb, { passive: true });
    on(window, 'hashchange', () => {
      clearTimeout(openT);
      hideBubble();
      if (sh && sh.classList.contains('on')) sh._close();
      if (o.autoRevealOnScroll) {
        revealed = false; landingArmed = true; clearTimeout(fadeT);
        clearTimeout(settleT);
        settleT = setTimeout(() => { baseY = window.scrollY; }, 450);
      }
      syncVis();
    });
    on(document, 'selectionchange', () => {
      if (!isOn()) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && String(sel).trim().length >= 2) wakeOrb();
      syncVis();
    });

    on(orb, 'pointerdown', e => {
      e.stopPropagation();
      wakeOrb();
      snapSel = captureSelection();
      const r = orb.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / (r.width || 44) - 0.5) * 2));
      const dy = Math.max(-1, Math.min(1, ((e.clientY - r.top) / (r.height || 44) - 0.5) * 2));
      kickOrb(dx, dy);
    }, true);
    on(orb, 'mousedown', e => { e.preventDefault(); e.stopPropagation(); });
    on(orb, 'click', e => {
      e.preventDefault(); e.stopPropagation();
      const picked = snapSel || captureSelection();
      snapSel = null;
      if (picked) {
        orb._returnHome && orb._returnHome(false);
        clearTimeout(openT);
        openT = setTimeout(() => openSeam(picked), 320);
        return;
      }
      if (sh && sh.classList.contains('on') && !sh.classList.contains('is-compose')) sh._close();
      tapCount++;
      if (tapCount >= 2) showBubble();
    });

    syncVis();

    return {
      sync: () => { positionOrb(); syncVis(); },
      wake: wakeOrb,
      hideBubble,
      close: () => { if (sh && sh.classList.contains('on')) sh._close(); },
      isOn,
      setOn: v => { setOn(!!v); paintToggles(); syncVis(); },
      getState: () => state,
      destroy: () => {
        if (rafId) cancelAnimationFrame(rafId);
        [settleT, fadeT, bubT, openT, toastT].forEach(clearTimeout);
        cleanups.forEach(fn => { try { fn(); } catch (_) {} });
        [styleEl, scrim, fieldSvg, orb, bubble, sh, toastEl].forEach(el => { if (el && el.parentNode) el.parentNode.removeChild(el); });
        document.documentElement.classList.remove('has-lesa-bucky');
      }
    };
  }

  const api = { install, copyText };
  root.LesaWebKit = api;
  root.KaleidoscopeOrb = api;
})(window);
