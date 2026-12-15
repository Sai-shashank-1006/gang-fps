import { BoxGeometry, Mesh, MeshLambertMaterial, Group, Vector3, GridHelper, HemisphereLight, DirectionalLight, Color } from 'three';
import { Octree } from 'three/addons/math/Octree.js';

const WALL = 0x5b6475, TALL = 0x3f7cac, LOW = 0xe0a458;
const LOW_H = 1.2; // low cover: hides a crouched player (1.1 m tall), a standing one (eye 1.45 m) shoots over it

// One quarter of the arena as [x, z, width, depth, height, color]; spin() copies it to all four quarters.
const QUARTER = [
  [20.5, 0, 1, 42, 4, WALL],
  [9, 4, 1, 6, 2.2, TALL],
  [4, 11, 4, 1, LOW_H, LOW],
  [12, 12, 2.5, 2.5, LOW_H, LOW],
  [16, 8, 2, 2, 2.5, TALL],
  [14, 17, 1, 3, 2.5, TALL],
];

export const octree = new Octree();
export const SPAWNS = spin([[17, 0], [17, 17]]).map(([x, z]) => new Vector3(x, 0, z));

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
  addBox(0, -0.5, 0, 42, 1, 42, 0x2e333d);
  addBox(0, 1.25, 0, 3, 2.5, 3, TALL);
  for (const [x, z, w, d, h, color] of spin(QUARTER)) addBox(x, h / 2, z, w, h, d, color);
  scene.add(solid);
  octree.fromGraphNode(solid);

  const grid = new GridHelper(40, 20, 0x48505e, 0x48505e);
  grid.position.y = 0.01;
  scene.add(grid);
}
