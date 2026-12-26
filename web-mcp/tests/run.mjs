#!/usr/bin/env node
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Web MCP Kit.
// node tests/run.mjs
// Starts the server as a child process, speaks JSON-RPC to it over stdio, and checks every tool
// against the tiny site, the no-graph case, the owner tools, and that every url is absolute and canonical.
// The owner tests run on a copy of the tiny site in a temp folder, so the repo's files never change.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'server', 'wip-web-mcp.mjs');
const TINY = path.join(ROOT, 'examples', 'tiny-site');
const BASE = 'https://tiny-site.example/';

let passed = 0, failed = 0;
const check = (name, ok, detail) => {
  if (ok) { passed++; process.stdout.write(`  ok   ${name}\n`); }
  else { failed++; process.stdout.write(`  FAIL ${name}${detail ? `\n       ${String(detail).slice(0, 400)}` : ''}\n`); }
};
const section = (s) => process.stdout.write(`\n${s}\n`);

// The canonical url of every tiny-site entry, resolved the way the contract says.
const canonical = new Set(JSON.parse(fs.readFileSync(path.join(TINY, 'entries.json'), 'utf8')).entries.map((e) => new URL(e.url, BASE).href));
const seenUrls = [];
function collectUrls(v, key) {
  if (Array.isArray(v)) v.forEach((x) => collectUrls(x, key));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) collectUrls(x, k);
  else if (typeof v === 'string' && (key === 'url' || key === 'original_url')) seenUrls.push({ key, url: v });
}

function start(args) {
  const child = spawn(process.execPath, [SERVER, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', next = 1;
  const waiting = new Map();
  const extra = [];
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      const msg = JSON.parse(line);
      const id = Array.isArray(msg) ? 'batch' : msg.id;
      if (waiting.has(id)) { waiting.get(id)(msg); waiting.delete(id); } else extra.push(msg);
    }
  });
  child.stderr.on('data', () => {});
  const timeout = (p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timed out')), 5000))]);
  const api = {
    raw: (line, id) => timeout(new Promise((resolve) => { waiting.set(id, resolve); child.stdin.write(line + '\n'); })),
    rpc: (method, params) => { const id = next++; return api.raw(JSON.stringify({ jsonrpc: '2.0', id, method, params }), id); },
    notify: (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'),
    call: async (name, args = {}) => {
      const res = await api.rpc('tools/call', { name, arguments: args });
      if (res.result) collectUrls(res.result.structuredContent);
      return res;
    },
    tools: async () => (await api.rpc('tools/list', {})).result.tools.map((t) => t.name),
    extra,
    stop: () => new Promise((resolve) => { child.on('exit', resolve); child.stdin.end(); }),
  };
  return api;
}

const out = (res) => res.result && res.result.structuredContent;
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// ---------------------------------------------------------------------------
section('Protocol');
{
  const s = start(['--config', path.join(TINY, 'site.config.json')]);
  const init = await s.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'tests', version: '1' } });
  check('initialize echoes a supported protocol version', init.result && init.result.protocolVersion === '2025-06-18', JSON.stringify(init));
  check('initialize names the server and offers tools and resources', init.result.serverInfo.name === 'wip-web-mcp' && init.result.capabilities.tools && init.result.capabilities.resources);
  check('initialize gives instructions that say to link the original', /canonical url/.test(init.result.instructions));
  const old = await s.rpc('initialize', { protocolVersion: '1999-01-01', capabilities: {} });
  check('an unknown protocol version gets the newest one back', old.result.protocolVersion === '2025-11-25', old.result.protocolVersion);
  s.notify('notifications/initialized');
  const ping = await s.rpc('ping');
  check('ping answers with an empty result', ping.result && Object.keys(ping.result).length === 0);
  check('a notification gets no reply', s.extra.length === 0, JSON.stringify(s.extra));
  const nope = await s.rpc('no/such/method', {});
  check('an unknown method is -32601', nope.error && nope.error.code === -32601);
  const bad = await s.raw('{not json', null);
  check('a line that is not JSON is -32700', bad.error && bad.error.code === -32700);
  const batch = await s.raw(JSON.stringify([{ jsonrpc: '2.0', id: 'b1', method: 'ping' }, { jsonrpc: '2.0', id: 'b2', method: 'ping' }]), 'batch');
  check('a batch gets a batch of replies', Array.isArray(batch) && batch.length === 2);
  const unknownTool = await s.rpc('tools/call', { name: 'nope', arguments: {} });
  check('an unknown tool is -32602', unknownTool.error && unknownTool.error.code === -32602);
  const missing = await s.rpc('tools/call', { name: 'search', arguments: {} });
  check('a missing required argument is -32602', missing.error && missing.error.code === -32602);
  const tl = (await s.rpc('tools/list', {})).result.tools;
  check('every tool has a description and an object input schema', tl.every((t) => t.description && t.inputSchema && t.inputSchema.type === 'object'));
  check('the public tools are marked read-only', tl.every((t) => t.annotations && t.annotations.readOnlyHint === true));
  await s.stop();
}

