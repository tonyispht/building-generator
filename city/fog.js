// Height fog with slowly drifting banks, patched into three.js so every material shares it.
// It reuses the standard fog uniforms: fogFar = how far you can see, fogNear = drift clock in metres.
import * as THREE from 'three';

THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vFogRay;
#endif`;

THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogRay = mvPosition.xyz * mat3(viewMatrix); // camera to vertex, in world axes
#endif`;

THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogNear, fogFar;
  varying vec3 vFogRay;
  float fogHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float fogNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(fogHash(i), fogHash(i + vec3(1,0,0)), f.x), mix(fogHash(i + vec3(0,1,0)), fogHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(fogHash(i + vec3(0,0,1)), fogHash(i + vec3(1,0,1)), f.x), mix(fogHash(i + vec3(0,1,1)), fogHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
#endif`;

THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  {
    float dist = length(vFogRay);
    // sample the drifting banks part way along the line of sight
    vec3 wind = vec3(fogNear, 0.0, fogNear * 0.4);
    vec3 a = cameraPosition + vFogRay * min(1.0, 35.0 / max(dist, 1.0)) + wind;
    vec3 b = cameraPosition + vFogRay * min(1.0, 90.0 / max(dist, 1.0)) + wind * 0.6;
    float banks = fogNoise(a * vec3(0.045, 0.11, 0.045)) * 0.55 + fogNoise(b * vec3(0.022, 0.06, 0.022)) * 0.45;
    // thicker near the ground, thinner up among the towers
    float height = max(cameraPosition.y + vFogRay.y * 0.6, 0.0);
    float thick = mix(1.3, 0.85, smoothstep(2.0, 45.0, height)) * (0.15 + banks * banks * 3.2);
    float fogFactor = 1.0 - exp(-pow(max(dist - 14.0, 0.0) / fogFar, 1.7) * thick);
    // low mist hugging the street, even close by
    fogFactor = max(fogFactor, exp(-max(cameraPosition.y + vFogRay.y, 0.0) / 1.6) * smoothstep(5.0, 45.0, dist) * smoothstep(0.35, 0.75, banks) * 0.8);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  }
#endif`;
