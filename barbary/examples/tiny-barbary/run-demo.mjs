#!/usr/bin/env node
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Barbary Kit.
// Local invented-data demo for Harbor House Room + Exchange directory (in-memory SQLite, loopback only).

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfigFile, startBarbaryService } from '../../server/server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const cfg = loadConfigFile(path.join(HERE, 'barbary.config.json'));
const svc = await startBarbaryService(cfg);

svc.store.confirmMember({
  login: 'mira@harbor.example',
  displayName: 'Mira Vale',
  canRoom: true,
  canTracker: true,
});
svc.store.addMessage({
  authorLogin: 'mira@harbor.example',
  authorName: 'Mira Vale',
  body: 'Welcome to Harbor House. Read /build.md or visit /tracker to see active rooms.',
});

console.log(`Public front porch:   ${svc.publicUrl}/`);
console.log(`Public Exchange:      ${svc.publicUrl}/exchange`);
console.log(`Public Switchboard:   ${svc.publicUrl}/switch`);
console.log(`Switchboard SKILL.md: ${svc.publicUrl}/switch/SKILL.md`);
console.log(`Public Foundry shop:  ${svc.publicUrl}/foundry`);
console.log(`Public build.md:      ${svc.publicUrl}/build.md`);
console.log(`Public SKILL.md:      ${svc.publicUrl}/SKILL.md`);
console.log(`Public room.json:     ${svc.publicUrl}/room.json`);
console.log(`Admin (local):        ${svc.ownerUrl}/admin (requires Tailscale-User-Login: mira@harbor.example)`);
console.log(`Guest Door (local):   ${svc.guestUrl}/ (requires Tailscale-User-Login: mira@harbor.example)`);
console.log('\nPress Control-C to stop.');

const stop = async () => {
  await svc.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
