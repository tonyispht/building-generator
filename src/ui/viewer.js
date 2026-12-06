import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

function makeFigure() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#ff8a2a', roughness: 0.7 });
  const add = (geo, x, y) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0); m.castShadow = true; g.add(m); };
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.085, 0.7, 4, 8), s * 0.11, 0.435);
    add(new THREE.CapsuleGeometry(0.06, 0.55, 4, 8), s * 0.29, 1.12);
  }
  add(new THREE.CapsuleGeometry(0.18, 0.38, 4, 10), 0, 1.18);
  add(new THREE.SphereGeometry(0.135, 14, 10), 0, 1.665); // top of head = 1.80 m
  return g;
}

export function createViewer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.screenSpacePanning = true;

  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 64), new THREE.MeshStandardMaterial({ roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  ground.receiveShadow = true;
  const grid = new THREE.GridHelper(100, 100, 0x7d8794, 0x7d8794);
  grid.material.transparent = true;
  const figure = makeFigure();
  const holder = new THREE.Group();
  scene.add(ground, grid, figure, holder);
  grid.position.y = 0.01;

  const opts = { wireframe: false, grid: true, figure: true, night: false };
  let dirty = true;
  let building = null;
  const bounds = new THREE.Box3();

  function lighting() {
    const n = opts.night;
    scene.background = new THREE.Color(n ? '#0b1022' : '#b9d3ea');
    scene.fog = new THREE.Fog(scene.background, 120, 320);
    hemi.color.set(n ? '#3b4a7a' : '#dcebff');
    hemi.groundColor.set(n ? '#14120f' : '#8a7a63');
    hemi.intensity = n ? 1.5 : 1.3;
    sun.color.set(n ? '#8fa8ff' : '#fff1d6');
    sun.intensity = n ? 1.0 : 2.4;
    ground.material.color.set(n ? '#232c40' : '#87937a');
    grid.material.opacity = n ? 0.18 : 0.55;
    renderer.toneMappingExposure = n ? 1.0 : 0.95;
    dirty = true;
  }

  function placeProps() {
    figure.position.set(Math.min(bounds.max.x, 12) * 0.55 + 1.2, 0, bounds.max.z + 1.1);
    const size = bounds.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z) * 0.9 + 4;
    sun.position.set(r * 0.7, r * 1.2, r * 0.9);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: r * 4 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  // wireframe and window glow are preview-only tweaks to the building's materials
  function applyMaterialOptions() {
    holder.traverse((o) => {
      if (!o.isMesh) return;
      o.material.wireframe = opts.wireframe;
      if (o.material.emissive?.getHex()) o.material.emissiveIntensity = opts.night ? 1.7 : 0.45;
    });
  }

  function frame() {
    const size = bounds.getSize(new THREE.Vector3());
    const centre = bounds.getCenter(new THREE.Vector3());
    const radius = size.length() / 2 + 1;
    const fov = (camera.fov * Math.PI) / 180;
    const fit = radius / Math.sin(Math.min(fov, fov * camera.aspect) / 2);
    controls.target.set(centre.x, Math.max(1, centre.y * 0.85), centre.z);
    camera.position.copy(controls.target).add(new THREE.Vector3(0.65, 0.42, 0.9).normalize().multiplyScalar(fit));
    controls.update();
    dirty = true;
  }

  function setBuilding(group) {
    holder.clear();
    building = group;
    holder.add(group);
    group.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = !o.material.transparent;
      o.receiveShadow = true;
    });
    bounds.setFromObject(group);
    applyMaterialOptions();
    placeProps();
    dirty = true;
  }

  function set(key, value) {
    opts[key] = value;
    grid.visible = opts.grid;
    figure.visible = opts.figure;
    if (key === 'night') lighting();
    applyMaterialOptions();
    dirty = true;
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(canvas.parentElement);
  controls.addEventListener('change', () => (dirty = true));
  lighting();
  resize();
  renderer.setAnimationLoop(() => {
    controls.update();
    if (dirty) { renderer.render(scene, camera); dirty = false; }
  });

  return { setBuilding, set, frame, opts, camera, controls, renderer, scene, get building() { return building; } };
}
