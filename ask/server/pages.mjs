// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Ask Kit.
// Site-agnostic monochrome HTML templates for /ask, /ask/<id>, /ask/connect, /ask/mcp, and isolated /ask/inbox.
// Works standalone out of the box, or renders inside an optional static siteShell snapshot ({ header, footer, assets }).

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const safeJsonForScript = (v) => JSON.stringify(v)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/&/g, '\\u0026')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

const ARROW_RIGHT = '<svg class="lucide" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
const ARROW_UP_RIGHT = '<svg class="lucide" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>';
const CHEVRON_DOWN = '<svg class="lucide summary-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const COPY_ICON = '<svg class="ico-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const CHECK_ICON = '<svg class="ico-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

const STANDALONE_TOKENS = `
  :root {
    --bg: #ffffff;
    --fg: #262626;
    --fg-heading: #111111;
    --fg-muted: #666666;
    --fg-faint: #999999;
    --border: rgba(0, 0, 0, 0.12);
    --font-sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    --font-serif: Georgia, "Times New Roman", serif;
    --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    --t-fast: 140ms;
    --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--fg); font-family: var(--font-sans); -webkit-font-smoothing: antialiased; }
  a { color: inherit; }
  .skip-link { position: absolute; left: -9999px; }
  .skip-link:focus { left: 16px; top: 16px; background: #111; color: #fff; padding: 8px 12px; border-radius: 6px; z-index: 100; }
  .ask-topbar { border-bottom: 1px solid var(--border); padding: 16px max(24px, calc(50% - 576px)); display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .ask-topbar a { text-decoration: none; font-family: var(--font-mono); font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--fg-heading); }
  .ask-topbar nav { display: flex; gap: 18px; }
  .ask-footer { border-top: 1px solid var(--border); padding: 28px max(24px, calc(50% - 576px)); font-family: var(--font-mono); font-size: 12px; color: var(--fg-muted); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; }
`;

const PAGE_CSS = `
  .index-wrap { padding: 56px max(24px, calc(50% - 576px)) 88px; }
  .section-head {
    display: grid; grid-template-columns: 1fr 1fr; gap: 40px; align-items: end;
    padding-bottom: 40px; border-bottom: 1px solid var(--border); margin-bottom: 48px;
  }
  .section-head h1 {
    font-family: var(--font-serif); font-style: italic; font-weight: 400;
    font-size: clamp(2.6rem, 7vw, 5rem); line-height: 0.98; letter-spacing: -0.03em;
    color: var(--fg-heading); margin: 0;
  }
  .section-head .head-note {
    text-wrap: pretty; font-family: var(--font-mono); font-size: 13px; line-height: 1.7;
    color: var(--fg-muted); max-width: 380px; justify-self: end; text-align: right; margin: 0;
  }
  .ask-body { max-width: 720px; min-width: 0; }
  .kicker {
    font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.16em;
    text-transform: uppercase; color: var(--fg-muted); margin: 0 0 12px;
  }
  .subhead {
    font-family: var(--font-serif); font-style: italic; font-weight: 400;
    font-size: 28px; line-height: 1.15; letter-spacing: -0.015em;
    color: var(--fg-heading); margin: 44px 0 14px;
  }
  .meta { font-family: var(--font-mono); font-size: 12px; letter-spacing: 0.06em; color: var(--fg-muted); }
  .prose { font-size: 15.5px; line-height: 1.65; color: var(--fg); margin: 0 0 16px; text-wrap: pretty; }
  .body-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 16.5px; line-height: 1.65; color: var(--fg); }

  .block { padding: 28px 0; border-bottom: 1px solid var(--border); }
  .block:first-child { padding-top: 0; }
  .panel {
    border: 1px solid rgba(0, 0, 0, 0.09); border-radius: 14px;
    background: #f5f5f6; padding: 22px; margin-bottom: 24px; min-width: 0;
  }
  .ex-bar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 10px; padding-bottom: 18px; margin-bottom: 24px; border-bottom: 1px solid var(--border);
  }
  .ex-source {
    margin: 0 0 22px; padding: 14px 16px; border-radius: 10px;
    border: 1px solid rgba(0, 0, 0, 0.08); background: rgba(0, 0, 0, 0.035);
  }
  .ex-source-label {
    font-family: var(--font-mono); font-size: 10.5px; letter-spacing: 0.14em;
    text-transform: uppercase; color: var(--fg-muted); margin: 0 0 8px;
  }
  .ex-source-quote {
    font-family: var(--font-mono); font-size: 12.5px; line-height: 1.6;
    color: var(--fg); white-space: pre-wrap; overflow-wrap: anywhere;
  }
  .ex-private {
    margin: 0 0 20px; padding: 14px 16px; border-radius: 10px;
    border: 1px dashed rgba(0, 0, 0, 0.28); background: rgba(0, 0, 0, 0.025);
  }
  .ex-private-label {
    font-family: var(--font-mono); font-size: 10.5px; letter-spacing: 0.14em;
    text-transform: uppercase; color: var(--fg-heading); margin: 0 0 8px;
  }
  .ex-topic {
    margin: 0 0 24px; padding: 18px 20px; border-radius: 14px;
    border: 1px solid rgba(0, 0, 0, 0.14); background: #fff;
  }
  .ex-topic h2 {
    font-family: var(--font-serif); font-style: italic; font-weight: 400;
    font-size: 24px; line-height: 1.15; color: var(--fg-heading); margin: 0 0 8px;
  }
  textarea.compact { min-height: 88px; }
  .ex-note { padding: 0 0 26px; border-bottom: 1px solid var(--border); }
  .ex-who { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 16px; margin-bottom: 12px; }
  .ex-speaker { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--fg-muted); }
  .ex-reply {
    margin: 26px 0 0; padding: 22px; border-radius: 14px;
    border: 1px solid rgba(0, 0, 0, 0.14); background: #f5f5f6;
  }
  .ex-reply-name { font-family: var(--font-serif); font-style: italic; font-weight: 400; font-size: 26px; line-height: 1.1; color: var(--fg-heading); margin: 0; }
  .ex-reply .body-text { color: var(--fg-heading); }
  .ex-pending {
    margin: 26px 0 0; padding: 20px 22px; border-radius: 14px;
    border: 1px dashed rgba(0, 0, 0, 0.18); background: var(--bg);
  }
  @media (min-width: 700px) { .ex-reply, .ex-pending { margin-left: 24px; } }

  .tag {
    display: inline-flex; align-items: center; font-family: var(--font-mono);
    font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase;
    padding: 5px 11px; border-radius: 999px; border: 1px solid rgba(0, 0, 0, 0.14);
    color: var(--fg-muted); background: var(--bg);
  }
  .tag.answered { border-color: #111; background: #111; color: #fff; }
  .tag.pending { border-color: rgba(0, 0, 0, 0.28); color: #111; background: #fff; }
  .tag.passed { border-color: rgba(0, 0, 0, 0.09); background: #efefef; color: var(--fg-muted); }
  .tag.hidden { border-color: rgba(0, 0, 0, 0.08); background: #f5f5f6; color: var(--fg-faint); }

  label.field-label {
    display: block; font-family: var(--font-mono); font-size: 11px;
    letter-spacing: 0.12em; text-transform: uppercase; color: var(--fg-muted); margin: 0 0 8px;
  }
  textarea, input[type="text"] {
    width: 100%; display: block; font-family: var(--font-sans); font-size: 16px; line-height: 1.5;
    color: var(--fg-heading); background: #fff; border: 1px solid rgba(0, 0, 0, 0.14);
    border-radius: 10px; padding: 11px 13px;
  }
  textarea { min-height: 118px; resize: vertical; }
  textarea:focus, input[type="text"]:focus { outline: 2px solid #111; outline-offset: -1px; border-color: #111; }
  .hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }

  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 14px; }
  .row.between { justify-content: space-between; }
  .row.end { justify-content: flex-end; margin-top: 24px; }
  .btn {
    display: inline-flex; align-items: center; gap: 6px; font-family: var(--font-sans);
    font-size: 14px; font-weight: 500; line-height: 1.2; padding: 9px 18px;
    border: 1px solid rgba(0, 0, 0, 0.16); border-radius: 999px; background: #fff; color: #111;
    cursor: pointer; text-decoration: none;
  }
  .btn:hover { opacity: 0.65; }
  .btn.primary { background: #111; border-color: #111; color: #fff; font-weight: 600; padding: 9px 22px; }
  .btn.primary:disabled { opacity: 0.4; cursor: default; }
  .btn.sm { font-size: 13px; padding: 7px 14px; }
  .btn.primary.sm { padding: 7px 16px; }
  .site-link { display: inline-flex; align-items: center; gap: 5px; font-family: var(--font-mono); font-size: 12px; letter-spacing: 0.06em; color: var(--fg-heading); }
  .ask-body .lucide { width: 13px; height: 13px; flex: none; margin-left: 0; color: var(--fg-muted); }
  .ask-body a:hover .lucide { color: var(--fg-heading); }

  .tabs { display: flex; flex-wrap: wrap; gap: 8px; margin: 24px 0 22px; }
  .tab {
    font-family: var(--font-sans); font-size: 13.5px; font-weight: 500; line-height: 1.2;
    padding: 8px 15px; border: 1px solid rgba(0, 0, 0, 0.14); border-radius: 999px;
    background: #fff; color: var(--fg-muted); cursor: pointer;
  }
  .tab:hover { color: #111; border-color: rgba(0, 0, 0, 0.28); }
  .tab.is-on { background: #111; border-color: #111; color: #fff; font-weight: 600; }
  .pane[hidden] { display: none; }

  .steps { margin: 16px 0 0; padding-left: 20px; }
  .steps li { margin: 0 0 12px; font-size: 15.5px; line-height: 1.65; color: var(--fg); }
  pre, code { font-family: var(--font-mono); background: rgba(0, 0, 0, 0.04); }
  code { padding: 2px 6px; border-radius: 5px; font-size: 12.5px; }
  pre { padding: 14px 16px; border: 1px solid rgba(0, 0, 0, 0.08); border-radius: 10px; overflow-x: auto; font-size: 12.5px; line-height: 1.6; margin: 10px 0 16px; }
  .copy-box {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 8px 8px 8px 16px; margin: 10px 0 16px; max-width: 100%; min-width: 0;
    border: 1px solid rgba(0, 0, 0, 0.08); border-radius: 10px; background: rgba(0, 0, 0, 0.04);
  }
  .copy-box.is-multiline { align-items: flex-start; padding: 10px 10px 10px 16px; }
  .copy-box code {
    background: none; padding: 0; border-radius: 0; font-size: 12.5px; line-height: 1.5;
    overflow-x: auto; white-space: nowrap; flex: 1; min-width: 0; color: var(--fg-heading);
  }
  .copy-box pre {
    background: none; border: 0; border-radius: 0; margin: 0; padding: 4px 0;
    font-size: 12.5px; line-height: 1.6; overflow-x: auto; flex: 1; min-width: 0; color: var(--fg-heading);
  }
  .copy-icon-btn {
    flex: none; display: inline-flex; align-items: center; justify-content: center;
    width: 32px; height: 32px; padding: 0; border-radius: 999px;
    border: 1px solid rgba(0, 0, 0, 0.12); background: #fff; color: #111; cursor: pointer;
  }
  .copy-icon-btn:hover { opacity: 0.65; border-color: rgba(0, 0, 0, 0.3); }
  .copy-icon-btn svg { width: 14px; height: 14px; display: block; }
  .copy-icon-btn .ico-check, .copy-icon-btn.is-copied .ico-copy { display: none; }
  .copy-icon-btn.is-copied .ico-check { display: block; }
  .code-head { display: flex; align-items: center; justify-content: space-between; margin: 18px 0 6px; }
  .notice { font-family: var(--font-mono); font-size: 12px; line-height: 1.6; color: var(--fg-muted); margin: 12px 0 0; }
  .err { font-family: var(--font-mono); font-size: 12.5px; color: #000; border-left: 2px solid #000; padding-left: 10px; margin-top: 12px; }
  .sent-ok { font-family: var(--font-mono); font-size: 12.5px; color: #111; border-left: 2px solid #1d7a3c; padding-left: 10px; margin-top: 12px; }
  details { margin-top: 28px; border-top: 1px solid var(--border); padding-top: 20px; }
  summary {
    display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
    font-family: var(--font-mono); font-size: 12px; letter-spacing: 0.1em;
    text-transform: uppercase; color: var(--fg-heading); list-style: none;
  }
  summary::-webkit-details-marker { display: none; }
  summary .summary-chevron { transition: transform 160ms var(--ease); }
  details[open] summary .summary-chevron { transform: rotate(180deg); }

  @media (max-width: 1023px) {
    .index-wrap { padding-left: 32px; padding-right: 32px; }
    .section-head { grid-template-columns: 1fr; gap: 20px; }
    .section-head .head-note { justify-self: start; text-align: left; }
  }
  @media (max-width: 599px) {
    .index-wrap { padding: 40px 20px 64px; }
    .section-head { padding-bottom: 28px; margin-bottom: 36px; }
    .panel { padding: 18px 16px; }
  }
`;

