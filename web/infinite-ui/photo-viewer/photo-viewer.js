// Photo viewer (Infinite UI). MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
// Synced from the source site's index.html at commit 90ae0b8: the pictures() block, unchanged except that the site's own names became generic and the site-specific orb button was omitted (see AGENTS.md). It runs inside the site's page script.
// It needs from the host page:
// - links to pictures: a.pic-link with data-pic (the full picture), data-caption ("Title · detail · detail"),
//   data-alt, optional data-note, optional data-lbl (museum label JSON), data-gallery="<set name>" and data-index;
//   a cover that opens a set carries data-gallery-start="<set name>"; a video item carries data-motion (and
//   data-controls="1" for sound and the control bar); an inline video expand link carries .ce-video-open;
// - pages as [data-page="<route>"] and window.SITE.nav, the menu order ([{ id, label }]), for the ∞ mode;
// - lucide(name): the site's helper that returns an icon's SVG (infinity, gallery-horizontal, sun, moon);
// - PIC_HOST (defined inside): the entry selectors a picture belongs to; change it to your own entries;
// - optional hooks it calls when present: window.SITE_API.holdSnap(ms), window.SITE_API.openShared(el),
//   window.SITE_API.cueTrack(li), and window.SITE_API.player (for borrowing/returning a live video.ap-video).
// It sets: html.is-pic-open and --sb (the scrollbar width) while open; localStorage viewer-mode-2 (standard or
// continuous). It hands back on window.SITE_API: viewerShareTarget(), openShared(el), openTrack(id, n), openPicture(id, n),
// openCoverOf(el, src). openShared and openTrack belong to the site (Read more, folds, the player); keep or replace them.
// Styles: photo-viewer.css. Read SKILL.md in this folder before adapting it.

    (function pictures() {
      const box = document.createElement('div');
      box.className = 'pic-view'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
      box.innerHTML = '<figure><div class="pv-stage"><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt=""><video muted loop playsinline></video><button type="button" class="pv-vplay" aria-label="Play" hidden><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 4.7v14.6c0 1 1.1 1.6 1.9 1.1l11.4-7.3c.8-.5.8-1.7 0-2.2L9.1 3.6c-.8-.5-1.9.1-1.9 1.1z"/></svg><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.4" height="15" rx="1.4"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1.4"/></svg></button><img class="pv-adj pv-adj-prev" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" aria-hidden="true"><img class="pv-adj pv-adj-next" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" aria-hidden="true">'
        + '<button class="pv-nav pv-prev" type="button" aria-label="Previous photo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg><span class="pv-xc"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></span></button>'
        + '<button class="pv-nav pv-next" type="button" aria-label="Next photo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg><span class="pv-xc"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></span></button>'
        + '</div>'
        + '<div class="pv-vbar" hidden>'
        + '<button type="button" class="pv-vbtn pv-vpp" aria-label="Play"><svg class="i-play" viewBox="0 0 24 24"><path d="M7.2 4.7v14.6c0 1 1.1 1.6 1.9 1.1l11.4-7.3c.8-.5.8-1.7 0-2.2L9.1 3.6c-.8-.5-1.9.1-1.9 1.1z"/></svg><svg class="i-pause" viewBox="0 0 24 24"><rect x="6" y="4.5" width="4.4" height="15" rx="1.4"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1.4"/></svg></button>'
        + '<div class="pv-vseek"><span class="pv-vtime pv-vel">0:00</span><div class="pv-vtrack" role="slider" tabindex="0" aria-label="Video position" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><b><i></i></b></div><span class="pv-vtime pv-vrem">-:--</span></div>'
        + '<div class="pv-vvol-wrap"><button type="button" class="pv-vbtn pv-vmute" aria-label="Mute"><svg viewBox="0 0 24 24"><path d="M3.5 9.4c0-.6.4-1 1-1h2.6l4-3.4c.6-.5 1.6-.1 1.6.8v12.4c0 .9-1 1.3-1.6.8l-4-3.4H4.5c-.6 0-1-.4-1-1z"/><path class="w1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M15.6 9.2c1.4 1.6 1.4 4 0 5.6"/><path class="w2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M18.4 6.6c2.8 3 2.8 7.8 0 10.8"/><path class="mute" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M16 9.6l4.8 4.8M20.8 9.6L16 14.4"/></svg></button><input class="pv-vvol" type="range" min="0" max="1" step="0.02" value="1" aria-label="Volume"></div>'
        + '<button type="button" class="pv-vbtn pv-vfs" aria-label="Fullscreen"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-6.6 6.6M10 20H4v-6M4 20l6.6-6.6"/></svg></button>'
        + '</div>'
        + '<figcaption><span class="pv-title"></span><span class="pv-meta"><span class="pv-cap"></span><span class="pv-count"></span></span>'
        + '<div class="pv-pager" role="group"><button type="button" class="pv-pp" aria-label="Previous photo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></button><div class="pv-dots"><div class="pv-strip"></div></div><button type="button" class="pv-pn" aria-label="Next photo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button></div></figcaption></figure>'
        + '<div class="pv-modes" role="group" aria-label="How the viewer steps"><button type="button" class="pv-mode" data-mode="continuous" aria-label="Browse images across the whole site" aria-describedby="pv-tip-all">' + lucide('infinity') + '</button><button type="button" class="pv-mode" data-mode="standard" aria-label="Browse images in this gallery only" aria-describedby="pv-tip-one">' + lucide('gallery-horizontal') + '</button>'
          + '<span class="pv-tip" id="pv-tip-all" role="tooltip" data-for="continuous">Browse images across the whole site</span><span class="pv-tip" id="pv-tip-one" role="tooltip" data-for="standard">Browse images in this gallery only</span></div>'
        + '<span class="pv-end" aria-hidden="true"><span class="pv-xc"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></span></span>'
        + '<button class="pv-theme" type="button"><span class="pv-sun">' + lucide('sun') + '</span><span class="pv-moon">' + lucide('moon') + '</span></button>';
      document.body.append(box);
      const img = box.querySelector('img'), vid = box.querySelector('video'), cap = box.querySelector('.pv-cap'), count = box.querySelector('.pv-count'), ttl = box.querySelector('.pv-title');
      // A new picture stays hidden until it's decoded, then fades in, so the previous one never flashes first (Safari
      // keeps painting the old image until the new one is ready). Rapid changes: only the latest one shows.
      let picToken = 0;
      const putPic = (src, alt, instant) => {
        const t = ++picToken;
        img.alt = alt || '';
        if (img.getAttribute('src') === src && img.complete && img.naturalWidth) { img.classList.remove('is-loading'); return; }
        if (!instant) img.classList.add('is-loading');
        img.src = src;
        if (img.complete && img.naturalWidth) { img.classList.remove('is-loading'); return; }
        const done = () => { if (t === picToken) img.classList.remove('is-loading'); };
        img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true });
        if (img.decode) img.decode().then(done, () => {});
        setTimeout(done, 4000);   // never leave it hidden
      };
      vid.addEventListener('loadeddata', () => vid.classList.remove('is-loading'));
      // The caption's first part is the title, on its own line; the rest (place, date, credit, kind) sits below it.
      /* A museum-label caption (a photo with label: true): the artist, then the title in italics and the year, the place,
         what it is; then the note, apart and quieter. Left-aligned, starting at the picture's left edge. */
      const esc1 = t => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const dot = s => { s = String(s || '').trim(); return !s ? '' : /[.!?…]$/.test(s) ? s : s + '.'; };
      const setLabel = (L, note) => {
        if (L.artist) ttl.textContent = L.artist;
        else ttl.innerHTML = L.title ? `<i>${esc1(L.title)}</i>${L.after ? esc1(L.after) : ''}` : '';
        box.classList.add('is-label');
        const descLine = dot([L.selfie ? 'Self-portrait' : '', L.desc].filter(Boolean).map(s => s.replace(/\.+$/, '')).join('. '));
        const whoLine = dot(L.who), noteLine = dot(note);
        const noteHtml = noteLine ? (L.link && L.link.text && /^https:\/\//.test(L.link.href || '') ? esc1(noteLine).replace(esc1(L.link.text), `<a href="${esc1(L.link.href).replace(/"/g, '&quot;')}" target="_blank" rel="noopener">${esc1(L.link.text)}</a>`) : esc1(noteLine)).replace(/\n/g, '<br>') : '';
        cap.innerHTML = [L.artist && L.title ? `<span class="pv-line pv-work"><i>${esc1(L.title)}</i>${L.after ? esc1(L.after) : ''}${L.year ? `, ${esc1(L.year)}` : ''}</span>` : (!L.artist && L.year ? `<span class="pv-line">${esc1(L.year)}</span>` : ''), L.place ? `<span class="pv-line">${esc1(L.place)}</span>` : '', ...String(L.medium || '').split('\n').filter(Boolean).map(m => `<span class="pv-line">${esc1(m)}</span>`)].join('')
          + (descLine || whoLine || noteLine ? `<span class="pv-line pv-note">${descLine ? `<span class="pv-who">${esc1(descLine)}</span>` : ''}${whoLine ? `<span class="pv-who">${esc1(whoLine)}</span>` : ''}${noteHtml}</span>` : '');   /* who is in it, then the note (with its link), in the quieter note area */
        requestAnimationFrame(alignLabel); setTimeout(alignLabel, 420); };   /* again once the opening animation has settled the picture */
      const fitTall = () => { const f = box.querySelector('figure'); if (!f) return; box.classList.remove('is-tall');
        const copy = (box.querySelector('figcaption') || {}).textContent.trim();   /* any picture with a caption/label scrolls when too tall to clear top dots and bottom controls */
        if (copy && f.scrollHeight > box.clientHeight - 132) box.classList.add('is-tall'); };   /* too tall to fit with top/bottom clearance: top aligned and scrolls; else centred as always */
      const alignLabel = () => { const fc = box.querySelector('figcaption'), m = img.hidden ? curVid() : img; if (!fc) return; fitTall(); if (!box.classList.contains('is-label')) { fc.style.width = fc.style.marginLeft = fc.style.marginRight = fc.style.alignSelf = ''; return; }
        fc.style.alignSelf = 'flex-start'; fc.style.marginRight = 'auto'; fc.style.marginLeft = '0px';   /* anchored left, then moved to the picture's edge */
        const r = m.getBoundingClientRect(), pr = fc.getBoundingClientRect(); if (!r.width) return;
        const EDGE = 20, vw = window.innerWidth, left = Math.max(r.left, EDGE);   /* never closer than 20px to the screen's edge (a phone's picture runs edge to edge) */
        const w = vw < 600 ? vw - 2 * EDGE : Math.max(300, r.width);   /* phones: the width between the margins; wider: the picture's full width (at least 300px) */
        fc.style.width = Math.round(Math.min(w, vw - left - EDGE)) + 'px'; fc.style.marginLeft = Math.round(left - pr.left) + 'px'; fitTall(); };   /* at the picture's left edge; then, with the label's real height, whether it needs to scroll */
      window.addEventListener('resize', () => { if (box.classList.contains('is-label')) alignLabel(); else fitTall(); }, { passive: true });
      img.addEventListener('load', () => { if (box.classList.contains('is-label')) alignLabel(); else fitTall(); });
      const setCaptionPlain = (text, note) => { box.classList.remove('is-label'); alignLabel(); const parts = (text || '').split(' · '); ttl.textContent = parts[0] || ''; cap.innerHTML = parts.slice(1).map(p => `<span class="pv-line${/^(?:[^“”·]{1,16}: )?“.*”$/.test(p) ? ' pv-quote' : ''}">${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`).join('') + (note ? `<span class="pv-line pv-note">${note.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</span>` : ''); requestAnimationFrame(fitTall); setTimeout(fitTall, 420);   /* the note last, apart; a line in quotes (a work's epigraph, or a line of dialogue: Me: “…”) in serif italic */ };
      const setCaption = (text, note, lbl) => { const f = box.querySelector('figure'); if (f) f.scrollTop = 0; let L = null; try { L = lbl ? JSON.parse(lbl) : null; } catch (e) {} if (L) setLabel(L, note); else setCaptionPlain(text, note); };
      let last = null, set = [], at = 0, byKey = false, curA = null;   // curA: the picture showing now   // byKey: opened from the keyboard (focus goes back on close)
      // Two ways to step (icons beside the sun/moon, remembered): Standard (the default) and Continuous, which runs through every gallery on
      // the page in page order, and closing takes you to where the last photo you saw lives; Standard keeps to the one
      // gallery and, past its last photo, moves on to the next section (desktop).
      let mode = (() => { try { return localStorage.getItem('viewer-mode-2') || 'standard'; } catch (e) { return 'standard'; } })();   // -2: earlier choices start over at the new default
      const uniq = list => list.filter((x, i, all) => all.findIndex(y => y.dataset.pic === x.dataset.pic) === i);
      // Continuous: every picture on the page, in page order: gallery photos, single covers (Discography, Design,
      // Playlists), inline pictures. Each picture once; a cover that opens a gallery stands aside for that gallery's photos.
      // ∞: every picture on the whole site, page by page in the menu's order (Home, Words, Works, Tech, Playlists,
      // Profile), each once, starting from the one you opened.
      const sitePages = () => { const order = window.SITE.nav.map(n => n.id);
        return [...document.querySelectorAll('[data-page]')].filter(p => !/^(A|BUTTON)$/.test(p.tagName) && !p.parentElement.closest('[data-page]') && order.includes(p.dataset.page))
          .filter((p, i, all) => all.findIndex(q => q.dataset.page === p.dataset.page) === i).sort((x, y) => order.indexOf(x.dataset.page) - order.indexOf(y.dataset.page)); };
      const pageSet = a => {
        const all = sitePages().flatMap(page => [...page.querySelectorAll('a.pic-link')]).filter(x => !x.closest('.pic-view') && !x.dataset.galleryStart && x.dataset.pic);
        // Photography has two views of the same photos: only the one showing counts.
        const shown = all.filter(x => { const sec = x.closest('.ph-section'); if (!sec) return true; const grid = !!x.closest('.ph-grid'); return (sec.dataset.phView || 'grid') !== 'list' ? grid : !grid; });
        const list = uniq(shown);
        const me = list.find(x => x.dataset.pic === a.dataset.pic);   // the same picture under another link counts as this one
        return me ? list.map(x => x === me ? a : x) : list;
      };
      const gallerySet = (a, m = mode) => {
        if (a.classList.contains('ce-video-open')) return [];
        if (m === 'continuous') { const list = pageSet(a); if (list.length > 1) return list; }
        if (!a.dataset.gallery) return [];
        const page = a.closest('[data-page]') || document;
        const g = uniq([...page.querySelectorAll(`a.pic-link[data-gallery="${a.dataset.gallery}"]`)].filter(x => !x.closest('.pic-view')));
        return g.every(x => x.dataset.index != null) ? g.sort((x, y) => x.dataset.index - y.dataset.index) : g;   // its own order, e.g. photos before press
      };
      // Where a photo lives on the page: the photo itself, or (when its gallery is tucked away) the entry that holds it.
      // A link to one picture in its gallery: #page/<entry id>/<n> opens the gallery at its nth picture (Highlight to
      // share uses it for text selected in the viewer; the router opens it).
      const PIC_HOST = '.credit-entry[id], .tech-card, .playlist-card[id], #profile-photos, .index-list li[id], .chapter[id], #home-col-3, .credit-section[id]';
      const picsIn = host => uniq([...host.querySelectorAll('a.pic-link')].filter(x => x.dataset.pic && !x.dataset.galleryStart && !x.closest('.pic-view')));
      const hostFor = idEl => idEl.closest(PIC_HOST) || idEl;
      window.SITE_API.viewerShareTarget = () => {
        if (!box.classList.contains('is-on') || !curA) return null;
        const page = curA.closest('[data-page]'), h = curA.closest(PIC_HOST); if (!page || !h) return null;
        const idEl = h.id ? h : h.querySelector('[id]'); if (!idEl) return null;
        const list = picsIn(hostFor(idEl)), n = list.findIndex(x => x.dataset.pic === curA.dataset.pic) + 1; if (!n) return null;
        const title = curA.dataset.caption?.split(' · ')[0] || ttl.textContent || 'Picture';
        return { page: page.dataset.page, id: idEl.id + '/' + n, photoSrc: curA.dataset.pic, label: title + (list.length > 1 ? ` · ${n} of ${list.length}` : '') };
      };
      // A shared link opens everything in the entry it lands on: Read more, Project notes, the tracklist.
      window.SITE_API.openShared = el => {
        const box = el.closest('.credit-entry, .tech-card, .playlist-card, .index-list li, .chapter, #home-col-3'); if (!box) return;   // a whole section stays as it is
        box.querySelectorAll('.ce-more-toggle[aria-expanded="false"]').forEach(b => { if (!b.closest('.ce-tl')) b.click(); });   // DJ mixes' Tracklists stay closed
        box.querySelectorAll('.fold').forEach(f => { const t = f.querySelector('.fold-toggle'), body = f.querySelector('.fold-body'); if (t && body && body.hidden) { t.setAttribute('aria-expanded', 'true'); t.dataset.pinned = '1'; body.hidden = false; } });
        box.querySelectorAll('.pl-tracks-toggle[aria-expanded="false"]').forEach(b => b.click());
      };
      window.SITE_API.openTrack = async (id, n) => {
        const box = document.getElementById(id); if (!box) return false; window.SITE_API.openShared(box);
        let li = null; for (let k = 0; k < 50 && !li; k++) { const ol = box.querySelector('.tp-list'); li = ol && ol.children[n - 1] && ol.children[n - 1].querySelector('.tp') ? ol.children[n - 1] : null; if (!li) await new Promise(r => setTimeout(r, 100)); }
        if (!li) return false; if (li.offsetParent) li.scrollIntoView({ block: 'center' }); else box.scrollIntoView({ block: 'start' }); li.classList.add('is-target'); setTimeout(() => li.classList.remove('is-target'), 9000);   // a DJ mix keeps its tracks out of sight: land on the mix
        if (window.SITE_API.cueTrack) window.SITE_API.cueTrack(li); return true; };
      // The small player's cover, clicked: that entry's cover, large, in this viewer (the picture the bar shows, else the entry's first).
      window.SITE_API.openCoverOf = (el, src) => { const h = el && el.closest(PIC_HOST); if (!h) return false; const list = picsIn(h); if (!list.length && !src) return false;
        const file = u => String(u || '').split('?')[0].split('/').pop();
        const a = list.find(x => src && (file(x.dataset.pic) === file(src) || file(x.getAttribute('href')) === file(src)));
        if (a) { a.click(); return true; }
        if (!src) { list[0].click(); return true; }
        // The cover the bar shows isn't one of the entry's pictures (a DJ mix's Apple artwork): show it on its own.
        const t = h.querySelector('.ce-title, .pl-title, h3'), name = t ? t.textContent.trim() : '';
        const tmp = document.createElement('a'); tmp.className = 'pic-link'; tmp.hidden = true; tmp.href = src; tmp.dataset.pic = src;
        tmp.dataset.caption = name ? name + ' · Cover art' : 'Cover art'; tmp.dataset.alt = tmp.dataset.caption; h.appendChild(tmp); tmp.click(); tmp.remove(); return true; };
      window.SITE_API.openPicture = (id, n) => { const idEl = document.getElementById(id); if (!idEl) return false; const a = picsIn(hostFor(idEl))[n - 1]; if (!a) return false; a.click(); return true; };
      const placeOf = el => { let n = el; while (n && n !== document.body && !n.offsetParent) n = n.parentElement; return n && n !== document.body ? n : null; };
      const goToPlace = el => {
        // A picture from another page (∞ runs across the site): go to that page, then to the picture.
        const pg = el.closest('[data-page]');
        if (pg && !pg.classList.contains('is-active')) { if (window.SITE_API && window.SITE_API.holdSnap) window.SITE_API.holdSnap(2500);
          window.addEventListener('hashchange', () => setTimeout(() => { const n = placeOf(el); if (n) n.scrollIntoView({ block: 'center' }); }, 120), { once: true });
          location.hash = '#' + pg.dataset.page; return; }
        const n = placeOf(el); if (!n) return; const r = n.getBoundingClientRect(), barH = (document.querySelector('.topbar') || {}).offsetHeight || 0;
        if (r.top >= barH && r.bottom <= window.innerHeight) return;   // already in view
        requestAnimationFrame(() => n.scrollIntoView({ behavior: 'smooth', block: 'center' })); };
      // The pager under a set: a dot per photo, five showing at a time. Going from the fifth to the sixth, the row slides
      // over so the sixth is the first dot. No left arrow on the first photo, no right arrow on the last.
      const pager = box.querySelector('.pv-pager'), strip = box.querySelector('.pv-strip'), dotsBox = box.querySelector('.pv-dots');
      const pp = box.querySelector('.pv-pp'), pn = box.querySelector('.pv-pn'), DOT_STEP = 14, PER = 5;
      const navPrev = box.querySelector('.pv-prev'), navNext = box.querySelector('.pv-next');
      const drawPager = () => {
        if (strip.children.length !== set.length) {
          strip.innerHTML = set.map((_, i) => `<button type="button" class="pv-dot" data-i="${i}" aria-label="Photo ${i + 1}"></button>`).join('');
          dotsBox.style.width = (Math.min(set.length, PER) * DOT_STEP) + 'px';
        }
        [...strip.children].forEach((d, i) => d.classList.toggle('on', i === at));
        strip.style.transform = `translateX(${-Math.floor(at / PER) * PER * DOT_STEP}px)`;
        pp.style.visibility = at === 0 ? 'hidden' : '';
        pn.style.visibility = at === set.length - 1 ? 'hidden' : '';
        // Desktop arrows: at the first or last picture the arrow is an × (the way out), not a wrap round.
        [[navPrev, at === 0, 'Previous photo'], [navNext, at === set.length - 1, 'Next photo']].forEach(([b, end, label]) => {
          b.classList.toggle('is-end', end); b.setAttribute('aria-label', end ? 'Close' : label); });
        pager.setAttribute('aria-label', `Photo ${at + 1} of ${set.length}`);
        if (typeof wake === 'function') wake();
      };
      const adjPrev = box.querySelector('.pv-adj-prev'), adjNext = box.querySelector('.pv-adj-next');
      const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      const SWIPE_GAP = 60;
      const setAdj = (el, item) => { if (item && item.dataset.pic) { if (el.getAttribute('src') !== item.dataset.pic) el.src = item.dataset.pic; el.classList.add('is-ready'); } else { el.classList.remove('is-ready'); el.src = BLANK; } };
      const syncAdj = () => { setAdj(adjPrev, at > 0 ? set[at - 1] : null); setAdj(adjNext, at < set.length - 1 ? set[at + 1] : null); };
      // A gallery item can be a video (data-motion): plays immediately with our Aptik-style control bar (data-controls).
      // Moving covers (no data-controls) play bare, muted. Anything else shows its still.
      const vbar = box.querySelector('.pv-vbar'), vplay = box.querySelector('.pv-vplay'), vpp = box.querySelector('.pv-vpp'), vmute = box.querySelector('.pv-vmute'), vvol = box.querySelector('.pv-vvol'), vfs = box.querySelector('.pv-vfs'), vtrack = box.querySelector('.pv-vtrack'), vfill = box.querySelector('.pv-vtrack i'), vel = box.querySelector('.pv-vel'), vrem = box.querySelector('.pv-vrem');
      let lastVol = 1;
      const stage = box.querySelector('.pv-stage');
      let liveVid = null, liveSlot = null;
      const curVid = () => liveVid || vid;
      const V_EVS = ['play', 'pause', 'timeupdate', 'loadedmetadata', 'durationchange', 'volumechange'];
      const moveLive = (el, parent, before) => {
        if (!el || !parent) return;
        if (el.parentElement === parent && (before ? el.nextSibling === before : !el.nextSibling)) return;
        const wasPlaying = !el.paused && !el.ended;
        if (parent.moveBefore) { try { parent.moveBefore(el, before || null); return; } catch (_) {} }
        parent.insertBefore(el, before || null);
        if (wasPlaying && el.paused) el.play().catch(() => {});
      };
      const onLiveEnded = () => {
        setTimeout(() => {
          if (liveVid && !liveVid.isConnected && box.classList.contains('is-on')) {
            moveLive(liveVid, stage, vid.nextSibling);
            syncVBar();
          }
        }, 0);
      };
      const returnLive = () => {
        if (!liveVid) return;
        const v = liveVid, slot = liveSlot;
        liveVid = null; liveSlot = null;
        V_EVS.forEach(ev => v.removeEventListener(ev, syncVBar));
        v.removeEventListener('ended', onLiveEnded);
        const active = !!(window.SITE_API && window.SITE_API.player && window.SITE_API.player.state && window.SITE_API.player.state());
        if (slot && slot.isConnected) {
          if (active) { if (slot.classList.contains('ce-video-slot')) slot.classList.add('has-video'); moveLive(v, slot); }
          else { v.pause(); v.remove(); slot.classList.remove('has-video'); }
        }
      };
      const fmtV = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      const toggleVid = () => {
        const v = curVid();
        if (!v || v.hidden) return;
        if (typeof wake === 'function') wake();
        if (liveVid && v === liveVid && window.SITE_API && window.SITE_API.player && window.SITE_API.player.toggle && window.SITE_API.player.state) {
          const st = window.SITE_API.player.state();
          if (st && !!st.playing === (!liveVid.paused && !liveVid.ended)) {
            window.SITE_API.player.toggle();
            syncVBar();
            return;
          }
        }
        if (v.paused || v.ended) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }).finally(syncVBar);
        else v.pause();
        syncVBar();
      };
      const syncVBar = () => {
        const v = curVid();
        const showingVid = !!(liveVid || !vid.hidden);
        const playing = showingVid && !v.paused && !v.ended;
        stage.classList.toggle('is-vplaying', playing);
        vplay.hidden = !showingVid;
        vplay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        vbar.classList.toggle('is-playing', playing);
        vpp.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        const muted = v.muted || v.volume === 0;
        vbar.classList.toggle('is-muted', muted);
        vbar.classList.toggle('is-low', !muted && v.volume < 0.5);
        vmute.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
        vvol.value = muted ? '0' : String(v.volume);
        const d = Number.isFinite(v.duration) ? v.duration : 0, t = v.currentTime || 0;
        vfill.style.width = (d > 0 ? Math.min(100, (t / d) * 100) : 0) + '%';
        vel.textContent = fmtV(t);
        vrem.textContent = d > 0 ? '-' + fmtV(d - t) : '-:--';
        vtrack.setAttribute('aria-valuemax', String(Math.round(d)));
        vtrack.setAttribute('aria-valuenow', String(Math.round(t)));
      };
      V_EVS.forEach(ev => vid.addEventListener(ev, syncVBar));
      vbar.addEventListener('click', e => e.stopPropagation());
      vbar.addEventListener('pointerdown', e => e.stopPropagation());
      vpp.addEventListener('click', () => toggleVid());
      vmute.addEventListener('click', () => {
        const v = curVid();
        if (v.muted || v.volume === 0) { v.muted = false; v.volume = lastVol > 0.05 ? lastVol : 1; }
        else { lastVol = v.volume; v.muted = true; }
        syncVBar();
      });
      vvol.addEventListener('input', () => {
        const v = curVid(), val = parseFloat(vvol.value);
        v.volume = val; v.muted = val === 0;
        if (val > 0.05) lastVol = val;
        syncVBar();
      });
      const seekAt = e => {
        const v = curVid(), r = vtrack.getBoundingClientRect(); if (!r.width || !Number.isFinite(v.duration) || !v.duration) return;
        const p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        v.currentTime = p * v.duration; syncVBar();
      };
      vtrack.addEventListener('pointerdown', e => {
        e.preventDefault(); vtrack.setPointerCapture && vtrack.setPointerCapture(e.pointerId); seekAt(e);
        const mv = ev => seekAt(ev), up = () => { vtrack.removeEventListener('pointermove', mv); vtrack.removeEventListener('pointerup', up); vtrack.removeEventListener('pointercancel', up); };
        vtrack.addEventListener('pointermove', mv); vtrack.addEventListener('pointerup', up); vtrack.addEventListener('pointercancel', up);
      });
      vfs.addEventListener('click', () => {
        const v = curVid();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else if (v.requestFullscreen) v.requestFullscreen().catch(() => {});
        else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
      });
      stage.addEventListener('click', e => {
        const v = curVid();
        if (v && !v.hidden && (e.target === v || (e.target.closest && e.target.closest('.pv-vplay')))) {
          e.preventDefault(); e.stopPropagation();
          if (box.dataset.swiped) { delete box.dataset.swiped; return; }
          toggleVid();
        }
      }, true);
      const showMedia = (a, instant) => {
        if (liveVid) { liveVid.pause(); returnLive(); }
        if (a._liveVid) {
          const lv = a._liveVid, slot = a._liveSlot; delete a._liveVid; delete a._liveSlot;
          liveVid = lv; liveSlot = slot;
          img.hidden = true; vid.pause(); vid.hidden = true; vbar.hidden = false;
          moveLive(liveVid, stage, vid.nextSibling);
          V_EVS.forEach(ev => liveVid.addEventListener(ev, syncVBar));
          liveVid.addEventListener('ended', onLiveEnded);
          if (liveVid.paused) {
            liveVid.muted = false; liveVid.volume = lastVol;
            liveVid.play().catch(() => { liveVid.muted = true; liveVid.play().catch(() => {}); }).finally(syncVBar);
          }
          syncVBar();
          return;
        }
        const hasCtrl = a.dataset.controls === '1';
        const moving = !!a.dataset.motion && (hasCtrl || !matchMedia('(prefers-reduced-motion: reduce)').matches);
        img.hidden = moving; vid.hidden = !moving; vbar.hidden = !(moving && hasCtrl);
        if (moving) {
          if (vid.getAttribute('src') !== a.dataset.motion) { vid.classList.add('is-loading'); vid.poster = a.dataset.pic; vid.src = a.dataset.motion; }
          vid.controls = false; vid.currentTime = 0;
          if (hasCtrl) {
            vid.muted = false; vid.volume = lastVol;
            vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); }).finally(syncVBar);
          } else {
            vid.muted = true; vid.play().catch(() => {});
          }
          syncVBar();
        } else { vid.pause(); vid.controls = false; vplay.hidden = true; stage.classList.remove('is-vplaying'); putPic(a.dataset.pic, a.dataset.alt, instant); }
      };
      const showAt = (k, instant) => { const f0 = box.querySelector('figure'); if (f0) f0.scrollTop = 0;   /* each photo starts at its top */   // a photo in a set (a Works gallery): wraps around, preloads the next
        at = (k + set.length) % set.length; const a = set[at]; curA = a;
        showMedia(a, instant); syncAdj(); count.textContent = ''; drawPager();
        setCaption(a.dataset.caption, a.dataset.note, a.dataset.lbl); box.setAttribute('aria-label', a.dataset.caption || 'Picture');
        new Image().src = set[(at + 1) % set.length].dataset.pic;
        new Image().src = set[(at - 1 + set.length) % set.length].dataset.pic;   // both neighbours ready for a swipe
      };
      // Previous. No wrapping round: back from the first photo closes the viewer.
      const prev = () => { flushSwipe(); if (at === 0) { close(true); return; } showAt(at - 1); };
      navPrev.addEventListener('click', e => { e.stopPropagation(); prev(); });
      // Next. Past the last photo the viewer closes (no wrapping round) and leaves you where you opened it, on every screen.
      const next = () => {
        flushSwipe();
        if (at === set.length - 1) { close(true); return; }
        showAt(at + 1);
      };
      navNext.addEventListener('click', e => { e.stopPropagation(); next(); });
      pp.addEventListener('click', e => { e.stopPropagation(); flushSwipe(); if (at > 0) showAt(at - 1); });
      pn.addEventListener('click', e => { e.stopPropagation(); flushSwipe(); if (at < set.length - 1) showAt(at + 1); });
      strip.addEventListener('click', e => { const d = e.target.closest('.pv-dot'); if (!d) return; e.stopPropagation(); flushSwipe(); showAt(+d.dataset.i); });
      // Swipe (touch): the photo follows the finger. Let go past a fifth of the screen, or with a quick flick, and it
      // slides off as the next one slides in from the other side; otherwise it springs back.
      // At the ends (the first photo pulled right, the last pulled left) it doesn't wrap round: the photo drags stiffly,
      // a round × fades in at that edge, and letting go past 30% of the width closes the viewer; short of it, it springs back.
      const fig = box.querySelector('.pv-stage');   // only the picture moves; the title and details fade while it does
      const endX = box.querySelector('.pv-end'), END_AT = 0.3, END_DRAG = 0.4;
      let sx = null, sy = null, dx = 0, dragging = false, t0 = 0, swipeTimer = 0, pendingFinish = null;
      const flushSwipe = () => { if (swipeTimer) { clearTimeout(swipeTimer); swipeTimer = 0; } if (pendingFinish) { const fn = pendingFinish; pendingFinish = null; fn(); } };
      const glide = (x, ms, ease) => { fig.style.transition = ms ? `transform ${ms}ms ${ease || 'ease-out'}` : 'none'; fig.style.transform = x ? `translateX(${x}px)` : ''; };
      const edgeOf = x => (x > 0 && at === 0) ? -1 : (x < 0 && at === set.length - 1) ? 1 : 0;   // -1: past the first, 1: past the last
      const showEnd = (side, x) => {   // the × at that edge, fading and growing in with the pull (none: side 0)
        const f = side ? Math.max(0, Math.min(1, Math.abs(x) / (window.innerWidth * END_AT))) : 0;
        endX.classList.toggle('is-right', side === 1); endX.classList.add('is-dragging');
        endX.style.opacity = side ? String(Math.min(1, f * 2.5)) : ''; endX.style.transform = side ? `scale(${.6 + .4 * f})` : ''; endX.style.setProperty('--xf', f.toFixed(3)); endX.classList.toggle('is-past', side !== 0 && f >= 1);
        // level with the middle of the picture, not the screen
        const im = fig.querySelector('img:not([hidden]), video:not([hidden])'), br = box.getBoundingClientRect(); if (im) { const r = im.getBoundingClientRect(); if (r.height) endX.style.top = (r.top - br.top + r.height / 2) + 'px'; } };
      const hideEnd = () => { endX.classList.remove('is-dragging', 'is-past'); endX.style.opacity = endX.style.transform = ''; endX.style.removeProperty('--xf'); };
      box.addEventListener('touchstart', e => {
        if (set.length < 2 || e.touches.length > 1 || e.target.closest('figcaption')) { sx = null; return; }   // no swiping from the caption, so it can be selected
        flushSwipe();
        sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; dragging = false; t0 = Date.now(); glide(0, 0);
      }, { passive: true });
      box.addEventListener('touchmove', e => {
        if (sx == null) return;
        const x = e.touches[0].clientX - sx, y = e.touches[0].clientY - sy;
        if (!dragging && Math.abs(x) > 8 && Math.abs(x) > Math.abs(y)) { dragging = true; box.classList.add('is-swiping'); }
        if (dragging) { e.preventDefault(); dx = x; const side = edgeOf(x);
          fig.style.transform = `translateX(${side ? x * END_DRAG : x}px)`; showEnd(side, x); }
      }, { passive: false });
      box.addEventListener('touchend', () => {
        if (sx == null) return; sx = null;
        if (!dragging) return;
        box.dataset.swiped = '1'; setTimeout(() => { delete box.dataset.swiped; }, 450);
        const w = window.innerWidth, flick = Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.5 && Math.abs(dx) > 30;
        if (edgeOf(dx)) {   // past the first or last photo: close, or spring back
          if (Math.abs(dx) > w * END_AT) close(true, true);
          else { hideEnd(); glide(0, 200); setTimeout(() => box.classList.remove('is-swiping'), 120); }
        } else if (Math.abs(dx) > w * 0.2 || flick) {
          const dir = dx < 0 ? 1 : -1;
          const step = fig.getBoundingClientRect().width || w;
          glide(-dir * (step + SWIPE_GAP), 240, 'cubic-bezier(.22, .61, .36, 1)');
          pendingFinish = () => { showAt(at + dir, true); glide(0, 0); box.classList.remove('is-swiping'); };
          swipeTimer = setTimeout(() => { swipeTimer = 0; const fn = pendingFinish; pendingFinish = null; if (fn) fn(); }, 245);
        } else { glide(0, 200); setTimeout(() => box.classList.remove('is-swiping'), 120); }
        dx = 0;
      }, { passive: true });
      const close = (goTo, held) => { flushSwipe(); const was = goTo === true && mode === 'continuous' && box.classList.contains('is-set') && box.classList.contains('is-on') ? set[at] : null;
        returnLive();
        vid.pause(); vplay.hidden = true; stage.classList.remove('is-vplaying');
        if (!held) { glide(0, 0); hideEnd(); } box.classList.remove('is-on', 'is-swiping');   // held: a pull past the end stays put while the viewer fades
        /* closing leaves the page where the viewer was opened (it never moves while you browse), in ∞ too; goToPlace stays for other uses */
        picToken++; setTimeout(() => { if (!box.classList.contains('is-on')) { img.classList.add('is-loading'); img.removeAttribute('src'); vid.hidden = true; vplay.hidden = true; stage.classList.remove('is-vplaying'); glide(0, 0); hideEnd(); } }, 260); document.documentElement.classList.remove('is-pic-open'); if (last && byKey) last.focus({ preventScroll: true }); };
      document.addEventListener('click', e => {
        let a = e.target.closest('a.pic-link');
        if (!a) return;
        e.preventDefault(); last = a; byKey = e.detail === 0;   // a mouse or touch click has detail >= 1
        if (!byKey) a.blur();
        if (a.dataset.galleryStart) a = document.querySelector(`a.pic-link[data-gallery="${a.dataset.galleryStart}"][data-index="0"]`) || document.querySelector(`a.pic-link[data-gallery="${a.dataset.galleryStart}"]`) || a;
        if (a.classList.contains('ce-video-open')) e.stopPropagation();
        const slot = a.classList.contains('ce-video-open') ? a.closest('.ce-video-slot') : null;
        const sheetArt = a.classList.contains('ce-video-open') ? document.querySelector('.p-sheet.is-video.is-open .ps-art') : null;
        const liveHost = (sheetArt && sheetArt.querySelector('video.ap-video')) ? sheetArt : (slot && slot.querySelector('video.ap-video')) ? slot : null;
        const inlineVid = liveHost && liveHost.querySelector('video.ap-video');
        if (inlineVid) {
          a._liveVid = inlineVid; a._liveSlot = liveHost;
        } else if (a.dataset.motion && a.dataset.controls === '1') {
          if (window.SITE_API && window.SITE_API.player && window.SITE_API.player.state) {
            const st = window.SITE_API.player.state();
            if (st && st.playing) window.SITE_API.player.toggle();
          }
        }
        setCaption(a.dataset.caption, a.dataset.note, a.dataset.lbl); curA = a;
        glide(0, 0); hideEnd();
        set = gallerySet(a);
        box.classList.toggle('is-set', set.length > 1);
        box.classList.toggle('has-modes', gallerySet(a, 'continuous').length > 1);
        if (set.length > 1) showAt(set.indexOf(a));
        else showMedia(a);
        box.setAttribute('aria-label', a.dataset.caption || 'Picture');
        if (!document.documentElement.classList.contains('is-pic-open')) document.documentElement.style.setProperty('--sb', Math.max(0, window.innerWidth - document.documentElement.clientWidth) + 'px');
        document.documentElement.classList.add('is-pic-open');
        requestAnimationFrame(() => { box.classList.add('is-on'); wake(); });
      });
      // The controls (arrows, dots, sun/moon) show while you're doing something and fade after a moment of stillness,
      // leaving the picture, its title, date and place. Any move, touch, key or new photo brings them back.
      let idleTimer = 0;
      const wake = () => { box.classList.remove('is-idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (box.classList.contains('is-on')) box.classList.add('is-idle'); }, 2200); };
      ['mousemove', 'touchstart', 'pointerdown', 'wheel'].forEach(t => box.addEventListener(t, wake, { passive: true }));
      document.addEventListener('keydown', () => { if (box.classList.contains('is-on')) wake(); });
      // Desktop: the cursor says which way a click goes (a left or right arrow over each half of the picture).
      img.addEventListener('mousemove', e => { if (set.length < 2) return; const r = img.getBoundingClientRect(); img.classList.toggle('go-back', e.clientX < r.left + r.width / 2 && at > 0); });
      const theme = box.querySelector('.pv-theme');
      const setDark = on => { box.classList.toggle('is-dark', on); theme.setAttribute('aria-label', on ? 'White background' : 'Black background'); };
      setDark(true);   // black by default; the sun turns it white, the moon turns it black again
      theme.addEventListener('click', e => { e.stopPropagation(); setDark(!box.classList.contains('is-dark')); });
      const modeBtns = [...box.querySelectorAll('.pv-mode')];
      const showMode = () => modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
      showMode();
      // Phones (no roll-over): a tap just switches; press and hold shows that button's note, above the buttons
      // (they sit at the bottom of the screen), without switching.
      let tipT = 0, holdT = 0, held = false;
      // Place a button's note: as near centred over (or under) the button as fits, 12px in from each edge of the screen,
      // with its arrow (--ax) right over the middle of the button, wherever the note itself ends up.
      const placeTip = b => { const t = box.querySelector(`.pv-tip[data-for="${b.dataset.mode}"]`); if (!t) return t;
        const r = b.getBoundingClientRect(), mr = t.offsetParent ? t.offsetParent.getBoundingClientRect() : { left: 0 }, w = t.offsetWidth, c = r.left + r.width / 2;
        const left = Math.max(12, Math.min(window.innerWidth - 12 - w, c - w / 2));
        t.style.right = 'auto'; t.style.left = (left - mr.left) + 'px'; t.style.setProperty('--ax', (c - left) + 'px'); return t; };
      modeBtns.forEach(b => ['mouseenter', 'focus'].forEach(ev => b.addEventListener(ev, () => placeTip(b))));
      const showTip = b => { placeTip(b); box.querySelectorAll('.pv-tip').forEach(t => t.classList.toggle('show-tip', t.dataset.for === b.dataset.mode)); clearTimeout(tipT); };
      const hideTips = (ms = 0) => { clearTimeout(tipT); tipT = setTimeout(() => box.querySelectorAll('.pv-tip').forEach(t => t.classList.remove('show-tip')), ms); };
      modeBtns.forEach(b => {
        b.addEventListener('touchstart', () => { held = false; clearTimeout(holdT); holdT = setTimeout(() => { held = true; showTip(b); }, 450); }, { passive: true });
        b.addEventListener('touchmove', () => clearTimeout(holdT), { passive: true });
        ['touchend', 'touchcancel'].forEach(t => b.addEventListener(t, () => { clearTimeout(holdT); if (held) hideTips(1400); }, { passive: true }));
        b.addEventListener('contextmenu', e => e.preventDefault());   // the hold shows the note, not a menu
      });
      modeBtns.forEach(b => b.addEventListener('click', e => {
        e.stopPropagation(); if (held) { held = false; return; }   // that was a press and hold: the note, not a switch
        if (b.dataset.mode === mode) return;
        const cur = curA; mode = b.dataset.mode; try { localStorage.setItem('viewer-mode-2', mode); } catch (err) {}
        showMode();
        if (!cur) return;
        set = gallerySet(cur); strip.innerHTML = ''; box.classList.toggle('is-set', set.length > 1);   // same photo, new run
        if (set.length > 1) showAt(Math.max(0, set.indexOf(cur))); else { set = []; at = 0; }
      }));
      box.addEventListener('click', e => {
        if (box.dataset.swiped) { delete box.dataset.swiped; return; }
        if (e.target.closest('.pv-pager')) return;
        if (e.target.closest('.pv-nav, .pv-theme, .pv-modes')) return;
        if (e.target.closest('figcaption') || String(window.getSelection())) return;   // the caption is text to read, select and copy: it never closes the viewer
        if (e.target.closest('.pv-vbar, .pv-vplay') || (e.target.tagName === 'VIDEO' && e.target.closest('.pv-stage'))) return;   // a video and its controls toggle play/pause instead of advancing or closing
        if ((e.target === img || e.target === vid) && set.length > 1) {   // left half: back; right half: forward
          const r = e.target.getBoundingClientRect();
          if (e.clientX < r.left + r.width / 2) { if (at > 0) showAt(at - 1); } else next();
          return;
        }
        close(true);
      });
      document.addEventListener('keydown', e => {
        if (!box.classList.contains('is-on')) return;
        if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')) return;
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'PageUp', 'PageDown'].includes(e.key)) e.preventDefault();   // the viewer uses them; they don't pan or scroll the page behind (e.g. a pinch-zoomed Safari tab)
        if (e.key === 'Escape') close(true);
        else if (e.key === ' ' && (liveVid || !vid.hidden)) toggleVid();
        else if (set.length > 1 && e.key === 'ArrowRight') next();
        else if (set.length > 1 && e.key === 'ArrowLeft') prev();
      });
      window.addEventListener('hashchange', close);
    })();
