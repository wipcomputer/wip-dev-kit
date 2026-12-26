// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Network Graph.
// Work out the playlist stats from data/tracklists.json into data/playlist-stats.json: the whole
// collection (top artists, labels, songs, genres, eras, how new the music is, what lasts, made vs
// played, cities…) and each playlist on its own. The Playlist Insights page and each playlist's
// Tracklist read this file; so can any AI.
//
//   node scripts/build-playlist-stats.mjs     (after fetch-tracklists.mjs and enrich-tracklists.mjs)
//
// Counting rules (also written into the output): each credited artist counts; a run of tracks from
// the same album in one playlist counts as one song; Replay is each year's top ~100 songs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/tracklists.json'), 'utf8'));

// A playlist series named after places ("CITY.NORTHPORT: 2022") gets its own rows. The prefix and places below are made-up examples: set your own, or leave CITIES empty.
const CITY_PREFIX = 'CITY.', CITIES = ['NORTHPORT', 'LAKESIDE'];

// ---- the playlists, each with a year and a kind ----
const lists = data.playlists.map(p => {
  const replay = /Apple Music Replay: (\d{4}|All Time)/.exec(p.title);
  // A playlist's year: the year its title names ("CITY.NORTHPORT: 2022", published
  // 2023.01.05, is a 2022 playlist); otherwise the year of its date. Replay by its year; All Time has none.
  const titleYear = (p.title.match(/\b(?:19|20)\d\d\b/) || [])[0];
  const year = replay ? (replay[1] === 'All Time' ? null : +replay[1]) : (titleYear ? +titleYear : (/^\d{4}(\.|$)/.test(p.date || '') ? +p.date.slice(0, 4) : null));
  const kind = replay ? (replay[1] === 'All Time' ? 'replay-all' : 'replay') : p.section === 'DJ Crates' ? 'crate' : 'made';
  const city = p.title.startsWith(CITY_PREFIX) ? CITIES.find(c => p.title.slice(CITY_PREFIX.length).startsWith(c)) || null : null;
  return { ...p, year, kind, city, sortKey: p.date || (year ? String(year) : '') };
});
const made = lists.filter(l => l.kind === 'made'), replay = lists.filter(l => l.kind === 'replay').sort((a, b) => a.year - b.year);
const crates = lists.filter(l => l.kind === 'crate');

// Labels Apple spells two ways that are one label.
const LABEL_SAME = { 'tidewater': 'tidewater sound' };   // made-up example: short key -> the key it means
const labelKey0 = l => l.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9!]+/g, ' ').replace(/\b(records?|recordings?|recording co|music|ltd|limited|inc|llc|label|group|entertainment)\b/g, '').replace(/\s+/g, ' ').trim() || l.toLowerCase();
const labelKey = l => { const k = labelKey0(l); return LABEL_SAME[k] || k; };
{
  const forms = new Map();
  for (const p of data.playlists) for (const t of p.tracks) if (t.label) { const k = labelKey(t.label); if (!forms.has(k)) forms.set(k, new Map()); forms.get(k).set(t.label, (forms.get(k).get(t.label) || 0) + 1); }
  const name = new Map([...forms].map(([k, m]) => [k, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]]));
  for (const p of data.playlists) for (const t of p.tracks) if (t.label) t.label = name.get(labelKey(t.label));
}
// Genres as the owner hears them: Apple's "Electronica" is the same as "Electronic".
const GENRE_SAME = { Electronica: 'Electronic' };
for (const p of data.playlists) for (const t of p.tracks) if (t.genre && GENRE_SAME[t.genre]) t.genre = GENRE_SAME[t.genre];
const artistsOf = t => (t.artists && t.artists.length ? t.artists.map(a => a.name) : [t.artist]).filter(Boolean);
const songKey = t => t.songId || (t.title + '|' + t.artist);
const relYear = t => (t.released ? +t.released.slice(0, 4) : null);
const isMixed = t => /\((?:Mixed|Mix Cut)\)|\[Mixed\]/i.test(t.title);
// Tracks with an album run collapsed to its first track (the album rule).
const counted = l => l.tracks.filter((t, i) => !(i && t.albumId && t.albumId === l.tracks[i - 1].albumId));
const tally = (arr, keyFn, init = () => ({})) => { const m = new Map(); for (const x of arr) for (const k of [].concat(keyFn(x)).filter(Boolean)) { if (!m.has(k)) m.set(k, { key: k, n: 0, ...init() }); m.get(k).n++; } return m; };
const top = (m, n, by = (a, b) => b.n - a.n) => [...m.values()].sort(by).slice(0, n);
const median = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const round = (x, d = 1) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const words = ['the', 'and', 'you', 'for', 'feat', 'with', 'mixed', 'remix', 'edit', 'version', 'original', 'from', 'this', 'that', 'your', 'have', 'extended', 'radio', 'live', 'club', 'single', 'remastered', 'remaster', 'vocal', 'instrumental', 'rework', 'dub', 'mix', 'part', 'into', 'what'];

