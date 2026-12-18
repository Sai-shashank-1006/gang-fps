import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// The SkullBonk skeleton (public/skullbonk.glb, exported from IoSkeleton.blend): the players are copies of it
// (avatars.js), and its skull is the monument in the middle of the map (props.js).
const load = name => new GLTFLoader().loadAsync(import.meta.env.BASE_URL + name);
const [model, holds] = await Promise.all([load('skullbonk.glb'), load('holds.glb')]);
export const MODEL = model;
// How the players hold, fire and reload each gun: the TP_ clips of Documents\Skullbonk\SKULLBONK_TP_ANIMS, for the same
// bones plus weapon_r in the right hand, which the gun hangs from: every clip puts it on that gun's own grip.
export const HOLDS = holds.animations;
MODEL.scene.getObjectByName('hand_r').add(holds.scene.getObjectByName('weapon_r'));
