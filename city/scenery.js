// Ground, street lamps and the very distant skyline.
import * as THREE from 'three';
import { PITCH, BLOCK, STREET } from './lots.js';

const fogParts = (uniforms) => THREE.UniformsUtils.merge([THREE.UniformsLib.fog, uniforms]);

export function makeGround() {
  const uniforms = { night: { value: 1 }, road: { value: new THREE.Vector3(0.045, 0.047, 0.055) }, lines: { value: 1 } };
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec2 w;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n w = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = `
      uniform vec3 road; uniform float night, lines; varying vec2 w;
      const float P = ${PITCH.toFixed(1)}, B = ${BLOCK.toFixed(1)};
      float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    ` + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec2 q = mod(w + P * 0.5, P) - P * 0.5;           // position relative to the block centre
        vec2 a = abs(q);
        bool street = max(a.x, a.y) > B * 0.5 + 2.5;
        bool walk = !street && max(a.x, a.y) > B * 0.5 - 0.6;
        float speck = hash(floor(w * 3.0)) * 0.1 + 0.95;
        vec3 c = street ? road : walk ? vec3(0.22, 0.22, 0.23) : vec3(0.09, 0.1, 0.085);
        if (walk && (fract(w.x / 1.6) < 0.03 || fract(w.y / 1.6) < 0.03)) c *= 0.7;
        // unpainted streets are cobbled or trodden earth
        if (street && lines < 0.5) c *= 0.7 + 0.6 * hash(floor(w * 2.2 + vec2(0.5 * mod(floor(w.y * 2.2), 2.0), 0.0)));
        if (street && lines > 0.5) {
          bool alongX = a.y > B * 0.5 + 2.5 && a.x < B * 0.5;
          bool alongZ = a.x > B * 0.5 + 2.5 && a.y < B * 0.5;
          if (alongX && abs(a.y - P * 0.5) < 0.09 && fract(w.x / 4.0) < 0.55) c = vec3(0.55, 0.45, 0.14);
          if (alongZ && abs(a.x - P * 0.5) < 0.09 && fract(w.y / 4.0) < 0.55) c = vec3(0.55, 0.45, 0.14);
        }
        // warm pools under the lamps, which stand every 18.5 m along each kerb
        float kerb = B * 0.5 + 2.2;
        float dx = length(vec2(a.x - kerb, mod(q.y, 18.5) - 9.25));
        float dz = length(vec2(a.y - kerb, mod(q.x, 18.5) - 9.25));
        float pool = max(1.0 - min(dx, dz) / 9.0, 0.0);
        diffuseColor.rgb = c * speck;
        totalEmissiveRadiance += c * speck * vec3(1.0, 0.68, 0.32) * pool * pool * 3.2 * night;
      }`);
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), material);
  mesh.position.y = -0.01;
  mesh.receiveShadow = true;
  return { mesh, uniforms };
}

/** Lamp positions relative to a block centre. */
export const LAMP_SPOTS = [];
for (let s = -27.75; s < BLOCK / 2; s += 18.5) for (const side of [-BLOCK / 2 - 2.2, BLOCK / 2 + 2.2]) LAMP_SPOTS.push([side, s], [s, side]);

// a soft cone of lit mist: brightest at the lamp, fading towards the ground and at its edges
function shaftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { night: { value: 1 } },
    vertexShader: `
      varying float vDown, vEdge, vFade;
      void main(){
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 toEye = cameraPosition - world.xyz;
        vDown = uv.y;
        vEdge = abs(dot(normalize(normal.xz + 1e-5), normalize(toEye.xz + 1e-5)));
        float d = length(toEye);
        vFade = smoothstep(1.5, 7.0, d) * (1.0 - smoothstep(55.0, 110.0, d));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float night; varying float vDown, vEdge, vFade;
      void main(){
        float a = pow(vDown, 1.6) * pow(vEdge, 2.0) * vFade * night * 0.38;
        gl_FragColor = vec4(1.0, 0.72, 0.38, a);
      }`,
  });
}

export function makeLamps(reach = 2) {
  const spots = [];
  for (let bx = -reach; bx <= reach; bx++) for (let bz = -reach; bz <= reach; bz++) {
    for (const [x, z] of LAMP_SPOTS) spots.push([bx * PITCH + x, bz * PITCH + z]);
  }
  const group = new THREE.Group();
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.11, 5, 6).translate(0, 2.5, 0), new THREE.MeshLambertMaterial({ color: '#30343c' }), spots.length);
  const headMaterial = new THREE.MeshBasicMaterial({ color: '#ffd08a' });
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 8, 6).translate(0, 5.1, 0), headMaterial, spots.length);
  const m = new THREE.Matrix4();
  const cone = new THREE.CylinderGeometry(0.2, 3.4, 5, 16, 1, true).translate(0, 2.55, 0);
  const shafts = new THREE.InstancedMesh(cone, shaftMaterial(), spots.length);
  spots.forEach(([x, z], i) => { m.makeTranslation(x, 0, z); post.setMatrixAt(i, m); head.setMatrixAt(i, m); shafts.setMatrixAt(i, m); });
  post.frustumCulled = head.frustumCulled = shafts.frustumCulled = false;
  post.castShadow = true;
  group.add(post, head, shafts);
  return { group, headMaterial, shafts: shafts.material.uniforms };
}

// Distant buildings: one instanced box each, with windows painted by the shader.
export function makeSkyline(capacity) {
  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: fogParts({ light: { value: new THREE.Color() }, night: { value: 1 } }),
    vertexShader: `
      attribute vec3 tint; attribute vec3 size; attribute float seed;
      varying vec3 vTint, vLocal, vNormal, vSize; varying float vSeed;
      #include <fog_pars_vertex>
      void main(){
        vTint = tint; vSize = size; vSeed = seed; vNormal = normal; vLocal = position * size;
        vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 light; uniform float night;
      varying vec3 vTint, vLocal, vNormal, vSize; varying float vSeed;
      #include <fog_pars_fragment>
      void main(){
        float side = abs(vNormal.y) < 0.5 ? 1.0 : 0.0;
        float u = abs(vNormal.x) > 0.5 ? vLocal.z : vLocal.x;
        vec2 g = vec2(u / 2.6, vLocal.y / 3.2);
        vec2 f = fract(g);
        float win = side * step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.78);
        float lit = step(0.66, fract(sin(dot(floor(g) + vSeed + vNormal.xz * 7.0, vec2(12.9898,78.233))) * 43758.5453));
        float shade = 0.75 + 0.25 * abs(vNormal.x) + 0.35 * max(vNormal.y, 0.0);
        vec3 wall = vTint * light * shade;
        vec3 glass = mix(vTint * light * 0.45, vec3(1.0, 0.68, 0.3), lit * night);
        gl_FragColor = vec4(mix(wall, glass, win), 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const size = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const seed = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  geometry.setAttribute('tint', tint);
  geometry.setAttribute('size', size);
  geometry.setAttribute('seed', seed);
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4(), c = new THREE.Color();
  const set = (lots) => {
    const n = Math.min(capacity, lots.length);
    for (let i = 0; i < n; i++) {
      const l = lots[i];
      m.makeScale(l.w, l.height, l.d).setPosition(l.x, 0, l.z);
      mesh.setMatrixAt(i, m);
      c.set(l.config.materials.wall);
      tint.setXYZ(i, c.r, c.g, c.b);
      size.setXYZ(i, l.w, l.height, l.d);
      seed.setX(i, l.seed % 97);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = tint.needsUpdate = size.needsUpdate = seed.needsUpdate = true;
  };
  return { mesh, uniforms: material.uniforms, set };
}