// ---------------------------------------------------------------------------
section('Tiny site with its graph (no --owner)');
{
  const s = start(['--config', path.join(TINY, 'site.config.json')]);
  await s.rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {} });
  const names = await s.tools();
  check('tools: search, get_entry, list_entries, related, connection', ['search', 'get_entry', 'list_entries', 'related', 'connection'].every((n) => names.includes(n)), names.join(', '));
  check('owner tools are absent without --owner', !names.includes('propose_link') && !names.includes('clear_connections'), names.join(', '));
  const denied = await s.rpc('tools/call', { name: 'clear_connections', arguments: {} });
  check('calling an owner tool without --owner is refused', denied.error && denied.error.code === -32602);

  // search
  let r = out(await s.call('search', { query: 'harbor lights' }));
  check('search finds by title', r.results[0] && r.results[0].id === 'harbor-lights-ep', JSON.stringify(r.results.map((x) => x.id)));
  const first = r.results[0];
  check('search results carry id, title, kind, date, snippet and url', ['id', 'title', 'kind', 'date', 'snippet', 'url'].every((k) => first[k]), JSON.stringify(first));
  r = out(await s.call('search', { query: 'Rosa Imbert' }));
  check('search finds by people', r.results.some((x) => x.id === 'lantern-setlist-app') && r.results.some((x) => x.matched_in.includes('people')));
  r = out(await s.call('search', { query: 'ceramics' }));
  check('search finds by tag', r.results.length === 2 && r.results.every((x) => x.matched_in.includes('tags')), JSON.stringify(r.results));
  r = out(await s.call('search', { query: 'field recordings' }));
  check('search finds by text, with a snippet from the text', r.results[0] && r.results[0].id === 'notes-on-tide-tables' && /field recordings/.test(r.results[0].snippet));
  r = out(await s.call('search', { query: 'Mina' }));
  check('search finds people the graph links to an entry', r.results.some((x) => x.id === 'quiet-harbor-film'));
  r = out(await s.call('search', { query: 'kiln', limit: 1 }));
  check('search respects limit and reports the total', r.results.length === 1 && r.total === 2, JSON.stringify(r));
  r = out(await s.call('search', { query: 'submarine' }));
  check('search with no match returns an empty list and says so', r.results.length === 0 && /Nothing/.test(r.summary));
  r = out(await s.call('search', { query: 'otto submarine' }));
  check('search falls back to some of the words', r.match === 'some words' && r.results.length > 0);

  // get_entry
  r = await s.call('get_entry', { id: 'harbor-lights-ep' });
  const e = out(r);
  check('get_entry returns the full Markdown text', /\*\*Otto Linden\*\*/.test(e.text) && /ferry horn/.test(e.text));
  check('get_entry returns fields and links', e.fields.role === 'Songwriter, producer' && e.links[0].url === 'https://music.tiny-site.example/harbor-lights');
  check('get_entry returns the canonical url', e.url === 'https://tiny-site.example/notes/harbor-lights-ep');
  check('get_entry points to the graph node', e.graph && e.graph.node_id === 'w:harbor-lights');
  r = out(await s.call('get_entry', { id: 'https://tiny-site.example/notes/kiln-diary-spring' }));
  check('get_entry accepts the canonical url as the id', r.id === 'kiln-diary-spring');
  r = await s.call('get_entry', { id: 'no-such-entry' });
  check('get_entry on an unknown id is a tool error that suggests search', r.result.isError === true && /search/.test(r.result.content[0].text));

  // list_entries
  r = out(await s.call('list_entries', {}));
  check('list_entries lists every entry, newest first', r.total === 7 && r.entries[0].id === 'quiet-harbor-film' && r.entries[6].id === 'harbor-lights-ep');
  check('list_entries counts the kinds', r.kinds.record === 1 && Object.keys(r.kinds).length === 7);
  r = out(await s.call('list_entries', { kind: 'essay' }));
  check('list_entries filters by kind', r.total === 1 && r.entries[0].id === 'notes-on-tide-tables');
  r = out(await s.call('list_entries', { since: '2023' }));
  check('list_entries filters by date (since 2023)', r.total === 3 && r.entries.every((x) => x.date >= '2023'));
  r = out(await s.call('list_entries', { since: '2024-05' }));
  check('list_entries filters by month (since 2024-05)', r.total === 1 && r.entries[0].id === 'quiet-harbor-film');
  r = out(await s.call('list_entries', { limit: 2, offset: 2 }));
  check('list_entries pages with limit and offset', r.entries.length === 2 && r.entries[0].id === 'lantern-setlist-app');

  // related
  r = out(await s.call('related', { name_or_id: 'Otto Linden' }));
  const labels = r.connections.map((c) => c.label);
  check('related lists who and what a person is linked to', ['Harbor Lights', 'The Paper Lanterns', 'Low Tide Records', 'Juniper Vale', 'Notes on Tide Tables'].every((l) => labels.includes(l)), labels.join(', '));
  const hl = r.connections.find((c) => c.label === 'Harbor Lights');
  check('each edge has its verb and the entry that proves it', hl.edges[0].verb === 'co-wrote, played bass' && hl.edges[0].proof.entry_id === 'harbor-lights-ep' && hl.edges[0].proof.url === 'https://tiny-site.example/notes/harbor-lights-ep');
  const lt = r.connections.find((c) => c.label === 'Low Tide Records');
  check('an edge from a public page links to that page, marked external', lt.edges.some((x) => x.proof && x.proof.external && x.proof.url === 'https://lowtide.tiny-site.example/about'));
  check('a node off the site keeps its own url apart (original_url)', lt.original_url === 'https://lowtide.tiny-site.example' && !lt.url);
  r = out(await s.call('related', { name_or_id: 'otto', kind: 'group' }));
  check('related filters by kind', r.connections.length === 1 && r.connections[0].label === 'The Paper Lanterns');
  r = out(await s.call('related', { name_or_id: 'glaze-study-4' }));
  check('related takes an entry id', r.node.id === 'w:glaze-4' && r.connections.some((c) => c.label === 'Port Ellery'));
  r = out(await s.call('related', { name_or_id: 'J. Vale' }));
  check('related finds a node by alias', r.node.id === 'juniper');
  r = out(await s.call('related', { name_or_id: 'Lantern' }));
  check('related prefers an exact label', r.node.id === 'pr:lantern', JSON.stringify(r.node));
  r = await s.call('related', { name_or_id: 'Nobody Here' });
  check('related on an unknown name is a tool error', r.result.isError === true);

  // connection: the test question
  r = out(await s.call('connection', { a: 'Otto Linden', b: 'Juniper Vale' }));
  const ids = r.shared_entries.map((x) => x.id);
  check('connection answers "What did Otto Linden work on with Juniper Vale?"', ids.includes('harbor-lights-ep') && ids.includes('paper-lanterns-winter-tour'), ids.join(', '));
  check('connection returns the direct link with its source', r.direct.length === 1 && r.direct[0].proof.said === '2024-01-09');
  check('connection shows shared nodes with both sides\' edges', r.shared_nodes.some((c) => c.id === 'w:harbor-lights' && c.with_a.length && c.with_b.length));
  r = out(await s.call('connection', { a: 'Mina Okafor', b: 'Rosa Imbert' }));
  check('connection finds a short path between two people with nothing shared', r.shared_entries.length === 0 && r.paths.length === 2 && r.paths.every((p) => p.length === 4 && p[1].to.label === 'Juniper Vale'), JSON.stringify(r.paths.map((p) => p.map((x) => x.to.label))));
  check('every path step has a verb', r.paths.every((p) => p.every((step) => step.verb && step.from && step.to)));
  r = out(await s.call('connection', { a: 'Mina Okafor', b: 'Rosa Imbert', max_depth: 3 }));
  check('connection stops at max_depth', r.paths.length === 0 && /No path/.test(r.summary));

  // resources
  const rl = await s.rpc('resources/list', {});
  check('resources/list lists every entry', rl.result.resources.length === 7 && rl.result.resources[0].uri.startsWith('entry://tiny-site.example/'));
  const rr = await s.rpc('resources/read', { uri: rl.result.resources[0].uri });
  check('resources/read returns Markdown with the original url', /Original: https:\/\/tiny-site\.example\/notes\//.test(rr.result.contents[0].text));
  await s.stop();
}

