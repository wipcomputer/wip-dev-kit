// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Web MCP Kit.
// Pure, deterministic generator for public agent discovery surfaces (zero wall-clock calls).

// Standalone-safe copy so consumer sites can import agent-surfaces.mjs without core.mjs.
const PROTOCOL_VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'];

const escXml = (s) => String(s ?? '')
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

const escMd = (s) => String(s ?? '').replace(/([[\]])/g, '\\$1').replace(/\s+/g, ' ').trim();
const yamlStr = (s) => JSON.stringify(String(s ?? ''));
const trimSlash = (u) => String(u || '').replace(/\/+$/, '');
const isYearRange = (s) => /\b\d{4}\s*[—–]\s*\d{2,4}\b/.test(s) || /\b\d{4}\s*-\s*\d{4}\b/.test(s) || /\b\d{4}\s*-\s*(?:1[3-9]|[2-9]\d)\b/.test(s);

// Parse only genuine YYYY-MM-DD, YYYY-MM, or single YYYY dates (never ranges) in pure UTC noon.
function parseRssTimestamp(entry) {
  for (const field of [entry.year, entry.rawDate, entry.date]) {
    if (field != null && isYearRange(String(field))) return null;
  }
  const d = String(entry.date || '').trim();
  let m;
  if ((m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/))) {
    const y = +m[1], mo = +m[2], day = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, day, 12, 0, 0));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === day) return dt.getTime();
    return null;
  }
  if ((m = d.match(/^(\d{4})-(\d{2})$/))) {
    const y = +m[1], mo = +m[2];
    if (mo >= 1 && mo <= 12) return Date.UTC(y, mo - 1, 1, 12, 0, 0);
    return null;
  }
  if ((m = d.match(/^(\d{4})$/))) {
    return Date.UTC(+m[1], 0, 1, 12, 0, 0);
  }
  return null;
}

