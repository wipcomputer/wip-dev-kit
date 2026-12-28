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
  const rt = await s.rpc('resources/templates/list', {});
  check('resources/templates/list advertises the entry URI template', rt.result.resourceTemplates.length === 1 && rt.result.resourceTemplates[0].uriTemplate === 'entry://tiny-site.example/{id}');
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

// ---------------------------------------------------------------------------
section('Read-only Streamable HTTP (--http)');
{
  const { createHttpServer } = await import('../server/http.mjs');
  const { createState, loadConfig } = await import('../server/core.mjs');
  const { spawnSync } = await import('node:child_process');

  const refusedOwner = spawnSync(process.execPath, [SERVER, '--config', path.join(TINY, 'site.config.json'), '--http', '--owner'], { encoding: 'utf8' });
  check('--http --owner is hard-refused', refusedOwner.status === 2 && /Refused/.test(refusedOwner.stderr), refusedOwner.stderr);

  const refusedModule = spawnSync(process.execPath, [SERVER, '--config', path.join(TINY, 'site.no-graph.config.json'), '--http'], { encoding: 'utf8' });
  check('--http refuses entries.module configs', refusedModule.status !== 0 && /entries\.module/.test(refusedModule.stderr), refusedModule.stderr);

  // Two immutable releases behind a symlink so we can prove atomic reload on switch.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-http-'));
  const relA = path.join(tmp, 'releases', 'sha-aaaa');
  const relB = path.join(tmp, 'releases', 'sha-bbbb');
  fs.mkdirSync(relA, { recursive: true });
  fs.mkdirSync(relB, { recursive: true });
  for (const f of ['entries.json', 'graph.json', 'site.config.json']) {
    fs.copyFileSync(path.join(TINY, f), path.join(relA, f));
    fs.copyFileSync(path.join(TINY, f), path.join(relB, f));
  }
  const entriesB = JSON.parse(fs.readFileSync(path.join(relB, 'entries.json'), 'utf8'));
  entriesB.entries.push({
    id: 'release-b-note', title: 'Release B Signal', kind: 'note', date: '2026-06-01',
    url: '/notes/release-b-note', text: 'Only exists in release B.',
  });
  fs.writeFileSync(path.join(relB, 'entries.json'), JSON.stringify(entriesB, null, 2) + '\n');
  const curLink = path.join(tmp, 'current');
  fs.symlinkSync(relA, curLink);

  const servingOrigin = 'https://dev.tiny-site.example';
  const cfg = loadConfig(path.join(curLink, 'site.config.json'), { readOnlyHttp: true });
  const state = await createState(cfg, { staticSnapshot: true, readOnlyHttp: true });
  const server = createHttpServer(state, { servingOrigin, maxBodyBytes: 65536, rateLimitPerMin: 200 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const httpBase = `http://127.0.0.1:${server.address().port}`;
  const postMcp = (body, headers = {}) => fetch(`${httpBase}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

  const nonHttpState = await createState(cfg);
  let factoryRefused = false;
  try { createHttpServer(nonHttpState, { servingOrigin }); } catch { factoryRefused = true; }
  check('createHttpServer rejects a state created without readOnlyHttp', factoryRefused);

  // 2026-07-28 stateless discovery + header checks
  const modernMeta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
  let resp = await postMcp(
    { jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: modernMeta } },
    { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'server/discover' },
  );
  let body = await resp.json();
  check('HTTP server/discover returns 2026-07-28 stateless metadata', resp.status === 200 && body.result.resultType === 'complete' && body.result.supportedVersions.includes('2026-07-28') && body.result._meta['io.modelcontextprotocol/serverInfo'].name === 'wip-web-mcp', JSON.stringify(body));
  check('HTTP response sets MCP-Protocol-Version and no wildcard CORS without Origin', resp.headers.get('mcp-protocol-version') === '2026-07-28' && !resp.headers.get('access-control-allow-origin'));

  resp = await postMcp(
    { jsonrpc: '2.0', id: 11, method: 'server/discover', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } } },
    { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'server/discover' },
  );
  body = await resp.json();
  check('HTTP modern request without clientCapabilities returns -32602', resp.status === 400 && body.error.code === -32602);

  resp = await postMcp(
    { jsonrpc: '2.0', id: 12, method: 'ping', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2025-11-25', 'io.modelcontextprotocol/clientCapabilities': {} } } },
    { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'ping' },
  );
  body = await resp.json();
  check('HTTP conflicting protocol header and body version returns -32020', resp.status === 400 && body.error.code === -32020);

  resp = await postMcp({ jsonrpc: '2.0', id: 13, method: 'ping' }, { 'MCP-Protocol-Version': '2099-01-01' });
  body = await resp.json();
  check('HTTP unsupported MCP-Protocol-Version header returns -32022', resp.status === 400 && body.error.code === -32022);

  resp = await postMcp({ jsonrpc: '2.0', id: 14, method: 'ping', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } } });
  body = await resp.json();
  check('HTTP unsupported body protocolVersion returns -32022', resp.status === 400 && body.error.code === -32022);

  resp = await postMcp({ jsonrpc: '2.0', id: 2, method: 'ping' }, { 'Mcp-Method': 'wrong/method' });
  body = await resp.json();
  check('HTTP rejects mismatched Mcp-Method header with 400 -32020', resp.status === 400 && body.error.code === -32020);

  resp = await postMcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'search', arguments: { query: 'harbor' } } }, { 'Mcp-Name': 'other' });
  body = await resp.json();
  check('HTTP rejects mismatched Mcp-Name header with 400 -32020', resp.status === 400 && body.error.code === -32020);

  resp = await postMcp(
    { jsonrpc: '2.0', id: 15, method: 'tools/call', params: { name: 'search', arguments: { query: 'harbor' }, _meta: modernMeta } },
    { 'Mcp-Method': 'tools/call', 'MCP-Protocol-Version': '2026-07-28' },
  );
  body = await resp.json();
  check('HTTP modern tools/call without Mcp-Name returns 400 -32020', resp.status === 400 && body.error.code === -32020);

  for (const m of ['tools/call', 'resources/read', 'prompts/get']) {
    resp = await postMcp(
      { jsonrpc: '2.0', id: `mn-${m}`, method: m, params: { _meta: modernMeta } },
      { 'Mcp-Method': m, 'MCP-Protocol-Version': '2026-07-28' },
    );
    body = await resp.json();
    check(`HTTP modern ${m} missing both Mcp-Name and body field returns 400 -32020`, resp.status === 400 && body.error.code === -32020);
  }

  const entryUri = 'entry://tiny-site.example/harbor-lights-ep';
  resp = await postMcp(
    { jsonrpc: '2.0', id: 16, method: 'resources/read', params: { uri: entryUri, _meta: modernMeta } },
    { 'Mcp-Method': 'resources/read', 'Mcp-Name': 'wrong-uri', 'MCP-Protocol-Version': '2026-07-28' },
  );
  body = await resp.json();
  check('HTTP modern resources/read with wrong Mcp-Name returns 400 -32020', resp.status === 400 && body.error.code === -32020);

  resp = await postMcp(
    { jsonrpc: '2.0', id: 17, method: 'resources/read', params: { uri: entryUri, _meta: modernMeta } },
    { 'Mcp-Method': 'resources/read', 'Mcp-Name': encodeURIComponent(entryUri), 'MCP-Protocol-Version': '2026-07-28' },
  );
  body = await resp.json();
  check('HTTP modern resources/read accepts percent-encoded Mcp-Name and returns resultType complete', resp.status === 200 && body.result.resultType === 'complete' && /Harbor Lights/.test(body.result.contents[0].text));

  resp = await postMcp(
    { jsonrpc: '2.0', id: 18, method: 'resources/read', params: { uri: 'entry://tiny-site.example/missing', _meta: modernMeta } },
    { 'Mcp-Method': 'resources/read', 'Mcp-Name': encodeURIComponent('entry://tiny-site.example/missing'), 'MCP-Protocol-Version': '2026-07-28' },
  );
  body = await resp.json();
  check('HTTP modern missing resource returns -32602', body.error && body.error.code === -32602);

  resp = await postMcp(
    { jsonrpc: '2.0', id: 19, method: 'no/such/method', params: { _meta: modernMeta } },
    { 'Mcp-Method': 'no/such/method', 'MCP-Protocol-Version': '2026-07-28' },
  );
  body = await resp.json();
  check('HTTP modern unknown method returns HTTP 404 with -32601', resp.status === 404 && body.error.code === -32601);

  resp = await postMcp(
    [{ jsonrpc: '2.0', id: 'b1', method: 'ping' }],
    { 'MCP-Protocol-Version': '2026-07-28' },
  );
  check('HTTP rejects batch in 2026-07-28 with 400', resp.status === 400);
  resp = await postMcp(
    [{ jsonrpc: '2.0', id: 'b1', method: 'ping' }],
    { 'MCP-Protocol-Version': '2025-03-26', 'Mcp-Method': 'ping' },
  );
  body = await resp.json();
  check('HTTP rejects batch with Mcp-Method header with 400 -32020', resp.status === 400 && body.error.code === -32020);

  for (const bv of ['2025-11-25', '2025-06-18']) {
    resp = await postMcp([{ jsonrpc: '2.0', id: 'b1', method: 'ping', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': bv } } }]);
    body = await resp.json();
    check(`HTTP rejects batch with body _meta version ${bv} with 400 -32600`, resp.status === 400 && body.error.code === -32600);
  }
  resp = await postMcp([{ jsonrpc: '2.0', id: 'b1', method: 'ping', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } } }]);
  body = await resp.json();
  check('HTTP rejects batch with unsupported body _meta version with 400 -32022', resp.status === 400 && body.error.code === -32022);
  resp = await postMcp(
    [{ jsonrpc: '2.0', id: 'b1', method: 'ping', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2024-11-05' } } }],
    { 'MCP-Protocol-Version': '2025-03-26' },
  );
  body = await resp.json();
  check('HTTP rejects batch with conflicting legacy header and body _meta version with 400 -32020', resp.status === 400 && body.error.code === -32020);

  for (const badVer of [['2025-03-26'], { toString: false }]) {
    resp = await postMcp([{ jsonrpc: '2.0', id: 'b1', method: 'ping', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': badVer } } }]);
    body = await resp.json();
    check(`HTTP rejects batch with non-string _meta protocolVersion ${JSON.stringify(badVer)} with 400 -32022`, resp.status === 400 && body.error.code === -32022);
  }
  resp = await postMcp({ jsonrpc: '2.0', id: 24, method: 'ping', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': { toString: false } } } });
  body = await resp.json();
  check('HTTP rejects single request with non-string _meta protocolVersion with 400 -32022', resp.status === 400 && body.error.code === -32022);
  resp = await postMcp({ jsonrpc: '2.0', id: 25, method: 'tools/call', params: { name: { toString: false }, arguments: {} } }, { 'Mcp-Name': 'search' });
  body = await resp.json();
  check('HTTP rejects non-string params.name when Mcp-Name is supplied with 400 -32020', resp.status === 400 && body.error.code === -32020);

  resp = await postMcp(
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'search', arguments: { query: 'harbor' }, _meta: modernMeta } },
    { 'Mcp-Method': 'tools/call', 'Mcp-Name': 'search', 'MCP-Protocol-Version': '2026-07-28' },
  );
  body = await resp.json();
  check('HTTP canonical urls stay on baseUrl even with a Dev servingOrigin', resp.status === 200 && body.result.resultType === 'complete' && body.result.structuredContent.results.length > 0 && body.result.structuredContent.results.every((r) => r.url.startsWith(BASE)));

  // 2025 handshake + notification + tools + resources
  resp = await postMcp({ jsonrpc: '2.0', id: 5, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {} } });
  body = await resp.json();
  check('HTTP initialize supports 2025-11-25 handshake', resp.status === 200 && body.result.protocolVersion === '2025-11-25' && body.result.resultType === undefined);
  resp = await postMcp({ jsonrpc: '2.0', id: 20, method: 'initialize', params: { protocolVersion: '2026-07-28', capabilities: {} } });
  body = await resp.json();
  check('HTTP initialize never negotiates 2026-07-28', resp.status === 200 && body.result.protocolVersion === '2025-11-25');
  resp = await postMcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
  check('HTTP notification returns 202 empty body', resp.status === 202 && (await resp.text()) === '');
  resp = await postMcp({ jsonrpc: '2.0', id: 6, method: 'tools/list', params: {} });
  body = await resp.json();
  const httpTools = body.result.tools.map((t) => t.name);
  check('HTTP exposes only read-only tools (no owner tools)', httpTools.includes('search') && !httpTools.includes('propose_link') && !httpTools.includes('clear_connections'));
  resp = await postMcp({ jsonrpc: '2.0', id: 7, method: 'resources/templates/list', params: {} });
  body = await resp.json();
  check('HTTP resources/templates/list returns entry URI template', resp.status === 200 && body.result.resourceTemplates[0].uriTemplate === 'entry://tiny-site.example/{id}');

  // Origin validation (including /healthz)
  resp = await postMcp({ jsonrpc: '2.0', id: 8, method: 'ping' }, { Origin: 'https://evil.example' });
  check('HTTP rejects mismatched Origin with 403', resp.status === 403);
  resp = await fetch(`${httpBase}/healthz`, { headers: { Origin: 'https://evil.example' } });
  check('HTTP /healthz rejects mismatched Origin with 403', resp.status === 403);
  resp = await postMcp({ jsonrpc: '2.0', id: 9, method: 'ping' }, { Origin: servingOrigin });
  check('HTTP allows matching servingOrigin and echoes it', resp.status === 200 && resp.headers.get('access-control-allow-origin') === servingOrigin && resp.headers.get('vary') === 'Origin');

  // OPTIONS, GET (HTML / SSE / JSON / Accept preference), POST Accept, DELETE
  resp = await fetch(`${httpBase}/mcp`, { method: 'OPTIONS', headers: { Origin: servingOrigin } });
  check('HTTP OPTIONS returns 204 with allowed headers', resp.status === 204 && /Mcp-Method/.test(resp.headers.get('access-control-allow-headers') || ''));
  resp = await fetch(`${httpBase}/mcp`, { headers: { Accept: 'text/html,application/xhtml+xml' } });
  const html = await resp.text();
  check('HTTP GET /mcp with Accept: text/html returns connect page', resp.status === 200 && /text\/html/.test(resp.headers.get('content-type') || '') && html.includes(`${servingOrigin}/mcp`) && /default-src 'none'/.test(resp.headers.get('content-security-policy') || ''));
  resp = await fetch(`${httpBase}/mcp`, { headers: { Accept: 'application/json, text/html;q=0.1' } });
  check('HTTP GET /mcp preferring JSON over HTML returns JSON 405', resp.status === 405 && /application\/json/.test(resp.headers.get('content-type') || ''));
  resp = await fetch(`${httpBase}/mcp`, { headers: { Accept: 'application/*, text/html;q=0.5' } });
  check('HTTP GET /mcp with higher-priority application/* returns JSON 405', resp.status === 405 && /application\/json/.test(resp.headers.get('content-type') || ''));
  resp = await fetch(`${httpBase}/mcp`, { headers: { Accept: 'text/event-stream' } });
  check('HTTP GET /mcp SSE probe returns 405', resp.status === 405);
  resp = await fetch(`${httpBase}/mcp`, { headers: { Accept: 'application/json' } });
  const docs = await resp.json();
  check('HTTP GET /mcp JSON probe returns self-documenting 405', resp.status === 405 && docs.documentation && docs.documentation.endpoint === `${servingOrigin}/mcp` && docs.documentation.example_payloads.discover);
  resp = await fetch(`${httpBase}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/html' }, body: '{"jsonrpc":"2.0","id":1,"method":"ping"}' });
  check('HTTP POST /mcp excluding application/json returns 406', resp.status === 406);
  resp = await fetch(`${httpBase}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json;q=0, */*;q=1' }, body: '{"jsonrpc":"2.0","id":1,"method":"ping"}' });
  check('HTTP POST /mcp with application/json;q=0 and */*;q=1 returns 406', resp.status === 406);
  resp = await fetch(`${httpBase}/mcp`, { method: 'DELETE' });
  check('HTTP DELETE /mcp returns 405', resp.status === 405);

  // Content-Type, bad JSON, body cap (declared and chunked)
  resp = await fetch(`${httpBase}/mcp`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  check('HTTP rejects non-JSON Content-Type with 415', resp.status === 415);
  resp = await postMcp('{broken');
  check('HTTP rejects invalid JSON with 400', resp.status === 400);
  resp = await postMcp('x'.repeat(70000));
  check('HTTP rejects body > 64 KB with 413', resp.status === 413);
  const httpMod = await import('node:http');
  const chunkedStatus = await new Promise((resolve, reject) => {
    const req = httpMod.request(`${httpBase}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Transfer-Encoding': 'chunked' },
    }, (r) => {
      r.resume();
      r.on('end', () => resolve(r.statusCode));
    });
    req.on('error', reject);
    req.write('a'.repeat(40000));
    req.write('b'.repeat(40000));
    req.end();
  });
  check('HTTP chunked body > 64 KB cleanly returns 413 without ECONNRESET', chunkedStatus === 413, String(chunkedStatus));
  resp = await fetch(`${httpBase}/nope`);
  check('HTTP unknown route returns 404', resp.status === 404);

  // Healthz + symlink switch reload + sanitized reload errors
  let hz = await (await fetch(`${httpBase}/healthz`)).json();
  check('healthz reports release A identity and counts', hz.ok === true && hz.release === 'sha-aaaa' && hz.entries === 7 && hz.graph.edges === 18, JSON.stringify(hz));
  const nextLink = path.join(tmp, 'current-next');
  fs.symlinkSync(relB, nextLink);
  fs.renameSync(nextLink, curLink);
  hz = await (await fetch(`${httpBase}/healthz`)).json();
  check('healthz reloads atomically on symlink switch to release B', hz.release === 'sha-bbbb' && hz.entries === 8, JSON.stringify(hz));
  resp = await postMcp({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'search', arguments: { query: 'Release B Signal' } } });
  body = await resp.json();
  check('search reflects reloaded release B immediately', body.result.structuredContent.results[0]?.id === 'release-b-note');

  const brokenLink = path.join(tmp, 'current-broken');
  fs.symlinkSync(path.join(tmp, 'releases', 'missing-dir'), brokenLink);
  fs.renameSync(brokenLink, curLink);
  resp = await postMcp({ jsonrpc: '2.0', id: 21, method: 'ping' });
  body = await resp.json();
  check('HTTP reload error does not leak filesystem paths', body.error && body.error.message === 'Could not load the site', JSON.stringify(body));

  // Malformed config fails synchronously inside loadConfig(), then server must recover cleanly once restored.
  const relBad = path.join(tmp, 'releases', 'sha-bad');
  fs.mkdirSync(relBad, { recursive: true });
  fs.writeFileSync(path.join(relBad, 'site.config.json'), '{not valid json');
  const badLink = path.join(tmp, 'current-bad');
  fs.symlinkSync(relBad, badLink);
  fs.renameSync(badLink, curLink);
  resp = await postMcp({ jsonrpc: '2.0', id: 22, method: 'ping' });
  body = await resp.json();
  check('HTTP malformed config reload returns sanitized error', body.error && body.error.message === 'Could not load the site', JSON.stringify(body));
  const recoverLink = path.join(tmp, 'current-recover');
  fs.symlinkSync(relB, recoverLink);
  fs.renameSync(recoverLink, curLink);
  resp = await postMcp({ jsonrpc: '2.0', id: 23, method: 'ping' });
  body = await resp.json();
  check('HTTP recovers cleanly after a synchronous loadConfig failure', resp.status === 200 && body.result && Object.keys(body.result).length === 0, JSON.stringify(body));

  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
