/* ============================================================
   MJP-01: the 3D car in a minimizable Materia window.

   The model (assets/mjp-car.glb) is built in Blender by
   blender/build_car.py. This file adds the FFVII / PS1 look live:
     - renders at low resolution and scales up with hard pixels
     - snaps vertices to that pixel grid (the PS1 "wobble")
     - cuts colour to 15-bit (5 bits a channel) with a 4x4 Bayer dither
     - flat-shaded Lambert lighting
   The car's main livery colour follows the site's window theme.
   three.js and the model load only after "Click here to view".
   ============================================================ */

const dock = document.getElementById('car-dock');
const head = document.getElementById('car-min');
const stage = document.getElementById('car-stage');
const msg = document.getElementById('car-msg');
const loadBtn = document.getElementById('car-load');
const STORE = 'mjp-car';
const PX = 2; // CSS pixels per rendered pixel
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let viewer = null; // Promise<{ play, pause }> once started

/* ---------------- open / minimize / load ----------------
   Nothing heavy loads on page load: the window shows a "Click here to view"
   button, and three.js plus the model load only when someone presses it.
   Minimizing folds the window to its title bar (remembered per browser). */
function setOpen(open, save) {
  dock.dataset.state = open ? 'open' : 'min';
  head.setAttribute('aria-expanded', String(open));
  head.title = open ? 'Minimize' : 'Show the car';
  if (save) { try { localStorage.setItem(STORE, open ? 'open' : 'min'); } catch (e) { /* private mode */ } }
  if (viewer) viewer.then((v) => v && (open ? v.play() : v.pause()));
}

function load() {
  if (viewer) return;
  loadBtn.hidden = true;
  msg.hidden = false;
  dock.classList.add('loaded');
  viewer = createViewer().catch((err) => { console.error(err); fail(); return null; });
  viewer.then((v) => { if (v) { v.play(); stage.focus({ preventScroll: true }); } });
}

let saved = null;
try { saved = localStorage.getItem(STORE); } catch (e) { /* private mode */ }
setOpen(saved !== 'min', false);
head.addEventListener('click', () => setOpen(dock.dataset.state !== 'open', true));
loadBtn.addEventListener('click', load);

function fail() {
  msg.hidden = false;
  msg.textContent = "The 3D car can't run in this browser.";
}

/* ---------------- the viewer ---------------- */
async function createViewer() {
  const THREE = await import('./vendor/three/build/three.module.js');
  const { GLTFLoader } = await import('./vendor/three/addons/loaders/GLTFLoader.js');
  const { OrbitControls } = await import('./vendor/three/addons/controls/OrbitControls.js');

  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'car-canvas';
  stage.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 16 / 10, 0.1, 100);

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

  // Ground: a checkered disc that fades out, with a soft shadow under the car.
  const tex = document.createElement('canvas');
  tex.width = tex.height = 64;
  const g = tex.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,16,0.75)');
  grad.addColorStop(0.55, 'rgba(0,0,16,0.45)');
  grad.addColorStop(1, 'rgba(0,0,16,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(236,238,242,0.16)';
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + y) % 2) g.fillRect(x * 4, y * 4, 4, 4);
  const groundTex = new THREE.CanvasTexture(tex);
  groundTex.magFilter = groundTex.minFilter = THREE.NearestFilter;
  groundTex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 24),
    new THREE.MeshBasicMaterial({ map: groundTex, transparent: true, depthWrite: false })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // Load the car and swap its PBR materials for flat Lambert ones.
  const gltf = await new GLTFLoader().loadAsync(new URL('./assets/mjp-car.glb', import.meta.url).href);
  const car = gltf.scene;
  const mats = new Map();
  const orbs = [];
  const wheels = [];
  car.traverse((o) => {
    if (o.name.startsWith('Wheel_')) wheels.push(o);
    if (!o.isMesh) return;
    const list = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
      if (!mats.has(m.name)) {
        const lm = ps1(new THREE.MeshLambertMaterial({
          name: m.name, color: m.color, emissive: m.emissive,
          emissiveIntensity: m.emissiveIntensity, flatShading: true,
        }));
        if (m.name.startsWith('Orb_')) orbs.push({ m: lm, base: lm.emissiveIntensity, ph: orbs.length * 1.3 });
        mats.set(m.name, lm);
      }
      return mats.get(m.name);
    });
    o.material = Array.isArray(o.material) ? list : list[0];
  });
  scene.add(car);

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
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mako-theme'] });

  // Frame the car.
  const box = new THREE.Box3().setFromObject(car);
  const center = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const dist = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.6;
  center.y *= 0.8;
  camera.position.set(center.x + dist * 0.62, center.y + dist * 0.36, center.z + dist * 0.70);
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

  let resumeTimer = 0;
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
  stage.addEventListener('keydown', (e) => {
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
  });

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
  new ResizeObserver(resize).observe(stage);

  // Render loop: only while the window is open and the tab is visible.
  const timer = new THREE.Timer();
  let running = false;
  let raf = 0;
  function frame(ts) {
    raf = 0;
    timer.update(ts);
    const dt = Math.min(timer.getDelta(), 0.1);
    const t = timer.getElapsed();
    if (!reduceMotion) {
      for (const w of wheels) w.rotation.z -= dt * 2.2; // roll forward (car nose is +X)
      for (const o of orbs) o.m.emissiveIntensity = o.base * (0.7 + 0.4 * Math.sin(t * 2.2 + o.ph));
    }
    controls.update(dt);
    renderer.render(scene, camera);
    if (running && !reduceMotion) raf = requestAnimationFrame(frame);
  }
  function requestRender() { if (!raf) raf = requestAnimationFrame(frame); }

  recolor();
  resize();
  msg.hidden = true;
  stage.classList.add('ready');

  return {
    play() { running = true; timer.reset(); requestRender(); },
    pause() { running = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } },
  };
}
