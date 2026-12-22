import { MeshLambertMaterial, Group, Sprite, SpriteMaterial, CanvasTexture, Vector3, AnimationMixer, AnimationClip, AnimationUtils, Box3, Euler, Matrix4, Quaternion, QuaternionKeyframeTrack, LoopOnce, NearestFilter, SRGBColorSpace } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { eye, RADIUS } from './player.js';
import { GUNS, teamMode } from './rules.js';
import { sees } from './world.js';
import { MODEL, HOLDS } from './model.js';
import { gunMesh } from './gunmodels.js';
import { poof, footDust, world } from './effects.js';
import { face, reach, turnBy } from './reach.js';
import { wearHat } from './hats.js';
import { poofSound, stepSound, landSound } from './sounds.js';
import { newPath, addPose, stopThere, poseNow, timing } from './replay.js';
import { SEND_MS } from './net.js';

// Other players: the SkullBonk skeleton (model.js), its legs animated from how they move and the rest of it from the
// gun they hold, fire and reload, their colour
// on its bandana, and a name tag. Shots still test the capsule from the bottom ball to the eye, which the model
// fills: 1.8 m tall, skull centred on the eye. A position of theirs is
// [x, y, z, yaw, pitch, shots, len, time, gun], where x, y, z is the bottom ball's centre, len is how far above it the
// top ball (their eye) is, time their own clock and gun the key of the gun they hold. replay.js makes smooth movement of them.
timing.tick = SEND_MS; // others' positions come this far apart
const DRAW_FAR = 120; // m: players farther away are only drawn while nothing hides them
const DEATH_MS = 1500; // the death animation shows this long, then the body goes
const FADE = 0.15; // s to blend from one animation to the next
const SPEED_MS = 200; // ms of positions their speed is measured over
const TUCK_AFTER = 500, DUST_MS = 230; // ms: sprinters tuck the gun away this long after a shot; time between dust puffs
const COLORS = [0xe6194b, 0x3cb44b, 0xffe119, 0x4363d8, 0xf58231, 0x911eb4, 0x46f0f0, 0xf032e6, 0xbcf60c, 0xfabebe, 0x008080, 0x9a6324];
// Team modes: the Blue team (0) is blue and the Red team (1) red, for everyone. Bandana, bones (the tint multiplies their colours) and name.
const SIDE = [{ bandana: 0x2f6fff, bones: 0x7aa8ff, name: '#8fb8ff' }, { bandana: 0xff4040, bones: 0xff7a7a, name: '#ff7070' }];
const ATLAS = MODEL.scene.getObjectByProperty('isMesh', true).material.map.image; // 48 x 8: six 8 px colour swatches
const BANDANA = 16; // x of the bandana's swatch
const SCALE = 1.8 / 1.62; // the model is 1.62 m tall

