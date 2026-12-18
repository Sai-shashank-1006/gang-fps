import { MeshLambertMaterial, Group, Sprite, SpriteMaterial, CanvasTexture, Vector3, Quaternion, AnimationMixer, LoopOnce, NearestFilter, SRGBColorSpace } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { eye, RADIUS, STAND, CROUCH } from './player.js';
import { GUNS } from './rules.js';
import { sees } from './world.js';
import { MODEL } from './model.js';
import { gunMesh } from './gunmodels.js';

// Other players: the SkullBonk skeleton (model.js) animated from how they move, tilted when they lean, their colour
// on its bandana, and a name tag. Shots still test the capsule from the bottom ball to the eye, which the model
// fills: 1.8 m tall, skull centred on the eye. Network state:
// [x, y, z, yaw, pitch, shots, len, lean], where x, y, z is the bottom ball's centre and len / lean place the top
// ball (their eye), and the key of the gun they hold, added by the server. Drawn state slides from where it is drawn
// to the newest network state over INTERP_MS.
const INTERP_MS = 100;
const DRAW_FAR = 120; // m: players farther away are only drawn while nothing hides them
const DEATH_MS = 1500; // the death animation shows this long, then the body goes
const FADE = 0.15; // s to blend from one animation to the next
const SEND_S = 0.05; // s between a moving player's updates (main.js)
const SPEED_MS = 200;
const COLORS = [0xe6194b, 0x3cb44b, 0xffe119, 0x4363d8, 0xf58231, 0x911eb4, 0x46f0f0, 0xf032e6, 0xbcf60c, 0xfabebe, 0x008080, 0x9a6324];
const TEAM_COLORS = [0x2f6fff, 0xff4040];
const ATLAS = MODEL.scene.getObjectByProperty('isMesh', true).material.map.image; // 48 x 8: six 8 px colour swatches
const BANDANA = 16; // x of the bandana's swatch
const SCALE = 1.8 / 1.62; // the model is 1.62 m tall

// Where a gun sits in the right hand, worked out once from the Idle pose: grip in the palm, muzzle to the front
// (the model and the guns both face +z), real size. Parented to the hand bone, it swings with the arm.
const GRIP = (() => {
  const mixer = new AnimationMixer(MODEL.scene);
  mixer.clipAction(MODEL.animations.find(c => c.name === 'SB_Idle')).play();
  mixer.update(0);
  MODEL.scene.updateMatrixWorld(true);
  const hand = MODEL.scene.getObjectByName('hand_r');
  const palm = hand.worldToLocal(MODEL.scene.getObjectByName('middle_01_r').getWorldPosition(new Vector3())).multiplyScalar(0.6);
  const quaternion = hand.getWorldQuaternion(new Quaternion()).invert();
  const scale = 1 / hand.getWorldScale(new Vector3()).x;
  mixer.stopAllAction();
  mixer.uncacheRoot(MODEL.scene);
  return { palm, quaternion, scale };
})();
// The drawn model in metres: its head bone above the feet in the standing and the crouching animations, the skull's
// centre above that bone, and how far in front of the feet the crouching animations hold the skull.
const HEAD_UP = 1.15, HEAD_DOWN = 0.94, SKULL = 0.3, SKULL_AHEAD = 0.2;
export const remotes = [];
let scene, lastNow = 0;

export function initAvatars(s) {
  scene = s;
}

