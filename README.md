# MJP Tracker

A small password-gated dashboard counting down to MJP's due date (Jan 29, 2027).

Plain HTML/CSS/JS, no build step. Served by GitHub Pages from `main` at https://mjptracker.com.

- `data.js`: due date, checklist items (`done: true` to check one off), and week-by-week sizes
- `app.js`: countdown, start lights, term tracker, size card, telemetry chart, password gate
- `style.css`: dashboard layout and race-track pieces, drawn with Materia UI tokens
- `vendor/materia-ui/`: [Materia UI](https://materia-ui.com) CSS (`@bruceblay/materia-ui-css` v0.1.3) and its fonts, vendored so there's still no build step. To update, `npm pack @bruceblay/materia-ui-css` and copy `dist/mako.min.css` plus the fonts it references.

The look comes from Materia UI, a fan-made CSS kit styled after the 1997 PlayStation *Final Fantasy VII* menus. The Window picker in the top bar switches between its six window colors (classic blue, mako, crimson, amethyst, midnight, gold) and remembers the choice.

The password gate is a simple client-side check (SHA-256 hash compare). It keeps casual visitors out, but it isn't real security. The page also has `noindex` and `robots.txt` set to keep it out of search engines.
