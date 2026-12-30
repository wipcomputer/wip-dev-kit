// Aptik Music Player: track lists from plain data (aptik-lists.js). MIT License. Copyright (c) 2026 WIP Computer, Inc.
// Part of WIP Computer Apple Kit.
//
// For a site that has no markup of its own for albums yet. It draws each album as the markup aptik-player.js plays
// (an entry with a cover, a title, the artist and year, and an empty track list the player fills), and turns the same
// data into the previews object the player reads, so no previews.json is needed:
//
//   const data = { owner: 'Example Artist', albums: [ ... ], mixes: [ ... ] };
//   AptikLists.render(document.querySelector('#albums'), data.albums);
//   AptikPlayer.mount({ data, previews: AptikLists.previews(data), owner: data.owner });
//
// An album (a mix has the same shape):
//   { id: 'first-light',            // optional: the entry's id on the page (default: works- and a slug of the title)
//     title: 'First Light', artist: 'Example Artist', year: 2024,
//     cover: 'covers/first-light.jpg',
//     released: '2024-03-01',       // optional: the release lines under the track list in the pop-out
//     quality: 'AAC 256',           // optional: the format shown under the scrubber (measure it; never guess)
//     copyright: '℗ 2024 Example Records',
//     links: ['https://music.apple.com/...', 'https://open.spotify.com/...'],   // optional: the ⋯ menu's "Available on"
//     tracks: [{ title: 'Morning', artist: 'Guest', src: 'audio/morning.m4a', duration: 182 }] }   // duration in seconds
//   src is any audio the browser plays (an Apple preview link, a file on the site) or an HLS playlist (.m3u8).
//   The tracks play whole, as songs hosted on the site. preview: true on an album marks them as 30-second previews
//   (each title then says "(preview)" until the listener connects Apple Music).
//   An album with an Apple id can leave tracks out and set appleId; then the tracks come from previews.json instead.
//
// Defines window.AptikLists: { render(el, albums), entry(album), card(album, options), renderCard(el, album, options), previews(data), idOf(album), key(album) }.

