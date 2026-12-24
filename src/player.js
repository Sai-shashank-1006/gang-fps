import { Vector3 } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { input, resetToggles } from './input.js';
import { octree } from './world.js';
import { BASE_X } from './rules.js';

// Movement: the ground speed heads straight for where the keys point (no damping, so no drift), the capsule is
// pushed out of the octree as in three.js games_fps, plus sprint, crouch, slide and wall running.
// The capsule is RADIUS thick; STAND / CROUCH is the gap between its two ball centres:
// 1.8 m tall standing (eye 1.45 m), 1.1 m crouched (eye 0.75 m).
const GRAVITY = 30, JUMP = 10;
const WALK = 6.25;        // m/s on foot; sprint, crouch and the gun's moveSpeed scale it
const ACCEL_TIME = 0.1;   // s from standing to full speed
const STOP_TIME = 0.05;   // s from full speed to standing with no key held, or to turn round
const AIR_ACCEL = 20;     // m/s² of steering in the air; with no key held it also bleeds off the old direction
const MIN_SPEED = 0.3;    // m/s: asking for less than this on the ground is a dead stop
const GROUND_GRACE = 0.05; // s: resting on the floor touches it only every other sub-step; this bridges the gaps
const LAND_KEEP = 0.5, LAND_AFTER = 0.2; // landing after LAND_AFTER s in the air keeps this share of the speed
export const RADIUS = 0.35, STAND = 1.1, CROUCH = 0.4;
const STEPS = 5, MAX_SPEED = 15; // physics sub-steps a frame; m/s
const SPRINT = 1.4; // speed while sprinting; crouching halves it
// Slide (crouch while sprinting): from SLIDE_SPEED for SLIDE_TIME, slowing by SLIDE_FRICTION, about 10 m on flat ground;
// it bends toward where I look by up to SLIDE_TURN radians a second.
const SLIDE_FROM = 5, SLIDE_SPEED = 13, SLIDE_TIME = 1.3, SLIDE_FRICTION = 0.9, SLIDE_TURN = 1.2; // m/s needed, m/s, s, damping, rad/s
// Wall run: jump at a wall while moving fast along it, holding forward. You run along it for up to WALLRUN_TIME,
// barely sinking, and jump off it with a push away from it. One wall run per jump: landing gives the next one,
// so wall jumps can't climb (jump 1.67 m + lift 0.38 m + wall jump 1.67 m = 3.7 m, under the 4 m blocks).
const WALLRUN_TIME = 1.2;   // s
const WALLRUN_FROM = 5;     // m/s along the wall needed to start
const WALLRUN_SPEED = 8.75; // m/s held along the wall (sprint speed)
const WALL_GRAVITY = 0.1;   // share of gravity while on the wall
const WALL_LIFT = 1.5;      // m/s upward at most when getting onto the wall: the run arcs up 0.4 m, then sinks
const WALL_JUMP = 6;        // m/s push away from the wall when jumping off it (plus a normal jump upward)
const WALL_FACING = 0.8;    // how straight at the wall you may look and still run on it (cosine)
const WALL_ROLL = 0.12;     // rad the view tilts away from the wall
const POSE_RATE = 7; // crouching takes 1/7 s

export const collider = new Capsule(new Vector3(), new Vector3(), RADIUS);
export const eye = new Vector3(); // the camera: the top ball's centre
export const pose = { len: STAND, roll: 0 }; // sent to others, so they draw and hit me as I stand
export const EYE = RADIUS + STAND; // standing eye height above the feet
// For footstep sounds: on the ground, ground speed in m/s, crouched, and the air time of a landing (cleared by sounds.js).
export const feet = { ground: true, speed: 0, quiet: false, landed: 0, slid: false, vx: 0, vz: 0 }; // vx, vz: how fast I really moved, m/s, sent to others
const vel = new Vector3(), move = new Vector3();
const headroom = new Capsule(new Vector3(), new Vector3(), RADIUS - 0.05); // thinner, so walls beside me don't count
let airTime = 0, onFloor = false, crouch = 0, slide = 0, wasCrouch = false;
let wallRun = 0, wallUsed = false, sinceWall = 1, jumpWas = false; // wallRun: s left on the wall
let leftHome = false; // TDM: all of me out of my own base since I spawned, so it is shut to me as well
const wallN = new Vector3(); // the wall's normal, flat, pointing away from it

