/* WIP Computer Dev Kit v1.0.0 | MIT License | Copyright (c) 2026 WIP Computer, Inc. */
/* Connect MCP UI (connect-mcp.js)
 * Zero-dependency, host-configured MCP connection guide with capability cards,
 * monochrome pill tabs (Claude, ChatGPT, Gemini, Grok Bot, Grok Build, VS Code,
 * CLI Agents), inline copy boxes, keyboard navigation, and clipboard fallback.
 *
 * Exports: window.ConnectMcp ({ install, mount, defaultClients })
 *
 *   const ctrl = ConnectMcp.install(document.getElementById('connect-root'), {
 *     capabilities: [
 *       {
 *         id: 'explore',
 *         title: 'Explore the archive',
 *         summary: 'Search essays, projects, and links.',
 *         note: 'Read-only · No sign-in required',
 *         endpoint: 'https://example.com/mcp',
 *         mcpName: 'example-archive',
 *         tools: ['search_site', 'get_page'],
 *       },
 *     ],
 *   });
 */
((root) => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function safeHref(href) {
    if (typeof href !== 'string') return false;
    const raw = href.trim();
    if (!raw || /[\u0000-\u001f\u007f\\]/.test(raw) || raw.startsWith('//')) return false;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return /^https?:\/\//i.test(raw);
    return true;
  }

  function safeHttpEndpoint(endpoint) {
    if (typeof endpoint !== 'string') return null;
    const raw = endpoint.trim();
    if (!raw || /[\u0000-\u001f\u007f\s\\]/.test(raw)) return null;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return u.href;
    } catch {
      return null;
    }
  }

  function shellQuote(val) {
    return "'" + String(val).replace(/'/g, "'\"'\"'") + "'";
  }

  function safeSlug(id, fallback) {
    const clean = String(id || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    return clean || fallback;
  }

  function makeSvg(cls, paths) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const def of paths) {
      const el = document.createElementNS(SVG_NS, def.tag);
      for (const [k, v] of Object.entries(def.attrs)) el.setAttribute(k, v);
      svg.appendChild(el);
    }
    return svg;
  }

  function makeCopyIcons() {
    return [
      makeSvg('cmcp-ico-copy', [
        { tag: 'rect', attrs: { x: '9', y: '9', width: '13', height: '13', rx: '2' } },
        { tag: 'path', attrs: { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' } },
      ]),
      makeSvg('cmcp-ico-check', [
        { tag: 'path', attrs: { d: 'M20 6 9 17l-5-5' } },
      ]),
    ];
  }

  function renderStep(step) {
    const li = document.createElement('li');
    const parts = Array.isArray(step) ? step : [step];
    for (const part of parts) {
      if (typeof part === 'string') {
        li.appendChild(document.createTextNode(part));
      } else if (part && typeof part === 'object') {
        if (part.code != null) {
          const code = document.createElement('code');
          code.textContent = String(part.code);
          li.appendChild(code);
        } else if (part.strong != null) {
          const strong = document.createElement('strong');
          strong.textContent = String(part.strong);
          li.appendChild(strong);
        } else if (part.label != null && safeHref(part.href)) {
          const a = document.createElement('a');
          a.className = 'cmcp-link';
          a.href = part.href;
          a.textContent = String(part.label);
          if (part.external) {
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
          }
          li.appendChild(a);
        }
      }
    }
    return li;
  }

  function defaultClients() {
    return [
      {
        id: 'claude',
        label: 'Claude',
        hideEndpointSummary: true,
        render(cap) {
          return {
            steps: [
              ['Open ', { strong: 'Settings' }, ' -> ', { strong: 'Connectors' }, ' -> ', { strong: 'Add custom connector' }, '.'],
              ['Paste the MCP endpoint URL below and save. No sign-in or token is required.'],
            ],
            blocks: [
              { label: 'MCP endpoint URL', value: cap.endpoint },
            ],
          };
        },
      },
      {
        id: 'chatgpt',
        label: 'ChatGPT',
        hideEndpointSummary: true,
        render(cap) {
          return {
            steps: [
              ['On ChatGPT web, open ', { strong: 'Plugins -> Add custom MCP server' }, ' (subject to account or workspace availability).'],
              ['Paste the MCP endpoint URL below, select ', { strong: 'No authentication' }, ', and choose ', { strong: 'Create as a plugin' }, '.'],
              ['Install the plugin and select it with ', { code: '@' }, ' in a new chat.'],
            ],
            blocks: [
              { label: 'MCP endpoint URL', value: cap.endpoint },
            ],
          };
        },
      },
      {
        id: 'gemini',
        label: 'Gemini',
        hideEndpointSummary: true,
        render(cap) {
          const name = safeSlug(cap.mcpName || cap.id, 'site-mcp');
          return {
            steps: [
              ['Add a Streamable HTTP MCP server entry to ', { code: '~/.gemini/settings.json' }, '.'],
              ['Restart Gemini CLI or reload MCP servers in your IDE.'],
            ],
            blocks: [
              { label: 'MCP endpoint URL', value: cap.endpoint },
              {
                label: 'Gemini settings JSON',
                multiline: true,
                value: JSON.stringify({ mcpServers: { [name]: { httpUrl: cap.endpoint } } }, null, 2),
              },
            ],
          };
        },
      },
      {
        id: 'grok-bot',
        label: 'Grok Bot',
        hideEndpointSummary: true,
        render(cap) {
          return {
            steps: [
              ['Open ', { strong: 'Connectors' }, ' on ', { label: 'grok.com/connectors', href: 'https://grok.com/connectors', external: true }, ' and choose ', { strong: 'Add custom connector' }, '.'],
              ['Paste the MCP endpoint URL below and save. No sign-in or token is required.'],
            ],
            blocks: [
              { label: 'MCP endpoint URL', value: cap.endpoint },
            ],
          };
        },
      },
      {
        id: 'grok-build',
        label: 'Grok Build',
        render(cap) {
          const name = safeSlug(cap.mcpName || cap.id, 'site-mcp');
          const quoted = shellQuote(cap.endpoint);
          const toml = `[mcp_servers.${name}]\nurl = ${JSON.stringify(cap.endpoint)}`;
          return {
            steps: [
              ['Add the MCP server to ', { label: 'Grok Build', href: 'https://grok.com/product/build', external: true }, ' via the Grok CLI or ', { code: '~/.grok/config.toml' }, '.'],
            ],
            blocks: [
              { label: 'Grok Build CLI command', value: `grok mcp add --transport http ${name} ${quoted}` },
              { label: 'Grok Build config.toml', multiline: true, value: toml },
            ],
          };
        },
      },
      {
        id: 'vscode',
        label: 'VS Code',
        render(cap) {
          const name = safeSlug(cap.mcpName || cap.id, 'site-mcp');
          return {
            steps: [
              ['Add the server below to ', { code: '.vscode/mcp.json' }, ' or ', { code: 'mcp.json' }, '.'],
            ],
            blocks: [
              {
                label: 'VS Code mcp.json',
                multiline: true,
                value: JSON.stringify({ servers: { [name]: { type: 'http', url: cap.endpoint } } }, null, 2),
              },
            ],
          };
        },
      },
      {
        id: 'cli',
        label: 'CLI Agents',
        render(cap) {
          const name = safeSlug(cap.mcpName || cap.id, 'site-mcp');
          const quoted = shellQuote(cap.endpoint);
          const cmd = `claude mcp add --transport http ${name} ${quoted}\ncodex mcp add ${name} --url ${quoted}\ngrok mcp add --transport http ${name} ${quoted}`;
          return {
            steps: [
              ['Register the Streamable HTTP endpoint directly from your terminal (Claude Code, Codex, or Grok CLI):'],
            ],
            blocks: [
              { label: 'CLI commands', multiline: true, value: cmd },
            ],
          };
        },
      },
    ];
  }

  let instanceSeq = 0;

  function install(container, options = {}) {
    if (!container || container.nodeType !== 1) {
      throw new TypeError('ConnectMcp.install requires a target DOM element');
    }
    const capabilities = Array.isArray(options.capabilities)
      ? options.capabilities
          .map((c) => {
            if (!c || typeof c !== 'object') return null;
            const endpoint = safeHttpEndpoint(c.endpoint);
            return endpoint ? { ...c, endpoint } : null;
          })
          .filter(Boolean)
      : [];
    if (!capabilities.length) {
      throw new Error('ConnectMcp.install requires at least one capability with a valid http(s) endpoint');
    }

    const clients = Array.isArray(options.clients) && options.clients.length
      ? options.clients
      : defaultClients();
    const uid = 'cmcp-' + (++instanceSeq);
    const ac = new AbortController();
    const on = (el, ev, fn) => el.addEventListener(ev, fn, { signal: ac.signal });
    let destroyed = false;
    const copyTimers = new Set();

    const hashId = (typeof location !== 'undefined' && location.hash)
      ? location.hash.replace(/^#/, '').trim()
      : '';
    let activeCapId = capabilities.some((c) => c.id === hashId)
      ? hashId
      : (capabilities.some((c) => c.id === options.initialCapability) ? options.initialCapability : capabilities[0].id);
    let activeClientId = clients.some((c) => c.id === options.initialClient)
      ? options.initialClient
      : clients[0].id;

    const rootEl = document.createElement('div');
    rootEl.className = 'cmcp';

    const live = document.createElement('span');
    live.className = 'cmcp-sr';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    rootEl.appendChild(live);

    function announce(msg) {
      live.textContent = '';
      live.textContent = msg;
    }

    async function copyValue(val, btn) {
      let ok = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(val);
          ok = true;
        }
      } catch {}
      if (destroyed || !btn.isConnected) return;
      if (!ok) {
        if (btn._resetTimer) {
          clearTimeout(btn._resetTimer);
          copyTimers.delete(btn._resetTimer);
          btn._resetTimer = null;
        }
        btn.classList.remove('is-copied');
        btn.setAttribute('aria-label', btn.dataset.copyLabel || 'Copy');
        live.textContent = '';
        if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
          window.prompt('Copy to clipboard:', val);
        }
        return;
      }
      btn.classList.add('is-copied');
      btn.setAttribute('aria-label', 'Copied');
      announce('Copied to clipboard');
      if (btn._resetTimer) {
        clearTimeout(btn._resetTimer);
        copyTimers.delete(btn._resetTimer);
      }
      const timer = setTimeout(() => {
        copyTimers.delete(timer);
        if (destroyed || !btn.isConnected) return;
        btn.classList.remove('is-copied');
        btn.setAttribute('aria-label', btn.dataset.copyLabel || 'Copy');
      }, 1500);
      btn._resetTimer = timer;
      copyTimers.add(timer);
    }

    function makeCopyBox({ label = 'Copy', value = '', multiline = false }) {
      const box = document.createElement('div');
      box.className = 'cmcp-code-block' + (multiline ? ' is-multiline' : '');
      const codeEl = document.createElement(multiline ? 'pre' : 'code');
      codeEl.className = 'cmcp-code-text';
      codeEl.textContent = value;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmcp-copy-btn';
      btn.dataset.copyLabel = 'Copy ' + label;
      btn.setAttribute('aria-label', 'Copy ' + label);
      btn.title = 'Copy ' + label;
      for (const ico of makeCopyIcons()) btn.appendChild(ico);
      on(btn, 'click', () => { copyValue(value, btn); });
      box.append(codeEl, btn);
      return box;
    }

    // 1. Capabilities section (rendered when showCapabilities !== false)
    const capCards = new Map();
    if (options.showCapabilities !== false) {
      const capsEl = document.createElement('div');
      capsEl.className = 'cmcp-caps';
      for (const cap of capabilities) {
        const card = document.createElement('section');
        card.className = 'cmcp-cap';
        card.id = cap.id;
        card.dataset.cmcpCap = cap.id;

        const head = document.createElement('div');
        head.className = 'cmcp-cap-head';
        const h2 = document.createElement('h2');
        h2.className = 'cmcp-cap-title';
        h2.textContent = cap.title || cap.id;
        head.appendChild(h2);

        let pickBtn = null;
        if (capabilities.length > 1) {
          pickBtn = document.createElement('button');
          pickBtn.type = 'button';
          pickBtn.className = 'cmcp-cap-pick';
          pickBtn.textContent = 'Setup guide';
          on(pickBtn, 'click', () => selectCapability(cap.id));
          head.appendChild(pickBtn);
        }
        card.appendChild(head);

        if (cap.summary) {
          const p = document.createElement('p');
          p.className = 'cmcp-cap-summary';
          p.textContent = cap.summary;
          card.appendChild(p);
        }
        if (cap.note) {
          const note = document.createElement('p');
          note.className = 'cmcp-cap-note';
          note.textContent = cap.note;
          card.appendChild(note);
        }

        card.appendChild(makeCopyBox({ label: (cap.title || cap.id) + ' endpoint', value: cap.endpoint }));

        if (cap.action && cap.action.label && safeHref(cap.action.href)) {
          const meta = document.createElement('div');
          meta.className = 'cmcp-cap-meta';
          const a = document.createElement('a');
          a.className = 'cmcp-link';
          a.href = cap.action.href;
          a.textContent = cap.action.label;
          meta.appendChild(a);
          card.appendChild(meta);
        }

        capsEl.appendChild(card);
        capCards.set(cap.id, { card, pickBtn });
      }
      rootEl.appendChild(capsEl);
    }

    // 2. Client setup tabs + panels
    const guide = document.createElement('section');
    guide.className = 'cmcp-guide';
    guide.setAttribute('aria-label', options.guideHeading || 'Connect your agent');

    const guideHead = document.createElement('div');
    guideHead.className = 'cmcp-guide-head';
    const guideTitle = document.createElement('h2');
    guideTitle.className = 'cmcp-guide-title';
    guideTitle.textContent = options.guideHeading || 'Connect your agent';
    const guideTarget = document.createElement('span');
    guideTarget.className = 'cmcp-guide-target';
    guideHead.append(guideTitle, guideTarget);
    guide.appendChild(guideHead);

    const tablist = document.createElement('div');
    tablist.className = 'cmcp-tabs';
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', 'AI clients');

    const tabBtns = [];
    const panels = new Map();

    for (let clientIdx = 0; clientIdx < clients.length; clientIdx++) {
      const client = clients[clientIdx];
      const tabId = `${uid}-tab-${clientIdx}-${safeSlug(client.id, 'client')}`;
      const panelId = `${uid}-panel-${clientIdx}-${safeSlug(client.id, 'client')}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmcp-tab';
      btn.id = tabId;
      btn.dataset.cmcpClient = client.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-controls', panelId);
      btn.textContent = client.label || client.id;
      on(btn, 'click', () => selectClient(client.id));
      tablist.appendChild(btn);
      tabBtns.push(btn);

      const panel = document.createElement('div');
      panel.className = 'cmcp-panel';
      panel.id = panelId;
      panel.dataset.cmcpPanel = client.id;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tabId);
      panels.set(client.id, panel);
    }

    on(tablist, 'keydown', (e) => {
      const idx = tabBtns.indexOf(document.activeElement);
      if (idx < 0) return;
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabBtns.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabBtns.length) % tabBtns.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabBtns.length - 1;
      else return;
      e.preventDefault();
      tabBtns[next].focus();
      selectClient(tabBtns[next].dataset.cmcpClient);
    });

    guide.appendChild(tablist);
    for (const panel of panels.values()) guide.appendChild(panel);

    // 3. Bottom endpoint + tool summary
    const endpointFooter = document.createElement('div');
    endpointFooter.className = 'cmcp-endpoint-footer';
    const endpointBox = document.createElement('div');
    endpointBox.className = 'cmcp-endpoint-box';
    const toolsWrap = document.createElement('div');
    toolsWrap.className = 'cmcp-tools-wrap';
    endpointFooter.append(endpointBox, toolsWrap);
    if (options.showEndpointSummary === false) endpointFooter.hidden = true;
    guide.appendChild(endpointFooter);

    rootEl.appendChild(guide);

    function currentCapability() {
      return capabilities.find((c) => c.id === activeCapId) || capabilities[0];
    }

    function currentClient() {
      return clients.find((c) => c.id === activeClientId) || clients[0];
    }

    function syncEndpointFooterVisibility() {
      if (options.showEndpointSummary === false) {
        endpointFooter.hidden = true;
        return;
      }
      const client = currentClient();
      const hideBox = Boolean(client && client.hideEndpointSummary);
      endpointBox.hidden = hideBox;
      const hasTools = toolsWrap.childNodes.length > 0;
      endpointFooter.hidden = hideBox && !hasTools;
    }

    function renderActiveCapability() {
      const cap = currentCapability();
      guideTarget.textContent = capabilities.length > 1 ? (cap.title || cap.id) : '';
      guideTarget.hidden = capabilities.length <= 1;

      for (const [id, refs] of capCards.entries()) {
        const active = id === cap.id;
        refs.card.classList.toggle('is-active', active);
        if (refs.pickBtn) {
          refs.pickBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
          refs.pickBtn.textContent = active ? 'Showing setup' : 'Setup guide';
        }
      }

      for (const client of clients) {
        const panel = panels.get(client.id);
        const content = client.render(cap) || {};
        panel.replaceChildren();
        if (Array.isArray(content.steps) && content.steps.length) {
          const ol = document.createElement('ol');
          ol.className = 'cmcp-steps';
          for (const step of content.steps) ol.appendChild(renderStep(step));
          panel.appendChild(ol);
        }
        if (Array.isArray(content.blocks)) {
          for (const block of content.blocks) panel.appendChild(makeCopyBox(block));
        }
      }

      if (options.showEndpointSummary !== false) {
        endpointBox.replaceChildren();
        const lbl = document.createElement('div');
        lbl.className = 'cmcp-endpoint-label';
        lbl.textContent = 'MCP Endpoint';
        endpointBox.append(lbl, makeCopyBox({ label: 'MCP endpoint', value: cap.endpoint }));
        toolsWrap.replaceChildren();
        if (Array.isArray(cap.tools) && cap.tools.length) {
          const tools = document.createElement('p');
          tools.className = 'cmcp-tools';
          tools.textContent = 'Tools: ' + cap.tools.join(' · ') + (cap.toolsNote ? '. ' + cap.toolsNote : '');
          toolsWrap.appendChild(tools);
        }
        syncEndpointFooterVisibility();
      }
    }

    function renderActiveClient() {
      for (const btn of tabBtns) {
        const onTab = btn.dataset.cmcpClient === activeClientId;
        btn.setAttribute('aria-selected', onTab ? 'true' : 'false');
        btn.tabIndex = onTab ? 0 : -1;
      }
      for (const [id, panel] of panels.entries()) {
        panel.hidden = id !== activeClientId;
      }
      syncEndpointFooterVisibility();
    }

    function selectCapability(id) {
      if (!capabilities.some((c) => c.id === id)) return;
      activeCapId = id;
      renderActiveCapability();
      if (typeof options.onCapabilityChange === 'function') options.onCapabilityChange(currentCapability());
    }

    function selectClient(id) {
      if (!clients.some((c) => c.id === id)) return;
      activeClientId = id;
      renderActiveClient();
      if (typeof options.onClientChange === 'function') options.onClientChange(id);
    }

    if (typeof window !== 'undefined') {
      on(window, 'hashchange', () => {
        const id = (location.hash || '').replace(/^#/, '').trim();
        if (capabilities.some((c) => c.id === id)) selectCapability(id);
      });
    }

    renderActiveCapability();
    renderActiveClient();
    container.replaceChildren(rootEl);

    return {
      selectCapability,
      selectClient,
      getState() {
        return { capabilityId: activeCapId, clientId: activeClientId };
      },
      destroy() {
        destroyed = true;
        for (const timer of copyTimers) clearTimeout(timer);
        copyTimers.clear();
        ac.abort();
        container.replaceChildren();
      },
    };
  }

  root.ConnectMcp = { install, mount: install, defaultClients };
})(typeof window !== 'undefined' ? window : globalThis);
