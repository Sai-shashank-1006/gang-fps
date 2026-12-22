import { BoxGeometry, Mesh, Vector3, Ray, Group } from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAPS, mapOf } from './rules.js';
import { layoutOf } from './maps.js';
import { setLight, NIGHT } from './shapes.js';
import { buildSky, updateSky } from './sky.js';
import { buildScenery, updateScenery } from './scenery.js';
import { buildJungle, updateJungle, DAY } from './junglescene.js';
import { buildCanopy, updateCanopy } from './canopyscene.js';
import { setDust } from './effects.js';

export const octree = new Octree();
// The map's spawn points (feet): in each base (its team's in team modes) and round the map; FFA uses all of them.
// The same array, refilled when the map changes (loadMap).
export const SPAWNS = [];
export let mapNow = '';

// The maps, each built the first time it is played and then kept, hidden while another is on. The boxes
// (layout.js, jungle.js) are what you bump into and what stops shots; they are never drawn: scenery.js draws the
// haunted fortress round them, junglescene.js the jungle ruins, canopyscene.js the lost canopy.
const MADE = {
  fortress(group) {
    const { BOXES, SLOPES, DECK } = layoutOf('fortress');
    buildSky(group); // it puts its fog on group
    buildScenery(group, BOXES, SLOPES, DECK);
    return { fog: group.fog, light: NIGHT, dust: 0x9a86c8, phoneFog: [25, 145], update(t, dt) { updateSky(t); updateScenery(t, dt); } };
  },
  jungle(group) {
    return { fog: buildJungle(group), light: DAY, dust: 0xd9c09a, phoneFog: [35, 145], update: updateJungle };
  },
  canopy(group) {
    return { fog: buildCanopy(group), light: DAY, dust: 0xd9c09a, phoneFog: [35, 145], update: updateCanopy };
  },
};
const built = {};
let scene, phone = false, now = null;

export function initWorld(into, isTouch) {
  scene = into;
  phone = isTouch;
  loadMap('fortress');
}

// Puts map `id` (rules.js: MAPS) on show and makes its walls the ones that count. False if it was on already.
export function loadMap(id) {
  if (!Object.hasOwn(MAPS, id)) id = 'fortress';
  if (id === mapNow) return false;
  if (!built[id]) {
    const group = new Group();
    built[id] = { group, ...MADE[id](group) };
    if (phone) Object.assign(built[id].fog, { near: built[id].phoneFog[0], far: built[id].phoneFog[1] }); // so what the far end cuts off is fog already
    scene.add(group);
  }
  for (const k in built) built[k].group.visible = k === id;
  now = built[id];
  scene.fog = now.fog;
  setLight(now.light);
  setDust(now.dust);
  solid(id);
  const { SPAWN_SPOTS } = layoutOf(id);
  SPAWNS.length = 0;
  for (const [x, z] of SPAWN_SPOTS) SPAWNS.push(new Vector3(x, 0, z));
  mapNow = id;
  return true;
}

export const updateWorld = (t, dt) => now?.update(t, dt);

// The walls that count: the floor under everything, every box and every ramp.
function solid(id) {
  const { BOXES, SLOPES, DECK, FLOOR = 0 } = layoutOf(id), { x, z } = mapOf(id);
  const parts = [box(0, 0, 2 * x + 2, 2 * z + 2, 1, FLOOR - 1), ...BOXES.map(([bx, bz, w, d, h, , bottom]) => box(bx, bz, w, d, h, bottom)), ...SLOPES.map(s => ramp(s, DECK))];
  octree.clear();
  octree.fromGraphNode(new Mesh(mergeGeometries(parts)));
  for (const g of parts) g.dispose();
}

// A box from y = bottom to bottom + h, turned by tilt around z.
const box = (x, z, w, d, h, bottom = 0, tilt = 0) => new BoxGeometry(w, h, d).rotateZ(tilt).translate(x, bottom + h / 2, z);

// A 1 m thick slab whose upper face climbs from `bottom` at the foot to bottom + h at the top edge. axis: the way it
// climbs, x or z; across: where it is the other way.
function ramp([top, foot, across, width, axis = 'x', h, bottom = 0], deck) {
  h ??= deck;
  const s = Math.sign(foot - top), a = Math.atan2(h, Math.abs(foot - top));
  const g = box((top + foot) / 2 - s * 0.5 * Math.sin(a), 0, Math.hypot(foot - top, h), width, 1, bottom + h / 2 - 0.5 * Math.cos(a) - 0.5, -s * a);
  return axis === 'x' ? g.translate(0, 0, across) : g.rotateY(-Math.PI / 2).translate(across, 0, 0);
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