// Puts the player's feet at pos, standing, facing the arena centre.
export function placePlayer(pos) {
  collider.start.set(pos.x, pos.y + RADIUS, pos.z);
  collider.end.set(pos.x, pos.y + RADIUS + STAND, pos.z);
  vel.set(0, 0, 0);
  airTime = wallRun = 0;
  crouch = slide = 0;
  leftHome = false;
  resetToggles();
  input.yaw = Math.atan2(pos.x, pos.z);
  input.pitch = 0;
  updatePose(0);
}

export const sprinting = () => input.sprint && input.y > 0 && crouch < 0.5 && !slide;
// Moving as fast as a sprint may: sprinting, sliding or on a wall (sent to the others and the server, pose.js).
export const fast = () => sprinting() || slide > 0 || wallRun > 0;
export const sliding = () => slide > 0;

// One frame of movement in STEPS sub-steps. Frames are at most 0.05 s (main.js) and speed is capped, so a sub-step
// moves at most 15 × 0.01 = 0.15 m, well under the 0.35 m radius: sprinting or sliding can't skip through a wall.
// speed: the held gun's moveSpeed (the LMG slows you down). enemyEnd: in TDM, the end of the map (-1 or 1) with
// the enemy base, which an invisible wall across its exits keeps me out of; 0 in FFA. baseX: where the bases start.
export function stepPlayer(dt, speed = 1, enemyEnd = 0, baseX = BASE_X) {
  const x0 = collider.start.x, z0 = collider.start.z;
  for (let i = 0; i < STEPS; i++) subStep(dt / STEPS, speed);
  feet.ground = onFloor || airTime < GROUND_GRACE;
  feet.speed = slide || !dt ? 0 : Math.hypot(collider.start.x - x0, collider.start.z - z0) / dt; // how far I really got: into a wall is no step
  feet.quiet = crouch > 0.5;
  feet.vx = dt ? (collider.start.x - x0) / dt : 0;
  feet.vz = dt ? (collider.start.z - z0) / dt : 0;
  if (enemyEnd && -enemyEnd * collider.start.x < baseX - RADIUS) leftHome = true;
  for (const end of leftHome ? [enemyEnd, -enemyEnd] : [enemyEnd]) {
    const over = end * collider.start.x - (baseX - RADIUS); // how far my body pokes into the base at that end
    if (end && over > 0) {
      collider.translate(move.set(-end * over, 0, 0));
      if (end * vel.x > 0) vel.x = 0;
    }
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
  const jumped = input.jump && !jumpWas; // a fresh press, so a held jump doesn't throw me off the wall at once
  jumpWas = input.jump;
  sinceWall += dt;
  if (wallRun > 0) {
    wallRun -= dt;
    if (jumped) { vel.addScaledVector(wallN, WALL_JUMP).y = JUMP; wallRun = 0; } // jump off the wall
    else if (input.y <= 0 || sinceWall > 0.1) wallRun = 0;                     // let go, or ran off its end
    else { // along the wall at least WALLRUN_SPEED, pressed lightly into it so it keeps touching
      const into = vel.x * wallN.x + vel.z * wallN.z;
      vel.x -= wallN.x * into;
      vel.z -= wallN.z * into;
      const k = Math.max(1, WALLRUN_SPEED / (Math.hypot(vel.x, vel.z) || 1));
      vel.x = vel.x * k - wallN.x;
      vel.z = vel.z * k - wallN.z;
    }
  } else if (slide) { // friction, and a gentle turn toward where I look
    const sp = Math.hypot(vel.x, vel.z) * Math.exp(-SLIDE_FRICTION * dt);
    let a = Math.atan2(vel.x, vel.z);
    const d = ((Math.atan2(-s, -c) - a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; // -π..π to my view
    a += Math.max(-SLIDE_TURN * dt, Math.min(SLIDE_TURN * dt, d));
    vel.x = Math.sin(a) * sp;
    vel.z = Math.cos(a) * sp;
  } else if (!grounded) steer(tx, tz, AIR_ACCEL * dt);
  else if (Math.hypot(tx, tz) < MIN_SPEED) vel.x = vel.z = 0; // no keys (or barely any) on the ground: stop dead
  else steer(tx, tz, speed * dt / ((tx || tz) && tx * vel.x + tz * vel.z >= 0 ? ACCEL_TIME : STOP_TIME));
  if (onFloor && input.jump) { vel.y = JUMP; slide = 0; }
  if (onFloor) vel.y = Math.max(0, vel.y);
  else vel.y -= GRAVITY * (wallRun > 0 ? WALL_GRAVITY : 1) * dt;
  vel.clampLength(0, MAX_SPEED);
  collider.translate(move.copy(vel).multiplyScalar(dt));

  const hit = octree.capsuleIntersect(collider);
  onFloor = false;
  if (hit) {
    onFloor = hit.normal.y > 0;
    if (!onFloor) vel.addScaledVector(hit.normal, -hit.normal.dot(vel));
    if (Math.abs(hit.normal.y) < 0.3) { wallN.set(hit.normal.x, 0, hit.normal.z).normalize(); sinceWall = 0; }
    if (hit.depth >= 1e-10) collider.translate(hit.normal.multiplyScalar(hit.depth));
  }
  if (onFloor && airTime > 0.15) feet.landed = airTime;
  if (onFloor && airTime > LAND_AFTER && !slide) { vel.x *= LAND_KEEP; vel.z *= LAND_KEEP; } // a firm landing
  airTime = onFloor ? 0 : airTime + dt;
  if (onFloor) wallUsed = false, wallRun = 0;
  else if (!wallRun && !wallUsed && !sinceWall && airTime > 0.15 && input.y > 0 && !slide &&
    Math.hypot(vel.x, vel.z) > WALLRUN_FROM && Math.abs(s * wallN.x + c * wallN.z) < WALL_FACING) {
    wallRun = WALLRUN_TIME; // onto the wall: a fall stops, a rise slows to WALL_LIFT
    wallUsed = true;
    vel.y = Math.min(Math.max(vel.y, 0), WALL_LIFT);
  }
}

// Moves the ground velocity toward (tx, tz) by at most step m/s.
function steer(tx, tz, step) {
  const dx = tx - vel.x, dz = tz - vel.z, d = Math.hypot(dx, dz);
  const k = d > step ? step / d : 1;
  vel.x += dx * k;
  vel.z += dz * k;
}

// Once a frame, after moving: slide and crouch head toward what the input asks, as far as the world allows.
export function updatePose(dt) {
  // feet.ground, not onFloor: on flat ground onFloor is only true every other sub-step, so it was almost never true here
  if (input.crouch && !wasCrouch && sprinting() && feet.ground && Math.hypot(vel.x, vel.z) > SLIDE_FROM) {
    slide = SLIDE_TIME;
    feet.slid = true; // the scrape (sounds.js)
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

  eye.copy(collider.end);
  pose.len = collider.end.y - collider.start.y;
  const wallSide = Math.cos(input.yaw) * wallN.x - Math.sin(input.yaw) * wallN.z; // +1: the wall is on my left
  pose.roll = approach(pose.roll, wallRun > 0 ? -wallSide * WALL_ROLL : 0, dt); // tilt away from it over ~0.1 s
}

function blockedAbove() {
  headroom.start.copy(collider.end);
  headroom.end.copy(collider.start).y += STAND;
  return !!octree.capsuleIntersect(headroom);
}

const approach = (v, target, step) => v < target ? Math.min(target, v + step) : Math.max(target, v - step);
