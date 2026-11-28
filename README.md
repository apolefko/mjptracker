# MJP Tracker

A small password-gated dashboard counting down to MJP's due date (Jan 29, 2027).

Plain HTML/CSS/JS, no build step. Served by GitHub Pages from `main` at https://mjptracker.com.

- `data.js`: due date, checklist items (`done: true` to check one off), and week-by-week sizes
- `app.js`: countdown, start lights, term tracker, size card, telemetry chart, password gate
- `style.css`: light/dark theme tokens and layout

The password gate is a simple client-side check (SHA-256 hash compare). It keeps casual visitors out, but it isn't real security. The page also has `noindex` and `robots.txt` set to keep it out of search engines.
