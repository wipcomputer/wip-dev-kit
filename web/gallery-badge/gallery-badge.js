/* WIP Computer Dev Kit v1.0.0 | MIT License | Copyright (c) 2026 WIP Computer, Inc. */
(() => {
  function render() {
      const SQ = 'M5 9 L15 9 L15 19 L5 19 Z', TRI = 'M7.5 5.5 L19 12.5 L19 12.5 L7.5 19.5 Z';
      const ease = '.45 0 .3 1;0 0 1 1;.45 0 .3 1;0 0 1 1';
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return `<span class="gallery-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 6.2 L18.8 6.2 L18.8 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="${SQ}" fill="currentColor"/></svg></span>`;   // less motion asked for: the still gallery mark (CSS can't stop SVG animate in Chrome)
      return `<span class="gallery-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 6.2 L18.8 6.2 L18.8 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><animate attributeName="opacity" values="1;1;0;0;1" keyTimes="0;.38;.5;.88;1" dur="7s" repeatCount="indefinite" calcMode="spline" keySplines="${ease}"/></path>`
        + `<path d="${SQ}" fill="currentColor"><animate attributeName="d" values="${SQ};${SQ};${TRI};${TRI};${SQ}" keyTimes="0;.38;.5;.88;1" dur="7s" repeatCount="indefinite" calcMode="spline" keySplines="${ease}"/></path></svg></span>`;
  }
  window.GalleryBadge = {
    install(root = document) {
      for (const link of root.querySelectorAll('[data-gallery-badge]')) {
        if (!link.querySelector('.gallery-badge')) link.insertAdjacentHTML('beforeend', render());
      }
      return render;
    }
  };
})();
