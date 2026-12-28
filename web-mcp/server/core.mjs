// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Web MCP Kit.
// Shared read-only core for WIP Computer Web MCP Kit (no owner tools imported here).

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const VERSION = '0.2.0';
export const DISCOVER_VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const INIT_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const MODERN_VERSION = '2026-07-28';
const PEOPLE_KINDS = new Set(['person', 'group', 'band', 'artist']);

// ---------------------------------------------------------------------------
// Small helpers

export const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map((x) => String(x)).filter(Boolean);
export const plain = (md) => String(md || '')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/[*_`#>]+/g, '')
  .replace(/\s+/g, ' ')
  .trim();
export const isHttp = (u) => { try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:'; } catch { return false; } };
export const clampInt = (v, def, min, max) => { const n = Number.isFinite(Number(v)) ? Math.floor(Number(v)) : def; return Math.min(max, Math.max(min, n)); };
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const log = (...a) => process.stderr.write(`[wip-web-mcp] ${a.join(' ')}\n`);

export class ToolError extends Error {
  constructor(msg, data) { super(msg); this.data = data; }
}

// "2024.04.18", "2024-04-18", "2024-04", "2024", a range like "2005-2008" all become an ISO date prefix, or null.
export function normDate(v) {
  if (v == null || v === '') return null;
  const m = String(v).match(/(\d{4})(?:[-./](\d{1,2})(?!\d)(?:[-./](\d{1,2})(?!\d))?)?/);
  if (!m) return null;
  if (!m[2] || +m[2] < 1 || +m[2] > 12) return m[1];
  return [m[1], m[2].padStart(2, '0'), m[3] && m[3].padStart(2, '0')].filter(Boolean).join('-');
}

const resolveUrl = (u, base) => {
  if (!u) return null;
  try { return new URL(String(u), base).href; } catch { return null; }
};

// ---------------------------------------------------------------------------
// The site adapter: one config file, its entries, and (optionally) its graph

export function loadConfig(file, { readOnlyHttp = false } = {}) {
  const abs = path.resolve(file);
  const realPath = fs.realpathSync(abs);
  const dir = path.dirname(realPath);
  const raw = JSON.parse(fs.readFileSync(realPath, 'utf8'));
  const rel = (p) => (p ? path.resolve(dir, p) : null);
  if (!raw.name) throw new Error(`${file}: "name" is missing`);
  if (!raw.baseUrl || !isHttp(raw.baseUrl)) throw new Error(`${file}: "baseUrl" must be an absolute http(s) URL`);
  const ent = typeof raw.entries === 'string' ? { file: raw.entries } : raw.entries || {};
  if (!ent.file && !ent.module) throw new Error(`${file}: "entries" needs a "file" (JSON index) or a "module" (exports entries())`);
  if (readOnlyHttp && ent.module) throw new Error(`${file}: HTTP mode is strictly read-only and refuses entries.module`);
  let graph = null;
  if (raw.graph) {
    const g = typeof raw.graph === 'string' ? { file: raw.graph } : raw.graph;
    if (!g.file && !g.module) throw new Error(`${file}: "graph" needs a "file" (nodes and edges JSON) or a "module" (exports graph())`);
    if (readOnlyHttp && g.module) throw new Error(`${file}: HTTP mode is strictly read-only and refuses graph.module`);
    const archive = arr(g.archive).map(rel);
    graph = { file: rel(g.file), module: rel(g.module), archive: archive.length ? archive : g.file ? [rel(g.file)] : [] };
  }
  return {
    path: abs,
    realPath,
    dir,
    name: String(raw.name),
    description: raw.description ? String(raw.description) : '',
    baseUrl: new URL(raw.baseUrl).href,
    origin: new URL(raw.baseUrl).origin,
    entries: { file: rel(ent.file), module: rel(ent.module) },
    graph,
    agents: raw.agents && typeof raw.agents === 'object' ? raw.agents : {},
    release: raw.release ? String(raw.release) : null,
    reviewQueue: readOnlyHttp ? null : rel(raw.reviewQueue || 'review-queue.jsonl'),
    trashDir: readOnlyHttp ? null : (rel(raw.trashDir) || path.join(dir, '_trash')),
    trashDirSet: readOnlyHttp ? false : !!raw.trashDir,
  };
}

async function importFresh(file) {
  return import(`${pathToFileURL(file).href}?v=${Date.now()}`);
}

const KNOWN = new Set(['id', 'title', 'kind', 'date', 'text', 'url', 'people', 'tags', 'links']);

export async function loadEntries(cfg) {
  let list;
  if (cfg.entries.file) {
    const j = JSON.parse(fs.readFileSync(cfg.entries.file, 'utf8'));
    list = Array.isArray(j) ? j : j.entries;
  } else {
    const mod = await importFresh(cfg.entries.module);
    const fn = mod.entries || (mod.default && mod.default.entries) || mod.default;
    if (typeof fn !== 'function') throw new Error(`${cfg.entries.module} must export a function entries()`);
    list = await fn();
  }
  if (!Array.isArray(list)) throw new Error('entries must be an array of {id, title, kind, date, text, url}');
  const warnings = [];
  const out = [];
  const seen = new Set();
  for (const e of list) {
    if (!e || !e.id || !e.title) { warnings.push(`skipped an entry without id or title: ${JSON.stringify(e).slice(0, 80)}`); continue; }
    const id = String(e.id);
    if (seen.has(id)) { warnings.push(`skipped a second entry with id "${id}"`); continue; }
    const url = resolveUrl(e.url, cfg.baseUrl);
    if (!url || !isHttp(url) || new URL(url).origin !== cfg.origin) { warnings.push(`skipped "${id}": its url (${e.url}) is not on ${cfg.origin}`); continue; }
    seen.add(id);
    const fields = {};
    for (const [k, v] of Object.entries(e)) if (!KNOWN.has(k)) fields[k] = v;
    const links = (Array.isArray(e.links) ? e.links : [])
      .map((l) => (typeof l === 'string' ? { url: l } : l || {}))
      .map((l) => ({ label: String(l.label || l.title || l.url || l.href || ''), url: resolveUrl(l.url || l.href, url) }))
      .filter((l) => l.url && isHttp(l.url));
    out.push({
      id,
      title: String(e.title),
      kind: String(e.kind || 'entry'),
      date: normDate(e.date),
      rawDate: e.date != null ? String(e.date) : null,
      text: String(e.text || ''),
      url,
      people: arr(e.people),
      tags: arr(e.tags),
      links,
      fields,
      graphPeople: [],
    });
  }
  return { entries: out, warnings };
}

async function loadGraphData(g) {
  if (g.file) {
    if (!fs.existsSync(g.file)) return { nodes: [], edges: [], missing: true };
    return JSON.parse(fs.readFileSync(g.file, 'utf8'));
  }
  const mod = await importFresh(g.module);
  const fn = mod.graph || (mod.default && mod.default.graph) || mod.default;
  if (typeof fn !== 'function') throw new Error(`${g.module} must export a function graph()`);
  return fn();
}

export async function buildSite(cfg) {
  const { entries, warnings } = await loadEntries(cfg);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const byUrl = new Map();
  const byTitle = new Map();
  for (const e of entries) {
    byUrl.set(e.url, [...(byUrl.get(e.url) || []), e]);
    const t = norm(e.title);
    byTitle.set(t, [...(byTitle.get(t) || []), e]);
  }
  const site = { cfg, entries, byId, byUrl, byTitle, warnings, graph: null };
  if (cfg.graph) site.graph = buildGraph(site, await loadGraphData(cfg.graph));
  return site;
}

function uniqueByUrl(site, u) {
  const list = site.byUrl.get(resolveUrl(u, site.cfg.baseUrl)) || [];
  return list.length === 1 ? list[0] : null;
}

function nodeEntry(site, n) {
  const e = n.entry;
  if (typeof e === 'string') return site.byId.get(e) || uniqueByUrl(site, e);
  if (e && typeof e === 'object') {
    if (e.id != null && site.byId.get(String(e.id))) return site.byId.get(String(e.id));
    if (e.url) { const hit = uniqueByUrl(site, e.url); if (hit) return hit; }
    const want = e.title || (!e.id && e.section) || null;
    if (want) {
      let c = site.byTitle.get(norm(want)) || [];
      const f = (key) => { if (e[key] && c.length > 1) { const k = c.filter((x) => norm(x.fields[key]) === norm(e[key])); if (k.length) c = k; } };
      if (e.page) c = c.filter((x) => !x.fields.page || norm(x.fields.page) === norm(e.page));
      if (e.title) f('section');
      if (c.length) return c[0];
    }
  }
  if (n.url) return uniqueByUrl(site, n.url);
  return null;
}

function buildGraph(site, data) {
  const nodes = new Map();
  const warnings = [];
  for (const n of data.nodes || []) {
    if (!n || n.id == null) continue;
    const id = String(n.id);
    nodes.set(id, { id, label: String(n.label || n.name || id), kind: String(n.kind || 'thing'), aliases: arr(n.aliases), raw: n, entry: null, extUrl: null });
  }
  for (const node of nodes.values()) {
    node.entry = nodeEntry(site, node.raw);
    if (!node.entry && node.raw.url && isHttp(node.raw.url)) node.extUrl = node.raw.url;
  }
  const edges = [];
  const adj = new Map([...nodes.keys()].map((id) => [id, []]));
  for (const e of data.edges || []) {
    const s = String(e.s ?? e.source ?? ''), t = String(e.t ?? e.target ?? '');
    if (!nodes.has(s) || !nodes.has(t)) { warnings.push(`edge ${s} -> ${t}: an end is not a node`); continue; }
    const edge = { i: edges.length, s, t, verb: String(e.label || e.verb || 'linked to'), kind: e.kind ? String(e.kind) : null, src: e.src || {} };
    edges.push(edge);
    adj.get(s).push(edge);
    if (t !== s) adj.get(t).push(edge);
  }
  const entryNode = new Map();
  for (const node of nodes.values()) {
    if (!node.entry) continue;
    const cur = entryNode.get(node.entry.id);
    if (!cur || (PEOPLE_KINDS.has(cur.kind) && !PEOPLE_KINDS.has(node.kind))) entryNode.set(node.entry.id, node);
  }
  for (const e of site.entries) e.graphPeople = [];
  for (const [eid, node] of entryNode) {
    const ent = site.byId.get(eid);
    const names = new Set(ent.people.map(norm));
    for (const edge of adj.get(node.id)) {
      const other = nodes.get(edge.s === node.id ? edge.t : edge.s);
      if (PEOPLE_KINDS.has(other.kind) && !names.has(norm(other.label))) { names.add(norm(other.label)); ent.graphPeople.push(other.label); }
    }
  }
  const clusters = Array.isArray(data.clusters)
    ? data.clusters.filter((c) => c && c.id != null).map((c) => ({ id: String(c.id), label: String(c.label || c.id) }))
    : [];
  return { nodes, edges, adj, entryNode, warnings, about: data.about || null, clusters, missing: !!data.missing };
}

export function plainGraphForSurfaces(site) {
  const G = site?.graph;
  if (!G || G.missing) return null;
  const nodes = [...G.nodes.values()].map((n) => ({
    id: n.id,
    label: n.label,
    kind: n.kind,
    ...(n.raw?.cluster ? { cluster: String(n.raw.cluster) } : {}),
    ...(n.entry ? { entry_id: n.entry.id, url: n.entry.url } : n.extUrl ? { url: n.extUrl } : {}),
  }));
  const edges = G.edges.map((e) => {
    const p = edgeProof(site, e);
    const proof = p && p.url ? {
      ...(p.entry_id ? { entry_id: p.entry_id } : {}),
      ...(p.title ? { title: p.title } : {}),
      url: p.url,
      ...(p.original_url ? { original_url: p.original_url } : {}),
      ...(p.external ? { external: true } : {}),
    } : null;
    return {
      s: e.s,
      t: e.t,
      verb: e.verb,
      ...(e.kind ? { kind: e.kind } : {}),
      proof,
    };
  });
  return { preResolved: true, about: G.about, clusters: G.clusters, nodes, edges };
}

// ---------------------------------------------------------------------------
// Shapes and queries

function snippet(e, tokens) {
  const text = plain(e.text);
  if (!text) return '';
  const low = norm(text);
  let at = -1;
  for (const t of tokens) { const i = (' ' + low).indexOf(' ' + t); if (i >= 0 && (at < 0 || i < at)) at = i; }
  const start = Math.max(0, (at < 0 ? 0 : at) - 70);
  const s = text.slice(start, start + 200).trim();
  return (start > 0 ? '…' : '') + s + (start + 200 < text.length ? '…' : '');
}

function entryMarkdown(e) {
  const lines = [`# ${e.title}`, '', [e.kind, e.date].filter(Boolean).join(' · '), '', `Original: ${e.url}`];
  const people = [...e.people, ...e.graphPeople];
  if (people.length) lines.push(`People: ${people.join(', ')}`);
  if (e.tags.length) lines.push(`Tags: ${e.tags.join(', ')}`);
  if (e.text) lines.push('', e.text);
  if (e.links.length) lines.push('', 'Links:', ...e.links.map((l) => `- [${l.label}](${l.url})`));
  return lines.join('\n');
}

