import { CapsuleGeometry, BoxGeometry, Mesh, MeshLambertMaterial, Group, Sprite, SpriteMaterial, CanvasTexture, Vector3 } from 'three';

// Other players: a capsule with a visor that shows their aim and a name tag,
// interpolated from where it is drawn to the newest network position over INTERP_MS.
const INTERP_MS = 100;
const COLORS = [0xe6194b, 0x3cb44b, 0xffe119, 0x4363d8, 0xf58231, 0x911eb4, 0x46f0f0, 0xf032e6, 0xbcf60c, 0xfabebe, 0x008080, 0x9a6324];
const TEAM_COLORS = [0x2f6fff, 0xff4040];
const bodyGeo = new CapsuleGeometry(0.35, 1.1, 4, 12);
const visorGeo = new BoxGeometry(0.42, 0.12, 0.12);
const visorMat = new MeshLambertMaterial({ color: 0x111111 });
export const remotes = [];
let scene;

export function initAvatars(s) {
  scene = s;
}

function addRemote(id) {
  const group = new Group(); // origin = the player's eye (top of the capsule's straight part)
  const body = new Mesh(bodyGeo, new MeshLambertMaterial());
  body.position.y = -0.55;
  const head = new Group();
  const visor = new Mesh(visorGeo, visorMat);
  visor.position.z = -0.3;
  head.add(visor);
  group.add(body, head);
  group.visible = false; // until the first position arrives
  scene.add(group);
  const r = { id, group, head, body, label: null, name: '', enemy: true, shots: 0, dmg: 0, t0: 0, from: new Vector3(), to: new Vector3(), yaw0: 0, yaw1: 0, pitch0: 0, pitch1: 0 };
  remotes.push(r);
  return r;
}

function removeAt(i) {
  const r = remotes[i];
  scene.remove(r.group);
  r.body.material.dispose();
  disposeLabel(r);
  remotes.splice(i, 1);
}

// Adds, removes, recolours and marks enemies to match the room's player list.
export function syncRemotes(room) {
  for (let i = remotes.length - 1; i >= 0; i--) if (!room.players.some(p => p.id === remotes[i].id)) removeAt(i);
  const myTeam = room.players.find(p => p.id === room.myId)?.team;
  for (const p of room.players) {
    if (p.id === room.myId) continue;
    const r = remotes.find(r => r.id === p.id) || addRemote(p.id);
    r.body.material.color.setHex(room.mode === 'tdm' ? TEAM_COLORS[p.team] : COLORS[p.id % COLORS.length]);
    r.enemy = room.mode === 'ffa' || p.team !== myTeam;
    if (r.name !== p.name) setLabel(r, p.name);
  }
}

// Dead players vanish until their next position arrives.
export function hideRemote(id) {
  const r = remotes.find(r => r.id === id);
  if (r) r.group.visible = false;
}

// A new network position [x, y, z, yaw, pitch, shots]: slide toward it from where the avatar is drawn now.
// Returns the avatar if its shot count went up, so the caller can draw the shot.
export function setRemote(id, a, now) {
  const r = remotes.find(r => r.id === id);
  if (!r) return null;
  const fired = r.group.visible && a[5] !== r.shots;
  r.shots = a[5];
  r.from.copy(r.group.position);
  r.yaw0 = r.group.rotation.y;
  r.pitch0 = r.head.rotation.x;
  r.to.set(a[0], a[1], a[2]);
  r.yaw1 = a[3];
  r.pitch1 = a[4];
  if (!r.group.visible) {
    r.from.copy(r.to);
    r.yaw0 = r.yaw1;
    r.pitch0 = r.pitch1;
    r.group.visible = true;
  }
  r.t0 = now;
  return fired ? r : null;
}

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
  r.label.position.y = 0.75;
  r.group.add(r.label);
  r.name = name;
}

export function updateRemotes(now) {
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i];
    const k = Math.min(1, (now - r.t0) / INTERP_MS);
    r.group.position.lerpVectors(r.from, r.to, k);
    r.group.rotation.y = r.yaw0 + (r.yaw1 - r.yaw0) * k;
    r.head.rotation.x = r.pitch0 + (r.pitch1 - r.pitch0) * k;
  }
}