// The animations by name. Two play at once: one for the legs, from how they move ('Walk', or 'ar_hold_legs': standing
// with that gun), and one for everything above them ('ar_hold', 'ar_reload'). Shots, breathing and drawing a gun are
// added on top of both. Only Death moves the whole body.
const LEGS = /^(root|pelvis|thigh|calf|foot|ball)/;
const part = (clip, legs) => new AnimationClip(clip.name + (legs ? '_legs' : ''), clip.duration, clip.tracks.filter(t => LEGS.test(t.name) === legs));
const CLIPS = {};
for (const clip of MODEL.animations) CLIPS[clip.name.slice(3)] = clip.name === 'SB_Death' ? clip : part(clip, true); // SB_Walk → Walk
for (const clip of HOLDS) {
  const name = clip.name.slice(3).toLowerCase().replace('dmr', 'sniper'); // TP_AR_Hold → ar_hold
  if (/hold|reload/.test(name)) {
    CLIPS[name] = part(clip, false);
    CLIPS[name + '_legs'] = part(clip, true);
  } else CLIPS[name] = AnimationUtils.makeClipAdditive(clip.clone(), name === 'weapon_equip' ? 15 : 0, clip, 30); // what it adds to a hold; a copy, as clips share their numbers
}
// Sprinting: the gun tucked across the chest ('ar_tuck'), worked out from how they hold it: the body bends forward, the
// gun goes to the chest with its muzzle to their left, and both arms follow with the same grip on it. (The pistol
// has only the right hand on it.) TUCK: how the gun moves from its hold, in metres: to their left, up, forward.
const TUCK = { pistol: [0.06, 0, -0.1], smg: [-0.02, 0.02, -0.04], ar: [-0.04, 0.02, -0.03], lmg: [-0.06, 0.02, -0.02], sniper: [-0.06, 0.02, -0.03], shotgun: [-0.06, 0.02, -0.03] };
const TUCK_TURN = new Quaternion().setFromEuler(new Euler(0.16, 0.95, 0, 'YXZ')), BEND = 0.28, X = new Vector3(1, 0, 0);
for (const key in TUCK) {
  const model = clone(MODEL.scene), mixer = new AnimationMixer(model), bone = name => model.getObjectByName(name), q = new Quaternion(), p = new Vector3(), s = new Vector3();
  for (const name of ['_hold', '_hold_legs']) mixer.clipAction(CLIPS[key + name]).play();
  mixer.update(0);
  model.updateMatrixWorld(true);
  const gun = bone('weapon_r'), away = gun.matrixWorld.clone().invert(), sides = key === 'pistol' ? ['r'] : ['r', 'l'];
  const grips = sides.map(side => away.clone().multiply(bone('hand_' + side).matrixWorld));
  const to = new Matrix4().compose(gun.getWorldPosition(p).add(s.fromArray(TUCK[key])), TUCK_TURN, gun.getWorldScale(new Vector3()));
  turnBy(bone('spine_01'), new Quaternion().setFromAxisAngle(X, BEND));
  turnBy(bone('head'), new Quaternion().setFromAxisAngle(X, -BEND * 0.8)); // still looking ahead
  const moved = ['spine_01', 'head'];
  sides.forEach((side, i) => {
    const arm = ['upperarm_', 'lowerarm_', 'hand_'].map(n => n + side);
    grips[i].premultiply(to).decompose(p, q, s);
    reach(...arm.map(bone), p);
    face(bone(arm[2]), q);
    moved.push(...arm);
  });
  const same = CLIPS[key + '_hold'].tracks.filter(t => !moved.some(n => t.name === n + '.quaternion'));
  CLIPS[key + '_tuck'] = new AnimationClip(key + '_tuck', 1, [...same, ...moved.map(n => new QuaternionKeyframeTrack(n + '.quaternion', [0], bone(n).quaternion.toArray()))]);
}
const ONCE = /Jump|Death|shoot|reload|equip/, STAYS = /Jump|Death|reload/; // played once; and of those, kept at the last frame
// When the gun goes and comes back in a purple poof, in seconds of its reload clip.
const POOFS = { pistol: [0.2, 0.6], smg: [0.23, 0.67], ar: [0.23, 0.67], lmg: [0.33, 0.93], sniper: [0.27, 0.77], shotgun: [0.3, 0.83] };
// The middle of the skull as its head bone sees it: the middle of the box round every point that bone moves.
const SKULL = (() => {
  const mesh = MODEL.scene.getObjectByProperty('isSkinnedMesh', true), { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const head = mesh.skeleton.bones.findIndex(b => b.name === 'head'), box = new Box3(), p = new Vector3();
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== head || skinWeight.getX(i) < 0.9) continue;
    box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[head]));
  }
  return box.getCenter(new Vector3());
})();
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
  model.getObjectByName('weapon_r').add(gun);
  model.getObjectByName('head').matrixAutoUpdate = false; // fitToHitbox sets it
  model.rotation.y = Math.PI; // it faces +z; yaw 0 looks down -z
  model.position.y = -0.35; // feet below the bottom ball's centre
  const mixer = new AnimationMixer(model);
  const group = new Group(); // at the bottom ball, turned to their yaw
  group.add(model);
  group.visible = false; // until the first position arrives
  scene.add(group);
  const r = { id, group, model, head: model.getObjectByName('head'), mat, map, mixer, gun, legs: '', top: '', poofs: [], firedAt: 0, dustAt: 0, color: -1, label: null, labelUp: 0.6, hat: 'none', name: '', nameColor: '', enemy: true, alive: false,
    diedAt: 0, speed: 0, vy: 0, wx: 0, wz: 0, wt: 0, shots: 0, heardAt: 0, walked: 0, wasAir: false, eye: new Vector3(), latest: null, path: null };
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

// The named animation on this player, ready to play.
function act(r, name) {
  const a = r.mixer.clipAction(CLIPS[name]);
  if (ONCE.test(name)) a.setLoop(LoopOnce, 1);
  a.clampWhenFinished = STAYS.test(name);
  return a;
}

// Cross-fades the legs or the top ('' = nothing) to the named animation unless it is already playing.
function play(r, layer, name) {
  const old = r[layer];
  if (old === name) return;
  if (old) act(r, old).fadeOut(FADE);
  if (name) act(r, name).reset().play();
  if (name && old) act(r, name).fadeIn(FADE);
  r[layer] = name;
}

// Back to just holding their gun, also from a reload that was cut short.
function hold(r) {
  r.poofs = [];
  play(r, 'top', r.gun.userData.key + '_hold');
}

