#!/usr/bin/env node
// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Network Graph.
// Connections (Claude Opus 5.5): build the notebook's network graph as static JSON.
//
//   node scripts/build-graph-claude-opus-5-5.mjs
//
// Reads js/content.js (everything published on the site), data/tracklists.json (the playlists'
// records, artists and labels) and data/connections/claude-opus-5-5/story-links.json (relationships
// that only the writing states, each with its quote). Writes, in data/connections/claude-opus-5-5/:
//   graph.json      the notebook: people, groups, companies, works, writing, projects, places,
//                   and every relationship, each pointing at the entry that supports it.
//   playlists.json  the listening layer: playlists, the artists and labels on them, and the
//                   labels and artists the writing mentions.
// Positions (x, y) are computed here, once, so the map has the same shape on every visit.
// build-md.mjs runs this after it rebuilds index.md.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data/connections/claude-opus-5-5');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/content.js'), 'utf8'), sandbox);
const S = sandbox.window.SITE;
const STORY = JSON.parse(fs.readFileSync(path.join(OUT, 'story-links.json'), 'utf8'));
const TL = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/tracklists.json'), 'utf8'));
const PUB = JSON.parse(fs.readFileSync(path.join(OUT, 'public-links.json'), 'utf8'));
const FIRST = JSON.parse(fs.readFileSync(path.join(OUT, 'firsthand.json'), 'utf8'));

const slug = s => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const strip = s => String(s || '').replace(/<[^>]+>/g, '').replace(/\*/g, '').trim();
const ALIAS = { ...(STORY.aliases || {}), ...(PUB.aliases || {}) };
const canon = n => { n = strip(n).replace(/\s+/g, ' '); return ALIAS[n] || n; };
const KIND_OF = {};
for (const K of [STORY.kinds || {}, PUB.kinds || {}]) for (const [k, list] of Object.entries(K)) for (const n of list) KIND_OF[canon(n)] = k;
const NOT_PEOPLE = new Set(STORY.notPeople || []);

const nodes = new Map(), edges = [], edgeKeys = new Set();
const node = (id, o) => { if (!nodes.has(id)) nodes.set(id, { id, ...o }); else Object.assign(nodes.get(id), Object.fromEntries(Object.entries(o).filter(([, v]) => v != null))); return id; };
const edge = (s, t, label, kind, src, extra = {}) => {
  if (!s || !t || s === t) return;
  const key = s + '|' + t + '|' + label.toLowerCase() + (kind === 'firsthand' || kind === 'public' ? '|' + kind : '');   // my account and a public source are two pieces of evidence
  if (edgeKeys.has(key)) return; edgeKeys.add(key);
  edges.push({ s, t, label, kind, src, ...extra });
};

// ---- The people, groups and companies named in credits ----
// The site owner: the centre of the map. Set OWNER_NAME to your name as your site's credits print it.
const OWNER_NAME = 'Sample Owner';
const OWNER = node('owner', { kind: 'person', label: OWNER_NAME, sub: 'Me' });
const isOwner = n => String(n || '').trim().toLowerCase() === OWNER_NAME.toLowerCase();
const entity = (name, fallback = 'person') => {
  name = canon(name); if (!name || NOT_PEOPLE.has(name) && !isOwner(name)) return null;
  if (isOwner(name)) return OWNER;
  const kind = KIND_OF[name] || fallback;
  return node((kind === 'person' ? 'p:' : kind === 'group' ? 'g:' : kind === 'ai' ? 'ai:' : kind === 'label' ? 'l:' : kind === 'press' ? 'pr:' : kind === 'work' ? 'x:' : kind === 'place' ? 'pl:' : 'c:') + slug(name), { kind, label: name });
};
// "The Reeds & North Pier" is two groups; "Lumen & Vale" is one (listed as a group in the kinds).
const splitNames = s => { s = canon(s); if (KIND_OF[s]) return [s]; return s.split(/\s*(?:,|&| and )\s*/).map(x => x.trim()).filter(Boolean); };

