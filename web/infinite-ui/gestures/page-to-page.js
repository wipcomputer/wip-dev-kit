// Page to page (Infinite UI gestures). MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
// Copied from the source site's index.html at commit 816eebe: the snapScroll() block with its comment, unchanged except that dashes in comments became colons and the site's own names became generic (see AGENTS.md).
// What it does: the Next runway under the footer and the Previous runway above each page; scroll nine tenths of a
// screen into one and the next or previous page slides in (an even slide, no snap or spring); the floating round
// arrows (down at the bottom centre, up under the top bar) go there at once; the top bar's nav underline shows the
// pull. Wheel, scroll and touch are all handled; desktop uses the runways too.
// It needs from the host page:
// - pages as [data-page="<route>"] (one .is-active at a time), the nav links [data-nav="<route>"] in .topbar nav,
//   footer.site, .next-runway after the footer and .prev-runway before the pages (markup: runways.html);
// - ORDER, a constant near the top: the routes in page order (edit it to yours); window.SITE.nav ([{ id, label }]) for
//   the names on the runways; a hash router that shows the page for location.hash;
// - optional: window.SITE_API.nearPlayer(x, y) and window.SITE_API.playerBusy() from the player (WIP Computer Apple Kit), so a touch
//   on the small player never pulls the page; html.is-menu-open, is-pic-open and is-sheet-open pause it.
// It sets on window.SITE_API: holdSnap(ms) (hold the page move while the site scrolls you) and pageTop() (where a page
// starts, just past its Previous runway). Styles: runways.css.

    // -------- Snap-scroll between sections --------
    // When the user reaches the bottom of a section AND deliberately keeps
    // scrolling past it, the next section slides up from below. A "next
    // section" indicator appears at the bottom of the viewport to show this
    // is possible, with a progress fill that builds as the user keeps
    // scrolling. The snap only triggers when the fill completes.
    (function snapScroll() {
      const ORDER = ['home', 'blog', 'works', 'tech', 'playlists', 'profile', 'extra'];   // example routes: edit to yours
      const LABEL = Object.fromEntries(window.SITE.nav.map(n => [n.id, n.short]));
      // Scroll 20% of the screen's height past the end of a page (past the footer) and the next page slides up.
      // How far past the end of a page before the next one comes: a fifth of the screen on desktop; on phones and
      // tablets, about a third, so it never arrives too soon. The same going back, past the top.
      const isPhoneRun = () => true;
      const runwayOn = () => { const r = document.querySelector('.next-runway'); return !!(r && r.offsetParent !== null || (r && getComputedStyle(r).display !== 'none')); };   // desktop moves between pages the phone's way too (Dec 5): the runways, nine tenths of a screen, the even slide
      // Phones: nine tenths of a screen either way to move to the next or previous page. Desktop: a fifth.
      const pullNeeded = () => Math.round(window.innerHeight * (isPhoneRun() ? 0.9 : 0.2));
      // The slide: on phones a little slower and gentler (no hard start), on desktop as before.
      // On phones the slide is quick but even (no snap at the start, no spring at the end): about half the earlier speed.
      const transitionMs = () => (isPhoneRun() ? 1300 : 720);
      const transitionEase = () => (isPhoneRun() ? 'cubic-bezier(.45, 0, .3, 1)' : 'cubic-bezier(.77, 0, .175, 1)');

      // ---- Pressure indicator: builds/drains the underline of the relevant
      // nav item in the topbar. No floating hint anymore: the topbar IS the
      // indicator. ----
      function navItemFor(route) {
        return document.querySelector(`[data-nav="${route}"]`);
      }

      // Forward pressure: build underline UNDER the next nav item, left → right.
      // Backward pressure to a nav item: build underline UNDER the previous
      //   nav item, right → left (opposite direction).
      // Backward pressure to home: drain the underline UNDER the CURRENT nav
      //   item, right → left (so the line recedes from the right).
      function applyPressure(dir, pct) {
        if (pct <= 0) { clearPressure(); return; }
        const cur = currentRoute();
        const target = nextRouteIn(dir);
        if (!target) return;

        // Mental model: an invisible "sweep" moves through the nav.
        // - Forward = sweep moves LEFT → RIGHT.
        // - Backward = sweep moves RIGHT → LEFT.
        //
        // As the sweep passes each side of each nav item it
        //   - erases the current item's underline at the sweep's leading edge
        //   - draws the next item's underline at the sweep's leading edge
        //
        // In CSS-origin terms:
        //   Forward (sweep L→R): current erased left-first (origin: right);
        //                        next drawn left-first (origin: left).
        //   Backward (sweep R→L): current erased right-first (origin: left);
        //                         next drawn right-first (origin: right).
        const currentOrigin = dir === 'forward' ? 'right' : 'left';
        const targetOrigin  = dir === 'forward' ? 'left'  : 'right';

        const curEl = navItemFor(cur);
        if (curEl) {
          curEl.style.setProperty('--progress', 1 - pct);
          curEl.style.setProperty('--progress-origin', currentOrigin);
          curEl.classList.add('is-pressuring');
        }

        // Home has no nav item; backward-to-home and forward-wrap-to-home
        // only erase the current item: no second line.
        if (target !== 'home') {
          const targetEl = navItemFor(target);
          if (targetEl) {
            targetEl.style.setProperty('--progress', pct);
            targetEl.style.setProperty('--progress-origin', targetOrigin);
            targetEl.classList.add('is-pressuring');
          }
        }
      }
      function clearPressure() {
        document.querySelectorAll('.topbar nav a.is-pressuring').forEach(el => {
          el.style.removeProperty('--progress');
          el.style.removeProperty('--progress-origin');
          el.classList.remove('is-pressuring');
        });
      }

      let overscroll = 0;
      let direction = null; // 'forward' | 'backward' | null
      let transitioning = false;
      let cooldownUntil = 0;
      // Hold the scroll-past-the-end page move while the site itself is moving you: a page change (Safari can report
      // the old page's scroll position against the new, shorter page for a moment, which looked like a pull past the
      // end and sent a link to Tech on to Playlists) and an in-site link's smooth scroll.
      const holdSnap = ms => { cooldownUntil = Math.max(cooldownUntil, Date.now() + ms); };
      window.SITE_API.holdSnap = holdSnap;
      window.addEventListener('hashchange', () => holdSnap(1500));
      let decayTimer = null;
      // Timestamp when the user FIRST arrived at the current boundary.
      // Wheel events received within ~250ms of this are treated as inertia
      // from the user's scroll-to-boundary and ignored.
      let boundaryArrivalTime = 0;
      const SETTLE_MS = 250;

      // The page on screen, read from the page itself. The address can lag
      // behind: some embeds refuse history.replaceState, and then the hash
      // still names the page we left.
      function currentRoute() {
        const active = document.querySelector('[data-page].is-active');
        if (active) return active.getAttribute('data-page');
        const hash = (location.hash || '').replace(/^#\//, '').replace(/^#/, '');
        return hash || 'home';
      }
      // When an embed sizes this page to its full height, the page itself
      // never scrolls (the embed around it does), so scrollY can't tell where
      // the reader is. Two 1px markers at the top and bottom of the page, watched
      // with an IntersectionObserver, say whether either edge is on screen.
      const edge = { top: true, bottom: false };
      (function watchEdges() {
        if (!('IntersectionObserver' in window)) return;
        const mk = (where) => {
          const d = document.createElement('div');
          d.setAttribute('aria-hidden', 'true');
          d.style.cssText = 'height:1px;margin-top:-1px;pointer-events:none;';
          if (where === 'top') document.body.insertBefore(d, document.body.firstChild);
          else document.body.appendChild(d);
          return d;
        };
        const topEl = mk('top'), bottomEl = mk('bottom');
        new IntersectionObserver((entries) => {
          entries.forEach(en => { edge[en.target === topEl ? 'top' : 'bottom'] = en.isIntersecting; });
        }).observe(topEl);
        new IntersectionObserver((entries) => {
          entries.forEach(en => { edge[en.target === topEl ? 'top' : 'bottom'] = en.isIntersecting; });
        }).observe(bottomEl);
      })();
      function pageScrolls() {
        return document.documentElement.scrollHeight - window.innerHeight > 2;
      }
      function atBottom() {
        if (!pageScrolls()) return edge.bottom;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        return window.scrollY >= max - 2;
      }
      function atTop() { return pageScrolls() ? window.scrollY <= 2 : edge.top; }

      function nextRouteIn(dir) {
        const idx = ORDER.indexOf(currentRoute());
        if (idx < 0) return null;  // pages outside the order (e.g. #profile2) don't swipe
        if (dir === 'forward') {
          // Wrap from the last page back to home.
          if (idx === ORDER.length - 1) return 'home';
          return ORDER[idx + 1];
        }
        // backward: home is the floor, no further back.
        if (idx <= 0) return null;
        return ORDER[idx - 1];
      }

      function updateHints() { /* no-op: the topbar IS the indicator now */ }

      function setProgress(dir, pct) { applyPressure(dir, pct); }

      function clearProgress() {
        overscroll = 0;
        if (decayTimer) { clearTimeout(decayTimer); decayTimer = null; }
        clearPressure();
      }

      function scheduleDecay(dir) {
        if (decayTimer) clearTimeout(decayTimer);
        decayTimer = setTimeout(() => {
          overscroll = 0;
          setProgress(dir, 0);
        }, 450);
      }

      function snap(dir) {
        if (transitioning) return;
        const nextR = nextRouteIn(dir);
        if (!nextR) return;
        transitioning = true;
        // Move the active nav underline to the destination IMMEDIATELY so we
        // don't flash the source page's underline during the 720ms slide.
        // (Without this, clearPressure below restores .is-current on the
        // source page, which holds a full underline for the entire animation
        // before snapping to the destination at the end.)
        document.querySelectorAll('[data-nav]').forEach(n => {
          n.classList.toggle('is-current', n.getAttribute('data-nav') === nextR);
        });
        clearPressure();

        const fromPage = document.querySelector('[data-page].is-active');
        const toPage   = document.querySelector(`[data-page="${nextR}"]`);
        const footer   = document.querySelector('footer.site');
        if (!fromPage || !toPage) { transitioning = false; return; }

        const fromRect = fromPage.getBoundingClientRect();
        const footerRect = footer ? footer.getBoundingClientRect() : null;
        const runwayEl = document.querySelector('.next-runway');
        const runwayRect = runwayEl && runwayEl.offsetParent ? runwayEl.getBoundingClientRect() : null;
        document.body.style.overflow = 'hidden';

        fromPage.style.position   = 'fixed';
        fromPage.style.top        = fromRect.top + 'px';
        fromPage.style.left       = '0';
        fromPage.style.right      = '0';
        fromPage.style.zIndex     = '10';
        fromPage.style.willChange = 'transform';

        if (footer) {
          footer.style.position   = 'fixed';
          footer.style.top        = footerRect.top + 'px';
          footer.style.left       = '0';
          footer.style.right      = '0';
          footer.style.zIndex     = '10';
          footer.style.willChange = 'transform';
        }

        if (runwayRect) Object.assign(runwayEl.style, { position: 'fixed', top: runwayRect.top + 'px', left: '0', right: '0', zIndex: '10', willChange: 'transform' });
        const prevEl = document.querySelector('.prev-runway');
        const prevRect = prevEl && prevEl.offsetParent ? prevEl.getBoundingClientRect() : null;
        if (prevRect) Object.assign(prevEl.style, { position: 'fixed', top: prevRect.top + 'px', left: '0', right: '0', zIndex: '10', willChange: 'transform' });

        // Pre-position toPage OFF-VIEWPORT before making it visible so it
        // never paints at the wrong position. (Set position styles first,
        // then add the is-active class, then force layout, then animate.)
        toPage.style.position    = 'fixed';
        toPage.style.top         = dir === 'forward' ? '100vh' : '-100vh';
        toPage.style.left        = '0';
        toPage.style.right       = '0';
        toPage.style.zIndex      = '11';
        toPage.style.visibility  = 'hidden';
        toPage.classList.add('is-active');
        toPage.getBoundingClientRect();  // force layout
        // CRITICAL: reset any parallax transforms left on the new page's
        // title spans from when the user was scrolled on the previous page.
        // Otherwise the new title slides in with a stale offset and "pops"
        // back into place once the parallax rAF re-fires post-transition.
        toPage.querySelectorAll('.ht-line').forEach(el => {
          el.style.transform = 'translate3d(0, 0, 0)';
        });
        toPage.style.visibility  = 'visible';
        toPage.style.willChange  = 'transform';
        toPage.getBoundingClientRect();

        const TRANSITION_MS = transitionMs();
        const trans = `transform ${TRANSITION_MS}ms ${transitionEase()}`;
        fromPage.style.transition = trans;
        if (footer) footer.style.transition = trans;
        if (runwayRect) runwayEl.style.transition = trans;
        if (prevRect) prevEl.style.transition = trans;
        toPage.style.transition = trans;

        const shift = dir === 'forward' ? -window.innerHeight : window.innerHeight;
        fromPage.style.transform = `translateY(${shift}px)`;
        if (footer) footer.style.transform = `translateY(${shift}px)`;
        if (runwayRect) runwayEl.style.transform = `translateY(${shift}px)`;
        if (prevRect) prevEl.style.transform = `translateY(${shift}px)`;
        toPage.style.transform   = `translateY(${shift}px)`;

        setTimeout(() => {
          fromPage.classList.remove('is-active');
          fromPage.style.cssText = '';
          toPage.style.cssText = '';
          if (footer) footer.style.cssText = '';
          if (runwayRect) { runwayEl.style.cssText = ''; labelRunway(); }
          if (prevRect) prevEl.style.cssText = '';
          // Always land at the top of the new section: whether you arrived
          // via forward or backward navigation, the new page should read from
          // the start (on phones, just past its "Previous" runway).
          labelPrev();
          window.scrollTo({ top: pageTop(), behavior: 'instant' });
          // Reset title parallax transforms NOW so the new page doesn't
          // flash the old transform offset before the next rAF tick.
          document.querySelectorAll('.ht-line').forEach(el => {
            el.style.transform = 'translate3d(0, 0, 0)';
          });
          // Some embeds (the claude.ai panel among them) refuse
          // history.replaceState. If it throws, the rest of this block never
          // runs and the page stays stuck mid-transition, so guard it.
          try { history.replaceState(null, '', '#' + nextR); } catch (err) {}
          // (is-current was already moved at snap start to avoid flashing
          // the source page's underline during the slide.)
          document.body.style.overflow = '';
          transitioning = false;
          overscroll = 0;
          direction = null;
          setProgress('forward', 0);
          setProgress('backward', 0);
          cooldownUntil = Date.now() + 600;
          boundaryArrivalTime = 0;
          updateHints();
        }, TRANSITION_MS + 30);
      }

      window.addEventListener('scroll', updateHints, { passive: true });

      window.addEventListener('wheel', (e) => {
        if (runwayOn()) return;   // the runways handle it, as on phones
        if (document.documentElement.classList.contains('is-menu-open') || document.documentElement.classList.contains('is-pic-open') || document.documentElement.classList.contains('is-sheet-open')) return;
        if (transitioning) { e.preventDefault(); return; }
        if (Date.now() < cooldownUntil) return;

        const now = Date.now();
        const fwd = e.deltaY > 0 && atBottom() && nextRouteIn('forward');
        const bwd = e.deltaY < 0 && atTop()    && nextRouteIn('backward');

        if (!fwd && !bwd) {
          // Not at a boundary: reset arrival timestamp + progress
          boundaryArrivalTime = 0;
          direction = null;
          if (overscroll > 0) clearProgress();
          return;
        }

        const dir = fwd ? 'forward' : 'backward';

        // First wheel event at this boundary: start the settle clock and
        // show the hint with empty progress. Don't accumulate yet.
        if (boundaryArrivalTime === 0 || direction !== dir) {
          boundaryArrivalTime = now;
          direction = dir;
          overscroll = 0;
          setProgress(dir, 0);
          return;
        }

        // Still in the settle window: these wheel events are likely the
        // inertia tail from the scroll-to-boundary. Ignore them but keep the
        // hint visible.
        if (now - boundaryArrivalTime < SETTLE_MS) {
          setProgress(dir, 0);
          return;
        }

        // Past the settle window: accumulate deliberate over-scroll.
        overscroll += Math.abs(e.deltaY);
        e.preventDefault();
        const pct = overscroll / pullNeeded();
        setProgress(dir, pct);
        if (overscroll >= pullNeeded()) {
          snap(dir);
        } else {
          scheduleDecay(dir);
        }
      }, { passive: false });

      // Phones: scroll on past the footer into the runway; half the screen past the footer, snap.
      const phoneRun = { matches: true, addEventListener() {} };   // runways on every screen
      const runway = document.querySelector('.next-runway');
      const footerEl = document.querySelector('footer.site');
      const FULL = Object.assign(Object.fromEntries(window.SITE.nav.map(n => [n.id, n.label])), { 'extra': 'Extra Page' });   // a route outside the menu, with its runway name (example)
      function labelRunway() { if (!runway) return; const n = nextRouteIn('forward'); runway.style.display = n ? '' : 'none'; runway.querySelector('.nr-title').textContent = n ? (FULL[n] || n) : ''; }
      labelRunway();
      window.addEventListener('hashchange', () => setTimeout(labelRunway, 0));
      // The floating arrow: fades up over the first fifth of a screen past the footer; sits 12px above the small player when it's showing.
      const nrArrow = runway && runway.querySelector('.nr-arrow');
      function showArrow(past) { if (!nrArrow) return; const k = Math.max(0, Math.min(1, past / (window.innerHeight * 0.2)));
        const pill = document.querySelector('.mini-player.is-on'), pr = pill && pill.getBoundingClientRect();
        nrArrow.style.setProperty('--nr-bottom', pr && pr.height ? (window.innerHeight - pr.top + 12) + 'px' : '');
        nrArrow.style.setProperty('--nr-show', k.toFixed(3)); nrArrow.classList.toggle('is-shown', k > 0.3); }
      window.addEventListener('hashchange', () => showArrow(0));
      // The arrows: tap to go now, without scrolling the rest of the way.
      document.querySelectorAll('.next-runway .nr-arrow, .prev-runway .nr-arrow').forEach(a => a.addEventListener('click', e => { e.preventDefault(); e.stopPropagation();
        if (transitioning) return; const fwd = !!a.closest('.next-runway'); if (fwd) labelRunway(); if (nextRouteIn(fwd ? 'forward' : 'backward')) snap(fwd ? 'forward' : 'backward'); }));
      window.addEventListener('scroll', () => {
        if (!phoneRun.matches || !runway || !footerEl || transitioning || Date.now() < cooldownUntil) return;
        if (document.documentElement.classList.contains('is-menu-open') || !nextRouteIn('forward')) return;
        const past = window.innerHeight - footerEl.getBoundingClientRect().bottom;   // how far the footer's end has risen above the screen's bottom
        setProgress('forward', past > 0 ? past / pullNeeded('forward') : 0);
        showArrow(past);
        if (past >= pullNeeded('forward')) { labelRunway(); snap('forward'); }
      }, { passive: true });

      // Phones: the "Previous" runway above the page. A page opens scrolled just past it; scrolling up into it half
      // of a screen brings the previous page down. (Desktop: hidden, so a page's top stays at 0.)
      const prevRunway = document.querySelector('.prev-runway');
      function labelPrev() {
        if (!prevRunway) return;
        const p = phoneRun.matches ? nextRouteIn('backward') : null;
        prevRunway.classList.toggle('is-on', !!p);
        prevRunway.querySelector('.nr-title').textContent = p ? (FULL[p] || p) : '';
      }
      const pageTop = () => (prevRunway && prevRunway.classList.contains('is-on') ? prevRunway.offsetHeight : 0);
      window.SITE_API.pageTop = pageTop;   // "the top of the page", for anything that sends you back up
      function settleTop() { labelPrev(); const t = pageTop(); if (t && window.scrollY < t) window.scrollTo({ top: t, behavior: 'instant' }); }
      settleTop();
      // First load: until the reader touches anything, keep the page exactly at its top (fonts and images arriving
      // above can nudge the scroll).
      let touched = false;
      ['touchstart', 'wheel', 'keydown'].forEach(t => window.addEventListener(t, () => { touched = true; }, { passive: true, once: true }));
      const settleFirst = () => { labelPrev(); const t = pageTop(); if (!touched && t && Math.abs(window.scrollY - t) < 120) window.scrollTo({ top: t, behavior: 'instant' }); };
      window.addEventListener('load', () => { settleTop(); settleFirst(); setTimeout(settleFirst, 300); });
      window.addEventListener('hashchange', settleTop);   // runs right after the router's reset to 0, before any section jump
      phoneRun.addEventListener('change', settleTop);
      // The pinned up arrow follows how much of the Previous runway shows, every scroll (also while a page change settles), so it never stays up on the page.
      const paintPrevArrow = () => { const pa = prevRunway && prevRunway.querySelector('.nr-arrow'); if (!pa) return; const shown = (prevRunway.classList.contains('is-on') ? pageTop() : 0) - window.scrollY;
        const k = transitioning ? 0 : Math.max(0, Math.min(1, shown / (window.innerHeight * 0.2))); const tb = document.querySelector('.topbar');
        if (tb) pa.style.setProperty('--topbar-h', tb.getBoundingClientRect().bottom + 'px'); pa.style.setProperty('--nr-show', k.toFixed(3)); pa.classList.toggle('is-shown', k > 0.3); };
      window.addEventListener('scroll', paintPrevArrow, { passive: true });
      window.addEventListener('hashchange', () => { const pa = prevRunway && prevRunway.querySelector('.nr-arrow'); if (pa) { pa.style.setProperty('--nr-show', '0'); pa.classList.remove('is-shown'); } setTimeout(paintPrevArrow, 400); });
      window.addEventListener('scroll', () => {
        if (!phoneRun.matches || !pageTop() || transitioning || Date.now() < cooldownUntil) return;
        if (document.documentElement.classList.contains('is-menu-open') || document.documentElement.classList.contains('is-pic-open') || document.documentElement.classList.contains('is-sheet-open')) return;
        const shown = pageTop() - window.scrollY;   // how much of the runway is showing
        setProgress('backward', shown > 0 ? shown / pullNeeded() : 0);
        if (shown >= pullNeeded()) snap('backward');
      }, { passive: true });

      // Touch: pull a third of the screen past the end of a page and the next one slides up (past the top, the previous one comes down).
      let touchY = null, touchOverscroll = 0, touchDir = null;
      window.addEventListener('touchstart', (e) => {
        touchY = e.touches[0].clientY; touchOverscroll = 0; touchDir = null;
        if (window.SITE_API && window.SITE_API.nearPlayer && window.SITE_API.nearPlayer(e.touches[0].clientX, touchY) && window.SITE_API.playerBusy()) touchY = null;   // the pill's × is showing: this touch is the player's
      }, { passive: true });
      window.addEventListener('touchend', () => { if (touchDir && !transitioning) setProgress(touchDir, 0); touchOverscroll = 0; touchDir = null; }, { passive: true });
      // A flick that carries past the footer: Safari's bounce reports scrollY beyond the end; 20% of the
      // screen past it counts the same as a pull (and past the top, back to the previous page).
      window.addEventListener('scroll', () => {
        if (transitioning || Date.now() < cooldownUntil || !pageScrolls()) return;
        if (document.documentElement.classList.contains('is-menu-open') || document.documentElement.classList.contains('is-pic-open') || document.documentElement.classList.contains('is-sheet-open')) return;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (window.scrollY - max >= pullNeeded('forward') && nextRouteIn('forward')) snap('forward');
        else if (window.scrollY <= -pullNeeded() && nextRouteIn('backward')) snap('backward');
      }, { passive: true });
      window.addEventListener('touchmove', (e) => {
        if (transitioning || touchY == null) return;
        if (document.documentElement.classList.contains('is-menu-open') || document.documentElement.classList.contains('is-pic-open') || document.documentElement.classList.contains('is-sheet-open')) return;  // the open menu scrolls on its own
        if (window.SITE_API && window.SITE_API.playerBusy && window.SITE_API.playerBusy()) { if (touchDir && !transitioning) setProgress(touchDir, 0); touchOverscroll = 0; touchDir = null; return; }   // the small player is being swiped
        if (Date.now() < cooldownUntil) return;
        const dy = touchY - e.touches[0].clientY;
        if (dy > 0 && atBottom() && nextRouteIn('forward')) {
          if (touchDir !== 'forward') { touchOverscroll = 0; touchDir = 'forward'; }
          touchOverscroll += dy;
          setProgress('forward', touchOverscroll / pullNeeded('forward'));
          if (touchOverscroll >= pullNeeded('forward')) { snap('forward'); touchOverscroll = 0; touchDir = null; }
        } else if (dy < 0 && atTop() && nextRouteIn('backward')) {
          if (touchDir !== 'backward') { touchOverscroll = 0; touchDir = 'backward'; }
          touchOverscroll += -dy;
          setProgress('backward', touchOverscroll / pullNeeded());
          if (touchOverscroll >= pullNeeded()) { snap('backward'); touchOverscroll = 0; touchDir = null; }
        }
        touchY = e.touches[0].clientY;
      }, { passive: true });

      updateHints();
    })();
