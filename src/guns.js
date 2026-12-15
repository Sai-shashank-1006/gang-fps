import { Ray, Vector3 } from 'three';
import { input } from './input.js';
import { eye } from './player.js';
import { octree } from './world.js';
import { remotes } from './avatars.js';
import { send } from './net.js';
import { tracer } from './tracers.js';
import { flash } from './hud.js';

// No sniper; the DMR gets the scope. Loadout: one primary + pistol (keys 1/2, phone: tap the gun box).
export const RULES = {
  hp: 100, regenAfter: 5, regenPerSec: 25, // heal after 5 s without damage
  headshot: 1.5, pastRange: 0.6,           // damage multipliers
  spawnShield: 2,                          // seconds, ends when you fire
  aimAssistRange: 30,                      // metres, phones only
};

// rps = shots/sec, range in metres, spread = most degrees a pellet strays. Comment = time to kill, body shots.
// scope: no aim assist or auto-fire with it.
export const GUNS = {
  ar:      { dmg: 20, rps: 8,  mag: 30, reload: 2,   range: 40 },                       // 0.50 s
  smg:     { dmg: 17, rps: 12, mag: 30, reload: 1.6, range: 15 },                       // 0.42 s
  lmg:     { dmg: 18, rps: 9,  mag: 75, reload: 4,   range: 40, moveSpeed: 0.85 },      // 0.56 s
  dmr:     { dmg: 45, rps: 3,  mag: 12, reload: 2.5, range: Infinity, scope: true },    // 0.67 s
  shotgun: { dmg: 13, rps: 1,  mag: 6,  reload: 3,   range: 8, pellets: 8, spread: 5 }, // 1 shot up close
  pistol:  { dmg: 25, rps: 4,  mag: 12, reload: 1.2, range: 20 },                       // 0.75 s
};
export const PRIMARIES = Object.keys(GUNS).filter(k => k !== 'pistol');

export const loadout = ['ar', 'pistol'];
export let shots = 0; // sent with my position, so others draw a tracer when it changes
const ammo = [0, 0];
let slot = 0, nextShot = 0, reloadEnd = 0;
export const heldGun = () => GUNS[loadout[slot]];

const DEG = Math.PI / 180;
const RADIUS_SQ = 0.35 ** 2, HEAD_SQ = 0.1 ** 2; // hitbox radius; hits within 0.1 m of the eye, or above it, are headshots
const ASSIST_CONE = 0.1, ASSIST_PULL = 2.5; // radians off the crosshair; share of that gap closed per second
const ray = new Ray(), onRay = new Vector3(), onSeg = new Vector3();
const muzzle = new Vector3(), end = new Vector3(), toEnemy = new Vector3();
const hit = { r: null, dist: 0, head: false };
const gunBox = document.getElementById('gun');

function showAmmo() {
  const key = loadout[slot];
  gunBox.textContent = `${key.toUpperCase()}  ${ammo[slot] ? `${ammo[slot]}/${GUNS[key].mag}` : 'reloading…'}`;
}

// Full mags and the primary in hand, on every spawn.
export function refill() {
  ammo[0] = GUNS[loadout[0]].mag;
  ammo[1] = GUNS[loadout[1]].mag;
  switchGun(0);
}

// A reload in progress starts over after switching.
export function switchGun(s = 1 - slot) {
  slot = s;
  reloadEnd = 0;
  showAmmo();
}

// Every frame: fires while the trigger is held and the gun is ready, reloads by itself when the mag is empty.
// Returns true on the frames it fires.
export function fireGun(now, trigger) {
  const g = heldGun();
  if (!ammo[slot]) {
    if (!reloadEnd) reloadEnd = now + g.reload * 1000;
    if (now < reloadEnd) return false;
    ammo[slot] = g.mag;
    reloadEnd = 0;
    showAmmo();
  }
  if (!trigger || now < nextShot) return false;
  nextShot = Math.max(nextShot, now - 20) + 1000 / g.rps; // keeps the average rate when frames land late
  ammo[slot]--;
  shots++;
  shoot(g, now);
  showAmmo();
  return true;
}

