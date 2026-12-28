// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Web MCP Kit.
// Pure, deterministic generator for public agent discovery surfaces (zero wall-clock calls).

// Standalone-safe copy so consumer sites can import agent-surfaces.mjs without core.mjs.
const PROTOCOL_VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const normKey = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const isHttpUrl = (u) => { try { const p = new URL(String(u)); return p.protocol === 'http:' || p.protocol === 'https:'; } catch { return false; } };
const escXml = (s) => String(s ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const escMd = (s) => String(s ?? '').replace(/([[\]])/g, '\\$1').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\s+/g, ' ').trim();
const escMdText = (s) => String(s ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\s+/g, ' ').trim();
const escMdUrl = (u) => String(u ?? '').trim().replace(/[()<>\\\s"]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
const cleanInline = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const yamlStr = (s) => JSON.stringify(String(s ?? ''));
const trimSlash = (u) => String(u || '').replace(/\/+$/, '');
const isYearRange = (s) => /\b\d{4}\s*[—–]\s*\d{2,4}\b/.test(s) || /\b\d{4}\s*-\s*\d{4}\b/.test(s) || /\b\d{4}\s*-\s*(?:1[3-9]|[2-9]\d)\b/.test(s);

function resolveAbsUrl(u, root) {
  const s = String(u || '').trim();
  if (!s) return null;
  try {
    const resolved = new URL(s, root + '/').href;
    return isHttpUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

function resolveApiUrl(u, root) {
  const abs = resolveAbsUrl(u, root);
  if (!abs) return null;
  return abs === root || abs === root + '/' ? '/' : abs.startsWith(root + '/') ? abs.slice(root.length) : abs;
}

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
    return (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === day) ? dt.getTime() : null;
  }
  if ((m = d.match(/^(\d{4})-(\d{2})$/))) return (+m[2] >= 1 && +m[2] <= 12) ? Date.UTC(+m[1], +m[2] - 1, 1, 12, 0, 0) : null;
  if ((m = d.match(/^(\d{4})$/))) return Date.UTC(+m[1], 0, 1, 12, 0, 0);
  return null;
}

function summarizeText(entry) {
  const raw = String(entry.text || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  if (!raw) return `${entry.kind || 'Entry'} on ${entry.url}`;
  return raw.length > 280 ? raw.slice(0, 277).trimEnd() + '...' : raw;
}

const toolList = (hasGraph) => (hasGraph ? ['search', 'get_entry', 'list_entries', 'related', 'connection'] : ['search', 'get_entry', 'list_entries']);

function normalizeExamples(list) {
  return (Array.isArray(list) ? list : []).filter((q) => q && typeof q === 'object' && q.tool).map((q) => ({
    tool: String(q.tool),
    ...(q.label ? { label: cleanInline(q.label) } : {}),
    ...(q.question ? { question: cleanInline(q.question) } : {}),
    ...(q.arguments && typeof q.arguments === 'object' && !Array.isArray(q.arguments) ? { arguments: q.arguments } : {}),
  }));
}

export function formatMcpLlmsSection({ baseUrl, hasGraph = false, exampleQueries = null }) {
  const root = trimSlash(baseUrl);
  const host = new URL(root + '/').host;
  const examples = normalizeExamples(exampleQueries);
  const lines = [
    '## How to access this site via MCP',
    '',
    `- Endpoint: ${root}/mcp (read-only, no authentication, Streamable HTTP)`,
    `- Protocol versions: ${PROTOCOL_VERSIONS.join(', ')}`,
    '- Required HTTP headers: `Content-Type: application/json` and `Accept: application/json, text/event-stream`',
    `- Discover capabilities with \`server/discover\` (2026-07-28) or \`initialize\` (2025-11-25), then \`tools/list\` or \`resources/list\`.`,
    `- Tools: ${toolList(hasGraph).join(', ')}`,
    `- Resource template: \`entry://${host}/{id}\` (Markdown)`,
  ];
  if (examples.length) {
    lines.push('- Example queries:');
    for (const ex of examples) {
      const prefix = ex.label || ex.question ? `${escMdText(ex.label || ex.question)}: ` : '';
      lines.push(`  - ${prefix}\`${ex.tool}(${JSON.stringify(ex.arguments || {})})\``);
    }
  }
  return lines.join('\n') + '\n';
}

function isReservedSummaryUrl(u, root) {
  const abs = resolveAbsUrl(u, root);
  if (!abs) return false;
  try {
    const p = new URL(abs);
    if (p.origin !== new URL(root + '/').origin) return false;
    return p.pathname === '/connections.md' || p.pathname === '/data/connections-summary.json';
  } catch {
    return false;
  }
}

function normalizeLinks(list, root, includeApiUrl = false, dropReserved = false) {
  const seen = new Set(), out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object' || !item.url) continue;
    const abs = resolveAbsUrl(item.url, root);
    if (!abs || seen.has(abs) || (dropReserved && isReservedSummaryUrl(abs, root))) continue;
    seen.add(abs);
    out.push(includeApiUrl
      ? { label: cleanInline(item.label || item.url), url: resolveApiUrl(item.url, root), absUrl: abs }
      : { label: cleanInline(item.label || item.url), url: abs });
  }
  return out;
}

function normalizeThroughLines(throughLines, root, dropReserved = false) {
  return (Array.isArray(throughLines) ? throughLines : [])
    .filter((t) => t && typeof t === 'object' && t.title && t.summary)
    .map((t) => {
      const themes = [...new Set((Array.isArray(t.themes) ? t.themes : []).map(cleanInline).filter(Boolean))];
      const entries = normalizeLinks(t.entries, root, true, dropReserved);
      return {
        ...(t.id ? { id: cleanInline(t.id) } : {}),
        title: cleanInline(t.title),
        summary: cleanInline(t.summary),
        ...(themes.length ? { themes } : {}),
        ...(entries.length ? { entries } : {}),
      };
    });
}

export function formatThroughLinesLlmsSection({ throughLines, baseUrl }) {
  const arcs = normalizeThroughLines(throughLines, trimSlash(baseUrl));
  if (!arcs.length) return '';
  const lines = ['## Key connections (through-lines)', ''];
  for (const arc of arcs) {
    const refs = arc.entries?.length ? ` (${arc.entries.map((e) => `[${escMd(e.label)}](${escMdUrl(e.absUrl)})`).join('; ')})` : '';
    lines.push(`- **${escMd(arc.title)}**: ${escMdText(arc.summary)}${refs}`);
  }
  return lines.join('\n') + '\n';
}

function entryThemesOf(e) {
  return Array.isArray(e.themes) ? [...new Set(e.themes.filter((x) => typeof x === 'string').map(cleanInline).filter(Boolean))] : [];
}

function applyEntryAnnotations(entries, agents, root) {
  const map = agents.entryAnnotations && typeof agents.entryAnnotations === 'object' && !Array.isArray(agents.entryAnnotations) ? agents.entryAnnotations : {};
  const annotated = entries.map(({ rawDate, ...e }) => {
    const ann = map[e.id] && typeof map[e.id] === 'object' ? map[e.id] : null;
    if (!ann) return e;
    const next = { ...e };
    if (ann.summary != null) {
      const s = cleanInline(ann.summary);
      if (s) next.summary = s;
    }
    if (Array.isArray(ann.themes)) {
      const existing = Array.isArray(e.themes) ? e.themes.filter((x) => typeof x === 'string') : [];
      const merged = [...new Set([...existing, ...ann.themes].map(cleanInline).filter(Boolean))];
      if (merged.length) next.themes = merged;
    }
    if (Array.isArray(ann.related)) {
      const existing = Array.isArray(e.related) ? e.related.filter((x) => x && typeof x === 'object' && x.url) : [];
      const merged = normalizeLinks([...existing, ...ann.related], root);
      if (merged.length) next.related = merged;
    }
    return next;
  });

  const declared = new Map();
  for (const th of Array.isArray(agents.themes) ? agents.themes : []) {
    const id = th && th.id ? cleanInline(th.id) : '';
    if (id && !declared.has(id)) declared.set(id, { id, label: cleanInline(th.label || id), ...(th.description ? { description: cleanInline(th.description) } : {}) });
  }
  const byTheme = new Map([...declared.keys()].map((id) => [id, []]));
  for (const e of annotated) {
    for (const id of entryThemesOf(e)) {
      if (!byTheme.has(id)) byTheme.set(id, []);
      byTheme.get(id).push(e);
    }
  }
  const orderedIds = [...declared.keys(), ...[...byTheme.keys()].filter((id) => !declared.has(id)).sort(cmpStr)];
  const themes = orderedIds.map((id) => {
    const list = byTheme.get(id) || [];
    return { ...(declared.get(id) || { id, label: id }), count: list.length, entries: list.slice(0, 6).map((e) => ({ id: e.id, title: e.title, url: resolveApiUrl(e.url, root) })) };
  }).filter((t) => declared.has(t.id) || t.count > 0);
  return { entries: annotated, themes };
}

// Deterministic graph summary (accepts plainGraphForSurfaces or raw graph.json)
function canonicalProof(p) {
  if (!p || !p.url || !isHttpUrl(p.url)) return null;
  return {
    ...(p.entry_id ? { entry_id: String(p.entry_id) } : {}),
    ...(p.title ? { title: cleanInline(p.title) } : {}),
    url: String(p.url),
    ...(p.original_url && isHttpUrl(p.original_url) ? { original_url: String(p.original_url) } : {}),
    ...(p.external ? { external: true } : {}),
  };
}

function classifyEvidence(kind, proof) {
  if (kind === 'firsthand') return 'firsthand';
  if (kind === 'published') return 'published';
  if (kind === 'public' || proof?.external) return 'public';
  return proof ? 'published' : 'unverified';
}

function normalizeGraphForSummary(graph, entries, root) {
  if (!graph || typeof graph !== 'object' || graph.missing || !Array.isArray(graph.nodes) || !graph.nodes.length) return null;
  const byId = new Map(), byUrl = new Map(), byTitle = new Map();
  for (const e of entries) {
    byId.set(String(e.id), e);
    const abs = resolveAbsUrl(e.url, root);
    if (abs) byUrl.set(abs, [...(byUrl.get(abs) || []), e]);
    const tk = normKey(e.title);
    if (tk) byTitle.set(tk, [...(byTitle.get(tk) || []), e]);
  }
  const uniqueByUrl = (u) => { const list = byUrl.get(resolveAbsUrl(u, root)) || []; return list.length === 1 ? list[0] : null; };
  const resolveNodeEntry = (n) => {
    if (n.entry_id != null && byId.has(String(n.entry_id))) return byId.get(String(n.entry_id));
    const e = n.entry;
    if (typeof e === 'string') return byId.get(e) || uniqueByUrl(e);
    if (e && typeof e === 'object') {
      if (e.id != null && byId.has(String(e.id))) return byId.get(String(e.id));
      if (e.url) { const hit = uniqueByUrl(e.url); if (hit) return hit; }
      const want = e.title || (!e.id && e.section) || null;
      if (want) {
        let c = byTitle.get(normKey(want)) || [];
        if (e.page) c = c.filter((x) => !x.page || normKey(x.page) === normKey(e.page));
        if (e.title && e.section && c.length > 1) { const k = c.filter((x) => normKey(x.section) === normKey(e.section)); if (k.length) c = k; }
        if (c.length) return c[0];
      }
    }
    return n.url ? uniqueByUrl(n.url) : null;
  };

  const nodes = new Map();
  for (const n of graph.nodes) {
    if (!n || n.id == null) continue;
    const id = String(n.id), ent = resolveNodeEntry(n);
    const url = ent ? resolveAbsUrl(ent.url, root) : (n.url && isHttpUrl(n.url) ? String(n.url) : null);
    nodes.set(id, { id, label: cleanInline(n.label || n.name || id), kind: cleanInline(n.kind || 'thing'), cluster: n.cluster ? cleanInline(n.cluster) : null, entry_id: ent ? String(ent.id) : (n.entry_id ? String(n.entry_id) : null), url, entry: ent || null });
  }
  if (!nodes.size) return null;

  const clusterLabels = new Map((Array.isArray(graph.clusters) ? graph.clusters : []).filter((c) => c && c.id != null).map((c) => [String(c.id), cleanInline(c.label || c.id)]));
  const degree = new Map([...nodes.keys()].map((id) => [id, 0]));
  const preResolved = graph.preResolved === true;
  const edges = [];
  for (const raw of Array.isArray(graph.edges) ? graph.edges : []) {
    if (!raw) continue;
    const s = String(raw.s ?? raw.source ?? ''), t = String(raw.t ?? raw.target ?? '');
    if (!nodes.has(s) || !nodes.has(t)) continue;
    degree.set(s, degree.get(s) + 1);
    if (t !== s) degree.set(t, degree.get(t) + 1); // count each self-loop once
    const verb = cleanInline(raw.verb || raw.label || 'linked to');
    const kind = raw.kind ? cleanInline(raw.kind) : null;
    let proof = null;
    if (preResolved || Object.prototype.hasOwnProperty.call(raw, 'proof')) {
      proof = canonicalProof(raw.proof);
    } else {
      const src = raw.src && typeof raw.src === 'object' ? raw.src : {};
      let ent = src.entry != null ? (byId.get(String(src.entry)) || null) : null;
      if (!ent && src.node != null && nodes.has(String(src.node))) ent = nodes.get(String(src.node)).entry;
      if (!ent && src.entry == null && src.node == null && !src.url && !src.said) ent = nodes.get(t).entry || nodes.get(s).entry;
      const p = ent ? { entry_id: ent.id, title: ent.title, url: resolveAbsUrl(ent.url, root) } : {};
      if (src.url && isHttpUrl(src.url)) {
        if (ent) p.original_url = String(src.url);
        else { p.url = String(src.url); p.external = true; if (src.title) p.title = src.title; }
      }
      proof = canonicalProof(p);
    }
    const evidence = classifyEvidence(kind, proof);
    edges.push({ s, t, verb, kind, evidence, proof });
  }
  return { about: graph.about ? cleanInline(graph.about) : null, clusterLabels, nodes, degree, edges };
}

function buildConnectionsSummary({ name, root, graph, entries, agents }) {
  const G = normalizeGraphForSummary(graph, entries, root);
  if (!G) return null;

  const cmpNode = (a, b) => (G.degree.get(b.id) - G.degree.get(a.id)) || cmpStr(a.label, b.label) || cmpStr(a.id, b.id);
  const allNodes = [...G.nodes.values()].sort(cmpNode);
  const countMap = (items, fn) => {
    const m = new Map();
    for (const x of items) { const k = fn(x); if (k) m.set(k, (m.get(k) || 0) + 1); }
    const out = Object.create(null);
    for (const k of [...m.keys()].sort(cmpStr)) out[k] = m.get(k);
    return out;
  };
  const evidence = { published: 0, public: 0, firsthand: 0, unverified: 0 };
  const verifiedByEvidence = { published: 0, public: 0, firsthand: 0 };
  for (const e of G.edges) {
    evidence[e.evidence]++;
    if (e.proof && e.proof.url && e.evidence in verifiedByEvidence) verifiedByEvidence[e.evidence]++;
  }

  const clusterCounts = new Map([...G.clusterLabels.keys()].map((id) => [id, 0]));
  for (const n of allNodes) if (n.cluster) clusterCounts.set(n.cluster, (clusterCounts.get(n.cluster) || 0) + 1);
  const clusters = [...clusterCounts.entries()]
    .map(([id, nodes]) => ({ id, label: G.clusterLabels.get(id) || id, nodes }))
    .sort((a, b) => (b.nodes - a.nodes) || cmpStr(a.label, b.label) || cmpStr(a.id, b.id));

  const hubRef = (n) => ({
    id: n.id, label: n.label, kind: n.kind, degree: G.degree.get(n.id),
    ...(n.cluster ? { cluster: n.cluster } : {}),
    ...(n.entry_id ? { entry_id: n.entry_id } : {}),
    ...(n.url ? { url: n.url } : {}),
  });
  const connectedNodes = allNodes.filter((n) => G.degree.get(n.id) > 0);
  const hubs = connectedNodes.slice(0, 20).map(hubRef);

  const byKindMap = new Map();
  for (const n of connectedNodes) {
    const list = byKindMap.get(n.kind) || [];
    if (list.length < 5) { list.push(hubRef(n)); byKindMap.set(n.kind, list); }
  }
  const hubsByKind = Object.create(null);
  for (const k of [...byKindMap.keys()].sort(cmpStr)) hubsByKind[k] = byKindMap.get(k);

  const verifiedEdges = G.edges.filter((e) => e.proof && e.proof.url);
  const cmpEdge = (a, b) => ((G.degree.get(b.s) + G.degree.get(b.t)) - (G.degree.get(a.s) + G.degree.get(a.t))) || cmpStr(a.s, b.s) || cmpStr(a.t, b.t) || cmpStr(a.verb, b.verb);
  const endRef = (n) => ({ id: n.id, label: n.label, kind: n.kind, ...(n.cluster ? { cluster: n.cluster } : {}) });
  const formatEdge = (e) => ({ from: endRef(G.nodes.get(e.s)), verb: e.verb, to: endRef(G.nodes.get(e.t)), ...(e.kind ? { kind: e.kind } : {}), evidence: e.evidence, proof: e.proof });

  const pickEdges = (list, limit, capPerNode = 0) => {
    const seen = new Set(), budget = new Map(), out = [];
    for (const e of [...list].sort(cmpEdge)) {
      const key = [e.s, e.t].sort(cmpStr).join('|') + '|' + e.verb;
      if (seen.has(key)) continue;
      if (capPerNode && (budget.get(e.s) || 0) >= capPerNode && (budget.get(e.t) || 0) >= capPerNode) continue;
      seen.add(key);
      if (capPerNode) { budget.set(e.s, (budget.get(e.s) || 0) + 1); budget.set(e.t, (budget.get(e.t) || 0) + 1); }
      out.push(formatEdge(e));
      if (out.length >= limit) break;
    }
    return out;
  };

  // Explicit cross-cluster bridges only (both endpoints must have explicit, distinct clusters).
  const crossClusterEdges = pickEdges(verifiedEdges.filter((e) => {
    const s = G.nodes.get(e.s), t = G.nodes.get(e.t);
    return s.cluster && t.cluster && s.cluster !== t.cluster;
  }), 25);
  const notableEdges = pickEdges(verifiedEdges, 25, 3);

  const fullGraphEntry = (Array.isArray(agents.data) ? agents.data : []).find(
    (d) => /graph/i.test(String(d.label || d.url || '')) && !/connections-summary\.json/i.test(String(d.url || '')),
  );
  const fullGraphUrl = fullGraphEntry ? resolveApiUrl(fullGraphEntry.url, root) : null;

  const summaryDoc = {
    version: 1, name, baseUrl: root,
    ...(G.about ? { about: G.about } : {}),
    ...(fullGraphUrl ? { fullGraph: fullGraphUrl } : {}),
    stats: {
      nodes: allNodes.length, edges: G.edges.length, verifiedUrlEdges: verifiedEdges.length, clusters: clusters.length,
      nodeKinds: countMap(allNodes, (n) => n.kind), edgeKinds: countMap(G.edges, (e) => e.kind), evidence, verifiedByEvidence,
    },
    ...(clusters.length ? { clusters } : {}),
    hubs,
    hubsByKind,
    ...(crossClusterEdges.length ? { crossClusterEdges } : {}),
    notableEdges,
  };

  const unlinkedFirsthand = evidence.firsthand - verifiedByEvidence.firsthand;
  const unlinkedPublic = evidence.public - verifiedByEvidence.public;
  const unlinkedPublished = evidence.published - verifiedByEvidence.published;
  const unlinkedParts = [
    `${unlinkedFirsthand} firsthand notes`,
    ...(unlinkedPublic ? [`${unlinkedPublic} unlinked public references`] : []),
    ...(unlinkedPublished ? [`${unlinkedPublished} unlinked published records`] : []),
    ...(evidence.unverified ? [`${evidence.unverified} unlinked edges`] : []),
  ];
  const md = [
    `# ${escMdText(name)}: Connections Summary`, '', 'Version: 1', '',
    escMdText(G.about || `Compact summary of the network graph for ${name}.`), '',
    `- Nodes: ${allNodes.length} | Edges: ${G.edges.length} (${verifiedEdges.length} with verified proof URLs: ${verifiedByEvidence.published} published site credits, ${verifiedByEvidence.public} public-source links, ${verifiedByEvidence.firsthand} firsthand accounts linked to site entries; plus ${G.edges.length - verifiedEdges.length} without proof URLs: ${unlinkedParts.join(', ')}).`,
    `- Compact JSON: [\`/data/connections-summary.json\`](${escMdUrl(`${root}/data/connections-summary.json`)})${fullGraphUrl ? ` | Full graph JSON: [\`${escMd(fullGraphUrl)}\`](${escMdUrl(resolveAbsUrl(fullGraphUrl, root))})` : ''}`,
    ...(agents.mcp !== false ? [`- Query deeper via MCP at [\`/mcp\`](${escMdUrl(`${root}/mcp`)}) using \`related\` and \`connection\`.`] : []),
  ];
  if (clusters.length) {
    md.push('', '## Clusters', '');
    for (const c of clusters) md.push(`- **${escMd(c.label)}** (\`${c.id}\`): ${c.nodes} nodes`);
  }
  const hubLink = (h) => (h.url ? `[${escMd(h.label)}](${escMdUrl(h.url)})` : escMd(h.label));
  if (hubs.length) {
    md.push('', '## Top hubs', '');
    for (const h of hubs) md.push(`- ${hubLink(h)} (\`${h.id}\`, ${escMdText(h.kind)}${h.cluster ? `, cluster: ${escMdText(h.cluster)}` : ''}) - ${h.degree} connections`);
  }
  const kindKeys = Object.keys(hubsByKind);
  if (kindKeys.length) {
    md.push('', '## Top hubs by kind', '');
    for (const k of kindKeys) {
      md.push(`- **${escMd(k)}**: ${hubsByKind[k].map((h) => `${hubLink(h)} (${h.degree})`).join('; ')}`);
    }
  }
  const edgeLine = (e) => {
    const srcLabel = e.evidence === 'public' ? 'public source' : e.evidence === 'firsthand' ? 'firsthand account' : 'published credit';
    return `- **${escMd(e.from.label)}** (${escMd(e.verb)}) -> **${escMd(e.to.label)}** [${srcLabel}: [${escMd(e.proof.title || e.proof.entry_id || srcLabel)}](${escMdUrl(e.proof.url)})]`;
  };
  if (crossClusterEdges.length) { md.push('', '## Verified cross-cluster bridges', ''); crossClusterEdges.forEach((e) => md.push(edgeLine(e))); }
  if (notableEdges.length) { md.push('', '## Notable verified connections', ''); notableEdges.forEach((e) => md.push(edgeLine(e))); }
  md.push('');
  return { json: JSON.stringify(summaryDoc, null, 2) + '\n', markdown: md.join('\n') };
}

function buildApiJson({ name, description, root, host, hasGraph, agents, includeIndexMd, throughLines, themes, hasConnectionsSummary }) {
  const includeMcp = agents.mcp !== false;
  const apiPath = typeof agents.apiPath === 'string' && agents.apiPath.startsWith('/') ? agents.apiPath : '/api';
  const discovery = { api: apiPath };
  if (includeMcp) discovery.mcp = '/mcp';
  Object.assign(discovery, { sitemapMarkdown: '/sitemap.md', sitemap: '/sitemap.xml', llms: '/llms.txt', skills: '/skills.md', rss: '/rss.xml' });
  if (includeIndexMd) discovery.markdownArchive = '/index.md';
  if (hasConnectionsSummary) { discovery.connectionsMarkdown = '/connections.md'; discovery.connectionsSummary = '/data/connections-summary.json'; }
  if (agents.colophon !== false && agents.colophonUrl) discovery.colophon = agents.colophonUrl;

  const mcpExamples = includeMcp ? normalizeExamples(agents.mcpExamples) : [];
  const doc = {
    version: 1, name, description: description || `${name} public discovery document.`, baseUrl: root,
    formats: { html: 'text/html', markdown: 'text/markdown', json: 'application/json', rss: 'application/rss+xml' },
    discovery,
    ...(includeMcp ? {
      mcp: {
        endpoint: `${root}/mcp`, transport: 'streamable-http', auth: 'none', readOnly: true,
        protocolVersions: PROTOCOL_VERSIONS, tools: toolList(hasGraph), resourceTemplate: `entry://${host}/{id}`,
        ...(mcpExamples.length ? { examples: mcpExamples } : {}),
      },
    } : {}),
  };
  if (throughLines.length) {
    doc.throughLines = throughLines.map(({ entries: refs, ...rest }) => ({ ...rest, ...(refs?.length ? { entries: refs.map(({ label, url }) => ({ label, url })) } : {}) }));
  }
  if (themes.length) doc.themes = themes;
  const sections = (Array.isArray(agents.sections) ? agents.sections : []).filter((s) => hasConnectionsSummary || !isReservedSummaryUrl(s?.url, root));
  if (sections.length) doc.sections = sections;
  const dataList = (Array.isArray(agents.data) ? agents.data : []).filter((d) => hasConnectionsSummary || !isReservedSummaryUrl(d?.url, root));
  if (hasConnectionsSummary && !dataList.some((d) => isReservedSummaryUrl(d?.url, root) && resolveApiUrl(d?.url, root) === '/data/connections-summary.json')) {
    dataList.push({ label: 'Connections summary', url: '/data/connections-summary.json', format: 'application/json' });
  }
  if (dataList.length) doc.data = dataList;
  const skills = (Array.isArray(agents.skills) ? agents.skills : []).filter((s) => hasConnectionsSummary || !isReservedSummaryUrl(s?.url, root));
  if (skills.length) {
    doc.skills = skills.map((s) => ({ name: s.name, url: s.url, ...(s.license ? { license: s.license } : {}) }));
  }
  return JSON.stringify(doc, null, 2) + '\n';
}

function buildSitemapMd({ name, description, root, entries, includeIndexMd, agents, throughLines, themes, hasConnectionsSummary }) {
  const includeMcp = agents.mcp !== false;
  const apiPath = typeof agents.apiPath === 'string' && agents.apiPath.startsWith('/') ? agents.apiPath : '/api';
  const lines = [
    `# ${escMdText(name)}: Discovery Index`, '', 'Version: 1', '', escMdText(description || `Public discovery index for ${name}.`), '',
    '## Discovery surfaces', '',
    `- [\`${apiPath}\`](${escMdUrl(`${root}${apiPath}`)}) - public JSON discovery document`,
  ];
  if (includeMcp) lines.push(`- [\`/mcp\`](${escMdUrl(`${root}/mcp`)}) - read-only Streamable HTTP MCP server`);
  if (includeIndexMd) lines.push(`- [\`/index.md\`](${escMdUrl(`${root}/index.md`)}) - full archive in Markdown`);
  if (hasConnectionsSummary) {
    lines.push(
      `- [\`/connections.md\`](${escMdUrl(`${root}/connections.md`)}) - lightweight network graph summary (Markdown)`,
      `- [\`/data/connections-summary.json\`](${escMdUrl(`${root}/data/connections-summary.json`)}) - lightweight network graph summary (JSON)`,
    );
  }
  lines.push(
    `- [\`/sitemap.md\`](${escMdUrl(`${root}/sitemap.md`)}) - Markdown discovery index`,
    `- [\`/sitemap.xml\`](${escMdUrl(`${root}/sitemap.xml`)}) - XML sitemap for crawlers`,
    `- [\`/llms.txt\`](${escMdUrl(`${root}/llms.txt`)}) - short guide for AI agents`,
    `- [\`/skills.md\`](${escMdUrl(`${root}/skills.md`)}) - reusable guides and skills`,
    `- [\`/rss.xml\`](${escMdUrl(`${root}/rss.xml`)}) - chronological RSS 2.0 feed`,
  );
  if (throughLines.length) {
    lines.push('', '## Through-lines', '');
    for (const arc of throughLines) {
      const tags = arc.themes?.length ? ` [${arc.themes.map(escMdText).join(', ')}]` : '';
      const refs = arc.entries?.length ? ` (${arc.entries.map((e) => `[${escMd(e.label)}](${escMdUrl(e.absUrl)})`).join('; ')})` : '';
      lines.push(`- **${escMd(arc.title)}**${tags}: ${escMdText(arc.summary)}${refs}`);
    }
  }
  const sections = (Array.isArray(agents.sections) ? agents.sections : []).filter((s) => hasConnectionsSummary || !isReservedSummaryUrl(s?.url, root));
  if (sections.length) {
    lines.push('', '## Sections', '');
    for (const sec of sections) lines.push(`- [${escMd(sec.label || sec.name)}](${escMdUrl(resolveAbsUrl(sec.url, root))})${sec.description ? ` - ${escMdText(sec.description)}` : ''}`);
  }
  if (themes.length) {
    lines.push('', '## Themes', '');
    for (const th of themes) lines.push(`- **${escMd(th.label)}** (\`${th.id}\`, ${th.count} ${th.count === 1 ? 'entry' : 'entries'})${th.description ? ` - ${escMdText(th.description)}` : ''}`);
  }
  const byKind = new Map();
  for (const e of entries) { const k = e.kind || 'Entry'; if (!byKind.has(k)) byKind.set(k, []); byKind.get(k).push(e); }
  lines.push('', '## Indexed entries', '');
  for (const [kind, list] of byKind) {
    lines.push(`### ${escMdText(kind)} (${list.length})`, '');
    for (const e of list) {
      const meta = [e.date].filter(Boolean).join(', ');
      const ths = entryThemesOf(e);
      const tags = ths.length ? ` [${ths.map(escMdText).join(', ')}]` : '';
      const note = typeof e.summary === 'string' && cleanInline(e.summary) ? ` - ${escMdText(e.summary)}` : '';
      lines.push(`- [${escMd(e.title)}](${escMdUrl(e.url)})${meta ? ` (${escMdText(meta)})` : ''}${tags}${note}`);
      const rels = Array.isArray(e.related) ? normalizeLinks(e.related, root) : [];
      if (rels.length) lines.push(`  - Related: ${rels.map((r) => `[${escMd(r.label)}](${escMdUrl(r.url)})`).join('; ')}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}

function buildSkillsMd({ name, root, agents, hasConnectionsSummary }) {
  const includeMcp = agents.mcp !== false;
  const apiPath = typeof agents.apiPath === 'string' && agents.apiPath.startsWith('/') ? agents.apiPath : '/api';
  const title = agents.skillsTitle || `${name}: Skills and Guides`;
  const desc = agents.skillsDescription || `Reusable guides, references, and components published by ${name}.`;
  const lines = [
    '---', `title: ${yamlStr(title)}`, `description: ${yamlStr(desc)}`, `url: ${yamlStr(`${root}/skills.md`)}`,
    ...(includeMcp ? [`mcp: ${yamlStr(`${root}/mcp`)}`] : []), `api: ${yamlStr(`${root}${apiPath}`)}`, `rss: ${yamlStr(`${root}/rss.xml`)}`, '---', '',
    `# ${escMdText(title)}`, '', escMdText(desc), '',
    '> **Human approval first.** These guides and references are plain text. Reading them installs nothing and runs nothing automatically. Ask the owner before adopting code, installing tools, or deploying changes.', '',
  ];
  const skills = (Array.isArray(agents.skills) ? agents.skills : []).filter((s) => hasConnectionsSummary || !isReservedSummaryUrl(s?.url, root));
  if (skills.length) {
    lines.push('## Catalog', '');
    for (const s of skills) {
      lines.push(`### ${escMdText(s.name)}`, '');
      if (s.description) lines.push(escMdText(s.description), '');
      const meta = [`Link: [${escMd(s.linkLabel || s.url)}](${escMdUrl(resolveAbsUrl(s.url, root))})`];
      if (s.license) meta.push(`License: ${escMdText(s.license)}`);
      if (s.status) meta.push(`Status: ${escMdText(s.status)}`);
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
    if (ts != null) items.push({ entry, index, ts });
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
  if (top.length) lines.push(`    <lastBuildDate>${new Date(top[0].ts).toUTCString()}</lastBuildDate>`);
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

export function buildAgentSurfaces({ name, description = '', baseUrl, entries, hasGraph = false, graph = null, agents = {}, includeIndexMd = true }) {
  const root = trimSlash(baseUrl);
  const host = new URL(root + '/').host;
  const { entries: cleanEntries, themes } = applyEntryAnnotations(entries, agents, root);
  const connections = agents.connectionsSummary === false
    ? null
    : buildConnectionsSummary({ name, root, graph, entries: cleanEntries, agents });
  const hasConnectionsSummary = !!connections;
  const throughLines = normalizeThroughLines(agents.throughLines, root, !hasConnectionsSummary);
  const out = {
    'api.json': buildApiJson({ name, description, root, host, hasGraph, agents, includeIndexMd, throughLines, themes, hasConnectionsSummary }),
    'sitemap.md': buildSitemapMd({ name, description, root, entries: cleanEntries, includeIndexMd, agents, throughLines, themes, hasConnectionsSummary }),
    'skills.md': buildSkillsMd({ name, root, agents, hasConnectionsSummary }),
    'rss.xml': buildRssXml({ name, description, root, entries, rssKinds: agents.rssKinds }),
    'entries.json': JSON.stringify({ entries: cleanEntries }, null, 2) + '\n',
  };
  if (connections) {
    out['connections.md'] = connections.markdown;
    out['data/connections-summary.json'] = connections.json;
  }
  return out;
}
