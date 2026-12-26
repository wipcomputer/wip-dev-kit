---
name: type-size
description: One CSS setting, --ts, scales every font size on a site. Every font size is written calc(Npx * var(--ts, 1)); --ts is 1 on desktop and 1.06 on phones and tablets, and a text size control can change it in one place later. Use when your person wants type a little bigger on phones, or a text size control, without touching the browser's own text size.
license: MIT
---

# type-size

Status: shipped on a working site (every stylesheet on the site, the player and Highlight to share included).

## What it does

- `:root { --ts: 1; }` on desktop and `--ts: 1.06` below 834 px (phones and tablets): every font on a phone is 6% bigger.
- Every font size in the CSS is `calc(Npx * var(--ts, 1))`, in plain `font-size` and in the `font` shorthand. The root font size is `calc(16px * var(--ts))`, so `rem` sizes follow too.
- The browser's own text size is left alone (`text-size-adjust: 100%`).
- The `, 1` fallback keeps a component's sizes as written on a site that has no `--ts`.

## Files

| File | Role |
|---|---|
| `type-size.css` | The site's rules (lines from its `index.html` at 816eebe) and two examples. |

## How to add it to a site

1. Add the rules from `type-size.css` near the top of the site's CSS.
2. Rewrite every font size:
   - `font-size: 14px` becomes `font-size: calc(14px * var(--ts, 1))`;
   - `font: 600 15px/1.25 var(--font-sans)` becomes `font: 600 calc(15px * var(--ts, 1))/1.25 var(--font-sans)`;
   - sizes in `rem` follow the root already; leave them;
   - inline styles and styles injected by scripts count too.
3. Leave icon sizes, line boxes and spacing in px unless they must grow with the text.
4. Change the breakpoint (`max-width: 833px`) or the factor to suit the site.

A text size control is then one line: `document.documentElement.style.setProperty('--ts', '1.15')`.

## How to test it

- `grep -nE 'font(-size)?:[^;]*[0-9]px' *.css` and in `<style>` blocks: every hit is inside `calc(... * var(--ts...))`.
- Headless Chrome (`--headless=new`, closed with `Browser.close`): at 1440 x 900 `getComputedStyle(document.documentElement).getPropertyValue('--ts').trim()` is `1` and the root font size `16px`; at 390 x 844 (mobile) it is `1.06`.
- Set `--ts` to `1.5` on `:root` and check a heading, a caption and a button grow by half.
- Check the narrowest phone (320 px): nothing wider than the screen.

## Known limits

- No text size control on the site yet; the setting is ready for one.
- A missed hard-coded `px` size will not scale; only a grep or a visual check finds it.
- Large `--ts` values can break layouts sized in px.

## How to improve

- A text size control (three steps, remembered in `localStorage`) that sets `--ts`.
- A small script that rewrites `font-size` and `font` px values to the `calc` form, with a dry run.
- A lint check in the build that fails on a bare px font size.
- Respect the reader's system text size (for example `--ts` from a media query or a `rem` base) where the platform exposes it.
