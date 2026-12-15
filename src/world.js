import { BoxGeometry, Mesh, MeshLambertMaterial, Group, Vector3, Ray, GridHelper, HemisphereLight, DirectionalLight, Color } from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { MAP_X, MAP_Z, BASE_X } from './rules.js';

// Every wall is at least 1 m thick, so no camera or bullet starts on its far side.
const WALL = 0x5b6475, TALL = 0x3f7cac, LOW = 0xe0a458;
const LOW_H = 1.2; // low cover: hides a crouched player (1.1 m tall), a standing one (eye 1.45 m) shoots over it
const WALL_H = 6; // boundary and base walls: jumping off the highest thing you can stand on (2.5 m) reaches 4.2 m

// The 40 × 40 m middle: one quarter as [x, z, width, depth, height, color]; spin() copies it to all four quarters.
const QUARTER = [
  [9, 4, 1, 6, 2.2, TALL],
  [4, 11, 4, 1, LOW_H, LOW],
  [12, 12, 2.5, 2.5, LOW_H, LOW],
  [16, 8, 2, 2, 2.5, TALL],
  [14, 17, 1, 3, 2.5, TALL],
];
// The +x end as [x, z, width, depth], mirrored to the -x end: the base wall with its three 3 m exits (at z = -12,
// 0 and 12), the end wall, and half of each side wall.
const END = [
  [BASE_X + 0.5, -16.75, 1, 6.5], [BASE_X + 0.5, -6, 1, 9], [BASE_X + 0.5, 6, 1, 9], [BASE_X + 0.5, 16.75, 1, 6.5],
  [MAP_X + 0.5, 0, 1, 2 * MAP_Z],
  [(MAP_X + 1) / 2, MAP_Z + 0.5, MAP_X + 1, 1], [(MAP_X + 1) / 2, -MAP_Z - 0.5, MAP_X + 1, 1],
];

export const octree = new Octree();
// Feet positions: 8 in the middle, and 6 in each base (its team's in TDM). FFA uses all of them.
export const SPAWNS = [...spin([[17, 0], [17, 17]]), ...mirror([[24, -15], [24, -9], [24, -3], [24, 3], [24, 9], [24, 15]])]
  .map(([x, z]) => new Vector3(x, 0, z));

// Rotates [x, z, w, d, ...] entries by 0/90/180/270 degrees around the centre.
function spin(list) {
  const out = [];
  for (let [x, z, w, d, ...rest] of list) {
    for (let r = 0; r < 4; r++) {
      out.push([x, z, w, d, ...rest]);
      [x, z, w, d] = [-z, x, d, w];
    }
  }
  return out;
}

// Each [x, ...] entry and its mirror image across x = 0.
function mirror(list) {
  return list.flatMap(([x, ...rest]) => [[x, ...rest], [-x, ...rest]]);
}

export function buildWorld(scene) {
  scene.background = new Color(0x9cc3e6);
  scene.add(new HemisphereLight(0xffffff, 0x556070, 1.3));
  const sun = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(4, 6, 2);
  scene.add(sun);

  const solid = new Group();
  const cube = new BoxGeometry();
  const addBox = (x, y, z, w, h, d, color) => {
    const box = new Mesh(cube, new MeshLambertMaterial({ color }));
    box.position.set(x, y, z);
    box.scale.set(w, h, d);
    solid.add(box);
  };
  addBox(0, -0.5, 0, 2 * MAP_X + 2, 1, 2 * MAP_Z + 2, 0x2e333d);
  addBox(0, 1.25, 0, 3, 2.5, 3, TALL);
  for (const [x, z, w, d, h, color] of spin(QUARTER)) addBox(x, h / 2, z, w, h, d, color);
  for (const [x, z, w, d] of mirror(END)) addBox(x, WALL_H / 2, z, w, WALL_H, d, WALL);
  scene.add(solid);
  octree.fromGraphNode(solid);

  const grid = new GridHelper(40, 20, 0x48505e, 0x48505e);
  grid.position.y = 0.01;
  scene.add(grid);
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