function addRemote(id) {
  const map = new CanvasTexture(Object.assign(document.createElement('canvas'), { width: 48, height: 8 }));
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = map.flipY = false;
  map.colorSpace = SRGBColorSpace;
  const mat = new MeshLambertMaterial({ map, flatShading: true });
  const model = clone(MODEL.scene);
  model.traverse(o => { if (o.isMesh) o.material = mat; });
  model.scale.setScalar(SCALE);
  const gun = gunMesh('ar');
  gun.position.copy(GRIP.palm);
  gun.quaternion.copy(GRIP.quaternion);
  gun.scale.setScalar(GRIP.scale / SCALE); // real size, whatever the model's own scale
  model.getObjectByName('hand_r').add(gun);
  model.rotation.y = Math.PI; // it faces +z; yaw 0 looks down -z
  model.position.y = -0.35; // feet below the bottom ball's centre
  const mixer = new AnimationMixer(model), acts = {};
  for (const clip of MODEL.animations) acts[clip.name.slice(3)] = mixer.clipAction(clip); // SB_Idle → Idle
  for (const once of [acts.Jump, acts.Death]) { once.setLoop(LoopOnce); once.clampWhenFinished = true; }
  const group = new Group(); // at the bottom ball, turned to their yaw
  const tilt = new Group(); // leans around the bottom ball
  tilt.add(model);
  group.add(tilt);
  group.visible = false; // until the first position arrives
  scene.add(group);
  const r = { id, group, tilt, model, head: model.getObjectByName('head'), mat, map, mixer, acts, gun, anim: '', color: -1, label: null, name: '', enemy: true, alive: false,
    diedAt: 0, speed: 0, vy: 0, wx: 0, wz: 0, wt: 0, shots: 0, t0: 0, eye: new Vector3(), from: new Float64Array(8), to: new Float64Array(8) };
  remotes.push(r);
  return r;
}

// Their colour on the bandana swatch of their own copy of the atlas.
function paint(r, color) {
  if (r.color === color) return;
  const g = r.map.image.getContext('2d');
  g.drawImage(ATLAS, 0, 0);
  g.fillStyle = '#' + color.toString(16).padStart(6, '0');
  g.fillRect(BANDANA, 0, 8, 8);
  r.map.needsUpdate = true;
  r.color = color;
}

// Cross-fades to the named animation unless it is already playing.
function play(r, name) {
  if (r.anim === name) return;
  r.acts[r.anim]?.fadeOut(FADE);
  r.acts[name].reset().fadeIn(FADE).play();
  r.anim = name;
}

// The animation for how they move: speeds in m/s (walking tops out at 6.25, sprinting at 8.75).
function moving(r) {
  if (r.vy > 4) return 'Jump';
  if (r.vy < -4) return 'Fall';
  const still = r.speed < 0.5;
  if (r.to[6] < 0.75) return still ? 'Crouch_Idle' : 'Crouch_Walk';
  return still ? 'Idle' : r.speed < 4 ? 'Walk' : r.speed < 7.5 ? 'Run' : 'Sprint';
}

function removeAt(i) {
  const r = remotes[i];
  scene.remove(r.group);
  r.mixer.stopAllAction();
  r.mat.dispose();
  r.map.dispose();
  disposeLabel(r);
  remotes.splice(i, 1);
}

// Adds, removes, recolours and marks enemies to match the room's player list.
export function syncRemotes(room) {
  for (let i = remotes.length - 1; i >= 0; i--) if (!room.players.some(p => p.id === remotes[i].id)) removeAt(i);
  for (const p of room.players) {
    if (p.id === room.myId) continue;
    const r = remotes.find(r => r.id === p.id) || addRemote(p.id);
    paint(r, room.mode === 'tdm' ? TEAM_COLORS[p.team] : COLORS[p.id % COLORS.length]);
    r.enemy = room.mode === 'ffa' || p.team !== room.team;
    if (r.name !== p.name) setLabel(r, p.name);
  }
}

// Dead players fall over, then vanish until their next position arrives.
export function hideRemote(id) {
  const r = remotes.find(r => r.id === id);
  if (!r || !r.alive) return;
  r.alive = false;
  r.diedAt = performance.now();
  play(r, 'Death');
}

