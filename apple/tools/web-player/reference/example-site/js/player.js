// The Aptik Music Player as it runs on a working site (copied from that site's index.html). MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Apple Kit.
// It expects the site's markup and helpers: lists with class tp-list, rows with a .tp play button (data-src) or li[data-song],
// album lists .ce-previews[data-album] inside .credit-entry (cover in .ce-cover img, title in .ce-title, year in .ce-year,
// artist in .ce-meta strong), playlist cards .playlist-card with a .pl-tracks-toggle and a .pl-thumb or .pl-thumb-wide cover,
// Aptik Music links .ce-aptik[data-album] and .pl-web, window.SITE_API (from the site's shared.js), window.SITE.works (the
// site's content, from its content.js: the discography, djMixes and soundtracks entries) and window.SITE.playlists,
// autoAnchor(item, prefix, title) (the site's helper that turns an entry into its id, such as works-example-album), the
// site's wordmark (.topbar .wordmark) for the idle bar, and js/musickit-config.js for sign-in.
// Phone player: wherever the site shows its menu button, (hover: none) and (pointer: coarse), (max-width: 833px). The pill's
// red close button (.mp-x) is added to body, and the pop-out player sets html.is-sheet-open while it's up. Two hooks for the
// site's own touch gestures (a side menu opened by a swipe, a pull from page to page): window.SITE_API.nearPlayer(x, y), true
// for a touch on or within 16px of the pill (or its x while it shows), and window.SITE_API.playerBusy(), true while the pill
// is being swiped, shows its x, is closing, or the pop-out player is open.
// The pop-out player on phones (.p-sheet) is one page: the player, then the track list, the release lines (date, songs and
// minutes, the copyright line), the gallery link and in-site links, then album rows (More by, Also in Discography,
// Soundtracks & Scores, or DJ Mixes (A&R) while a mix plays). Share and the ⋯ float at the top right; the mini player fades
// up inside it once scrolled. Desktop opens the pop-up big player (player.html) from the bar's cover, words and arrows.
// Entry fields it reads, all optional: playerArt (a cover for the players only), playerBackdrop (a poster that fills the top
// of the pop-out, with parallax), playerLinks ([{ label, page, section }]: links to pages on the site under the release
// lines), released and copyright (for a release not on Apple Music), artist and alias, story (a DJ mix with notes gets a
// Liner Notes link to its own entry), href, altHref, extraLinks and links (the services in the ⋯ menu). window.SITE.owner,
// optional, is the site owner's artist name: an entry whose alias carries it counts as theirs for More by.
// A hosted song's list can carry data-quality (such as "AAC 112"), shown under the scrubber; Apple's are AAC 256 or 64.
// Embedded Connect: a button.ce-connect in an entry's track list starts Apple's sign-in; html.am-can is set while signed out
// with sign-in possible, so the site's CSS can show it.
// The photo viewer: Open Gallery clicks the entry's gallery link (.ce-gallery-link a.pic-link, a.pic-link[data-gallery-start],
// .ce-gallery a.pic-link) and waits for html.is-pic-open to come and go, then brings the pop-out back.
// Volume on the desktop bar: an upright capsule over the speaker (below the bar near the top of the screen); a click on
// the speaker mutes and another brings the level back, without changing the saved level (localStorage player-volume).
// Player cards: a button with data-play-now="<entry id>" (a DJ mix's .play-card.mix-card[data-album] inside its entry,
// the home page's .home-mini) holding .hm-art (the cover), .hm-text (.hm-title, .hm-artist), on a mix card an optional
// list button (.hm-list, role="button", aria-expanded), and .hm-pp (.i-play and .i-pause icons). The card plays and pauses
// that entry's first track (is-playing while it plays); its cover plays and opens the player (the pop-out on phones, the
// pop-up on desktop); its list button opens and closes the tracks below the card without playing. A mix card stays hidden
// until previews.json has tracks for its album (then its img takes the album's art, and the list button shows for two
// tracks or more). The card is followed by the mix's tracks, out of sight until the list button opens them (data-open="1"
// shows them on load): <div class="ce-tl ce-tl-quiet" hidden><ol class="ce-tracks ce-previews" data-album="ID" data-collapsed="1" hidden></ol></div>.
// Card entries (an album, not a mix, drawn with the same card; on the site an entry with card: true): the same card and
// hidden tracks, an optional gallery link (<p class="ce-gallery-link"><a class="pic-link" ...>), the entry's cover as
// <a class="ce-cover ..." data-play-now="<entry id>">, and its title as <a data-play-open="<entry id>">, which plays it and
// opens the player. The white play button on the cover is added for a card entry too, except inside #works-djmixes.
// Lock screen and Dynamic Island: a cover saved as images/covers/ID.jpg is offered as a 512px copy at
// images/covers/512/ID.jpg first (make it with sips -Z 512, or fetch-previews.mjs on a Mac), then the large one.
// The mini player carries data-hts-avoid, so a highlight-to-share pill (a separate script) keeps clear of it.
// The site glue at the end of this file links to one track and shows how the site's gestures use those hooks. Treat it
// as a model to adapt; a standalone version is the next step.

    // Site helper (from the site's index.html, before the player block): the mark beside Apple Music in the ⋯ menu,
    // a music note in a rounded square, drawn here. It is not Apple's icon (other sites may not use that).
    window.SITE_API.amIcon = window.SITE_API.amIcon || '<svg class="am-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.4" y="2.4" width="19.2" height="19.2" rx="5.2" fill="none" stroke="currentColor" stroke-width="1.7"/><g transform="translate(5.6 5.4) scale(.54)"><path d="M18.6 3.4v11.4a3.1 3.1 0 1 1-1.7-2.8V7.5l-7.5 1.6v8.2a3.1 3.1 0 1 1-1.7-2.8V5.8c0-.6.4-1 .9-1.1l8.9-1.9c.6-.1 1.1.3 1.1.6z" fill="currentColor"/></g></svg>';

    // Preview player: a play button on each track that has a 30-second preview from Apple (data/previews.json): the
    // Discography albums on Apple Music and every playlist's tracklist. One plays at a time, and a list carries on to
    // its next track. Previews stream from Apple; no link out.
    (function previews() {
      // The filled, rounded play and pause of the players (Apple Music's shapes, drawn here), on every row too.
      const D_PLAY = 'M7.2 4.7v14.6c0 1 1.1 1.6 1.9 1.1l11.4-7.3c.8-.5.8-1.7 0-2.2L9.1 3.6c-.8-.5-1.9.1-1.9 1.1z', D_PAUSE = '<rect x="5.6" y="4" width="4.6" height="16" rx="1.6"/><rect x="13.8" y="4" width="4.6" height="16" rx="1.6"/>';
      const PLAY = `<svg class="pl" viewBox="0 0 24 24" aria-hidden="true"><path d="${D_PLAY}"/></svg><svg class="pz" viewBox="0 0 24 24" aria-hidden="true">${D_PAUSE}</svg>`;
      const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
      const len = ms => { if (!ms) return ''; const s = Math.round(ms / 1000); return `<span class="tp-len">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span>`; };
      window.SITE_API.trackLen = len;
      const btn = (src, name) => `<button type="button" class="tp" data-src="${esc(src)}" aria-label="Play a preview of ${esc(name)}">${PLAY}</button>`;
      let P = null;
      // Playlist rows (li[data-song]): the button goes before the title.
      // Playlist rows: number, then the play button, then the title with the artist under it (both in one column).
      const addPlayButtons = root => { if (!P) return; root.querySelectorAll('li[data-song]').forEach(li => { if (li.querySelector('.tp, .tp-gap')) return; const src = P.songs && P.songs[li.dataset.song]; const n = li.querySelector('.n'); if (!n) return;
        n.insertAdjacentHTML('afterend', src ? btn(src, li.dataset.name || li.querySelector('.t').textContent) : '<span class="tp-gap"></span>'); li.classList.add('has-tp'); }); };
      window.SITE_API.addPlayButtons = addPlayButtons;
      fetch('data/previews.json', { cache: 'no-cache' }).then(r => r.json()).then(data => { P = data;
        // Albums: the same track list as the site's others, numbered, a play button on each.
        for (const ol of document.querySelectorAll('.ce-previews[data-album]')) { const al = P.albums[ol.dataset.album]; if (!al || !al.tracks.length) continue;
          const tracks = ol.dataset.only ? al.tracks.filter(t => t.name === ol.dataset.only) : al.tracks; if (!tracks.length) continue;
          ol.classList.add('tp-list');
          ol.innerHTML = tracks.map((t, i) => `<li${t.id ? ` data-id="${t.id}"` : ''}><span class="n">${String(ol.dataset.only ? i + 1 : (t.n || i + 1)).padStart(2, '0')}</span>${t.preview ? btn(t.preview, t.name) : '<span class="tp-gap"></span>'}<span class="tp-name">${esc(t.name)}${t.artist ? `<span class="tp-artist"> · ${esc(t.artist)}</span>` : ''}</span>${len(t.ms)}</li>`).join('');
          if (ol.dataset.collapsed) { ol.closest('.ce-tl').hidden = false; if (ol.dataset.open) ol.hidden = false; } else ol.hidden = false; }   // data-open: a mix set to show its tracks on load
        document.querySelectorAll('.ce-previews[data-audio]').forEach(ol => { ol.classList.add('tp-list'); ol.innerHTML = `<li><span class="n">01</span>${btn(ol.dataset.audio, ol.dataset.name)}<span class="tp-name">${esc(ol.dataset.name)}</span></li>`; ol.hidden = false;
          fetch(ol.dataset.audio).then(r => r.text()).then(m => { const ms = [...m.matchAll(/#EXTINF:([\d.]+)/g)].reduce((a, x) => a + parseFloat(x[1]) * 1000, 0); if (ms) ol.querySelector('li').insertAdjacentHTML('beforeend', len(ms)); }).catch(() => {}); });   // a track hosted here (not on Apple Music)
        document.querySelectorAll('.pl-tracklist').forEach(addPlayButtons);   // any tracklist already open
        document.querySelectorAll('.ce-aptik[data-album]').forEach(a => { if (!(P.albums[a.dataset.album] || {}).tracks?.length) a.hidden = true; });
        document.querySelectorAll('.mix-card[data-album]').forEach(c => { const al = P.albums[c.dataset.album] || {}; c.hidden = !(al.tracks || []).length; const lb = c.querySelector('.hm-list'); if (lb) lb.hidden = (al.tracks || []).length < 2; if (al.art) { const im = c.querySelector('img'); if (im && !im.src.endsWith(al.art)) im.src = al.art; } });   // Apple has no tracks for it: no Aptik Music
        if (window.SITE_API.addArtPlay) window.SITE_API.addArtPlay();   // the play button on covers, now Aptik Music's links are settled
        restoreNow();   // phones: the pill back as it was before the reload, paused
      }).catch(() => {});
      const audio = new Audio(); audio.preload = 'none'; let cur = null;
      // Tracks hosted on this site stream in 20-second chunks (an HLS playlist, .m3u8), so there's no single file to save
      // from a link. Safari and iPhone play the playlist natively; other browsers rebuild it as it plays (Media Source),
      // fetching about a minute ahead. Apple's previews are plain links and play as they are.
      audio.disableRemotePlayback = true;
      const nativeHLS = !!audio.canPlayType('application/vnd.apple.mpegurl');
      let endStream = null, chain = null;   // chain: pieces played back to back where the browser can't stream them
      let eqSrc = null;   // the level bars (below): the same audio as pieces with their start times, for a silent copy to read
      let gen = 0;   // each attach() gets a number; a newer one wins, and an older one still loading stops where it is
      const attach = async url => {
        const my = ++gen; const stale = () => my !== gen;
        if (endStream) { endStream(); endStream = null; }
        chain = null; eqSrc = null;
        if (!/\.m3u8$/.test(url)) { audio.src = url; eqSrc = { pieces: [{ start: 0, d: Infinity, urls: [url] }] }; return; }
        const base = url.slice(0, url.lastIndexOf('/') + 1), text = await (await fetch(url)).text(), lines = text.split('\n'); if (stale()) return;
        const init = (text.match(/#EXT-X-MAP:URI="([^"]+)"/) || [])[1], segs = []; let total = 0;
        lines.forEach((l, i) => { const m = l.match(/^#EXTINF:([\d.]+)/); if (m) { segs.push({ start: total, d: +m[1], uri: (lines[i + 1] || '').trim() }); total += +m[1]; } });
        const mp3 = /\.mp3$/i.test((segs[0] || {}).uri || '');   // MP3 pieces (kept exactly as the original) or AAC chunks (fMP4)
        eqSrc = { pieces: segs.map(sg => ({ start: sg.start, d: sg.d, urls: init ? [base + init, base + sg.uri] : [base + sg.uri] })) };
        const MS = window.ManagedMediaSource || window.MediaSource;
        const type = mp3 ? 'audio/mpeg' : 'audio/mp4; codecs="mp4a.40.2"';
        if (!MS || !MS.isTypeSupported(type)) {
          if (!mp3 && nativeHLS) { audio.src = url; return; }   // Safari: the AAC playlist natively
          chain = { segs, base, i: 0 }; audio.src = base + segs[0].uri; return;   // no streaming for this kind: play the pieces back to back
        }
        const ms = new MS();
        audio.src = URL.createObjectURL(ms); await new Promise(r => ms.addEventListener('sourceopen', r, { once: true })); if (stale()) return;
        ms.duration = total; const sb = ms.addSourceBuffer(type); if (mp3) sb.mode = 'sequence';
        const put = (buf, at) => new Promise((ok, no) => { if (mp3) sb.timestampOffset = at; sb.addEventListener('updateend', ok, { once: true }); sb.addEventListener('error', no, { once: true }); sb.appendBuffer(buf); });
        if (init) await put(await (await fetch(base + init)).arrayBuffer(), 0);
        if (stale()) return;
        // A piece counts as loaded only while the browser still holds it: it lets go of audio far from the playhead
        // (a long piece doesn't fit at once), so going back to a part already heard fetches it again.
        const held = sg => { const b = sb.buffered; for (let k = 0; k < b.length; k++) if (b.start(k) <= sg.start + 0.25 && b.end(k) >= sg.start + sg.d - 0.25) return true; return false; };
        let busy = false, again = false, dead = false;
        const pump = async () => { if (dead) return; if (busy) { again = true; return; } busy = true;   // a seek during a fetch runs again after it
          do { again = false;
            try { const t = audio.currentTime; let i = segs.findIndex(sg => t < sg.start + sg.d); if (i < 0) i = segs.length - 1;   // at the very end: the last piece
              while (!dead && !again && i < segs.length && segs[i].start < t + 60) { if (!held(segs[i])) { const b = await (await fetch(base + segs[i].uri)).arrayBuffer(); if (dead) break; await put(b, segs[i].start); } i++; }
              if (!dead && held(segs[segs.length - 1]) && ms.readyState === 'open' && !sb.updating) ms.endOfStream(); } catch (e) {}   // the end is in: it can finish (more pieces can still be added)
          } while (again && !dead);
          busy = false; };
        audio.addEventListener('timeupdate', pump); audio.addEventListener('seeking', pump); audio.addEventListener('waiting', pump);
        endStream = () => { dead = true; audio.removeEventListener('timeupdate', pump); audio.removeEventListener('seeking', pump); audio.removeEventListener('waiting', pump); };
        await pump(); };
      const label = (li, playing) => { const b = li.querySelector('.tp'); b.setAttribute('aria-label', b.getAttribute('aria-label').replace(playing ? /^Play a preview of/ : /^Pause/, playing ? 'Pause' : 'Play a preview of')); };
      // The mini player: once a track is playing and you scroll away from it, a small bar shows what's on (the list,
      // the track, the artist) with previous, next and close. Clicking the words goes back to the track.
      const mini = document.createElement('div'); mini.className = 'mini-player'; mini.setAttribute('data-hts-avoid', ''); mini.setAttribute('role', 'region'); mini.setAttribute('aria-label', 'Now playing');
      // Apple-style filled icons and the music glyph, for the phone pill and the full player (below).
      const I_PLAY = '<path d="M7.2 4.7v14.6c0 1 1.1 1.6 1.9 1.1l11.4-7.3c.8-.5.8-1.7 0-2.2L9.1 3.6c-.8-.5-1.9.1-1.9 1.1z"/>', I_PAUSE = '<rect x="5.6" y="4" width="4.5" height="16" rx="1.2"/><rect x="13.9" y="4" width="4.5" height="16" rx="1.2"/>';
      const I_FWD = '<path d="M2.2 7v10c0 .9 1 1.4 1.7.9l7.2-5c.6-.4.6-1.4 0-1.8l-7.2-5c-.7-.5-1.7 0-1.7.9zM12.2 7v10c0 .9 1 1.4 1.7.9l7.2-5c.6-.4.6-1.4 0-1.8l-7.2-5c-.7-.5-1.7 0-1.7.9z"/>', I_BACK = `<g transform="matrix(-1 0 0 1 24 0)">${I_FWD}</g>`;
      const I_NOTE = '<path d="M18.6 3.4v11.4a3.1 3.1 0 1 1-1.7-2.8V7.5l-7.5 1.6v8.2a3.1 3.1 0 1 1-1.7-2.8V5.8c0-.6.4-1 .9-1.1l8.9-1.9c.6-.1 1.1.3 1.1.6z"/>';
      // Desktop shapes for the bar: repeat (a 1 inside for repeat one), the big player's expand arrows, volume (its waves follow the level).
      const ST = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
      const I_REP = `<path ${ST} d="M4 12.2V10.5c0-1.9 1.6-3.5 3.5-3.5h10M20 11.8v1.7c0 1.9-1.6 3.5-3.5 3.5h-10"/><path d="M16.6 3.8v6.4c0 .4.5.7.8.4l3.4-3.2c.2-.2.2-.6 0-.8l-3.4-3.2c-.3-.3-.8-.1-.8.4zM7.4 13.8v6.4c0 .4-.5.7-.8.4l-3.4-3.2c-.2-.2-.2-.6 0-.8l3.4-3.2c.3-.3.8-.1.8.4z"/><path class="one" d="M12.9 9.6v4.8h-1.5v-3.2l-.9.5v-1.4l1.2-.7z"/>`;
      const I_EXPAND = '<path d="M14 4h6v6M20 4l-6.6 6.6M10 20H4v-6M4 20l6.6-6.6"/>';
      const I_VOL = `<path d="M3.5 9.4c0-.6.4-1 1-1h2.6l4-3.4c.6-.5 1.6-.1 1.6.8v12.4c0 .9-1 1.3-1.6.8l-4-3.4H4.5c-.6 0-1-.4-1-1z"/><path class="w1" ${ST} d="M15.6 9.2c1.4 1.6 1.4 4 0 5.6"/><path class="w2" ${ST} d="M18.4 6.6c2.8 3 2.8 7.8 0 10.8"/><path class="mute" ${ST} d="M16 9.6l4.8 4.8M20.8 9.6L16 14.4"/>`;
      mini.innerHTML = `<button type="button" class="mp-btn mp-pp" aria-label="Pause"><svg class="i-play dk" viewBox="0 0 24 24"><path d="${D_PLAY}"/></svg><svg class="i-pause dk" viewBox="0 0 24 24">${D_PAUSE}</svg><svg class="i-play ph" viewBox="0 0 24 24">${I_PLAY}</svg><svg class="i-pause ph" viewBox="0 0 24 24">${I_PAUSE}</svg></button>
        <div class="mp-mid"><span class="mp-art" aria-hidden="true"><svg viewBox="0 0 24 24">${I_NOTE}</svg></span>
          <button type="button" class="mp-text" aria-label="Open the full player"><span class="mp-track"></span><span class="mp-artist"></span><span class="mp-list"></span><span class="mp-t1 mp-dk"></span><span class="mp-t2 mp-dk"></span></button>
          <div class="mp-seek mp-dk" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><span class="mp-times"><span class="mp-el">0:00</span><span class="mp-rem">-:--</span></span><b><i></i></b></div>
          <span class="mp-mark mp-dk" aria-hidden="true">${(document.querySelector('.topbar .wordmark') || {}).textContent || ''}</span></div>
        <button type="button" class="mp-btn mp-prev" aria-label="Previous track"><svg viewBox="0 0 24 24">${I_BACK}</svg></button>
        <button type="button" class="mp-btn mp-next" aria-label="Next track"><svg class="dk" viewBox="0 0 24 24">${I_FWD}</svg><svg class="ph" viewBox="0 0 24 24">${I_FWD}</svg></button>
        <button type="button" class="mp-btn mp-rep mp-dk" aria-label="Repeat: off"><svg viewBox="0 0 24 24">${I_REP}</svg></button>
        <button type="button" class="mp-btn mp-apple mp-line" aria-label="Sign in with Apple Music"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg></button>
        <button type="button" class="mp-btn mp-big mp-line" aria-label="Open the big player" title="Open the big player"><svg viewBox="0 0 24 24">${I_EXPAND}</svg></button>
        <span class="mp-volw mp-dk"><button type="button" class="mp-btn mp-vol lv2" aria-label="Mute" aria-pressed="false"><svg viewBox="0 0 24 24">${I_VOL}</svg></button><span class="mp-volpop"><span class="mp-volcard"><input type="range" min="0" max="1" step="0.01" value="1" aria-label="Volume" aria-orientation="vertical"></span></span></span>
        <button type="button" class="mp-btn mp-close mp-line" aria-label="Stop and close"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg></button>
        <span class="mp-bar"><i></i></span>
        <span class="mp-rz mp-rz-l mp-dk" aria-hidden="true"></span><span class="mp-rz mp-rz-r mp-dk" aria-hidden="true"></span>`;
      document.body.appendChild(mini);
      // Phones (touch, no hover): the full player, after Apple Music's Now Playing. A dark sheet that slides up over the
      // page from the pill: the artwork, the track and artist, a scrubber (drag to seek), previous / play / next and
      // the list it's from. Swipe it down, or the chevron, and the pill comes back. It drives the same audio and the
      // same row as the pill, so the music carries on through opening and closing. Desktop has it too, from the bar's cover.
      const phone = matchMedia('(hover: none) and (pointer: coarse), (max-width: 833px)')   /* the phone player (pill and full-screen sheet) wherever the site shows the menu button: phones, tablets and narrow windows */;
      const sheet = document.createElement('div'); sheet.className = 'p-sheet is-paused'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Now playing'); sheet.setAttribute('aria-hidden', 'true'); sheet.inert = true;
      sheet.innerHTML = `<div class="ps-bg"></div><div class="ps-shade"></div>
        <div class="ps-in">
          <span class="ps-grab" aria-hidden="true"></span>
          <div class="ps-top"><button type="button" class="ps-btn ps-down" aria-label="Small player"><svg viewBox="0 0 24 24"><path d="M5.5 9.5l6.5 5.5 6.5-5.5"/></svg></button><span class="ps-list"></span>
            <span class="ps-side"><button type="button" class="ps-btn ps-apple" aria-label="Sign in with Apple Music"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg></button><button type="button" class="ps-btn ps-close" aria-label="Stop and close"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg></button></span></div>
          <div class="ps-art"><img alt="" hidden><svg class="ps-glyph" viewBox="0 0 24 24" aria-hidden="true">${I_NOTE}</svg></div>
          <div class="ps-qhead"><div class="ps-qart"><img alt="" hidden><svg class="ps-glyph" viewBox="0 0 24 24" aria-hidden="true">${I_NOTE}</svg></div><div class="ps-qmeta"><div class="ps-qtitle"></div><div class="ps-qartist"></div></div></div>
          <div class="ps-queue" role="list" aria-label="Tracks"><div class="ps-qlist"></div><ol></ol></div>
          <span class="ps-gap"></span>
          <div class="ps-meta"><div class="ps-title"></div><div class="ps-artist"></div><button type="button" class="ps-more" aria-label="More" aria-haspopup="menu" aria-expanded="false" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></svg></button><div class="ps-menu" role="menu" aria-label="More"><div class="ps-mgal ps-mgroup"><button type="button" class="ps-mrow ps-mgallery" role="menuitem"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.6-4.6-9.4 8.6"/></svg><span class="ps-mname">Open Gallery</span></button></div><div class="ps-mout ps-mgroup"><div class="ps-mhead" aria-hidden="true">Available on</div><div class="ps-mlist" role="group" aria-label="Available on"></div></div><div class="ps-msign ps-mgroup" hidden><button type="button" class="ps-mrow ps-mlogout" role="menuitem"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><g class="i-out"><path d="M13.5 4.5h-6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h6"/><path d="M11 12h9.5M17 8.5l3.5 3.5-3.5 3.5"/></g><g class="i-in"><path d="M10.5 4.5h6a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-6"/><path d="M3.5 12H13M9.5 8.5 13 12l-3.5 3.5"/></g></svg><span class="ps-mname"><span class="ps-mlbl">Log Out</span><small>Apple Music</small></span></button></div></div></div>
          <div class="ps-scrub" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><div class="ps-track"><b><i></i></b></div><div class="ps-times"><span class="ps-el">0:00</span><span class="ps-q" aria-label="Audio format"></span><span class="ps-rem">-:--</span></div></div>
          <div class="ps-ctl"><button type="button" class="ps-prev" aria-label="Previous track"><svg viewBox="0 0 24 24">${I_BACK}</svg></button><button type="button" class="ps-pp" aria-label="Play"><svg class="i-play" viewBox="0 0 24 24">${I_PLAY}</svg><svg class="i-pause" viewBox="0 0 24 24">${I_PAUSE}</svg></button><button type="button" class="ps-next" aria-label="Next track"><svg viewBox="0 0 24 24">${I_FWD}</svg></button></div>
          <button type="button" class="ps-connect" data-state="off"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg><span class="ps-cl">Connect Apple Music</span><span class="ps-cn"></span></button>
          <span class="ps-end"></span>
          <div class="ps-foot"><button type="button" class="ps-btn ps-qbtn" aria-label="Show the tracks" aria-pressed="false" hidden><svg viewBox="0 0 24 24"><path d="M4 6.5h16M4 12h16M4 17.5h16"/></svg></button></div>
        </div>`;
      document.body.appendChild(sheet);
      const $s = q => sheet.querySelector(q);
      // The artwork for a row: a playlist's cover, else the Works entry's cover (the album's own entry if the row's has
      // none). Nothing found: the dark square with the music glyph.
      const artOf = li => { const card = li.closest('.playlist-card');
        if (card) { const a = card.querySelector('.pl-thumb[href], .pl-thumb-wide[href]'); if (a) return a.getAttribute('href'); const im = card.querySelector('.pl-thumb img, .pl-thumb-wide img'); return im ? im.getAttribute('src') : null; }
        const own = li.closest('.credit-entry'), ol = li.closest('ol'), cov = el => { const im = el && el.querySelector('.ce-cover img'); return im ? im.getAttribute('src') : null; };
        // The real cover first: Apple's artwork for an album or mix (saved in images/covers), else the entry's own
        // cover photo (not the drawn version), else whatever cover the page shows.
        const W = window.SITE.works, item = own && [...(W.discography || []), ...(W.djMixes || []), ...(W.soundtracks || [])].find(it => autoAnchor(it, 'works-', it.title) === own.id);
        if (item && item.playerArt) return item.playerArt;   /* artwork for the players only (a film's soundtrack cover), never shown on the page */
        const al = ol && ol.dataset.album && P && P.albums[ol.dataset.album]; if (al && al.art) return al.art;
        if (item && item.image && !/hedcut/.test(item.image)) return item.image;
        let src = cov(own);
        if (!src && ol && ol.dataset.album) for (const e of document.querySelectorAll(`.credit-entry:has(.ce-previews[data-album="${ol.dataset.album}"])`)) if ((src = cov(e))) break;
        return src; };
      const abs = u => { try { return new URL(u, location.href).href; } catch (e) { return u; } };
      const setArt = (box, src) => { const im = box.querySelector('img'); box.classList.toggle('has-art', !!src);
        if (!src) { if (im) { im.hidden = true; im.removeAttribute('src'); } return; }
        const img = im || box.appendChild(document.createElement('img')); img.alt = ''; img.hidden = false; img.onerror = () => { img.hidden = true; box.classList.remove('has-art'); }; if (img.getAttribute('src') !== src) img.src = src; };
      // Phones: the ⋯ beside the title and artist, as in Apple Music's Now Playing, opens a small dark card. On top, Open
      // Gallery when the track's entry has pictures (a playlist: its cover): the full player closes, the pill comes back,
      // and the photo viewer opens at the first picture. Under a hairline, Open in, a hairline, then the services the
      // entry (or playlist) links to, Apple Music, Spotify and Bandcamp, only the ones it has, each in a new tab. Simple
      // lists, so more can join later. Nothing to show: no ⋯. A tap outside it or on the ⋯ again closes it. Desktop's
      // sheet doesn't show it yet.
      const moreBtn = $s('.ps-more'), moreMenu = $s('.ps-menu'); moreMenu.inert = true;
      const GLOBE = '<svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z"/></svg>';   // a service with no mark of its own
      const OUTS = [['Apple Music', /\/\/music\.apple\.com\//], ['Spotify', /\/\/open\.spotify\.com\//], ['Bandcamp', /bandcamp\.com\//], ['[untitled]', /\/\/untitled\.stream\//]];
      const entryOf = li => { const card = li.closest('.playlist-card'), S = window.SITE;
        if (card) return (S.playlists || []).find(p => autoAnchor(p, 'pl-', p.title) === card.id);
        const own = li.closest('.credit-entry'), W = S.works; return own && [...(W.discography || []), ...(W.djMixes || []), ...(W.soundtracks || [])].find(it => autoAnchor(it, 'works-', it.title) === own.id); };
      const outLinks = li => { const it = li && entryOf(li); if (!it) return [];
        const urls = [it.href, it.altHref, ...(it.extraLinks || []).map(x => x && x.href), ...(it.links || []).map(x => typeof x === 'string' ? x : x && x.href)].filter(u => typeof u === 'string');
        return OUTS.map(([name, re]) => [name, urls.find(u => re.test(u))]).filter(x => x[1]); };
      const setMore = on => { moreMenu.classList.toggle('is-open', on); moreBtn.setAttribute('aria-expanded', String(on)); moreMenu.inert = !on; };
      // The picture that opens the entry's gallery: its gallery link, its cover, its first picture; a playlist's cover.
      const galleryOf = li => { const card = li && li.closest('.playlist-card'); if (card) return card.querySelector('a.pl-thumb-wide.pic-link, a.pl-thumb.pic-link');
        const own = li && li.closest('.credit-entry'); return own && own.querySelector('.ce-gallery-link a.pic-link, a.pic-link[data-gallery-start], .ce-gallery a.pic-link'); };
      let moreLi = null;
      const paintMore = li => { setMore(false); moreLi = li; const L = outLinks(li), g = galleryOf(li); moreBtn.hidden = !L.length && !g;
        $s('.ps-mgal').hidden = !g; $s('.ps-mout').hidden = !L.length;
        $s('.ps-mlist').innerHTML = L.map(([name, url]) => `<a class="ps-mrow" role="menuitem" href="${esc(url)}" target="_blank" rel="noopener">${name === 'Apple Music' ? window.SITE_API.amIcon : GLOBE}<span class="ps-mname">${name}</span><svg class="ps-marr" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v10M7 17 17 7"/></svg></a>`).join('');
        paintSignRow(); };
      // Signed in to Apple Music: Log Out sits at the foot of the ⋯ menu (the ⋯ shows for it even with nothing else in it).
      // The foot of the menu is one or the other: Log In (Apple Music) when signed out, Log Out when signed in. A song
      // hosted on the site needs neither.
      const paintSignRow = () => { const on = typeof window.SITE_API.signedIn === 'function' && window.SITE_API.signedIn(), ready = !!(window.MUSICKIT_CONFIG && window.MUSICKIT_CONFIG.developerToken);
        const show = (on || ready) && !(moreLi && moreLi.closest('.ce-previews[data-audio]'));
        $s('.ps-msign').hidden = !show; $s('.ps-mlogout').dataset.on = on ? '1' : ''; $s('.ps-mlogout .ps-mlbl').textContent = on ? 'Log Out' : 'Log In';
        moreBtn.hidden = !outLinks(moreLi).length && !galleryOf(moreLi) && !show; };
      window.SITE_API.paintSignRow = paintSignRow;
      $s('.ps-mlogout').addEventListener('click', () => { const on = $s('.ps-mlogout').dataset.on === '1'; setMore(false);
        if (on) { window.SITE_API.signOut && window.SITE_API.signOut(); } else if (window.SITE_API.signInNow) window.SITE_API.signInNow(); });   // Log In: straight to Apple's sign-in, inside the tap
      let backToSheet = false;   // set when the ⋯ menu opened a gallery: the photo viewer's close brings the pop-out player back
      new MutationObserver(() => { const open = document.documentElement.classList.contains('is-pic-open'); if (open) backToSheet = backToSheet === 'pending' ? 'open' : backToSheet; else if (backToSheet === 'open') { backToSheet = false; setTimeout(openSheet, 60); } })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      $s('.ps-mgallery').addEventListener('click', () => { const g = galleryOf(moreLi); setMore(false); closeSheet(); if (!g) return; backToSheet = 'pending';
        setTimeout(() => g.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })), 340); });   // once the sheet is down: the photo viewer
      moreBtn.addEventListener('click', () => setMore(!moreMenu.classList.contains('is-open')));
      moreMenu.addEventListener('click', e => { if (e.target.closest('a')) setTimeout(() => setMore(false), 0); });
      document.addEventListener('pointerdown', e => { if (moreMenu.classList.contains('is-open') && !moreMenu.contains(e.target) && !moreBtn.contains(e.target) && !(e.target.closest && e.target.closest('.ps-pmore'))) setMore(false); }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && moreMenu.classList.contains('is-open')) { e.stopPropagation(); setMore(false); moreBtn.focus(); } }, true);
      const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      // Apple plays a track only when signed in and the track is on Apple Music; a song hosted on this site always plays here.
      const onApple = li => !!li && !li.closest('.ce-previews[data-audio]') && !!(li.dataset.song || li.dataset.id);
      const am = () => !!mk && onApple(cur);
      const pos = () => am() ? { t: mk.currentPlaybackTime || 0, d: mk.currentPlaybackDuration || 0 } : { t: audio.currentTime || 0, d: isFinite(audio.duration) ? audio.duration : 0 };
      const seek = t => { if (am()) mk.seekToTime(t); else { try { audio.currentTime = t; } catch (e) {} } };
      // Lock screen and Control Center (every platform): the track, artist, list and cover, the controls and the position.
      const MS = 'mediaSession' in navigator ? navigator.mediaSession : null;
      const msSet = (act, fn) => { try { MS.setActionHandler(act, fn); } catch (e) {} };
      // Previous and next track arrows, never Apple's ±10 seconds: MusicKit sets its own seek-back/forward buttons when it
      // plays, so ours go back on after it (msWire again on its events), and the ±10 handlers are cleared.
      const msWire = () => { if (!MS) return;
        msSet('play', () => { if (cur && isPaused()) toggle(); }); msSet('pause', () => { if (cur && !isPaused()) toggle(); });
        msSet('previoustrack', () => step(-1)); msSet('nexttrack', () => step(1));
        msSet('seekbackward', null); msSet('seekforward', null);
        msSet('seekto', d => { if (d && d.seekTime != null) { seek(d.seekTime); msPos(true); } }); };
      msWire();
      let msLast = 0;
      const msPos = force => { if (!MS || !MS.setPositionState || !cur) return; const now = Date.now(); if (!force && now - msLast < 1000) return; msLast = now;
        const { t, d } = pos(); if (!(d > 0) || !isFinite(d)) return; try { MS.setPositionState({ duration: d, playbackRate: 1, position: Math.min(Math.max(0, t), d) }); } catch (e) {} };
      let artNow = null;
      // The pop-up big player follows the page: play a different album, mix or playlist here and it reloads with that one
      // (within one list it already follows track by track).
      // A 30-second preview says so after its title, '(preview)'; signed in to Apple Music, or a song hosted here (whole), the title alone.
      const shownTitle = (li, t) => t + (!mk && li && !li.closest('.ce-previews[data-audio]') ? ' (preview)' : '');
      // What's really playing, under the scrubber as in Apple Music: Apple's previews are AAC 256; full tracks after sign-in
      // AAC at Apple's chosen rate (256, or 64 on a slow line); a song hosted here, its measured format. Never Lossless.
      const Q_GLYPH = '<svg viewBox="0 0 16 10" aria-hidden="true"><path d="M1 5c1.2-3.6 2.4-3.6 3.5 0s2.3 3.6 3.5 0 2.3-3.6 3.5 0 2.3 3.6 3.5 0"/></svg>';
      const qualityOf = li => { if (!li) return ''; const ol = li.closest('ol'); if (ol && ol.dataset.audio) return ol.dataset.quality || '';
        if (typeof mk !== 'undefined' && mk && onApple(li)) { const b = +mk.bitrate || 256; return 'AAC ' + (b >= 200 ? 256 : 64); } return 'AAC 256'; };
      const paintQ = li => { const el = $s('.ps-q'); if (!el) return; const q = qualityOf(li || cur); el.innerHTML = q ? Q_GLYPH + '<span></span>' : ''; if (q) el.querySelector('span').textContent = q; };
      window.SITE_API.paintQ = paintQ;
      let bigKey = null;
      const syncBig = li => { try { if (typeof bigWin === 'undefined' || !bigWin || bigWin.closed || !li) return; const sp = specOf(li); if (!sp || sp.q === bigKey) return; bigKey = sp.q; bigWin.location.replace(`player.html?${sp.q}&i=${sp.i}`); } catch (e) {} };
      const nowShow = (li, i) => { syncBig(li); paintMore(li); artNow = artOf(li); setArt(mini.querySelector('.mp-art'), artNow); setArt($s('.ps-art'), artNow); setArt($s('.ps-qart'), artNow);
        $s('.ps-qtitle').textContent = i.track; $s('.ps-qartist').textContent = i.artist; paintQueue(li, i);
        $s('.ps-bg').style.backgroundImage = artNow ? `url("${abs(artNow).replace(/"/g, '%22')}")` : '';
        paintQ(li); setMq($s('.ps-title'), shownTitle(li, i.track)); setMq($s('.ps-artist'), i.artist || '');   /* each scrolls on its own, only when it doesn't fit */ $s('.ps-list').textContent = i.list; paintTime(0, 0);
        setMeta(i); };
      // Lock screen and Dynamic Island: the cover at a size iPhone accepts (a 512px copy of Apple's artwork, made with sips
      // into images/covers/512), with its size and type stated, and set again once playback starts (Safari can drop
      // metadata set before the audio is playing).
      let metaNow = null;
      const artSet = u => { if (!u) return []; const a = abs(u), type = /\.png$/i.test(a) ? 'image/png' : 'image/jpeg';
        return /\/covers\/\d+\.jpg$/.test(a) ? [{ src: a.replace(/\/covers\/(\d+)\.jpg$/, '/covers/512/$1.jpg'), sizes: '512x512', type }, { src: a, sizes: '1400x1400', type }] : [{ src: a, sizes: '512x512', type }]; };
      const setMeta = i => { if (i) metaNow = i; if (!MS || !window.MediaMetadata || !metaNow) return;
        try { MS.metadata = new MediaMetadata({ title: metaNow.track, artist: metaNow.artist, album: metaNow.list, artwork: artSet(artNow) }); } catch (e) {} };
      audio.addEventListener('playing', () => setMeta());
      let scrubbing = null;
      const paintTime = (t, d) => { $s('.ps-track i').style.width = (d > 0 ? Math.min(100, 100 * t / d) : 0) + '%';
        $s('.ps-el').textContent = fmt(t); $s('.ps-rem').textContent = d > 0 ? '-' + fmt(d - Math.floor(t)) : '-:--';
        const sc = $s('.ps-scrub'); sc.setAttribute('aria-valuemax', String(Math.round(d))); sc.setAttribute('aria-valuenow', String(Math.round(t))); };
      let dseek = null;   // the desktop bar's seek, while pressed
      const paintBar = (t, d) => { mini.querySelector('.mp-seek i').style.width = (d > 0 ? Math.min(100, 100 * t / d) : 0) + '%';
        mini.querySelector('.mp-el').textContent = fmt(t); mini.querySelector('.mp-rem').textContent = d > 0 ? '-' + fmt(d - Math.floor(t)) : '-:--';
        const sk = mini.querySelector('.mp-seek'); sk.setAttribute('aria-valuemax', String(Math.round(d))); sk.setAttribute('aria-valuenow', String(Math.round(t))); };
      const tick = () => { const { t, d } = pos(); if (!dseek) paintBar(t, d); if (scrubbing) return; paintTime(t, d); };
      const nowPaint = () => { const paused = !cur || isPaused(); sheet.classList.toggle('is-paused', paused); $s('.ps-pp').setAttribute('aria-label', paused ? 'Play' : 'Pause');
        if (MS) { try { MS.playbackState = !cur ? 'none' : paused ? 'paused' : 'playing'; } catch (e) {} msPos(true); }
        if (!cur) setTimeout(() => { if (!cur && sheet.classList.contains('is-open')) closeSheet(); }, 0); tick(); };   // stopped for good (not just between two tracks): the sheet goes too
      let loop = 0; const run = () => { tick(); loop = sheet.classList.contains('is-open') ? requestAnimationFrame(run) : 0; };
      audio.addEventListener('timeupdate', () => { msPos(false); if (!loop) tick(); });
      audio.addEventListener('loadedmetadata', () => { tick(); msPos(true); }); audio.addEventListener('durationchange', tick);
      let sheetFrom = null;   // desktop: where the focus was, to put it back on close
      // Phones: Safari colours its status bar and toolbar from the page; while the pop-out player is up they go dark with it,
      // every time: the theme colour, and the page's own background (what Safari samples), both dark until it closes.
      // Only while it's up: without a theme colour Safari carries the page itself into its bars (a white one painted a band under the mini player).
      const browserTint = dark => { let m = document.querySelector('meta[name="theme-color"]');
        if (dark) { if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); } m.setAttribute('content', '#1c1c1e'); } else if (m) m.remove(); };
      const openSheet = () => { if (!cur) return; if (sheet.classList.contains('is-open')) return;   /* open already: stay where it is */ { const sc = $s('.ps-in'); if (sc && !sheet.classList.contains('is-open')) { sc.scrollTop = 0; sheet.classList.remove('is-scrolled', 'is-more-up'); moreBtn.style.opacity = ''; mini.style.removeProperty('--over'); } } if (!phone.matches && !sheet.classList.contains('is-open')) sheetFrom = document.activeElement; tick(); sheet.inert = false; sheet.removeAttribute('aria-hidden'); sheet.style.transform = ''; sheet.classList.remove('is-dragging');
        sheet._openedAt = Date.now(); sheet.classList.add('is-open'); document.documentElement.classList.add('is-sheet-open'); mini.classList.add('is-sheet'); browserTint(true);
        if (!loop) loop = requestAnimationFrame(run); $s('.ps-down').focus({ preventScroll: true }); requestAnimationFrame(phMarquee); };
      // The tap that opened the pop-out player (on the mini player) mustn't also land on what's now under the finger, such as a track in the list.
      sheet.addEventListener('click', e => { if (Date.now() - (sheet._openedAt || 0) < 450) { e.preventDefault(); e.stopPropagation(); } }, true);
      const closeSheet = () => { setMore(false); sheet.style.transform = ''; sheet.classList.remove('is-open', 'is-dragging', 'is-queue'); qBtn.setAttribute('aria-pressed', 'false'); qBtn.setAttribute('aria-label', 'Show the tracks'); sheet.inert = true; sheet.setAttribute('aria-hidden', 'true');
        document.documentElement.classList.remove('is-sheet-open'); mini.classList.remove('is-sheet', 'is-over'); browserTint(false);
        const f = sheetFrom; sheetFrom = null; if (f && f !== document.body && f.isConnected && !phone.matches && !mini.contains(f)) { try { f.focus({ preventScroll: true }); } catch (e) {} } };
      window.SITE_API.openPlayer = openSheet;
      // Tap anywhere on the pill but its buttons: the full player.
      mini.addEventListener('click', e => { if (!phone.matches || e.target.closest('.mp-btn')) return;
        if (sheet.classList.contains('is-open')) { toggle(); return; }   /* the mini player inside the pop-out player: a tap plays and pauses (swipes still change track) */
        openSheet(); });
      phone.addEventListener('change', m => { if (!m.matches) closeSheet(); });
      // Two swipes on the pill, after Apple Music's mini player; where the touch starts decides which.
      // On the cover, the track and the artist (up to a little left of play): sideways changes track, left for the next,
      // right for the previous. The cover and the words follow the finger (damped, never over the buttons); let go far
      // enough (or with a flick) and they slide off as the new track's slide in. No track that way (greyed: none before
      // the first, none after the last, neither for a single) or a short swipe: they spring back.
      // From about 24px left of play to the right edge (play and next): swipe left to close, as on a message in iOS Mail:
      // the pill slides with the finger and a red round × shows on its right. Past about 40% of its width (or a tap on
      // the ×) the player stops and goes, the same as the ×'s close; a short swipe springs back, or stays open on the ×
      // until a tap elsewhere or a swipe back. Rightward there does nothing (it springs back), and a tap on play or next
      // is still a tap. Mostly up or down in the first 10px: the page scrolls as usual. A tap without a swipe anywhere
      // but the buttons still opens the full player.
      const mx = document.createElement('button'); mx.type = 'button'; mx.className = 'mp-x'; mx.tabIndex = -1; mx.setAttribute('aria-label', 'Stop and close'); mx.setAttribute('aria-hidden', 'true');
      mx.innerHTML = '<span class="mp-xc"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></span>';
      document.body.appendChild(mx);
      const XOPEN = 76; let pw = null, pOpen = false, pSwiped = 0, pClosing = false;
      const pillX = (x, anim) => { mini.classList.toggle('is-swiping', !anim); mini.classList.toggle('is-swiped', !!anim); mini.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
        const f = Math.max(0, Math.min(1, -x / XOPEN)); mx.classList.toggle('is-dragging', !anim);
        mx.style.opacity = x < 0 ? String(f) : ''; mx.style.transform = x < 0 ? `scale(${.6 + .4 * f})` : ''; mx.classList.toggle('is-past', -x > mini.offsetWidth * .4); };
      const setOpen = on => { pOpen = on; mx.classList.toggle('is-on', on); mx.tabIndex = on ? 0 : -1; if (on) mx.removeAttribute('aria-hidden'); else mx.setAttribute('aria-hidden', 'true'); };
      const shutPill = () => { setOpen(false); pillX(0, true); };
      const closePill = () => { if (pClosing) return;
        // Inside the pop-out player, the swipe away closes the pop-out instead: the music keeps playing in the mini player on the page.
        if (sheet.classList.contains('is-open')) { pClosing = true; setOpen(false); pillX(-(innerWidth + 40), true); mx.style.opacity = '0';
          setTimeout(() => { closeSheet(); mini.classList.add('is-swiping'); mini.classList.remove('is-swiped'); mini.style.transform = ''; mx.style.opacity = mx.style.transform = ''; mx.classList.remove('is-past', 'is-dragging');
            void mini.offsetWidth; mini.classList.remove('is-swiping'); pClosing = false; }, 200); return; }
        pClosing = true; setOpen(false); pillX(-(innerWidth + 40), true); mx.style.opacity = '0';
        setTimeout(() => mini.querySelector('.mp-close').click(), 160);
        setTimeout(() => { mini.classList.add('is-swiping'); mini.classList.remove('is-swiped'); mini.style.transform = ''; mx.style.opacity = mx.style.transform = ''; mx.classList.remove('is-past', 'is-dragging');
          void mini.offsetWidth; mini.classList.remove('is-swiping'); pClosing = false; }, 420); };   // gone: the next track starts with the pill as new
      mx.addEventListener('click', closePill);
      // The track swipe moves the cover and the words t px, each clipped to the pill's left edge and play's left (w: their
      // places at rest, measured as the swipe starts). keep: t 0 with the clip still set, so a slide back eases all the way.
      const tEls = () => [mini.querySelector('.mp-art'), mini.querySelector('.mp-text')];
      let tAnim = 0;
      const tPut = (t, w, op, keep) => tEls().forEach((el, i) => { const n = w.r[i], on = t || keep;
        el.style.translate = on ? `${t}px 0` : ''; el.style.clipPath = on ? `inset(-12px ${Math.max(0, n.R + t - w.R)}px -12px ${Math.max(0, w.L - n.L - t)}px)` : ''; el.style.opacity = op == null ? '' : String(op); });
      const tBack = w => { clearTimeout(tAnim); mini.classList.add('is-tslide'); tPut(0, w, null, true);
        tAnim = setTimeout(() => { mini.classList.remove('is-tslide'); tPut(0, w); tAnim = 0; }, 340); };
      const tSlide = (w, dir) => { clearTimeout(tAnim); mini.classList.add('is-tout'); tPut(-dir * 90, w, 0);
        tAnim = setTimeout(() => { step(dir); mini.classList.remove('is-tout'); tPut(dir * 90, w, 0); void mini.offsetWidth; tBack(w); }, 150); };
      mini.addEventListener('pointerdown', e => { if (!phone.matches || e.pointerType === 'mouse' || !cur || pClosing) return;
        const mode = pOpen || e.clientX >= mini.querySelector('.mp-pp').getBoundingClientRect().left - 24 ? 'close' : 'track';
        if (mode === 'track' && tAnim) return;   // the last track swipe is still settling
        pw = { id: e.pointerId, x0: e.clientX, y0: e.clientY, axis: null, mode, dx: 0, base: pOpen ? -XOPEN : 0, x: pOpen ? -XOPEN : 0, px: e.clientX, pt: e.timeStamp, vx: 0 }; });
      mini.addEventListener('pointermove', e => { if (!pw || e.pointerId !== pw.id) return; const rx = e.clientX - pw.x0, ry = e.clientY - pw.y0;
        if (!pw.axis) { if (Math.hypot(rx, ry) < 10) return; if (Math.abs(ry) >= Math.abs(rx)) { pw = null; return; }   // up or down: the page's scroll
          pw.axis = 'x'; try { mini.setPointerCapture(e.pointerId); } catch (err) {}
          if (pw.mode === 'track') { const r = tEls().map(el => { const b = el.getBoundingClientRect(); return { L: b.left, R: b.right }; });
            pw.w = { L: mini.getBoundingClientRect().left + 1, R: r[1].R, r }; pw.can = { 1: canStep(1), '-1': canStep(-1) }; } }
        const dt = e.timeStamp - pw.pt; if (dt > 0) pw.vx = 0.7 * ((e.clientX - pw.px) / dt) + 0.3 * pw.vx; pw.px = e.clientX; pw.pt = e.timeStamp;
        if (pw.mode === 'track') { const a = Math.abs(rx), free = pw.can[rx < 0 ? 1 : -1]; pw.dx = rx; tPut(Math.sign(rx) * (free ? Math.min(a * .5, 50 + a * .15) : Math.min(a * .2, 30)), pw.w, null, true); return; }
        let x = pw.base + rx; if (x > 0) x *= .2; pw.x = x; pillX(x); });
      const endPill = e => { if (!pw || e.pointerId !== pw.id) return; const p = pw; pw = null; if (p.axis !== 'x') return; pSwiped = performance.now();
        if (p.mode === 'track') { const dir = p.dx < 0 ? 1 : -1, a = Math.abs(p.dx);
          if (e.type === 'pointerup' && p.can[dir] && (a > 70 || (a > 30 && Math.abs(p.vx) > .45 && Math.sign(p.vx) === Math.sign(p.dx)))) tSlide(p.w, dir); else tBack(p.w); return; }
        const far = -p.x;
        if (e.type === 'pointerup' && (far > mini.offsetWidth * .4 || (p.vx < -1.2 && far > XOPEN))) closePill();
        else if (e.type === 'pointerup' && far > XOPEN * .5 && p.vx < .3) { setOpen(true); pillX(-XOPEN, true); }
        else shutPill(); };
      mini.addEventListener('pointerup', endPill); mini.addEventListener('pointercancel', endPill);
      // A swipe isn't a tap; with the × showing, a tap on the pill only puts it back.
      mini.addEventListener('click', e => { if (!e.isTrusted || !phone.matches) return;
        if (performance.now() - pSwiped < 400 || pOpen) { e.stopPropagation(); e.preventDefault(); if (pOpen && performance.now() - pSwiped >= 400) shutPill(); } }, true);
      document.addEventListener('pointerdown', e => { if (pOpen && !mini.contains(e.target) && !mx.contains(e.target)) shutPill(); }, true);
      window.addEventListener('scroll', () => { if (pOpen) shutPill(); }, { passive: true });
      // The site's side menu (swipe right to left) and the page-to-page pull leave the player alone: a touch that starts on
      // the pill or within 16px of it (its shadow, the × beside it) is never theirs, for the whole touch, and neither is
      // anything while the pill is being swiped or shows its ×.
      window.SITE_API.nearPlayer = (x, y) => { if (!phone.matches || !mini.classList.contains('is-on') || mini.classList.contains('is-sheet')) return false;
        return [mini, mx].some(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (el === mini || pOpen) && x >= r.left - 16 && x <= r.right + 16 && y >= r.top - 16 && y <= r.bottom + 16; }); };
      window.SITE_API.playerBusy = () => !!(pw && pw.axis) || pOpen || pClosing || document.documentElement.classList.contains('is-sheet-open');
      $s('.ps-down').addEventListener('click', closeSheet);
      $s('.ps-pp').addEventListener('click', () => toggle());
      $s('.ps-prev').addEventListener('click', () => step(-1)); $s('.ps-next').addEventListener('click', () => step(1));
      $s('.ps-close').addEventListener('click', () => { mini.querySelector('.mp-close').click(); closeSheet(); });
      $s('.ps-apple').addEventListener('click', () => mini.querySelector('.mp-apple').click());
      // The scrubber: press, drag, let go to seek (the times follow the finger meanwhile).
      const scrub = $s('.ps-scrub'), at = e => { const r = $s('.ps-track').getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
      scrub.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; const { d } = pos(); if (!(d > 0)) return; e.stopPropagation(); scrubbing = { id: e.pointerId, d, f: at(e) }; try { scrub.setPointerCapture(e.pointerId); } catch (err) {} sheet.classList.add('is-scrubbing'); paintTime(scrubbing.f * d, d); });
      scrub.addEventListener('pointermove', e => { if (!scrubbing || e.pointerId !== scrubbing.id) return; scrubbing.f = at(e); paintTime(scrubbing.f * scrubbing.d, scrubbing.d); });
      const endScrub = e => { if (!scrubbing || e.pointerId !== scrubbing.id) return; const s = scrubbing; scrubbing = null; sheet.classList.remove('is-scrubbing'); if (e.type === 'pointerup') { seek(s.f * s.d); paintTime(s.f * s.d, s.d); msPos(true); } };
      scrub.addEventListener('pointerup', endScrub); scrub.addEventListener('pointercancel', endScrub);
      scrub.addEventListener('keydown', e => { const k = { ArrowRight: 5, ArrowLeft: -5 }[e.key]; if (!k) return; e.preventDefault(); const { t, d } = pos(); if (d > 0) seek(Math.min(d, Math.max(0, t + k))); });
      // Swipe down to close: anywhere on the sheet but its buttons and the scrubber (the handle, the artwork, the words).
      // Let go past a third of the screen, or with a quick flick, and it closes; otherwise it springs back.
      // Sideways on the cover (or above it), or on the title and artist under it, as in Apple Music: left for the next track, right for the previous. The
      // first few pixels decide which: mostly sideways is a track change, mostly down is the close. The cover follows
      // the finger a little; let go far enough (or with a flick) and it slides off as the next one springs in. No
      // track that way (one track, the end of the list): it springs back.
      const canStep = dir => !!stepFrom(cur, dir);   // by position, as the buttons: none before the first track, none after the last
      const swipeArt = () => $s(sheet.classList.contains('is-queue') ? '.ps-qart' : '.ps-art');
      const slideStep = (art, dir) => { art.classList.add('is-out'); art.style.translate = `${-dir * 90}px 0`;
        setTimeout(() => { step(dir); const a = swipeArt(); art.classList.remove('is-out'); art.style.translate = ''; a.classList.add('is-jump'); a.style.translate = `${dir * 90}px 0`; void a.offsetWidth;
          a.classList.remove('is-jump'); a.style.translate = ''; }, 150); };
      let sd = null;
      sheet.addEventListener('pointerdown', e => { if (e.target.closest('button, .ps-scrub, .ps-menu, .ps-float, .ps-albums') || (e.pointerType === 'mouse' && !phone.matches) || (e.pointerType === 'mouse' && e.button !== 0)) return;
        const top = $s(sheet.classList.contains('is-queue') ? '.ps-qhead' : '.ps-art').getBoundingClientRect();
        sd = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, axis: null, h: e.clientY <= top.bottom + 8 || !!e.target.closest('.ps-meta'), moved: false, py: e.clientY, px: e.clientX, pt: e.timeStamp, v: 0, vx: 0 }; });
      sheet.addEventListener('pointermove', e => { if (!sd || e.pointerId !== sd.id) return; const rx = e.clientX - sd.x0, ry = e.clientY - sd.y0;
        if (!sd.axis) { const ax = Math.abs(rx), ay = Math.abs(ry); if (ax < 8 && ay < 6) return;
          if (sd.h && ax > ay) { sd.axis = 'x'; sd.art = swipeArt(); sd.can = { 1: canStep(1), '-1': canStep(-1) }; sheet.classList.add('is-hswipe'); }
          else if (!sd.h && rx > 0 && ax > ay) { sd.axis = 'r'; sd.moved = true; sheet.classList.add('is-dragging'); }   // left to right, away from the cover: the player follows and closes
          else if (ry >= 6 && psIn.scrollTop <= 0) { sd.axis = 'y'; sd.moved = true; sheet.classList.add('is-dragging'); }
          else return;
          try { sheet.setPointerCapture(e.pointerId); } catch (err) {} }
        const dt = e.timeStamp - sd.pt; if (dt > 0) { sd.v = 0.7 * ((e.clientY - sd.py) / dt) + 0.3 * sd.v; sd.vx = 0.7 * ((e.clientX - sd.px) / dt) + 0.3 * sd.vx; } sd.py = e.clientY; sd.px = e.clientX; sd.pt = e.timeStamp;
        if (sd.axis === 'x') { sd.dx = rx; const a = Math.abs(rx), free = sd.can[rx < 0 ? 1 : -1]; sd.art.style.translate = `${Math.sign(rx) * (free ? Math.min(a * .5, 50 + a * .15) : Math.min(a * .2, 30))}px 0`; return; }
        if (sd.axis === 'r') { sd.dx = Math.max(0, rx); sheet.style.transform = `translate3d(${sd.dx}px, 0, 0)`; return; }
        const dy = Math.max(0, ry); sd.dy = dy; sheet.style.transform = `translate3d(0, ${dy}px, 0)`; });
      const endDrag = e => { if (!sd || e.pointerId !== sd.id) return; const s = sd; sd = null;
        if (s.axis === 'x') { sheet.classList.remove('is-hswipe'); const dir = s.dx < 0 ? 1 : -1, a = Math.abs(s.dx);
          if (e.type === 'pointerup' && s.can[dir] && (a > 70 || (a > 30 && Math.abs(s.vx) > .45 && Math.sign(s.vx) === Math.sign(s.dx)))) slideStep(s.art, dir); else s.art.style.translate = ''; return; }
        if (!s.moved) return;
        if (s.axis === 'r') { sheet.classList.remove('is-dragging');
          if (e.type === 'pointerup' && (s.dx > innerWidth / 3 || (s.vx > 0.5 && s.dx > 40))) { sheet.style.transform = 'translate3d(100%, 0, 0)'; setTimeout(() => { sheet.style.transition = 'none'; closeSheet(); requestAnimationFrame(() => { sheet.style.transition = ''; }); }, 260); }
          else sheet.style.transform = ''; return; }
        sheet.classList.remove('is-dragging'); if (s.dy > innerHeight / 3 || (s.v > 0.5 && s.dy > 40)) closeSheet(); else sheet.style.transform = ''; };
      sheet.addEventListener('pointerup', endDrag); sheet.addEventListener('pointercancel', endDrag);
      // Touch: the page scrolls up and down; at its top a pull down moves the player instead (and closes it past a third);
      // a sideways swipe on the cover or title changes track; the page behind never scrolls.
      let tX0 = 0, tY0 = 0;
      sheet.addEventListener('touchstart', e => { const t = e.touches[0]; if (t) { tX0 = t.clientX; tY0 = t.clientY; } }, { passive: true });
      sheet.addEventListener('touchmove', e => { if (!e.cancelable) return; const t = e.touches[0]; if (!t) return;
        if (sd && sd.axis) { e.preventDefault(); return; }
        if (!e.target.closest('.ps-in') || e.target.closest('.ps-scrub')) { e.preventDefault(); return; }
        const dx = t.clientX - tX0, dy = t.clientY - tY0;
        if (psIn.scrollTop <= 0 && dy > 0 && dy >= Math.abs(dx)) e.preventDefault(); }, { passive: false });
      // The queue: every track of the list that's playing, the playing one marked; a tap plays one. The three lines show
      // it (only for a list of more than one track) and hide it again.
      const qOlEl = $s('.ps-queue ol'), qBox = $s('.ps-queue'), qBtn = $s('.ps-qbtn'); let qFrom = null;
      const qScroll = () => { const n = qOlEl.querySelector('.is-now'); if (n) qBox.scrollTop = Math.max(0, n.offsetTop - (qBox.clientHeight - n.offsetHeight) / 2); };
      const setQueue = on => { setMore(false); sheet.classList.toggle('is-queue', on); qBtn.setAttribute('aria-pressed', String(on)); qBtn.setAttribute('aria-label', on ? 'Hide the tracks' : 'Show the tracks'); if (on) qScroll(); };
      const paintQueue = li => { const ol = li.closest('ol'); qBtn.hidden = rowsOf(li).length < 1;   /* a single shows its one-row list too, as Apple Music does */ if (qBtn.hidden) setQueue(false); sheet.classList.toggle('has-q', !qBtn.hidden); if (window.SITE_API.paintAbout) window.SITE_API.paintAbout(li); if (qBtn.hidden) { try { psIn.scrollTop = 0; sheet.classList.remove('is-scrolled'); mini.classList.remove('is-over'); } catch (e) {} }
        if (ol !== qFrom || !qOlEl.children.length) { qFrom = ol; setMq($s('.ps-qlist'), rowInfo(li).list); requestAnimationFrame(phMarquee); qOlEl.innerHTML = '';
          [...ol.children].forEach((r, k) => { const inf = rowInfo(r), q = document.createElement('li'), n = parseInt((r.querySelector('.n') || {}).textContent, 10) || k + 1; q._row = r;
            if (!r.querySelector('.tp')) q.className = 'is-off';
            q.innerHTML = `<span class="ps-qn">${n}</span><span class="ps-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="ps-qw"><span class="ps-qt"></span><span class="ps-qa"></span></span><span class="ps-ql"></span>`;
            q.querySelector('.ps-qt').textContent = inf.track; q.querySelector('.ps-qa').textContent = inf.artist; q.querySelector('.ps-ql').textContent = ((r.querySelector('.tp-len') || {}).textContent || '').trim();
            qOlEl.appendChild(q); }); }
        for (const q of qOlEl.children) { const on = q._row === li; q.classList.toggle('is-now', on); if (on) q.setAttribute('aria-current', 'true'); else q.removeAttribute('aria-current'); } };
      qBtn.addEventListener('click', () => setQueue(!sheet.classList.contains('is-queue')));
      qOlEl.addEventListener('click', e => { const q = e.target.closest('li'); if (!q || q.classList.contains('is-off') || !q._row.isConnected) return;
        if (q._row === cur) { toggle(); return; } play(q._row); });   /* the playing row: a tap plays and pauses (a single's one row too), as in Apple Music */
      // The level bars by the playing track follow the music, as in Apple Music: left the bass (30 to 250 Hz), middle
      // the mids (250 Hz to 2 kHz), right the highs (2 kHz up). Written here, no library. The audio you hear is never
      // touched: no Web Audio on it (on iPhone that can mute it, stop it on the lock screen, or give silence for a
      // stream). Instead a silent copy is read: the same file, or the same 20-second piece of a song hosted here, is
      // fetched again and decoded to numbers (an OfflineAudioContext, which makes no sound and opens no audio session),
      // and each frame takes the spectrum (a small FFT, Hann window) at the playing element's own time, so it can't
      // drift. Apple's preview server allows this (Access-Control-Allow-Origin: *). It runs only while the bars are on
      // screen (the pop-out player open, the row in view, the page showing, playing), at most 60 frames a second;
      // hidden, the copy is dropped. Apple Music full songs (MusicKit, protected) can't be read, so they keep the
      // drawn animation, as does anything that fails to load or decode. Reduced motion: still bars, as before.
      (function levelBars() {
        const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OAC) return;
        const still = matchMedia('(prefers-reduced-motion: reduce)');
        const BANDS = [[30, 120], [120, 400], [400, 1500], [1500, 5000], [5000, 16000]];   // five bars, low to high, as in Apple Music
        const cache = new Map(); let ctl = null;   // decoded pieces (url to { pcm, rate } or { fail }), at most three kept
        const keyOf = pc => pc.urls[pc.urls.length - 1];
        const decode = buf => { let ctx; try { ctx = new OAC(1, 1, 22050); } catch (e) { ctx = new OAC(1, 1, 44100); }
          return new Promise((ok, no) => { const p = ctx.decodeAudioData(buf, ok, no); if (p && p.then) p.then(ok, no); }); };
        const load = pc => { const k = keyOf(pc); if (cache.has(k)) return; if (audio.readyState < 3 || (audio.currentTime || 0) < 0.6) return;   /* let the song start first; the bars catch up */ const ent = { busy: true }; cache.set(k, ent);
          while (cache.size > 3) cache.delete(cache.keys().next().value);
          if (!ctl) ctl = new AbortController(); const sig = ctl.signal;
          Promise.all(pc.urls.map(u => fetch(u, { signal: sig }).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })))
            .then(bufs => { const all = new Uint8Array(bufs.reduce((a, b) => a + b.byteLength, 0)); let o = 0; for (const b of bufs) { all.set(new Uint8Array(b), o); o += b.byteLength; } return decode(all.buffer); })
            .then(ab => { const n = ab.length, pcm = new Float32Array(n), ch = ab.numberOfChannels;   // one channel: the average of all
              for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) pcm[i] += d[i] / ch; }
              if (cache.get(k) === ent) cache.set(k, { pcm, rate: ab.sampleRate }); })
            .catch(() => { if (cache.get(k) === ent) cache.set(k, { fail: true }); }); };
        // A radix-2 FFT on a Hann-windowed frame (about 46 ms of sound); the power in each band, in dB.
        const ffts = {}; const fftOf = N => ffts[N] || (ffts[N] = (() => { const rev = new Uint32Array(N), cos = new Float32Array(N / 2), sin = new Float32Array(N / 2), win = new Float32Array(N), bits = Math.log2(N);
          for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)); }
          for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = -Math.sin(2 * Math.PI * i / N); }
          return { rev, cos, sin, win, re: new Float32Array(N), im: new Float32Array(N) }; })());
        const bandsAt = (pcm, rate, at) => { const N = rate > 30000 ? 2048 : 1024, F = fftOf(N), { re, im } = F, s0 = Math.round(at * rate) - N / 2;
          for (let i = 0; i < N; i++) { const j = s0 + i; re[F.rev[i]] = (j >= 0 && j < pcm.length ? pcm[j] : 0) * F.win[i]; im[F.rev[i]] = 0; }
          for (let size = 2; size <= N; size <<= 1) { const h = size >> 1, step = N / size;
            for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < h; j++, k += step) { const a = i + j, b = a + h, tr = re[b] * F.cos[k] - im[b] * F.sin[k], ti = re[b] * F.sin[k] + im[b] * F.cos[k];
              re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } }
          return BANDS.map(([lo, hi]) => { const k0 = Math.max(1, Math.round(lo * N / rate)), k1 = Math.min(N / 2 - 1, Math.round(hi * N / rate)); let p = 0;
            for (let k = k0; k <= k1; k++) p += re[k] * re[k] + im[k] * im[k];
            return 10 * Math.log10(p / (N * N) + 1e-12); }); };
        // Each bar finds its own range, between a peak that falls back slowly and a floor that rises slowly (at least
        // 12 dB apart), so quiet and loud songs both move; a band far under the others (no highs in a dark mix) stays
        // low. Up fast, down softer.
        const peak = [0, 0, 0, 0, 0], floor = [0, 0, 0, 0, 0], lvl = [0, 0, 0, 0, 0]; let src = null, bars = null, seen = false, raf = 0, last = 0, liveOn = false;
        const tNow = () => chain ? chain.segs[chain.i].start + (audio.currentTime || 0) : (audio.currentTime || 0);
        const setLive = on => { if (on === liveOn || !bars) return; liveOn = on; bars.classList.toggle('is-live', on); if (!on) bars.querySelectorAll('i').forEach(i => { i.style.transform = ''; }); };
        const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { seen = es.some(e => e.isIntersecting); wake(); }) : null;
        const want = () => !!cur && !!eqSrc && !am() && !document.hidden && !still.matches && sheet.classList.contains('is-open') && !!bars && seen;
        const frame = now => { raf = 0; if (!want() || audio.paused) return;   // paused: the bars stay where they are
          raf = requestAnimationFrame(frame); if (now - last < 15) return; const dt = Math.min(0.1, (now - last) / 1000); last = now;
          if (src !== eqSrc) { src = eqSrc; peak.fill(-200); floor.fill(200); lvl.fill(0); }
          const t = tNow(), ps = eqSrc.pieces, pc = ps.find(p => t < p.start + p.d) || ps[ps.length - 1]; load(pc);
          const nx = ps[ps.indexOf(pc) + 1]; if (nx && t > pc.start + pc.d - 6) load(nx);   // the next piece, a few seconds ahead
          const c = cache.get(keyOf(pc)); if (!c || !c.pcm) { setLive(false); return; }
          const db = bandsAt(c.pcm, c.rate, t - pc.start);
          const top = Math.max(...db);
          bars.querySelectorAll('i').forEach((el, b) => { let v = 0;
            if (db[b] > top - 40) { peak[b] = Math.max(db[b], peak[b] - 3 * dt); floor[b] = Math.min(db[b], floor[b] + 3 * dt);
              v = Math.min(1, Math.max(0, (db[b] - floor[b]) / Math.max(12, peak[b] - floor[b]))); }
            const tau = v > lvl[b] ? 0.035 : 0.14;
            lvl[b] += (v - lvl[b]) * (1 - Math.exp(-dt / tau)); el.style.transform = `scaleY(${(0.18 + 0.82 * lvl[b]).toFixed(3)})`; });
          setLive(true); };
        const wake = () => { const b = qOlEl.querySelector('.is-now .ps-eq');
          if (b !== bars) { if (bars) { bars.classList.remove('is-live'); bars.querySelectorAll('i').forEach(i => { i.style.transform = ''; }); if (io) io.unobserve(bars); }
            bars = b; liveOn = false; seen = !io; if (bars && io) io.observe(bars); }
          if (am() || still.matches || !eqSrc) setLive(false);   // Apple Music, less motion, nothing to read: the drawn bars
          if (want() && !audio.paused && !raf) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } };
        new MutationObserver(ms => { if (ms.some(m => !m.target.classList.contains('ps-eq'))) wake(); }).observe(sheet, { attributes: true, attributeFilter: ['class'], subtree: true });
        ['play', 'playing', 'pause', 'loadstart'].forEach(ev => audio.addEventListener(ev, wake));
        if (still.addEventListener) still.addEventListener('change', wake);
        document.addEventListener('visibilitychange', () => { if (document.hidden) { if (ctl) ctl.abort(); ctl = null; cache.clear(); } wake(); });   // away (the lock screen too): drop the copy
        window.SITE_API.levelBars = { cache, bandsAt, live: () => liveOn, bars: () => bars };   // for testing in the console
      })();
      // One page (the site owner's call): the player, then its tracks under Connect Apple Music; scroll up to see them, no hamburger.
      // (It replaced an earlier queue view behind a three-line button.) At the top, floating as in
      // Apple Music: back on the left (down to the mini player) and a pill on the right with share and ⋯.
      const psIn = $s('.ps-in'), psNow = document.createElement('div'); psNow.className = 'ps-now';
      [...psIn.children].forEach(c => { if (!c.matches('.ps-queue, .ps-qhead')) psNow.appendChild(c); });
      psIn.prepend(psNow); psIn.appendChild(qBox);
      const psFloat = document.createElement('div'); psFloat.className = 'ps-float';
      psFloat.innerHTML = `<button type="button" class="ps-fbtn ps-back" aria-label="Back to the mini player"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg></button><div class="ps-pill"><button type="button" class="ps-fbtn ps-share" aria-label="Share"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v11M8.2 7.3 12 3.5l3.8 3.8"/><path d="M8.5 10H7.2A2.2 2.2 0 0 0 5 12.2v6.6A2.2 2.2 0 0 0 7.2 21h9.6a2.2 2.2 0 0 0 2.2-2.2v-6.6A2.2 2.2 0 0 0 16.8 10h-1.3"/></svg></button></div>`;
      sheet.appendChild(psFloat);
      // At rest the ⋯ is by the title; scrolled, a second ⋯ joins share in the pill. The menu opens by whichever was tapped.
      const pMore = document.createElement('button'); pMore.type = 'button'; pMore.className = 'ps-fbtn ps-pmore'; pMore.setAttribute('aria-label', 'More'); pMore.setAttribute('aria-haspopup', 'menu'); pMore.innerHTML = moreBtn.innerHTML;
      psFloat.querySelector('.ps-pill').appendChild(pMore);
      const syncPMore = () => { pMore.hidden = moreBtn.hidden; }; new MutationObserver(syncPMore).observe(moreBtn, { attributes: true, attributeFilter: ['hidden'] }); syncPMore();
      moreBtn.addEventListener('click', () => { if (moreMenu.parentElement !== $s('.ps-meta')) $s('.ps-meta').appendChild(moreMenu); }, true);
      pMore.addEventListener('click', () => { const pill = psFloat.querySelector('.ps-pill'); if (moreMenu.parentElement !== pill) { setMore(false); pill.appendChild(moreMenu); } setMore(!moreMenu.classList.contains('is-open')); });
      psFloat.querySelector('.ps-back').addEventListener('click', () => closeSheet());
      // Share: the entry on this site (the album, mix or playlist that's playing), through the phone's share sheet; else the link is copied.
      // Share, as the ⋯ menu looks: a small card under the share button with Copy link and Open Apple share pane. The link is
      // always the entry's own place on this site (#works/<entry>, #playlists/<card>), never Apple Music or [untitled].
      const shareTarget = () => { const ent = cur && cur.closest('.credit-entry, .playlist-card'), id = ent && ent.id, inf = cur ? rowInfo(cur) : {};
        const page = id && id.startsWith('pl-') ? 'playlists' : id && id.startsWith('works-') ? 'works' : (location.hash.slice(1).split('/')[0] || 'home');
        return { url: location.origin + location.pathname + '#' + page + (id ? '/' + id : ''), title: [inf.list || inf.track, inf.artist].filter(Boolean).join(' by ') }; };
      const shareMenu = document.createElement('div'); shareMenu.className = 'ps-menu ps-smenu'; shareMenu.setAttribute('role', 'menu'); shareMenu.setAttribute('aria-label', 'Share'); shareMenu.inert = true;
      shareMenu.innerHTML = '<div class="ps-mgroup"><div class="ps-mhead" aria-hidden="true">Share</div>'
        + '<button type="button" class="ps-mrow ps-scopy" role="menuitem"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13.5a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.2 1.2"/><path d="M14 10.5a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.2-1.2"/></svg><span class="ps-mname">Copy link</span></button>'
        + '<button type="button" class="ps-mrow ps-ssheet" role="menuitem"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M8.5 10.5H7a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1.5"/></svg><span class="ps-mname">Open Apple share pane</span></button></div>';
      psFloat.querySelector('.ps-pill').appendChild(shareMenu);
      const setShare = on => { shareMenu.classList.toggle('is-open', on); shareMenu.inert = !on; psFloat.querySelector('.ps-share').setAttribute('aria-expanded', String(on)); };
      psFloat.querySelector('.ps-share').setAttribute('aria-haspopup', 'menu');
      psFloat.querySelector('.ps-share').addEventListener('click', () => { if (!cur) return; setMore(false); setShare(!shareMenu.classList.contains('is-open')); });
      shareMenu.querySelector('.ps-scopy').addEventListener('click', async () => { const t = shareTarget(); setShare(false);
        try { await navigator.clipboard.writeText(t.url); } catch (e) { const ta = document.createElement('textarea'); ta.value = t.url; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (_) {} ta.remove(); }
        if (window.SITE_API.amNote) window.SITE_API.amNote('Link copied'); });
      shareMenu.querySelector('.ps-ssheet').addEventListener('click', async () => { const t = shareTarget(); setShare(false);
        try { if (navigator.share) { await navigator.share({ title: t.title, url: t.url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
        try { await navigator.clipboard.writeText(t.url); if (window.SITE_API.amNote) window.SITE_API.amNote('Link copied'); } catch (e) {} });   /* no share pane (a desktop browser): copy instead */
      document.addEventListener('pointerdown', e => { if (shareMenu.classList.contains('is-open') && !shareMenu.contains(e.target) && !e.target.closest('.ps-share')) setShare(false); }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && shareMenu.classList.contains('is-open')) { e.stopPropagation(); setShare(false); } }, true);
      moreBtn.addEventListener('click', () => setShare(false), true); pMore.addEventListener('click', () => setShare(false), true);
      window.SITE_API.closeShare = () => setShare(false);
      new MutationObserver(() => { if (!sheet.classList.contains('is-open') && shareMenu.classList.contains('is-open')) setShare(false); }).observe(sheet, { attributes: true, attributeFilter: ['class'] });   /* the player closing closes it */
      // Scrolled past the controls, the mini player comes up at the bottom (dark, over the pop-out player), as on an album
      // page in Apple Music; a tap on it goes back up to the top.
      const paintOver = () => { if (!sheet.classList.contains('is-open')) return; const st = psIn.scrollTop, c = $s('.ps-ctl');
        // The ⋯ by the title fades as the page rises and is gone halfway up from where it started; then the ⋯ joins share at the top.
        const top0 = moreBtn.getBoundingClientRect().top + st, run = top0 / 2, q = run <= 0 ? 1 : Math.min(1, Math.max(0, st / run));
        moreBtn.style.opacity = String(1 - q); sheet.classList.toggle('is-more-up', q >= 1);
        mini.classList.toggle('is-over', q >= 1); };   // the mini player comes and goes with that same moment, a quick fade, not the scroll
      // Under the track list, as on an album page in Apple Music: the release date, the number of songs and minutes and
      // the copyright line (from Apple's catalogue), the gallery link, then Albums: everything the player can play,
      // newest first, scrolling sideways. A tap moves the page to that album and plays it here.
      const about = document.createElement('div'); about.className = 'ps-about';
      const albumsBox = document.createElement('div'); albumsBox.className = 'ps-albums'; albumsBox.innerHTML = '<div class="ps-aset ps-amore"><div class="ps-ah"></div><div class="ps-arow" role="list"></div></div><div class="ps-aalso-label">Also in</div><div class="ps-aset ps-adisc"><div class="ps-ah">Discography</div><div class="ps-arow" role="list"></div></div><div class="ps-aset ps-asnd"><div class="ps-ah">Soundtracks &amp; Scores</div><div class="ps-arow" role="list"></div></div><div class="ps-aset ps-amix"><div class="ps-aalso-label">Also in</div><div class="ps-ah">DJ Mixes (A&amp;R)</div><div class="ps-arow" role="list"></div></div>';
      psIn.append(about, albumsBox);
      const fmtDate = d => { try { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); } catch (e) { return d; } };
      const toSec = t => { const m = String(t || '').trim().match(/^(\d+):(\d\d)$/); return m ? +m[1] * 60 + +m[2] : 0; };
      let aboutOl = null;
      const backdrop = document.createElement('div'); backdrop.className = 'ps-backdrop'; backdrop.setAttribute('aria-hidden', 'true'); psNow.prepend(backdrop);
      /* Parallax, as Apple Music's album pages: the poster drifts up at half the scroll speed and dims as the list covers it;
         pulling down past the top stretches it from its top edge. Only while a film poster is the backdrop. */
      { let plxQ = false; const plx = () => { plxQ = false; if (!sheet.classList.contains('has-backdrop')) return; const st = psIn.scrollTop, h = backdrop.offsetHeight || 1;
          backdrop.style.transform = st < 0 ? `scale(${1 + -st / h})` : `translate3d(0, ${(st * 0.5).toFixed(1)}px, 0)`;
          backdrop.style.opacity = st > 0 ? Math.max(0.12, 1 - st / (h * 0.75)).toFixed(3) : ''; };
        psIn.addEventListener('scroll', () => { if (!plxQ) { plxQ = true; requestAnimationFrame(plx); } }, { passive: true }); window.SITE_API.plx = plx; }
      window.SITE_API.paintAbout = li => { const ol = li && li.closest('ol'); if (!ol || ol === aboutOl) return; aboutOl = ol;
        { const en = ol.closest('.credit-entry'), W2 = window.SITE.works, it2 = en && [...(W2.discography || []), ...(W2.soundtracks || []), ...(W2.djMixes || [])].find(x => autoAnchor(x, 'works-', x.title) === en.id);
          const bd = it2 && it2.playerBackdrop; sheet.classList.toggle('has-backdrop', !!bd); backdrop.style.backgroundImage = bd ? `linear-gradient(180deg, rgba(28,28,30,0) 38%, #1c1c1e 94%), url("${encodeURI(bd)}")` : ''; backdrop.style.transform = backdrop.style.opacity = backdrop.style.height = ''; if (bd) requestAnimationFrame(window.SITE_API.plx);
          /* the box takes the poster's own shape at full width (never cropped at the sides), up to 85% of the player's top */
          if (bd) { const im = new Image(); im.onload = () => { if (!backdrop.style.backgroundImage.includes(encodeURI(bd))) return; backdrop.style.height = Math.min(psNow.offsetWidth * im.naturalHeight / im.naturalWidth, psNow.offsetHeight * 0.85) + 'px';
            if (im.naturalHeight < im.naturalWidth * 1.2) backdrop.style.backgroundImage = `linear-gradient(180deg, rgba(28,28,30,0) 62%, #1c1c1e 100%), url("${encodeURI(bd)}")`; };   /* a squarer poster ends above the words: fade only its foot */ im.src = bd; } }   /* a film poster that isn't square: the pop-out's backdrop, players only */
        const rows = [...ol.children].filter(r => r.querySelector('.tp')), al = ol.dataset.album && P && P.albums[ol.dataset.album], ent = ol.closest('.credit-entry');
        const secs = rows.reduce((a, r) => a + toSec((r.querySelector('.tp-len') || {}).textContent), 0), mins = Math.round(secs / 60);
        const lines = [], itm = ent && [...(window.SITE.works.discography || []), ...(window.SITE.works.soundtracks || []), ...(window.SITE.works.djMixes || [])].find(it => autoAnchor(it, 'works-', it.title) === ent.id);
        // Only what Apple's catalogue gives (date, songs and minutes, ℗), or a copyright line the entry itself states; otherwise nothing.
        if (al) { if (al.released) lines.push(fmtDate(al.released));        const hrs = Math.floor(mins / 60), rem = mins % 60, span = hrs ? `${hrs} ${hrs === 1 ? 'hour' : 'hours'}${rem ? ` ${rem} ${rem === 1 ? 'minute' : 'minutes'}` : ''}` : `${mins} ${mins === 1 ? 'minute' : 'minutes'}`;   // as Apple Music writes it
        lines.push(`${rows.length} ${rows.length === 1 ? 'song' : 'songs'}${mins ? `, ${span}` : ''}`);
          if (al.copyright) lines.push(al.copyright); }
        else if (itm && itm.released) { lines.push(fmtDate(itm.released)); lines.push(`${rows.length} ${rows.length === 1 ? 'song' : 'songs'}${mins ? `, ${mins} ${mins === 1 ? 'minute' : 'minutes'}` : ''}`); if (itm.copyright) lines.push(itm.copyright); }   /* a release of the site owner's own, its date and line as they state them */
        else if (itm && itm.copyright) lines.push(itm.copyright);
        about.innerHTML = lines.map(t => `<div>${esc(t)}</div>`).join('');
        const g = galleryOf(li); if (g) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ps-agal';
          b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.6-4.6-9.4 8.6"/></svg><span></span>';
          { const nm = (rowInfo(li).list || ((ent && ent.querySelector('.ce-title')) || {}).textContent || '').trim(); b.querySelector('span').textContent = nm ? nm + ' Gallery' : 'Gallery'; }   /* always the album's own name: Example Album Gallery */
          b.addEventListener('click', () => $s('.ps-mgallery').click()); about.appendChild(b); }   // the same path as Open Gallery in the ⋯ menu
        /* Links to pages on this site (the entry's playerLinks: liner notes, a proposal): close the player, go to the top of that section. */
        const isMixItem = itm && (window.SITE.works.djMixes || []).includes(itm);   /* a DJ mix's notes are its own entry in DJ Mixes (A&R): link to the top of it */
        (itm && (itm.playerLinks || (isMixItem && itm.story ? [{ label: 'Liner Notes', page: 'works', section: autoAnchor(itm, 'works-', itm.title) }] : [])) || []).forEach(l => { const a = document.createElement('a'); a.className = 'ps-agal ps-alink'; a.href = `#${l.page}/${l.section}`;
          a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M14 3.5V8h4M9.5 12.5h5M9.5 16h5"/></svg><span></span>';
          a.querySelector('span').textContent = l.label; a.addEventListener('click', () => closeSheet()); about.appendChild(a); });
        // More by the artist, then Also: Discography (albums, EPs and singles) and Soundtracks & Scores, each the entries the
        // player can play, newest first, never the one playing. DJ mixes (A&R) get their own place later, not here.
        const W = window.SITE.works, items = [...(W.discography || []), ...(W.soundtracks || [])], mixIds = new Set((W.djMixes || []).map(it => autoAnchor(it, 'works-', it.title)));
        const byId = new Map(items.map(it => [autoAnchor(it, 'works-', it.title), it]));
        const who = it => { if (!it) return ''; const own = (window.SITE && window.SITE.owner) || '', a = own && (it.alias || '').includes(own) ? own : (it.artist || ''); return a.split(/\s+(?:&|feat\.?|and)\s+/i)[0].trim(); };
        const me = ent && (byId.get(ent.id) || [...(W.djMixes || [])].find(it => autoAnchor(it, 'works-', it.title) === ent.id)), artist = who(me);
        const yr = e => parseInt(((e.querySelector('.ce-year') || {}).textContent || '0').replace(/\D.*$/, ''), 10) || 0;
        /* every row in date order, newest first, whatever the release (album, EP, single, film) */
        const ents = [...document.querySelectorAll('[data-page="works"] .credit-entry')].filter(e => e !== ent && byId.has(e.id) && e.querySelector('.ce-previews li .tp')).sort((a, b) => yr(b) - yr(a));
        const discIds = new Set((W.discography || []).map(it => autoAnchor(it, 'works-', it.title)));
        /* films and scores sit only in Soundtracks & Scores, never in More by the artist */
        const more = artist ? ents.filter(e => discIds.has(e.id) && who(byId.get(e.id)) === artist) : [], rest = ents.filter(e => !more.includes(e));
        const disc = rest.filter(e => discIds.has(e.id)), snd = rest.filter(e => !discIds.has(e.id));
        const fill = (set, list) => { const row = set.querySelector('.ps-arow'); row.innerHTML = '';
          list.forEach(e => { const first = e.querySelector('.ce-previews li .tp').closest('li'), art = artOf(first), c = document.createElement('button'); c.type = 'button'; c.className = 'ps-acard'; c.setAttribute('role', 'listitem'); c._row = first; c._id = e.id;
            c.innerHTML = `<span class="ps-acover">${art ? `<img src="${esc(art)}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="ps-aartist"></span><span class="ps-atitle"></span><span class="ps-ayear"></span>`;   // three lines: artist, album, year
            // The artist: the entry's own, else (a film or score playing an album's songs) that album's artist.
            const ol2 = first.closest('ol'), src = ol2 && ol2.dataset.album && (W.discography || []).find(it => JSON.stringify(it).includes('/' + ol2.dataset.album));
            c.querySelector('.ps-aartist').textContent = rowInfo(first).artist || (byId.get(e.id) || {}).artist || (src && src.artist) || '';
            c.querySelector('.ps-atitle').textContent = ((e.querySelector('.ce-title') || {}).textContent || '').trim(); c.querySelector('.ps-ayear').textContent = yr(e) || '';
            row.appendChild(c); });
          set.hidden = !list.length; };
        albumsBox.querySelector('.ps-amore .ps-ah').textContent = 'More by ' + artist;
        // A DJ mix playing: only the other DJ mixes (A&R), kept apart from the owner's own music.
        const isMix = !!ent && mixIds.has(ent.id);
        const mixes = isMix ? [...document.querySelectorAll('[data-page="works"] .credit-entry')].filter(e => e !== ent && mixIds.has(e.id) && e.querySelector('.ce-previews li .tp')).sort((a, b) => yr(b) - yr(a)) : [];
        fill(albumsBox.querySelector('.ps-amore'), isMix ? [] : more); fill(albumsBox.querySelector('.ps-adisc'), isMix ? [] : disc); fill(albumsBox.querySelector('.ps-asnd'), isMix ? [] : snd);
        fill(albumsBox.querySelector('.ps-amix'), mixes);
        albumsBox.querySelector(':scope > .ps-aalso-label').hidden = isMix || (!disc.length && !snd.length);
        albumsBox.hidden = isMix ? !mixes.length : (!more.length && !disc.length && !snd.length);
        { let prev = null; for (const el of albumsBox.children) { if (el.hidden) continue; el.classList.toggle('is-after', !!prev && prev.classList.contains('ps-aset') && el.classList.contains('ps-aset')); if (!prev && el.classList.contains('ps-aalso-label')) el.style.marginTop = '0px'; else if (el.classList.contains('ps-aalso-label')) el.style.marginTop = ''; prev = el; } } };
      albumsBox.addEventListener('click', e => { const c = e.target.closest('.ps-acard'); if (!c || !c._row || !c._row.isConnected) return;
        if (location.hash !== '#works/' + c._id) location.hash = '#works/' + c._id;   // the page behind moves to that album
        cue(c._row); psIn.scrollTo({ top: 0, behavior: 'smooth' }); });   // loaded, paused: a tap on play starts it (only these album cards; everywhere else a tap plays)
      psIn.addEventListener('scroll', () => { const sc = psIn.scrollTop > 8; if (sc !== sheet.classList.contains('is-scrolled') && moreMenu.classList.contains('is-open')) setMore(false); sheet.classList.toggle('is-scrolled', sc); paintOver(); }, { passive: true });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet.classList.contains('is-open')) closeSheet(); });
      // Desktop: Space plays and pauses while the full player is open (and never presses the button that has the focus).
      const sheetSpace = e => { if (e.key !== ' ' || phone.matches || !sheet.classList.contains('is-open') || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault(); e.stopPropagation(); if (e.type === 'keydown' && !e.repeat) toggle(); };
      document.addEventListener('keydown', sheetSpace, true); document.addEventListener('keyup', sheetSpace, true);
      // Desktop: drag the bar anywhere by its empty space or its words (a short drag doesn't count as a click);
      // the spot is kept while the page is open. Phones: it stays at the bottom.
      const canDrag = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 834px)');
      const place = (x, y) => { const w = mini.offsetWidth, h = mini.offsetHeight; x = Math.max(8, Math.min(innerWidth - w - 8, x)); y = Math.max(8, Math.min(innerHeight - h - 8, y));
        mini.style.left = x + 'px'; mini.style.top = y + 'px'; mini.style.bottom = 'auto'; mini.classList.add('is-placed'); return { x, y }; };
      // Where it was moved to lasts only while the page is open (the big player and back keep it); a new visit starts at the bottom.
      try { ['player-bar-pos', 'player-mini-pos', 'player-bar-width'].forEach(k => localStorage.removeItem(k)); } catch (e) {}
      let drag = null, dragged = false;
      mini.addEventListener('pointerdown', e => { if (!canDrag.matches || e.button !== 0 || e.target.closest('.mp-btn, .mp-seek, .mp-volw, .mp-rz')) return; const r = mini.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, id: e.pointerId }; dragged = false; });
      window.addEventListener('pointermove', e => { if (!drag) return; if (!dragged && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return; if (!dragged) { try { mini.setPointerCapture(drag.id); } catch (err) {} } dragged = true; mini.classList.add('is-dragging'); place(e.clientX - drag.dx, e.clientY - drag.dy); });
      window.addEventListener('pointerup', () => { if (!drag) return; drag = null; mini.classList.remove('is-dragging'); setTimeout(() => { dragged = false; }, 0); });   // only the click that ends a drag is ignored
      mini.addEventListener('click', e => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);   // the drag isn't a click
      window.addEventListener('dragstart', e => { if (drag) e.preventDefault(); }, true);   // a quick move off the bar over a picture doesn't start dragging the picture
      window.addEventListener('resize', () => { if (mini.classList.contains('is-placed')) { const r = mini.getBoundingClientRect(); place(r.left, r.top); } });
      const rowInfo = li => { const card = li.closest('.playlist-card, .credit-entry');
        const list = card ? ((card.querySelector('.title, .ce-title') || {}).textContent || '').trim() : '';
        const track = ((li.querySelector('.t, .tp-name') || {}).firstChild?.textContent || (li.querySelector('.t, .tp-name') || {}).textContent || '').trim();
        const artist = ((li.querySelector('.a, .tp-artist') || {}).textContent || '').replace(/^\s*·\s*/, '').trim() || (card && card.querySelector('.ce-meta strong') ? card.querySelector('.ce-meta strong').textContent.trim() : '')   // albums: the entry's artist
          || entryArtist(card);   // films and scores: the artist named in the entry's data (the page shows no artist line for them)
        return { list, track, artist }; };
      const entryArtist = card => { if (!card || !card.classList.contains('credit-entry')) return ''; const W = window.SITE.works;
        const it = [...(W.discography || []), ...(W.soundtracks || []), ...(W.djMixes || [])].find(x => autoAnchor(x, 'works-', x.title) === card.id); return (it && it.artist) || ''; };
      // Signed in to Apple Music (MusicKit, with the developer token in js/musickit-config.js), the same rows play the
      // full tracks, in order; otherwise the 30-second previews. Both players' sign-in buttons use this one sign-in.
      let mk = null;
      const isPaused = () => am() ? !mk.isPlaying : audio.paused;
      const paintMini = () => { mini.classList.toggle('is-on', !!cur); mini.classList.toggle('is-idle', !cur); mini.classList.toggle('is-paused', !cur || isPaused()); if (cur) { cur.classList.toggle('is-playing', !isPaused()); label(cur, !isPaused()); }
        mini.querySelector('.mp-pp').setAttribute('aria-label', !cur || isPaused() ? 'Play' : 'Pause'); paintModes(); paintArtPlay(); nowPaint(); };
      const rowsOf = li => [...li.closest('ol').children].filter(r => r.querySelector('.tp'));
      const idOf = li => li.dataset.song || li.dataset.id;
      const stepFrom = (li, dir) => { let n = li && (dir > 0 ? li.nextElementSibling : li.previousElementSibling); while (n && !n.querySelector('.tp')) n = dir > 0 ? n.nextElementSibling : n.previousElementSibling; return n; };
      const stop = () => { if (cur) { cur.classList.remove('is-playing'); label(cur, false); } cur = null; paintMini(); };
      const showRow = li => { const i = rowInfo(li); mini.querySelector('.mp-list').textContent = i.list;
        const tr = mini.querySelector('.mp-track'); setMq(tr, shownTitle(li, i.track)); if (i.artist) { const by = document.createElement('span'); by.className = 'mp-by'; by.textContent = ` · ${i.artist}`; tr.appendChild(by); }
        mini.querySelector('.mp-artist').textContent = i.artist; nowShow(li, i);
        setWords(mini.querySelector('.mp-t1'), i.track); setWords(mini.querySelector('.mp-t2'), [i.artist, i.list].filter(Boolean).join(' · ')); requestAnimationFrame(marquee); requestAnimationFrame(phMarquee); mkModes(); paintAppleBtn(); saveNow(true, 0); };
      // Signed in to Apple Music: a list is handed to Apple once; a track in the same list then just moves Apple's
      // queue to it (fast), and only a different list builds a new queue. Apple tells us which song is on by its id.
      let mkOl = null, mkHold = 0;
      const mkIndex = li => { try { const items = (mk.queue && mk.queue.items) || []; return items.findIndex(it => String(it.id) === String(idOf(li))); } catch (e) { return -1; } };
      const mkGo = async (li, go) => { const ol = li.closest('ol'), at = ol === mkOl ? mkIndex(li) : -1; mkHold = Date.now() + 4000;
        try { if (at >= 0) { await mk.changeToMediaAtIndex(at); if (go && !mk.isPlaying) await mk.play(); else if (!go) mk.pause(); }
          else { const rows = rowsOf(li).filter(idOf); mkOl = ol; await mk.setQueue({ songs: rows.map(idOf), startWith: Math.max(0, rows.indexOf(li)), startPlaying: !!go }); mkModes(); }
        } catch (e) { console.warn('Apple Music:', e); if (window.SITE_API.amNote) window.SITE_API.amNote('Apple Music couldn’t play that: ' + ((e && (e.errorCode || e.message)) || e)); } finally { mkHold = 0; paintMini(); } };
      const play = li => { stop(); cur = li; showRow(li);
        if (mk && onApple(li)) { audio.pause(); mkGo(li, true); }
        else if (mk) { try { mk.pause(); } catch (e) {} attach(li.querySelector('.tp').dataset.src).then(() => audio.play()).catch(() => paintMini()); }
        else { attach(li.querySelector('.tp').dataset.src).then(() => audio.play()).catch(() => paintMini()); }   // refused: stays loaded, paused
        li.classList.add('is-playing'); label(li, true); paintMini(); };
      const cue = li => { stop(); cur = li; showRow(li);
        if (mk && onApple(li)) { audio.pause(); mkGo(li, false); }
        else { audio.pause(); attach(li.querySelector('.tp').dataset.src); }
        mini.querySelector('.mp-bar i').style.width = '0'; paintMini(); };
      window.SITE_API.cueTrack = li => cue(li);
      const toggle = () => { if (!cur) return; if (am()) { mk.isPlaying ? mk.pause() : mk.play(); } else { audio.paused ? audio.play() : audio.pause(); } setTimeout(paintMini, 60); };
      // Always in order: no shuffle (an old saved shuffle setting is cleared). Repeat cycles off, the list (after the
      // last row, the first), one (the row again when it ends). A list of one track (a single, a film's one song)
      // offers only off and one, and on desktop its previous and next are greyed.
      let repeat = 0;
      try { localStorage.removeItem('player-shuffle'); repeat = +localStorage.getItem('player-repeat') || 0; if (!(repeat >= 0 && repeat <= 2)) repeat = 0; } catch (e) {}
      const solo = () => !!cur && rowsOf(cur).length < 2;
      const rep = () => repeat === 1 && solo() ? 0 : repeat;   // one track: "the list" isn't offered
      const nextRow = () => stepFrom(cur, 1) || (rep() === 1 ? rowsOf(cur)[0] : null);
      const goNext = () => { const n = nextRow(); if (!n) return false; play(n); return true; };
      const step = dir => { if (!cur) return;   // signed in too: the next row plays at once (Apple's queue moves to it)
        if (dir > 0) { goNext(); return; }
        const rows = rowsOf(cur), p = stepFrom(cur, -1) || (rep() === 1 ? rows[rows.length - 1] : null); if (p) play(p); };
      // Hold previous or next to scrub through the playing track (back or forward, faster the longer it's held);
      // a quick press still changes track. The bar, the pill and the full player.
      let scrubbed = null;
      const holdScrub = btn => { if (!btn) return; let hold = 0, rep = 0, t0 = 0;
        const dir = btn.matches('.mp-next, .ps-next, .ph-next') ? 1 : -1;
        const end = () => { clearTimeout(hold); clearInterval(rep); if (rep) { scrubbed = btn; setTimeout(() => { if (scrubbed === btn) scrubbed = null; }, 400); } hold = rep = 0; };
        btn.addEventListener('pointerdown', e => { if (e.button) return; end(); t0 = Date.now();
          hold = setTimeout(() => { rep = setInterval(() => { if (!cur) return end(); const { t, d } = pos(), held = (Date.now() - t0) / 1000;
            const stepS = (am() ? 3 : 1.5) * (held > 3 ? 3 : held > 1.5 ? 2 : 1); seek(Math.max(0, Math.min((d || t + 1) - .5, t + dir * stepS))); tick(); }, am() ? 250 : 120); }, 380); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => btn.addEventListener(k, end));
        btn.addEventListener('contextmenu', e => { if (rep || hold) e.preventDefault(); }); };
      document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (!b) return;
        if (scrubbed && b === scrubbed) { e.preventDefault(); e.stopImmediatePropagation(); scrubbed = null; return; }
        if (b.classList.contains('is-end') && b.matches('.mp-prev, .mp-next, .ps-prev, .ps-next')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);   // the held press doesn't also skip
      const repBtn = mini.querySelector('.mp-rep'), prevBtn = mini.querySelector('.mp-prev'), nextBtn = mini.querySelector('.mp-next');
      const mkModes = () => { if (!mk) return; try { mk.shuffleMode = 0; mk.repeatMode = [0, 2, 1][rep()]; } catch (e) {} };   // MusicKit: repeat none 0, one 1, all 2
      // Previous and next go grey by position, on the bar, the pill and the full player: the first track has no previous,
      // the last no next, and a list of one track only plays (repeat doesn't change it).
      const paintModes = () => { const r = rep(), noPrev = !!cur && !stepFrom(cur, -1), noNext = !!cur && !stepFrom(cur, 1);
        repBtn.classList.toggle('is-on', r > 0); repBtn.classList.toggle('is-one', r === 2); repBtn.setAttribute('aria-label', 'Repeat: ' + ['off', 'all', 'one'][r]);
        // Greyed, not disabled, so a held press can still scrub the track (a quick press at the end does nothing).
        [[prevBtn, noPrev], [nextBtn, noNext], [$s('.ps-prev'), noPrev], [$s('.ps-next'), noNext]].forEach(([b, off]) => { b.disabled = false; b.classList.toggle('is-end', off); b.setAttribute('aria-disabled', String(off)); }); };
      [prevBtn, nextBtn, $s('.ps-prev'), $s('.ps-next')].forEach(holdScrub);
      repBtn.addEventListener('click', () => { repeat = solo() ? (rep() === 2 ? 0 : 2) : (repeat + 1) % 3; try { localStorage.setItem('player-repeat', String(repeat)); } catch (e) {} mkModes(); paintModes(); });
      // MusicKit loads and configures ahead of time (once there's a token), so a click on Sign in goes straight to
      // authorize(), inside the click, and Apple's sign-in window isn't blocked as a pop-up. signIn('silent') only
      // picks up a sign-in already made (in the big player: same site, so MusicKit's stored sign-in is shared).
      let mkReady = null;
      const loadMK = () => mkReady || (mkReady = (async () => { const cfg = window.MUSICKIT_CONFIG; if (!cfg || !cfg.developerToken) return null;
        if (!window.MusicKit) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js'; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
        await MusicKit.configure({ developerToken: cfg.developerToken, suppressErrorDialog: true, app: { name: cfg.appName || 'Example Site', build: cfg.build || '1.0' } });
        setTimeout(msWire, 0); setTimeout(msWire, 1500);   // MusicKit claims the lock screen's buttons when it loads; until Apple plays, they're ours
        return MusicKit.getInstance(); })().catch(() => null));
      audio.addEventListener('playing', () => msWire());
      if (window.MUSICKIT_CONFIG && window.MUSICKIT_CONFIG.developerToken) setTimeout(loadMK, 1500);
      const signIn = async how => {
        const inst = await loadMK(); if (!inst) return false;
        if (!inst.isAuthorized) { if (how === 'silent') return false; await inst.authorize(); }
        if (!inst.isAuthorized) throw Object.assign(new Error('Apple Music didn’t confirm the sign-in'), { code: 'NOT_AUTHORIZED' });
        mk = inst; if (inst._playerWired) { mini.classList.add('is-full'); paintAppleBtn(); mkModes(); if (cur) play(cur); return true; } inst._playerWired = true;
        mk.addEventListener('playbackStateDidChange', () => { paintMini(); try { paintPlayNow(); } catch (e) {} setTimeout(msWire, 0); });
        mk.addEventListener('nowPlayingItemDidChange', () => setTimeout(msWire, 0));
        mk.addEventListener('playbackProgressDidChange', e => { if (!am()) return; mini.querySelector('.mp-bar i').style.width = (100 * (e.progress || 0)) + '%'; tick(); });
        mk.addEventListener('nowPlayingItemDidChange', () => { if (!mk || !cur || !mk.nowPlayingItem || Date.now() < mkHold) return; const id = String(mk.nowPlayingItem.id), next = (mkOl && mkOl.isConnected ? rowsOf(mkOl.firstElementChild || cur) : rowsOf(cur)).find(r => String(idOf(r)) === id); if (next && next !== cur) { cur.classList.remove('is-playing'); label(cur, false); cur = next; showRow(cur); paintMini(); } });
        mini.classList.add('is-full'); paintAppleBtn(); mkModes(); try { mk.volume = audio.volume; } catch (e) {}
        if (cur) { if (how === 'silent') cue(cur); else play(cur); }   // carry on with the full track; a sign-in picked up on its own (a reload) waits, paused, for a tap: iOS won't start sound without one
        mk.addEventListener('mediaPlaybackError', e => { const er = e && (e.error || e); console.warn('Apple Music:', er); amNote('Apple Music couldn’t play that. Tap play to try again.'); });   // in place of Apple's own dialog
        return true; };
      const appleBtn = mini.querySelector('.mp-apple');
      // No token yet: the person stays on the bar, greyed, and its tooltip says full tracks are coming.
      // A track streamed from this site (an unreleased cut, say: lists with data-audio, no Apple id)
      // needs no Apple Music: the sign-in person on the bar and the full player's Connect step aside while it's on.
      let paintAppleBtn = () => { const ready = !!(window.MUSICKIT_CONFIG && window.MUSICKIT_CONFIG.developerToken), off = !ready && !mk;
        const hosted = !!cur && !!cur.closest('.ce-previews[data-audio]'); mini.classList.toggle('is-hosted', hosted); sheet.classList.toggle('is-hosted', hosted);
        appleBtn.setAttribute('aria-disabled', String(off)); appleBtn.title = mk ? 'Apple Music: signed in, full tracks' : ready ? 'Sign in with Apple Music for the full tracks' : 'Full tracks with an Apple Music sign-in are coming soon. Previews play for everyone.';
        appleBtn.classList.toggle('is-signed', !!mk);
        const psA = $s('.ps-apple'); psA.hidden = off; psA.title = appleBtn.title; psA.classList.toggle('is-signed', !!mk);
        const pc = $s('.ps-connect'), st = mk ? 'on' : ready ? 'ready' : 'off'; pc.dataset.state = st; pc.setAttribute('aria-disabled', String(st !== 'ready'));
        pc.querySelector('.ps-cl').textContent = st === 'on' ? 'Apple Music connected' : st === 'ready' ? 'Connect to Apple Music' : 'Apple Music: coming soon';
        pc.setAttribute('aria-disabled', String(st === 'off'));
        pc.querySelector('.ps-cn').textContent = st === 'on' ? 'Full songs, in order. Tap to sign out' : st === 'ready' ? '' : 'Previews play for everyone';
        document.documentElement.classList.toggle('am-can', st === 'ready'); };   // signed out with sign-in possible: the embedded players offer Connect too   // the full player's sign-in: only once sign-in is possible
      { const pab = paintAppleBtn; paintAppleBtn = () => { pab(); if (window.SITE_API.paintSignRow) window.SITE_API.paintSignRow(); if (window.SITE_API.paintQ && cur) window.SITE_API.paintQ(cur); }; }
      paintAppleBtn();
      $s('.ps-connect').addEventListener('click', () => { const st = $s('.ps-connect').dataset.state; if (st === 'on') { window.SITE_API.amSignedNote && window.SITE_API.amSignedNote(); return; } if (st !== 'ready') return; window.SITE_API.signInNow ? window.SITE_API.signInNow() : signIn().catch(() => {}); });
      // Already allowed on an earlier visit (MusicKit keeps it): connect by itself, no asking.
      if (window.MUSICKIT_CONFIG && window.MUSICKIT_CONFIG.developerToken) setTimeout(() => signIn('silent').catch(() => {}), 1800);
      // A short note by the player for sign-in results, so a failure says why (Apple's own message), not just nothing.
      const amNote = text => { let n = document.getElementById('am-note'); if (!n) { n = document.createElement('div'); n.id = 'am-note'; n.setAttribute('role', 'status'); document.body.appendChild(n); }
        n.textContent = text; const art = document.querySelector('.p-sheet.is-open .ps-art'), ar = art && art.getBoundingClientRect();
        n.style.top = ar && ar.height ? Math.max(12, ar.top + ar.height / 2 - n.offsetHeight / 2) + 'px' : '';   // over the pop-out player: in the middle of the cover
        n.classList.add('is-on'); clearTimeout(n._t); n._t = setTimeout(() => n.classList.remove('is-on'), 9000); };
      window.SITE_API.amNote = amNote;
      const signInNow = () => signIn().then(ok => { if (ok) amNote('Apple Music connected: full tracks'); }).catch(err => { const why = (err && (err.errorCode || err.code || err.message || err.name)) || String(err);
        console.error('Apple Music sign-in failed:', err); appleBtn.title = 'Couldn’t sign in to Apple Music (' + why + '). Previews still play.'; amNote(/AUTHORIZATION_ERROR|USER_CANCEL|cancel/i.test(why) ? 'Apple Music sign-in was cancelled or didn’t finish. Tap Connect to try again.' : 'Apple Music sign-in didn’t finish: ' + why); });
      window.SITE_API.signInNow = signInNow;
      // Sign out: Apple forgets this site's sign-in, and the player carries on with the preview of the same track, paused.
      const signOut = async () => { const inst = mk; if (!inst) return; mk = null; mkOl = null;
        const within = (pr, ms) => Promise.race([Promise.resolve(pr).catch(() => {}), new Promise(r => setTimeout(r, ms))]);   // never stuck on Apple
        await within(inst.stop(), 1500); await within(inst.unauthorize(), 3000);
        mini.classList.remove('is-full'); paintAppleBtn(); if (cur) cue(cur); paintMini(); amNote('Signed out of Apple Music. Previews play.'); };
      window.SITE_API.signOut = signOut; setTimeout(() => { window.SITE_API.amSignedNote = amSignedNote; }); window.SITE_API.signedIn = () => !!mk;
      const amSignedNote = () => { amNote('Signed in to Apple Music: full tracks');
        const n = document.getElementById('am-note'); const b = document.createElement('button'); b.type = 'button'; b.className = 'am-out'; b.textContent = 'Sign out';
        b.addEventListener('click', () => { n.classList.remove('is-on'); signOut(); }); n.append(' ', b); };
      appleBtn.addEventListener('click', () => { if (appleBtn.getAttribute('aria-disabled') === 'true') return; if (!mk) signInNow(); else amSignedNote(); });
      mini.querySelector('.mp-pp').addEventListener('click', toggle);
      audio.addEventListener('play', paintMini); audio.addEventListener('pause', paintMini);
      audio.addEventListener('timeupdate', () => { mini.querySelector('.mp-bar i').style.width = (audio.duration ? 100 * audio.currentTime / audio.duration : 0) + '%'; });
      mini.querySelector('.mp-prev').addEventListener('click', () => step(-1));
      mini.querySelector('.mp-next').addEventListener('click', () => step(1));
      mini.querySelector('.mp-close').addEventListener('click', () => { audio.pause(); if (mk) mk.stop(); stop(); resetBar(); forgetNow(); });
      // Desktop bar: the words in the middle. A line too long to fit scrolls sideways (a second copy follows it round).
      const setWords = (el, text) => { el.classList.remove('is-marquee'); el.innerHTML = ''; const a = document.createElement('span'); a.textContent = text; el.append(a, a.cloneNode(true)); el.lastChild.setAttribute('aria-hidden', 'true'); };
      const marquee = () => mini.querySelectorAll('.mp-t1, .mp-t2').forEach(el => { el.classList.remove('is-marquee'); const a = el.firstChild; if (!a || !el.clientWidth) return;
        if (a.offsetWidth <= el.clientWidth + 1) return; el.classList.add('is-marquee'); const dist = a.offsetWidth + 48;   // the text, its 14px lead-in and the gap before the copy
        el.style.setProperty('--dist', -dist + 'px'); el.style.setProperty('--dur', (dist / 28 / .82).toFixed(1) + 's'); });   // about 28px a second once it moves
      window.addEventListener('resize', () => { if (cur) { marquee(); phMarquee(); } });
      // Phones: the pill's title and the full player's title scroll the same way when they don't fit (the copy behind
      // is drawn by the style sheet, so the words are there once). Measured with the words still, then set going.
      function setMq(el, text) { el.classList.remove('is-marquee'); el.innerHTML = ''; const a = document.createElement('span'); a.className = 'mq'; a.textContent = text; a.dataset.t = text; el.appendChild(a); }
      const calm = matchMedia('(prefers-reduced-motion: reduce)');
      function phMarquee() { if (!phone.matches && !sheet.classList.contains('is-open')) return; [mini.querySelector('.mp-track'), $s('.ps-title'), $s('.ps-artist'), $s('.ps-qlist')].forEach(el => { const a = el.querySelector('.mq'); el.classList.remove('is-marquee'); if (!a || calm.matches) return;
        const box = el.clientWidth, w = a.getBoundingClientRect().width; if (!box || w <= box + 1) return;
        const dist = Math.ceil(w) + 48; el.classList.add('is-marquee'); el.style.setProperty('--dist', -dist + 'px'); el.style.setProperty('--dur', (dist / 28 / .82).toFixed(1) + 's'); }); }
      // Seek: click or drag along the middle's line (it thickens on a rest, the times show above it).
      const seekEl = mini.querySelector('.mp-seek'), seekAt = e => { const r = seekEl.querySelector('b').getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
      seekEl.addEventListener('pointerdown', e => { if (e.button !== 0) return; const { d } = pos(); if (!(d > 0)) return; e.preventDefault(); e.stopPropagation(); dseek = { id: e.pointerId, d, f: seekAt(e) };
        try { seekEl.setPointerCapture(e.pointerId); } catch (err) {} mini.classList.add('is-seeking'); paintBar(dseek.f * d, d); });
      seekEl.addEventListener('pointermove', e => { if (!dseek || e.pointerId !== dseek.id) return; dseek.f = seekAt(e); paintBar(dseek.f * dseek.d, dseek.d); });
      const endSeek = e => { if (!dseek || e.pointerId !== dseek.id) return; const k = dseek; dseek = null; mini.classList.remove('is-seeking'); if (e.type === 'pointerup') { seek(k.f * k.d); paintBar(k.f * k.d, k.d); msPos(true); } };
      seekEl.addEventListener('pointerup', endSeek); seekEl.addEventListener('pointercancel', endSeek);
      seekEl.addEventListener('click', e => e.stopPropagation());
      seekEl.addEventListener('keydown', e => { const k = { ArrowRight: 5, ArrowLeft: -5 }[e.key]; if (!k) return; e.preventDefault(); const { t, d } = pos(); if (d > 0) { seek(Math.min(d, Math.max(0, t + k))); setTimeout(tick, 50); } });
      // Volume: the speaker shows a slider on a rest or a click; the level is remembered in this browser.
      const volW = mini.querySelector('.mp-volw'), volBtn = mini.querySelector('.mp-vol'), volIn = volW.querySelector('input');
      const setVol = (v, save) => { v = Math.min(1, Math.max(0, +v)); if (!isFinite(v)) return; audio.volume = v; if (mk) { try { mk.volume = v; } catch (e) {} }
        volIn.value = String(v); volIn.style.setProperty('--v', (v * 100) + '%'); volBtn.className = volBtn.className.replace(/\blv\d\b/, '') + ' lv' + (v === 0 ? 0 : v < .5 ? 1 : 2);
        if (save) { try { localStorage.setItem('player-volume', String(v)); } catch (e) {} } };
      try { const v = localStorage.getItem('player-volume'); setVol(v != null && !phone.matches ? +v : audio.volume, false); } catch (e) { setVol(audio.volume, false); }
      const paintMute = () => { const m = audio.volume === 0; volBtn.setAttribute('aria-label', m ? 'Unmute' : 'Mute'); volBtn.setAttribute('aria-pressed', String(m)); };
      volIn.addEventListener('input', () => { setVol(volIn.value, true); paintMute(); });
      // The capsule rises above the bar, or opens below it when the bar is near the top of the screen.
      const volSide = () => volW.classList.toggle('is-below', mini.getBoundingClientRect().top < 185);
      volW.addEventListener('pointerenter', volSide); volW.addEventListener('focusin', volSide);
      // A click on the speaker mutes; another brings back the level it had (the saved one, player-volume, stays as it was).
      let volBack = 0;
      volBtn.addEventListener('click', e => { if (audio.volume > 0) { volBack = audio.volume; setVol(0, false); }
        else { let v = volBack; if (!(v > 0)) { try { v = +localStorage.getItem('player-volume'); } catch (err) {} } setVol(v > 0 ? v : 1, true); }
        paintMute(); if (e.detail) volBtn.blur(); });   // a mouse click: the capsule closes again once the pointer leaves
      volW.addEventListener('wheel', e => { e.preventDefault(); setVol(audio.volume - Math.sign(e.deltaY) * .05, true); paintMute(); }, { passive: false });
      paintMute();
      // Desktop: the bar starts at its full size (810px: every control showing) and an edge dragged sideways makes it
      // wider or narrower, 340px to 1100px (less on a narrow window). The width classes bring the controls in as it
      // grows (see the CSS); the width is remembered. Bottom centre, both edges move so the one in hand follows the
      // pointer; moved somewhere, the other edge stays put. A resize is never a click or a move.
      const BW0 = 810, BWMIN = 340, TIERS = [['w-prev', 420], ['w-rep', 470], ['w-seek', 560], ['w-vol', 620], ['w-sign', 680], ['w-close', 740]];
      const clampW = w => Math.max(BWMIN, Math.min(1100, innerWidth - 48, w));
      let tierW = -1;
      const fit = () => { const w = phone.matches ? 0 : mini.offsetWidth; if (w === tierW) return; tierW = w;
        TIERS.forEach(([c, min]) => mini.classList.toggle(c, w >= min)); if (cur) marquee(); };
      const setBW = w => { mini.style.setProperty('--bw', Math.round(w) + 'px'); fit(); };
      try { const sw = +localStorage.getItem('player-bar-width-2'); setBW(sw >= BWMIN ? clampW(sw) : clampW(BW0)); } catch (e) { setBW(clampW(BW0)); }
      if (window.ResizeObserver) new ResizeObserver(fit).observe(mini); window.addEventListener('resize', fit); phone.addEventListener('change', fit);
      let rz = null, resized = false;
      mini.querySelectorAll('.mp-rz').forEach(h => h.addEventListener('pointerdown', e => { if (!canDrag.matches || e.button !== 0) return; e.preventDefault(); e.stopPropagation();
        const r = mini.getBoundingClientRect(); rz = { id: e.pointerId, side: h.classList.contains('mp-rz-l') ? -1 : 1, x0: e.clientX, w0: r.width, l0: r.left, placed: mini.classList.contains('is-placed') };
        try { h.setPointerCapture(e.pointerId); } catch (err) {} document.documentElement.classList.add('is-bar-resizing'); mini.classList.add('is-resizing'); }));
      window.addEventListener('pointermove', e => { if (!rz || e.pointerId !== rz.id) return; const dx = (e.clientX - rz.x0) * rz.side;
        if (!rz.placed) { setBW(clampW(rz.w0 + 2 * dx)); return; }
        const room = rz.side > 0 ? innerWidth - 8 - rz.l0 : rz.l0 + rz.w0 - 8;   // up to the window's edge
        setBW(Math.max(BWMIN, Math.min(room, clampW(rz.w0 + dx)))); if (rz.side < 0) mini.style.left = (rz.l0 + rz.w0 - mini.offsetWidth) + 'px'; });
      const endResize = e => { if (!rz || e.pointerId !== rz.id) return; const was = rz; rz = null; document.documentElement.classList.remove('is-bar-resizing'); mini.classList.remove('is-resizing');
        resized = true; setTimeout(() => { resized = false; }, 0);
        try { localStorage.setItem('player-bar-width-2', String(mini.offsetWidth)); } catch (err) {}
        if (was.placed) { const r = mini.getBoundingClientRect(); place(r.left, r.top); } };
      window.addEventListener('pointerup', endResize); window.addEventListener('pointercancel', endResize);
      mini.addEventListener('click', e => { if (resized) { e.stopPropagation(); e.preventDefault(); resized = false; } }, true);
      // The bar's own close: next time it starts at full size at the bottom centre again (the big player's close keeps it as it was).
      const resetBar = () => { try { localStorage.removeItem('player-bar-width-2'); } catch (e) {}
        setTimeout(() => { mini.classList.remove('is-placed'); mini.style.left = mini.style.top = mini.style.bottom = ''; setBW(clampW(BW0)); }, 200); };   // once it has faded out
      // Play on the cover (desktop): resting on a playlist's cover square or a Works album cover shows a white play
      // button in the middle; it plays that list from track one (a playlist opens its Tracklist first). Anywhere
      // else on the cover still opens the picture.
      const ART_BTN = `<span class="art-play"><span class="art-play-btn" role="button" aria-label="Play"><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="${D_PLAY}"/></svg><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true">${D_PAUSE}</svg></span></span>`;
      const addArtPlay = () => {
        const put = host => { if (!host || host.querySelector('.art-play')) return; host.classList.add('art-host'); const t = document.createElement('template'); t.innerHTML = ART_BTN; host.insertBefore(t.content.firstChild, host.querySelector('.pl-thumb-badge')); };
        document.querySelectorAll('.playlist-card').forEach(card => { if (card.querySelector('.pl-web') && card.querySelector('.pl-tracks-toggle')) card.querySelectorAll('.pl-thumb, .pl-thumb-wide').forEach(put); });
        document.querySelectorAll('.credit-entry').forEach(en => { if (en.querySelector('.ce-aptik:not([hidden]), .play-card:not(.mix-card-dj):not([hidden])') && !en.closest('#works-djmixes')) put(en.querySelector('.ce-cover')); });
        paintArtPlay(); };
      window.SITE_API.addArtPlay = addArtPlay;
      const firstRow = async b => { const card = b.closest('.playlist-card'), entry = b.closest('.credit-entry');
        if (card) { const tg = card.querySelector('.pl-tracks-toggle'); if (!tg) return null; if (tg.getAttribute('aria-expanded') !== 'true') tg.click();
          for (let k = 0; k < 40 && !card.querySelector('.pl-tracklist li .tp'); k++) await new Promise(r => setTimeout(r, 100));
          return card.querySelector('.pl-tracklist li .tp')?.closest('li') || null; }
        const ap = entry && entry.querySelector('.ce-aptik:not([hidden])');
        if (!ap) { const own = entry && entry.querySelector('.ce-previews li .tp'); return own ? own.closest('li') : null; }   // a card entry: its own tracks
        const find = () => { const own = entry.querySelector('.ce-previews li .tp'); if (own) return own.closest('li');
          const ol = ap.dataset.album && document.querySelector(`.ce-previews[data-album="${ap.dataset.album}"]${ap.dataset.only ? '' : ':not([data-only])'}`); const t = ol && ol.querySelector('li .tp'); return t ? t.closest('li') : null; };
        let li = null; for (let k = 0; k < 40 && !li; k++) { li = find(); if (!li) await new Promise(r => setTimeout(r, 100)); } return li; };
      const artList = b => b._ol && b._ol.isConnected ? b._ol : null;
      const paintArtPlay = () => document.querySelectorAll('.art-play-btn').forEach(b => { const ol = artList(b), on = !!cur && !isPaused() && !!ol && cur.closest('ol') === ol;
        b.classList.toggle('is-playing', on); b.setAttribute('aria-label', on ? 'Pause' : 'Play'); });
      document.addEventListener('click', async e => { const b = e.target.closest('.art-play-btn'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const ol = artList(b); if (ol && cur && cur.closest('ol') === ol) { toggle(); return; }   // this list is on: play / pause
        const li = await firstRow(b); if (!li) return; b._ol = li.closest('ol'); play(li); }, true);
      audio.addEventListener('play', paintArtPlay); audio.addEventListener('pause', paintArtPlay);
      // Big and small: the mini player opens the big player (player.html) at this track and moment; the big player's
      // Small button hands it back here (window.SITE_API.miniPlay), and the mini player stays up until it's closed.
      const specOf = li => { const ol = li.closest('ol'), card = li.closest('.playlist-card');
        if (ol && ol.dataset.audio) { const inf = rowInfo(li), art = artOf(li), E = encodeURIComponent, key = 'audio=' + E(ol.dataset.audio);   // a song hosted here
          return { key, q: key + '&title=' + E(inf.list || inf.track) + '&name=' + E(inf.track) + '&artist=' + E(inf.artist || '') + (art ? '&cover=' + E(art) : ''), i: 0 }; }
        if (ol && ol.dataset.album) { const al = P && P.albums[ol.dataset.album];
          const i = ol.dataset.only && al ? al.tracks.findIndex(t => t.name === ol.dataset.only) : [...ol.children].indexOf(li); return { q: 'album=' + ol.dataset.album, i }; }
        const tg = card && card.querySelector('.pl-tracks-toggle'); return tg ? { q: 'pl=' + encodeURIComponent(tg.dataset.tracks), i: [...ol.children].indexOf(li) } : null; };
      // Big player: the small player steps aside while it's open (the music keeps playing here); when the big player
      // closes, or hands back with Small player, the small player comes back where it was (bottom centre if it never moved).
      let bigWin = null, bigWatch = 0;
      const backToSmall = () => { clearInterval(bigWatch); bigWin = null; mini.classList.remove('is-big'); paintMini(); };
      const openBig = () => { if (!cur) return; if (phone.matches) { openSheet(); return; }   // phones: the full player slides up in the page
        const sp = specOf(cur); if (!sp) return;
        bigWin = window.open(`player.html?${sp.q}&i=${sp.i}`, 'big-player', 'width=440,height=760'); bigKey = sp.q;
        if (bigWin) { mini.classList.add('is-big'); clearInterval(bigWatch); bigWatch = setInterval(() => { if (!bigWin || bigWin.closed) backToSmall(); }, 500); } };
      // Desktop: the cover and the words (at any width), and on the small bar anywhere in its middle, slide up the full
      // player, as a tap on the pill does on the phone; the expand arrows (wider bars) still open the pop-up big player.
      // The drag guard above keeps a move from counting as a click. Phones: the pill's own tap does it.
      const openFull = () => { if (cur && !phone.matches) openBig(); };   // no menu button: the pop-up big player (the owner's rule: once the menu button shows, the full player; before that, the pop-up)
      mini.querySelector('.mp-text').addEventListener('click', openFull);
      mini.querySelector('.mp-art').addEventListener('click', openFull);
      mini.querySelector('.mp-mid').addEventListener('click', e => { if (mini.classList.contains('w-seek') || e.target.closest('.mp-art, .mp-text, button, .mp-seek')) return; openFull(); });
      mini.querySelector('.mp-big').addEventListener('click', openBig);
      // Phones: a reload keeps the pill. What's cued (the list: an album, with its one song if it's a film's; a track
      // hosted here; a playlist), the track's place in it and the position are saved as they change (every couple of
      // seconds while playing, and on a pause, a seek, a new track or leaving the page). Once previews.json is in, the
      // pill comes back on that track, paused at that point: cued, never playing by itself. A real close (the pill's
      // swipe or ×, the full player's ×) or the end of the list forgets it; a list that's gone is dropped quietly.
      const NOW_KEY = 'player-now'; let nowSaved = 0, restoring = false;
      // Idle: paused, and nobody has touched, scrolled, typed or moved around the site for five minutes, the mini player
      // goes away and forgets its place, so the next play starts fresh from the tracks (the Apple Music sign-in stays).
      // An open pop-out player (the phone's full player or the desktop pop-up window) is left as it is.
      const IDLE_MS = 5 * 60 * 1000; let lastActive = Date.now();
      const idleCheck = () => { if (!cur || !isPaused() || Date.now() - lastActive < IDLE_MS) return;
        if (sheet.classList.contains('is-open') || (typeof bigWin !== 'undefined' && bigWin && !bigWin.closed)) return;
        mini.querySelector('.mp-close').click(); };
      const markActive = () => { lastActive = Date.now(); };
      ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(k => addEventListener(k, markActive, { passive: true, capture: true }));
      addEventListener('scroll', markActive, { passive: true }); addEventListener('hashchange', markActive);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { idleCheck(); markActive(); } });
      setInterval(idleCheck, 20000);
      const nowKey = li => { const ol = li.closest('ol'); if (!ol) return null; const i = [...ol.children].indexOf(li);
        if (ol.dataset.album) return { album: ol.dataset.album, only: ol.dataset.only || '', i };
        if (ol.dataset.audio) return { audio: ol.dataset.audio, i };
        const tg = li.closest('.playlist-card')?.querySelector('.pl-tracks-toggle');
        return tg && tg.dataset.tracks ? { pl: tg.dataset.tracks, i } : tg && tg.dataset.prompt ? { prompt: tg.dataset.prompt, i } : null; };
      function saveNow(force, at) { if (restoring || !phone.matches || !cur) return; const now = Date.now(); if (!force && now - nowSaved < 2000) return; nowSaved = now;
        const k = nowKey(cur); if (!k) return; k.t = Math.round((at != null ? at : pos().t) * 10) / 10; k.at = now; try { localStorage.setItem(NOW_KEY, JSON.stringify(k)); } catch (e) {} }
      function forgetNow() { try { localStorage.removeItem(NOW_KEY); } catch (e) {} }
      audio.addEventListener('timeupdate', () => saveNow(false)); audio.addEventListener('pause', () => saveNow(true)); audio.addEventListener('seeked', () => saveNow(true));
      addEventListener('pagehide', () => saveNow(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(true); });
      // Phones: tapping the player on the lock screen brings Safari back to the page; if the music played on while the page
      // was away, the full player is up when it returns, as Apple Music opens on Now Playing.
      let awayPlaying = false;
      document.addEventListener('visibilitychange', () => { if (document.hidden) { awayPlaying = !!cur && !isPaused(); return; }
        if (awayPlaying && phone.matches && cur && !document.documentElement.classList.contains('is-pic-open')) openSheet(); awayPlaying = false; });
      async function restoreNow() { if (!phone.matches || cur) return; let k = null; try { k = JSON.parse(localStorage.getItem(NOW_KEY) || 'null'); } catch (e) {} if (!k || typeof k !== 'object') return;
        if (k.at && Date.now() - k.at > IDLE_MS) { forgetNow(); return; }   // left more than five minutes ago: start fresh
        let ol = null;
        if (k.album) ol = [...document.querySelectorAll('.ce-previews[data-album]')].find(o => o.dataset.album === String(k.album) && (o.dataset.only || '') === (k.only || ''));
        else if (k.audio) ol = [...document.querySelectorAll('.ce-previews[data-audio]')].find(o => o.dataset.audio === k.audio);
        else if (k.pl || k.prompt) { const tg = [...document.querySelectorAll('.pl-tracks-toggle')].find(b => k.pl ? b.dataset.tracks === k.pl : b.dataset.prompt === k.prompt), card = tg && tg.closest('.playlist-card');
          if (card) { if (tg.getAttribute('aria-expanded') !== 'true') tg.click(); for (let n = 0; n < 50 && !card.querySelector('.pl-tracklist li .tp'); n++) await new Promise(r => setTimeout(r, 100)); ol = card.querySelector('.pl-tracklist ol'); } }
        if (cur) return;   // something else started meanwhile
        const li = ol && ol.children[k.i]; if (!li || !li.querySelector('.tp')) { forgetNow(); return; }
        restoring = true; try { cue(li); } finally { restoring = false; }
        const t = +k.t || 0; if (!(t > 0) || mk) return;
        const go = () => { if (cur !== li || audio.currentTime > t - 1) return; try { audio.currentTime = t; } catch (e) {} tick(); };
        go(); audio.addEventListener('loadedmetadata', go, { once: true }); }   // before the audio loads it's where it starts; once loaded, it's there
      window.SITE_API.miniPlay = async (spec, i, t, how) => {
        let ol = null;
        if (spec.album) ol = document.querySelector(`.ce-previews[data-album="${spec.album}"]:not([data-only])`);
        else if (spec.audio) ol = [...document.querySelectorAll('.ce-previews[data-audio]')].find(o => o.dataset.audio === spec.audio) || null;
        else if (spec.pl) { const tg = [...document.querySelectorAll('.pl-tracks-toggle')].find(b => b.dataset.tracks === spec.pl);
          if (tg) { if (tg.getAttribute('aria-expanded') !== 'true') tg.click(); for (let k = 0; k < 40 && !tg.closest('.playlist-card').querySelector('.pl-tracklist li .tp'); k++) await new Promise(r => setTimeout(r, 100)); ol = tg.closest('.playlist-card').querySelector('.pl-tracklist ol'); } }
        const li = ol && ol.children[i]; if (!li || !li.querySelector('.tp')) return false;
        if (how === 'cue') cue(li); else play(li); if (t) audio.addEventListener('loadedmetadata', () => { audio.currentTime = t; }, { once: true });
        paintMini(); return true; };
      // The big player (player.html) drives this player when it was opened from the site, so the music never stops
      // when switching between big and small: it only ever plays here.
      window.SITE_API.player = {
        state: () => { if (!cur) return null; const sp = specOf(cur); return sp && { key: sp.key || sp.q, index: sp.i, time: am() ? mk.currentPlaybackTime || 0 : audio.currentTime || 0, duration: am() ? mk.currentPlaybackDuration || 1 : audio.duration || 30, playing: !isPaused(), full: !!mk }; },
        signIn: how => signIn(how), signedIn: () => !!mk, canSignIn: () => !!(window.MUSICKIT_CONFIG && window.MUSICKIT_CONFIG.developerToken),
        playAt: (spec, i) => window.SITE_API.miniPlay(spec, i, 0),
        cueAt: (spec, i) => window.SITE_API.miniPlay(spec, i, 0, 'cue'),   // load it, paused, and show the small player
        backToSmall: () => backToSmall(),
        toggle: () => toggle(), next: () => step(1), prev: () => step(-1),
        seek: t => { if (am()) mk.seekToTime(t); else audio.currentTime = t; },
      };
      // The number, the triangle and the track's name are one target: a click on any of them plays or pauses that track.
      // A quicker start: a track starts loading the moment a finger lands on it (before the tap ends), and while one plays
      // the next is fetched quietly, so play and next don't wait on the network.
      const warmed = new Set();
      const warm = li => { const t = li && li.querySelector('.tp'), u = t && t.dataset.src; if (!u || warmed.has(u) || /\.m3u8$/.test(u) || am()) return; warmed.add(u);
        fetch(u, { mode: 'cors', credentials: 'omit' }).catch(() => {}); };   // into the browser's cache (Apple's previews allow it); iPhone Safari ignores preload on idle audio
      document.addEventListener('pointerdown', e => { const row = e.target.closest && e.target.closest('.tp-list li'); if (row) warm(row);
        const q = e.target.closest && e.target.closest('.ps-queue li'); if (q && q._row) warm(q._row); }, { passive: true, capture: true });
      audio.addEventListener('playing', () => { if (cur) warm(stepFrom(cur, 1)); });
      document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('.ce-connect')) return; e.preventDefault(); if (window.SITE_API.signInNow) window.SITE_API.signInNow(); });   // the embedded players' Connect: Apple's sign-in, inside the tap
      // Each tap on previous, next or play/pause replays the icon's answer (the push, the pop).
      document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.ps-prev, .ps-next, .ps-pp, .mp-prev, .mp-next, .mp-pp'); if (!b || b.classList.contains('is-end')) return;
        b.classList.remove('is-tap'); void b.offsetWidth; b.classList.add('is-tap'); clearTimeout(b._tapT); b._tapT = setTimeout(() => b.classList.remove('is-tap'), 520); }, true);
      // The whole row plays and pauses (the number, the triangle, the name, the length, the space between); a link in a row keeps its own click.
      document.addEventListener('click', e => { if (e.target.closest('a')) return; const row = e.target.closest('.tp-list li'); const b = row && row.querySelector('.tp'); if (!b) return; e.preventDefault(); e.stopPropagation(); const li = b.closest('li');
        if (li === cur) { toggle(); return; }
        play(li); }, true);
      audio.addEventListener('ended', e => { if (chain && chain.i < chain.segs.length - 1) { e.stopImmediatePropagation(); chain.i++; audio.src = chain.base + chain.segs[chain.i].uri; audio.play().catch(() => {}); } }, true);
      audio.addEventListener('ended', () => { if (!cur) return; if (repeat === 2) { play(cur); return; } if (!goNext()) { stop(); forgetNow(); } });
      // Changing page keeps the music going; the mini player stays with you.
      // A title that would go to Apple Music opens Aptik Music instead, when the entry has it (playlists, albums, mixes,
      // films): the same as clicking its Aptik Music link.
      document.addEventListener('click', e => { const t = e.target.closest('a[href*="music.apple.com"]'); if (!t || e.metaKey || e.ctrlKey || e.shiftKey) return;
        const card = t.closest('.playlist-card'), entry = t.closest('.credit-entry');
        const isTitle = (card && t.classList.contains('title')) || (entry && t.closest('.ce-title'));
        const aptik = isTitle && ((card && card.querySelector('.pl-web')) || (entry && entry.querySelector('.ce-aptik:not([hidden])')));
        if (!aptik) return; e.preventDefault(); e.stopPropagation(); aptik.click(); }, true);
      // Words that play and go somewhere (the home page's "Listen to the cover while you read my proposal"): start the
      // cover, unless it's already playing, and let the link take you there; the music keeps going.
      document.addEventListener('click', e => { const a = e.target.closest('[data-play-also]'); if (!a) return;
        const t = document.querySelector(`#${a.dataset.playAlso} .ce-previews li .tp`); if (!t) return; const li = t.closest('li');
        if (cur !== li || isPaused()) play(li); }, true);
      // A play button outside a list (the home page's Hear the cover): plays that entry's first track, or pauses it.
      // A player card (Home, DJ mixes): the cover opens the full player and starts playing (it slides up over the page,
      // on phones and desktop alike); anywhere else on the card plays and pauses.
      // The list button on a card: the tracks open below the card, on the page, and close again; it doesn't play.
      const toggleCardList = btn => { const card = btn.closest('.play-card'); const wrap = card && card.nextElementSibling; const ol = wrap && wrap.querySelector('.ce-previews'); if (!ol) return;
        const open = ol.hidden; wrap.hidden = false; ol.hidden = !open; btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-label', open ? 'Hide the tracks' : 'Show the tracks'); };
      document.addEventListener('click', e => { const btn = e.target.closest('.play-card .hm-list'); if (!btn) return; e.preventDefault(); e.stopPropagation(); toggleCardList(btn); }, true);
      document.addEventListener('keydown', e => { const btn = e.target.closest && e.target.closest('.play-card .hm-list'); if (!btn || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); e.stopPropagation(); toggleCardList(btn); }, true);
      document.addEventListener('click', e => { const art = e.target.closest('.home-mini .hm-art, .play-card .hm-art'); if (!art) return;
        const b = art.closest('[data-play-now]'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const t = document.querySelector(`#${b.dataset.playNow} .ce-previews li .tp`); if (!t) return;
        if (!(cur && cur.closest('#' + b.dataset.playNow))) play(t.closest('li')); else if (isPaused()) toggle();
        if (phone.matches) openSheet(); else openBig(); }, true);
      // A card entry's title (data-play-open): plays it, if it isn't already on, and opens the player: the pop-up big player
      // on desktop, the full player on phones.
      document.addEventListener('click', e => { const a = e.target.closest('[data-play-open]'); if (!a) return; e.preventDefault(); e.stopPropagation();
        const id = a.dataset.playOpen, t = document.querySelector(`#${id} .ce-previews li .tp`); if (!t) return;
        if (!(cur && cur.closest('#' + id))) play(t.closest('li')); else if (isPaused()) toggle();
        if (phone.matches) openSheet(); else openBig(); }, true);
      document.addEventListener('click', e => { const b = e.target.closest('[data-play-now]'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const t = document.querySelector(`#${b.dataset.playNow} .ce-previews li .tp`); if (!t) return; const li = t.closest('li');
        if (cur && cur.closest('#' + b.dataset.playNow)) toggle(); else play(li); });
      const paintPlayNow = () => document.querySelectorAll('[data-play-now]').forEach(b => { const on = !!cur && !isPaused() && !!cur.closest('#' + b.dataset.playNow); b.classList.toggle('is-playing', on); b.setAttribute('aria-label', on ? 'Pause the cover' : 'Play the cover'); });
      audio.addEventListener('play', paintPlayNow); audio.addEventListener('pause', paintPlayNow); audio.addEventListener('emptied', paintPlayNow);
      // "Hear the cover" and the like: open it in Aptik Music, the small player, right here (no leaving the page).
      document.addEventListener('click', e => { const b = e.target.closest('[data-play-entry]'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const t = document.querySelector(`#${b.dataset.playEntry} .ce-previews li .tp`); if (t) cue(t.closest('li')); }, true);
      // Aptik Music (Works: albums, DJ mixes, films): open the entry's track list, then the small player paused on its first track.
      document.addEventListener('click', async e => { const b = e.target.closest('.ce-aptik'); if (!b) return; e.preventDefault(); e.stopPropagation();
        // The entry's own list, else that album's list elsewhere on the page (a cover in Design plays its Discography
        // album). DJ mixes keep their Tracklist closed: the small player loads, paused.
        const entry = b.closest('.credit-entry');
        const find = () => { const own = entry && entry.querySelector('.ce-previews li .tp'); if (own) return own.closest('li');
          const ol = document.querySelector(`.ce-previews[data-album="${b.dataset.album}"]${b.dataset.only ? '' : ':not([data-only])'}`); const t = ol && ol.querySelector('li .tp'); return t ? t.closest('li') : null; };
        let li = null; for (let k = 0; k < 40 && !li; k++) { li = find(); if (!li) await new Promise(r => setTimeout(r, 100)); }
        if (li) cue(li); }, true);
      // Aptik Music (playlists): open the tracklist, then the small player paused on its first track.
      document.addEventListener('click', async e => { const b = e.target.closest('.pl-web'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const card = b.closest('.playlist-card'), tg = card && card.querySelector('.pl-tracks-toggle'); if (!tg) return;
        if (tg.getAttribute('aria-expanded') !== 'true') tg.click();
        for (let k = 0; k < 40 && !card.querySelector('.pl-tracklist li .tp'); k++) await new Promise(r => setTimeout(r, 100));
        const li = card.querySelector('.pl-tracklist li .tp')?.closest('li'); if (li) cue(li); }, true);
    })();

    // Site glue (from the site's index.html): a link to one track, #page/entry/tN, lands on the Nth row of
    // that entry's list, highlighted (.is-target) and loaded in the small player, paused. The site's router (js/shared.js)
    // reads the hash and calls it:
    //   const [aid, picN] = anchor.split('/');
    //   if (/^t\d+$/.test(picN || '') && window.SITE_API.openTrack) setTimeout(() => window.SITE_API.openTrack(aid, +picN.slice(1)), 250);
    // window.SITE_API.openShared, where the site has it, first opens everything in the entry (Read more, the Tracklist).
    // A DJ mix keeps its tracks out of sight (its player card shows instead) until its list button opens them, so a link
    // to one of its tracks lands on the mix while they're closed.
    window.SITE_API.openTrack = async (id, n) => {
      const box = document.getElementById(id); if (!box) return false; if (window.SITE_API.openShared) window.SITE_API.openShared(box);
      let li = null; for (let k = 0; k < 50 && !li; k++) { const ol = box.querySelector('.tp-list'); li = ol && ol.children[n - 1] && ol.children[n - 1].querySelector('.tp') ? ol.children[n - 1] : null; if (!li) await new Promise(r => setTimeout(r, 100)); }
      if (!li) return false; if (li.offsetParent) li.scrollIntoView({ block: 'center' }); else box.scrollIntoView({ block: 'start' });   // hidden tracks: land on the mix
      li.classList.add('is-target'); setTimeout(() => li.classList.remove('is-target'), 9000);
      if (window.SITE_API.cueTrack) window.SITE_API.cueTrack(li); return true; };

    // Site glue (from the site's index.html, its side menu and page pull): touches on or near the phone pill
    // belong to the player. The side menu's swipe skips the players and the pill's x by class, then asks the hooks:
    //   if (e.target.closest('.cxo-map, [data-no-menu-swipe], .p-sheet, .mini-player, .mp-x') || root.classList.contains('is-sheet-open')) return;
    //   if (window.SITE_API && window.SITE_API.nearPlayer && window.SITE_API.nearPlayer(x0, y0)) return;   // touchstart: never the menu's
    //   if (window.SITE_API && window.SITE_API.playerBusy && window.SITE_API.playerBusy()) { mode = 'off'; return; }   // touchmove: the pill is being swiped
    // The pull from page to page drops a touch the same way:
    //   if (window.SITE_API.nearPlayer(x, y) && window.SITE_API.playerBusy()) touchY = null;   // touchstart: the pill's x is showing
    //   if (window.SITE_API.playerBusy()) { touchDir = null; return; }   // touchmove
    // The site's floating next-page arrow sits 12px above the pill while the pill shows:
    //   const pill = document.querySelector('.mini-player.is-on'), pr = pill && pill.getBoundingClientRect();
    //   nrArrow.style.setProperty('--nr-bottom', pr && pr.height ? (window.innerHeight - pr.top + 12) + 'px' : '');
