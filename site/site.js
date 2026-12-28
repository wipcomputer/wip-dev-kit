/* WIP Computer Dev Kit Showcase (kit.wip.computer) | MIT License */
(async () => {
  const res = await fetch('catalog.json');
  if (!res.ok) throw new Error('Failed to load catalog.json');
  const catalog = await res.json();
  const byId = new Map(catalog.features.map(f => [f.id, f]));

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

  function buildFeaturePrompt(feature) {
    const files = feature.sourceFiles.join(', ');
    const criteria = feature.acceptanceCriteria.map((c, i) => `${i + 1}. ${c}`).join('\n');
    const exampleLine = feature.liveExample
      ? `Live implementation: ${feature.liveExample}`
      : 'Local-only owner tool (never deploy publicly).';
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

  const aiPrompts = new Map();
  aiPrompts.set('whole-kit', {
    text: [
      `Help me pick and add open-source features from WIP Computer Dev Kit (MIT) at ${catalog.kit.repoUrl}.`,
      `Read ${rawUrl('catalog.json')} and ${rawUrl(catalog.kit.agentGuide)} first (and ${rawUrl(catalog.kit.recipesFile)} if I want to combine features).`,
      'Ask which feature I want and where my site lives, match my design, preserve the MIT license notice, run the relevant verification check, and show me a working preview.',
    ].join('\n'),
    guideHref: 'SKILL.md',
    guideLabel: 'Read SKILL.md',
  });

  function renderDemoArea(feature) {
    const box = el('div', { class: 'demo-box' });
    if (feature.id === 'highlight-to-share') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Live interactive demo · Select any sentence' }));
      box.appendChild(el('blockquote', {
        id: 'demo-hts-passage',
        class: 'passage',
        'data-hts-passage': '1',
        'data-hts-label': 'Highlight to Share Demo',
        text: 'At low tide, the sand holds a line of tiny footprints all the way to the pier.',
      }));
      box.appendChild(el('p', { class: 'demo-note', text: 'Highlight words above to trigger the real frosted share pill.' }));
      return box;
    }

    if (feature.id === 'lesa-web-orb') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Live interactive demo · 3D Canvas orb' }));
      const row = el('div', { class: 'orb-controls' });
      const slot = el('div', { class: 'lesa-demo-slot' });
      row.appendChild(slot);
      row.appendChild(el('span', { class: 'demo-note', text: 'Turn the orb on, then highlight text below and tap the floating crystal (or tap twice with nothing selected for guide bubbles).' }));
      box.appendChild(row);
      box.appendChild(el('blockquote', {
        id: 'demo-lesa-passage',
        class: 'passage',
        'data-hts-passage': '1',
        'data-hts-label': 'Mist Atlas Excerpt',
        text: 'In the fog, even the shortest crossing takes a whole morning.',
      }));
      return box;
    }

    if (feature.id === 'photo-viewer' || feature.id === 'gallery-badge') {
      const galleryId = feature.id === 'photo-viewer' ? 'ferry-viewer' : 'ferry-badge';
      box.appendChild(el('span', {
        class: 'demo-box-label',
        text: feature.id === 'photo-viewer'
          ? 'Live interactive demo · Click a cover to open Photo Viewer'
          : 'Live interactive demo · Morphing corner badge + Photo Viewer',
      }));
      const covers = el('div', { class: 'demo-covers' });
      const items = [
        { title: 'Salt Almanac', src: COVER_ONE, alt: 'Salt Almanac cover illustration' },
        { title: 'Mist Atlas', src: COVER_TWO, alt: 'Mist Atlas cover illustration' },
      ];
      for (const item of items) {
        const a = el('a', {
          href: item.src,
          class: 'pic-link',
          'data-gallery': galleryId,
          'data-gallery-badge': feature.id === 'gallery-badge' ? '1' : undefined,
          'data-caption': `${item.title} · Ferry Press Demo`,
          'data-alt': item.alt,
        }, [el('img', { src: item.src, alt: item.alt })]);
        covers.appendChild(a);
      }
      box.appendChild(covers);
      box.appendChild(el('p', { class: 'demo-note', text: 'Use arrow keys or swipe inside the full-screen viewer; Escape closes it.' }));
      return box;
    }

    if (feature.id === 'type-size') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Live interactive demo · Adjust --ts scale' }));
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

    if (feature.id === 'connect-mcp') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Live interactive demo · Fictional Ferry Press endpoints (illustrative)' }));
      box.appendChild(el('div', { id: 'showcase-connect-root' }));
      return box;
    }

    if (feature.id === 'ai-disclosure') {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Live on every card · Click-to-mount prompt discipline' }));
      box.appendChild(el('p', {
        class: 'demo-note',
        text: 'Every "Use this on my website" button on this page is powered by ai-disclosure.js. Zero prompt text exists in the initial HTML; prompts mount only when you click and unmount when you close or filter.',
      }));
      return box;
    }

    if (feature.showcaseDemo?.mode === 'iframe' && feature.showcaseDemo.path) {
      box.appendChild(el('span', { class: 'demo-box-label', text: 'Isolated live demo (same-origin document)' }));
      box.appendChild(el('iframe', {
        class: feature.id === 'network-graph' ? 'demo-iframe demo-iframe-tall' : 'demo-iframe',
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

    // Honest walkthrough for server, CLI, build-time, or design-spec modules.
    box.appendChild(el('span', { class: 'demo-box-label', text: `Honest runtime note · ${feature.runtimeRequirement}` }));
    box.appendChild(el('p', { class: 'demo-note', text: feature.compatibility.notes || feature.hostRequirements }));
    box.appendChild(el('pre', { class: 'demo-cmd' }, [el('code', { text: feature.verification.command })]));
    box.appendChild(el('p', { class: 'demo-note', text: `Expected: ${feature.verification.expected}` }));
    return box;
  }

  // Exact WIP Computer brand sprite (24 frames in 8x3 grid) + header CTA scroll handoff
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

  // Render feature cards
  const grid = document.getElementById('feature-grid');
  const cardNodes = [];
  for (const feature of catalog.features) {
    const promptKey = `feature-${feature.id}`;
    aiPrompts.set(promptKey, {
      text: buildFeaturePrompt(feature),
      guideHref: blobUrl(feature.agentGuide),
      guideLabel: `Read ${feature.agentGuide}`,
      copyLabel: 'Copy prompt to send to your AI',
    });

    const isWide = ['connect-mcp', 'aptik-music-player', 'network-graph', 'page-gestures'].includes(feature.id);
    const card = el('article', {
      class: `feature-card${isWide ? ' is-wide' : ''}`,
      id: feature.showcaseDemo?.anchor || `feature-${feature.id}`,
      'data-readiness': feature.readiness,
      'data-feature-id': feature.id,
    });

    card.appendChild(el('div', { class: 'card-top' }, [
      el('h3', { class: 'card-title', text: feature.name }),
      el('span', { class: `pill ${READINESS_CLASS[feature.readiness] || ''}`, text: catalog.readinessLevels[feature.readiness] }),
    ]));
    card.appendChild(el('p', { class: 'card-intent', text: feature.intent }));
    card.appendChild(el('div', { class: 'card-meta' }, [
      el('span', { text: `v${feature.version}` }),
      el('span', { text: `Deps: ${feature.dependencies}` }),
      el('span', { text: 'MIT' }),
    ]));

    card.appendChild(renderDemoArea(feature));

    const compatRow = el('div', { class: 'card-compat', 'aria-label': 'Compatibility' });
    for (const [k, label] of Object.entries(COMPAT_LABELS)) {
      compatRow.appendChild(el('span', { class: 'compat-chip', text: `${label}: ${feature.compatibility[k]}` }));
    }
    card.appendChild(compatRow);

    const actions = el('div', { class: 'card-actions' });
    const fold = el('div', { class: 'ai-use', 'data-ai-fold': promptKey }, [
      el('button', { type: 'button', class: 'btn btn-primary btn-sm fold-toggle', 'aria-expanded': 'false' }, [
        'Use this on my website',
        svgIcon('sparkles'),
      ]),
    ]);
    actions.appendChild(fold);
    actions.appendChild(el('a', {
      class: 'link',
      href: blobUrl(feature.sourceFiles[0]),
      target: '_blank',
      rel: 'noopener',
    }, ['View source', svgIcon('arrow-up-right')]));
    if (feature.liveExample) {
      actions.appendChild(el('a', {
        class: 'link',
        href: feature.liveExample,
        target: '_blank',
        rel: 'noopener',
      }, ["See Parker's implementation", svgIcon('arrow-up-right')]));
    } else {
      actions.appendChild(el('span', { class: 'pill pill-spec', text: 'Local owner tool only' }));
    }
    card.appendChild(actions);

    grid.appendChild(card);
    cardNodes.push(card);
  }

  // Render recipes
  const recipeGrid = document.getElementById('recipe-grid');
  for (const recipe of catalog.recipes) {
    const promptKey = `recipe-${recipe.id}`;
    aiPrompts.set(promptKey, {
      text: buildRecipePrompt(recipe),
      guideHref: `RECIPES.md#${recipe.guideAnchor}`,
      guideLabel: 'Read recipe in RECIPES.md',
    });

    const card = el('article', { class: 'recipe-card', id: `recipe-${recipe.id}` }, [
      el('div', { class: 'card-top' }, [
        el('h3', { text: recipe.title }),
        el('span', { class: `pill ${READINESS_CLASS[recipe.readiness] || ''}`, text: catalog.readinessLevels[recipe.readiness] }),
      ]),
      el('p', { class: 'card-intent', text: recipe.goal }),
      el('div', { class: 'recipe-chips' }, recipe.features.map(fid => {
        const f = byId.get(fid);
        return el('a', { class: 'recipe-chip', href: `#${f?.showcaseDemo?.anchor || 'feature-' + fid}`, text: f ? f.name : fid });
      })),
      el('p', { class: 'demo-note', text: recipe.notes }),
      el('div', { class: 'ai-use', 'data-ai-fold': promptKey }, [
        el('button', { type: 'button', class: 'btn btn-primary btn-sm fold-toggle', 'aria-expanded': 'false' }, [
          'Use this recipe with your AI',
          svgIcon('sparkles'),
        ]),
      ]),
    ]);
    recipeGrid.appendChild(card);
  }

  // Install Dev Kit components on the showcase itself
  const aiCtrl = window.AiDisclosure ? window.AiDisclosure.install({
    disclosures: {
      'agent-index': [[
        'Point your coding agent at ',
        { label: 'catalog.json', href: 'catalog.json' },
        ' and ',
        { label: 'SKILL.md', href: 'SKILL.md' },
        ' to inspect all 16 features, compatibility statuses, and 5 recipes in one read.',
      ]],
    },
    prompts: aiPrompts,
  }) : null;

  // Readiness filter bar (unmounts open AI prompts on filter switch)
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
      for (const card of cardNodes) {
        card.hidden = key !== 'all' && card.dataset.readiness !== key;
      }
    });
    filterBar.appendChild(btn);
  }

  // Scoped Highlight to Share + coordinated Lēsa Web Orb
  const resolvePassage = (node) => {
    const target = node && node.nodeType === 1 ? node : node?.parentElement;
    if (!target) return null;
    if (target.closest('button, a, input, textarea, .fold-body, .ai-prompt, summary')) return null;
    const passage = target.closest('[data-hts-passage]');
    if (!passage) return null;
    return {
      page: 'showcase',
      id: passage.id || 'hero-passage',
      label: passage.dataset.htsLabel || 'Ferry Press',
    };
  };

  if (window.HighlightToShare) {
    window.HighlightToShare.install({
      mark: HTS_MARK,
      resolve: resolvePassage,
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
      voiceName: 'Ferry Guide',
      resolve: resolvePassage,
      getGuideLines: () => [
        ['Ferry Guide', 'Try switching between the Photographer, Musician, and Newspaper themes below.', '#three-websites', 'See three websites'],
        ['Ferry Guide', 'Every "Use this on my website" button mounts a prompt tailored to that exact feature.', '#features', 'Explore features'],
      ],
      onNoteSubmit: async () => ({
        ok: true,
        message: 'Demo note captured locally (on your own site, wire onNoteSubmit to Ask /ask/api/submissions for shareable reply links).',
      }),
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
          title: 'Explore the archive (Example)',
          summary: 'Fictional read-only Web MCP endpoint searching Ferry Press entries and graph connections.',
          note: 'Example endpoint · Read-only · No sign-in required',
          endpoint: 'https://ferry-press.example/mcp',
          mcpName: 'ferry-press',
          tools: ['search', 'get_entry', 'list_entries', 'related', 'connection'],
        },
        {
          id: 'ask',
          title: 'Ask the editor (Example)',
          summary: 'Fictional separate Ask MCP server for reader questions and shareable reply links.',
          note: 'Example endpoint · Separate server from Web MCP · Requires confirmation',
          endpoint: 'https://ferry-press.example/ask/mcp',
          mcpName: 'ask-ferry-press',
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
  const themeStage = document.getElementById('theme-stage');
  for (const tab of document.querySelectorAll('.theme-tab')) {
    tab.addEventListener('click', () => {
      const key = tab.dataset.theme;
      const spec = THEMES[key];
      if (!spec) return;
      for (const t of document.querySelectorAll('.theme-tab')) {
        t.setAttribute('aria-selected', String(t === tab));
      }
      themeStage.setAttribute('aria-labelledby', tab.id);
      stageCaption.textContent = spec.title;
      stageOpen.href = spec.src;
      // Unload previous document before switching so hidden audio/listeners stop immediately.
      themeFrame.src = 'about:blank';
      requestAnimationFrame(() => { themeFrame.src = spec.src; });
    });
  }

  window.__kitShowcaseReady = true;
})();