// ---- a view: the numbers for one set of playlists (mine, Replay, or both) ----
function view(vlists) {
  const all = vlists.flatMap(l => counted(l).map(t => ({ t, l })));
  const allRaw = vlists.flatMap(l => l.tracks.map(t => ({ t, l })));

  const artistMap = new Map();
  for (const { t, l } of all) for (const a of artistsOf(t)) {
    if (!artistMap.has(a)) artistMap.set(a, { name: a, songs: 0, playlists: new Set(), replayYears: new Set(), labels: new Map(), first: null, last: null });
    const o = artistMap.get(a); o.songs++; o.playlists.add(l.title);
    if (l.kind === 'replay') o.replayYears.add(l.year);
    if (t.label) o.labels.set(t.label, (o.labels.get(t.label) || 0) + 1);
    if (l.year) { o.first = Math.min(o.first ?? l.year, l.year); o.last = Math.max(o.last ?? l.year, l.year); }
  }
  const topArtists = [...artistMap.values()].sort((a, b) => b.songs - a.songs || b.playlists.size - a.playlists.size).slice(0, 25).map(o => ({
    name: o.name, songs: o.songs, playlists: o.playlists.size, replayYears: [...o.replayYears].sort(), first: o.first, last: o.last,
    label: [...o.labels.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null }));

  const labelMap = new Map();
  for (const { t, l } of all) if (t.label) {
    if (!labelMap.has(t.label)) labelMap.set(t.label, { name: t.label, songs: 0, artists: new Map(), playlists: new Set(), years: new Set() });
    const o = labelMap.get(t.label); o.songs++; o.playlists.add(l.title); if (l.year) o.years.add(l.year);
    for (const a of artistsOf(t)) o.artists.set(a, (o.artists.get(a) || 0) + 1);
  }
  const topLabels = [...labelMap.values()].sort((a, b) => b.songs - a.songs || b.playlists.size - a.playlists.size).slice(0, 25).map(o => ({
    name: o.name, songs: o.songs, artists: o.artists.size, playlists: o.playlists.size, years: o.years.size,
    topArtists: [...o.artists.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]) }));
  const loyalLabels = [...labelMap.values()].filter(o => o.years.size >= 4).sort((a, b) => b.years.size - a.years.size || b.songs - a.songs).slice(0, 10)
    .map(o => ({ name: o.name, years: [...o.years].sort(), songs: o.songs }));

  const songMap = new Map();
  for (const { t, l } of allRaw) {
    const k = songKey(t);
    if (!songMap.has(k)) songMap.set(k, { title: t.title, artist: t.artist, label: t.label || null, released: t.released || null, lists: [] });
    const o = songMap.get(k); if (!o.lists.some(x => x.title === l.title)) o.lists.push({ title: l.title, year: l.year, kind: l.kind, sort: l.sortKey });
  }
  const topSongs = [...songMap.values()].sort((a, b) => b.lists.length - a.lists.length).slice(0, 25).map(o => ({
    title: o.title, artist: o.artist, label: o.label, released: o.released, playlists: o.lists.length,
    path: o.lists.sort((a, b) => String(a.sort).localeCompare(String(b.sort))).map(x => x.title) }));

  const genreAll = top(tally(all, x => x.t.genre), 20).map(g => ({ genre: g.key, songs: g.n }));
  const genreTop = genreAll.slice(0, 8).map(g => g.genre);
  const yearsIn = [...new Set(vlists.filter(l => l.year).map(l => l.year))].sort();
  const genresByYear = yearsIn.map(y => { const ts = vlists.filter(l => l.year === y).flatMap(counted); const m = tally(ts, t => t.genre); const total = ts.length;
    return { year: y, total, genres: Object.fromEntries(genreTop.map(g => [g, m.get(g)?.n || 0]).concat([['Other', total - genreTop.reduce((s, g) => s + (m.get(g)?.n || 0), 0)]])) }; });

  const decadeMap = tally(all, x => (relYear(x.t) ? Math.floor(relYear(x.t) / 10) * 10 + 's' : null));
  const decades = [...decadeMap.values()].sort((a, b) => a.key.localeCompare(b.key)).map(d => ({ decade: d.key, songs: d.n }));
  const oldest = all.filter(x => relYear(x.t)).sort((a, b) => a.t.released.localeCompare(b.t.released)).filter((x, i, arr) => arr.findIndex(y => songKey(y.t) === songKey(x.t)) === i).slice(0, 10)
    .map(x => ({ title: x.t.title, artist: x.t.artist, released: x.t.released, in: x.l.title }));

  // How new the music is when it lands: for each year's playlists, the age of the songs (playlist year − release year).
  const ageRows = yearsIn.map(y => {
    const ts = vlists.filter(l => l.year === y && l.kind !== 'crate').flatMap(counted).filter(relYear);
    const ages = ts.map(t => y - relYear(t)).filter(a => a >= 0);
    // How old each song was when it was added: that year, +1, +2, +3, +4 to 5, +6 to 10, more than 10 years.
    const B = [['0', a => a === 0], ['1', a => a === 1], ['2', a => a === 2], ['3', a => a === 3], ['4-5', a => a >= 4 && a <= 5], ['6-10', a => a >= 6 && a <= 10], ['10+', a => a > 10]];
    const byAge = Object.fromEntries(B.map(([k, f]) => [k, ages.length ? round(100 * ages.filter(f).length / ages.length, 0) : 0]));
    return { year: y, songs: ts.length, byAge, medianAge: median(ages), sameYear: ts.length ? round(100 * ts.filter(t => relYear(t) === y).length / ts.length, 0) : null,
      within2: ts.length ? round(100 * ts.filter(t => y - relYear(t) <= 1).length / ts.length, 0) : null, olderThan10: ts.length ? round(100 * ts.filter(t => y - relYear(t) >= 10).length / ts.length, 0) : null };
  }).filter(r => r.songs >= 10);

  const pairMap = new Map();
  for (const { t } of all) { const as = [...new Set(artistsOf(t))].sort(); for (let i = 0; i < as.length; i++) for (let j = i + 1; j < as.length; j++) { const k = as[i] + ' & ' + as[j]; pairMap.set(k, (pairMap.get(k) || 0) + 1); } }
  const collaborations = [...pairMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([pair, songs]) => ({ pair, songs }));

  const titleWords = top(tally(all, x => (x.t.title.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').match(/[a-z]{4,}/g) || []).filter(w => !words.includes(w))), 40).map(w => ({ word: w.key, n: w.n }));

  const durMin = allRaw.reduce((s, x) => s + (x.t.durationMs || 0), 0) / 60000;
  const totals = {
    playlists: vlists.length,
    tracks: allRaw.length, songs: songMap.size, artists: artistMap.size, labels: labelMap.size,
    albums: new Set(allRaw.map(x => x.t.albumId).filter(Boolean)).size, genres: tally(allRaw, x => x.t.genre).size,
    hours: Math.round(durMin / 60), firstYear: Math.min(...vlists.map(l => l.year).filter(Boolean)), lastYear: Math.max(...vlists.map(l => l.year).filter(Boolean)),
    withLabel: allRaw.filter(x => x.t.label).length, selfReleased: allRaw.filter(x => x.t.selfReleased).length, withRelease: allRaw.filter(x => x.t.released).length
  };


  return { totals, topArtists, topLabels, loyalLabels, topSongs, genres: { all: genreAll, byYear: genresByYear }, decades, oldest, ages: ageRows, collaborations, titleWords, artistMap, labelMap };
}
const VIEWS = {
  mine: { name: 'My playlists', means: 'taste: what I chose to add', lists: lists.filter(l => l.kind === 'made' || l.kind === 'crate') },
  replay: { name: 'Apple Replay', means: 'listening: what Apple counted as played most each year', lists: lists.filter(l => l.kind === 'replay' || l.kind === 'replay-all') },
  both: { name: 'Both', means: 'everything together', lists }
};
const views = Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => { const r = view(v.lists); delete r.artistMap; delete r.labelMap; return [k, { name: v.name, means: v.means, ...r }]; }));
const allView = view(lists);
const totals = allView.totals;

const replayRows = replay.map((l, i) => {
  const A = new Set(counted(l).flatMap(artistsOf));
  const prev = i ? new Set(counted(replay[i - 1]).flatMap(artistsOf)) : null;
  const kept = prev ? [...A].filter(a => prev.has(a)) : [];
  return { year: l.year, artists: A.size, carriedOver: prev ? kept.length : null, carriedPct: prev ? round(100 * kept.length / A.size, 0) : null,
    mixed: l.tracks.filter(isMixed).length, avgMinutes: round(l.tracks.reduce((s, t) => s + (t.durationMs || 0), 0) / l.tracks.length / 60000),
    topGenre: top(tally(counted(l), t => t.genre), 1)[0]?.key || null, medianRelease: median(counted(l).map(relYear)) };
});

const replayArtistYears = new Map();
for (const l of replay) for (const a of new Set(counted(l).flatMap(artistsOf))) replayArtistYears.set(a, (replayArtistYears.get(a) || []).concat(l.year));
const longRunners = [...replayArtistYears.entries()].filter(([, ys]) => ys.length >= 4).sort((a, b) => b[1].length - a[1].length || a[1][0] - b[1][0]).map(([name, years]) => ({ name, years }));

const madeArtists = new Map(); for (const l of made) for (const a of new Set(counted(l).flatMap(artistsOf))) madeArtists.set(a, (madeArtists.get(a) || 0) + 1);
const playedArtists = new Set(replayArtistYears.keys());
const madeVsPlayed = {
  made: madeArtists.size, played: playedArtists.size, both: [...madeArtists.keys()].filter(a => playedArtists.has(a)).length,
  playedNotMade: [...replayArtistYears.entries()].filter(([a, ys]) => ys.length >= 3 && !madeArtists.has(a)).sort((a, b) => b[1].length - a[1].length).slice(0, 15).map(([name, years]) => ({ name, years: years.length })),
  madeNotPlayed: [...madeArtists.entries()].filter(([a, c]) => c >= 3 && !playedArtists.has(a)).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, playlists]) => ({ name, playlists }))
};