// ---- Works ----
const SECTION_TITLE = { discography: 'Discography', soundtracks: 'Soundtracks & Scores', djMixes: 'DJ Mixes (A&R)', filmography: 'Filmography', art: 'Art', design: 'Art Direction & Design', photography: 'Photography', fashion: 'Fashion' };
const CLUSTER = { discography: 'discography', soundtracks: 'soundtracks', djMixes: 'djmixes', filmography: 'filmography', art: 'design', design: 'design', fashion: 'fashion', photography: 'photography' };
const workId = (sec, title) => 'w:' + sec + ':' + slug(title);
const workIndex = {};   // section -> title -> id
const texts = [];       // [nodeId, text, where] for mentions
for (const [sec, list] of Object.entries(S.works)) {
  if (sec === 'photography') continue;
  for (const e of list) {
    const id = node(workId(sec, e.title), { kind: 'work', label: strip(e.title), sub: [e.type, e.year].filter(Boolean).join(' · '), year: e.year || '', cluster: CLUSTER[sec],
      entry: { page: 'works', section: SECTION_TITLE[sec], title: strip(e.title), id: e.anchor || null } });
    (workIndex[sec] = workIndex[sec] || {})[strip(e.title)] = id;
    { const pic = e.imageOverlay || e.image || (e.gallery && e.gallery[0] && e.gallery[0].src) || (e.titleGallery && e.titleGallery[0] && e.titleGallery[0].src);
      if (pic) { const th = pic.replace(/\/([^/]+)$/, '/thumbs/$1'); nodes.get(id).img = fs.existsSync(path.join(ROOT, th)) ? th : pic; }
      // For the site's photo viewer: the full-size picture(s), captioned the way the site captions them.
      const gal = [...(e.gallery || []), ...(e.titleGallery || [])].filter(g => g.src && !g.video).map(g => ({ src: g.src, cap: strip(g.caption || e.title) }));
      if (gal.length) nodes.get(id).gal = gal;
      else if (e.image || e.imageOverlay) nodes.get(id).gal = [{ src: e.image || e.imageOverlay, cap: [strip(e.title), e.type, e.year].filter(Boolean).join(' · ') }];
      const cr = (e.credits || []).map(strip).filter(Boolean); if (e.director) cr.unshift((e.directorLabel || 'Directed by') + ' ' + e.director); if (cr.length) nodes.get(id).credits = cr; }
    const src = { node: id };
    // Who made it
    if (e.artist) {
      if (/Unknown Artist/.test(e.artist) && (e.alias || '').includes(OWNER_NAME)) edge(OWNER, id, 'as ' + strip(e.artist) + ' ' + strip(e.alias), 'credit', { node: id, quote: strip(e.artist + ' ' + (e.alias || '')) });
      else for (const n of splitNames(e.artist)) { const a = entity(n, KIND_OF[canon(n)] || 'person'); if (a && a !== OWNER) edge(a, id, sec === 'djMixes' ? 'DJ' : e.type === 'Music Video' || e.type === 'Live Performance' || e.type === 'TV' || e.type === 'Documentary' ? 'artist' : 'artist', 'credit', { node: id, quote: strip(e.artist) }); }
    }
    // My role, in my words
    if (e.role) edge(OWNER, id, strip(e.role), 'role', { node: id, quote: strip(e.role) });
    if (e.director) { const d = entity(e.director); edge(d, id, e.directorLabel ? strip(e.directorLabel).replace(/ by$/i, '').toLowerCase() : 'directed', 'credit', { node: id, quote: (e.directorLabel || 'Directed by') + ' ' + e.director }); }
    // Credits: "Photos by Sam Rivera", "Styling – Lee Park, Robin Hale (Ass.)", "Photographer: Casey Moreau"
    for (const c of e.credits || []) {
      const m = String(c).match(/^(.*?)(?:\s+by|:|\s+[-–])\s+(.+)$/i); if (!m) continue;
      let role = m[1].trim(); const verb = /^photo(s|grapher)?$/i.test(role) ? 'photographed' : /^assistant photographer$/i.test(role) ? 'assistant photographer' : role.toLowerCase().replace(/^original /, '');
      for (let n of m[2].split(/\s*,\s*/)) {
        const ass = /\(Ass\.\)/.test(n); n = n.replace(/\(Ass\.\)/, '').trim();
        const p = entity(n); if (p) edge(p, id, ass ? verb + ' (assistant)' : verb, 'credit', { node: id, quote: strip(c) });
      }
    }
    // Notes: a book's author and publisher; "for Lumen & Vale"; "Camera by Jess Tan"; "recorded live … by Ari Novak"
    if (e.note) {
      const parts = e.note.split(' · ');
      if (e.type === 'Book' && parts.length === 2) { edge(entity(parts[0]), id, 'wrote', 'credit', { node: id, quote: e.note }); edge(entity(parts[1], 'company'), id, 'published', 'credit', { node: id, quote: e.note }); }
      else if (sec === 'design' && KIND_OF[canon(e.note)] === 'group') edge(entity(e.note), id, 'designed for', 'credit', { node: id, quote: e.note });
      else if (sec === 'design' && /&/.test(e.note)) for (const n of splitNames(e.note)) { const a = entity(n); if (a && a !== OWNER) edge(a, id, 'artist', 'credit', { node: id, quote: e.note }); }
      else { const bm = e.note.match(/^(.*?)\s+by\s+([A-Z][^,]+?)(?:,|$)/); if (bm) { const what = bm[1].split(/\s+/)[0].toLowerCase(); edge(entity(bm[2]), id, what, 'credit', { node: id, quote: e.note }); } }
    }
    // Photo credits inside a work's pictures
    for (const g of [...(e.gallery || []), ...(e.titleGallery || [])]) {
      const m = (g.caption || '').match(/(?:^|·)\s*Photos? by\s+([^·]+)/i); if (m) edge(entity(m[1]), id, 'photographed', 'credit', { node: id, quote: strip(g.caption) });
    }
    // Press
    if (e.press) {
      for (const f of e.press.features || []) edge(entity(f.name, 'press'), id, 'featured', 'press', { node: id, quote: [f.name, f.detail, f.date].filter(Boolean).join(' · ') });
      for (const [n, d] of e.press.mentions || []) edge(entity(n, 'press'), id, 'wrote about', 'press', { node: id, quote: n + ' · ' + d });
      if (e.press.quote) edge(entity(e.press.quote.by, 'press'), id, 'wrote about', 'press', { node: id, quote: '“' + e.press.quote.text + '”' });
    }
    for (const t of [e.story, e.note, e.press && e.press.quote && e.press.quote.text]) if (t) texts.push([id, strip(t)]);
  }
}
// The same release as a record and as a design: "Tidelines" (Discography) and "Tidelines EP" (Design).
const baseTitle = t => slug(t.replace(/\(feat\.[^)]*\)/i, '').replace(/\b(EP|LP)\b/g, ''));
for (const [dt, did] of Object.entries(workIndex.design || {})) for (const [rt, rid] of Object.entries(workIndex.discography || {}))
  if (baseTitle(dt) === baseTitle(rt)) edge(did, rid, 'artwork for', 'link', { node: did });
