import { CapsuleGeometry, BoxGeometry, Mesh, MeshLambertMaterial, Group, Sprite, SpriteMaterial, CanvasTexture, Vector3 } from 'three';

// Other players: a coloured capsule with a visor that shows their aim and a name tag,
// interpolated from where it is drawn to the newest network position over INTERP_MS.
const INTERP_MS = 100;
const bodyGeo = new CapsuleGeometry(0.35, 1.1, 4, 12);
const visorGeo = new BoxGeometry(0.42, 0.12, 0.12);
const visorMat = new MeshLambertMaterial({ color: 0x111111 });
const remotes = [];
const nums = [0, 0, 0, 0, 0];
let scene;

export function initAvatars(s) {
  scene = s;
}

export function addRemote(player) {
  const group = new Group(); // origin = the player's eye (top of the capsule's straight part)
  const body = new Mesh(bodyGeo, new MeshLambertMaterial({ color: player.getProfile().color.hex }));
  body.position.y = -0.55;
  const head = new Group();
  const visor = new Mesh(visorGeo, visorMat);
  visor.position.z = -0.3;
  head.add(visor);
  group.add(body, head);
  group.visible = false; // until the first position arrives
  scene.add(group);
  remotes.push({
    id: player.id, player, group, head, body, label: null, name: '', last: '', t0: 0,
    from: new Vector3(), to: new Vector3(), yaw0: 0, yaw1: 0, pitch0: 0, pitch1: 0,
  });
}

export function removeRemote(id) {
  const i = remotes.findIndex(r => r.id === id);
  if (i < 0) return;
  const r = remotes[i];
  scene.remove(r.group);
  r.body.material.dispose();
  disposeLabel(r);
  remotes.splice(i, 1);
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

// Reads "x,y,z,yaw,pitch" into out without allocating.
function parseNums(s, out) {
  let n = 0, v = 0, sign = 1, div = 0;
  for (let i = 0; i <= s.length; i++) {
    const c = i < s.length ? s.charCodeAt(i) : 44; // the end acts as a comma
    if (c === 44) { out[n++] = sign * v / (div || 1); v = 0; sign = 1; div = 0; }
    else if (c === 45) sign = -1;
    else if (c === 46) div = 1;
    else { v = v * 10 + c - 48; div *= 10; }
  }
}

export function updateRemotes(now) {
  for (let i = 0; i < remotes.length; i++) {
    const r = remotes[i];
    const p = r.player.getState('p'); // a string, so Playroom returns it without copying
    if (p && p !== r.last) {
      r.last = p;
      parseNums(p, nums);
      r.from.copy(r.group.position);
      r.yaw0 = r.group.rotation.y;
      r.pitch0 = r.head.rotation.x;
      r.to.set(nums[0], nums[1], nums[2]);
      r.yaw1 = nums[3];
      r.pitch1 = nums[4];
      if (!r.group.visible) {
        r.from.copy(r.to);
        r.yaw0 = r.yaw1;
        r.pitch0 = r.pitch1;
        r.group.visible = true;
      }
      r.t0 = now;
    }
    const k = Math.min(1, (now - r.t0) / INTERP_MS);
    r.group.position.lerpVectors(r.from, r.to, k);
    r.group.rotation.y = r.yaw0 + (r.yaw1 - r.yaw0) * k;
    r.head.rotation.x = r.pitch0 + (r.pitch1 - r.pitch0) * k;
    const name = r.player.getState('name');
    if (name && name !== r.name) setLabel(r, name);
  }
}