// Each DJ crate in full: what's in it, who and what label it leans on, when the music is from, and how much
// of it also shows up in Replay (listening) and in the owner's other playlists (taste).
const replaySongs = new Set(replay.concat(lists.filter(l => l.kind === 'replay-all')).flatMap(l => l.tracks.map(songKey)));
const madeSongs = new Set(made.flatMap(l => l.tracks.map(songKey)));
const crateRows = crates.map(l => { const ts = counted(l), A = new Set(ts.flatMap(artistsOf)), rel = l.tracks.map(relYear).filter(Boolean), mins = l.tracks.reduce((x, t) => x + (t.durationMs || 0), 0) / 60000;
  const dec = tally(l.tracks, t => (relYear(t) ? Math.floor(relYear(t) / 10) * 10 + 's' : null));
  return { title: l.title, tracks: l.tracks.length, artists: A.size, hours: round(mins / 60), avgMinutes: round(mins / l.tracks.length),
    topArtists: top(tally(ts, artistsOf), 8).map(x => ({ name: x.key, songs: x.n })),
    topLabels: top(tally(ts, t => t.label), 8).map(x => ({ name: x.key, songs: x.n })),
    genres: top(tally(ts, t => t.genre), 6).map(x => ({ genre: x.key, songs: x.n })),
    released: rel.length ? { oldest: Math.min(...rel), newest: Math.max(...rel), median: median(rel) } : null,
    decades: [...dec.values()].sort((a, b) => a.key.localeCompare(b.key)).map(d => ({ decade: d.key, songs: d.n })),
    songsInReplay: l.tracks.filter(t => replaySongs.has(songKey(t))).length, songsInMine: l.tracks.filter(t => madeSongs.has(songKey(t))).length,
    alsoPlayed: [...A].filter(a => playedArtists.has(a)).length, alsoMade: [...A].filter(a => madeArtists.has(a)).length }; });

