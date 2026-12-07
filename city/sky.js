// Day and night: one clock drives the sky, the lights, the fog, the windows and the street lamps.
import * as THREE from 'three';

const KEYS = [ // hour, sky top, horizon, sunlight colour, sun strength, ambient, night (0..1)
  [0, '#03050f', '#252c46', '#8fa8ff', 0.65, 0.6, 1],
  [5, '#0a1030', '#33294a', '#8fa8ff', 0.55, 0.6, 1],
  [6.5, '#3a5a9a', '#f2a06a', '#ffb877', 1.7, 0.8, 0.45],
  [9, '#4a8ede', '#bcd8f2', '#fff0da', 2.9, 1.1, 0],
  [15, '#3f84d8', '#c6def4', '#fff4e4', 3.0, 1.15, 0],
  [17.8, '#3b5698', '#ff9a5c', '#ff9d52', 2.4, 0.8, 0.3],
  [19.3, '#17204e', '#8a4a70', '#c58ac0', 0.8, 0.7, 0.8],
  [21, '#03050f', '#272e4a', '#8fa8ff', 0.65, 0.6, 1],
  [24, '#03050f', '#252c46', '#8fa8ff', 0.65, 0.6, 1],
];

export function skyAt(hour) {
  let i = 0;
  while (i < KEYS.length - 2 && hour >= KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = (hour - a[0]) / (b[0] - a[0]);
  const col = (n) => new THREE.Color(a[n]).lerp(new THREE.Color(b[n]), k);
  const num = (n) => a[n] + (b[n] - a[n]) * k;
  return { top: col(1), horizon: col(2), sun: col(3), sunPower: num(4), ambient: num(5), night: num(6) };
}

export function makeSky() {
  const uniforms = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, night: { value: 1 } };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top, horizon, sunDir; uniform float night; varying vec3 d;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      void main(){
        vec3 n = normalize(d);
        vec3 c = mix(horizon, top, pow(clamp(n.y, 0.0, 1.0), 0.55));
        vec3 cell = floor(n * 220.0);
        c += vec3(step(0.9975, h(cell))) * h(cell + 1.0) * night * smoothstep(0.03, 0.3, n.y);
        // the sun by day, the moon opposite it by night
        float s = dot(n, sunDir), m = dot(n, -sunDir);
        c += vec3(1.0, 0.85, 0.55) * (smoothstep(0.9993, 0.9996, s) + pow(max(s, 0.0), 180.0) * 0.35) * (1.0 - night * 0.8);
        c += vec3(0.8, 0.86, 1.0) * (smoothstep(0.9995, 0.9997, m) + pow(max(m, 0.0), 400.0) * 0.15) * night;
        c = mix(c, horizon, exp(-max(n.y, 0.0) * 5.0));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
