import { Group, Mesh, Matrix4, Vector3, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace } from 'three';
import { Pile, comicMaterial } from './shapes.js';
import { skull } from './props.js';
import { skullFace } from './paint.js';
import { MODEL } from './model.js';
import { room, nameOf } from './net.js';
import { remotes } from './avatars.js';
import { eye } from './player.js';
import { alive } from './life.js';
import { world, poof, goldBurst, glint } from './effects.js';
import { popSound, bonkSound } from './sounds.js';
import { setText } from './hud.js';

// Skull Rush on this page. The server decides everything (server/skull.js) and says what happened; this shows it:
// the Golden Skull lying on the map, the gold head and marker on the carrier, the bars and state at the top, the
// sounds and sparkles. The server names the carrier only to the carrier's own team, so for the enemy there is nothing
// here to show: to them the carrier is a skeleton like any other, and nothing about them makes a sound.
const $ = id => document.getElementById(id);
const GOLD = 0xffc21a, DEEP = 0x5a3a08;
const SIZE = 0.62;      // m: how tall the lying skull is
const FLOAT = 0.45;     // m: how high its middle floats above the temple
const GLINT_MS = 120;   // ms between its sparkles
const NOTE_MS = 2400;   // ms a message in the middle of the screen stays

// The players' own skull (props.js) in gold, as the model has it (head) and, chunkier with a thick outline, lying on
// the map (lying, its middle at 0).
const goldSkull = () => skull(GOLD, [DEEP, DEEP], 1);
const head = goldSkull().geometry();
head.computeBoundingBox();
const mid = head.boundingBox.getCenter(new Vector3()), k = SIZE / (head.boundingBox.max.y - head.boundingBox.min.y);
const lying = new Pile().at(-mid.x * k, -mid.y * k, -mid.z * k, 0, 0, 0, k).add(goldSkull()).outline(0.025).geometry();
const MATERIAL = comicMaterial();
// From the skull's own space to the head bone's: where skull() took its corners (1.29 m lower), a little bigger
// than the bone skull so it covers it.
const skinned = MODEL.scene.getObjectByProperty('isSkinnedMesh', true), bone = skinned.skeleton.bones.findIndex(b => b.name === 'head');
const ON_HEAD = skinned.skeleton.boneInverses[bone].clone().multiply(skinned.bindMatrix).multiply(new Matrix4().makeTranslation(0, 1.29, 0))
  .multiply(new Matrix4().makeTranslation(mid.x, mid.y, mid.z)).multiply(new Matrix4().makeScale(1.06, 1.06, 1.06)).multiply(new Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z));

// The small gold skull of the screen (the mode button, the top bar) and of the markers.
export function skullIcon(px) {
  const c = Object.assign(document.createElement('canvas'), { width: px, height: px });
  skullFace(c.getContext('2d'), px / 2, px * 0.47, px * 0.4, '#ffc21a', '#5a3a08', '#17141d');
  return c;
}
const ICON = new SpriteMaterial({ map: new CanvasTexture(skullIcon(64)), depthTest: false, depthWrite: false, sizeAttenuation: false });
ICON.map.colorSpace = SRGBColorSpace;

// What the server last said. state: AT_BASE | CARRIED | DROPPED | RESETTING ('' outside a Skull Rush match);
// at: where it lies; team: the carrier's; id: the carrier, if they are on my team; endsAt: when the countdown or the
// drop runs out; back: RESETTING because it is on its way back (else it is the countdown at the start).
const rush = { state: '', at: new Vector3(), team: -1, id: 0, endsAt: 0, sudden: false, back: false };
const thing = new Group(), spot = new Sprite(ICON); // the skull lying on the map, and its marker, seen through walls
thing.add(new Mesh(lying, MATERIAL));
spot.renderOrder = 999;
spot.scale.set(0.035, 0.035, 1);
// It bounces when dropped: its height and speed up, how often it hit the ground, and how squashed it is (1 → 0).
const fall = { on: false, vy: 0, hits: 0, squash: 0 };
let shown = false, glintAt = 0, noteUntil = 0, bars = '';