// One shot of any gun: `pellets` rays (default 1), each doing dmg × headshot × past-range to the enemy it hits.
function shoot(g, now) {
  const yaw = input.yaw, pitch = input.pitch;
  muzzle.set(Math.cos(yaw) * 0.2, -0.15, -Math.sin(yaw) * 0.2).add(eye); // right of and below the eye
  for (let i = 0; i < (g.pellets || 1); i++) {
    aim(eye, yaw, pitch, g.spread || 0);
    const t = target(Infinity);
    if (t) t.r.dmg += g.dmg * (t.head ? RULES.headshot : 1) * (t.dist > g.range ? RULES.pastRange : 1);
    tracer(muzzle, ray.at(t ? t.dist : wallDist(), end), now);
  }
  for (const r of remotes) {
    if (!r.dmg) continue;
    send({ t: 'hit', v: r.id, d: r.dmg, g: loadout[slot] });
    r.dmg = 0;
    flash('crosshair', { background: ['#f33', '#fff'], transform: ['scale(2.5)', 'none'] }, 150);
  }
}

// Someone else fired: a tracer from their eye along their aim to the first wall.
export function remoteShot(r, now) {
  aim(r.eye, r.to[3], r.to[4], 0);
  tracer(ray.origin, ray.at(wallDist(), end), now);
}

// Phones, not with a scoped gun: ease the aim toward the closest visible enemy near the crosshair,
// and return true while one is under it, which fires.
export function phoneAim(dt) {
  if (heldGun().scope) return false;
  let best = ASSIST_CONE, yawGap = 0, pitchGap = 0;
  for (const r of remotes) {
    if (!r.enemy || !r.group.visible) continue;
    toEnemy.lerpVectors(r.group.position, r.eye, 0.6).sub(eye); // their chest
    const dist = toEnemy.length();
    if (dist > RULES.aimAssistRange) continue;
    const dy = wrapAngle(Math.atan2(-toEnemy.x, -toEnemy.z) - input.yaw), dp = Math.asin(toEnemy.y / dist) - input.pitch;
    const gap = Math.hypot(dy, dp);
    if (gap >= best) continue;
    ray.origin.copy(eye);
    ray.direction.copy(toEnemy).divideScalar(dist);
    if (wallDist() < dist) continue;
    best = gap; yawGap = dy; pitchGap = dp;
  }
  const k = Math.min(1, ASSIST_PULL * dt);
  input.yaw += yawGap * k;
  input.pitch += pitchGap * k;
  aim(eye, input.yaw, input.pitch, 0);
  return !!target(RULES.aimAssistRange);
}

// Points `ray` from origin along yaw/pitch, up to `spread` degrees off at random.
function aim(origin, yaw, pitch, spread) {
  const a = Math.random() * 2 * Math.PI, off = Math.sqrt(Math.random()) * spread * DEG;
  yaw += off * Math.cos(a);
  pitch += off * Math.sin(a);
  ray.origin.copy(origin);
  ray.direction.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

// The nearest enemy hitbox on `ray` within maxDist that no wall hides, or null. A hitbox is a capsule from the
// bottom ball to the eye, so it shrinks when they crouch and tilts when they lean.
function target(maxDist) {
  hit.r = null;
  hit.dist = maxDist;
  for (const r of remotes) {
    if (!r.enemy || !r.group.visible) continue;
    if (ray.distanceSqToSegment(r.group.position, r.eye, onRay, onSeg) > RADIUS_SQ) continue;
    const d = onRay.distanceTo(ray.origin);
    if (d < hit.dist) { hit.r = r; hit.dist = d; hit.head = onSeg.distanceToSquared(r.eye) < HEAD_SQ; }
  }
  return hit.r && wallDist() > hit.dist ? hit : null;
}

function wallDist() {
  const h = octree.rayIntersect(ray);
  return h ? h.distance : 100;
}

const wrapAngle = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
