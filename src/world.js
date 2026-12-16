import { BoxGeometry, BufferAttribute, Mesh, MeshLambertMaterial, Vector3, Ray, GridHelper, HemisphereLight, DirectionalLight, Color, Fog } from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP_X, MAP_Z, BASE_X } from './rules.js';

// Heights in metres. Low cover hides a crouched player (1.1 m tall); a standing one (eye 1.45 m) shoots over it.
// Jumps reach 1.67 m (2.9 m from low cover), so nobody gets onto TALL; decks are reached by ramps.
const LOW = 1.2, TALL = 4, DECK = 3, SHED = 5, WALL = 6;
const GREY = 0x5b6475, BLUE = 0x3f7cac, SAND = 0xe0a458, WOOD = 0x8a6f4d, RED = 0xc8553d, GREEN = 0x5f7f55;
const FLOOR = 0x2e333d, SKY = 0x9cc3e6;

// Three lanes run along x between the bases: north (z > 25, the long one for the DMR, with the bridge), the
// middle (|z| < 24: a centre room with the raised platform and tower, flanked by a room on each side) and south
// (z < -25, close fights: it runs through the warehouse). Doorways are bent by a wall in front, so no line of
// sight runs far through them. Every wall is at least 1 m thick. Boxes are [x, z, width, depth, height, colour,
// bottom = 0]. HALF is the +x half, copied mirrored to the -x half; CENTRE sits across x = 0.
// The layout below is drawn on a 160 x 100 m grid and scaled to the arena by fit(); 1 m walls stay 1 m.
const SX = MAP_X / 80, SZ = MAP_Z / 50;
const fit = ([x, z, w, d, ...rest]) => [x * SX, z * SZ, w > 1 ? w * SX : w, d > 1 ? d * SZ : d, ...rest];
// boundary, and the base wall with three exits, one per lane
const EDGE = mirror([
  [MAP_X + 0.5, 0, 1, 2 * MAP_Z + 2, WALL, GREY],
  [(MAP_X + 1) / 2, MAP_Z + 0.5, MAP_X + 1, 1, WALL, GREY], [(MAP_X + 1) / 2, -MAP_Z - 0.5, MAP_X + 1, 1, WALL, GREY],
  ...[[-43, 14], [-17, 30], [17, 30], [43, 14]].map(([z, d]) => [BASE_X + 0.5, z * SZ, 1, d * SZ, WALL, GREY]),
]);
const HALF = [
  // the base is three bays, one per exit, joined at the back round a pillar
  [72.5, 16, 7, 1, WALL, GREY], [72.5, -16, 7, 1, WALL, GREY], [77.5, 0, 5, 6, WALL, GREY],
  // lane walls (5 m: over them from a deck, eye 4.45 m, nothing shows), each with a 4 m gap at x = 23-27, tucked against the room wall and bent by walls on both sides
  [11.5, 24.5, 23, 1, SHED, GREY], [47.5, 24.5, 41, 1, SHED, GREY], [17.5, -24.5, 11, 1, SHED, GREY], [47.5, -24.5, 41, 1, SHED, GREY],
  [32, 21.5, 18, 1, TALL, BLUE], [32, -21.5, 18, 1, TALL, BLUE], [21, 27.5, 18, 1, TALL, BLUE], [21, -27.5, 18, 1, TALL, BLUE],
  // the wall between the centre room and the side room: doorways at z = 0 and +-18, each bent
  [22, 22, 1, 4, TALL, GREY], [22, 9, 1, 14, TALL, GREY], [22, -9, 1, 14, TALL, GREY], [22, -22, 1, 4, TALL, GREY],
  [26, 0, 2, 8, TALL, BLUE], [26, 18, 2, 6, TALL, BLUE], [26, -18, 2, 6, TALL, BLUE], [18, 18, 2, 6, TALL, BLUE], [18, -18, 2, 6, TALL, BLUE],
  // side room
  [45, 0, 4, 10, TALL, BLUE], [38, 14, 6, 2, TALL, BLUE], [38, -14, 6, 2, TALL, BLUE], [56, 12, 2, 6, TALL, BLUE], [56, -12, 2, 6, TALL, BLUE],
  [34, 6, 1, 3, LOW, SAND], [34, -6, 1, 3, LOW, SAND], [52, 20, 3, 1, LOW, SAND], [52, -20, 3, 1, LOW, SAND],
  [61, 4, 1, 3, LOW, SAND], [61, -4, 1, 3, LOW, SAND], [14, 13, 3, 1, LOW, SAND], [14, -13, 3, 1, LOW, SAND],
  // north lane: low cover only, so the long sightline stays; bridge pillars
  [8, 32, 1, 3, LOW, SAND], [40, 36, 1, 3, LOW, SAND], [52, 30, 3, 1, LOW, SAND], [60, 44, 1, 3, LOW, SAND],
  [44, 46, 3, 1, LOW, SAND], [12, 41.5, 1, 1, DECK - 1, WOOD], [12, 44.5, 1, 1, DECK - 1, WOOD],
  // south lane: tall blocks staggered so no line is long
  [26, -38, 2, 8, TALL, BLUE], [36, -45, 2, 10, TALL, BLUE], [50, -34, 2, 16, TALL, BLUE],
  [42, -30, 3, 1, LOW, SAND], [58, -36, 1, 3, LOW, SAND], [18, -46, 3, 1, LOW, SAND],
  // warehouse side walls with two 4 m doors (z = -44 and -31), crates inside
  [11.5, -48, 1, 4, SHED, GREEN], [11.5, -37.5, 1, 9, SHED, GREEN], [11.5, -27, 1, 4, SHED, GREEN],
  [6, -36, 2, 2, LOW, WOOD], [6, -47, 2, 2, 2.2, WOOD],
];
const CENTRE = [
  [0, 0, 16, 16, DECK, WOOD], [0, 0, 3, 3, 14, RED],                // platform and tower
  [0, 43, 48, 4, 1, WOOD, DECK - 1],                                  // bridge deck, 2 m above the lane
  [0, -24.5, 24, 1, SHED, GREEN], [0, -37.5, 24, 25, 1, GREEN, SHED],  // warehouse front wall and roof
  [0, -44, 2, 5, SHED, WOOD], [0, -38, 2, 4, SHED, WOOD], [0, -29.5, 2, 9, SHED, WOOD], // crate stacks between its doors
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

// The whole map is one mesh, coloured per vertex: one draw call. Collision uses the same boxes.
export function buildWorld(scene) {
  scene.background = new Color(SKY);
  scene.fog = new Fog(SKY, 60, 170); // the far end of the long lane fades out
  scene.add(new HemisphereLight(0xffffff, 0x556070, 1.3));
  const sun = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(4, 6, 2);
  scene.add(sun);

  const parts = [box(0, 0, 2 * MAP_X + 2, 2 * MAP_Z + 2, 1, FLOOR, -1)];
  for (const b of [...EDGE, ...[...CENTRE, ...mirror(HALF)].map(fit)]) parts.push(box(...b));
  for (const [top, foot, z, w] of RAMPS) parts.push(ramp(top * SX, foot * SX, z * SZ, w * SZ), ramp(-top * SX, -foot * SX, z * SZ, w * SZ));
  const map = new Mesh(mergeGeometries(parts), new MeshLambertMaterial({ vertexColors: true }));
  for (const g of parts) g.dispose();
  scene.add(map);
  octree.fromGraphNode(map);

  const grid = new GridHelper(2 * MAP_X, MAP_X / 2, 0x48505e, 0x48505e);
  grid.position.y = 0.01;
  scene.add(grid);
}

// A box from y = bottom to bottom + h, turned by tilt around z.
const tint = new Color();
function box(x, z, w, d, h, color, bottom = 0, tilt = 0) {
  const g = new BoxGeometry(w, h, d).rotateZ(tilt).translate(x, bottom + h / 2, z);
  const c = new Float32Array(g.attributes.position.count * 3);
  tint.setHex(color);
  for (let i = 0; i < c.length; i += 3) tint.toArray(c, i);
  return g.setAttribute('color', new BufferAttribute(c, 3));
}

// A 1 m thick slab whose upper face runs from the floor at x = foot up to DECK height at x = top.
function ramp(top, foot, z, width) {
  const s = Math.sign(foot - top), a = Math.atan2(DECK, Math.abs(foot - top));
  return box((top + foot) / 2 - s * 0.5 * Math.sin(a), z, Math.hypot(foot - top, DECK), width, 1, WOOD,
    DECK / 2 - 0.5 * Math.cos(a) - 0.5, -s * a);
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
