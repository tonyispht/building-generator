// Using an LOD export in three.js: three detail levels plus an invisible collision world.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Octree } from 'three/addons/math/Octree.js';

export async function loadBuilding(scene, folder = './') {
  const loader = new GLTFLoader();
  const load = async (file) => (await loader.loadAsync(folder + file)).scene;
  const [lod0, lod1, lod2, collision] = await Promise.all(
    ['NAME_LOD0.glb', 'NAME_LOD1.glb', 'NAME_LOD2.glb', 'NAME_collision.glb'].map(load));

  const lod = new THREE.LOD();
  lod.addLevel(lod0, 0);
  lod.addLevel(lod1, 40); // metres from the camera; tune to taste
  lod.addLevel(lod2, 100);
  scene.add(lod);

  // Triangle collision (see three.js "games_fps" example). Don't add `collision` to the scene.
  // For Rapier or cannon-es, make one convex hull from each mesh in `collision` instead.
  collision.position.copy(lod.position);
  collision.updateMatrixWorld(true);
  const world = new Octree().fromGraphNode(collision);
  return { lod, world };
}
