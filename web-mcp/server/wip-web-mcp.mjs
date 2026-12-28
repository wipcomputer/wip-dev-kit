#!/usr/bin/env node
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Web MCP Kit.
//
// wip-web-mcp: an MCP server over stdio or read-only Streamable HTTP that lets other agents
// explore a published site.
//
//   node server/wip-web-mcp.mjs --config site.config.json                             stdio, read-only
//   node server/wip-web-mcp.mjs --config site.config.json --owner                     stdio, owner-only tools
//   node server/wip-web-mcp.mjs --config site.config.json --http [--port 8787]        read-only Streamable HTTP
//   node server/wip-web-mcp.mjs --config site.config.json --check                     load everything, print summary
//   node server/wip-web-mcp.mjs --config site.config.json --build-surfaces <dir>      write static agent files

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { createState, handle, loadConfig, log, plainGraphForSurfaces } from './core.mjs';

function parseArgs(argv) {
  const o = {
    owner: false,
    check: false,
    http: false,
    host: '127.0.0.1',
    port: 8787,
    servingOrigin: null,
    releaseId: null,
    buildSurfaces: null,
    config: process.env.WIP_WEB_MCP_CONFIG || null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--owner') o.owner = true;
    else if (a === '--check') o.check = true;
    else if (a === '--http') o.http = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--config') o.config = argv[++i];
    else if (a.startsWith('--config=')) o.config = a.slice(9);
    else if (a === '--host') o.host = argv[++i];
    else if (a.startsWith('--host=')) o.host = a.slice(7);
    else if (a === '--port') o.port = Number(argv[++i]);
    else if (a.startsWith('--port=')) o.port = Number(a.slice(7));
    else if (a === '--serving-origin') o.servingOrigin = argv[++i];
    else if (a.startsWith('--serving-origin=')) o.servingOrigin = a.slice(17);
    else if (a === '--release-id') o.releaseId = argv[++i];
    else if (a.startsWith('--release-id=')) o.releaseId = a.slice(13);
    else if (a === '--build-surfaces') o.buildSurfaces = argv[++i];
    else if (a.startsWith('--build-surfaces=')) o.buildSurfaces = a.slice(17);
    else if (!o.config) o.config = a;
  }
  return o;
}

async function serveStdio(state) {
  const send = (obj) => { if (obj) process.stdout.write(JSON.stringify(obj) + '\n'); };
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let chain = Promise.resolve();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    chain = chain.then(async () => {
      let msg;
      try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
      if (Array.isArray(msg)) {
        const out = (await Promise.all(msg.map((m) => handle(state, m || {})))).filter(Boolean);
        if (out.length) send(out);
      } else send(await handle(state, msg));
    }).catch((err) => log('error:', err.stack || err.message));
  });
  rl.on('close', () => chain.then(() => process.exit(0)));
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || !o.config) {
    process.stderr.write('Usage: node wip-web-mcp.mjs --config <site.config.json> [--http [--host 127.0.0.1] [--port 8787] [--serving-origin URL] [--release-id ID] | --owner | --check | --build-surfaces <dir>]\n');
    process.exit(o.help ? 0 : 2);
  }
  if (o.http && o.owner) {
    process.stderr.write('Refused: --owner cannot be combined with --http. HTTP mode is strictly read-only.\n');
    process.exit(2);
  }
  const cfg = loadConfig(o.config, { readOnlyHttp: o.http });
  let extraTools = null;
  if (o.owner && !o.http) {
    const { ownerToolDefs } = await import('./owner.mjs');
    extraTools = ownerToolDefs;
  }
  const state = await createState(cfg, {
    extraTools,
    staticSnapshot: o.http,
    releaseId: o.releaseId,
    readOnlyHttp: o.http,
  });

  if (o.buildSurfaces) {
    const { buildAgentSurfaces } = await import('./agent-surfaces.mjs');
    const outDir = path.resolve(o.buildSurfaces);
    fs.mkdirSync(outDir, { recursive: true });
    const files = buildAgentSurfaces({
      name: cfg.name,
      description: cfg.description,
      baseUrl: cfg.baseUrl,
      entries: state.site.entries.map(({ graphPeople, fields, ...e }) => ({ ...e, ...(fields || {}) })),
      hasGraph: !!state.site.graph,
      graph: plainGraphForSurfaces(state.site),
      agents: cfg.agents,
    });
    for (const [name, content] of Object.entries(files)) {
      const dest = path.join(outDir, name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, content);
    }
    for (const optional of ['connections.md', 'data/connections-summary.json']) {
      if (!(optional in files)) fs.rmSync(path.join(outDir, optional), { force: true });
    }
    process.stdout.write(`Wrote ${Object.keys(files).join(', ')} to ${outDir}\n`);
    process.exit(0);
  }

  if (o.check) {
    const s = state.site, G = s.graph;
    const kinds = {};
    for (const e of s.entries) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    const report = {
      site: cfg.name, baseUrl: cfg.baseUrl, entries: s.entries.length, kinds,
      graph: G ? { nodes: G.nodes.size, edges: G.edges.length, nodes_on_an_entry: [...G.nodes.values()].filter((n) => n.entry).length, entries_with_a_node: G.entryNode.size } : 'none',
      warnings: [...s.warnings, ...(G ? G.warnings : [])],
    };
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    process.exit(0);
  }

  if (o.http) {
    const { serveHttp } = await import('./http.mjs');
    await serveHttp(state, { host: o.host, port: o.port, servingOrigin: o.servingOrigin });
    return;
  }

  log(`${cfg.name}: ${state.site.entries.length} entries${state.site.graph ? `, graph with ${state.site.graph.nodes.size} nodes and ${state.site.graph.edges.length} edges` : ', no graph'}${o.owner ? ', owner tools on' : ''}`);
  await serveStdio(state);
}

main().catch((err) => { log('fatal:', err.message); process.exit(1); });