// Series: "Night Shift: DJ Saltmarsh, Apr 24, 2020" is part of "Night Shift".
for (const [t, id] of Object.entries(workIndex.djMixes || {})) for (const [t2, id2] of Object.entries(workIndex.djMixes || {}))
  if (t !== t2 && t.startsWith(t2 + ':')) edge(id, id2, 'part of', 'link', { node: id });

// ---- Photography: the places I photographed ----
const PHOTOS = node('w:photography', { kind: 'work', label: 'Photography', sub: S.works.photography.length + ' photos', cluster: 'photography', entry: { page: 'works', section: 'Photography', title: null } });
const placeName = s => strip(s).replace(/,\s*(Germany|France|Spain|Portugal|Sweden|Netherlands|United Kingdom|California|Illinois)$/, '');
const placeCount = {};
for (const p of S.works.photography) if (p.location) { const n = placeName(p.location); placeCount[n] = (placeCount[n] || 0) + 1; }
for (const [n, k] of Object.entries(placeCount)) edge(node('pl:' + slug(n), { kind: 'place', label: n }), PHOTOS, k > 1 ? `photographed here (${k})` : 'photographed here', 'place', { node: PHOTOS });

// ---- Profile ----
// The site's photo section (here called 'Photos'; use your own section's name).
const PHOTO_SECTION = 'Photos';
const YEARS = node('w:years', { kind: 'work', label: PHOTO_SECTION, sub: S.profile.years.photos.length + ' photos of me', cluster: 'profile', entry: { page: 'profile', id: 'profile-years', title: null } });
// Each photo of me is its own node: its picture, who took it, who's in it, where, and any work it shows.
const CONTEXT = fs.existsSync(path.join(OUT, 'context.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'context.json'), 'utf8')) : { photos: {} };
const photoIds = {};
S.profile.years.photos.forEach((p, i) => {
  const title = strip(p.title || 'Photo');
  // A caption that is just my name would read like a second me on the map: say it's a photo.
  const shown = isOwner(title) ? 'Photo: ' + OWNER_NAME + (p.place ? ', ' + strip(p.place) : '') : title.replace(/[.:]$/, '') + (p.year ? ', ' + p.year : '');
  const id = node('ph:' + slug(title) + '-' + (p.year || i), { kind: 'photo', label: shown, sub: [p.detail, p.place].filter(Boolean).map(strip).join(' · '), year: p.year || '', cluster: 'profile',
    img: p.thumb || p.src, credits: [p.credit, p.note].filter(Boolean).map(strip), entry: { page: 'profile', id: 'profile-years', title: null },
    gal: [{ src: p.src, cap: [p.title, p.detail, p.year, p.place, p.credit, p.note].filter(Boolean).map(strip).join(' · ') }] });
  photoIds[title] = id;
  edge(id, YEARS, 'in ' + PHOTO_SECTION, 'link', { node: id }, { hub: true });
  edge(OWNER, id, 'in the photo', 'credit', { node: id }, { hub: true });   // every photo in the photo section is of the owner
  const cap = [p.title, p.detail, p.year, p.place].filter(Boolean).map(strip).join(' · ');
  // Who took it
  const m = (p.credit || '').match(/^(Photo(?: and shirt)? by|Posted by|Directed by|Design by)\s+(.+)$/i);
  if (m && !isOwner(m[2])) {
    const verb = /^Posted/i.test(m[1]) ? 'posted it' : /^Directed/i.test(m[1]) ? 'directed' : /^Design/i.test(m[1]) ? 'designed' : /shirt/i.test(m[1]) ? 'photographed it (and made the shirt)' : 'photographed';
    edge(entity(m[2], /Press|Management/.test(m[2]) ? 'company' : 'person'), id, verb, 'credit', { node: id, quote: strip(p.credit) });
  }
  // Who's in it with me: "With Sam Rivera and a borrowed drum kit", "With Avery Stone of The Reeds", "With @samplehandle"
  const w = (p.detail || '').match(/(?:^|\s)[Ww]ith (.+)$/);   // "With Lee Park" or "Press photo with Robin Hale, …"
  if (w) for (let part of w[1].split(/\s+and\s+|,\s*/)) {
    part = part.trim(); const of = part.match(/^(.+?) of (.+)$/); const who = canon(of ? of[1] : part);
    if (!/^(@|[A-Z])/.test(who)) continue;
    const e = entity(who); edge(e, id, 'in the photo with me', 'credit', { node: id, quote: strip(p.detail) });
    if (of) edge(e, entity(of[2], 'group'), 'of', 'credit', { node: id, quote: strip(p.detail) });
  }
  if (p.place) edge(node('pl:' + slug(placeName(p.place)), { kind: 'place', label: placeName(p.place) }), id, 'taken here', 'place', { node: id, quote: cap });
  for (const t of [p.title, p.detail, p.note]) if (t) texts.push([id, strip(t)]);
  // Titled after a work ("Tidelines", "Lumen & Vale – Low Tide"): a still or photo from it.
  const bare = title.includes(' – ') ? title.split(' – ').slice(1).join(' – ') : title;
  for (const [sec, list] of Object.entries(workIndex)) { if (sec === 'design') continue; const wid = list[bare]; if (wid) edge(id, wid, /video/i.test(p.detail || '') ? 'a still from' : 'a photo from', 'link', { node: id, quote: cap }); }
});
for (const c of S.profile.chapters) {
  const id = node('ch:' + slug(c.title), { kind: 'chapter', label: c.title, sub: c.period, cluster: 'profile', entry: { page: 'profile', title: c.title } });
  edge(OWNER, id, c.period, 'role', { node: id });
  if (c.body) texts.push([id, strip(c.body)]);
}
for (const t of [S.profile.intro, S.profile.body]) if (t) texts.push([OWNER, strip(t)]);

// ---- Words ----
const blogId = b => 'b:' + slug(b.title) + '-' + b.date.replace(/\./g, '');
const blogByHref = {};
for (const b of S.blog) {
  const id = node(blogId(b), { kind: 'writing', label: strip(b.title), sub: [b.kind, b.date.slice(0, 4)].join(' · '), year: b.date.slice(0, 4), cluster: 'words', entry: { page: 'blog', title: strip(b.title), id: b.anchor || null } });
  if (b.href) blogByHref[b.href.replace(/\/$/, '')] = id;
  for (const l of b.links || []) if (l.href) blogByHref[l.href.replace(/\/$/, '')] = blogByHref[l.href.replace(/\/$/, '')] || id;
  if (b.credit) {
    for (const m of b.credit.matchAll(/(By|Written by|between)\s+(.+?)\.(?=\s|$)/g)) for (const n of m[2].split(/\s+and\s+/)) {
      const nm = canon(n); const e = entity(nm, KIND_OF[nm] || 'person');
      edge(e, id, m[1] === 'between' ? 'in conversation' : 'wrote', 'credit', { node: id, quote: strip(b.credit) });
    }
  }
  for (const t of [b.desc, b.sub]) if (t) texts.push([id, strip(t)]);
}

// ---- Tech ----
const techId = n => 't:' + slug(n);
const techByAnchor = {};
for (const g of S.techGroups) {
  if (g.label === 'On This Site') continue;   // a list of what powers the site; the projects are already nodes
  const gid = node('tg:' + slug(g.label), { kind: 'project', label: g.label, sub: 'Technology & Research', cluster: 'tech', entry: { page: 'tech', id: 'sec-' + slug(g.label), title: null } });
  techByAnchor['sec-' + slug(g.label)] = gid;
  if (g.intro) texts.push([gid, strip(g.intro)]);
}
// Owner-specific facts (a company you founded, say) belong in firsthand.json or public-links.json, not in code.
for (const t of S.tech) {
  if (t.group === 'On This Site') continue;
  const id = node(techId(t.name), { kind: 'project', label: strip(t.name), sub: [t.group, (t.when || t.year || '').slice(0, 4)].filter(Boolean).join(' · '), year: (t.when || t.year || '').slice(0, 4), cluster: 'tech', entry: { page: 'tech', title: strip(t.name), id: t.anchor || null } });
  if (t.anchor) techByAnchor[t.anchor] = id;
  const g = 'tg:' + slug(t.group || ''); if (nodes.has(g) && g !== id) edge(id, g, 'part of', 'link', { node: id });
  for (const x of [t.desc, t.note]) if (x) texts.push([id, strip(x)]);
}

// ---- Internal links: every on-site link between entries ----
const anchorTarget = (page, section) => {
  if (techByAnchor[section]) return techByAnchor[section];
  for (const n of nodes.values()) if (n.entry && n.entry.id === section) return n.id;
  if (page === 'works') for (const n of nodes.values()) if (n.entry && n.entry.page === 'works' && n.entry.id === section) return n.id;
  return null;
};
// A link's own words are the label ("Where it started", "Related"), unless they just name the target; then it reads "links to".
const linkEdge = (from, l, quote) => { const to = anchorTarget(l.page, l.section); if (!to) return null;
  let label = quote ? strip(quote).replace(/:.*$/, '').trim() : 'links to'; const tl = nodes.get(to).label;
  if (!quote || (l.text && !l.label)) label = 'mentions'; else if (/\(([^)]+)\)$/.test(label)) label = label.match(/\(([^)]+)\)$/)[1].toLowerCase(); else if (label.includes(tl) || /^(Read|See|Explore)\b/.test(label)) label = 'links to';
  edge(from, to, label, 'link', { node: from, quote: strip(l.label || l.text || '') }); return to; };
