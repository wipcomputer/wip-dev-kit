// Gallery badge. MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
// Copied from the source site's index.html at commit 816eebe, unchanged except that the site's own names became generic (see AGENTS.md). Returns the badge's HTML: a translucent circle whose mark morphs from
// a stack of pictures into a play button and back every 7 seconds (SVG <animate>, the same four points in both shapes).
// Needs window.SITE_API to exist (or rename it). Put the HTML inside a positioned link around a picture. Styles: gallery-badge.css.

    // The gallery badge's mark: a picture with another behind it (a gallery) that morphs into a play triangle and back, every 7 seconds.
    // Both shapes are drawn with the same four points, so the browser can move one into the other smoothly.
    window.SITE_API.galleryBadge = () => {
      const SQ = 'M5 9 L15 9 L15 19 L5 19 Z', TRI = 'M7.5 5.5 L19 12.5 L19 12.5 L7.5 19.5 Z';
      const ease = '.45 0 .3 1;0 0 1 1;.45 0 .3 1;0 0 1 1';
      return `<span class="gallery-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 6.2 L18.8 6.2 L18.8 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><animate attributeName="opacity" values="1;1;0;0;1" keyTimes="0;.38;.5;.88;1" dur="7s" repeatCount="indefinite" calcMode="spline" keySplines="${ease}"/></path>`
        + `<path d="${SQ}" fill="currentColor"><animate attributeName="d" values="${SQ};${SQ};${TRI};${TRI};${SQ}" keyTimes="0;.38;.5;.88;1" dur="7s" repeatCount="indefinite" calcMode="spline" keySplines="${ease}"/></path></svg></span>`;
    };
