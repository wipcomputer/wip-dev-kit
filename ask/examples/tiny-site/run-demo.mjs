#!/usr/bin/env node
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Ask Kit.
// Local invented-data demo for Juniper Vale's Notebook (in-memory SQLite, loopback only).

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfigFile, startAskService } from '../../server/server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const cfg = loadConfigFile(path.join(HERE, 'ask.config.json'));
const svc = await startAskService(cfg);

const headers = { 'Content-Type': 'application/json' };
const seeded = await (await fetch(`${svc.publicUrl}/ask/api/submissions`, {
  method: 'POST',
  headers,
  body: JSON.stringify({
    source: 'web',
    name: 'Otto Linden',
    section: 'Harbor Lights (EP)',
    url: `${svc.publicBase}/notes/harbor-lights-ep`,
    quote: 'Four songs recorded near the ferry dock.',
    message: 'Did you record the ferry horn on tape or capture it by accident through the room mic?',
  }),
})).json();

await fetch(`${svc.inboxUrl}/ask/inbox/api/items/${seeded.id}/reply`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ reply: 'By accident through the hallway mic during take two. We kept it.' }),
});

const pending = await (await fetch(`${svc.publicUrl}/ask/api/submissions`, {
  method: 'POST',
  headers,
  body: JSON.stringify({
    source: 'mcp',
    name: 'Rosa Imbert',
    section: 'Notes on Tide Tables',
    message: 'Would you share the hydrophone model used on the winter pier recordings?',
  }),
})).json();

console.log(`Public Ask form:        ${svc.publicUrl}/ask`);
console.log(`Connect via MCP guide:  ${svc.publicUrl}/ask/connect`);
console.log(`MCP endpoint:           ${svc.publicUrl}/ask/mcp`);
console.log(`Answered sample page:   ${svc.publicUrl}/ask/${seeded.id}`);
console.log(`Pending sample page:    ${svc.publicUrl}/ask/${pending.id}`);
console.log(`Isolated owner inbox:   ${svc.inboxUrl}/ask/inbox`);
console.log('\nPress Control-C to stop.');

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await svc.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
