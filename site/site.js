/* WIP Computer Dev Kit Showcase (kit.wip.computer) | MIT License */
(async () => {
  const res = await fetch('catalog.json');
  if (!res.ok) throw new Error('Failed to load catalog.json');
  const catalog = await res.json();
  const byId = new Map(catalog.features.map(f => [f.id, f]));

  const GOAL_CATEGORIES = [
    { id: 'reading-sharing', label: 'Reading & sharing', features: ['highlight-to-share', 'type-size'] },
    { id: 'photos-galleries', label: 'Photos & galleries', features: ['photo-viewer', 'gallery-badge'] },
    { id: 'music', label: 'Music', features: ['aptik-music-player', 'phone-handoff', 'player-handoff', 'playlist-insights'] },
    { id: 'navigation', label: 'Navigation', features: ['page-gestures', 'lesa-web-orb'] },
    { id: 'connections', label: 'Connections', features: ['network-graph', 'ask', 'barbary'] },
    { id: 'ai-developer-tools', label: 'AI & developer tools', features: ['web-mcp', 'connect-mcp', 'ai-disclosure', 'generated-files', 'page-dictate'] },
  ];

  const FEATURE_TO_GOAL = new Map();
  for (const cat of GOAL_CATEGORIES) {
    for (const fid of cat.features) FEATURE_TO_GOAL.set(fid, cat.id);
  }

  const READINESS_CLASS = {
    'ready-to-use': 'pill-ready',
    'requires-integration': 'pill-integration',
    'requires-server': 'pill-server',
    'design-spec': 'pill-spec',
  };

  const COMPAT_LABELS = {
    staticHtml: 'Static HTML',
    spaReact: 'React/SPA',
    ssgAstroNext: 'Astro/Next',
    wordpress: 'WordPress',
  };

  const COVER_ONE = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 750" width="600" height="750">' +
    '<path fill="#eab485" d="M0 0H600V750H0Z"/><circle cx="200" cy="285" r="92" fill="#fff6dd"/>' +
    '<path fill="#155057" d="M0 365L600 405V750H0Z"/></svg>'
  );
  const COVER_TWO = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 750" width="600" height="750">' +
    '<path fill="#c0d6d4" d="M0 0H600V750H0Z"/><circle cx="400" cy="285" r="92" fill="#fff6dd"/>' +
    '<path fill="#63769a" d="M0 365L600 405V750H0Z"/></svg>'
  );

  function rawUrl(relPath) {
    return `${catalog.kit.rawBaseUrl}/${relPath}`;
  }

  function blobUrl(relPath) {
    return `${catalog.kit.repoUrl}/blob/main/${relPath}`;
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else node.setAttribute(k, String(v));
    }
    for (const child of [].concat(children)) {
      if (child === null || child === undefined) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function svgIcon(kind) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'ico');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const paths = kind === 'arrow-up-right'
      ? [['line', { x1: 7, y1: 17, x2: 17, y2: 7 }], ['polyline', { points: '7 7 17 7 17 17' }]]
      : kind === 'sparkles'
        ? [['path', { d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z' }]]
        : [['path', { d: 'M5 12h14' }], ['path', { d: 'm12 5 7 7-7 7' }]];
    for (const [t, a] of paths) {
      const p = document.createElementNS(NS, t);
      for (const [k, v] of Object.entries(a)) p.setAttribute(k, String(v));
      svg.appendChild(p);
    }
    return svg;
  }

  const HTS_MARK = {
    src: "data:image/svg+xml;utf8,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%20fill='none'%20stroke='%23000'%20stroke-width='2.4'%20stroke-linecap='round'%20stroke-linejoin='round'%3E%3Cpath%20d='M10%2013a5%205%200%200%200%207.54.54l3-3a5%205%200%200%200-7.07-7.07l-1.72%201.71'/%3E%3Cpath%20d='M14%2011a5%205%200%200%200-7.54-.54l-3%203a5%205%200%200%200%207.07%207.07l1.71-1.71'/%3E%3C/svg%3E",
    bg: '#0033FF',
  };

  function buildFeaturePrompt(feature) {
    const files = feature.sourceFiles.join(', ');
    const criteria = feature.acceptanceCriteria.map((c, i) => `${i + 1}. ${c}`).join('\n');
    const exampleLine = feature.liveExample
      ? `Live implementation: ${feature.liveExample}`
      : (feature.id === 'page-dictate'
        ? 'Local-only owner tool (never deploy publicly).'
        : (feature.id === 'phone-handoff'
          ? 'Requires a companion iPhone app and relay (mock demo at https://kit.wip.computer/aptik/#phone-handoff).'
          : 'Self-hosted server kit (see guide for local demo and sidecar setup).'));
    return [
      `Add ${feature.name} to my website using WIP Computer Dev Kit (MIT).`,
      `Read the feature guide first: ${rawUrl(feature.agentGuide)}`,
      `Master catalog: ${rawUrl('catalog.json')} (guide: ${rawUrl(catalog.kit.agentGuide)})`,
      `Source files to copy with ${feature.licenseFile}: ${files}`,
      exampleLine,
      'Preserve my existing visual design, ask before editing or deploying, and verify:',
      criteria,
    ].join('\n');
  }

  function buildRecipePrompt(recipe) {
    const names = recipe.features.map(id => byId.get(id)?.name || id).join(' + ');
    const guides = recipe.features.map(id => {
      const f = byId.get(id);
      return f ? `- ${f.name}: ${rawUrl(f.agentGuide)}` : null;
    }).filter(Boolean).join('\n');
    return [
      `Implement the "${recipe.title}" recipe from WIP Computer Dev Kit (MIT): ${names}.`,
      `Read the recipe guide: ${rawUrl(catalog.kit.recipesFile)}#${recipe.guideAnchor}`,
      `Machine-readable catalog: ${rawUrl('catalog.json')}`,
      'Component guides:',
      guides,
      `Goal: ${recipe.goal}`,
      `Verification: ${recipe.verification}`,
      'Keep my site design and content, copy MIT license notices, and show me a working preview before any deployment.',
    ].join('\n');
  }

  const aiPrompts = new Map();
  aiPrompts.set('whole-kit', {
    text: [
      `Help me pick and add open-source features from WIP Computer Dev Kit (MIT) at ${catalog.kit.repoUrl}.`,
      `Read ${rawUrl('catalog.json')} and ${rawUrl(catalog.kit.agentGuide)} first (and ${rawUrl(catalog.kit.recipesFile)} if I want to combine features).`,
      'Ask which feature I want and where my site lives, match my design, preserve the MIT license notice, run the relevant verification check, and show me a working preview.',
    ].join('\n'),
    guideHref: 'SKILL.md',
    guideLabel: 'Read SKILL.md',
    copyLabel: 'Copy AI prompt',
  });

  // Exact WIP Computer brand sprite (24 frames in 8x3 grid) + synchronous header CTA reveal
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

  const siteHeader = document.getElementById('site-header');
  const headerCta = siteHeader?.querySelector('.site-header__cta');
  const heroCta = document.querySelector('.hero__ctas .btn-primary');
  if (siteHeader) {
    const syncHeader = () => {
      siteHeader.classList.toggle('is-scrolled', window.scrollY > 8);
      if (headerCta && heroCta) {
        const showCta = heroCta.getBoundingClientRect().bottom <= 70;
        siteHeader.classList.toggle('has-cta', showCta);
        headerCta.inert = !showCta;
      }
    };
    window.addEventListener('scroll', syncHeader, { passive: true });
    window.addEventListener('resize', syncHeader);
    syncHeader();
  }

  // Interactive demo builders (making this page itself the living demonstration)
  let networkGraphMounted = false;
  let networkGraphRoot = null;

  function ensureNetworkGraph() {
    if (networkGraphMounted || !networkGraphRoot || !window.NetworkGraph) return;
    networkGraphMounted = true;
    const records = [
      { id: 'parker', label: 'Parker Todd Brooks', kind: 'person', links: [{ to: 'wip', label: 'founded' }, { to: 'les-blanks', label: 'bass' }, { to: 'apple-music', label: 'DJ Mixes' }, { to: 'topspin', label: 'direct-to-fan' }] },
      { id: 'wip', label: 'WIP Computer', kind: 'company', links: [{ to: 'kaleidoscope', label: 'builds' }, { to: 'memory-crystal', label: 'builds' }, { to: 'wip-music', label: 'proposed' }] },
      { id: 'apple-music', label: 'Apple Music', kind: 'company', links: [{ to: 'wip-music', label: 'inspired settlement layer' }] },
      { id: 'topspin', label: 'Topspin Media', kind: 'company', links: [{ to: 'wip-music', label: 'rights & fan tools' }] },
      { id: 'les-blanks', label: 'Les Blanks', kind: 'work', year: 2005 },
      { id: 'wip-music', label: 'Work in Progress Music', kind: 'work', year: 2026 },
      { id: 'kaleidoscope', label: 'Kaleidoscope', kind: 'work', year: 2026 },
      { id: 'memory-crystal', label: 'Memory Crystal', kind: 'work', year: 2026, links: [{ to: 'kaleidoscope', label: 'memory layer' }] },
    ];
    window.NetworkGraph.install({ container: networkGraphRoot, records });
  }

  function renderDemoArea(feature) {
    const box = el('div', { class: 'demo-box' });

    if (feature.id === 'highlight-to-share') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Try it · Select any words below (or anywhere on this page)' }));
      box.appendChild(el('blockquote', {
        id: 'demo-hts-passage',
        class: 'passage',
        'data-hts-passage': '1',
        'data-hts-label': 'Highlight to Share',
        text: 'At low tide, the sand holds a line of tiny footprints all the way to the pier.',
      }));
      box.appendChild(el('p', { class: 'demo-note', text: 'Selecting any passage pops up the frosted link pill with the cobalt icon. Opening the copied URL lands right back on those words.' }));
      return box;
    }

    if (feature.id === 'type-size') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Try it · Scale typography proportionally with --ts' }));
      const sample = el('p', {
        class: 'ts-sample',
        id: 'type-size-sample',
        text: 'One CSS variable (--ts) scales every font size across your site proportionally: 1.0x on desktop, 1.06x on phones and tablets.',
      });
      const ctrls = el('div', { class: 'ts-controls', role: 'group', 'aria-label': 'Preview type scale' });
      for (const [val, label] of [['0.92', '0.92x Compact'], ['1', '1.0x Desktop'], ['1.06', '1.06x Phone'], ['1.22', '1.22x Large']]) {
        const b = el('button', { type: 'button', class: 'btn btn-secondary btn-sm', 'data-demo-ts': val, 'aria-pressed': val === '1' ? 'true' : 'false', text: label });
        b.addEventListener('click', () => {
          sample.style.setProperty('--demo-ts', val);
          for (const sib of ctrls.querySelectorAll('button')) sib.setAttribute('aria-pressed', String(sib === b));
        });
        ctrls.appendChild(b);
      }
      box.appendChild(ctrls);
      box.appendChild(sample);
      return box;
    }

    if (feature.id === 'photo-viewer' || feature.id === 'gallery-badge') {
      const galleryId = feature.id === 'photo-viewer' ? 'showcase-viewer' : 'showcase-badge';
      box.appendChild(el('span', {
        class: 'demo-box-label',
        text: feature.id === 'photo-viewer'
          ? 'Try it · Click any plate to open the full-screen viewer (music keeps playing)'
          : 'Try it · Morphing corner badge signals a full gallery',
      }));
      const covers = el('div', { class: 'demo-covers' });
      const items = [
        { title: 'First Light Cover', src: 'media/covers/cover-1.jpg', alt: 'First Light studio cover photograph' },
        { title: 'Salt Almanac', src: COVER_ONE, alt: 'Salt Almanac cover plate' },
        { title: 'Mist Atlas', src: COVER_TWO, alt: 'Mist Atlas cover plate' },
      ];
      for (const item of items) {
        const a = el('a', {
          href: item.src,
          class: 'pic-link',
          'data-gallery': galleryId,
          'data-gallery-badge': feature.id === 'gallery-badge' ? '1' : undefined,
          'data-caption': `${item.title} · Press arrows or swipe to step through`,
          'data-alt': item.alt,
        }, [el('img', { src: item.src, alt: item.alt })]);
        covers.appendChild(a);
      }
      box.appendChild(covers);
      box.appendChild(el('p', { class: 'demo-note', text: 'Press arrow keys or swipe inside the viewer; toggle light/dark mode or ∞ cross-gallery browsing; Escape closes it.' }));
      return box;
    }

    if (feature.id === 'aptik-music-player') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Try it live on this page · Audio keeps playing as you browse photos & tabs' }));
      const wrap = el('div', { class: 'aptik-stage', id: 'showcase-aptik-albums' });
      box.appendChild(wrap);
      box.appendChild(el('p', { class: 'demo-note', text: 'Click any track above. The mini bar docks at the bottom and stays active when you switch to Photos & galleries or Connections.' }));
      box.appendChild(el('div', { class: 'stage-actions' }, [
        el('a', { class: 'btn btn-secondary btn-sm', href: 'aptik/' }, ['Open full docs & constraint playground', svgIcon('arrow-right')]),
      ]));
      return box;
    }

    if (feature.id === 'phone-handoff') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'WebCrypto ECDSA P-256 pairing · QR + mutual 6-digit code · Face ID handoff' }));
      box.appendChild(el('p', { class: 'demo-note', text: 'Wired into the Aptik Music Player ... menu on phones and pop-out via opts.handoff or AptikPlayback.setHandoff(cfg). Try the live offline mock flow inside the Aptik docs page.' }));
      box.appendChild(el('div', { class: 'stage-actions' }, [
        el('a', { class: 'btn btn-secondary btn-sm', href: 'aptik/#phone-handoff' }, ['Try mock Phone Handoff in Aptik docs', svgIcon('arrow-right')]),
      ]));
      return box;
    }

    if (feature.id === 'lesa-web-orb') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Try it · Toggle the floating 3D crystal orb' }));
      const row = el('div', { class: 'orb-controls' });
      const slot = el('div', { class: 'lesa-demo-slot' });
      row.appendChild(slot);
      row.appendChild(el('span', { class: 'demo-note', text: 'Turn the orb on, then highlight text below and tap the floating crystal (or tap twice for guide bubbles).' }));
      box.appendChild(row);
      box.appendChild(el('blockquote', {
        id: 'demo-lesa-passage',
        class: 'passage',
        'data-hts-passage': '1',
        'data-hts-label': 'Lēsa Web Orb Demo',
        text: 'In the fog, even the shortest crossing takes a whole morning.',
      }));
      return box;
    }

    if (feature.id === 'network-graph') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Try it live · Click any node or search by name (Parker, WIP, Kaleidoscope, Apple Music)' }));
      networkGraphRoot = el('div', { class: 'graph-stage', id: 'showcase-network-graph' });
      box.appendChild(networkGraphRoot);
      return box;
    }

    if (feature.id === 'connect-mcp') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Try it live · Parker’s real public Web MCP and Ask endpoints side by side' }));
      box.appendChild(el('div', { id: 'showcase-connect-root' }));
      return box;
    }

    if (feature.id === 'ask') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Live on parkertoddbrooks.com/ask · No accounts, shareable reply links' }));
      box.appendChild(el('p', { class: 'demo-note', text: 'Visitors and AI agents send a question, correction, or memory and get back a private shareable link. Your owner inbox stays on a separate private port.' }));
      box.appendChild(el('div', { class: 'stage-actions' }, [
        el('a', { class: 'btn btn-secondary btn-sm', href: 'https://parkertoddbrooks.com/ask', target: '_blank', rel: 'noopener' }, ['Try Ask live on parkertoddbrooks.com', svgIcon('arrow-up-right')]),
      ]));
      return box;
    }

    if (feature.id === 'ai-disclosure') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Running on every "Copy AI prompt" button on this site' }));
      box.appendChild(el('p', { class: 'demo-note', text: 'Zero prompt instructions exist in the initial HTML. Clicking any "Copy AI prompt" button mounts that single prompt on demand, and closing or switching tabs unmounts it cleanly.' }));
      return box;
    }

    if (feature.showcaseDemo?.mode === 'iframe' && feature.showcaseDemo.path) {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Try it · Scroll past the bottom or top edge to turn pages' }));
      box.appendChild(el('iframe', {
        class: 'demo-iframe',
        src: feature.showcaseDemo.path,
        title: `${feature.name} interactive demo`,
        loading: 'lazy',
      }));
      box.appendChild(el('a', {
        class: 'btn btn-ghost btn-sm',
        href: feature.showcaseDemo.path,
        target: '_blank',
        rel: 'noopener',
      }, ['Open demo in full page', svgIcon('arrow-up-right')]));
      return box;
    }

    // Concise walkthrough for build-time / server / specification components
    box.appendChild(el('span', { class: 'demo-box-label', text: feature.runtimeRequirement }));
    box.appendChild(el('p', { class: 'demo-note', text: feature.compatibility.notes || feature.hostRequirements }));
    box.appendChild(el('pre', { class: 'demo-cmd' }, [el('code', { text: feature.verification.command })]));
    return box;
  }

  function renderTechnicalDetails(feature) {
    const details = el('details', { class: 'tech-details' });
    details.appendChild(el('summary', {}, [
      'Technical details',
      el('span', { class: `pill ${READINESS_CLASS[feature.readiness] || ''}`, text: catalog.readinessLevels[feature.readiness] }),
    ]));

    const body = el('div', { class: 'tech-details-body' });
    body.appendChild(el('div', { class: 'tech-meta' }, [
      el('span', { text: `v${feature.version}` }),
      el('span', { text: `Dependencies: ${feature.dependencies}` }),
      el('span', { text: 'MIT' }),
    ]));

    const compatRow = el('div', { class: 'card-compat', 'aria-label': 'Compatibility' });
    for (const [k, label] of Object.entries(COMPAT_LABELS)) {
      compatRow.appendChild(el('span', { class: 'compat-chip', text: `${label}: ${feature.compatibility[k]}` }));
    }
    body.appendChild(compatRow);

    body.appendChild(el('p', { class: 'demo-note', text: `Requires: ${feature.hostRequirements}` }));
    body.appendChild(el('pre', { class: 'demo-cmd' }, [el('code', { text: feature.verification.command })]));

    const links = el('div', { class: 'tech-links' });
    links.appendChild(el('a', { class: 'link', href: blobUrl(feature.sourceFiles[0]), target: '_blank', rel: 'noopener' }, ['View source', svgIcon('arrow-up-right')]));
    links.appendChild(el('a', { class: 'link', href: blobUrl(feature.agentGuide), target: '_blank', rel: 'noopener' }, [`Read ${feature.agentGuide}`, svgIcon('arrow-up-right')]));
    body.appendChild(links);

    details.appendChild(body);
    return details;
  }

  const scrollBehavior = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  function bindTablistKeys(tablistEl, getTabs, onActivate) {
    tablistEl.addEventListener('keydown', (e) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
      const tabs = getTabs().filter(t => !t.hidden);
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0 || !tabs.length) return;
      e.preventDefault();
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      tabs[next].focus();
      onActivate(tabs[next]);
    });
  }

  // Render Section 03: Goal tabs, persistent feature pills (never recreated on click), and one panel per feature
  const goalTabsEl = document.getElementById('goal-tabs');
  const featurePillsEl = document.getElementById('feature-pills');
  const stageWrap = document.getElementById('feature-stage-wrap');
  const stageById = new Map();
  const pillById = new Map();

  for (const feature of catalog.features) {
    const promptKey = `feature-${feature.id}`;
    aiPrompts.set(promptKey, {
      text: buildFeaturePrompt(feature),
      guideHref: blobUrl(feature.agentGuide),
      guideLabel: `Read ${feature.agentGuide}`,
      copyLabel: 'Copy AI prompt',
    });

    const goalId = FEATURE_TO_GOAL.get(feature.id) || 'ai-developer-tools';
    const stageId = feature.showcaseDemo?.anchor || `feature-${feature.id}`;
    const pillId = `pill-${feature.id}`;

    const pill = el('button', {
      type: 'button',
      role: 'tab',
      class: 'feature-pill',
      id: pillId,
      'data-feature-pill': feature.id,
      'data-goal-id': goalId,
      'aria-selected': 'false',
      'aria-controls': stageId,
      tabindex: '-1',
      hidden: 'true',
      text: feature.name.replace(/^∞ Infinite UI:\s*/, ''),
    });
    pill.addEventListener('click', () => selectFeature(feature.id));
    featurePillsEl.appendChild(pill);
    pillById.set(feature.id, pill);

    const stage = el('article', {
      class: 'feature-stage',
      id: stageId,
      'data-feature-id': feature.id,
      'data-goal-id': goalId,
      'data-hts-section': feature.name,
      role: 'tabpanel',
      'aria-labelledby': pillId,
      hidden: 'true',
    });

    stage.appendChild(el('div', { class: 'stage-head' }, [
      el('h3', { class: 'stage-title', text: feature.name }),
      el('p', { class: 'stage-intent', text: feature.intent }),
    ]));

    stage.appendChild(renderDemoArea(feature));

    const actions = el('div', { class: 'stage-actions' });
    actions.appendChild(el('div', { class: 'ai-use', 'data-ai-fold': promptKey }, [
      el('button', { type: 'button', class: 'btn btn-primary btn-sm fold-toggle', 'aria-expanded': 'false' }, [
        'Copy AI prompt',
        svgIcon('sparkles'),
      ]),
    ]));
    if (feature.liveExample) {
      actions.appendChild(el('a', {
        class: 'link',
        href: feature.liveExample,
        target: '_blank',
        rel: 'noopener',
      }, ['See it live on parkertoddbrooks.com', svgIcon('arrow-up-right')]));
    } else {
      actions.appendChild(el('span', {
        class: 'pill pill-spec',
        text: feature.id === 'page-dictate'
          ? 'Local owner tool only'
          : (feature.id === 'phone-handoff' ? 'Companion iPhone app + relay' : 'Self-hosted server kit'),
      }));
    }
    stage.appendChild(actions);
    stage.appendChild(renderTechnicalDetails(feature));

    stageWrap.appendChild(stage);
    stageById.set(feature.id, stage);
  }

  let aiCtrl = null;
  let activeGoalId = GOAL_CATEGORIES[0].id;
  let activeFeatureId = GOAL_CATEGORIES[0].features[0];

  function selectFeature(fid, { scroll = false } = {}) {
    const goalId = FEATURE_TO_GOAL.get(fid);
    if (!goalId || !stageById.has(fid)) return;
    if (aiCtrl) aiCtrl.unmountAll();
    activeGoalId = goalId;
    activeFeatureId = fid;

    const activeStageId = stageById.get(fid).id;
    for (const btn of goalTabsEl.querySelectorAll('.goal-tab')) {
      const isActive = btn.dataset.goalTab === goalId;
      btn.setAttribute('aria-selected', String(isActive));
      btn.setAttribute('tabindex', isActive ? '0' : '-1');
      if (isActive) btn.setAttribute('aria-controls', activeStageId);
    }
    for (const [id, pill] of pillById.entries()) {
      const inGoal = pill.dataset.goalId === goalId;
      const isSelected = id === fid;
      pill.hidden = !inGoal;
      pill.setAttribute('aria-selected', String(isSelected));
      pill.setAttribute('tabindex', isSelected ? '0' : '-1');
    }
    for (const [id, node] of stageById.entries()) {
      node.hidden = id !== fid;
    }
    if (fid === 'network-graph') ensureNetworkGraph();
    if (scroll) {
      const target = stageById.get(fid);
      if (target) {
        requestAnimationFrame(() => target.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }));
      }
    }
  }

  for (const cat of GOAL_CATEGORIES) {
    const firstStageId = stageById.get(cat.features[0])?.id || 'feature-stage-wrap';
    const tab = el('button', {
      type: 'button',
      role: 'tab',
      class: 'goal-tab',
      id: `goal-tab-${cat.id}`,
      'data-goal-tab': cat.id,
      'aria-selected': String(cat.id === activeGoalId),
      'aria-controls': firstStageId,
      tabindex: cat.id === activeGoalId ? '0' : '-1',
      text: cat.label,
    });
    tab.addEventListener('click', () => selectFeature(cat.features[0]));
    goalTabsEl.appendChild(tab);
  }
  bindTablistKeys(goalTabsEl, () => [...goalTabsEl.querySelectorAll('.goal-tab')], (t) => selectFeature(GOAL_CATEGORIES.find(c => c.id === t.dataset.goalTab).features[0]));
  bindTablistKeys(featurePillsEl, () => [...featurePillsEl.querySelectorAll('.feature-pill')], (p) => selectFeature(p.dataset.featurePill));
  selectFeature(activeFeatureId);

  // Deep-link & shared-highlight support for #feature-<id> and nested elements inside any feature panel
  function syncFromHash({ instant = false } = {}) {
    const raw = location.hash.replace(/^#/, '');
    if (!raw) return;
    let decoded = raw;
    try { decoded = decodeURIComponent(raw); } catch (_) {}
    let targetEl = document.getElementById(decoded);
    let fid = null;
    if (decoded.startsWith('feature-') && stageById.has(decoded.slice('feature-'.length))) {
      fid = decoded.slice('feature-'.length);
    } else if (targetEl) {
      fid = targetEl.closest('.feature-stage')?.dataset.featureId || null;
    }
    if (fid) {
      selectFeature(fid);
      const scrollTarget = targetEl || stageById.get(fid);
      if (scrollTarget) {
        requestAnimationFrame(() => scrollTarget.scrollIntoView({ behavior: instant ? 'auto' : scrollBehavior(), block: 'start' }));
      }
    }
  }
  window.addEventListener('hashchange', () => syncFromHash());
  syncFromHash({ instant: true });

  // Render Section 04: Combine features (Recipes)
  const recipeGrid = document.getElementById('recipe-grid');
  for (const recipe of catalog.recipes) {
    const promptKey = `recipe-${recipe.id}`;
    aiPrompts.set(promptKey, {
      text: buildRecipePrompt(recipe),
      guideHref: `RECIPES.md#${recipe.guideAnchor}`,
      guideLabel: 'Read recipe in RECIPES.md',
      copyLabel: 'Copy AI prompt',
    });

    const card = el('article', {
      class: 'recipe-card',
      id: `recipe-${recipe.id}`,
      'data-hts-section': recipe.title,
    }, [
      el('h3', { text: recipe.title }),
      el('p', { class: 'recipe-goal', text: recipe.goal }),
      el('div', { class: 'recipe-chips' }, recipe.features.map(fid => {
        const f = byId.get(fid);
        const a = el('a', { class: 'recipe-chip', href: `#${f?.showcaseDemo?.anchor || 'feature-' + fid}`, text: f ? f.name.replace(/^∞ Infinite UI:\s*/, '') : fid });
        a.addEventListener('click', (e) => {
          e.preventDefault();
          selectFeature(fid, { scroll: true });
        });
        return a;
      })),
      el('div', { class: 'ai-use', 'data-ai-fold': promptKey }, [
        el('button', { type: 'button', class: 'btn btn-primary btn-sm fold-toggle', 'aria-expanded': 'false' }, [
          'Copy AI prompt for this recipe',
          svgIcon('sparkles'),
        ]),
      ]),
    ]);
    recipeGrid.appendChild(card);
  }

  // Render Section 05: Filterable Technical Catalog for Developers
  const devList = document.getElementById('dev-catalog-list');
  const devRows = [];
  for (const feature of catalog.features) {
    const tryLink = el('a', { href: `#${feature.showcaseDemo?.anchor || 'feature-' + feature.id}`, text: feature.name });
    tryLink.addEventListener('click', (e) => {
      e.preventDefault();
      selectFeature(feature.id, { scroll: true });
    });

    const row = el('div', { class: 'dev-row', 'data-readiness': feature.readiness, 'data-dev-feature': feature.id }, [
      el('div', { class: 'dev-row__name' }, [
        tryLink,
        el('span', { class: 'dev-row__sub', text: `v${feature.version} · Deps: ${feature.dependencies}` }),
      ]),
      el('span', { class: `pill ${READINESS_CLASS[feature.readiness] || ''}`, text: catalog.readinessLevels[feature.readiness] }),
      el('div', { class: 'dev-row__verify' }, [
        el('code', { text: feature.verification.command }),
      ]),
      el('div', { class: 'dev-row__links' }, [
        el('a', { class: 'link', href: blobUrl(feature.sourceFiles[0]), target: '_blank', rel: 'noopener' }, ['Source', svgIcon('arrow-up-right')]),
        el('a', { class: 'link', href: blobUrl(feature.agentGuide), target: '_blank', rel: 'noopener' }, ['Guide', svgIcon('arrow-up-right')]),
      ]),
    ]);
    devList.appendChild(row);
    devRows.push(row);
  }

  const filterBar = document.getElementById('readiness-filters');
  const filterDefs = [
    ['all', `All (${catalog.features.length})`],
    ['ready-to-use', 'Ready to use'],
    ['requires-integration', 'Requires integration'],
    ['requires-server', 'Requires a server'],
    ['design-spec', 'Design specification'],
  ];
  for (const [key, label] of filterDefs) {
    const btn = el('button', { type: 'button', class: 'filter-btn', 'data-filter': key, 'aria-pressed': key === 'all' ? 'true' : 'false', text: label });
    btn.addEventListener('click', () => {
      if (aiCtrl) aiCtrl.unmountAll();
      for (const b of filterBar.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
      for (const row of devRows) {
        row.hidden = key !== 'all' && row.dataset.readiness !== key;
      }
    });
    filterBar.appendChild(btn);
  }

  // Install Dev Kit components directly on the showcase itself
  aiCtrl = window.AiDisclosure ? window.AiDisclosure.install({
    disclosures: {
      'agent-index': [[
        'Point your coding agent at ',
        { label: 'catalog.json', href: 'catalog.json' },
        ' and ',
        { label: 'SKILL.md', href: 'SKILL.md' },
        ` to inspect all ${catalog.features.length} features, compatibility statuses, and ${catalog.recipes.length} recipes in one read.`,
      ]],
    },
    prompts: aiPrompts,
  }) : null;

  // Whole-page Highlight to Share + coordinated Lēsa Web Orb
  const resolveSelection = (node) => {
    const target = node && node.nodeType === 1 ? node : node?.parentElement;
    if (!target) return null;
    if (target.closest('button, a, input, textarea, .fold-body, .ai-prompt, summary, pre, code')) return null;
    const passage = target.closest('[data-hts-passage]');
    if (passage) {
      return { page: 'showcase', id: passage.id || 'hero-passage', label: passage.dataset.htsLabel || 'Highlight to Share' };
    }
    const sec = target.closest('[data-hts-section]');
    if (sec) {
      return { page: 'showcase', id: sec.id || 'top', label: sec.dataset.htsSection || 'WIP Dev Kit' };
    }
    return null;
  };

  if (window.HighlightToShare) {
    window.HighlightToShare.install({
      mark: HTS_MARK,
      resolve: resolveSelection,
      url(target) { return new URL('#' + target.id, location.href).href; },
    });
  }

  if (window.LesaWebKit) {
    const lesaSlot = document.querySelector('.lesa-demo-slot');
    window.LesaWebKit.install({
      storageKey: 'kit-showcase-lesa',
      defaultOn: false,
      toggleLabel: 'Lēsa Web Orb',
      toggleMount: lesaSlot ? [lesaSlot] : [],
      voiceName: 'Lēsa',
      resolve: resolveSelection,
      getGuideLines: () => [
        ['Lēsa', 'Start a track in Music, then open a photo in Photos & galleries to hear it keep playing.', '#feature-aptik-music-player', 'Try Music'],
        ['Lēsa', 'Compare the Photographer, Musician, and Newspaper websites right above.', '#three-websites', 'See three websites'],
      ],
      onNoteSubmit: async () => ({
        ok: true,
        message: 'Demo note captured locally (on your own site, connect onNoteSubmit to Ask /ask/api/submissions for shareable reply links).',
      }),
    });
  }

  // Live Aptik Music Player right on the showcase (persists across tabs & photo viewer!)
  const aptikAlbums = document.getElementById('showcase-aptik-albums');
  if (aptikAlbums && window.AptikLists && window.AptikPlayer) {
    const aptikData = {
      owner: 'WIP Dev Kit Audio Demo',
      albums: [{
        id: 'first-light',
        title: 'First Light',
        artist: 'Harbor Ensemble',
        year: 2026,
        cover: 'media/covers/cover-1.jpg',
        released: '2026-03-06',
        copyright: 'WIP Computer Dev Kit (MIT)',
        tracks: [
          { title: 'Morning', src: 'media/audio/tone-1.m4a', duration: 14 },
          { title: 'Low Sun', src: 'media/audio/tone-2.m4a', duration: 14 },
          { title: 'Window Light', artist: 'Mara Quill', src: 'media/audio/tone-3.m4a', duration: 14 },
          { title: 'Blue Hour', src: 'media/audio/tone-4.m4a', duration: 14 },
        ],
      }],
    };
    window.AptikLists.render(aptikAlbums, aptikData.albums);
    window.AptikPlayer.mount({
      data: aptikData,
      owner: aptikData.owner,
      previews: window.AptikLists.previews(aptikData),
      wordmark: 'WIP Dev Kit',
      storagePrefix: 'kit-showcase-aptik-',
    });
  }

  if (window.GalleryBadge) window.GalleryBadge.install();
  if (window.PhotoViewer) window.PhotoViewer.install({ storageKey: 'kit-showcase-pv' });

  const connectRoot = document.getElementById('showcase-connect-root');
  if (window.ConnectMcp && connectRoot) {
    window.ConnectMcp.install(connectRoot, {
      capabilities: [
        {
          id: 'explore',
          title: 'Explore parkertoddbrooks.com',
          summary: 'Live read-only Web MCP server searching Parker’s archive, writing, discography, and connection graph.',
          note: 'Live endpoint · Read-only · No sign-in required',
          endpoint: 'https://parkertoddbrooks.com/mcp',
          mcpName: 'parkertoddbrooks',
          tools: ['search', 'get_entry', 'list_entries', 'related', 'connection'],
        },
        {
          id: 'ask',
          title: 'Ask Parker',
          summary: 'Live separate Ask MCP server for questions, corrections, and shareable reply links.',
          note: 'Live endpoint · Separate server from Web MCP · Requires confirmation',
          endpoint: 'https://parkertoddbrooks.com/ask/mcp',
          mcpName: 'ask-parker',
          tools: ['about', 'ask', 'check_answer'],
          toolsNote: 'Web MCP and Ask stay separate servers by design; Connect MCP displays both side by side.',
        },
      ],
    });
  }

  // Three radically different websites switcher (unloads inactive theme iframe cleanly)
  const THEMES = {
    photographer: { src: 'themes/photographer.html', title: 'Nora Vance · Monochrome Field Studies' },
    musician: { src: 'themes/musician.html', title: 'Kestrel & The Wires · Night Harbor LP' },
    newspaper: { src: 'themes/newspaper.html', title: 'The Harbor Dispatch · Morning Broadsheet' },
  };
  const themeFrame = document.getElementById('theme-frame');
  const stageCaption = document.getElementById('stage-caption');
  const stageOpen = document.getElementById('stage-open');
  const themeTabsEl = document.querySelector('.theme-tabs');
  const activateThemeTab = (tab) => {
    const key = tab.dataset.theme;
    const spec = THEMES[key];
    if (!spec) return;
    for (const t of document.querySelectorAll('.theme-tab')) {
      const active = t === tab;
      t.setAttribute('aria-selected', String(active));
      t.setAttribute('tabindex', active ? '0' : '-1');
    }
    document.getElementById('theme-stage').setAttribute('aria-labelledby', tab.id);
    stageCaption.textContent = spec.title;
    stageOpen.href = spec.src;
    themeFrame.src = 'about:blank';
    requestAnimationFrame(() => { themeFrame.src = spec.src; });
  };
  for (const tab of document.querySelectorAll('.theme-tab')) {
    tab.setAttribute('tabindex', tab.getAttribute('aria-selected') === 'true' ? '0' : '-1');
    tab.addEventListener('click', () => activateThemeTab(tab));
  }
  if (themeTabsEl) {
    bindTablistKeys(themeTabsEl, () => [...themeTabsEl.querySelectorAll('.theme-tab')], activateThemeTab);
  }

  window.__kitShowcaseReady = true;
})();
