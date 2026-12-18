import { DirectionalLight, HemisphereLight, MeshLambertMaterial, OrthographicCamera, Scene } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { HATS } from './rules.js';
import { HAT_NAMES, wearHat } from './hats.js';
import { MODEL } from './model.js';
import { room, send } from './net.js';

// Choosing my headwear: the Headwear screen, opened from the start, room and pause screens, with a picture of the
// skeleton in every hat. The choice is kept on this device and sent to the server, which tells everyone.
const $ = id => document.getElementById(id), SIZE = 220; // px, each picture
const pictures = {};
export let myHat = HATS.includes(localStorage.getItem('hat')) ? localStorage.getItem('hat') : 'none';

function choose(key) {
  myHat = key;
  localStorage.setItem('hat', key);
  for (const b of $('hatList').children) b.classList.toggle('on', b.dataset.hat === key);
  for (const c of document.querySelectorAll('.openHats canvas')) c.getContext('2d').drawImage(pictures[key], 0, 0);
  if (room.myId) send({ t: 'hat', hat: key });
}

// Takes the pictures with the game's own renderer, side by side, before it draws its first frame.
export function openWardrobe(renderer) {
  const scene = new Scene(), model = clone(MODEL.scene), cam = new OrthographicCamera(-0.68, 0.68, 0.68, -0.68, 0.1, 10);
  const skin = model.getObjectByProperty('isMesh', true), sun = new DirectionalLight(0xfff4e6, 2);
  skin.material = new MeshLambertMaterial({ map: skin.material.map, flatShading: true });
  sun.position.set(1, 2, 3);
  model.rotation.y = -0.4;
  scene.add(model, sun, new HemisphereLight(0xffffff, 0x7a6a9e, 2));
  cam.position.set(0, 1.5, 4);
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x3a2d5c);
  for (const key of HATS) {
    wearHat(model, key);
    renderer.clear();
    renderer.render(scene, cam);
    const c = pictures[key] = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    c.getContext('2d').drawImage(renderer.domElement, 0, 0);
    const b = $('hatList').appendChild(document.createElement('button'));
    b.dataset.hat = key;
    b.append(c, HAT_NAMES[key]);
    b.onclick = () => choose(key);
  }
  renderer.setClearColor(0);
  skin.material.dispose();
  for (const b of document.querySelectorAll('.openHats')) {
    b.prepend(Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }));
    b.onclick = () => { $('hats').hidden = false; };
  }
  $('hatsDone').onclick = () => { $('hats').hidden = true; };
  choose(myHat);
}
