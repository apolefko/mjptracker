# MJP Tracker

A small password-gated dashboard counting down to MJP's due date (Jan 29, 2027).

Plain HTML/CSS/JS, no build step. Served by GitHub Pages from `main` at https://mjptracker.com.

- `data.js`: due date, checklist items (`done: true` to check one off), week-by-week sizes, and scan results (`scan` is the 20-week one, `latest` the newest; the Latest scan panel compares them)
- `app.js`: countdown, start lights, term tracker, size card, telemetry chart, password gate
- `style.css`: dashboard layout and race-track pieces, drawn with Materia UI tokens
- `viewer.js`: the shared 3D window used by both car.js and dogs.js. Nothing loads until someone presses "Click here to view". The title bar minimizes the box (remembered per browser). Stop or Minimize shuts it down completely (aborts any download, stops rendering, frees the GPU) and goes back to "Click here to view"; it also pauses while scrolled out of view.
- `car.js`: the MJP-01 window under the title and Window boxes: a 3D F1 car driving down a track lined with Florida palms (the track scrolls under it and the wheels turn), with an FFVII/PS1 filter (low-res render with hard pixels, vertex snapping, 15-bit colour with Bayer dither). Palms between the camera and the car shrink away, so they always stay in the background. The car's livery follows the Window colour.
- `dogs.js`: the Gremlin & Dua window at the bottom of the page, minimized by default: both dogs in 3D with wagging tails and name tags, rendered smooth (no PS1 filter).
- `assets/mjp-car.glb`: the car model, plus one palm tree (node `Palm`) that car.js clones.
- `assets/dogs.glb`: Gremlin and Dua, built by `blender/build_dogs.py` (metaball bodies with painted coats, ears, and tails as chains of segments `Tail_<Name>_1…` that dogs.js wags). Rebuild with `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_dogs.py -- /tmp/previews`. It's built by `blender/build_car.py`, which also saves `blender/mjp-car.blend`. To change the car, edit the script and run `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_car.py -- /tmp/previews` (the folder argument is optional and renders check images). The MJP lettering uses Press Start 2P (`blender/PressStart2P.ttf`, converted from the vendored font, OFL).
- `vendor/three/`: three.js r187 (MIT), its prebuilt ES modules plus the GLTFLoader and OrbitControls add-ons, vendored as-is from the npm package. It's mapped as `three` by the import map in `index.html`, and only downloads after "Click here to view".
- `vendor/materia-ui/`: [Materia UI](https://materia-ui.com) CSS (`@bruceblay/materia-ui-css` v0.1.3) and its fonts, vendored so there's still no build step. To update, `npm pack @bruceblay/materia-ui-css` and copy `dist/mako.min.css` plus the fonts it references.

The look comes from Materia UI, a fan-made CSS kit styled after the 1997 PlayStation *Final Fantasy VII* menus. The Window picker in the top bar switches between its six window colors (classic blue, mako, crimson, amethyst, midnight, gold) and remembers the choice.

The password gate is a simple client-side check (SHA-256 hash compare). It keeps casual visitors out, but it isn't real security. The page also has `noindex` and `robots.txt` set to keep it out of search engines.

## Deploying

GitHub Pages lets browsers cache every file for 10 minutes. So that a new deploy never mixes a fresh `index.html` with stale `style.css`/`app.js`/`data.js`/`car.js`/`dogs.js`/`viewer.js`, those are linked with a `?v=` version in `index.html`. **Bump that `v` (all of them, same value) whenever you change any of those files or a model.** car.js and dogs.js pass their own `v` on to viewer.js, which passes it on to the models. The vendored files never change, so they aren't versioned.


If a Pages deploy sits in the queue without starting, pushing a new commit to `main` starts a fresh one.
