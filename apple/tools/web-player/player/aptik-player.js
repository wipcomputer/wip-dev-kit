// Aptik Music Player (aptik-player.js). MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Apple Kit.
//
// One file, the same on every site that uses it. Load it with a plain <script src>, then mount it once the page's
// track lists are in the document:
//
//   AptikPlayer.mount({ data: { albums: [...], scores: [...], mixes: [...], soundtracks: [...], playlists: [...] } })
//
// It defines window.AptikPlayer and nothing else until mount() runs. mount() builds the desktop bar, the phone pill and
// pop-out sheet, fills every track list on the page from the previews (Apple's 30-second previews, or tracks hosted on
// the site), and hangs its functions on window[global] (openPlayer, openTrack's helpers cueTrack and miniPlay,
// addPlayButtons, addArtPlay, trackLen, player, nearPlayer, playerBusy, signInNow, signOut, signedIn, amNote,
// closeShare, levelBars...). It returns that object. A second mount() on the same page returns it again and does nothing.
//
// Options (all optional):
//   data         { albums, scores, mixes, soundtracks, playlists }, or a function returning it (read each time it's needed).
//                Each entry is the site's own object: title, artist, alias, href, altHref, extraLinks, links,
//                playerArt, playerBackdrop, playerLinks, released, copyright, story, image, off. See SKILL.md.
//   idOf         (entry, prefix, title) => the id of the entry's element on the page. Default: entry.id, else
//                prefix + a slug of the title. prefix is 'works-' for albums, mixes and soundtracks, 'pl-' for playlists.
//   previews     the URL of previews.json (default 'data/previews.json'), or the object itself:
//                { albums: { <album id>: { tracks: [{ n, name, artist, preview, ms, id }], art, released, copyright } },
//                  songs: { <song id>: <preview url> } }
//   owner        the site owner's artist name: an entry whose alias includes it counts as theirs in More by.
//   global       the name of the object on window the player's functions hang on (default 'AptikPlayback'). The pop-out
//                window finds its opener's player there too.
//   musicKit     () => { developerToken, appName?, build? } for Sign in with Apple Music. Default: window.MUSICKIT_CONFIG.
//   appName      the app name MusicKit shows (default 'Aptik Music').
//   release      () => { item(id), html(entry, previews, { lines }) }: the site's release lines (date, songs and minutes,
//                the copyright line) for [data-rb] blocks and the pop-out. Without it the pop-out writes its own.
//   storagePrefix  for the localStorage keys and the pop-out window's name (default 'player-').
//   wordmark     text (or a function returning it) the desktop bar shows when idle.
//   entries      a selector for the part of the page that holds the album entries (.credit-entry) the pop-out's album
//                rows come from (default 'body').
//   linkTo       (id, kind) => the address of an entry on the site, for Share and the album rows (kind 'work' for an
//                album row). Default '#' + id.
//   popoutUrl    the page the expand arrows open in its own window (default './?popout'): the same page, marked with
//                html.is-popout before anything draws (see SKILL.md).
//   handoff      optional { label, subtitle, canSend(ctx), onSend(ctx) } adding a phone-handoff row to the ... menu
//                on phones and the desktop pop-out (also updatable at runtime via window[global].setHandoff(cfg)).
//   cueReturnMs  milliseconds paused before a card's closed-state media pill (.ap-media-pill) fades back in (default 15000).
//
// Markup it adds to the contract: a track list with data-whole holds whole songs hosted on the site (no "(preview)" after
// their titles, no Connect to Apple Music for them; the format under the scrubber is the list's data-quality, or none).
// aptik-lists.js sets it unless an album says its tracks are previews. Embedded player cards may also set data-share-work
// (canonical share and self-exclusion ID), data-track-cap (visible rows cap with overlay scroll thumb), .ap-card-shell
// (media pill, tucked drawer puller, muted [data-hover-preview="1"] video preview), and data-notes="off".
//
// The markup it reads and fills (track lists, entries, playlist cards, player cards), the CSS it needs (aptik-player.css),
// and the hooks for a site's own touch gestures are in SKILL.md. What each element does and why: DESIGN.md.
//
// What follows mount()'s set-up is the player as it runs on the working site it came from, moved here unchanged except
// for those options. Keep it that way: change the player here, in this one file, and every site that loads it changes.

