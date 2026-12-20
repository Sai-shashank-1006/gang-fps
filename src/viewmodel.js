import { Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, Group, Vector3, Quaternion, Matrix4, AnimationMixer, MeshLambertMaterial, MeshBasicMaterial, BackSide } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GUN_MODELS, gunMesh } from './gunmodels.js';
import { input } from './input.js';
import { pose, STAND, CROUCH } from './player.js';
import { shots, heldKey, heldGun, aiming, reloadWindow } from './guns.js';
import { ADS } from './optics.js';
import { showSight } from './hud.js';
import { view, muzzleFlash, shell, poof, twinkle } from './effects.js';
import { poofSound } from './sounds.js';
import { reach } from './reach.js';
import { PALETTE } from './paint.js';

// My skeleton arms and the gun in my right hand (public/arms.glb, the first-person arms of IoSkeleton.blend). They
// have their own scene and camera, drawn over the world after clearing depth (main.js), so they never poke into a
// wall and keep their size while the view zooms. Metres from my eye: x right, y up, -z ahead.
export const viewScene = new Scene();
export const viewCam = new PerspectiveCamera(64, 1, 0.01, 10); // a little wider than the arms' camera in Blender (54°)
const hemi = new HemisphereLight(0xfff4e6, 0x6a5a8e, 2.4), sun = new DirectionalLight(PALETTE.ivory, 1.6);
sun.position.set(-1, 2, 1.5);
viewScene.add(hemi, sun, view.mesh);

const ARMS = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'arms.glb');
const rig = ARMS.scene.getObjectByName('RIG_FPArms');
rig.getObjectByProperty('isCamera', true)?.removeFromParent();
rig.position.set(0, 0, 0);
rig.rotation.set(0, Math.PI, 0); // made facing away from their camera: turned round, the hands are in front of it
const upperL = rig.getObjectByName('upperarm_l'), foreL = rig.getObjectByName('forearm_l'), handL = rig.getObjectByName('hand_l');
const holder = new Group(); // moves the arms as a whole: bob, recoil, aiming, the reload's dip
holder.rotation.order = 'ZYX';
holder.add(rig);
viewScene.add(holder);
const skin = rig.getObjectByProperty('isSkinnedMesh', true);
skin.material = new MeshLambertMaterial({ vertexColors: true });
const ink = skin.clone(); // the comic outline: the same arms a little fatter, inside out, in ink
ink.material = new MeshBasicMaterial({ color: PALETTE.ink, side: BackSide });
ink.material.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed += normalize(objectNormal) * 0.0045;'); };
skin.parent.add(ink);
skin.frustumCulled = ink.frustumCulled = false;

const mixer = new AnimationMixer(rig), acts = {};
for (const clip of ARMS.animations) acts[clip.name.slice(3)] = mixer.clipAction(clip); // FP_Idle → Idle
let anim = 'Idle';
acts.Idle.play();
mixer.update(0);
holder.updateMatrixWorld(true);

// The gun in the right hand: its grip in the palm, the muzzle straight ahead, worked out once from the Idle pose.
// As a child of the hand bone it then moves with the hand in every animation.
const hand = rig.getObjectByName('hand_r'), gun = gunMesh('ar'), gunAt = new Group();
{
  const palm = hand.localToWorld(new Vector3(0, 0.05, 0)).add(new Vector3(0, 0.025, 0));
  const local = hand.matrixWorld.clone().invert().multiply(new Matrix4().compose(palm, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI), new Vector3(1, 1, 1)));
  local.decompose(gunAt.position, gunAt.quaternion, gunAt.scale);
  gunAt.add(gun); // gunAt holds the grip; the reload shrinks and grows the gun inside it
  hand.add(gunAt);
}

