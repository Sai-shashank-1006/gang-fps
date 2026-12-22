import './style.css';
import { WebGLRenderer, Scene, PerspectiveCamera } from 'three';
import { input, isTouch, showPlayPrompt, phoneSprint } from './input.js';
import { settings } from './settings.js';
import { initWorld, loadMap, updateWorld, SPAWNS } from './world.js';
import { eye, pose, feet, placePlayer, stepPlayer, updatePose, sprinting } from './player.js';
import { mySteps, bonesSound, laughSound } from './sounds.js';
import { remotes, initAvatars, syncRemotes, setRemote, hideRemote, reloadRemote, updateRemotes } from './avatars.js';
import { room, on, nameOf } from './net.js';
import { syncPeers, delayFrom } from './peers.js';
import { sendPose } from './pose.js';
import { startMenu, renderMenu } from './lobby.js';
import { updateVoice } from './voice.js';
import { chatInMatch } from './chat.js';
import { openWardrobe, drawStage } from './wardrobe.js';
import { heldKey, heldGun, aiming, fireGun, phoneAim, remoteShot, reloadWindow } from './guns.js';
import { alive, respawn, takeHit, die, updateLife } from './life.js';
import { tracerLines, updateTracers } from './tracers.js';
import { viewScene, viewCam, updateViewModel, lowerSights, muzzleInWorld } from './viewmodel.js';
import { ADS } from './optics.js';
import { world as effectsInWorld, updateEffects, muzzleSpot } from './effects.js';
import { showScores, addFeed, setText, mmss } from './hud.js';
import { teamMode, homeEnd, mapOf } from './rules.js';
import { initRush, onSkull, updateRush, suddenDeath } from './skullrush.js';
import { updateMinimap } from './minimap.js';
import { resetBadges, endStreak, badgesFor } from './badges.js';

const renderer = new WebGLRenderer({ antialias: !isTouch }); // phones: no antialiasing, one of the dearest things for them
renderer.info.autoReset = false; // counts the whole frame (world, menu skeleton, my gun), reset each frame
renderer.autoClear = false; // each frame: clear, the world, clear depth, my arms and gun on top
document.body.prepend(renderer.domElement);

const scene = new Scene();
const FOV = 75; // degrees
const zoomed = zoom => 2 * Math.atan(Math.tan(FOV * Math.PI / 360) / zoom) * 180 / Math.PI; // the FOV that magnifies `zoom` times
const camera = new PerspectiveCamera(FOV, 1, 0.1, isTouch ? 150 : 200); // phones draw 150 m out at most
camera.rotation.order = 'YXZ';
initWorld(scene, isTouch); // the Haunted Fortress until a room says otherwise
initAvatars(scene);
initRush(scene);
scene.add(tracerLines, effectsInWorld.mesh);

openWardrobe(renderer);
renderer.setPixelRatio(isTouch ? 1 : Math.min(devicePixelRatio, 1.5)); // phones: one pixel a CSS pixel; it steps down if a device can't keep up (below)
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  viewCam.aspect = camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  viewCam.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

placePlayer(SPAWNS[0]); // the arena shows behind the menu
startMenu();

// Server messages. Entering a match (start, restart, or joining a running one) spawns me, and so does being moved
// to the other team to even them out.
let joinedAs = '', enemyEnd = 0, endsAt = 0;
on.room = () => {
  if (loadMap(room.map) && room.phase !== 'play') placePlayer(SPAWNS[0]); // the host picked the other map: it shows behind the menu
  syncRemotes(room);
  renderMenu();
  syncPeers();
  showScores(room, delayFrom);
  endsAt = performance.now() + room.left;
  enemyEnd = teamMode(room.mode) ? -homeEnd(room.team, room.map) : 0; // the end of the map with the enemy's base
  const as = room.phase;
  if (as === joinedAs) return;
  if (room.phase === 'play') {
    resetBadges();
    respawn(true);
    showPlayPrompt();
    chatInMatch();
  } else document.exitPointerLock();
  joinedAs = as;
};
// Another player's position, over the server or straight from their device, and the shot that came with it.
function seen(id, a, direct) {
  const now = performance.now(), r = setRemote(id, a, now, direct);
  if (r) remoteShot(r, now);
}
on.s = m => { for (const id in m.p) if (+id !== room.myId) seen(+id, m.p[id], false); };
on.pose = (id, a) => seen(id, a, true);
on.r = m => reloadRemote(m.id, m.g);
on.skull = m => { // Skull Rush: the Golden Skull and the points (skullrush.js)
  onSkull(m, performance.now());
  showScores(room, delayFrom);
};
on.hit = m => takeHit(m, performance.now());
on.kill = m => {
  bonesSound(m.v === room.myId ? null : remotes.find(r => r.id === m.v)?.group.position);
  if (m.k === room.myId && m.v !== room.myId) {
    setTimeout(laughSound, 250);
    badgesFor(m, performance.now());
  }
  hideRemote(m.v);
  addFeed(`${m.k ? nameOf(m.k) + ' ' : ''}[${m.g.toUpperCase()}] ${nameOf(m.v)}`, m.k === room.myId || m.v === room.myId);
  if (m.v === room.myId) {
    endStreak(m.k);
    die(m, performance.now());
  }
};
setInterval(() => room.players.length && showScores(room, delayFrom), 3000); // the delays change

