// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Apple Kit.
//
// Track lists and 30-second previews for the Discography albums and DJ mixes that are on Apple Music, from Apple's public catalog
// lookup (no account, no key). Writes data/previews.json, keyed by Apple album id; the Works page draws each album's
// tracks with a play button. Each album's cover is saved once at 3000 px (images/covers/ID.jpg), with a 512 px copy
// for the lock screen and Dynamic Island (images/covers/512/ID.jpg, made with macOS's sips). Run it again when an
// album is added. Each album also gets its release date and copyright line (the recording's ℗, as Apple lists it).
// A release that isn't on Apple Music itself can be built from the same songs on other Apple albums (appleTracks on its
// entry: { key, ids, released }).
//
//   node scripts/fetch-previews.mjs
//   ONLY='example album' node scripts/fetch-previews.mjs   (refresh only the entries whose title matches; keep the rest)

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = {}; await import(path.join(ROOT, 'js/content.js')); const S = globalThis.window.SITE;
const OUT = path.join(ROOT, 'data/previews.json');
const albumId = item => (JSON.stringify(item).match(/music\.apple\.com\/[a-z]{2}\/album\/[^/"]+\/(\d+)/) || [])[1];

// A DJ mix's public Apple Music page carries its tracks, each with its preview (serialized-server-data).
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
async function fromPage(item) {
  const url = (JSON.stringify(item).match(/https:\/\/music\.apple\.com\/[a-z]{2}\/album\/[^"]+/) || [])[0]; if (!url) return [];
  const html = await (await fetch(url, { headers: { 'User-Agent': UA } })).text();
  const m = html.match(/<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/); if (!m) return [];
  const rows = [], seen = new Set();
  (function walk(o) { if (Array.isArray(o)) return o.forEach(walk); if (!o || typeof o !== 'object') return;
    if (typeof o.title === 'string' && typeof o.trackNumber === 'number' && o.contentDescriptor?.kind === 'song') { const id = o.contentDescriptor.identifiers?.storeAdamID; if (!seen.has(id)) { seen.add(id); rows.push({ trackId: id, trackNumber: o.trackNumber, discNumber: o.discNumber || 1, trackName: o.title, artistName: o.artistName, trackTimeMillis: o.duration, previewUrl: o.previewUrl || null }); } return; }
    Object.values(o).forEach(walk); })(JSON.parse(m[1]));
  return rows.sort((a, b) => (a.discNumber - b.discNumber) || (a.trackNumber - b.trackNumber));
}
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, 'i') : null;   // ONLY=<title pattern>: refresh just those entries, keep the rest
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const out = { about: 'Track lists and 30-second previews for the Discography albums on Apple Music, from Apple\'s public catalog lookup. Built by scripts/fetch-previews.mjs.', albums: {} };
if (ONLY) out.albums = { ...(prev.albums || {}) };
for (const item of [...(S.works.discography || []), ...(S.works.djMixes || [])]) {   // albums and DJ mixes
  if (ONLY && !ONLY.test(item.title)) continue;
  // A release that isn't on Apple Music itself, built from the same songs on other Apple albums (appleTracks: key, ids in
  // the release's order, its own date): keyed by its own name, numbered 1 to n, no Apple cover or copyright.
  if (item.appleTracks) { const A = item.appleTracks, res = await fetch(`https://itunes.apple.com/lookup?id=${A.ids.join(',')}`);
    if (!res.ok) { console.warn('lookup failed', item.title, res.status); continue; }
    const by = new Map((await res.json()).results.filter(r => r.wrapperType === 'track').map(r => [String(r.trackId), r]));
    out.albums[A.key] = { title: item.title, ...(A.released ? { released: A.released } : {}), tracks: A.ids.map((tid, k) => { const r = by.get(tid) || {}; return { n: k + 1, id: tid, name: r.trackName || null, ms: r.trackTimeMillis || null, preview: r.previewUrl || null }; }) };
    console.log(`${item.title}: ${A.ids.length} songs from other Apple albums, ${A.ids.filter(t => (by.get(t) || {}).previewUrl).length} with previews`); continue; }
  const id = albumId(item); if (!id) continue;
  const res = await fetch(`https://itunes.apple.com/lookup?id=${id}&entity=song&limit=200`);
  if (!res.ok) { console.warn('lookup failed', item.title, res.status); continue; }
  const results = (await res.json()).results;
  // The album's real cover, from Apple, at its largest (3000 pixels), saved into the site once.
  const coll = results.find(r => r.wrapperType === 'collection'), artFile = `images/covers/${id}.jpg`;
  if (coll && coll.artworkUrl100 && !fs.existsSync(path.join(ROOT, artFile))) {
    const big = coll.artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/, '/3000x3000bb.jpg');
    const img = await fetch(big); if (img.ok) { fs.mkdirSync(path.join(ROOT, 'images/covers'), { recursive: true }); fs.writeFileSync(path.join(ROOT, artFile), Buffer.from(await img.arrayBuffer())); }
  }
  // A 512 px copy for the lock screen and Dynamic Island, which the player offers first. sips is macOS's; elsewhere make it
  // another way (ImageMagick: magick in.jpg -resize 512x512 out.jpg).
  const art512 = `images/covers/512/${id}.jpg`;
  if (fs.existsSync(path.join(ROOT, artFile)) && !fs.existsSync(path.join(ROOT, art512))) {
    fs.mkdirSync(path.join(ROOT, 'images/covers/512'), { recursive: true });
    try { execFileSync('sips', ['-Z', '512', path.join(ROOT, artFile), '--out', path.join(ROOT, art512)], { stdio: 'ignore' }); }
    catch { console.warn(`  ${item.title}: no 512 px cover (no sips here); make ${art512} another way`); }
  }
  let rows = results.filter(r => r.wrapperType === 'track' && r.kind === 'song')
    .sort((a, b) => (a.discNumber - b.discNumber) || (a.trackNumber - b.trackNumber));
  if (!rows.length) rows = await fromPage(item);   // continuous DJ mixes: the lookup lists no tracks; their page does
  if (!rows.length) console.warn(`  ${item.title}: no tracks from the lookup or its Apple Music page (the page's format may have changed)`);
  // The album's release date and copyright line (as Apple Music shows them under the track list).
  const about = coll ? { ...(coll.releaseDate ? { released: coll.releaseDate.slice(0, 10) } : {}), ...(coll.copyright ? { copyright: coll.copyright } : {}) } : {};
  out.albums[id] = { title: item.title, ...(fs.existsSync(path.join(ROOT, artFile)) ? { art: artFile } : {}), ...about, tracks: rows.map(r => ({ n: r.trackNumber, id: r.trackId ? String(r.trackId) : null, name: r.trackName, ...((S.works.djMixes || []).includes(item) ? { artist: r.artistName } : {}), ms: r.trackTimeMillis, preview: r.previewUrl || null })) };
  console.log(`${item.title}: ${rows.length} tracks, ${rows.filter(r => r.previewUrl).length} with previews`);
  await new Promise(r => setTimeout(r, 400));   // gentle with Apple's lookup
}
// Every playlist track (data/tracklists.json has each song's Apple id): its preview, looked up 150 at a time.
// Kept from the last run, so a rerun only asks about new songs.
const old = prev;
out.songs = old.songs || {};
const TL = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/tracklists.json'), 'utf8'));
const ids = [...new Set(TL.playlists.flatMap(p => (p.tracks || []).map(t => t.songId)).filter(Boolean))].filter(id => !(id in out.songs));
for (let i = 0; i < ids.length; i += 150) {
  const batch = ids.slice(i, i + 150);
  const res = await fetch(`https://itunes.apple.com/lookup?id=${batch.join(',')}`);
  if (!res.ok) { console.warn('song lookup failed', res.status); break; }
  const found = new Map((await res.json()).results.filter(r => r.wrapperType === 'track').map(r => [String(r.trackId), r.previewUrl || null]));
  for (const id of batch) out.songs[id] = found.get(id) || null;   // null: no preview (or not in the US store)
  await new Promise(r => setTimeout(r, 400));
}
const songCount = Object.keys(out.songs).length, withPrev = Object.values(out.songs).filter(Boolean).length;
console.log(`playlist songs: ${songCount}, ${withPrev} with previews`);
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log('wrote', path.relative(ROOT, OUT));