// Where the left wrist goes on each gun, in the gun's own metres: under the front of it, or under my right hand.
const LEFT = { ar: [-0.05, -0.075, 0.2], smg: [-0.05, -0.07, 0.15], lmg: [-0.07, -0.085, 0.24], sniper: [-0.05, -0.075, 0.25], shotgun: [-0.05, -0.08, 0.21], pistol: [-0.06, -0.1, -0.02] };
const HIP = [0.035, -0.035, -0.13]; // the arms a little lower, further right and further off than in Blender
const HIP_YAW = 0.06; // turned a little toward the crosshair
const SWITCH_TIME = 0.25, RUN_TIME = 0.2; // s to move into each pose
// Sprinting: the gun tucked across my chest. Where its grip goes (view space), its turn to the left, its muzzle's lift (rad).
const RUN_AT = new Vector3(0.13, -0.215, -0.45), RUN_TURN = 1.15, RUN_LIFT = 0.13;
const RUN_SHOULDER = new Vector3(-0.2, -0.4, -0.08); // and my left shoulder, so that arm comes up from the lower left
const SHOULDER = upperL.position.clone(); // where it is otherwise, on its own bone
const RUN_AFTER = 0.35; // s: the gun stays up this long after a shot
const POOF_OUT = 0.17, POOF_BACK = 0.4, POP = 0.24; // reload, s: gone after, poof again before the end, grows back in the last
let key = '', aim = 0, raise = 0, run = 0, kick = 0, lastShots = 0, step = 0, bob = 0, sway = 0, lastYaw = 0, flashLight = 0;
const myMuzzle = new Vector3(); // where my muzzle is (view space), or would be with the gun up: shots come from there
let sinceShot = 9;
let reloadFrom = 0, poofedBack = false, twinkleIn = 0;
const toward = (v, target, rate) => v + Math.max(-rate, Math.min(rate, target - v));
const v = new Vector3(), middle = new Vector3(), sight = new Vector3();

function play(name) {
  if (name === anim) return;
  acts[anim].fadeOut(0.15);
  acts[name].reset().fadeIn(0.15).play();
  anim = name;
}

// Not in a match, or dead: no sights up.
export function lowerSights() {
  aim = 0;
  showSight('');
}