for (const [sec, list] of Object.entries(S.works)) for (const e of list) {
  const id = workId(sec, e.title); if (!nodes.has(id)) continue;
  for (const x of e.extraLinks || []) if (x.section) linkEdge(id, x, x.label);
  if (e.jump) linkEdge(id, e.jump, e.jump.lead || 'links to');
  if (e.essay) { const b = blogByHref[e.essay.replace(/\/$/, '')]; if (b) edge(b, id, 'liner notes for', 'link', { node: id, quote: 'Essay (Liner Notes)' }); }
}
for (const b of S.blog) for (const l of b.links || []) if (l.section) linkEdge(blogId(b), l, l.label);
for (const t of S.tech) {
  if (t.group === 'On This Site') continue;
  const id = techId(t.name);
  if (t.jumpLink) linkEdge(id, t.jumpLink, t.jumpLink.label);
  for (const l of [...[].concat(t.noteLinks || []), ...[].concat(t.noteJump || []), ...[].concat(t.descJump || [])]) if (l.section) linkEdge(id, l, l.label || 'mentions');
}
for (const g of S.techGroups) for (const l of g.introLinks || []) if (l.section) linkEdge('tg:' + slug(g.label), l, l.label);

// ---- Relationships stated only in the writing ----
const findEntry = (name, section, page) => {
  if (!name) return null;
  if (section && workIndex[section] && workIndex[section][name]) return workIndex[section][name];
  if (page === 'tech' || !section) { if (nodes.has(techId(name))) return techId(name); if (nodes.has('tg:' + slug(name))) return 'tg:' + slug(name); }
  return null;
};
// Any entry by its title: a work (records before designs), a Words entry, a photo, a project.
const anyEntry = name => {
  if (!name) return null; const t = strip(name);
  for (const sec of ['discography', 'djMixes', 'soundtracks', 'filmography', 'fashion', 'art', 'design']) if (workIndex[sec] && workIndex[sec][t]) return workIndex[sec][t];
  const b = S.blog.find(b => strip(b.title) === t); if (b) return blogId(b);
  if (typeof photoIds !== 'undefined' && photoIds[t]) return photoIds[t];
  for (const n of nodes.values()) if ((n.kind === 'photo' || n.kind === 'chapter') && n.label === t) return n.id;
  return findEntry(t, null, 'tech');
};
const storyRows = [];
for (const r of STORY.links) {
  const from = r.fromIsEntry ? findEntry(r.from, r.fromSection) : (findEntry(r.from, r.fromSection, 'tech') || entity(r.from, KIND_OF[canon(r.from)] || 'person'));
  const to = r.toSection ? findEntry(r.to, r.toSection) : (findEntry(r.to, null, 'tech') || entity(r.to, KIND_OF[canon(r.to)] || 'person'));
  const srcNode = findEntry(r.source.entry, r.source.section, r.source.page);
  if (!from || !to || !srcNode) { console.warn('story link not resolved:', r.from, '→', r.to); continue; }
  edge(from, to, r.verb, 'story', { node: srcNode, quote: r.source.quote });
  storyRows.push(r);
}

