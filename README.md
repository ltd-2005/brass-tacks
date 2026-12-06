**Live site:** https://ltd-2005.github.io/brass-tacks/

# Brass Tacks Plumbing Co.

A one-page website for a **fictional** 24/7 plumber in the made-up city of Kettle Bay. The business name, phone number, prices, licenses and reviews are invented, and the footer says so.

## Files

| File | What it does |
|---|---|
| `index.html` | The page. Double-click it to open the site in any browser. |
| `style.css` | The look: colours, fonts, layout and animations. |
| `script.js` | The moving parts: the water in the brass pipe, the live dispatch board, the weekday/night price switch, the map, the stamps, the quote form and the scrolling. |

Keep the three files together. Fonts (Archivo Black and Public Sans) load from Google Fonts.

## Scrolling

Scrolling uses the Daybook scroll engine, ported to plain JavaScript:

- **Smooth wheel:** mouse-wheel notches glide (`LERP = 0.15`, settles in about half a second). Trackpads and touch stay native.
- **Section jumps:** menu links, the logo and the "Who needs us?" buttons glide to their section on the cubic-bezier(0.65, 0, 0.35, 1) curve, sped up by `SPEED = 1.5`.
- **Scroll spy:** the menu highlight and the address bar (`#prices`, `#area` …) follow the section on screen. Opening the page at a `#section` lands there.
- Any wheel, touch, key or scrollbar drag takes over straight away. With reduced motion turned on, all of this falls back to plain instant scrolling.

## Good to know

- The quote form is a demo. It shows a printed ticket but sends nothing.
- Nothing is published. Netlify Drop, Cloudflare Pages or GitHub Pages can host these files for free when you're ready.
