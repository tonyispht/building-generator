// Keeps the right level of detail around the player: full buildings, shells, then the skyline.
import * as THREE from 'three';
import { lotAt, PITCH } from './lots.js';
import { makeOctree } from './player.js';
import { TILE_METRES, TEXTURE_SIZE } from '../src/core/textures.js';

const FULL_IN = 36, FULL_OUT = 50, SHELL_IN = 135, SHELL_OUT = 165, FAR = 5; // metres, metres, blocks

/** Distance from a point to a lot's footprint rectangle. */
export const gap = (l, x, z) => Math.hypot(Math.max(Math.abs(x - l.x) - l.w / 2, 0), Math.max(Math.abs(z - l.z) - l.d / 2, 0));

export class City {
  constructor(scene, workerUrl, skyline) {
    this.scene = scene;
    this.skyline = skyline;
    this.world = 1;
    this.theme = 'mixed';
    this.version = 0;
    this.entries = new Map(); // key -> { lot, shell, full }
    this.cache = new Map();
    this.jobs = new Map();
    this.nextJob = 1;
    this.textures = {};
    this.materials = new Map();
    this.night = 1;
    this.changed = true; // something that casts a shadow appeared or went
    this.shellMaterial = this.makeShellMaterial();
    const n = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
    this.workers = Array.from({ length: n }, () => {
      const w = new Worker(workerUrl);
      w.busy = false;
      w.onmessage = ({ data }) => {
        const job = this.jobs.get(data.id);
        this.jobs.delete(data.id);
        w.busy = false;
        if (data.error) console.error(data.error);
        job?.done(data.result);
        this.pump();
      };
      return w;
    });
    this.ready = new Promise((resolve) => {
      this.send(this.workers[0], 'textures', null, (pixels) => {
        for (const [name, data] of Object.entries(pixels)) {
          const t = new THREE.DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE, THREE.RGBAFormat);
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.colorSpace = THREE.SRGBColorSpace;
          t.magFilter = THREE.LinearFilter;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.generateMipmaps = true;
          t.anisotropy = 4;
          t.needsUpdate = true;
          this.textures[name] = t;
        }
        resolve();
      });
    });
    this.queue = [];
    this.x = 0; this.z = 0;
    this.skylineStale = true;
    this.block = '';
  }

  send(worker, kind, config, done) {
    const id = this.nextJob++;
    worker.busy = true;
    this.jobs.set(id, { done });
    worker.postMessage({ id, kind, config });
  }

  pump() {
    for (const w of this.workers) {
      if (w.busy || !this.queue.length) continue;
      const job = this.queue.shift();
      const { entry, kind } = job;
      entry.pending[kind] = 'working';
      const version = this.version;
      this.send(w, kind, entry.lot.config, (result) => {
        delete entry.pending[kind];
        if (version !== this.version || this.entries.get(entry.lot.key) !== entry || !result) return;
        if (kind === 'shell') this.addShell(entry, result);
        else this.addFull(entry, result);
      });
    }
  }

  lot(bx, bz, k) {
    const key = `${bx}:${bz}:${k}`;
    let l = this.cache.get(key);
    if (!l) {
      if (this.cache.size > 6000) this.cache.clear();
      this.cache.set(key, (l = lotAt(this.world, bx, bz, k, this.theme)));
    }
    return l;
  }

  makeShellMaterial() {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.shadowSide = THREE.DoubleSide;
    this.shellNight = { value: 1 };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.night = this.shellNight;
      shader.vertexShader = 'attribute float glow; varying float vGlow;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGlow = glow;');
      shader.fragmentShader = 'uniform float night; varying float vGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vGlow * night * 1.1;\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.18, 0.26), vGlow * (1.0 - night));');
    };
    return material;
  }

  material(mat, vertexColors) {
    const key = `${JSON.stringify(mat)}${vertexColors}`;
    let m = this.materials.get(key);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color: mat.color, vertexColors, map: mat.map ? this.textures[mat.map] : null });
      if (mat.double) m.side = THREE.DoubleSide;
      if (mat.opacity < 1) { m.transparent = true; m.opacity = 0.4; m.depthWrite = false; }
      if (mat.emissive) m.emissive.setHex(mat.emissive);
      m.shadowSide = THREE.DoubleSide;
      m.userData = { slot: mat.slot, base: mat.color };
      this.materials.set(key, m);
      this.tintMaterial(m);
    }
    return m;
  }

  // lit windows and neon switch off in daylight
  tintMaterial(m) {
    const { slot, base } = m.userData;
    if (slot === 'glassLit') {
      m.color.setHex(0x31465e).lerp(new THREE.Color(base), this.night);
      m.emissiveIntensity = this.night * 0.95;
    } else if (slot === 'glow') m.emissiveIntensity = 0.15 + this.night * 0.85;
  }

  setNight(night) {
    this.night = night;
    this.shellNight.value = night;
    for (const m of this.materials.values()) this.tintMaterial(m);
  }

  place(object, lot) {
    object.position.set(lot.x, 0, lot.z);
    object.rotation.y = lot.turn > 0 ? 0 : Math.PI;
    object.updateMatrixWorld(true);
    object.matrixAutoUpdate = false;
    this.scene.add(object);
    this.changed = true;
  }

  addShell(entry, r) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(r.col, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(r.glow, 1));
    g.setIndex(new THREE.BufferAttribute(r.index, 1));
    entry.shell = new THREE.Mesh(g, this.shellMaterial);
    entry.shell.castShadow = entry.shell.receiveShadow = true;
    this.place(entry.shell, entry.lot);
    entry.shell.visible = !entry.full;
    this.skylineStale = true;
  }

  addFull(entry, r) {
    if (gap(entry.lot, this.x, this.z) > FULL_OUT) return;
    const group = new THREE.Group();
    for (const m of r.meshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
      if (m.col) g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
      g.setIndex(new THREE.BufferAttribute(m.index, 1));
      const mesh = new THREE.Mesh(g, this.material(m.mat, Boolean(m.col)));
      mesh.castShadow = !m.mat.slot.startsWith('glass');
      mesh.receiveShadow = m.mat.slot !== 'glass';
      group.add(mesh);
    }
    const { lot } = entry;
    this.place(group, lot);
    entry.full = { group, body: { x: lot.x, z: lot.z, turn: lot.turn, tree: makeOctree(r.collision, r.grid), reach: Math.max(lot.w, lot.d) / 2 + 6 }, stair: r.info.stair };
    if (entry.shell) entry.shell.visible = false;
    else this.skylineStale = true;
  }

  dropFull(entry) {
    if (!entry.full) return;
    this.scene.remove(entry.full.group);
    entry.full.group.children.forEach((m) => m.geometry.dispose());
    entry.full = null;
    if (entry.shell) entry.shell.visible = true;
    this.changed = true;
    this.skylineStale = true;
  }

  dropShell(entry) {
    if (!entry.shell) return;
    this.scene.remove(entry.shell);
    entry.shell.geometry.dispose();
    entry.shell = null;
    this.changed = true;
    this.skylineStale = true;
  }

  reset(world, theme = this.theme) {
    for (const e of this.entries.values()) { this.dropFull(e); this.dropShell(e); }
    this.entries.clear();
    this.cache.clear();
    this.queue = [];
    this.world = world;
    this.theme = theme;
    this.version++;
    this.skylineStale = true;
  }

  update(x, z) {
    this.x = x; this.z = z;
    const bx = Math.round(x / PITCH), bz = Math.round(z / PITCH);
    const reach = Math.ceil(SHELL_IN / PITCH);
    for (let i = bx - reach; i <= bx + reach; i++) for (let j = bz - reach; j <= bz + reach; j++) for (let k = 0; k < 4; k++) {
      const lot = this.lot(i, j, k);
      if (gap(lot, x, z) < SHELL_IN && !this.entries.has(lot.key)) this.entries.set(lot.key, { lot, pending: {}, shell: null, full: null });
    }
    const wanted = [];
    for (const [key, e] of this.entries) {
      const d = gap(e.lot, x, z);
      if (d > SHELL_OUT) { this.dropFull(e); this.dropShell(e); this.entries.delete(key); continue; }
      if (d > FULL_OUT) this.dropFull(e);
      if (!e.shell && e.pending.shell !== 'working') wanted.push({ entry: e, kind: 'shell', rank: d + 20 });
      if (!e.full && d < FULL_IN && e.pending.full !== 'working') wanted.push({ entry: e, kind: 'full', rank: d - 30 });
    }
    this.queue = wanted.sort((a, b) => a.rank - b.rank);
    this.pump();

    const block = `${bx}:${bz}`;
    if (this.skylineStale || block !== this.block) {
      this.block = block;
      this.skylineStale = false;
      const far = [];
      for (let i = bx - FAR; i <= bx + FAR; i++) for (let j = bz - FAR; j <= bz + FAR; j++) for (let k = 0; k < 4; k++) {
        const e = this.entries.get(`${i}:${j}:${k}`);
        if (!e || (!e.shell && !e.full)) far.push(this.lot(i, j, k));
      }
      this.skyline.set(far);
    }
  }

  bodies() {
    const out = [];
    for (const e of this.entries.values()) if (e.full) out.push(e.full.body);
    return out;
  }

  /** A building that has not finished loading is solid, so you cannot walk into thin walls. */
  blockUnloaded(p) {
    for (const e of this.entries.values()) {
      if (e.full) continue;
      const l = e.lot, m = 0.4;
      const dx = p.x - l.x, dz = p.z - l.z, ox = l.w / 2 + m - Math.abs(dx), oz = l.d / 2 + m - Math.abs(dz);
      if (ox <= 0 || oz <= 0) continue;
      if (ox < oz) p.x += Math.sign(dx || 1) * ox;
      else p.z += Math.sign(dz || 1) * oz;
    }
  }

  inside(x, z) {
    for (const e of this.entries.values()) if (gap(e.lot, x, z) === 0 && e.full) return e;
    return null;
  }

  nearest(x, z, dirX, dirZ) {
    let best = null, score = 45;
    for (const e of this.entries.values()) {
      const dx = e.lot.x - x, dz = e.lot.z - z, d = Math.hypot(dx, dz) || 1;
      // favour what is in front of you
      const s = gap(e.lot, x, z) + (1 - (dx * dirX + dz * dirZ) / d) * 18;
      if (s < score) { score = s; best = e; }
    }
    return best;
  }
}
