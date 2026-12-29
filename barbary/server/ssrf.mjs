// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Barbary Kit.
// OWASP-aligned bounded HTTPS fetcher (no redirects, full IPv4/IPv6 check, pinned-IP TLS connect,
// single absolute deadline across DNS + TLS + response body) and wip.barbary.room.v1 verifier.

import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import https from 'node:https';
import net from 'node:net';
import { validateCanonicalOrigin } from '../door/auth.mjs';

export const ROOM_SCHEMA_ID = 'wip.barbary.room.v1';
export const DEFAULT_MAX_BYTES = 32 * 1024;
export const DEFAULT_TIMEOUT_MS = 5000;

const TAG_RE = /^[a-z0-9][a-z0-9-]{0,23}$/;

function ipv4ToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    num = ((num << 8) >>> 0) + n;
  }
  return num >>> 0;
}

function inCidr4(ipInt, baseStr, prefix) {
  const base = ipv4ToInt(baseStr);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (base & mask);
}

const BLOCKED_V4 = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // RFC 6598 CGNAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // Link-local and cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4], // Multicast
  ['240.0.0.0', 4], // Reserved and broadcast
];

function expandIpv6(ip) {
  const lower = ip.toLowerCase();
  if (lower.includes('%')) return null;
  let working = lower;
  const lastColon = working.lastIndexOf(':');
  if (lastColon >= 0 && working.includes('.')) {
    const v4Part = working.slice(lastColon + 1);
    const v4Int = ipv4ToInt(v4Part);
    if (v4Int === null) return null;
    const hi = ((v4Int >>> 16) & 0xffff).toString(16);
    const lo = (v4Int & 0xffff).toString(16);
    working = `${working.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = working.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && left.length !== 8) return null;
  const fillCount = 8 - left.length - right.length;
  if (fillCount < 0) return null;
  const groups = halves.length === 2 ? [...left, ...Array(fillCount).fill('0'), ...right] : left;
  if (groups.length !== 8) return null;
  const out = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    out.push(parseInt(g, 16));
  }
  return out;
}

export function isPublicIp(rawIp) {
  if (typeof rawIp !== 'string') return false;
  const ip = rawIp.trim();
  const family = net.isIP(ip);
  if (family === 4) {
    const n = ipv4ToInt(ip);
    if (n === null) return false;
    return !BLOCKED_V4.some(([base, prefix]) => inCidr4(n, base, prefix));
  }
  if (family === 6) {
    const g = expandIpv6(ip);
    if (!g) return false;
    // Unspecified (::) and loopback (::1)
    if (g.slice(0, 7).every((x) => x === 0) && (g[7] === 0 || g[7] === 1)) return false;
    // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d)
    const isMapped = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff;
    const isCompat = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0;
    if (isMapped || isCompat) {
      const inner = `${(g[6] >>> 8) & 0xff}.${g[6] & 0xff}.${(g[7] >>> 8) & 0xff}.${g[7] & 0xff}`;
      return isPublicIp(inner);
    }
    // IPv4-translated ::ffff:0:0:0/96 (RFC 2765)
    if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0xffff && g[5] === 0) return false;
    // Well-known IPv4/IPv6 translation 64:ff9b::/96 (RFC 6052)
    if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) return false;
    // Local-use IPv4/IPv6 translation 64:ff9b:1::/48 (RFC 8215)
    if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0x0001) return false;
    // Discard prefix 100::/64 (RFC 6666)
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return false;
    // IETF Protocol Assignments 2001::/23 (Teredo, Benchmarking, ORCHID, ORCHIDv2, etc.)
    if (g[0] === 0x2001 && (g[1] & 0xfe00) === 0) return false;
    // Documentation 2001:db8::/32 (RFC 3849)
    if (g[0] === 0x2001 && g[1] === 0x0db8) return false;
    // 6to4 2002::/16 (RFC 3056)
    if (g[0] === 0x2002) return false;
    // Documentation 3fff::/20 (RFC 9637)
    if (g[0] === 0x3fff && (g[1] & 0xf000) === 0) return false;
    // SRv6 SIDs 5f00::/16 (RFC 9602)
    if (g[0] === 0x5f00) return false;
    // ULA fc00::/7 (RFC 4193)
    if ((g[0] & 0xfe00) === 0xfc00) return false;
    // Link-local fe80::/10 (RFC 4291)
    if ((g[0] & 0xffc0) === 0xfe80) return false;
    // Multicast ff00::/8
    if ((g[0] & 0xff00) === 0xff00) return false;
    return true;
  }
  return false;
}

function cleanPlain(value, maxLen, fieldName) {
  if (typeof value !== 'string') throw new Error(`Invalid manifest field ${fieldName}: expected string`);
  const s = value.replace(/[\r\n\0]/g, ' ').trim();
  if (!s) throw new Error(`Invalid manifest field ${fieldName}: cannot be empty`);
  if (s.length > maxLen) throw new Error(`Invalid manifest field ${fieldName}: exceeds ${maxLen} characters`);
  return s;
}

function cleanHttpsUrl(value, fieldName, expectedOrigin = null) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Invalid manifest field ${fieldName}: expected HTTPS URL`);
  }
  let u;
  try {
    u = new URL(value.trim());
  } catch {
    throw new Error(`Invalid manifest field ${fieldName}: malformed URL`);
  }
  if (u.protocol !== 'https:') {
    throw new Error(`Invalid manifest field ${fieldName}: must use https://`);
  }
  if (u.username || u.password) {
    throw new Error(`Invalid manifest field ${fieldName}: credentials are disallowed`);
  }
  if (expectedOrigin && u.origin !== expectedOrigin) {
    throw new Error(`Invalid manifest field ${fieldName}: must match canonical origin ${expectedOrigin}`);
  }
  return u.href;
}