export function initRush(scene) {
  thing.visible = spot.visible = false;
  scene.add(thing, spot);
}

// The server's news (server/skull.js: send). m: { s: state, at, from: the height a dropped skull fell from, left: ms
// left of the countdown or the drop, teams: the points, sudden, e: what happened, team, id (only to the carrier's team) }.
export function onSkull(m, now) {
  room.teams = m.teams;
  const was = thing.position.clone(), seen = thing.visible;
  Object.assign(rush, { state: m.s, team: m.team, id: m.id || 0, endsAt: now + m.left, sudden: m.sudden });
  rush.at.fromArray(m.at);
  if (m.e === 'start') rush.back = fall.on = false;
  else if (m.e === 'reset') rush.back = true;
  else if (m.e === 'back') rush.back = false;
  const lies = m.s === 'AT_BASE' || m.s === 'DROPPED' || (m.s === 'RESETTING' && !rush.back);
  thing.visible = lies;
  if (lies && !(fall.on && m.s === 'DROPPED')) thing.position.set(rush.at.x, rush.at.y + (m.s === 'DROPPED' ? SIZE / 2 : FLOAT), rush.at.z);
  if (m.e === 'pick') {
    if (rush.id) { // only the carrier's team: the pop and the stars
      goldBurst(was);
      popSound(was);
      note(rush.id === room.myId ? 'You have the Golden Skull!' : `${nameOf(rush.id)} has the Golden Skull!`, true);
    } else note('The enemy has the Golden Skull. Find them!');
  } else if (m.e === 'drop') {
    Object.assign(fall, { on: true, vy: 2.5, hits: 0, squash: 0 });
    thing.position.set(rush.at.x, m.from + SIZE / 2 + 0.6, rush.at.z);
    note('The Golden Skull dropped!');
  } else if (m.e === 'reset') {
    if (seen) poof(was, 8, world);
    note('The Golden Skull went back to the temple');
  } else if (m.e === 'back') poof(thing.position, 8, world);
  else if (m.e === 'sudden') note('Sudden death! The next point wins', true);
}

// For the minimap: where the Golden Skull lies ({ x, z }), or { carrier } when my team carries it (the server names
// the carrier to their team only); null while the enemy has it or outside Skull Rush.
export function skullOnMap() {
  if (room.mode !== 'skull' || !rush.state) return null;
  if (thing.visible) return { x: thing.position.x, z: thing.position.z, carrier: 0 };
  return rush.state === 'CARRIED' && rush.id ? { carrier: rush.id } : null;
}

// Time ran out level: the top bar says so instead of the clock.
export const suddenDeath = () => room.mode === 'skull' && rush.sudden;

// A message in the middle of the screen for a moment. gold: good news for my team.
function note(text, gold = false) {
  const el = $('rushNote');
  el.textContent = text;
  el.className = gold ? 'gold' : '';
  el.hidden = false;
  noteUntil = performance.now() + NOTE_MS;
}

// Every frame: the lying skull bobs, turns and sparkles, or bounces after a drop; the carrier on my team wears the gold
// head and the marker; the top bar. Outside a Skull Rush match all of it goes.
export function updateRush(now, dt) {
  const on = room.phase === 'play' && room.mode === 'skull';
  if (!on) {
    if (shown) clear();
    return;
  }
  shown = true;
  $('rush').hidden = false;
  if (thing.visible) lie(now, dt);
  spot.visible = thing.visible;
  spot.position.copy(thing.position).y += 0.8;
  for (const r of remotes) wear(r, rush.state === 'CARRIED' && r.id === rush.id);
  $('carrying').hidden = !(alive && rush.state === 'CARRIED' && rush.id === room.myId);
  if (now > noteUntil) $('rushNote').hidden = true;
  setText('rushState', status(now));
  const goal = room.goal || 1, b = `${room.teams[0]}/${room.teams[1]}/${goal}`;
  if (b !== bars) {
    bars = b;
    $('rushBlue').style.width = Math.min(100, room.teams[0] / goal * 100) + '%';
    $('rushRed').style.width = Math.min(100, room.teams[1] / goal * 100) + '%';
  }
}