function nodeRef(site, node) {
  const r = { id: node.id, label: node.label, kind: node.kind };
  if (node.entry) { r.entry_id = node.entry.id; r.url = node.entry.url; }
  else if (node.extUrl) r.original_url = node.extUrl;
  return r;
}

function edgeProof(site, edge) {
  const G = site.graph, src = edge.src || {};
  let ent = null;
  if (src.entry != null) ent = site.byId.get(String(src.entry)) || null;
  if (!ent && src.node != null && G.nodes.get(String(src.node))) ent = G.nodes.get(String(src.node)).entry;
  if (!ent && src.entry == null && src.node == null && !src.url && !src.said) ent = G.nodes.get(edge.t).entry || G.nodes.get(edge.s).entry;
  const p = {};
  if (ent) { p.entry_id = ent.id; p.title = ent.title; p.url = ent.url; }
  if (src.url && isHttp(src.url)) { if (ent) p.original_url = src.url; else { p.url = src.url; p.external = true; if (src.title) p.title = String(src.title); } }
  if (src.quote) p.quote = String(src.quote);
  if (src.said) p.said = String(src.said);
  return Object.keys(p).length ? p : null;
}

function edgeView(site, edge, fromId) {
  const G = site.graph;
  const s = G.nodes.get(edge.s), t = G.nodes.get(edge.t);
  const v = { reads: `${s.label} (${edge.verb}) → ${t.label}`, verb: edge.verb, direction: edge.s === fromId ? 'out' : 'in' };
  if (edge.kind) v.kind = edge.kind;
  const p = edgeProof(site, edge);
  if (p) v.proof = p;
  return v;
}

