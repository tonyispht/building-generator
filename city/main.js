import * as THREE from 'three';
import './fog.js';
import { City } from './streaming.js';
import { Player, EYE } from './player.js';
import { makeSky, skyAt } from './sky.js';
import { makeGround, makeLamps, makeSkyline, LAMP_SPOTS } from './scenery.js';
import { PITCH, BLOCK, STREET, DISTRICTS } from './lots.js';
import { STYLES } from '../src/core/styles.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // redrawn only when the sun, you or the buildings move
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#252c46', 0, 74);
const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 1500);
camera.rotation.order = 'YXZ';

const hemi = new THREE.HemisphereLight('#ffffff', '#4a4038', 1);
const sun = new THREE.DirectionalLight('#ffffff', 1);
const torch = new THREE.PointLight('#ffd9ad', 0, 18, 1.2);
scene.add(hemi, sun, sun.target, torch);

const SHADE = 62; // metres of crisp shadow around you
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -SHADE, right: SHADE, top: SHADE, bottom: -SHADE, near: 1, far: 320 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.07;
sun.shadow.radius = 2;
const sunDir = new THREE.Vector3(0, 1, 0), shadowAt = new THREE.Vector3(1e9, 0, 0), shadowDir = new THREE.Vector3();
function updateShadows() {
  const f = player.feet;
  const x = Math.round(f.x / 6) * 6, y = Math.round(f.y / 6) * 6, z = Math.round(f.z / 6) * 6;
  if (!city.changed && shadowDir.dot(sunDir) > 0.99996 && shadowAt.x === x && shadowAt.y === y && shadowAt.z === z) return;
  city.changed = false;
  shadowAt.set(x, y, z);
  shadowDir.copy(sunDir);
  sun.target.position.copy(shadowAt);
  sun.position.copy(sunDir).multiplyScalar(160).add(shadowAt);
  renderer.shadowMap.needsUpdate = true;
}

// real light from the few street lamps closest to you, fading as they hand over
const lampLights = Array.from({ length: 6 }, () => new THREE.PointLight('#ffb866', 0, 17, 1.3));
scene.add(...lampLights);
function updateLampLights() {
  const f = player.feet, bx = Math.round(f.x / PITCH), bz = Math.round(f.z / PITCH), near = [];
  for (let i = bx - 1; i <= bx + 1; i++) for (let j = bz - 1; j <= bz + 1; j++) for (const [x, z] of LAMP_SPOTS) {
    const lx = i * PITCH + x, lz = j * PITCH + z;
    near.push([Math.hypot(lx - f.x, lz - f.z), lx, lz]);
  }
  near.sort((a, b) => a[0] - b[0]);
  const edge = near[lampLights.length][0];
  lampLights.forEach((light, i) => {
    const [d, x, z] = near[i];
    light.position.set(x, 4.8, z);
    light.intensity = city.night * 26 * Math.min(1, (edge - d) / 5);
  });
}

const sky = makeSky(), ground = makeGround(), lamps = makeLamps(), skyline = makeSkyline(17 * 17 * 4);
scene.add(sky.mesh, ground.mesh, lamps.group, skyline.mesh);

const workerUrl = URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' }));
const city = new City(scene, workerUrl, skyline);

// start on a street, looking along it
const player = new Player(PITCH / 2, 6);
let yaw = 0.35, pitch = 0.12;

const resize = () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerWidth < innerHeight ? 80 : 68;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

