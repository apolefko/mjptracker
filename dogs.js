/* ============================================================
   Gremlin & Dua: the two dogs in 3D, in a box at the bottom of the page.

   The models (assets/dogs.glb) are built in Blender by
   blender/build_dogs.py. Rendered smooth and full resolution (no PS1
   filter here). Each tail is a chain of segments that wags, every segment
   a little behind the one before so the wag ripples down the tail.
   Name tags follow each dog's head.

   Starts minimized. Loading, Stop/Minimize teardown, controls and the
   render loop are shared with the car window, in viewer.js.
   ============================================================ */

const { mountViewer, runScene, asset, reduceMotion } = await import('./viewer.js' + new URL(import.meta.url).search);

mountViewer(document.getElementById('dogs-dock'), {
  store: 'mjp-dogs',
  defaultOpen: false,
  failText: "The 3D dogs can't run in this browser.",
  create: (signal, stage) => runScene(signal, stage, { model: asset('./assets/dogs.glb'), fov: 32, setup }),
});

// How each dog wags: Gremlin's short tail goes fast, Dua's long one swings wider and slower.
const WAG = {
  Gremlin: { speed: 13, swing: 0.42, lag: 0.5 },
  Dua: { speed: 8.5, swing: 0.24, lag: 0.7 },
};

function setup({ THREE, gltf, scene, camera, controls, renderer, stage, cleanups }) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  // warm living-room light
  scene.add(new THREE.HemisphereLight(0xfff2e0, 0x4a3c34, 1.5));
  const key = new THREE.DirectionalLight(0xffe8cc, 2.6);
  key.position.set(3, 5, 2.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb8c8ff, 0.8);
  fill.position.set(-3, 2, -3);
  scene.add(fill);

  const dogs = gltf.scene;
  scene.add(dogs);

  // soft floor and a shadow under each dog
  const blob = (inner, outer, size = 64) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const r = size / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, inner);
    grad.addColorStop(1, outer);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 48),
    new THREE.MeshBasicMaterial({ map: blob('rgba(236,238,242,0.16)', 'rgba(236,238,242,0)'), transparent: true, depthWrite: false })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const tails = [];
  const tags = [];
  for (const name of ['Gremlin', 'Dua']) {
    const dog = dogs.getObjectByName(name);
    if (!dog) continue;
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({ map: blob('rgba(0,0,12,0.55)', 'rgba(0,0,12,0)'), transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(0.5, 0.2, 1);
    shadow.position.set(dog.position.x - 0.02, 0.002, dog.position.z);
    shadow.rotation.z = dog.rotation.y;
    shadow.renderOrder = 1;
    scene.add(shadow);

    // tail segments, base first
    const segs = [];
    for (let i = 1; dogs.getObjectByName(`Tail_${name}_${i}`); i++) segs.push(dogs.getObjectByName(`Tail_${name}_${i}`));
    tails.push({ segs, body: dogs.getObjectByName('Body_' + name), ...WAG[name], phase: name === 'Dua' ? 1.7 : 0 });

    // name tag above the head (follows the eye's position)
    const eye = dogs.getObjectByName(`Eye_${name}_L`);
    if (eye) eye.geometry.computeBoundingSphere(); // the eye's mesh origin is the dog's; use its real centre
    const tag = document.createElement('span');
    tag.className = 'viewer-tag mako-label';
    tag.textContent = name;
    stage.appendChild(tag);
    tags.push({ el: tag, eye });
  }
  cleanups.push(() => tags.forEach((t) => t.el.remove()));

  // Frame both dogs: from the front, a little to one side and above.
  const box = new THREE.Box3().setFromObject(dogs);
  const center = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const dist = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.7;
  center.y *= 0.95;
  camera.position.set(center.x + dist * 0.78, center.y + dist * 0.28, center.z + dist * 0.56);
  controls.target.copy(center);
  controls.minDistance = dist * 0.45;
  controls.maxDistance = dist * 2.0;
  controls.minPolarAngle = 0.1 * Math.PI;
  controls.maxPolarAngle = 0.49 * Math.PI;
  controls.autoRotateSpeed = 0.8;

  const v = new THREE.Vector3();
  let w = 1, h = 1;
  function placeTags() {
    for (const t of tags) {
      if (!t.eye) continue;
      t.eye.localToWorld(v.copy(t.eye.geometry.boundingSphere.center));
      v.y += 0.16;
      v.project(camera);
      const hidden = v.z > 1;
      t.el.style.opacity = hidden ? '0' : '';
      t.el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
    }
  }

  return {
    update(dt, t) {
      if (!reduceMotion) {
        for (const tail of tails) {
          tail.segs.forEach((s, i) => {
            s.rotation.y = tail.swing * Math.sin(t * tail.speed + tail.phase - i * tail.lag);
          });
          if (tail.body) tail.body.scale.y = 1 + 0.008 * Math.sin(t * 2.4 + tail.phase); // breathing
        }
      }
      placeTags();
    },
    resize(rw, rh) { w = stage.clientWidth; h = stage.clientHeight; },
  };
}