const cityRows = CITIES.map(c => { const ls = made.filter(l => l.city === c); const ts = ls.flatMap(counted), raw = ls.flatMap(l => l.tracks), rel = raw.map(relYear).filter(Boolean);
  return { city: CITY_PREFIX + c, playlists: ls.length, years: [...new Set(ls.map(l => l.year))].sort(), songs: raw.length, artists: new Set(ts.flatMap(artistsOf)).size,
    hours: round(raw.reduce((x, t) => x + (t.durationMs || 0), 0) / 3600000),
    topArtists: top(tally(ts, artistsOf), 6).map(x => ({ name: x.key, songs: x.n })), topLabels: top(tally(ts, t => t.label), 5).map(x => ({ name: x.key, songs: x.n })),
    genres: top(tally(ts, t => t.genre), 4).map(x => ({ genre: x.key, songs: x.n })),
    released: rel.length ? { oldest: Math.min(...rel), newest: Math.max(...rel), median: median(rel) } : null }; }).filter(r => r.playlists);

// ---- each playlist ----
const byDate = [...lists].filter(l => l.kind !== 'replay-all').sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)));
const seenBefore = new Map();   // artist -> first playlist title (by date)
for (const l of byDate) for (const a of counted(l).flatMap(artistsOf)) if (!seenBefore.has(a)) seenBefore.set(a, l.title);
const perPlaylist = {};
for (const l of lists) {
  const ts = counted(l), A = new Set(ts.flatMap(artistsOf)), rel = ts.map(relYear).filter(Boolean);
  const songs = new Set(l.tracks.map(songKey));
  const shared = lists.filter(o => o !== l).map(o => ({ title: o.title, n: o.tracks.filter(t => songs.has(songKey(t))).length })).filter(o => o.n).sort((a, b) => b.n - a.n).slice(0, 3);
  const firsts = l.kind === 'replay-all' ? [] : [...A].filter(a => seenBefore.get(a) === l.title);
  perPlaylist[l.url] = {
    title: l.title, kind: l.kind, year: l.year, tracks: l.tracks.length, minutes: Math.round(l.tracks.reduce((s, t) => s + (t.durationMs || 0), 0) / 60000), artists: A.size,
    topArtists: top(tally(ts, artistsOf), 5).filter(x => x.n > 1).map(x => ({ name: x.key, songs: x.n })),
    topLabels: top(tally(ts, t => t.label), 5).filter(x => x.n > 1).map(x => ({ name: x.key, songs: x.n })),
    genres: top(tally(ts, t => t.genre), 4).map(x => ({ genre: x.key, songs: x.n })),
    released: rel.length ? { oldest: Math.min(...rel), newest: Math.max(...rel), median: median(rel) } : null,
    sameYear: l.year && rel.length ? round(100 * rel.filter(y => y === l.year).length / rel.length, 0) : null,
    mixed: l.tracks.filter(isMixed).length, firstAppearances: firsts.length, sharedWith: shared
  };
}

