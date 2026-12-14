import './style.css';
import { WebGLRenderer, Scene, PerspectiveCamera } from 'three';
import { input, showPlayPrompt } from './input.js';
import { buildWorld, SPAWNS } from './world.js';
import { collider, placePlayer, stepPlayer } from './player.js';
import { initAvatars, updateRemotes } from './avatars.js';
import { startSending } from './net.js';
import { startMenu } from './lobby.js';

const STEPS = 5; // physics sub-steps per frame

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.prepend(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(75, 1, 0.1, 200);
camera.rotation.order = 'YXZ';
buildWorld(scene);
initAvatars(scene);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const spawn = () => placePlayer(SPAWNS[Math.floor(Math.random() * SPAWNS.length)]);
spawn(); // the arena shows behind the menu
startMenu(() => {
  spawn();
  startSending();
  showPlayPrompt();
});

let last = 0;
renderer.setAnimationLoop(t => {
  const dt = Math.min(0.05, (t - last) / 1000) / STEPS;
  last = t;
  for (let i = 0; i < STEPS; i++) stepPlayer(dt);
  camera.position.copy(collider.end);
  camera.rotation.set(input.pitch, input.yaw, 0);
  updateRemotes(t);
  renderer.render(scene, camera);
});
