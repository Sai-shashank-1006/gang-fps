import { Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GUNS } from './rules.js';

// The six guns: public/guns/<key>.glb, from Documents\Skullbonk\SKULLBONK_WEAPONS. Each is one mesh with its ink
// outline built in, real size in metres, its origin on top of the grip and its muzzle toward +z. Light and shade
// are painted into the texture, so they need no lights. One geometry and material per gun, shared by my hands and
// every other player's.
const MUZZLE = { // where the shot leaves the barrel (the weapons' README)
  pistol: [0, 0.051, 0.194], ar: [0, 0.051, 0.506], smg: [0, 0.042, 0.364], lmg: [0, 0.07, 0.606], dmr: [0, 0.06, 0.644], shotgun: [0, 0.082, 0.51],
};
const loader = new GLTFLoader();
export const GUN_MODELS = Object.fromEntries(await Promise.all(Object.keys(GUNS).map(async key => {
  const { geometry, material } = (await loader.loadAsync(`${import.meta.env.BASE_URL}guns/${key}.glb`)).scene.getObjectByProperty('isMesh', true);
  geometry.computeBoundingBox(); // its top, for lining up the sights when aiming
  return [key, { geometry, material: new MeshBasicMaterial({ map: material.map }), muzzle: new Vector3(...MUZZLE[key]) }];
})));

// A mesh showing gun `key`, or turned into it.
export const gunMesh = (key, mesh = new Mesh()) => {
  mesh.geometry = GUN_MODELS[key].geometry;
  mesh.material = GUN_MODELS[key].material;
  mesh.userData.key = key;
  return mesh;
};