// They started reloading gun `key`: the pack's clip, stretched to the gun's real reload time. The news can overtake
// their latest position, so the gun comes with it.
export function reloadRemote(id, key) {
  const r = remotes.find(r => r.id === id);
  if (!r || !r.alive) return;
  gunMesh(key, r.gun);
  hold(r);
  act(r, key + '_shoot').stop();
  play(r, 'top', key + '_reload');
  const a = act(r, r.top);
  a.timeScale = a.getClip().duration / GUNS[key].reload;
  r.poofs = [...POOFS[key]];
}

// A poof round their gun (its own spot is the grip, so a little ahead of that).
const at3 = new Vector3();
function poofAt(r) {
  r.gun.getWorldPosition(at3);
  at3.x -= Math.sin(r.group.rotation.y) * 0.15;
  at3.z -= Math.cos(r.group.rotation.y) * 0.15;
  poof(at3, r.gun.userData.key === 'pistol' ? 1.6 : 2.6, world);
  poofSound(!r.poofs.length, at3); // the reload's second poof, or a gun drawn: the gun comes back
}

// The animation for how they move: speeds in m/s (walking tops out at 6.25, sprinting at 8.75, with the LMG at 7.4);
// they say when they sprint (latest[11]).
function moving(r) {
  if (r.vy > 4) return 'Jump';
  if (r.vy < -4) return 'Fall';
  const still = r.speed < 0.5;
  if (r.latest[6] < 0.75) return still ? 'Crouch_Idle' : 'Crouch_Walk';
  return still ? r.gun.userData.key + '_hold_legs' : r.speed < 4 ? 'Walk' : r.speed < 6.9 && !r.latest[11] ? 'Run' : 'Sprint';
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
    r.enemy = room.mode === 'ffa' || p.team !== room.team;
    const side = teamMode(room.mode) ? SIDE[p.team] : null;
    paint(r, side ? side.bandana : COLORS[p.id % COLORS.length]);
    r.mat.color.set(side ? side.bones : 0xffffff);
    if (r.name !== p.name || r.nameColor !== (side?.name ?? '#fff')) setLabel(r, p.name, side?.name ?? '#fff');
    if (r.hat !== p.hat) { // their name floats clear of it
      r.labelUp = Math.max(0.6, wearHat(r.model, p.hat) * SCALE + 0.38);
      r.hat = p.hat;
    }
  }
}

// Dead players fall over, then vanish until their next position arrives.
export function hideRemote(id) {
  const r = remotes.find(r => r.id === id);
  if (!r || !r.alive) return;
  r.alive = false;
  r.diedAt = performance.now();
  stopThere(r.path);
  r.poofs = [];
  play(r, 'top', '');
  act(r, 'aim_idle').fadeOut(FADE);
  play(r, 'legs', 'Death');
}

// A position of theirs, over the server or straight from their device (direct). Returns the avatar if its shot count
// went up, so the caller can draw the shot. Only the server knows who is alive, so only it brings back the dead.
export function setRemote(id, a, now, direct) {
  const r = remotes.find(r => r.id === id);
  if (!r || (direct && !r.alive)) return null;
  a[7] ||= now; // their page is an older one, which sends no time
  const shown = r.alive, old = r.latest, fired = shown && a[5] !== r.shots;
  if (!shown) r.path = newPath();
  if (!addPose(r.path, a, now)) return null; // it came the other way already
  r.latest = a;
  const reloading = r.top.endsWith('_reload') && act(r, r.top), early = reloading && reloading.time < reloading.getClip().duration / 2;
  r.vy = shown ? (a[1] - old[1]) / Math.min(0.05, (a[7] - old[7]) / 1000) : 0; // at most 0.05 s: before that they stood still
  if (!shown || a[7] - r.wt >= SPEED_MS) {
    r.speed = shown ? Math.hypot(a[0] - r.wx, a[2] - r.wz) / ((a[7] - r.wt) / 1000) : 0;
    r.wx = a[0]; r.wz = a[2]; r.wt = a[7];
  }
  r.shots = a[5];
  const draws = a[8] && a[8] !== r.gun.userData.key && GUNS[a[8]]; // an older server sends no gun: they keep the AR
  if (draws) gunMesh(a[8], r.gun);
  r.heardAt = now;
  r.alive = r.group.visible = true;
  if (!shown) { // back from the dead: start afresh
    r.mixer.stopAllAction();
    r.legs = r.top = '';
    act(r, 'aim_idle').reset().play();
  }
  play(r, 'legs', moving(r));
  if (!shown || draws || (fired && !early)) hold(r); // early: the shot that emptied the mag, arriving after the reload's news
  if (shown && draws) {
    act(r, 'weapon_equip').reset().play();
    poofAt(r);
  }
  if (fired) r.firedAt = now;
  if (fired && !early) act(r, r.gun.userData.key + '_shoot').reset().play();
  return fired ? r : null;
}