function searchEntries(site, { query, limit, offset, kind }) {
  const q = norm(query);
  if (!q) throw new ToolError('query is empty');
  const tokens = q.split(' ');
  const pool = kind ? site.entries.filter((e) => norm(e.kind) === norm(kind)) : site.entries;
  const has = (field, t) => (' ' + field).includes(' ' + t);
  const score = (e, needAll) => {
    const f = {
      title: norm(e.title), people: norm([...e.people, ...e.graphPeople].join(' | ')), tags: norm(e.tags.join(' | ')),
      kind: norm(e.kind), text: norm(plain(e.text)),
    };
    const W = { title: 6, people: 5, tags: 3, kind: 2, text: 1 };
    let s = 0, hits = 0;
    const where = new Set();
    for (const t of tokens) {
      let hit = false;
      for (const k of Object.keys(W)) if (has(f[k], t)) { s += W[k]; where.add(k); hit = true; }
      if (hit) hits++;
    }
    if (needAll ? hits < tokens.length : hits === 0) return null;
    if (tokens.length > 1) { if (f.title.includes(q)) s += 10; if (f.people.includes(q)) s += 8; if (f.text.includes(q)) s += 3; }
    return { s, where: [...where] };
  };
  let match = 'all words';
  let hits = pool.map((e) => ({ e, r: score(e, true) })).filter((x) => x.r);
  if (!hits.length && tokens.length > 1) { match = 'some words'; hits = pool.map((e) => ({ e, r: score(e, false) })).filter((x) => x.r); }
  hits.sort((a, b) => b.r.s - a.r.s || String(b.e.date || '').localeCompare(String(a.e.date || '')));
  const page = hits.slice(offset, offset + limit);
  return {
    query,
    total: hits.length,
    match: hits.length ? match : 'none',
    results: page.map(({ e, r }) => ({ id: e.id, title: e.title, kind: e.kind, date: e.date, snippet: snippet(e, tokens), url: e.url, matched_in: r.where })),
    summary: hits.length
      ? `${hits.length} entr${hits.length === 1 ? 'y' : 'ies'} on ${site.cfg.name} match "${query}"${match === 'some words' ? ' (some of the words)' : ''}. Link readers to each url.`
      : `Nothing on ${site.cfg.name} matches "${query}". Try fewer or different words, or list_entries.`,
  };
}

