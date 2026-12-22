import { BoxGeometry, Mesh, Vector3, Ray } from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP_X, MAP_Z } from './rules.js';
import { BOXES, SLOPES, DECK, SPAWN_SPOTS } from './layout.js';
import { buildSky } from './sky.js';
import { buildScenery } from './scenery.js';

export const octree = new Octree();
// Feet positions (layout.js): 8 around the middle, and 6 in each base (its team's in TDM). FFA uses all of them.
export const SPAWNS = SPAWN_SPOTS.map(([x, z]) => new Vector3(x, 0, z));

// Two maps in one: the boxes (layout.js) are what you bump into and what stops shots, and they are never drawn; scenery.js
// draws a haunted fortress round the same boxes.
export function buildWorld(scene) {
  const boxes = BOXES, slopes = SLOPES;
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
