import './style.css';
import { WebGLRenderer, Scene, PerspectiveCamera } from 'three';
import { input, isTouch, showPlayPrompt } from './input.js';
import { buildWorld, SPAWNS } from './world.js';
import { eye, pose, placePlayer, stepPlayer, updatePose } from './player.js';
import { initAvatars, syncRemotes, setRemote, hideRemote, updateRemotes } from './avatars.js';
import { room, on, sendPose, nameOf } from './net.js';
import { startMenu, renderMenu } from './lobby.js';
import { shots, heldGun, fireGun, phoneAim, remoteShot } from './guns.js';
import { alive, respawn, takeHit, die, updateLife } from './life.js';
import { tracerLines, updateTracers } from './tracers.js';
import { showScores, addFeed, setText, mmss, TEAMS } from './hud.js';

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

// Server messages. Entering a match (start, restart, or joining a running one) spawns me, and so does being moved
// to the other team to even them out.
let joinedAs = '', enemyEnd = 0, endsAt = 0;
on.room = () => {
  syncRemotes(room);
  renderMenu();
  showScores(room);
  endsAt = performance.now() + room.left;
  enemyEnd = room.mode === 'tdm' ? (room.team ? -1 : 1) : 0; // team 0's base is at the -x end
  const as = room.phase + (room.phase === 'play' ? room.team : '');
  if (as === joinedAs) return;
  if (room.phase === 'play') {
    if (joinedAs.startsWith('play')) addFeed(`Teams evened: you're on ${TEAMS[room.team]} now`, true);
    respawn();
    showPlayPrompt();
  } else document.exitPointerLock();
  joinedAs = as;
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
  if (m.v === room.myId) die(m, performance.now());
};
setInterval(() => alive && room.phase === 'play' && sendPose(shots), 50);

// Add ?fps to the address (before any #CODE) to see the frame rate.
const fpsBox = location.search.includes('fps') &&
  document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;top:4px;right:8px;color:#fff;font:14px monospace;z-index:9' }));
let last = 0, frames = 0, fpsFrom = 0;
renderer.setAnimationLoop(t => {
  const dt = Math.min(0.05, (t - last) / 1000); // player.js counts on frames of at most 0.05 s
  last = t;
  if (fpsBox && ++frames && t - fpsFrom >= 1000) { fpsBox.textContent = `${frames} fps`; frames = 0; fpsFrom = t; }
  if (room.phase === 'play') {
    if (alive) {
      stepPlayer(dt, heldGun().moveSpeed || 1, enemyEnd);
      updatePose(dt);
      if (isTouch && input.fire) phoneAim(dt);
      fireGun(t, input.fire);
    }
    updateLife(t);
    setText('clock', Math.max(0, Math.ceil((endsAt - t) / 1000)), mmss);
  }
  camera.position.copy(eye);
  camera.rotation.set(input.pitch, input.yaw, pose.roll);
  updateRemotes(t);
  updateTracers(t);
  renderer.render(scene, camera);
});