function findEntry(site, idOrUrl) {
  const k = String(idOrUrl || '').trim();
  return site.byId.get(k) || uniqueByUrl(site, k) || null;
}

export function findNode(site, q) {
  const G = site.graph;
  const k = String(q || '').trim();
  if (!k) throw new ToolError('name_or_id is empty');
  if (G.nodes.has(k)) return { node: G.nodes.get(k) };
  const ent = findEntry(site, k);
  if (ent && G.entryNode.get(ent.id)) return { node: G.entryNode.get(ent.id) };
  const n = norm(k);
  const degree = (x) => G.adj.get(x.id).length;
  const all = [...G.nodes.values()];
  const exact = all.filter((x) => norm(x.label) === n || x.aliases.some((a) => norm(a) === n)).sort((a, b) => degree(b) - degree(a));
  if (exact.length) return { node: exact[0], alternatives: exact.slice(1, 6).map((x) => nodeRef(site, x)) };
  const byTitle = (site.byTitle.get(n) || []).map((e) => G.entryNode.get(e.id)).filter(Boolean);
  if (byTitle.length) return { node: byTitle[0] };
  const part = all.filter((x) => (' ' + norm(x.label)).includes(' ' + n) || x.aliases.some((a) => (' ' + norm(a)).includes(' ' + n))).sort((a, b) => degree(b) - degree(a));
  if (part.length === 1) return { node: part[0] };
  if (part.length > 1) return { ambiguous: part.slice(0, 10).map((x) => nodeRef(site, x)) };
  return null;
}