export function cleanTags(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 8) {
    throw new Error('Invalid manifest field rooms: provide 1 to 8 tag slugs');
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string') throw new Error('Invalid room tag: expected string');
    const tag = item.trim().toLowerCase();
    if (!TAG_RE.test(tag)) throw new Error(`Invalid room tag: ${tag}`);
    if (!seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

export function validateRoomPatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid room update payload.');
  }
  const patch = {};
  if (raw.name !== undefined) patch.name = cleanPlain(raw.name, 80, 'name');
  if (raw.tagline !== undefined) patch.tagline = cleanPlain(raw.tagline, 240, 'tagline');
  if (raw.rooms !== undefined) patch.rooms = cleanTags(raw.rooms);
  if (raw.contactNote !== undefined) {
    patch.contactNote = raw.contactNote === null || raw.contactNote === ''
      ? null
      : cleanPlain(raw.contactNote, 300, 'contactNote');
  }
  if (raw.privateUrl !== undefined) {
    patch.privateUrl = raw.privateUrl === null || raw.privateUrl === ''
      ? null
      : cleanHttpsUrl(raw.privateUrl, 'privateUrl');
  }
  return patch;
}

export function validateRoomManifest(data, { expectedOrigin, expectedChallenge = null } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid room.json: expected JSON object');
  }
  if (data.schema !== ROOM_SCHEMA_ID) {
    throw new Error(`Invalid room.json: schema must be "${ROOM_SCHEMA_ID}"`);
  }
  if (data.protocolVersion !== 1) {
    throw new Error('Invalid room.json: protocolVersion must be 1');
  }
  const canonicalOrigin = validateCanonicalOrigin(expectedOrigin, 'expectedOrigin', { requireHttps: true });
  const publicUrl = validateCanonicalOrigin(data.publicUrl, 'publicUrl', { requireHttps: true });
  if (publicUrl !== canonicalOrigin) {
    throw new Error(`Invalid room.json: publicUrl must equal canonical origin ${canonicalOrigin}`);
  }
  if (expectedChallenge !== null) {
    const provided = typeof data.verificationChallenge === 'string' ? data.verificationChallenge.trim() : '';
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(String(expectedChallenge), 'utf8');
    if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new Error('Invalid room.json: verificationChallenge does not match active challenge');
    }
  }
  return {
    schema: ROOM_SCHEMA_ID,
    protocolVersion: 1,
    name: cleanPlain(data.name, 80, 'name'),
    tagline: cleanPlain(data.tagline, 240, 'tagline'),
    ownerName: cleanPlain(data.ownerName, 80, 'ownerName'),
    publicUrl,
    askUrl: cleanHttpsUrl(data.askUrl, 'askUrl', canonicalOrigin),
    askMcpUrl: cleanHttpsUrl(data.askMcpUrl, 'askMcpUrl', canonicalOrigin),
    llmsTxtUrl: cleanHttpsUrl(data.llmsTxtUrl, 'llmsTxtUrl', canonicalOrigin),
    privateUrl: data.privateUrl ? cleanHttpsUrl(data.privateUrl, 'privateUrl') : null,
    indexMdUrl: data.indexMdUrl ? cleanHttpsUrl(data.indexMdUrl, 'indexMdUrl', canonicalOrigin) : null,
    skillsMdUrl: data.skillsMdUrl ? cleanHttpsUrl(data.skillsMdUrl, 'skillsMdUrl', canonicalOrigin) : null,
    mcpUrl: data.mcpUrl ? cleanHttpsUrl(data.mcpUrl, 'mcpUrl', canonicalOrigin) : null,
    rooms: cleanTags(data.rooms),
    contactNote: data.contactNote ? cleanPlain(data.contactNote, 300, 'contactNote') : null,
  };
}

function withDeadline(promise, remainingMs, message) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), Math.max(1, remainingMs));
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null) clearTimeout(timer);
  });
}

/**
 * Single bounded HTTPS fetcher following OWASP SSRF prevention rules:
 * - https: scheme only, no credentials
 * - ONE absolute deadline spanning DNS lookup, TLS handshake, headers, and entire body
 * - DNS lookup resolves all IPv4/IPv6 answers and rejects if ANY address is non-public
 * - Connects directly to the validated IP while preserving TLS SNI and hostname verification
 * - Rejects all 3xx redirects without following them
 * - Enforces byte cap (32 KB default)
 */
