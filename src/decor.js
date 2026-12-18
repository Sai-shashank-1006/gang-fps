import { BufferGeometry, Color, Euler, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, AdditiveBlending, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { comicMaterial } from './shapes.js';
import { STICKER, SHEET, dice, stickers } from './paint.js';
import { C, TEAMS, banner, barrel, bones, coffin, grave, lantern, skull, slit, tree, tuft } from './props.js';
import { MAP_X } from './rules.js';

// Where every decoration goes: lanterns, banners, graves, trees, grass, graffiti. A place is [x, y, z, way it faces,
// scale = 1, roll = 0]. Each kind of prop is one InstancedMesh: all its copies are drawn in one go.
const N = 0, S = Math.PI, E = Math.PI / 2, W = -Math.PI / 2; // facing north (+z), south, east (+x, the Red end), west
const other = ([x, y, z, way, ...rest]) => [-x, y, z, -way, ...rest]; // the same place in the Blue half
const both = list => [...list, ...list.map(other)];

// On the walls (x and z are where their faces and pillars are, see world.js and scenery.js). Lanterns stick out, so they
// hang at HIGH: someone running along the wall looks out 3.5 m up at most and passes below them.
const HIGH = 3.6;
export const LANTERNS = both([
  [38.25, HIGH, 3.1, W], [38.25, HIGH, -3.1, W], [38.1, HIGH, 20.24, W], [38.1, HIGH, -20.24, W],       // beside the base gates
  [12.38, HIGH, 15.27, S], [12.38, HIGH, -15.27, N], [15.75, HIGH, 16.58, N], [15.75, HIGH, -16.58, S], // beside the lane arches
  [27.48, HIGH, 32.35, S], [36.44, HIGH, -32.35, N], [6.47, HIGH, 16.58, N],                           // along the graveyard and the south
  [42.19, HIGH, 0, W], [44.85, HIGH, 13.9, W], [44.85, HIGH, -13.9, W],                                // in the bases
]);
const HUNG = both([[3.6, HIGH, -20.4, N], [3.6, HIGH, -28.2, N]]); // in the warehouse
const BANNERS = [
  [19.4, 4.5, 15.42, S], [34, 4.5, 15.42, S], [19.4, 4.5, -15.42, N], [34, 4.5, -15.42, N], [26.7, 4.5, 16.43, N], [34, 4.5, -16.43, S],
  [38.25, 4.55, 11.05, W], [38.25, 4.55, -11.05, W], [38.25, 4.55, 27.95, W], [38.25, 4.55, -27.95, W],
  [39.25, 4.55, 4.9, E], [39.25, 4.55, -4.9, E], [39.25, 4.55, 17.2, E], [39.25, 4.55, -17.2, E],
  [45, 4.6, 9.27, W], [45, 4.6, -9.27, W], [45, 4.6, 18.5, W], [45, 4.6, -18.5, W], [45, 4.6, 27.8, W], [45, 4.6, -27.8, W],
];
const WINDOWS = { // either side of the banners and where a wall would be bare
  lit: both([[17.4, 2.5, 15.42, S], [36, 2.5, 15.42, S], [21.4, 2.5, -15.42, N], [36, 2.5, -15.42, N], [28.7, 2.5, 16.43, N], [31.9, 2.5, -32.5, N], [29.8, 2.5, 32.5, S], [38.25, 2.5, 6, W], [38.25, 2.5, -12.7, W], [45, 2.5, 22, W], [45, 2.5, -6.6, W]]),
  dark: both([[21.4, 2.5, 15.42, S], [3.5, 2.5, 15.42, S], [32, 2.5, -15.42, N], [9.8, 2.5, -15.42, N], [24.7, 2.5, 16.43, N], [34.2, 2.5, 16.43, N], [32, 2.5, -16.43, S], [12.6, 2.5, -32.5, N], [38.25, 2.5, -6, W], [38.25, 2.5, 12.7, W], [45, 2.5, 6.6, W], [45, 2.5, -22, W]]),
  eyes: [[32, 2.5, 15.42, S], [17.4, 2.5, -15.42, N], [19, 2.5, 16.43, N], [40.4, 2.5, 32.5, S], [9.5, 2.5, -16.43, S], [38.25, 2.5, 17.3, W], [-32, 2.5, 15.42, S], [-17.4, 2.5, -15.42, N], [-19, 2.5, 16.43, N], [-40.4, 2.5, 32.5, S], [-26.7, 2.5, -16.43, S], [-38.25, 2.5, -17.3, E], [9.4, 2.5, 16.43, N], [-11, 2.5, 32.5, S]],
};
const OUTER = 32.3, INNER = 16.62; // graves along the graveyard's outer and inner wall, by kind
const GRAVES = [
  [[3.1, OUTER], [11.8, OUTER], [20.3, OUTER], [29, OUTER], [34.5, OUTER], [41.2, OUTER], [-4.2, OUTER], [-13, OUTER], [-21.6, OUTER], [-30.2, OUTER], [-39.4, OUTER], [8.9, INNER], [21.2, INNER], [33.2, INNER], [-19, INNER], [-25.2, INNER], [-36, INNER]],
  [[6.6, OUTER], [21.6, OUTER], [31.3, OUTER], [39.7, OUTER], [-7.1, OUTER], [-20.2, OUTER], [-31.6, OUTER], [-42.2, OUTER], [4.6, INNER], [24.2, INNER], [-9.2, INNER], [-33, INNER]],
  [[4.5, OUTER], [13.2, OUTER], [25.1, OUTER], [30.2, OUTER], [42.6, OUTER], [-3, OUTER], [-11.8, OUTER], [-28.9, OUTER], [-34.8, OUTER], [-40.9, OUTER], [18.2, INNER], [36, INNER], [-4.4, INNER], [-21.4, INNER]],
  [[8, OUTER], [26, OUTER], [38.4, OUTER], [-5.6, OUTER], [-25.9, OUTER], [-38.2, OUTER], [28.4, INNER], [-28.6, INNER]],
];
const TREES = [ // rooted in the outer walls of the graveyard (not near the bridge, where a jump reaches them), or behind the walls
  [23, 0, 32.72, 0.4, 0.95], [33, 0, 32.72, 2, 0.85], [-24, 0, 32.72, 3.4, 0.9], [-33.4, 0, 32.72, 5, 1], [14.6, 1.5, 36.4, 1.1, 1.2], [-13.2, 1.5, 36.2, 4.1, 1.2],
  [5, 2, 36.5, 1, 1.25], [-7, 1.5, 37, 2.6, 1.3], [29, 2, 37, 4, 1.35], [-29, 2, 36.4, 0.3, 1.25], [41, 1.5, 37, 5, 1.3], [-42, 2, 37, 2, 1.35],
  [17, 2, -36.6, 3, 1.3], [-16, 2, -37, 5.4, 1.25], [32, 1.5, -36.4, 0.8, 1.2], [-31, 2, -37, 1.9, 1.35],
];

// Copies of one prop.
const put = new Matrix4(), at = new Vector3(), turn = new Quaternion(), tilt = new Euler(0, 0, 0, 'YXZ'), size = new Vector3();
function copies(scene, pile, places, material) {
  const m = new InstancedMesh(pile.geometry(), material, places.length);
  places.forEach(([x, y, z, way = 0, scale = 1, roll = 0], i) => m.setMatrixAt(i, put.compose(at.set(x, y, z), turn.setFromEuler(tilt.set(0, way, roll)), size.setScalar(scale))));
  scene.add(m);
}

export function buildDecor(scene, still, boxes) {
  const windy = comicMaterial(0.02), r = dice(41);
  copies(scene, lantern(), LANTERNS, still);
  copies(scene, lantern(true), HUNG, still);
  for (const [inside, places] of Object.entries(WINDOWS)) copies(scene, slit(inside), places, still);
  copies(scene, banner(TEAMS[1]), BANNERS, windy);
  copies(scene, banner(TEAMS[0]), BANNERS.map(other), windy);
  GRAVES.forEach((list, kind) => copies(scene, grave(kind), list.map(([x, z]) => [x, 0, z, z === OUTER ? S : N, 0.92 + r() * 0.16, (r() - 0.5) * (kind ? 0.2 : 0.1)]), still));
  copies(scene, coffin(), [[10.6, 0, 32.33, S], [35.6, 0, 32.33, S], [-10.4, 0, 32.33, S], [-36.6, 0, 32.33, S], [30.4, 0, -32.33, N], [-12, 0, -32.33, N], [-29, 0, -32.33, N]], still);
  copies(scene, tree(12), TREES, still);
  copies(scene, barrel(), both([[25, 6.16, -2.9, 0], [25.8, 6.16, -2.1, 1], [25.6, 4, 0.4, 2], [24.9, 4, 1.3, 0.5]]), still);
  copies(scene, bones(7), [[41.5, 13], [36, 31.9], [18.6, 17], [24, 22], [1.4, 18], [33, -31.9], [9, -18], [-41.5, -13], [-36, 17], [-18.6, 31.8], [-24, 22], [-33, -17], [-9, -31.8], [-2, 22.6]]
    .map(([x, z]) => [x, 0, z, r() * 6, 0.9 + r() * 0.4]), still);
  for (const [team, x] of [[1, 1], [0, -1]]) copies(scene, skull(0xcdbfa8, [TEAMS[team], C.ink], 1.9), [[x * 38.3, 5.4, 0, x * W, 5.7], [x * 39.2, 5.4, 0, x * E, 5.7]], still); // over the bases' middle gates, their jaws out of reach too

  // Grass along the walls and all over the graveyard; dead bushes at the foot of the walls.
  const free = (x, z) => !boxes.some(b => b[6] === undefined && Math.abs(x - b[0]) < b[2] / 2 + 0.1 && Math.abs(z - b[1]) < b[3] / 2 + 0.1), grass = [], bushes = [];
  while (grass.length < 170) { const x = (r() * 2 - 1) * MAP_X, z = 16.6 + r() * 15.8; if (free(x, z)) grass.push([x, 0, z, r() * 6, 0.7 + r() * 0.7]); }
  while (grass.length < 280) { const x = (r() * 2 - 1) * MAP_X, z = [15.2, -15.2, -16.7, -32.3][r() * 4 | 0] + (r() - 0.5) * 0.3; if (free(x, z)) grass.push([x, 0, z, r() * 6, 0.6 + r() * 0.6]); }
  while (bushes.length < 34) { const x = (r() * 2 - 1) * MAP_X, z = [16.7, 32.25, 32.25, -16.7, -32.25, 15.15][r() * 6 | 0]; if (free(x, z)) bushes.push([x, 0, z, r() * 6, 0.8 + r() * 0.5]); }
  copies(scene, tuft(), grass, windy);
  copies(scene, tuft(true), bushes, windy);

  glows(scene, [...LANTERNS, ...HUNG]);
  stickers().then(map => scene.add(stickerMesh(map)));
}

// --- Stickers: [name, x, y, z, way, width, colour, roll]. On the floor when the way is a list: [turned by]. ---
function marks() {
  const r = dice(90), INK = '#2f2740', list = [
    // graffiti: every wall has its own, so you know where you are
    ['bonk', 26.7, 2.3, 15.4, S, 4.3], ['crown', -26.7, 2.4, 15.4, S, 2.3], ['aim', 26.7, 2.3, -15.4, N, 2], ['boo', -26.7, 2.3, -15.4, N, 3.6],
    ['xskull', 9.4, 3.4, 15.4, S, 1.5], ['ghost', -9.4, 3.3, 15.4, S, 1.3], // faces high up, where nobody's head can be
    ['naps', 20.6, 2.3, -16.45, S, 3.8], ['xbones', -20, 2.3, -16.45, S, 2],
    ['peek', 25, 3.1, -32.48, N, 3.2], ['bonk', -23.5, 2.4, -32.48, N, 4.6], ['boo', 5.2, 2.2, 32.48, S, 3], ['crown', 40.9, 2.4, -32.48, N, 2], ['aim', -40.9, 2.4, -32.48, N, 1.9],
    ['xbones', 5.26, 1.65, -16.45, S, 1.3], ['aim', -5.26, 1.65, -16.45, S, 1.2], ['warehouse', 0, 3.72, -15.22, N, 5], ['naps', -9.84, 2.2, -16.45, S, 3],
    ['wskull', 0, 1.35, 5.29, N, 2, INK], ['wskull', 0, 1.35, -5.29, S, 2, INK],
  ];
  for (const [side, team] of [[1, 1], [-1, 0]]) {
    const color = TEAMS[team];
    list.push(['wskull', side * 24.15, 2.1, 0, side * W, 2.2, color], ['wskull', side * 26.46, 2.1, 0, side * E, 2.2, color]); // the keeps
    for (const z of [-26, -15.6, -5.2, 5.2, 15.6, 26]) list.push(['wring', side * 42.19, 0, z, [0], 1.7, color]);          // where a team starts
    for (const z of [-22.1, 0, 22.1]) list.push(['warrow', side * 40.6, 0, z, [side * E], 1.1, color], ['warrow', side * 36.4, 0, z, [side * E], 1.1, color], ['wbar', side * 38.75, 0, z, [side * E], 2.5, color]);
    list.push(['graveyard', side * 14.06, 5.95, 15.78, S, 3], ['graveyard', side * 14.06, 5.95, 16.07, N, 3], ['warehouse', side * 14.06, 5.95, -15.78, N, 3], ['warehouse', side * 14.06, 5.95, -16.07, S, 3]);
    list.push(['web', side * 5.9, 4.3, -32.46, N, 1.4, 0xffffff, side > 0 ? -Math.PI / 2 : 0], ['web', side * 5.94, 4.2, -17.6, side * W, 1.4], ['web', side * 44.97, 5.2, 31.8, side * W, 1.5, 0xffffff, side > 0 ? 0 : -Math.PI / 2]);
  }
  for (const [x, y, z, way] of both([[5.1, 2.6, 15.41, S], [17.4, 2.8, 16.45, N], [14.2, 2.6, -32.47, N], [38.23, 3, 15.75, W], [44.98, 2.8, 2.4, W], [39.27, 2.6, 27, E]])) list.push(['crack', x, y, z, way, 1.2 + r() * 0.8, 0xffffff, r() * 6]);
  for (let i = 0; i < 12; i++) list.push(['crack', (r() * 2 - 1) * 37, 0, (r() * 2 - 1) * 14, [r() * 6], 1.6 + r()]);
  for (const [x, z] of [[17, 11], [30.6, -11.6], [8.6, -20], [23, -24], [5.5, 30.6], [35.6, 21], [42.5, 22.6], [-20, -12], [-30, 12], [-10, -22], [-24.5, -19], [-6, 18.4], [-36, 26], [-42.5, -17.8]]) list.push(['bones', x, 0, z, [r() * 6], 1.2]);
  return list;
}
function stickerMesh(map) {
  const pos = [], uv = [], col = [], index = [], tint = new Color();
  marks().forEach(([name, x, y, z, way, width, color = 0xffffff, roll = 0], i) => {
    const [sx, sy, sw, sh] = STICKER[name], floor = Array.isArray(way), h = width * sh / sw, n = i * 4;
    put.compose(at.set(x, floor ? 0.012 + i * 2e-5 : y, z), turn.setFromEuler(tilt.set(floor ? -Math.PI / 2 : 0, floor ? way[0] : way, roll)), size.set(width, h, 1));
    tint.set(color).multiplyScalar(floor ? 0.62 : 0.86);
    for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      pos.push(...at.set(a, b, 0).applyMatrix4(put));
      uv.push((sx + 2 + (a + 0.5) * (sw - 4)) / SHEET, 1 - (sy + 2 + (0.5 - b) * (sh - 4)) / SHEET);
      col.push(tint.r, tint.g, tint.b);
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return new Mesh(g, new MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
}

// The lanterns' light: a soft round glow that always faces you and flickers. All of them are one mesh.
const time = { value: 0 };
function glows(scene, lamps) {
  const pos = [], corner = [], index = [];
  lamps.forEach(([x, y, z, way], i) => {
    for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + Math.sin(way) * 0.36, y + 0.28, z + Math.cos(way) * 0.36); corner.push(...c); }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('corner', new Float32BufferAttribute(corner, 2));
  g.setIndex(index);
  const m = new Mesh(g, new ShaderMaterial({
    uniforms: { time }, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute vec2 corner; uniform float time; varying vec2 vCorner;
void main() {
  vCorner = corner;
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  p.xy += corner * (1.5 + 0.12 * sin(time * 9.0 + position.x * 7.0) * sin(time * 5.3 + position.z * 3.0));
  p.xyz *= 1.0 - min(0.9 / length(p.xyz), 0.6); // nearer to you but looking the same, so that walls don't cut it off
  gl_Position = projectionMatrix * p;
}`,
    fragmentShader: `varying vec2 vCorner;
void main() { float q = max(0.0, 1.0 - length(vCorner)); gl_FragColor = vec4(vec3(1.0, 0.56, 0.2) * q * q * 0.75, 1.0); }`,
  }));
  m.frustumCulled = false;
  scene.add(m);
}
export const tickDecor = now => { time.value = now / 1000 % 1000; };
