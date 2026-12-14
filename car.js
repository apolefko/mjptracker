/* ============================================================
   MJP-01: the 3D car in a minimizable Materia window.

   The model (assets/mjp-car.glb) is built in Blender by
   blender/build_car.py. This file adds the FFVII / PS1 look live:
     - renders at low resolution and scales up with hard pixels
     - snaps vertices to that pixel grid (the PS1 "wobble")
     - cuts colour to 15-bit (5 bits a channel) with a 4x4 Bayer dither
     - flat-shaded Lambert lighting
   The car's main livery colour follows the site's window theme.
   It looks like it's driving: the track and Florida palms scroll past while
   the wheels turn, and palms only show on the far side of the car from the camera.

   Nothing loads until "Click here to view". Stop and Minimize both shut
   the viewer down completely: any download still running is aborted,
   the render loop and observers stop, GPU memory is freed and the WebGL
   context is released. The window then goes back to "Click here to view".
   While it runs, it also pauses whenever it's scrolled out of view.
   ============================================================ */

const dock = document.getElementById('car-dock');
const head = document.getElementById('car-min');
const stage = document.getElementById('car-stage');
const msg = document.getElementById('car-msg');
const loadBtn = document.getElementById('car-load');
const stopBtn = document.getElementById('car-stop');
const STORE = 'mjp-car';
const PX = 2; // CSS pixels per rendered pixel
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let session = null; // { ac: AbortController, dispose: function | null } while loading or running

/* ---------------- states: idle -> loading -> running (or failed) ---------------- */
function show(view, text) {
  dock.dataset.view = view;
  dock.classList.toggle('loaded', view === 'running');
  loadBtn.hidden = view !== 'idle';
  stopBtn.hidden = view !== 'loading' && view !== 'running';
  msg.hidden = view !== 'loading' && view !== 'failed';
  if (text) msg.textContent = text;
}

function start() {
  if (session) return;
  const ac = new AbortController();
  session = { ac, dispose: null };
  show('loading', 'Loading…');
  createViewer(ac.signal).then((dispose) => {
    if (ac.signal.aborted) { dispose(); return; }
    session.dispose = dispose;
    show('running');
    stage.focus({ preventScroll: true });
  }).catch((err) => {
    if (ac.signal.aborted) return; // stopped on purpose
    console.error(err);
    session = null;
    show('failed', "The 3D car can't run in this browser.");
  });
}

function stop() {
  if (session) {
    session.ac.abort();
    if (session.dispose) session.dispose();
    session = null;
  }
  show('idle');
}

/* ---------------- open / minimize ---------------- */
function setOpen(open, save) {
  dock.dataset.state = open ? 'open' : 'min';
  head.setAttribute('aria-expanded', String(open));
  head.title = open ? 'Minimize' : 'Show the car';
  if (save) { try { localStorage.setItem(STORE, open ? 'open' : 'min'); } catch (e) { /* private mode */ } }
  if (!open) stop(); // minimizing shuts the viewer down
}

let saved = null;
try { saved = localStorage.getItem(STORE); } catch (e) { /* private mode */ }
show('idle');
setOpen(saved !== 'min', false);
head.addEventListener('click', () => setOpen(dock.dataset.state !== 'open', true));
loadBtn.addEventListener('click', start);
stopBtn.addEventListener('click', () => { stop(); loadBtn.focus(); });
// leaving the page: release the GPU straight away rather than waiting for GC
addEventListener('pagehide', () => { if (session) stop(); });

