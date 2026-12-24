import { Ray, Vector3 } from 'three';
import { input } from './input.js';
import { eye, collider, feet, sliding } from './player.js';
import { octree, sees } from './world.js';
import { remotes } from './avatars.js';
import { room, send } from './net.js';
import { tracer } from './tracers.js';
import { flash } from './hud.js';
import { settings } from './settings.js';
import { impact, muzzleFlash, muzzleSpot, world } from './effects.js';
import { GUN_MODELS } from './gunmodels.js';
import { RULES, GUNS, baseAt, teamMode } from './rules.js';
import { shotSound } from './sounds.js';

export const PRIMARIES = Object.keys(GUNS).filter(k => k !== 'pistol');

export const loadout = ['ar', 'pistol'];
export let shots = 0; // sent with my position, so others draw a tracer when it changes
const ammo = [0, 0];
let slot = 0, nextShot = 0, reloadEnd = 0;
export const heldKey = () => loadout[slot];
export const heldGun = () => GUNS[loadout[slot]];
// The reload under way as [start, end] in ms (frame time), or null: the reload's poof follows it (viewmodel.js).
export const reloadWindow = () => reloadEnd ? [reloadEnd - heldGun().reload * 1000, reloadEnd] : null;

const DEG = Math.PI / 180;
const RADIUS_SQ = 0.35 ** 2, HEAD_SQ = 0.1 ** 2; // hitbox radius; hits within 0.1 m of the eye, or above it, are headshots
const ASSIST_CONE = 0.08, ASSIST_PULL = 1.2; // radians off the crosshair; share of that gap closed per second
const ray = new Ray(), onRay = new Vector3(), onSeg = new Vector3();
const muzzle = new Vector3(), end = new Vector3(), chest = new Vector3(), toEnemy = new Vector3();
const hit = { r: null, dist: 0, head: false };
let wall = null; // what the last wallDist() hit: { distance, point, triangle } or null
const hits = []; // what one shot hit, for the server: [player id, 1 if headshot else 0] per pellet, flattened
const gunBox = document.getElementById('gun');

function showAmmo() {
  const key = loadout[slot];
  gunBox.textContent = `${key.toUpperCase()}  ${ammo[slot] ? `${ammo[slot]}/${GUNS[key].mag}` : 'reloading…'}`;
}

// Aiming down sights: not during a reload, when the gun is away.
export const aiming = () => input.aim && !reloadEnd;

// My last few shots, the newest last: when, with which gun, aimed or not and crouched or not. A kill comes back from
// the server a moment after the shot that did it, and badges.js looks here to see how it was fired.
export const myShots = [];

// Full mags and the primary in hand, on every spawn.
export function refill() {
  ammo[0] = GUNS[loadout[0]].mag;
  ammo[1] = GUNS[loadout[1]].mag;
  switchGun(0);
}

// R, or the phone's R button: empties the mag, so fireGun reloads it.
export function reload() {
  if (!ammo[slot] || ammo[slot] === heldGun().mag) return; // already reloading, or full
  ammo[slot] = 0;
  showAmmo();
}
addEventListener('keydown', e => e.code === settings.keys.reload && e.target.tagName !== 'INPUT' && reload());
document.getElementById('reload').addEventListener('pointerdown', e => { e.stopPropagation(); reload(); });

// A reload in progress starts over after switching. The server passes on which gun I hold, so others see it.
export function switchGun(s = 1 - slot) {
  slot = s;
  reloadEnd = 0;
  send({ t: 'g', g: loadout[slot] });
  showAmmo();
}

// Every frame: fires while the trigger is held and the gun is ready, reloads by itself when the mag is empty.
export function fireGun(now, trigger) {
  const g = heldGun();
  if (!ammo[slot]) {
    if (!reloadEnd) { // tell the server: it refuses this gun's shots until the reload is done, and others see me reload
      reloadEnd = now + g.reload * 1000;
      send({ t: 'r', g: loadout[slot] });
    }
    if (now < reloadEnd) return;
    ammo[slot] = g.mag;
    reloadEnd = 0;
    showAmmo();
  }
  if (!trigger || now < nextShot) return;
  nextShot = Math.max(nextShot, now - 20) + 1000 / g.rps; // keeps the average rate when frames land late
  ammo[slot]--;
  shots++;
  shoot(g, now);
  showAmmo();
}