function disposeLabel(r) {
  if (!r.label) return;
  r.group.remove(r.label);
  r.label.material.map.dispose();
  r.label.material.dispose();
}

function setLabel(r, name, color) {
  disposeLabel(r);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  g.font = 'bold 40px system-ui, sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 8;
  g.strokeStyle = '#000';
  g.fillStyle = color;
  g.strokeText(name, 128, 46, 248);
  g.fillText(name, 128, 46, 248);
  r.label = new Sprite(new SpriteMaterial({ map: new CanvasTexture(canvas) }));
  r.label.scale.set(1.6, 0.4, 1);
  r.group.add(r.label);
  r.name = name;
  r.nameColor = color;
}

// Every frame: place and animate each avatar, and set its eye (the top of its hitbox, for shots and aim assist).
// r.alive: can be shot. group.visible: alive or still falling over. model.visible (the body) and the label: drawn.
const drawn = new Float64Array(7);
export function updateRemotes(now) {
  const dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i];
    if (!r.alive && now - r.diedAt > DEATH_MS) r.group.visible = false;
    if (!r.group.visible) continue;
    if (r.alive && now - r.heardAt > 150) { r.speed = r.vy = 0; play(r, 'legs', moving(r)); } // standing still sends nothing
    poseNow(r.path, now, drawn);
    const [x, y, z, yaw, , , len] = drawn;
    r.group.position.set(x, y, z);
    r.group.rotation.y = yaw;
    r.label.position.y = len + r.labelUp;
    r.eye.copy(r.group.position).y += len;
    // footsteps and landings, heard through walls too
    const air = /Jump|Fall/.test(r.legs), run = r.legs === 'Sprint';
    if (r.alive && /^(Walk|Run|Sprint)$/.test(r.legs) && (r.walked += r.speed * dt) >= (run ? 2.4 : 1.8)) { r.walked = 0; stepSound(run, r.group.position); }
    if (r.alive && r.wasAir && !air) landSound(false, r.group.position);
    r.wasAir = air;
    r.model.visible = r.group.position.distanceTo(eye) < DRAW_FAR || sees(eye, r.eye);
    r.label.visible = r.alive && r.model.visible && len > 0.75; // crouched or sliding, the name would show over low cover
    if (!r.model.visible) continue;
    const sprint = r.legs === 'Sprint';
    if (/hold|tuck/.test(r.top)) play(r, 'top', r.gun.userData.key + (sprint && now - r.firedAt > TUCK_AFTER ? '_tuck' : '_hold'));
    if (sprint && now > r.dustAt) {
      r.dustAt = now + DUST_MS;
      at3.copy(r.group.position).y -= RADIUS - 0.08;
      footDust(at3);
    }
    r.mixer.update(dt);
    if (r.top.endsWith('_reload')) {
      const a = act(r, r.top);
      if (a.time >= r.poofs[0]) { r.poofs.shift(); poofAt(r); }
      if (!a.isRunning()) hold(r);
    }
    fitToHitbox(r, len);
  }
}

// What you see is what you can hit: puts the skull on their eye, the top of the hitbox, whatever the animations do with
// it. They lower it by only 0.2 m in a crouch while the eye drops 0.7 m, so the body under the skull is squashed until
// it fits; the skull keeps its size. The dead fall over at full size.
const body = new Matrix4(), head = new Matrix4(), unsquash = new Matrix4(), neck = new Vector3(), skull = new Vector3();
function fitToHitbox(r, len) {
  body.identity(); // from the bone the head sits on to the whole model
  for (let o = r.head.parent; o !== r.model; o = o.parent) {
    o.updateMatrix();
    body.premultiply(o.matrix);
  }
  head.compose(r.head.position, r.head.quaternion, r.head.scale).premultiply(body); // the head as animated
  neck.setFromMatrixPosition(head).multiplyScalar(SCALE); // above the feet and ahead of them, in metres
  skull.copy(SKULL).applyMatrix4(head).multiplyScalar(SCALE);
  const squash = r.alive ? (RADIUS + len - (skull.y - neck.y)) / neck.y : 1;
  r.model.scale.y = SCALE * squash;
  r.model.position.x = r.alive ? skull.x : 0; // the model is turned round in its group, so this moves it back
  r.model.position.z = r.alive ? skull.z : 0;
  head.elements[13] *= squash; // down with the body, but its shape undoes the body's squash
  r.head.matrix.copy(body).invert().multiply(unsquash.makeScale(1, 1 / squash, 1)).multiply(head);
  r.head.matrixWorldNeedsUpdate = true;
}
