// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Network Graph.
// Add label, genre and release date to every track in data/tracklists.json, from Apple's public
// catalog lookup (itunes.apple.com/lookup). Run after fetch-tracklists.mjs:
//
//   node scripts/enrich-tracklists.mjs
//
// Albums give the label (from the ℗/© line) and the album's release date; songs give the song's
// genre and release date. Looked-up results are cached in data/catalog-cache.json, so a rerun only
// asks Apple about albums and songs it hasn't seen. Nothing is guessed: a field Apple doesn't return
// stays out.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'data/tracklists.json');
const cacheFile = path.join(root, 'data/catalog-cache.json');
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : { albums: {}, songs: {} };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// The label, from a line like "℗ 2019 Tidewater Sound" or "2018 Northwind Recordings Ltd under exclusive licence to Harbor".
export function labelFrom(copyright) {
  if (!copyright) return null;
  let s = copyright.replace(/[℗©]|\(P\)|\(C\)/gi, ' ').replace(/\s+/g, ' ').trim()
    .replace(/Originally (released|recorded) (in )?\d{4}\.?/gi, '');
  // "X under exclusive licence to Y": Y released it. ("…licence from X": the label comes first.)
  const lic = s.match(/under (?:exclusive )?licen[cs]e to (.+)$/i);
  if (lic) s = lic[1];
  s = s.replace(/[.,]?\s*under (?:exclusive )?licen[cs]e from .*$/i, '')
       .replace(/^(\d{4}(\s*[-,/&]\s*\d{4})*[.,]?\s*)+/, '')                         // leading years
       .replace(/[.,]?\s*(a division of|a label of|a .{0,30} company|distributed by|marketed|manufactured|all rights reserved|unauthori[sz]ed|under licen[cs]e|with ).*$/i, '');
  if (/[^ ]\/[^ ]/.test(s)) s = s.split('/').pop();                                    // "Saltmarsh/Lantern Records": the releasing label last
  s = s.replace(/\s+\/\s.*$/, '')
       .replace(/[,.]?\s+(Ltd\.?|Limited|LLC\.?|Inc\.?|GmbH|B\.V\.|BV|S\.A\.|SAS|AB|Pty|Corp\.?|Corporation|Company)\s*$/i, '')
       .replace(/[.,;\s]+$/, '').trim();
  if (!s || /^copyright control$/i.test(s)) return null;                              // "Copyright Control" means no label
  return s;
}

async function lookup(ids, kind) {
  const store = cache[kind];
  const todo = [...new Set(ids)].filter(id => id && !(id in store));
  for (let i = 0; i < todo.length; i += 150) {
    const batch = todo.slice(i, i + 150);
    let tries = 0;
    for (;;) {
      try {
        const res = await fetch(`https://itunes.apple.com/lookup?id=${batch.join(',')}&country=us`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const got = (await res.json()).results || [];
        for (const r of got) {
          const id = String(kind === 'albums' ? r.collectionId : r.trackId);
          if (!batch.includes(id)) continue;
          store[id] = kind === 'albums'
            ? { genre: r.primaryGenreName || null, released: (r.releaseDate || '').slice(0, 10) || null, copyright: r.copyright || null, tracks: r.trackCount || null }
            : { genre: r.primaryGenreName || null, released: (r.releaseDate || '').slice(0, 10) || null };
        }
        for (const id of batch) if (!(id in store)) store[id] = null;   // not in the US catalog any more
        break;
      } catch (e) {
        if (++tries > 3) { console.log(`  ${kind} batch ${i / 150 + 1}: giving up (${e.message})`); break; }
        await sleep(3000 * tries);
      }
    }
    process.stdout.write(`  ${kind}: ${Math.min(i + 150, todo.length)}/${todo.length}\r`);
    await sleep(1500);
  }
  if (todo.length) console.log(`  ${kind}: looked up ${todo.length}`);
}

const tracks = data.playlists.flatMap(p => p.tracks);
await lookup(tracks.map(t => t.albumId), 'albums');
await lookup(tracks.map(t => t.songId), 'songs');
fs.writeFileSync(cacheFile, JSON.stringify(cache) + '\n');

let withLabel = 0, withGenre = 0, withDate = 0;
for (const t of tracks) {
  const a = cache.albums[t.albumId] || null, s = cache.songs[t.songId] || null;
  const label = labelFrom(a && a.copyright);
  delete t.selfReleased;
  if (!label && a && /copyright control/i.test(a.copyright || '')) t.selfReleased = true;
  const genre = (s && s.genre) || (a && a.genre) || null;
  const released = (s && s.released) || (a && a.released) || null;
  delete t.label; delete t.genre; delete t.released;
  if (label) { t.label = label; withLabel++; }
  if (genre) { t.genre = genre; withGenre++; }
  if (released) { t.released = released; withDate++; }
}
data.enriched = new Date().toISOString().slice(0, 10);
data.rules.labels = 'A track\'s label is read from its album\'s ℗/© line in Apple\'s catalog (the licensee when it says "under licence to"); a "Copyright Control" line means no label (selfReleased); genre and release date are Apple\'s, for the song where it has one, otherwise the album\'s.';
fs.writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
console.log(`${tracks.length} tracks: label ${withLabel}, genre ${withGenre}, release date ${withDate}`);
