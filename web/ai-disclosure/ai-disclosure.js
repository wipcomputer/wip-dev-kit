/* WIP Computer Dev Kit v1.0.0 | MIT License | Copyright (c) 2026 WIP Computer, Inc. */
/* On-demand AI disclosures: mount AI-addressed instructions and setup prompts
 * only after an explicit visitor click on a visible control, and unmount them
 * on close, hash route change, or pagehide so hidden DOM nodes never hold
 * prompt text on initial load.
 *
 * Drop-in, zero dependencies, no site globals.
 *
 *   const ai = AiDisclosure.install({
 *     disclosures: { catalog: [['Try asking ... ', { label: 'Data', href: 'data.json', external: true }]] },
 *     prompts: { 'salt-map': { text: '...', guideHref: 'use/salt-map.md' } },
 *   });
 *
 * Part of WIP Computer Dev Kit (wip-dev-kit).
 */
(() => {
  const DEFAULT_EXPLAIN = 'This is the exact prompt. Copy it and send it to your AI; it only asks for help setting this up on your own site, and you approve each step. Read the full guide first if you like.';
  const DEFAULT_COPY_LABEL = 'Copy prompt to send to your AI';
  const DEFAULT_COPIED_LABEL = 'Copied: paste into your AI';
  const DEFAULT_GUIDE_LABEL = 'Read the guide (Markdown)';
  const DEFAULT_FALLBACK_TITLE = 'Copy this prompt to send to your AI';

  function lookup(source, key) {
    if (!source || !key) return undefined;
    if (source instanceof Map) return source.get(key);
    return Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
  }

  function safeHref(href) {
    if (typeof href !== 'string') return false;
    const raw = href.trim();
    if (!raw || /[\u0000-\u001f\u007f]/.test(raw) || raw.startsWith('//')) return false;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
      return /^https?:\/\//i.test(raw);
    }
    return true;
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      if (node.hidden) return false;
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    }
    return el.getClientRects().length > 0;
  }

  function appendIcon(anchor, iconHtml) {
    if (!iconHtml || typeof iconHtml !== 'string') return;
    anchor.appendChild(document.createTextNode(' '));
    const tpl = document.createElement('template');
    tpl.innerHTML = iconHtml;
    for (const child of [...tpl.content.childNodes]) anchor.appendChild(child);
  }

  function removeMounted(el) {
    if (!el) return;
    for (const node of [...el.querySelectorAll('[data-ai-mounted]')]) node.remove();
  }

  function renderParagraph(tokens, linkClass, linkIcon) {
    const p = document.createElement('p');
    p.setAttribute('data-ai-mounted', '1');
    for (const token of tokens) {
      if (typeof token === 'string') {
        p.appendChild(document.createTextNode(token));
      } else if (token && typeof token === 'object') {
        if (typeof token.code === 'string') {
          const code = document.createElement('code');
          code.textContent = token.code;
          p.appendChild(code);
        } else if (typeof token.sep === 'string') {
          const sep = document.createElement('span');
          sep.className = 'sep';
          sep.textContent = token.sep;
          p.appendChild(sep);
        } else if (typeof token.label === 'string' && safeHref(token.href)) {
          const a = document.createElement('a');
          if (linkClass) a.className = linkClass;
          a.href = token.href.trim();
          a.textContent = token.label;
          if (token.external) {
            a.target = '_blank';
            a.rel = 'noopener';
          }
          if (typeof linkIcon === 'function') appendIcon(a, linkIcon(!!token.external));
          p.appendChild(a);
        }
      }
    }
    return p;
  }

  window.AiDisclosure = {
    install(options = {}) {
      const root = options.root || document;
      const disclosures = options.disclosures || {};
      const prompts = options.prompts || {};
      const detailsSelector = options.detailsSelector || 'details[data-ai-disclosure]';
      const foldSelector = options.foldSelector || '[data-ai-fold]';
      const toggleSelector = options.toggleSelector || '.fold-toggle, [data-ai-toggle]';
      const linkClass = options.linkClass !== undefined ? options.linkClass : 'site-link';
      const linkIcon = options.linkIcon;
      const explain = options.explain || DEFAULT_EXPLAIN;
      const copyLabel = options.copyLabel || DEFAULT_COPY_LABEL;
      const copiedLabel = options.copiedLabel || DEFAULT_COPIED_LABEL;
      const guideLabel = options.guideLabel || DEFAULT_GUIDE_LABEL;
      const promptFallbackTitle = options.promptFallbackTitle || DEFAULT_FALLBACK_TITLE;
      const timers = new Map();
      const activatedDetails = new WeakMap();

      function clearTimer(btn) {
        const id = timers.get(btn);
        if (id !== undefined) {
          clearTimeout(id);
          timers.delete(btn);
        }
      }

      function clearTimersIn(scope) {
        for (const [btn, id] of [...timers.entries()]) {
          if (scope === root || !btn.isConnected || (scope.contains && scope.contains(btn))) {
            clearTimeout(id);
            timers.delete(btn);
          }
        }
      }

      function unmountDetails(details) {
        activatedDetails.delete(details);
        removeMounted(details);
      }

      function unmountFold(fold) {
        clearTimersIn(fold);
        removeMounted(fold);
        const btn = fold.querySelector(toggleSelector);
        if (btn) {
          btn.setAttribute('aria-expanded', 'false');
          delete btn.dataset.pinned;
        }
      }

      function mountDetails(details) {
        removeMounted(details);
        const paras = lookup(disclosures, details.dataset.aiDisclosure);
        if (!Array.isArray(paras)) return;
        for (const tokens of paras) {
          if (Array.isArray(tokens)) details.appendChild(renderParagraph(tokens, linkClass, linkIcon));
        }
      }

      function mountFold(fold, btn) {
        const spec = lookup(prompts, fold.dataset.aiFold);
        if (!spec || typeof spec.text !== 'string') return;
        unmountFold(fold);

        const body = document.createElement('div');
        body.className = 'fold-body';
        body.setAttribute('data-ai-mounted', '1');

        const explainEl = document.createElement('p');
        explainEl.className = 'ai-explain';
        explainEl.textContent = spec.explain || explain;
        body.appendChild(explainEl);

        const quote = document.createElement('blockquote');
        quote.className = 'ai-prompt';
        quote.textContent = spec.text;
        body.appendChild(quote);

        const label = spec.copyLabel || copyLabel;
        const doneLabel = spec.copiedLabel || copiedLabel;
        const fallbackTitle = spec.promptFallbackTitle || promptFallbackTitle;
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'tech-note-link ai-copy';
        copyBtn.setAttribute('aria-live', 'polite');
        copyBtn.textContent = label;
        copyBtn.addEventListener('click', async () => {
          const fallback = () => {
            if (typeof window.prompt === 'function') window.prompt(fallbackTitle, spec.text);
          };
          if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
            fallback();
            return;
          }
          try {
            await navigator.clipboard.writeText(spec.text);
            if (!copyBtn.isConnected) return;
            copyBtn.textContent = doneLabel;
            clearTimer(copyBtn);
            timers.set(copyBtn, setTimeout(() => {
              timers.delete(copyBtn);
              if (copyBtn.isConnected) copyBtn.textContent = label;
            }, 2000));
          } catch {
            if (!copyBtn.isConnected) return;
            fallback();
          }
        });
        body.appendChild(copyBtn);

        if (spec.guideHref && safeHref(spec.guideHref)) {
          const guide = document.createElement('a');
          guide.className = 'tech-note-link ai-guide';
          guide.href = spec.guideHref.trim();
          guide.target = '_blank';
          guide.rel = 'noopener';
          guide.textContent = spec.guideLabel || guideLabel;
          if (typeof linkIcon === 'function') appendIcon(guide, linkIcon(true));
          body.appendChild(guide);
        }

        fold.appendChild(body);
        btn.setAttribute('aria-expanded', 'true');
        btn.dataset.pinned = '1';
      }

      function unmountAll(scope = root) {
        clearTimersIn(scope);
        for (const details of scope.querySelectorAll(detailsSelector)) {
          unmountDetails(details);
          if (details.open) details.open = false;
        }
        for (const fold of scope.querySelectorAll(foldSelector)) {
          unmountFold(fold);
        }
      }

      function onToggle(e) {
        const details = e.target;
        if (!details || details.nodeType !== 1 || !details.matches(detailsSelector)) return;
        if (details.open) {
          const entry = activatedDetails.get(details);
          activatedDetails.delete(details);
          const summary = details.querySelector(':scope > summary');
          const allowed = !!(entry
            && !entry.event.defaultPrevented
            && (performance.now() - entry.at) < 1000
            && isVisible(details)
            && isVisible(summary));
          if (!allowed) {
            details.open = false;
            unmountDetails(details);
            return;
          }
          mountDetails(details);
        } else {
          unmountDetails(details);
        }
      }

      function onClick(e) {
        const summary = e.target && e.target.closest ? e.target.closest('summary') : null;
        if (summary) {
          const details = summary.parentElement;
          if (details && details.matches(detailsSelector) && details.querySelector(':scope > summary') === summary) {
            const interactive = e.target.closest('a[href], button, input, select, textarea, label, [contenteditable=""], [contenteditable="true"], [tabindex]:not([tabindex="-1"])');
            const blockedByDescendant = !!(interactive && interactive !== summary && summary.contains(interactive));
            if (!blockedByDescendant && !details.open && !e.defaultPrevented && isVisible(details) && isVisible(summary)) {
              const entry = { event: e, at: performance.now() };
              activatedDetails.set(details, entry);
              setTimeout(() => {
                if (activatedDetails.get(details) === entry && (!details.open || e.defaultPrevented)) {
                  activatedDetails.delete(details);
                }
              }, 0);
            } else {
              activatedDetails.delete(details);
            }
            return;
          }
        }
        const btn = e.target && e.target.closest ? e.target.closest(toggleSelector) : null;
        if (!btn) return;
        const fold = btn.closest(foldSelector);
        if (!fold) return;
        if (btn.getAttribute('aria-expanded') === 'true') {
          unmountFold(fold);
          return;
        }
        if (!isVisible(fold) || !isVisible(btn)) {
          unmountFold(fold);
          return;
        }
        mountFold(fold, btn);
      }

      function onRouteExit() {
        unmountAll(root);
      }

      root.addEventListener('toggle', onToggle, true);
      root.addEventListener('click', onClick);
      window.addEventListener('hashchange', onRouteExit);
      window.addEventListener('pagehide', onRouteExit);

      return {
        unmountAll,
        destroy() {
          unmountAll(root);
          root.removeEventListener('toggle', onToggle, true);
          root.removeEventListener('click', onClick);
          window.removeEventListener('hashchange', onRouteExit);
          window.removeEventListener('pagehide', onRouteExit);
        },
      };
    },
  };
})();