/* ---------------- the viewer ---------------- */
// Builds the viewer and resolves to a dispose() that undoes all of it.
// Throws if the signal aborts first, after cleaning up whatever it made.
async function createViewer(signal) {
  const aborted = () => { if (signal.aborted) throw new DOMException('Stopped', 'AbortError'); };
  const THREE = await import('./vendor/three/build/three.module.js');
  const { GLTFLoader } = await import('./vendor/three/addons/loaders/GLTFLoader.js');
  const { OrbitControls } = await import('./vendor/three/addons/controls/OrbitControls.js');
  aborted();

  // Download the model first (abortable), so nothing touches the GPU until it's here.
  // Same ?v= cache-buster as car.js itself (set in index.html), so a new deploy never pairs with an old model.
  const glbUrl = new URL('./assets/mjp-car.glb', import.meta.url);
  glbUrl.search = new URL(import.meta.url).search;
  const res = await fetch(glbUrl, { signal });
  if (!res.ok) throw new Error('mjp-car.glb: HTTP ' + res.status);
  const glb = await res.arrayBuffer();
  aborted();
  const gltf = await new GLTFLoader().parseAsync(glb, '');
  aborted();

  const cleanups = [];
  const dispose = () => { while (cleanups.length) { try { cleanups.pop()(); } catch (e) { console.error(e); } } };
  try {

    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.className = 'car-canvas';
    stage.appendChild(canvas);
    cleanups.push(() => { renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); });

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.1, 100);

    scene.add(new THREE.HemisphereLight(0xc4ccff, 0x1c1e38, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(4, 7, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x7cf4ff, 0.9); // cyan back light, Materia's label colour
    rim.position.set(-6, 3, -4);
    scene.add(rim);

    // Shared uniform: rendered size in pixels, for vertex snapping and the dither.
    const uRes = { value: new THREE.Vector2(160, 100) };

    function ps1(material) {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uRes = uRes;
        shader.vertexShader = 'uniform vec2 uRes;\n' + shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          // PS1-style: snap each vertex to the low-res pixel grid
          vec2 snap = uRes * 0.5;
          gl_Position.xy = floor(gl_Position.xy / gl_Position.w * snap + 0.5) / snap * gl_Position.w;`
        );
        shader.fragmentShader = 'uniform vec2 uRes;\n' + shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
          // 15-bit colour with an ordered 4x4 Bayer dither, like the PlayStation's
          ivec2 p = ivec2(mod(gl_FragCoord.xy, 4.0));
          int i = p.x + p.y * 4;
          float bayer[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
          float d = (bayer[i] / 16.0 - 0.5) / 31.0;
          gl_FragColor.rgb = floor(clamp(gl_FragColor.rgb + d, 0.0, 1.0) * 31.0 + 0.5) / 31.0;`
        );
      };
      material.customProgramCacheKey = () => 'ps1';
      return material;
    }

    // Driving: the car stays put while the track, kerbs, grass and palms
    // scroll past it, and the wheels turn at the matching speed.
    const SPEED = 5.5;       // metres per second
    const WHEEL_R = 0.36;    // wheel radius in the model
    const textures = [];
    const pixelTex = (cv) => {
      const t = new THREE.CanvasTexture(cv);
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      textures.push(t);
      return t;
    };

    // Track texture: 16 px a metre. One tile is 4 m of track (x) by 32 m across (z):
    // asphalt down the middle, red/white kerbs, then mown Florida grass.
    const GROUND = 32, TILE = 4, PPM = 16;
    const tc = document.createElement('canvas');
    tc.width = TILE * PPM;
    tc.height = GROUND * PPM;
    const tg = tc.getContext('2d');
    const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
    for (let y = 0; y < tc.height; y++) {
      const z = Math.abs((y + 0.5) / PPM - GROUND / 2);
      for (let x = 0; x < tc.width; x++) {
        const n = hash(x, y);
        let c;
        if (z < 2.35) c = n > 0.93 ? '#4a4c5a' : n < 0.06 ? '#26272e' : '#34363f';           // asphalt
        else if (z < 2.85) c = Math.floor(x / PPM) % 2 ? '#d83434' : '#eceef2';               // kerb, 1 m stripes
        else {
          const light = Math.floor(x / (2 * PPM)) % 2;                                         // mowing bands
          c = n > 0.9 ? (light ? '#4cae56' : '#3d9a48') : n < 0.08 ? '#2a7234' : light ? '#42a24c' : '#358c40';
        }
        tg.fillStyle = c;
        tg.fillRect(x, y, 1, 1);
      }
    }
    const trackTex = pixelTex(tc);
    trackTex.colorSpace = THREE.SRGBColorSpace;
    trackTex.wrapS = THREE.RepeatWrapping;
    trackTex.repeat.set(GROUND / TILE, 1);

    // Fade the ground's edge into the window (alphaMap reads green; it has its own UV transform).
    const fc = document.createElement('canvas');
    fc.width = fc.height = 64;
    const fg = fc.getContext('2d');
    const fade = fg.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(0.45, '#fff');
    fade.addColorStop(0.95, '#000');
    fg.fillStyle = fade;
    fg.fillRect(0, 0, 64, 64);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(GROUND, GROUND),
      ps1(new THREE.MeshBasicMaterial({ map: trackTex, alphaMap: pixelTex(fc), transparent: true, depthWrite: false }))
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    // Soft shadow under the car (doesn't scroll).
    const sc = document.createElement('canvas');
    sc.width = sc.height = 32;
    const sg = sc.getContext('2d');
    const sgrad = sg.createRadialGradient(16, 16, 2, 16, 16, 16);
    sgrad.addColorStop(0, 'rgba(0,0,10,0.7)');
    sgrad.addColorStop(1, 'rgba(0,0,10,0)');
    sg.fillStyle = sgrad;
    sg.fillRect(0, 0, 32, 32);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1, 20),
      new THREE.MeshBasicMaterial({ map: pixelTex(sc), transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(3.1, 1.3, 1);
    shadow.position.set(0.2, 0.01, 0);
    shadow.renderOrder = 1;
    scene.add(shadow);

    // Swap the model's PBR materials for flat Lambert ones (car and palm).
    const mats = new Map();
    const orbs = [];
    const wheels = [];
    gltf.scene.traverse((o) => {
      if (o.name.startsWith('Wheel_')) wheels.push(o);
      if (!o.isMesh) return;
      const list = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
        if (!mats.has(m.name)) {
          const lm = ps1(new THREE.MeshLambertMaterial({
            name: m.name, color: m.color, emissive: m.emissive,
            emissiveIntensity: m.emissiveIntensity, flatShading: true, side: m.side,
          }));
          if (m.name.startsWith('Orb_')) orbs.push({ m: lm, base: lm.emissiveIntensity, ph: orbs.length * 1.3 });
          mats.set(m.name, lm);
        }
        return mats.get(m.name);
      });
      o.material = Array.isArray(o.material) ? list : list[0];
    });
    const car = gltf.scene.getObjectByName('MJP-01');
    const palmModel = gltf.scene.getObjectByName('Palm');
    scene.add(car);

    // Palms line both sides of the track and scroll past. Any palm on the
    // camera's side of the car shrinks away, so wherever you rotate to there
    // are palms behind the car and none in front of it.
    const SPAN = 36;          // palms wrap around over this much track
    const palms = [];
    if (palmModel) {
      let seed = 11;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (const side of [1, -1]) {
        for (let i = 0; i < 10; i++) {
          const p = palmModel.clone();
          p.position.set(-SPAN / 2 + (i + 0.2 + rnd() * 0.6) * (SPAN / 10), 0, side * (6 + rnd() * 4.5));
          p.rotation.set(0, rnd() * Math.PI * 2, 0);
          p.userData = { size: 0.5 + rnd() * 0.28, k: 0 };
          p.scale.setScalar(1e-4);
          p.visible = false;
          scene.add(p);
          palms.push(p);
        }
      }
    }
    function updatePalms(dt) {
      const cx = camera.position.x - controls.target.x;
      const cz = camera.position.z - controls.target.z;
      const len = Math.hypot(cx, cz) || 1;
      const ease = reduceMotion ? 1 : Math.min(1, dt * 5);
      for (const p of palms) {
        if (!reduceMotion) {
          p.position.x -= SPEED * dt;
          if (p.position.x < -SPAN / 2) p.position.x += SPAN;
        }
        const towardCamera = (p.position.x * cx + p.position.z * cz) / len;
        const want = towardCamera < -1 && Math.abs(p.position.x) < 14 ? 1 : 0;
        p.userData.k += (want - p.userData.k) * ease;
        p.visible = p.userData.k > 0.02;
        p.scale.setScalar(p.userData.size * Math.max(p.userData.k, 1e-4));
      }
    }

    cleanups.push(() => {
      const seen = new Set();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) seen.add(m);
      });
      for (const m of seen) m.dispose();
      for (const m of mats.values()) m.dispose();
      for (const t of textures) t.dispose();
    });

    // Livery follows the Materia window colour picked in the top bar.
    const livery = mats.get('Livery');
    const hsl = {};
    function recolor() {
      if (!livery) return;
      const tl = getComputedStyle(document.documentElement).getPropertyValue('--mako-win-tl').trim() || '#0000b0';
      livery.color.setStyle(tl).getHSL(hsl);
      livery.color.setHSL(hsl.h, hsl.s, Math.max(0.4, hsl.l));
      requestRender();
    }
    const themeWatch = new MutationObserver(recolor);
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mako-theme'] });
    cleanups.push(() => themeWatch.disconnect());

    // Frame the car.
    const box = new THREE.Box3().setFromObject(car);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.6;
    center.y += 0.55; // aim a little above the car so the palms' crowns stay in frame
    camera.position.set(center.x + dist * 0.64, center.y + dist * 0.16, center.z + dist * 0.75);
    camera.lookAt(center);

    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(center);
    controls.enablePan = false;
    controls.enableDamping = !reduceMotion;
    controls.dampingFactor = 0.08;
    controls.minDistance = dist * 0.5;
    controls.maxDistance = dist * 1.6;
    controls.minPolarAngle = 0.12 * Math.PI;
    controls.maxPolarAngle = 0.48 * Math.PI;
    controls.autoRotate = !reduceMotion;
    controls.autoRotateSpeed = 1.4;
    controls.update();
    cleanups.push(() => controls.dispose());

    let resumeTimer = 0;
    cleanups.push(() => { clearTimeout(resumeTimer); stage.classList.remove('dragging'); });
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
      clearTimeout(resumeTimer);
      stage.classList.add('dragging');
    });
    controls.addEventListener('end', () => {
      stage.classList.remove('dragging');
      if (!reduceMotion) resumeTimer = setTimeout(() => { controls.autoRotate = true; }, 4000);
    });
    controls.addEventListener('change', requestRender);

    // Keyboard: arrows spin, +/- zoom.
    function onKey(e) {
      const spin = { ArrowLeft: -0.2, ArrowRight: 0.2 }[e.key];
      const zoom = { '+': 0.9, '=': 0.9, '-': 1.1, '_': 1.1 }[e.key];
      if (!spin && !zoom) return;
      e.preventDefault();
      const off = camera.position.clone().sub(controls.target);
      if (spin) off.applyAxisAngle(new THREE.Vector3(0, 1, 0), spin);
      if (zoom) off.setLength(THREE.MathUtils.clamp(off.length() * zoom, controls.minDistance, controls.maxDistance));
      camera.position.copy(controls.target).add(off);
      controls.autoRotate = false;
      controls.update();
    }
    stage.addEventListener('keydown', onKey);
    cleanups.push(() => stage.removeEventListener('keydown', onKey));

    // Size: the canvas renders at 1/PX of the stage and CSS scales it up with hard pixels.
    function resize() {
      const w = Math.max(1, Math.round(stage.clientWidth / PX));
      const h = Math.max(1, Math.round(stage.clientHeight / PX));
      renderer.setSize(w, h, false);
      uRes.value.set(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      requestRender();
    }
    const sizeWatch = new ResizeObserver(resize);
    sizeWatch.observe(stage);
    cleanups.push(() => sizeWatch.disconnect());

    // Render loop: runs only while the stage is on screen (and the tab is visible,
    // which requestAnimationFrame handles by itself).
    const timer = new THREE.Timer();
    let inView = true;
    let raf = 0; // the one scheduled frame, if any: there is never more than one
    let disposed = false;
    cleanups.push(() => { disposed = true; inView = false; if (raf) cancelAnimationFrame(raf); raf = 0; });
    function frame(ts) {
      raf = 0;
      if (disposed) return;
      timer.update(ts);
      const dt = Math.min(timer.getDelta(), 0.1);
      const t = timer.getElapsed();
      if (!reduceMotion) {
        for (const w of wheels) w.rotation.z -= dt * SPEED / WHEEL_R; // roll forward (car nose is +X)
        trackTex.offset.x = (trackTex.offset.x + (SPEED * dt) / TILE) % 1;   // track slides back under it
        car.position.y = 0.012 * Math.sin(t * 29) * Math.sin(t * 3.1);          // a little kerb-side buzz
        for (const o of orbs) o.m.emissiveIntensity = o.base * (0.7 + 0.4 * Math.sin(t * 2.2 + o.ph));
      }
      controls.update(dt);
      updatePalms(dt);
      renderer.render(scene, camera);
      // controls.update() may already have asked for the next frame via 'change'
      if (inView && !reduceMotion && !raf) raf = requestAnimationFrame(frame);
    }
    function requestRender() { if (!raf && !disposed) raf = requestAnimationFrame(frame); }

    const viewWatch = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) { timer.reset(); requestRender(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    });
    viewWatch.observe(stage);
    cleanups.push(() => viewWatch.disconnect());

    recolor();
    resize();
  } catch (err) {
    dispose(); // undo whatever was built before the failure
    throw err;
  }
  return dispose;
}
