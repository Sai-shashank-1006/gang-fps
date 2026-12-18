import { AnimationMixer, AnimationUtils, Box3, CanvasTexture, CircleGeometry, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { HATS } from './rules.js';
import { HAT_NAMES, wearHat } from './hats.js';
import { MODEL, HOLDS } from './model.js';
import { gunMesh } from './gunmodels.js';
import { room, send } from './net.js';

// Choosing my headwear. On the start screen: my skeleton, live and wearing it, and a card of hats beside it. From the
// room and pause screens: the Headwear screen, with a picture of the skeleton in every hat. The choice is kept on this
// device and sent to the server, which tells everyone.
const $ = id => document.getElementById(id), SIZE = 220; // px, each picture
const worn = {}; // the pictures of the skeleton in each hat
export let myHat = HATS.includes(localStorage.getItem('hat')) ? localStorage.getItem('hat') : 'none';

// My skeleton with its gun, breathing.
const doll = clone(MODEL.scene), skin = doll.getObjectByProperty('isMesh', true), gun = gunMesh('ar');
skin.material = new MeshLambertMaterial({ map: skin.material.map, flatShading: true });
skin.frustumCulled = false;
const scene = new Scene(), sun = new DirectionalLight(0xfff4e6, 2);
sun.position.set(1, 2, 3);
scene.add(doll, sun, new HemisphereLight(0xffffff, 0x7a6a9e, 2));

function choose(key) {
  myHat = key;
  localStorage.setItem('hat', key);
  wearHat(doll, key);
  for (const b of document.querySelectorAll('[data-hat]')) b.classList.toggle('on', b.dataset.hat === key);
  for (const c of document.querySelectorAll('.openHats canvas')) c.getContext('2d').drawImage(worn[key], 0, 0);
  $('hatName').textContent = HAT_NAMES[key];
  if (room.myId) send({ t: 'hat', hat: key });
}

// Takes the pictures with the game's own renderer before it draws its first frame, and fills the two lists of hats.
export function openWardrobe(renderer) {
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10), box = new Box3(), mid = new Vector3(), size = new Vector3();
  const picture = (x, y, half, color) => { // `half` metres from its middle (x, y) to its edges
    cam.position.set(x, y, 4);
    cam.zoom = 1 / half;
    cam.updateProjectionMatrix();
    renderer.setClearColor(color);
    renderer.clear();
    renderer.render(scene, cam);
    const c = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    c.getContext('2d').drawImage(renderer.domElement, 0, 0);
    return c;
  };
  const button = (list, key, ...inside) => {
    const b = list.appendChild(document.createElement('button'));
    b.dataset.hat = key;
    b.title = HAT_NAMES[key];
    b.append(...inside);
    b.onclick = () => choose(key);
  };
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  doll.rotation.y = -0.4;
  for (const key of HATS) {
    wearHat(doll, key);
    worn[key] = picture(0, 1.5, 0.68, 0x3a2d5c);
    button($('hatList'), key, worn[key], HAT_NAMES[key]);
    const hat = doll.getObjectByName('hat'); // the card's: the hat alone, or the bare skull
    skin.visible = !hat;
    if (hat) box.setFromObject(hat, true).getCenter(mid), box.getSize(size);
    button($('hatPick'), key, hat ? picture(mid.x, mid.y, Math.max(size.x, size.y) * 0.56, 0x21173d) : picture(0, 1.3, 0.5, 0x21173d));
    skin.visible = true;
  }
  renderer.setClearColor(0);
  for (const b of document.querySelectorAll('.openHats')) {
    b.prepend(Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }));
    b.onclick = () => { $('hats').hidden = false; };
  }
  $('hatsDone').onclick = () => { $('hats').hidden = true; };
  doll.getObjectByName('weapon_r').add(gun);
  choose(myHat);
}

// The start screen's stage (#stage): the fortress turns purple behind the menu, and the skeleton stands in front of it.
const mixer = new AnimationMixer(doll), clip = name => HOLDS.find(c => c.name === name);
mixer.clipAction(clip('TP_AR_Hold')).play();
mixer.clipAction(AnimationUtils.makeClipAdditive(clip('TP_Aim_Idle').clone())).play();
const shadow = new Mesh(new CircleGeometry(0.55, 24).rotateX(-Math.PI / 2).scale(1, 1, 0.6), new MeshBasicMaterial({ color: 0x0d0818, transparent: true, opacity: 0.5 }));
const dusk = new Scene(), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1), cam = new PerspectiveCamera(26, 1, 0.1, 20);
dusk.add(new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ map: duskMap(), transparent: true, depthTest: false, depthWrite: false })));
function duskMap() {
  const g = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }).getContext('2d'), s = g.createRadialGradient(64, 56, 10, 64, 64, 90);
  s.addColorStop(0, 'rgba(98, 52, 170, 0.45)');
  s.addColorStop(1, 'rgba(22, 13, 46, 0.85)');
  g.fillStyle = s;
  g.fillRect(0, 0, 128, 128);
  return Object.assign(new CanvasTexture(g.canvas), { colorSpace: SRGBColorSpace });
}
const MIDDLE = 1.02, HALF_TALL = 1.14, HALF_WIDE = 0.68; // m of the skeleton, in its highest and widest hats
let turn = 0.5;
$('stage').addEventListener('pointerdown', e => $('stage').setPointerCapture(e.pointerId));
$('stage').addEventListener('pointermove', e => { if (e.buttons) turn += e.movementX * 0.012; }); // drag to turn it round

// Every frame, over the world: only while the start screen shows.
export function drawStage(renderer, dt) {
  if ($('start').hidden) return;
  const r = $('stage').getBoundingClientRect(), slope = Math.tan(cam.fov * Math.PI / 360);
  renderer.render(dusk, flat);
  if (r.width < 1 || r.height < 1) return;
  if (!shadow.parent) scene.add(shadow);
  mixer.update(dt);
  doll.rotation.y = turn;
  cam.aspect = r.width / r.height;
  cam.position.set(0, MIDDLE + 0.25, Math.max(HALF_TALL / slope, HALF_WIDE / slope / cam.aspect));
  cam.lookAt(0, MIDDLE, 0);
  cam.updateProjectionMatrix();
  renderer.clearDepth();
  renderer.setViewport(r.left, innerHeight - r.bottom, r.width, r.height);
  renderer.render(scene, cam);
  renderer.setViewport(0, 0, innerWidth, innerHeight);
}
