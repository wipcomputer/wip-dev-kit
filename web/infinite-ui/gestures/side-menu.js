// Side menu with a swipe (Infinite UI gestures). MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
// Copied from the source site's index.html at commit 816eebe: the mobileMenu() block, unchanged except that the site's own names became generic (see AGENTS.md).
// What it does: the menu button opens the side menu (the shelf); on phones a swipe from right to left opens it, the
// bars following the finger, and a quarter of the screen width commits; a tap anywhere in the open panel, Esc or a page change closes it. Vertical scrolling, the left edge (Safari's
// back gesture), the photo viewer, the Network Graph map, sideways scrollers and the small player are left alone.
// It needs from the host page: .nav-toggle (the button with .nt-top and .nt-bottom bars), #mobile-menu (the panel),
// html.is-menu-open (it sets it), and optional window.SITE_API.nearPlayer(x, y) and window.SITE_API.playerBusy() from the player.
// Mark anything else that drags sideways with data-no-menu-swipe.

    (function mobileMenu() {
      const root = document.documentElement;
      const btn = document.querySelector('.nav-toggle');
      const menu = document.getElementById('mobile-menu');
      if (!btn || !menu) return;
      function set(open) {
        root.classList.toggle('is-menu-open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
        document.body.style.overflow = open ? 'hidden' : '';
      }
      btn.addEventListener('click', () => set(!root.classList.contains('is-menu-open')));
      // Any tap in the open panel closes it: a link (which also navigates), or the empty space
      // around the links, below Profile and in the column under the X.
      menu.addEventListener('click', () => set(false));
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && root.classList.contains('is-menu-open')) { set(false); btn.focus(); }
      });
      window.addEventListener('hashchange', () => set(false));
      window.matchMedia('(min-width: 834px)').addEventListener('change', (m) => { if (m.matches) set(false); });

      // Swipe right to left to open: the bars follow the finger (meet in the middle over the first
      // half, then turn into an X, like the tap animation), and a quarter of the screen width
      // opens the menu as if tapped. Let go sooner and they spring back. Phones only; vertical
      // scrolling, the left edge (Safari's back gesture) and the lightbox are left alone.
      const phone = window.matchMedia('(max-width: 833px)');
      const top = btn.querySelector('.nt-top'), bottom = btn.querySelector('.nt-bottom');
      let x0 = 0, y0 = 0, mode = null;  // null: undecided, 'drag': following, 'off': ignore
      const draw = (p) => {
        const meet = Math.min(p * 2, 1), turn = Math.max(p * 2 - 1, 0);
        for (const [line, from, sign] of [[top, 18, 1], [bottom, 25, -1]]) {
          line.style.transition = 'none';
          line.style.top = (from + (21.5 - from) * meet) + 'px';
          line.style.transform = 'rotate(' + (sign * 45 * turn) + 'deg)';
        }
      };
      const release = () => { for (const line of [top, bottom]) line.style.transition = line.style.top = line.style.transform = ''; };
      document.addEventListener('touchstart', (e) => {
        mode = 'off';
        if (!phone.matches || e.touches.length !== 1 || root.classList.contains('is-menu-open')) return;
        if (e.target.closest('#site-lightbox, .pic-view, input, textarea, select')) return;   // the photo viewer's swipes step through its pictures, never open the menu
        // Things you drag sideways yourself: the Network Graph map (pan and pinch), and any row that scrolls
        // sideways (the graph's chips, carousels). A drag there is theirs, never the menu's.
        if (e.target.closest('.cxo-map, [data-no-menu-swipe], .p-sheet, .mini-player, .mp-x') || root.classList.contains('is-sheet-open')) return;   // the map, the players
        for (let el = e.target; el && el !== document.body; el = el.parentElement) {
          if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
        }
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
        if (x0 < 24) return;
        if (window.SITE_API && window.SITE_API.nearPlayer && window.SITE_API.nearPlayer(x0, y0)) return;   // on or just around the small player: its swipe, never the menu's
        mode = null;
      }, { passive: true });
      document.addEventListener('touchmove', (e) => {
        if (mode === 'off') return;
        if (window.SITE_API && window.SITE_API.playerBusy && window.SITE_API.playerBusy()) { if (mode === 'drag') release(); mode = 'off'; return; }
        const dx = x0 - e.touches[0].clientX, dy = e.touches[0].clientY - y0;
        if (mode === null) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { mode = 'off'; return; }
          if (dx > 10 && dx > Math.abs(dy) * 1.2) mode = 'drag'; else return;
        }
        const p = Math.max(0, dx) / (window.innerWidth / 4);
        if (p >= 1) { mode = 'off'; release(); set(true); return; }
        draw(p);
      }, { passive: true });  // passive so Safari never waits on this before scrolling
      const end = () => { if (mode === 'drag') release(); mode = 'off'; };
      document.addEventListener('touchend', end, { passive: true });
      document.addEventListener('touchcancel', end, { passive: true });
    })();