(function (root) {
  function mount(opts) {
    opts = opts || {};
    // What the player needs from the page (see the header): every one has a default, so a page can pass only data.
    const NS = opts.global || 'AptikPlayback';
    const API = root[NS] = root[NS] || {};
    if (API._aptikMounted) return API; API._aptikMounted = true;   // once per page
    const SITE = () => { const d = (typeof opts.data === 'function' ? opts.data() : opts.data) || {};
      return { works: { discography: d.albums || [], scores: d.scores || [], djMixes: d.mixes || [], soundtracks: d.soundtracks || [] }, playlists: d.playlists || [] }; };
    const slug = t => String(t || 'entry').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    const ENTRY_ID = opts.idOf || ((item, prefix, title) => (item && (item.id || item.anchor)) || prefix + slug(title));
    const OWNER = opts.owner || '';
    const RB = () => (opts.release ? opts.release() : null);
    const MKC = () => (opts.musicKit ? opts.musicKit() : (root.MUSICKIT_CONFIG || null));
    const APP_NAME = opts.appName || 'Aptik Music';
    const PFX = opts.storagePrefix || 'player-';
    const WORDMARK = () => (typeof opts.wordmark === 'function' ? opts.wordmark() : (opts.wordmark || ''));
    const loadPreviews = () => (opts.previews && typeof opts.previews === 'object' ? Promise.resolve(opts.previews) : fetch(opts.previews || 'data/previews.json', { cache: 'no-cache' }).then(r => r.json()));
    const WORKS = opts.entries || 'body';
    const LINK = opts.linkTo || (id => '#' + (id || ''));
    const POPOUT = opts.popoutUrl || './?popout';
    const HOSTED = '.ce-previews[data-audio], .ce-previews[data-video], .ce-previews[data-whole]';   // songs and videos hosted on the site, played whole
    const CUE_RETURN_MS = Number.isFinite(opts.cueReturnMs) && opts.cueReturnMs >= 0 ? opts.cueReturnMs : 15000;
    const FINE_HOVER_MQ = matchMedia('(hover: hover) and (pointer: fine)');
    const REDUCED_MOTION_MQ = matchMedia('(prefers-reduced-motion: reduce)');
    let HANDOFF = opts.handoff || null;
    if (!API.amIcon) API.amIcon = AM_ICON;

      // The filled, rounded play and pause of the players (Apple Music's shapes, drawn here), on every row too.
      const D_PLAY = 'M7.2 4.7v14.6c0 1 1.1 1.6 1.9 1.1l11.4-7.3c.8-.5.8-1.7 0-2.2L9.1 3.6c-.8-.5-1.9.1-1.9 1.1z', D_PAUSE = '<rect x="5.6" y="4" width="4.6" height="16" rx="1.6"/><rect x="13.8" y="4" width="4.6" height="16" rx="1.6"/>';
      const PLAY = `<svg class="pl" viewBox="0 0 24 24" aria-hidden="true"><path d="${D_PLAY}"/></svg><svg class="pz" viewBox="0 0 24 24" aria-hidden="true">${D_PAUSE}</svg>`;
      const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
      const byId = id => (id ? document.getElementById(String(id)) : null);
      const inEntry = (el, id) => { const t = byId(id); return !!(el && t && t.contains(el)); };
      const firstTpIn = id => { const t = byId(id); return t ? t.querySelector('.ce-previews li .tp') : null; };
      const findAlbumOl = (album, only, scope) => [...(scope || document).querySelectorAll('.ce-previews[data-album]')].find(o => o.dataset.album === String(album) && (only ? !!o.dataset.only : !o.dataset.only)) || null;
      const safeAspect = v => { const m = String(v || '').trim().match(/^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?$/); if (!m) return '16 / 9'; const w = parseFloat(m[1]), h = m[2] ? parseFloat(m[2]) : null; if (!(w > 0 && isFinite(w)) || (h !== null && !(h > 0 && isFinite(h)))) return '16 / 9'; return h !== null ? `${w} / ${h}` : String(w); };
      const len = ms => { const n = Number(ms); if (!(n > 0 && isFinite(n))) return ''; const s = Math.round(n / 1000); return `<span class="tp-len">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span>`; };
      API.trackLen = len;
      const btn = (src, name) => `<button type="button" class="tp" data-src="${esc(src)}" aria-label="Play a preview of ${esc(name)}">${PLAY}</button>`;
      let P = null, previewsGen = 0, initRestored = false;
      let beforeReplaceOl = null, afterReplaceOl = null;
      // Playlist rows (li[data-song]): the button goes before the title.
      // Playlist rows: number, then the play button, then the title with the artist under it (both in one column).
      const addPlayButtons = (root, replace) => { if (!P) return; root.querySelectorAll('li[data-song]').forEach(li => {
        const existing = li.querySelector('.tp, .tp-gap');
        const src = P.songs && P.songs[li.dataset.song];
        if (existing && !replace) return;
        if (existing) {
          if (src && existing.classList.contains('tp')) { existing.dataset.src = src; return; }
          if (!src && existing.classList.contains('tp-gap')) return;
          existing.outerHTML = src ? btn(src, li.dataset.name || li.querySelector('.t').textContent) : '<span class="tp-gap"></span>';
          li.classList.add('has-tp');
          return;
        }
        const n = li.querySelector('.n'); if (!n) return;
        n.insertAdjacentHTML('afterend', src ? btn(src, li.dataset.name || li.querySelector('.t').textContent) : '<span class="tp-gap"></span>'); li.classList.add('has-tp'); }); };
      API.addPlayButtons = addPlayButtons;
      const populateEntries = (scope, opt) => {
        if (!P) return;
        const replace = !!(opt && opt.replace);
        const rootEl = scope || document;
        const pendingAfter = [];
        if (typeof RB === 'function' && RB()) {
          rootEl.querySelectorAll('[data-rb]').forEach(el => { const it = RB().item(el.dataset.rb); if (it) el.innerHTML = RB().html(it, P, { lines: !el.classList.contains('ce-release-col'), part: el.dataset.rbPart || '' }); });   /* the release blocks; the desktop right column has the links only, not the date lines */
        }
        // Albums: the same track list as the site's others, numbered, a play button on each.
        for (const ol of rootEl.querySelectorAll('.ce-previews[data-album]')) {
          if (!replace && ol.children.length) continue;
          const al = P.albums && P.albums[ol.dataset.album];
          const wasPopulated = ol.classList.contains('tp-list');
          const wasHidden = ol.hidden;
          const saved = replace && beforeReplaceOl ? beforeReplaceOl(ol) : null;
          if (!al || !al.tracks.length) {
            if (replace && wasPopulated) { ol.innerHTML = ''; pendingAfter.push([ol, saved]); }
            continue;
          }
          const tracks = ol.dataset.only ? al.tracks.filter(t => t.name === ol.dataset.only) : al.tracks;
          if (!tracks.length) {
            if (replace && wasPopulated) { ol.innerHTML = ''; pendingAfter.push([ol, saved]); }
            continue;
          }
          ol.classList.add('tp-list');
          ol.innerHTML = tracks.map((t, i) => {
            const nNum = !ol.dataset.only && Number.isInteger(Number(t.n)) && Number(t.n) > 0 ? Number(t.n) : (i + 1);
            return `<li${t.id ? ` data-id="${esc(t.id)}"` : ''}${t.art ? ` data-art="${esc(t.art)}"` : ''}><span class="n">${esc(String(nNum).padStart(2, '0'))}</span>${t.preview ? btn(t.preview, t.name) : '<span class="tp-gap"></span>'}<span class="tp-name">${esc(t.name)}${t.artist ? `<span class="tp-artist"> · ${esc(t.artist)}</span>` : ''}</span>${len(t.ms)}</li>`;
          }).join('');
          if (ol.dataset.collapsed) { const tl = ol.closest('.ce-tl'); const open = wasPopulated ? !wasHidden : !!ol.dataset.open; if (tl) tl.hidden = !open; ol.hidden = !open; } else ol.hidden = false;
          if (replace) pendingAfter.push([ol, saved]);
        }
        rootEl.querySelectorAll('.ce-previews[data-audio]').forEach(ol => {
          if (!replace && ol.children.length) return;
          const wasPopulated = ol.classList.contains('tp-list');
          const wasHidden = ol.hidden;
          if (replace && wasPopulated && ol.children.length === 1) {
            const curSrc = ol.querySelector('.tp')?.dataset.src || '';
            const curName = ol.querySelector('.tp-name')?.textContent || '';
            if (curSrc === (ol.dataset.audio || '') && curName === (ol.dataset.name || '')) return;
          }
          const saved = replace && beforeReplaceOl ? beforeReplaceOl(ol) : null;
          ol.classList.add('tp-list'); ol.innerHTML = `<li><span class="n">01</span>${btn(ol.dataset.audio, ol.dataset.name)}<span class="tp-name">${esc(ol.dataset.name)}</span></li>`; if (ol.dataset.collapsed) { const tl = ol.closest('.ce-tl'); const open = wasPopulated ? !wasHidden : !!ol.dataset.open; if (tl) tl.hidden = !open; ol.hidden = !open; } else ol.hidden = false;
          if (replace) pendingAfter.push([ol, saved]);
          if (/\.m3u8$/i.test(ol.dataset.audio)) fetch(ol.dataset.audio).then(r => r.text()).then(m => { const ms = [...m.matchAll(/#EXTINF:([\d.]+)/g)].reduce((a, x) => a + parseFloat(x[1]) * 1000, 0); if (ms && ol.querySelector('li') && !ol.querySelector('.tp-len')) ol.querySelector('li').insertAdjacentHTML('beforeend', len(ms)); }).catch(() => {});
        });   // a track hosted here (not on Apple Music)
        if (replace && afterReplaceOl) {
          for (const [ol, saved] of pendingAfter) afterReplaceOl(ol, saved);
          if (pendingAfter.length && API.refreshAbout) API.refreshAbout();
        }
        rootEl.querySelectorAll('.ce-previews[data-video]').forEach(ol => {
          if (!ol.children.length) { ol.classList.add('tp-list'); ol.innerHTML = `<li><span class="n">01</span>${btn(ol.dataset.video, ol.dataset.name)}<span class="tp-name">${esc(ol.dataset.name)}</span></li>`; }
          ol.hidden = true;
        });   // a video hosted here: row stays hidden so only the video plays
        rootEl.querySelectorAll('.pl-tracklist').forEach(r => addPlayButtons(r, replace));   // any tracklist already open
        rootEl.querySelectorAll('.ce-aptik[data-album]').forEach(a => { if (!(P.albums && P.albums[a.dataset.album] || {}).tracks?.length) a.hidden = true; });
        rootEl.querySelectorAll('.mix-card[data-album]').forEach(c => {
          const al = (P.albums && P.albums[c.dataset.album]) || {}; const n = (al.tracks || []).length; c.hidden = !n;
          const lb = c.querySelector('.hm-list');
          if (lb) {
            const wrap = c.nextElementSibling, hasExtra = !!(wrap && (wrap.querySelector('.ce-release-tl, .ce-release-tray, .ce-gallery-link, .ce-tl-links')));
            lb.hidden = !n || (n < 2 && !hasExtra);
            const open = wrap ? !wrap.hidden : lb.getAttribute('aria-expanded') === 'true';
            lb.setAttribute('aria-expanded', String(open));
            lb.setAttribute('aria-label', open ? 'Hide the tracks' : 'Show the tracks');
          }
          if (al.art) { const im = c.querySelector('img'); if (im && !im.src.endsWith(al.art)) im.src = al.art; }
        });   // Apple has no tracks for it: no Aptik Music
        if (API.addArtPlay) API.addArtPlay();   // the play button on covers, now Aptik Music's links are settled
        if (API.syncCards) API.syncCards(rootEl);
      };
      const initGen = ++previewsGen;
      loadPreviews().then(data => {
        if (initGen !== previewsGen) return;
        P = data; API.P = data;
        populateEntries(document, { replace: true });
        if (!initRestored) {
          initRestored = true;
          restoreNow();   // phones: the pill back as it was before the reload, paused
          if (POP) popoutOpen();   /* the pop-out window: its track, and the player open */
        }
      }).catch(() => {});
      // The pop-out (this page in its own window, index.html?popout, opened by the mini player's expand arrows) runs this
      // same player. Opened from the site, it borrows the site's audio element and its Apple Music player instead of making
      // its own, so there is only ever one sound, nothing starts again when it opens or hands back, and no browser asks for
      // a new tap to play. audio._owner is the window driving it; each window's listeners (onAudio, onMK) answer only
      // while it is theirs. Opened on its own (no site behind it), the pop-out has its own audio.
      const POP = document.documentElement.classList.contains('is-popout');
      const hostWin = () => { try { const o = window.opener; return POP && o && !o.closed && o[NS] && o[NS].player && o[NS].player.audio ? o : null; } catch (e) { return null; } };
      const host = hostWin();
      const audio = host ? host[NS].player.audio : new Audio(); if (!host) { audio.preload = 'none'; audio._owner = window; } let cur = null;
      const video = document.createElement('video'); video.className = 'ap-video'; video.preload = 'metadata'; video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('webkit-playsinline', ''); video.disableRemotePlayback = true;
      const isVideo = li => !!(li && li.closest && li.closest('.ce-previews[data-video]'));
      const curVideo = () => isVideo(cur);
      const activeMedia = () => curVideo() ? video : audio;
      const mine = () => audio._owner === window;
      const myListeners = [];   /* [target, type, wrapper, options], so the pop-out takes its own away when it closes */
      const onAudio = (type, fn, opt) => {
        const wa = function (e) { if (mine() && !curVideo()) return fn.call(this, e); };
        const wv = function (e) { if (mine() && curVideo()) return fn.call(this, e); };
        audio.addEventListener(type, wa, opt); video.addEventListener(type, wv, opt);
        myListeners.push([audio, type, wa, opt], [video, type, wv, opt]); };
      const onMK = (inst, type, fn) => { const w = e => { if (mine()) fn(e); }; inst.addEventListener(type, w); myListeners.push([inst, type, w]); };
      const dropListeners = () => { myListeners.splice(0).forEach(([t, type, w, opt]) => { try { t.removeEventListener(type, w, opt); } catch (e) {} }); if (audio._endStream && audio._endStreamOwner === window) { try { audio._endStream(); } catch (e) {} audio._endStream = null; audio._endStreamOwner = null; } };
      const attachVideo = ol => { if (!ol) return; const url = ol.dataset.video, aUrl = abs(url); video.poster = ol.dataset.poster || ''; video.volume = audio.volume;
        if (video._srcUrl !== aUrl) { video._srcUrl = aUrl; video.src = url; } };
      const moveEl = (el, hostEl) => { if (!hostEl || el.parentElement === hostEl) return;
        if (typeof hostEl.moveBefore === 'function') { try { hostEl.moveBefore(el, null); return; } catch (e) {} }
        const wasPlaying = !el.paused; hostEl.appendChild(el); if (wasPlaying && el.paused) el.play().catch(() => {}); };
      const openVideoDrawer = entry => { if (!entry) return; const wrap = entry.querySelector('.ce-video-drawer'); if (!wrap) return; wrap.hidden = false;
        const lb = entry.querySelector('.play-card .hm-list'); if (lb) { lb.setAttribute('aria-expanded', 'true'); lb.setAttribute('aria-label', 'Hide video'); }
        syncPullerFor(wrap); };
      const syncPullerFor = wrap => {
        if (!wrap) return;
        const shell = wrap.closest('.ap-card-shell');
        if (!shell) return;
        const hit = shell.querySelector('.ap-drawer-puller-hit');
        if (!hit) return;
        const open = !wrap.hidden;
        const vid = wrap.classList.contains('ce-video-drawer');
        hit.setAttribute('aria-expanded', String(open));
        hit.setAttribute('aria-label', vid ? (open ? 'Close video tray' : 'Open video tray') : (open ? 'Close tracklist tray' : 'Open tracklist tray'));
      };
      const syncPullers = scope => { (scope || document).querySelectorAll('.ap-card-shell .ce-tray-drawer, .ap-card-shell .ce-video-drawer, .ap-card-shell .ce-tl').forEach(syncPullerFor); };
      const bindTrackScrollThumb = ol => {
        if (!ol || ol.dataset.apScrollBound) return;
        ol.dataset.apScrollBound = '1';
        let hideTimer = 0;
        const paintThumb = show => {
          const tray = ol.closest('.ce-audio-tray') || ol.closest('.ce-tl');
          if (!tray) return;
          let thumb = tray.querySelector('.ap-scroll-thumb');
          if (!thumb) { thumb = document.createElement('span'); thumb.className = 'ap-scroll-thumb'; thumb.setAttribute('aria-hidden', 'true'); tray.appendChild(thumb); }
          const clientH = ol.clientHeight, scrollH = ol.scrollHeight;
          if (scrollH <= clientH + 1) { thumb.classList.remove('is-scrolling'); return; }
          const thumbH = Math.max(24, Math.round((clientH / scrollH) * clientH));
          const maxScroll = Math.max(1, scrollH - clientH);
          const thumbTop = ol.offsetTop + Math.round((ol.scrollTop / maxScroll) * (clientH - thumbH));
          thumb.style.height = thumbH + 'px';
          thumb.style.top = thumbTop + 'px';
          if (show) {
            thumb.classList.add('is-scrolling');
            if (hideTimer) clearTimeout(hideTimer);
            hideTimer = setTimeout(() => { hideTimer = 0; thumb.classList.remove('is-scrolling'); }, 700);
          }
        };
        ol.addEventListener('scroll', () => paintThumb(true), { passive: true });
      };
      const syncTrackCaps = scope => {
        (scope || document).querySelectorAll('.ce-tracks[data-track-cap], .ce-previews[data-track-cap]').forEach(ol => {
          const cap = parseInt(ol.dataset.trackCap, 10);
          const items = ol.children;
          if (!Number.isInteger(cap) || cap < 1 || items.length <= cap) {
            ol.classList.remove('ap-tracks-capped');
            ol.style.maxHeight = '';
            const thumb = (ol.closest('.ce-audio-tray') || ol.closest('.ce-tl'))?.querySelector('.ap-scroll-thumb');
            if (thumb) thumb.classList.remove('is-scrolling');
            return;
          }
          ol.classList.add('ap-tracks-capped');
          ol.style.setProperty('--ap-track-cap', String(cap));
          bindTrackScrollThumb(ol);
          if (ol.hidden || !ol.offsetParent) return;
          const exactH = Math.ceil(items[cap - 1].getBoundingClientRect().bottom - items[0].getBoundingClientRect().top);
          if (exactH > 0) ol.style.maxHeight = exactH + 'px';
        });
      };
      const cueState = new Map();
      const pruneCardState = () => {
        for (const [k, st] of cueState) {
          const el = byId(k);
          if (!el || !el.isConnected) {
            if (st.timer) clearTimeout(st.timer);
            cueState.delete(k);
          } else if (!st.hidden && !st.wasPlaying && !st.timer) {
            cueState.delete(k);
          }
        }
        for (const h of [...activeHoverHosts]) {
          const sh = h && h.closest && h.closest('.ap-card-shell');
          if (!h || !h.isConnected || !sh || sh.dataset.hoverPreview !== '1') stopHoverPreview(h);
        }
      };
      const syncCardCue = (btn, playing) => {
        const shell = btn && btn.closest('.ap-card-shell');
        if (!shell) return;
        const entry = btn.closest('.credit-entry[id]');
        const key = (entry && entry.id) || btn.dataset.playNow;
        if (!key) return;
        let st = cueState.get(key);
        if (!st) {
          if (!playing) { shell.classList.remove('is-cue-hidden'); return; }
          st = { timer: 0, hidden: false, wasPlaying: false };
          cueState.set(key, st);
        }
        if (playing) {
          if (st.timer) { clearTimeout(st.timer); st.timer = 0; }
          st.hidden = true;
          st.wasPlaying = true;
          shell.classList.add('is-cue-hidden');
        } else if (st.wasPlaying) {
          st.wasPlaying = false;
          if (st.timer) clearTimeout(st.timer);
          st.timer = setTimeout(() => {
            st.timer = 0;
            st.hidden = false;
            const liveShell = byId(key)?.querySelector('.ap-card-shell') || (shell.isConnected ? shell : null);
            if (liveShell && !liveShell.querySelector('.play-card.is-playing')) liveShell.classList.remove('is-cue-hidden');
            if (!liveShell || !liveShell.querySelector('.play-card.is-playing')) cueState.delete(key);
          }, CUE_RETURN_MS);
        } else {
          shell.classList.toggle('is-cue-hidden', !!st.hidden);
        }
      };
      const activeHoverHosts = new Set();
      let hoverGlobalBound = false;
      const hoverBlocked = () => {
        if (!FINE_HOVER_MQ.matches || REDUCED_MOTION_MQ.matches) return true;
        const de = document.documentElement;
        if (de.classList.contains('is-pic-open') || de.classList.contains('is-sheet-open')) return true;
        return !!(cur && !shownPaused());
      };
      const stopHoverPreview = host => {
        if (!host) return;
        host.dataset.apHoverActive = '';
        activeHoverHosts.delete(host);
        const vid = host.querySelector('video.ap-hover-video');
        if (!vid) return;
        vid.classList.remove('is-ready');
        try { vid.pause(); } catch (e) {}
      };
      const stopEntryHoverPreviews = entry => { if (entry) entry.querySelectorAll('.hm-art.is-wide, .ce-video-slot').forEach(stopHoverPreview); };
      const stopAllHoverPreviews = () => { [...activeHoverHosts].forEach(stopHoverPreview); };
      const startHoverPreview = host => {
        if (!host || hoverBlocked()) return;
        const shell = host.closest('.ap-card-shell');
        if (!shell || shell.dataset.hoverPreview !== '1') return;
        const entry = host.closest('.ap-video-entry');
        if (!entry) return;
        const cardBtn = entry.querySelector('.play-card[data-play-now]');
        if (cardBtn && cardBtn.classList.contains('is-playing')) return;
        if (host.classList.contains('ce-video-slot') && host.classList.contains('has-video')) return;
        const src = entry.querySelector('ol[data-video]')?.dataset.video;
        if (!src) return;
        let vid = host.querySelector('video.ap-hover-video');
        if (!vid) {
          vid = document.createElement('video');
          vid.className = 'ap-hover-video';
          vid.muted = true; vid.defaultMuted = true; vid.volume = 0; vid.loop = true; vid.playsInline = true; vid.preload = 'auto';
          vid.setAttribute('muted', ''); vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true');
          vid.src = src;
          const markReady = () => { if (host.dataset.apHoverActive === '1' && !hoverBlocked()) vid.classList.add('is-ready'); };
          vid.addEventListener('playing', markReady); vid.addEventListener('loadeddata', markReady);
          const before = host.classList.contains('ce-video-slot') ? host.querySelector('.ce-video-hit') : null;
          if (before) host.insertBefore(vid, before); else host.appendChild(vid);
        }
        vid.muted = true; vid.volume = 0; host.dataset.apHoverActive = '1'; activeHoverHosts.add(host);
        if (vid.readyState >= 2) vid.classList.add('is-ready');
        const pr = vid.play(); if (pr && typeof pr.catch === 'function') pr.catch(() => { if (host.dataset.apHoverActive === '1') vid.classList.remove('is-ready'); });
      };
      const bindHoverPreviews = scope => {
        (scope || document).querySelectorAll('.ap-card-shell[data-hover-preview="1"]').forEach(shell => {
          shell.querySelectorAll('.play-card.is-video-card .hm-art.is-wide, .ce-video-slot').forEach(host => {
            if (host.dataset.apHoverBound) return;
            host.dataset.apHoverBound = '1';
            host.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') startHoverPreview(host); });
            host.addEventListener('pointerleave', () => stopHoverPreview(host));
          });
        });
        if (!hoverGlobalBound) {
          hoverGlobalBound = true;
          document.addEventListener('visibilitychange', () => { if (document.hidden) stopAllHoverPreviews(); });
          window.addEventListener('hashchange', stopAllHoverPreviews);
          if (REDUCED_MOTION_MQ.addEventListener) REDUCED_MOTION_MQ.addEventListener('change', () => { if (REDUCED_MOTION_MQ.matches) stopAllHoverPreviews(); });
          if (FINE_HOVER_MQ.addEventListener) FINE_HOVER_MQ.addEventListener('change', () => { if (!FINE_HOVER_MQ.matches) stopAllHoverPreviews(); });
          new MutationObserver(() => { if (hoverBlocked()) stopAllHoverPreviews(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        }
      };
      window.addEventListener('resize', () => requestAnimationFrame(() => syncTrackCaps()));
      API.syncTrackCaps = syncTrackCaps;
      API.syncCards = scope => { pruneCardState(); syncTrackCaps(scope); syncPullers(scope); paintPlayNow(); bindHoverPreviews(scope); if (API.refreshAbout) API.refreshAbout(); };
      API.refresh = scope => populateEntries(scope || document, { replace: false });
      API.setPreviews = data => {
        previewsGen++;
        P = data; API.P = data;
        populateEntries(document, { replace: true });
        if (!initRestored) {
          initRestored = true;
          restoreNow();
          if (POP) popoutOpen();
        }
      };
      let sheetMovedAt = 0;
      video.addEventListener('click', e => { if (!curVideo() || Date.now() - sheetMovedAt < 350) return; e.preventDefault(); e.stopPropagation(); toggle(); });
      const AW = audio.ownerDocument.defaultView || window;   /* the window the audio element belongs to: its Media Source must come from there */
      // Tracks hosted on this site stream in 20-second chunks (an HLS playlist, .m3u8), so there's no single file to save
      // from a link. Safari and iPhone play the playlist natively; other browsers rebuild it as it plays (Media Source),
      // fetching about a minute ahead. Apple's previews are plain links and play as they are.
      audio.disableRemotePlayback = true;
      const nativeHLS = !!audio.canPlayType('application/vnd.apple.mpegurl');
      let chain = null;   // chain: pieces played back to back where the browser can't stream them (the stream's own stop is audio._endStream, kept on the element, so either window can end it)
      let eqSrc = null;   // the level bars (below): the same audio as pieces with their start times, for a silent copy to read
      let gen = 0;   // each attach() gets a number; a newer one wins, and an older one still loading stops where it is
      const attach = async url => {
        const my = ++gen; const stale = () => my !== gen;
        if (audio._endStream) { try { audio._endStream(); } catch (e) {} audio._endStream = null; audio._endStreamOwner = null; }
        chain = null; eqSrc = null; audio._srcUrl = abs(url); audio._eqSrc = null;
        if (!/\.m3u8$/.test(url)) { audio.src = url; eqSrc = audio._eqSrc = { pieces: [{ start: 0, d: Infinity, urls: [url] }] }; return; }
        const base = url.slice(0, url.lastIndexOf('/') + 1), text = await (await fetch(url)).text(), lines = text.split('\n'); if (stale()) return;
        const init = (text.match(/#EXT-X-MAP:URI="([^"]+)"/) || [])[1], segs = []; let total = 0;
        lines.forEach((l, i) => { const m = l.match(/^#EXTINF:([\d.]+)/); if (m) { segs.push({ start: total, d: +m[1], uri: (lines[i + 1] || '').trim() }); total += +m[1]; } });
        const mp3 = /\.mp3$/i.test((segs[0] || {}).uri || '');   // MP3 pieces (kept exactly as the original) or AAC chunks (fMP4)
        eqSrc = audio._eqSrc = { pieces: segs.map(sg => ({ start: sg.start, d: sg.d, urls: init ? [base + init, base + sg.uri] : [base + sg.uri] })) };
        const MS = AW.ManagedMediaSource || AW.MediaSource;
        const type = mp3 ? 'audio/mpeg' : 'audio/mp4; codecs="mp4a.40.2"';
        if (!MS || !MS.isTypeSupported(type)) {
          if (!mp3 && nativeHLS) { audio.src = url; return; }   // Safari: the AAC playlist natively
          chain = { segs, base, i: 0 }; audio.src = base + segs[0].uri; return;   // no streaming for this kind: play the pieces back to back
        }
        const ms = new MS();
        audio.src = AW.URL.createObjectURL(ms); await new Promise(r => ms.addEventListener('sourceopen', r, { once: true })); if (stale()) return;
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
        audio._endStream = () => { dead = true; audio.removeEventListener('timeupdate', pump); audio.removeEventListener('seeking', pump); audio.removeEventListener('waiting', pump); };
        audio._endStreamOwner = window;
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
          <span class="mp-mark mp-dk" aria-hidden="true">${WORDMARK()}</span></div>
        <button type="button" class="mp-btn mp-prev" aria-label="Previous track"><svg viewBox="0 0 24 24">${I_BACK}</svg></button>
        <button type="button" class="mp-btn mp-next" aria-label="Next track"><svg class="dk" viewBox="0 0 24 24">${I_FWD}</svg><svg class="ph" viewBox="0 0 24 24">${I_FWD}</svg></button>
        <button type="button" class="mp-btn mp-rep mp-dk" aria-label="Repeat: off"><svg viewBox="0 0 24 24">${I_REP}</svg></button>
        <button type="button" class="mp-btn mp-apple mp-line" aria-label="Connect to Apple Music"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg></button>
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
      const phoneMQ = matchMedia('(hover: none) and (pointer: coarse), (max-width: 833px)')   /* the phone player (pill and full-screen sheet) wherever the site shows the menu button: phones, tablets and narrow windows */;
      const phone = POP ? { matches: false, addEventListener() {} } : phoneMQ;   /* the pop-out is a desktop window at any width: mouse and keys, no swipes or pull to close */
      const VPLAY_HTML = `<span class="ap-vplay" aria-hidden="true"><svg class="i-play" viewBox="0 0 24 24"><path d="${D_PLAY}"/></svg><svg class="i-pause" viewBox="0 0 24 24">${D_PAUSE}</svg></span>`;
      const sheet = document.createElement('div'); sheet.className = 'p-sheet is-paused'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Now playing'); sheet.setAttribute('aria-hidden', 'true'); sheet.inert = true;
      sheet.innerHTML = `<div class="ps-bg"></div><div class="ps-shade"></div>
        <div class="ps-in">
          <span class="ps-grab" aria-hidden="true"></span>
          <div class="ps-top"><button type="button" class="ps-btn ps-down" aria-label="Small player"><svg viewBox="0 0 24 24"><path d="M5.5 9.5l6.5 5.5 6.5-5.5"/></svg></button><span class="ps-list"></span>
            <span class="ps-side"><button type="button" class="ps-btn ps-apple" aria-label="Connect to Apple Music"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg></button><button type="button" class="ps-btn ps-close" aria-label="Stop and close"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg></button></span></div>
          <div class="ps-art"><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" aria-hidden="true" hidden><svg class="ps-glyph" viewBox="0 0 24 24" aria-hidden="true">${I_NOTE}</svg><button type="button" class="ps-vopen" aria-label="View video full screen" title="Full screen" hidden><svg viewBox="0 0 24 24" aria-hidden="true">${I_EXPAND}</svg></button>${VPLAY_HTML}</div>
          <div class="ps-qhead"><div class="ps-qart"><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" aria-hidden="true" hidden><svg class="ps-glyph" viewBox="0 0 24 24" aria-hidden="true">${I_NOTE}</svg></div><div class="ps-qmeta"><div class="ps-qtitle"></div><div class="ps-qartist"></div></div></div>
          <div class="ps-queue" role="list" aria-label="Tracks"><div class="ps-qlist"></div><ol></ol></div>
          <span class="ps-gap"></span>
          <div class="ps-meta"><div class="ps-title"></div><div class="ps-artist"></div><button type="button" class="ps-more" aria-label="More" aria-haspopup="menu" aria-expanded="false" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></svg></button><div class="ps-menu" role="menu" aria-label="More"><div class="ps-mgal ps-mgroup"><button type="button" class="ps-mrow ps-mgallery" role="menuitem"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.6-4.6-9.4 8.6"/></svg><span class="ps-mname">Open Gallery</span></button></div><div class="ps-mout ps-mgroup"><div class="ps-mhead" aria-hidden="true">Available on</div><div class="ps-mlist" role="group" aria-label="Available on"></div></div><div class="ps-msign ps-mgroup" hidden><button type="button" class="ps-mrow ps-mlogout" role="menuitem"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><g class="i-out"><path d="M13.5 4.5h-6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h6"/><path d="M11 12h9.5M17 8.5l3.5 3.5-3.5 3.5"/></g><g class="i-in"><path d="M10.5 4.5h6a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-6"/><path d="M3.5 12H13M9.5 8.5 13 12l-3.5 3.5"/></g></svg><span class="ps-mname"><span class="ps-mlbl">Disconnect</span><small>Apple Music</small></span></button></div><div class="ps-mphone ps-mgroup" hidden><button type="button" class="ps-mrow ps-msend" role="menuitem"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg><span class="ps-mname"><span class="ps-msend-lbl">Send to Aptik Music</span><small class="ps-msend-sub">iPhone</small></span></button></div></div></div>
          <div class="ps-scrub" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><div class="ps-track"><b><i></i></b></div><div class="ps-times"><span class="ps-el">0:00</span><span class="ps-q" aria-label="Audio format"></span><span class="ps-rem">-:--</span></div></div>
          <div class="ps-ctl"><button type="button" class="ps-prev" aria-label="Previous track"><svg viewBox="0 0 24 24">${I_BACK}</svg></button><button type="button" class="ps-pp" aria-label="Play"><svg class="i-play" viewBox="0 0 24 24">${I_PLAY}</svg><svg class="i-pause" viewBox="0 0 24 24">${I_PAUSE}</svg></button><button type="button" class="ps-next" aria-label="Next track"><svg viewBox="0 0 24 24">${I_FWD}</svg></button></div>
          <button type="button" class="ps-connect" data-state="off"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg><span class="ps-cl">Connect Apple Music</span><span class="ps-cn"></span></button>
          <span class="ps-end"></span>
          <div class="ps-foot"><button type="button" class="ps-btn ps-qbtn" aria-label="Show the tracks" aria-pressed="false" hidden><svg viewBox="0 0 24 24"><path d="M4 6.5h16M4 12h16M4 17.5h16"/></svg></button></div>
        </div>`;
      document.body.appendChild(sheet);
      const paintPh = () => sheet.classList.toggle('is-ph', POP || phoneMQ.matches); paintPh(); phoneMQ.addEventListener('change', paintPh);   /* the phone's ⋯ menu styles: phones, narrow windows, and the pop-out at every width */
      const $s = q => sheet.querySelector(q);
      // The artwork for a row: a playlist's cover, else the Works entry's cover (the album's own entry if the row's has
      // none). Nothing found: the dark square with the music glyph.
      const allWorks = W => [...(W.discography || []), ...(W.scores || []), ...(W.djMixes || []), ...(W.soundtracks || [])];
      const placeVideo = () => {
        document.querySelectorAll('.ce-video-slot.has-video').forEach(s => s.classList.remove('has-video', 'is-vplaying'));
        const art = $s('.ps-art'), vOpen = $s('.ps-vopen');
        if (!curVideo()) { if (video.parentElement) video.remove(); sheet.classList.remove('is-video'); if (art) art.style.removeProperty('--va'); if (vOpen) vOpen.hidden = true; return; }
        const ol = cur.closest('ol'), entry = cur.closest('.credit-entry');
        sheet.classList.add('is-video');
        if (art) art.style.setProperty('--va', safeAspect(ol && ol.dataset.aspect));
        if (vOpen) vOpen.hidden = !(entry && entry.querySelector('.ce-video-open'));
        if (video.closest && video.closest('.pic-view')) return;
        if (POP || sheet.classList.contains('is-open')) moveEl(video, art);
        else { const slot = entry && entry.querySelector('.ce-video-slot'); if (slot) { slot.classList.add('has-video'); if (!slot.querySelector('.ap-vplay')) slot.insertAdjacentHTML('beforeend', VPLAY_HTML); slot.classList.toggle('is-vplaying', !shownPaused() && curVideo()); moveEl(video, slot); } }
      };
      $s('.ps-vopen').addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        const entry = cur && cur.closest('.credit-entry'), open = entry && entry.querySelector('.ce-video-open');
        if (open) open.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: e.detail || 1 }));
      });
      const artOf = (li, opt) => { if (!(opt && opt.album) && li && li.dataset && li.dataset.art) return li.dataset.art;
        const card = li.closest('.playlist-card');
        if (card) { const a = card.querySelector('.pl-thumb[href], .pl-thumb-wide[href]'); if (a) return a.getAttribute('href'); const im = card.querySelector('.pl-thumb img, .pl-thumb-wide img'); return im ? im.getAttribute('src') : null; }
        const own = li.closest('.credit-entry'), ol = li.closest('ol'), cov = el => { const im = el && el.querySelector('.ce-cover img'); return im ? im.getAttribute('src') : null; };
        if (ol && ol.dataset.poster) return ol.dataset.poster;
        // The real cover first: Apple's artwork for an album or mix (saved in images/covers), else the entry's own
        // cover photo (not the drawn version), else whatever cover the page shows.
        const W = SITE().works, item = own && allWorks(W).find(it => ENTRY_ID(it, 'works-', it.title) === own.id);
        if (item && item.playerArt) return item.playerArt;   /* artwork for the players only (a film's soundtrack cover), never shown on the page */
        const al = ol && ol.dataset.album && P && P.albums[ol.dataset.album]; if (al && al.art) return al.art;
        if (item && item.image && !/hedcut/.test(item.image)) return item.image;
        let src = cov(own);
        if (!src && ol && ol.dataset.album) for (const e of document.querySelectorAll('.credit-entry')) { const o = e.querySelector('.ce-previews[data-album]'); if (o && o.dataset.album === ol.dataset.album && (src = cov(e))) break; }
        return src; };
      const motionOf = li => { if (isVideo(li)) return null; const own = li && li.closest('.credit-entry'); if (!own) return null;
        const W = SITE().works, item = allWorks(W).find(it => ENTRY_ID(it, 'works-', it.title) === own.id);
        return (item && item.coverMotion) || null; };
      const abs = u => { try { return new URL(u, location.href).href; } catch (e) { return u; } };
      const setArt = (box, src, motionSrc) => { const im = box.querySelector('img'), mv = box.querySelector('video.art-motion'); box.classList.toggle('has-art', !!(src || motionSrc));
        if (!src) { if (im) { im.hidden = true; im.removeAttribute('src'); } }
        else { const img = im || box.appendChild(document.createElement('img')); img.alt = ''; img.hidden = false; img.onerror = () => { img.hidden = true; if (!motionSrc) box.classList.remove('has-art'); }; if (img.getAttribute('src') !== src) img.src = src; }
        if (!motionSrc) { if (mv) { try { mv.pause(); } catch (_) {} mv.hidden = true; mv.removeAttribute('src'); mv.load(); } return; }
        const vid = mv || box.appendChild(document.createElement('video')); vid.className = 'art-motion'; vid.muted = true; vid.loop = true; vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true'); vid.preload = 'metadata'; vid.hidden = false;
        if (vid.getAttribute('src') !== motionSrc) vid.src = motionSrc; };
      // Phones: the ⋯ beside the title and artist, as in Apple Music's Now Playing, opens a small dark card. On top, Open
      // Gallery when the track's entry has pictures (a playlist: its cover): the full player closes, the pill comes back,
      // and the photo viewer opens at the first picture. Under a hairline, Open in, a hairline, then the services the
      // entry (or playlist) links to, Apple Music, Spotify and Bandcamp, only the ones it has, each in a new tab. Simple
      // lists, so more can join later. Nothing to show: no ⋯. A tap outside it or on the ⋯ again closes it. Desktop's
      // sheet doesn't show it yet.
      const moreBtn = $s('.ps-more'), moreMenu = $s('.ps-menu'); moreMenu.inert = true;
      const GLOBE = '<svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z"/></svg>';   // a service with no mark of its own
      const OUTS = [['Apple Music', /\/\/music\.apple\.com\//], ['Spotify', /\/\/open\.spotify\.com\//], ['Bandcamp', /bandcamp\.com\//], ['[untitled]', /\/\/untitled\.stream\//]];
      const entryOf = li => { const card = li.closest('.playlist-card'), S = SITE();
        if (card) return (S.playlists || []).find(p => ENTRY_ID(p, 'pl-', p.title) === card.id);
        const own = li.closest('.credit-entry'), W = S.works;
        const wid = own && ((own.dataset && own.dataset.shareWork) || own.id);
        return own && allWorks(W).find(it => ENTRY_ID(it, 'works-', it.title) === wid); };
      const handoffCtx = li => {
        if (!li) return null;
        const ent = li.closest('.credit-entry, .playlist-card');
        const ol = li.closest('ol');
        const inf = rowInfo(li);
        const entryId = (ent && ent.id) || '';
        const shareWorkId = (ent && ent.dataset && ent.dataset.shareWork) || '';
        const trackId = (li.dataset && (li.dataset.song || li.dataset.id)) || '';
        const trackIndex = ol ? [...ol.children].indexOf(li) : 0;
        return {
          li, entryId, shareWorkId, workId: shareWorkId || entryId,
          trackId, trackIndex,
          title: inf.track || inf.list || '', artist: inf.artist || '', list: inf.list || '',
          hosted: !!li.closest(HOSTED), video: isVideo(li),
        };
      };
      const outLinks = li => { const it = li && entryOf(li); if (!it) return [];
        const urls = [it.href, it.altHref, ...(it.extraLinks || []).map(x => x && x.href), ...(it.links || []).map(x => typeof x === 'string' ? x : x && x.href)].filter(u => typeof u === 'string');
        return OUTS.map(([name, re]) => [name, urls.find(u => re.test(u))]).filter(x => x[1]); };
      /* A menu grows out of the button that opened it: its transform origin is set at that button's centre (outside the card). */
      const growFrom = (menu, btn) => { if (!btn) return; const was = menu.style.transform; menu.style.transition = 'none'; menu.style.transform = 'none';
        const m = menu.getBoundingClientRect(), b = btn.getBoundingClientRect(); menu.style.transform = was; void menu.offsetWidth; menu.style.transition = '';
        menu.style.transformOrigin = `${Math.round(b.left + b.width / 2 - m.left)}px ${Math.round(b.top + b.height / 2 - m.top)}px`; };
      API.growFrom = growFrom;
      const setMore = on => { if (on) growFrom(moreMenu, moreMenu.closest('.ps-pill') ? document.querySelector('.p-sheet .ps-pmore') : moreBtn);
        moreMenu.classList.toggle('is-open', on); moreBtn.setAttribute('aria-expanded', String(on)); { const pm = sheet.querySelector('.ps-pmore'); if (pm) pm.setAttribute('aria-expanded', String(on)); } moreMenu.inert = !on; };
      // The picture that opens the entry's gallery: its gallery link, its cover, its first picture; a playlist's cover.
      const galleryOf = li => { const card = li && li.closest('.playlist-card'); if (card) return card.querySelector('a.pl-thumb-wide.pic-link, a.pl-thumb.pic-link');
        const own = li && li.closest('.credit-entry'); return own && own.querySelector('.ce-gallery-link a.pic-link, a.pic-link[data-gallery-start], .ce-gallery a.pic-link'); };
      let moreLi = null;
      const paintMore = li => { setMore(false); moreLi = li; const L = outLinks(li), g = galleryOf(li); moreBtn.hidden = !L.length && !g;
        $s('.ps-mgal').hidden = !g; $s('.ps-mout').hidden = !L.length;
        $s('.ps-mlist').innerHTML = L.map(([name, url]) => `<a class="ps-mrow" role="menuitem" href="${esc(url)}" target="_blank" rel="noopener">${name === 'Apple Music' ? API.amIcon : GLOBE}<span class="ps-mname">${name}</span><svg class="ps-marr" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v10M7 17 17 7"/></svg></a>`).join('');
        paintSignRow(); };
      // Connected to Apple Music: Disconnect sits at the foot of the ⋯ menu (the ⋯ shows for it even with nothing else in it).
      // The foot of the menu is one or the other: Connect (Apple Music) when not connected, Disconnect when connected. A song
      // hosted on the site needs neither.
      const paintSignRow = () => { const on = typeof API.signedIn === 'function' && API.signedIn(), ready = !!(MKC() && MKC().developerToken);
        const show = (on || ready) && !(moreLi && moreLi.closest(HOSTED));
        const hCtx = handoffCtx(moreLi);
        const canHandoff = !!(HANDOFF && hCtx && !hCtx.video && (typeof HANDOFF.canSend === 'function' ? HANDOFF.canSend(hCtx) : true));
        $s('.ps-msign').hidden = !show; $s('.ps-mlogout').dataset.on = on ? '1' : ''; $s('.ps-mlogout .ps-mlbl').textContent = on ? 'Disconnect' : 'Connect';
        $s('.ps-mphone').hidden = !canHandoff;
        if (HANDOFF) {
          $s('.ps-msend-lbl').textContent = HANDOFF.label || 'Send to Aptik Music';
          const subText = HANDOFF.subtitle === undefined ? 'iPhone' : String(HANDOFF.subtitle || '');
          const subEl = $s('.ps-msend-sub');
          subEl.textContent = subText;
          subEl.hidden = !subText;
        }
        sheet.classList.toggle('is-signed', !!on);   /* the pop-out: connected, its top right Connect steps aside (Disconnect is here, in the menu) */
        moreBtn.hidden = !outLinks(moreLi).length && !galleryOf(moreLi) && !show && !canHandoff; };
      API.paintSignRow = paintSignRow;
      API.setHandoff = cfg => { HANDOFF = cfg || null; if (moreLi) paintSignRow(); };
      $s('.ps-msend').addEventListener('click', () => {
        const ctx = handoffCtx(moreLi || cur);
        const trigger = moreMenu.closest('.ps-pill') ? sheet.querySelector('.ps-pmore') : moreBtn;
        setMore(false);
        if (trigger && !trigger.hidden && trigger.focus) trigger.focus({ preventScroll: true });
        if (!ctx || !HANDOFF || typeof HANDOFF.onSend !== 'function') return;
        HANDOFF.onSend({ ...ctx, capture: () => API.player.captureAndPause(ctx.entryId || ctx.workId) });
      });
      $s('.ps-mlogout').addEventListener('click', () => { const on = $s('.ps-mlogout').dataset.on === '1'; setMore(false);
        if (on) { API.signOut && API.signOut(); } else if (API.signInNow) API.signInNow(); });   // Connect: straight to Apple's window, inside the tap
      let backToSheet = false;   // set when the ⋯ menu opened a gallery: the photo viewer's close brings the pop-out player back
      new MutationObserver(() => { const open = document.documentElement.classList.contains('is-pic-open'); if (open) backToSheet = backToSheet === 'pending' ? 'open' : backToSheet; else if (backToSheet === 'open') { backToSheet = false; setTimeout(openSheet, 60); } })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      $s('.ps-mgallery').addEventListener('click', () => { const g = galleryOf(moreLi); setMore(false); closeSheet(); if (!g) return; backToSheet = 'pending';
        setTimeout(() => g.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })), 340); });   // once the sheet is down: the photo viewer
      moreBtn.addEventListener('click', () => setMore(!moreMenu.classList.contains('is-open')));
      moreMenu.addEventListener('click', e => { if (e.target.closest('a')) setTimeout(() => setMore(false), 0); });
      document.addEventListener('pointerdown', e => { if (moreMenu.classList.contains('is-open') && !moreMenu.contains(e.target) && !moreBtn.contains(e.target) && !(e.target.closest && e.target.closest('.ps-pmore'))) setMore(false); }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && moreMenu.classList.contains('is-open')) { e.stopPropagation(); const by = moreMenu.closest('.ps-pill') ? sheet.querySelector('.ps-pmore') : moreBtn; setMore(false); if (by) by.focus(); } }, true);
      const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      // Apple plays a track only when signed in and the track is on Apple Music; a song hosted on this site always plays here.
      const onApple = li => !!li && !li.closest(HOSTED) && !!(li.dataset.song || li.dataset.id);
      const am = () => !!mk && onApple(cur);
      const pos = () => { if (am()) return { t: mk.currentPlaybackTime || 0, d: mk.currentPlaybackDuration || 0 }; const m = activeMedia(); return { t: m.currentTime || 0, d: isFinite(m.duration) ? m.duration : 0 }; };
      const seek = t => { if (am()) mk.seekToTime(t); else { try { activeMedia().currentTime = t; } catch (e) {} } };
      // Lock screen and Control Center (every platform): the track, artist, list and cover, the controls and the position.
      const MSW = host || window, MS = 'mediaSession' in MSW.navigator ? MSW.navigator.mediaSession : null;   /* the pop-out sets the site window's media session: that window's audio is the one playing */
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
      const shownTitle = (li, t) => t + (!mk && li && !li.closest(HOSTED) ? ' (preview)' : '');
      // What's really playing, under the scrubber as in Apple Music: Apple's previews are AAC 256; full tracks after sign-in
      // AAC at Apple's chosen rate (256, or 64 on a slow line); a song hosted here, its measured format. Never Lossless.
      const Q_GLYPH = '<svg viewBox="0 0 16 10" aria-hidden="true"><path d="M1 5c1.2-3.6 2.4-3.6 3.5 0s2.3 3.6 3.5 0 2.3-3.6 3.5 0 2.3 3.6 3.5 0"/></svg>';
      const qualityOf = li => { if (!li) return ''; const ol = li.closest('ol'); if (ol && (ol.dataset.audio || ol.dataset.video || ol.hasAttribute('data-whole'))) return ol.dataset.quality || '';
        if (typeof mk !== 'undefined' && mk && onApple(li)) { const b = +mk.bitrate || 256; return 'AAC ' + (b >= 200 ? 256 : 64); } return 'AAC 256'; };
      const paintQ = li => { const el = $s('.ps-q'); if (!el) return; const q = qualityOf(li || cur); el.innerHTML = q ? Q_GLYPH + '<span></span>' : ''; if (q) el.querySelector('span').textContent = q;
        const sw = !!(q && typeof mk !== 'undefined' && mk && onApple(li || cur)); el.classList.toggle('is-switch', sw); el.setAttribute('role', 'button'); el.tabIndex = 0;
        el.setAttribute('aria-label', sw ? `Audio quality ${q}: tap to switch` : `Audio quality ${q}`); };
      /* A tap on the format: with Apple Music connected and a full track playing, it switches between Apple's two
         qualities (AAC 256 and AAC 64), remembered on this device; a preview or a song hosted here has only one, so it
         says so. Apple's web player has no Lossless. */
      { const qEl = () => $s('.ps-q'); const qTap = e => { const el = qEl(); if (!el || !el.contains(e.target)) return; e.stopPropagation();
          const q = qualityOf(cur); if (!q) return;
          if (typeof mk !== 'undefined' && mk && onApple(cur)) {
            const now = +mk.bitrate || 256, to = now >= 200 ? 64 : 256, B = window.MusicKit && MusicKit.PlaybackBitrate;
            try { mk.bitrate = to === 64 ? ((B && B.STANDARD) || 64) : ((B && B.HIGH) || 256); localStorage.setItem(PFX + 'quality', String(to)); } catch (err) {}
            paintQ(cur); if (API.amNote) API.amNote(to === 64 ? 'AAC 64: Apple’s standard quality, less data' : 'AAC 256: Apple’s high quality', 1800);
          } else if (API.amNote) API.amNote(/preview/i.test($s('.ps-title').textContent) ? 'Previews come in AAC 256 only' : `This song comes in ${q} only`, 1800); };
        document.addEventListener('click', qTap, true);
        /* the format sits inside the scrubber's area: a press on it never seeks */
        ['pointerdown', 'mousedown', 'touchstart'].forEach(t => document.addEventListener(t, e => { const el = qEl(); if (el && e.target.closest && el.contains(e.target)) e.stopPropagation(); }, { capture: true, passive: true }));
        document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && qEl() && qEl() === document.activeElement) { e.preventDefault(); qTap({ target: qEl(), stopPropagation() {} }); } }); }
      API.paintQ = paintQ;
      const nowShow = (li, i, keepTime) => { paintMore(li); artNow = artOf(li); const motNow = motionOf(li); setArt(mini.querySelector('.mp-art'), artNow, motNow); setArt($s('.ps-art'), artNow, motNow); setArt($s('.ps-qart'), artNow);
        $s('.ps-qtitle').textContent = i.track; $s('.ps-qartist').textContent = i.artist; paintQueue(li, i);
        $s('.ps-bg').style.backgroundImage = artNow ? `url("${abs(artNow).replace(/"/g, '%22')}")` : '';
        paintQ(li); { const d = API.slideDir || 0; API.slideDir = 0; slideMq($s('.ps-title'), shownTitle(li, i.track), d); slideMq($s('.ps-artist'), i.artist || '', d); }   /* each scrolls on its own, only when it doesn't fit */ $s('.ps-list').textContent = i.list; if (keepTime) tick(); else paintTime(0, 0);
        setMeta(i); };
      // Lock screen and Dynamic Island: the cover at a size iPhone accepts (a 512px copy of Apple's artwork, made with sips
      // into images/covers/512), with its size and type stated, and set again once playback starts (Safari can drop
      // metadata set before the audio is playing).
      let metaNow = null;
      const artSet = u => { if (!u) return []; const a = abs(u), type = /\.png$/i.test(a) ? 'image/png' : 'image/jpeg';
        return /\/covers\/\d+\.jpg$/.test(a) ? [{ src: a.replace(/\/covers\/(\d+)\.jpg$/, '/covers/512/$1.jpg'), sizes: '512x512', type }, { src: a, sizes: '1400x1400', type }] : [{ src: a, sizes: '512x512', type }]; };
      const setMeta = i => { if (i) metaNow = i; if (!MS || !MSW.MediaMetadata || !metaNow) return;
        try { MS.metadata = new MSW.MediaMetadata({ title: metaNow.track, artist: metaNow.artist, album: metaNow.list, artwork: artSet(artNow) }); } catch (e) {} };
      onAudio('playing', () => setMeta());
      let scrubbing = null;
      const paintTime = (t, d) => { $s('.ps-track i').style.width = (d > 0 ? Math.min(100, 100 * t / d) : 0) + '%';
        $s('.ps-el').textContent = fmt(t); $s('.ps-rem').textContent = d > 0 ? '-' + fmt(d - Math.floor(t)) : '-:--';
        const sc = $s('.ps-scrub'); sc.setAttribute('aria-valuemax', String(Math.round(d))); sc.setAttribute('aria-valuenow', String(Math.round(t))); };
      let dseek = null;   // the desktop bar's seek, while pressed
      const paintBar = (t, d) => { mini.querySelector('.mp-seek i').style.width = (d > 0 ? Math.min(100, 100 * t / d) : 0) + '%';
        mini.querySelector('.mp-el').textContent = fmt(t); mini.querySelector('.mp-rem').textContent = d > 0 ? '-' + fmt(d - Math.floor(t)) : '-:--';
        const sk = mini.querySelector('.mp-seek'); sk.setAttribute('aria-valuemax', String(Math.round(d))); sk.setAttribute('aria-valuenow', String(Math.round(t))); };
      const tick = () => { const { t, d } = pos(); if (!dseek) paintBar(t, d); if (scrubbing) return; paintTime(t, d); };
      const nowPaint = () => { const paused = !cur || (API.shownPaused ? API.shownPaused() : isPaused()), buf = !!(API.isBuffering && API.isBuffering()); sheet.classList.toggle('is-paused', paused); sheet.classList.toggle('is-buffering', buf); $s('.ps-pp').setAttribute('aria-label', paused ? 'Play' : 'Pause');
        document.querySelectorAll('.ce-video-slot.has-video').forEach(s => s.classList.toggle('is-vplaying', !paused && curVideo()));
        const reduceMot = matchMedia('(prefers-reduced-motion: reduce)').matches;
        [mini.querySelector('.mp-art video.art-motion'), $s('.ps-art video.art-motion')].forEach(v => { if (!v || v.hidden) return; if (!paused && !reduceMot) v.play().catch(() => {}); else v.pause(); });
        document.querySelectorAll('.play-card video.art-motion, .ce-cover video.art-motion').forEach(v => { const host = v.closest('.play-card, .ce-cover'), ent = v.closest('.credit-entry'); const on = !reduceMot && !paused && ((host && host.classList.contains('is-playing')) || (!!cur && !!ent && cur.closest('.credit-entry') === ent)); if (on) v.play().catch(() => {}); else v.pause(); });
        if (MS) { try { MS.playbackState = !cur ? 'none' : paused ? 'paused' : 'playing'; } catch (e) {} msPos(true); }
        if (!cur) setTimeout(() => { if (!cur && sheet.classList.contains('is-open')) closeSheet(); }, 0); tick(); };   // stopped for good (not just between two tracks): the sheet goes too
      let loop = 0; const run = () => { tick(); loop = sheet.classList.contains('is-open') ? requestAnimationFrame(run) : 0; };
      onAudio('timeupdate', () => { msPos(false); if (!loop) tick(); });
      onAudio('loadedmetadata', () => { tick(); msPos(true); }); onAudio('durationchange', tick);
      let sheetFrom = null;   // desktop: where the focus was, to put it back on close
      // Phones: Safari colours its status bar and toolbar from the page; while the pop-out player is up they go dark with it,
      // every time: the theme colour, and the page's own background (what Safari samples), both dark until it closes.
      // Only while it's up: without a theme colour Safari carries the page itself into its bars (a white one painted a band under the mini player).
      let tintTimer = 0;
      const setPullTint = p => { const r = Math.round(28 + (255 - 28) * p), g = Math.round(28 + (255 - 28) * p), b = Math.round(30 + (255 - 30) * p);
        const hex = '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
        document.documentElement.classList.add('is-sheet-pulling');
        document.documentElement.style.setProperty('--sheet-pull', p.toFixed(3));
        document.documentElement.style.backgroundColor = document.body.style.backgroundColor = hex;
        const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', hex); };
      const clearPullTint = () => { document.documentElement.classList.remove('is-sheet-pulling'); document.documentElement.style.removeProperty('--sheet-pull');
        if (document.documentElement.classList.contains('is-sheet-open')) document.documentElement.style.backgroundColor = document.body.style.backgroundColor = '#1c1c1e'; };
      const browserTint = dark => { if (POP) return; clearTimeout(tintTimer);
        let m = document.querySelector('meta[name="theme-color"]');
        let cs = document.querySelector('meta[name="color-scheme"]');
        if (dark) {
          document.documentElement.style.backgroundColor = document.body.style.backgroundColor = '#1c1c1e';
          if (m) m.remove();   /* let viewport-fit=cover + #1c1c1e html/body carry seamlessly into Safari's bars without a top hairline */
          if (!cs) { cs = document.createElement('meta'); cs.name = 'color-scheme'; document.head.appendChild(cs); }
          cs.setAttribute('content', 'dark');
        } else {
          document.documentElement.style.removeProperty('background-color'); document.body.style.removeProperty('background-color');
          if (m) m.remove();
          if (cs) cs.remove();
        } };
      const openSheet = () => { if (!cur) return; if (sheet.classList.contains('is-open')) return;   /* open already: stay where it is */ { const sc = $s('.ps-in'); if (sc && !sheet.classList.contains('is-open')) { sc.scrollTop = 0; sheet.classList.remove('is-scrolled', 'is-more-up'); moreBtn.style.opacity = ''; if (API.restPill) API.restPill(); mini.style.removeProperty('--over'); } } if (!phone.matches && !sheet.classList.contains('is-open')) sheetFrom = document.activeElement; tick(); sheet.inert = false; sheet.removeAttribute('aria-hidden'); sheet.style.transform = ''; sheet.classList.remove('is-dragging');
        sheet._openedAt = Date.now(); sheet.classList.add('is-open'); document.documentElement.classList.add('is-sheet-open'); mini.classList.add('is-sheet'); browserTint(true); placeVideo();
        if (!loop) loop = requestAnimationFrame(run); $s('.ps-down').focus({ preventScroll: true }); requestAnimationFrame(phMarquee); };
      // The tap that opened the pop-out player (on the mini player) mustn't also land on what's now under the finger, such as a track in the list.
      sheet.addEventListener('click', e => { if (Date.now() - (sheet._openedAt || 0) < 450) { e.preventDefault(); e.stopPropagation(); } }, true);
      const closeSheet = () => { setMore(false); sheet.style.transform = ''; sheet.classList.remove('is-open', 'is-dragging', 'is-queue'); qBtn.setAttribute('aria-pressed', 'false'); qBtn.setAttribute('aria-label', 'Show the tracks'); sheet.inert = true; sheet.setAttribute('aria-hidden', 'true');
        clearPullTint(); document.documentElement.classList.remove('is-sheet-open'); mini.classList.remove('is-sheet', 'is-over'); browserTint(false); placeVideo();
        const f = sheetFrom; sheetFrom = null; if (f && f !== document.body && f.isConnected && !phone.matches && !mini.contains(f)) { try { f.focus({ preventScroll: true }); } catch (e) {} } };
      API.openPlayer = openSheet;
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
      API.nearPlayer = (x, y) => { if (!phone.matches || !mini.classList.contains('is-on') || mini.classList.contains('is-sheet')) return false;
        return [mini, mx].some(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (el === mini || pOpen) && x >= r.left - 16 && x <= r.right + 16 && y >= r.top - 16 && y <= r.bottom + 16; }); };
      API.playerBusy = () => !!(pw && pw.axis) || pOpen || pClosing || document.documentElement.classList.contains('is-sheet-open');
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
      sheet.addEventListener('pointerdown', e => { if (POP || e.target.closest('button, .ps-scrub, .ps-menu, .ps-float, .ps-albums') || (e.pointerType === 'mouse' && !phone.matches) || (e.pointerType === 'mouse' && e.button !== 0)) return;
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
        if (sd.axis === 'r') { sd.dx = Math.max(0, rx); sheet.style.transform = `translate3d(${sd.dx}px, 0, 0)`; setPullTint(Math.min(1, sd.dx / 140)); return; }
        const dy = Math.max(0, ry); sd.dy = dy; sheet.style.transform = `translate3d(0, ${dy}px, 0)`; setPullTint(Math.min(1, dy / 140)); });
      const endDrag = e => { if (!sd || e.pointerId !== sd.id) return; const s = sd; sd = null;
        if (s.axis === 'x') { sheet.classList.remove('is-hswipe'); const dir = s.dx < 0 ? 1 : -1, a = Math.abs(s.dx);
          if (e.type === 'pointerup' && s.can[dir] && (a > 70 || (a > 30 && Math.abs(s.vx) > .45 && Math.sign(s.vx) === Math.sign(s.dx)))) slideStep(s.art, dir); else s.art.style.translate = ''; return; }
        if (!s.moved) return;
        sheetMovedAt = Date.now();
        clearPullTint();
        if (s.axis === 'r') { sheet.classList.remove('is-dragging');
          if (e.type === 'pointerup' && (s.dx > innerWidth / 3 || (s.vx > 0.5 && s.dx > 40))) { sheet.style.transform = 'translate3d(100%, 0, 0)'; setTimeout(() => { sheet.style.transition = 'none'; closeSheet(); requestAnimationFrame(() => { sheet.style.transition = ''; }); }, 260); }
          else { sheet.style.transform = ''; browserTint(true); } return; }
        sheet.classList.remove('is-dragging'); if (e.type === 'pointerup' && (s.dy > innerHeight / 3 || (s.v > 0.5 && s.dy > 40))) closeSheet(); else { sheet.style.transform = ''; browserTint(true); } };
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
      const paintQueue = li => { const ol = li.closest('ol'); qBtn.hidden = isVideo(li) || rowsOf(li).length < 1;   /* a single shows its one-row list too, as Apple Music does; videos skip the track row */ if (qBtn.hidden) setQueue(false); sheet.classList.toggle('has-q', !qBtn.hidden); if (API.paintAbout) API.paintAbout(li); if (qBtn.hidden) { try { psIn.scrollTop = 0; sheet.classList.remove('is-scrolled'); mini.classList.remove('is-over'); } catch (e) {} }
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
        let eqIdx = null, eqIdxLoading = false, amRaw = -1, amT = 0, amAt = 0; const eqMap = new Map();
        const loadEqIdx = () => { if (eqIdx || eqIdxLoading) return; eqIdxLoading = true;
          fetch('data/eq/index.json').then(r => r.ok ? r.json() : []).then(list => { eqIdx = new Set(Array.isArray(list) ? list.map(String) : []); wake(); }).catch(() => { eqIdx = new Set(); }); };
        const loadEq = id => { if (!id || eqMap.has(id)) return; eqMap.set(id, { busy: true });
          while (eqMap.size > 6) eqMap.delete(eqMap.keys().next().value);
          fetch(`data/eq/${id}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then(d => { const bin = atob(d.b || ''), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); eqMap.set(id, { fps: d.fps || 20, bytes }); wake(); })
            .catch(() => eqMap.set(id, { fail: true })); };
        const amEqId = () => (am() && cur ? String(idOf(cur) || '') : '');
        const tNow = () => chain ? chain.segs[chain.i].start + (audio.currentTime || 0) : (audio.currentTime || 0);
        const setLive = on => { if (on === liveOn || !bars) return; liveOn = on; bars.classList.toggle('is-live', on); if (!on) bars.querySelectorAll('i').forEach(i => { i.style.transform = ''; }); };
        const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { seen = es.some(e => e.isIntersecting); wake(); }) : null;
        const want = () => !!cur && !!eqSrc && !am() && !document.hidden && !still.matches && sheet.classList.contains('is-open') && !!bars && seen;
        const wantAm = () => !!amEqId() && !document.hidden && !still.matches && sheet.classList.contains('is-open') && !!bars && seen;
        const frame = now => { raf = 0;
          const isAm = am();
          if (isAm ? (!wantAm() || !mk || !mk.isPlaying) : (!want() || audio.paused)) { if (isAm) amRaw = -1; return; }   // paused: the bars stay where they are
          raf = requestAnimationFrame(frame); if (now - last < 15) return; const dt = Math.min(0.1, (now - last) / 1000); last = now;
          if (isAm) {
            const id = amEqId();
            if (!eqIdx) { loadEqIdx(); setLive(false); return; }
            if (!eqIdx.has(id)) { setLive(false); return; }
            loadEq(id); const e = eqMap.get(id); if (!e || !e.bytes) { setLive(false); return; }
            if (src !== id) { src = id; lvl.fill(0); amRaw = -1; }
            const maxF = Math.floor(e.bytes.length / 5) - 1;
            if (maxF < 0) { setLive(false); return; }
            const raw = mk.currentPlaybackTime || 0;
            if (raw !== amRaw) { amRaw = raw; amT = raw; amAt = now; }
            const t = amT + Math.min(1.2, Math.max(0, (now - amAt) / 1000));
            const fpos = Math.max(0, t * e.fps), f0 = Math.min(Math.floor(fpos), maxF), f1 = Math.min(f0 + 1, maxF), frac = fpos - f0;
            bars.querySelectorAll('i').forEach((el, b) => {
              const v = (e.bytes[f0 * 5 + b] * (1 - frac) + e.bytes[f1 * 5 + b] * frac) / 255, tau = v > lvl[b] ? 0.035 : 0.14;
              lvl[b] += (v - lvl[b]) * (1 - Math.exp(-dt / tau));
              el.style.transform = `scaleY(${(0.18 + 0.82 * lvl[b]).toFixed(3)})`;
            });
            setLive(true); return;
          }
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
          if (wantAm() && !eqIdx) loadEqIdx();
          if (still.matches || (!am() && !eqSrc) || (am() && eqIdx && !eqIdx.has(amEqId()))) setLive(false);   // less motion or no EQ data: the drawn bars
          if (((want() && !audio.paused) || (wantAm() && mk && mk.isPlaying)) && !raf) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } };
        new MutationObserver(ms => { if (ms.some(m => !m.target.classList.contains('ps-eq'))) wake(); }).observe(sheet, { attributes: true, attributeFilter: ['class'], subtree: true });
        ['play', 'playing', 'pause', 'loadstart'].forEach(ev => onAudio(ev, wake));
        if (still.addEventListener) still.addEventListener('change', wake);
        document.addEventListener('visibilitychange', () => { if (document.hidden) { if (ctl) ctl.abort(); ctl = null; cache.clear(); } wake(); });   // away (the lock screen too): drop the copy
        API.levelBars = { cache, bandsAt, wake, live: () => liveOn, bars: () => bars };   // for testing in the console
      })();
      // One page: the player, then its tracks under Connect Apple Music; scroll up to see them, no hamburger.
      // At the top, floating as in
      // Apple Music: back on the left (down to the mini player) and a pill on the right with share and ⋯.
      const psIn = $s('.ps-in'), psNow = document.createElement('div'); psNow.className = 'ps-now';
      [...psIn.children].forEach(c => { if (!c.matches('.ps-queue, .ps-qhead')) psNow.appendChild(c); });
      psIn.prepend(psNow); psIn.appendChild(qBox);
      const psFloat = document.createElement('div'); psFloat.className = 'ps-float';
      psFloat.innerHTML = `<button type="button" class="ps-fbtn ps-back" aria-label="Back to the mini player"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg></button><div class="ps-pill"><button type="button" class="ps-fbtn ps-share" aria-label="Share"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v11M8.2 7.3 12 3.5l3.8 3.8"/><path d="M8.5 10H7.2A2.2 2.2 0 0 0 5 12.2v6.6A2.2 2.2 0 0 0 7.2 21h9.6a2.2 2.2 0 0 0 2.2-2.2v-6.6A2.2 2.2 0 0 0 16.8 10h-1.3"/></svg></button></div>`;
      sheet.appendChild(psFloat);
      if (POP) psFloat.insertAdjacentHTML('afterbegin', `<button type="button" class="pp-small" aria-label="Small player: keep playing on the site"><svg class="pp-line" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4v6h6M20 4l-6 6M10 20v-6H4M4 20l6-6"/></svg><span class="lbl">Small player</span></button>`
        + `<button type="button" class="pp-acct"><svg class="pp-line" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg><span class="lbl">Connect to Apple Music</span></button>`);   /* the pop-out's top row, as player.html had it: Small player (the bar's expand arrows, turned inward) and the Apple Music person */
      // At rest the ⋯ is by the title; scrolled, a second ⋯ joins share in the pill. The menu opens by whichever was tapped.
      const pMore = document.createElement('button'); pMore.type = 'button'; pMore.className = 'ps-fbtn ps-pmore'; pMore.setAttribute('aria-label', 'More'); pMore.setAttribute('aria-haspopup', 'menu'); pMore.innerHTML = moreBtn.innerHTML;
      psFloat.querySelector('.ps-pill').appendChild(pMore);
      const syncPMore = () => { pMore.hidden = moreBtn.hidden; }; new MutationObserver(syncPMore).observe(moreBtn, { attributes: true, attributeFilter: ['hidden'] }); syncPMore();
      moreBtn.addEventListener('click', () => { if (moreMenu.parentElement !== $s('.ps-meta')) $s('.ps-meta').appendChild(moreMenu); }, true);
      pMore.addEventListener('click', () => { const pill = $s('.ps-pill'); if (moreMenu.parentElement !== pill) { setMore(false); pill.appendChild(moreMenu); } setMore(!moreMenu.classList.contains('is-open')); });
      psFloat.querySelector('.ps-back').addEventListener('click', () => closeSheet());
      // Share: the entry on this site (the album, mix or playlist that's playing), through the phone's share sheet; else the link is copied.
      // Share, as the ⋯ menu looks: a small card under the share button with Copy link and Open Apple share pane. The link is
      // always the entry's own place on this site (#works/<entry>, #playlists/<card>), never Apple Music or [untitled].
      const shareTarget = () => { const ent = cur && cur.closest('.credit-entry, .playlist-card'), id = ent && ((ent.dataset && ent.dataset.shareWork) || ent.id), inf = cur ? rowInfo(cur) : {};
        return { url: location.origin + location.pathname + LINK(id), title: [inf.list || inf.track, inf.artist].filter(Boolean).join(' by ') }; };
      const shareMenu = document.createElement('div'); shareMenu.className = 'ps-menu ps-smenu'; shareMenu.setAttribute('role', 'menu'); shareMenu.setAttribute('aria-label', 'Share'); shareMenu.inert = true;
      shareMenu.innerHTML = '<div class="ps-mgroup"><div class="ps-mhead" aria-hidden="true">Share</div>'
        + '<a class="ps-mrow ps-scopy" role="menuitem" href="#"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13.5a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.2 1.2"/><path d="M14 10.5a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.2-1.2"/></svg><span class="ps-mname">Copy link</span></a>'
        + '<button type="button" class="ps-mrow ps-ssheet" role="menuitem"><svg class="ps-mico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M8.5 10.5H7a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1.5"/></svg><span class="ps-mname">Open Apple share pane</span></button></div>';
      psFloat.querySelector('.ps-pill').appendChild(shareMenu);
      const setShare = on => { if (on) { shareMenu.querySelector('.ps-scopy').href = shareTarget().url; growFrom(shareMenu, $s('.ps-share')); } shareMenu.classList.toggle('is-open', on); shareMenu.inert = !on; $s('.ps-share').setAttribute('aria-expanded', String(on)); };
      $s('.ps-share').setAttribute('aria-haspopup', 'menu');
      $s('.ps-share').addEventListener('click', () => { if (!cur) return; setMore(false); setShare(!shareMenu.classList.contains('is-open')); });
      shareMenu.querySelector('.ps-scopy').addEventListener('click', async e => { e.preventDefault(); const t = shareTarget(); setShare(false);
        try { await navigator.clipboard.writeText(t.url); } catch (e) { const ta = document.createElement('textarea'); ta.value = t.url; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (_) {} ta.remove(); }
        if (API.amNote) API.amNote('Link copied', 1600); });
      shareMenu.querySelector('.ps-ssheet').addEventListener('click', async () => { const t = shareTarget(); setShare(false);
        try { if (navigator.share) { await navigator.share({ title: t.title, url: t.url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
        let ok = false; try { await navigator.clipboard.writeText(t.url); ok = true; } catch (e) { const ta = document.createElement('textarea'); ta.value = t.url; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0'; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (_) {} ta.remove(); }
        if (API.amNote) API.amNote(ok ? 'Link copied' : 'Sharing needs a secure (https) address', ok ? 1600 : 4000); });   /* no share pane (a desktop browser, or plain http): copy instead */
      document.addEventListener('pointerdown', e => { if (shareMenu.classList.contains('is-open') && !shareMenu.contains(e.target) && !e.target.closest('.ps-share')) setShare(false); }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && shareMenu.classList.contains('is-open')) { e.stopPropagation(); setShare(false); } }, true);
      moreBtn.addEventListener('click', () => setShare(false), true); pMore.addEventListener('click', () => setShare(false), true);
      API.closeShare = () => setShare(false);
      new MutationObserver(() => { if (!sheet.classList.contains('is-open') && shareMenu.classList.contains('is-open')) setShare(false); }).observe(sheet, { attributes: true, attributeFilter: ['class'] });   /* the player closing closes it */
      /* Share and ⋯, one pill. Phones and the pop-out (.is-ph): beside the title and artist at rest, and up in the top right
         once the page is scrolled past it (the pop-up: as the one by the title fades away; the pop-out: the moment it reaches
         the top row, sliding there). The slot by the title keeps the pill's room while it's up, so the title never shifts.
         The desktop pop-up keeps it in the top right. A move closes an open menu; each menu grows out of its button wherever
         the pill is, upward by the title, downward from the top. */
      const pill = psFloat.querySelector('.ps-pill'), pSlot = document.createElement('span'); pSlot.className = 'ps-pslot'; $s('.ps-meta').insertBefore(pSlot, moreBtn);
      const placePill = up => { up = up || !sheet.classList.contains('is-ph'); const isUp = pill.parentElement === psFloat; if (up === isUp) return;
        const acct = POP ? psFloat.querySelector('.pp-acct') : null, a0 = acct && acct.offsetParent !== null ? acct.getBoundingClientRect() : null;
        const r0 = pill.getBoundingClientRect(); setMore(false); setShare(false);
        if (up) { pSlot.style.width = r0.width + 'px'; pSlot.style.height = r0.height + 'px'; psFloat.appendChild(pill); }
        else { pSlot.appendChild(pill); pSlot.style.width = pSlot.style.height = ''; }
        pill.style.opacity = '';
        if (POP && pill.animate && r0.width && r0.bottom > 0 && r0.top < innerHeight) { const r1 = pill.getBoundingClientRect();   /* the pop-out: it slides from where it was */
          pill.animate([{ transform: `translate(${Math.round(r0.left - r1.left)}px, ${Math.round(r0.top - r1.top)}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3, .7, .3, 1)' }); }
        if (a0 && acct.animate) { const a1 = acct.getBoundingClientRect(), dx = Math.round(a0.left - a1.left);
          if (dx) acct.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3, .7, .3, 1)' }); } };
      placePill(false); phoneMQ.addEventListener('change', () => placePill(false));
      API.restPill = () => { placePill(false); pill.style.opacity = ''; };
      // Scrolled past the controls, the mini player comes up at the bottom (dark, over the pop-out player), as on an album
      // page in Apple Music; a tap on it goes back up to the top.
      const paintOver = () => { if (!sheet.classList.contains('is-open')) return; const st = psIn.scrollTop, c = $s('.ps-ctl');
        // The ⋯ by the title fades as the page rises and is gone halfway up from where it started; then the ⋯ joins share at the top.
        const ph = sheet.classList.contains('is-ph'), top0 = (POP ? $s('.ps-meta') : ph ? pSlot : moreBtn).getBoundingClientRect().top + st, run = top0 / 2, q = run <= 0 ? 1 : Math.min(1, Math.max(0, st / run));
        if (!POP && !ph) moreBtn.style.opacity = String(1 - q); sheet.classList.toggle('is-more-up', q >= 1);
        if (ph) { const up = POP ? pSlot.getBoundingClientRect().top < 10 : q >= 1; placePill(up); if (!POP) pill.style.opacity = up ? '' : String(1 - q); }   /* the share and ⋯ pill: up top, or by the title (fading as it rises, on a phone) */
        mini.classList.toggle('is-over', q >= 1); };   // the mini player comes and goes with that same moment, a quick fade, not the scroll
      // Under the track list, as on an album page in Apple Music: the release date, the number of songs and minutes and
      // the copyright line (from Apple's catalogue), the gallery link, then Albums: everything the player can play,
      // newest first, scrolling sideways. A tap moves the page to that album and plays it here.
      const about = document.createElement('div'); about.className = 'ps-about';
      const albumsBox = document.createElement('div'); albumsBox.className = 'ps-albums'; albumsBox.innerHTML = '<div class="ps-aset ps-amore"><div class="ps-ah"></div><div class="ps-arow" role="list"></div></div><div class="ps-aalso-label">Also in</div><div class="ps-aset ps-adisc"><div class="ps-ah">Discography</div><div class="ps-arow" role="list"></div></div><div class="ps-aset ps-ascores"><div class="ps-ah">Scores &amp; Sound Design</div><div class="ps-arow" role="list"></div></div><div class="ps-aset ps-asnd"><div class="ps-ah">Soundtracks &amp; Scores</div><div class="ps-arow" role="list"></div></div><div class="ps-aset ps-amix"><div class="ps-aalso-label">Also in</div><div class="ps-ah">DJ Mixes (A&amp;R)</div><div class="ps-arow" role="list"></div></div>';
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
        psIn.addEventListener('scroll', () => { if (!plxQ) { plxQ = true; requestAnimationFrame(plx); } }, { passive: true }); API.plx = plx; }
      const FADE = POP ? ['rgba(255,255,255,0)', '#fff'] : ['rgba(28,28,30,0)', '#1c1c1e'];
      API.paintAbout = li => { const ol = li && li.closest('ol'); if (!ol || ol === aboutOl) return; aboutOl = ol;
        { const en = ol.closest('.credit-entry'), canonId = en && ((en.dataset && en.dataset.shareWork) || en.id), W2 = SITE().works, it2 = canonId && allWorks(W2).find(x => ENTRY_ID(x, 'works-', x.title) === canonId);
          const bd = it2 && it2.playerBackdrop; sheet.classList.toggle('has-backdrop', !!bd); backdrop.style.backgroundImage = bd ? `linear-gradient(180deg, ${FADE[0]} 38%, ${FADE[1]} 94%), url("${encodeURI(bd)}")` : ''; backdrop.style.transform = backdrop.style.opacity = backdrop.style.height = ''; if (bd) requestAnimationFrame(API.plx);
          /* the box takes the poster's own shape at full width (never cropped at the sides), up to 85% of the player's top */
          if (bd) { const im = new Image(); im.onload = () => { if (!backdrop.style.backgroundImage.includes(encodeURI(bd))) return; backdrop.style.height = Math.min(psNow.offsetWidth * im.naturalHeight / im.naturalWidth, psNow.offsetHeight * 0.85) + 'px';
            if (im.naturalHeight < im.naturalWidth * 1.2) backdrop.style.backgroundImage = `linear-gradient(180deg, ${FADE[0]} 62%, ${FADE[1]} 100%), url("${encodeURI(bd)}")`; };   /* a squarer poster ends above the words: fade only its foot */ im.src = bd; } }   /* a film poster that isn't square: the pop-out's backdrop, players only */
        const rows = [...ol.children].filter(r => r.querySelector('.tp')), al = ol.dataset.album && P && P.albums[ol.dataset.album], ent = ol.closest('.credit-entry'), canonId = ent && ((ent.dataset && ent.dataset.shareWork) || ent.id);
        const canonEnt = canonId && document.getElementById(String(canonId));
        const canonOl = canonEnt && canonEnt.querySelector('.ce-previews[data-album]');
        const canonAl = canonOl && P && P.albums && P.albums[canonOl.dataset.album];
        const secs = rows.reduce((a, r) => a + toSec((r.querySelector('.tp-len') || {}).textContent), 0), mins = Math.round(secs / 60);
        const lines = [], itm = canonId && allWorks(SITE().works).find(it => ENTRY_ID(it, 'works-', it.title) === canonId);
        const relDate = (al && al.released) || (canonAl && canonAl.released) || (itm && itm.released) || '';
        const copyLine = (al && al.copyright) || (canonAl && canonAl.copyright) || (itm && itm.copyright) || '';
        // Only what Apple's catalogue gives (date, songs and minutes, ℗), or a copyright line the canonical entry itself states; otherwise nothing.
        if (al || relDate) {
          if (relDate) lines.push(fmtDate(relDate));
          const hrs = Math.floor(mins / 60), rem = mins % 60, span = hrs ? `${hrs} ${hrs === 1 ? 'hour' : 'hours'}${rem ? ` ${rem} ${rem === 1 ? 'minute' : 'minutes'}` : ''}` : `${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
          lines.push(`${rows.length} ${rows.length === 1 ? 'song' : 'songs'}${mins ? `, ${span}` : ''}`);
          if (copyLine) lines.push(copyLine);
        } else if (copyLine) {
          lines.push(copyLine);
        }
        about.innerHTML = lines.map(t => `<div>${esc(t)}</div>`).join('');
        const g = galleryOf(li); if (g) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ps-agal';
          b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.6-4.6-9.4 8.6"/></svg><span></span>';
          { const nm = (rowInfo(li).list || ((ent && ent.querySelector('.ce-title')) || {}).textContent || '').trim(); b.querySelector('span').textContent = nm ? nm + ' Gallery' : 'Gallery'; }   /* always the album's own name: <album> Gallery */
          b.addEventListener('click', () => $s('.ps-mgallery').click()); about.appendChild(b); }   // the same path as Open Gallery in the ⋯ menu
        /* Links to pages on this site (the entry's playerLinks: liner notes, a proposal): close the player, go to the top of that section. */
        const isMixItem = itm && (SITE().works.djMixes || []).includes(itm);   /* a DJ mix's notes are its own entry in DJ Mixes (A&R): link to the top of it */
        (itm && (itm.playerLinks || (isMixItem && itm.story ? [{ label: 'Liner Notes', page: 'works', section: ENTRY_ID(itm, 'works-', itm.title) }] : [])) || []).forEach(l => { const a = document.createElement('a'); a.className = 'ps-agal ps-alink'; a.href = `#${l.page}/${l.section}`;
          a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M14 3.5V8h4M9.5 12.5h5M9.5 16h5"/></svg><span></span>';
          a.querySelector('span').textContent = l.label; a.addEventListener('click', e => { if (POP) { e.preventDefault(); const h = hostWin(); if (h) { h.location.hash = a.getAttribute('href'); h.focus(); } else window.open('./' + a.getAttribute('href'), '_blank'); return; } closeSheet(); }); about.appendChild(a); });
        /* A block entry: the release block instead, the same as under its embedded track list and in its right column. */
        about.classList.toggle('is-block', !!(itm && RB() && P));   /* every entry's pop-up and pop-out: the release block, one style */
        if (itm && RB() && P && !new Set((itm.off || []).map(x => String(x).toLowerCase())).has('popup')) {
          about.innerHTML = RB().html(itm, P);
          about.querySelectorAll('.rb-gallery').forEach(a => a.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); $s('.ps-mgallery').click(); }));   /* the same path as Open Gallery in the ⋯ menu */
          about.querySelectorAll('.rb-note[data-jump]').forEach(a => a.addEventListener('click', e => { if (POP) { e.preventDefault(); const h = hostWin(); if (h) { h.location.hash = a.getAttribute('href'); h.focus(); } else window.open('./' + a.getAttribute('href'), '_blank'); return; } closeSheet(); })); }   /* in the pop-out, a note opens on the site window */
        // More by the artist, then Also: Discography (albums, EPs and singles), Scores & Sound Design (when provided),
        // and Soundtracks (or Soundtracks & Scores when scores is omitted), each newest first, never the one playing.
        const W = SITE().works, items = [...(W.discography || []), ...(W.scores || []), ...(W.soundtracks || [])], mixIds = new Set((W.djMixes || []).map(it => ENTRY_ID(it, 'works-', it.title)));
        const byId = new Map(items.map(it => [ENTRY_ID(it, 'works-', it.title), it]));
        const who = it => { if (!it) return ''; const a = OWNER && (it.alias || '').includes(OWNER) ? OWNER : (it.artist || ''); return a.split(/\s+(?:&|feat\.?|and)\s+/i)[0].trim(); };
        const me = canonId && (byId.get(canonId) || [...(W.djMixes || [])].find(it => ENTRY_ID(it, 'works-', it.title) === canonId)), artist = who(me);
        const yr = e => parseInt(((e.querySelector('.ce-year') || {}).textContent || '0').replace(/\D.*$/, ''), 10) || 0;
        /* every row in date order, newest first, whatever the release (album, EP, single, score, film); exclude canonical self for mirrored cards */
        const ents = [...document.querySelectorAll(`${WORKS} .credit-entry`)].filter(e => e !== ent && (!canonId || e.id !== canonId) && byId.has(e.id) && e.querySelector('.ce-previews li .tp')).sort((a, b) => yr(b) - yr(a));
        const discIds = new Set((W.discography || []).map(it => ENTRY_ID(it, 'works-', it.title)));
        const scoreIds = new Set((W.scores || []).map(it => ENTRY_ID(it, 'works-', it.title)));
        /* films and scores sit only in their own rows, never in More by the artist */
        const more = artist ? ents.filter(e => discIds.has(e.id) && who(byId.get(e.id)) === artist) : [], rest = ents.filter(e => !more.includes(e));
        const disc = rest.filter(e => discIds.has(e.id)), scoresList = rest.filter(e => scoreIds.has(e.id)), snd = rest.filter(e => !discIds.has(e.id) && !scoreIds.has(e.id));
        const fill = (set, list) => { const row = set.querySelector('.ps-arow'); row.innerHTML = '';
          list.forEach(e => { const first = e.querySelector('.ce-previews li .tp').closest('li'), art = artOf(first, { album: true }), c = document.createElement('button'); c.type = 'button'; c.className = 'ps-acard'; c.setAttribute('role', 'listitem'); c._row = first; c._id = e.id;
            c.innerHTML = `<span class="ps-acover">${art ? `<img src="${esc(art)}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="ps-aartist"></span><span class="ps-atitle"></span><span class="ps-ayear"></span>`;   // three lines: artist, album, year
            // The artist: the entry's own, else (a film or score playing an album's songs) that album's artist.
            const ol2 = first.closest('ol'), src = ol2 && ol2.dataset.album && (W.discography || []).find(it => JSON.stringify(it).includes('/' + ol2.dataset.album));
            c.querySelector('.ps-aartist').textContent = (byId.get(e.id) || {}).artist || ((e.querySelector('.ce-meta strong') || {}).textContent || '').trim() || rowInfo(first).artist || (src && src.artist) || '';
            c.querySelector('.ps-atitle').textContent = ((e.querySelector('.ce-title') || {}).textContent || '').trim(); c.querySelector('.ps-ayear').textContent = yr(e) || '';
            row.appendChild(c); });
          set.hidden = !list.length; };
        albumsBox.querySelector('.ps-amore .ps-ah').textContent = 'More by ' + artist;
        albumsBox.querySelector('.ps-asnd .ps-ah').textContent = (W.scores || []).length ? 'Soundtracks' : 'Soundtracks & Scores';
        // A DJ mix playing: only the other DJ mixes (A&R), kept apart from the owner's own music.
        const isMix = !!canonId && mixIds.has(canonId);
        const mixes = isMix ? [...document.querySelectorAll(`${WORKS} .credit-entry`)].filter(e => e !== ent && (!canonId || e.id !== canonId) && mixIds.has(e.id) && e.querySelector('.ce-previews li .tp')).sort((a, b) => yr(b) - yr(a)) : [];
        fill(albumsBox.querySelector('.ps-amore'), isMix ? [] : more); fill(albumsBox.querySelector('.ps-adisc'), isMix ? [] : disc); fill(albumsBox.querySelector('.ps-ascores'), isMix ? [] : scoresList); fill(albumsBox.querySelector('.ps-asnd'), isMix ? [] : snd);
        fill(albumsBox.querySelector('.ps-amix'), mixes);
        albumsBox.querySelector(':scope > .ps-aalso-label').hidden = isMix || (!disc.length && !scoresList.length && !snd.length);
        albumsBox.hidden = isMix ? !mixes.length : (!more.length && !disc.length && !scoresList.length && !snd.length);
        { let prev = null; for (const el of albumsBox.children) { if (el.hidden) continue; el.classList.toggle('is-after', !!prev && prev.classList.contains('ps-aset') && el.classList.contains('ps-aset')); if (!prev && el.classList.contains('ps-aalso-label')) el.style.marginTop = '0px'; else if (el.classList.contains('ps-aalso-label')) el.style.marginTop = ''; prev = el; } } };
      albumsBox.addEventListener('click', e => { const c = e.target.closest('.ps-acard'); if (!c || !c._row || !c._row.isConnected) return;
        if (!POP && location.hash !== LINK(c._id, 'work')) location.hash = LINK(c._id, 'work');   // the page behind moves to that album
        cue(c._row); psIn.scrollTo({ top: 0, behavior: 'smooth' }); });   // loaded, paused: a tap on play starts it (only these album cards; everywhere else a tap plays)
      psIn.addEventListener('scroll', () => {
        psIn.toggleAttribute('data-can-scroll-back', psIn.scrollTop > 0);
        const sc = psIn.scrollTop > 8; if (sc !== sheet.classList.contains('is-scrolled') && moreMenu.classList.contains('is-open')) setMore(false); sheet.classList.toggle('is-scrolled', sc); paintOver(); }, { passive: true });
      const modalOpen = () => !!document.querySelector('.wph-backdrop:not([hidden])');
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !POP && sheet.classList.contains('is-open') && !document.documentElement.classList.contains('is-pic-open') && !modalOpen()) closeSheet(); });
      // Desktop: Space plays and pauses while the full player is open (and never presses the button that has the focus).
      const sheetSpace = e => { if (e.key !== ' ' || phone.matches || !sheet.classList.contains('is-open') || e.metaKey || e.ctrlKey || e.altKey || modalOpen()) return;
        e.preventDefault(); e.stopPropagation(); if (e.type === 'keydown' && !e.repeat) toggle(); };
      document.addEventListener('keydown', sheetSpace, true); document.addEventListener('keyup', sheetSpace, true);
      // Desktop: drag the bar anywhere by its empty space or its words (a short drag doesn't count as a click);
      // the spot is kept while the page is open. Phones: it stays at the bottom.
      const canDrag = POP ? { matches: false } : matchMedia('(hover: hover) and (pointer: fine) and (min-width: 834px)');
      const place = (x, y) => { const w = mini.offsetWidth, h = mini.offsetHeight; x = Math.max(8, Math.min(innerWidth - w - 8, x)); y = Math.max(8, Math.min(innerHeight - h - 8, y));
        mini.style.left = x + 'px'; mini.style.top = y + 'px'; mini.style.bottom = 'auto'; mini.classList.add('is-placed'); return { x, y }; };
      // Where it was moved to lasts only while the page is open (the big player and back keep it); a new visit starts at the bottom.
      try { [PFX + 'bar-pos', PFX + 'mini-pos', PFX + 'bar-width'].forEach(k => localStorage.removeItem(k)); } catch (e) {}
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
      const entryArtist = card => { if (!card || !card.classList.contains('credit-entry')) return ''; const W = SITE().works, cid = (card.dataset && card.dataset.shareWork) || card.id;
        const it = allWorks(W).find(x => ENTRY_ID(x, 'works-', x.title) === cid); return (it && it.artist) || ''; };
      // Signed in to Apple Music (MusicKit, with the developer token in js/musickit-config.js), the same rows play the
      // full tracks, in order; otherwise the 30-second previews. Both players' sign-in buttons use this one sign-in.
      let mk = null, mkBusy = false;
      const isPaused = () => am() ? !mk.isPlaying : activeMedia().paused;
      let wantPlay = 0;   /* set by play(): while the next song loads, the buttons keep showing pause */
      const shownPaused = () => isPaused() && !(wantPlay && Date.now() < wantPlay);
      const isBuffering = () => !!cur && am() && !shownPaused() && (mkBusy || mk.playbackState === 1 || mk.playbackState === 8 || !mk.isPlaying);
      API.shownPaused = shownPaused;
      API.isBuffering = isBuffering;
      const paintMini = () => { if (API.paintPlayButtons) API.paintPlayButtons(); const buf = isBuffering(); mini.classList.toggle('is-on', !!cur); mini.classList.toggle('is-idle', !cur); mini.classList.toggle('is-paused', !cur || shownPaused()); mini.classList.toggle('is-buffering', buf); if (cur) { cur.classList.toggle('is-playing', !shownPaused()); label(cur, !shownPaused()); }
        mini.querySelector('.mp-pp').setAttribute('aria-label', !cur || isPaused() ? 'Play' : 'Pause'); paintModes(); paintArtPlay(); nowPaint(); };
      const rowsOf = li => [...li.closest('ol').children].filter(r => r.querySelector('.tp'));
      const idOf = li => li.dataset.song || li.dataset.id;
      const stepFrom = (li, dir) => { let n = li && (dir > 0 ? li.nextElementSibling : li.previousElementSibling); while (n && !n.querySelector('.tp')) n = dir > 0 ? n.nextElementSibling : n.previousElementSibling; return n; };
      let playGen = 0;
      const stop = () => { playGen++; if (curVideo()) { try { video.pause(); } catch (e) {} } if (cur) { cur.classList.remove('is-playing'); label(cur, false); } cur = null; placeVideo(); paintMini(); };
      const showRow = (li, keepTime) => { const i = rowInfo(li); mini.querySelector('.mp-list').textContent = i.list;
        const tr = mini.querySelector('.mp-track'); setMq(tr, shownTitle(li, i.track)); if (i.artist) { const by = document.createElement('span'); by.className = 'mp-by'; by.textContent = ` · ${i.artist}`; tr.appendChild(by); }
        mini.querySelector('.mp-artist').textContent = i.artist; nowShow(li, i, keepTime);
        setWords(mini.querySelector('.mp-t1'), i.track); setWords(mini.querySelector('.mp-t2'), [i.artist, i.list].filter(Boolean).join(' · ')); requestAnimationFrame(marquee); requestAnimationFrame(phMarquee); mkModes(); paintAppleBtn(); if (!keepTime) saveNow(true, 0); };
      // Signed in to Apple Music: a list is handed to Apple once; a track in the same list then just moves Apple's
      // queue to it (fast), and only a different list builds a new queue. Apple tells us which song is on by its id.
      let mkOl = null, mkHold = 0;
      const mkIndex = li => { try { const items = (mk.queue && mk.queue.items) || []; return items.findIndex(it => String(it.id) === String(idOf(li))); } catch (e) { return -1; } };
      const mkGo = async (li, go) => { const ol = li.closest('ol'), at = ol === mkOl ? mkIndex(li) : -1; mkHold = Date.now() + 4000; mkBusy = !!go; paintMini();
        try { if (at >= 0) { await mk.changeToMediaAtIndex(at); if (go && !mk.isPlaying) await mk.play(); else if (!go) mk.pause(); }
          else { const rows = rowsOf(li).filter(idOf), idx = Math.max(0, rows.indexOf(li)); mkOl = ol;
            const useAlbum = !!(ol && /^\d+$/.test(ol.dataset.album || '') && !ol.dataset.only && rows.length === ol.children.length);
            await mk.setQueue(useAlbum ? { album: ol.dataset.album, startWith: idx, startPlaying: !!go } : { songs: rows.map(idOf), startWith: idx, startPlaying: !!go }); mkModes(); }
        } catch (e) { console.warn('Apple Music:', e); if (API.amNote) API.amNote('Apple Music couldn’t play that: ' + ((e && (e.errorCode || e.message)) || e)); } finally { mkBusy = false; mkHold = 0; paintMini(); } };
      // While the pop-out has the audio, the site's own plays, cues, play/pause and skips go to it: it follows the page.
      const lentTo = () => { if (mine()) return null; try { return bigWin && !bigWin.closed && bigWin[NS] && bigWin[NS].player ? bigWin : null; } catch (e) { return null; } };
      const sendOn = (li, how) => { const w = lentTo(), sp = w && specOf(li); if (!w) return false; if (sp) w[NS].miniPlay(sp.spec, sp.i, 0, how); return true; };
      const haltPlayback = () => {
        gen++;
        if (audio._endStream) { try { audio._endStream(); } catch (e) {} audio._endStream = null; audio._endStreamOwner = null; }
        wantPlay = 0;
        try { audio.pause(); } catch (e) {}
        try { video.pause(); } catch (e) {}
        if (mk) { try { mk.pause(); } catch (e) {} }
        stop();
      };
      const play = li => { if (sendOn(li)) return; wantPlay = Date.now() + 8000; stop(); const myPlay = ++playGen; cur = li; showRow(li);
        if (isVideo(li)) { audio.pause(); if (mk) { try { mk.pause(); } catch (e) {} } if (!POP) openVideoDrawer(li.closest('.credit-entry')); attachVideo(li.closest('ol')); placeVideo(); video.play().catch(() => { if (myPlay === playGen) { wantPlay = 0; paintMini(); } }); }
        else if (mk && onApple(li)) { video.pause(); audio.pause(); mkGo(li, true); }
        else if (mk) { video.pause(); try { mk.pause(); } catch (e) {} attach(li.querySelector('.tp').dataset.src).then(() => { if (myPlay === playGen && cur) return audio.play(); }).catch(() => { if (myPlay === playGen) { wantPlay = 0; paintMini(); } }); }
        else { video.pause(); attach(li.querySelector('.tp').dataset.src).then(() => { if (myPlay === playGen && cur) return audio.play(); }).catch(() => { if (myPlay === playGen) { wantPlay = 0; paintMini(); } }); }   // refused: stays loaded, paused
        li.classList.add('is-playing'); label(li, true); paintMini(); };
      const cue = li => { if (sendOn(li, 'cue')) return; wantPlay = 0; stop(); cur = li; showRow(li);
        if (isVideo(li)) { audio.pause(); if (mk) { try { mk.pause(); } catch (e) {} } if (!POP) openVideoDrawer(li.closest('.credit-entry')); attachVideo(li.closest('ol')); video.pause(); placeVideo(); }
        else if (mk && onApple(li)) { video.pause(); audio.pause(); mkGo(li, false); }
        else { video.pause(); audio.pause(); attach(li.querySelector('.tp').dataset.src); }
        mini.querySelector('.mp-bar i').style.width = '0'; paintMini(); };
      beforeReplaceOl = ol => {
        if (!cur || cur.closest('ol') !== ol) return null;
        const inf = rowInfo(cur);
        return {
          prevId: (cur.dataset && cur.dataset.id) || '',
          prevName: inf.track || '',
          prevIdx: [...ol.children].indexOf(cur),
          prevSrc: cur.querySelector('.tp')?.dataset.src || '',
          wasPlaying: !shownPaused(),
        };
      };
      afterReplaceOl = (ol, saved) => {
        if (qFrom === ol) qFrom = null;
        if (aboutOl === ol) aboutOl = null;
        if (!saved) return;
        const rows = [...ol.children].filter(r => r.querySelector('.tp'));
        let matched = saved.prevId ? rows.find(r => (r.dataset && r.dataset.id) === saved.prevId) : null;
        if (!matched && saved.prevName) matched = rows.find(r => rowInfo(r).track === saved.prevName);
        if (!matched && saved.prevIdx >= 0 && ol.children[saved.prevIdx] && ol.children[saved.prevIdx].querySelector('.tp')) matched = ol.children[saved.prevIdx];
        if (!matched) {
          haltPlayback();
          return;
        }
        cur = matched;
        const newSrc = matched.querySelector('.tp')?.dataset.src || '';
        if (!am() && newSrc && newSrc !== saved.prevSrc) {
          if (saved.wasPlaying) play(matched); else cue(matched);
          return;
        }
        cur.classList.toggle('is-playing', !shownPaused());
        label(cur, !shownPaused());
        showRow(cur, true);
        paintMini();
      };
      API.refreshAbout = () => {
        aboutOl = null;
        if (cur) {
          if (API.paintAbout) API.paintAbout(cur);
          paintMore(cur);
          const sc = shareMenu.querySelector('.ps-scopy');
          if (sc) sc.href = shareTarget().url;
        }
      };
      API.cueTrack = li => cue(li);
      const toggle = () => { if (lentTo()) { lentTo()[NS].player.toggle(); return; } if (!cur) return; const goingToPause = !shownPaused(); wantPlay = goingToPause ? 0 : Date.now() + 8000;
        if (curVideo()) { if (!goingToPause && !POP && !sheet.classList.contains('is-open')) openVideoDrawer(cur.closest('.credit-entry')); placeVideo(); goingToPause ? video.pause() : video.play().catch(() => { wantPlay = 0; paintMini(); }); }
        else if (am()) { goingToPause ? mk.pause() : mk.play(); } else { goingToPause ? audio.pause() : audio.play(); } setTimeout(paintMini, 60); };
      // Always in order: no shuffle (an old saved shuffle setting is cleared). Repeat cycles off, the list (after the
      // last row, the first), one (the row again when it ends). A list of one track (a single, a film's one song)
      // offers only off and one, and on desktop its previous and next are greyed.
      let repeat = 0;
      try { localStorage.removeItem(PFX + 'shuffle'); repeat = +localStorage.getItem(PFX + 'repeat') || 0; if (!(repeat >= 0 && repeat <= 2)) repeat = 0; } catch (e) {}
      const solo = () => !!cur && rowsOf(cur).length < 2;
      const rep = () => repeat === 1 && solo() ? 0 : repeat;   // one track: "the list" isn't offered
      const nextRow = () => stepFrom(cur, 1) || (rep() === 1 ? rowsOf(cur)[0] : null);
      const goNext = () => { const n = nextRow(); if (!n) return false; API.slideDir = 1; play(n); return true; };
      const step = dir => { if (lentTo()) { lentTo()[NS].player[dir > 0 ? 'next' : 'prev'](); return; } if (!cur) return;   // signed in too: the next row plays at once (Apple's queue moves to it)
        if (dir > 0) { goNext(); return; }
        const rows = rowsOf(cur), p = stepFrom(cur, -1) || (rep() === 1 ? rows[rows.length - 1] : null); if (p) { API.slideDir = -1; play(p); } };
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
      repBtn.addEventListener('click', () => { repeat = solo() ? (rep() === 2 ? 0 : 2) : (repeat + 1) % 3; try { localStorage.setItem(PFX + 'repeat', String(repeat)); } catch (e) {} mkModes(); paintModes(); });
      // MusicKit loads and configures ahead of time (once there's a token), so a click on Connect goes straight to
      // authorize(), inside the click, and Apple's window isn't blocked as a pop-up. signIn('silent') only picks up a
      // connection already made (same site, so MusicKit's stored connection is shared between windows). The pop-out uses
      // the site's own MusicKit player (one sound); it configures one of its own only to connect from its own click.
      let mkReady = null;
      const configureMK = () => (async () => { const cfg = MKC(); if (!cfg || !cfg.developerToken) return null;
        if (!window.MusicKit) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js'; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
        const wantBr = (() => { try { return localStorage.getItem(PFX + 'quality') === '64' ? ((MusicKit.PlaybackBitrate && MusicKit.PlaybackBitrate.STANDARD) || 64) : ((MusicKit.PlaybackBitrate && MusicKit.PlaybackBitrate.HIGH) || 256); } catch (e) { return 256; } })();   /* the listener's choice from the badge, else high */
        await MusicKit.configure({ developerToken: cfg.developerToken, suppressErrorDialog: true, bitrate: wantBr, app: { name: cfg.appName || APP_NAME, build: cfg.build || '1.0' } });
        try { MusicKit.getInstance().bitrate = wantBr; } catch (e) {}   /* full tracks at AAC 256 (Apple's high) unless the listener chose 64 from the badge */
        setTimeout(msWire, 0); setTimeout(msWire, 1500);   // MusicKit claims the lock screen's buttons when it loads; until Apple plays, they're ours
        return MusicKit.getInstance(); })().catch(() => null);
      const loadMK = () => mkReady || (mkReady = host ? Promise.resolve().then(() => hostWin()[NS].player.loadMK()).catch(() => null) : configureMK());
      const ownMK = POP && host && MKC() && MKC().developerToken ? configureMK() : null;
      onAudio('playing', () => msWire());
      if (MKC() && MKC().developerToken) setTimeout(loadMK, 1500);
      const wiredMK = new WeakSet();   /* the MusicKit players this window listens to */
      const signIn = async how => {
        const inst = await loadMK(); if (!inst) return false;
        if (!inst.isAuthorized) { if (how === 'silent') return false;
          if (host) { const own = await ownMK; if (own) await own.authorize(); const h = hostWin(); if (h && !(await h[NS].player.signIn('silent'))) await h[NS].player.signIn(); }   /* the pop-out: Apple's window from this click, then the site's player picks the connection up */
          else await inst.authorize(); }
        if (!inst.isAuthorized) throw Object.assign(new Error('Apple Music didn’t confirm the connection'), { code: 'NOT_AUTHORIZED' });
        if (mk === inst) return true;   /* connected here already */
        mk = inst; if (wiredMK.has(inst)) { mini.classList.add('is-full'); paintAppleBtn(); mkModes(); if (cur && mine()) play(cur); return true; } wiredMK.add(inst);
        onMK(mk, 'playbackStateDidChange', () => { paintMini(); try { paintPlayNow(); } catch (e) {} if (API.levelBars) API.levelBars.wake(); setTimeout(msWire, 0); });
        onMK(mk, 'nowPlayingItemDidChange', () => setTimeout(msWire, 0));
        onMK(mk, 'playbackProgressDidChange', e => { if (!am()) return; mini.querySelector('.mp-bar i').style.width = (100 * (e.progress || 0)) + '%'; tick(); });
        onMK(mk, 'nowPlayingItemDidChange', () => { if (!mk || !cur || !mk.nowPlayingItem || Date.now() < mkHold) return; const id = String(mk.nowPlayingItem.id), next = (mkOl && mkOl.isConnected ? rowsOf(mkOl.firstElementChild || cur) : rowsOf(cur)).find(r => String(idOf(r)) === id); if (next && next !== cur) { cur.classList.remove('is-playing'); label(cur, false); cur = next; showRow(cur); paintMini(); } if (API.levelBars) API.levelBars.wake(); });
        mini.classList.add('is-full'); paintAppleBtn(); mkModes(); try { mk.volume = audio.volume; } catch (e) {}
        if (cur && mine()) { if (how === 'silent') cue(cur); else play(cur); }   // carry on with the full track; a sign-in picked up on its own (a reload) waits, paused, for a tap: iOS won't start sound without one
        onMK(mk, 'mediaPlaybackError', e => { const er = e && (e.error || e); console.warn('Apple Music:', er); amNote('Apple Music couldn’t play that. Tap play to try again.'); });   // in place of Apple's own dialog
        return true; };
      const appleBtn = mini.querySelector('.mp-apple');
      // No token yet: the person stays on the bar, greyed, and its tooltip says full tracks are coming.
      // A track streamed from this site (lists with data-audio, no Apple id)
      // needs no Apple Music: the sign-in person on the bar and the full player's Connect step aside while it's on.
      let paintAppleBtn = () => { const ready = !!(MKC() && MKC().developerToken), off = !ready && !mk;
        const hosted = !!cur && !!cur.closest(HOSTED); mini.classList.toggle('is-hosted', hosted); sheet.classList.toggle('is-hosted', hosted);
        appleBtn.setAttribute('aria-disabled', String(off)); appleBtn.title = mk ? 'Connected to Apple Music: full tracks. Disconnect' : ready ? 'Connect to Apple Music for the full tracks' : 'Full tracks from Apple Music are coming soon. Previews play for everyone.';
        appleBtn.setAttribute('aria-label', mk ? 'Disconnect' : 'Connect to Apple Music'); appleBtn.classList.toggle('is-signed', !!mk);
        const psA = $s('.ps-apple'); psA.hidden = off; psA.title = appleBtn.title; psA.setAttribute('aria-label', appleBtn.getAttribute('aria-label')); psA.classList.toggle('is-signed', !!mk);
        const pa = $s('.pp-acct'); if (pa) { pa.classList.toggle('is-signed', !!mk); pa.setAttribute('aria-disabled', String(off)); pa.querySelector('.lbl').textContent = mk ? 'Disconnect' : 'Connect to Apple Music';   /* the pop-out's top right */
          pa.title = mk ? 'Connected to Apple Music: full tracks. Disconnect to hear the previews.' : ready ? 'Previews play for everyone. Connect to hear the full tracks, in order.' : 'Full tracks from Apple Music are coming soon. Previews play for everyone.'; }
        const pc = $s('.ps-connect'), st = mk ? 'on' : ready ? 'ready' : 'off'; pc.dataset.state = st; pc.setAttribute('aria-disabled', String(st !== 'ready'));
        pc.querySelector('.ps-cl').textContent = st === 'on' ? 'Apple Music connected' : st === 'ready' ? 'Connect to Apple Music' : 'Apple Music: coming soon';
        pc.setAttribute('aria-disabled', String(st === 'off'));
        pc.querySelector('.ps-cn').textContent = st === 'on' ? 'Full songs, in order. Tap to disconnect' : st === 'ready' ? '' : 'Previews play for everyone';
        document.documentElement.classList.toggle('am-can', st === 'ready'); };   // signed out with sign-in possible: the embedded players offer Connect too   // the full player's sign-in: only once sign-in is possible
      { const pab = paintAppleBtn; paintAppleBtn = () => { pab(); if (API.paintSignRow) API.paintSignRow(); if (API.paintQ && cur) API.paintQ(cur); }; }
      paintAppleBtn();
      $s('.ps-connect').addEventListener('click', () => { const st = $s('.ps-connect').dataset.state; if (st === 'on') { API.amSignedNote && API.amSignedNote(); return; } if (st !== 'ready') return; API.signInNow ? API.signInNow() : signIn().catch(() => {}); });
      // Already allowed on an earlier visit (MusicKit keeps it): connect by itself, no asking.
      if (!POP && MKC() && MKC().developerToken) setTimeout(() => signIn('silent').catch(() => {}), 1800);   /* the pop-out picks it up as it opens (popoutOpen) */
      // A short note by the player for sign-in results, so a failure says why (Apple's own message), not just nothing.
      const amNote = (text, ms = 9000) => {   /* errors stay up 9 seconds; a quick confirmation passes a shorter time */ let n = document.getElementById('am-note'); if (!n) { n = document.createElement('div'); n.id = 'am-note'; n.setAttribute('role', 'status'); document.body.appendChild(n); }
        n.textContent = text; const art = document.querySelector('.p-sheet.is-open .ps-art'), ar = art && art.getBoundingClientRect();
        n.style.top = ar && ar.height ? Math.max(12, ar.top + ar.height / 2 - n.offsetHeight / 2) + 'px' : '';   // over the pop-out player: in the middle of the cover
        n.classList.add('is-on'); clearTimeout(n._t); n._t = setTimeout(() => n.classList.remove('is-on'), ms); };
      API.amNote = amNote;
      const signInNow = () => signIn().then(ok => { if (ok) amNote('Connected to Apple Music: full tracks'); }).catch(err => { const why = (err && (err.errorCode || err.code || err.message || err.name)) || String(err);
        console.error('Apple Music connect failed:', err); appleBtn.title = 'Couldn’t connect to Apple Music (' + why + '). Previews still play.'; amNote(/AUTHORIZATION_ERROR|USER_CANCEL|cancel/i.test(why) ? 'Connecting to Apple Music was cancelled or didn’t finish. Tap Connect to try again.' : 'Connecting to Apple Music didn’t finish: ' + why); });
      API.signInNow = signInNow;
      // Disconnect: Apple forgets this site's connection, and the player carries on with the preview of the same track, paused.
      // From the pop-out, the site's player (the same MusicKit player) is told too.
      const signOut = async () => { const inst = mk; if (!inst) return; mk = null; mkOl = null;
        const within = (pr, ms) => Promise.race([Promise.resolve(pr).catch(() => {}), new Promise(r => setTimeout(r, ms))]);   // never stuck on Apple
        await within(inst.stop(), 1500); await within(inst.unauthorize(), 3000);
        mini.classList.remove('is-full'); paintAppleBtn(); { const h = hostWin(); if (h) { try { h[NS].player.mkGone(); } catch (e) {} } } if (cur) cue(cur); paintMini(); amNote('Disconnected from Apple Music. Previews play.'); };
      API.signOut = signOut; setTimeout(() => { API.amSignedNote = amSignedNote; }); API.signedIn = () => !!mk;
      const amSignedNote = () => { amNote('Connected to Apple Music: full tracks');
        const n = document.getElementById('am-note'); const b = document.createElement('button'); b.type = 'button'; b.className = 'am-out'; b.textContent = 'Disconnect';
        b.addEventListener('click', () => { n.classList.remove('is-on'); signOut(); }); n.append(' ', b); };
      appleBtn.addEventListener('click', () => { if (appleBtn.getAttribute('aria-disabled') === 'true') return; if (!mk) signInNow(); else amSignedNote(); });
      mini.querySelector('.mp-pp').addEventListener('click', toggle);
      onAudio('play', paintMini); onAudio('pause', paintMini);
      onAudio('timeupdate', () => { const m = activeMedia(), pct = (m.duration ? 100 * m.currentTime / m.duration : 0) + '%'; mini.querySelector('.mp-bar i').style.width = pct;
        if (curVideo()) { const vb = cur.closest('.credit-entry')?.querySelector('.ce-video-bar i'); if (vb) vb.style.width = pct; } });
      mini.querySelector('.mp-prev').addEventListener('click', () => step(-1));
      mini.querySelector('.mp-next').addEventListener('click', () => step(1));
      mini.querySelector('.mp-close').addEventListener('click', () => { audio.pause(); video.pause(); if (mk) { try { mk.pause(); } catch (e) {} } stop(); resetBar(); forgetNow(); });
      // Desktop bar: the words in the middle. A line too long to fit scrolls sideways (a second copy follows it round).
      const setWords = (el, text) => { el.classList.remove('is-marquee'); el.innerHTML = ''; const a = document.createElement('span'); a.textContent = text; el.append(a, a.cloneNode(true)); el.lastChild.setAttribute('aria-hidden', 'true'); };
      const marquee = () => mini.querySelectorAll('.mp-t1, .mp-t2').forEach(el => { el.classList.remove('is-marquee'); const a = el.firstChild; if (!a || !el.clientWidth) return;
        if (a.offsetWidth <= el.clientWidth + 1) return; el.classList.add('is-marquee'); const dist = a.offsetWidth + 48;   // the text, its 14px lead-in and the gap before the copy
        el.style.setProperty('--dist', -dist + 'px'); el.style.setProperty('--dur', (dist / 28 / .82).toFixed(1) + 's'); });   // about 28px a second once it moves
      window.addEventListener('resize', () => { if (cur) { marquee(); phMarquee(); } });
      // Phones: the pill's title and the full player's title scroll the same way when they don't fit (the copy behind
      // is drawn by the style sheet, so the words are there once). Measured with the words still, then set going.
      /* A song change slides the words, as Apple Music does: the old title travels out and the new one follows it in, a small
         gap between them, about a third of a second. Next moves them one way (the new title from the left), previous the
         other. A line that doesn't change stays still. Then the marquee takes over again if the new words don't fit. */
      function slideMq(el, text, dir) {
        const old = (el.querySelector('.mq') || {}).dataset ? el.querySelector('.mq').dataset.t : el.textContent;
        if (!dir || !el.isConnected || !el.offsetWidth || old === text || matchMedia('(prefers-reduced-motion: reduce)').matches) { setMq(el, text); requestAnimationFrame(phMarquee); return; }
        el.classList.remove('is-marquee'); el.innerHTML = '';
        const strip = document.createElement('span'); strip.className = 'mq-slide';
        const a = document.createElement('span'), b = document.createElement('span'); a.textContent = old || ''; b.textContent = text;
        if (dir > 0) strip.append(b, a); else strip.append(a, b); el.appendChild(strip);
        const gap = 32, shift = (dir > 0 ? b : a).offsetWidth + gap;
        const from = dir > 0 ? -shift : 0, to = dir > 0 ? 0 : -shift;
        strip.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: 340, easing: 'cubic-bezier(.45, 0, .2, 1.08)' })
          .finished.catch(() => {}).then(() => { if (strip.isConnected) { setMq(el, text); requestAnimationFrame(phMarquee); } });
      }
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
      const setVol = (v, save) => { v = Math.min(1, Math.max(0, +v)); if (!isFinite(v)) return; audio.volume = v; video.volume = v; if (mk) { try { mk.volume = v; } catch (e) {} }
        volIn.value = String(v); volIn.style.setProperty('--v', (v * 100) + '%'); volBtn.className = volBtn.className.replace(/\blv\d\b/, '') + ' lv' + (v === 0 ? 0 : v < .5 ? 1 : 2);
        if (save) { try { localStorage.setItem(PFX + 'volume', String(v)); } catch (e) {} } };
      try { const v = localStorage.getItem(PFX + 'volume'); setVol(v != null && !phone.matches ? +v : audio.volume, false); } catch (e) { setVol(audio.volume, false); }
      const paintMute = () => { const m = audio.volume === 0; volBtn.setAttribute('aria-label', m ? 'Unmute' : 'Mute'); volBtn.setAttribute('aria-pressed', String(m)); };
      volIn.addEventListener('input', () => { setVol(volIn.value, true); paintMute(); });
      // The capsule rises above the bar, or opens below it when the bar is near the top of the screen.
      const volSide = () => volW.classList.toggle('is-below', mini.getBoundingClientRect().top < 185);
      volW.addEventListener('pointerenter', volSide); volW.addEventListener('focusin', volSide);
      // A click on the speaker mutes; another brings back the level it had (the saved one, the saved volume, stays as it was).
      let volBack = 0;
      volBtn.addEventListener('click', e => { if (audio.volume > 0) { volBack = audio.volume; setVol(0, false); }
        else { let v = volBack; if (!(v > 0)) { try { v = +localStorage.getItem(PFX + 'volume'); } catch (err) {} } setVol(v > 0 ? v : 1, true); }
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
      try { const sw = +localStorage.getItem(PFX + 'bar-width-2'); setBW(sw >= BWMIN ? clampW(sw) : clampW(BW0)); } catch (e) { setBW(clampW(BW0)); }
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
        try { localStorage.setItem(PFX + 'bar-width-2', String(mini.offsetWidth)); } catch (err) {}
        if (was.placed) { const r = mini.getBoundingClientRect(); place(r.left, r.top); } };
      window.addEventListener('pointerup', endResize); window.addEventListener('pointercancel', endResize);
      mini.addEventListener('click', e => { if (resized) { e.stopPropagation(); e.preventDefault(); resized = false; } }, true);
      // The bar's own close: next time it starts at full size at the bottom centre again (the big player's close keeps it as it was).
      const resetBar = () => { try { localStorage.removeItem(PFX + 'bar-width-2'); } catch (e) {}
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
      API.addArtPlay = addArtPlay;
      const firstRow = async b => { const card = b.closest('.playlist-card'), entry = b.closest('.credit-entry');
        if (card) { const tg = card.querySelector('.pl-tracks-toggle'); if (!tg) return null; if (tg.getAttribute('aria-expanded') !== 'true') tg.click();
          for (let k = 0; k < 40 && !card.querySelector('.pl-tracklist li .tp'); k++) await new Promise(r => setTimeout(r, 100));
          return card.querySelector('.pl-tracklist li .tp')?.closest('li') || null; }
        const ap = entry && entry.querySelector('.ce-aptik:not([hidden])');
        if (!ap) { const own = entry && entry.querySelector('.ce-previews li .tp'); return own ? own.closest('li') : null; }   // a card entry: its own tracks
        const find = () => { const own = entry.querySelector('.ce-previews li .tp'); if (own) return own.closest('li');
          const ol = ap.dataset.album && findAlbumOl(ap.dataset.album, !!ap.dataset.only); const t = ol && ol.querySelector('li .tp'); return t ? t.closest('li') : null; };
        let li = null; for (let k = 0; k < 40 && !li; k++) { li = find(); if (!li) await new Promise(r => setTimeout(r, 100)); } return li; };
      const artList = b => (b._ol && b._ol.isConnected) ? b._ol : (b.closest('.credit-entry')?.querySelector('.ce-previews') || null);
      const paintArtPlay = () => document.querySelectorAll('.art-play-btn').forEach(b => { const ol = artList(b), on = !!cur && !shownPaused() && !!ol && cur.closest('ol') === ol;
        b.classList.toggle('is-playing', on); b.setAttribute('aria-label', on ? 'Pause' : 'Play'); });
      document.addEventListener('click', async e => { const b = e.target.closest('.art-play-btn'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const ol = artList(b); if (ol && cur && cur.closest('ol') === ol) { toggle(); return; }   // this list is on: play / pause
        const li = await firstRow(b); if (!li) return; b._ol = li.closest('ol'); play(li); }, true);
      onAudio('play', paintArtPlay); onAudio('pause', paintArtPlay);
      // Big and small: the mini player's expand arrows open the pop-out (this page in its own window, ?popout) at this
      // track; the pop-out borrows this page's audio, so the music carries straight on. Its Small player (or closing its
      // window) hands the track back here at the same moment (API.player.takeBack), and the mini player comes back.
      const specOf = li => { const ol = li.closest('ol'), card = li.closest('.playlist-card');
        if (ol && ol.dataset.video) { const inf = rowInfo(li), art = artOf(li), E = encodeURIComponent, ent = li.closest('.credit-entry'), key = 'video=' + E(ol.dataset.video);
          return { key, q: key + (ent && ent.id ? '&entry=' + E(ent.id) : '') + '&title=' + E(inf.list || inf.track) + '&name=' + E(inf.track) + '&artist=' + E(inf.artist || '') + (art ? '&cover=' + E(art) : ''), i: 0, spec: { video: ol.dataset.video, entry: (ent && ent.id) || undefined } }; }
        if (ol && ol.dataset.audio) { const inf = rowInfo(li), art = artOf(li), E = encodeURIComponent, key = 'audio=' + E(ol.dataset.audio);   // a song hosted here
          return { key, q: key + '&title=' + E(inf.list || inf.track) + '&name=' + E(inf.track) + '&artist=' + E(inf.artist || '') + (art ? '&cover=' + E(art) : ''), i: 0, spec: { audio: ol.dataset.audio } }; }
        if (ol && ol.dataset.album) { const al = P && P.albums[ol.dataset.album];
          const i = ol.dataset.only && al ? al.tracks.findIndex(t => t.name === ol.dataset.only) : [...ol.children].indexOf(li), ent = ol.dataset.only && li.closest('.credit-entry');
          if (ent && ent.id) return { q: 'album=' + encodeURIComponent(ol.dataset.album) + '&entry=' + encodeURIComponent(ent.id), i, spec: { album: ol.dataset.album, entry: ent.id } };   /* a film's one song: its own entry (its poster, its links) */
          return { q: 'album=' + encodeURIComponent(ol.dataset.album), i, spec: { album: ol.dataset.album } }; }
        const tg = card && card.querySelector('.pl-tracks-toggle'); return tg ? { q: 'pl=' + encodeURIComponent(tg.dataset.tracks), i: [...ol.children].indexOf(li), spec: { pl: tg.dataset.tracks } } : null; };
      // The pop-out: the small player steps aside while it's open; when it hands back with Small player, or its window
      // closes, the small player comes back where it was (bottom centre if it never moved) and this page has its audio again.
      let bigWin = null, bigWatch = 0;
      const backToSmall = () => { clearInterval(bigWatch); bigWin = null; mini.classList.remove('is-big'); if (!mine()) audio._owner = window; msWire(); placeVideo(); paintMini(); };
      const watchBig = () => { mini.classList.add('is-big'); clearInterval(bigWatch); bigWatch = setInterval(() => { if (!bigWin || bigWin.closed) backToSmall(); }, 500); };
      const openBig = () => { if (!cur || POP) return null; if (phone.matches) { openSheet(); return true; }   // phones: the full player slides up in the page
        const sp = specOf(cur); if (!sp) return null;
        const wasPlaying = !shownPaused(), at = pos().t || 0;
        if (curVideo()) { try { video.pause(); } catch (e) {} }
        bigWin = window.open(`${POPOUT}&${sp.q}&i=${sp.i}&t=${at.toFixed(1)}${wasPlaying ? '&play=1' : ''}`, PFX + 'player', 'width=440,height=820');
        if (bigWin) watchBig();
        return bigWin; };
      API.openPopout = openBig;
      // The same track, or load it: the audio (or Apple's player) already on this row carries on as it is, with no
      // restart; otherwise the row loads at moment t, playing or paused. The pop-out and the page both take a track this way.
      const carryOn = (li, t, playing) => {
        if (isVideo(li)) { audio.pause(); if (mk) { try { mk.pause(); } catch (e) {} } const ol = li.closest('ol');
          if (cur && cur !== li) { cur.classList.remove('is-playing'); label(cur, false); } cur = li; showRow(li);
          if (!POP) openVideoDrawer(li.closest('.credit-entry')); attachVideo(ol); placeVideo();
          const seekVideo = () => { if (t > 0) { try { video.currentTime = t; } catch (e) {} tick(); } };
          if (video.readyState >= 1) seekVideo(); else if (t > 0) video.addEventListener('loadedmetadata', () => { if (cur === li) seekVideo(); }, { once: true });
          if (playing) { wantPlay = Date.now() + 8000; video.play().catch(() => { wantPlay = 0; paintMini(); }); } else { wantPlay = 0; video.pause(); }
          li.classList.add('is-playing'); label(li, true); paintMini(); return; }
        const tp = li.querySelector('.tp'), mkOn = !!mk && onApple(li), hosted = !!li.closest('.ce-previews[data-audio]');
        const same = hosted ? (!!tp && audio._srcUrl === abs(tp.dataset.src) && (!audio._endStream || audio._endStreamOwner === AW)) : (mkOn ? !!(mk.nowPlayingItem && String(mk.nowPlayingItem.id) === String(idOf(li))) : !!tp && audio.src === abs(tp.dataset.src));
        if (same) { if (cur && cur !== li) { cur.classList.remove('is-playing'); label(cur, false); } cur = li; if (mkOn) mkOl = li.closest('ol'); else { chain = null; eqSrc = audio._eqSrc || { pieces: [{ start: 0, d: Infinity, urls: [audio.src] }] }; } showRow(li); paintMini(); return; }
        if (playing) play(li); else cue(li);
        if (t > 0 && !mkOn) onAudio('loadedmetadata', () => { if (cur === li) { try { audio.currentTime = t; } catch (e) {} tick(); } }, { once: true }); };
      // Desktop: the cover and the words (at any width), and on the small bar anywhere in its middle, slide up the full
      // player, as a tap on the pill does on the phone; the expand arrows (wider bars) still open the pop-up big player.
      // The drag guard above keeps a move from counting as a click. Phones: the pill's own tap does it.
      const openFull = () => { if (POP) { $s('.ps-in').scrollTo({ top: 0, behavior: 'smooth' }); return; } if (cur && !phone.matches) openBig(); };   /* in the pop-out, the mini player goes back up to the top */
      mini.querySelector('.mp-text').addEventListener('click', openFull);
      mini.querySelector('.mp-art').addEventListener('click', openFull);
      mini.querySelector('.mp-mid').addEventListener('click', e => { if (mini.classList.contains('w-seek') || e.target.closest('.mp-art, .mp-text, button, .mp-seek')) return; openFull(); });
      mini.querySelector('.mp-big').addEventListener('click', openBig);
      // Phones: a reload keeps the pill. What's cued (the list: an album, with its one song if it's a film's; a track
      // hosted here; a playlist), the track's place in it and the position are saved as they change (every couple of
      // seconds while playing, and on a pause, a seek, a new track or leaving the page). Once previews.json is in, the
      // pill comes back on that track, paused at that point: cued, never playing by itself. A real close (the pill's
      // swipe or ×, the full player's ×) or the end of the list forgets it; a list that's gone is dropped quietly.
      const NOW_KEY = PFX + 'now'; let nowSaved = 0, restoring = false;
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
        if (ol.dataset.video) return { video: ol.dataset.video, entry: li.closest('.credit-entry')?.id || '', i };
        if (ol.dataset.audio) return { audio: ol.dataset.audio, i };
        const tg = li.closest('.playlist-card')?.querySelector('.pl-tracks-toggle');
        return tg && tg.dataset.tracks ? { pl: tg.dataset.tracks, i } : tg && tg.dataset.prompt ? { prompt: tg.dataset.prompt, i } : null; };
      function saveNow(force, at) { if (restoring || !phone.matches || !cur) return; const now = Date.now(); if (!force && now - nowSaved < 2000) return; nowSaved = now;
        const k = nowKey(cur); if (!k) return; k.t = Math.round((at != null ? at : pos().t) * 10) / 10; k.at = now; try { localStorage.setItem(NOW_KEY, JSON.stringify(k)); } catch (e) {} }
      function forgetNow() { try { localStorage.removeItem(NOW_KEY); } catch (e) {} }
      onAudio('timeupdate', () => saveNow(false)); onAudio('pause', () => saveNow(true)); onAudio('seeked', () => saveNow(true));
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
        else if (k.video) ol = [...document.querySelectorAll('.ce-previews[data-video]')].find(o => o.dataset.video === k.video && (!k.entry || o.closest('.credit-entry')?.id === k.entry));
        else if (k.audio) ol = [...document.querySelectorAll('.ce-previews[data-audio]')].find(o => o.dataset.audio === k.audio);
        else if (k.pl || k.prompt) { const tg = [...document.querySelectorAll('.pl-tracks-toggle')].find(b => k.pl ? b.dataset.tracks === k.pl : b.dataset.prompt === k.prompt), card = tg && tg.closest('.playlist-card');
          if (card) { if (tg.getAttribute('aria-expanded') !== 'true') tg.click(); for (let n = 0; n < 50 && !card.querySelector('.pl-tracklist li .tp'); n++) await new Promise(r => setTimeout(r, 100)); ol = card.querySelector('.pl-tracklist ol'); } }
        if (cur) return;   // something else started meanwhile
        const li = ol && ol.children[k.i]; if (!li || !li.querySelector('.tp')) { forgetNow(); return; }
        restoring = true; try { cue(li); } finally { restoring = false; }
        const t = +k.t || 0; if (!(t > 0) || mk) return;
        const go = () => { if (cur !== li || audio.currentTime > t - 1) return; try { audio.currentTime = t; } catch (e) {} tick(); };
        go(); onAudio('loadedmetadata', go, { once: true }); }   // before the audio loads it's where it starts; once loaded, it's there
      const findRow = async (spec, i) => { let ol = null;
        if (spec.album && spec.entry) { const e = byId(spec.entry), o = e && findAlbumOl(spec.album, true, e); if (o) return o.querySelector('li .tp') ? o.querySelector('li .tp').closest('li') : null; }
        if (spec.album) ol = findAlbumOl(spec.album, false);
        else if (spec.video) { const e = spec.entry && byId(spec.entry); ol = (e && [...e.querySelectorAll('.ce-previews[data-video]')].find(o => o.dataset.video === spec.video)) || [...document.querySelectorAll('.ce-previews[data-video]')].find(o => o.dataset.video === spec.video) || null; }
        else if (spec.audio) ol = [...document.querySelectorAll('.ce-previews[data-audio]')].find(o => o.dataset.audio === spec.audio) || null;
        else if (spec.pl) { const tg = [...document.querySelectorAll('.pl-tracks-toggle')].find(b => b.dataset.tracks === spec.pl);
          if (tg) { if (tg.getAttribute('aria-expanded') !== 'true') tg.click(); for (let k = 0; k < 40 && !tg.closest('.playlist-card').querySelector('.pl-tracklist li .tp'); k++) await new Promise(r => setTimeout(r, 100)); ol = tg.closest('.playlist-card').querySelector('.pl-tracklist ol'); } }
        const li = ol && ol.children[i]; return li && li.querySelector('.tp') ? li : null; };
      API.miniPlay = async (spec, i, t, how) => {
        const li = await findRow(spec, i); if (!li) return false;
        if (how === 'cue') cue(li); else play(li); if (t) onAudio('loadedmetadata', () => { audio.currentTime = t; }, { once: true });
        paintMini(); return true; };
      // For the pop-out: its state, the audio and Apple Music player it borrows, and the handover both ways.
      API.player = {
        audio, loadMK: () => loadMK(),
        lend: w => { audio._owner = w; try { video.pause(); } catch (e) {} if (!bigWin || bigWin.closed) bigWin = w; watchBig(); },   /* the pop-out has the audio now */
        scheduleTakeBack: (specJson, i, t, playing) => { setTimeout(() => { API.player.takeBack(specJson, i, t, playing); }, 0); },
        takeBack: async (spec, i, t, playing) => { if (typeof spec === 'string') { try { spec = JSON.parse(spec); } catch (e) { spec = null; } } backToSmall(); const li = spec && await findRow(spec, i);   /* Small player, or the pop-out closed: the track comes back here at the same moment */
          if (!li) { if (!cur) { audio.pause(); try { if (mk) mk.pause(); } catch (e) {} } paintMini(); return false; } carryOn(li, t, playing); return true; },
        mkGone: () => { mk = null; mkOl = null; mini.classList.remove('is-full'); paintAppleBtn(); },   /* disconnected in the pop-out */
        state: () => { if (!cur) return null; const sp = specOf(cur), m = activeMedia(), ent = cur.closest('.credit-entry, .playlist-card'); return sp && { key: sp.key || sp.q, index: sp.i, entryId: (ent && ent.id) || '', time: am() ? mk.currentPlaybackTime || 0 : m.currentTime || 0, duration: am() ? mk.currentPlaybackDuration || 1 : m.duration || 30, playing: !isPaused(), full: !!mk }; },
        signIn: how => signIn(how), signedIn: () => !!mk, canSignIn: () => !!(MKC() && MKC().developerToken),
        playAt: (spec, i) => API.miniPlay(spec, i, 0),
        cueAt: (spec, i) => API.miniPlay(spec, i, 0, 'cue'),   // load it, paused, and show the small player
        backToSmall: () => backToSmall(),
        toggle: () => toggle(), next: () => step(1), prev: () => step(-1),
        seek: t => { seek(t); },
        // Captures the active entry and absolute playback position (delegating to the desktop pop-out when it owns
        // playback, and preserving track identity for resume()). Pauses local playback only when active.
        captureAndPause: entryId => {
          const remote = lentTo();
          if (remote && remote[NS] && remote[NS].player && typeof remote[NS].player.captureAndPause === 'function') {
            return remote[NS].player.captureAndPause(entryId);
          }
          const capturedLi = cur;
          const own = capturedLi && capturedLi.closest('.credit-entry, .playlist-card');
          const id = entryId || (own && own.id) || null;
          const activeHere = !!(capturedLi && (!id || inEntry(capturedLi, id) || (own && own.dataset && own.dataset.shareWork === id)));
          const capCtx = activeHere ? handoffCtx(capturedLi) : null;
          let positionMs = 0;
          let wasPlaying = false;
          if (activeHere) {
            if (am()) {
              positionMs = Math.max(0, Math.round((mk.currentPlaybackTime || 0) * 1000));
              wasPlaying = !isPaused();
              if (wasPlaying) { try { mk.pause(); } catch (e) {} }
            } else {
              const m = activeMedia();
              const segOffset = (!curVideo() && chain && chain.segs && chain.segs[chain.i]) ? chain.segs[chain.i].start : 0;
              positionMs = Math.max(0, Math.round((segOffset + (m.currentTime || 0)) * 1000));
              wasPlaying = !m.paused;
              if (wasPlaying) { try { m.pause(); } catch (e) {} }
            }
            paintMini();
            paintPlayNow();
          }
          return {
            active: activeHere,
            entryId: (capCtx && capCtx.entryId) || id,
            workId: (capCtx && capCtx.workId) || id,
            trackId: (capCtx && capCtx.trackId) || '',
            trackIndex: capCtx ? capCtx.trackIndex : 0,
            title: (capCtx && capCtx.title) || '',
            artist: (capCtx && capCtx.artist) || '',
            positionMs,
            wasPlaying,
            owner: POP ? 'popout' : 'inline',
            resume: () => {
              if (!activeHere || !wasPlaying || cur !== capturedLi) return;
              if (am()) { try { mk.play(); } catch (e) {} }
              else { try { activeMedia().play().catch(() => {}); } catch (e) {} }
              paintMini();
              paintPlayNow();
            },
          };
        },
      };
      // The pop-out opens: the row named in its address (album, playlist or song hosted here, i, and t and play for when
      // it can't take the site's audio as it is), the site's Apple Music connection, then the player, open and white.
      async function popoutOpen() { const q = new URLSearchParams(location.search), i = +(q.get('i') || 0), t = +(q.get('t') || 0), go = q.get('play') === '1';
        const spec = q.get('video') ? { video: q.get('video'), entry: q.get('entry') || undefined } : q.get('album') ? { album: q.get('album'), entry: q.get('entry') || undefined } : q.get('pl') ? { pl: q.get('pl') } : q.get('audio') ? { audio: q.get('audio') } : null;
        const h = hostWin(); if (h && h[NS].player.signedIn()) { try { await signIn('silent'); } catch (e) {} }
        const li = spec && await findRow(spec, i); if (!li) return;
        const st = h && h[NS].player.state(), sp = specOf(li); if (h) h[NS].player.lend(window);
        if (st && sp && st.key === (sp.key || sp.q) && st.index === sp.i) carryOn(li, st.time, st.playing); else carryOn(li, t, go);
        const inf = rowInfo(li); document.title = (inf.list || inf.track) + ' · Player';
        openSheet(); }
      if (POP) {
        // Small player: the track goes back to the site's mini player at this moment and the window closes. Closing the
        // window does the same. Opened on its own (no site behind it), Small player opens the site here instead.
        let handed = false;
        const handBack = () => { if (handed) return null; const h = hostWin(); if (!h) return null; handed = true;
          const sp = cur && specOf(cur), playing = !!cur && !isPaused(), t = cur ? pos().t : 0; if (curVideo()) { try { video.pause(); } catch (e) {} } dropListeners();
          const specJson = sp && sp.spec ? JSON.stringify(sp.spec) : null, idx = sp ? sp.i : -1;
          try { h[NS].player.scheduleTakeBack(specJson, idx, t, playing); } catch (e) {} return h; };
        psFloat.querySelector('.pp-small').addEventListener('click', () => { const h = handBack(); if (h) { try { h.focus(); } catch (e) {} setTimeout(() => window.close(), 50); return; }
          location.href = './#' + (cur && cur.closest('.playlist-card') ? 'playlists' : 'works'); });
        addEventListener('pagehide', handBack);
        psFloat.querySelector('.pp-acct').addEventListener('click', e => { const b = e.currentTarget; if (b.getAttribute('aria-disabled') === 'true') return; if (mk) signOut(); else signInNow(); });
        // The arrow keys skip (the scrubber, focused, keeps them for seeking); Space plays and pauses (sheetSpace, above).
        document.addEventListener('keydown', e => { if (!sheet.classList.contains('is-open') || document.documentElement.classList.contains('is-pic-open') || modalOpen() || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return; const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (!d || (e.target.closest && e.target.closest('input, textarea, [role="slider"]'))) return; e.preventDefault(); step(d); });
      }
      // The number, the triangle and the track's name are one target: a click on any of them plays or pauses that track.
      // A quicker start: a track starts loading the moment a finger lands on it (before the tap ends), and while one plays
      // the next is fetched quietly, so play and next don't wait on the network.
      const warmed = new Set();
      const warm = li => { const t = li && li.querySelector('.tp'), u = t && t.dataset.src; if (!u || warmed.has(u) || /\.m3u8$/.test(u) || am()) return; warmed.add(u);
        fetch(u, { mode: 'cors', credentials: 'omit' }).catch(() => {}); };   // into the browser's cache (Apple's previews allow it); iPhone Safari ignores preload on idle audio
      /* desktop: start loading a song as the pointer reaches its row or player card, so the click plays at once */
      document.addEventListener('pointerover', e => { if (!e.target.closest || e.pointerType === 'touch') return; const row = e.target.closest('.tp-list li, .ps-queue li'); if (row) { warm(row._row || row); return; }
        const card = e.target.closest('[data-play-now]'); if (card) { const t = firstTpIn(card.dataset.playNow); if (t) warm(t.closest('li')); } }, { passive: true });
      document.addEventListener('pointerdown', e => { const row = e.target.closest && e.target.closest('.tp-list li'); if (row) warm(row);
        const q = e.target.closest && e.target.closest('.ps-queue li'); if (q && q._row) warm(q._row); }, { passive: true, capture: true });
      onAudio('playing', () => { wantPlay = 0; if (cur) { warm(stepFrom(cur, 1)); warm(stepFrom(cur, -1)); } });   /* both neighbours ready, so a swipe either way starts at once */
      onAudio('error', () => { wantPlay = 0; paintMini(); });
      /* touching the pop-up's cover (about to swipe): warm both neighbours now */
      document.addEventListener('pointerdown', e => { if (cur && e.target.closest && e.target.closest('.p-sheet .ps-art')) { warm(stepFrom(cur, 1)); warm(stepFrom(cur, -1)); } }, { passive: true, capture: true });
      document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('.ce-connect')) return; e.preventDefault(); if (API.signInNow) API.signInNow(); });   // the embedded players' Connect: Apple's sign-in, inside the tap
      // Each tap on previous, next or play/pause replays the icon's answer (the push, the pop).
      document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.ps-prev, .ps-next, .ps-pp, .mp-prev, .mp-next, .mp-pp'); if (!b || b.classList.contains('is-end')) return;
        b.classList.remove('is-tap'); void b.offsetWidth; b.classList.add('is-tap'); clearTimeout(b._tapT); b._tapT = setTimeout(() => b.classList.remove('is-tap'), 520); }, true);
      // The whole row plays and pauses (the number, the triangle, the name, the length, the space between); a link in a row keeps its own click.
      document.addEventListener('click', e => { if (e.target.closest('a')) return; const row = e.target.closest('.tp-list li'); const b = row && row.querySelector('.tp'); if (!b) return; e.preventDefault(); e.stopPropagation(); const li = b.closest('li');
        if (li === cur) { toggle(); return; }
        play(li); }, true);
      onAudio('ended', e => { if (chain && chain.i < chain.segs.length - 1) { e.stopImmediatePropagation(); chain.i++; audio.src = chain.base + chain.segs[chain.i].uri; audio.play().catch(() => {}); } }, true);
      onAudio('ended', () => { if (!cur) return; if (repeat === 2) { play(cur); return; } if (!goNext()) { if (POP) cue(rowsOf(cur)[0]); else { stop(); forgetNow(); } } });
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
        const t = firstTpIn(a.dataset.playAlso); if (!t) return; const li = t.closest('li');
        if (cur !== li || isPaused()) play(li); }, true);
      // A play button outside a list (the home page's Hear the cover): plays that entry's first track, or pauses it.
      // A player card (Home, DJ mixes): the cover opens the full player and starts playing (it slides up over the page,
      // on phones and desktop alike); anywhere else on the card plays and pauses.
      // The list button and tucked puller share one drawer toggle implementation; it never starts playback.
      const toggleCardDrawer = trigger => {
        const shell = trigger.closest('.ap-card-shell');
        const card = trigger.closest('.play-card') || (shell && shell.querySelector('.play-card'));
        const wrap = (shell && shell.querySelector('.ce-tray-drawer, .ce-video-drawer, .ce-tl')) || (card && card.nextElementSibling);
        if (!wrap) return;
        const hm = (card && card.querySelector('.hm-list')) || (shell && shell.querySelector('.play-card .hm-list'));
        if (wrap.classList.contains('ce-video-drawer')) {
          const open = wrap.hidden;
          wrap.hidden = !open;
          if (hm) { hm.setAttribute('aria-expanded', String(open)); hm.setAttribute('aria-label', open ? 'Hide video' : 'Show video'); }
          if (!open) stopEntryHoverPreviews(wrap.closest('.ap-video-entry'));
        } else {
          const ol = wrap.querySelector('.ce-previews'); if (!ol) return;
          const open = ol.hidden;
          wrap.hidden = !open; ol.hidden = !open;
          if (hm) { hm.setAttribute('aria-expanded', String(open)); hm.setAttribute('aria-label', open ? 'Hide the tracks' : 'Show the tracks'); }
          if (open) requestAnimationFrame(() => syncTrackCaps(wrap));
        }
        syncPullerFor(wrap);
      };
      document.addEventListener('click', e => { const hit = e.target.closest('.ap-drawer-puller-hit'); if (!hit) return; e.preventDefault(); e.stopPropagation(); toggleCardDrawer(hit); }, true);
      document.addEventListener('click', e => { const btn = e.target.closest('.play-card .hm-list'); if (!btn) return; e.preventDefault(); e.stopPropagation(); toggleCardDrawer(btn); }, true);
      document.addEventListener('keydown', e => { const btn = e.target.closest && e.target.closest('.play-card .hm-list'); if (!btn || btn.tagName === 'BUTTON' || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); e.stopPropagation(); toggleCardDrawer(btn); }, true);
      document.addEventListener('click', e => { const art = e.target.closest('.home-mini .hm-art, .play-card .hm-art'); if (!art) return;
        const b = art.closest('[data-play-now]'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const t = firstTpIn(b.dataset.playNow); if (!t) return;
        if (!(cur && inEntry(cur, b.dataset.playNow))) play(t.closest('li')); else if (isPaused()) toggle();
        if (phone.matches) openSheet(); else openBig(); }, true);
      // A card entry's title: plays it, if it isn't already on, and opens the player: the pop-up big player
      // on desktop, the full player on phones.
      document.addEventListener('click', e => { const a = e.target.closest('[data-play-open]'); if (!a) return; e.preventDefault(); e.stopPropagation();
        const id = a.dataset.playOpen, t = firstTpIn(id); if (!t) return;
        if (!(cur && inEntry(cur, id))) play(t.closest('li')); else if (isPaused()) toggle();
        if (phone.matches) openSheet(); else openBig(); }, true);
      document.addEventListener('click', e => { if (e.target.closest('.hm-phone')) return; const b = e.target.closest('[data-play-now]'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const t = firstTpIn(b.dataset.playNow); if (!t) return; const li = t.closest('li');
        if (cur && inEntry(cur, b.dataset.playNow)) toggle(); else play(li); });
      const paintPlayNow = () => document.querySelectorAll('[data-play-now]').forEach(b => {
        const here = !!cur && inEntry(cur, b.dataset.playNow), on = here && !shownPaused();
        b.classList.toggle('is-playing', on);
        if (on) stopAllHoverPreviews();
        syncCardCue(b, on);
        const titleEl = b.querySelector('.hm-title');
        const name = (b.dataset.playTitle || (titleEl && titleEl.textContent) || 'the cover').trim();
        const labelText = (on ? 'Pause ' : 'Play ') + name;
        const mainBtn = b.querySelector('.hm-main');
        if (mainBtn) mainBtn.setAttribute('aria-label', labelText);
        else if (b.tagName === 'BUTTON') b.setAttribute('aria-label', labelText);
        const ppBtn = b.querySelector('button.hm-pp');
        if (ppBtn) ppBtn.setAttribute('aria-label', labelText);
        const im = b.querySelector('.hm-art img');
        if (im && (im.dataset.baseArt || (here && cur.dataset.art))) {
          if (!im.dataset.baseArt) im.dataset.baseArt = im.getAttribute('src') || '';
          const want = (here && cur.dataset.art) || im.dataset.baseArt;
          if (want && im.getAttribute('src') !== want) im.src = want;
        }
      });
      onAudio('play', paintPlayNow); onAudio('pause', paintPlayNow); onAudio('emptied', paintPlayNow);
      API.paintPlayButtons = () => { paintPlayNow(); paintArtPlay(); };   /* paintMini calls this, so every play button changes on the click, together */
      // "Hear the cover" and the like: open it in Aptik Music, the small player, right here (no leaving the page).
      document.addEventListener('click', e => { const b = e.target.closest('[data-play-entry]'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const t = firstTpIn(b.dataset.playEntry); if (t) cue(t.closest('li')); }, true);
      // Aptik Music (Works: albums, DJ mixes, films): open the entry's track list, then the small player paused on its first track.
      document.addEventListener('click', async e => { const b = e.target.closest('.ce-aptik'); if (!b) return; e.preventDefault(); e.stopPropagation();
        // The entry's own list, else that album's list elsewhere on the page (a cover in Design plays its Discography
        // album). DJ mixes keep their Tracklist closed: the small player loads, paused.
        const entry = b.closest('.credit-entry');
        const find = () => { const own = entry && entry.querySelector('.ce-previews li .tp'); if (own) return own.closest('li');
          const ol = b.dataset.album && findAlbumOl(b.dataset.album, !!b.dataset.only); const t = ol && ol.querySelector('li .tp'); return t ? t.closest('li') : null; };
        let li = null; for (let k = 0; k < 40 && !li; k++) { li = find(); if (!li) await new Promise(r => setTimeout(r, 100)); }
        if (li) cue(li); }, true);
      // Aptik Music (playlists): open the tracklist, then the small player paused on its first track.
      document.addEventListener('click', async e => { const b = e.target.closest('.pl-web'); if (!b) return; e.preventDefault(); e.stopPropagation();
        const card = b.closest('.playlist-card'), tg = card && card.querySelector('.pl-tracks-toggle'); if (!tg) return;
        if (tg.getAttribute('aria-expanded') !== 'true') tg.click();
        for (let k = 0; k < 40 && !card.querySelector('.pl-tracklist li .tp'); k++) await new Promise(r => setTimeout(r, 100));
        const li = card.querySelector('.pl-tracklist li .tp')?.closest('li'); if (li) cue(li); }, true);
    return API;
  }
  // The mark beside Apple Music in the ⋯ menu: a music note in a rounded square, drawn here (not Apple's icon).
  const AM_ICON = '<svg class="am-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.4" y="2.4" width="19.2" height="19.2" rx="5.2" fill="none" stroke="currentColor" stroke-width="1.7"/><g transform="translate(5.6 5.4) scale(.54)"><path d="M18.6 3.4v11.4a3.1 3.1 0 1 1-1.7-2.8V7.5l-7.5 1.6v8.2a3.1 3.1 0 1 1-1.7-2.8V5.8c0-.6.4-1 .9-1.1l8.9-1.9c.6-.1 1.1.3 1.1.6z" fill="currentColor"/></g></svg>';
  root.AptikPlayer = { mount, version: "dev" };
})(typeof window !== 'undefined' ? window : globalThis);