// ---- Relationships from public pages (Bandcamp, the bands' and the owner's own profiles, reference sources) ----
// A Profile chapter named after companies ("Northwind Audio & Harbor Media") isn't the companies themselves: a fact that
// names one of them goes to that company's dot (toOrg/fromOrg says which when the wording doesn't), and the chapter
// links to each company it covers. Otherwise "Northwind Audio" the company shows four links and the chapter forty.
const CH_ORGS = PUB.chapterOrgs || {};
const orgFor = (id, verb, explicit) => {
  const n = nodes.get(id); if (!n || n.kind !== 'chapter' || !CH_ORGS[n.label]) return id;
  let pick = explicit && CH_ORGS[n.label].find(o => o.name === explicit), at = 1e9;
  if (!pick) for (const o of CH_ORGS[n.label]) { const m = String(verb).search(new RegExp(o.match)); if (m >= 0 && m < at) { at = m; pick = o; } }
  return pick ? entity(pick.name, 'company') : id;
};
for (const [title, orgs] of Object.entries(CH_ORGS)) { const ch = [...nodes.values()].find(n => n.kind === 'chapter' && n.label === title); if (!ch) { console.warn('chapterOrgs: no chapter', title); continue; }
  for (const o of orgs) edge(ch.id, entity(o.name, 'company'), 'covers my time at', 'link', { node: ch.id }); }
