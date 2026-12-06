// One material per slot. Textured slots share the greyscale map and are tinted by colour.
import * as THREE from 'three';
import { texturePixels, TEXTURE_SIZE, TILE_METRES } from './textures.js';

export const SLOTS = ['wall', 'interior', 'roof', 'trim', 'floor', 'base', 'metal', 'door', 'accent', 'glass', 'glassLit', 'glow'];

function slotSpecs(m) {
  return {
    wall: { color: m.wall, texture: m.wallTexture, roughness: ['panels', 'corrugated'].includes(m.wallTexture) ? 0.5 : 0.9, metalness: ['panels', 'corrugated'].includes(m.wallTexture) ? 0.45 : 0 },
    interior: { color: '#e9e3d6', texture: 'plaster', roughness: 0.95 },
    roof: { color: m.roof, texture: m.roofTexture, roughness: 0.8 },
    trim: { color: m.trim, roughness: 0.75 },
    floor: { color: '#a58259', texture: 'floor', roughness: 0.8 },
    base: { color: m.base, texture: m.baseTexture, roughness: 0.95 },
    metal: { color: '#5a6068', roughness: 0.4, metalness: 0.7 },
    door: { color: m.door, texture: 'planks', roughness: 0.7 },
    accent: { color: m.accent, roughness: 0.65 },
    glass: { color: m.glass, roughness: 0.12, metalness: 0.35 },
    glassLit: { color: '#ffd9a0', roughness: 0.3, emissive: '#ffb547' },
    glow: { color: m.accent, roughness: 0.4, emissive: m.accent },
  };
}

export function tileSizes(cfg) {
  const out = {};
  for (const [slot, s] of Object.entries(slotSpecs(cfg.materials))) out[slot] = TILE_METRES[s.texture] || 2;
  return out;
}

function dataTexture(type) {
  const pixels = texturePixels(type);
  if (!pixels) return null;
  const t = new THREE.DataTexture(pixels, TEXTURE_SIZE, TEXTURE_SIZE, THREE.RGBAFormat);
  t.name = type;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function makeMaterials(cfg, { interior = false, vertexColors = false } = {}) {
  const mats = {};
  for (const [slot, s] of Object.entries(slotSpecs(cfg.materials))) {
    const m = new THREE.MeshStandardMaterial({ name: slot, color: s.color, roughness: s.roughness, metalness: s.metalness || 0, vertexColors });
    if (s.texture) m.map = dataTexture(s.texture);
    if (s.emissive) { m.emissive.set(s.emissive); m.emissiveIntensity = 0.9; }
    // panes are single faces, visible from both sides when you can stand inside
    if (interior && (slot === 'glass' || slot === 'glassLit')) m.side = THREE.DoubleSide;
    if (slot === 'glass' && interior) { m.transparent = true; m.opacity = 0.5; m.depthWrite = false; }
    mats[slot] = m;
  }
  return mats;
}
