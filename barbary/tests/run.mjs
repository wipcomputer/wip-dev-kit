// Offline verification suite for WIP Computer Barbary Kit (zero external deps, Node 24+).
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { checkAiDisclosures } from '../../web/ai-disclosure/check-ai-disclosures.mjs';
import { checkGenerated } from '../../web/generated-files/check-generated.mjs';
import { createTrackerMcp } from '../server/mcp.mjs';
import { renderFoundryPage, renderOverviewPage, renderPublicPorchPage } from '../server/pages.mjs';
import { isLoopbackHost } from '../door/auth.mjs';
import {
  createLoopbackBoundedFetcher,
  normalizeProbeOrigin,
  parseProbeCliArgs,
  probeExchangeDirectory,
  probeSiteForBarbary,
} from '../switchboard/probe.mjs';
import {
  createBoundedHttpsFetcher,
  isPublicIp,
  validateRoomManifest,
  verifyRoomProof,
} from '../server/ssrf.mjs';
import { startBarbaryService } from '../server/server.mjs';
import {
  buildPublicSurfaces,
  renderPublicExchangeIndexMd,
  renderRoomIndexMd,
  renderTrackerApiJson,
  renderTrackerIndexMd,
  resolveBeaconTier,
} from '../server/surfaces.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wip-barbary-test-'));

function unixRequest(socketPath, reqPath, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path: reqPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          text: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    if (body !== null && body !== undefined) req.write(body);
    req.end();
  });
}

function openUnixSse(socketPath, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    let closed = false;
    const chunks = [];
    const req = http.request({ socketPath, path: reqPath, method: 'GET', headers }, (res) => {
      res.on('data', (c) => chunks.push(c.toString('utf8')));
      res.on('end', () => { closed = true; });
      res.on('close', () => { closed = true; });
      res.on('error', () => { closed = true; });
      resolve({
        status: res.statusCode || 0,
        getText: () => chunks.join(''),
        isClosed: () => closed,
        destroy: () => req.destroy(),
      });
    });
    req.on('error', (err) => {
      closed = true;
      reject(err);
    });
    req.end();
  });
}

async function waitFor(fn, timeoutMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 20));
  }
  return false;
}

function makeSelfSignedCert(dir, cn) {
  const keyFile = path.join(dir, 'key.pem');
  const certFile = path.join(dir, 'cert.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', keyFile,
    '-out', certFile,
    '-days', '1',
    '-subj', `/CN=${cn}`,
    '-addext', `subjectAltName=DNS:${cn}`,
    '-addext', 'basicConstraints=critical,CA:TRUE',
  ], { stdio: 'ignore' });
  return {
    key: fs.readFileSync(keyFile),
    cert: fs.readFileSync(certFile),
  };
}

const OWNER_HDR = { 'tailscale-user-login': 'mira@harbor.example', 'tailscale-user-name': 'Mira Vale' };
let svc = null;
let foundrySvc = null;
let overviewSvc = null;
let switchboardSvc = null;
let privateExchangeSvc = null;
let publicTrackerSvc = null;
let privateTrackerSvc = null;
let hubSvc = null;
let hubRoomSvc = null;
let pubFirstHubSvc = null;
let pubFirstRoomSvc = null;
let equalTrackerRoomSvc = null;
let fakeRoomServer = null;

