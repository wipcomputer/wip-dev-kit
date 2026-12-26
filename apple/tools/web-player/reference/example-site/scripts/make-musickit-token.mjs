// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Apple Kit.
//
// Make the Apple Music developer token the players need for "Sign in with Apple Music" (full tracks, in order).
// Run it yourself, on your own computer; your private key never goes into the repo.
//
// One time, in your Apple Developer account (developer.apple.com › Certificates, Identifiers & Profiles):
//   1. Identifiers: add a Media ID (MusicKit).
//   2. Keys: create a key with MusicKit enabled, and download it (AuthKey_XXXXXXXXXX.p8). Note its Key ID and
//      your Team ID (top right of the account page).
//
// The published token (js/musickit-config.js), for your public site only. Name every address it may work on:
//   node scripts/make-musickit-token.mjs --team TEAMID --key KEYID --p8 ~/Downloads/AuthKey_KEYID.p8 \
//     --origin https://example.com --origin https://www.example.com
// It lasts 180 days (Apple's limit is about six months); run it again before then.
//
// A test token for your own computer (--dev): it lasts one day and goes to js/musickit-config.dev.js, which git
// ignores and which only loads on localhost or a .local address. Never publish a token that names localhost: anyone
// could lift it from the site and use your MusicKit account from their own computer.
//   node scripts/make-musickit-token.mjs --dev --team TEAMID --key KEYID --p8 path/to/AuthKey.p8 --origin http://localhost:8000
//
// The token is public by design (every MusicKit web player ships one); the .p8 key is the secret (.gitignore: *.p8).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] || '' : ''; };
const all = k => argv.flatMap((a, i) => a === '--' + k && argv[i + 1] ? [argv[i + 1]] : []);
const dev = argv.includes('--dev');
const team = arg('team'), key = arg('key'), p8 = arg('p8').replace(/^~(?=\/)/, process.env.HOME || '~'), origins = all('origin');
const appName = arg('app') || 'Example Site';   // the name MusicKit shows for the site: --app "Your Site"
const usage = 'Usage: node scripts/make-musickit-token.mjs [--dev] --team TEAMID --key KEYID --p8 path/to/AuthKey.p8 --origin https://your.site [--origin …] [--app "Your Site"]';
if (!team || !key || !p8 || !origins.length) { console.error(usage); process.exit(1); }
// A published token may only name https:// addresses with a real domain name: no IP addresses (127.x, 10.x, 192.168.x,
// 0.0.0.0, [::1]), no localhost or .local (a trailing dot doesn't hide them). --dev is the opposite: local addresses only.
const host = o => { try { return new URL(o).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; } };
const isIP = h => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.startsWith('[') || h.includes(':');
const local = o => { const h = host(o); return !h || isIP(h) || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local'); };
const publicOK = o => { try { return new URL(o).protocol === 'https:' && !local(o) && host(o).includes('.'); } catch { return false; } };
if (!dev && !origins.every(publicOK)) { console.error('A published token can only name https:// addresses with a domain name (no IP address, localhost or .local). Use --dev for a one-day test token instead.'); process.exit(1); }
if (dev && !origins.every(local)) { console.error('--dev makes a test token for your own computer: give only local origins (localhost, .local, or an IP address).'); process.exit(1); }

const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000), exp = now + (dev ? 24 * 3600 : 180 * 24 * 3600);
const head = b64({ alg: 'ES256', kid: key }), body = b64({ iss: team, iat: now, exp, origin: origins });
const sig = crypto.createSign('SHA256').update(head + '.' + body).sign({ key: fs.readFileSync(p8, 'utf8'), dsaEncoding: 'ieee-p1363' }).toString('base64url');
const token = `${head}.${body}.${sig}`;

const out = path.join(ROOT, dev ? 'js/musickit-config.dev.js' : 'js/musickit-config.js');
fs.writeFileSync(out, `// Apple Music developer token for the players (made by scripts/make-musickit-token.mjs${dev ? ' --dev: a one-day test token, never published' : '; public by design'}).
// Expires ${new Date(exp * 1000).toISOString().slice(0, 10)}. Works only on the addresses it names.
window.MUSICKIT_CONFIG = { developerToken: ${JSON.stringify(token)}, appName: ${JSON.stringify(appName)}, build: '1.0' };
`);
console.log(`Wrote ${path.relative(ROOT, out)}; it works on ${origins.join(', ')} and expires ${new Date(exp * 1000).toISOString().slice(0, 10)}.`);