// Add ?debug (or ?fps) to the address, before any #CODE, to see the frame rate and how much is drawn.
const fpsBox = /debug|fps/.test(location.search) &&
  document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;top:4px;right:8px;color:#fff;font:14px monospace;z-index:9' }));
let last = 0, frames = 0, fpsFrom = 0, slow = 0; // slow: seconds in a row under 40 fps
const SHARPNESS = [1.5, 1, 0.75, 0.6]; // pixel ratios a device that can't keep up steps down through, 3 slow seconds each
const fpsNote = document.getElementById('fps');
renderer.setAnimationLoop(t => {
  const dt = Math.min(0.05, (t - last) / 1000); // player.js counts on frames of at most 0.05 s
  last = t;
  fpsFrom ||= t;
  if (++frames && t - fpsFrom >= 1000) {
    const fps = Math.round(frames * 1000 / (t - fpsFrom)), { calls, triangles } = renderer.info.render;
    if (fpsBox) fpsBox.textContent = `${fps} fps, ${calls} draws, ${Math.round(triangles / 1000)}k triangles, ${renderer.getPixelRatio()}x`;
    slow = fps < 40 && !document.hidden ? slow + 1 : 0;
    const fewer = SHARPNESS.find(r => r < renderer.getPixelRatio() - 0.01);
    if (slow >= 3 && fewer) { // a device that can't keep up (phone or PC): fewer pixels, and again 3 s later if still slow
      renderer.setPixelRatio(fewer);
      resize();
      slow = 0;
    }
    fpsNote.textContent = room.phase === 'play' && fps < 30 && !document.hidden ? ` · ${fps} fps` : ''; // so a slow device shows as one, not as bad internet
    frames = 0;
    fpsFrom = t;
  }
  renderer.info.reset();
  if (room.phase === 'play') {
    if (alive) {
      stepPlayer(dt, heldGun().moveSpeed || 1, enemyEnd, mapOf(room.map).base);
      updatePose(dt);
      phoneSprint(!!reloadWindow());
      mySteps(dt, feet);
      if (isTouch && input.fire && settings.assist) phoneAim(dt);
      fireGun(t, input.fire);
      sendPose(t);
    }
    updateLife(t);
    if (suddenDeath()) setText('clock', 'SUDDEN DEATH');
    else setText('clock', Math.max(0, Math.ceil((endsAt - t) / 1000)), mmss);
  }
  const fov = alive && aiming() ? zoomed(ADS[heldKey()].zoom) : FOV + (isTouch && alive && sprinting() ? 6 : 0); // phones: a little wider while sprinting
  if (camera.fov !== fov) { // zoom in or out over about 0.1 s
    camera.fov = Math.abs(fov - camera.fov) < 0.5 ? fov : camera.fov + (fov - camera.fov) * Math.min(1, 15 * dt);
    camera.updateProjectionMatrix();
  }
  camera.position.copy(eye);
  camera.rotation.set(input.pitch, input.yaw, pose.roll);
  updateRemotes(t);
  updateRush(t, dt);
  updateMinimap(t);
  updateVoice(t);
  updateTracers(t);
  updateWorld(t, dt);
  updateEffects(dt);
  renderer.clear();
  renderer.render(scene, camera);
  drawStage(renderer, dt);
  if (room.phase === 'play' && alive) {
    updateViewModel(dt, t);
    renderer.clearDepth();
    renderer.render(viewScene, viewCam);
    muzzleInWorld(camera, muzzleSpot);
  } else lowerSights();
});
