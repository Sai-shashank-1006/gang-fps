import { SphereGeometry, CylinderGeometry, BoxGeometry, Mesh, MeshLambertMaterial, Group, Sprite, SpriteMaterial, CanvasTexture, Vector3 } from 'three';
import { eye } from './player.js';
import { sees } from './world.js';

// Other players: a capsule (two balls and a tube) that crouches and leans as theirs does, a visor that shows
// their aim and a name tag. Network state: [x, y, z, yaw, pitch, shots, len, lean], where x, y, z is the
// bottom ball's centre and len / lean place the top ball (their eye). Drawn state slides from where it is
// drawn to the newest network state over INTERP_MS.
const INTERP_MS = 100;
const DRAW_FAR = 120; // m: players farther away are only drawn while nothing hides them
const COLORS = [0xe6194b, 0x3cb44b, 0xffe119, 0x4363d8, 0xf58231, 0x911eb4, 0x46f0f0, 0xf032e6, 0xbcf60c, 0xfabebe, 0x008080, 0x9a6324];
const TEAM_COLORS = [0x2f6fff, 0xff4040];
const ballGeo = new SphereGeometry(0.35, 12, 8);
const tubeGeo = new CylinderGeometry(0.35, 0.35, 1, 12, 1, true);
const visorGeo = new BoxGeometry(0.42, 0.12, 0.12);
const visorMat = new MeshLambertMaterial({ color: 0x111111 });
export const remotes = [];
let scene;

export function initAvatars(s) {
  scene = s;
}

function addRemote(id) {
  const mat = new MeshLambertMaterial();
  const group = new Group(); // at the bottom ball, turned to their yaw
  const tilt = new Group(); // leans around the bottom ball
  const tube = new Mesh(tubeGeo, mat);
  const head = new Group(); // top ball and visor, pitched to their aim
  const visor = new Mesh(visorGeo, visorMat);
  visor.position.z = -0.3;
  head.add(new Mesh(ballGeo, mat), visor);
  tilt.add(new Mesh(ballGeo, mat), tube, head);
  group.add(tilt);
  group.visible = false; // until the first position arrives
  scene.add(group);
  const r = { id, group, tilt, tube, head, mat, label: null, name: '', enemy: true, shots: 0, t0: 0,
    eye: new Vector3(), from: new Float64Array(8), to: new Float64Array(8) };
  remotes.push(r);
  return r;
}

function removeAt(i) {
  const r = remotes[i];
  scene.remove(r.group);
  r.mat.dispose();
  disposeLabel(r);
  remotes.splice(i, 1);
}

// Adds, removes, recolours and marks enemies to match the room's player list.
export function syncRemotes(room) {
  for (let i = remotes.length - 1; i >= 0; i--) if (!room.players.some(p => p.id === remotes[i].id)) removeAt(i);
  for (const p of room.players) {
    if (p.id === room.myId) continue;
    const r = remotes.find(r => r.id === p.id) || addRemote(p.id);
    r.mat.color.setHex(room.mode === 'tdm' ? TEAM_COLORS[p.team] : COLORS[p.id % COLORS.length]);
    r.enemy = room.mode === 'ffa' || p.team !== room.team;
    if (r.name !== p.name) setLabel(r, p.name);
  }
}

// Dead players vanish until their next position arrives.
export function hideRemote(id) {
  const r = remotes.find(r => r.id === id);
  if (r) r.group.visible = false;
}

// A new network state: slide toward it from where the avatar is drawn now (or start there if it was hidden).
// Returns the avatar if its shot count went up, so the caller can draw the shot.
export function setRemote(id, a, now) {
  const r = remotes.find(r => r.id === id);
  if (!r) return null;
  const shown = r.group.visible, fired = shown && a[5] !== r.shots;
  const k = progress(r, now);
  for (let i = 0; i < 8; i++) {
    r.from[i] = shown ? at(r, i, k) : a[i];
    r.to[i] = a[i];
  }
  r.shots = a[5];
  r.t0 = now;
  r.group.visible = true;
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

// Every frame: place each avatar, and its eye (the top of its hitbox, for shots and aim assist).
// group.visible says alive; tilt.visible (the body) and the label also say drawn.
export function updateRemotes(now) {
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i], k = progress(r, now);
    const yaw = at(r, 3, k), len = at(r, 6, k), lean = at(r, 7, k), reach = Math.hypot(len, lean);
    r.group.position.set(at(r, 0, k), at(r, 1, k), at(r, 2, k));
    r.group.rotation.y = yaw;
    r.tilt.rotation.z = -Math.atan2(lean, len);
    r.tube.scale.y = reach;
    r.tube.position.y = reach / 2;
    r.head.position.y = reach;
    r.head.rotation.x = at(r, 4, k);
    r.label.position.y = len + 0.75;
    r.eye.set(Math.cos(yaw) * lean, len, -Math.sin(yaw) * lean).add(r.group.position);
    r.tilt.visible = r.group.position.distanceTo(eye) < DRAW_FAR || sees(eye, r.eye);
    r.label.visible = r.tilt.visible && len > 0.75; // crouched or sliding, the name goes down too, or it would show over low cover
  }
}
