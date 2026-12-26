// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Network Graph.
/*! Icon notices for the adapted Network Graph glyphs. Retain with copies.

https://cdn.jsdelivr.net/npm/lucide-static@0.468.0/LICENSE
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

https://cdn.jsdelivr.net/npm/feather-icons@4.29.2/LICENSE
The MIT License (MIT)

Copyright (c) 2013-2023 Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Connections, the view built by Claude Opus 5.5.
// Use NetworkGraph.install() with JSON or NetworkGraph.mount() for a notebook integration.
// Built by scripts/build-graph-claude-opus-5-5.mjs from js/content.js and its source files.
//
// One continuous map. The layout never moves; the camera does. Hover (or keyboard focus) brings an
// item and its connections forward. A click glides to it and keeps the line you followed lit.
// Back restores the previous selection, position and zoom. Labels settle when you stop moving.
(function () {
  const BASE = 'data/connections/claude-opus-5-5/';
  const NS = 'http://www.w3.org/2000/svg';
  const KIND_NAME = { person: 'Person', group: 'Group', company: 'Company', ai: 'AI', press: 'Press', work: 'Work', writing: 'Words', project: 'Tech', chapter: 'Profile', photo: 'Photo', place: 'Place', playlist: 'Playlist', artist: 'Artist', label: 'Label' };
  const PAGE_NAME = { works: 'Works', blog: 'Words', tech: 'Tech', playlists: 'Playlists', profile: 'Profile' };
  const GROUPS = [
    ['role', 'My role'], ['credit', 'Credits'], ['story', 'From the writing'], ['firsthand', 'From me (firsthand)'], ['public', 'From public sources'],
    ['link', 'Links on the site'], ['mention', 'Mentions in my writing'], ['press', 'Press'], ['place', 'Places'],
    ['catalog', 'Catalog credits (℗ line on the album)'], ['listening', 'On my playlists'],
  ];
  const LAYERS = [['off', 'Off'], ['mine', 'My playlists'], ['replay', 'Apple Music Replay'], ['both', 'Both']];
  // Object types, as in an ontology explorer: each can be switched off.
  const TYPES = [['people', 'People', ['person', 'ai']], ['groups', 'Groups', ['group']], ['companies', 'Companies', ['company', 'chapter']], ['labels', 'Labels', ['label']],
    ['press', 'Press', ['press']], ['works', 'Works', ['work']], ['words', 'Words', ['writing']], ['tech', 'Tech', ['project']], ['photos', 'Photos', ['photo']], ['places', 'Places', ['place']], ['artists', 'Artists', ['artist']]];   // Artists: names from the playlists
  const TYPE_OF = {}; for (const [id, , kinds] of TYPES) for (const k of kinds) TYPE_OF[k] = id;
  // Lucide-style glyphs (24-unit grid) for each object type; works by section.
  const IC = {
    person: '<circle cx="12" cy="8" r="4"/><path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/>',
    group: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    company: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
    chapter: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    label: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1"/>',
    press: '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8z"/>',
    ai: '<path d="M12 8V4H8"/><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
    artist: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
    writing: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M16 13H8M16 17H8M10 9H8"/>',
    project: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>',
    photo: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    place: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    playlist: '<path d="M21 15V6M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM12 12H3M16 6H3M12 18H3"/>',
    record: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2"/>',
    film: '<rect x="2" y="2" width="20" height="20" rx="2"/><path d="M7 2v20M17 2v20M2 12h20M2 7h5M2 17h5M17 17h5M17 7h5"/>',
    fashion: '<path d="M20.4 3.5 16 2a4 4 0 0 1-8 0L3.6 3.5a2 2 0 0 0-1.3 2.2l.6 3.5a1 1 0 0 0 1 .8H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.2a1 1 0 0 0 1-.8l.6-3.5a2 2 0 0 0-1.4-2.2z"/>',
    design: '<path d="m12 19 7-7 3 3-7 7-3-3z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="m2 2 7.6 7.6"/><circle cx="11" cy="11" r="2"/>',
  };
  const iconOf = n => n.kind !== 'work' ? IC[n.kind] : ({ filmography: IC.film, fashion: IC.fashion, design: IC.design, profile: IC.photo, photography: IC.photo }[n.cluster] || IC.record);
  const yearOf = n => { const m = String(n.year || '').match(/\d{4}/); return m ? +m[0] : null; };
  const norm = s => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const el = (tag, attrs = {}, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = () => window.innerWidth < 900;

  let G, P = null, root, svg, cam, gClusters, gEdges, gSel, gNodes, panel, trailEl, searchEl, resultsEl, layerBox;
  const byId = new Map(), adj = new Map(), gOf = new Map();
  const state = { focus: null, prev: null, hover: null, layer: 'off', trail: [], off: new Set(), decades: new Set(), year: null, tab: 'links' };
  let history = [], view = { x: 0, y: 0, k: 1 }, home = null;

  const CSS = `
  .cxo-bar { display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: center; justify-content: space-between; margin: 0 0 14px; }
  .cxo-search { position: relative; flex: 1 1 260px; max-width: 420px; }
  .cxo-search input { width: 100%; box-sizing: border-box; font: calc(13px * var(--ts, 1))/1.4 var(--font-mono, monospace); letter-spacing: .02em; color: var(--fg-heading, #181818); background: transparent; border: 1px solid var(--border, #ddd); border-radius: 2px; padding: 8px 10px; }
  .cxo-search input:focus { outline: none; border-color: var(--fg-muted, #555); }
  .cxo-results { position: absolute; z-index: 30; left: 0; right: 0; top: calc(100% + 4px); margin: 0; padding: 4px 0; list-style: none; background: var(--bg, #fff); border: 1px solid var(--border, #ddd); max-height: 320px; overflow: auto; }
  .cxo-results li { padding: 6px 10px; cursor: pointer; font-size: calc(13px * var(--ts, 1)); line-height: 1.4; color: var(--fg-heading, #181818); display: flex; justify-content: space-between; gap: 12px; }
  .cxo-results li small { font: calc(10.5px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .06em; text-transform: uppercase; color: var(--fg-faint, #666); white-space: nowrap; }
  .cxo-results li[aria-selected="true"], .cxo-results li:hover { background: color-mix(in srgb, var(--fg-heading, #181818) 7%, transparent); }
  .cxo-layer { display: flex; align-items: center; gap: 10px; }
  .cxo-stage { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 28px; align-items: start; }
  .cxo-map { position: relative; border: 1px solid var(--border, #ddd); height: min(72vh, 760px); overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; }
  .cxo-map svg { width: 100%; height: 100%; display: block; cursor: grab; }
  .cxo-map svg.is-dragging { cursor: grabbing; }
  .cxo-tools { position: absolute; right: 8px; top: 8px; display: flex; gap: 4px; z-index: 2; }
  .cxo-btn { font: calc(11px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .06em; color: var(--fg-muted, #555); background: var(--bg, #fff); border: 1px solid var(--border, #ddd); border-radius: 2px; padding: 5px 9px; cursor: pointer; }
  .cxo-btn:hover:not(:disabled) { color: var(--fg-heading, #181818); }
  .cxo-btn:disabled { opacity: .35; cursor: default; }
  .cxo.has-sel .cxo-hint { display: none; }
  .cxo-hint { position: absolute; left: 10px; bottom: 8px; font: calc(10.5px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .06em; color: var(--fg-faint, #666); pointer-events: none; }
  .cxo-cl { font-family: var(--font-serif, serif); font-style: italic; fill: var(--fg-heading, #181818); opacity: .32; text-anchor: middle; pointer-events: none; transition: opacity 200ms; }
  .cxo-e { stroke: var(--fg-heading, #181818); stroke-opacity: .12; stroke-width: 1; vector-effect: non-scaling-stroke; transition: stroke-opacity 200ms; }
  .cxo-e.k-mention { stroke-dasharray: 2 3; } .cxo-e.k-public { stroke-dasharray: 6 2; }
  .cxo-e.k-catalog, .cxo-e.k-listening { stroke-dasharray: 5 4; stroke-opacity: .07; }
  .cxo-e.k-press, .cxo-e.k-place, .cxo-e.hub { stroke-opacity: .035; }
  .cxo-n { cursor: pointer; transition: opacity 200ms; }
  .cxo-n .dot { fill: var(--fg-heading, #181818); stroke: var(--fg-heading, #181818); stroke-width: 1.2; vector-effect: non-scaling-stroke; }
  .cxo-n.t-person .dot, .cxo-n.t-ai .dot, .cxo-n.t-artist .dot, .cxo-n.t-group .dot, .cxo-n.t-company .dot, .cxo-n.t-label .dot, .cxo-n.t-photo .dot { fill: var(--bg, #fff); }
  .cxo-n.t-press .dot, .cxo-n.t-place .dot { fill: var(--fg-faint, #666); stroke: none; }
  .cxo-n.t-playlist .dot { fill: var(--bg, #fff); stroke-dasharray: 2 2; }
  .cxo-n .hit { fill: transparent; stroke: none; }
  .cxo-n .badge { display: none; } .cxo-n.is-hot .badge { display: block; } .cxo-n.is-hot .dot { opacity: 0; }
  .cxo-n .badge circle { fill: var(--bg, #fff); stroke: var(--fg-heading, #181818); stroke-width: 1.2; vector-effect: non-scaling-stroke; }
  .cxo-n .badge .ico { fill: none; stroke: var(--fg-heading, #181818); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .cxo-n.t-work.is-hot .badge circle { fill: var(--fg-heading, #181818); } .cxo-n.t-work.is-hot .badge .ico { stroke: var(--bg, #fff); }
  .cxo-n.is-focus .badge { transform: scale(1.24); } .cxo-n.is-focus .badge circle { stroke-width: 2.4; }
  .cxo-n.is-prev .badge circle { stroke-width: 2.2; }
  .cxo { min-width: 0; max-width: 100%; }   /* never wider than the screen: on a phone the chip row scrolls inside it */
  .cxo-types { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; align-items: center; min-width: 0; max-width: 100%; }
  .cxo-types .pi-filter-label { margin-right: 4px; }
  @media (max-width: 899px) { .cxo-types { width: 0; min-width: 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; padding-bottom: 2px; } .cxo-types::-webkit-scrollbar { display: none; } .cxo-chip { flex: none; } }
  .cxo-chip { display: inline-flex; align-items: center; gap: 6px; font: calc(11px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .04em; color: var(--fg-heading, #181818); background: var(--bg, #fff); border: 1px solid var(--border, #ddd); border-radius: 999px; padding: 4px 10px 4px 7px; cursor: pointer; }
  .cxo-chip svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .cxo-chip small { color: var(--fg-faint, #666); font-size: calc(10.5px * var(--ts, 1)); }
  .cxo-chip[aria-pressed="false"] { color: var(--fg-faint, #666); border-style: dashed; } .cxo-chip[aria-pressed="false"] svg { opacity: .5; }
  .cxo-time { position: relative; margin: 14px 0 0; user-select: none; -webkit-user-select: none; }
  .cxo-decades { margin-bottom: 8px; }
  @media (max-width: 899px) { .cxo-types.cxo-decades { width: auto; flex-wrap: wrap; overflow: visible; } }   /* only five: they fit on two lines, no sideways scroll */
  .cxo-hist { width: 100%; height: 40px; display: block; }
  .cxo-hist .yr { cursor: pointer; } .cxo-hist .hit { fill: transparent; }
  .cxo-hist .bar { fill: var(--fg-heading, #181818); opacity: .5; transition: opacity 150ms; }
  .cxo-hist .yr:hover .bar { opacity: .85; } .cxo-hist .yr.out .bar { opacity: .12; } .cxo-hist .yr.is-on .bar { opacity: 1; }
  .cxo-hist line.dec { stroke: var(--border, #ddd); stroke-width: 1; }
  .cxo-hist text { font: calc(9.5px * var(--ts, 1)) var(--font-mono, monospace); fill: var(--fg-faint, #666); }
  .cxo-time-lbl { display: flex; justify-content: space-between; gap: 12px; font: calc(10.5px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .04em; color: var(--fg-faint, #666); margin-top: 2px; }
  .cxo-time-lbl button { font: inherit; color: var(--fg-muted, #555); background: none; border: 0; padding: 0; cursor: pointer; }
  .cxo-tabs { display: flex; gap: 0; border-bottom: 1px solid var(--border, #ddd); margin: 16px 0 4px; }
  .cxo-tabs button { font: calc(11px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .06em; text-transform: uppercase; color: var(--fg-faint, #666); background: none; border: 0; border-bottom: 2px solid transparent; padding: 8px 12px 7px; margin-bottom: -1px; cursor: pointer; }
  .cxo-tabs button[aria-selected="true"] { color: var(--fg-heading, #181818); border-bottom-color: var(--fg-heading, #181818); }
  .cxo-props { display: grid; grid-template-columns: max-content 1fr; gap: 7px 16px; margin: 12px 0 0; font-size: calc(13.5px * var(--ts, 1)); }
  .cxo-props dt { font: calc(10.5px * var(--ts, 1))/1.9 var(--font-mono, monospace); letter-spacing: .06em; text-transform: uppercase; color: var(--fg-faint, #666); }
  .cxo-props dd { margin: 0; color: var(--fg-heading, #181818); line-height: 1.5; } .cxo-props dd code { font: calc(11.5px * var(--ts, 1)) var(--font-mono, monospace); color: var(--fg-muted, #555); }
  .cxo-srcs { list-style: none; margin: 12px 0 0; padding: 0; } .cxo-srcs li { padding: 7px 0; border-top: 1px solid var(--border, #ddd); font-size: calc(13.5px * var(--ts, 1)); line-height: 1.45; }
  .cxo-srcs li:first-child { border-top: 0; } .cxo-srcs a { color: var(--fg-heading, #181818); text-decoration: none; } .cxo-srcs a:hover { opacity: .55; }
  .cxo-srcs small { display: block; font: calc(11px * var(--ts, 1)) var(--font-mono, monospace); color: var(--fg-faint, #666); }
  .cxo-kindchip { display: inline-flex; align-items: center; gap: 6px; } .cxo-kindchip svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .cxo-n .lbl { font: calc(10px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .02em; fill: var(--fg-muted, #555); paint-order: stroke; stroke: var(--bg, #fff); stroke-width: 3px; stroke-linejoin: round; pointer-events: none; display: none; }
  .cxo-n.lbl-on .lbl { display: block; }
  .cxo-n:focus { outline: none; } .cxo-n:focus-visible .dot { stroke-width: 3; }
  .cxo.has-sel .cxo-n { opacity: .12; } .cxo.has-sel .cxo-n.is-hot { opacity: 1; }
  .cxo.has-sel .cxo-e { stroke-opacity: .025; } .cxo.has-sel .cxo-cl { opacity: .1; }
  .cxo-n.is-hot .lbl { fill: var(--fg-heading, #181818); font-size: calc(11px * var(--ts, 1)); }
  .cxo-n.is-focus .dot { stroke-width: 2.6; } .cxo-n.is-focus .lbl { font: italic calc(15px * var(--ts, 1)) var(--font-serif, serif); letter-spacing: 0; }
  .cxo-n.is-prev .dot { stroke-width: 2; }
  .cxo-sel line { stroke: var(--fg-heading, #181818); stroke-opacity: .5; stroke-width: 1; vector-effect: non-scaling-stroke; }
  .cxo-sel line.k-mention { stroke-dasharray: 2 3; } .cxo-sel line.k-public { stroke-dasharray: 6 2; } .cxo-sel line.k-catalog, .cxo-sel line.k-listening { stroke-dasharray: 5 4; }
  .cxo-sel line.is-path { stroke-opacity: .95; stroke-width: 2.2; }
  .cxo-sel text { font-family: var(--font-mono, monospace); letter-spacing: .02em; fill: var(--fg-muted, #555); text-anchor: middle; paint-order: stroke; stroke: var(--bg, #fff); stroke-linejoin: round; pointer-events: none; display: none; }
  .cxo-sel text.lbl-on { display: block; } .cxo-sel text.is-path { fill: var(--fg-heading, #181818); }
  .cxo-panel { font-size: calc(14px * var(--ts, 1)); }
  .cxo-head { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; }
  .cxo-trail { font: calc(11px * var(--ts, 1))/1.7 var(--font-mono, monospace); letter-spacing: .04em; color: var(--fg-faint, #666); flex: 1; min-width: 0; }
  .cxo-trail button { font: inherit; letter-spacing: inherit; color: var(--fg-muted, #555); background: none; border: 0; padding: 0; cursor: pointer; }
  .cxo-trail button:hover { color: var(--fg-heading, #181818); } .cxo-trail .sep { margin: 0 6px; }
  .cxo-kind { font: calc(10.5px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .08em; text-transform: uppercase; color: var(--fg-faint, #666); margin: 0 0 4px; }
  .cxo-name { font-family: var(--font-serif, serif); font-style: italic; font-weight: 400; font-size: calc(30px * var(--ts, 1)); line-height: 1.1; letter-spacing: -.01em; color: var(--fg-heading, #181818); margin: 0 0 6px; }
  .cxo-sub { font: calc(12px * var(--ts, 1))/1.6 var(--font-mono, monospace); color: var(--fg-muted, #555); margin: 0 0 10px; }
  .cxo-came { font: calc(12px * var(--ts, 1))/1.6 var(--font-mono, monospace); color: var(--fg-muted, #555); margin: 0 0 12px; }
  .cxo-came b { font-weight: 400; color: var(--fg-heading, #181818); }
  .cxo-fig { margin: 4px 0 12px; display: flex; gap: 12px; align-items: flex-start; }
  .cxo-fig a.pic-link { display: block; cursor: zoom-in; } .cxo-fig img { width: 96px; height: auto; max-height: 128px; object-fit: cover; display: block; background: var(--surface-2, #f4f4f3); }
  .cxo-fig figcaption, .cxo-credits { font: calc(11.5px * var(--ts, 1))/1.6 var(--font-mono, monospace); color: var(--fg-muted, #555); margin: 0; }
  .cxo-open { margin: 0 0 18px; }
  .cxo-ctx { margin: 14px 0 6px; }
  .cxo-ctx p { margin: 0 0 8px; color: var(--fg-muted, #555); line-height: 1.5; font-size: calc(13.5px * var(--ts, 1)); }
  .cxo-ctx .cxo-obs { font-style: italic; }
  .cxo-gh { font: calc(10.5px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .08em; text-transform: uppercase; color: var(--fg-faint, #666); margin: 20px 0 8px; }
  .cxo-list { list-style: none; margin: 0; padding: 0; }
  .cxo-list li { padding: 7px 0; border-top: 1px solid var(--border, #ddd); line-height: 1.45; }
  .cxo-list li:first-child { border-top: 0; }
  .cxo-verb { color: var(--fg-muted, #555); }
  .cxo-follow { font: inherit; color: var(--fg-heading, #181818); background: none; border: 0; padding: 0; cursor: pointer; text-align: left; }
  .cxo-follow:hover, .cxo-follow:focus-visible { opacity: .55; }
  .cxo-via { display: block; font: calc(11px * var(--ts, 1))/1.6 var(--font-mono, monospace); color: var(--fg-faint, #666); margin-top: 2px; }
  .cxo-via a { color: var(--fg-muted, #555); text-decoration: none; } .cxo-via a:hover { color: var(--fg-heading, #181818); }
  .cxo-q { display: block; font-style: italic; color: var(--fg-muted, #555); font-size: calc(13px * var(--ts, 1)); margin-top: 2px; }
  .cxo-more { font: calc(11px * var(--ts, 1)) var(--font-mono, monospace); color: var(--fg-muted, #555); background: none; border: 0; padding: 6px 0 0; cursor: pointer; }
  .cxo-intro p { color: var(--fg-muted, #555); line-height: 1.6; margin: 0 0 12px; }
  .cxo-intro .cxo-try button { font: inherit; color: var(--fg-heading, #181818); background: none; border: 0; padding: 0; cursor: pointer; }
  .cxo-intro .cxo-try button:hover { opacity: .55; }
  .cxo-legend { display: flex; flex-wrap: wrap; gap: 8px 20px; margin: 14px 0 0; font: calc(10.5px * var(--ts, 1)) var(--font-mono, monospace); letter-spacing: .04em; color: var(--fg-faint, #666); }
  .cxo-legend span { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
  .cxo-legend svg { width: 28px; height: 6px; flex: none; } .cxo-legend line { stroke: var(--fg-muted, #555); stroke-width: 1.4; }
  .cxo-chip svg.shape { width: 11px; height: 11px; stroke-width: 1.2; }
  .cxo-chip svg.shape .f { fill: currentColor; } .cxo-chip svg.shape .faint { fill: currentColor; stroke: none; opacity: .5; }
  .cxo-flash { outline: 1px solid var(--fg-muted, #555); outline-offset: 8px; transition: outline-color 1.2s; }
  .cxo-sheet-bar { display: none; }
  @media (max-width: 899px) {
    .cxo-stage { grid-template-columns: minmax(0, 1fr); }
    .cxo-map { height: 50svh; }
    /* The page wrapper is its own layer (z-index 1), and the footer's layer comes after it, so lift the wrapper while the
       sheet is up, or the footer paints over the sheet. (The top bar, at 50, stays above.) */
    .cx-wrap:has(.cxo.has-focus) { z-index: 3; }
    .cxo.has-focus .cxo-panel { position: fixed; z-index: 40; left: 0; right: 0; bottom: 0; max-height: 42svh; overflow: auto; overscroll-behavior: contain;
      transition: transform 260ms ease;
      background: var(--bg, #fff); border-top: 1px solid var(--border, #ddd); padding: 0 20px 24px; box-shadow: 0 -8px 24px color-mix(in srgb, var(--fg-heading, #181818) 8%, transparent); }
    .cxo.has-focus .cxo-sheet-bar { display: flex; position: sticky; top: 0; background: var(--bg, #fff); justify-content: center; padding: 8px 0 6px; margin: 0 -20px 6px; }
    .cxo-sheet-bar button { width: 44px; height: 5px; border-radius: 3px; border: 0; background: var(--border, #ddd); cursor: pointer; padding: 0; }
    .cxo.has-focus.sheet-low .cxo-panel { max-height: 112px; overflow: hidden; }
    /* Scrolled past the map (the years, the note, the footer): the sheet slides away, and comes back with the map. */
    .cxo.has-focus.map-away .cxo-panel { transform: translateY(105%); pointer-events: none; box-shadow: none; }
    .cxo.has-focus .cxo-name { font-size: calc(24px * var(--ts, 1)); }
  }`;

  // ---------- data ----------
  async function load(graph) {
    if (G) return;
    G = graph ?? await fetch(BASE + 'graph.json', { cache: 'no-cache' }).then(r => r.json());
    for (const n of G.nodes) byId.set(n.id, n);
    for (const e of G.edges) addAdj(e);
  }
  function addAdj(e) { for (const [a, b] of [[e.s, e.t], [e.t, e.s]]) { if (!adj.has(a)) adj.set(a, []); adj.get(a).push({ e, other: b }); } }
  async function loadPlaylists() {
    if (P) return;
    P = await fetch(BASE + 'playlists.json', { cache: 'no-cache' }).then(r => r.json());
    for (const n of P.nodes) if (!byId.has(n.id)) byId.set(n.id, { ...n, listeningOnly: true }); else byId.get(n.id).hasListening = true;
    for (const e of P.edges) addAdj(e);
    drawAll();
  }
  const layerOn = e => !e.layer || state.layer === 'both' || state.layer === e.layer;
  // Type and time filters: an object passes if its type is on and it falls in the brushed years
  // (an undated object passes if it touches something dated in that span).
  const typeOn = n => !TYPE_OF[n.kind] || !state.off.has(TYPE_OF[n.kind]);
  let rangeCache = null;
  const decadeOf = y => Math.floor(y / 10) * 10;
  const timeSet = () => state.year != null || state.decades.size > 0;
  const yearIn = y => state.year != null ? y === state.year : state.decades.has(decadeOf(y));
  const clearTime = () => { state.decades.clear(); state.year = null; };
  function timeOn(n) {
    if (!timeSet()) return true; const y = yearOf(n); if (y != null) return yearIn(y);
    rangeCache = rangeCache || new Map(); if (rangeCache.has(n.id)) return rangeCache.get(n.id);
    const ok = (adj.get(n.id) || []).some(x => { const o = byId.get(x.other), yy = o && yearOf(o); return yy != null && yearIn(yy); }); rangeCache.set(n.id, ok); return ok;
  }
  const passes = n => !!n && (n.id === ownerId || (typeOn(n) && timeOn(n)));
  const edgesOf = id => { const n = byId.get(id); return (adj.get(id) || []).filter(x => ((x.e.kind !== 'catalog' && x.e.kind !== 'listening') || (state.layer !== 'off' ? layerOn(x.e) : !!(n && n.listeningOnly))) && passes(byId.get(x.other))); };
  const neighbourIds = id => { const s = new Set(); for (const x of edgesOf(id)) s.add(x.other); return s; };

  // ---------- drawing ----------
  function inOverview(n) {
    if (!n.listeningOnly) return true;
    if (state.layer === 'off') return false;
    if (n.kind === 'playlist') return state.layer === 'both' || n.layer === state.layer;
    return (n.degree || 0) >= 9;
  }
  function radius(n) {
    const f = phone() ? .75 : 1, w = Math.sqrt(n.weight || 0);
    if (n.id === ownerId) return 6 * f;
    if (n.kind === 'place' || n.kind === 'press') return 1.8 * f;
    if (n.kind === 'artist' || n.kind === 'label') return 2.6 * f;
    if (n.kind === 'photo') return 3 * f;
    if (['person', 'group', 'company', 'ai'].includes(n.kind)) return Math.min(7, 3.6 + w * .9) * f;
    return Math.min(6.5, 3 + w * .8) * f;
  }
  function drawAll() {
    gNodes.textContent = ''; gEdges.textContent = ''; gOf.clear();
    for (const n of byId.values()) {
      const g = el('g', { class: `cxo-n t-${n.kind}`, 'data-id': n.id, tabindex: '-1', role: 'button', 'aria-label': `${n.label}, ${KIND_NAME[n.kind] || n.kind}` }, gNodes);
      const r = radius(n); g._r = r;
      el('circle', { class: 'hit', r: Math.max(r + 6, 11) }, g);
      if (['group', 'company', 'label'].includes(n.kind)) el('rect', { class: 'dot', x: -r, y: -r, width: r * 2, height: r * 2 }, g);
      else if (['writing', 'project', 'chapter'].includes(n.kind)) el('rect', { class: 'dot', x: -r * .8, y: -r * .8, width: r * 1.6, height: r * 1.6, transform: 'rotate(45)' }, g);
      else if (n.kind === 'photo') el('rect', { class: 'dot', x: -r, y: -r * .8, width: r * 2, height: r * 1.6, rx: .6 }, g);
      else el('circle', { class: 'dot', r }, g);
      const ic = iconOf(n); if (ic) { const b = el('g', { class: 'badge' }, g); el('circle', { r: 10.5 }, b); const i = el('g', { class: 'ico', transform: 'translate(-6.25 -6.25) scale(.52)' }, b); i.innerHTML = ic; g._badge = true; }
      g._lbl = el('text', { class: 'lbl', x: r + 4, y: 3.5 }, g); g._lbl.textContent = n.label;
      gOf.set(n.id, g);
    }
    const all = [...G.edges, ...(P && state.layer !== 'off' ? P.edges.filter(layerOn) : [])];
    for (const e of all) { if (e.s === ownerId || e.t === ownerId) continue; const a = byId.get(e.s), b = byId.get(e.t); if (!a || !b) continue;
      el('line', { class: 'cxo-e k-' + e.kind + (e.hub ? ' hub' : ''), 'data-s': e.s, 'data-t': e.t, x1: a.x, y1: a.y, x2: b.x, y2: b.y }, gEdges); }
    gClusters.textContent = '';
    for (const c of G.clusters || []) {
      const m = G.nodes.filter(n => n.cluster === c.id && n.kind !== 'photo'); if (!m.length) continue;
      const t = el('text', { class: 'cxo-cl', x: m.reduce((s, n) => s + n.x, 0) / m.length, y: Math.min(...m.map(n => n.y)) - 22 }, gClusters); t.textContent = c.label;
    }
    paint(); placeNodes(); scheduleSettle(0);
  }
  // Which nodes are lit, which recede.
  function paint() {
    const center = state.hover || state.focus, hot = center ? neighbourIds(center) : null;
    if (center) hot.add(center); if (state.prev && state.focus) hot && hot.add(state.prev);
    root.classList.toggle('has-sel', !!center); root.classList.toggle('has-focus', !!state.focus);
    for (const [id, g] of gOf) {
      const n = byId.get(id), on = hot ? hot.has(id) : false;
      g.style.display = (inOverview(n) && passes(n)) || on || id === state.focus ? '' : 'none';
      g.classList.toggle('is-hot', on); g.classList.toggle('is-focus', id === center); g.classList.toggle('is-prev', !!state.focus && id === state.prev && !state.hover);
      g.setAttribute('tabindex', on && id !== center ? '0' : '-1');
    }
    for (const l of gEdges.children) l.style.display = gOf.get(l.dataset.s).style.display === 'none' || gOf.get(l.dataset.t).style.display === 'none' ? 'none' : '';
    drawSel(center);
  }
  // The lines of the item in focus (or under the pointer), each with its relationship written on it.
  function drawSel(center) {
    gSel.textContent = ''; if (!center) return;
    const c = byId.get(center), seen = new Set();
    const line = (x, path) => {
      const o = byId.get(x.other); if (!o || seen.has(x.other)) return; seen.add(x.other);
      el('line', { class: 'k-' + x.e.kind + (path ? ' is-path' : ''), x1: c.x, y1: c.y, x2: o.x, y2: o.y }, gSel);
      const t = el('text', { class: path ? 'is-path' : '', 'data-mx': (c.x + o.x) / 2, 'data-my': (c.y + o.y) / 2 }, gSel);
      t.textContent = x.e.label.length > 34 ? x.e.label.slice(0, 33) + '…' : x.e.label; t._prio = path ? 9800 : ['press', 'place', 'catalog', 'listening'].includes(x.e.kind) ? 2500 : 7000;
    };
    const all = edgesOf(center);
    const path = state.focus === center && state.prev ? all.find(x => x.other === state.prev) : null;
    if (path) line(path, true);
    for (const x of all) line(x, false);
    sizeSel();
  }
  function sizeSel() { const k = view.k; for (const t of gSel.querySelectorAll('text')) { t.setAttribute('x', t.dataset.mx); t.setAttribute('y', +t.dataset.my + 3 / k); t.setAttribute('font-size', (9.5 / k).toFixed(2)); t.setAttribute('stroke-width', (4 / k).toFixed(2)); } }
  function placeNodes() { const s = (1 / view.k).toFixed(4); for (const [id, g] of gOf) { const n = byId.get(id); g.setAttribute('transform', `translate(${n.x},${n.y}) scale(${s})`); } }
  function applyView() {
    cam.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
    for (const t of gClusters.children) t.setAttribute('font-size', (17 / view.k).toFixed(2));
    placeNodes(); sizeSel(); scheduleSettle();
  }

  // ---------- labels settle: as many as fit, most important first, none overlapping ----------
  let settleT = 0;
  function scheduleSettle(ms = 140) { clearTimeout(settleT); settleT = setTimeout(settle, ms); }
  function prio(n, id) {
    if (id === (state.hover || state.focus)) return 10000; if (state.focus && id === state.prev) return 9500;
    const base = { group: 420, company: 400, person: 300, ai: 280, playlist: 260, work: 220, photo: 160, project: 170, writing: 120, chapter: 160, label: 80, artist: 60, place: 20, press: 10 }[n.kind] || 50;
    return base + (n.weight || 0) * 14 + (id === ownerId ? 300 : 0);
  }
  function settle() {
    const box = svg.getBoundingClientRect(); if (!box.width) return;
    const center = state.hover || state.focus, sel = !!center, W = box.width, H = box.height, kept = [];
    const fits = b => b.x0 >= 2 && b.x1 <= W - 2 && b.y0 >= 2 && b.y1 <= H - 2 && !kept.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    const cands = [];
    for (const [id, g] of gOf) {
      if (g.style.display === 'none') continue; const n = byId.get(id);
      if (sel && !g.classList.contains('is-hot')) { g.classList.remove('lbl-on'); continue; }
      cands.push({ g, n, id, p: prio(n, id) + (sel ? 4000 : 0) });
    }
    for (const t of gSel.querySelectorAll('text')) cands.push({ t, p: t._prio });
    cands.sort((a, b) => b.p - a.p);
    let shown = 0; const MAX = phone() ? 40 : 110;
    for (const c of cands) {
      if (c.t) { const sx = +c.t.dataset.mx * view.k + view.x, sy = +c.t.dataset.my * view.k + view.y, w = c.t.textContent.length * 5.8 + 4;
        const b = { x0: sx - w / 2, x1: sx + w / 2, y0: sy - 7, y1: sy + 6 }; const ok = fits(b); c.t.classList.toggle('lbl-on', ok); if (ok) kept.push(b); continue; }
      const sx = c.n.x * view.k + view.x, sy = c.n.y * view.k + view.y, isC = c.id === center, r = c.g._badge && c.g.classList.contains('is-hot') ? (isC ? 13 : 10.5) : c.g._r;
      const w = c.n.label.length * (isC ? 7.4 : c.g.classList.contains('is-hot') ? 6.6 : 6.1) + 4, h = isC ? 18 : 13;
      const dot = { x0: sx - r, x1: sx + r, y0: sy - r, y1: sy + r };
      const right = { x0: sx + r + 3, x1: sx + r + 3 + w, y0: sy - h / 2 - 1, y1: sy + h / 2 }, left = { x0: sx - r - 3 - w, x1: sx - r - 3, y0: right.y0, y1: right.y1 };
      let side = null; if (shown < MAX || sel) { if (fits(right)) side = 'r'; else if (fits(left)) side = 'l'; }
      c.g.classList.toggle('lbl-on', !!side);
      if (side) { kept.push(side === 'r' ? right : left); kept.push(dot); shown++; c.g._lbl.setAttribute('text-anchor', side === 'r' ? 'start' : 'end'); c.g._lbl.setAttribute('x', side === 'r' ? r + 4 : -(r + 4)); }
    }
  }

  // ---------- camera ----------
  function fitView(ids, pad) {
    const box = svg.getBoundingClientRect(); const ns = ids.map(id => byId.get(id)).filter(Boolean); if (!ns.length || !box.width) return { ...view };
    pad = pad == null ? (phone() ? 34 : 70) : pad;
    const x0 = Math.min(...ns.map(n => n.x)), x1 = Math.max(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y)), y1 = Math.max(...ns.map(n => n.y));
    let k = Math.min((box.width - pad * 2 - 120) / Math.max(x1 - x0, 1), (box.height - pad * 2 - 56) / Math.max(y1 - y0, 1));
    k = Math.max(home ? home.k * .95 : .2, Math.min(k, phone() ? 1.5 : 1.7));
    return { k, x: box.width / 2 - (x0 + x1) / 2 * k, y: box.height / 2 + 20 - (y0 + y1) / 2 * k };   // a little lower: the tools sit on top
  }
  let anim = 0;
  function glide(to, ms = 650) {
    const my = ++anim, from = { ...view }, t0 = performance.now(), ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    if (reduced()) { view = { ...to }; applyView(); return; }
    // Glide in log-zoom so a big zoom change doesn't lurch.
    const lk0 = Math.log(from.k), lk1 = Math.log(to.k);
    const step = now => {
      if (my !== anim) return;
      const t = Math.min(1, (now - t0) / ms), e = ease(t), k = Math.exp(lk0 + (lk1 - lk0) * e);
      // Interpolate the world point at the screen centre, so the move reads as one pan-and-zoom.
      const box = svg.getBoundingClientRect(), cx = box.width / 2, cy = box.height / 2;
      const wx0 = (cx - from.x) / from.k, wy0 = (cy - from.y) / from.k, wx1 = (cx - to.x) / to.k, wy1 = (cy - to.y) / to.k;
      const wx = wx0 + (wx1 - wx0) * e, wy = wy0 + (wy1 - wy0) * e;
      view = { k, x: cx - wx * k, y: cy - wy * k }; applyView();
      if (t < 1) requestAnimationFrame(step); else scheduleSettle(30);
    };
    requestAnimationFrame(step);
  }

  // ---------- selection, back, overview ----------
  function select(id, { from = null, push = true, resetTrail = false } = {}) {
    const n = byId.get(id); if (!n) return;
    if (n.listeningOnly && state.layer === 'off') setLayer('both', true);
    if (!typeOn(n)) { state.off.delete(TYPE_OF[n.kind]); renderTypes(); rangeCache = null; }
    if (!timeOn(n)) { clearTime(); rangeCache = null; renderHist(); }
    if (push) history.push({ focus: state.focus, prev: state.prev, view: { ...view }, trail: [...state.trail] });
    // Following a line extends the trail; jumping to an unconnected dot starts a new one.
    const followed = !!from && neighbourIds(id).has(from);
    state.prev = followed ? from : null; state.focus = id; state.hover = null;
    if (resetTrail || !followed) state.trail = [];
    const i = state.trail.indexOf(id); state.trail = i >= 0 ? state.trail.slice(0, i + 1) : [...state.trail, id];
    paint(); renderPanel(n); renderTrail();
    const ids = [id, ...neighbourIds(id)].filter(x => gOf.get(x) && gOf.get(x).style.display !== 'none');
    if (state.prev) ids.push(state.prev);
    glide(fitView(ids));
    if (phone()) { root.classList.remove('sheet-low'); const m = root.querySelector('.cxo-map'), top = m.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tb-h')) || 54) - 8; if (Math.abs(scrollY - top) > 4) window.scrollTo({ top, behavior: reduced() ? 'auto' : 'smooth' }); }
    updateBack();
  }
  function back() {
    const h = history.pop(); if (!h) return;
    state.focus = h.focus; state.prev = h.prev; state.hover = null; state.trail = h.trail;
    paint(); if (state.focus) renderPanel(byId.get(state.focus)); else renderIntro(); renderTrail();
    glide(h.view); updateBack();
  }
  function overview() {
    if (state.focus) history.push({ focus: state.focus, prev: state.prev, view: { ...view }, trail: [...state.trail] });
    state.focus = null; state.prev = null; state.hover = null; state.trail = [];
    paint(); renderIntro(); renderTrail(); glide(home || fitView([...byId.values()].filter(inOverview).map(n => n.id), 20)); updateBack();
  }
  function updateBack() { root.querySelectorAll('[data-cxo-back]').forEach(b => { b.disabled = !history.length; }); }
  function preview(id) { if (id === state.focus) id = null; if (state.hover === id) return; state.hover = id; paint(); scheduleSettle(0); }
  function unpreview() { if (!state.hover) return; state.hover = null; paint(); scheduleSettle(0); }

  // ---------- panel ----------
  function entryLabel(n) { if (!n || !n.entry) return ''; const p = PAGE_NAME[n.entry.page] || n.entry.page; return [p, n.entry.section, n.entry.title && n.entry.title !== n.entry.section ? n.entry.title : null].filter(Boolean).join(' / '); }
  const arrow = '<svg class="lucide" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
  function openLink(n, text = 'Open entry') {
    if (root.dataset.standalone) return '';
    // A photo opens in the site's photo viewer, right here, with its caption; anything else goes to its entry.
    if (n && n.kind === 'photo' && n.gal && n.gal[0]) { const x = n.gal[0]; return `<a class="site-link pic-link" href="${esc(x.src)}" data-pic="${esc(x.src)}" data-gallery="cxo-${n.id.replace(/[^a-z0-9]+/gi, '-')}" data-index="0" data-caption="${esc(x.cap)}" data-alt="${esc(n.label)}">${text} ${arrow}</a>`; }
    return n && n.entry ? `<a class="site-link" href="#${n.entry.page}" data-cxo-open="${esc(n.id)}">${text} ${arrow}</a>` : ''; }
  const entryRef = n => {
    const link = openLink(n, 'Open');
    return esc(entryLabel(n) || n.label) + (link ? ' · ' + link : '');
  };
  const ext = u => root.dataset.standalone ? esc(u.title || u.url) : `<a href="${esc(u.url)}" target="_blank" rel="noopener">${esc(u.title || u.url)} ↗</a>`;
  function sentence(x, id) {
    const e = x.e, o = byId.get(x.other); if (!o) return '';
    const name = `<button type="button" class="cxo-follow" data-cxo-go="${esc(o.id)}">${esc(o.label)}</button>`;
    let s = e.s === id ? `<span class="cxo-verb">${esc(e.label)}</span> ${name}` : `${name} <span class="cxo-verb">${esc(e.label)}</span>`;
    if (e.kind === 'mention') s = e.s === id ? `<span class="cxo-verb">mentions</span> ${name}` : `<span class="cxo-verb">mentioned in</span> ${name}`;
    const src = e.src && byId.get(e.src.node);
    const recs = e.records ? `<span class="cxo-q">${esc(e.records.join(' · '))}${e.records.length >= 6 ? ' …' : ''}</span>` : '';
    const qt = e.src && e.src.quote;
    const q = qt && e.kind !== 'role' && qt !== e.label && qt !== o.label ? `<span class="cxo-q">“${esc(qt.replace(/^“|”$/g, ''))}”</span>` : '';
    const via = e.kind === 'firsthand' ? `<span class="cxo-via">source: my own account, ${esc(e.src.said)}${src && src.entry && !root.dataset.standalone ? ' · ' + openLink(src, 'Open entry') : ''}</span>`
      : e.src && e.src.url ? `<span class="cxo-via">source: ${ext(e.src)}${e.src.also ? ' · ' + ext(e.src.also) : ''}${src && src.entry && !root.dataset.standalone ? ' · ' + openLink(src, 'Open entry') : ''}</span>`
      : src ? `<span class="cxo-via">via ${entryRef(src)}</span>` : (o.entry ? `<span class="cxo-via">${openLink(o, 'Open entry')}</span>` : '');
    return `<li>${s}${q}${recs}${via}</li>`;
  }
  // The object panel: header (type, name, where you came from, picture, Open entry, context),
  // then three tabs as in an ontology explorer: Links (by relationship type), Properties, Sources.
  function renderPanel(n) {
    const all = edgesOf(n.id), groups = {}; for (const x of all) (groups[x.e.kind] = groups[x.e.kind] || []).push(x);
    const rawCount = new Set((adj.get(n.id) || []).filter(x => (x.e.kind !== 'catalog' && x.e.kind !== 'listening') || state.layer !== 'off').map(x => x.other)).size, hiddenCount = Math.max(0, rawCount - new Set(all.map(x => x.other)).size);
    let html = `<p class="cxo-kind"><span class="cxo-kindchip"><svg viewBox="0 0 24 24" aria-hidden="true">${iconOf(n) || ''}</svg>${esc(KIND_NAME[n.kind] || n.kind)}</span>${n.alsoListening || n.hasListening ? ' · also on my playlists' : ''}</p><h2 class="cxo-name">${esc(n.label)}</h2>`;
    if (state.prev) { const pv = byId.get(state.prev), pe = all.find(x => x.other === state.prev);
      if (pv && pe) html += `<p class="cxo-came">From <b>${esc(pv.label)}</b>: ${pe.e.s === n.id ? esc(n.label) + ' <b>' + esc(pe.e.label) + '</b> ' + esc(pv.label) : esc(pv.label) + ' <b>' + esc(pe.e.label) + '</b> ' + esc(n.label)}.</p>`; }
    if (n.sub) html += `<p class="cxo-sub">${esc(n.sub)}</p>`;
    // The picture opens the site's photo viewer, stepping through the object's pictures with their captions.
    if (n.img) { const g = n.gal || [], gid = 'cxo-' + n.id.replace(/[^a-z0-9]+/gi, '-'), link = (x, k, inner) => `<a class="pic-link" href="${esc(x.src)}" data-pic="${esc(x.src)}" data-gallery="${gid}" data-index="${k}" data-caption="${esc(x.cap)}" data-alt="${esc(n.label)}"${inner ? '' : ' hidden'}>${inner || ''}</a>`;
      const pic = `<img src="${esc(n.img)}" alt="" loading="lazy">`;
      html += `<figure class="cxo-fig">${g.length ? link(g[0], 0, pic) + g.slice(1).map((x, k) => link(x, k + 1)).join('') : pic}${n.credits ? `<figcaption>${n.credits.map(esc).join('<br>')}</figcaption>` : ''}</figure>`; }
    else if (n.credits) html += `<p class="cxo-credits">${n.credits.map(esc).join('<br>')}</p>`;
    html += n.entry && !root.dataset.standalone ? `<p class="cxo-open">${openLink(n)}</p>` : '';
    if (n.context && n.context.length) {
      for (const [w, title] of [['at the time', 'At the time'], ['what came later', 'What came later']]) {
        const list = n.context.filter(c => c.when === w); if (!list.length) continue;
        const one = c => `<p>${esc(c.text)} <span class="cxo-via">${c.date ? esc(c.date) + ' · ' : ''}source: ${ext({ url: c.sourceUrl, title: c.sourceTitle })}</span></p>`;
        html += `<h3 class="cxo-gh">${title} · ${list.length}</h3><div class="cxo-ctx">${list.slice(0, 4).map(one).join('')}${list.length > 4 ? `<details><summary class="cxo-more">${list.length - 4} more</summary>${list.slice(4).map(one).join('')}</details>` : ''}</div>`;
      }
      for (const o of n.observations || []) html += `<div class="cxo-ctx"><p class="cxo-obs">${esc(o.text)} <span class="cxo-via">An observation by Claude Opus 5.5, from the sources above.</span></p></div>`;
    }
    // Sources: every place this object's links come from, counted.
    const srcs = new Map();
    for (const x of all) { const e = x.e, sr = e.src || {};
      const key = e.kind === 'firsthand' ? 'firsthand' : sr.url ? 'u:' + sr.url : sr.node ? 'n:' + sr.node : null; if (!key) continue;
      const cur = srcs.get(key) || { n: 0, e, sr }; cur.n++; srcs.set(key, cur); }
    const tabs = [['links', `Links · ${all.length}`], ['props', 'Properties'], ['sources', `Sources · ${srcs.size}`]];
    html += `<div class="cxo-tabs" role="tablist">${tabs.map(([id, l]) => `<button type="button" role="tab" data-cxo-tab="${id}" aria-selected="${state.tab === id}">${l}</button>`).join('')}</div>`;
    // Links
    let links = '';
    for (const [k, title] of GROUPS) {
      const list = groups[k]; if (!list || !list.length) continue; const LIM = 12;
      links += `<h3 class="cxo-gh">${esc(title)} · ${list.length}</h3><ul class="cxo-list" data-k="${k}">${list.slice(0, LIM).map(x => sentence(x, n.id)).join('')}</ul>`;
      if (list.length > LIM) links += `<button type="button" class="cxo-more" data-cxo-more="${k}">Show all ${list.length}</button>`;
    }
    if (hiddenCount) links = `<p class="cxo-sub" style="margin-top:12px">${hiddenCount} more hidden by the Objects or year filters · <button type="button" class="cxo-more" data-cxo-alltypes>Show all types</button></p>` + links;
    if (!links) links = '<p class="cxo-sub" style="margin-top:12px">No links yet.</p>';
    if (!root.dataset.standalone && state.layer === 'off' && !n.listeningOnly && n.alsoListening) links += `<p class="cxo-sub" style="margin-top:18px">Where this shows up in my listening: <button type="button" class="cxo-more" data-pl="mine">My playlists</button> · <button type="button" class="cxo-more" data-pl="replay">Apple Music Replay</button></p>`;
    // Properties
    const byKind = Object.entries(groups).map(([k, l]) => `${l.length} ${((GROUPS.find(g => g[0] === k) || [k, k])[1]).toLowerCase()}`).join(', ');
    const props = [['Type', esc(KIND_NAME[n.kind] || n.kind)], ['On the site', n.entry ? entryRef(n) : 'No entry of its own'],
      ['Year', esc(n.year || '')], ['Details', esc(n.sub || '')], ['Credits', (n.credits || []).map(esc).join('<br>')], ['Links', `${all.length}${byKind ? ' (' + esc(byKind) + ')' : ''}`],
      ['Object ID', `<code>${esc(n.id)}</code>`]].filter(([, v]) => v);
    const propsHtml = `<dl class="cxo-props">${props.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
    // Sources
    const srcHtml = srcs.size ? `<ul class="cxo-srcs">${[...srcs.values()].sort((a, b) => b.n - a.n).map(({ n: c, e, sr }) => {
      const cnt = `<small>${c} link${c > 1 ? 's' : ''}</small>`;
      if (e.kind === 'firsthand') return `<li>My own account ${cnt}</li>`;
      if (sr.url) return `<li>${ext(sr)}${cnt}</li>`;
      const sn = byId.get(sr.node); return sn ? `<li>${entryRef(sn)}${cnt}</li>` : ''; }).join('')}</ul>` : '<p class="cxo-sub" style="margin-top:12px">No sources yet.</p>';
    html += `<div data-cxo-pane="links"${state.tab === 'links' ? '' : ' hidden'}>${links}</div><div data-cxo-pane="props"${state.tab === 'props' ? '' : ' hidden'}>${propsHtml}</div><div data-cxo-pane="sources"${state.tab === 'sources' ? '' : ' hidden'}>${srcHtml}</div>`;
    panel.innerHTML = html; panel._groups = groups; panel._id = n.id;
    root.querySelector('.cxo-panel').scrollTop = 0;
  }
  function renderIntro() {
    const nodes = G.nodes, kinds = k => nodes.filter(n => n.kind === k).length;
    if (root.dataset.standalone) {
      panel.innerHTML = `<div class="cxo-intro"><h2 class="cxo-name">Explore connections</h2>
        <p>Choose a name or search the map. ${nodes.length} items, ${G.edges.length} connections.</p>
        <p class="cxo-try">${nodes.slice(0, 4).map(n => `<button type="button" data-cxo-go="${esc(n.id)}">${esc(n.label)}</button>`).join(' · ')}</p></div>`;
      return;
    }
    panel.innerHTML = `<div class="cxo-intro"><p class="cxo-kind">Overview</p><h2 class="cxo-name">The notebook, connected.</h2>
      <p>${kinds('person')} people, ${kinds('group')} groups and ${kinds('company')} companies across ${kinds('work') + kinds('writing') + kinds('project') + kinds('photo')} entries and photos, joined by ${G.edges.length} relationships. Each one is a credit, a link, a sentence on the site, my own account or a public source.</p>
      <p>Point at a dot to see what it touches; click to go there. My own lines run to most of the archive, so they show only when you're on something.</p>
      <p class="cxo-try">Try: ${suggestions.map(t => { const n = nodes.find(x => x.label === t); return n ? `<button type="button" data-cxo-go="${esc(n.id)}">${esc(t)}</button>` : ''; }).filter(Boolean).join(' · ')}</p></div>`;
  }
  function renderTrail() {
    trailEl.innerHTML = state.trail.length ? `<button type="button" data-cxo-overview>Overview</button>` + state.trail.map(id => `<span class="sep">›</span><button type="button" data-cxo-go="${esc(id)}" data-cxo-trail>${esc(byId.get(id).label)}</button>`).join('') : '';
  }

  // ---------- opening an entry on its page ----------
  function openEntry(n) {
    const en = n.entry; if (!en) return;
    const find = () => {
      const page = document.querySelector(`[data-page="${en.page}"]`); if (!page) return null;
      if (en.id) { const t = document.getElementById(en.id); if (t && (!en.title || !en.section)) return t; }
      const same = (a, b) => norm(a).replace(/\s+/g, ' ').trim() === norm(b).replace(/\s+/g, ' ').trim();
      let scope = page;
      if (en.section) { const h = [...page.querySelectorAll('.credit-section-title')].find(h => norm(h.textContent).startsWith(norm(en.section))); if (h) scope = h.closest('.credit-section') || h.parentElement; if (!en.title) return h; }
      if (!en.title) return scope;
      const heads = [...scope.querySelectorAll('.ce-title, h3, h4, .name, .pl-title, a, strong')];
      const h = heads.find(x => same(x.textContent, en.title)) || heads.find(x => norm(x.textContent).trim().startsWith(norm(en.title)));
      return h ? (h.closest('.credit-entry, li, .tech-card, .playlist-card, .chapter, article') || h) : scope;
    };
    const go = () => setTimeout(() => { const t = find(); if (!t) return; t.scrollIntoView({ behavior: 'smooth', block: 'center' }); t.classList.add('cxo-flash'); setTimeout(() => t.classList.remove('cxo-flash'), 1600); }, 120);
    if (location.hash.replace(/^#\/?/, '') === en.page) go(); else { window.addEventListener('hashchange', go, { once: true }); location.hash = '#' + en.page; }
  }

  // ---------- search ----------
  let hits = [], hi = -1;
  function search(q) {
    q = norm(q.trim()); if (!q) { resultsEl.hidden = true; return; }
    if (!root.dataset.standalone && q.length >= 2 && !P) loadPlaylists().then(() => search(searchEl.value));
    hits = [...byId.values()].map(n => { const i = norm(n.label).indexOf(q); return i < 0 ? null : { n, s: (i === 0 ? 0 : 1) + (n.listeningOnly ? 2 : 0) + (n.kind === 'photo' ? .5 : 0) - Math.min(n.degree || 0, 30) / 100 }; })
      .filter(Boolean).sort((a, b) => a.s - b.s).slice(0, 12).map(x => x.n);
    hi = hits.length ? 0 : -1;
    resultsEl.innerHTML = hits.length ? hits.map((n, i) => `<li role="option" id="cxo-r${i}" aria-selected="${i === hi}" data-cxo-go="${esc(n.id)}" data-cxo-search><span>${esc(n.label)}</span><small>${esc(KIND_NAME[n.kind] || n.kind)}${n.entry && n.entry.section ? ' · ' + esc(n.entry.section) : n.listeningOnly ? ' · playlists' : ''}</small></li>`).join('') : '<li aria-disabled="true"><span>No match in the notebook yet</span></li>';
    resultsEl.hidden = false; searchEl.setAttribute('aria-expanded', 'true'); searchEl.setAttribute('aria-activedescendant', hi >= 0 ? 'cxo-r0' : '');
  }

  // ---------- layer ----------
  async function setLayer(v, quiet) {
    state.layer = v;
    if (layerBox) layerBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.layer === v)));
    if (v !== 'off') await loadPlaylists();
    renderTypes();
    if (!quiet) { drawAll(); if (state.focus) renderPanel(byId.get(state.focus)); }
  }

  // ---------- hands: drag, wheel, pinch, hover, tap ----------
  function installHands() {
    const pts = new Map(); let pinch = null, moved = false, downId = null;
    svg.addEventListener('pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false; pinch = null; anim++; const g = e.target.closest('.cxo-n'); downId = g ? g.dataset.id : null; });
    svg.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse' && matchMedia('(hover: hover)').matches) { const g = e.target.closest('.cxo-n'); if (g) preview(g.dataset.id); else unpreview(); } return; }
      const prev = pts.get(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { const dx = e.clientX - prev.x, dy = e.clientY - prev.y; if (!moved && Math.abs(dx) + Math.abs(dy) > 3) { moved = true; svg.classList.add('is-dragging'); svg.setPointerCapture(e.pointerId); } if (moved) { view.x += dx; view.y += dy; applyView(); } }
      else if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, box = svg.getBoundingClientRect();
        if (pinch) { zoomAt(mx - box.left, my - box.top, d / pinch.d); view.x += mx - pinch.mx; view.y += my - pinch.my; applyView(); } pinch = { d, mx, my }; moved = true; }
    });
    const end = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) svg.classList.remove('is-dragging'); };
    svg.addEventListener('pointerup', e => { const was = moved; end(e); if (was) return; const g = e.target.closest('.cxo-n'); if (g && g.dataset.id === downId) { if (g.dataset.id !== state.focus) select(g.dataset.id, { from: state.focus }); } });
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') unpreview(); });
    svg.addEventListener('wheel', e => { e.preventDefault(); anim++; const box = svg.getBoundingClientRect(); zoomAt(e.clientX - box.left, e.clientY - box.top, Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015))); }, { passive: false });
    svg.addEventListener('focusin', e => { const g = e.target.closest('.cxo-n'); if (g) preview(g.dataset.id); });
    svg.addEventListener('focusout', () => unpreview());
    svg.addEventListener('keydown', e => { const g = e.target.closest('.cxo-n'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const id = g.dataset.id; state.hover = null; select(id, { from: state.focus }); setTimeout(() => { const ng = gOf.get(id); const nb = [...gNodes.querySelectorAll('.cxo-n[tabindex="0"]')]; (nb[0] || ng).focus({ preventScroll: true }); }, 50); } });
  }
  function zoomAt(x, y, f) { const k = Math.max(.15, Math.min(8, view.k * f)); f = k / view.k; view.x = x - (x - view.x) * f; view.y = y - (y - view.y) * f; view.k = k; applyView(); }

  // ---------- object types ----------
  // The shape an object has on the map, for its button: filled = a work, open = people and companies, faint = context.
  const SHAPE = k => ['group', 'company', 'label', 'chapter'].includes(k) ? '<rect class="o" x="-4" y="-4" width="8" height="8"/>'
    : ['writing', 'project'].includes(k) ? '<rect class="f" x="-3.4" y="-3.4" width="6.8" height="6.8" transform="rotate(45)"/>'
    : k === 'photo' ? '<rect class="o" x="-4.6" y="-3.6" width="9.2" height="7.2" rx=".6"/>'
    : k === 'press' || k === 'place' ? '<circle class="faint" r="2.6"/>'
    : k === 'playlist' ? '<circle class="o" r="4" stroke-dasharray="2 2"/>'
    : k === 'work' ? '<circle class="f" r="4"/>' : '<circle class="o" r="4"/>';
  function renderTypes() {
    const box = root.querySelector('.cxo-types'), counts = {};
    for (const n of byId.values()) if (!n.listeningOnly || state.layer !== 'off') { const t = TYPE_OF[n.kind]; if (t) counts[t] = (counts[t] || 0) + 1; }
    box.querySelectorAll('.cxo-chip').forEach(b => b.remove());
    for (const [id, name, kinds] of TYPES) { if (!counts[id]) continue;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'cxo-chip'; b.dataset.type = id; b.setAttribute('aria-pressed', String(!state.off.has(id)));
      b.innerHTML = `<svg class="shape" viewBox="-6 -6 12 12" aria-hidden="true">${SHAPE(kinds[0])}</svg>${name} <small>${counts[id]}</small>`; box.appendChild(b); }
    // Playlists are objects too, in two kinds kept apart: my playlists (taste) and Apple Music Replay (listening). Off until chosen.
    if (root.dataset.standalone) return;
    const plCount = l => P ? P.nodes.filter(n => n.kind === 'playlist' && n.layer === l).length : '';
    for (const [l, name] of [['mine', 'My playlists'], ['replay', 'Apple Music Replay']]) {
      const on = state.layer === 'both' || state.layer === l;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'cxo-chip'; b.dataset.pl = l; b.setAttribute('aria-pressed', String(on));
      b.innerHTML = `<svg class="shape" viewBox="-6 -6 12 12" aria-hidden="true">${SHAPE('playlist')}</svg>${name}${plCount(l) !== '' ? ` <small>${plCount(l)}</small>` : ''}`; box.appendChild(b); }
  }
  function filtersChanged() { rangeCache = null; paint(); scheduleSettle(0); renderHist(); if (state.focus) renderPanel(byId.get(state.focus)); }
  // ---------- years: a button per decade (tap more than one to combine), and the bars, one per year (tap one for
  // just that year, again to let it go). Both show what's in: the rest fades. ----------
  let histYears = null;
  function renderHist() {
    const svgH = root.querySelector('.cxo-hist'), W = svgH.clientWidth, H = 40; if (!W) return;
    const counts = {}; for (const n of byId.values()) { if (n.listeningOnly || !typeOn(n)) continue; const y = yearOf(n); if (y) counts[y] = (counts[y] || 0) + 1; }
    const ys = Object.keys(counts).map(Number); if (!ys.length) return; const y0 = Math.min(...ys), y1 = Math.max(...ys), N = y1 - y0 + 1, bw = W / N, max = Math.max(...Object.values(counts));
    histYears = { y0, y1, bw };
    const on = timeSet();
    let h = '';
    for (let y = y0; y <= y1; y++) { const c = counts[y] || 0, bh = c ? Math.max(3, (H - 13) * c / max) : 0, out = on && !yearIn(y);
      if (decadeOf(y) === y && y !== y0) h += `<line class="dec" x1="${(y - y0) * bw}" x2="${(y - y0) * bw}" y1="0" y2="${H - 12}"/>`;
      h += `<g class="yr${out ? ' out' : ''}${state.year === y ? ' is-on' : ''}" data-year="${y}"><rect class="hit" x="${(y - y0) * bw}" y="0" width="${bw}" height="${H}"/>${c ? `<rect class="bar" x="${(y - y0) * bw + 1}" y="${H - 12 - bh}" width="${Math.max(1, bw - 2)}" height="${bh}"/>` : ''}<title>${y}: ${c} ${c === 1 ? 'object' : 'objects'}</title></g>`;
      if (decadeOf(y) === y || y === y0) { const lx = Math.max(12, (y - y0) * bw + 2); if (y === y0 || lx > 24) h += `<text x="${y === y0 ? 0 : (y - y0) * bw + 2}" y="${H - 1}">${y === y0 ? y : "'" + String(y).slice(2)}</text>`; } }
    svgH.setAttribute('viewBox', `0 0 ${W} ${H}`); svgH.innerHTML = h;
    // decade buttons
    const box = root.querySelector('.cxo-decades'); const dc = {};
    for (const [y, c] of Object.entries(counts)) dc[decadeOf(+y)] = (dc[decadeOf(+y)] || 0) + c;
    box.querySelectorAll('.cxo-chip').forEach(b => b.remove());
    const all = document.createElement('button'); all.type = 'button'; all.className = 'cxo-chip'; all.setAttribute('data-cxo-clear-time', ''); all.setAttribute('aria-pressed', String(!on)); all.textContent = 'All years'; box.appendChild(all);
    for (const d of Object.keys(dc).map(Number).sort()) { const b = document.createElement('button'); b.type = 'button'; b.className = 'cxo-chip'; b.dataset.decade = d;
      b.setAttribute('aria-pressed', String(state.year != null ? decadeOf(state.year) === d : state.decades.has(d))); b.innerHTML = `${d}s <small>${dc[d]}</small>`; box.appendChild(b); }
    const txt = root.querySelector('.cxo-time-txt');
    if (on) { const shown = [...byId.values()].filter(n => !n.listeningOnly && passes(n) && yearOf(n)).length;
      const what = state.year != null ? String(state.year) : [...state.decades].sort().map(d => d + 's').join(', ');
      txt.textContent = `${what}: ${shown} dated ${shown === 1 ? 'object' : 'objects'}, and what they connect to`; }
    else txt.textContent = `${y0}–${y1}. Tap a bar for one year.`;
  }
  function installHist() {
    const svgH = root.querySelector('.cxo-hist');
    svgH.addEventListener('click', e => { const g = e.target.closest('[data-year]'); if (!g) return; const y = +g.dataset.year;
      if (state.year === y) state.year = null; else { state.year = y; state.decades.clear(); } filtersChanged(); });
  }

  // Small static sites can supply a list of records instead of running the notebook build.
  function fromJSON(records) {
    if (!Array.isArray(records) || !records.length) throw Error('Expected a nonempty array of records');
    const ids = new Map();
    const nodes = records.map((item, i) => {
      const { id, label, kind = 'project', year } = item ?? {};
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_:-]+$/.test(id) || ids.has(id)) throw Error('Invalid or duplicate id at record ' + i);
      if (typeof label !== 'string' || !label.trim()) throw Error('Missing label for ' + id);
      if (typeof kind !== 'string' || !Object.hasOwn(TYPE_OF, kind)) throw Error('Unknown kind for ' + id);
      if (year != null && (!Number.isInteger(year) || year < 1000 || year > 9999)) throw Error('Invalid year for ' + id);
      const angle = 2 * Math.PI * i / records.length;
      const node = { id, label, kind, year, degree: 0, x: 320 * Math.cos(angle), y: 320 * Math.sin(angle) };
      ids.set(id, node);
      return node;
    });
    const edges = [];
    for (const { id, links = [] } of records) {
      if (!Array.isArray(links)) throw Error('Expected links array for ' + id);
      for (const link of links) {
        const { to, label } = link ?? {};
        if (!ids.has(to) || to === id || typeof label !== 'string' || !label.trim()) throw Error('Invalid link from ' + id);
        ids.get(id).degree++;
        ids.get(to).degree++;
        edges.push({ s: id, t: to, label, kind: 'link' });
      }
    }
    return { nodes, edges };
  }

  // ---------- mount ----------
  let ownerId, suggestions;
  async function mount(container, { graph, standalone = false, owner = graph ? null : 'owner', examples } = {}) {
    ownerId = owner;
    suggestions = examples ?? graph?.nodes.slice(0, 4).map(n => n.label) ?? [];
    if (!document.getElementById('cxo-css')) { const s = document.createElement('style'); s.id = 'cxo-css'; s.textContent = CSS; document.head.appendChild(s); }
    container.innerHTML = `<div class="cxo">
      <div class="cxo-bar">
        <div class="cxo-search"><input type="search" placeholder="Search a name or title" aria-label="Search the notebook" role="combobox" aria-expanded="false" aria-controls="cxo-results" autocomplete="off"><ul class="cxo-results" id="cxo-results" role="listbox" hidden></ul></div>
      </div>
      <div class="cxo-types" role="group" aria-label="Object types"><span class="pi-filter-label">Objects</span></div>
      <div class="cxo-stage">
        <div><div class="cxo-map"><svg aria-label="Network map of the notebook. Use search, or Tab to the lit connections." role="group"><g class="cam"><g class="cls"></g><g class="eds"></g><g class="cxo-sel"></g><g class="nds"></g></g></svg>
          <div class="cxo-tools"><button type="button" class="cxo-btn" data-cxo-back disabled aria-label="Back one step">← Back</button><button type="button" class="cxo-btn" data-cxo-overview>Overview</button><button type="button" class="cxo-btn" data-zoom="1.3" aria-label="Zoom in">+</button><button type="button" class="cxo-btn" data-zoom="0.77" aria-label="Zoom out">−</button></div>
          <div class="cxo-hint">Point to see · click to go · drag, scroll or pinch · Esc for the overview</div></div>
          <div class="cxo-time"><div class="cxo-types cxo-decades" role="group" aria-label="Years"><span class="pi-filter-label">Years</span></div><svg class="cxo-hist" role="group" aria-label="Objects by year. Tap a bar for that year."></svg><div class="cxo-time-lbl"><span class="cxo-time-txt"></span></div></div>
          <div class="cxo-legend" aria-label="Lines">${[['', 'Credit, role or story'], ['6 2', 'From a public source'], ['1.5 3', 'Mention'], ['5 4', 'Catalog or playlist']].map(([d, l]) => `<span><svg viewBox="0 0 28 6" aria-hidden="true"><line x1="1" x2="27" y1="3" y2="3"${d ? ` stroke-dasharray="${d}"` : ''}/></svg>${l}</span>`).join('')}</div>
        </div>
        <aside class="cxo-panel" aria-live="polite"><div class="cxo-sheet-bar"><button type="button" data-cxo-sheet aria-label="Expand or shrink the details"></button></div><div class="cxo-head"><nav class="cxo-trail" aria-label="Path you followed"></nav><button type="button" class="cxo-btn" data-cxo-back disabled aria-label="Back one step">← Back</button></div><div class="cxo-body"></div></aside>
      </div></div>`;
    root = container.querySelector('.cxo'); svg = root.querySelector('svg'); cam = svg.querySelector('.cam'); gClusters = svg.querySelector('.cls'); gEdges = svg.querySelector('.eds'); gSel = svg.querySelector('.cxo-sel'); gNodes = svg.querySelector('.nds');
    panel = root.querySelector('.cxo-body'); trailEl = root.querySelector('.cxo-trail'); searchEl = root.querySelector('input'); resultsEl = root.querySelector('.cxo-results'); layerBox = root.querySelector('.cxo-layer');
    await load(graph);
    if (standalone) root.dataset.standalone = 'true';
    drawAll(); installHands(); renderIntro(); renderTypes(); installHist(); requestAnimationFrame(renderHist);
    // Phones: the details sheet belongs to the map. Once less than a fifth of the map is on screen, tuck it away.
    if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => root.classList.toggle('map-away', en.intersectionRatio < .2), { threshold: [0, .2, .5] }).observe(root.querySelector('.cxo-map'));
    requestAnimationFrame(() => { home = fitView(G.nodes.map(n => n.id), 20); view = { ...home }; applyView(); });
    root.addEventListener('click', e => {
      const go = e.target.closest('[data-cxo-go]');
      if (go) { e.preventDefault(); const fromSearch = go.hasAttribute('data-cxo-search') || !!go.closest('.cxo-try'); resultsEl.hidden = true; searchEl.value = '';
        if (go.hasAttribute('data-cxo-trail')) { const i = state.trail.indexOf(go.dataset.cxoGo); const prevId = state.trail[i - 1] || null; state.trail = state.trail.slice(0, i); select(go.dataset.cxoGo, { from: prevId }); return; }
        select(go.dataset.cxoGo, { from: fromSearch ? null : state.focus, resetTrail: fromSearch }); return; }
      const op = e.target.closest('[data-cxo-open]'); if (op) { e.preventDefault(); openEntry(byId.get(op.dataset.cxoOpen)); return; }
      if (e.target.closest('[data-cxo-back]')) { back(); return; }
      if (e.target.closest('[data-cxo-overview]')) { overview(); return; }
      if (e.target.closest('[data-cxo-sheet]')) { root.classList.toggle('sheet-low'); return; }
      const z = e.target.closest('[data-zoom]'); if (z) { const b = svg.getBoundingClientRect(); zoomAt(b.width / 2, b.height / 2, +z.dataset.zoom); return; }
      const pl = e.target.closest('[data-pl]'); if (pl) { const mine = state.layer === 'both' || state.layer === 'mine', rep = state.layer === 'both' || state.layer === 'replay';
        const m2 = pl.dataset.pl === 'mine' ? !mine : mine, r2 = pl.dataset.pl === 'replay' ? !rep : rep; setLayer(m2 && r2 ? 'both' : m2 ? 'mine' : r2 ? 'replay' : 'off').then(renderTypes); return; }
      const chip = e.target.closest('[data-type]'); if (chip) { const t = chip.dataset.type; state.off.has(t) ? state.off.delete(t) : state.off.add(t); chip.setAttribute('aria-pressed', String(!state.off.has(t))); filtersChanged(); return; }
      if (e.target.closest('[data-cxo-clear-time]')) { clearTime(); filtersChanged(); return; }
      const dec = e.target.closest('[data-decade]'); if (dec) { const d = +dec.dataset.decade; state.year = null; state.decades.has(d) ? state.decades.delete(d) : state.decades.add(d); filtersChanged(); return; }
      if (e.target.closest('[data-cxo-alltypes]')) { state.off.clear(); clearTime(); renderTypes(); filtersChanged(); return; }
      const tab = e.target.closest('[data-cxo-tab]'); if (tab) { state.tab = tab.dataset.cxoTab; panel.querySelectorAll('[data-cxo-tab]').forEach(b => b.setAttribute('aria-selected', String(b === tab))); panel.querySelectorAll('[data-cxo-pane]').forEach(p => { p.hidden = p.dataset.cxoPane !== state.tab; }); return; }
      const more = e.target.closest('[data-cxo-more]'); if (more) { const k = more.dataset.cxoMore; panel.querySelector(`ul[data-k="${k}"]`).innerHTML = panel._groups[k].map(x => sentence(x, panel._id)).join(''); more.remove(); }
    });
    // Pointing at (or tabbing to) a connection in the list previews it on the map.
    const listPreview = e => { const b = e.target.closest('.cxo-panel [data-cxo-go]'); if (b && !b.hasAttribute('data-cxo-trail')) preview(b.dataset.cxoGo); };
    root.addEventListener('mouseover', e => { if (e.target.closest('.cxo-panel')) listPreview(e); });
    root.addEventListener('mouseout', e => { if (e.target.closest('.cxo-panel [data-cxo-go]') && !e.relatedTarget?.closest?.('.cxo-panel [data-cxo-go]')) unpreview(); });
    root.addEventListener('focusin', e => { if (e.target.closest('.cxo-panel')) listPreview(e); });
    root.addEventListener('focusout', e => { if (e.target.closest('.cxo-panel [data-cxo-go]')) unpreview(); });
    searchEl.addEventListener('input', () => search(searchEl.value));
    searchEl.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!hits.length) return; hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; resultsEl.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', String(i === hi))); searchEl.setAttribute('aria-activedescendant', 'cxo-r' + hi); preview(hits[hi].id); }
      else if (e.key === 'Enter' && hits[hi]) { e.preventDefault(); const id = hits[hi].id; resultsEl.hidden = true; searchEl.value = ''; select(id, { resetTrail: true }); }
      else if (e.key === 'Escape') { resultsEl.hidden = true; unpreview(); }
    });
    document.addEventListener('click', e => { if (root && !e.target.closest('.cxo-search')) resultsEl.hidden = true; });
    // Note whether the photo viewer was open when the key went down, before its own handler closes it.
    let picWasOpen = false; window.addEventListener('keydown', () => { picWasOpen = document.documentElement.classList.contains('is-pic-open'); }, true);
    document.addEventListener('keydown', e => {
      if (!standalone && !document.querySelector('[data-page="connections"].is-active')) return;
      if (e.defaultPrevented || picWasOpen) return;   // the photo viewer had this key (Esc closes it, not the graph)
      const typing = /input|textarea/i.test(document.activeElement.tagName);
      if (e.key === 'Escape' && !typing && state.focus) overview();
      else if ((e.key === 'Backspace' && !typing) || (e.altKey && e.key === 'ArrowLeft')) { if (history.length) { e.preventDefault(); back(); } }
      else if (e.key === '/' && !typing) { e.preventDefault(); searchEl.focus(); }
    });
    let rt = 0; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { home = fitView(G.nodes.map(n => n.id), 20); scheduleSettle(0); renderHist(); }, 200); });
    return { focus(id) { if (!byId.has(id)) return false; select(id, { resetTrail: true }); return true; } };
  }

  // One viewer per document.
  window.NetworkGraph = {
    fromJSON, mount,
    install({ container = document.querySelector('[data-network-graph]'), records, graph, ...options } = {}) {
      if (!container) throw Error('Supply a container or add data-network-graph');
      if (!records && !graph) throw Error('Supply records or a prepared graph');
      return mount(container, { ...options, graph: records ? fromJSON(records) : graph, standalone: true });
    }
  };
})();
