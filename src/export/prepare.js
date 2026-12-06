// Turns a preview model into an export-ready copy: units, up axis, pivot and baked textures.
import * as THREE from 'three';

export const UNITS = { m: { label: 'Metres', scale: 1 }, cm: { label: 'Centimetres', scale: 100 }, mm: { label: 'Millimetres', scale: 1000 }, ft: { label: 'Feet', scale: 3.280839895 }, in: { label: 'Inches', scale: 39.37007874 } };

/**
 * Transform shared by every file of one export, so LODs and collision line up exactly.
 * With pivot on, the origin is the centre of LOD0's base at ground level (a basement stays below it).
 */
export function exportMatrix(reference, { units = 'm', up = 'y', pivot = true } = {}) {
  const m = new THREE.Matrix4();
  if (pivot) {
    const box = new THREE.Box3().setFromObject(reference);
    m.makeTranslation(-(box.min.x + box.max.x) / 2, -Math.max(0, box.min.y), -(box.min.z + box.max.z) / 2);
  }
  if (up === 'z') m.premultiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
  const s = UNITS[units].scale;
  return m.premultiply(new THREE.Matrix4().makeScale(s, s, s));
}

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSRGB = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export const color = { toLinear, toSRGB };

// Greyscale detail map x material colour, multiplied in linear light like the renderer does.
export function tintedPixels(map, tint) {
  const src = map.image.data;
  const out = new Uint8Array(src.length);
  const lut = [tint.r, tint.g, tint.b].map((c) => new Uint8Array(256).map((_, v) => Math.round(toSRGB(toLinear(v / 255) * c) * 255)));
  for (let i = 0; i < src.length; i += 4) {
    out[i] = lut[0][src[i]];
    out[i + 1] = lut[1][src[i + 1]];
    out[i + 2] = lut[2][src[i + 2]];
    out[i + 3] = 255;
  }
  return out;
}

export function averageBrightness(map) {
  if (!map) return 1;
  const d = map.image.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 64) sum += toLinear(d[i] / 255);
  return sum / Math.ceil(d.length / 64);
}

/**
 * @returns { group, textures: [{ name, pixels, width, height, texture }] }
 * Materials are copies; with bake on, each textured one gets its own colour-baked image.
 */
export function prepareModel(source, matrix, { bake = true } = {}) {
  const group = new THREE.Group();
  group.name = source.name;
  const materials = new Map();
  const textures = [];

  const convert = (m) => {
    if (materials.has(m)) return materials.get(m);
    const out = new THREE.MeshStandardMaterial({
      name: m.name, color: m.color.clone(), roughness: m.roughness ?? 1, metalness: m.metalness ?? 0,
      transparent: m.transparent, opacity: m.opacity, vertexColors: m.vertexColors, side: m.side,
    });
    if (m.emissive?.getHex()) { out.emissive.copy(m.emissive); out.emissiveIntensity = 1; }
    out.userData.source = m;
    if (bake && m.map) {
      const { width, height } = m.map.image;
      const pixels = tintedPixels(m.map, m.color);
      const texture = new THREE.DataTexture(pixels, width, height);
      texture.name = `${m.name}_${m.map.name}`;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      out.map = texture;
      out.color.set(0xffffff);
      textures.push({ name: texture.name, pixels, width, height, material: out });
    }
    materials.set(m, out);
    return out;
  };

  source.traverse((o) => {
    if (!o.isMesh) return;
    const geometry = o.geometry.clone().applyMatrix4(matrix);
    const normal = geometry.attributes.normal;
    if (normal) geometry.normalizeNormals();
    const mesh = new THREE.Mesh(geometry, convert(o.material));
    mesh.name = o.name;
    mesh.userData = { ...o.userData };
    group.add(mesh);
  });
  group.updateMatrixWorld(true);
  return { group, textures };
}

export function disposeModel({ group }) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    o.material.map?.dispose();
    o.material.dispose();
  });
}