// ---------------------------------------------------------------------------
section('Tiny site without a graph (entries from a module)');
{
  const s = start(['--config', path.join(TINY, 'site.no-graph.config.json')]);
  const init = await s.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  check('instructions do not mention a graph', !/related/.test(init.result.instructions));
  const names = await s.tools();
  check('the graph tools are absent', !names.includes('related') && !names.includes('connection'), names.join(', '));
  check('search, get_entry and list_entries are there', ['search', 'get_entry', 'list_entries'].every((n) => names.includes(n)));
  const rel = await s.rpc('tools/call', { name: 'related', arguments: { name_or_id: 'Otto Linden' } });
  check('calling related is refused', rel.error && rel.error.code === -32602);
  let r = out(await s.call('search', { query: 'Otto Linden' }));
  check('search still finds people from the entries', r.results.some((x) => x.id === 'harbor-lights-ep'));
  r = out(await s.call('search', { query: 'Mina Okafor' }));
  check('search finds people listed on the entry', r.results.some((x) => x.id === 'quiet-harbor-film'));
  r = out(await s.call('get_entry', { id: 'lantern-setlist-app' }));
  check('get_entry works and has no graph block', r.title === 'Lantern: a setlist app' && !r.graph);
  r = out(await s.call('list_entries', { kind: 'film' }));
  check('list_entries works', r.total === 1);
  await s.stop();
}

