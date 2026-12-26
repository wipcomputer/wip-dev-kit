#!/usr/bin/env node
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Web MCP Kit.
// Ask the server one question without an MCP client: it starts the server, says hello
// over JSON-RPC, calls one tool and prints the result.
//
//   node scripts/ask.mjs --config examples/tiny-site/site.config.json connection '{"a":"Otto Linden","b":"Juniper Vale"}'
//   node scripts/ask.mjs --config examples/tiny-site/site.config.json tools        (lists the tools)

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'wip-web-mcp.mjs');
const argv = process.argv.slice(2);
const flags = argv.filter((a, i) => a.startsWith('--') || (argv[i - 1] === '--config'));
const [tool, json] = argv.filter((a) => !flags.includes(a));
if (!tool) { process.stderr.write('Usage: node scripts/ask.mjs --config <site.config.json> [--owner] <tool|tools> [json-arguments]\n'); process.exit(2); }

const child = spawn(process.execPath, [SERVER, ...flags], { stdio: ['pipe', 'pipe', 'inherit'] });
let buf = '';
const waiting = new Map();
child.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    const msg = JSON.parse(line);
    if (waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
  }
});
let next = 1;
const rpc = (method, params) => new Promise((resolve) => { const id = next++; waiting.set(id, resolve); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });

await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'ask', version: '0.1.0' } });
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
const res = tool === 'tools'
  ? await rpc('tools/list', {})
  : await rpc('tools/call', { name: tool, arguments: json ? JSON.parse(json) : {} });
if (res.error) { process.stderr.write(JSON.stringify(res.error, null, 2) + '\n'); process.exitCode = 1; }
else if (tool === 'tools') process.stdout.write(res.result.tools.map((t) => `${t.name}: ${t.description}`).join('\n') + '\n');
else { process.stdout.write(JSON.stringify(res.result.structuredContent, null, 2) + '\n'); if (res.result.isError) process.exitCode = 1; }
child.stdin.end();