const out = {
  about: "Stats on the site owner's Apple Music playlists, worked out from tracklists.json by scripts/build-playlist-stats.mjs.",
  built: new Date().toISOString().slice(0, 10),
  rules: { ...data.rules, genres: 'Apple\'s genres, with Electronica counted as Electronic.', counts: 'Two kinds of playlist. My playlists (views.mine: the ones I made, and my DJ crates) are taste: songs I chose to add. Apple Replay (views.replay) is listening: Apple\'s yearly list of what the owner played most. views.both is everything together. In every view a number counts records (songs) on playlists (a record on three playlists counts three times), not play counts. Words: record = song; LP and EP = album; release = any single, EP or LP. replayYears and longRunners are Replay only; crates and cities are the owner\'s playlists only; madeVsPlayed compares the two.', ages: 'A record\'s age is the playlist\'s year minus the record\'s release year. A playlist\'s year is the year its title names (CITY.NORTHPORT: 2022 counts as 2022, though published 2023.01.05), otherwise the year of its date; Replay by its year; undated playlists (the DJ crates, Replay All Time) are left out. byAge gives the share of songs added at each age: 0 (that year), 1, 2, 3, 4-5, 6-10, 10+ years.', firstAppearances: 'Artists appearing for the first time in that playlist, in date order across all the playlists.' },
  views, replayYears: replayRows, longRunners, madeVsPlayed, crates: crateRows, cities: cityRows, playlists: perPlaylist
};
fs.writeFileSync(path.join(root, 'data/playlist-stats.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`playlist-stats.json: ${totals.tracks} tracks, ${totals.artists} artists, ${totals.labels} labels, ${totals.genres} genres; ${Object.keys(perPlaylist).length} playlists`);