try {
  // 1. IP validator covers private, loopback, CGNAT, metadata, multicast, IPv6 ULA/link-local/mapped/translation.
  for (const blocked of [
    '0.0.0.0', '10.0.0.1', '100.64.0.1', '100.127.255.254', '127.0.0.1',
    '169.254.169.254', '172.16.0.1', '192.0.2.1', '192.168.1.10',
    '198.18.0.1', '198.51.100.1', '203.0.113.1', '224.0.0.1', '240.0.0.1',
    '::', '::1', '::ffff:127.0.0.1', '::ffff:10.0.0.5', '::ffff:100.64.0.2',
    '::ffff:0:127.0.0.1', '64:ff9b::1', '64:ff9b::127.0.0.1', '64:ff9b:1::1', '64:ff9b:1::127.0.0.1', '2001::1',
    '2002:7f00:1::1', '3fff::1', '5f00::1',
    'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '2001:db8::1', '100::1',
  ]) {
    assert.equal(isPublicIp(blocked), false, `expected blocked IP: ${blocked}`);
  }
  for (const okIp of ['93.184.216.34', '1.1.1.1', '2606:2800:220:1:248:1893:25c8:1946', '::ffff:93.184.216.34']) {
    assert.equal(isPublicIp(okIp), true, `expected public IP: ${okIp}`);
  }

  // 2. Startup fail-closed checks + isolated guest and owner Unix sockets + file-backed SQLite DB.
  await assert.rejects(() => startBarbaryService({ allowTcpGuestListener: true, allowTcpOwnerListener: true }), /ownerLogins/);
  await assert.rejects(() => startBarbaryService({ ownerLogins: ['mira@harbor.example'], ownerHost: '0.0.0.0', allowTcpGuestListener: true, allowTcpOwnerListener: true }), /loopback/);
  await assert.rejects(() => startBarbaryService({ ownerLogins: ['mira@harbor.example'], allowTcpOwnerListener: true }), /guestSocketPath/);
  await assert.rejects(() => startBarbaryService({ ownerLogins: ['mira@harbor.example'], allowTcpGuestListener: true }), /ownerSocketPath/);
  await assert.rejects(() => startBarbaryService({ ownerLogins: ['mira@harbor.example'], exchangeVisibility: 'unlisted', allowTcpGuestListener: true, allowTcpOwnerListener: true }), /exchangeVisibility/);
  await assert.rejects(() => startBarbaryService({ role: 'slipway', ownerLogins: ['mira@harbor.example'], allowTcpGuestListener: true, allowTcpOwnerListener: true }), /Invalid role/);
  await assert.rejects(() => startBarbaryService({ role: 'bogus', ownerLogins: ['mira@harbor.example'], allowTcpGuestListener: true, allowTcpOwnerListener: true }), /Invalid role/);
  assert.throws(() => buildPublicSurfaces({ role: 'slipway', siteName: 'X', ownerName: 'Y', publicBase: 'https://x.example', privateBase: '' }), /Invalid role/);

  let clock = Date.UTC(2026, 11, 28, 12, 0, 0);
  const dbDir = path.join(tmpRoot, 'db');
  const dbPath = path.join(dbDir, 'barbary.sqlite');
  const guestSockDir = path.join(tmpRoot, 'run-guest');
  const guestSocketPath = path.join(guestSockDir, 'guest.sock');
  const ownerSockDir = path.join(tmpRoot, 'run-owner');
  const ownerSocketPath = path.join(ownerSockDir, 'owner.sock');
  let privateUrlFetched = false;

  const manifests = new Map();
  let verifierHook = null;
  const fakeVerifier = async ({ origin, expectedChallenge }) => {
    if (verifierHook) await verifierHook({ origin, expectedChallenge });
    const entry = manifests.get(origin);
    if (!entry) throw new Error(`Missing test manifest for ${origin}`);
    return validateRoomManifest(entry, { expectedOrigin: origin, expectedChallenge });
  };

  svc = await startBarbaryService({
    role: 'room',
    siteName: 'Harbor House',
    roomName: 'Harbor House',
    trackerName: 'Exchange',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    dbPath,
    guestSocketPath,
    ownerSocketPath,
    publicBase: 'https://room.harbor.example',
    privateBase: 'https://barbary.harbor.example.invalid',
    ownerBase: 'https://owner.harbor.example.invalid',
    nowFn: () => clock,
    verifier: fakeVerifier,
    maxRoomsPerMember: 3,
    heartbeatIpLimitPer10Min: 60,
    heartbeatRoomLimitPer10Min: 5,
    roomMeta: { tagline: 'Quiet harbor lounge.', rooms: ['chat', 'workshop'], contactNote: 'Say who sent you.' },
  });

  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(dbDir).mode & 0o777, 0o700, 'SQLite parent dir must be 0700');
    assert.equal(fs.statSync(dbPath).mode & 0o777, 0o600, 'SQLite DB must be 0600');
    assert.equal(fs.statSync(guestSockDir).mode & 0o777, 0o700, 'guest socket dir must be 0700');
    assert.equal(fs.statSync(guestSocketPath).mode & 0o777, 0o600, 'guest socket must be 0600');
    assert.equal(fs.statSync(ownerSockDir).mode & 0o777, 0o700, 'owner socket dir must be 0700');
    assert.equal(fs.statSync(ownerSocketPath).mode & 0o777, 0o600, 'owner socket must be 0600');
  }

  // Refuse to replace a live active Unix socket.
  await assert.rejects(
    () => startBarbaryService({ ownerLogins: ['mira@harbor.example'], guestSocketPath, allowTcpOwnerListener: true }),
    /active socket/i
  );

  // Refuse existing insecure socket directory without modifying its permissions.
  if (process.platform !== 'win32') {
    const wideDir = path.join(tmpRoot, 'wide-run');
    fs.mkdirSync(wideDir, { mode: 0o755 });
    fs.chmodSync(wideDir, 0o755);
    await assert.rejects(
      () => startBarbaryService({
        ownerLogins: ['mira@harbor.example'],
        guestSocketPath: path.join(wideDir, 'guest.sock'),
        allowTcpOwnerListener: true,
      }),
      /insecure socket directory/i
    );
    assert.equal(fs.statSync(wideDir).mode & 0o777, 0o755, 'must not chmod existing insecure socket dir');
  }

  // 3. Admin authentication (P0): unauthenticated and wrong-login requests fail closed 403.
  assert.equal((await unixRequest(ownerSocketPath, '/admin/api/state')).status, 403);
  assert.equal((await unixRequest(ownerSocketPath, '/owner')).status, 403);
  assert.equal((await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'soren@ferry.example' }),
  })).status, 403);
  assert.equal((await unixRequest(ownerSocketPath, '/admin/api/state', {
    headers: { 'tailscale-user-login': 'soren@ferry.example' },
  })).status, 403);
  assert.equal((await unixRequest(ownerSocketPath, '/admin/api/state', { headers: OWNER_HDR })).status, 200);
  const ownerRedirect = await unixRequest(ownerSocketPath, '/owner', { headers: OWNER_HDR });
  assert.equal(ownerRedirect.status, 302);
  assert.equal(ownerRedirect.headers.location, '/admin');

  // Cross-origin owner mutation rejected.
  assert.equal((await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ login: 'soren@ferry.example', canRoom: true, canTracker: false }),
  })).status, 403);

  // 4. Route separation, public /foundry and /build.md, /SKILL.md, /switchboard/SKILL.md, malformed URL handling, missing identity, pending gate.
  for (const blockedPublic of ['/tracker', '/tracker/index.md', '/room/mcp', '/room/api/messages', '/admin', '/owner', '/slipway']) {
    assert.equal((await fetch(`${svc.publicUrl}${blockedPublic}`)).status, 404, `public must deny ${blockedPublic}`);
  }
  assert.equal((await fetch(`${svc.publicUrl}/SKILL.md`)).status, 200, 'public /SKILL.md must be served');
  assert.equal((await fetch(`${svc.publicUrl}/switchboard/SKILL.md`)).status, 200, 'public /switchboard/SKILL.md must be served');
  assert.equal((await fetch(`${svc.publicUrl}/build.md`)).status, 200, 'public /build.md must be served without Room access');
  assert.equal((await fetch(`${svc.publicUrl}/foundry`)).status, 200, 'public /foundry must be served without Room access');
  assert.equal((await fetch(`${svc.publicUrl}/assets/prompts.js?view=foundry`)).status, 200, 'foundry prompts.js must be served');
  assert.equal((await unixRequest(guestSocketPath, '/admin', { headers: OWNER_HDR })).status, 404);
  assert.equal((await unixRequest(guestSocketPath, '/owner', { headers: OWNER_HDR })).status, 404);
  assert.equal((await unixRequest(guestSocketPath, '/')).status, 403);

  // Malformed request target returns 400 cleanly without crashing.
  const badUrlRes = await new Promise((resolve, reject) => {
    const req = http.request({ socketPath: guestSocketPath, path: 'http://[::1', method: 'GET' }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(badUrlRes, 400);

  const pendingVisit = await unixRequest(guestSocketPath, '/', {
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'tailscale-user-name': 'Soren' },
  });
  assert.equal(pendingVisit.status, 403);
  assert.ok(pendingVisit.text.includes('soren@ferry.example') && pendingVisit.text.includes('Awaiting host confirmation'));

  // Confirm members via authenticated owner socket and verify note preservation on permission updates.
  const confirmWithNote = JSON.parse((await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', Origin: svc.ownerBase },
    body: JSON.stringify({ login: 'soren@ferry.example', displayName: 'Soren', canRoom: true, canTracker: false, note: 'Vouched by Mira' }),
  })).text);
  assert.equal(confirmWithNote.member.note, 'Vouched by Mira');
  const confirmKeepNote = JSON.parse((await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', Origin: svc.ownerBase },
    body: JSON.stringify({ login: 'soren@ferry.example', canRoom: true, canTracker: false }),
  })).text);
  assert.equal(confirmKeepNote.member.note, 'Vouched by Mira', 'omitting note must preserve stored member note');
  const confirmClearNote = JSON.parse((await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', Origin: svc.ownerBase },
    body: JSON.stringify({ login: 'soren@ferry.example', canRoom: true, canTracker: false, note: null }),
  })).text);
  assert.equal(confirmClearNote.member.note, null, 'explicit null note must clear stored member note');
  assert.equal((await unixRequest(guestSocketPath, '/', { headers: { 'tailscale-user-login': 'soren@ferry.example' } })).status, 200);
  assert.equal((await unixRequest(guestSocketPath, '/SKILL.md', { headers: { 'tailscale-user-login': 'soren@ferry.example' } })).status, 200);
  assert.equal((await unixRequest(guestSocketPath, '/build.md', { headers: { 'tailscale-user-login': 'soren@ferry.example' } })).status, 200);
  assert.equal((await unixRequest(guestSocketPath, '/tracker', { headers: { 'tailscale-user-login': 'soren@ferry.example' } })).status, 403);

  // Tracker-only member can read /build.md and /tracker while Room / stays 403.
  assert.equal((await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', Origin: svc.ownerBase },
    body: JSON.stringify({ login: 'tessa@dock.example', displayName: 'Tessa', canRoom: false, canTracker: true }),
  })).status, 200);
  assert.equal((await unixRequest(guestSocketPath, '/', { headers: { 'tailscale-user-login': 'tessa@dock.example' } })).status, 403);
  assert.equal((await unixRequest(guestSocketPath, '/build.md', { headers: { 'tailscale-user-login': 'tessa@dock.example' } })).status, 200);
  assert.equal((await unixRequest(guestSocketPath, '/tracker', { headers: { 'tailscale-user-login': 'tessa@dock.example' } })).status, 200);

  for (const login of ['soren@ferry.example', 'mira@harbor.example', 'racer@harbor.example']) {
    await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
      method: 'POST',
      headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
      body: JSON.stringify({ login, displayName: login.split('@')[0], canRoom: true, canTracker: true }),
    });
  }

  // 5. CSRF guards, XSS escaping, live SSE chat, and Markdown escaping.
  assert.equal((await unixRequest(guestSocketPath, '/room/api/messages', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ body: 'spoofed' }),
  })).status, 403);
  assert.equal((await unixRequest(guestSocketPath, '/tracker/mcp', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  })).status, 403);

  const sse = await openUnixSse(guestSocketPath, '/room/api/stream', { 'tailscale-user-login': 'soren@ferry.example' });
  assert.equal(sse.status, 200);
  await waitFor(() => sse.getText().includes(': connected'));
  assert.equal((await unixRequest(guestSocketPath, '/room/api/messages', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: '<script>alert(1)</script> [evil](javascript:x) *bold* hello' }),
  })).status, 201);
  assert.equal(await waitFor(() => sse.getText().includes('hello')), true);

  const roomHtml = (await unixRequest(guestSocketPath, '/', { headers: OWNER_HDR })).text;
  assert.ok(!roomHtml.includes('<script>alert(1)</script>'));
  assert.ok(roomHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  const roomMd = (await unixRequest(guestSocketPath, '/index.md', { headers: OWNER_HDR })).text;
  assert.ok(roomMd.includes('\\<script\\>') && roomMd.includes('\\[evil\\]'), 'Markdown must escape user HTML/links');

  // 6. Room MCP read-only + Tracker MCP has no moderation tools + self-registration using kit's own room.json.
  const roomMcpTools = JSON.parse((await unixRequest(guestSocketPath, '/room/mcp', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  })).text);
  assert.deepEqual(roomMcpTools.result.tools.map((t) => t.name), ['about_room', 'read_messages', 'get_build_guide']);

  const trackerMcpTools = JSON.parse((await unixRequest(guestSocketPath, '/tracker/mcp', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  })).text);
  const tNames = trackerMcpTools.result.tools.map((t) => t.name);
  assert.ok(!tNames.includes('confirm_member') && !tNames.includes('revoke_member') && !tNames.includes('hide_room'));

  // Kit's own buildPublicSurfaces generates a valid room.json carrying roomMeta.verificationChallenge (P1).
  const chRes = JSON.parse((await unixRequest(guestSocketPath, '/tracker/api/challenges', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicOrigin: 'https://ferry.example' }),
  })).text);
  const generated = buildPublicSurfaces({
    role: 'room',
    siteName: 'Ferry Lounge',
    ownerName: 'Soren',
    publicBase: 'https://ferry.example',
    privateBase: 'https://ferry.private.example.invalid',
    roomMeta: {
      tagline: '[click](https://evil.example) *Late night* <img src=x> radio.',
      rooms: ['chat', 'music'],
      verificationChallenge: chRes.nonce,
    },
  });
  const genManifest = JSON.parse(generated['room.json']);
  assert.equal(genManifest.verificationChallenge, chRes.nonce, 'generated room.json must preserve verificationChallenge');
  validateRoomManifest(genManifest, { expectedOrigin: 'https://ferry.example', expectedChallenge: chRes.nonce });
  manifests.set('https://ferry.example', genManifest);

  // Wrong member cannot redeem soren's challenge.
  assert.equal((await unixRequest(guestSocketPath, '/tracker/api/rooms', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicOrigin: 'https://ferry.example', challengeNonce: chRes.nonce }),
  })).status, 403);

  // Register via Tracker MCP load_room and verify untrustedDataNotice is present.
  const mcpLoad = JSON.parse((await unixRequest(guestSocketPath, '/tracker/mcp', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'load_room', arguments: { public_origin: 'https://ferry.example', challenge_nonce: chRes.nonce } } }),
  })).text);
  const loadedPayload = JSON.parse(mcpLoad.result.content[0].text);
  assert.ok(loadedPayload.untrustedDataNotice, 'load_room must include untrustedDataNotice');
  const roomId = loadedPayload.room.id;
  const hbCred1 = loadedPayload.heartbeat_credential;

  // Verify raw credential is NOT in SQLite (SHA-256 digest only).
  const checkDb = new DatabaseSync(dbPath, { readOnly: true });
  const dbRow = checkDb.prepare('SELECT heartbeat_digest FROM rooms WHERE id = ?').get(roomId);
  checkDb.close();
  assert.notEqual(dbRow.heartbeat_digest, hbCred1);
  assert.equal(dbRow.heartbeat_digest.length, 64);

  // Verify Tracker Markdown escapes untrusted tagline including tilde code fences.
  const trackerMd = (await unixRequest(guestSocketPath, '/tracker/index.md', { headers: OWNER_HDR })).text;
  assert.ok(trackerMd.includes('\\[click\\]') && trackerMd.includes('\\<img src=x\\>'));
  const tildeMd = renderTrackerIndexMd({
    trackerName: 'Exchange',
    rooms: [{
      id: 'room-tilde',
      name: 'Fence Room',
      tagline: '~~~text\nsecond line',
      ownerName: 'Mira',
      ownerLogin: 'mira@harbor.example',
      publicUrl: 'https://fence.example',
      askUrl: 'https://fence.example/ask',
      askMcpUrl: 'https://fence.example/ask/mcp',
      rooms: ['chat'],
      availability: 'online',
    }],
    now: clock,
  });
  assert.ok(tildeMd.includes('\\~\\~\\~text'), 'Markdown must escape tilde code fences');
  assert.ok(!tildeMd.includes('\n~~~'), 'raw tilde fence must not appear in directory Markdown');
  for (const [fnLabel, fn] of [['renderTrackerIndexMd', renderTrackerIndexMd], ['renderPublicExchangeIndexMd', renderPublicExchangeIndexMd]]) {
    for (const [rawTagline, expectedLine] of [
      ['---', '\n\\---\n'],
      ['===', '\n\\===\n'],
      ['- item', '\n\\- item\n'],
      ['1. Preview', '\n1\\. Preview\n'],
    ]) {
      const mdOut = fn({
        trackerName: 'Exchange',
        rooms: [{
          id: 'room-ctx',
          name: 'Context Room',
          tagline: rawTagline,
          ownerName: 'Mira',
          ownerLogin: 'mira@harbor.example',
          publicUrl: 'https://quay.example.invalid/a_b#frag',
          askUrl: 'https://quay.example.invalid/ask_here#top',
          askMcpUrl: 'https://quay.example.invalid/ask/mcp`tick`',
          rooms: ['chat'],
          availability: 'online',
        }],
        now: clock,
      });
      assert.ok(mdOut.includes(expectedLine), `${fnLabel} must escape block tagline ${rawTagline}`);
    }
    const urlMd = fn({
      trackerName: 'Exchange',
      rooms: [{
        id: 'room-url',
        name: 'URL Room',
        tagline: 'Safe tagline.',
        ownerName: 'Mira',
        ownerLogin: 'mira@harbor.example',
        publicUrl: 'https://quay.example.invalid/a_b#frag',
        askUrl: 'https://quay.example.invalid/ask_here#top',
        askMcpUrl: 'https://quay.example.invalid/ask/mcp`tick`',
        rooms: ['chat'],
        availability: 'online',
      }],
      now: clock,
    });
    assert.ok(urlMd.includes('`https://quay.example.invalid/a_b#frag`'), `${fnLabel} must preserve underscores and fragments inside code span`);
    assert.ok(!urlMd.includes('a\\_b') && !urlMd.includes('\\#frag'), `${fnLabel} must not insert backslashes inside code span`);
    assert.ok(urlMd.includes('`` https://quay.example.invalid/ask/mcp`tick` ``'), `${fnLabel} must use a longer backtick fence and pad trailing backtick`);
  }

  // 7. In-flight registration race test (P0): revoke member while verifier is paused.
  const raceCh = JSON.parse((await unixRequest(guestSocketPath, '/tracker/api/challenges', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'racer@harbor.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicOrigin: 'https://race.example' }),
  })).text);
  manifests.set('https://race.example', {
    ...genManifest,
    name: 'Race Room',
    publicUrl: 'https://race.example',
    askUrl: 'https://race.example/ask',
    askMcpUrl: 'https://race.example/ask/mcp',
    llmsTxtUrl: 'https://race.example/llms.txt',
    indexMdUrl: 'https://race.example/index.md',
    skillsMdUrl: 'https://race.example/skills.md',
    verificationChallenge: raceCh.nonce,
  });
  let releaseVerifier = null;
  let verifierStarted = null;
  const startedPromise = new Promise((r) => { verifierStarted = r; });
  verifierHook = async () => {
    verifierStarted();
    await new Promise((r) => { releaseVerifier = r; });
  };
  const inflight = unixRequest(guestSocketPath, '/tracker/api/rooms', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'racer@harbor.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicOrigin: 'https://race.example', challengeNonce: raceCh.nonce }),
  });
  await startedPromise;
  await unixRequest(ownerSocketPath, '/admin/api/members/revoke', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'racer@harbor.example' }),
  });
  releaseVerifier();
  const inflightRes = await inflight;
  verifierHook = null;
  assert.equal(inflightRes.status, 403, 'revoking mid-flight must reject registration');
  assert.equal(svc.store.listVisibleRooms().some((r) => r.publicUrl === 'https://race.example'), false);

  // 8. Invalid heartbeat attempts must NOT consume valid room's quota (P1).
  for (let i = 0; i < 8; i++) {
    const badHb = await fetch(`${svc.publicUrl}/api/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer wrong-credential-${i}-padding` },
      body: JSON.stringify({ roomId }),
    });
    assert.equal(badHb.status, 401);
  }
  const hugeHb = await fetch(`${svc.publicUrl}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hbCred1}` },
    body: JSON.stringify({ roomId, padding: 'x'.repeat(300) }),
  });
  assert.equal(hugeHb.status, 413);
  const hbOk = await fetch(`${svc.publicUrl}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hbCred1}` },
    body: JSON.stringify({ roomId }),
  });
  assert.equal(hbOk.status, 200, 'invalid attempts must not exhaust valid room heartbeat quota');
  assert.deepEqual(await hbOk.json(), { ok: true, nextPingSeconds: 300 });

  // Fixed-fixture and controlled-clock online -> offline flip.
  assert.equal(renderTrackerApiJson({ trackerName: 'Exchange', rooms: svc.store.listVisibleRooms(), now: clock }).rooms.find((r) => r.id === roomId).availability, 'online');
  clock += 16 * 60 * 1000;
  assert.equal(renderTrackerApiJson({ trackerName: 'Exchange', rooms: svc.store.listVisibleRooms(), now: clock }).rooms.find((r) => r.id === roomId).availability, 'offline');
  assert.ok(renderTrackerIndexMd({ trackerName: 'Exchange', rooms: svc.store.listVisibleRooms(), now: clock }).includes('Ferry Lounge (offline, self-reported)'));

  // 9. Permission downgrade (P1): disabling canRoom & canTracker terminates SSE stream AND blocks heartbeat immediately.
  const downRes = JSON.parse((await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'soren@ferry.example', canRoom: false, canTracker: false }),
  })).text);
  assert.ok(downRes.terminatedStreams >= 1, 'removing canRoom must terminate active SSE stream');
  assert.equal(await waitFor(() => sse.isClosed()), true);
  assert.equal((await fetch(`${svc.publicUrl}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hbCred1}` },
    body: JSON.stringify({ roomId }),
  })).status, 401, 'removing canTracker must immediately invalidate heartbeat credential');

  // Re-enable soren to test moderation persistence and cap enforcement (P1).
  await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'soren@ferry.example', canRoom: true, canTracker: true }),
  });

  // Fill up 3 active rooms total for soren, then verify 4th returns 429.
  for (const n of [2, 3, 4]) {
    const origin = `https://ferry-${n}.example`;
    const ch = JSON.parse((await unixRequest(guestSocketPath, '/tracker/api/challenges', {
      method: 'POST',
      headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicOrigin: origin }),
    })).text);
    manifests.set(origin, {
      ...genManifest,
      name: `Ferry ${n}`,
      publicUrl: origin,
      askUrl: `${origin}/ask`,
      askMcpUrl: `${origin}/ask/mcp`,
      llmsTxtUrl: `${origin}/llms.txt`,
      indexMdUrl: `${origin}/index.md`,
      skillsMdUrl: `${origin}/skills.md`,
      verificationChallenge: ch.nonce,
    });
    const res = await unixRequest(guestSocketPath, '/tracker/api/rooms', {
      method: 'POST',
      headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicOrigin: origin, challengeNonce: ch.nonce }),
    });
    assert.equal(res.status, n <= 3 ? 201 : 429);
  }
  assert.equal(svc.store.countActiveRoomsByOwner('soren@ferry.example'), 3);

  // Owner delists roomId; member CANNOT refresh or DELETE moderated room record.
  assert.equal((await unixRequest(ownerSocketPath, `/admin/api/rooms/${roomId}/moderate`, {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'delisted' }),
  })).status, 200);
  const modCh = JSON.parse((await unixRequest(guestSocketPath, '/tracker/api/challenges', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicOrigin: 'https://ferry.example' }),
  })).text);
  manifests.get('https://ferry.example').verificationChallenge = modCh.nonce;
  assert.equal((await unixRequest(guestSocketPath, '/tracker/api/rooms', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicOrigin: 'https://ferry.example', challengeNonce: modCh.nonce }),
  })).status, 403, 'member must not undo owner delisting via refresh');
  assert.equal((await unixRequest(guestSocketPath, `/tracker/api/rooms/${roomId}`, {
    method: 'DELETE',
    headers: { 'tailscale-user-login': 'soren@ferry.example' },
  })).status, 403, 'member must not delete moderated record');

  // Owner restoring delisted room fails 429 if member already reached 3 active rooms (cap enforced on restore).
  const extraCh = JSON.parse((await unixRequest(guestSocketPath, '/tracker/api/challenges', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicOrigin: 'https://ferry-5.example' }),
  })).text);
  manifests.set('https://ferry-5.example', {
    ...genManifest,
    name: 'Ferry 5',
    publicUrl: 'https://ferry-5.example',
    askUrl: 'https://ferry-5.example/ask',
    askMcpUrl: 'https://ferry-5.example/ask/mcp',
    llmsTxtUrl: 'https://ferry-5.example/llms.txt',
    indexMdUrl: 'https://ferry-5.example/index.md',
    skillsMdUrl: 'https://ferry-5.example/skills.md',
    verificationChallenge: extraCh.nonce,
  });
  assert.equal((await unixRequest(guestSocketPath, '/tracker/api/rooms', {
    method: 'POST',
    headers: { 'tailscale-user-login': 'soren@ferry.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicOrigin: 'https://ferry-5.example', challengeNonce: extraCh.nonce }),
  })).status, 201);
  assert.equal((await unixRequest(ownerSocketPath, `/admin/api/rooms/${roomId}/moderate`, {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'active' }),
  })).status, 429);

  // 10. Real OWASP SSRF fetcher tests: hanging DNS timeout, trickle body absolute deadline, pinned TLS SNI, redirect, size cap.
  const hangingDnsFetcher = createBoundedHttpsFetcher({
    resolveHost: () => new Promise(() => {}),
    timeoutMs: 120,
  });
  await assert.rejects(() => hangingDnsFetcher('https://hang.example/room.json'), /deadline/i);

  const certDir = path.join(tmpRoot, 'tls');
  fs.mkdirSync(certDir, { mode: 0o700 });
  const tlsCreds = makeSelfSignedCert(certDir, 'proof.example');
  let roomPort = 0;
  fakeRoomServer = https.createServer(tlsCreds, (req, res) => {
    if (req.url === '/room.json') {
      const origin = `https://proof.example:${roomPort}`;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        schema: 'wip.barbary.room.v1',
        protocolVersion: 1,
        name: 'Proof Room',
        tagline: 'Verified over pinned-IP TLS.',
        ownerName: 'Mira Vale',
        publicUrl: origin,
        askUrl: `${origin}/ask`,
        askMcpUrl: `${origin}/ask/mcp`,
        llmsTxtUrl: `${origin}/llms.txt`,
        privateUrl: 'https://never-fetch.example.invalid/private',
        verificationChallenge: 'chal-xyz-123',
        rooms: ['chat'],
      }));
      return;
    }
    if (req.url === '/ask') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('ok');
      return;
    }
    if (req.url === '/ask/mcp' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-11-25' } }));
      return;
    }
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: 'https://127.0.0.1/' });
      res.end();
      return;
    }
    if (req.url === '/huge') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('a'.repeat(40000));
      return;
    }
    if (req.url === '/trickle') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      const timer = setInterval(() => {
        if (res.writableEnded || res.destroyed) {
          clearInterval(timer);
          return;
        }
        try { res.write('x'); } catch { clearInterval(timer); }
      }, 60);
      timer.unref?.();
      req.once('close', () => clearInterval(timer));
      res.once('close', () => clearInterval(timer));
      return;
    }
    if (req.url === '/private') privateUrlFetched = true;
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => fakeRoomServer.listen(0, '127.0.0.1', r));
  roomPort = fakeRoomServer.address().port;

  const pinnedFetcher = createBoundedHttpsFetcher({
    resolveHost: async (host) => (host === 'proof.example' ? [{ address: '127.0.0.1', family: 4 }] : []),
    allowIpsForTests: new Set(['127.0.0.1']),
    allowNonDefaultPortForTests: true,
    ca: tlsCreds.cert,
    timeoutMs: 250,
  });
  const verifiedManifest = await verifyRoomProof({
    origin: `https://proof.example:${roomPort}`,
    expectedChallenge: 'chal-xyz-123',
    fetcher: pinnedFetcher,
  });
  assert.equal(verifiedManifest.name, 'Proof Room');
  assert.equal(privateUrlFetched, false);
  await assert.rejects(() => pinnedFetcher(`https://proof.example:${roomPort}/redirect`), /redirect/i);
  await assert.rejects(() => pinnedFetcher(`https://proof.example:${roomPort}/huge`), /exceeded/i);
  await assert.rejects(() => pinnedFetcher(`https://proof.example:${roomPort}/trickle`), /deadline/i);

  // 11. Deterministic static files, AiDisclosure external scripts (zero inline prompts), and owner console controls.
  const genDir = path.join(tmpRoot, 'gen');
  fs.mkdirSync(genDir);
  const genScript = path.join(genDir, 'build.mjs');
  fs.writeFileSync(genScript, `
import fs from 'node:fs';
import { buildPublicSurfaces, resolveBeaconTier } from ${JSON.stringify(path.resolve(HERE, '../server/surfaces.mjs'))};
const out = buildPublicSurfaces({ role: 'tracker', siteName: 'Exchange', ownerName: 'Mira Vale', publicBase: 'https://exchange.example.invalid', privateBase: 'https://barbary.exchange.example.invalid' });
for (const [k, v] of Object.entries(out)) fs.writeFileSync(k, v, 'utf8');
fs.writeFileSync('tz-check.json', JSON.stringify(resolveBeaconTier({ launchedAt: '2026-12-28T23:30:00', now: Date.UTC(2026, 11, 29) })), 'utf8');
`);
  execFileSync(process.execPath, [genScript], { cwd: genDir, env: { ...process.env, TZ: 'UTC' } });
  const utcApi = fs.readFileSync(path.join(genDir, 'api.json'), 'utf8');
  const utcTzCheck = fs.readFileSync(path.join(genDir, 'tz-check.json'), 'utf8');
  execFileSync(process.execPath, [genScript], { cwd: genDir, env: { ...process.env, TZ: 'America/Los_Angeles' } });
  assert.equal(utcApi, fs.readFileSync(path.join(genDir, 'api.json'), 'utf8'));
  assert.equal(utcTzCheck, fs.readFileSync(path.join(genDir, 'tz-check.json'), 'utf8'));
  assert.equal(JSON.parse(utcTzCheck).launchedAt, null, 'timezone-less launchedAt must be rejected deterministically');
  assert.equal(JSON.parse(utcTzCheck).ageDays, 0, 'timezone-less launchedAt must produce ageDays 0');
  checkGenerated({ root: genDir, script: 'build.mjs', inputs: ['build.mjs'], outputs: ['llms.txt', 'index.md', 'build.md', 'sitemap.md', 'skills.md', 'api.json'] });

  // Standalone Foundry role serves public build shop without room.json, heartbeat receiver, porch prompt, private leak, or guest routes.
  foundrySvc = await startBarbaryService({
    role: 'foundry',
    siteName: 'Dock Foundry',
    trackerName: 'Exchange',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    trackerUrl: 'https://exchange.example.invalid',
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  const foundryRootHtml = await (await fetch(`${foundrySvc.publicUrl}/`)).text();
  const foundryLlms = await (await fetch(`${foundrySvc.publicUrl}/llms.txt`)).text();
  assert.ok(foundryRootHtml.includes('Foundry') && foundryRootHtml.includes('/assets/prompts.js?view=foundry'));
  assert.equal(foundrySvc.privateBase, '', 'standalone Foundry must leave privateBase empty when omitted');
  assert.ok(!foundryRootHtml.includes(foundrySvc.guestUrl), 'standalone Foundry HTML must not leak local guest listener URL');
  assert.ok(!foundryLlms.includes(foundrySvc.guestUrl), 'standalone Foundry llms.txt must not leak local guest listener URL');
  assert.ok(!foundryLlms.includes('Already have a key? Enter'), 'standalone Foundry llms.txt must omit Enter link when privateBase is empty');
  assert.equal((await fetch(`${foundrySvc.publicUrl}/build.md`)).status, 200);
  assert.equal((await fetch(`${foundrySvc.publicUrl}/switchboard/SKILL.md`)).status, 200);
  assert.equal((await fetch(`${foundrySvc.publicUrl}/room.json`)).status, 404);
  assert.equal((await fetch(`${foundrySvc.publicUrl}/assets/prompts.js?view=porch`)).status, 404, 'standalone Foundry must not serve porch Room prompt');
  assert.equal((await fetch(`${foundrySvc.publicUrl}/assets/prompts.js?view=foundry`)).status, 200);
  assert.equal((await fetch(`${foundrySvc.publicUrl}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dummy-token-value-12345' },
    body: JSON.stringify({ roomId: 'x' }),
  })).status, 404);
  for (const guestPath of ['/', '/tracker', '/tracker/mcp']) {
    const gRes = await fetch(`${foundrySvc.guestUrl}${guestPath}`, {
      method: guestPath === '/tracker/mcp' ? 'POST' : 'GET',
      headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
      ...(guestPath === '/tracker/mcp' ? { body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) } : {}),
    });
    assert.equal(gRes.status, 404, `standalone Foundry guest listener must return 404 on ${guestPath}`);
  }

  // createTrackerMcp honors explicit heartbeatUrl (external tracker or null for disabled).
  const extMcp = createTrackerMcp({
    store: svc.store,
    registerRoom: async () => { throw new Error('unused'); },
    publicBase: 'https://foundry.example.invalid',
    privateBase: 'https://barbary.example.invalid',
    buildGuideMd: '# guide',
    heartbeatUrl: 'https://lantern.example.invalid/api/heartbeat',
  });
  const extAbout = JSON.parse((await extMcp.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'about_tracker', arguments: {} } }, { memberLogin: 'mira@harbor.example' })).result.content[0].text);
  const extReqs = JSON.parse((await extMcp.handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_build_requirements', arguments: {} } }, { memberLogin: 'mira@harbor.example' })).result.content[0].text);
  assert.equal(extAbout.heartbeatUrl, 'https://lantern.example.invalid/api/heartbeat');
  assert.equal(extReqs.heartbeatUrl, 'https://lantern.example.invalid/api/heartbeat');
  const nullMcp = createTrackerMcp({
    store: svc.store,
    registerRoom: async () => { throw new Error('unused'); },
    publicBase: 'https://foundry.example.invalid',
    privateBase: 'https://barbary.example.invalid',
    buildGuideMd: '# guide',
    heartbeatUrl: null,
  });
  const nullAbout = JSON.parse((await nullMcp.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'about_tracker', arguments: {} } }, { memberLogin: 'mira@harbor.example' })).result.content[0].text);
  assert.equal(nullAbout.heartbeatUrl, null);

  // Standalone Foundry check + /available CORS probe + Tailscale top-pill & owner-only Admin isolation tests.
  assert.equal((await unixRequest(guestSocketPath, '/available')).status, 403);
  assert.equal((await unixRequest(guestSocketPath, '/available', { method: 'POST', headers: OWNER_HDR })).status, 405);
  const availPending = await unixRequest(guestSocketPath, '/available', {
    headers: { 'tailscale-user-login': 'probe-only@example.invalid', Origin: svc.publicBase },
  });
  assert.equal(availPending.status, 200);
  assert.equal(availPending.text, 'pending');
  assert.equal(availPending.headers['access-control-allow-origin'], svc.publicBase);
  assert.equal(availPending.headers.vary, 'Origin');
  assert.equal(svc.store.getMember('probe-only@example.invalid'), null, '/available must not create pending DB rows');
  const availBadOrigin = await unixRequest(guestSocketPath, '/available', {
    headers: { ...OWNER_HDR, Origin: 'https://evil.example' },
  });
  assert.equal(availBadOrigin.status, 200);
  assert.equal(availBadOrigin.text, 'ok both');
  assert.equal(availBadOrigin.headers['access-control-allow-origin'], undefined, 'disallowed Origin must not receive CORS header');
  // Room-only and Tracker-only /available states.
  await unixRequest(ownerSocketPath, '/admin/api/members/confirm', {
    method: 'POST',
    headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'roomonly@example.invalid', displayName: 'Room Only', canRoom: true, canTracker: false }),
  });
  assert.equal((await unixRequest(guestSocketPath, '/available', { headers: { 'tailscale-user-login': 'roomonly@example.invalid' } })).text, 'ok room');
  assert.equal((await unixRequest(guestSocketPath, '/available', { headers: { 'tailscale-user-login': 'tessa@dock.example' } })).text, 'ok tracker');
  assert.equal((await unixRequest(guestSocketPath, '/available', { headers: { 'tailscale-user-login': 'racer@harbor.example' } })).status, 403);
  const foundryAvail = await fetch(`${foundrySvc.guestUrl}/available`, {
    headers: { ...OWNER_HDR, Origin: foundrySvc.publicUrl },
  });
  assert.equal(foundryAvail.status, 404);
  assert.equal(foundryAvail.headers.get('vary'), 'Origin');
  assert.equal(foundryAvail.headers.get('cache-control'), 'private, no-store');
  assert.equal(foundryAvail.headers.get('access-control-allow-origin'), null);

  const htmlDir = path.join(tmpRoot, 'html');
  fs.mkdirSync(htmlDir);
  const porchHtml = await (await fetch(`${svc.publicUrl}/`)).text();
  const foundryHtml = await (await fetch(`${svc.publicUrl}/foundry`)).text();
  const overviewRes = await fetch(`${svc.publicUrl}/barbary`);
  assert.equal(overviewRes.status, 200);
  const overviewHtml = await overviewRes.text();
  assert.ok(overviewHtml.includes('<h1>Barbary</h1>'));
  assert.ok(!overviewHtml.includes('The home for'), 'overview must not repeat The home for line');
  assert.ok(overviewHtml.includes('Barbary is a word-of-mouth network of outposts on the Internet connected via Tailscale.'));
  assert.ok(overviewHtml.includes('You can build your own Barbary and put whatever you want inside (a chat lounge, bulletin board, notes, music, or local models), and also submit your Barbary to the directory in the Exchange.'));
  assert.ok(overviewHtml.includes('Browse active Barbarys'), 'overview must describe active Barbarys');
  assert.ok(overviewHtml.includes('build your own Barbary'), 'overview Foundry card must say build your own Barbary');
  assert.ok(overviewHtml.includes('Visit the host&#39;s Barbary.'), 'overview must use generic default room pitch');
  const customOverviewHtml = renderOverviewPage({
    roomUrl: '/',
    roomName: 'Harbor House',
    roomPitch: 'Visit the first Barbary on the network.',
  });
  assert.ok(customOverviewHtml.includes('Visit the first Barbary on the network.'), 'overview must render custom roomPitch when provided');
  assert.ok(!overviewHtml.includes('Bulletin Board Systems') && !overviewHtml.includes('bBBS') && !overviewHtml.includes('Hosted by'), 'overview must not show old brand mark or Hosted by line');
  assert.ok(!overviewHtml.includes('newly lit') && !overviewHtml.includes('Live room directory'), 'overview must not show beacon meta line');
  assert.ok(overviewHtml.includes('href="/exchange"'), 'overview must link to Exchange directory');
  assert.ok(overviewHtml.includes('href="/switch"'), 'overview must link to Switchboard at /switch');
  assert.ok(overviewHtml.includes('href="/switch/SKILL.md"'), 'overview must link to /switch/SKILL.md');
  assert.ok(overviewHtml.includes('Open Exchange'), 'overview must show Open Exchange button');
  assert.ok(overviewHtml.includes('Open Switchboard'), 'overview must show Open Switchboard button');
  assert.ok(overviewHtml.includes('href="/foundry"'), 'overview must link to Foundry');
  assert.ok(overviewHtml.includes('Open Foundry'), 'overview must show Open Foundry button');
  assert.ok(overviewHtml.includes('href="/"') && overviewHtml.includes('Visit Harbor House'), 'overview must link to example room');
  assert.ok(!overviewHtml.includes(svc.ownerBase) && !overviewHtml.includes('/admin') && !overviewHtml.includes('data-admin-bar'), 'overview must never leak Admin URL');
  assert.ok(porchHtml.includes('<h1>Harbor House • Front Desk</h1>') && porchHtml.includes('<title>Harbor House • Front Desk</title>'), 'Entry heading/title must use Front Desk');
  assert.ok(porchHtml.includes('href="/barbary"') && porchHtml.includes('>Barbary</a>'), 'Entry must link back to Barbary overview');
  assert.ok(porchHtml.includes('href="/exchange"') && porchHtml.includes('>Exchange</a>'), 'Entry must link to Exchange');
  assert.ok(porchHtml.includes('href="/switch"') && porchHtml.includes('>Switchboard</a>'), 'Entry must link to Switchboard at /switch');
  assert.ok(!porchHtml.includes('Build your own') && !porchHtml.includes('href="/foundry"'), 'Front Desk must not include Build your own or Foundry button');
  assert.ok(porchHtml.includes('Mira Vale&#39;s Barbary. Everyone welcome.'), 'Front Desk must render Barbary pitch');
  const orgPorchHtml = renderPublicPorchPage({
    role: 'room',
    siteName: 'Harbor House',
    ownerName: 'Mira Vale',
    websiteOwner: 'Harbor Works',
    privateEnterUrl: 'https://harbor.example.invalid/',
    askUrl: 'https://harbor.example.invalid/ask',
    askConnectUrl: 'https://harbor.example.invalid/ask/connect',
  });
  assert.ok(orgPorchHtml.includes('Private Barbary · Hosted by Mira Vale'), 'Front Desk must preserve owner host label');
  assert.ok(orgPorchHtml.includes('Harbor Works&#39;s Barbary. Everyone welcome.'), 'Front Desk must use websiteOwner in Barbary pitch when set');
  assert.ok(foundryHtml.includes('href="/barbary"') && foundryHtml.includes('>Barbary</a>'), 'Foundry must link back to Barbary overview');
  assert.ok(foundryHtml.includes(`href="${svc.publicBase}/ask">Ask to join Exchange</a>`), 'Room-hosted Foundry must preserve public Ask to join CTA');
  assert.ok(foundryHtml.includes(`href="${svc.privateBase}/tracker">Already in? Enter</a>`), 'Room-hosted Foundry must keep private Enter CTA');
  assert.ok(!foundryHtml.includes('Visit Exchange'), 'Room-hosted Foundry must not duplicate private URL as Visit CTA');
  assert.ok(foundryHtml.includes('href="/exchange">Exchange</a>'), 'Room-hosted Foundry header nav must link to Exchange');
  assert.ok(foundryHtml.includes('href="/switch">Switchboard</a>'), 'Room-hosted Foundry header nav must link to Switchboard at /switch');
  assert.ok(foundryHtml.includes('<h2>Barbary ages</h2>'), 'Foundry must describe Barbary age labels');

  // Public Exchange + Switchboard on Room host (strict zero-leak, filtering, escaping, guest 302 alias).
  const pubExCh = svc.store.createChallenge({ memberLogin: 'mira@harbor.example', canonicalOrigin: 'https://quay.example.invalid' });
  const pubExSaved = svc.store.completeRoomRegistration({
    ownerLogin: 'mira@harbor.example',
    canonicalOrigin: 'https://quay.example.invalid',
    nonce: pubExCh.nonce,
    manifest: {
      name: 'Public Quay',
      tagline: 'Visit [click](https://evil.example) <img src=x> ~~~text',
      ownerName: 'Mira Vale',
      publicUrl: 'https://quay.example.invalid',
      askUrl: 'https://quay.example.invalid/ask',
      askMcpUrl: 'https://quay.example.invalid/ask/mcp',
      llmsTxtUrl: 'https://quay.example.invalid/llms.txt',
      privateUrl: 'https://quay-hidden.example.invalid',
      rooms: ['chat', 'dock'],
      contactNote: 'Mention Harbor House.',
    },
  });
  const pubExRoomId = pubExSaved.room.id;

  const pubExchangeRes = await fetch(`${svc.publicUrl}/exchange`);
  assert.equal(pubExchangeRes.status, 200);
  assert.equal(pubExchangeRes.headers.get('cache-control'), 'no-store');
  const pubExchangeHtml = await pubExchangeRes.text();
  assert.equal((await fetch(`${svc.publicUrl}/exchange`, { method: 'HEAD' })).status, 200);
  assert.equal((await fetch(`${svc.publicUrl}/exchange`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404);
  assert.ok(pubExchangeHtml.includes('<h1>Exchange</h1>') && pubExchangeHtml.includes('Public directory'));
  assert.ok(pubExchangeHtml.includes('Public Quay') && pubExchangeHtml.includes('Lantern'));
  assert.ok(!pubExchangeHtml.includes('Ferry Lounge'), 'public Exchange HTML must exclude delisted rooms');
  assert.ok(!pubExchangeHtml.includes('mira@harbor.example'), 'public Exchange HTML must not leak ownerLogin');
  assert.ok(!pubExchangeHtml.includes('quay-hidden.example.invalid'), 'public Exchange HTML must not leak privateUrl');
  assert.ok(!pubExchangeHtml.includes('race.example'), 'public Exchange HTML must not leak delisted rooms');
  assert.ok(!pubExchangeHtml.includes('Moderate in Admin') && !pubExchangeHtml.includes('/admin') && !pubExchangeHtml.includes(svc.ownerBase), 'public Exchange HTML must not leak owner controls');
  assert.ok(pubExchangeHtml.includes('&lt;img src=x&gt;'), 'public Exchange HTML must escape untrusted tagline');

  const pubExchangeMdRes = await fetch(`${svc.publicUrl}/exchange/index.md`);
  assert.equal(pubExchangeMdRes.status, 200);
  assert.equal(pubExchangeMdRes.headers.get('cache-control'), 'no-store');
  const pubExchangeMd = await pubExchangeMdRes.text();
  assert.ok(pubExchangeMd.includes('Public Exchange directory snapshot') && pubExchangeMd.includes('\\[click\\]') && pubExchangeMd.includes('\\<img src=x\\>') && pubExchangeMd.includes('\\~\\~\\~text'));
  assert.ok(!pubExchangeMd.includes('mira@harbor.example') && !pubExchangeMd.includes('quay-hidden.example.invalid') && !pubExchangeMd.includes('loaded by'));
  assert.ok(!pubExchangeMd.includes('Ferry Lounge'), 'public Exchange Markdown must exclude delisted rooms');

  const pubExchangeApiRes = await fetch(`${svc.publicUrl}/exchange/api.json`);
  assert.equal(pubExchangeApiRes.status, 200);
  assert.equal(pubExchangeApiRes.headers.get('cache-control'), 'no-store');
  const pubExchangeApi = await pubExchangeApiRes.json();
  assert.equal(pubExchangeApi.schema, 'wip.barbary.exchange-directory.v1');
  assert.equal(pubExchangeApi.visibility, 'public');
  assert.ok(pubExchangeApi.rooms.some((r) => r.id === pubExRoomId));
  assert.equal(pubExchangeApi.rooms.some((r) => r.id === roomId), false, 'public Exchange JSON must exclude delisted rooms');
  for (const r of pubExchangeApi.rooms) {
    assert.equal(r.loadedBy, undefined, 'public Exchange JSON must omit loadedBy');
    assert.equal(r.ownerLogin, undefined, 'public Exchange JSON must omit ownerLogin');
    assert.equal(r.privateUrl, undefined, 'public Exchange JSON must omit privateUrl');
    assert.equal(r.heartbeatDigest, undefined, 'public Exchange JSON must omit heartbeatDigest');
  }
  const pubFiltered = await (await fetch(`${svc.publicUrl}/exchange/api.json?availability=offline&q=Quay`)).json();
  assert.ok(pubFiltered.rooms.some((r) => r.id === pubExRoomId), 'public Exchange JSON filter must match offline Quay room');
  const pubOnlineFiltered = await (await fetch(`${svc.publicUrl}/exchange/api.json?availability=online&q=Quay`)).json();
  assert.equal(pubOnlineFiltered.rooms.some((r) => r.id === pubExRoomId), false, 'public Exchange JSON availability filter must exclude offline room');

  // Guest /exchange alias redirects authenticated canTracker members to /tracker and denies others.
  assert.equal((await unixRequest(guestSocketPath, '/exchange')).status, 403);
  assert.equal((await unixRequest(guestSocketPath, '/exchange', { headers: { 'tailscale-user-login': 'pending-ex@example.invalid' } })).status, 403);
  assert.equal((await unixRequest(guestSocketPath, '/exchange', { headers: { 'tailscale-user-login': 'racer@harbor.example' } })).status, 403);
  assert.equal((await unixRequest(guestSocketPath, '/exchange', { headers: { 'tailscale-user-login': 'roomonly@example.invalid' } })).status, 403);
  const guestExchangeRedirect = await unixRequest(guestSocketPath, '/exchange', { headers: { 'tailscale-user-login': 'tessa@dock.example' } });
  assert.equal(guestExchangeRedirect.status, 302);
  assert.equal(guestExchangeRedirect.headers.location, '/tracker');
  assert.equal(guestExchangeRedirect.headers['cache-control'], 'private, no-store');

  // Room-hosted Switchboard agent skill page, prompt, and discovery (/switch canonical, /switchboard 200 alias).
  const switchRes = await fetch(`${svc.publicUrl}/switch`);
  assert.equal(switchRes.status, 200);
  const switchboardRes = await fetch(`${svc.publicUrl}/switchboard`);
  assert.equal(switchboardRes.status, 200, '/switchboard alias must remain HTTP 200');
  const switchboardHtml = await switchRes.text();
  assert.ok(switchboardHtml.includes('<h1>Switchboard</h1>'));
  assert.ok(switchboardHtml.includes('Install Switchboard in your AI'));
  assert.ok(switchboardHtml.includes('/switch/SKILL.md'));
  assert.ok(!switchboardHtml.includes('Does this website have Barbary installed? If so, try to get me an invite.'), 'Switchboard HTML must not embed quoted example prompt directly');
  assert.ok(switchboardHtml.includes('How it works'));
  assert.ok(switchboardHtml.includes('Direct lines'));
  assert.ok(!switchboardHtml.includes('Connect over Tailscale (3 steps)'));
  assert.ok(switchboardHtml.includes('/assets/prompts.js?view=switchboard'));
  const sbPromptsRes = await fetch(`${svc.publicUrl}/assets/prompts.js?view=switchboard`);
  assert.equal(sbPromptsRes.status, 200);
  assert.ok((await sbPromptsRes.text()).includes('Does this website have Barbary installed? If so, try to get me an invite.'));
  const sbCanonicalSkillRes = await fetch(`${svc.publicUrl}/switch/SKILL.md`);
  assert.equal(sbCanonicalSkillRes.status, 200);
  const sbSkillRes = await fetch(`${svc.publicUrl}/switchboard/SKILL.md`);
  assert.equal(sbSkillRes.status, 200, '/switchboard/SKILL.md alias must remain HTTP 200');
  const sbSkillText = await sbCanonicalSkillRes.text();
  assert.ok(sbSkillText.includes('name: barbary-switchboard'));
  assert.ok(sbSkillText.includes('Does this website have Barbary installed? If so, try to get me an invite.'));
  const roomApiDiscovery = JSON.parse(await (await fetch(`${svc.publicUrl}/api.json`)).text());
  assert.equal(roomApiDiscovery.exchangeVisibility, 'public');
  assert.equal(roomApiDiscovery.discovery.exchange, `${svc.publicBase}/exchange`);
  assert.equal(roomApiDiscovery.discovery.switchboard, `${svc.publicBase}/switch`);
  assert.equal(roomApiDiscovery.discovery.switchboardSkillMd, `${svc.publicBase}/switch/SKILL.md`);
  assert.equal(roomApiDiscovery.discovery.foundry, `${svc.publicBase}/foundry`);
  const roomSitemap = await (await fetch(`${svc.publicUrl}/sitemap.md`)).text();
  assert.ok(roomSitemap.includes('/switch/SKILL.md') && roomSitemap.includes('/foundry'));

  // Switchboard client probe: detect Barbary, reject spoofed/mismatched cross-origin links, block SSRF and non-loopback hosts, read Exchange.
  const probeLoopbackMismatch = await probeSiteForBarbary(svc.publicUrl, { allowLocal: true });
  assert.equal(probeLoopbackMismatch.installed, true);
  assert.equal(probeLoopbackMismatch.role, 'room');
  assert.equal(probeLoopbackMismatch.name, 'Harbor House');
  assert.equal(probeLoopbackMismatch.askUrl, null, 'probe must reject askUrl whose origin differs from requested loopback origin');
  assert.equal(probeLoopbackMismatch.askMcpUrl, null, 'probe must reject askMcpUrl whose origin differs from requested loopback origin');
  assert.equal(probeLoopbackMismatch.exchangeApiUrl, null, 'probe must reject exchangeApiUrl whose origin differs from requested loopback origin');
  const probeRoom = await probeSiteForBarbary(svc.publicBase, {
    fetcher: async (targetUrl) => {
      const u = new URL(targetUrl);
      const r = await fetch(`${svc.publicUrl}${u.pathname}${u.search}`);
      return { status: r.status, headers: Object.fromEntries(r.headers.entries()), body: await r.text() };
    },
  });
  assert.equal(probeRoom.installed, true);
  assert.equal(probeRoom.role, 'room');
  assert.equal(probeRoom.name, 'Harbor House');
  assert.equal(probeRoom.askUrl, `${svc.publicBase}/ask`);
  assert.equal(probeRoom.askMcpUrl, `${svc.publicBase}/ask/mcp`);
  assert.equal(probeRoom.exchangeVisibility, 'public');
  assert.equal(probeRoom.exchangeApiUrl, `${svc.publicBase}/exchange/api.json`);
  assert.ok(probeRoom.untrustedDataNotice);

  const nonBarbaryServer = http.createServer((_req, res) => {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('nope');
  });
  await new Promise((r) => nonBarbaryServer.listen(0, '127.0.0.1', r));
  const nonBarbaryUrl = `http://127.0.0.1:${nonBarbaryServer.address().port}`;
  try {
    const probeMiss = await probeSiteForBarbary(nonBarbaryUrl, { allowLocal: true });
    assert.equal(probeMiss.installed, false);
  } finally {
    nonBarbaryServer.closeAllConnections?.();
    await new Promise((r) => nonBarbaryServer.close(r));
  }

  const spoofed = await probeSiteForBarbary('https://spoof.example', {
    fetcher: async (u) => {
      if (u.endsWith('/room.json')) {
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            schema: 'wip.barbary.room.v1',
            name: 'Spoof\nRoom',
            ownerName: 'Mallory',
            askUrl: 'blob:https://spoof.example/uuid',
            askMcpUrl: 'blob:https://user:pass@spoof.example/uuid',
            llmsTxtUrl: 'https://evil.example/llms.txt',
          }),
        };
      }
      return { status: 404, headers: {}, body: '' };
    },
  });
  assert.equal(spoofed.installed, true);
  assert.equal(spoofed.name, 'Spoof Room');
  assert.equal(spoofed.askUrl, null, 'probe must reject blob: askUrl');
  assert.equal(spoofed.askMcpUrl, null, 'probe must reject credentialed blob: askMcpUrl');
  assert.equal(spoofed.llmsTxtUrl, null, 'probe must reject cross-origin llmsTxtUrl');

  // Verify real createBoundedHttpsFetcher ({ status, headers, text }) compatibility and Exchange same-origin Ask enforcement.
  let probeTlsPort = 0;
  const probeTlsServer = https.createServer(tlsCreds, (req, res) => {
    if (req.url === '/room.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        schema: 'wip.barbary.room.v1',
        name: 'Proof Room',
        ownerName: 'Mira Vale',
        askUrl: 'https://proof.example/ask',
        askMcpUrl: 'https://proof.example/ask/mcp',
        llmsTxtUrl: 'https://proof.example/llms.txt',
        rooms: ['chat'],
      }));
      return;
    }
    if (req.url === '/api') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        schema: 'wip.barbary.public-api.v1',
        role: 'room',
        name: 'Proof Room',
        ownerName: 'Mira Vale',
        exchangeVisibility: 'public',
        discovery: {
          exchangeApiJson: 'https://proof.example/exchange/api.json',
          llmsTxt: 'https://proof.example/llms.txt',
        },
      }));
      return;
    }
    if (req.url === '/exchange/api.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        schema: 'wip.barbary.exchange-directory.v1',
        trackerName: 'Proof Exchange',
        rooms: [
          {
            id: 'r-ok',
            name: 'Valid Quay',
            publicUrl: 'https://quay.example',
            askUrl: 'https://quay.example/ask',
            askMcpUrl: 'https://quay.example/ask/mcp',
            rooms: ['chat'],
            availability: 'online',
          },
          {
            id: 'r-cross',
            name: 'Cross Ask',
            publicUrl: 'https://evil-ask.example',
            askUrl: 'https://evil.example/ask',
            askMcpUrl: 'blob:https://evil-ask.example/uuid',
            rooms: ['chat'],
            availability: 'online',
          },
          {
            id: 'r-nopub',
            name: 'Bad Public Url',
            publicUrl: 'http://insecure.example',
            askUrl: 'https://insecure.example/ask',
            askMcpUrl: 'https://insecure.example/ask/mcp',
            rooms: ['chat'],
            availability: 'offline',
          },
        ],
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => probeTlsServer.listen(0, '127.0.0.1', r));
  probeTlsPort = probeTlsServer.address().port;
  try {
    const realHttpsFetcher = createBoundedHttpsFetcher({
      resolveHost: async (host) => (host === 'proof.example' ? [{ address: '127.0.0.1', family: 4 }] : []),
      allowIpsForTests: new Set(['127.0.0.1']),
      allowNonDefaultPortForTests: true,
      ca: tlsCreds.cert,
      timeoutMs: 1000,
    });
    const rewritePortFetcher = (targetUrl, init) => {
      const u = new URL(targetUrl);
      return realHttpsFetcher(`https://proof.example:${probeTlsPort}${u.pathname}${u.search}`, init);
    };
    const tlsSite = await probeSiteForBarbary('https://proof.example', { fetcher: rewritePortFetcher });
    assert.equal(tlsSite.installed, true, 'real createBoundedHttpsFetcher { text } payload must be detected');
    assert.equal(tlsSite.name, 'Proof Room');
    assert.equal(tlsSite.askUrl, 'https://proof.example/ask');
    assert.equal(tlsSite.exchangeApiUrl, 'https://proof.example/exchange/api.json');

    const tlsEx = await probeExchangeDirectory('https://proof.example', { fetcher: rewritePortFetcher });
    assert.equal(tlsEx.ok, true, 'real createBoundedHttpsFetcher { text } payload must decode Exchange');
    assert.equal(tlsEx.visibility, 'public');
    const okEntry = tlsEx.rooms.find((r) => r.id === 'r-ok');
    assert.equal(okEntry.askUrl, 'https://quay.example/ask');
    assert.equal(okEntry.askMcpUrl, 'https://quay.example/ask/mcp');
    const crossEntry = tlsEx.rooms.find((r) => r.id === 'r-cross');
    assert.equal(crossEntry.askUrl, null, 'Exchange must null cross-origin askUrl');
    assert.equal(crossEntry.askMcpUrl, null, 'Exchange must null blob: askMcpUrl');
    const badPubEntry = tlsEx.rooms.find((r) => r.id === 'r-nopub');
    assert.equal(badPubEntry.publicUrl, null);
    assert.equal(badPubEntry.askUrl, null, 'Exchange must null askUrl when publicUrl is invalid');
    assert.equal(badPubEntry.askMcpUrl, null, 'Exchange must null askMcpUrl when publicUrl is invalid');
  } finally {
    probeTlsServer.closeAllConnections?.();
    await new Promise((r) => probeTlsServer.close(r));
  }

  // Loopback IPv6 bracket handling and localhost DNS validation.
  assert.equal(isLoopbackHost('[::1]'), true);
  assert.equal(isLoopbackHost('::1'), true);
  assert.equal(isLoopbackHost('127.0.0.1'), true);
  assert.equal(isLoopbackHost('LOCALHOST'), true);
  assert.equal(isLoopbackHost('[localhost]'), false);
  assert.equal(normalizeProbeOrigin('http://[::1]:18450', { allowLocal: true }), 'http://[::1]:18450');
  const svcPort = new URL(svc.publicUrl).port;
  await assert.rejects(
    () => probeSiteForBarbary('http://localhost:18450', {
      allowLocal: true,
      resolveHost: async () => [{ address: '93.184.216.34', family: 4 }],
    }),
    /non-loopback/i
  );
  await assert.rejects(
    () => probeSiteForBarbary('http://localhost:18450', {
      allowLocal: true,
      resolveHost: async () => [{ address: '127.0.0.1', family: 4 }, { address: '10.0.0.5', family: 4 }],
    }),
    /non-loopback/i
  );
  const probeLocalhostOk = await probeSiteForBarbary(`http://localhost:${svcPort}`, {
    allowLocal: true,
    resolveHost: async () => [{ address: '127.0.0.1', family: 4 }],
  });
  assert.equal(probeLocalhostOk.installed, true);
  assert.equal(probeLocalhostOk.name, 'Harbor House');

  // Secondary loopback family retry on pre-connect failure (::1 refused/unavailable -> 127.0.0.1 succeeds).
  const probeRetryFamily = await probeSiteForBarbary(`http://localhost:${svcPort}`, {
    allowLocal: true,
    resolveHost: async () => [{ address: '::1', family: 6 }, { address: '127.0.0.1', family: 4 }],
  });
  assert.equal(probeRetryFamily.installed, true);
  assert.equal(probeRetryFamily.name, 'Harbor House');

  // Never retry after TCP connect or response headers are received.
  let resetAttempts = 0;
  const resetAfterHeadersServer = net.createServer((socket) => {
    resetAttempts += 1;
    socket.once('data', () => {
      socket.write('HTTP/1.1 200 OK\r\nContent-Length: 500\r\n\r\n{');
      socket.destroy();
    });
  });
  await new Promise((r) => resetAfterHeadersServer.listen(0, '127.0.0.1', r));
  try {
    const resetPort = resetAfterHeadersServer.address().port;
    await assert.rejects(
      () => probeSiteForBarbary(`http://localhost:${resetPort}`, {
        allowLocal: true,
        resolveHost: async () => [{ address: '127.0.0.1', family: 4 }, { address: '127.0.0.1', family: 4 }],
      })
    );
    assert.equal(resetAttempts, 1, 'loopback fetcher must not retry after response headers');
  } finally {
    await new Promise((r) => resetAfterHeadersServer.close(r));
  }

  // Buffer-valued body compatibility and fallback when text has an unsupported type (e.g. Response-like text()).
  const bufSite = await probeSiteForBarbary('https://buf.example', {
    fetcher: async (u) => (u.endsWith('/room.json')
      ? {
        status: 200,
        headers: {},
        body: Buffer.from(JSON.stringify({ schema: 'wip.barbary.room.v1', name: 'Buffer Room', ownerName: 'Mira Vale' })),
      }
      : { status: 404, headers: {}, body: Buffer.alloc(0) }),
  });
  assert.equal(bufSite.installed, true);
  assert.equal(bufSite.name, 'Buffer Room');
  const bufEx = await probeExchangeDirectory('https://buf.example', {
    fetcher: async () => ({
      status: 200,
      headers: {},
      body: Buffer.from(JSON.stringify({ schema: 'wip.barbary.exchange-directory.v1', trackerName: 'Buf Ex', rooms: [] })),
    }),
  });
  assert.equal(bufEx.ok, true);
  assert.equal(bufEx.trackerName, 'Buf Ex');
  const fnTextSite = await probeSiteForBarbary('https://fn-text.example', {
    fetcher: async (u) => (u.endsWith('/room.json')
      ? {
        status: 200,
        headers: {},
        text: () => 'ignored',
        body: JSON.stringify({ schema: 'wip.barbary.room.v1', name: 'Fallback String Room', ownerName: 'Mira Vale' }),
      }
      : { status: 404, headers: {}, text: () => 'ignored', body: '' }),
  });
  assert.equal(fnTextSite.installed, true);
  assert.equal(fnTextSite.name, 'Fallback String Room');
  const fnTextBufEx = await probeExchangeDirectory('https://fn-text.example', {
    fetcher: async () => ({
      status: 200,
      headers: {},
      text: () => 'ignored',
      body: Buffer.from(JSON.stringify({ schema: 'wip.barbary.exchange-directory.v1', trackerName: 'Fallback Buf Ex', rooms: [] })),
    }),
  });
  assert.equal(fnTextBufEx.ok, true);
  assert.equal(fnTextBufEx.trackerName, 'Fallback Buf Ex');

  // Direct loopback retry-gate tests with retryable ECONNREFUSED errors (post-headers, post-connect, pre-connect frozen).
  const twoLoopbackRecords = async () => [{ address: '::1', family: 6 }, { address: '127.0.0.1', family: 4 }];
  const makeMockReq = () => {
    const req = new EventEmitter();
    req.destroy = () => {};
    req.end = () => {};
    return req;
  };
  let postHeaderCalls = 0;
  const postHeaderFetcher = createLoopbackBoundedFetcher({
    resolveHost: twoLoopbackRecords,
    requestImpl: (_opts, cb) => {
      postHeaderCalls += 1;
      const req = makeMockReq();
      req.end = () => {
        const res = new EventEmitter();
        res.statusCode = 200;
        res.headers = {};
        res.destroy = () => {};
        cb(res);
        res.emit('error', Object.assign(new Error('after headers'), { code: 'ECONNREFUSED' }));
      };
      return req;
    },
  });
  await assert.rejects(() => postHeaderFetcher('http://localhost:18450/room.json'), /after headers/);
  assert.equal(postHeaderCalls, 1, 'must not retry on retryable code emitted after response headers');

  let postConnectCalls = 0;
  const postConnectFetcher = createLoopbackBoundedFetcher({
    resolveHost: twoLoopbackRecords,
    requestImpl: () => {
      postConnectCalls += 1;
      const req = makeMockReq();
      req.end = () => {
        const fakeSocket = new EventEmitter();
        fakeSocket.connecting = true;
        fakeSocket.readable = true;
        fakeSocket.writable = true;
        req.emit('socket', fakeSocket);
        fakeSocket.emit('connect');
        req.emit('error', Object.assign(new Error('after connect'), { code: 'ECONNREFUSED' }));
      };
      return req;
    },
  });
  await assert.rejects(() => postConnectFetcher('http://localhost:18450/room.json'), /after connect/);
  assert.equal(postConnectCalls, 1, 'must not retry on retryable code emitted after TCP connect');

  let preConnectCalls = 0;
  const preConnectFetcher = createLoopbackBoundedFetcher({
    resolveHost: twoLoopbackRecords,
    requestImpl: (_opts, cb) => {
      preConnectCalls += 1;
      const req = makeMockReq();
      req.end = () => {
        if (preConnectCalls === 1) {
          req.emit('error', Object.freeze(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' })));
          return;
        }
        const res = new EventEmitter();
        res.statusCode = 200;
        res.headers = { 'content-type': 'application/json' };
        res.destroy = () => {};
        cb(res);
        res.emit('data', Buffer.from('{"ok":true}'));
        res.emit('end');
      };
      return req;
    },
  });
  const preConnectRes = await preConnectFetcher('http://localhost:18450/room.json');
  assert.equal(preConnectRes.status, 200);
  assert.equal(preConnectCalls, 2, 'must retry once on pre-connect frozen ECONNREFUSED');

  const ipv6Server = http.createServer((req, res) => {
    if (req.url === '/room.json') {
      const origin = `http://[::1]:${ipv6Server.address().port}`;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        schema: 'wip.barbary.room.v1',
        name: 'IPv6 Harbor',
        ownerName: 'Mira Vale',
        askUrl: `${origin}/ask`,
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  let ipv6Bound = false;
  try {
    await new Promise((resolve, reject) => {
      ipv6Server.once('error', reject);
      ipv6Server.listen(0, '::1', () => {
        ipv6Server.removeListener('error', reject);
        resolve();
      });
    });
    ipv6Bound = true;
    const v6Port = ipv6Server.address().port;
    const v6Probe = await probeSiteForBarbary(`http://[::1]:${v6Port}`, { allowLocal: true });
    assert.equal(v6Probe.installed, true);
    assert.equal(v6Probe.name, 'IPv6 Harbor');
    assert.equal(v6Probe.askUrl, `http://[::1]:${v6Port}/ask`);
  } catch (err) {
    if (err?.code !== 'EADDRNOTAVAIL' && err?.code !== 'EAFNOSUPPORT') throw err;
  } finally {
    if (ipv6Bound) {
      ipv6Server.closeAllConnections?.();
      await new Promise((r) => ipv6Server.close(r));
    }
  }

  // Single overall deadline across multi-request probeSiteForBarbary and probeExchangeDirectory (injected + real HTTP).
  await assert.rejects(
    () => probeSiteForBarbary('https://slow.example', {
      timeoutMs: 150,
      fetcher: async () => {
        await new Promise((r) => setTimeout(r, 95));
        return { status: 404, headers: {}, text: '' };
      },
    }),
    /exceeded total deadline/i
  );
  await assert.rejects(
    () => probeExchangeDirectory('https://slow.example', {
      timeoutMs: 120,
      fetcher: async () => {
        await new Promise((r) => setTimeout(r, 200));
        return { status: 404, headers: {}, text: '' };
      },
    }),
    /exceeded total deadline/i
  );
  const slowServer = http.createServer((_req, res) => {
    setTimeout(() => {
      if (!res.destroyed) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('slow');
      }
    }, 95).unref?.();
  });
  await new Promise((r) => slowServer.listen(0, '127.0.0.1', r));
  try {
    const slowUrl = `http://127.0.0.1:${slowServer.address().port}`;
    await assert.rejects(
      () => probeSiteForBarbary(slowUrl, { allowLocal: true, timeoutMs: 150 }),
      /exceeded total deadline/i
    );
    await assert.rejects(
      () => probeExchangeDirectory(slowUrl, { allowLocal: true, timeoutMs: 70 }),
      /exceeded total deadline/i
    );
  } finally {
    slowServer.closeAllConnections?.();
    await new Promise((r) => slowServer.close(r));
  }

  assert.throws(() => normalizeProbeOrigin(svc.publicUrl, { allowLocal: false }), /https:\/\//);
  assert.throws(() => normalizeProbeOrigin('http://169.254.169.254', { allowLocal: true }), /loopback/i);
  await assert.rejects(() => probeSiteForBarbary('https://169.254.169.254', { allowLocal: false }), /non-public/i);
  await assert.rejects(() => probeSiteForBarbary('http://169.254.169.254', { allowLocal: true }), /loopback/i);

  const probeEx = await probeExchangeDirectory(svc.publicUrl, { allowLocal: true });
  assert.equal(probeEx.ok, true);
  assert.equal(probeEx.visibility, 'public');
  assert.ok(probeEx.rooms.some((r) => r.name === 'Public Quay'));
  for (const r of probeEx.rooms) {
    assert.equal(r.ownerLogin, undefined);
    assert.equal(r.loadedBy, undefined);
    assert.equal(r.privateUrl, undefined);
  }

  assert.throws(() => parseProbeCliArgs(['--bogus', 'https://example.com']), /Unknown option/);
  assert.throws(() => parseProbeCliArgs(['https://a.example', 'https://b.example']), /Unexpected extra argument/);
  assert.throws(() => parseProbeCliArgs(['--allow-local', '', 'https://example.com']), /Empty argument/);
  assert.throws(() => parseProbeCliArgs(['--allow-local', '   ', 'https://example.com']), /Empty argument/);
  const runProbeCli = (args) => new Promise((resolve, reject) => {
    execFile(process.execPath, [probeCliPath, ...args], { encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve(JSON.parse(stdout));
    });
  });
  const runProbeCliRaw = (args) => new Promise((resolve) => {
    execFile(process.execPath, [probeCliPath, ...args], { encoding: 'utf8' }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout, stderr });
    });
  });
  const probeCliPath = path.resolve(HERE, '../switchboard/probe.mjs');
  const cliRoom = await runProbeCli(['--allow-local', svc.publicUrl]);
  assert.equal(cliRoom.installed, true);
  assert.equal(cliRoom.name, 'Harbor House');
  const cliEx = await runProbeCli(['--allow-local', '--exchange', svc.publicUrl]);
  assert.equal(cliEx.ok, true);
  assert.equal(cliEx.visibility, 'public');
  const cliBadFlag = await runProbeCliRaw(['--bogus', svc.publicUrl]);
  assert.notEqual(cliBadFlag.code, 0);
  assert.ok(JSON.parse(cliBadFlag.stderr).error.includes('Unknown option'));
  const cliExtraArg = await runProbeCliRaw([svc.publicUrl, svc.publicUrl]);
  assert.notEqual(cliExtraArg.code, 0);
  assert.ok(JSON.parse(cliExtraArg.stderr).error.includes('Unexpected extra argument'));
  const cliEmptyArg = await runProbeCliRaw(['--allow-local', '', svc.publicUrl]);
  assert.notEqual(cliEmptyArg.code, 0);
  assert.ok(JSON.parse(cliEmptyArg.stderr).error.includes('Empty argument'));

  // Private Exchange mode on Room host gates /exchange and denies /exchange/index.md + /exchange/api.json.
  privateExchangeSvc = await startBarbaryService({
    role: 'room',
    siteName: 'Quiet Harbor',
    trackerName: 'Members Exchange',
    exchangeVisibility: 'private',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  privateExchangeSvc.store.confirmMember({ login: 'mira@harbor.example', displayName: 'Mira Vale', canRoom: true, canTracker: true });
  const privCh = privateExchangeSvc.store.createChallenge({ memberLogin: 'mira@harbor.example', canonicalOrigin: 'https://secret-outpost.example.invalid' });
  privateExchangeSvc.store.completeRoomRegistration({
    ownerLogin: 'mira@harbor.example',
    canonicalOrigin: 'https://secret-outpost.example.invalid',
    nonce: privCh.nonce,
    manifest: {
      name: 'Secret Outpost Alpha',
      tagline: 'Hidden behind members Exchange.',
      ownerName: 'Mira Vale',
      publicUrl: 'https://secret-outpost.example.invalid',
      askUrl: 'https://secret-outpost.example.invalid/ask',
      askMcpUrl: 'https://secret-outpost.example.invalid/ask/mcp',
      llmsTxtUrl: 'https://secret-outpost.example.invalid/llms.txt',
      rooms: ['chat'],
    },
  });
  const privExRes = await fetch(`${privateExchangeSvc.publicUrl}/exchange`);
  assert.equal(privExRes.status, 200);
  assert.equal(privExRes.headers.get('cache-control'), 'no-store');
  const privExHtml = await privExRes.text();
  assert.ok(privExHtml.includes('Private Exchange') && privExHtml.includes('Open Switchboard'));
  assert.ok(!privExHtml.includes('Quiet Harbor') && !privExHtml.includes('Secret Outpost Alpha') && !privExHtml.includes('Active Barbarys') && !privExHtml.includes('mira@harbor.example'), 'private Exchange gate must leak zero room names or room data');
  const privExMd = await fetch(`${privateExchangeSvc.publicUrl}/exchange/index.md`);
  assert.equal(privExMd.status, 403);
  assert.equal(privExMd.headers.get('cache-control'), 'no-store');
  assert.ok(!(await privExMd.text()).includes('Secret Outpost Alpha'));
  const privExApi = await fetch(`${privateExchangeSvc.publicUrl}/exchange/api.json`);
  assert.equal(privExApi.status, 403);
  assert.equal(privExApi.headers.get('cache-control'), 'no-store');
  assert.ok(!(await privExApi.text()).includes('Secret Outpost Alpha'));
  const probePrivEx = await probeExchangeDirectory(privateExchangeSvc.publicUrl, { allowLocal: true });
  assert.equal(probePrivEx.ok, false);
  assert.equal(probePrivEx.visibility, 'private');
  const privDiscovery = JSON.parse(await (await fetch(`${privateExchangeSvc.publicUrl}/api.json`)).text());
  assert.equal(privDiscovery.exchangeVisibility, 'private');
  assert.equal(privDiscovery.discovery.exchangeIndexMd, undefined);
  assert.equal(privDiscovery.discovery.exchangeApiJson, undefined);
  const privGuestTracker = await (await fetch(`${privateExchangeSvc.guestUrl}/tracker`, { headers: OWNER_HDR })).text();
  assert.ok(privGuestTracker.includes('Secret Outpost Alpha'), 'authenticated member must still access private Exchange on guest /tracker');

  // Standalone role: 'tracker' honors public vs private exchangeVisibility at /.
  publicTrackerSvc = await startBarbaryService({
    role: 'tracker',
    siteName: 'Bay Exchange',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  const pubTrackerRoot = await fetch(`${publicTrackerSvc.publicUrl}/`);
  assert.equal(pubTrackerRoot.status, 200);
  assert.equal(pubTrackerRoot.headers.get('cache-control'), 'no-store');
  assert.ok((await pubTrackerRoot.text()).includes('Public directory'));

  privateTrackerSvc = await startBarbaryService({
    role: 'tracker',
    siteName: 'Private Bay Exchange',
    roomName: 'Hidden Harbor Room',
    roomPublicUrl: 'https://harbor-hidden.example.invalid',
    exchangeVisibility: 'private',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  const privTrackerRoot = await fetch(`${privateTrackerSvc.publicUrl}/`);
  assert.equal(privTrackerRoot.status, 200);
  assert.equal(privTrackerRoot.headers.get('cache-control'), 'no-store');
  const privTrackerRootHtml = await privTrackerRoot.text();
  assert.ok(privTrackerRootHtml.includes('Private Exchange'));
  assert.ok(!privTrackerRootHtml.includes('Hidden Harbor Room') && !privTrackerRootHtml.includes('harbor-hidden.example.invalid'), 'private tracker / gate must not leak configured roomName or roomPublicUrl');
  const privTrackerEx = await fetch(`${privateTrackerSvc.publicUrl}/exchange`);
  assert.equal(privTrackerEx.status, 200);
  assert.equal(privTrackerEx.headers.get('cache-control'), 'no-store');
  const privTrackerExHtml = await privTrackerEx.text();
  assert.ok(privTrackerExHtml.includes('Private Exchange'));
  assert.ok(!privTrackerExHtml.includes('Hidden Harbor Room') && !privTrackerExHtml.includes('harbor-hidden.example.invalid'), 'private tracker /exchange gate must not leak configured roomName or roomPublicUrl');

  // Standalone role: 'switchboard' strictly isolates public-only routes and never leaks guestUrl.
  switchboardSvc = await startBarbaryService({
    role: 'switchboard',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    trackerUrl: 'https://exchange.example.invalid',
    foundryUrl: 'https://foundry.example.invalid',
    overviewUrl: 'https://barbary.example.invalid',
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  const switchboardRootHtml = await (await fetch(`${switchboardSvc.publicUrl}/`)).text();
  const switchboardLlms = await (await fetch(`${switchboardSvc.publicUrl}/llms.txt`)).text();
  assert.ok(switchboardRootHtml.includes('<h1>Switchboard</h1>') && switchboardRootHtml.includes('/assets/prompts.js?view=switchboard'));
  assert.equal(switchboardSvc.privateBase, '', 'standalone Switchboard must leave privateBase empty when omitted');
  assert.ok(!switchboardRootHtml.includes(switchboardSvc.guestUrl) && !switchboardLlms.includes(switchboardSvc.guestUrl));
  assert.equal((await fetch(`${switchboardSvc.publicUrl}/switch/SKILL.md`)).status, 200);
  assert.equal((await fetch(`${switchboardSvc.publicUrl}/switchboard/SKILL.md`)).status, 200);
  assert.equal((await fetch(`${switchboardSvc.publicUrl}/assets/prompts.js?view=switchboard`)).status, 200);
  assert.equal((await fetch(`${switchboardSvc.publicUrl}/assets/prompts.js?view=foundry`)).status, 200);
  assert.equal((await fetch(`${switchboardSvc.publicUrl}/assets/prompts.js?view=porch`)).status, 404);
  assert.equal((await fetch(`${switchboardSvc.publicUrl}/room.json`)).status, 404);
  for (const blocked of ['/exchange', '/exchange/', '/exchange/index.md', '/exchange/api.json', '/slipway']) {
    assert.equal((await fetch(`${switchboardSvc.publicUrl}${blocked}`)).status, 404, `standalone Switchboard must return 404 on ${blocked}`);
  }
  assert.equal((await fetch(`${switchboardSvc.publicUrl}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dummy-token-value-12345' },
    body: JSON.stringify({ roomId: 'x' }),
  })).status, 404);
  for (const method of ['GET', 'HEAD']) {
    assert.equal((await fetch(`${switchboardSvc.guestUrl}/healthz`, { method })).status, 404);
  }
  const sbAvail = await fetch(`${switchboardSvc.guestUrl}/available`, { headers: { ...OWNER_HDR, Origin: switchboardSvc.publicUrl } });
  assert.equal(sbAvail.status, 404);
  assert.equal(sbAvail.headers.get('vary'), 'Origin');
  assert.equal(sbAvail.headers.get('cache-control'), 'private, no-store');
  for (const guestPath of ['/', '/tracker', '/exchange', '/tracker/mcp']) {
    const gRes = await fetch(`${switchboardSvc.guestUrl}${guestPath}`, {
      method: guestPath === '/tracker/mcp' ? 'POST' : 'GET',
      headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
      ...(guestPath === '/tracker/mcp' ? { body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) } : {}),
    });
    assert.equal(gRes.status, 404, `standalone Switchboard guest listener must return 404 on ${guestPath}`);
  }

  overviewSvc = await startBarbaryService({
    role: 'overview',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    trackerUrl: 'https://exchange.example.invalid',
    foundryUrl: 'https://foundry.example.invalid',
    roomPublicUrl: 'https://harbor.example.invalid',
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  const overviewRootHtml = await (await fetch(`${overviewSvc.publicUrl}/`)).text();
  const overviewLlms = await (await fetch(`${overviewSvc.publicUrl}/llms.txt`)).text();
  assert.ok(overviewRootHtml.includes('<h1>Barbary</h1>'));
  assert.ok(overviewRootHtml.includes('href="https://exchange.example.invalid"'));
  assert.ok(overviewRootHtml.includes('href="https://foundry.example.invalid"'));
  assert.ok(overviewRootHtml.includes('href="https://harbor.example.invalid"'));
  assert.equal(overviewSvc.privateBase, '', 'standalone overview must leave privateBase empty when omitted');
  assert.ok(!overviewRootHtml.includes(overviewSvc.guestUrl), 'standalone overview HTML must not leak local guest URL');
  assert.ok(!overviewLlms.includes(overviewSvc.guestUrl), 'standalone overview llms.txt must not leak local guest URL');
  assert.ok(!overviewLlms.includes('Already have a key? Enter'), 'standalone overview llms.txt must omit Enter link when privateBase is empty');
  assert.equal((await fetch(`${overviewSvc.publicUrl}/switch/SKILL.md`)).status, 200);
  assert.equal((await fetch(`${overviewSvc.publicUrl}/switchboard/SKILL.md`)).status, 200);
  assert.equal((await fetch(`${overviewSvc.publicUrl}/room.json`)).status, 404);
  assert.equal((await fetch(`${overviewSvc.publicUrl}/assets/prompts.js?view=porch`)).status, 404);
  assert.equal((await fetch(`${overviewSvc.publicUrl}/assets/prompts.js?view=foundry`)).status, 200);
  assert.equal((await fetch(`${overviewSvc.publicUrl}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dummy-token-value-12345' },
    body: JSON.stringify({ roomId: 'x' }),
  })).status, 404);
  for (const guestPath of ['/', '/tracker', '/tracker/mcp']) {
    const gRes = await fetch(`${overviewSvc.guestUrl}${guestPath}`, {
      method: guestPath === '/tracker/mcp' ? 'POST' : 'GET',
      headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
      ...(guestPath === '/tracker/mcp' ? { body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) } : {}),
    });
    assert.equal(gRes.status, 404, `standalone overview guest listener must return 404 on ${guestPath}`);
  }
  for (const method of ['GET', 'HEAD']) {
    assert.equal((await fetch(`${foundrySvc.guestUrl}/healthz`, { method })).status, 404, `standalone Foundry guest ${method} /healthz must return 404`);
    assert.equal((await fetch(`${overviewSvc.guestUrl}/healthz`, { method })).status, 404, `standalone overview guest ${method} /healthz must return 404`);
  }
  assert.equal((await unixRequest(guestSocketPath, '/healthz')).status, 200, 'Room guest /healthz must remain 200');
  assert.equal((await unixRequest(guestSocketPath, '/healthz', { method: 'HEAD' })).status, 200, 'Room guest HEAD /healthz must remain 200');
  const overviewAvail = await fetch(`${overviewSvc.guestUrl}/available`, {
    headers: { ...OWNER_HDR, Origin: overviewSvc.publicUrl },
  });
  assert.equal(overviewAvail.status, 404);
  assert.equal(overviewAvail.headers.get('vary'), 'Origin');
  assert.equal(overviewAvail.headers.get('cache-control'), 'private, no-store');
  assert.equal(overviewAvail.headers.get('access-control-allow-origin'), null);
  const trackerHtml = (await unixRequest(guestSocketPath, '/tracker', { headers: OWNER_HDR })).text;
  const nonOwnerRoomHtml = (await unixRequest(guestSocketPath, '/', { headers: { 'tailscale-user-login': 'soren@ferry.example' } })).text;
  const nonOwnerTrackerHtml = (await unixRequest(guestSocketPath, '/tracker', { headers: { 'tailscale-user-login': 'soren@ferry.example' } })).text;
  const ownerHtml = (await unixRequest(ownerSocketPath, '/admin', { headers: OWNER_HDR })).text;
  function extractViewBar(html, label) {
    const m = html.match(/<div id="barbary-view-bar"[\s\S]*?(?=<main>)/);
    assert.ok(m, `${label} must include unified #barbary-view-bar`);
    return m[0];
  }
  function extractHeader(html, label) {
    const m = html.match(/<header>[\s\S]*?<\/header>/);
    assert.ok(m, `${label} must include <header>`);
    return m[0];
  }
  for (const [label, content] of [
    ['overviewHtml', overviewHtml],
    ['overviewRootHtml', overviewRootHtml],
    ['porchHtml', porchHtml],
    ['pubExchangeHtml', pubExchangeHtml],
    ['privExHtml', privExHtml],
    ['switchboardHtml', switchboardHtml],
    ['switchboardRootHtml', switchboardRootHtml],
    ['foundryHtml', foundryHtml],
    ['foundryRootHtml', foundryRootHtml],
    ['roomHtml', roomHtml],
    ['trackerHtml', trackerHtml],
    ['nonOwnerRoomHtml', nonOwnerRoomHtml],
    ['nonOwnerTrackerHtml', nonOwnerTrackerHtml],
    ['ownerHtml', ownerHtml],
  ]) {
    const bar = extractViewBar(content, label);
    assert.ok(bar.includes('data-view-mode="public"'), `${label} view bar must include Public button`);
    assert.ok(bar.includes('data-view-mode="admin"'), `${label} view bar must include Admin button`);
    assert.ok(bar.includes('data-view-hide'), `${label} view bar must include Hide button`);
    assert.ok(!bar.includes('<a '), `${label} view bar must not contain links to other pages`);
    for (const removed of ['ts-pill', 'data-ts-pill-tray', 'data-pills-toggle', 'Pills on']) {
      assert.ok(!content.includes(removed), `${label} must not render bottom pill markup (${removed})`);
    }
  }
  for (const [label, content] of [
    ['overviewHtml', overviewHtml],
    ['porchHtml', porchHtml],
    ['pubExchangeHtml', pubExchangeHtml],
    ['privExHtml', privExHtml],
    ['switchboardHtml', switchboardHtml],
    ['foundryHtml', foundryHtml],
    ['roomHtml', roomHtml],
    ['trackerHtml', trackerHtml],
  ]) {
    assert.ok(content.includes('class="agent-links"'), `${label} must render single-line .agent-links footer`);
    assert.ok(content.includes('.agent-links { display: flex; flex-wrap: nowrap;'), `${label} .agent-links must disallow wrapping`);
    assert.ok(content.includes('white-space: nowrap; overflow-x: auto;'), `${label} .agent-links must stay on one line with horizontal scroll`);
    assert.ok(!content.includes('.agent-links { display: flex; flex-wrap: wrap;'), `${label} .agent-links must not wrap`);
  }
  assert.ok(!extractHeader(roomHtml, 'roomHtml').includes('Build your own'), 'Room header nav must not include Build your own');
  assert.ok(!extractHeader(trackerHtml, 'trackerHtml').includes('Build your own'), 'Tracker header nav must not include Build your own');
  assert.ok(roomHtml.includes('Signed in as mira@harbor.example') && roomHtml.includes(`${svc.ownerBase}/admin`) && roomHtml.includes('#members') && roomHtml.includes('#rooms'));
  assert.ok(trackerHtml.includes('Signed in as mira@harbor.example') && trackerHtml.includes(`${svc.ownerBase}/admin`) && trackerHtml.includes('#members') && trackerHtml.includes('#rooms'));
  for (const [label, content] of [['roomHtml', roomHtml], ['trackerHtml', trackerHtml]]) {
    for (const hook of ['data-view-open', 'data-view-bar', 'data-view-mode="public"', 'data-view-mode="admin"', 'data-admin-only']) {
      assert.ok(content.includes(hook), `${label} must include ${hook}`);
    }
    assert.ok(!content.includes('data-admin-toggle'), `${label} must not ship duplicate Admin on/off toggle`);
  }
  assert.ok(trackerHtml.includes('Active Barbarys') && trackerHtml.includes('Launch your Barbary here'), 'Exchange must use Barbary as the noun');
  assert.ok(trackerHtml.includes('Moderate in Admin'), 'owner Tracker cards must include Moderate in Admin');
  assert.ok(trackerHtml.includes('>Enter</a>') && !trackerHtml.includes('>Front door</a>'), 'Tracker cards must use Enter instead of Front door');
  assert.ok(nonOwnerRoomHtml.includes('Signed in as soren@ferry.example'));
  assert.ok(nonOwnerTrackerHtml.includes('Signed in as soren@ferry.example'));
  for (const [label, content] of [['nonOwnerRoomHtml', nonOwnerRoomHtml], ['nonOwnerTrackerHtml', nonOwnerTrackerHtml]]) {
    for (const hook of ['Connected', 'data-view-open', 'data-view-bar', 'data-admin-only', 'Admin panel · This page']) {
      assert.ok(content.includes(hook), `${label} must include ${hook}`);
    }
    for (const forbidden of ['Moderate in Admin', svc.ownerBase, '/admin', '#members', '#rooms']) {
      assert.ok(!content.includes(forbidden), `${label} must not leak ${forbidden}`);
    }
  }
  assert.ok(pendingVisit.text.includes('Pending') && pendingVisit.text.includes('soren@ferry.example'), 'pendingVisit must show Pending status and login');
  assert.ok(!pendingVisit.text.includes('data-view-bar') && !pendingVisit.text.includes('ts-pill'), 'pendingVisit must not include expandable view bar or bottom pills');
  for (const hook of ['Front Desk', 'data-view-open', 'data-view-default="admin"', 'data-public-only', 'data-admin-only']) {
    assert.ok(ownerHtml.includes(hook), `ownerHtml must include ${hook}`);
  }
  for (const [label, content] of [['overviewHtml', overviewHtml], ['porchHtml', porchHtml], ['pubExchangeHtml', pubExchangeHtml], ['privExHtml', privExHtml], ['switchboardHtml', switchboardHtml], ['switchboardRootHtml', switchboardRootHtml], ['foundryHtml', foundryHtml], ['overviewRootHtml', overviewRootHtml], ['foundryRootHtml', foundryRootHtml]]) {
    assert.ok(content.includes('Not Connected'), `${label} must render static top Not Connected pill`);
    assert.ok(content.includes('data-admin-only'), `${label} must include page-local Admin panel card`);
    for (const forbidden of [svc.ownerBase, '/admin', '#members', '#rooms', 'Moderate in Admin']) {
      assert.ok(!content.includes(forbidden), `${label} must never leak ${forbidden}`);
    }
  }

  // Simulated DOM checks: static Not Connected, scope-aware Connected pill + frosted bar routing,
  // throwing/write-throw localStorage fallbacks, and owner Admin panel switcher.
  function extractInlineScript(html) {
    const m = html.match(/<script>\n([\s\S]*?)\n<\/script>\s*<\/body>/);
    assert.ok(m, 'expected inline script block');
    return m[1];
  }
  function makeMockEl(tagName, attrs = {}) {
    const attrMap = new Map(Object.entries(attrs));
    const listeners = new Map();
    let parentSlot = null;
    const el = {
      tagName: tagName.toUpperCase(),
      className: '',
      hidden: Boolean(attrs.hidden),
      textContent: '',
      href: '',
      type: '',
      value: '',
      children: [],
      setAttribute(k, v) { attrMap.set(k, String(v)); },
      getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
      append(...nodes) { this.children.push(...nodes); },
      appendChild(node) { this.children.push(node); return node; },
      replaceChildren(...nodes) { this.children = [...nodes]; },
      replaceWith(next) { if (parentSlot) parentSlot.set(next); },
      _bindSlot(setter) { parentSlot = { set: setter }; },
      remove() {},
      addEventListener(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      dispatch(ev, evtObj = {}) {
        for (const fn of listeners.get(ev) || []) fn({ target: this, currentTarget: this, preventDefault() {}, ...evtObj });
      },
      click() { this.dispatch('click'); },
    };
    return el;
  }
  function makeMockStorage(mode) {
    if (mode === 'throw') {
      return {
        getItem() { throw new Error('blocked'); },
        setItem() { throw new Error('blocked'); },
        removeItem() { throw new Error('blocked'); },
      };
    }
    const map = new Map();
    if (mode === 'write-throw') {
      return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem() { throw new Error('quota'); },
        removeItem() { throw new Error('quota'); },
      };
    }
    return {
      getItem(k) { return map.has(k) ? map.get(k) : null; },
      setItem(k, v) { map.set(String(k), String(v)); },
      removeItem(k) { map.delete(String(k)); },
    };
  }
  async function flushMicrotasks() {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  }
  async function runPublicProbeCase(html, storageMode = 'memory') {
    const dock = makeMockEl('div');
    let probePill = makeMockEl('span');
    const bindPill = (next) => {
      probePill = next;
      next._bindSlot(bindPill);
    };
    bindPill(probePill);
    const viewBar = makeMockEl('div', { hidden: true });
    const publicBtn = makeMockEl('button', { 'data-view-mode': 'public', 'aria-pressed': 'true' });
    const adminBtn = makeMockEl('button', { 'data-view-mode': 'admin', 'aria-pressed': 'false' });
    const viewNote = makeMockEl('span');
    const viewHide = makeMockEl('button');
    const adminOnlyEl = makeMockEl('section', { hidden: true });
    const winListeners = new Map();
    let reply = 'ok both';
    let replyStatus = 200;
    let shouldThrow = false;
    const doc = {
      hidden: false,
      querySelectorAll(sel) {
        if (sel === '[data-nav-dock]') return [dock];
        if (sel === '[data-probe-pill]') return [probePill];
        if (sel === '[data-view-bar]') return [viewBar];
        if (sel === '[data-view-mode]') return [publicBtn, adminBtn];
        if (sel === '[data-view-note]') return [viewNote];
        if (sel === '[data-view-hide]') return [viewHide];
        if (sel === '[data-admin-only]') return [adminOnlyEl];
        return [];
      },
      createElement(tag) { return makeMockEl(tag); },
      createElementNS(_ns, tag) { return makeMockEl(tag); },
      addEventListener() {},
    };
    const win = {
      addEventListener(ev, fn) {
        if (!winListeners.has(ev)) winListeners.set(ev, []);
        winListeners.get(ev).push(fn);
      },
    };
    vm.runInNewContext(extractInlineScript(html), {
      document: doc,
      window: win,
      navigator: { onLine: true, permissions: { query: async () => ({ state: 'granted' }) } },
      localStorage: makeMockStorage(storageMode),
      AbortController,
      setTimeout,
      clearTimeout,
      fetch: async () => {
        if (shouldThrow) throw new Error('offline');
        return {
          status: replyStatus,
          headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'text/plain; charset=utf-8' : null) },
          text: async () => reply,
        };
      },
    });
    await flushMicrotasks();
    const trigger = async (nextReply, { status = 200, throwErr = false } = {}) => {
      reply = nextReply;
      replyStatus = status;
      shouldThrow = throwErr;
      for (const fn of winListeners.get('focus') || []) fn({});
      await flushMicrotasks();
      const topCap = probePill?.children?.[1]?.textContent || '';
      return { topPill: probePill, topCap, viewBar, publicBtn, adminBtn, viewNote, viewHide, adminOnlyEl };
    };
    return { dock, viewBar, publicBtn, adminBtn, viewNote, viewHide, adminOnlyEl, getTopPill: () => probePill, trigger };
  }

  const roomPorchProbe = await runPublicProbeCase(porchHtml);
  for (const resp of ['ok both', 'ok room', 'ok tracker', 'pending']) {
    const { topPill, topCap } = await roomPorchProbe.trigger(resp);
    assert.equal(topPill.tagName, resp === 'pending' ? 'SPAN' : 'BUTTON', `porch ${resp} top pill tag`);
    assert.equal(topCap, resp === 'pending' ? 'Pending' : 'Connected', `porch ${resp} top label`);
  }
  // Pending must stay non-expandable and keep Admin panel hidden.
  assert.equal(roomPorchProbe.viewBar.hidden, true);
  assert.equal(roomPorchProbe.adminOnlyEl.hidden, true);

  // Probe failure / 403 downgrades cleanly to Not Connected and hides Admin panel.
  await roomPorchProbe.trigger('ok both');
  roomPorchProbe.getTopPill().click();
  roomPorchProbe.adminBtn.click();
  assert.equal(roomPorchProbe.adminOnlyEl.hidden, false, 'Admin mode reveals page-local panel when connected');
  const down = await roomPorchProbe.trigger('denied', { status: 403 });
  assert.equal(down.topPill.tagName, 'SPAN');
  assert.equal(down.topCap, 'Not Connected');
  assert.equal(down.viewBar.hidden, true);
  assert.equal(down.adminOnlyEl.hidden, true, '403 downgrade must hide Admin panel');

  const netErr = await roomPorchProbe.trigger('', { throwErr: true });
  assert.equal(netErr.topCap, 'Not Connected');
  assert.equal(netErr.adminOnlyEl.hidden, true);

  const foundryProbe = await runPublicProbeCase(foundryHtml);
  for (const resp of ['ok both', 'ok tracker', 'ok room', 'pending']) {
    const { topCap } = await foundryProbe.trigger(resp);
    assert.equal(topCap, resp === 'pending' ? 'Pending' : 'Connected', `foundry ${resp} top label`);
  }
  await foundryProbe.trigger('ok both');
  // Expanding Connected pill opens unified [ Public | Admin ] bar; Hide preserves mode.
  foundryProbe.getTopPill().click();
  assert.equal(foundryProbe.viewBar.hidden, false, 'clicking Connected pill expands bar');
  assert.equal(foundryProbe.getTopPill().hidden, true, 'expanded bar hides collapsed pill');
  assert.equal(foundryProbe.publicBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(foundryProbe.viewNote.textContent, 'Viewing as public');
  assert.equal(foundryProbe.adminOnlyEl.hidden, true);
  foundryProbe.adminBtn.click();
  assert.equal(foundryProbe.adminBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(foundryProbe.publicBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(foundryProbe.viewNote.textContent, 'Viewing as admin');
  assert.equal(foundryProbe.adminOnlyEl.hidden, false);
  foundryProbe.viewHide.click();
  assert.equal(foundryProbe.viewBar.hidden, true, 'Hide collapses bar');
  assert.equal(foundryProbe.getTopPill().hidden, false, 'Hide shows collapsed pill');
  assert.equal(foundryProbe.adminOnlyEl.hidden, false, 'Hide preserves Admin mode');
  foundryProbe.getTopPill().click();
  foundryProbe.publicBtn.click();
  assert.equal(foundryProbe.viewNote.textContent, 'Viewing as public');
  assert.equal(foundryProbe.adminOnlyEl.hidden, true);

  for (const [label, html] of [['pubExchange', pubExchangeHtml], ['switchboard', switchboardHtml], ['overview', overviewHtml]]) {
    const probe = await runPublicProbeCase(html);
    for (const resp of ['ok both', 'ok tracker', 'ok room', 'pending']) {
      const { topCap } = await probe.trigger(resp);
      assert.equal(topCap, resp === 'pending' ? 'Pending' : 'Connected', `${label} ${resp} top label`);
    }
  }

  // Public probe Public/Admin mode survives focus refresh even when localStorage throws or fails writes only.
  for (const storageMode of ['throw', 'write-throw']) {
    const probe = await runPublicProbeCase(porchHtml, storageMode);
    probe.getTopPill().click();
    probe.adminBtn.click();
    assert.equal(probe.adminOnlyEl.hidden, false, `${storageMode}: Admin mode reveals panel`);
    await probe.trigger('ok both');
    assert.equal(probe.adminOnlyEl.hidden, false, `${storageMode}: Admin mode stays active across focus refresh`);
    assert.equal(probe.viewBar.hidden, false, `${storageMode}: expanded bar stays open across focus refresh`);
    await probe.trigger('denied', { status: 403 });
    assert.equal(probe.adminOnlyEl.hidden, true, `${storageMode}: 403 hides Admin panel`);
    assert.equal(probe.viewBar.hidden, true, `${storageMode}: 403 collapses bar`);
  }

  // Private Room unified view bar + Public/Admin toggle work with both working and throwing localStorage.
  for (const storageMode of ['memory', 'throw']) {
    const viewOpen = makeMockEl('button', { 'aria-expanded': 'false' });
    const viewBar = makeMockEl('div', { hidden: true, 'data-view-default': 'public' });
    const viewHide = makeMockEl('button');
    const publicBtn = makeMockEl('button', { 'data-view-mode': 'public', 'aria-pressed': 'true' });
    const adminBtn = makeMockEl('button', { 'data-view-mode': 'admin', 'aria-pressed': 'false' });
    const viewNote = makeMockEl('span');
    const adminOnlyEls = [makeMockEl('section', { hidden: true })];
    const selectors = {
      '[data-nav-dock]': [],
      '[data-view-open]': [viewOpen],
      '[data-view-bar]': [viewBar],
      '[data-view-hide]': [viewHide],
      '[data-view-mode]': [publicBtn, adminBtn],
      '[data-view-note]': [viewNote],
      '[data-admin-only]': adminOnlyEls,
      '[data-public-only]': [],
    };
    class DummyEventSource { addEventListener() {} }
    vm.runInNewContext(extractInlineScript(roomHtml), {
      document: {
        getElementById: () => makeMockEl('div'),
        querySelectorAll: (sel) => selectors[sel] || [],
        createElement: (tag) => makeMockEl(tag),
        createTextNode: (text) => ({ text }),
      },
      window: { addEventListener() {} },
      localStorage: makeMockStorage(storageMode),
      EventSource: DummyEventSource,
      fetch: async () => ({ ok: true }),
    });
    assert.equal(viewOpen.hidden, false, `${storageMode}: starts collapsed`);
    assert.equal(viewBar.hidden, true, `${storageMode}: bar starts hidden`);
    assert.ok(adminOnlyEls.every((e) => e.hidden), `${storageMode}: admin tools start hidden`);
    viewOpen.click();
    assert.equal(viewBar.hidden, false, `${storageMode}: bar expands`);
    assert.equal(viewOpen.hidden, true, `${storageMode}: trigger hides when expanded`);
    assert.equal(publicBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(viewNote.textContent, 'Viewing as public');
    assert.ok(adminOnlyEls.every((e) => e.hidden), `${storageMode}: public mode keeps tools hidden`);
    adminBtn.click();
    assert.equal(adminBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(publicBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(viewNote.textContent, 'Viewing as admin');
    assert.ok(adminOnlyEls.every((e) => !e.hidden), `${storageMode}: admin mode reveals tools`);
    publicBtn.click();
    assert.equal(viewNote.textContent, 'Viewing as public');
    assert.ok(adminOnlyEls.every((e) => e.hidden), `${storageMode}: switching back to public hides tools`);
    adminBtn.click();
    assert.ok(adminOnlyEls.every((e) => !e.hidden));
    viewHide.click();
    assert.equal(viewBar.hidden, true, `${storageMode}: Hide collapses bar`);
    assert.equal(viewOpen.hidden, false, `${storageMode}: trigger reappears`);
    assert.ok(adminOnlyEls.every((e) => !e.hidden), `${storageMode}: collapsing preserves Admin mode`);
    viewOpen.click();
    assert.equal(viewBar.hidden, false);
    assert.ok(adminOnlyEls.every((e) => !e.hidden), `${storageMode}: reopening remembers Admin mode`);
  }

  // Owner /admin console starts in Admin mode page-locally (ignoring stored 'public' view mode) and toggles cleanly.
  for (const storageMode of ['memory', 'throw']) {
    const storage = makeMockStorage(storageMode);
    if (storageMode === 'memory') storage.setItem('barbary:view-mode', 'public');
    const viewOpen = makeMockEl('button', { 'aria-expanded': 'false' });
    const viewBar = makeMockEl('div', { hidden: true, 'data-view-default': 'admin' });
    const viewHide = makeMockEl('button');
    const publicBtn = makeMockEl('button', { 'data-view-mode': 'public', 'aria-pressed': 'false' });
    const adminBtn = makeMockEl('button', { 'data-view-mode': 'admin', 'aria-pressed': 'true' });
    const viewNote = makeMockEl('span');
    const adminOnlyEls = [makeMockEl('div')];
    const publicOnlyEls = [makeMockEl('section', { hidden: true })];
    const selectors = {
      '[data-nav-dock]': [],
      '[data-view-open]': [viewOpen],
      '[data-view-bar]': [viewBar],
      '[data-view-hide]': [viewHide],
      '[data-view-mode]': [publicBtn, adminBtn],
      '[data-view-note]': [viewNote],
      '[data-admin-only]': adminOnlyEls,
      '[data-public-only]': publicOnlyEls,
    };
    vm.runInNewContext(extractInlineScript(ownerHtml), {
      document: {
        getElementById: () => makeMockEl('div'),
        querySelectorAll: (sel) => selectors[sel] || [],
        addEventListener() {},
      },
      window: { addEventListener() {} },
      localStorage: storage,
      location: { reload() {} },
      fetch: async () => ({ ok: true, json: async () => ({}) }),
    });
    assert.equal(adminBtn.getAttribute('aria-pressed'), 'true', `${storageMode}: /admin starts in Admin mode`);
    assert.equal(viewNote.textContent, 'Viewing as admin');
    assert.ok(adminOnlyEls.every((e) => !e.hidden), `${storageMode}: /admin controls start visible`);
    assert.ok(publicOnlyEls.every((e) => e.hidden), `${storageMode}: /admin public preview starts hidden`);
    viewOpen.click();
    assert.equal(viewBar.hidden, false);
    publicBtn.click();
    assert.equal(viewNote.textContent, 'Viewing as public');
    assert.ok(adminOnlyEls.every((e) => e.hidden), `${storageMode}: /admin Public mode hides controls`);
    assert.ok(publicOnlyEls.every((e) => !e.hidden), `${storageMode}: /admin Public mode shows notice`);
    if (storageMode === 'memory') {
      assert.equal(storage.getItem('barbary:view-mode'), 'public', 'page-local /admin toggle must not overwrite stored mode');
    }
    adminBtn.click();
    assert.ok(adminOnlyEls.every((e) => !e.hidden), `${storageMode}: /admin Admin mode restores controls`);
    assert.ok(publicOnlyEls.every((e) => e.hidden));
  }
  for (const [name, content] of [
    ['overview.html', overviewHtml],
    ['overview-standalone.html', overviewRootHtml],
    ['porch.html', porchHtml],
    ['exchange-public.html', pubExchangeHtml],
    ['exchange-gated.html', privExHtml],
    ['switchboard.html', switchboardHtml],
    ['switchboard-standalone.html', switchboardRootHtml],
    ['foundry.html', foundryHtml],
    ['foundry-root.html', foundryRootHtml],
    ['pending.html', pendingVisit.text],
    ['room.html', roomHtml],
    ['tracker.html', trackerHtml],
    ['owner.html', ownerHtml],
  ]) {
    fs.writeFileSync(path.join(htmlDir, name), content, 'utf8');
    checkAiDisclosures({ root: htmlDir, html: name });
    assert.ok(!content.includes('class="ai-prompt"'), `${name} must not ship static .ai-prompt`);
    assert.ok(!content.includes('const prompts ='), `${name} must not embed prompt text inline`);
    assert.ok(!content.includes('btn-primary'), `${name} must use uniform .btn styling`);
  }
  assert.ok(porchHtml.includes('/assets/ai-disclosure.js') && porchHtml.includes('/assets/prompts.js?view=porch'));
  assert.ok(foundryHtml.includes('/assets/ai-disclosure.js') && foundryHtml.includes('/assets/prompts.js?view=foundry'));
  assert.equal((await fetch(`${svc.publicUrl}/assets/ai-disclosure.js`)).status, 200);
  assert.equal((await fetch(`${svc.publicUrl}/assets/prompts.js?view=porch`)).status, 200);
  assert.ok(ownerHtml.includes('Admin') && ownerHtml.includes('data-revoke=') && ownerHtml.includes('data-confirm=') && ownerHtml.includes('data-mod='));

  // 12. Beacon maturity graduation, strict launch parser, and custom threshold consistency across surfaces.
  const launchMs = Date.parse('2026-12-28T00:00:00.000Z');
  assert.equal(resolveBeaconTier({ launchedAt: '2026-12-28', now: launchMs }).id, 'lantern');
  assert.ok(resolveBeaconTier({ launchedAt: '2026-12-28', now: launchMs }).description.includes('newly lit'));
  assert.equal(resolveBeaconTier({ launchedAt: '2026-12-28', now: launchMs + 35 * 86_400_000 }).id, 'lantern');
  assert.ok(resolveBeaconTier({ launchedAt: '2026-12-28', now: launchMs + 35 * 86_400_000 }).description.includes('under 90 days'));
  assert.equal(resolveBeaconTier({ launchedAt: '2026-12-28', now: launchMs + 90 * 86_400_000 }).id, 'lightship');
  assert.equal(resolveBeaconTier({ launchedAt: '2026-12-28', now: launchMs + 365 * 86_400_000 }).id, 'lighthouse');

  // Strict UTC/explicit-offset parsing and extreme numeric bounds.
  const tzLess = resolveBeaconTier({ launchedAt: '2026-12-28T23:30:00', now: launchMs });
  assert.equal(tzLess.launchedAt, null);
  assert.equal(tzLess.ageDays, 0);
  assert.equal(tzLess.id, 'lantern');
  const badCal = resolveBeaconTier({ launchedAt: '2026-02-30', now: launchMs });
  assert.equal(badCal.launchedAt, null);
  assert.equal(badCal.ageDays, 0);
  const hugeNum = resolveBeaconTier({ launchedAt: 1e20, now: launchMs });
  assert.equal(hugeNum.launchedAt, null);
  assert.equal(hugeNum.ageDays, 0);
  const explicitUtc = resolveBeaconTier({ launchedAt: '2026-12-28T23:30:00Z', now: launchMs + 86_400_000 });
  assert.equal(explicitUtc.launchedAt, '2026-12-28');

  // Custom beaconThresholds stay consistent across api.json, build.md, Foundry HTML, and per-room resolution.
  const customThresholds = { newlyLitDays: 2, lightshipDays: 5, lighthouseDays: 10 };
  const customSurfaces = buildPublicSurfaces({
    role: 'tracker',
    siteName: 'Fast Exchange',
    ownerName: 'Mira Vale',
    publicBase: 'https://fast.example.invalid',
    privateBase: 'https://barbary.example.invalid',
    beaconThresholds: customThresholds,
  });
  const customApi = JSON.parse(customSurfaces['api.json']);
  assert.equal(customApi.beaconTiers.lantern, '0 to 4 days (newly lit under 2 days)');
  assert.equal(customApi.beaconTiers.lightship, '5 days to 10 days');
  assert.equal(customApi.beaconTiers.lighthouse, '10+ days');
  assert.ok(customSurfaces['build.md'].includes('0 to 4 days (newly lit under 2 days)') && customSurfaces['build.md'].includes('5 days to 10 days') && customSurfaces['build.md'].includes('10+ days'));
  assert.ok(!customSurfaces['build.md'].includes('under 30 days') && !customSurfaces['build.md'].includes('90 days to 1 year'));
  const customFoundryHtml = renderFoundryPage({
    siteName: 'Fast Exchange',
    trackerName: 'Fast Exchange',
    ownerName: 'Mira Vale',
    beaconThresholds: customThresholds,
  });
  assert.ok(customFoundryHtml.includes('0 to 4 days (newly lit under 2 days)') && customFoundryHtml.includes('5 days to 10 days') && customFoundryHtml.includes('10+ days'));
  assert.ok(!customFoundryHtml.includes('under 30 days') && !customFoundryHtml.includes('90 days to 1 year'));
  assert.equal(resolveBeaconTier({ launchedAt: '2026-12-28', now: launchMs + 6 * 86_400_000, thresholds: customThresholds }).id, 'lightship');

  // Register a dedicated room at launchMs so per-room Lantern -> Lightship -> Lighthouse graduation is deterministic.
  clock = launchMs;
  const ageCh = svc.store.createChallenge({ memberLogin: 'mira@harbor.example', canonicalOrigin: 'https://age-room.example.invalid' });
  const ageSaved = svc.store.completeRoomRegistration({
    ownerLogin: 'mira@harbor.example',
    canonicalOrigin: 'https://age-room.example.invalid',
    nonce: ageCh.nonce,
    manifest: {
      name: 'Age Test Room',
      tagline: 'Room graduating by age.',
      ownerName: 'Mira Vale',
      publicUrl: 'https://age-room.example.invalid',
      askUrl: 'https://age-room.example.invalid/ask',
      askMcpUrl: 'https://age-room.example.invalid/ask/mcp',
      llmsTxtUrl: 'https://age-room.example.invalid/llms.txt',
      privateUrl: null,
      rooms: ['chat'],
      contactNote: 'Age test.',
    },
  });
  const ageRoomId = ageSaved.room.id;
  const customRoomJson = renderTrackerApiJson({
    trackerName: 'Fast Exchange',
    rooms: [ageSaved.room],
    now: launchMs + 6 * 86_400_000,
    beaconThresholds: customThresholds,
  });
  assert.equal(customRoomJson.rooms[0].beacon.id, 'lightship', 'custom thresholds must graduate per-room api.json');
  assert.equal(customRoomJson.beaconTiers.lightship, '5 days to 10 days');

  for (const [days, expectedId, expectedLabel] of [
    [0, 'lantern', 'Lantern'],
    [35, 'lantern', 'Lantern'],
    [90, 'lightship', 'Lightship'],
    [365, 'lighthouse', 'Lighthouse'],
  ]) {
    clock = launchMs + days * 86_400_000 + 12 * 3_600_000;
    const htmlSnap = (await unixRequest(guestSocketPath, '/tracker', { headers: OWNER_HDR })).text;
    assert.ok(htmlSnap.includes(`<strong>Age Test Room</strong> <span class="tag">${expectedLabel}</span>`), `day ${days} /tracker HTML room badge`);
    assert.ok(htmlSnap.includes(`(day ${days})`), `day ${days} /tracker HTML day count`);
    const apiSnap = JSON.parse((await unixRequest(guestSocketPath, '/tracker/api.json', { headers: OWNER_HDR })).text);
    const apiAgeRoom = apiSnap.rooms.find((r) => r.id === ageRoomId);
    assert.equal(apiSnap.beacon, undefined, 'top-level tracker beacon should not be present');
    assert.ok(apiSnap.beaconTiers?.lantern && apiSnap.beaconTiers?.lightship && apiSnap.beaconTiers?.lighthouse);
    assert.equal(apiAgeRoom.beacon.id, expectedId, `day ${days} api.json room beacon id`);
    assert.equal(apiAgeRoom.beacon.label, expectedLabel, `day ${days} api.json room beacon label`);
    assert.equal(apiAgeRoom.beacon.ageDays, days, `day ${days} api.json room ageDays`);
    const mdSnap = (await unixRequest(guestSocketPath, '/tracker/index.md', { headers: OWNER_HDR })).text;
    assert.ok(mdSnap.includes(`- Age class: **${expectedLabel}**`), `day ${days} index.md room age label`);
    const getMcp = JSON.parse((await unixRequest(guestSocketPath, '/tracker/mcp', {
      method: 'POST',
      headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 100 + days, method: 'tools/call', params: { name: 'get_room', arguments: { id: ageRoomId } } }),
    })).text);
    const getPayload = JSON.parse(getMcp.result.content[0].text);
    assert.equal(getPayload.room.beacon.id, expectedId, `day ${days} MCP get_room beacon id`);
    assert.equal(getPayload.room.beacon.label, expectedLabel, `day ${days} MCP get_room beacon label`);
    const aboutMcp = JSON.parse((await unixRequest(guestSocketPath, '/tracker/mcp', {
      method: 'POST',
      headers: { ...OWNER_HDR, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 20 + days, method: 'tools/call', params: { name: 'about_tracker', arguments: {} } }),
    })).text);
    const aboutPayload = JSON.parse(aboutMcp.result.content[0].text);
    assert.equal(aboutPayload.beacon, undefined, 'about_tracker should expose beaconTiers, not tracker beacon');
    assert.ok(aboutPayload.beaconTiers?.lantern && aboutPayload.beaconTiers?.lightship && aboutPayload.beaconTiers?.lighthouse);
    assert.ok(aboutPayload.foundryUrl.endsWith('/foundry'));
    assert.ok(aboutPayload.buildGuideUrl.endsWith('/build.md'));
  }

  // Two-domain architecture: role: 'hub' (overview + /exchange + /switch + /foundry + heartbeat)
  // paired with role: 'room' (hubUrl pointing back to the hub), plus public-first privateBase: null / ownerBase: null.
  hubSvc = await startBarbaryService({
    role: 'hub',
    siteName: 'Barbary',
    trackerName: 'Exchange',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    roomName: 'Harbor House',
    roomPublicUrl: 'https://harbor-room.example',
    roomPitch: 'Visit the first Barbary on the network.',
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  hubSvc.store.confirmMember({ login: 'mira@harbor.example', displayName: 'Mira Vale', canRoom: true, canTracker: true });
  const hubCh = hubSvc.store.createChallenge({ memberLogin: 'mira@harbor.example', canonicalOrigin: 'https://harbor-room.example' });
  const hubSaved = hubSvc.store.completeRoomRegistration({
    ownerLogin: 'mira@harbor.example',
    canonicalOrigin: 'https://harbor-room.example',
    nonce: hubCh.nonce,
    manifest: {
      name: 'Harbor House',
      tagline: 'First Barbary on the hub.',
      ownerName: 'Mira Vale',
      publicUrl: 'https://harbor-room.example',
      askUrl: 'https://harbor-room.example/ask',
      askMcpUrl: 'https://harbor-room.example/ask/mcp',
      llmsTxtUrl: 'https://harbor-room.example/llms.txt',
      rooms: ['chat'],
    },
  });
  const hubRootHtml = await (await fetch(`${hubSvc.publicUrl}/`)).text();
  assert.ok(hubRootHtml.includes('<h1>Barbary</h1>') && hubRootHtml.includes('href="/exchange"') && hubRootHtml.includes('href="/switch"') && hubRootHtml.includes('href="/foundry"'));
  assert.ok(hubRootHtml.includes('href="https://harbor-room.example"') && hubRootHtml.includes('Visit the first Barbary on the network.'));
  assert.equal((await fetch(`${hubSvc.publicUrl}/exchange`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/exchange/index.md`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/exchange/api.json`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/switch`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/switch/SKILL.md`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/switchboard`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/switchboard/SKILL.md`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/foundry`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/build.md`)).status, 200);
  assert.equal((await fetch(`${hubSvc.publicUrl}/room.json`)).status, 404, 'hub role must not serve /room.json');
  const hubHb = await fetch(`${hubSvc.publicUrl}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hubSaved.heartbeatCredential}` },
    body: JSON.stringify({ roomId: hubSaved.room.id }),
  });
  assert.equal(hubHb.status, 200, 'hub role must accept heartbeat pings');
  assert.equal((await fetch(`${hubSvc.guestUrl}/tracker`, { headers: OWNER_HDR })).status, 200, 'hub guest /tracker must remain accessible');
  const hubProbe = await probeSiteForBarbary(hubSvc.publicUrl, { allowLocal: true });
  assert.equal(hubProbe.installed, true);
  assert.equal(hubProbe.role, 'hub');
  assert.equal(hubProbe.exchangeVisibility, 'public');
  assert.equal(hubProbe.exchangeApiUrl, `${hubSvc.publicUrl}/exchange/api.json`);
  const hubProbeEx = await probeExchangeDirectory(hubSvc.publicUrl, { allowLocal: true });
  assert.equal(hubProbeEx.ok, true);
  assert.equal(hubProbeEx.visibility, 'public');
  assert.ok(hubProbeEx.rooms.some((r) => r.name === 'Harbor House'));

  hubRoomSvc = await startBarbaryService({
    role: 'room',
    siteName: 'Harbor House',
    roomName: 'Harbor House',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    hubUrl: hubSvc.publicUrl,
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  const hubRoomPorch = await (await fetch(`${hubRoomSvc.publicUrl}/`)).text();
  assert.ok(hubRoomPorch.includes(`href="${hubSvc.publicUrl}"`) && hubRoomPorch.includes(`href="${hubSvc.publicUrl}/exchange"`) && hubRoomPorch.includes(`href="${hubSvc.publicUrl}/switch"`));
  const hubRoomApi = JSON.parse(await (await fetch(`${hubRoomSvc.publicUrl}/api.json`)).text());
  assert.equal(hubRoomApi.hubUrl, hubSvc.publicUrl);
  assert.equal(hubRoomApi.overviewUrl, hubSvc.publicUrl);
  assert.equal(hubRoomApi.switchboardUrl, `${hubSvc.publicUrl}/switch`);
  assert.equal(hubRoomApi.foundryUrl, `${hubSvc.publicUrl}/foundry`);
  assert.equal(hubRoomApi.discovery.exchange, `${hubSvc.publicUrl}/exchange`);
  assert.equal(hubRoomApi.discovery.exchangeApiJson, undefined, 'hub-linked room must not claim local exchangeApiJson');
  assert.equal(hubRoomApi.exchangeVisibility, undefined, 'hub-linked room must omit local exchangeVisibility');
  for (const disabledPath of ['/exchange', '/exchange/index.md', '/exchange/api.json']) {
    assert.equal((await fetch(`${hubRoomSvc.publicUrl}${disabledPath}`)).status, 404, `hub-linked room must return 404 on ${disabledPath}`);
  }
  assert.equal((await fetch(`${hubRoomSvc.publicUrl}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dummy-token-value-12345' },
    body: JSON.stringify({ roomId: 'x' }),
  })).status, 404, 'hub-linked room must return 404 on POST /api/heartbeat');
  const hubRoomProbe = await probeSiteForBarbary(hubRoomSvc.publicUrl, { allowLocal: true });
  assert.equal(hubRoomProbe.installed, true);
  assert.equal(hubRoomProbe.hubUrl, hubSvc.publicUrl);
  assert.equal(hubRoomProbe.foundryUrl, `${hubSvc.publicUrl}/foundry`);
  assert.equal(hubRoomProbe.switchboardUrl, `${hubSvc.publicUrl}/switch`);
  assert.equal(hubRoomProbe.askUrl, `${hubRoomSvc.publicUrl}/ask`);
  assert.equal(hubRoomProbe.askMcpUrl, `${hubRoomSvc.publicUrl}/ask/mcp`);

  // P1 regression: linked Room disables all local Tracker routes and returns 'ok room' on /available.
  hubRoomSvc.store.confirmMember({ login: 'mira@harbor.example', displayName: 'Mira Vale', canRoom: true, canTracker: true });
  const linkedRoomAvail = await fetch(`${hubRoomSvc.guestUrl}/available`, { headers: OWNER_HDR });
  assert.equal(linkedRoomAvail.status, 200);
  assert.equal(await linkedRoomAvail.text(), 'ok room', 'hub-linked room must report ok room, not ok both');
  for (const [method, tPath, body] of [
    ['GET', '/tracker', null],
    ['GET', '/tracker/index.md', null],
    ['GET', '/tracker/api.json', null],
    ['POST', '/tracker/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })],
    ['POST', '/tracker/api/challenges', JSON.stringify({ publicOrigin: 'https://x.example' })],
    ['POST', '/tracker/api/rooms', JSON.stringify({ publicOrigin: 'https://x.example', challengeNonce: 'n' })],
    ['POST', '/tracker/api/rooms/fake/rotate-heartbeat', '{}'],
    ['GET', '/exchange', null],
    ['GET', '/assets/prompts.js?view=tracker', null],
  ]) {
    const r = await fetch(`${hubRoomSvc.guestUrl}${tPath}`, {
      method,
      headers: { ...OWNER_HDR, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body } : {}),
    });
    assert.equal(r.status, 404, `hub-linked room must disable local tracker route ${method} ${tPath}`);
  }
  const hubRoomGuestHtml = await (await fetch(`${hubRoomSvc.guestUrl}/`, { headers: OWNER_HDR })).text();
  assert.ok(hubRoomGuestHtml.includes(`href="${hubSvc.publicUrl}/exchange"`), 'hub-linked room guest page must point Exchange to hub /exchange');
  const hubRoomGuestMd = await (await fetch(`${hubRoomSvc.guestUrl}/index.md`, { headers: OWNER_HDR })).text();
  assert.ok(hubRoomGuestMd.includes(`${hubSvc.publicUrl}/exchange`), 'hub-linked room guest index.md must point Exchange to hub /exchange');

  // P2 regression: Switchboard copied prompt always carries an absolute skill URL.
  for (const [label, url, expectedSkillAbs] of [
    ['room', svc.publicUrl, `${svc.publicBase}/switch/SKILL.md`],
    ['hub', hubSvc.publicUrl, `${hubSvc.publicUrl}/switch/SKILL.md`],
    ['switchboard', switchboardSvc.publicUrl, `${switchboardSvc.publicUrl}/switch/SKILL.md`],
    ['linked-room', hubRoomSvc.publicUrl, `${hubSvc.publicUrl}/switch/SKILL.md`],
  ]) {
    const promptJs = await (await fetch(`${url}/assets/prompts.js?view=switchboard`)).text();
    assert.ok(promptJs.includes(`Read ${expectedSkillAbs} first.`), `${label} switchboard prompt must use absolute skill URL ${expectedSkillAbs}`);
    assert.ok(!promptJs.includes('Read /switch/SKILL.md first.'), `${label} switchboard prompt must not emit relative skill URL`);
  }

  // P2 regression: Hub /foundry preserves Ask to join Exchange and Hub /build.md points to /exchange.
  const hubFoundryHtml = await (await fetch(`${hubSvc.publicUrl}/foundry`)).text();
  assert.ok(hubFoundryHtml.includes(`href="${hubSvc.publicUrl}/ask">Ask to join Exchange</a>`), 'hub /foundry must preserve Ask to join Exchange CTA');
  assert.ok(!hubFoundryHtml.includes('Visit Exchange'), 'hub /foundry must not point Visit Exchange at hub overview');
  const hubBuildMd = await (await fetch(`${hubSvc.publicUrl}/build.md`)).text();
  assert.ok(hubBuildMd.includes(`${hubSvc.publicUrl}/exchange`), 'hub /build.md must link to /exchange, not overview');

  // P2 regression: linked Room with trackerUrl === hubUrl still links Exchange nav to hub /exchange.
  equalTrackerRoomSvc = await startBarbaryService({
    role: 'room',
    siteName: 'Equal Tracker Harbor',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    hubUrl: hubSvc.publicUrl,
    trackerUrl: hubSvc.publicUrl,
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  const eqPorchHtml = await (await fetch(`${equalTrackerRoomSvc.publicUrl}/`)).text();
  assert.ok(eqPorchHtml.includes(`href="${hubSvc.publicUrl}/exchange">Exchange</a>`), 'linked room with trackerUrl === hubUrl must link Exchange to /exchange');
  const eqFoundryHtml = await (await fetch(`${equalTrackerRoomSvc.publicUrl}/foundry`)).text();
  assert.ok(eqFoundryHtml.includes(`href="${hubSvc.publicUrl}/exchange">Exchange</a>`), 'linked room foundry with trackerUrl === hubUrl must link Exchange to /exchange');

  // Security obs A: probeSiteForBarbary strictly validates hubUrl as a canonical origin.
  for (const badHub of [
    'https://127.0.0.1',
    'https://169.254.169.254',
    'https://localhost',
    'https://localhost.',
    'https://sub.localhost',
    'https://sub.localhost.',
    'https://hub.example:443',
    'https://hub.example:8443',
    'https://hub.example/path',
    'https://hub.example/.',
    'https://hub.example/?',
    'https://hub.example/#',
    'https://hub.example/?x=1',
    'https://hub.example/#frag',
    'https://u:p@hub.example',
    'http://hub.example',
    'http://[::1]:18450',
  ]) {
    const probed = await probeSiteForBarbary('https://site.example', {
      fetcher: async (u) => (u.endsWith('/api')
        ? { status: 200, headers: {}, text: JSON.stringify({ schema: 'wip.barbary.public-api.v1', role: 'room', hubUrl: badHub }) }
        : { status: 404, headers: {}, text: '' }),
    });
    assert.equal(probed.hubUrl, null, `probe must reject invalid hubUrl: ${badHub}`);
  }
  const goodHubProbe = await probeSiteForBarbary('https://site.example', {
    fetcher: async (u) => (u.endsWith('/api')
      ? { status: 200, headers: {}, text: JSON.stringify({ schema: 'wip.barbary.public-api.v1', role: 'room', hubUrl: 'https://hub.example/' }) }
      : { status: 404, headers: {}, text: '' }),
  });
  assert.equal(goodHubProbe.hubUrl, 'https://hub.example');
  const localV6HubProbe = await probeSiteForBarbary('http://[::1]:18450', {
    allowLocal: true,
    fetcher: async (u) => (u.endsWith('/api')
      ? { status: 200, headers: {}, text: JSON.stringify({ schema: 'wip.barbary.public-api.v1', role: 'room', hubUrl: 'http://[::1]:18450' }) }
      : { status: 404, headers: {}, text: '' }),
  });
  assert.equal(localV6HubProbe.hubUrl, 'http://[::1]:18450');

  // Security obs B & R24 P2s: bracketed IPv6 origins work, both build.md headings escape trackerName, and askPath rejects multiline/query injection.
  const v6Surfaces = buildPublicSurfaces({
    role: 'room',
    siteName: 'IPv6 Room',
    ownerName: 'Mira Vale',
    publicBase: 'http://[::1]:18450',
    privateBase: '',
  });
  assert.equal(JSON.parse(v6Surfaces['room.json']).publicUrl, 'http://[::1]:18450');
  const v6Svc = await startBarbaryService({
    role: 'room',
    siteName: 'IPv6 Service',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    publicBase: 'http://[::1]:18450',
    privateBase: null,
    ownerBase: null,
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  try {
    assert.equal(v6Svc.publicBase, 'http://[::1]:18450');
  } finally {
    await v6Svc.close();
  }
  const escapedBuildMd = buildPublicSurfaces({
    role: 'room',
    siteName: 'X',
    ownerName: 'Y',
    publicBase: 'https://a.example',
    privateBase: '',
    trackerName: 'Ex\n## Injected',
  })['build.md'];
  assert.ok(!escapedBuildMd.includes('\n## Injected'), 'build.md must escape trackerName in both headings');
  for (const badAskPath of [
    '/ask\n## Injected',
    '/ask?x=1',
    '/ask/%2e%2e/other',
    '/ask/../other',
    '/ask/./other',
    '/ask//other',
    '/ask//',
    '/ask///',
    '//',
    '/ask/..',
    '\n/ask',
    '/ask\n',
    ' /ask',
    '/',
    '',
  ]) {
    assert.throws(() => buildPublicSurfaces({
      role: 'room',
      siteName: 'X',
      ownerName: 'Y',
      publicBase: 'https://a.example',
      privateBase: '',
      askPath: badAskPath,
    }), /askPath/, `buildPublicSurfaces must reject invalid askPath: ${JSON.stringify(badAskPath)}`);
  }
  await assert.rejects(() => startBarbaryService({
    role: 'room',
    siteName: 'Bad Ask',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    askPath: '/ask/%2e%2e/other',
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  }), /askPath/);
  const normAskSvc = await startBarbaryService({
    role: 'room',
    siteName: 'Normalized Ask Harbor',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    askPath: '/ask/',
    privateBase: null,
    ownerBase: null,
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  try {
    const normRootHtml = await (await fetch(`${normAskSvc.publicUrl}/`)).text();
    const normSwitchHtml = await (await fetch(`${normAskSvc.publicUrl}/switch`)).text();
    const normApi = await (await fetch(`${normAskSvc.publicUrl}/api`)).json();
    const normRoomJson = await (await fetch(`${normAskSvc.publicUrl}/room.json`)).json();
    const base = normAskSvc.publicBase;
    assert.equal(normApi.askUrl, `${base}/ask`);
    assert.equal(normApi.askConnectUrl, `${base}/ask/connect`);
    assert.equal(normApi.askMcpUrl, `${base}/ask/mcp`);
    assert.equal(normRoomJson.askUrl, `${base}/ask`);
    assert.equal(normRoomJson.askMcpUrl, `${base}/ask/mcp`);
    assert.ok(normRootHtml.includes(`href="${base}/ask"`) && normRootHtml.includes(`href="${base}/ask/connect"`));
    assert.ok(!normRootHtml.includes('/ask//connect') && !normSwitchHtml.includes('/ask//connect'));
    assert.ok(normSwitchHtml.includes(`href="${base}/ask"`) && normSwitchHtml.includes(`href="${base}/ask/connect"`));
  } finally {
    await normAskSvc.close();
  }
  assert.throws(() => buildPublicSurfaces({
    role: 'room',
    siteName: 'X',
    ownerName: 'Y',
    publicBase: 'https://a.example',
    privateBase: '',
    overviewUrl: 'https://a.example/[evil](x)',
  }), /overviewUrl/);
  assert.throws(() => buildPublicSurfaces({
    role: 'room',
    siteName: 'X',
    ownerName: 'Y',
    publicBase: 'https://a.example',
    privateBase: '',
    hubUrl: 'https://hub.example\n[evil](https://x)',
  }), /hubUrl/);
  assert.throws(() => buildPublicSurfaces({
    role: 'room',
    siteName: 'X',
    ownerName: 'Y',
    publicBase: 'https://a.example',
    privateBase: '',
    overviewUrl: 'https://a.example/x\n# inject',
  }), /overviewUrl/);

  // Public-first launches pass privateBase: null and ownerBase: null with zero placeholder/local URL leakage.
  pubFirstHubSvc = await startBarbaryService({
    role: 'hub',
    siteName: 'Barbary',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    privateBase: null,
    ownerBase: null,
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  assert.equal(pubFirstHubSvc.privateBase, '');
  assert.equal(pubFirstHubSvc.ownerBase, '');
  const pfHubHtml = await (await fetch(`${pubFirstHubSvc.publicUrl}/`)).text();
  const pfHubLlms = await (await fetch(`${pubFirstHubSvc.publicUrl}/llms.txt`)).text();
  const pfHubApi = await (await fetch(`${pubFirstHubSvc.publicUrl}/api`)).text();
  for (const leaked of ['example.invalid', pubFirstHubSvc.guestUrl, pubFirstHubSvc.ownerUrl]) {
    assert.ok(!pfHubHtml.includes(leaked) && !pfHubLlms.includes(leaked) && !pfHubApi.includes(leaked), `public-first hub must not leak ${leaked}`);
  }

  pubFirstRoomSvc = await startBarbaryService({
    role: 'room',
    siteName: 'Harbor House',
    ownerName: 'Mira Vale',
    ownerLogins: ['mira@harbor.example'],
    hubUrl: pubFirstHubSvc.publicUrl,
    privateBase: null,
    ownerBase: null,
    allowTcpGuestListener: true,
    allowTcpOwnerListener: true,
  });
  assert.equal(pubFirstRoomSvc.privateBase, '');
  assert.equal(pubFirstRoomSvc.ownerBase, '');
  const pfRoomHtml = await (await fetch(`${pubFirstRoomSvc.publicUrl}/`)).text();
  const pfRoomLlms = await (await fetch(`${pubFirstRoomSvc.publicUrl}/llms.txt`)).text();
  const pfRoomApi = await (await fetch(`${pubFirstRoomSvc.publicUrl}/api`)).text();
  for (const leaked of ['example.invalid', pubFirstRoomSvc.guestUrl, pubFirstRoomSvc.ownerUrl]) {
    assert.ok(!pfRoomHtml.includes(leaked) && !pfRoomLlms.includes(leaked) && !pfRoomApi.includes(leaked), `public-first room must not leak ${leaked}`);
  }

  console.log('PASS barbary');
} finally {
  if (fakeRoomServer) {
    fakeRoomServer.closeAllConnections?.();
    await new Promise((r) => fakeRoomServer.close(r));
  }
  if (equalTrackerRoomSvc) await equalTrackerRoomSvc.close();
  if (pubFirstRoomSvc) await pubFirstRoomSvc.close();
  if (pubFirstHubSvc) await pubFirstHubSvc.close();
  if (hubRoomSvc) await hubRoomSvc.close();
  if (hubSvc) await hubSvc.close();
  if (privateTrackerSvc) await privateTrackerSvc.close();
  if (publicTrackerSvc) await publicTrackerSvc.close();
  if (privateExchangeSvc) await privateExchangeSvc.close();
  if (switchboardSvc) await switchboardSvc.close();
  if (overviewSvc) await overviewSvc.close();
  if (foundrySvc) await foundrySvc.close();
  if (svc) await svc.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
