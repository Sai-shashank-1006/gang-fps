import { BoxGeometry, Mesh, Vector3, Ray } from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP_X, MAP_Z, BASE_X } from './rules.js';
import { buildSky } from './sky.js';
import { buildScenery } from './scenery.js';

// Heights in metres. Low cover hides a crouched player (1.1 m tall); a standing one (eye 1.45 m) shoots over it.
// Jumps reach 1.67 m (2.9 m from low cover), so nobody gets onto TALL; decks are reached by ramps.
const LOW = 1.2, TALL = 4, DECK = 3, SHED = 5, WALL = 6;

// Three lanes run along x between the bases: north (z > 25, the long one for the sniper, with the bridge), the
// middle (|z| < 24: a centre room with the raised platform and tower, flanked by a room on each side) and south
// (z < -25, close fights: it runs through the warehouse). Doorways are bent by a wall in front, so no line of
// sight runs far through them. Every wall is at least 1 m thick. Boxes are [x, z, width, depth, height, look,
// bottom = 0]; scenery.js draws each as what its look says. HALF is the +x half, copied mirrored to the -x half;
// CENTRE sits across x = 0.
// The layout below is drawn on a 160 x 100 m grid and scaled to the arena by fit(); 1 m walls stay 1 m.
const SX = MAP_X / 80, SZ = MAP_Z / 50;
const fit = ([x, z, w, d, ...rest]) => [x * SX, z * SZ, w > 1 ? w * SX : w, d > 1 ? d * SZ : d, ...rest];
// boundary, and the base wall with three exits, one per lane
const EDGE = mirror([
  [MAP_X + 0.5, 0, 1, 2 * MAP_Z + 2, WALL, 'rim'],
  [(MAP_X + 1) / 2, MAP_Z + 0.5, MAP_X + 1, 1, WALL, 'rim'], [(MAP_X + 1) / 2, -MAP_Z - 0.5, MAP_X + 1, 1, WALL, 'rim'],
  ...[[-43, 14], [-17, 30], [17, 30], [43, 14]].map(([z, d]) => [BASE_X + 0.5, z * SZ, 1, d * SZ, WALL, 'front']),
]);
const HALF = [
  // the base is three bays, one per exit, joined at the back round a pillar
  [72.5, 16, 7, 1, WALL, 'bay'], [72.5, -16, 7, 1, WALL, 'bay'], [77.5, 0, 5, 6, WALL, 'bay'],
  // lane walls (5 m: over them from a deck, eye 4.45 m, nothing shows), each with a 4 m gap at x = 23-27
  [11.5, 24.5, 23, 1, SHED, 'lane'], [47.5, 24.5, 41, 1, SHED, 'lane'], [17.5, -24.5, 11, 1, SHED, 'lane'], [47.5, -24.5, 41, 1, SHED, 'lane'],
  // middle: open, one tall block each side
  [45, 0, 4, 10, TALL, 'keep'],
  [34, 6, 1, 3, LOW, 'barricade'], [34, -6, 1, 3, LOW, 'barricade'], [52, 20, 3, 1, LOW, 'crates'], [52, -20, 3, 1, LOW, 'crates'],
  [61, 4, 1, 3, LOW, 'crates'], [61, -4, 1, 3, LOW, 'crates'], [14, 13, 3, 1, LOW, 'barricade'], [14, -13, 3, 1, LOW, 'barricade'],
  // north lane: low cover only, so the long sightline stays; bridge pillars
  [8, 32, 1, 3, LOW, 'tomb'], [40, 36, 1, 3, LOW, 'tomb'], [52, 30, 3, 1, LOW, 'tomb'], [60, 44, 1, 3, LOW, 'tomb'],
  [44, 46, 3, 1, LOW, 'tomb'], [12, 41.5, 1, 1, DECK - 1, 'post'], [12, 44.5, 1, 1, DECK - 1, 'post'],
  // south lane: tall blocks staggered so no line is long
  [36, -45, 2, 10, TALL, 'palisade'], [50, -34, 2, 16, TALL, 'palisade'],
  [42, -30, 3, 1, LOW, 'crates'], [58, -36, 1, 3, LOW, 'crates'], [18, -46, 3, 1, LOW, 'crates'],
  // warehouse side walls with two 4 m doors (z = -44 and -31), crates inside
  [11.5, -48, 1, 4, SHED, 'barn'], [11.5, -37.5, 1, 9, SHED, 'barn'], [11.5, -27, 1, 4, SHED, 'barn'],
  [6, -36, 2, 2, LOW, 'crates'], [6, -47, 2, 2, 2.2, 'crates'],
];
const CENTRE = [
  [0, 0, 16, 16, DECK, 'platform'], [0, 0, 3, 3, 14, 'column'],           // platform and tower
  [0, 43, 48, 4, 1, 'bridge', DECK - 1],                                    // bridge deck, 2 m above the lane
  [0, -24.5, 24, 1, SHED, 'barn'], [0, -37.5, 24, 25, 1, 'roof', SHED],      // warehouse front wall and roof
  [0, -44, 2, 5, SHED, 'stack'], [0, -38, 2, 4, SHED, 'stack'], [0, -29.5, 2, 9, SHED, 'stack'], // crate stacks between its doors
];
// Ramps up to DECK height as [x of the top edge, x of the foot, z, width]; mirrored like HALF.
const RAMPS = [[8, 17, 0, 6], [24, 33, 43, 4]];