for (const r of PUB.links) {
  let from = r.fromSection ? findEntry(r.from, r.fromSection) : (r.fromEntry && anyEntry(r.fromEntry)) || (r.fromKind ? null : findEntry(r.from, null, 'tech')) || entity(r.from, KIND_OF[canon(r.from)] || r.fromKind || 'person');
  let to = r.toSection ? findEntry(r.to, r.toSection) : (r.toEntry && anyEntry(r.toEntry)) || (r.toKind ? null : findEntry(r.to, null, 'tech')) || entity(r.to, KIND_OF[canon(r.to)] || r.toKind || 'person');
  { const f2 = orgFor(from, r.verb, r.fromOrg), t2 = orgFor(to, r.verb, r.toOrg); if (f2 !== t2) { from = f2; to = t2; } }
  const src = PUB.sources[r.source] || (r.url ? { url: r.url, title: r.title || r.url } : null);
  if (!from || !to || !src) { console.warn('public link not resolved:', r.from, '→', r.to); continue; }
  const onSite = [to, from].find(id => nodes.get(id) && nodes.get(id).entry);
  edge(from, to, r.verb, r.kind || 'public', { node: onSite || null, url: src.url, title: src.title, quote: r.quote, ...(r.also ? { also: { ...PUB.sources[r.also.source], quote: r.also.quote } } : {}) });
}

// ---- At the time / what came later: attach the curated context to its entry (a work first, else the photo) ----
for (const [key, val] of Object.entries(CONTEXT.entries || {})) {
  // A key may be "caption · place" when several photos share a caption ("Self-portrait · At a friend's studio").
  let id = anyEntry(key);
  if (!id && key.includes(' · ')) { const [t, rest] = key.split(' · '); const hit = [...nodes.values()].find(n => n.kind === 'photo' && n.label.startsWith(strip(t)) && (n.sub || '').includes(rest)); id = hit && hit.id; }
  if (!id) { console.warn('context not attached:', key); continue; }
  const n = nodes.get(id); n.context = (n.context || []).concat(val.context || []);
  n.observations = (n.observations || []).concat((val.observations || []).map(o => ({ ...o, text: o.text.replace(/^Interpretation:\s*/i, '') })));
}

// ---- What the owner said firsthand ----
for (const r of FIRST.links) {
  let from = r.fromSection ? findEntry(r.from, r.fromSection) : (r.fromEntry && anyEntry(r.fromEntry)) || (r.fromKind ? null : findEntry(r.from, null, 'tech')) || entity(r.from, KIND_OF[canon(r.from)] || r.fromKind || 'person');
  let to = r.toSection ? findEntry(r.to, r.toSection) : (r.toEntry && anyEntry(r.toEntry)) || (r.toKind ? null : findEntry(r.to, null, 'tech')) || entity(r.to, KIND_OF[canon(r.to)] || r.toKind || 'person');
  { const f2 = orgFor(from, r.verb, r.fromOrg), t2 = orgFor(to, r.verb, r.toOrg); if (f2 !== t2) { from = f2; to = t2; } }
  if (!from || !to) { console.warn('firsthand link not resolved:', r.from, '→', r.to); continue; }
  edge(from, to, r.verb, 'firsthand', { node: r.toSection ? to : null, said: r.said, quote: r.quote });
}

// ---- The listening layer ----
const LAYER = { 'Playlists': 'mine', 'DJ Crates': 'mine', 'Listening': 'replay' };
const labelName = s => { s = String(s || '').replace(/\s+-\s*$/, '').replace(/\s+/g, ' ').trim(); return ALIAS[s] || s; };
const pNodes = new Map(), pEdges = [];
const byLabel0 = new Map(); for (const n of nodes.values()) if (['person', 'group', 'company'].includes(n.kind)) byLabel0.set(n.label.toLowerCase(), n.id);
// An artist or label that's also in the notebook (an artist you worked with, say) keeps its notebook node.
const pnode = (id, o) => { if (o.kind !== 'playlist') { const same = byLabel0.get(o.label.toLowerCase()); if (same) id = same; } if (!pNodes.has(id)) pNodes.set(id, { id, ...o, ...(nodes.get(id) ? { kind: nodes.get(id).kind } : {}) }); return id; };
const plEntry = t => { for (const [arr, page] of [[S.playlists, 'playlists'], [S.djPlaylists, 'playlists'], [S.listenPlaylists, 'playlists']]) if ((arr || []).some(p => p.title === t)) return { page, title: t }; return { page: 'playlists', title: t }; };
for (const pl of TL.playlists) {
  const layer = LAYER[pl.section] || 'mine';
  const pid = pnode('pl:' + slug(pl.title), { kind: 'playlist', label: pl.title, sub: pl.section === 'Listening' ? 'Apple Music Replay' : pl.section === 'DJ Crates' ? 'DJ Crate' : 'Playlist', layer, entry: plEntry(pl.title) });
  const byArtist = {}, byLabel = {};
  for (const t of pl.tracks || []) {
    const rec = `${t.title} (${t.artist})`;
    for (const a of t.artists || [{ name: t.artist }]) (byArtist[a.name] = byArtist[a.name] || []).push(t.title);
    const L = labelName(t.label); if (L) (byLabel[L] = byLabel[L] || []).push(rec);
  }
  for (const [a, recs] of Object.entries(byArtist)) { const id = pnode('a:' + slug(a), { kind: 'artist', label: a }); pEdges.push({ s: id, t: pid, label: recs.length > 1 ? `${recs.length} records on` : 'a record on', kind: 'listening', layer, records: recs.slice(0, 6) }); }
  for (const [L, recs] of Object.entries(byLabel)) { const id = pnode('l:' + slug(L), { kind: 'label', label: L }); pEdges.push({ s: id, t: pid, label: `℗ label of ${recs.length} record${recs.length > 1 ? 's' : ''} on`, kind: 'catalog', layer, records: recs.slice(0, 6) }); }
}

