import './style.css';
import { WebGLRenderer, Scene, PerspectiveCamera } from 'three';
import { input, isTouch, showPlayPrompt } from './input.js';
import { buildWorld, SPAWNS } from './world.js';
import { eye, pose, placePlayer, stepPlayer, updatePose } from './player.js';
import { initAvatars, syncRemotes, setRemote, hideRemote, updateRemotes } from './avatars.js';
import { room, on, sendPose, nameOf } from './net.js';
import { startMenu, renderMenu } from './lobby.js';
import { shots, heldGun, fireGun, phoneAim, remoteShot } from './guns.js';
import { alive, respawn, takeHit, endShield, updateLife } from './life.js';
import { tracerLines, updateTracers } from './tracers.js';
import { showScores, addFeed, setText, mmss } from './hud.js';

const STEPS = 5; // physics sub-steps per frame

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.prepend(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(75, 1, 0.1, 200);
camera.rotation.order = 'YXZ';
buildWorld(scene);
initAvatars(scene);
scene.add(tracerLines);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

placePlayer(SPAWNS[0]); // the arena shows behind the menu
startMenu();

// Server messages. Entering the 'play' phase (start, restart, or joining a running match) spawns me.
let phase = 'lobby', endsAt = 0;
on.room = () => {
  syncRemotes(room);
  renderMenu();
  showScores(room);
  endsAt = performance.now() + room.left;
  if (room.phase === phase) return;
  phase = room.phase;
  if (phase === 'play') { respawn(performance.now()); showPlayPrompt(); }
  else document.exitPointerLock();
};
on.s = m => {
  const now = performance.now();
  for (const id in m.p) {
    const r = +id !== room.myId && setRemote(+id, m.p[id], now);
    if (r) remoteShot(r, now);
  }
};
on.hit = m => takeHit(m, performance.now());
on.kill = m => {
  hideRemote(m.v);
  addFeed(`${m.k ? nameOf(m.k) + ' ' : ''}[${m.g.toUpperCase()}] ${nameOf(m.v)}`, m.k === room.myId || m.v === room.myId);
};
setInterval(() => alive && phase === 'play' && sendPose(shots), 50);

let last = 0;
renderer.setAnimationLoop(t => {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (phase === 'play') {
    if (alive) {
      for (let i = 0; i < STEPS; i++) stepPlayer(dt / STEPS, heldGun().moveSpeed || 1);
      updatePose(dt);
      const autoFire = isTouch && phoneAim(dt);
      if (fireGun(t, input.fire || autoFire)) endShield();
    }
    updateLife(t, dt);
    setText('clock', Math.max(0, Math.ceil((endsAt - t) / 1000)), mmss);
  }
  camera.position.copy(eye);
  camera.rotation.set(input.pitch, input.yaw, pose.roll);
  updateRemotes(t);
  updateTracers(t);
  renderer.render(scene, camera);
});