(function (root) {
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // The same id the player gives an entry when none is set (aptik-player.js, idOf's default)
  const slug = t => String(t || 'entry').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const idOf = a => (a && (a.id || a.anchor)) || 'works-' + slug(a && a.title);
  // The key of the album's track list (data-album): its Apple id if it has one, else its id
  const key = a => String(a.appleId || idOf(a));
  const ms = d => { if (d == null) return 0; if (typeof d === 'number') return Math.round(d * 1000); const m = String(d).match(/^(\d+):(\d\d)$/); return m ? (+m[1] * 60 + +m[2]) * 1000 : 0; };
  const fmtDate = d => { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); } catch (e) { return String(d || ''); } };
  const safeHref = u => { const s = String(u || '').trim(); if (!s || /[\x00-\x1f\x7f]/.test(s) || /^\/\//.test(s)) return ''; return /^(https?:\/\/|#|\/(?!\/)|\.\/|\.\.\/)/i.test(s) ? s : ''; };
  const safeNavMedia = u => { const s = String(u || '').trim(); if (!s || /[\x00-\x1f\x7f]/.test(s) || /^\/\//.test(s)) return ''; if (/^https?:\/\//i.test(s)) return s; return /^[^/?#]*:/.test(s) ? '' : s; };
  const safeMediaSrc = u => { const s = String(u || '').trim(); if (!s || /[\x00-\x1f\x7f]/.test(s) || /^\/\//.test(s)) return ''; if (/^blob:/i.test(s)) return s; return safeNavMedia(s); };
  const safeAspect = v => { const m = String(v || '').trim().match(/^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?$/); if (!m) return '16 / 9'; const w = parseFloat(m[1]), h = m[2] ? parseFloat(m[2]) : null; if (!(w > 0 && isFinite(w)) || (h !== null && !(h > 0 && isFinite(h)))) return '16 / 9'; return h !== null ? `${w} / ${h}` : String(w); };

  const I_PLAY = '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 4.7v14.6c0 1 1.1 1.6 1.9 1.1l11.4-7.3c.8-.5.8-1.7 0-2.2L9.1 3.6c-.8-.5-1.9.1-1.9 1.1z"/></svg>';
  const I_PAUSE = '<svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><rect x="5.6" y="4" width="4.6" height="16" rx="1.6"/><rect x="13.8" y="4" width="4.6" height="16" rx="1.6"/></svg>';
  const I_LIST = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const I_AUDIO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
  const I_VIDEO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="2.5"/><path d="M16 10.5l6-3.5v10l-6-3.5z"/></svg>';
  const I_EXPAND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-6.6 6.6M10 20H4v-6M4 20l6.6-6.6"/></svg>';
  const I_PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>';
  const I_TP = '<svg class="pl" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 4.7v14.6c0 1 1.1 1.6 1.9 1.1l11.4-7.3c.8-.5.8-1.7 0-2.2L9.1 3.6c-.8-.5-1.9.1-1.9 1.1z"/></svg><svg class="pz" viewBox="0 0 24 24" aria-hidden="true"><rect x="5.6" y="4" width="4.6" height="16" rx="1.6"/><rect x="13.8" y="4" width="4.6" height="16" rx="1.6"/></svg>';

  function entry(a) {
    const cover = safeMediaSrc(a.cover);
    return `<article class="credit-entry has-cover" id="${esc(idOf(a))}">`
      + (cover ? `<div class="ce-cover"><img src="${esc(cover)}" alt="" loading="lazy" decoding="async"></div>` : '')
      + `<div class="ce-body"><h3 class="ce-title">${esc(a.title)}</h3>`
      + `<p class="ce-meta">${a.artist ? `<strong>${esc(a.artist)}</strong>` : ''}${a.year ? `${a.artist ? ' · ' : ''}<span class="ce-year">${esc(a.year)}</span>` : ''}</p>`
      + `<ol class="ce-tracks ce-previews" data-album="${esc(key(a))}"${a.preview ? '' : ' data-whole'}${a.quality ? ` data-quality="${esc(a.quality)}"` : ''} hidden></ol></div></article>`;
  }
  function render(el, albums) { el.innerHTML = (albums || []).map(entry).join(''); return el; }

  function releaseLinesHtml(a, isVideo) {
    const lines = [];
    if (a.released) lines.push(fmtDate(a.released));
    const count = isVideo ? 1 : (a.audio ? 1 : (Array.isArray(a.tracks) ? a.tracks.length : 0));
    const secs = isVideo
      ? (ms(a.video && a.video.duration) / 1000)
      : (a.audio ? (ms(a.audio.duration) / 1000) : (Array.isArray(a.tracks) ? a.tracks.reduce((sum, t) => sum + ms(t.duration) / 1000, 0) : 0));
    const mins = Math.round(secs / 60);
    if (count > 0) {
      if (isVideo) {
        lines.push(secs >= 60 ? `1 video, ${mins} ${mins === 1 ? 'minute' : 'minutes'}` : (secs > 0 ? `1 video, ${Math.round(secs)} seconds` : '1 video'));
      } else {
        lines.push(`${count} ${count === 1 ? 'song' : 'songs'}${mins ? `, ${mins} ${mins === 1 ? 'minute' : 'minutes'}` : ''}`);
      }
    }
    if (a.copyright) lines.push(a.copyright);
    return lines.length ? `<div class="ce-release ce-release-tray"><div class="rb-lines">${lines.map(l => `<div>${esc(l)}</div>`).join('')}</div></div>` : '';
  }

  function releaseNotesHtml(a) {
    const groups = [];
    const notes = Array.isArray(a.notes) ? a.notes : (a.note ? [a.note] : []);
    if (notes.length) {
      groups.push(`<div class="rb-group rb-notes"><div class="rb-also">Liner notes</div>${notes.map(n => {
        const label = typeof n === 'string' ? n : (n && n.label) || '';
        const href = typeof n === 'object' && n ? safeHref(n.href) : '';
        return href ? `<a class="rb-note" href="${esc(href)}">${esc(label)}</a>` : `<div class="rb-note-text">${esc(label)}</div>`;
      }).join('')}</div>`);
    }
    const links = Array.isArray(a.links) ? a.links : [];
    const linkItems = links.map(l => {
      if (typeof l === 'string') {
        const href = safeHref(l);
        if (!href) return '';
        let host = href;
        try { host = new URL(href).hostname.replace(/^www\./, ''); } catch (e) {}
        return `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(host)}</a>`;
      }
      const href = l && safeHref(l.href);
      if (!href) return '';
      return `<a href="${esc(href)}"${/^https?:\/\//i.test(href) ? ' target="_blank" rel="noopener"' : ''}>${esc(l.label || href)}</a>`;
    }).filter(Boolean);
    if (linkItems.length) {
      groups.push(`<div class="rb-group"><div class="rb-also">Also on</div><div class="rb-links">${linkItems.join('')}</div></div>`);
    }
    return groups.length ? `<div class="ce-release ce-release-tl">${groups.join('')}</div>` : '';
  }

  // Render an embeddable player card with configurable constraints matching the Aptik Music Player spec:
  //   tray (true), open (false), menu (true), puller (true), tracks (null | 1..N), cue (true),
  //   notes (false), hoverPreview (true for video), shareWork (''), connect (bool, default !!album.preview).
  function card(a, options) {
    a = a || {};
    const opt = options || {};
    const vSrc = safeMediaSrc(a.video && a.video.src);
    const vOpenHref = safeNavMedia(vSrc);
    const isVideo = Boolean(vSrc);
    const aSrc = safeMediaSrc(a.audio && a.audio.src);
    const isHostedAudio = !isVideo && Boolean(aSrc);
    const tray = opt.tray !== false;
    const open = Boolean(opt.open);
    const menu = opt.menu !== false;
    const puller = opt.puller !== false;
    const cue = opt.cue !== false;
    const notes = Boolean(opt.notes);
    const hoverPreview = isVideo && opt.hoverPreview !== false;
    const shareWork = opt.shareWork ? String(opt.shareWork) : '';
    const connect = typeof opt.connect === 'boolean' ? opt.connect : Boolean(a.preview);
    const id = idOf(a);
    const title = a.title || '';
    const artist = a.artist || '';
    const trackCount = isVideo ? 1 : (isHostedAudio ? 1 : (Array.isArray(a.tracks) ? a.tracks.length : 0));
    const rawCap = Number.isInteger(opt.tracks) ? opt.tracks : 0;
    const trackCap = !isVideo && rawCap >= 1 && (trackCount === 0 || rawCap < trackCount) ? rawCap : 0;
    const pullerHtml = puller
      ? `<div class="ap-drawer-puller" aria-hidden="true"></div><button type="button" class="ap-drawer-puller-hit" aria-label="${open ? (isVideo ? 'Close video tray' : 'Close tracklist tray') : (isVideo ? 'Open video tray' : 'Open tracklist tray')}" aria-expanded="${open ? 'true' : 'false'}"></button>`
      : '';
    const notesHtml = releaseNotesHtml(a);
    const linesHtml = tray ? releaseLinesHtml(a, isVideo) : '';
    const metaSr = artist ? `<span class="ce-meta sr-only"><strong>${esc(artist)}</strong>${a.year ? ` · <span class="ce-year">${esc(a.year)}</span>` : ''}</span>` : (a.year ? `<span class="ce-meta sr-only"><span class="ce-year">${esc(a.year)}</span></span>` : '');

    if (isVideo) {
      const v = a.video;
      const poster = safeMediaSrc(v.poster || a.cover || '');
      const aspect = safeAspect(v.aspect);
      const vName = v.name || title;
      const vCap = v.caption || title;
      const vAlt = v.alt || title;
      return `<article class="credit-entry is-card ap-video-entry" id="${esc(id)}"${shareWork ? ` data-share-work="${esc(shareWork)}"` : ''}${notes ? '' : ' data-notes="off"'}>`
        + `<span class="ce-title sr-only">${esc(title)}</span>${metaSr}`
        + `<div class="ap-card-shell${puller ? '' : ' is-puller-off'}"${hoverPreview ? ' data-hover-preview="1"' : ''}>`
        + `<div class="play-card mix-card is-video-card" data-play-now="${esc(id)}" data-play-title="${esc(title)}">`
        + `<button type="button" class="hm-art is-wide" aria-label="Open ${esc(title)} in full player">${poster ? `<img src="${esc(poster)}" alt="" aria-hidden="true" loading="lazy" decoding="async">` : ''}</button>`
        + `<button type="button" class="hm-main" aria-label="Play ${esc(title)}"><span class="hm-text"><span class="hm-title">${esc(title)}</span>${artist ? `<span class="hm-artist">${esc(artist)}</span>` : ''}</span></button>`
        + `<span class="ap-play-ctrls">`
        + (cue ? `<span class="ap-media-pill" title="Video" aria-hidden="true">${I_VIDEO}</span>` : '')
        + (menu ? `<button type="button" class="hm-list" aria-label="${open ? 'Hide video' : 'Show video'}" aria-expanded="${open ? 'true' : 'false'}">${I_LIST}</button>` : '')
        + `<button type="button" class="hm-pp" aria-label="Play ${esc(title)}">${I_PLAY}${I_PAUSE}</button>`
        + `</span></div>`
        + `<div class="ce-tl ce-tl-quiet ce-video-drawer"${open ? '' : ' hidden'}>`
        + `<div class="ce-video-tray"><div class="ce-video-slot" style="--va:${esc(aspect)}">`
        + (poster ? `<img class="ce-video-poster" src="${esc(poster)}" alt="${esc(vAlt)}" loading="lazy" decoding="async">` : '')
        + `<button type="button" class="ce-video-hit" data-play-now="${esc(id)}" aria-label="Play ${esc(title)}"><span class="ce-video-play">${I_PLAY}</span></button>`
        + (vOpenHref ? `<a class="ce-video-open pic-link" href="${esc(vOpenHref)}"${poster ? ` data-pic="${esc(poster)}"` : ''} data-motion="${esc(vOpenHref)}" data-controls="1" data-caption="${esc(vCap)}" data-alt="${esc(vAlt)}" aria-label="View ${esc(title)} full screen" title="Full screen">${I_EXPAND}</a>` : '')
        + `<span class="ce-video-bar" aria-hidden="true"><i></i></span>`
        + `</div>${linesHtml}</div>`
        + `<ol class="ce-tracks ce-previews tp-list" data-video="${esc(vSrc)}" data-name="${esc(vName)}"${poster ? ` data-poster="${esc(poster)}"` : ''} data-aspect="${esc(aspect)}"${v.quality || a.quality ? ` data-quality="${esc(v.quality || a.quality)}"` : ''} data-collapsed="1" data-whole="1" hidden><li><span class="n">01</span><button type="button" class="tp" data-src="${esc(vSrc)}" aria-label="Play a preview of ${esc(vName)}">${I_TP}</button><span class="tp-name">${esc(vName)}${artist ? `<span class="tp-artist"> · ${esc(artist)}</span>` : ''}</span></li></ol>`
        + `</div>${pullerHtml}</div>${notesHtml}</article>`;
    }

    const cover = safeMediaSrc(a.cover || '');
    const capClass = trackCap > 0 ? ' ap-tracks-capped' : '';
    const capAttrs = trackCap > 0 ? ` data-track-cap="${trackCap}" style="--ap-track-cap:${trackCap}"` : '';
    const listAttrs = isHostedAudio
      ? `data-audio="${esc(aSrc)}" data-name="${esc(a.audio.name || title)}"${a.audio.quality || a.quality ? ` data-quality="${esc(a.audio.quality || a.quality)}"` : ''} data-collapsed="1"${open ? ' data-open="1"' : ''} data-whole="1"`
      : `data-album="${esc(key(a))}"${a.preview ? '' : ' data-whole="1"'}${a.quality ? ` data-quality="${esc(a.quality)}"` : ''} data-collapsed="1"${open ? ' data-open="1"' : ''}`;
    const connectHtml = connect && !isHostedAudio
      ? `<button type="button" class="ce-connect">${I_PERSON}<span>Connect to Apple Music</span></button>`
      : '';
    const olHtml = `<ol class="ce-tracks ce-previews${capClass}" ${listAttrs}${capAttrs}${open ? '' : ' hidden'}></ol>`;
    const drawerHtml = tray
      ? `<div class="ce-tl ce-tl-quiet ce-tray-drawer"${open ? '' : ' hidden'}><div class="ce-audio-tray">${connectHtml}${olHtml}<span class="ap-scroll-thumb" aria-hidden="true"></span>${linesHtml}</div></div>`
      : `<div class="ce-tl ce-tl-quiet"${open ? '' : ' hidden'}>${connectHtml}${olHtml}</div>`;
    return `<article class="credit-entry is-card ap-player-entry" id="${esc(id)}"${shareWork ? ` data-share-work="${esc(shareWork)}"` : ''}${notes ? '' : ' data-notes="off"'}>`
      + `<span class="ce-title sr-only">${esc(title)}</span>${metaSr}`
      + `<div class="ap-card-shell${puller ? '' : ' is-puller-off'}">`
      + `<div class="play-card mix-card" data-play-now="${esc(id)}" data-play-title="${esc(title)}"${!isHostedAudio ? ` data-album="${esc(key(a))}"` : ''}>`
      + `<button type="button" class="hm-art" aria-label="Open ${esc(title)} in full player">${cover ? `<img src="${esc(cover)}" alt="" aria-hidden="true" loading="lazy" decoding="async">` : ''}</button>`
      + `<button type="button" class="hm-main" aria-label="Play ${esc(title)}"><span class="hm-text"><span class="hm-title">${esc(title)}</span>${artist ? `<span class="hm-artist">${esc(artist)}</span>` : ''}</span></button>`
      + `<span class="ap-play-ctrls">`
      + (cue ? `<span class="ap-media-pill" title="Audio" aria-hidden="true">${I_AUDIO}</span>` : '')
      + (menu ? `<button type="button" class="hm-list" aria-label="${open ? 'Hide the tracks' : 'Show the tracks'}" aria-expanded="${open ? 'true' : 'false'}">${I_LIST}</button>` : '')
      + `<button type="button" class="hm-pp" aria-label="Play ${esc(title)}">${I_PLAY}${I_PAUSE}</button>`
      + `</span></div>`
      + `${drawerHtml}${pullerHtml}</div>${notesHtml}</article>`;
  }

  function renderCard(el, album, options) { el.innerHTML = card(album, options); return el; }

  function previews(data) {
    const albums = {};
    for (const kind of ['albums', 'scores', 'mixes', 'soundtracks']) for (const a of (data && data[kind]) || []) {
      if (!a || !Array.isArray(a.tracks)) continue;   // tracks from previews.json (an Apple id)
      const art = safeMediaSrc(a.cover);
      albums[key(a)] = { name: a.title, artist: a.artist, art, released: a.released, copyright: a.copyright,
        tracks: a.tracks.map((t, i) => {
          const tArt = t.art ? safeMediaSrc(t.art) : '';
          return { n: i + 1, ...(t.id ? { id: String(t.id) } : {}), name: t.title, artist: t.artist, ...(tArt ? { art: tArt } : {}), preview: safeMediaSrc(t.src), ms: ms(t.duration) };
        }) };
    }
    return { albums, songs: {} };
  }

  root.AptikLists = { render, entry, card, renderCard, previews, idOf, key };
})(typeof window !== 'undefined' ? window : globalThis);