function lie(now, dt) {
  const p = thing.position, ground = rush.at.y + SIZE / 2;
  if (fall.on) { // dropped: it falls, bonks and bounces twice, smaller each time
    fall.vy -= 22 * dt;
    p.y += fall.vy * dt;
    if (p.y <= ground) {
      p.y = ground;
      bonkSound(p, fall.hits ? 0.45 : 1);
      fall.hits++;
      fall.squash = 1;
      fall.vy = -fall.vy * 0.45;
      if (fall.vy < 1.2 || fall.hits >= 3) fall.on = false;
    }
  } else if (rush.state !== 'DROPPED') p.y = rush.at.y + FLOAT + Math.sin(now / 400) * 0.06; // on the temple, floating
  thing.rotation.y += dt * (rush.state === 'RESETTING' ? 0.6 : 1.6);
  fall.squash = Math.max(0, fall.squash - dt * 5);
  thing.scale.set(1 + 0.25 * fall.squash, 1 - 0.3 * fall.squash, 1 + 0.25 * fall.squash);
  if (now > glintAt && p.distanceTo(eye) < 50) {
    glintAt = now + GLINT_MS;
    glint(p);
  }
}

// The gold head (over the bone one) and the marker over them, on another player while they carry it. Only ever for
// my own team's carrier: the server names no one else.
const worn = new WeakMap();
function wear(r, on) {
  let w = worn.get(r);
  if (on && !w) {
    w = { head: new Mesh(head, MATERIAL), icon: new Sprite(ICON) };
    w.head.matrixAutoUpdate = false;
    w.head.matrix.copy(ON_HEAD);
    w.head.matrixWorldNeedsUpdate = true;
    w.icon.renderOrder = 999;
    w.icon.scale.set(0.04, 0.04, 1);
    r.head.add(w.head);
    r.group.add(w.icon);
    worn.set(r, w);
  } else if (!on && w) {
    w.head.removeFromParent();
    w.icon.removeFromParent();
    worn.delete(r);
  }
  if (on) {
    w.icon.position.y = r.label.position.y + 0.3;
    w.icon.visible = r.alive;
  }
}

// The state at the top. My team's carrier by name and how far; the enemy's not at all.
function status(now) {
  const left = Math.max(0, Math.ceil((rush.endsAt - now) / 1000));
  switch (rush.state) {
    case 'AT_BASE': return 'At the temple';
    case 'RESETTING': return rush.back ? 'Going back to the temple' : `At the temple in ${left}`;
    case 'DROPPED': return `Dropped · back in ${left}`;
    case 'CARRIED': {
      if (rush.id === room.myId) return 'You have it! Stay alive';
      const r = rush.id && remotes.find(r => r.id === rush.id);
      if (rush.id) return `Carried by ${nameOf(rush.id)}` + (r ? ` · ${Math.round(r.group.position.distanceTo(eye))} m` : '');
      return rush.team === room.team ? 'Carried by your team' : 'The enemy has it';
    }
    default: return '';
  }
}

// Match over, or another mode: nothing of it stays, and nothing carries over into the next match.
function clear() {
  shown = false;
  thing.visible = spot.visible = fall.on = false;
  for (const r of remotes) wear(r, false);
  Object.assign(rush, { state: '', team: -1, id: 0, sudden: false, back: false });
  for (const id of ['rush', 'carrying', 'rushNote']) $(id).hidden = true;
  bars = '';
}