function requireNode(site, q) {
  const f = findNode(site, q);
  if (!f) throw new ToolError(`No one and nothing called "${q}" in the graph. Try search("${q}") for entries.`);
  if (f.ambiguous) throw new ToolError(`"${q}" could mean several things. Call again with one of these ids: ${f.ambiguous.map((x) => `${x.id} (${x.label}, ${x.kind})`).join('; ')}`);
  return f;
}

function related(site, { name_or_id, kind, limit }) {
  const G = site.graph;
  const { node, alternatives } = requireNode(site, name_or_id);
  const groups = new Map();
  for (const edge of G.adj.get(node.id)) {
    const otherId = edge.s === node.id ? edge.t : edge.s;
    const other = G.nodes.get(otherId);
    if (kind && norm(other.kind) !== norm(kind)) continue;
    if (!groups.has(otherId)) groups.set(otherId, { ...nodeRef(site, other), edges: [] });
    groups.get(otherId).edges.push(edgeView(site, edge, node.id));
  }
  const list = [...groups.values()].sort((a, b) => b.edges.length - a.edges.length || a.label.localeCompare(b.label));
  const shown = list.slice(0, limit);
  const out = {
    node: nodeRef(site, node),
    total: list.length,
    connections: shown,
    summary: `${node.label} is linked to ${list.length} ${kind ? kind + ' ' : ''}node${list.length === 1 ? '' : 's'} in ${site.cfg.name}'s graph${list.length > shown.length ? ` (showing ${shown.length})` : ''}. Every edge names the entry that proves it; link readers to that url.`,
  };
  if (alternatives && alternatives.length) out.also_called_that = alternatives;
  return out;
}

function connection(site, { a, b, max_depth }) {
  const G = site.graph;
  const A = requireNode(site, a).node, B = requireNode(site, b).node;
  if (A.id === B.id) throw new ToolError('a and b are the same node');
  const neighbors = (id) => { const m = new Map(); for (const e of G.adj.get(id)) { const o = e.s === id ? e.t : e.s; if (!m.has(o)) m.set(o, []); m.get(o).push(e); } return m; };
  const nA = neighbors(A.id), nB = neighbors(B.id);
  const direct = (nA.get(B.id) || []).map((e) => edgeView(site, e, A.id));
  const shared = [];
  for (const [cid, ea] of nA) {
    if (cid === B.id || !nB.has(cid)) continue;
    const c = G.nodes.get(cid);
    shared.push({ ...nodeRef(site, c), with_a: ea.map((e) => edgeView(site, e, A.id)), with_b: nB.get(cid).map((e) => edgeView(site, e, B.id)) });
  }
  shared.sort((x, y) => (y.url ? 1 : 0) - (x.url ? 1 : 0) || (y.with_a.length + y.with_b.length) - (x.with_a.length + x.with_b.length));
  const proofIds = (m) => { const s = new Set(); for (const es of m.values()) for (const e of es) { const p = edgeProof(site, e); if (p && p.entry_id) s.add(p.entry_id); } return s; };
  const pa = proofIds(nA), pb = proofIds(nB);
  const ids = new Set();
  for (const c of shared) if (c.entry_id) ids.add(c.entry_id);
  for (const id of pa) if (pb.has(id)) ids.add(id);
  for (const d of direct) if (d.proof && d.proof.entry_id) ids.add(d.proof.entry_id);
  if (A.entry) ids.delete(A.entry.id);
  if (B.entry) ids.delete(B.entry.id);
  const sharedEntries = [...ids].map((id) => site.byId.get(id)).filter(Boolean)
    .sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')))
    .map((e) => ({ id: e.id, title: e.title, kind: e.kind, date: e.date, url: e.url }));
  const paths = shortestPaths(site, A.id, B.id, max_depth, 3);
  const summary = direct.length || sharedEntries.length
    ? `${A.label} and ${B.label}: ${direct.length} direct link${direct.length === 1 ? '' : 's'}, ${sharedEntries.length} shared entr${sharedEntries.length === 1 ? 'y' : 'ies'}. Link readers to each url.`
    : paths.length ? `${A.label} and ${B.label} share no entry; the shortest path has ${paths[0].length} step${paths[0].length === 1 ? '' : 's'}.`
      : `No path between ${A.label} and ${B.label} within ${max_depth} steps.`;
  return { a: nodeRef(site, A), b: nodeRef(site, B), direct, shared_entries: sharedEntries, shared_nodes: shared.slice(0, 25), paths, summary };
}