// ---- clock ----
const DAY_SECONDS = 480;
let hour = 20.2, paused = false, lastSky = -1;
function applySky() {
  const s = skyAt(hour);
  const angle = ((hour - 6) / 24) * Math.PI * 2;
  const dir = new THREE.Vector3(Math.cos(angle), Math.sin(angle) * 0.85, 0.4).normalize();
  sky.uniforms.top.value.copy(s.top);
  sky.uniforms.horizon.value.copy(s.horizon);
  sky.uniforms.sunDir.value.copy(dir);
  sky.uniforms.night.value = s.night;
  scene.fog.color.copy(s.horizon);
  // at night the same light is the moon, on the opposite side of the sky
  sunDir.copy(dir.y > -0.05 ? dir : dir.clone().negate());
  sunDir.y = Math.max(sunDir.y, 0.16); // very low light makes endless, crawling shadows
  sunDir.normalize();
  sun.color.copy(s.sun);
  sun.intensity = s.sunPower;
  hemi.intensity = s.ambient;
  hemi.color.copy(s.horizon).lerp(new THREE.Color('#ffffff'), 0.6);
  const flat = s.sun.clone().multiplyScalar(s.sunPower * 0.35).add(hemi.color.clone().multiplyScalar(s.ambient * 0.42));
  ground.uniforms.night.value = s.night;
  skyline.uniforms.light.value.copy(flat);
  skyline.uniforms.night.value = s.night;
  lamps.shafts.night.value = s.night;
  lamps.headMaterial.color.set('#6b6f78').lerp(new THREE.Color('#ffd08a'), s.night);
  city.setNight(s.night);
}
const clockText = () => `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 6) * 10).padStart(2, '0')}`;
$('clock').onclick = () => { hour = [6.5, 12, 17.8, 22].find((h) => h > hour + 0.05) ?? 6.5; applySky(); };
$('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? '▶' : '❚❚'; $('pause').setAttribute('aria-label', paused ? 'Let time pass' : 'Stop time'); };

// ---- full screen (off until asked for) ----
const root = document.documentElement;
const enter = root.requestFullscreen || root.webkitRequestFullscreen;
const leave = document.exitFullscreen || document.webkitExitFullscreen;
const isFull = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
// iPhones cannot put a web page in full screen, so the button only shows where it works
$('full').hidden = !enter || !(document.fullscreenEnabled ?? document.webkitFullscreenEnabled);
$('full').onclick = async () => {
  try { await (isFull() ? leave.call(document) : enter.call(root)); } catch { /* the page's frame refused */ }
};
for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
  document.addEventListener(type, () => $('full').setAttribute('aria-pressed', isFull()));
}

// ---- graphics quality ----
let high = true;
try { high = localStorage.getItem('city-quality') !== 'low'; } catch { /* storage is blocked */ }
function applyQuality() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 1.6 : 1.1));
  sun.castShadow = high;
  for (const light of lampLights) light.visible = high;
  city.changed = true;
  resize();
  $('quality').textContent = `Graphics: ${high ? 'High' : 'Fast'}`;
}
$('quality').onclick = () => {
  high = !high;
  try { localStorage.setItem('city-quality', high ? 'high' : 'low'); } catch { /* storage is blocked */ }
  applyQuality();
};
applyQuality();