// ---------------------------------------------------------------------------
section('Owner tools (--owner, on a temp copy)');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-test-'));
  for (const f of fs.readdirSync(TINY)) if (fs.statSync(path.join(TINY, f)).isFile()) fs.copyFileSync(path.join(TINY, f), path.join(tmp, f));
  const graphFile = path.join(tmp, 'graph.json');
  const before = sha(graphFile);
  const s = start(['--config', path.join(tmp, 'site.config.json'), '--owner']);
  await s.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  const names = await s.tools();
  check('owner tools appear with --owner', names.includes('propose_link') && names.includes('clear_connections'), names.join(', '));
  const defs = (await s.rpc('tools/list', {})).result.tools;
  check('clear_connections is marked destructive', defs.find((t) => t.name === 'clear_connections').annotations.destructiveHint === true);

  // propose_link
  let r = out(await s.call('propose_link', { from: 'Rosa Imbert', verb: 'mixed', to: 'Harbor Lights', url: 'https://lowtide.tiny-site.example/credits', quote: 'Mixed by Rosa Imbert' }));
  const queue = path.join(tmp, 'private', 'review-queue.jsonl');
  const lines = fs.existsSync(queue) ? fs.readFileSync(queue, 'utf8').trim().split('\n') : [];
  check('propose_link appends to the review queue', lines.length === 1 && JSON.parse(lines[0]).status === 'pending');
  check('propose_link matches names to graph nodes', r.queued.from_node === 'rosa' && r.queued.to_node === 'w:harbor-lights');
  check('propose_link leaves the published graph alone', sha(graphFile) === before);
  const bad = await s.call('propose_link', { from: 'A', verb: 'knows', to: 'B', url: 'not a url', quote: 'q' });
  check('propose_link needs a real url', bad.result.isError === true);

  // clear_connections: first call only describes
  const plan = out(await s.call('clear_connections', {}));
  check('clear_connections first returns what would be archived', plan.cleared === false && plan.would_archive.length === 1 && plan.would_archive[0].file === 'graph.json' && plan.would_archive[0].edges === 18, JSON.stringify(plan));
  check('the plan names the configured trashDir/<date>/ destination', /^private\/_trash\/\d{4}-\d{2}-\d{2}\/graph\.json$/.test(plan.would_archive[0].moves_to), plan.would_archive[0].moves_to);
  check('the plan echoes a confirmation token in its summary', /^clear-[0-9a-f]{8}$/.test(plan.confirm_token) && plan.summary.includes(plan.confirm_token));
  check('the plan gives a short phrase for the owner to say', plan.owner_phrase === 'archive 18 links from graph.json' && plan.summary.includes(plan.owner_phrase), plan.owner_phrase);
  check('the description tells the agent to get the owner\'s own OK', /Never confirm on your own/.test(defs.find((t) => t.name === 'clear_connections').description) && /owner's own message/.test(defs.find((t) => t.name === 'clear_connections').description));
  check('nothing moved after the first call', sha(graphFile) === before);
  const wrong = await s.call('clear_connections', { confirm: 'clear-00000000', owner_said: plan.owner_phrase });
  check('a wrong token is refused and nothing moves', wrong.result.isError === true && sha(graphFile) === before);
  const noPhrase = await s.call('clear_connections', { confirm: plan.confirm_token });
  check('the right token with no owner_said is refused and nothing moves', noPhrase.result.isError === true && /owner_said is missing/.test(noPhrase.result.content[0].text) && sha(graphFile) === before);
  const wrongPhrase = await s.call('clear_connections', { confirm: plan.confirm_token, owner_said: 'archive everything' });
  check('the right token with a different phrase is refused and nothing moves', wrongPhrase.result.isError === true && /does not match the phrase/.test(wrongPhrase.result.content[0].text) && sha(graphFile) === before);
  const done = out(await s.call('clear_connections', { confirm: plan.confirm_token, owner_said: plan.owner_phrase }));
  const archived = path.join(tmp, plan.would_archive[0].moves_to);
  check('the token and the owner\'s exact phrase archive', done.cleared === true && done.archived.length === 1);
  check('the graph is in _trash, byte for byte (nothing deleted)', fs.existsSync(archived) && sha(archived) === before);
  const reset = JSON.parse(fs.readFileSync(graphFile, 'utf8'));
  check('the graph file is reset to an empty graph', Array.isArray(reset.nodes) && reset.nodes.length === 0 && reset.edges.length === 0);
  check('the review queue is kept', fs.existsSync(queue) && fs.readFileSync(queue, 'utf8').trim().split('\n').length === 1);
  r = await s.call('related', { name_or_id: 'Otto Linden' });
  check('after the reset the graph is empty', r.result.isError === true);
  const again = out(await s.call('clear_connections', {}));
  check('a second clear the same day would not overwrite the first archive', /graph-2\.json$/.test(again.would_archive[0].moves_to), again.would_archive[0].moves_to);
  r = out(await s.call('search', { query: 'harbor' }));
  check('search still works after the reset', r.results.length > 0);
  await s.stop();
  fs.rmSync(tmp, { recursive: true, force: true }); // the temp copy only
}