function shortestPaths(site, a, b, maxDepth, k) {
  const G = site.graph;
  const dist = new Map([[a, 0]]), parents = new Map([[a, []]]);
  let frontier = [a];
  for (let d = 1; d <= maxDepth && frontier.length && !dist.has(b); d++) {
    const next = [];
    for (const u of frontier) for (const e of G.adj.get(u)) {
      const v = e.s === u ? e.t : e.s;
      if (!dist.has(v)) { dist.set(v, d); parents.set(v, [u]); next.push(v); }
      else if (dist.get(v) === d && !parents.get(v).includes(u)) parents.get(v).push(u);
    }
    frontier = next;
  }
  if (!dist.has(b)) return [];
  const out = [];
  const walk = (v, tail) => {
    if (out.length >= k) return;
    if (v === a) { out.push([a, ...tail]); return; }
    for (const p of parents.get(v)) walk(p, [v, ...tail]);
  };
  walk(b, []);
  return out.map((ids) => ids.slice(1).map((id, i) => {
    const from = ids[i];
    const edge = G.adj.get(from).find((e) => (e.s === from && e.t === id) || (e.t === from && e.s === id));
    return { from: nodeRef(site, G.nodes.get(from)), to: nodeRef(site, G.nodes.get(id)), ...edgeView(site, edge, from) };
  }));
}

// ---------------------------------------------------------------------------
// Tools, state and JSON-RPC handler

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export function toolDefs(site, extraTools = []) {
  const name = site.cfg.name;
  const tools = [
    {
      name: 'search',
      title: 'Search the site',
      description: `Search ${name} (${site.cfg.baseUrl}) by title, text, people and tags. Returns entries with id, title, kind, date, a short snippet and the canonical url of the original. Cite that url when you answer.`,
      inputSchema: { type: 'object', properties: {
        query: { type: 'string', description: 'Words to look for: a title, a name, a topic.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
        offset: { type: 'integer', minimum: 0, default: 0 },
        kind: { type: 'string', description: 'Only entries of this kind (see list_entries for the kinds).' },
      }, required: ['query'] },
      annotations: READ_ONLY,
      run: (a) => searchEntries(site, { query: a.query, limit: clampInt(a.limit, 10, 1, 50), offset: clampInt(a.offset, 0, 0, 1e6), kind: a.kind }),
    },
    {
      name: 'get_entry',
      title: 'Read an entry',
      description: `Read one entry of ${name} in full: its text (Markdown), fields, links and canonical url. Takes an id from search or list_entries, or the entry's url.`,
      inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'The entry id, or its canonical url.' } }, required: ['id'] },
      annotations: READ_ONLY,
      run: (a) => {
        const e = findEntry(site, a.id);
        if (!e) throw new ToolError(`No entry "${a.id}" on ${name}. Use search to find one.`);
        const out = { id: e.id, title: e.title, kind: e.kind, date: e.date, url: e.url, people: [...e.people, ...e.graphPeople], tags: e.tags, links: e.links, fields: e.fields, text: e.text };
        if (site.graph && site.graph.entryNode.get(e.id)) { const n = site.graph.entryNode.get(e.id); out.graph = { node_id: n.id, connections: site.graph.adj.get(n.id).length, next: `related("${n.id}")` }; }
        out.summary = `${e.title} (${[e.kind, e.date].filter(Boolean).join(', ')}). Original: ${e.url}`;
        return out;
      },
    },
    {
      name: 'list_entries',
      title: 'List entries',
      description: `List entries of ${name}, newest first. Filter by kind and by date. Also returns every kind with its count.`,
      inputSchema: { type: 'object', properties: {
        kind: { type: 'string' },
        since: { type: 'string', description: 'Only entries dated on or after this (YYYY, YYYY-MM or YYYY-MM-DD).' },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
        offset: { type: 'integer', minimum: 0, default: 0 },
      } },
      annotations: READ_ONLY,
      run: (a) => {
        let list = site.entries;
        if (a.kind) list = list.filter((e) => norm(e.kind) === norm(a.kind));
        if (a.since) { const s = normDate(a.since); if (!s) throw new ToolError('since must look like YYYY, YYYY-MM or YYYY-MM-DD'); list = list.filter((e) => e.date && e.date.slice(0, s.length) >= s); }
        list = [...list].sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
        const limit = clampInt(a.limit, 25, 1, 100), offset = clampInt(a.offset, 0, 0, 1e6);
        const kinds = {};
        for (const e of site.entries) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
        return { total: list.length, entries: list.slice(offset, offset + limit).map((e) => ({ id: e.id, title: e.title, kind: e.kind, date: e.date, url: e.url })), kinds, summary: `${list.length} entr${list.length === 1 ? 'y' : 'ies'}${a.kind ? ` of kind ${a.kind}` : ''}${a.since ? ` since ${a.since}` : ''}.` };
      },
    },
  ];
  if (site.graph) {
    tools.push(
      {
        name: 'related',
        title: 'Follow the credits and relationships',
        description: `From ${name}'s published WIP Computer Network Graph: the people, groups, labels, places and projects linked to a name or an entry. Each edge has its verb and the entry that proves it, with the url of the original.`,
        inputSchema: { type: 'object', properties: {
          name_or_id: { type: 'string', description: 'A name (a person, band, label, place, project), a graph node id, or an entry id.' },
          kind: { type: 'string', description: 'Only neighbours of this kind, e.g. person, group, label, place, project, work.' },
          limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
        }, required: ['name_or_id'] },
        annotations: READ_ONLY,
        run: (a) => related(site, { name_or_id: a.name_or_id, kind: a.kind, limit: clampInt(a.limit, 50, 1, 200) }),
      },
      {
        name: 'connection',
        title: 'How two things connect',
        description: `From ${name}'s published WIP Computer Network Graph: how two names or entries connect. Returns direct links, the entries both appear in, and short paths, each step with its proof and url. Use it for questions like "What did A work on with B?"`,
        inputSchema: { type: 'object', properties: {
          a: { type: 'string' }, b: { type: 'string' },
          max_depth: { type: 'integer', minimum: 1, maximum: 6, default: 4 },
        }, required: ['a', 'b'] },
        annotations: READ_ONLY,
        run: (a) => connection(site, { a: a.a, b: a.b, max_depth: clampInt(a.max_depth, 4, 1, 6) }),
      },
    );
  }
  if (extraTools && extraTools.length) tools.push(...extraTools);
  return tools;
}