// ---- input ----
const keys = new Set();
let running = false, stick = null, look = null;
addEventListener('keydown', (e) => { keys.add(e.code); if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const knob = $('knob'), pad = $('pad');
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && !stick) {
    stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    pad.style.display = 'block';
    pad.style.left = `${e.clientX}px`;
    pad.style.top = `${e.clientY}px`;
    knob.style.transform = '';
  } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointermove', (e) => {
  if (stick?.id === e.pointerId) {
    let dx = (e.clientX - stick.x) / 55, dy = (e.clientY - stick.y) / 55;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    stick.dx = dx; stick.dy = dy;
    knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
  } else if (look?.id === e.pointerId) {
    const k = e.pointerType === 'mouse' ? 0.0035 : 0.0055;
    yaw -= (e.clientX - look.x) * k;
    pitch = Math.max(-1.45, Math.min(1.45, pitch - (e.clientY - look.y) * k));
    look.x = e.clientX; look.y = e.clientY;
  }
});
const lift = (e) => {
  if (stick?.id === e.pointerId) { stick = null; pad.style.display = 'none'; }
  if (look?.id === e.pointerId) look = null;
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
$('run').onclick = () => { running = !running; $('run').setAttribute('aria-pressed', running); };
function rebuild(world, theme = city.theme) {
  city.reset(world, theme);
  player.feet.set(PITCH / 2, 0, 6);
  player.vy = 0;
  yaw = 0.35; pitch = 0.12;
  visited.clear();
  $('count').textContent = '';
  const [r, g, b, lines] = STREETS[theme] || STREETS.paved;
  ground.uniforms.road.value.set(r, g, b);
  ground.uniforms.lines.value = lines;
  $('theme').textContent = `City: ${theme === 'mixed' ? 'Mixed' : STYLES[theme].label}`;
  city.update(player.feet.x, player.feet.z);
}
$('new').onclick = () => rebuild(1 + Math.floor(Math.random() * 1e6));

// ---- city type ----
const STREETS = {
  paved: [0.045, 0.047, 0.055, 1],
  medieval: [0.11, 0.095, 0.08, 0],
  fantasy: [0.09, 0.085, 0.12, 0],
  western: [0.22, 0.13, 0.06, 0],
  ruins: [0.085, 0.09, 0.065, 0],
};
const menu = $('menu');
for (const [id, label] of [['mixed', 'Mixed'], ...Object.entries(STYLES).map(([id, s]) => [id, s.label])]) {
  const button = document.createElement('button');
  button.textContent = label;
  button.dataset.theme = id;
  button.onclick = () => { menu.hidden = true; rebuild(city.world, id); };
  $('choices').append(button);
}
$('theme').onclick = () => {
  for (const b of $('choices').children) b.setAttribute('aria-pressed', b.dataset.theme === city.theme);
  keys.clear();
  menu.hidden = false;
};
$('close').onclick = () => { menu.hidden = true; };

// ---- information card ----
const visited = new Set();
const SHAPES = { rect: 'rectangle', L: 'L-shape', T: 'T-shape', U: 'U-shape', courtyard: 'courtyard', round: 'round' };
function describe(dirX, dirZ) {
  const inside = city.inside(player.feet.x, player.feet.z);
  const e = inside || city.nearest(player.feet.x, player.feet.z, dirX, dirZ);
  if (inside) visited.add(inside.lot.key);
  if (!e) { $('title').textContent = 'Out in the street'; $('sub').textContent = ''; return; }
  const { lot } = e, c = lot.config;
  $('title').textContent = `${STYLES[lot.styleId].label} · ${c.floors.count} ${c.floors.count > 1 ? 'floors' : 'floor'}`;
  let line = `${SHAPES[c.footprint.shape]}, ${c.roof.type} roof · ${DISTRICTS[lot.district]} · no. ${lot.seed}`;
  if (inside) {
    const floor = Math.max(1, Math.min(c.floors.count, Math.floor((player.feet.y - c.floors.foundation + 0.4) / c.floors.height) + 1));
    line = `You are on floor ${floor} of ${c.floors.count}`;
  }
  $('sub').textContent = line;
  $('count').textContent = visited.size ? `${visited.size} explored` : '';
}

// ---- loop ----
let last = performance.now(), slow = 0;
city.ready.then(() => { city.update(player.feet.x, player.feet.z); });
applySky();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (!paused) hour = (hour + (dt * 24) / DAY_SECONDS) % 24;
  if (Math.abs(hour - lastSky) > 0.02) { lastSky = hour; applySky(); $('time').textContent = clockText(); }

  const key = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);
  let fwd = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown');
  let side = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft');
  if (stick) { fwd -= stick.dy; side += stick.dx; }
  const len = Math.hypot(fwd, side);
  if (len > 1) { fwd /= len; side /= len; }
  const speed = running || key('ShiftLeft', 'ShiftRight') ? 9 : 3.6;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const vx = (-sin * fwd + cos * side) * speed, vz = (-cos * fwd - sin * side) * speed;
  if (Object.keys(city.textures).length) {
    player.step(dt, vx, vz, city.bodies());
    city.blockUnloaded(player.feet);
  }

  camera.position.set(player.feet.x, player.feet.y + EYE, player.feet.z);
  // smooth the little hops when climbing steps
  if (Math.abs(camera.position.y - (frame.eye ?? camera.position.y)) < 0.6) camera.position.y = THREE.MathUtils.damp(frame.eye ?? camera.position.y, camera.position.y, 18, dt);
  frame.eye = camera.position.y;
  camera.rotation.set(pitch, yaw, 0);
  sky.mesh.position.copy(camera.position);
  scene.fog.near = (now * 0.0009) % 4000; // drift clock, see fog.js
  const snap = (v) => Math.round(v / PITCH) * PITCH;
  ground.mesh.position.set(snap(player.feet.x), -0.01, snap(player.feet.z));
  lamps.group.position.set(snap(player.feet.x), 0, snap(player.feet.z));
  // a soft light that comes with you indoors
  const indoors = city.inside(player.feet.x, player.feet.z);
  torch.position.copy(camera.position);
  torch.intensity = THREE.MathUtils.damp(torch.intensity, indoors ? 8 : city.night * 1.2, 6, dt);

  slow += dt;
  if (slow > 0.2) {
    slow = 0;
    city.update(player.feet.x, player.feet.z);
    describe(-sin, -cos);
    let loading = 0;
    for (const e of city.entries.values()) if (!e.shell) loading++;
    $('loading').hidden = loading < 12;
  }
  if (high) { updateShadows(); updateLampLights(); }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__city = {
  city, player, renderer,
  look(y, p) { yaw = y; pitch = p; },
  time(h) { hour = h; paused = true; lastSky = -1; },
};