export const octree = new Octree();
// Feet positions: 8 around the middle, and 6 in each base (its team's in TDM). FFA uses all of them.
export const SPAWNS = mirror([[30, 0], [46, 38], [46, -36], [12, 18], [75, -40], [75, -24], [75, -8], [75, 8], [75, 24], [75, 40]])
  .map(([x, z]) => new Vector3(x * SX, 0, z * SZ));

// Each [x, ...] entry and its mirror image across x = 0.
function mirror(list) {
  return list.flatMap(([x, ...rest]) => [[x, ...rest], [-x, ...rest]]);
}

// Two maps in one: the boxes below are what you bump into and what stops shots, and they are never drawn; scenery.js
// draws a haunted fortress round the same boxes.
export function buildWorld(scene) {
  const boxes = [...EDGE, ...[...CENTRE, ...mirror(HALF)].map(fit)], slopes = [];
  for (const [top, foot, z, w] of RAMPS) for (const side of [1, -1]) slopes.push([side * top * SX, side * foot * SX, z * SZ, w * SZ]);
  const parts = [box(0, 0, 2 * MAP_X + 2, 2 * MAP_Z + 2, 1, -1), ...boxes.map(([x, z, w, d, h, , bottom]) => box(x, z, w, d, h, bottom)), ...slopes.map(ramp)];
  octree.fromGraphNode(new Mesh(mergeGeometries(parts)));
  for (const g of parts) g.dispose();
  buildSky(scene);
  buildScenery(scene, boxes, slopes, DECK);
}

// A box from y = bottom to bottom + h, turned by tilt around z.
const box = (x, z, w, d, h, bottom = 0, tilt = 0) => new BoxGeometry(w, h, d).rotateZ(tilt).translate(x, bottom + h / 2, z);

// A 1 m thick slab whose upper face runs from the floor at x = foot up to DECK height at x = top.
function ramp([top, foot, z, width]) {
  const s = Math.sign(foot - top), a = Math.atan2(DECK, Math.abs(foot - top));
  return box((top + foot) / 2 - s * 0.5 * Math.sin(a), z, Math.hypot(foot - top, DECK), width, 1, DECK / 2 - 0.5 * Math.cos(a) - 0.5, -s * a);
}

// True if no wall stands between points a and b.
const sight = new Ray();
export function sees(a, b) {
  const dist = sight.direction.subVectors(b, a).length();
  sight.origin.copy(a);
  sight.direction.divideScalar(dist);
  const wall = octree.rayIntersect(sight);
  return !wall || wall.distance > dist;
}