export function serverInstructions(site) {
  const g = site.graph
    ? ` ${site.cfg.name} publishes a WIP Computer Network Graph: related(name) shows who and what is linked to a person or an entry, and connection(a, b) shows how two connect. Every edge names the entry that proves it.`
    : '';
  return `Read-only access to ${site.cfg.name} (${site.cfg.baseUrl}).${site.cfg.description ? ' ' + site.cfg.description : ''} Use search or list_entries to find entries and get_entry to read one. Every result carries the canonical url of the original: link to it when you answer.${g}`;
}

export async function createState(cfg, { extraTools = null, staticSnapshot = false, releaseId = null, readOnlyHttp = false } = {}) {
  const state = {
    cfg,
    extraTools,
    hasOwnerTools: typeof extraTools === 'function' || (Array.isArray(extraTools) && extraTools.length > 0),
    staticSnapshot,
    readOnlyHttp,
    releaseId: null,
    site: null,
    stamp: '',
  };
  const computeStamp = (targetCfg) => {
    if (staticSnapshot) return targetCfg.realPath;
    const files = [targetCfg.realPath, targetCfg.entries.file, targetCfg.entries.module, targetCfg.graph && targetCfg.graph.file, targetCfg.graph && targetCfg.graph.module].filter(Boolean);
    return files.map((f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } }).join(',');
  };
  const currentStamp = () => {
    const rc = fs.realpathSync(cfg.path);
    if (staticSnapshot) return rc;
    const files = [rc, state.cfg.entries.file, state.cfg.entries.module, state.cfg.graph && state.cfg.graph.file, state.cfg.graph && state.cfg.graph.module].filter(Boolean);
    return files.map((f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } }).join(',');
  };
  let loading = null;
  state.reload = () => {
    if (loading) return loading;
    const p = Promise.resolve().then(async () => {
      const loadedCfg = loadConfig(cfg.path, { readOnlyHttp });
      const loadedSite = await buildSite(loadedCfg);
      const nextReleaseId = releaseId || loadedCfg.release || (staticSnapshot ? path.basename(path.dirname(loadedCfg.realPath)) : null);
      const nextStamp = computeStamp(loadedCfg);
      state.cfg = loadedCfg;
      state.site = loadedSite;
      state.releaseId = nextReleaseId;
      state.stamp = nextStamp;
      for (const w of [...loadedSite.warnings, ...(loadedSite.graph ? loadedSite.graph.warnings : [])].slice(0, 20)) log('warning:', w);
    }).finally(() => {
      if (loading === p) loading = null;
    });
    loading = p;
    return p;
  };
  state.fresh = async () => {
    if (loading) await loading;
    if (currentStamp() !== state.stamp) await state.reload();
  };
  await state.reload();
  return state;
}

