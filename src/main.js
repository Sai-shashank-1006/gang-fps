import './style.css';
import { WebGLRenderer, Scene, PerspectiveCamera } from 'three';
import { input, isTouch, showPlayPrompt } from './input.js';
import { settings } from './settings.js';
import { buildWorld, SPAWNS } from './world.js';
import { updateSky } from './sky.js';
import { updateScenery } from './scenery.js';
import { eye, pose, feet, placePlayer, stepPlayer, updatePose } from './player.js';
import { mySteps, bonesSound, laughSound } from './sounds.js';
import { remotes, initAvatars, syncRemotes, setRemote, hideRemote, reloadRemote, updateRemotes } from './avatars.js';
import { room, on, nameOf } from './net.js';
import { syncPeers, delayFrom } from './peers.js';
import { sendPose } from './pose.js';
import { startMenu, renderMenu } from './lobby.js';
import { updateVoice } from './voice.js';
import { chatInMatch } from './chat.js';
import { openWardrobe, drawStage } from './wardrobe.js';
import { heldKey, heldGun, aiming, fireGun, phoneAim, remoteShot } from './guns.js';
import { alive, respawn, takeHit, die, updateLife } from './life.js';
import { tracerLines, updateTracers } from './tracers.js';
import { viewScene, viewCam, updateViewModel, lowerSights, muzzleInWorld } from './viewmodel.js';
import { ADS } from './optics.js';
import { world as effectsInWorld, updateEffects, muzzleSpot } from './effects.js';
import { showScores, addFeed, setText, mmss } from './hud.js';

const renderer = new WebGLRenderer({ antialias: true });
renderer.autoClear = false; // each frame: clear, the world, clear depth, my arms and gun on top
document.body.prepend(renderer.domElement);

const scene = new Scene();
const FOV = 75; // degrees
const zoomed = zoom => 2 * Math.atan(Math.tan(FOV * Math.PI / 360) / zoom) * 180 / Math.PI; // the FOV that magnifies `zoom` times
const camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
camera.rotation.order = 'YXZ';
buildWorld(scene);
initAvatars(scene);
scene.add(tracerLines, effectsInWorld.mesh);

openWardrobe(renderer);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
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
  syncRemotes(room);
  renderMenu();
  syncPeers();
  showScores(room, delayFrom);
  endsAt = performance.now() + room.left;
  enemyEnd = room.mode === 'tdm' ? (room.team ? -1 : 1) : 0; // team 0's base is at the -x end
  const as = room.phase;
  if (as === joinedAs) return;
  if (room.phase === 'play') {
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
on.hit = m => takeHit(m, performance.now());
on.kill = m => {
  bonesSound(m.v === room.myId ? null : remotes.find(r => r.id === m.v)?.group.position);
  if (m.k === room.myId && m.v !== room.myId) setTimeout(laughSound, 250);
  hideRemote(m.v);
  addFeed(`${m.k ? nameOf(m.k) + ' ' : ''}[${m.g.toUpperCase()}] ${nameOf(m.v)}`, m.k === room.myId || m.v === room.myId);
  if (m.v === room.myId) die(m, performance.now());
};
setInterval(() => room.players.length && showScores(room, delayFrom), 3000); // the delays change

// Add ?fps to the address (before any #CODE) to see the frame rate and how much is drawn.
const fpsBox = location.search.includes('fps') &&
  document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;top:4px;right:8px;color:#fff;font:14px monospace;z-index:9' }));
let last = 0, frames = 0, fpsFrom = 0;
renderer.setAnimationLoop(t => {
  const dt = Math.min(0.05, (t - last) / 1000); // player.js counts on frames of at most 0.05 s
  last = t;
  if (fpsBox && ++frames && t - fpsFrom >= 1000) {
    const { calls, triangles } = renderer.info.render;
    fpsBox.textContent = `${frames} fps, ${calls} draws, ${Math.round(triangles / 1000)}k triangles`;
    frames = 0;
    fpsFrom = t;
  }
  if (room.phase === 'play') {
    if (alive) {
      stepPlayer(dt, heldGun().moveSpeed || 1, enemyEnd);
      updatePose(dt);
      mySteps(dt, feet);
      if (isTouch && input.fire && settings.assist) phoneAim(dt);
      fireGun(t, input.fire);
      sendPose(t);
    }
    updateLife(t);
    setText('clock', Math.max(0, Math.ceil((endsAt - t) / 1000)), mmss);
  }
  const fov = alive && aiming() ? zoomed(ADS[heldKey()].zoom) : FOV;
  if (camera.fov !== fov) { // zoom in or out over about 0.1 s
    camera.fov = Math.abs(fov - camera.fov) < 0.5 ? fov : camera.fov + (fov - camera.fov) * Math.min(1, 15 * dt);
    camera.updateProjectionMatrix();
  }
  camera.position.copy(eye);
  camera.rotation.set(input.pitch, input.yaw, pose.roll);
  updateRemotes(t);
  updateVoice(t);
  updateTracers(t);
  updateSky(t);
  updateScenery(t, dt);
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
