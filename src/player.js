import { Vector3, Ray } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { input, resetToggles } from './input.js';
import { octree } from './world.js';
import { BASE_X } from './rules.js';

// Movement: the ground speed heads straight for where the keys point (no damping, so no drift), the capsule is
// pushed out of the octree as in three.js games_fps, plus sprint, crouch, slide and lean. The capsule is RADIUS thick; STAND / CROUCH is the gap between its two ball centres:
// 1.8 m tall standing (eye 1.45 m), 1.1 m crouched (eye 0.75 m).
const GRAVITY = 30, JUMP = 10;
const WALK = 6.25;        // m/s on foot; sprint, crouch and the gun's moveSpeed scale it
const ACCEL_TIME = 0.1;   // s from standing to full speed
const STOP_TIME = 0.05;   // s from full speed to standing with no key held, or to turn round
const AIR_ACCEL = 20;     // m/s² of steering in the air; with no key held it also bleeds off the old direction
const MIN_SPEED = 0.3;    // m/s: slower than this on the ground is a dead stop
const GROUND_GRACE = 0.05; // s: resting on the floor touches it only every other sub-step; this bridges the gaps
const LAND_KEEP = 0.5, LAND_AFTER = 0.2; // landing after LAND_AFTER s in the air keeps this share of the speed
const RADIUS = 0.35, STAND = 1.1, CROUCH = 0.4;
const STEPS = 5, MAX_SPEED = 15; // physics sub-steps a frame; m/s
const SPRINT = 1.4; // speed while sprinting; crouching halves it
const SLIDE_FROM = 5, SLIDE_SPEED = 11, SLIDE_TIME = 0.8, SLIDE_FRICTION = 1.5; // m/s needed, m/s, s, damping
const LEAN = 0.45, LEAN_ROLL = 0.15, WALL_GAP = 0.3; // eye shift (m), camera roll (rad), eye kept this far from walls
const POSE_RATE = 7; // crouch and lean take 1/7 s

export const collider = new Capsule(new Vector3(), new Vector3(), RADIUS);
export const eye = new Vector3(); // the camera: top ball centre, moved sideways by leaning
export const pose = { len: STAND, lean: 0, roll: 0 }; // sent to others, so they draw and hit me as I stand
export const EYE = RADIUS + STAND; // standing eye height above the feet
const vel = new Vector3(), move = new Vector3(), ray = new Ray();
const headroom = new Capsule(new Vector3(), new Vector3(), RADIUS - 0.05); // thinner, so walls beside me don't count
let airTime = 0, onFloor = false, crouch = 0, lean = 0, slide = 0, wasCrouch = false;

// Puts the player's feet at pos, standing, facing the arena centre.
export function placePlayer(pos) {
  collider.start.set(pos.x, pos.y + RADIUS, pos.z);
  collider.end.set(pos.x, pos.y + RADIUS + STAND, pos.z);
  vel.set(0, 0, 0);
  airTime = 0;
  crouch = lean = slide = 0;
  resetToggles();
  input.yaw = Math.atan2(pos.x, pos.z);
  input.pitch = 0;
  updatePose(0);
}

const sprinting = () => input.sprint && input.y > 0 && crouch < 0.5 && !slide;

// One frame of movement in STEPS sub-steps. Frames are at most 0.05 s (main.js) and speed is capped, so a sub-step
// moves at most 15 × 0.01 = 0.15 m, well under the 0.35 m radius: sprinting or sliding can't skip through a wall.
// speed: the held gun's moveSpeed (the LMG slows you down). enemyEnd: in TDM, the end of the map (-1 or 1) with
// the enemy base, which an invisible wall across its exits keeps me out of; 0 in FFA.
export function stepPlayer(dt, speed = 1, enemyEnd = 0) {
  for (let i = 0; i < STEPS; i++) subStep(dt / STEPS, speed);
  const over = enemyEnd * collider.start.x - (BASE_X - RADIUS); // how far my body pokes into the enemy base
  if (enemyEnd && over > 0) {
    collider.translate(move.set(-enemyEnd * over, 0, 0));
    if (enemyEnd * vel.x > 0) vel.x = 0;
  }
}