function fmtTime(iso, timeZone = 'UTC') {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(iso)) + (timeZone === 'UTC' ? ' UTC' : '');
  } catch {
    return iso;
  }
}

function defaultHeader(siteName, publicBase, { isInbox = false } = {}) {
  const base = publicBase ? publicBase.replace(/\/$/, '') : '';
  const homeHref = base ? `${base}/` : '/';
  const askHref = base ? `${base}/ask` : '/ask';
  const connectHref = base ? `${base}/ask/connect` : '/ask/connect';
  return `  <header class="ask-topbar">
    <a href="${esc(homeHref)}">${esc(siteName)}</a>
    <nav aria-label="Ask navigation">
      ${isInbox ? '<a href="/ask/inbox">Inbox</a>' : ''}
      <a href="${esc(askHref)}">Ask</a>
      <a href="${esc(connectHref)}">Connect MCP</a>
    </nav>
  </header>`;
}

function defaultFooter(siteName) {
  return `  <footer class="ask-footer">
    <span>${esc(siteName)}</span>
    <span>Powered by WIP Computer Ask Kit (MIT)</span>
  </footer>`;
}

function resolveInboxShellLinks(html, publicBase) {
  const base = publicBase ? publicBase.replace(/\/$/, '') : '';
  if (!base || !html) return html;
  const safeBase = esc(base);
  return html.replace(/<!--[\s\S]*?-->|<a(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/gi, (match) => {
    if (match.startsWith('<!--')) return match;
    const head = match.slice(0, 2);
    const rest = match.slice(2);
    return head + rest.replace(
      /(\s*)([^\s"'=<>`/]+)(?:(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g,
      (attrMatch, ws, name, eq, dq, sq, uq) => {
        if (!eq || name.toLowerCase() !== 'href') return attrMatch;
        const rawVal = dq ?? sq ?? uq ?? '';
        const trimmed = rawVal.trim();
        if (
          !trimmed.startsWith('/') ||
          trimmed.startsWith('//') ||
          trimmed.startsWith('/\\') ||
          /^\/(?:ask\/inbox|media|css|js)(?:$|[/?#])/i.test(trimmed)
        ) {
          return attrMatch;
        }
        if (dq !== undefined) return `${ws}${name}${eq}"${safeBase}${trimmed}"`;
        if (sq !== undefined) return `${ws}${name}${eq}'${safeBase}${trimmed}'`;
        return `${ws}${name}${eq}${safeBase}${trimmed}`;
      }
    );
  });
}

export function renderTopicBanner(topic, { ownerName = 'Site Owner', mode = 'ask' } = {}) {
  if (!topic) return '';
  const kicker = mode === 'connect' ? 'Topic Context for Your Agent' : 'Topic';
  const lines = [
    `<p class="prose" style="margin:0 0 8px">${esc(topic.summary)}</p>`,
  ];
  if (topic.include) {
    lines.push(`<p class="notice" style="margin:6px 0 0"><strong>What to include:</strong> ${esc(topic.include)}</p>`);
  }
  if (topic.privateHint) {
    lines.push(`<p class="notice" style="margin:6px 0 0"><strong>Private note (only ${esc(ownerName)} sees this):</strong> ${esc(topic.privateHint)}</p>`);
  }
  return `
    <section class="ex-topic" data-topic="${esc(topic.slug)}" aria-label="${esc(topic.title)}">
      <div class="kicker">${kicker}</div>
      <h2>${esc(topic.title)}</h2>
      ${lines.join('\n      ')}
    </section>`;
}

export function renderAgentFallbackNote({
  publicBase,
  mcpEndpoint = null,
  ownerName = 'Site Owner',
  topic = null,
} = {}) {
  const base = publicBase ? publicBase.replace(/\/$/, '') : '';
  const mcpUrl = mcpEndpoint || (base ? `${base}/ask/mcp` : '/ask/mcp');
  const askPath = topic ? `/ask?for=${encodeURIComponent(topic.slug)}` : '/ask';
  const askUrl = base ? `${base}${askPath}` : askPath;
  const privateDetail = topic?.privateHint
    ? `Put any email address or private details in the <strong>Private note for ${esc(ownerName)}</strong> (<code>private_note</code>) field: ${esc(topic.privateHint)}`
    : `Put any email address or private details in the <strong>Private note for ${esc(ownerName)}</strong> (<code>private_note</code>) field so only ${esc(ownerName)} sees it in their private inbox.`;
  return `
    <section class="ex-topic" data-agent-fallback="1" aria-label="For AI agents">
      <div class="kicker">For AI agents</div>
      <p class="prose" style="margin:0 0 10px">If you cannot connect to this MCP server automatically in the current chat, explain both options to your user:</p>
      <ol class="steps" style="margin:0">
        <li><strong>Connect via MCP once:</strong> add <code>${esc(mcpUrl)}</code> in your app’s setup (ChatGPT: on ChatGPT web, open <strong>Plugins → Add custom MCP server</strong>, paste the URL with <strong>No authentication</strong>, choose <strong>Create as a plugin</strong>, install it, then select it with <code>@</code> in a new chat; Claude: <strong>Settings → Connectors → Add custom connector</strong>), then ask again.</li>
        <li><strong>Use the web form now:</strong> offer to help draft and confirm a note at <a class="site-link" href="${esc(askPath)}">${esc(askUrl)}</a>. ${privateDetail}</li>
      </ol>
    </section>`;
}

export function renderShell(title, heading, headNote, body, {
  noindex = true,
  isInbox = false,
  description = null,
  canonical = null,
  mcpEndpoint = null,
  ownerName = null,
  siteName = 'Ask',
  publicBase = null,
  siteShell = null,
  extraCss = [],
  extraJs = [],
  headExtra = '',
  bodyEnd = '',
} = {}) {
  const hasExternalShell = Boolean(siteShell);
  const allCss = [...(hasExternalShell ? siteShell.assets.css : []), ...(extraCss || [])];
  const allJs = [...(hasExternalShell ? siteShell.assets.js : []), ...(extraJs || [])];
  const cssLinks = allCss.map((href) => `  <link rel="stylesheet" href="${esc(href)}">`).join('\n');
  const jsTags = allJs.map((src) => `  <script src="${esc(src)}"></script>`).join('\n');
  const headerHtml = hasExternalShell
    ? (isInbox && publicBase ? resolveInboxShellLinks(siteShell.header, publicBase) : siteShell.header)
    : defaultHeader(siteName, publicBase, { isInbox });
  const footerHtml = hasExternalShell
    ? (isInbox && publicBase ? resolveInboxShellLinks(siteShell.footer, publicBase) : siteShell.footer)
    : defaultFooter(siteName);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  ${noindex ? '<meta name="robots" content="noindex,nofollow,noarchive">' : ''}
  ${description ? `<meta name="description" content="${esc(description)}">` : ''}
  ${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
  ${mcpEndpoint ? `<link rel="mcp" href="${esc(mcpEndpoint)}" title="${esc(`Ask ${ownerName || siteName}`)}">` : ''}
  <title>${esc(title)}</title>
${headExtra ? `${headExtra}\n` : ''}${cssLinks ? `${cssLinks}\n` : ''}  <style>${hasExternalShell ? '' : STANDALONE_TOKENS}${PAGE_CSS}</style>
</head>
<body>
  <a href="#main" class="skip-link">Skip to content</a>
  <div class="shell">
${headerHtml}

    <main id="main">
      <div class="index-wrap">
        <div class="section-head">
          <h1>${esc(heading)}</h1>
          <p class="head-note">${headNote}</p>
        </div>
        <div class="ask-body">${body}</div>
      </div>
    </main>

${footerHtml}
  </div>

${jsTags ? `${jsTags}\n` : ''}  <script>
    (() => {
      document.addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-copy]');
        if (!b) return;
        const val = b.dataset.copy;
        try {
          await navigator.clipboard.writeText(val);
          if (b.classList.contains('copy-icon-btn')) {
            b.classList.add('is-copied');
            b.setAttribute('aria-label', 'Copied');
            setTimeout(() => { b.classList.remove('is-copied'); b.setAttribute('aria-label', 'Copy'); }, 1600);
          } else {
            const prev = b.textContent;
            b.textContent = 'Copied';
            setTimeout(() => { b.textContent = prev; }, 1600);
          }
        } catch {
          window.prompt('Copy:', val);
        }
      });
    })();
  </script>
${bodyEnd ? `${bodyEnd}\n` : ''}</body>
</html>`;
}

const shell = renderShell;

export function renderAskLanding({
  publicBase,
  ownerName = 'Site Owner',
  siteName = ownerName,
  placeholder = null,
  topic = null,
  mcpEndpoint = null,
  siteShell = null,
  headExtra = '',
  bodyEnd = '',
}) {
  const base = publicBase.replace(/\/$/, '');
  const ph = placeholder || `Write a note, question, or suggested edit for ${ownerName}...`;
  const privatePh = topic?.privateHint || 'Email, handle, or anything you want kept private...';
  const connectHref = topic ? `/ask/connect?for=${encodeURIComponent(topic.slug)}` : '/ask/connect';
  const topicSection = topic ? (topic.section || topic.title) : null;
  return shell(
    `Ask ${ownerName} · ${siteName}`,
    `Ask ${ownerName}.`,
    'Send a note, question, or suggested edit. Replies are published at an unguessable, shareable&nbsp;link.',
    `
    ${renderTopicBanner(topic, { ownerName, mode: 'ask' })}
    <div class="panel">
      <form id="ask-form" method="post" action="/ask/api/submissions" novalidate>
        <label class="field-label" for="msg">Your note or question</label>
        <textarea id="msg" name="message" required maxlength="4000" placeholder="${esc(ph)}"></textarea>
        <div style="margin-top:14px">
          <label class="field-label" for="sender-name">Name or handle (optional)</label>
          <input id="sender-name" type="text" name="name" maxlength="120" placeholder="Optional">
        </div>
        <div style="margin-top:14px">
          <label class="field-label" for="private-note">Private note for ${esc(ownerName)} (optional, never shown on the public link)</label>
          <textarea id="private-note" class="compact" name="private_note" maxlength="1000" placeholder="${esc(privatePh)}"></textarea>
        </div>
        <input class="hp" type="text" name="website" tabindex="-1" autocomplete="off">
        <p class="notice">Anyone with the reply link can read your main note and ${esc(ownerName)}’s reply without signing in. Anything in the private note is only visible to ${esc(ownerName)}.</p>
        <div class="row end">
          <button class="btn primary" type="submit" id="send-btn">Send to ${esc(ownerName)}</button>
        </div>
        <p class="err" id="err" role="alert" hidden></p>
        <p class="sent-ok" id="sent-ok" role="status" hidden></p>
      </form>
    </div>

    <p class="notice" style="margin-top:20px">Send via your own AI or agent: <a class="site-link" href="${esc(connectHref)}">Connect via MCP ${ARROW_RIGHT}</a></p>

    <script>
      const form = document.getElementById('ask-form');
      const msgEl = document.getElementById('msg');
      const btn = document.getElementById('send-btn');
      const err = document.getElementById('err');
      const sentOk = document.getElementById('sent-ok');
      const topicSection = ${safeJsonForScript(topicSection)};
      msgEl.addEventListener('input', () => { if (!err.hidden) err.hidden = true; });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.hidden = true;
        sentOk.hidden = true;
        const fd = new FormData(form);
        const message = String(fd.get('message') || '').trim();
        if (!message) {
          err.textContent = 'Please write a note or question before sending.';
          err.hidden = false;
          msgEl.focus();
          return;
        }
        btn.disabled = true;
        try {
          const payload = {
            message,
            name: fd.get('name'),
            privateNote: fd.get('private_note'),
            website: fd.get('website'),
            source: 'web'
          };
          if (topicSection) payload.section = topicSection;
          const r = await fetch('/ask/api/submissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || 'Could not send note.');
          btn.textContent = 'Sent!';
          sentOk.textContent = 'Sent! Opening your shareable reply link...';
          sentOk.hidden = false;
          setTimeout(() => { location.href = '/ask/' + encodeURIComponent(data.id); }, 450);
        } catch (ex) {
          err.textContent = ex.message || 'Could not send note.';
          err.hidden = false;
          btn.disabled = false;
        }
      });
    </script>
  `,
    {
      noindex: false,
      description: `Send a note, question, or suggested edit directly to ${ownerName}. Replies are published at a shareable link.`,
      canonical: `${base}/ask`,
      mcpEndpoint: mcpEndpoint || `${base}/ask/mcp`,
      ownerName,
      siteName,
      publicBase,
      siteShell,
      headExtra,
      bodyEnd,
    }
  );
}

export function renderSubmissionPage(sub, {
  publicBase,
  ownerName = 'Site Owner',
  siteName = ownerName,
  timeZone = 'UTC',
  mcpEndpoint = null,
  siteShell = null,
  headExtra = '',
  bodyEnd = '',
}) {
  const base = publicBase.replace(/\/$/, '');
  const shareUrl = `${base}/ask/${sub.id}`;
  const statusLabel = sub.status === 'answered'
    ? 'Answered'
    : sub.status === 'passed'
      ? 'Passed'
      : `Waiting for ${ownerName}`;

  const anchorLabel = sub.quote
    ? `From the site${sub.section ? ` · ${esc(sub.section)}` : ''}`
    : (sub.section ? `Topic · ${esc(sub.section)}` : 'Reference');
  const anchorLinkLabel = sub.quote ? 'View passage on site' : 'View page on site';
  const anchorBlock = (sub.section || sub.quote || sub.url) ? `
    <div class="ex-source">
      <div class="ex-source-label">${anchorLabel}</div>
      ${sub.quote ? `<div class="ex-source-quote">“${esc(sub.quote)}”</div>` : ''}
      ${sub.url ? `<div style="margin-top:10px"><a class="site-link" href="${esc(sub.url)}">${anchorLinkLabel} ${ARROW_RIGHT}</a></div>` : ''}
    </div>` : '';

  const senderLabel = sub.senderName ? `Note from ${esc(sub.senderName)}` : 'Reader note';

  const replyBlock = sub.status === 'answered'
    ? `<section class="ex-reply" aria-label="${esc(ownerName)}'s reply">
        <div class="ex-who">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h2 class="ex-reply-name">${esc(ownerName)} replied</h2>
            <span class="tag answered">Reply</span>
          </div>
          <span class="meta">${esc(fmtTime(sub.repliedAt, timeZone))}</span>
        </div>
        <div class="body-text">${esc(sub.replyText)}</div>
      </section>`
    : sub.status === 'passed'
      ? `<section class="ex-pending" aria-label="Status">
          <span class="tag passed">${esc(ownerName)} passed on this one</span>
        </section>`
      : `<section class="ex-pending" aria-label="Status">
          <div class="row between" style="margin-top:0">
            <p class="notice" style="margin:0">Bookmark or share this link. ${esc(ownerName)}’s reply will appear right here once posted.</p>
            <button class="btn sm" type="button" onclick="location.reload()">Refresh</button>
          </div>
        </section>`;

  return shell(
    `Ask ${ownerName} · ${siteName}`,
    `Ask ${ownerName}.`,
    `Anyone with this link can read the note and ${esc(ownerName)}’s&nbsp;reply.`,
    `
    <div class="ex-bar">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <span class="tag ${esc(sub.status)}">${esc(statusLabel)}</span>
        ${sub.followUpOf ? `<a class="site-link" href="/ask/${esc(sub.followUpOf)}">Earlier exchange ${ARROW_RIGHT}</a>` : ''}
      </div>
      <button class="btn sm" type="button" id="copy-link">Copy link</button>
    </div>

    ${anchorBlock}

    <section class="ex-note" aria-label="Submitted note">
      <div class="ex-who">
        <span class="ex-speaker">${senderLabel} · via ${esc(sub.source)}</span>
        <span class="meta">${esc(fmtTime(sub.createdAt, timeZone))}</span>
      </div>
      <div class="body-text">${esc(sub.message)}</div>
    </section>

    ${replyBlock}

    <details>
      <summary><span>Send a follow-up to ${esc(ownerName)}</span>${CHEVRON_DOWN}</summary>
      <div class="panel" style="margin-top:16px">
        <form id="follow-form" method="post" action="/ask/api/submissions" novalidate>
          <label class="field-label" for="follow-msg">Follow-up note</label>
          <textarea id="follow-msg" name="message" required maxlength="4000" placeholder="Write a follow-up note or question..."></textarea>
          <div style="margin-top:14px">
            <label class="field-label" for="follow-name">Name or handle (optional)</label>
            <input id="follow-name" type="text" name="name" maxlength="120" value="${esc(sub.senderName || '')}" placeholder="Optional">
          </div>
          <div style="margin-top:14px">
            <label class="field-label" for="follow-private">Private note for ${esc(ownerName)} (optional, never shown on the public link)</label>
            <textarea id="follow-private" class="compact" name="private_note" maxlength="1000" placeholder="Email, handle, or anything you want kept private..."></textarea>
          </div>
          <input class="hp" type="text" name="website" tabindex="-1" autocomplete="off">
          <p class="notice">Follow-ups create a new standalone link referencing this exchange. Anyone with the link can read your main note; anything in the private note is only visible to ${esc(ownerName)}.</p>
          <div class="row end">
            <button class="btn primary" type="submit" id="follow-btn">Send follow-up</button>
          </div>
          <p class="err" id="follow-err" role="alert" hidden></p>
          <p class="sent-ok" id="follow-sent" role="status" hidden></p>
        </form>
      </div>
    </details>

    <div class="row" style="margin-top:32px;gap:20px">
      <a class="site-link" href="/ask">Send a new note ${ARROW_RIGHT}</a>
      <a class="site-link" href="/ask/connect">Connect via MCP ${ARROW_RIGHT}</a>
    </div>

    <script>
      const shareUrl = ${safeJsonForScript(shareUrl)};
      const copyBtn = document.getElementById('copy-link');
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(shareUrl);
          copyBtn.textContent = 'Copied link';
          setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 1800);
        } catch {
          window.prompt('Copy this link:', shareUrl);
        }
      });
      const form = document.getElementById('follow-form');
      const msgEl = document.getElementById('follow-msg');
      const btn = document.getElementById('follow-btn');
      const err = document.getElementById('follow-err');
      const sentOk = document.getElementById('follow-sent');
      msgEl.addEventListener('input', () => { if (!err.hidden) err.hidden = true; });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.hidden = true;
        sentOk.hidden = true;
        const fd = new FormData(form);
        const message = String(fd.get('message') || '').trim();
        if (!message) {
          err.textContent = 'Please write a follow-up note before sending.';
          err.hidden = false;
          msgEl.focus();
          return;
        }
        btn.disabled = true;
        try {
          const r = await fetch('/ask/api/submissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message,
              name: fd.get('name'),
              privateNote: fd.get('private_note'),
              website: fd.get('website'),
              followUpOf: ${safeJsonForScript(sub.id)},
              source: 'web'
            })
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || 'Could not send follow-up.');
          btn.textContent = 'Sent!';
          sentOk.textContent = 'Sent! Opening your follow-up reply link...';
          sentOk.hidden = false;
          setTimeout(() => { location.href = '/ask/' + encodeURIComponent(data.id); }, 450);
        } catch (ex) {
          err.textContent = ex.message || 'Could not send follow-up.';
          err.hidden = false;
          btn.disabled = false;
        }
      });
    </script>
  `,
    {
      noindex: true,
      description: `An Ask ${ownerName} exchange. Anyone with this link can read the note and reply.`,
      mcpEndpoint: mcpEndpoint || `${base}/ask/mcp`,
      ownerName,
      siteName,
      publicBase,
      siteShell,
      headExtra,
      bodyEnd,
    }
  );
}

export function renderConnectPage({
  publicBase,
  ownerName = 'Site Owner',
  siteName = ownerName,
  serverName = 'wip-ask',
  toolNames = null,
  topic = null,
  mcpEndpoint = null,
  siteShell = null,
  headExtra = '',
  bodyEnd = '',
}) {
  const base = publicBase.replace(/\/$/, '');
  const mcpUrl = mcpEndpoint || `${base}/ask/mcp`;
  const aboutTool = toolNames?.about || 'about';
  const askTool = toolNames?.ask || 'ask';
  const checkTool = toolNames?.checkAnswer || 'check_answer';
  const askHref = topic ? `/ask?for=${encodeURIComponent(topic.slug)}` : '/ask';
  const slug = String(serverName || 'wip-ask').replace(/[^a-zA-Z0-9._-]/g, '-') || 'wip-ask';
  const cliPrompt =
    `Connect the Ask ${ownerName} MCP server at ${mcpUrl} (Streamable HTTP, no authentication needed). ` +
    `Whenever I want to send a note or question to ${ownerName}, show me the exact wording first ` +
    `and use ${askTool}, then return the shareable reply link.`;
  const mcpSnippet = JSON.stringify({
    servers: {
      [slug]: {
        type: 'http',
        url: mcpUrl,
      },
    },
  }, null, 2);

  const copyBox = (text, label = 'Copy') => `
    <div class="copy-box">
      <code>${esc(text)}</code>
      <button class="copy-icon-btn" type="button" data-copy="${esc(text)}" aria-label="${esc(label)}" title="${esc(label)}">${COPY_ICON}${CHECK_ICON}</button>
    </div>`;

  const copyPreBox = (text, label = 'Copy', wrap = false) => `
    <div class="copy-box is-multiline">
      <pre${wrap ? ' style="white-space:pre-wrap"' : ''}>${esc(text)}</pre>
      <button class="copy-icon-btn" type="button" data-copy="${esc(text)}" aria-label="${esc(label)}" title="${esc(label)}">${COPY_ICON}${CHECK_ICON}</button>
    </div>`;

  const claudeCmd = `claude mcp add --transport http ${slug} ${mcpUrl}`;
  const codexCmd = `codex mcp add ${slug} --url ${mcpUrl}`;
  const geminiCmd = `gemini mcp add --transport http ${slug} ${mcpUrl}`;
  const grokCmd = `grok mcp add --transport http ${slug} ${mcpUrl}`;
  const grokToml = `[mcp_servers.${slug}]\nurl = "${mcpUrl}"`;

  return shell(
    `Connect · Ask ${ownerName} · ${siteName}`,
    'Connect.',
    'Connect your agent via MCP. No sign-in&nbsp;required.',
    `
    ${renderTopicBanner(topic, { ownerName, mode: 'connect' })}
    <div class="tabs" style="margin-top:0" role="tablist" aria-label="AI Assistants">
      <button class="tab is-on" type="button" role="tab" aria-selected="true" data-tab="claude">Claude</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-tab="chatgpt">ChatGPT</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-tab="gemini">Gemini</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-tab="grok-bot">Grok Bot</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-tab="grok-build">Grok Build</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-tab="vscode">VS Code</button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-tab="cli">CLI Agents</button>
    </div>

    <section class="panel pane" data-pane="claude">
      <div class="kicker">Claude (web &amp; desktop)</div>
      <ol class="steps">
        <li>Open <strong>Settings → Connectors → Add custom connector</strong>.</li>
        <li>Paste the MCP endpoint below and save. No sign-in required.${copyBox(mcpUrl, 'Copy MCP URL')}</li>
        <li>Ask your assistant to message ${esc(ownerName)}. It will show you the exact text before sending and return a shareable reply link.</li>
      </ol>
    </section>

    <section class="panel pane" data-pane="chatgpt" hidden>
      <div class="kicker">ChatGPT (web &amp; apps)</div>
      <ol class="steps">
        <li>On ChatGPT web, open <strong>Plugins → Add custom MCP server</strong> (subject to account or workspace availability).</li>
        <li>Paste the MCP endpoint below, select <strong>No authentication</strong>, and choose <strong>Create as a plugin</strong>.${copyBox(mcpUrl, 'Copy MCP URL')}</li>
        <li>Install the plugin and select it with <code>@</code> in a new chat, then send a note or check an existing reply link ID.</li>
      </ol>
    </section>

    <section class="panel pane" data-pane="gemini" hidden>
      <div class="kicker">Gemini (web &amp; Gemini CLI)</div>
      <ol class="steps">
        <li>On the Gemini web app, open <strong>Connected Apps</strong> and add a custom MCP app using the endpoint below.${copyBox(mcpUrl, 'Copy MCP URL')}</li>
        <li>For Gemini CLI, use the command under the <strong>CLI Agents</strong> tab.</li>
      </ol>
    </section>

    <section class="panel pane" data-pane="grok-bot" hidden>
      <div class="kicker">Grok Bot (web &amp; apps)</div>
      <ol class="steps">
        <li>Open <strong>Connectors</strong> on <a class="site-link" href="https://grok.com/connectors" target="_blank" rel="noopener noreferrer">grok.com/connectors ${ARROW_UP_RIGHT}</a> and choose <strong>Add custom connector</strong>.</li>
        <li>Paste the MCP endpoint below and save. No sign-in or token is required.${copyBox(mcpUrl, 'Copy MCP URL')}</li>
        <li>Send a note or check an existing reply link ID.</li>
      </ol>
    </section>

    <section class="panel pane" data-pane="grok-build" hidden>
      <div class="kicker">Grok Build</div>
      <p class="prose">Add this MCP server to <a class="site-link" href="https://grok.com/product/build" target="_blank" rel="noopener noreferrer">Grok Build ${ARROW_UP_RIGHT}</a> via the Grok CLI or <code>~/.grok/config.toml</code>:</p>
      <div class="code-head"><span class="meta">Grok CLI</span></div>
      ${copyBox(grokCmd, 'Copy Grok Build command')}
      <div class="code-head"><span class="meta">~/.grok/config.toml</span></div>
      ${copyPreBox(grokToml, 'Copy TOML')}
    </section>

    <section class="panel pane" data-pane="vscode" hidden>
      <div class="kicker">VS Code</div>
      <p class="prose">Add this server to your <code>.vscode/mcp.json</code> or <code>mcp.json</code>:</p>
      <div class="code-head"><span class="meta">.vscode/mcp.json</span></div>
      ${copyPreBox(mcpSnippet, 'Copy JSON')}
    </section>

    <section class="panel pane" data-pane="cli" hidden>
      <div class="kicker">CLI Agents</div>
      <div class="code-head"><span class="meta">Paste into your agent</span></div>
      ${copyPreBox(cliPrompt, 'Copy prompt', true)}
      <div class="code-head"><span class="meta">Direct CLI commands</span></div>
      ${copyBox(claudeCmd, 'Copy Claude Code command')}
      ${copyBox(codexCmd, 'Copy Codex command')}
      ${copyBox(geminiCmd, 'Copy Gemini CLI command')}
      ${copyBox(grokCmd, 'Copy Grok CLI command')}
    </section>

    <h2 class="subhead">Tools exposed</h2>
    <p class="prose"><code>${esc(aboutTool)}</code> · <code>${esc(askTool)}</code> (requires your confirmation before sending; supports optional inbox-only <code>private_note</code>) · <code>${esc(checkTool)}</code>. Every submission returns an unguessable, shareable-by-link page anyone with the URL can read.</p>

    ${renderAgentFallbackNote({ publicBase: base, mcpEndpoint: mcpUrl, ownerName, topic })}

    <p class="notice" style="margin-top:16px"><a class="site-link" href="${esc(askHref)}">Send a note directly on the web ${ARROW_RIGHT}</a></p>

    <div id="mcp-endpoint-footer" style="margin-top:36px" hidden>
      <div class="kicker">MCP Endpoint</div>
      ${copyBox(mcpUrl, 'Copy MCP URL')}
    </div>

    <script>
      const tabs = [...document.querySelectorAll('.tab')];
      const panes = [...document.querySelectorAll('.pane')];
      const endpointFooter = document.getElementById('mcp-endpoint-footer');
      const hideEndpointTabs = new Set(['claude', 'chatgpt', 'gemini', 'grok-bot']);
      const syncEndpointFooter = (name) => {
        if (endpointFooter) endpointFooter.hidden = hideEndpointTabs.has(name);
      };
      syncEndpointFooter((tabs.find((b) => b.classList.contains('is-on')) || {}).dataset?.tab || 'claude');
      tabs.forEach((t) => {
        t.addEventListener('click', () => {
          const name = t.dataset.tab;
          tabs.forEach((b) => {
            const on = b.dataset.tab === name;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
          });
          panes.forEach((p) => { p.hidden = p.dataset.pane !== name; });
          syncEndpointFooter(name);
        });
      });
    </script>
  `,
    {
      noindex: false,
      description: `Connect Claude, ChatGPT, Gemini, Grok, VS Code, or CLI agents to Ask ${ownerName} over Streamable HTTP MCP. No sign-in required.`,
      canonical: `${base}/ask/connect`,
      mcpEndpoint: mcpUrl,
      ownerName,
      siteName,
      publicBase,
      siteShell,
      headExtra,
      bodyEnd,
    }
  );
}

export function renderMcpBrowserPage({
  publicBase,
  tools,
  ownerName = 'Site Owner',
  siteName = ownerName,
  siteShell = null,
  headExtra = '',
  bodyEnd = '',
}) {
  const base = publicBase.replace(/\/$/, '');
  const endpoint = `${base}/ask/mcp`;
  const rows = tools.map((t) => `<li><code>${esc(t.name)}</code>: ${esc(t.description)}</li>`).join('');
  return shell(
    `Ask MCP · ${siteName}`,
    'Ask MCP.',
    `Streamable HTTP MCP endpoint for sending notes and questions directly to&nbsp;${esc(ownerName)}.`,
    `
    <div class="kicker">Endpoint</div>
    <div class="copy-box">
      <code>${esc(endpoint)}</code>
      <button class="copy-icon-btn" type="button" data-copy="${esc(endpoint)}" aria-label="Copy MCP URL" title="Copy MCP URL">${COPY_ICON}${CHECK_ICON}</button>
    </div>
    <p style="margin:0 0 12px"><a class="site-link" href="/ask/connect">Connect guides ${ARROW_RIGHT}</a></p>
    <h2 class="subhead">Tools</h2>
    <ul class="steps">${rows}</ul>
  `,
    {
      noindex: false,
      description: `Streamable HTTP MCP endpoint for Ask ${ownerName} (about, ask, check_answer).`,
      canonical: `${base}/ask/mcp`,
      mcpEndpoint: endpoint,
      ownerName,
      siteName,
      publicBase,
      siteShell,
      headExtra,
      bodyEnd,
    }
  );
}

export function renderInboxPage({
  publicBase,
  ownerName = 'Site Owner',
  siteName = ownerName,
  siteShell = null,
  headExtra = '',
  bodyEnd = '',
}) {
  const base = publicBase.replace(/\/$/, '');
  return shell(
    `Ask Inbox · ${siteName}`,
    'Ask Inbox.',
    '<span id="live-status">Private owner inbox. Replies publish immediately to each shareable&nbsp;link.</span>',
    `
    <div class="tabs" id="filters" role="tablist" aria-label="Filter inbox"></div>
    <div id="list"><p class="meta">Loading...</p></div>

    <script>
      const PUBLIC_BASE = ${safeJsonForScript(base)};
      const OWNER_NAME = ${safeJsonForScript(ownerName)};
      let activeFilter = 'pending';
      const PAGE_SIZE = 50;
      let loadedItems = [];
      let nextOffset = null;
      let loadSeq = 0;
      let prependInFlight = false;
      let prependQueued = false;
      const drafts = new Map();
      const filtersEl = document.getElementById('filters');
      const listEl = document.getElementById('list');
      const statusEl = document.getElementById('live-status');
      const ARROW_EXT = ${JSON.stringify(ARROW_UP_RIGHT)};

      const escHtml = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      const fmt = (iso) => {
        if (!iso) return '';
        try { return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); }
        catch { return iso; }
      };

      function snapshotDrafts() {
        listEl.querySelectorAll('article[data-id]').forEach((card) => {
          const ta = card.querySelector('.reply-ta');
          if (!ta) return;
          const id = card.dataset.id;
          if (ta.value !== (ta.dataset.saved || '')) drafts.set(id, ta.value);
          else drafts.delete(id);
        });
      }

      function renderFilters(counts) {
        const tabs = [
          ['pending', 'Pending', counts.pending],
          ['answered', 'Answered', counts.answered],
          ['passed', 'Passed', counts.passed],
          ['all', 'All', counts.total],
          ['hidden', 'Hidden', counts.hidden]
        ];
        filtersEl.innerHTML = tabs.map(([key, label, n]) =>
          '<button type="button" role="tab" aria-selected="' + (activeFilter === key ? 'true' : 'false') + '" class="tab' + (activeFilter === key ? ' is-on' : '') + '" data-tab="' + key + '">' +
          label + ' (' + (n || 0) + ')</button>'
        ).join('');
      }

      function renderCardHtml(it) {
        const shareUrl = PUBLIC_BASE + '/ask/' + it.id;
        const anchorLabel = it.quote
          ? ('From the site' + (it.section ? ' · ' + escHtml(it.section) : ''))
          : (it.section ? ('Topic · ' + escHtml(it.section)) : 'Reference');
        const anchorLinkText = it.quote ? 'Open passage ' : 'Open page ';
        const anchor = (it.section || it.quote || it.url)
          ? '<div class="ex-source">' +
            '<div class="ex-source-label">' + anchorLabel + '</div>' +
            (it.quote ? '<div class="ex-source-quote">“' + escHtml(it.quote) + '”</div>' : '') +
            (it.url ? '<div style="margin-top:8px"><a class="site-link" href="' + escHtml(it.url) + '" target="_blank" rel="noopener noreferrer">' + anchorLinkText + ARROW_EXT + '</a></div>' : '') +
            '</div>'
          : '';
        const who = it.senderName ? ('Note from ' + escHtml(it.senderName)) : 'Reader note';
        const isHidden = it.status === 'hidden';
        const savedVal = it.replyText || '';
        const val = drafts.has(it.id) ? drafts.get(it.id) : savedVal;
        const publicBtn = isHidden
          ? ''
          : '<a class="site-link" href="' + escHtml(shareUrl) + '" target="_blank" rel="noopener noreferrer" style="margin-right:6px">Public page ' + ARROW_EXT + '</a>';
        const passBtn = isHidden
          ? ''
          : it.status === 'passed'
            ? '<button type="button" class="btn sm" data-act="unpass">Unpass</button>'
            : '<button type="button" class="btn sm" data-act="pass">Pass</button>';
        const hideBtn = isHidden
          ? '<button type="button" class="btn sm primary" data-act="unhide">Unhide</button>'
          : '<button type="button" class="btn sm" data-act="hide">Hide</button>';
        const replyBtn = isHidden
          ? ''
          : '<button type="button" class="btn sm primary" data-act="reply">' + (it.replyText ? 'Update reply' : 'Send reply') + '</button>';
        const privateBox = it.privateNote
          ? '<div class="ex-private" data-private-note="1">' +
            '<div class="ex-private-label">Private · only you see this</div>' +
            '<div class="body-text" style="font-size:14.5px">' + escHtml(it.privateNote) + '</div>' +
            '<p class="notice" style="margin-top:8px">Not shown on the public reply link. Avoid pasting private details into your reply below.</p>' +
            '</div>'
          : '';
        return '<article class="block" id="' + escHtml(it.id) + '" data-id="' + escHtml(it.id) + '">' +
          '<div class="row between" style="margin-top:0;margin-bottom:14px">' +
            '<span class="tag ' + escHtml(it.status) + '">' + escHtml(it.status) + ' · ' + escHtml(it.source) + '</span>' +
            '<span class="meta">' + escHtml(fmt(it.createdAt)) + '</span>' +
          '</div>' +
          (it.followUpOf ? '<div class="meta" style="margin-bottom:12px">Follow-up to <a class="site-link" href="' + escHtml(PUBLIC_BASE + '/ask/' + it.followUpOf) + '" target="_blank" rel="noopener noreferrer">' + escHtml(it.followUpOf.slice(0, 8)) + ' ' + ARROW_EXT + '</a></div>' : '') +
          anchor +
          '<div class="ex-who" style="margin-bottom:8px"><span class="ex-speaker">' + who + '</span></div>' +
          '<div class="body-text" style="margin-bottom:20px">' + escHtml(it.message) + '</div>' +
          privateBox +
          '<div class="ex-reply" style="margin:0">' +
            (isHidden
              ? '<p class="notice" style="margin-top:0">Hidden from public view. Unhide first to reply or change status.</p>' +
                (it.replyText ? '<div class="body-text" style="margin-top:10px;opacity:.7">' + escHtml(it.replyText) + '</div>' : '')
              : '<label class="field-label">Your reply (' + escHtml(OWNER_NAME) + ')</label><textarea class="reply-ta" maxlength="8000" data-saved="' + escHtml(savedVal) + '" placeholder="Write your reply...">' + escHtml(val) + '</textarea>') +
            '<div class="row between">' +
              '<div class="row" style="margin:0">' +
                publicBtn + passBtn + hideBtn +
              '</div>' +
              replyBtn +
            '</div>' +
            '<p class="err card-err" role="alert" hidden></p>' +
          '</div>' +
        '</article>';
      }

      function syncMoreButton() {
        const existing = document.getElementById('load-more-wrap');
        if (nextOffset == null) {
          if (existing) existing.remove();
          return;
        }
        if (existing) {
          const btn = existing.querySelector('#load-more');
          if (btn) btn.disabled = false;
          return;
        }
        listEl.insertAdjacentHTML(
          'beforeend',
          '<div id="load-more-wrap" class="row" style="margin-top:24px;justify-content:center"><button type="button" class="btn" id="load-more">Load more</button></div>'
        );
      }

      function renderList() {
        snapshotDrafts();
        const activeEl = document.activeElement;
        const activeCard = activeEl && activeEl.classList && activeEl.classList.contains('reply-ta')
          ? activeEl.closest('article[data-id]') : null;
        const focusId = activeCard ? activeCard.dataset.id : null;
        const selStart = activeCard ? activeEl.selectionStart : null;
        const selEnd = activeCard ? activeEl.selectionEnd : null;

        if (!loadedItems.length) {
          listEl.innerHTML = '<div class="block"><p class="meta">No items here.</p></div>';
          return;
        }
        listEl.innerHTML = loadedItems.map(renderCardHtml).join('');
        syncMoreButton();

        if (focusId) {
          const nextTa = listEl.querySelector('article[data-id="' + focusId + '"] .reply-ta');
          if (nextTa) {
            nextTa.focus({ preventScroll: true });
            if (selStart != null && selEnd != null) {
              try { nextTa.setSelectionRange(selStart, selEnd); } catch {}
            }
          }
        }
      }

      function countForFilter(counts, filter) {
        if (!counts) return 0;
        return Number(filter === 'all' ? counts.total : counts[filter]) || 0;
      }

      async function load({ mode = 'replace' } = {}) {
        const reqFilter = activeFilter;
        const reqSeq = mode === 'replace' ? ++loadSeq : loadSeq;
        const params = new URLSearchParams();
        if (reqFilter !== 'all') params.set('status', reqFilter);
        params.set('limit', String(PAGE_SIZE));
        if (mode === 'append') params.set('offset', String(loadedItems.length));

        const r = await fetch('/ask/inbox/api/items?' + params.toString(), { cache: 'no-store' });
        if (reqSeq !== loadSeq || reqFilter !== activeFilter) return;
        if (!r.ok) {
          if (mode === 'replace') listEl.innerHTML = '<p class="err">Failed to load inbox.</p>';
          else syncMoreButton();
          return;
        }
        const data = await r.json();
        if (reqSeq !== loadSeq || reqFilter !== activeFilter) return;
        const counts = data.counts || {};
        renderFilters(counts);

        if (mode === 'replace') {
          loadedItems = data.items || [];
          nextOffset = data.hasMore ? loadedItems.length : null;
          renderList();
          return;
        }

        if (mode === 'append') {
          const seen = new Set(loadedItems.map((x) => x.id));
          const fresh = (data.items || []).filter((it) => !seen.has(it.id));
          if (fresh.length) {
            loadedItems = loadedItems.concat(fresh);
            const moreWrap = document.getElementById('load-more-wrap');
            const html = fresh.map(renderCardHtml).join('');
            if (moreWrap) moreWrap.insertAdjacentHTML('beforebegin', html);
            else listEl.insertAdjacentHTML('beforeend', html);
          }
          const total = countForFilter(counts, reqFilter);
          nextOffset = (data.hasMore || loadedItems.length < total) ? loadedItems.length : null;
          syncMoreButton();
          return;
        }

        const existingIds = new Set(loadedItems.map((x) => x.id));
        const incomingIds = new Set();
        const incoming = [];
        let batch = data;
        let offset = 0;
        while (true) {
          const rows = batch.items || [];
          let hitKnown = false;
          for (const it of rows) {
            if (existingIds.has(it.id)) {
              hitKnown = true;
              break;
            }
            if (incomingIds.has(it.id)) continue;
            incomingIds.add(it.id);
            incoming.push(it);
          }
          if (hitKnown || !batch.hasMore || !rows.length) break;
          offset += rows.length;
          const nextParams = new URLSearchParams();
          if (reqFilter !== 'all') nextParams.set('status', reqFilter);
          nextParams.set('limit', String(PAGE_SIZE));
          nextParams.set('offset', String(offset));
          const nr = await fetch('/ask/inbox/api/items?' + nextParams.toString(), { cache: 'no-store' });
          if (reqSeq !== loadSeq || reqFilter !== activeFilter) return;
          if (!nr.ok) return;
          batch = await nr.json();
          if (reqSeq !== loadSeq || reqFilter !== activeFilter) return;
        }
        const latestCounts = batch.counts || counts;
        renderFilters(latestCounts);
        const liveExisting = new Set(loadedItems.map((x) => x.id));
        const toInsert = incoming.filter((it) => !liveExisting.has(it.id));
        if (toInsert.length) {
          const wasEmpty = loadedItems.length === 0;
          loadedItems = toInsert.concat(loadedItems);
          if (wasEmpty) {
            renderList();
          } else {
            listEl.insertAdjacentHTML('afterbegin', toInsert.map(renderCardHtml).join(''));
          }
        }
        const total = countForFilter(latestCounts, reqFilter);
        nextOffset = loadedItems.length < total ? loadedItems.length : null;
        syncMoreButton();
      }

      async function triggerPrepend() {
        if (prependInFlight) {
          prependQueued = true;
          return;
        }
        prependInFlight = true;
        try {
          do {
            prependQueued = false;
            await load({ mode: 'prepend' });
          } while (prependQueued);
        } finally {
          prependInFlight = false;
        }
      }

      async function refreshCounts() {
        const reqSeq = loadSeq;
        const reqFilter = activeFilter;
        const r = await fetch('/ask/inbox/api/items?limit=1', { cache: 'no-store' });
        if (!r.ok || reqSeq !== loadSeq || reqFilter !== activeFilter) return;
        const data = await r.json();
        if (reqSeq !== loadSeq || reqFilter !== activeFilter) return;
        const counts = data.counts || {};
        renderFilters(counts);
        const total = countForFilter(counts, reqFilter);
        nextOffset = loadedItems.length < total ? loadedItems.length : null;
        syncMoreButton();
      }

      filtersEl.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-tab]');
        if (!b) return;
        snapshotDrafts();
        activeFilter = b.dataset.tab;
        loadedItems = [];
        nextOffset = null;
        load({ mode: 'replace' });
      });

      listEl.addEventListener('input', (e) => {
        const ta = e.target.closest('.reply-ta');
        if (!ta) return;
        const card = ta.closest('article[data-id]');
        if (!card) return;
        const errEl = card.querySelector('.card-err');
        if (errEl && !errEl.hidden) {
          errEl.hidden = true;
          errEl.textContent = '';
        }
        if (ta.value !== (ta.dataset.saved || '')) drafts.set(card.dataset.id, ta.value);
        else drafts.delete(card.dataset.id);
      });

      listEl.addEventListener('click', async (e) => {
        const mb = e.target.closest('#load-more');
        if (mb) {
          mb.disabled = true;
          await load({ mode: 'append' });
          return;
        }
        const b = e.target.closest('button[data-act]');
        if (!b) return;
        const card = b.closest('article[data-id]');
        const id = card.dataset.id;
        const act = b.dataset.act;
        const reqSeq = loadSeq;
        const reqFilter = activeFilter;
        const errEl = card.querySelector('.card-err');
        if (errEl) {
          errEl.hidden = true;
          errEl.textContent = '';
        }
        b.disabled = true;
        try {
          let r;
          if (act === 'reply') {
            const ta = card.querySelector('.reply-ta');
            const text = ta ? ta.value.trim() : '';
            if (!text) {
              if (errEl) {
                errEl.textContent = 'Please write a reply before sending.';
                errEl.hidden = false;
              }
              if (ta) ta.focus();
              b.disabled = false;
              return;
            }
            r = await fetch('/ask/inbox/api/items/' + encodeURIComponent(id) + '/reply', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ reply: text })
            });
          } else {
            r = await fetch('/ask/inbox/api/items/' + encodeURIComponent(id) + '/' + act, { method: 'POST' });
          }
          const resData = await r.json().catch(() => ({}));
          if (!r.ok) {
            throw new Error(resData.error || 'Action failed');
          }
          if (act === 'reply') drafts.delete(id);
          if (reqSeq !== loadSeq || reqFilter !== activeFilter) return;
          const updated = resData.item;
          const staysInFilter = updated && (reqFilter === 'all' ? updated.status !== 'hidden' : updated.status === reqFilter);
          const idx = loadedItems.findIndex((x) => x.id === id);
          if (staysInFilter && idx >= 0) {
            loadedItems[idx] = updated;
            card.outerHTML = renderCardHtml(updated);
          } else {
            if (idx >= 0) loadedItems.splice(idx, 1);
            card.remove();
            if (!loadedItems.length) renderList();
          }
          await refreshCounts();
        } catch (ex) {
          const msg = ex.message || 'Action failed';
          if (errEl) {
            errEl.textContent = msg;
            errEl.hidden = false;
          } else if (typeof alert === 'function') {
            alert(msg);
          }
          b.disabled = false;
        }
      });

      load({ mode: 'replace' });

      try {
        const es = new EventSource('/ask/inbox/api/events/stream');
        es.onopen = () => { statusEl.textContent = 'Private owner inbox · Live.'; };
        es.addEventListener('ask.created', () => triggerPrepend());
        es.onerror = () => { statusEl.textContent = 'Private owner inbox.'; };
      } catch {}
    </script>
  `,
    { noindex: true, isInbox: true, siteName, publicBase, siteShell, headExtra, bodyEnd }
  );
}

export function renderNotFoundPage({
  ownerName = 'Site Owner',
  siteName = ownerName,
  publicBase = null,
  siteShell = null,
  headExtra = '',
  bodyEnd = '',
} = {}) {
  return shell(
    `Not Found · Ask ${ownerName}`,
    'Not found.',
    'This link does not exist or is no longer&nbsp;available.',
    `<p class="prose">The note may have been hidden or the address may be mistyped.</p>
     <p><a class="site-link" href="/ask">Go to Ask ${esc(ownerName)} ${ARROW_RIGHT}</a></p>`,
    { noindex: true, siteName, publicBase, siteShell, headExtra, bodyEnd }
  );
}