// One shot of any gun: `pellets` rays (default 1) from the camera, never the gun barrel. The server gets every shot
// with what each pellet hit; it checks the gun could fire and deals the damage from the gun table. Where a pellet
// lands, sparks fly (effects.js).
function shoot(g, now) {
  const yaw = input.yaw, pitch = input.pitch;
  muzzle.copy(muzzleSpot); // tracers start where my muzzle shows
  hits.length = 0;
  for (let i = 0; i < (g.pellets || 1); i++) {
    aim(eye, yaw, pitch, (input.aim && g.aimSpread) || g.spread || 0);
    const t = target(Infinity);
    if (t) hits.push(t.r.id, t.head ? 1 : 0);
    tracer(muzzle, ray.at(t ? t.dist : wallDist(), end), now);
    if (t) impact(end, toEnemy.copy(ray.direction).negate(), true);
    else if (wall) impact(end, wall.triangle.getNormal(toEnemy));
  }
  input.pitch = Math.min(1.5, pitch + g.kick * DEG); // recoil: the view climbs, and drifts a little sideways
  input.yaw = yaw + (Math.random() - 0.5) * g.kick * DEG;
  send({ t: 'f', g: loadout[slot], h: hits });
  myShots.push({ at: now, g: loadout[slot], aimed: aiming(), crouched: input.crouch, air: !feet.ground, slide: sliding() });
  if (myShots.length > 8) myShots.shift();
  shotSound(loadout[slot]);
  if (hits.length) flash('crosshair', [{ background: '#f33', transform: 'scale(2.5)', offset: 0 }], 150);
}

// Someone else fired: a flash at the gun in their hand, a tracer from their eye along their aim, sparks on the wall.
export function remoteShot(r, now) {
  muzzleFlash(world, r.gun.localToWorld(muzzle.copy(GUN_MODELS[r.gun.userData.key].muzzle)), 0.3);
  shotSound(r.gun.userData.key, r.eye);
  aim(r.eye, r.latest[3], r.latest[4], 0);
  tracer(ray.origin, ray.at(wallDist(), end), now);
  if (wall) impact(end, wall.triangle.getNormal(toEnemy));
}

// Phones, while FIRE is held, not with a scoped gun: gently ease the aim toward the closest visible enemy
// near the crosshair. It never fires by itself.
export function phoneAim(dt) {
  if (heldGun().scope) return;
  let best = ASSIST_CONE, yawGap = 0, pitchGap = 0;
  for (const r of remotes) {
    if (!hittable(r)) continue;
    chest.lerpVectors(r.group.position, r.eye, 0.6);
    const dist = toEnemy.subVectors(chest, eye).length();
    if (dist > RULES.aimAssistRange) continue;
    const dy = wrapAngle(Math.atan2(-toEnemy.x, -toEnemy.z) - input.yaw), dp = Math.asin(toEnemy.y / dist) - input.pitch;
    const gap = Math.hypot(dy, dp);
    if (gap >= best || !sees(eye, chest)) continue;
    best = gap; yawGap = dy; pitchGap = dp;
  }
  const k = Math.min(1, ASSIST_PULL * dt);
  input.yaw += yawGap * k;
  input.pitch += pitchGap * k;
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
// bottom ball to the eye, so it shrinks when they crouch.
function target(maxDist) {
  hit.r = null;
  hit.dist = maxDist;
  for (const r of remotes) {
    if (!hittable(r)) continue;
    if (ray.distanceSqToSegment(r.group.position, r.eye, onRay, onSeg) > RADIUS_SQ) continue;
    const d = onRay.distanceTo(ray.origin);
    if (d < hit.dist) { hit.r = r; hit.dist = d; hit.head = onSeg.distanceToSquared(r.eye) < HEAD_SQ; }
  }
  return hit.r && wallDist() > hit.dist ? hit : null;
}

// Enemies in sight that a shot can hurt: in TDM nobody in a base deals or takes damage (the server's rule too).
const hittable = r => r.enemy && r.alive &&
  (!teamMode(room.mode) || (baseAt(collider.start.x, room.map) < 0 && baseAt(r.group.position.x, room.map) < 0));

function wallDist() {
  wall = octree.rayIntersect(ray);
  return wall ? wall.distance : 300; // open sky: past the far end of the map
}

const wrapAngle = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