export function createBoundedHttpsFetcher({
  resolveHost = (host) => dns.lookup(host, { all: true, verbatim: true }),
  allowIpsForTests = null,
  allowNonDefaultPortForTests = false,
  ca = undefined,
  maxBytes = DEFAULT_MAX_BYTES,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const testAllow = allowIpsForTests instanceof Set ? allowIpsForTests : null;

  return async function boundedFetch(rawUrl, { method = 'GET', headers = {}, body = null } = {}) {
    const deadline = Date.now() + timeoutMs;
    const deadlineErr = `Blocked fetch: exceeded total deadline of ${timeoutMs}ms`;

    let u;
    try {
      u = new URL(rawUrl);
    } catch {
      throw new Error('Blocked fetch: invalid URL');
    }
    if (u.protocol !== 'https:') throw new Error('Blocked fetch: only https:// URLs are allowed');
    if (u.username || u.password) throw new Error('Blocked fetch: URL credentials are disallowed');
    const port = u.port ? Number(u.port) : 443;
    if (!allowNonDefaultPortForTests && port !== 443) {
      throw new Error('Blocked fetch: only HTTPS port 443 is allowed');
    }
    const hostname = u.hostname.replace(/^\[|\]$/g, '');
    const dnsRemaining = deadline - Date.now();
    if (dnsRemaining <= 0) throw new Error(deadlineErr);
    const records = net.isIP(hostname)
      ? [{ address: hostname, family: net.isIP(hostname) }]
      : await withDeadline(resolveHost(hostname), dnsRemaining, deadlineErr);

    if (!Array.isArray(records) || records.length === 0) {
      throw new Error('Blocked fetch: DNS returned no addresses');
    }
    for (const rec of records) {
      const addr = rec?.address;
      const allowedByTest = testAllow && testAllow.has(addr);
      if (!allowedByTest && !isPublicIp(addr)) {
        throw new Error('Blocked fetch: destination resolves to a non-public IP address');
      }
    }
    const reqRemaining = deadline - Date.now();
    if (reqRemaining <= 0) throw new Error(deadlineErr);

    const target = records[0];
    const reqPath = `${u.pathname}${u.search}`;
    const hostHeader = u.port ? `${u.hostname}:${u.port}` : u.hostname;

    return new Promise((resolve, reject) => {
      let settled = false;
      let activeRes = null;
      let deadlineTimer = null;

      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        if (deadlineTimer !== null) clearTimeout(deadlineTimer);
        fn(val);
      };

      const req = https.request({
        host: target.address,
        family: target.family || undefined,
        port,
        path: reqPath,
        method,
        servername: hostname,
        headers: {
          Host: hostHeader,
          'User-Agent': 'WIP-Barbary-Verifier/0.1',
          Connection: 'close',
          ...headers,
        },
        ...(ca ? { ca } : {}),
      }, (res) => {
        activeRes = res;
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400) {
          res.resume();
          req.destroy();
          done(reject, new Error(`Blocked fetch: redirects are rejected (HTTP ${status})`));
          return;
        }
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy();
            req.destroy();
            done(reject, new Error(`Blocked fetch: response exceeded ${maxBytes} bytes`));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          done(resolve, {
            status,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
        res.on('error', (err) => done(reject, err));
      });

      deadlineTimer = setTimeout(() => {
        if (activeRes) activeRes.destroy();
        req.destroy(new Error(deadlineErr));
        done(reject, new Error(deadlineErr));
      }, Math.max(1, reqRemaining));

      req.on('error', (err) => done(reject, err));
      if (body !== null && body !== undefined) {
        req.write(body);
      }
      req.end();
    });
  };
}

export async function verifyRoomProof({ origin, expectedChallenge, fetcher }) {
  const canonicalOrigin = validateCanonicalOrigin(origin, 'origin', { requireHttps: true });
  const manifestRes = await fetcher(`${canonicalOrigin}/room.json`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (manifestRes.status !== 200) {
    throw new Error(`room.json check failed with HTTP ${manifestRes.status}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(manifestRes.text);
  } catch {
    throw new Error('room.json is not valid JSON');
  }
  const manifest = validateRoomManifest(parsed, { expectedOrigin: canonicalOrigin, expectedChallenge });

  // Verify same-origin Ask intake form and Ask MCP endpoint respond cleanly.
  // Never fetch manifest.privateUrl.
  const askRes = await fetcher(manifest.askUrl, { method: 'GET' });
  if (askRes.status < 200 || askRes.status >= 300) {
    throw new Error(`askUrl check failed with HTTP ${askRes.status}`);
  }
  const initPayload = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'barbary-verifier', version: '0.1.0' } },
  });
  const mcpRes = await fetcher(manifest.askMcpUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: initPayload,
  });
  if (mcpRes.status < 200 || mcpRes.status >= 300) {
    throw new Error(`askMcpUrl check failed with HTTP ${mcpRes.status}`);
  }
  return manifest;
}
