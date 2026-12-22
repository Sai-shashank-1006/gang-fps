import { Vector3 } from 'three';
import { placePlayer, EYE, collider } from './player.js';
import { SPAWNS, sees } from './world.js';
import { remotes } from './avatars.js';
import { room, nameOf } from './net.js';
import { forgetPose } from './pose.js';
import { RULES, healed, baseAt, teamMode, respawnTime } from './rules.js';
import { PRIMARIES, loadout, refill, switchGun } from './guns.js';
import { showHp, setText, flash } from './hud.js';

// My health as the server reports it (the server deals all damage and decides deaths), and respawning.
const $ = id => document.getElementById(id);
export let alive = false;
let hp = 0, hurtAt = 0, respawnAt = 0, bornAt = 0;

// fresh: the match has just begun.
export function respawn(fresh) {
  placePlayer(fresh && room.mode === 'ffa' && room.left > (RULES.match - 5) * 1000 ? startSpawn() : pickSpawn());
  hp = RULES.hp;
  bornAt = performance.now();
  alive = true;
  refill();
  forgetPose(); // others hid me, and the server waits for my new position: send it straight away
  $('dead').hidden = true;
}

// My health now, as the health bar shows it (0 when dead).
export const myHp = now => (alive ? healed(hp, hurtAt, now) : 0);

// The server hit me: { hp } is what's left. From there it heals me the way the health bar shows.
export function takeHit(m, now) {
  hp = m.hp;
  hurtAt = now;
  flash('hurt', { opacity: [1, 0] }, 400);
}

// The server says I died: { k: who killed me, 0 if I left the map; g: their gun }.
export function die(m, now) {
  alive = false;
  hp = 0;
  showHp(0);
  respawnAt = now + respawnTime(room.mode) * 1000;
  $('killer').textContent = m.k ? `Killed by ${nameOf(m.k)} · ${m.g.toUpperCase()}` : m.g === 'base' ? 'You stayed in your base too long' : 'You left the map';
  $('dead').hidden = false;
}

// Every frame of a match: health as it heals, or the countdown to respawning.
const respawnText = s => `Respawn in ${s}`;
const leaveText = s => `Leave your base! ${s}`;
export function updateLife(now) {
  const left = RULES.baseTime - (now - bornAt) / 1000, home = alive && teamMode(room.mode) && baseAt(collider.start.x, room.map) === room.team;
  $('baseWarn').hidden = !home || left > 5; // the last 5 s the server gives me in my base (room.js)
  if (!$('baseWarn').hidden) setText('baseWarn', Math.max(0, Math.ceil(left)), leaveText);
  if (alive) showHp(healed(hp, hurtAt, now));
  else if (now >= respawnAt) respawn();
  else setText('respawnIn', Math.ceil((respawnAt - now) / 1000), respawnText);
}

// FFA match start: everyone spawns at the same moment, and nobody knows yet where the others will be. So each player
// takes a different spawn, spread round the map. The spawns are put in an order where each one is the farthest from
// all before it, starting from one the server's random number picks; my place among the players (by id) picks mine.
// Every device works out the same order, so nobody shares a spawn.
function startSpawn() {
  const order = [SPAWNS[room.seed % SPAWNS.length]];
  while (order.length < SPAWNS.length) {
    let best = null, far = -1;
    for (const s of SPAWNS) {
      if (order.includes(s)) continue;
      const d = Math.min(...order.map(o => o.distanceTo(s)));
      if (d > far) { far = d; best = s; }
    }
    order.push(best);
  }
  const ids = room.players.map(p => p.id).sort((a, b) => a - b);
  return order[ids.indexOf(room.myId) % order.length];
}

// TDM: my base's spawns; FFA: all of them. Picks one no enemy can see if there is one, and of those the
// farthest from the nearest enemy; ties are broken at random.
const head = new Vector3();
function pickSpawn() {
  let best = SPAWNS[0], bestScore = -1;
  for (const s of SPAWNS) {
    if (teamMode(room.mode) && baseAt(s.x, room.map) !== room.team) continue;
    let near = 1000, seen = false;
    head.set(s.x, s.y + EYE, s.z);
    for (const r of remotes) {
      if (!r.enemy || !r.alive) continue;
      near = Math.min(near, s.distanceTo(r.group.position));
      seen ||= sees(r.eye, head);
    }
    const score = near + (seen ? 0 : 1000) + Math.random();
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return best;
}

// Room screen before a match, and the respawn screen: tap a primary or press 1-5; it is used from the next spawn.
// Alive: 1/2 or tapping the gun box switch guns.
function choose(key) {
  loadout[0] = key;
  for (const b of document.querySelectorAll('[data-gun]')) b.classList.toggle('on', b.dataset.gun === key);
}
for (const box of [$('pick'), $('loadout')]) PRIMARIES.forEach((key, i) => {
  const b = box.appendChild(document.createElement('button'));
  b.dataset.gun = key;
  b.innerHTML = `<b>${i + 1}</b> ${key.toUpperCase()}`;
  b.onclick = () => choose(key);
});
choose(loadout[0]);
addEventListener('keydown', e => {
  const digit = /^Digit([1-5])$/.exec(e.code);
  if (!digit || e.target.tagName === 'INPUT') return;
  if (!alive) choose(PRIMARIES[digit[1] - 1]);
  else if (digit[1] <= 2) switchGun(digit[1] - 1);
});
$('gun').onpointerdown = () => alive && switchGun(); // not a click: browsers make none while the other thumb is walking