// ---- Mentions: a name that appears in my writing, linked to the entry that says it ----
// Only names already in the graph (from credits or the playlists), whole words, exact case.
const candidates = new Map();
for (const n of nodes.values()) if (['person', 'group', 'company', 'ai', 'press'].includes(n.kind) && n.id !== OWNER) candidates.set(n.label, n.id);
for (const n of pNodes.values()) if ((n.kind === 'label' || n.kind === 'artist') && !candidates.has(n.label)) candidates.set(n.label, n.id);
for (const [alias, target] of Object.entries(PUB.mentionAliases || {})) { const n = [...nodes.values()].find(n => n.label === target); if (n) candidates.set(alias, n.id); }
const STOP = new Set(STORY.mentionStop || []);
const LABELS = [...new Set([...nodes.values()].map(n => n.label))];
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mentions = [];
for (const [name, id] of candidates) {
  if (name.length < 4 || STOP.has(name) || /^@/.test(name)) continue;
  const re = new RegExp('(^|[^\\p{L}])' + esc(name) + '(?![\\p{L}])', 'gu');
  // "Apple" inside "Apple Music" is a mention of Apple Music: skip a hit that starts a longer name in the graph.
  const longer = LABELS.filter(l => l !== name && l.startsWith(name + ' '));
  for (const [where, text] of texts) {
    const hit = [...text.matchAll(re)].find(m => { const at = m.index + m[1].length; return !longer.some(l => text.startsWith(l, at)); });
    if (!hit) continue;
    if (edges.some(e => (e.s === id && e.t === where) || (e.t === id && e.s === where))) continue;   // already credited there
    const i = hit.index + hit[1].length, a = Math.max(0, text.lastIndexOf('.', i) + 1), b = text.indexOf('.', i + name.length);
    const quote = text.slice(a, b < 0 ? undefined : b + 1).trim().slice(0, 240);
    mentions.push({ s: where, t: id, label: 'mentions', kind: 'mention', src: { node: where, quote } });
  }
}
// A mention of a playlist label or artist pulls that node into the notebook graph.
for (const m of mentions) { if (pNodes.has(m.t) && !nodes.has(m.t)) nodes.set(m.t, { ...pNodes.get(m.t), alsoListening: true }); edge(m.s, m.t, m.label, m.kind, m.src); }
for (const n of nodes.values()) if (pNodes.has(n.id)) n.alsoListening = true;

// Where the writing states a relationship, that line replaces the bare link or mention between the same two.
{ const told = new Set(edges.filter(e => e.kind === 'story').flatMap(e => [e.s + '|' + e.t, e.t + '|' + e.s]));
  for (let i = edges.length - 1; i >= 0; i--) if ((edges[i].kind === 'link' || edges[i].kind === 'mention') && told.has(edges[i].s + '|' + edges[i].t)) edges.splice(i, 1); }

// Two nodes with one name (a company and its branding entry; a record and its cover design) get the section added.
{ const SHORT = { 'Art Direction & Design': 'Design', 'DJ Mixes (A&R)': 'DJ Mix', 'Soundtracks & Scores': 'Soundtrack' };
  const byName = {}; for (const n of nodes.values()) (byName[n.label] = byName[n.label] || []).push(n);
  for (const list of Object.values(byName)) if (list.length > 1) for (const n of list) if (n.kind === 'work' && n.entry && n.entry.section) n.label = n.label + ' · ' + (SHORT[n.entry.section] || n.entry.section); }

