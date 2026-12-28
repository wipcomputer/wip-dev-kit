// Highlight to share: the site's half, as the source site does it. MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
// A model to adapt, not a file to load as is. Two parts:
// 1. install and resolve, copied from the source site's index.html at commit e9528bf (the call after the router starts).
// 2. the router that opens #page/anchor links, copied from the site's js/shared.js at e9528bf (installRouter; unchanged since 816eebe).
// resolve(node) returns { page, id, label } for the selected node, or null. It uses the site's classes and these
// hooks: window.SITE_API.viewerShareTarget() (photo-viewer), and on arrival window.SITE_API.openTrack, openPicture, openShared.

// ---- 1. install and resolve (index.html) ----
    // Highlight to share (wip-dev-kit/web/highlight-to-share): a footer switch, on by default; while on,
    // selecting text offers a link to the nearest entry, else its section, else the top of the page.
    if (window.HighlightToShare) window.HighlightToShare.install({
      mark: { src: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><path d='M10 13.5a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.2 1.2'/><path d='M14 10.5a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.2-1.2'/></svg>", bg: '#0033FF' },   // a white link in a blue circle, first in the pill: plainly the site's, not the phone's own menu
      toggleMount: [...document.querySelectorAll('.hts-slot')],
      resolve(node) {
        if (node.closest('.pic-view')) return window.SITE_API.viewerShareTarget ? window.SITE_API.viewerShareTarget() : null;   // text in the photo viewer: that picture, opened
        const row = node.closest('.tp-list li');   // a track: that track, highlighted and ready to play
        if (row) { const box = row.closest('.credit-entry[id], .playlist-card[id]'), pg = row.closest('[data-page]'); const rows = [...row.parentElement.children];
          if (box && pg) return { page: pg.dataset.page, id: box.id + '/t' + (rows.indexOf(row) + 1), label: ((row.querySelector('.t, .tp-name') || {}).firstChild?.textContent || '').trim() || 'Track' }; }
        if (node.closest('footer.site, .site-footer')) return { page: 'home', id: '', label: 'Example Site' };   // the footer: the site itself, from the top
        const page = node.closest('[data-page]'); if (!page) return null;
        const route = page.dataset.page, clean = t => (t || '').replace(/\s+/g, ' ').trim().slice(0, 48);
        const art = node.closest('.credit-entry[id], .tech-card, .index-list li[id], .playlist-card[id], .chapter[id], #home-col-3, #home-col-1, #home-col-2');
        if (art) { const idEl = art.id ? art : art.querySelector('[id]'); if (idEl && idEl.id) return { page: route, id: idEl.id, label: clean((art.querySelector('.kicker, .ce-title, .name, .title-text, .title, h2, h3') || art).textContent) }; }
        const secs = [...page.querySelectorAll('.credit-section[id], .list-section[id], .tech-group-title[id]')].filter(c => c.contains(node) || (c.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING));
        const sec = secs[secs.length - 1];
        if (sec && sec.id) return { page: route, id: sec.id, label: clean((sec.querySelector('h2, .credit-section-title') || sec).textContent) };
        return { page: route, id: '', label: clean((page.querySelector('h1') || {}).textContent) || route };
      }
    });

// ---- 2. the router (js/shared.js) ----
  // ---------- Hash router ----------
  // Each direction's HTML carries [data-page="home"|"blog"|...] sections.
  // We show one at a time based on location.hash.
  function installRouter(defaultPage) {
    function render() {
      let hash = (location.hash || '').replace(/^#\//, '').replace(/^#/, '');
      // A link into a page, #page/anchor (Highlight to share makes these): show the page, keep the address
      // as #page (other code reads it), then scroll to the anchor once it exists.
      let anchor = ''; const slash = hash.indexOf('/');
      if (slash > 0) { anchor = decodeURIComponent(hash.slice(slash + 1)); hash = hash.slice(0, slash); history.replaceState(null, '', '#' + hash); }
      const target = hash || defaultPage || 'home';
      const pages = document.querySelectorAll('[data-page]');
      let matched = false;
      pages.forEach(p => {
        const active = p.getAttribute('data-page') === target;
        if (active) matched = true;
        p.classList.toggle('is-active', active);
      });
      if (!matched && pages.length) {
        pages[0].classList.add('is-active');
      }
      document.querySelectorAll('[data-nav]').forEach(n => {
        n.classList.toggle('is-current', n.getAttribute('data-nav') === target);
      });
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (anchor) {
        // #page/anchor, or #page/anchor/n: the nth picture of that entry's gallery, opened in the viewer; #page/anchor/tN:
        // the Nth track of its list, highlighted and loaded (paused) in the small player.
        // A plain #page/anchor (a shared link) opens everything in that entry: Read more, Project notes, the tracklist.
        const [aid, picN] = anchor.split('/');
        if (window.SITE_API.holdSnap) window.SITE_API.holdSnap(2500); let tries = 0;
        const go = () => { const el = document.getElementById(aid); if (el) { el.scrollIntoView({ block: 'start' }); if (/^t\d+$/.test(picN || '') && window.SITE_API.openTrack) setTimeout(() => window.SITE_API.openTrack(aid, +picN.slice(1)), 250); else if (+picN > 0 && window.SITE_API.openPicture) setTimeout(() => window.SITE_API.openPicture(aid, +picN), 250); else if (window.SITE_API.openShared) setTimeout(() => { window.SITE_API.openShared(el); el.scrollIntoView({ block: 'start' }); }, 200); } else if (tries++ < 60) setTimeout(go, 50); };
        setTimeout(go, 0);
      }
    }
    window.addEventListener('hashchange', render);
    render();
  }
