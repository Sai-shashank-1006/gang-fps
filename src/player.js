import { Vector3 } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { input } from './input.js';
import { octree } from './world.js';

// Movement as in three.js games_fps: velocity + damping, capsule pushed out of the octree.
const GRAVITY = 30, JUMP = 10, GROUND_ACCEL = 25, AIR_ACCEL = 8;
const RADIUS = 0.35, HEIGHT = 1.8;

export const collider = new Capsule(new Vector3(), new Vector3(), RADIUS);
const vel = new Vector3();
const move = new Vector3();
let onFloor = false;

// Puts the player's feet at pos, facing the arena centre.
export function placePlayer(pos) {
  collider.start.set(pos.x, pos.y + RADIUS, pos.z);
  collider.end.set(pos.x, pos.y + HEIGHT - RADIUS, pos.z);
  vel.set(0, 0, 0);
  input.yaw = Math.atan2(pos.x, pos.z);
  input.pitch = 0;
}

// speed: the held gun's moveSpeed (the LMG slows you down).
export function stepPlayer(dt, speed = 1) {
  let mx = input.x, my = input.y;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  const accel = dt * speed * (onFloor ? GROUND_ACCEL : AIR_ACCEL);
  const s = Math.sin(input.yaw), c = Math.cos(input.yaw);
  vel.x += (c * mx - s * my) * accel;
  vel.z += (-s * mx - c * my) * accel;
  if (onFloor && input.jump) vel.y = JUMP;

  let damping = Math.exp(-4 * dt) - 1;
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