function resolveTools(site, state) {
  const extras = typeof state.extraTools === 'function' ? state.extraTools(site) : (state.extraTools || []);
  return toolDefs(site, extras);
}

export async function handle(state, msg, ctx = {}) {
  const { id, method, params = {} } = msg;
  const isRequest = id !== undefined && id !== null;
  const ver = ctx.protocolVersion || msg?.params?._meta?.['io.modelcontextprotocol/protocolVersion'] || null;
  const isModern = ver === MODERN_VERSION;
  const reply = (result) => (isRequest ? { jsonrpc: '2.0', id, result: isModern ? { resultType: 'complete', ...result } : result } : null);
  const fail = (code, message, data) => (isRequest ? { jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } } : null);
  if (msg.jsonrpc !== '2.0' || typeof method !== 'string') return fail(-32600, 'Invalid Request');
  if (!isRequest) return null;
  try {
    await state.fresh();
  } catch (err) {
    log('reload error:', err.message);
    return fail(-32603, state.readOnlyHttp ? 'Could not load the site' : `Could not load the site: ${err.message}`);
  }
  const site = state.site;
  const host = new URL(site.cfg.baseUrl).host;
  switch (method) {
    case 'server/discover':
      return reply({
        resultType: 'complete',
        supportedVersions: DISCOVER_VERSIONS,
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        _meta: {
          'io.modelcontextprotocol/serverInfo': { name: 'wip-web-mcp', title: `WIP Computer Web MCP Kit: ${site.cfg.name}`, version: VERSION },
        },
        instructions: serverInstructions(site),
        ttlMs: 300000,
        cacheScope: 'public',
      });
    case 'initialize': {
      const asked = params.protocolVersion;
      const protocolVersion = INIT_VERSIONS.includes(asked) ? asked : INIT_VERSIONS[0];
      return reply({
        protocolVersion,
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: { name: 'wip-web-mcp', title: `WIP Computer Web MCP Kit: ${site.cfg.name}`, version: VERSION },
        instructions: serverInstructions(site),
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: resolveTools(site, state).map(({ run, ...t }) => t) });
    case 'tools/call': {
      const tool = resolveTools(site, state).find((t) => t.name === params.name);
      if (!tool) return fail(-32602, `Unknown tool: ${params.name}`);
      const args = params.arguments || {};
      for (const k of tool.inputSchema.required || []) if (args[k] == null || args[k] === '') return fail(-32602, `Missing argument: ${k}`);
      try {
        const out = await tool.run(args, state);
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false });
      } catch (err) {
        if (!(err instanceof ToolError)) log('error in', tool.name + ':', err.stack || err.message);
        const out = { error: err.message, ...(err.data || {}) };
        return reply({ content: [{ type: 'text', text: err.message }], structuredContent: out, isError: true });
      }
    }
    case 'resources/list': {
      const start = clampInt(params.cursor, 0, 0, 1e9), size = 200;
      const resources = site.entries.slice(start, start + size).map((e) => ({
        uri: `entry://${host}/${encodeURIComponent(e.id)}`, name: e.id, title: e.title, description: `${[e.kind, e.date].filter(Boolean).join(', ')}. Original: ${e.url}`, mimeType: 'text/markdown',
      }));
      return reply({ resources, ...(start + size < site.entries.length ? { nextCursor: String(start + size) } : {}) });
    }
    case 'resources/templates/list':
      return reply({
        resourceTemplates: [{
          uriTemplate: `entry://${host}/{id}`,
          name: 'site-entry',
          title: `${site.cfg.name} entry`,
          description: 'Read any entry on the site as Markdown by its id.',
          mimeType: 'text/markdown',
        }],
      });
    case 'resources/read': {
      const m = String(params.uri || '').match(/^entry:\/\/[^/]+\/(.+)$/);
      const e = m && site.byId.get(decodeURIComponent(m[1]));
      if (!e) return fail(isModern ? -32602 : -32002, 'Resource not found', { uri: params.uri });
      return reply({ contents: [{ uri: params.uri, mimeType: 'text/markdown', text: entryMarkdown(e) }] });
    }
    default:
      return fail(-32601, `Method not found: ${method}`);
  }
}
