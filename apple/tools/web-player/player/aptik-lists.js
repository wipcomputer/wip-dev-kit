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
// Defines window.AptikLists: { render(el, albums), entry(album), previews(data), idOf(album), key(album) }.

(function (root) {
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // The same id the player gives an entry when none is set (aptik-player.js, idOf's default)
  const slug = t => String(t || 'entry').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const idOf = a => (a && (a.id || a.anchor)) || 'works-' + slug(a && a.title);
  // The key of the album's track list (data-album): its Apple id if it has one, else its id
  const key = a => String(a.appleId || idOf(a));
  const ms = d => { if (d == null) return 0; if (typeof d === 'number') return Math.round(d * 1000); const m = String(d).match(/^(\d+):(\d\d)$/); return m ? (+m[1] * 60 + +m[2]) * 1000 : 0; };

  function entry(a) {
    return `<article class="credit-entry has-cover" id="${esc(idOf(a))}">`
      + (a.cover ? `<div class="ce-cover"><img src="${esc(a.cover)}" alt="" loading="lazy" decoding="async"></div>` : '')
      + `<div class="ce-body"><h3 class="ce-title">${esc(a.title)}</h3>`
      + `<p class="ce-meta">${a.artist ? `<strong>${esc(a.artist)}</strong>` : ''}${a.year ? `${a.artist ? ' · ' : ''}<span class="ce-year">${esc(a.year)}</span>` : ''}</p>`
      + `<ol class="ce-tracks ce-previews" data-album="${esc(key(a))}"${a.preview ? '' : ' data-whole'}${a.quality ? ` data-quality="${esc(a.quality)}"` : ''} hidden></ol></div></article>`;
  }
  function render(el, albums) { el.innerHTML = (albums || []).map(entry).join(''); return el; }

  function previews(data) {
    const albums = {};
    for (const kind of ['albums', 'mixes', 'soundtracks']) for (const a of (data && data[kind]) || []) {
      if (!a || !Array.isArray(a.tracks)) continue;   // tracks from previews.json (an Apple id)
      albums[key(a)] = { name: a.title, artist: a.artist, art: a.cover, released: a.released, copyright: a.copyright,
        tracks: a.tracks.map((t, i) => ({ n: i + 1, name: t.title, artist: t.artist, ...(t.art ? { art: t.art } : {}), preview: t.src, ms: ms(t.duration) })) };
    }
    return { albums, songs: {} };
  }

  root.AptikLists = { render, entry, previews, idOf, key };
})(typeof window !== 'undefined' ? window : globalThis);
