import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// The SkullBonk skeleton (public/skullbonk.glb, exported from IoSkeleton.blend): the players are copies of it
// (avatars.js), and its skull is the monument in the middle of the map (props.js).
export const MODEL = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'skullbonk.glb');
