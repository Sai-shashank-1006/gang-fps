import { placePlayer } from './player.js';
import { SPAWNS } from './world.js';
import { remotes } from './avatars.js';
import { send, nameOf, forgetPose } from './net.js';
import { RULES, PRIMARIES, loadout, refill, switchGun } from './guns.js';
import { showHp, setText, flash } from './hud.js';

// My health: damage from other devices' hits, healing, death and respawning.
const RESPAWN_MS = 3000;
const $ = id => document.getElementById(id);
export let alive = false;
let hp = 0, hurtAt = 0, shieldEnd = 0, respawnAt = 0;

export function respawn(now) {
  placePlayer(farthestSpawn());
  hp = RULES.hp;
  alive = true;
  shieldEnd = now + RULES.spawnShield * 1000;
  refill();
  showHp(hp);
  forgetPose(); // others hid me when I died: send my new position straight away
  $('dead').hidden = true;
}

export const endShield = () => { shieldEnd = 0; };

// Another device says its shot hit me ({ by, d, g }). At 0 HP I tell the server who killed me.
export function takeHit(m, now) {
  if (!alive || now < shieldEnd) return;
  hp -= m.d;
  hurtAt = now;
  showHp(Math.max(0, hp));
  flash('hurt', { opacity: [1, 0] }, 400);
  if (hp > 0) return;
  alive = false;
  respawnAt = now + RESPAWN_MS;
  send({ t: 'die', by: m.by, g: m.g });
  $('killer').textContent = `Killed by ${nameOf(m.by)} · ${m.g.toUpperCase()}`;
  $('dead').hidden = false;
}

// Every frame of a match: heal after regenAfter seconds without damage, or count down to respawning.
const respawnText = s => `Respawn in ${s}`;
export function updateLife(now, dt) {
  if (!alive) {
    if (now >= respawnAt) respawn(now);
    else setText('respawnIn', Math.ceil((respawnAt - now) / 1000), respawnText);
  } else if (hp < RULES.hp && now - hurtAt > RULES.regenAfter * 1000) {
    hp = Math.min(RULES.hp, hp + RULES.regenPerSec * dt);
    showHp(hp);
  }
}

// The spawn whose nearest visible enemy is farthest away; ties are broken at random.
function farthestSpawn() {
  let best = SPAWNS[0], bestDist = -1;
  for (const s of SPAWNS) {
    let d = 1e6;
    for (const r of remotes) if (r.enemy && r.group.visible) d = Math.min(d, s.distanceToSquared(r.group.position));
    d += Math.random();
    if (d > bestDist) { bestDist = d; best = s; }
  }
  return best;
}

// Respawn screen: tap a primary or press 1-5; it is used from the next spawn. Alive: 1/2 or tapping the gun box switch guns.
const pick = $('pick');
function choose(key) {
  loadout[0] = key;
  for (const b of pick.children) b.classList.toggle('on', b.dataset.gun === key);
}
PRIMARIES.forEach((key, i) => {
  const b = pick.appendChild(document.createElement('button'));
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
$('gun').onclick = () => alive && switchGun();