// A new network state: slide toward it from where the avatar is drawn now (or start there if it was hidden).
// Returns the avatar if its shot count went up, so the caller can draw the shot.
export function setRemote(id, a, now) {
  const r = remotes.find(r => r.id === id);
  if (!r) return null;
  const shown = r.alive, fired = shown && a[5] !== r.shots;
  r.vy = shown ? (a[1] - r.to[1]) / SEND_S : 0;
  // Speed over at least SPEED_MS of updates: from one update to the next, timing jitters too much.
  if (!shown || now - r.wt >= SPEED_MS) {
    r.speed = shown ? Math.hypot(a[0] - r.wx, a[2] - r.wz) / ((now - r.wt) / 1000) : 0;
    r.wx = a[0]; r.wz = a[2]; r.wt = now;
  }
  const k = progress(r, now);
  for (let i = 0; i < 8; i++) {
    r.from[i] = shown ? at(r, i, k) : a[i];
    r.to[i] = a[i];
  }
  r.shots = a[5];
  if (a[8] && a[8] !== r.gun.userData.key && GUNS[a[8]]) gunMesh(a[8], r.gun); // an older server sends no gun: they keep the AR
  r.t0 = now;
  r.alive = r.group.visible = true;
  play(r, moving(r));
  return fired ? r : null;
}

const progress = (r, now) => Math.min(1, (now - r.t0) / INTERP_MS);
const at = (r, i, k) => r.from[i] + (r.to[i] - r.from[i]) * k;

function disposeLabel(r) {
  if (!r.label) return;
  r.group.remove(r.label);
  r.label.material.map.dispose();
  r.label.material.dispose();
}

function setLabel(r, name) {
  disposeLabel(r);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  g.font = 'bold 40px system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 8;
  g.strokeStyle = '#000';
  g.fillStyle = '#fff';
  g.strokeText(name, 128, 46, 248);
  g.fillText(name, 128, 46, 248);
  r.label = new Sprite(new SpriteMaterial({ map: new CanvasTexture(canvas) }));
  r.label.scale.set(1.6, 0.4, 1);
  r.group.add(r.label);
  r.name = name;
}

// Every frame: place and animate each avatar, and set its eye (the top of its hitbox, for shots and aim assist).
// r.alive: can be shot. group.visible: alive or still falling over. tilt.visible (the body) and the label: drawn.
export function updateRemotes(now) {
  const dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i], k = progress(r, now);
    if (!r.alive && now - r.diedAt > DEATH_MS) r.group.visible = false;
    if (!r.group.visible) continue;
    if (r.alive && now - r.t0 > 150) { r.speed = r.vy = 0; play(r, moving(r)); } // standing still sends nothing
    const yaw = at(r, 3, k), len = at(r, 6, k), lean = at(r, 7, k);
    r.group.position.set(at(r, 0, k), at(r, 1, k), at(r, 2, k));
    r.group.rotation.y = yaw;
    r.tilt.rotation.z = -Math.atan2(lean, len);
    r.label.position.y = len + 0.6;
    r.eye.set(Math.cos(yaw) * lean, len, -Math.sin(yaw) * lean).add(r.group.position);
    r.tilt.visible = r.group.position.distanceTo(eye) < DRAW_FAR || sees(eye, r.eye);
    r.label.visible = r.alive && r.tilt.visible && len > 0.75; // crouched or sliding, the name would show over low cover
    if (!r.tilt.visible) continue;
    r.mixer.update(dt);
    fitToHitbox(r, r.alive ? len : STAND, r.alive ? lean : 0); // the dead fall over at full size
  }
}

// What you see is what you can hit: puts the skull on their eye, the top of the hitbox. The crouching animations
// lower it by only 0.2 m while the eye drops 0.7 m, which left most of the skull above the hitbox and showing over
// low cover. So the body under the skull is squashed until it fits; the skull keeps its size.
function fitToHitbox(r, len, lean) {
  const crouch = (STAND - len) / (STAND - CROUCH);
  const squash = (RADIUS + Math.hypot(len, lean) - SKULL) / (HEAD_UP + (HEAD_DOWN - HEAD_UP) * crouch);
  r.model.scale.y = SCALE * squash;
  r.model.position.z = SKULL_AHEAD * crouch; // it faces -z in its group: back over the feet
  r.head.scale.y = 1 / squash;
}