// Every frame while alive.
export function updateViewModel(dt, now) {
  const g = heldGun(), model = GUN_MODELS[heldKey()], ads = ADS[heldKey()];
  if (heldKey() !== key) {
    gunMesh(key = heldKey(), gun);
    raise = 1;
    aim = 0;
  }
  const moving = Math.hypot(input.x, input.y) > 0.1, running = input.sprint && input.y > 0 && !input.aim && !input.fire && sinceShot > RUN_AFTER && !reloadWindow() && pose.len > (STAND + CROUCH) / 2;
  play(pose.len < (STAND + CROUCH) / 2 ? 'Crouch_Idle' : 'Idle');
  mixer.update(dt);

  aim = toward(aim, aiming() ? 1 : 0, dt / ads.time);
  const up = aim * aim * (3 - 2 * aim); // 0 at the hip → 1 aimed, starting and stopping softly
  raise = Math.max(0, raise - dt / SWITCH_TIME);
  run = toward(run, running ? 1 : 0, dt / RUN_TIME * (input.aim ? 2.5 : 1));
  sinceShot += dt;
  const fired = shots !== lastShots;
  if (fired) { // a shot: the gun is up at once, kicks back and lights up the hands
    kick = Math.min(1.5, kick + 0.3 + g.kick * 0.15);
    run = sinceShot = 0;
    flashLight = 1;
  }
  lastShots = shots;
  kick *= Math.exp(-12 * dt);
  flashLight *= Math.exp(-25 * dt);
  hemi.intensity = 2.4 + 2.5 * flashLight;
  sun.intensity = 1.6 + 3 * flashLight;
  step += dt * (input.sprint ? 14 : 10);
  bob = toward(bob, moving ? (input.sprint ? 1.6 : 1) * (1 - 0.85 * up) : 0, dt * 6);
  const turn = input.yaw - lastYaw;
  lastYaw = input.yaw;
  sway += (Math.max(-0.05, Math.min(0.05, turn)) - sway) * Math.min(1, 10 * dt);

  // The reload: the gun dips, vanishes in a purple poof, and pops back out of another one just before it is ready.
  const r = reloadWindow(), t = r ? (now - r[0]) / 1000 : 0, left = r ? (r[1] - now) / 1000 : 0;
  if (r && r[0] !== reloadFrom) {
    reloadFrom = r[0];
    poofedBack = false;
    poof(gunAt.localToWorld(model.geometry.boundingBox.getCenter(middle)), key === 'pistol' ? 0.8 : 1.05);
    poofSound(false); // POOF: gone
  }
  if (r && !poofedBack && left < POOF_BACK) {
    poofedBack = true;
    poof(gunAt.localToWorld(model.geometry.boundingBox.getCenter(middle)), key === 'pistol' ? 0.8 : 1.05);
    poofSound(true); // POP: back
  }
  if (r && t > POOF_OUT + 0.3 && left > POOF_BACK && (twinkleIn -= dt) < 0) { // the wait between: a sparkle now and then
    twinkleIn = 0.16;
    twinkle(gunAt.localToWorld(model.geometry.boundingBox.getCenter(middle)));
  }
  // dip: 1 = gun down and tipped; once it is gone the empty hands come part way back up, and all the way as it returns
  const dip = r ? (t < POOF_OUT ? Math.min(1, t / 0.12) : 0.35 + 0.65 * Math.max(0, 1 - (t - POOF_OUT) / 0.25)) * Math.min(1, left / POOF_BACK) : 0;
  gun.visible = !r || t < POOF_OUT || left < POP;
  const pop = r && left < POP ? 1 - left / POP : 1; // 0 → 1 as it grows back, a little too big halfway
  gun.scale.setScalar(r && t >= POOF_OUT ? Math.max(0.05, pop + Math.sin(pop * Math.PI) * 0.35) : 1);

  const hold = 1 - up, tuck = run * run * (3 - 2 * run);
  holder.position.set(
    HIP[0] * hold + Math.sin(step) * 0.008 * bob + sway * 0.3,
    HIP[1] * hold - Math.abs(Math.cos(step)) * 0.008 * bob - raise * 0.2 - dip * 0.04,
    HIP[2] * hold + kick * 0.04,
  );
  holder.rotation.set(kick * 0.06 * (1 - 0.6 * up) + ads.tilt * up - raise * 0.6 - dip * 0.3, HIP_YAW * hold - sway * (1 - 0.8 * up) + tuck * RUN_TURN, dip * 0.25 - tuck * RUN_LIFT);
  if (tuck) { // sprinting: the arms turn about the gun's grip, which swings from side to side with my steps
    holder.updateMatrixWorld(true);
    v.copy(RUN_AT).sub(gunAt.getWorldPosition(middle));
    v.x += Math.sin(step) * 0.022 * bob;
    v.y -= Math.abs(Math.cos(step)) * 0.018 * bob + raise * 0.2;
    holder.position.addScaledVector(v, tuck);
    holder.rotation.z += Math.sin(step) * 0.04 * bob * tuck;
  }
  // Aiming: the whole arm moves so that the gun's sight sits in the middle of the screen, however the arm is posed; it
  // drifts round it a hair's breadth as I breathe and step.
  holder.updateMatrixWorld(true);
  if (up) { // the breathing tips the gun up and down: not while aiming, so that its front stays out of the sight
    holder.rotation.x -= (Math.asin(gunAt.getWorldDirection(v).y) - holder.rotation.x) * up;
    holder.updateMatrixWorld(true);
  }
  gunAt.localToWorld(sight.set(0, ...ads.at));
  holder.position.x += (Math.sin(now * 0.0011) * 0.0004 + Math.sin(step) * 0.002 * bob - sight.x) * up;
  holder.position.y += (Math.sin(now * 0.0017) * 0.0005 - sight.y) * up;
  holder.position.z += (kick * 0.02 - ads.eye - sight.z) * up;
  const scoped = ads.sight === 'scope' && aim > 0.85; // looking through the sniper's scope: no gun in the way
  holder.visible = !scoped;
  showSight(ads.sight === 'scope' ? (scoped ? 'scope' : '') : aim > 0.6 ? ads.sight : '');
  holder.updateMatrixWorld(true);
  if (gun.visible) {
    v.fromArray(LEFT[key]);
    upperL.position.copy(SHOULDER);
    if (tuck && key !== 'pistol') {
      v.x -= 2 * v.x * tuck; // the hand holds it from the side that faces me
      upperL.position.lerp(upperL.parent.worldToLocal(middle.copy(RUN_SHOULDER)), tuck);
    }
    upperL.updateMatrixWorld(true);
    reach(upperL, foreL, handL, gun.localToWorld(v));
  }
  if (!tuck) gun.localToWorld(myMuzzle.copy(model.muzzle));
  if (fired) {
    muzzleFlash(view, myMuzzle, (g.pellets ? 0.2 : 0.14) * (1 - 0.5 * up)); // smaller while aiming, so the target stays in sight
    if (!scoped) shell(gunAt.localToWorld(v.set(-0.03, 0.05, 0.06))); // out of its right side
  }
}

// Where my muzzle shows on screen, as a point in the world `dist` metres from my eye: tracers start there.
export function muzzleInWorld(camera, out, dist = 0.7) {
  out.copy(myMuzzle).project(viewCam);
  out.z = 0.5;
  out.unproject(camera).sub(camera.position).setLength(dist).add(camera.position);
  return out;
}