function subStep(dt, speed) {
  let mx = input.x, my = input.y;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  speed *= WALK * (sprinting() ? SPRINT : 1) * (1 - crouch / 2);
  const s = Math.sin(input.yaw), c = Math.cos(input.yaw);
  const grounded = onFloor || airTime < GROUND_GRACE;
  const tx = (c * mx - s * my) * speed, tz = (-s * mx - c * my) * speed; // the ground velocity the keys ask for
  if (slide) { // no steering mid-slide, only friction
    const f = Math.exp(-SLIDE_FRICTION * dt);
    vel.x *= f;
    vel.z *= f;
  } else if (!grounded) steer(tx, tz, AIR_ACCEL * dt);
  else if (!tx && !tz) vel.x = vel.z = 0; // no keys on the ground: stop dead
  else steer(tx, tz, speed * dt / ((tx || tz) && tx * vel.x + tz * vel.z >= 0 ? ACCEL_TIME : STOP_TIME));
  if (grounded && !slide && Math.hypot(vel.x, vel.z) < MIN_SPEED) vel.x = vel.z = 0;
  if (onFloor && input.jump) { vel.y = JUMP; slide = 0; }
  if (onFloor) vel.y = Math.max(0, vel.y);
  else vel.y -= GRAVITY * dt;
  vel.clampLength(0, MAX_SPEED);
  collider.translate(move.copy(vel).multiplyScalar(dt));

  const hit = octree.capsuleIntersect(collider);
  onFloor = false;
  if (hit) {
    onFloor = hit.normal.y > 0;
    if (!onFloor) vel.addScaledVector(hit.normal, -hit.normal.dot(vel));
    if (hit.depth >= 1e-10) collider.translate(hit.normal.multiplyScalar(hit.depth));
  }
  if (onFloor && airTime > LAND_AFTER && !slide) { vel.x *= LAND_KEEP; vel.z *= LAND_KEEP; } // a firm landing
  airTime = onFloor ? 0 : airTime + dt;
}

// Moves the ground velocity toward (tx, tz) by at most step m/s.
function steer(tx, tz, step) {
  const dx = tx - vel.x, dz = tz - vel.z, d = Math.hypot(dx, dz);
  const k = d > step ? step / d : 1;
  vel.x += dx * k;
  vel.z += dz * k;
}

// Once a frame, after moving: slide, crouch and lean head toward what the input asks, as far as the world allows.
export function updatePose(dt) {
  if (input.crouch && !wasCrouch && sprinting() && onFloor && Math.hypot(vel.x, vel.z) > SLIDE_FROM) {
    slide = SLIDE_TIME;
    const k = SLIDE_SPEED / Math.hypot(vel.x, vel.z);
    vel.x *= k;
    vel.z *= k;
  }
  wasCrouch = input.crouch;
  slide = Math.max(0, slide - dt);

  let target = input.crouch || slide ? 1 : 0;
  if (target < crouch && blockedAbove()) target = crouch; // no standing up without headroom
  crouch = approach(crouch, target, POSE_RATE * dt);
  collider.end.y = collider.start.y + STAND - crouch * (STAND - CROUCH);

  lean = approach(lean, input.lean, POSE_RATE * dt);
  const dir = Math.sign(lean), rx = Math.cos(input.yaw) * dir, rz = -Math.sin(input.yaw) * dir; // toward the lean
  let side = Math.abs(lean) * LEAN;
  if (side) {
    ray.origin.copy(collider.end);
    ray.direction.set(rx, 0, rz);
    const wall = octree.rayIntersect(ray);
    if (wall) side = Math.min(side, Math.max(0, wall.distance - WALL_GAP));
  }
  eye.set(rx * side, 0, rz * side).add(collider.end);
  pose.len = collider.end.y - collider.start.y;
  pose.lean = side * dir;
  pose.roll = -pose.lean / LEAN * LEAN_ROLL;
}

function blockedAbove() {
  headroom.start.copy(collider.end);
  headroom.end.copy(collider.start).y += STAND;
  return !!octree.capsuleIntersect(headroom);
}

const approach = (v, target, step) => v < target ? Math.min(target, v + step) : Math.max(target, v - step);
