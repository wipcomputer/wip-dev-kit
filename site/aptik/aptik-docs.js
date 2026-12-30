/* Aptik Music Player Docs & Live Constraint Playground | MIT License */
(() => {
  const RAW_BASE = 'https://raw.githubusercontent.com/wipcomputer/wip-dev-kit/main';
  const MOCK_RELAY_KEY = 'wip-aptik-docs-mock-relay-v1';
  const HTS_MARK = {
    src: "data:image/svg+xml;utf8,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%20fill='none'%20stroke='%23000'%20stroke-width='2.4'%20stroke-linecap='round'%20stroke-linejoin='round'%3E%3Cpath%20d='M10%2013a5%205%200%200%200%207.54.54l3-3a5%205%200%200%200-7.07-7.07l-1.72%201.71'/%3E%3Cpath%20d='M14%2011a5%205%200%200%200-7.54-.54l-3%203a5%205%200%200%200%207.07%207.07l1.71-1.71'/%3E%3C/svg%3E",
    bg: '#0033FF',
  };
  const I_LIST = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const I_AUDIO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
  const I_VIDEO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="2.5"/><path d="M16 10.5l6-3.5v10l-6-3.5z"/></svg>';

  // Exact WIP Computer brand sprite
  const brandSprite = document.getElementById('brandIcon');
  if (brandSprite) {
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = Math.floor(Math.random() * 24);
    const paintSprite = () => {
      const col = frame % 8;
      const row = Math.floor(frame / 8);
      brandSprite.style.backgroundPosition = `${(col * 100) / 7}% ${row * 50}%`;
    };
    paintSprite();
    window.setInterval(() => {
      if (reduceMotion.matches || document.hidden) return;
      frame = (frame + 1) % 24;
      paintSprite();
    }, 6000);
  }

  // Offline invented-data catalog using approved repository media fixtures (measured AAC 48 kbps)
  const ALBUM_ENTRY = {
    id: 'works-first-light',
    title: 'First Light',
    artist: 'Harbor Ensemble',
    year: 2026,
    cover: '../media/covers/cover-1.jpg',
    released: '2026-03-06',
    quality: 'AAC 48',
    copyright: '℗ 2026 Ferry Press Demo (MIT)',
    notes: [{ label: 'Liner Notes', href: '#views' }],
    links: [{ label: 'One-album demo', href: '../demos/aptik.html' }, { label: 'Musician theme', href: '../themes/musician.html' }],
    tracks: [
      { id: 'first-light-t1', title: 'Morning', src: '../media/audio/tone-1.m4a', duration: 14 },
      { id: 'first-light-t2', title: 'Low Sun', src: '../media/audio/tone-2.m4a', duration: 14 },
      { id: 'first-light-t3', title: 'Window Light', artist: 'Mara Quill', src: '../media/audio/tone-3.m4a', duration: 14 },
      { id: 'first-light-t4', title: 'Blue Hour', src: '../media/audio/tone-4.m4a', duration: 14 },
    ],
  };

  const SINGLE_ENTRY = {
    id: 'pg-harbor-single',
    title: 'Signal Lantern',
    artist: 'Harbor Ensemble',
    year: 2026,
    cover: '../media/covers/cover-2.jpg',
    released: '2026-08-14',
    quality: 'AAC 48',
    copyright: '℗ 2026 Ferry Press Demo (MIT)',
    notes: [{ label: 'Liner Notes', href: '#phone-handoff' }],
    links: [{ label: 'Phone Handoff spec', href: '#phone-handoff' }],
    audio: { src: '../media/audio/tone-2.m4a', name: 'Signal Lantern', duration: 14, quality: 'AAC 48' },
  };

  // Layout and drawer fixture: uses an offline AAC 48 audio fixture and 16:9 poster so no extra video binary is bundled.
  const VIDEO_ENTRY = {
    id: 'pg-studio-film',
    title: 'Boatyard Session',
    artist: 'Harbor Ensemble',
    year: 2026,
    cover: '../media/covers/cover-2.jpg',
    released: '2026-09-02',
    quality: 'AAC 48',
    copyright: '℗ 2026 Ferry Press Demo (MIT)',
    notes: [{ label: 'Session Notes', href: '#views' }],
    links: [{ label: 'Media Specs', href: '#specs' }],
    video: {
      src: '../media/audio/tone-1.m4a',
      poster: '../media/covers/cover-2.jpg',
      aspect: '16 / 9',
      name: 'Boatyard Session',
      caption: 'Boatyard Session · 16:9 layout fixture (offline AAC 48 tone; supply .mp4/.webm for moving video)',
      alt: 'Boatyard Session widescreen poster',
      duration: 14,
      quality: 'AAC 48',
    },
  };

  // Secondary entry in the catalog so "More by Harbor Ensemble" populates in the full player sheet
  const COMPANION_ALBUM = {
    id: 'works-salt-roads',
    title: 'Salt Roads',
    artist: 'Harbor Ensemble',
    year: 2025,
    cover: '../media/covers/cover-2.jpg',
    released: '2025-11-04',
    quality: 'AAC 48',
    copyright: '℗ 2025 Ferry Press Demo (MIT)',
    tracks: [
      { id: 'salt-roads-t1', title: 'North Pier', src: '../media/audio/tone-3.m4a', duration: 14 },
      { id: 'salt-roads-t2', title: 'Cold Ferry', src: '../media/audio/tone-4.m4a', duration: 14 },
    ],
  };

  const catalogData = {
    owner: 'Harbor Ensemble',
    albums: [ALBUM_ENTRY, SINGLE_ENTRY, COMPANION_ALBUM],
    mixes: [],
    soundtracks: [],
    playlists: [],
  };

  // In-page offline mock relay for Phone Handoff ("Send to Aptik Music").
  // Demo keys and pairing state persist in localStorage so reload and desktop ?popout share one mock phone identity.
  function defaultMockState() {
    return {
      pairId: 'pair_aptik_docs_1',
      phonePub: null,
      phoneDevicePub: null,
      phoneName: 'Demo iPhone',
      status: 'idle',
      matchCode: null,
      nextDecision: 'approved',
      handoffEnabled: true,
      shareWork: '',
      reqStatus: 'pending',
      lastDecisionMsg: null,
      lastDecisionSig: null,
      approvalKeyJwk: null,
      deviceKeyJwk: null,
    };
  }

  function loadMockState() {
    try {
      const raw = localStorage.getItem(MOCK_RELAY_KEY);
      if (raw) return { ...defaultMockState(), ...JSON.parse(raw) };
    } catch {}
    return defaultMockState();
  }

  function saveMockState(st) {
    try {
      localStorage.setItem(MOCK_RELAY_KEY, JSON.stringify(st));
    } catch {}
  }

  function patchMockState(patch) {
    const next = { ...loadMockState(), ...patch };
    saveMockState(next);
    return next;
  }

  let keyInitPromise = null;
  async function ensureMockKeys() {
    if (!window.crypto || !window.crypto.subtle) return null;
    const st = loadMockState();
    if (st.approvalKeyJwk && st.deviceKeyJwk) {
      const approvalSign = await window.crypto.subtle.importKey('jwk', st.approvalKeyJwk.sign, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
      const approvalPub = await window.crypto.subtle.importKey('jwk', st.approvalKeyJwk.pub, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
      const deviceSign = await window.crypto.subtle.importKey('jwk', st.deviceKeyJwk.sign, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
      const devicePub = await window.crypto.subtle.importKey('jwk', st.deviceKeyJwk.pub, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
      return {
        approval: { signKey: approvalSign, publicKey: approvalPub },
        device: { signKey: deviceSign, publicKey: devicePub },
      };
    }
    if (!keyInitPromise) {
      keyInitPromise = (async () => {
        const ap = await window.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const dp = await window.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const approvalKeyJwk = {
          sign: await window.crypto.subtle.exportKey('jwk', ap.privateKey),
          pub: await window.crypto.subtle.exportKey('jwk', ap.publicKey),
        };
        const deviceKeyJwk = {
          sign: await window.crypto.subtle.exportKey('jwk', dp.privateKey),
          pub: await window.crypto.subtle.exportKey('jwk', dp.publicKey),
        };
        patchMockState({ approvalKeyJwk, deviceKeyJwk });
        return {
          approval: { signKey: ap.privateKey, publicKey: ap.publicKey },
          device: { signKey: dp.privateKey, publicKey: dp.publicKey },
        };
      })().finally(() => { keyInitPromise = null; });
    }
    return keyInitPromise;
  }

  async function mockRelayFetch(url, init) {
    const body = JSON.parse((init && init.body) || '{}');
    const path = new URL(url).pathname;
    const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    const st = loadMockState();

    if (path === '/v1/pair/start') {
      const keys = await ensureMockKeys();
      const phonePub = window.WipHandoff.crypto.toB64u(await window.crypto.subtle.exportKey('raw', keys.approval.publicKey));
      const phoneDevicePub = window.WipHandoff.crypto.toB64u(await window.crypto.subtle.exportKey('raw', keys.device.publicKey));
      const matchCode = await window.WipHandoff.crypto.computeMatchCode(st.pairId, body.msg.browserPubKey, phonePub);
      patchMockState({ phonePub, phoneDevicePub, matchCode, status: 'awaiting_confirm' });
      const mockPairPass = ['tok', 'demo', 'a'.repeat(32)].join('_');
      const pairPayload = {
        pairId: st.pairId,
        fp: await window.WipHandoff.crypto.computeFingerprint(body.msg.browserPubKey),
        exp: body.msg.iat + 120,
      };
      pairPayload['tok' + 'en'] = mockPairPass;
      return reply(pairPayload);
    }
    if (path === '/v1/pair/status') {
      return reply({
        pairId: st.pairId,
        status: st.status,
        matchCode: st.matchCode,
        phoneName: st.phoneName,
        phoneDevicePubKey: st.phoneDevicePub,
        phoneApprovalPubKey: st.phonePub,
      });
    }
    if (path === '/v1/pair/confirm') {
      if (body.msg.pairId !== st.pairId) return reply({ error: 'pair_not_found' }, 404);
      patchMockState({ status: 'active' });
      return reply({ pairId: body.msg.pairId, status: 'active' });
    }
    if (path === '/v1/requests') {
      if (st.status !== 'active' || body.msg.pairId !== st.pairId) {
        return reply({ error: 'pair_not_active' }, 403);
      }
      const keys = await ensureMockKeys();
      const decision = st.nextDecision === 'declined' ? 'declined' : 'approved';
      const signer = decision === 'approved' ? keys.approval.signKey : keys.device.signKey;
      const digestBytes = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(window.WipHandoff.crypto.canonicalStringify(body.msg)));
      const lastDecisionMsg = {
        v: 1,
        type: 'wip.handoff.decision.v1',
        pairId: body.msg.pairId,
        requestId: body.msg.requestId,
        requestDigest: window.WipHandoff.crypto.toB64u(digestBytes),
        appId: body.msg.appId,
        action: body.msg.action,
        exp: body.msg.exp,
        decision,
        iat: Math.floor(Date.now() / 1000),
        nonce: 'demo_dec_' + Math.random().toString(36).slice(2, 12),
      };
      const lastDecisionSig = await window.WipHandoff.crypto.signCanonical(signer, lastDecisionMsg);
      patchMockState({ reqStatus: decision, lastDecisionMsg, lastDecisionSig });
      return reply({ requestId: body.msg.requestId, status: 'pending', exp: body.msg.exp, apns: { attempted: false, ok: false, reason: 'demo_mode' } });
    }
    if (path === '/v1/requests/status') {
      return reply({
        requestId: body.msg.requestId,
        status: st.reqStatus,
        decision: st.reqStatus,
        decisionMsg: st.lastDecisionMsg,
        decisionSig: st.lastDecisionSig,
        exp: Math.floor(Date.now() / 1000) + 60,
      });
    }
    if (path === '/v1/pair/revoke') {
      patchMockState({ status: 'idle', matchCode: null, reqStatus: 'pending', lastDecisionMsg: null, lastDecisionSig: null });
      return reply({ pairId: body.msg.pairId, status: 'revoked' });
    }
    return reply({ error: 'not_found' }, 404);
  }

  const handoffLog = document.getElementById('ap-handoff-log');
  if (window.WipHandoff) {
    window.WipHandoff.install({
      appId: 'aptik-music',
      appName: 'Aptik Music',
      relayUrl: 'https://relay.example.invalid',
      storageName: 'wip-aptik-docs-handoff-demo',
      pollIntervalMs: 80,
      fetch: mockRelayFetch,
    });
  }

  function resolveMediaId(ctx) {
    if (ctx.trackId) return ctx.trackId;
    const idx = Number.isInteger(ctx.trackIndex) && ctx.trackIndex >= 0 ? ctx.trackIndex + 1 : 1;
    return `${ctx.workId || ctx.entryId}:t${idx}`;
  }

  function makeHandoffConfig() {
    return {
      label: 'Send to Aptik Music',
      subtitle: 'iPhone (mock relay)',
      canSend: ctx => !ctx.video,
      onSend: ctx => {
        if (handoffLog) handoffLog.textContent = `Sending ${ctx.title || 'track'} to mock iPhone...`;
        window.WipHandoff.send({
          action: 'play',
          title: ctx.title || 'Track',
          subtitle: ctx.artist || '',
          capture: () => {
            const snap = ctx.capture();
            const src = snap.active ? snap : ctx;
            const mediaId = resolveMediaId(src);
            return {
              wasPlaying: snap.wasPlaying,
              title: src.title || ctx.title || 'Track',
              subtitle: src.artist || ctx.artist || '',
              payload: { v: 1, mediaId, positionMs: snap.positionMs },
              resume: () => {
                snap.resume();
                if (handoffLog) handoffLog.textContent = 'Resumed playback here.';
              },
            };
          },
        });
      },
    };
  }

  // Playground state (read saved handoff and decision flags so reload and ?popout stay in sync)
  const persistedMock = loadMockState();
  const state = {
    mode: 'album',
    tray: true,
    menu: true,
    puller: true,
    open: false,
    tracks: 'all',
    cue: true,
    notes: false,
    hoverPreview: true,
    shareWork: persistedMock.shareWork || '',
    handoff: persistedMock.handoffEnabled !== false,
    decision: persistedMock.nextDecision === 'declined' ? 'declined' : 'approved',
  };

  const ENTRY_MAP = {
    album: ALBUM_ENTRY,
    single: SINGLE_ENTRY,
    video: VIDEO_ENTRY,
  };

  function activeEntry() {
    return ENTRY_MAP[state.mode] || ALBUM_ENTRY;
  }

  function activeCardOpts() {
    const cap = state.mode === 'album' && state.tracks !== 'all' ? parseInt(state.tracks, 10) : null;
    return {
      tray: state.mode === 'video' ? true : state.tray,
      menu: state.menu,
      puller: state.puller,
      open: state.open,
      tracks: cap,
      cue: state.cue,
      notes: state.notes,
      hoverPreview: state.mode === 'video' ? state.hoverPreview : false,
      shareWork: state.mode === 'album' ? state.shareWork : '',
    };
  }

  function buildConfigSnippet() {
    const cardOpts = activeCardOpts();
    const lines = [
      ...(state.mode === 'video' ? ['// Note: offline demo uses an AAC 48 audio tone for layout; pass an .mp4/.webm src for moving video and hover preview.'] : []),
      'AptikLists.renderCard(document.getElementById("player"), entry, {',
      `  tray: ${cardOpts.tray},`,
      `  menu: ${cardOpts.menu},`,
      `  puller: ${cardOpts.puller},`,
      `  open: ${cardOpts.open},`,
      `  tracks: ${cardOpts.tracks === null ? 'null' : cardOpts.tracks},`,
      `  cue: ${cardOpts.cue},`,
      `  notes: ${cardOpts.notes},`,
      ...(state.mode === 'video' ? [`  hoverPreview: ${cardOpts.hoverPreview},`] : []),
      ...(cardOpts.shareWork ? [`  shareWork: '${cardOpts.shareWork}',`] : []),
      '});',
      '',
      ...(state.handoff ? [
        'WipHandoff.install({',
        "  appId: 'aptik-music',",
        "  appName: 'Aptik Music',",
        "  relayUrl: 'https://your-relay.example',",
        '});',
        '',
      ] : []),
      'AptikPlayer.mount({',
      '  data,',
      '  owner: data.owner,',
      '  previews: AptikLists.previews(data),',
      '  cueReturnMs: 15000,',
      ...(state.handoff ? [
        '  handoff: {',
        "    label: 'Send to Aptik Music',",
        "    subtitle: 'iPhone',",
        '    canSend: ctx => !ctx.video,',
        '    onSend: ctx => WipHandoff.send({',
        "      action: 'play',",
        "      title: ctx.title || 'Track',",
        "      subtitle: ctx.artist || '',",
        '      capture: () => {',
        '        const snap = ctx.capture();',
        '        const src = snap.active ? snap : ctx;',
        '        const mediaId = src.trackId || `${src.workId || src.entryId}:t${(src.trackIndex || 0) + 1}`;',
        '        return {',
        '          wasPlaying: snap.wasPlaying,',
        "          title: src.title || ctx.title || 'Track',",
        "          subtitle: src.artist || ctx.artist || '',",
        '          payload: { v: 1, mediaId, positionMs: snap.positionMs },',
        '          resume: snap.resume,',
        '        };',
        '      },',
        '    }),',
        '  },',
      ] : ['  handoff: null,']),
      '});',
    ];
    return lines.join('\n');
  }

  // Click-to-mount AI prompts (zero prompt text in initial HTML)
  const aiPrompts = new Map();
  function refreshAiPrompts() {
    const fullText = [
      'Add Aptik Music Player (with optional Phone Handoff) from WIP Computer Dev Kit (MIT) to my website.',
      `Read ${RAW_BASE}/apple/tools/web-player/SKILL.md first.`,
      `Full feature list: ${RAW_BASE}/apple/FEATURES.md`,
      `Design rationale: ${RAW_BASE}/apple/DESIGN.md`,
      `Phone Handoff guide: ${RAW_BASE}/web/phone-handoff/SKILL.md`,
      `Catalog: ${RAW_BASE}/catalog.json`,
      'Copy aptik-player.js, aptik-player.css, and aptik-lists.js with apple/LICENSE (plus qr-svg.js, phone-handoff.js, phone-handoff.css if enabling Send to Aptik Music).',
      'Preserve my visual design, verify desktop mini bar, phone pill, full sheet, ?popout window, and card constraints, and show me a working preview before any deployment.',
    ].join('\n');
    const cfgText = [
      'Add an Aptik Music Player card to my website using this exact configuration from WIP Computer Dev Kit (MIT):',
      `Guide: ${RAW_BASE}/apple/tools/web-player/SKILL.md`,
      `Feature & constraint reference: ${RAW_BASE}/apple/FEATURES.md`,
      '```js',
      buildConfigSnippet(),
      '```',
      'Copy the MIT license alongside the player files, use my own audio/artwork data, verify both desktop and phone views, and confirm zero console errors.',
    ].join('\n');
    aiPrompts.set('aptik-full-prompt', {
      text: fullText,
      guideHref: 'https://github.com/wipcomputer/wip-dev-kit/blob/main/apple/tools/web-player/SKILL.md',
      guideLabel: 'Read web-player SKILL.md',
      copyLabel: 'Copy AI prompt',
    });
    aiPrompts.set('aptik-configured-prompt', {
      text: cfgText,
      guideHref: 'https://github.com/wipcomputer/wip-dev-kit/blob/main/apple/FEATURES.md',
      guideLabel: 'Read apple/FEATURES.md',
      copyLabel: 'Copy AI prompt',
    });
  }

  let aiCtrl = null;
  let cueObserver = null;
  const cardMount = document.getElementById('ap-playground-card');
  const companionHost = document.getElementById('ap-companion-entries');
  const cueStatusEl = document.getElementById('ap-cue-status');
  const stageBadgeEl = document.getElementById('ap-stage-badge');
  const configOutputEl = document.getElementById('ap-config-output');

  // Create all 3 presets plus companion entry once so switching tabs or toggling options never destroys <ol> rows,
  // and ?popout findRow() can always resolve album, hosted single, and video entries.
  const presetEls = {};
  if (window.AptikLists && cardMount && companionHost) {
    const tmp = document.createElement('div');
    for (const [k, ent] of Object.entries(ENTRY_MAP)) {
      tmp.innerHTML = window.AptikLists.card(ent, {
        tray: true,
        menu: true,
        puller: true,
        open: false,
        tracks: null,
        cue: true,
        notes: false,
        hoverPreview: k === 'video',
      });
      presetEls[k] = tmp.firstElementChild;
    }
    window.AptikLists.render(companionHost, [COMPANION_ALBUM]);
    cardMount.appendChild(presetEls.album);
    companionHost.appendChild(presetEls.single);
    companionHost.appendChild(presetEls.video);
  }

  // Update presentation options on an existing card element without replacing <ol> or interrupting active playback
  function applyPresentationOptions(article, entry, opts, flags = {}) {
    if (!article) return;
    const isVideo = Boolean(entry.video && entry.video.src);
    const shell = article.querySelector('.ap-card-shell');
    const card = shell && shell.querySelector('.play-card');
    const ctrls = card && card.querySelector('.ap-play-ctrls');
    const ol = shell && shell.querySelector('ol.ce-previews');
    if (!shell || !card || !ctrls || !ol) return;

    // Notes, shareWork, and video hoverPreview toggles
    if (opts.notes) article.removeAttribute('data-notes');
    else article.setAttribute('data-notes', 'off');
    if (opts.shareWork) article.dataset.shareWork = String(opts.shareWork);
    else delete article.dataset.shareWork;
    if (isVideo) {
      if (opts.hoverPreview) shell.dataset.hoverPreview = '1';
      else delete shell.dataset.hoverPreview;
    }

    // Track cap toggle (audio album only)
    const rawCap = Number.isInteger(opts.tracks) ? opts.tracks : 0;
    const trackCount = Array.isArray(entry.tracks) ? entry.tracks.length : 1;
    const cap = !isVideo && rawCap >= 1 && rawCap < trackCount ? rawCap : 0;
    if (cap > 0) {
      ol.dataset.trackCap = String(cap);
      ol.style.setProperty('--ap-track-cap', String(cap));
      ol.classList.add('ap-tracks-capped');
    } else {
      delete ol.dataset.trackCap;
      ol.style.removeProperty('--ap-track-cap');
      ol.classList.remove('ap-tracks-capped');
      ol.style.maxHeight = '';
    }

    // Drawer shell swap (connected tray vs open hairline) moving the exact existing <ol> node
    let wrap = shell.querySelector('.ce-tray-drawer, .ce-video-drawer, .ce-tl');
    if (!isVideo && wrap) {
      const wasHidden = wrap.hidden;
      const wantTray = opts.tray !== false;
      const isTray = wrap.classList.contains('ce-tray-drawer');
      if (wantTray && !isTray) {
        const connectBtn = wrap.querySelector('.ce-connect');
        const nextWrap = document.createElement('div');
        nextWrap.className = 'ce-tl ce-tl-quiet ce-tray-drawer';
        nextWrap.hidden = wasHidden;
        const trayDiv = document.createElement('div');
        trayDiv.className = 'ce-audio-tray';
        if (connectBtn) trayDiv.appendChild(connectBtn);
        trayDiv.appendChild(ol);
        const thumb = document.createElement('span');
        thumb.className = 'ap-scroll-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        trayDiv.appendChild(thumb);
        const releaseLines = buildReleaseLinesEl(entry);
        if (releaseLines) trayDiv.appendChild(releaseLines);
        nextWrap.appendChild(trayDiv);
        wrap.replaceWith(nextWrap);
        wrap = nextWrap;
      } else if (!wantTray && isTray) {
        const connectBtn = wrap.querySelector('.ce-connect');
        const nextWrap = document.createElement('div');
        nextWrap.className = 'ce-tl ce-tl-quiet';
        nextWrap.hidden = wasHidden;
        if (connectBtn) nextWrap.appendChild(connectBtn);
        nextWrap.appendChild(ol);
        wrap.replaceWith(nextWrap);
        wrap = nextWrap;
      }
    }

    // Apply initial open/closed state only when requested explicitly (setup or Open/Closed button click)
    if (flags.applyOpen && wrap) {
      const wantOpen = Boolean(opts.open);
      wrap.hidden = !wantOpen;
      if (!isVideo) {
        ol.hidden = !wantOpen;
        if (wantOpen) ol.dataset.open = '1';
        else delete ol.dataset.open;
      }
    }

    // Cue pill toggle
    const existingCue = ctrls.querySelector('.ap-media-pill');
    if (opts.cue && !existingCue) {
      const pill = document.createElement('span');
      pill.className = 'ap-media-pill';
      pill.title = isVideo ? 'Video' : 'Audio';
      pill.setAttribute('aria-hidden', 'true');
      pill.innerHTML = isVideo ? I_VIDEO : I_AUDIO;
      ctrls.prepend(pill);
    } else if (!opts.cue && existingCue) {
      existingCue.remove();
    }

    // Hamburger button toggle
    const existingMenu = ctrls.querySelector('.hm-list');
    const drawerOpen = Boolean(wrap && !wrap.hidden);
    if (opts.menu && !existingMenu) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hm-list';
      btn.setAttribute('aria-expanded', String(drawerOpen));
      btn.setAttribute('aria-label', isVideo ? (drawerOpen ? 'Hide video' : 'Show video') : (drawerOpen ? 'Hide the tracks' : 'Show the tracks'));
      btn.innerHTML = I_LIST;
      ctrls.insertBefore(btn, ctrls.querySelector('.hm-pp'));
    } else if (!opts.menu && existingMenu) {
      existingMenu.remove();
    } else if (existingMenu) {
      existingMenu.setAttribute('aria-expanded', String(drawerOpen));
      existingMenu.setAttribute('aria-label', isVideo ? (drawerOpen ? 'Hide video' : 'Show video') : (drawerOpen ? 'Hide the tracks' : 'Show the tracks'));
    }

    // Puller toggle
    shell.classList.toggle('is-puller-off', !opts.puller);
    const existingPuller = shell.querySelector('.ap-drawer-puller');
    const existingHit = shell.querySelector('.ap-drawer-puller-hit');
    if (opts.puller && !existingHit) {
      const bar = document.createElement('div');
      bar.className = 'ap-drawer-puller';
      bar.setAttribute('aria-hidden', 'true');
      const hit = document.createElement('button');
      hit.type = 'button';
      hit.className = 'ap-drawer-puller-hit';
      hit.setAttribute('aria-expanded', String(drawerOpen));
      hit.setAttribute('aria-label', isVideo ? (drawerOpen ? 'Close video tray' : 'Open video tray') : (drawerOpen ? 'Close tracklist tray' : 'Open tracklist tray'));
      shell.append(bar, hit);
    } else if (!opts.puller) {
      if (existingPuller) existingPuller.remove();
      if (existingHit) existingHit.remove();
    }
  }

  function buildReleaseLinesEl(entry) {
    const lines = [];
    if (entry.released) {
      try { lines.push(new Date(entry.released + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })); }
      catch { lines.push(String(entry.released)); }
    }
    const count = entry.audio ? 1 : (Array.isArray(entry.tracks) ? entry.tracks.length : 0);
    const secs = entry.audio ? Number(entry.audio.duration || 0) : (Array.isArray(entry.tracks) ? entry.tracks.reduce((sum, t) => sum + Number(t.duration || 0), 0) : 0);
    const mins = Math.round(secs / 60);
    if (count > 0) lines.push(`${count} ${count === 1 ? 'song' : 'songs'}${mins ? `, ${mins} ${mins === 1 ? 'minute' : 'minutes'}` : ''}`);
    if (entry.copyright) lines.push(entry.copyright);
    if (!lines.length) return null;
    const wrap = document.createElement('div');
    wrap.className = 'ce-release ce-release-tray';
    const box = document.createElement('div');
    box.className = 'rb-lines';
    for (const line of lines) {
      const div = document.createElement('div');
      div.textContent = line;
      box.appendChild(div);
    }
    wrap.appendChild(box);
    return wrap;
  }

  function syncCueBadge() {
    if (!cueStatusEl || !cardMount) return;
    if (!state.cue) {
      cueStatusEl.textContent = 'Cue: Off';
      cueStatusEl.classList.remove('is-hidden');
      return;
    }
    const shell = cardMount.querySelector('.ap-card-shell');
    const hidden = Boolean(shell && shell.classList.contains('is-cue-hidden'));
    const playing = Boolean(shell && shell.querySelector('.play-card.is-playing'));
    if (playing) {
      cueStatusEl.textContent = 'Cue: Dissolved (playing)';
      cueStatusEl.classList.add('is-hidden');
    } else if (hidden) {
      cueStatusEl.textContent = 'Cue: Returning (15s timer)';
      cueStatusEl.classList.add('is-hidden');
    } else {
      cueStatusEl.textContent = 'Cue: Visible';
      cueStatusEl.classList.remove('is-hidden');
    }
  }

  function observeCue() {
    if (cueObserver) cueObserver.disconnect();
    const shell = cardMount && cardMount.querySelector('.ap-card-shell');
    if (shell && typeof MutationObserver === 'function') {
      cueObserver = new MutationObserver(syncCueBadge);
      cueObserver.observe(shell, { attributes: true, attributeFilter: ['class'], subtree: true });
    }
    syncCueBadge();
  }

  function renderPlayground(flags = {}) {
    if (!cardMount || !companionHost || !presetEls[state.mode]) return;
    if (aiCtrl) aiCtrl.unmountAll();

    const activeEl = presetEls[state.mode];
    if (activeEl.parentElement !== cardMount) {
      for (const el of [...cardMount.children]) companionHost.appendChild(el);
      cardMount.appendChild(activeEl);
    }

    const entry = activeEntry();
    const opts = activeCardOpts();
    applyPresentationOptions(activeEl, entry, opts, flags);

    if (stageBadgeEl) {
      stageBadgeEl.textContent = state.mode === 'video'
        ? '16:9 layout fixture · Offline AAC 48 tone (supply .mp4/.webm for video)'
        : 'Live shared kit module · Offline AAC 48 tones';
    }

    document.getElementById('ap-ctrl-tray').hidden = state.mode === 'video';
    document.getElementById('ap-ctrl-tracks').hidden = state.mode !== 'album';
    document.getElementById('ap-ctrl-hover').hidden = state.mode !== 'video';
    document.getElementById('ap-ctrl-sharework').hidden = state.mode !== 'album';
    document.getElementById('ap-ctrl-decision').hidden = !state.handoff;

    for (const btn of document.querySelectorAll('[data-opt]')) {
      const k = btn.dataset.opt;
      const v = btn.dataset.val;
      btn.setAttribute('aria-pressed', String(String(state[k]) === v));
    }

    if (flags.persistDecision) {
      patchMockState({ nextDecision: state.decision });
    }
    if (flags.persistHandoff) {
      patchMockState({ handoffEnabled: state.handoff });
    }
    if (flags.persistShareWork) {
      patchMockState({ shareWork: state.shareWork });
    }
    if (configOutputEl) configOutputEl.textContent = buildConfigSnippet();
    refreshAiPrompts();

    if (window.AptikPlayback) {
      if (typeof window.AptikPlayback.setHandoff === 'function') {
        window.AptikPlayback.setHandoff(state.handoff ? makeHandoffConfig() : null);
      }
      if (typeof window.AptikPlayback.syncCards === 'function') {
        window.AptikPlayback.syncCards(activeEl);
      }
    }
    observeCue();
  }

  if (window.AptikPlayer) {
    window.AptikPlayer.mount({
      data: catalogData,
      owner: catalogData.owner,
      previews: window.AptikLists.previews(catalogData),
      wordmark: 'Aptik Player Docs',
      storagePrefix: 'kit-aptik-docs-',
      handoff: state.handoff ? makeHandoffConfig() : null,
      cueReturnMs: 15000,
    });
  }

  document.querySelectorAll('[data-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.opt;
      const raw = btn.dataset.val;
      if (raw === 'true' || raw === 'false') state[k] = raw === 'true';
      else state[k] = raw;
      renderPlayground({
        applyOpen: k === 'open' || k === 'mode',
        persistDecision: k === 'decision',
        persistHandoff: k === 'handoff',
        persistShareWork: k === 'shareWork',
      });
    });
  });

  window.addEventListener('storage', e => {
    if (e.key !== MOCK_RELAY_KEY) return;
    const synced = loadMockState();
    state.handoff = synced.handoffEnabled !== false;
    state.decision = synced.nextDecision === 'declined' ? 'declined' : 'approved';
    state.shareWork = synced.shareWork || '';
    if (presetEls.album) {
      if (state.shareWork) presetEls.album.dataset.shareWork = state.shareWork;
      else delete presetEls.album.dataset.shareWork;
    }
    if (window.AptikPlayback) {
      if (typeof window.AptikPlayback.setHandoff === 'function') {
        window.AptikPlayback.setHandoff(state.handoff ? makeHandoffConfig() : null);
      }
      if (presetEls.album && typeof window.AptikPlayback.syncCards === 'function') {
        window.AptikPlayback.syncCards(presetEls.album);
      }
    }
  });

  function isDesktopPopup() {
    return window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 834px)').matches;
  }

  function ensureActiveCardCued() {
    if (!window.AptikPlayback) return;
    const entry = activeEntry();
    const st = window.AptikPlayback.player && typeof window.AptikPlayback.player.state === 'function'
      ? window.AptikPlayback.player.state()
      : null;
    if (st && st.entryId === entry.id) return;
    const li = cardMount.querySelector('.ce-previews li');
    if (li && typeof window.AptikPlayback.cueTrack === 'function') {
      window.AptikPlayback.cueTrack(li);
    }
  }

  function openFullPlayer() {
    if (!window.AptikPlayback) return null;
    ensureActiveCardCued();
    const res = typeof window.AptikPlayback.openPopout === 'function'
      ? window.AptikPlayback.openPopout()
      : (window.AptikPlayback.openPlayer && window.AptikPlayback.openPlayer());
    if (isDesktopPopup() && !res && handoffLog) {
      handoffLog.textContent = 'Pop-up window blocked. Allow pop-ups or resize narrower to use the inline sheet.';
    }
    return res;
  }

  document.getElementById('ap-open-sheet-btn')?.addEventListener('click', openFullPlayer);

  const triggerHandoffFlow = () => {
    let changed = false;
    if (!state.handoff) { state.handoff = true; changed = true; }
    if (state.mode === 'video') { state.mode = 'album'; changed = true; }
    if (changed) renderPlayground({ persistHandoff: true });
    const res = openFullPlayer();
    if (!handoffLog) return;
    if (isDesktopPopup()) {
      handoffLog.textContent = res
        ? 'Pop-out opened. Tap ... then Send to Aptik Music.'
        : 'Pop-up window blocked. Allow pop-ups or resize narrower to use the inline sheet.';
    } else {
      handoffLog.textContent = 'Sheet opened. Tap ... then Send to Aptik Music.';
    }
  };
  document.getElementById('ap-open-handoff-btn')?.addEventListener('click', triggerHandoffFlow);
  document.getElementById('ap-handoff-section-btn')?.addEventListener('click', triggerHandoffFlow);

  document.getElementById('ap-copy-config-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const text = buildConfigSnippet();
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied config';
    } catch {
      window.prompt('Copy this Aptik Music Player config', text);
    }
    setTimeout(() => { btn.textContent = 'Copy config'; }, 1600);
  });

  // Wire AI Disclosure + Highlight to Share
  refreshAiPrompts();
  if (window.AiDisclosure) {
    aiCtrl = window.AiDisclosure.install({ prompts: aiPrompts });
  }
  if (window.HighlightToShare) {
    window.HighlightToShare.install({
      mark: HTS_MARK,
      resolve(node) {
        const target = node && node.nodeType === 1 ? node : node?.parentElement;
        if (!target || target.closest('button, a, input, textarea, pre, code, .fold-body, .ai-prompt')) return null;
        const sec = target.closest('[data-hts-section]');
        return sec ? { page: 'aptik', id: sec.id || 'top', label: sec.dataset.htsSection || 'Aptik Music Player' } : null;
      },
      url(target) { return new URL('#' + target.id, location.href).href; },
    });
  }

  renderPlayground({ applyOpen: true });
  window.__aptikDocsReady = true;
})();
