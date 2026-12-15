import { Vector3, Ray } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { input, resetToggles } from './input.js';
import { octree } from './world.js';

// Movement as in three.js games_fps (velocity + damping, capsule pushed out of the octree), plus sprint,
// crouch, slide and lean. The capsule is RADIUS thick; STAND / CROUCH is the gap between its two ball centres:
// 1.8 m tall standing (eye 1.45 m), 1.1 m crouched (eye 0.75 m).
const GRAVITY = 30, JUMP = 10, GROUND_ACCEL = 25, AIR_ACCEL = 8;
const RADIUS = 0.35, STAND = 1.1, CROUCH = 0.4;
const SPRINT = 1.4; // speed while sprinting; crouching halves it
const SLIDE_FROM = 5, SLIDE_SPEED = 11, SLIDE_TIME = 0.7, SLIDE_FRICTION = 1.5; // m/s needed, m/s, s, damping
const LEAN = 0.45, LEAN_ROLL = 0.15, WALL_GAP = 0.3; // eye shift (m), camera roll (rad), eye kept this far from walls
const POSE_RATE = 7; // crouch and lean take 1/7 s

export const collider = new Capsule(new Vector3(), new Vector3(), RADIUS);
export const eye = new Vector3(); // the camera: top ball centre, moved sideways by leaning
export const pose = { len: STAND, lean: 0, roll: 0 }; // sent to others, so they draw and hit me as I stand
const vel = new Vector3(), move = new Vector3(), ray = new Ray();
const headroom = new Capsule(new Vector3(), new Vector3(), RADIUS - 0.05); // thinner, so walls beside me don't count
let onFloor = false, crouch = 0, lean = 0, slide = 0, wasCrouch = false;

// Puts the player's feet at pos, standing, facing the arena centre.
export function placePlayer(pos) {
  collider.start.set(pos.x, pos.y + RADIUS, pos.z);
  collider.end.set(pos.x, pos.y + RADIUS + STAND, pos.z);
  vel.set(0, 0, 0);
  crouch = lean = slide = 0;
  resetToggles();
  input.yaw = Math.atan2(pos.x, pos.z);
  input.pitch = 0;
  updatePose(0);
}

const sprinting = () => input.sprint && input.y > 0 && crouch < 0.5 && !slide;

// speed: the held gun's moveSpeed (the LMG slows you down).
export function stepPlayer(dt, speed = 1) {
  let mx = input.x, my = input.y;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  speed *= (sprinting() ? SPRINT : 1) * (1 - crouch / 2);
  const accel = slide ? 0 : dt * speed * (onFloor ? GROUND_ACCEL : AIR_ACCEL); // no steering mid-slide
  const s = Math.sin(input.yaw), c = Math.cos(input.yaw);
  vel.x += (c * mx - s * my) * accel;
  vel.z += (-s * mx - c * my) * accel;
  if (onFloor && input.jump) { vel.y = JUMP; slide = 0; }

  let damping = Math.exp(-(slide ? SLIDE_FRICTION : 4) * dt) - 1;
  if (!onFloor) { vel.y -= GRAVITY * dt; damping *= 0.1; }
  vel.addScaledVector(vel, damping);
  collider.translate(move.copy(vel).multiplyScalar(dt));

  const hit = octree.capsuleIntersect(collider);
  onFloor = false;
  if (hit) {
    onFloor = hit.normal.y > 0;
    if (!onFloor) vel.addScaledVector(hit.normal, -hit.normal.dot(vel));
    if (hit.depth >= 1e-10) collider.translate(hit.normal.multiplyScalar(hit.depth));
  }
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