section('Deterministic agent surfaces (agent-surfaces.mjs)');
{
  const { buildAgentSurfaces, formatMcpLlmsSection, formatThroughLinesLlmsSection } = await import('../server/agent-surfaces.mjs');
  const { spawnSync } = await import('node:child_process');
  const { loadConfig, loadEntries } = await import('../server/core.mjs');

  const tmp1 = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-surf1-'));
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-surf2-'));
  const r1 = spawnSync(process.execPath, [SERVER, '--config', path.join(TINY, 'site.config.json'), '--build-surfaces', tmp1], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } });
  const r2 = spawnSync(process.execPath, [SERVER, '--config', path.join(TINY, 'site.config.json'), '--build-surfaces', tmp2], { encoding: 'utf8', env: { ...process.env, TZ: 'America/Los_Angeles' } });
  check('--build-surfaces exits cleanly in UTC and Pacific timezones', r1.status === 0 && r2.status === 0, r1.stderr || r2.stderr);

  for (const name of ['api.json', 'sitemap.md', 'skills.md', 'rss.xml', 'entries.json', 'connections.md', 'data/connections-summary.json']) {
    const a = fs.readFileSync(path.join(tmp1, name), 'utf8');
    const b = fs.readFileSync(path.join(tmp2, name), 'utf8');
    check(`${name} is byte-identical across UTC and America/Los_Angeles`, a === b);
  }
  const apiDoc = JSON.parse(fs.readFileSync(path.join(tmp1, 'api.json'), 'utf8'));
  check('api.json advertises discovery surfaces, throughLines, themes, examples, and read-only MCP',
    apiDoc.discovery.mcp === '/mcp'
    && apiDoc.discovery.connectionsMarkdown === '/connections.md'
    && apiDoc.discovery.connectionsSummary === '/data/connections-summary.json'
    && apiDoc.mcp.readOnly === true
    && apiDoc.mcp.tools.includes('connection')
    && Array.isArray(apiDoc.mcp.examples) && apiDoc.mcp.examples.length === 2
    && Array.isArray(apiDoc.throughLines) && apiDoc.throughLines.length === 1
    && Array.isArray(apiDoc.themes) && apiDoc.themes.length === 3
    && apiDoc.data.some((d) => d.url === '/data/connections-summary.json'),
    JSON.stringify(apiDoc));

  const sitemapMd = fs.readFileSync(path.join(tmp1, 'sitemap.md'), 'utf8');
  check('sitemap.md renders through-lines, themes, inline annotations, related links, and connections links',
    sitemapMd.includes('## Through-lines')
    && sitemapMd.includes('## Themes')
    && sitemapMd.includes('/connections.md')
    && sitemapMd.includes('/data/connections-summary.json')
    && sitemapMd.includes('[music, software]')
    && sitemapMd.includes('Phone setlist utility built with Rosa Imbert')
    && sitemapMd.includes('  - Related: [The Paper Lanterns: Winter Tour](https://tiny-site.example/notes/paper-lanterns-winter-tour)'),
    sitemapMd.slice(0, 600));

  const connMd = fs.readFileSync(path.join(tmp1, 'connections.md'), 'utf8');
  const connJson = JSON.parse(fs.readFileSync(path.join(tmp1, 'data/connections-summary.json'), 'utf8'));
  check('connections summary classifies provenance, emits hubsByKind, and excludes unlinked firsthand edges and quotes',
    connJson.stats.nodes === 13
    && connJson.stats.edges === 18
    && connJson.stats.evidence.published === 16
    && connJson.stats.evidence.public === 1
    && connJson.stats.evidence.firsthand === 1
    && connJson.stats.verifiedByEvidence.published === 16
    && connJson.stats.verifiedByEvidence.public === 1
    && connJson.stats.verifiedByEvidence.firsthand === 0
    && connJson.hubsByKind && Array.isArray(connJson.hubsByKind.person) && Array.isArray(connJson.hubsByKind.work)
    && connJson.notableEdges.every((e) => e.proof && e.proof.url && !('quote' in e.proof) && !('said' in e.proof))
    && connJson.hubs.every((h) => !('x' in h) && !('y' in h) && !('raw' in h))
    && connMd.includes('## Top hubs')
    && connMd.includes('## Top hubs by kind')
    && connMd.includes('## Notable verified connections')
    && !connMd.includes('met at art school'),
    JSON.stringify(connJson.stats));

  const rss = fs.readFileSync(path.join(tmp1, 'rss.xml'), 'utf8');
  check('rss.xml is valid RSS 2.0 with atom self link and stable guid', /<rss version="2\.0"/.test(rss) && /<atom:link/.test(rss) && /<guid isPermaLink="false">/.test(rss));
  const entriesOut = JSON.parse(fs.readFileSync(path.join(tmp1, 'entries.json'), 'utf8'));
  check('entries.json omits volatile built timestamp and internal rawDate while carrying annotations',
    !('built' in entriesOut)
    && Array.isArray(entriesOut.entries) && entriesOut.entries.length === 7
    && entriesOut.entries.every((e) => !('rawDate' in e))
    && entriesOut.entries.find((e) => e.id === 'lantern-setlist-app')?.themes?.includes('software'));

  // Idempotent annotation merge & deduplication (running buildAgentSurfaces on already-annotated entries).
  const tinyCfg = JSON.parse(fs.readFileSync(path.join(TINY, 'site.config.json'), 'utf8'));
  const rerun = buildAgentSurfaces({
    name: tinyCfg.name,
    description: tinyCfg.description,
    baseUrl: tinyCfg.baseUrl,
    entries: entriesOut.entries,
    hasGraph: true,
    graph: JSON.parse(fs.readFileSync(path.join(TINY, 'graph.json'), 'utf8')),
    agents: tinyCfg.agents,
  });
  check('buildAgentSurfaces is idempotent when re-run on annotated entries and raw graph.json',
    rerun['entries.json'] === fs.readFileSync(path.join(tmp1, 'entries.json'), 'utf8')
    && rerun['data/connections-summary.json'] === fs.readFileSync(path.join(tmp1, 'data/connections-summary.json'), 'utf8')
    && rerun['connections.md'] === connMd);

  // Graph absent and connectionsSummary: false both suppress summary outputs, manual links, and stale files.
  const noGraphOut = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-nograph-'));
  const rNoGraph = spawnSync(process.execPath, [SERVER, '--config', path.join(TINY, 'site.no-graph.config.json'), '--build-surfaces', noGraphOut], { encoding: 'utf8' });
  const noGraphApi = JSON.parse(fs.readFileSync(path.join(noGraphOut, 'api.json'), 'utf8'));
  check('graph absent suppresses connections.md, connections-summary.json, and their discovery links',
    rNoGraph.status === 0
    && !fs.existsSync(path.join(noGraphOut, 'connections.md'))
    && !fs.existsSync(path.join(noGraphOut, 'data/connections-summary.json'))
    && !('connectionsMarkdown' in noGraphApi.discovery)
    && !('connectionsSummary' in noGraphApi.discovery)
    && !noGraphApi.mcp.tools.includes('connection'));
  fs.rmSync(noGraphOut, { recursive: true, force: true });

  const disabled = buildAgentSurfaces({
    name: tinyCfg.name,
    baseUrl: tinyCfg.baseUrl,
    entries: entriesOut.entries,
    hasGraph: true,
    graph: JSON.parse(fs.readFileSync(path.join(TINY, 'graph.json'), 'utf8')),
    agents: {
      ...tinyCfg.agents,
      connectionsSummary: false,
      sections: [...tinyCfg.agents.sections, { label: 'Connections', url: '/connections.md#hubs' }],
      throughLines: [{
        ...tinyCfg.agents.throughLines[0],
        entries: [...tinyCfg.agents.throughLines[0].entries, { label: 'Summary', url: '/data/connections-summary.json?v=1' }],
      }],
      data: [...tinyCfg.agents.data, { label: 'Connections summary', url: '/data/connections-summary.json?v=1#top', format: 'application/json' }],
    },
  });
  const disabledApi = JSON.parse(disabled['api.json']);
  check('connectionsSummary: false suppresses summary files and reserved links across data, sections, and throughLines (even with query/fragment)',
    !('connections.md' in disabled)
    && !('data/connections-summary.json' in disabled)
    && !('connectionsMarkdown' in disabledApi.discovery)
    && !disabledApi.data.some((d) => /connections-summary\.json|connections\.md/.test(d.url))
    && !disabledApi.sections.some((s) => /connections-summary\.json|connections\.md/.test(s.url))
    && !disabledApi.throughLines[0].entries.some((e) => /connections-summary\.json|connections\.md/.test(e.url))
    && !disabled['sitemap.md'].includes('/connections.md')
    && !disabled['sitemap.md'].includes('/data/connections-summary.json')
    && disabledApi.mcp.tools.includes('related')
    && disabledApi.mcp.tools.includes('connection'));

  // Enabled build followed by disabled build into the same directory removes stale summary files.
  const reuseTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-reuse-'));
  const reuseOut = path.join(reuseTmp, 'out');
  const disCfg = path.join(reuseTmp, 'disabled.config.json');
  fs.writeFileSync(disCfg, JSON.stringify({
    ...tinyCfg,
    entries: { file: path.join(TINY, 'entries.json') },
    graph: { file: path.join(TINY, 'graph.json') },
    agents: { ...tinyCfg.agents, connectionsSummary: false },
  }));
  const rEn = spawnSync(process.execPath, [SERVER, '--config', path.join(TINY, 'site.config.json'), '--build-surfaces', reuseOut], { encoding: 'utf8' });
  const hadBefore = fs.existsSync(path.join(reuseOut, 'connections.md')) && fs.existsSync(path.join(reuseOut, 'data/connections-summary.json'));
  const rDis = spawnSync(process.execPath, [SERVER, '--config', disCfg, '--build-surfaces', reuseOut], { encoding: 'utf8' });
  check('re-running --build-surfaces with connectionsSummary: false removes stale summary files',
    rEn.status === 0 && hadBefore && rDis.status === 0
    && !fs.existsSync(path.join(reuseOut, 'connections.md'))
    && !fs.existsSync(path.join(reuseOut, 'data/connections-summary.json')));
  fs.rmSync(reuseTmp, { recursive: true, force: true });

  // Regression tests: CLI vs raw graph parity for firsthand edges on indexed entries, unresolved refs, ./ relative URLs,
  // provenance preservation, prototype-named kinds, legacy entry fields, and Markdown URL/HTML escaping.
  const regTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-reg-'));
  const regOut = path.join(regTmp, 'out');
  const regEntries = [
    { id: 'e-alpha', title: 'Alpha <script>x</script>', kind: 'essay', date: '2026-01-01', url: './notes/alpha', text: 'Alpha', themes: 'legacy-string', related: ['legacy-ref'] },
    { id: 'e-beta', title: 'Beta Entry', kind: 'project', date: '2026-01-02', url: '/notes/beta', text: 'Beta' },
  ];
  const regGraph = {
    clusters: [{ id: 'c1', label: 'Cluster One' }, { id: 'c2', label: 'Cluster Two' }],
    nodes: [
      { id: 'n1', label: 'Alpha', kind: 'constructor', cluster: 'c1', entry: 'e-alpha', x: 10, y: 20 },
      { id: 'n2', label: 'Beta', kind: '__proto__', cluster: 'c2', entry: 'e-beta', x: 30, y: 40 },
      { id: 'p1', label: 'Unclustered Person', kind: 'person' },
    ],
    edges: [
      { s: 'n1', t: 'n1', label: 'self-ref', kind: 'link', src: { entry: 'e-alpha' } },
      { s: 'n1', t: 'n2', label: 'inspired', kind: 'public', src: { entry: 'e-alpha', url: 'https://ext.example/a)([bad](https://evil.example)', quote: 'do not leak' } },
      { s: 'n1', t: 'n2', label: 'remembered-entry', kind: 'firsthand', src: { entry: 'e-beta', said: '2026-01-04' } },
      { s: 'n1', t: 'n2', label: 'remembered-unlinked', kind: 'firsthand', src: { said: '2026-01-03', quote: 'private note' } },
      { s: 'n1', t: 'n2', label: 'published-unlinked', kind: 'published', src: { entry: 'missing-published-id' } },
      { s: 'n1', t: 'n2', label: 'published-external', kind: 'published', src: { url: 'https://ext.example/pub', title: 'External Pub' } },
      { s: 'n1', t: 'n2', label: 'broken-ref', kind: 'credit', src: { entry: 'missing-entry-id' } },
      { s: 'p1', t: 'n2', label: 'built', kind: 'credit', src: { entry: 'e-beta' } },
    ],
  };
  fs.writeFileSync(path.join(regTmp, 'entries.json'), JSON.stringify({ entries: regEntries }));
  fs.writeFileSync(path.join(regTmp, 'graph.json'), JSON.stringify(regGraph));
  fs.writeFileSync(path.join(regTmp, 'site.config.json'), JSON.stringify({
    name: 'Reg',
    baseUrl: 'https://test.example/',
    entries: { file: 'entries.json' },
    graph: { file: 'graph.json' },
    agents: {
      sections: [{ label: 'Bad', url: 'https://ext.example/x)([evil](https://evil.example)', description: '<b>desc</b>' }],
    },
  }));
  const rReg = spawnSync(process.execPath, [SERVER, '--config', path.join(regTmp, 'site.config.json'), '--build-surfaces', regOut], { encoding: 'utf8' });
  const regCliJson = fs.readFileSync(path.join(regOut, 'data/connections-summary.json'), 'utf8');
  const regCliMd = fs.readFileSync(path.join(regOut, 'connections.md'), 'utf8');
  const regCliEntries = JSON.parse(fs.readFileSync(path.join(regOut, 'entries.json'), 'utf8')).entries;
  const regCliSitemap = fs.readFileSync(path.join(regOut, 'sitemap.md'), 'utf8');
  const regRaw = buildAgentSurfaces({
    name: 'Reg',
    baseUrl: 'https://test.example/',
    entries: regCliEntries,
    hasGraph: true,
    graph: regGraph,
    agents: { sections: [{ label: 'Bad', url: 'https://ext.example/x)([evil](https://evil.example)', description: '<b>desc</b>' }] },
  });
  const regParsed = JSON.parse(regCliJson);
  const n1Hub = regParsed.hubs.find((h) => h.id === 'n1');
  check('CLI adapter and raw graph match byte-for-byte with zero manufactured proof URLs',
    rReg.status === 0
    && regCliJson === regRaw['data/connections-summary.json']
    && regCliMd === regRaw['connections.md']
    && regParsed.stats.verifiedUrlEdges === 5
    && regParsed.stats.evidence.published === 4
    && regParsed.stats.evidence.public === 1
    && regParsed.stats.evidence.firsthand === 2
    && regParsed.stats.evidence.unverified === 1
    && regParsed.stats.verifiedByEvidence.published === 3
    && regParsed.stats.verifiedByEvidence.public === 1
    && regParsed.stats.verifiedByEvidence.firsthand === 1
    && !regCliMd.includes('remembered-unlinked')
    && !regCliMd.includes('published-unlinked')
    && !regCliMd.includes('broken-ref')
    && !regCliMd.includes('do not leak')
    && !regCliMd.includes('private note'),
    JSON.stringify(regParsed.stats));
  check('self-loops counted once, explicit cross-cluster bridges only, prototype-named kinds handled, legacy fields preserved, Markdown URLs/HTML escaped',
    n1Hub?.degree === 7
    && n1Hub?.url === 'https://test.example/notes/alpha'
    && regParsed.stats.nodeKinds.constructor === 1
    && regParsed.stats.nodeKinds['__proto__'] === 1
    && regParsed.crossClusterEdges.length === 3
    && regParsed.crossClusterEdges.every((e) => e.from.cluster && e.to.cluster && e.from.cluster !== e.to.cluster)
    && regCliEntries[0].themes === 'legacy-string'
    && Array.isArray(regCliEntries[0].related) && regCliEntries[0].related[0] === 'legacy-ref'
    && !regCliSitemap.includes('<script>')
    && !regCliSitemap.includes('<b>desc</b>')
    && !regCliSitemap.includes(')([evil]'),
    JSON.stringify({ n1Hub, kinds: regParsed.stats.nodeKinds, e0: regCliEntries[0] }));
  fs.rmSync(regTmp, { recursive: true, force: true });

  // Verify year ranges are omitted from RSS through the actual CLI normalization path, plus XML control char stripping.
  const cliTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-web-mcp-rss-'));
  const cliOut = path.join(cliTmp, 'out');
  fs.writeFileSync(path.join(cliTmp, 'entries.json'), JSON.stringify({
    entries: [
      { id: 'exact', title: 'Exact & <Date>\u000B!', kind: 'essay', date: '2026-05-01', url: '/exact', text: 'Body\u000Bclean' },
      { id: 'range-hyphen', title: 'Hyphen Range', kind: 'work', date: '2012-2016', url: '/r1', text: 'Range' },
      { id: 'range-endash', title: 'Endash Range', kind: 'work', date: '2012\u20132016', url: '/r2', text: 'Range' },
      { id: 'undated', title: 'No Date', kind: 'note', date: null, url: '/undated', text: 'Undated' },
    ],
  }));
  fs.writeFileSync(path.join(cliTmp, 'site.config.json'), JSON.stringify({ name: 'Test', baseUrl: 'https://test.example/', entries: { file: 'entries.json' } }));
  const rCli = spawnSync(process.execPath, [SERVER, '--config', path.join(cliTmp, 'site.config.json'), '--build-surfaces', cliOut], { encoding: 'utf8' });
  const cliRss = rCli.status === 0 ? fs.readFileSync(path.join(cliOut, 'rss.xml'), 'utf8') : '';
  check('CLI --build-surfaces strips XML control chars, keeps exact dates, skips year ranges and undated entries', rCli.status === 0 && /Exact &amp; &lt;Date&gt;!/.test(cliRss) && /Body clean/.test(cliRss) && !cliRss.includes('\u000B') && !/Hyphen Range/.test(cliRss) && !/Endash Range/.test(cliRss) && !/No Date/.test(cliRss), rCli.stderr || cliRss);
  fs.rmSync(cliTmp, { recursive: true, force: true });

  const staticOnly = buildAgentSurfaces({
    name: 'Static Kit Site',
    baseUrl: 'https://kit.example',
    entries: [{ id: 'f1', title: 'Feature One', kind: 'feature', date: '2026-06-01', url: 'https://kit.example/#f1', text: 'Demo' }],
    hasGraph: true,
    graph: {
      nodes: [{ id: 'n1', label: 'Node One', kind: 'feature', entry: 'f1' }, { id: 'n2', label: 'Node Two', kind: 'feature' }],
      edges: [{ s: 'n1', t: 'n2', label: 'links', kind: 'published', src: { entry: 'f1' } }],
    },
    agents: { mcp: false, apiPath: '/api.json' },
  });
  const staticApi = JSON.parse(staticOnly['api.json']);
  check('agents.mcp: false omits /mcp from api.json, sitemap.md, skills.md, and connections.md and honors agents.apiPath',
    staticApi.discovery.api === '/api.json'
    && !('mcp' in staticApi.discovery)
    && !('mcp' in staticApi)
    && !staticOnly['sitemap.md'].includes('/mcp')
    && staticOnly['sitemap.md'].includes('/api.json')
    && !staticOnly['skills.md'].includes('\nmcp:')
    && staticOnly['skills.md'].includes('api: "https://kit.example/api.json"')
    && !staticOnly['connections.md'].includes('/mcp'));

  const llms = formatMcpLlmsSection({
    baseUrl: 'https://test.example/',
    hasGraph: true,
    exampleQueries: [{ label: 'Trace link', tool: 'connection', arguments: { a: 'Alpha', b: 'Beta' } }],
  });
  check('formatMcpLlmsSection includes endpoint, headers, tools, resource template, and example queries',
    /https:\/\/test\.example\/mcp/.test(llms)
    && /Accept: application\/json, text\/event-stream/.test(llms)
    && /entry:\/\/test\.example\/\{id\}/.test(llms)
    && /Trace link: `connection\(\{"a":"Alpha","b":"Beta"\}\)`/.test(llms));

  const tlSection = formatThroughLinesLlmsSection({ throughLines: tinyCfg.agents.throughLines, baseUrl: 'https://tiny-site.example/' });
  check('formatThroughLinesLlmsSection renders titled arcs with absolute links',
    tlSection.includes('## Key connections (through-lines)')
    && tlSection.includes('**Harbor recordings to live software**')
    && tlSection.includes('(https://tiny-site.example/notes/harbor-lights-ep)'));

  // Verify generated entries.json reloads cleanly with zero warnings and no nested fields.
  const reCfg = { ...loadConfig(path.join(TINY, 'site.config.json')), entries: { file: path.join(tmp1, 'entries.json'), module: null } };
  const reloaded = await loadEntries(reCfg);
  check('generated entries.json reloads cleanly with zero warnings', reloaded.warnings.length === 0 && reloaded.entries.length === 7 && !('fields' in reloaded.entries[0].fields));

  fs.rmSync(tmp1, { recursive: true, force: true });
  fs.rmSync(tmp2, { recursive: true, force: true });
}

process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