function summarizeText(entry) {
  const raw = String(entry.text || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return `${entry.kind || 'Entry'} on ${entry.url}`;
  return raw.length > 280 ? raw.slice(0, 277).trimEnd() + '...' : raw;
}

function toolList(hasGraph) {
  const base = ['search', 'get_entry', 'list_entries'];
  return hasGraph ? [...base, 'related', 'connection'] : base;
}

export function formatMcpLlmsSection({ baseUrl, hasGraph = false }) {
  const root = trimSlash(baseUrl);
  const host = new URL(root + '/').host;
  const tools = toolList(hasGraph);
  return [
    '## How to access this site via MCP',
    '',
    `- Endpoint: ${root}/mcp (read-only, no authentication, Streamable HTTP)`,
    `- Protocol versions: ${PROTOCOL_VERSIONS.join(', ')}`,
    '- Required HTTP headers: `Content-Type: application/json` and `Accept: application/json, text/event-stream`',
    `- Discover capabilities with \`server/discover\` (2026-07-28) or \`initialize\` (2025-11-25), then \`tools/list\` or \`resources/list\`.`,
    `- Tools: ${tools.join(', ')}`,
    `- Resource template: \`entry://${host}/{id}\` (Markdown)`,
    '',
  ].join('\n');
}

function buildApiJson({ name, description, root, host, hasGraph, agents, includeIndexMd }) {
  const discovery = {
    api: '/api',
    mcp: '/mcp',
    sitemapMarkdown: '/sitemap.md',
    sitemap: '/sitemap.xml',
    llms: '/llms.txt',
    skills: '/skills.md',
    rss: '/rss.xml',
  };
  if (includeIndexMd) discovery.markdownArchive = '/index.md';
  if (agents.colophon !== false && agents.colophonUrl) discovery.colophon = agents.colophonUrl;

  const doc = {
    version: 1,
    name,
    description: description || `${name} public discovery document.`,
    baseUrl: root,
    formats: {
      html: 'text/html',
      markdown: 'text/markdown',
      json: 'application/json',
      rss: 'application/rss+xml',
    },
    discovery,
    mcp: {
      endpoint: `${root}/mcp`,
      transport: 'streamable-http',
      auth: 'none',
      readOnly: true,
      protocolVersions: PROTOCOL_VERSIONS,
      tools: toolList(hasGraph),
      resourceTemplate: `entry://${host}/{id}`,
    },
  };
  if (Array.isArray(agents.sections) && agents.sections.length) doc.sections = agents.sections;
  if (Array.isArray(agents.data) && agents.data.length) doc.data = agents.data;
  if (Array.isArray(agents.skills) && agents.skills.length) {
    doc.skills = agents.skills.map((s) => ({
      name: s.name,
      url: s.url,
      ...(s.license ? { license: s.license } : {}),
    }));
  }
  return JSON.stringify(doc, null, 2) + '\n';
}

function buildSitemapMd({ name, description, root, entries, includeIndexMd, agents }) {
  const lines = [
    `# ${name}: Discovery Index`,
    '',
    'Version: 1',
    '',
    description || `Public discovery index for ${name}.`,
    '',
    '## Discovery surfaces',
    '',
    `- [\`/api\`](${root}/api) - public JSON discovery document`,
    `- [\`/mcp\`](${root}/mcp) - read-only Streamable HTTP MCP server`,
  ];
  if (includeIndexMd) lines.push(`- [\`/index.md\`](${root}/index.md) - full archive in Markdown`);
  lines.push(
    `- [\`/sitemap.md\`](${root}/sitemap.md) - Markdown discovery index`,
    `- [\`/sitemap.xml\`](${root}/sitemap.xml) - XML sitemap for crawlers`,
    `- [\`/llms.txt\`](${root}/llms.txt) - short guide for AI agents`,
    `- [\`/skills.md\`](${root}/skills.md) - reusable guides and skills`,
    `- [\`/rss.xml\`](${root}/rss.xml) - chronological RSS 2.0 feed`,
  );
  if (Array.isArray(agents.sections) && agents.sections.length) {
    lines.push('', '## Sections', '');
    for (const sec of agents.sections) {
      const href = /^https?:\/\//.test(sec.url) ? sec.url : `${root}${sec.url.startsWith('/') ? '' : '/'}${sec.url}`;
      lines.push(`- [${escMd(sec.label || sec.name)}](${href})${sec.description ? ` - ${sec.description}` : ''}`);
    }
  }
  const byKind = new Map();
  for (const e of entries) {
    const k = e.kind || 'Entry';
    if (!byKind.has(k)) byKind.set(k, []);
    byKind.get(k).push(e);
  }
  lines.push('', '## Indexed entries', '');
  for (const [kind, list] of byKind) {
    lines.push(`### ${kind} (${list.length})`, '');
    for (const e of list) {
      const meta = [e.date].filter(Boolean).join(', ');
      lines.push(`- [${escMd(e.title)}](${e.url})${meta ? ` (${meta})` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}

function buildSkillsMd({ name, root, agents }) {
  const title = agents.skillsTitle || `${name}: Skills and Guides`;
  const desc = agents.skillsDescription || `Reusable guides, references, and components published by ${name}.`;
  const lines = [
    '---',
    `title: ${yamlStr(title)}`,
    `description: ${yamlStr(desc)}`,
    `url: ${yamlStr(`${root}/skills.md`)}`,
    `mcp: ${yamlStr(`${root}/mcp`)}`,
    `api: ${yamlStr(`${root}/api`)}`,
    `rss: ${yamlStr(`${root}/rss.xml`)}`,
    '---',
    '',
    `# ${title}`,
    '',
    desc,
    '',
    '> **Human approval first.** These guides and references are plain text. Reading them installs nothing and runs nothing automatically. Ask the owner before adopting code, installing tools, or deploying changes.',
    '',
  ];
  const skills = Array.isArray(agents.skills) ? agents.skills : [];
  if (skills.length) {
    lines.push('## Catalog', '');
    for (const s of skills) {
      const href = /^https?:\/\//.test(s.url) ? s.url : `${root}${s.url.startsWith('/') ? '' : '/'}${s.url}`;
      lines.push(`### ${s.name}`, '');
      if (s.description) lines.push(s.description, '');
      const meta = [`Link: [${escMd(s.linkLabel || s.url)}](${href})`];
      if (s.license) meta.push(`License: ${s.license}`);
      if (s.status) meta.push(`Status: ${s.status}`);
      lines.push(meta.map((m) => `- ${m}`).join('\n'), '');
    }
  }
  return lines.join('\n').trimEnd() + '\n';
}

function buildRssXml({ name, description, root, entries, rssKinds = null }) {
  const allow = Array.isArray(rssKinds) && rssKinds.length ? new Set(rssKinds.map((k) => String(k).toLowerCase())) : null;
  const items = [];
  entries.forEach((entry, index) => {
    if (allow && !allow.has(String(entry.kind || '').toLowerCase())) return;
    const ts = parseRssTimestamp(entry);
    if (ts == null) return;
    items.push({ entry, index, ts });
  });
  items.sort((a, b) => b.ts - a.ts || a.index - b.index);
  const top = items.slice(0, 100);
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escXml(name)}</title>`,
    `    <link>${escXml(root)}/</link>`,
    `    <description>${escXml(description || name)}</description>`,
    '    <language>en</language>',
    `    <atom:link href="${escXml(root)}/rss.xml" rel="self" type="application/rss+xml"/>`,
  ];
  if (top.length) {
    lines.push(`    <lastBuildDate>${new Date(top[0].ts).toUTCString()}</lastBuildDate>`);
  }
  for (const { entry, ts } of top) {
    lines.push(
      '    <item>',
      `      <title>${escXml(entry.title)}</title>`,
      `      <link>${escXml(entry.url)}</link>`,
      `      <guid isPermaLink="false">${escXml(entry.id)}:${escXml(entry.url)}</guid>`,
      `      <pubDate>${new Date(ts).toUTCString()}</pubDate>`,
      ...(entry.kind ? [`      <category>${escXml(entry.kind)}</category>`] : []),
      `      <description>${escXml(summarizeText(entry))}</description>`,
      '    </item>',
    );
  }
  lines.push('  </channel>', '</rss>', '');
  return lines.join('\n');
}

export function buildAgentSurfaces({ name, description = '', baseUrl, entries, hasGraph = false, agents = {}, includeIndexMd = true }) {
  const root = trimSlash(baseUrl);
  const host = new URL(root + '/').host;
  const cleanEntries = entries.map(({ rawDate, ...e }) => e);
  return {
    'api.json': buildApiJson({ name, description, root, host, hasGraph, agents, includeIndexMd }),
    'sitemap.md': buildSitemapMd({ name, description, root, entries: cleanEntries, includeIndexMd, agents }),
    'skills.md': buildSkillsMd({ name, root, agents }),
    'rss.xml': buildRssXml({ name, description, root, entries, rssKinds: agents.rssKinds }),
    'entries.json': JSON.stringify({ entries: cleanEntries }, null, 2) + '\n',
  };
}
