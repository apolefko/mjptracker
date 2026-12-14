/* ============================================================
   Shared 3D window for MJP Tracker (used by car.js and dogs.js).

   mountViewer() is the shell around a .viewer box: nothing loads until
   "Click here to view"; Stop and Minimize both shut the viewer down
   completely (any download is aborted, the render loop and observers
   stop, GPU memory is freed and the WebGL context released) and put the
   box back to "Click here to view". Minimized/open is remembered.

   runScene() is the 3D runtime: it downloads the model, sets up the
   renderer, orbit controls (drag/scroll/pinch, arrow keys and +/-),
   resizing, and a single render loop that pauses while the box is
   scrolled off screen. A scene module supplies setup() for the rest.
   ============================================================ */

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Same ?v= cache-buster as this file (set in index.html), so a new deploy never pairs with an old model.
const VERSION = new URL(import.meta.url).search;
export const asset = (path) => {
  const u = new URL(path, import.meta.url);
  u.search = VERSION;
  return u;
};

/* ---------------- shell ---------------- */
export function mountViewer(dock, { store, defaultOpen = true, failText, create }) {
  const head = dock.querySelector('.viewer-head');
  const stage = dock.querySelector('.viewer-stage');
  const msg = dock.querySelector('.viewer-msg');
  const loadBtn = dock.querySelector('.viewer-load');
  const stopBtn = dock.querySelector('.viewer-stop');
  let session = null; // { ac: AbortController, dispose: function | null } while loading or running

  // states: idle -> loading -> running (or failed)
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
    create(ac.signal, stage).then((dispose) => {
      if (ac.signal.aborted) { dispose(); return; }
      session.dispose = dispose;
      show('running');
      stage.focus({ preventScroll: true });
    }).catch((err) => {
      if (ac.signal.aborted) return; // stopped on purpose
      console.error(err);
      session = null;
      show('failed', failText);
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

  function setOpen(open, save) {
    dock.dataset.state = open ? 'open' : 'min';
    head.setAttribute('aria-expanded', String(open));
    head.title = open ? 'Minimize' : 'Show';
    if (save) { try { localStorage.setItem(store, open ? 'open' : 'min'); } catch (e) { /* private mode */ } }
    if (!open) stop(); // minimizing shuts the viewer down
  }

  let saved = null;
  try { saved = localStorage.getItem(store); } catch (e) { /* private mode */ }
  show('idle');
  setOpen(saved ? saved === 'open' : defaultOpen, false);
  head.addEventListener('click', () => setOpen(dock.dataset.state !== 'open', true));
  loadBtn.addEventListener('click', start);
  stopBtn.addEventListener('click', () => { stop(); loadBtn.focus(); });
  // leaving the page: release the GPU straight away rather than waiting for GC
  addEventListener('pagehide', () => { if (session) stop(); });
}

/* ---------------- runtime ----------------
   options:
     model      URL of the .glb
     pixelSize  CSS pixels per rendered pixel (hard-edged upscale), or 0 for full resolution
     fov        camera field of view
     setup(ctx) builds the scene; returns { update(dt, t), resize(w, h) } (both optional).
                ctx: { THREE, gltf, scene, camera, controls, renderer, stage, cleanups, requestRender }
                setup places the camera and sets controls.target and limits.
   Resolves to dispose(). Throws if the signal aborts first, after cleaning up. */
export async function runScene(signal, stage, { model, pixelSize = 0, fov = 35, setup }) {
  const aborted = () => { if (signal.aborted) throw new DOMException('Stopped', 'AbortError'); };
  const THREE = await import('./vendor/three/build/three.module.js');
  const { GLTFLoader } = await import('./vendor/three/addons/loaders/GLTFLoader.js');
  const { OrbitControls } = await import('./vendor/three/addons/controls/OrbitControls.js');
  aborted();

  // Download the model first (abortable), so nothing touches the GPU until it's here.
  const res = await fetch(model, { signal });
  if (!res.ok) throw new Error(model.pathname + ': HTTP ' + res.status);
  const glb = await res.arrayBuffer();
  aborted();
  const gltf = await new GLTFLoader().parseAsync(glb, '');
  aborted();

  const cleanups = [];
  const dispose = () => { while (cleanups.length) { try { cleanups.pop()(); } catch (e) { console.error(e); } } };
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: !pixelSize, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(pixelSize ? 1 : Math.min(devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.className = 'viewer-canvas' + (pixelSize ? ' viewer-canvas--pixel' : '');
    stage.appendChild(canvas);
    cleanups.push(() => { renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); });

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fov, 16 / 10, 0.05, 100);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableDamping = !reduceMotion;
    controls.dampingFactor = 0.08;
    controls.autoRotate = !reduceMotion;
    cleanups.push(() => controls.dispose());

    // Free everything in the scene when done (shared geometry/materials are fine to dispose twice).
    cleanups.push(() => {
      const mats = new Set();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) mats.add(m);
      });
      for (const m of mats) {
        for (const k of ['map', 'alphaMap', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap']) {
          if (m[k]) m[k].dispose();
        }
        m.dispose();
      }
    });

    // Render loop: at most one scheduled frame; runs only while the stage is on
    // screen (requestAnimationFrame already stops for hidden tabs).
    const timer = new THREE.Timer();
    let inView = true;
    let raf = 0;
    let disposed = false;
    let hooks = {};
    cleanups.push(() => { disposed = true; inView = false; if (raf) cancelAnimationFrame(raf); raf = 0; });
    function frame(ts) {
      raf = 0;
      if (disposed) return;
      timer.update(ts);
      const dt = Math.min(timer.getDelta(), 0.1);
      controls.update(dt);
      if (hooks.update) hooks.update(dt, timer.getElapsed());
      renderer.render(scene, camera);
      // controls.update() may already have asked for the next frame via 'change'
      if (inView && !reduceMotion && !raf) raf = requestAnimationFrame(frame);
    }
    function requestRender() { if (!raf && !disposed) raf = requestAnimationFrame(frame); }

    hooks = setup({ THREE, gltf, scene, camera, controls, renderer, stage, cleanups, requestRender }) || {};
    controls.update();

    // Drag pauses the auto-spin; it resumes a few seconds after letting go.
    let resumeTimer = 0;
    const spin = controls.autoRotate;
    cleanups.push(() => { clearTimeout(resumeTimer); stage.classList.remove('dragging'); });
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
      clearTimeout(resumeTimer);
      stage.classList.add('dragging');
    });
    controls.addEventListener('end', () => {
      stage.classList.remove('dragging');
      if (spin) resumeTimer = setTimeout(() => { controls.autoRotate = true; }, 4000);
    });
    controls.addEventListener('change', requestRender);

    // Keyboard: arrows spin, +/- zoom.
    function onKey(e) {
      const turn = { ArrowLeft: -0.2, ArrowRight: 0.2 }[e.key];
      const zoom = { '+': 0.9, '=': 0.9, '-': 1.1, '_': 1.1 }[e.key];
      if (!turn && !zoom) return;
      e.preventDefault();
      const off = camera.position.clone().sub(controls.target);
      if (turn) off.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      if (zoom) off.setLength(THREE.MathUtils.clamp(off.length() * zoom, controls.minDistance, controls.maxDistance));
      camera.position.copy(controls.target).add(off);
      controls.autoRotate = false;
      controls.update();
    }
    stage.addEventListener('keydown', onKey);
    cleanups.push(() => stage.removeEventListener('keydown', onKey));

    function resize() {
      const px = pixelSize || 1;
      const w = Math.max(1, Math.round(stage.clientWidth / px));
      const h = Math.max(1, Math.round(stage.clientHeight / px));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (hooks.resize) hooks.resize(w, h);
      requestRender();
    }
    const sizeWatch = new ResizeObserver(resize);
    sizeWatch.observe(stage);
    cleanups.push(() => sizeWatch.disconnect());

    const viewWatch = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) { timer.reset(); requestRender(); } else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    });
    viewWatch.observe(stage);
    cleanups.push(() => viewWatch.disconnect());

    resize();
  } catch (err) {
    dispose(); // undo whatever was built before the failure
    throw err;
  }
  return dispose;
}