// ---- Layout ----
let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const CLUSTERS = [
  { id: 'discography', label: 'Discography' }, { id: 'soundtracks', label: 'Soundtracks & Scores' }, { id: 'filmography', label: 'Filmography' },
  { id: 'fashion', label: 'Fashion' }, { id: 'design', label: 'Art & Design' }, { id: 'photography', label: 'Photography' },
  { id: 'profile', label: 'Profile' }, { id: 'tech', label: 'Technology & Research' }, { id: 'words', label: 'Words' }, { id: 'djmixes', label: 'DJ Mixes (A&R)' },
];
CLUSTERS.forEach((c, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / CLUSTERS.length; c.x = Math.cos(a) * 520; c.y = Math.sin(a) * 400; });
const CL = Object.fromEntries(CLUSTERS.map(c => [c.id, c]));
const N = [...nodes.values()];
for (const n of N) { const c = CL[n.cluster]; n.x = (c ? c.x : 0) + (rand() - 0.5) * 200; n.y = (c ? c.y : 0) + (rand() - 0.5) * 200; n.vx = 0; n.vy = 0; }
const P = nodes.get(OWNER); P.x = 0; P.y = 0;
const idx = new Map(N.map((n, i) => [n.id, i]));
const springs = edges.filter(e => e.s !== OWNER && e.t !== OWNER && idx.has(e.s) && idx.has(e.t));
for (let it = 0; it < 420; it++) {
  const cool = 1 - it / 420;
  for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
    const a = N[i], b = N[j]; let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy || 0.01; if (d2 > 90000) continue;
    const f = 900 / d2; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
  }
  for (const e of springs) { const a = N[idx.get(e.s)], b = N[idx.get(e.t)]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1; const f = (d - 60) * 0.02; a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f; }
  for (const n of N) { const c = CL[n.cluster]; if (c) { n.vx += (c.x - n.x) * 0.02; n.vy += (c.y - n.y) * 0.02; } else { n.vx -= n.x * 0.002; n.vy -= n.y * 0.002; } }
  for (const n of N) { if (n.id === OWNER) continue; n.vx *= 0.6; n.vy *= 0.6; const v = Math.hypot(n.vx, n.vy), m = 30 * cool + 1; if (v > m) { n.vx *= m / v; n.vy *= m / v; } n.x += n.vx; n.y += n.vy; }
}
// The listening layer sits outside the notebook, each name near the playlists it's on.
const PL = [...pNodes.values()].filter(n => n.kind === 'playlist');
PL.forEach((p, i) => { const a = -Math.PI / 2 + (i + 0.5) * 2 * Math.PI / PL.length; p.x = Math.cos(a) * 900; p.y = Math.sin(a) * 720; });
const pAdj = {}; for (const e of pEdges) (pAdj[e.s] = pAdj[e.s] || []).push(e.t);
for (const n of pNodes.values()) {
  if (n.kind === 'playlist') continue;
  const inNotebook = nodes.get(n.id); if (inNotebook) { n.x = inNotebook.x; n.y = inNotebook.y; continue; }
  const ps = (pAdj[n.id] || []).map(id => pNodes.get(id)); const cx = ps.reduce((s, p) => s + p.x, 0) / ps.length, cy = ps.reduce((s, p) => s + p.y, 0) / ps.length;
  const r = 1 + (rand() * 0.16 + 0.04); n.x = cx * r + (rand() - 0.5) * 60; n.y = cy * r + (rand() - 0.5) * 60;
}

// ---- Write ----
const round = n => Math.round(n);
const deg = {}, wt = {}; for (const e of edges) { deg[e.s] = (deg[e.s] || 0) + 1; deg[e.t] = (deg[e.t] || 0) + 1; if (!['place', 'press', 'mention'].includes(e.kind) && !e.hub && e.s !== OWNER && e.t !== OWNER) { wt[e.s] = (wt[e.s] || 0) + 1; wt[e.t] = (wt[e.t] || 0) + 1; } }
const outNodes = N.map(({ vx, vy, ...n }) => ({ ...n, x: round(n.x), y: round(n.y), degree: deg[n.id] || 0, weight: wt[n.id] || 0 }));
const pdeg = {}; for (const e of pEdges) { pdeg[e.s] = (pdeg[e.s] || 0) + 1; pdeg[e.t] = (pdeg[e.t] || 0) + 1; }
const built = new Date().toISOString().slice(0, 10);
const howToRead = 'Each edge reads "s — label → t". kind says where it comes from: role (my own role on a work, in the site\'s words), credit (a credit printed on the entry), press, link (an on-site link between entries), story (a relationship stated only in the writing; see story-links.json), public (from a public page outside the site, e.g. a linked Bandcamp page; src.url and src.quote; see public-links.json), firsthand (the owner\'s own account, src.said is the date; see firsthand.json), mention (a name that appears in an entry\'s text), place (where photos were taken). src.node is the entry that supports the edge; src.quote is its wording. entry tells you where a node lives on the site (page, section, title).';
fs.writeFileSync(path.join(OUT, 'graph.json'), JSON.stringify({
  about: 'The network graph of ' + OWNER_NAME + '\'s site, derived from the published site. Built by Claude Opus 5.5.',
  built, model: 'Claude Opus 5.5', howToRead, clusters: CLUSTERS.map(c => ({ ...c, x: round(c.x), y: round(c.y) })), nodes: outNodes, edges,
}, null, 0));
fs.writeFileSync(path.join(OUT, 'playlists.json'), JSON.stringify({
  about: 'The listening layer: the owner\'s playlists and DJ crates (layer "mine") and Apple Music Replay (layer "replay"), with each artist and label on them. A catalog edge is the label printed on the album (℗ line), not a claim about the owner; a listening edge says an artist\'s records are on that playlist.',
  built, model: 'Claude Opus 5.5', nodes: [...pNodes.values()].map(n => ({ ...n, x: round(n.x), y: round(n.y), degree: pdeg[n.id] || 0 })), edges: pEdges,
}));
const count = k => edges.filter(e => e.kind === k).length;
console.log(`graph: ${outNodes.length} nodes, ${edges.length} edges (role ${count('role')}, credit ${count('credit')}, press ${count('press')}, link ${count('link')}, story ${count('story')}, public ${count('public')}, firsthand ${count('firsthand')}, mention ${count('mention')}, place ${count('place')}); listening: ${pNodes.size} nodes, ${pEdges.length} edges`);
