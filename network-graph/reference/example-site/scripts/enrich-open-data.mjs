// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Network Graph.
// Add what the open music databases know to the tracklists: from Deezer, each song's ISRC and tempo
// (where Deezer has one) and each artist's related artists; from MusicBrainz, where each artist is
// from, when they started, and their style tags. Free, no accounts. Run after enrich-tracklists.mjs:
//
//   node scripts/enrich-open-data.mjs
//
// Writes the song fields into data/tracklists.json (isrc, bpm) and the artist facts into
// data/artists.json. Everything looked up is cached in data/open-data-cache.json, so a rerun only asks
// about new songs and artists. A match is kept only when the artist name agrees; nothing is guessed.
// Paced to each service's limits (MusicBrainz: one request a second).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tlFile = path.join(root, 'data/tracklists.json'), cacheFile = path.join(root, 'data/open-data-cache.json');
const data = JSON.parse(fs.readFileSync(tlFile, 'utf8'));
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
cache.deezerSongs ||= {}; cache.deezerArtists ||= {}; cache.mbArtists ||= {};
const save = () => fs.writeFileSync(cacheFile, JSON.stringify(cache) + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = process.env.MUSICBRAINZ_USER_AGENT || 'playlist-insights/0.1 (+https://github.com/wipcomputer/wip-dev-kit; set MUSICBRAINZ_USER_AGENT with your contact URL or email)';
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const cleanTitle = t => t.replace(/\s*[\(\[][^\)\]]*(mix|edit|remix|version|feat|with|remaster|mixed|rework|dub)[^\)\]]*[\)\]]/gi, '').replace(/\s*[\(\[]feat\.?[^\)\]]*[\)\]]/gi, '').trim();
async function getJSON(url, headers = {}) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { headers }); if (r.status === 429 || r.status === 503) { await sleep(4000 * (i + 1)); continue; } if (!r.ok) return null; return await r.json(); }
    catch { await sleep(2000 * (i + 1)); }
  }
  return null;
}

const songs = new Map();
for (const p of data.playlists) for (const t of p.tracks) { const k = t.songId || t.title + '|' + t.artist; if (!songs.has(k)) songs.set(k, t); }
const artistNames = [...new Set(data.playlists.flatMap(p => p.tracks.flatMap(t => (t.artists?.length ? t.artists.map(a => a.name) : [t.artist]))))].filter(Boolean);

// ---- Deezer: songs ----
let n = 0;
for (const [k, t] of songs) {
  if (k in cache.deezerSongs) continue;
  const lead = t.artists?.[0]?.name || t.artist;
  const res = await getJSON(`https://api.deezer.com/search?q=${encodeURIComponent(lead + ' ' + cleanTitle(t.title))}&limit=5`);
  const hit = (res?.data || []).find(d => norm(d.artist?.name) === norm(lead) || norm(t.artist).includes(norm(d.artist?.name)));
  let out = null;
  if (hit) { const tr = await getJSON('https://api.deezer.com/track/' + hit.id); out = { id: hit.id, isrc: tr?.isrc || hit.isrc || null, bpm: tr?.bpm > 0 ? Math.round(tr.bpm * 10) / 10 : null, artistId: hit.artist?.id || null }; await sleep(130); }
  cache.deezerSongs[k] = out;
  if (++n % 50 === 0) { save(); process.stdout.write(`  deezer songs ${n}\r`); }
  await sleep(130);
}
save(); console.log(`deezer songs: ${Object.values(cache.deezerSongs).filter(Boolean).length}/${songs.size} matched, ${Object.values(cache.deezerSongs).filter(x => x?.bpm).length} with a tempo`);

// ---- Deezer: related artists (by the artist ids the song matches found) ----
const dzArtistIds = new Map();
for (const [k, t] of songs) { const d = cache.deezerSongs[k]; const lead = t.artists?.[0]?.name || t.artist; if (d?.artistId && !dzArtistIds.has(lead)) dzArtistIds.set(lead, d.artistId); }
n = 0;
for (const [name, id] of dzArtistIds) {
  if (name in cache.deezerArtists) continue;
  const rel = await getJSON(`https://api.deezer.com/artist/${id}/related?limit=20`);
  cache.deezerArtists[name] = { id, related: (rel?.data || []).map(a => a.name) };
  if (++n % 50 === 0) { save(); process.stdout.write(`  deezer artists ${n}\r`); }
  await sleep(140);
}
save(); console.log(`deezer related artists: ${Object.keys(cache.deezerArtists).length} artists`);

// ---- MusicBrainz: artists ----
n = 0;
for (const name of artistNames) {
  if (name in cache.mbArtists) continue;
  const res = await getJSON(`https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent('artist:"' + name.replace(/"/g, '') + '"')}&limit=3&fmt=json`, { 'User-Agent': UA });
  const a = (res?.artists || []).find(x => x.score >= 90 && (norm(x.name) === norm(name) || (x.aliases || []).some(al => norm(al.name) === norm(name))));
  cache.mbArtists[name] = a ? { mbid: a.id, type: a.type || null, country: a.country || null, area: a.area?.name || null, beginArea: a['begin-area']?.name || null,
    began: a['life-span']?.begin || null, tags: (a.tags || []).sort((x, y) => y.count - x.count).slice(0, 6).map(x => x.name) } : null;
  if (++n % 25 === 0) { save(); process.stdout.write(`  musicbrainz ${n}/${artistNames.length}\r`); }
  await sleep(1100);
}
save(); console.log(`musicbrainz artists: ${Object.values(cache.mbArtists).filter(Boolean).length}/${artistNames.length} matched`);

// ---- write back ----
let isrc = 0, bpm = 0;
for (const p of data.playlists) for (const t of p.tracks) {
  const d = cache.deezerSongs[t.songId || t.title + '|' + t.artist];
  delete t.isrc; delete t.bpm;
  if (d?.isrc) { t.isrc = d.isrc; isrc++; }
  if (d?.bpm) { t.bpm = d.bpm; bpm++; }
}
data.rules.openData = 'isrc and bpm are Deezer\'s (bpm only where Deezer has one; some are half or double the felt tempo). Artist facts in artists.json are MusicBrainz\'s; related artists are Deezer\'s.';
fs.writeFileSync(tlFile, JSON.stringify(data, null, 1) + '\n');
const artists = {};
for (const name of artistNames) { const m = cache.mbArtists[name], d = cache.deezerArtists[name]; if (m || d) artists[name] = { ...(m || {}), ...(d ? { related: d.related } : {}) }; }
fs.writeFileSync(path.join(root, 'data/artists.json'), JSON.stringify({ about: 'Facts about each artist in the tracklists: MusicBrainz (where from, when they began, style tags) and Deezer (related artists). Made by scripts/enrich-open-data.mjs.', built: new Date().toISOString().slice(0, 10), artists }, null, 1) + '\n');
console.log(`tracks: isrc ${isrc}, bpm ${bpm}; artists.json: ${Object.keys(artists).length} artists`);
