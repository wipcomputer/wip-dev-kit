// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Barbary Kit.
// Escaped HTML views reusing WIP Dev Kit AiDisclosure with zero prompt text in initial HTML.

import { describeBeaconLadder, resolveBeaconTier } from './surfaces.mjs';

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout({ title, body, scripts = [], inlineScript = '' }) {
  const scriptTags = scripts.map((src) => `<script defer src="${esc(src)}"></script>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow, noarchive">
  <title>${esc(title)}</title>
  <style>
    :root { color-scheme: light dark; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0 auto; max-width: 760px; padding: 32px 20px 64px; line-height: 1.5; }
    header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 12px; border-bottom: 1px solid color-mix(in srgb, currentColor 18%, transparent); padding-bottom: 12px; margin-bottom: 0; }
    main { margin-top: 20px; }
    nav a { margin-left: 12px; }
    h1 { font-size: 1.6rem; margin: 0; }
    h2 { font-size: 1.15rem; margin-top: 28px; }
    .card { border: 1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius: 10px; padding: 14px 16px; margin: 12px 0; }
    .meta { opacity: 0.72; font-size: 0.9rem; }
    .tag { display: inline-block; padding: 2px 8px; border-radius: 999px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); font-size: 0.8rem; margin-right: 6px; }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: middle; background: #888; }
    .dot-online { background: #1e9e54; }
    .btn { display: inline-flex; align-items: center; box-sizing: border-box; padding: 6px 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 28%, transparent); background: transparent; color: inherit; text-decoration: none; cursor: pointer; font: inherit; line-height: 1.25; margin: 2px 6px 2px 0; }
    .btn:hover { background: color-mix(in srgb, currentColor 7%, transparent); }
    input, textarea { width: 100%; box-sizing: border-box; font: inherit; padding: 8px 10px; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; margin: 4px 0 10px; }
    pre { overflow-x: auto; padding: 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); font-size: 0.85rem; }
    .ai-use { margin-top: 16px; }
    .notice { font-size: 0.88rem; opacity: 0.78; }
    .actions { margin-top: 8px; }
    footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid color-mix(in srgb, currentColor 14%, transparent); font-size: 0.85rem; }
    footer a { color: inherit; opacity: 0.78; text-decoration: none; }
    footer a:hover { opacity: 1; text-decoration: underline; }
    .agent-links { display: flex; flex-wrap: nowrap; align-items: baseline; gap: 12px; white-space: nowrap; overflow-x: auto; max-width: 100%; }
    .agent-links .col-head { margin: 0 4px 0 0; flex: none; }
    .agent-links a { flex: none; }
    .nav-dock[hidden], .nav-tab[hidden], .nav-bar[hidden] { display: none !important; }
    .ts-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #888; }
    .ts-dot--off { background: #8c929c; }
    .ts-dot--ok { background: #71dc94; }
    .ts-dot--pending { background: #ffca4b; }
    .col-head { font-size: 0.72rem; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.65; margin-bottom: 6px; }
    .nav-dock { display: flex; flex-direction: column; align-items: flex-end; margin: 0 0 18px; }
    .nav-tab { margin-top: 10px; display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; border-radius: 999px; border: 1px solid color-mix(in srgb, currentColor 14%, transparent); background: color-mix(in srgb, currentColor 4%, Canvas); color: color-mix(in srgb, currentColor 76%, transparent); font: 500 11px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.04em; text-decoration: none; }
    button.nav-tab { appearance: none; cursor: pointer; }
    button.nav-tab:hover { color: inherit; background: color-mix(in srgb, currentColor 7%, Canvas); }
    .nav-chev { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; opacity: 0.8; }
    .nav-bar { width: 100%; box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; padding: 8px 12px; border-bottom: 1px solid color-mix(in srgb, currentColor 14%, transparent); background: color-mix(in srgb, currentColor 4%, Canvas); font: 500 11px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.04em; color: color-mix(in srgb, currentColor 72%, transparent); }
    .nav-bar-group, .nav-bar-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
    .view-seg { display: inline-flex; align-items: center; padding: 2px; border-radius: 999px; background: color-mix(in srgb, currentColor 8%, transparent); }
    .view-seg button, .view-seg a, .view-seg span { appearance: none; border: 0; background: transparent; color: color-mix(in srgb, currentColor 72%, transparent); text-decoration: none; font: inherit; padding: 4px 10px; border-radius: 999px; cursor: pointer; }
    .view-seg span { cursor: default; }
    .view-seg [aria-pressed="true"], .view-seg [aria-current="page"] { background: Canvas; color: CanvasText; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); }
    .nav-bar-hide { appearance: none; border: 0; background: transparent; color: inherit; font: inherit; padding: 4px 6px; border-radius: 6px; cursor: pointer; }
    .nav-bar-hide:hover { color: CanvasText; background: color-mix(in srgb, currentColor 6%, transparent); }
    [data-admin-only][hidden], [data-public-only][hidden] { display: none !important; }
    .admin-panel-card { border-style: dashed; }
    .admin-panel-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
    .admin-card-tools { margin-top: 10px; padding-top: 8px; border-top: 1px dashed color-mix(in srgb, currentColor 20%, transparent); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; font-size: 0.85rem; }
    .admin-tool-link { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; border: 1px solid color-mix(in srgb, currentColor 22%, transparent); background: transparent; color: inherit; text-decoration: none; font: 500 11px/1.25 ui-monospace, SFMono-Regular, Menlo, monospace; }
  </style>
  ${scriptTags}
</head>
<body>
${body}
${inlineScript ? `<script>\n${inlineScript}\n</script>` : ''}
</body>
</html>
`;
}

const CHEV_SVG = '<svg class="nav-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

const PRIVATE_VIEW_SCRIPT = `(() => {
  const VIEW_COLLAPSED_KEY = 'barbary:view-collapsed';
  const VIEW_MODE_KEY = 'barbary:view-mode';
  const readStorage = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
  const opens = [...document.querySelectorAll('[data-view-open]')];
  const bars = [...document.querySelectorAll('[data-view-bar]')];
  const hides = [...document.querySelectorAll('[data-view-hide]')];
  const modeBtns = [...document.querySelectorAll('[data-view-mode]')];
  const notes = [...document.querySelectorAll('[data-view-note]')];
  const adminOnlyEls = [...document.querySelectorAll('[data-admin-only]')];
  const publicOnlyEls = [...document.querySelectorAll('[data-public-only]')];
  if (!opens.length || !bars.length) return;
  const pageLocalAdmin = typeof bars[0].getAttribute === 'function' && bars[0].getAttribute('data-view-default') === 'admin';
  const readCollapsed = (fallback = true) => readStorage(() => localStorage.getItem(VIEW_COLLAPSED_KEY) !== '0', fallback);
  const readMode = (fallback = false) => pageLocalAdmin ? fallback : readStorage(() => localStorage.getItem(VIEW_MODE_KEY) === 'admin', fallback);
  let collapsed = readCollapsed(true);
  let adminMode = pageLocalAdmin ? true : readMode(false);
  const sync = () => {
    opens.forEach((el) => {
      el.hidden = !collapsed;
      el.setAttribute('aria-expanded', String(!collapsed));
    });
    bars.forEach((el) => { el.hidden = collapsed; });
    modeBtns.forEach((b) => {
      const isAdminBtn = b.getAttribute('data-view-mode') === 'admin';
      b.setAttribute('aria-pressed', String(isAdminBtn ? adminMode : !adminMode));
    });
    notes.forEach((el) => { el.textContent = adminMode ? 'Viewing as admin' : 'Viewing as public'; });
    adminOnlyEls.forEach((el) => { el.hidden = !adminMode; });
    publicOnlyEls.forEach((el) => { el.hidden = adminMode; });
  };
  opens.forEach((b) => {
    b.addEventListener('click', () => {
      collapsed = false;
      try { localStorage.setItem(VIEW_COLLAPSED_KEY, '0'); } catch {}
      sync();
    });
  });
  hides.forEach((b) => {
    b.addEventListener('click', () => {
      collapsed = true;
      try { localStorage.setItem(VIEW_COLLAPSED_KEY, '1'); } catch {}
      sync();
    });
  });
  modeBtns.forEach((b) => {
    b.addEventListener('click', () => {
      adminMode = b.getAttribute('data-view-mode') === 'admin';
      if (!pageLocalAdmin) {
        try { localStorage.setItem(VIEW_MODE_KEY, adminMode ? 'admin' : 'public'); } catch {}
      }
      sync();
    });
  });
  window.addEventListener('storage', (e) => {
    const key = e && e.key;
    let changed = false;
    if (key === VIEW_COLLAPSED_KEY || key === null) { collapsed = readCollapsed(collapsed); changed = true; }
    if (!pageLocalAdmin && (key === VIEW_MODE_KEY || key === null)) { adminMode = readMode(adminMode); changed = true; }
    if (changed) sync();
  });
  sync();
})();`;

function renderViewDock({ connected = false, pending = false, defaultMode = 'public' } = {}) {
  if (pending) {
    return `<div class="nav-dock" data-nav-dock>
  <span class="nav-tab"><span class="ts-dot ts-dot--pending" aria-hidden="true"></span><span>Pending</span></span>
</div>`;
  }
  const isAdmin = defaultMode === 'admin';
  const trigger = connected
    ? `<button type="button" class="nav-tab" data-view-open aria-expanded="false" aria-controls="barbary-view-bar"><span class="ts-dot ts-dot--ok" aria-hidden="true"></span><span>Connected</span>${CHEV_SVG}</button>`
    : `<span class="nav-tab" data-probe-pill><span class="ts-dot ts-dot--off" aria-hidden="true"></span><span>Not Connected</span></span>`;
  const defaultAttr = connected ? ` data-view-default="${isAdmin ? 'admin' : 'public'}"` : '';
  return `<div class="nav-dock" data-nav-dock>
  ${trigger}
  <div id="barbary-view-bar" class="nav-bar" data-view-bar${defaultAttr} role="region" aria-label="View panel" hidden>
    <div class="nav-bar-group">
      <div class="view-seg" role="group" aria-label="View mode">
        <button type="button" data-view-mode="public" aria-pressed="${!isAdmin}">Public</button>
        <button type="button" data-view-mode="admin" aria-pressed="${isAdmin}">Admin</button>
      </div>
      <span data-view-note>${isAdmin ? 'Viewing as admin' : 'Viewing as public'}</span>
    </div>
    <div class="nav-bar-actions">
      <button type="button" class="nav-bar-hide" data-view-hide title="Hide panel">Hide</button>
    </div>
  </div>
</div>`;
}

function renderPublicDock() {
  return renderViewDock({ connected: false });
}

function renderPublicFooter(links) {
  const linksHtml = links.map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join('\n    ');
  return `<footer>
  <div class="agent-links">
    <span class="col-head">For agents</span>
    ${linksHtml}
  </div>
</footer>`;
}

function renderPrivatePillsAndFooter({ login, isOwner = false, adminUrl = '', pendingCount = 0, agentLinks = [] }) {
  const showAdmin = Boolean(isOwner && adminUrl);
  const topDock = renderViewDock({ connected: true, defaultMode: 'public' });
  const adminToolsCard = showAdmin
    ? `<section class="card admin-panel-card" data-admin-only hidden>
    <div class="admin-panel-head">
      <strong>Admin tools</strong>
      <span class="meta">${esc(pendingCount > 0 ? `${pendingCount} pending confirmation` : 'No pending requests')}</span>
    </div>
    <p class="notice">Host controls run on the separate Admin page. Switch to Public in the bar above to preview what members see.</p>
    <div class="actions">
      <a class="btn" href="${esc(adminUrl)}">Open Admin console</a>
      <a class="btn" href="${esc(adminUrl)}#members">${esc(pendingCount > 0 ? `Review members (${pendingCount} pending)` : 'Manage members')}</a>
      <a class="btn" href="${esc(adminUrl)}#rooms">Moderate rooms</a>
    </div>
  </section>`
    : `<section class="card admin-panel-card" data-admin-only hidden>
    <div class="admin-panel-head">
      <strong>Admin panel · This page</strong>
      <span class="meta">Signed in as ${esc(login)}</span>
    </div>
    <p class="notice">Viewing this page in Admin mode. Host controls are only visible to the owner.</p>
  </section>`;
  return {
    topDock,
    adminToolsCard,
    footer: renderPublicFooter(agentLinks),
    controlsScript: PRIVATE_VIEW_SCRIPT,
  };
}

function renderPublicTailscaleProbeScript({ privateAvailableUrl }) {
  if (!privateAvailableUrl) return '';
  const probeJson = JSON.stringify(privateAvailableUrl).replace(/</g, '\\u003c');
  return `(() => {
  const PROBE_URL = ${probeJson};
  const BAR_KEY = 'barbary:view-collapsed';
  const MODE_KEY = 'barbary:view-mode';
  const readBarOpen = (fallback = false) => { try { return localStorage.getItem(BAR_KEY) === '0'; } catch { return fallback; } };
  const readMode = (fallback = false) => { try { return localStorage.getItem(MODE_KEY) === 'admin'; } catch { return fallback; } };
  const docks = [...document.querySelectorAll('[data-nav-dock]')];
  const probePills = [...document.querySelectorAll('[data-probe-pill]')];
  const viewBars = [...document.querySelectorAll('[data-view-bar]')];
  const viewModeBtns = [...document.querySelectorAll('[data-view-mode]')];
  const viewNotes = [...document.querySelectorAll('[data-view-note]')];
  const viewHides = [...document.querySelectorAll('[data-view-hide]')];
  const adminOnlyEls = [...document.querySelectorAll('[data-admin-only]')];
  if (!docks.length && !probePills.length) return;
  const canProbeLocalNetwork = async () => {
    if (!navigator.permissions || typeof navigator.permissions.query !== 'function') return true;
    for (const name of ['local-network', 'local-network-access']) {
      try {
        const res = await navigator.permissions.query({ name });
        if (res && typeof res.state === 'string') return res.state === 'granted';
        return false;
      } catch (err) {
        if (err && err.name === 'TypeError') continue;
        return false;
      }
    }
    return true;
  };
  const probe = async () => {
    if (!(await canProbeLocalNetwork())) return null;
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), 2000) : 0;
    try {
      const opts = { method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error' };
      if (ac) opts.signal = ac.signal;
      const r = await fetch(PROBE_URL, opts);
      const ct = (r.headers && typeof r.headers.get === 'function') ? (r.headers.get('content-type') || '') : '';
      if (r.status === 200 && /^text\\/plain(?:\\s*;|$)/i.test(ct)) {
        const text = (await r.text()).trim();
        const m = /^ok(?:\\s+(both|room|tracker))?$/.exec(text);
        if (m) return m[1] ? 'ok:' + m[1] : 'ok:both';
        if (text === 'pending') return 'pending';
      }
    } catch {} finally {
      if (timer) clearTimeout(timer);
    }
    return null;
  };
  let barOpen = readBarOpen(false);
  let adminMode = readMode(false);
  let generation = 0;
  let state = null;
  const makeChev = () => {
    const svg = document.createElementNS ? document.createElementNS('http://www.w3.org/2000/svg', 'svg') : document.createElement('svg');
    svg.setAttribute('class', 'nav-chev');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const pathEl = document.createElementNS ? document.createElementNS('http://www.w3.org/2000/svg', 'path') : document.createElement('path');
    pathEl.setAttribute('d', 'm6 9 6 6 6-6');
    svg.appendChild ? svg.appendChild(pathEl) : svg.append(pathEl);
    return svg;
  };
  const syncBar = () => {
    const canExpand = state === 'ok:both' || state === 'ok:room' || state === 'ok:tracker';
    const open = canExpand && barOpen;
    const showAdminPanel = canExpand && adminMode;
    probePills.forEach((p) => {
      p.hidden = open;
      if (canExpand) p.setAttribute('aria-expanded', String(open));
    });
    viewBars.forEach((b) => { b.hidden = !open; });
    viewModeBtns.forEach((b) => {
      const isAdminBtn = b.getAttribute('data-view-mode') === 'admin';
      b.setAttribute('aria-pressed', String(isAdminBtn ? adminMode : !adminMode));
    });
    viewNotes.forEach((el) => { el.textContent = adminMode ? 'Viewing as admin' : 'Viewing as public'; });
    adminOnlyEls.forEach((el) => { el.hidden = !showAdminPanel; });
  };
  const renderState = (nextState) => {
    state = nextState;
    const isOk = nextState === 'ok:both' || nextState === 'ok:room' || nextState === 'ok:tracker';
    const isPending = nextState === 'pending';
    const canExpand = isOk;
    const topLabel = isOk ? 'Connected' : isPending ? 'Pending' : 'Not Connected';
    const dotClass = isOk ? 'ts-dot ts-dot--ok' : isPending ? 'ts-dot ts-dot--pending' : 'ts-dot ts-dot--off';
    probePills.forEach((oldEl, idx) => {
      const nextEl = document.createElement(canExpand ? 'button' : 'span');
      nextEl.className = 'nav-tab';
      nextEl.setAttribute('data-probe-pill', '');
      const dot = document.createElement('span');
      dot.className = dotClass;
      dot.setAttribute('aria-hidden', 'true');
      const cap = document.createElement('span');
      cap.textContent = topLabel;
      nextEl.append(dot, cap);
      if (canExpand) {
        nextEl.type = 'button';
        nextEl.append(makeChev());
        nextEl.addEventListener('click', () => {
          barOpen = true;
          try { localStorage.setItem(BAR_KEY, '0'); } catch {}
          syncBar();
        });
      }
      if (typeof oldEl.replaceWith === 'function') oldEl.replaceWith(nextEl);
      probePills[idx] = nextEl;
    });
    syncBar();
  };
  viewHides.forEach((b) => {
    b.addEventListener('click', () => {
      barOpen = false;
      try { localStorage.setItem(BAR_KEY, '1'); } catch {}
      syncBar();
    });
  });
  viewModeBtns.forEach((b) => {
    b.addEventListener('click', () => {
      adminMode = b.getAttribute('data-view-mode') === 'admin';
      try { localStorage.setItem(MODE_KEY, adminMode ? 'admin' : 'public'); } catch {}
      syncBar();
    });
  });
  const refresh = async () => {
    const current = ++generation;
    const next = navigator.onLine !== false ? await probe() : null;
    if (current !== generation) return;
    renderState(next);
  };
  window.addEventListener('storage', (e) => {
    if (!e) return;
    if (e.key === BAR_KEY || e.key === null) {
      barOpen = readBarOpen(barOpen);
      syncBar();
    }
    if (e.key === MODE_KEY || e.key === null) {
      adminMode = readMode(adminMode);
      syncBar();
    }
  });
  for (const ev of ['focus', 'online', 'offline']) window.addEventListener(ev, refresh);
  window.addEventListener('pageshow', (e) => { if (e && e.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  syncBar();
  refresh();
})();`;
}

export function renderOverviewPage({
  brandName = 'Barbary',
  exchangeUrl = '',
  lanternUrl = '',
  exchangeLabel = 'Exchange',
  switchboardUrl = '/switch',
  switchboardSkillUrl = '/switch/SKILL.md',
  foundryUrl = '/foundry',
  roomUrl = '',
  roomName = '',
  roomPitch = '',
  privateEnterUrl = '',
  privateAvailableUrl = '',
  privateRoomUrl = '',
  privateTrackerUrl = '',
}) {
  const dirUrl = exchangeUrl || lanternUrl;
  const directoryName = exchangeLabel || 'Exchange';
  const navItems = [
    dirUrl ? `<a href="${esc(dirUrl)}">${esc(directoryName)}</a>` : '',
    switchboardUrl ? `<a href="${esc(switchboardUrl)}">Switchboard</a>` : '',
    `<a href="${esc(foundryUrl)}">Foundry</a>`,
    roomUrl && roomName ? `<a href="${esc(roomUrl)}">${esc(roomName)}</a>` : '',
  ].filter(Boolean).join('\n    ');

  const body = `<header>
  <h1>${esc(brandName)}</h1>
  <nav>
    ${navItems}
  </nav>
</header>
${renderPublicDock()}
<main>
  <section class="card admin-panel-card" data-admin-only hidden>
    <div class="admin-panel-head">
      <strong>Admin panel · Overview</strong>
      <span class="meta">Connected over Tailscale</span>
    </div>
    <p class="notice">Viewing this page in Admin mode. Switch to Public above to see what general visitors see.</p>
  </section>
  <p>Barbary is a word-of-mouth network of outposts on the Internet connected via Tailscale.</p>
  <p>You can build your own Barbary and put whatever you want inside (a chat lounge, bulletin board, notes, music, or local models), and also submit your Barbary to the directory in the ${esc(directoryName)}.</p>
  <section class="card">
    <h2>${esc(directoryName)}</h2>
    <p>Browse active Barbarys, see which ones are online, and ask hosts for an invite by word of mouth.</p>
    ${dirUrl ? `<p><a class="btn" href="${esc(dirUrl)}">Open ${esc(directoryName)}</a></p>` : `<p class="notice">Ask a host for a ${esc(directoryName)} directory link.</p>`}
  </section>
  ${switchboardUrl ? `<section class="card">
    <h2>Switchboard</h2>
    <p>Install Switchboard in your AI agent to check whether any website has Barbary installed and ask for an invite.</p>
    <p><a class="btn" href="${esc(switchboardUrl)}">Open Switchboard</a> <a class="btn" href="${esc(switchboardSkillUrl)}">Read /switch/SKILL.md</a></p>
  </section>` : ''}
  <section class="card">
    <h2>Foundry</h2>
    <p class="meta">Public build shop · No invite needed</p>
    <p>Everything you and your AI coding agent need to build your own Barbary and launch it into the ${esc(directoryName)}.</p>
    <p><a class="btn" href="${esc(foundryUrl)}">Open Foundry</a> <a class="btn" href="/build.md">Read /build.md</a></p>
  </section>
  ${roomUrl && roomName ? `<section class="card">
    <h2>${esc(roomName)}</h2>
    <p>${esc(roomPitch || "Visit the host's Barbary.")}</p>
    <p><a class="btn" href="${esc(roomUrl)}">Visit ${esc(roomName)}</a></p>
  </section>` : ''}
</main>
${renderPublicFooter([
  [switchboardSkillUrl, '/switch/SKILL.md'],
  ['/build.md', '/build.md'],
  ['/SKILL.md', '/SKILL.md'],
  ['/llms.txt', '/llms.txt'],
  ['/index.md', '/index.md'],
  ['/api', '/api'],
])}`;

  return layout({
    title: brandName,
    body,
    inlineScript: renderPublicTailscaleProbeScript({ privateAvailableUrl, privateEnterUrl, privateRoomUrl, privateTrackerUrl }),
  });
}

export function renderPublicPorchPage({ role, siteName, ownerName, websiteOwner = '', exchangeUrl = '', switchboardUrl = '/switch', privateEnterUrl, privateAvailableUrl = '', privateRoomUrl = '', privateTrackerUrl = '', askUrl, askConnectUrl, overviewUrl = '/barbary' }) {
  const isTracker = role === 'tracker';
  const label = isTracker
    ? 'Private directory · Exchange'
    : `Private Barbary · Hosted by ${ownerName}`;
  const pitch = isTracker
    ? 'A word-of-mouth directory of Barbarys behind personal websites, reached over Tailscale with no accounts or passwords.'
    : `${websiteOwner || ownerName}'s Barbary. Everyone welcome.`;

  const body = `<header>
  <h1>${esc(siteName)} • Front Desk</h1>
  <nav>
    ${overviewUrl ? `<a href="${esc(overviewUrl)}">Barbary</a>` : ''}
    ${exchangeUrl ? `<a href="${esc(exchangeUrl)}">Exchange</a>` : ''}
    ${switchboardUrl ? `<a href="${esc(switchboardUrl)}">Switchboard</a>` : ''}
    ${privateEnterUrl ? `<a href="${esc(privateEnterUrl)}">Enter</a>` : ''}
  </nav>
</header>
${renderPublicDock()}
<main>
  <section class="card admin-panel-card" data-admin-only hidden>
    <div class="admin-panel-head">
      <strong>Admin panel · Front Desk</strong>
      <span class="meta">Connected over Tailscale</span>
    </div>
    <p class="notice">Viewing this page in Admin mode. Switch to Public above to see what general visitors see.</p>
  </section>
  <p class="meta">${esc(label)}</p>
  <p>${esc(pitch)}</p>
  <div class="card">
    <p><a class="btn" href="${esc(askUrl)}">Ask for an invite</a>${privateEnterUrl ? ` <a class="btn" href="${esc(privateEnterUrl)}">Already in? Enter</a>` : ''}</p>
    <p class="notice">Leave a short note saying who sent you and how to reach you. If approved, the host sends your Tailscale invite privately and confirms you on first visit.</p>
  </div>
  <div class="ai-use" data-ai-fold="porch-guide">
    <button type="button" class="btn fold-toggle" aria-expanded="false">Point your AI here</button>
  </div>
</main>
${renderPublicFooter([
  ['/build.md', '/build.md'],
  ['/SKILL.md', '/SKILL.md'],
  ['/llms.txt', '/llms.txt'],
  ['/index.md', '/index.md'],
  ['/skills.md', '/skills.md'],
  ['/api', '/api'],
  [askConnectUrl, 'Connect via AI'],
])}`;

  return layout({
    title: `${siteName} • Front Desk`,
    body,
    scripts: ['/assets/ai-disclosure.js', '/assets/prompts.js?view=porch'],
    inlineScript: renderPublicTailscaleProbeScript({ privateAvailableUrl, privateEnterUrl, privateRoomUrl, privateTrackerUrl }),
  });
}

export function renderFoundryPage({ siteName, trackerName = 'Exchange', ownerName = 'Site Owner', exchangeUrl = '', switchboardUrl = '/switch', trackerPublicUrl = '', overviewUrl = '/barbary', privateEnterUrl = '', privateAvailableUrl = '', privateRoomUrl = '', privateTrackerUrl = '', askUrl = '', beaconThresholds = null }) {
  const ladder = describeBeaconLadder(beaconThresholds || undefined);
  const navExchangeUrl = exchangeUrl || trackerPublicUrl || privateEnterUrl;
  const navItems = [
    overviewUrl ? `<a href="${esc(overviewUrl)}">Barbary</a>` : '',
    navExchangeUrl ? `<a href="${esc(navExchangeUrl)}">Exchange</a>` : '',
    switchboardUrl ? `<a href="${esc(switchboardUrl)}">Switchboard</a>` : '',
  ].filter(Boolean).join('\n    ');
  const body = `<header>
  <h1>Foundry</h1>
  ${navItems ? `<nav>\n    ${navItems}\n  </nav>` : ''}
</header>
${renderPublicDock()}
<main>
  <section class="card admin-panel-card" data-admin-only hidden>
    <div class="admin-panel-head">
      <strong>Admin panel · Foundry</strong>
      <span class="meta">Connected over Tailscale</span>
    </div>
    <p class="notice">Viewing this page in Admin mode. Switch to Public above to see what general visitors see.</p>
  </section>
  <p class="meta">Public build shop · Hosted by ${esc(ownerName)}</p>
  <p>Build your own Barbary behind your website and launch it into the ${esc(trackerName)}. No invite needed to start.</p>
  <section class="card">
    <h2>How it works (3 steps)</h2>
    <ol>
      <li><strong>Point your AI here.</strong> Click the button below and paste it into Claude, Codex, or any coding agent. Your AI handles the setup for your website and private Tailscale door.</li>
      <li><strong>Make your Barbary yours.</strong> Put whatever you want inside: a chat room, a bulletin board, notes, music, local models, or a weird toy.</li>
      <li><strong>Launch into the Exchange.</strong> Request access to <strong>${esc(trackerName)}</strong>. Once you are in, your Barbary verifies itself and shows up live automatically.</li>
    </ol>
    <div class="ai-use" data-ai-fold="foundry-guide">
      <button type="button" class="btn fold-toggle" aria-expanded="false">Point your AI at the Foundry</button>
      ${trackerPublicUrl ? `<a class="btn" href="${esc(trackerPublicUrl)}">Visit ${esc(trackerName)}</a>` : (askUrl ? `<a class="btn" href="${esc(askUrl)}">Ask to join ${esc(trackerName)}</a>` : '')}
      ${privateEnterUrl ? `<a class="btn" href="${esc(privateEnterUrl)}">Already in? Enter</a>` : ''}
    </div>
  </section>
  <section class="card">
    <h2>Barbary ages</h2>
    <p class="notice">Barbarys listed in the Exchange earn new beacon labels as they stick around:</p>
    <ul>
      <li><strong>Lantern:</strong> New Barbary (${esc(ladder.lantern)}).</li>
      <li><strong>Lightship:</strong> Medium-age Barbary (${esc(ladder.lightship)}).</li>
      <li><strong>Lighthouse:</strong> Old Barbary (${esc(ladder.lighthouse)}).</li>
    </ul>
  </section>
</main>
${renderPublicFooter([
  ['/build.md', '/build.md'],
  ['/SKILL.md', '/SKILL.md'],
  ['/llms.txt', '/llms.txt'],
  ['/api', '/api'],
])}`;

  return layout({
    title: 'Foundry',
    body,
    scripts: ['/assets/ai-disclosure.js', '/assets/prompts.js?view=foundry'],
    inlineScript: renderPublicTailscaleProbeScript({ privateAvailableUrl, privateEnterUrl, privateRoomUrl, privateTrackerUrl }),
  });
}

export function renderSwitchboardPage({
  siteName = 'Switchboard',
  ownerName = 'Site Owner',
  exchangeUrl = '',
  exchangeLabel = 'Exchange',
  foundryUrl = '/foundry',
  overviewUrl = '/barbary',
  switchboardSkillUrl = '/switch/SKILL.md',
  roomUrl = '',
  roomName = '',
  askUrl = '',
  askConnectUrl = '',
  privateEnterUrl = '',
  privateAvailableUrl = '',
  privateRoomUrl = '',
  privateTrackerUrl = '',
}) {
  const navItems = [
    overviewUrl ? `<a href="${esc(overviewUrl)}">Barbary</a>` : '',
    exchangeUrl ? `<a href="${esc(exchangeUrl)}">${esc(exchangeLabel)}</a>` : '',
    foundryUrl ? `<a href="${esc(foundryUrl)}">Foundry</a>` : '',
    roomUrl && roomName ? `<a href="${esc(roomUrl)}">${esc(roomName)}</a>` : '',
  ].filter(Boolean).join('\n    ');
  const connectBtns = [
    askUrl ? `<a class="btn" href="${esc(askUrl)}">Ask for an invite</a>` : '',
    privateEnterUrl ? `<a class="btn" href="${esc(privateEnterUrl)}">Already in? Enter</a>` : '',
    exchangeUrl ? `<a class="btn" href="${esc(exchangeUrl)}">Open ${esc(exchangeLabel)}</a>` : '',
  ].filter(Boolean).join(' ');
  const footerLinks = [
    [switchboardSkillUrl, '/switch/SKILL.md'],
    ['/build.md', '/build.md'],
    ['/SKILL.md', '/SKILL.md'],
    ['/llms.txt', '/llms.txt'],
    ['/index.md', '/index.md'],
    ['/api', '/api'],
    ...(askConnectUrl ? [[askConnectUrl, 'Connect via AI']] : []),
  ];
  const body = `<header>
  <h1>Switchboard</h1>
  ${navItems ? `<nav>\n    ${navItems}\n  </nav>` : ''}
</header>
${renderPublicDock()}
<main>
  <section class="card admin-panel-card" data-admin-only hidden>
    <div class="admin-panel-head">
      <strong>Admin panel · Switchboard</strong>
      <span class="meta">Connected over Tailscale</span>
    </div>
    <p class="notice">Viewing this page in Admin mode. Switch to Public above to see what general visitors see.</p>
  </section>
  <p class="meta">Agent skill · Detect Barbarys and request invites · Hosted by ${esc(ownerName)}</p>
  <p>Install Switchboard in your AI agent to check whether any website has a Barbary behind it and ask for an invite on your behalf.</p>
  <section class="card">
    <h2>How it works</h2>
    <p>Once installed, ask your agent to check whether a website runs Barbary and draft a status-only invite knock for you to confirm.</p>
    <p>Switchboard checks a site&#39;s <code>/room.json</code> and <code>/api</code>, summarizes what it finds, and never sends a request without your confirmation.</p>
    <div class="ai-use" data-ai-fold="switchboard-guide">
      <button type="button" class="btn fold-toggle" aria-expanded="false">Install Switchboard in your AI</button>
      <a class="btn" href="${esc(switchboardSkillUrl)}">Read /switch/SKILL.md</a>
      ${askConnectUrl ? `<a class="btn" href="${esc(askConnectUrl)}">Connect via AI</a>` : ''}
    </div>
  </section>
  ${connectBtns ? `<section class="card">
    <h2>Direct lines</h2>
    <p class="notice">Reached over Tailscale. No accounts or passwords.</p>
    <p>${connectBtns}</p>
  </section>` : ''}
</main>
${renderPublicFooter(footerLinks)}`;

  return layout({
    title: siteName || 'Switchboard',
    body,
    scripts: ['/assets/ai-disclosure.js', '/assets/prompts.js?view=switchboard'],
    inlineScript: renderPublicTailscaleProbeScript({ privateAvailableUrl, privateEnterUrl, privateRoomUrl, privateTrackerUrl }),
  });
}

export function renderPublicExchangePage({
  trackerName = 'Exchange',
  rooms = [],
  now = Date.now(),
  beaconThresholds = null,
  overviewUrl = '/barbary',
  switchboardUrl = '/switch',
  foundryUrl = '/foundry',
  roomUrl = '',
  roomName = '',
  privateEnterUrl = '',
  privateAvailableUrl = '',
  privateRoomUrl = '',
  privateTrackerUrl = '',
}) {
  const navItems = [
    overviewUrl ? `<a href="${esc(overviewUrl)}">Barbary</a>` : '',
    switchboardUrl ? `<a href="${esc(switchboardUrl)}">Switchboard</a>` : '',
    foundryUrl ? `<a href="${esc(foundryUrl)}">Foundry</a>` : '',
    roomUrl && roomName ? `<a href="${esc(roomUrl)}">${esc(roomName)}</a>` : '',
  ].filter(Boolean).join('\n    ');
  const cards = (rooms || []).map((r) => {
    const b = r.beacon || resolveBeaconTier({ launchedAt: r.createdAt ?? null, now, thresholds: beaconThresholds || undefined });
    const tags = (r.rooms || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
    const dotClass = r.availability === 'online' ? 'dot dot-online' : 'dot';
    return `<article class="card">
  <div><span class="${dotClass}" aria-hidden="true"></span><strong>${esc(r.name)}</strong> <span class="tag">${esc(b.label)}</span> <span class="meta">(${esc(r.availability)}, self-reported)</span></div>
  <p>${esc(r.tagline)}</p>
  <div>${tags}</div>
  <p class="meta">Host: ${esc(r.ownerName)} · ${esc(b.description)} (day ${esc(b.ageDays)})</p>
  <p><a class="btn" href="${esc(r.publicUrl)}" target="_blank" rel="noopener">Enter</a> <a class="btn" href="${esc(r.askUrl)}" target="_blank" rel="noopener">Ask for an invite</a></p>
</article>`;
  }).join('\n');
  const listBtns = [
    foundryUrl ? `<a class="btn" href="${esc(foundryUrl)}">Open Foundry</a>` : '',
    switchboardUrl ? `<a class="btn" href="${esc(switchboardUrl)}">Open Switchboard</a>` : '',
    privateTrackerUrl ? `<a class="btn" href="${esc(privateTrackerUrl)}">Launch in ${esc(trackerName)}</a>` : '',
  ].filter(Boolean).join(' ');
  const body = `<header>
  <h1>${esc(trackerName)}</h1>
  ${navItems ? `<nav>\n    ${navItems}\n  </nav>` : ''}
</header>
${renderPublicDock()}
<main>
  <section class="card admin-panel-card" data-admin-only hidden>
    <div class="admin-panel-head">
      <strong>Admin panel · Exchange</strong>
      <span class="meta">Connected over Tailscale</span>
    </div>
    <p class="notice">Viewing this page in Admin mode. Switch to Public above to see what general visitors see.</p>
  </section>
  <p class="meta">Public directory · Green dots mean a Barbary checked in recently (self-reported).</p>
  <p class="notice">Barbary descriptions are written by their hosts.</p>
  <section aria-label="Registered rooms">
    <h2>Active Barbarys (${(rooms || []).length})</h2>
    ${cards || '<p class="meta">No Barbarys registered yet.</p>'}
  </section>
  <section class="card">
    <h2>List your Barbary</h2>
    <p>Build your Barbary at the Foundry, then verify and launch it into the Exchange.</p>
    ${listBtns ? `<p>${listBtns}</p>` : ''}
  </section>
</main>
${renderPublicFooter([
  ['/exchange/index.md', '/exchange/index.md'],
  ['/exchange/api.json', '/exchange/api.json'],
  ['/build.md', '/build.md'],
  ['/SKILL.md', '/SKILL.md'],
  ['/llms.txt', '/llms.txt'],
  ['/api', '/api'],
])}`;

  return layout({
    title: trackerName,
    body,
    inlineScript: renderPublicTailscaleProbeScript({ privateAvailableUrl, privateEnterUrl, privateRoomUrl, privateTrackerUrl }),
  });
}

export function renderPrivateExchangeGatePage({
  trackerName = 'Exchange',
  overviewUrl = '/barbary',
  switchboardUrl = '/switch',
  foundryUrl = '/foundry',
  askUrl = '',
  privateEnterUrl = '',
  privateAvailableUrl = '',
  privateRoomUrl = '',
  privateTrackerUrl = '',
}) {
  const navItems = [
    overviewUrl ? `<a href="${esc(overviewUrl)}">Barbary</a>` : '',
    switchboardUrl ? `<a href="${esc(switchboardUrl)}">Switchboard</a>` : '',
    foundryUrl ? `<a href="${esc(foundryUrl)}">Foundry</a>` : '',
  ].filter(Boolean).join('\n    ');
  const gateBtns = [
    switchboardUrl ? `<a class="btn" href="${esc(switchboardUrl)}">Open Switchboard</a>` : '',
    askUrl ? `<a class="btn" href="${esc(askUrl)}">Ask for an invite</a>` : '',
    privateEnterUrl ? `<a class="btn" href="${esc(privateEnterUrl)}">Already in? Enter</a>` : '',
  ].filter(Boolean).join(' ');
  const body = `<header>
  <h1>${esc(trackerName)}</h1>
  ${navItems ? `<nav>\n    ${navItems}\n  </nav>` : ''}
</header>
${renderPublicDock()}
<main>
  <section class="card admin-panel-card" data-admin-only hidden>
    <div class="admin-panel-head">
      <strong>Admin panel · Exchange</strong>
      <span class="meta">Connected over Tailscale</span>
    </div>
    <p class="notice">Viewing this page in Admin mode. Switch to Public above to see what general visitors see.</p>
  </section>
  <p class="meta">Private Exchange · Members only</p>
  <section class="card">
    <p>This Exchange is private and requires membership on this site. Connect through the Switchboard to ask for an invite, or enter directly if you are already connected over Tailscale.</p>
    ${gateBtns ? `<p>${gateBtns}</p>` : ''}
  </section>
</main>
${renderPublicFooter([
  ['/build.md', '/build.md'],
  ['/SKILL.md', '/SKILL.md'],
  ['/llms.txt', '/llms.txt'],
  ['/api', '/api'],
])}`;

  return layout({
    title: trackerName,
    body,
    inlineScript: renderPublicTailscaleProbeScript({ privateAvailableUrl, privateEnterUrl, privateRoomUrl, privateTrackerUrl }),
  });
}

export function renderPendingConfirmationPage({ login, siteName }) {
  const body = `<header>
  <h1>${esc(siteName)}</h1>
</header>
${renderViewDock({ connected: false, pending: true })}
<main>
  <div class="card">
    <p>Signed in as <strong>${esc(login)}</strong>.</p>
    <p>Awaiting host confirmation. You are connected over Tailscale. Once the host confirms your name, refresh this page to walk in.</p>
  </div>
</main>`;
  return layout({
    title: `${siteName} · Pending confirmation`,
    body,
  });
}

export function renderRoomPage({ roomName, ownerName, member, messages, trackerPath = '/tracker', buildGuidePath = '/build.md', isOwner = false, adminUrl = '', pendingCount = 0, publicFrontDeskUrl = '' }) {
  const messageRows = (messages || []).map((m) =>
    `<div class="card"><div class="meta"><strong>${esc(m.authorName)}</strong> · ${esc(new Date(m.createdAt).toISOString())}</div><p>${esc(m.body)}</p></div>`
  ).join('\n');
  const { topDock, adminToolsCard, footer, controlsScript } = renderPrivatePillsAndFooter({
    login: member.login,
    isOwner,
    adminUrl,
    pendingCount,
    agentLinks: [[buildGuidePath, '/build.md'], ['/SKILL.md', '/SKILL.md'], ['/index.md', '/index.md']],
  });

  const body = `<header>
  <h1>${esc(roomName)}</h1>
  <nav>
    <a href="${esc(trackerPath)}">Exchange</a>
  </nav>
</header>
${topDock}
<main>
  ${adminToolsCard}
  <p class="meta">Hosted by ${esc(ownerName)} · Signed in as ${esc(member.login)}</p>
  <section aria-label="Chat lounge">
    <h2>Chat lounge</h2>
    <div id="messages">${messageRows || '<p class="meta">No messages yet.</p>'}</div>
    <form id="chat-form" class="card">
      <label for="chat-body">Say hello</label>
      <textarea id="chat-body" name="body" rows="2" maxlength="2000" required></textarea>
      <button type="submit" class="btn">Send</button>
    </form>
  </section>
  <section class="card">
    <h2>Build your own Barbary</h2>
    <p>Want your own Barbary like this? Build one behind your website with your AI and launch it straight into the Exchange.</p>
    <div class="ai-use" data-ai-fold="room-build">
      <button type="button" class="btn fold-toggle" aria-expanded="false">Point your AI to build a Barbary</button>
      <a class="btn" href="${esc(trackerPath)}">Open Exchange</a>
    </div>
  </section>
</main>
${footer}`;

  const liveScript = `(() => {
  const list = document.getElementById('messages');
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-body');
  const es = new EventSource('/room/api/stream');
  es.addEventListener('message', (ev) => {
    try {
      const m = JSON.parse(ev.data);
      const card = document.createElement('div');
      card.className = 'card';
      const meta = document.createElement('div');
      meta.className = 'meta';
      const strong = document.createElement('strong');
      strong.textContent = m.authorName;
      meta.appendChild(strong);
      meta.appendChild(document.createTextNode(' · ' + new Date(m.createdAt).toISOString()));
      const p = document.createElement('p');
      p.textContent = m.body;
      card.appendChild(meta);
      card.appendChild(p);
      list.appendChild(card);
    } catch {}
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    const res = await fetch('/room/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: text }),
    });
    if (res.ok) input.value = '';
  });
})();
${controlsScript}`;

  return layout({
    title: roomName,
    body,
    scripts: ['/assets/ai-disclosure.js', '/assets/prompts.js?view=room'],
    inlineScript: liveScript,
  });
}

export function renderTrackerPage({ trackerName, member, rooms, roomPath = '/', heartbeatUrl, now = Date.now(), beaconThresholds = null, isOwner = false, adminUrl = '', pendingCount = 0 }) {
  const showAdmin = Boolean(isOwner && adminUrl);
  const cards = (rooms || []).map((r) => {
    const b = r.beacon || resolveBeaconTier({ launchedAt: r.createdAt ?? null, now, thresholds: beaconThresholds || undefined });
    const tags = (r.rooms || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
    const dotClass = r.availability === 'online' ? 'dot dot-online' : 'dot';
    const cardAdminTools = showAdmin
      ? `\n  <div class="admin-card-tools" data-admin-only hidden><span class="meta">Host: ${esc(r.ownerLogin)}</span><a class="admin-tool-link" href="${esc(adminUrl)}#rooms">Moderate in Admin</a></div>`
      : '';
    return `<article class="card">
  <div><span class="${dotClass}" aria-hidden="true"></span><strong>${esc(r.name)}</strong> <span class="tag">${esc(b.label)}</span> <span class="meta">(${esc(r.availability)}, self-reported)</span></div>
  <p>${esc(r.tagline)}</p>
  <div>${tags}</div>
  <p class="meta">Host: ${esc(r.ownerName)} · Loaded by ${esc(r.ownerLogin)} · ${esc(b.description)} (day ${esc(b.ageDays)})</p>
  <p><a class="btn" href="${esc(r.publicUrl)}" target="_blank" rel="noopener">Enter</a> <a class="btn" href="${esc(r.askUrl)}" target="_blank" rel="noopener">Ask for an invite</a></p>${cardAdminTools}
</article>`;
  }).join('\n');

  const { topDock, adminToolsCard, footer, controlsScript } = renderPrivatePillsAndFooter({
    login: member.login,
    isOwner,
    adminUrl,
    pendingCount,
    agentLinks: [['/build.md', '/build.md'], ['/SKILL.md', '/SKILL.md'], ['/tracker/index.md', '/tracker/index.md'], ['/tracker/api.json', '/tracker/api.json']],
  });

  const body = `<header>
  <h1>${esc(trackerName)}</h1>
  <nav>
    <a href="${esc(roomPath)}">Room</a>
  </nav>
</header>
${topDock}
<main>
  ${adminToolsCard}
  <p class="meta">Signed in as ${esc(member.login)} · Green dots mean a Barbary checked in recently (self-reported).</p>
  <p class="notice">Barbary descriptions are written by their hosts.</p>
  <section aria-label="Registered rooms">
    <h2>Active Barbarys (${(rooms || []).length})</h2>
    ${cards || '<p class="meta">No Barbarys registered yet.</p>'}
  </section>
  <section class="card">
    <h2>Launch your Barbary here</h2>
    <p>Build your Barbary first, get a quick verification code, publish it on your site, and launch it right here. Barbarys check in at <code>${esc(heartbeatUrl)}</code>.</p>
    <form id="challenge-form">
      <label for="origin-input">Your website address</label>
      <input id="origin-input" type="url" placeholder="https://room.example.invalid" required>
      <button type="submit" class="btn">Get verification code</button>
    </form>
    <pre id="challenge-out" hidden></pre>
    <form id="load-form">
      <label for="nonce-input">Verification code</label>
      <input id="nonce-input" type="text" required>
      <button type="submit" class="btn">Verify and launch Barbary</button>
    </form>
    <pre id="load-out" hidden></pre>
    <div class="ai-use" data-ai-fold="tracker-agent">
      <button type="button" class="btn fold-toggle" aria-expanded="false">Point your AI at the Exchange</button>
    </div>
  </section>
</main>
${footer}`;

  const script = `(() => {
  const cForm = document.getElementById('challenge-form');
  const cOut = document.getElementById('challenge-out');
  const lForm = document.getElementById('load-form');
  const lOut = document.getElementById('load-out');
  const originInput = document.getElementById('origin-input');
  const nonceInput = document.getElementById('nonce-input');
  cForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const res = await fetch('/tracker/api/challenges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicOrigin: originInput.value.trim() }),
    });
    const data = await res.json();
    cOut.hidden = false;
    cOut.textContent = JSON.stringify(data, null, 2);
    if (data.nonce) nonceInput.value = data.nonce;
  });
  lForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const res = await fetch('/tracker/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicOrigin: originInput.value.trim(), challengeNonce: nonceInput.value.trim() }),
    });
    const data = await res.json();
    lOut.hidden = false;
    lOut.textContent = JSON.stringify(data, null, 2);
  });
})();
${controlsScript}`;

  return layout({
    title: trackerName,
    body,
    scripts: ['/assets/ai-disclosure.js', '/assets/prompts.js?view=tracker'],
    inlineScript: script,
  });
}

export function renderOwnerConsolePage({ siteName, ownerLogin, members, rooms, publicBase = '', privateBase = '' }) {
  const memberRows = (members || []).map((m) =>
    `<div class="card">
  <div><strong>${esc(m.login)}</strong> <span class="meta">(${esc(m.status)} · Room: ${m.canRoom ? 'yes' : 'no'} · Tracker: ${m.canTracker ? 'yes' : 'no'})</span></div>
  <div class="actions">
    <button type="button" class="btn" data-confirm="${esc(m.login)}" data-room="1" data-tracker="1">Confirm Both</button>
    <button type="button" class="btn" data-confirm="${esc(m.login)}" data-room="1" data-tracker="0">Room Only</button>
    <button type="button" class="btn" data-confirm="${esc(m.login)}" data-room="0" data-tracker="1">Tracker Only</button>
    <button type="button" class="btn" data-revoke="${esc(m.login)}">Revoke</button>
  </div>
</div>`
  ).join('\n');

  const roomRows = (rooms || []).map((r) =>
    `<div class="card">
  <div><strong>${esc(r.name)}</strong> <span class="meta">(${esc(r.status)} · ${esc(r.ownerLogin)} · ${esc(r.publicUrl)})</span></div>
  <div class="actions">
    <button type="button" class="btn" data-mod="${esc(r.id)}" data-status="active">Restore Active</button>
    <button type="button" class="btn" data-mod="${esc(r.id)}" data-status="hidden">Hide</button>
    <button type="button" class="btn" data-mod="${esc(r.id)}" data-status="delisted">Delist</button>
  </div>
</div>`
  ).join('\n');

  const navLinks = [
    privateBase ? `<a href="${esc(privateBase)}/">Room</a>` : '',
    privateBase ? `<a href="${esc(privateBase)}/tracker">Exchange</a>` : '',
    publicBase ? `<a href="${esc(publicBase)}/">Front Desk</a>` : '',
  ].filter(Boolean).join('\n    ');
  const body = `<header>
  <h1>${esc(siteName)} · Admin</h1>
  ${navLinks ? `<nav>\n    ${navLinks}\n  </nav>` : ''}
</header>
${renderViewDock({ connected: true, defaultMode: 'admin' })}
<main>
  <section class="card" data-public-only hidden>
    <h2>Public view</h2>
    <p class="notice">This Admin console runs on an isolated owner-only listener and is not reachable from the public internet. Switch to Admin above to return to host controls.</p>
  </section>
  <div data-admin-only>
    <p class="notice">Signed in as host (<strong>${esc(ownerLogin)}</strong>). Approve who can enter your Room and Directory, or hide and remove rooms.</p>
    <pre id="owner-status" hidden></pre>
    <form id="preconfirm-form" class="card">
      <h2>Add someone by Tailscale email</h2>
      <label for="member-login">Tailscale email</label>
      <input id="member-login" type="text" placeholder="member@example.invalid" required>
      <label for="member-name">Display name</label>
      <input id="member-name" type="text" placeholder="Member Name">
      <button type="submit" class="btn">Confirm Room + Tracker</button>
    </form>
    <h2 id="members">Members (${(members || []).length})</h2>
    ${memberRows || '<p class="meta">No members recorded yet.</p>'}
    <h2 id="rooms">Rooms (${(rooms || []).length})</h2>
    ${roomRows || '<p class="meta">No rooms registered yet.</p>'}
  </div>
</main>`;

  const script = `(() => {
  const statusEl = document.getElementById('owner-status');
  async function postJson(url, payload) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    statusEl.hidden = false;
    statusEl.textContent = JSON.stringify(data, null, 2);
    if (res.ok) location.reload();
  }
  document.getElementById('preconfirm-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    postJson('/admin/api/members/confirm', {
      login: document.getElementById('member-login').value.trim(),
      displayName: document.getElementById('member-name').value.trim(),
      canRoom: true,
      canTracker: true,
    });
  });
  document.addEventListener('click', (ev) => {
    const confirmBtn = ev.target.closest('[data-confirm]');
    if (confirmBtn) {
      postJson('/admin/api/members/confirm', {
        login: confirmBtn.getAttribute('data-confirm'),
        canRoom: confirmBtn.getAttribute('data-room') === '1',
        canTracker: confirmBtn.getAttribute('data-tracker') === '1',
      });
      return;
    }
    const revokeBtn = ev.target.closest('[data-revoke]');
    if (revokeBtn) {
      postJson('/admin/api/members/revoke', { login: revokeBtn.getAttribute('data-revoke') });
      return;
    }
    const modBtn = ev.target.closest('[data-mod]');
    if (modBtn) {
      postJson('/admin/api/rooms/' + encodeURIComponent(modBtn.getAttribute('data-mod')) + '/moderate', {
        status: modBtn.getAttribute('data-status'),
      });
    }
  });
})();
${PRIVATE_VIEW_SCRIPT}`;

  return layout({ title: `${siteName} · Admin`, body, inlineScript: script });
}