// ---------------------------------------------------------------------------
section('Where archives go when trashDir is not set');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-test-'));
  const copy = (to) => { fs.mkdirSync(to, { recursive: true }); for (const f of ['entries.json', 'graph.json']) fs.copyFileSync(path.join(TINY, f), path.join(to, f)); };
  // The config next to the graph, no trashDir: the default _trash would sit inside the graph's folder. Refused.
  copy(path.join(tmp, 'same'));
  fs.writeFileSync(path.join(tmp, 'same', 'site.config.json'), JSON.stringify({ name: 'Same folder', baseUrl: BASE, entries: { file: 'entries.json' }, graph: { file: 'graph.json' } }));
  let s = start(['--config', path.join(tmp, 'same', 'site.config.json'), '--owner']);
  await s.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  let r = await s.call('clear_connections', {});
  check('a default trashDir inside the graph\'s own folder is refused', r.result.isError === true && /trashDir/.test(r.result.content[0].text));
  check('nothing moved after the refusal', fs.existsSync(path.join(tmp, 'same', 'graph.json')) && !fs.existsSync(path.join(tmp, 'same', '_trash')));
  await s.stop();
  // The same layout with trashDir set explicitly: the owner's choice, allowed.
  fs.writeFileSync(path.join(tmp, 'same', 'site.config.json'), JSON.stringify({ name: 'Same folder', baseUrl: BASE, entries: { file: 'entries.json' }, graph: { file: 'graph.json' }, trashDir: '_trash' }));
  s = start(['--config', path.join(tmp, 'same', 'site.config.json'), '--owner']);
  await s.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  r = out(await s.call('clear_connections', {}));
  check('a trashDir set in the config is allowed, even there', r.cleared === false && /^_trash\//.test(r.would_archive[0].moves_to));
  await s.stop();
  const folder = path.join(tmp, 'custom');
  copy(folder);
  const graph = path.join(folder, 'graph.json');
  const extra = path.join(folder, 'supplement.json');
  const cfg = path.join(folder, 'site.config.json');
  const original = sha(graph);
  fs.writeFileSync(extra, '{}');
  fs.writeFileSync(graph + '.archived', 'keep me');
  const custom = async (archive) => {
    fs.writeFileSync(cfg, JSON.stringify({ name: 'Custom list', baseUrl: BASE, entries: { file: 'entries.json' }, graph: { file: 'graph.json', archive }, trashDir: '_trash' }));
    const client = start(['--config', cfg, '--owner']);
    await client.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    return client;
  };
  s = await custom(['supplement.json']);
  r = await s.call('clear_connections', {});
  check('refuse an archive that omits the graph', r.result.isError && /graph.file/.test(r.result.content[0].text));
  check('both files survive a rejected plan', sha(graph) === original && fs.existsSync(extra) && !fs.existsSync(path.join(folder, '_trash')));
  await s.stop();
  s = await custom(['graph.json', 'supplement.json']);
  const both = out(await s.call('clear_connections', {}));
  const confirmBoth = { confirm: both.confirm_token, owner_said: both.owner_phrase };
  const backup = path.join(folder, both.would_archive[0].moves_to);
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  fs.writeFileSync(backup, 'older backup');
  r = await s.call('clear_connections', confirmBoth);
  check('a destination appearing after preview invalidates confirmation', r.result.isError && sha(graph) === original && fs.readFileSync(backup, 'utf8') === 'older backup');
  const retry = out(await s.call('clear_connections', {}));
  r = out(await s.call('clear_connections', { confirm: retry.confirm_token, owner_said: retry.owner_phrase }));
  check('archive both originals before reset', r.archived.length === 2 && sha(path.join(folder, r.archived[0].to)) === original && fs.readFileSync(path.join(folder, r.archived[1].to), 'utf8') === '{}' && !fs.existsSync(extra));
  check('keep existing .archived siblings', fs.readFileSync(graph + '.archived', 'utf8') === 'keep me');
  await s.stop();
  // The graph in a published data folder, the config above it, no trashDir: archives go next to the config.
  copy(path.join(tmp, 'site', 'data'));
  fs.writeFileSync(path.join(tmp, 'site', 'site.config.json'), JSON.stringify({ name: 'Data folder', baseUrl: BASE, entries: { file: 'data/entries.json' }, graph: { file: 'data/graph.json' } }));
  s = start(['--config', path.join(tmp, 'site', 'site.config.json'), '--owner']);
  await s.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  r = out(await s.call('clear_connections', {}));
  check('by default archives go to _trash/ next to the config, not into the data folder', /^_trash\/\d{4}-\d{2}-\d{2}\/graph\.json$/.test(r.would_archive[0].moves_to), r.would_archive[0].moves_to);
  r = out(await s.call('clear_connections', { confirm: r.confirm_token, owner_said: r.owner_phrase }));
  check('and the archive lands there', r.cleared === true && fs.readdirSync(path.join(tmp, 'site', '_trash')).length === 1 && !fs.existsSync(path.join(tmp, 'site', 'data', '_trash')));
  await s.stop();
  fs.rmSync(tmp, { recursive: true, force: true }); // the temp folder only
}

// ---------------------------------------------------------------------------
section('Every returned url is absolute and canonical');
{
  const bad = [];
  for (const { key, url } of seenUrls) {
    let u;
    try { u = new URL(url); } catch { bad.push(`${key}: ${url} (not absolute)`); continue; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') bad.push(`${key}: ${url} (not http)`);
    if (u.origin === new URL(BASE).origin && !canonical.has(url)) bad.push(`${key}: ${url} (on the site but not an entry's canonical url)`);
  }
  check(`all ${seenUrls.length} urls are absolute http(s)`, seenUrls.length > 50 && bad.filter((b) => !/canonical/.test(b)).length === 0, bad.join('; '));
  check('every on-site url is an entry\'s canonical url', bad.filter((b) => /canonical/.test(b)).length === 0, bad.join('; '));
}

process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
