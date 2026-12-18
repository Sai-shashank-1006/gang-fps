import { BoxGeometry, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, Shape, SphereGeometry } from 'three';
import { INK, colored, merged, part } from './comic.js';
import { MODEL } from './model.js';

// The headwear, each built here from a few simple shapes after the SkullBonk headwear sheet. In the skeleton model's
// metres: y up from the brow, z the way it faces, x to its left. The keys are the server's too (HATS in rules.js).
// Hats are only for show: shots go by the hitbox, which ends at the skull.
export const HAT_NAMES = { none: 'No hat', straw: 'Straw hat', crown: 'Crown', pirate: 'Pirate hat', cap: 'Cap', beanie: 'Beanie', cowboy: 'Cowboy hat', wizard: 'Wizard hat', jester: 'Jester hat', tophat: 'Top hat' };
const OUTLINE = 0.011, DEEP = 0.88; // m; the skull is a little shorter from front to back than it is wide
const GOLD = 0xffc02e, RED = 0xd9203f, PURPLE = 0x6a2fb0, DUSK = 0x4c2383, IVORY = 0xf0e4ce;
const solid = (g, hex) => part(g, hex, OUTLINE);

// Triangles as a list of corners, without the ones that have no size.
function shape3(triangles) {
  const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-5;
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(triangles.filter(([a, b, c]) => !same(a, b) && !same(b, c) && !same(a, c)).flat(2), 3));
  g.computeVertexNormals();
  return g;
}

// A skin over rings, from the bottom up: each ring is [x, y, radius, tilt], tilted sideways by `tilt` (rad). Both ends
// are closed. bend(corner, ring, around) may move a corner; around goes from 0 to 1, the front at 0.25.
function loft(rings, n = 12, bend = p => p) {
  const at = rings.map(([x, y, r, tilt = 0], j) => Array.from({ length: n }, (_, i) => {
    const t = i / n * 2 * Math.PI, a = Math.cos(t) * r;
    return bend([x + a * Math.cos(tilt), y + a * Math.sin(tilt), Math.sin(t) * r * DEEP], j, i / n);
  }));
  const tris = [], foot = [rings[0][0], rings[0][1], 0], top = [rings.at(-1)[0], rings.at(-1)[1], 0];
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    tris.push([foot, at[0][i], at[0][k]], [top, at.at(-1)[k], at.at(-1)[i]]);
    for (let j = 1; j < at.length; j++) tris.push([at[j - 1][i], at[j][i], at[j - 1][k]], [at[j - 1][k], at[j][i], at[j][k]]);
  }
  return shape3(tris);
}

// A wall all round the head, open on top: column(around) gives its [foot, top] corners, and it is `thick` deep (a share
// of the way to the middle).
function wall(n, column, thick = 0.08) {
  const inward = ([x, y, z]) => [x * (1 - thick), y, z * (1 - thick)], tris = [];
  const cols = Array.from({ length: n }, (_, i) => { const [a, b] = column(i / n); return [a, b, inward(b), inward(a)]; });
  for (let i = 0; i < n; i++) {
    const A = cols[i], B = cols[(i + 1) % n];
    for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; tris.push([A[j], A[k], B[j]], [B[j], A[k], B[k]]); } // outside, rim, inside, foot
  }
  return shape3(tris);
}

// Flat pictures: an outline of [x, y] corners, cut out `deep` thick, leaning back by `lean` and turned by `yaw`.
const cut = (points, deep) => new ExtrudeGeometry(new Shape(points.map(([x, y]) => ({ x, y }))), { depth: deep, bevelEnabled: false });
const put = (g, x, y, z, lean = 0, yaw = 0, roll = 0) => g.rotateZ(roll).rotateX(-lean).rotateY(yaw).translate(x, y, z);
const round = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * 2 * Math.PI, i));
const star = r => round(10, (t, i) => [Math.sin(t) * (i % 2 ? r * 0.48 : r), Math.cos(t) * (i % 2 ? r * 0.48 : r)]);
const oval = (w, h, x = 0, y = 0, n = 8) => round(n, t => [x + Math.cos(t) * w, y + Math.sin(t) * h]);
const moon = r => [...Array.from({ length: 9 }, (_, i) => { const t = 0.9 + i / 8 * 4.5; return [Math.cos(t) * r, Math.sin(t) * r]; }),
  ...Array.from({ length: 7 }, (_, i) => { const t = 5.1 - i / 6 * 3.9; return [r * 0.42 + Math.cos(t) * r * 0.72, Math.sin(t) * r * 0.72]; })];
// The little skull badge, r across, its middle at the origin before it is put in place.
const badge = (r, ...where) => [
  colored(put(cut([[-0.55, -0.35], [-0.5, -0.95], [0.5, -0.95], [0.55, -0.35], [0.95, -0.1], [0.95, 0.5], [0.5, 0.95], [-0.5, 0.95], [-0.95, 0.5], [-0.95, -0.1]].map(p => p.map(v => v * r)), 0.04), ...where), IVORY),
  ...[-0.42, 0.42].map(x => colored(put(cut(oval(r * 0.27, r * 0.3, x * r, r * 0.12), 0.048), ...where), INK)),
  colored(put(cut([[-0.1, -0.45], [0.1, -0.45], [0, -0.2]].map(p => p.map(v => v * r)), 0.048), ...where), INK),
];
const ball = (r, x, y, z = 0) => new SphereGeometry(r, 8, 6).translate(x, y, z);
const angle = around => [Math.cos(around * 2 * Math.PI), Math.sin(around * 2 * Math.PI)]; // how far to its left, how far ahead

const SPIKES = 14;
const pirateTop = side => 0.36 - 0.36 * side + 0.15 * side * side;
const pirate = (low, high, out) => around => { // the turned-up brim: tall in front and behind, drawn out to a tip at each side
  const [x, z] = angle(around), side = Math.abs(x), point = t => [x * (0.4 + (0.04 + 0.22 * t) * side * side) * out, (1 - t) * (0.12 * side ** 3 - 0.01) + t * pirateTop(side), z * (0.36 + 0.04 * t) * out];
  return [low(point), high(point)];
};
const up = ([x, y, z], by) => [x, y + by, z];

const BUILD = {
  straw: () => [
    solid(loft([[0, 0, 0.32], [0, -0.025, 0.6], [0, 0.005, 0.61], [0, 0.045, 0.385], [0, 0.2, 0.35], [0, 0.29, 0.25], [0, 0.31, 0]], 18,
      (p, j, t) => { const k = j === 1 || j === 2 ? 1 - ((t * 18 * 7) % 5) * 0.018 : 1; return [p[0] * k, p[1], p[2] * k]; }), 0xe9b257), // a frayed edge
    solid(loft([[0, 0.04, 0.4], [0, 0.125, 0.387]], 18), RED),
  ],
  crown: () => [
    solid(wall(SPIKES, t => { // a spike in front and six more
      const i = Math.round(t * SPIKES), [x, z] = angle(t + 0.25), y = i % 2 ? 0.17 : i ? 0.34 : 0.4;
      return [[x * 0.37, 0.03, z * 0.37 * DEEP], [x * (0.37 + y * 0.12), y, z * (0.37 + y * 0.12) * DEEP]];
    }), GOLD),
    solid(wall(SPIKES, t => { const [x, z] = angle(t + 0.25); return [[x * 0.39, 0.02, z * 0.39 * DEEP], [x * 0.39, 0.075, z * 0.39 * DEEP]]; }), 0xe09a1c),
    solid(new OctahedronGeometry(0.045).scale(1, 1.5, 0.7).translate(0, 0.17, 0.355), RED),
  ],
  pirate: () => [
    solid(loft([[0, -0.01, 0.37], [0, 0.18, 0.34], [0, 0.26, 0.22], [0, 0.28, 0]]), 0x2b2433),
    solid(wall(24, pirate(p => p(0), p => p(1), 1)), 0x2b2433),
    solid(wall(24, pirate(p => p(0.94), p => up(p(1), 0.028), 1.012), 0.11), GOLD),
    solid(put(cut([[0, 0], [0.07, 0.07], [0.1, 0.2], [0.06, 0.34], [0, 0.42], [-0.05, 0.3], [-0.07, 0.16], [-0.05, 0.06]], 0.025), 0.3, 0.19, 0.2, 0, 0, -0.55), RED), // feather
  ],
  cap: () => [ // worn backwards
    solid(loft([[0, -0.05, 0.385], [0, 0.06, 0.39], [0, 0.17, 0.33], [0, 0.235, 0.2], [0, 0.25, 0]]), RED),
    solid(cut([[-0.3, 0], [0.3, 0], [0.29, 0.16], [0.2, 0.28], [0, 0.33], [-0.2, 0.28], [-0.29, 0.16]], 0.03).rotateX(-Math.PI / 2 - 0.22).translate(0, -0.05, -0.27), RED),
    solid(ball(0.03, 0, 0.255), 0xa8152e),
    colored(put(cut([[-0.17, -0.02], [0.17, -0.02], [0.15, 0.07], [0.08, 0.125], [-0.08, 0.125], [-0.15, 0.07]], 0.05), 0, 0, 0.3, 0), INK), // the gap
    solid(new BoxGeometry(0.4, 0.035, 0.03).translate(0, -0.032, 0.335), 0x7d1024), // and the strap under it
    ...badge(0.075, 0, 0.09, -0.295, 0.25, Math.PI),
  ],
  beanie: () => [
    solid(loft([[0, -0.02, 0.38], [0, 0.1, 0.385], [0, 0.22, 0.33], [0, 0.3, 0.2], [0, 0.325, 0]]), PURPLE),
    solid(loft([[0, -0.06, 0.395], [0, -0.045, 0.41], [0, 0.07, 0.41], [0, 0.085, 0.39]]), DUSK),
    ...badge(0.085, 0, 0.03, 0.335),
  ],
  cowboy: () => [
    solid(loft([[0, -0.01, 0.33], [0, -0.01, 0.6], [0, 0.018, 0.61], [0, 0.03, 0.385], [0, 0.17, 0.345], [0, 0.3, 0.3], [0, 0.25, 0.1], [0, 0.24, 0]], 18,
      (p, j, t) => { const [x, z] = angle(t); if (j === 1 || j === 2) p[1] += 0.17 * Math.abs(x) ** 3 - 0.05 * z * z; if (j === 5) p[1] -= 0.05 * z * z; return p; }), 0x8a4f24), // sides rolled up, a dent on top
    solid(loft([[0, 0.028, 0.4], [0, 0.1, 0.385]], 18), 0x4d2812),
    solid(put(cut(star(0.085), 0.03), 0, 0.1, 0.335, 0.2), GOLD),
  ],
  wizard: () => [
    solid(loft([[0, 0, 0.33], [0, -0.035, 0.62], [0, -0.005, 0.63], [0, 0.04, 0.39], [0, 0.2, 0.3], [0.02, 0.36, 0.21, -0.15], [0.07, 0.5, 0.13, -0.45], [0.16, 0.585, 0.08, -1], [0.26, 0.575, 0.04, -1.6], [0.3, 0.53, 0]], 14), PURPLE),
    solid(loft([[0, 0.035, 0.402], [0, 0.09, 0.372]], 14), RED),
    solid(put(cut(star(0.07), 0.03), 0.31, 0.46, -0.015), GOLD),
    ...[[moon(0.07), -0.11, 0.21, 0.225], [star(0.04), 0.12, 0.17, 0.235], [star(0.035), 0.05, 0.35, 0.16], [star(0.03), -0.03, 0.33, 0.17]].map(([s, x, y, z]) => colored(put(cut(s, 0.04), x, y, z, 0.45), 0xffd98a)),
  ],
  jester: () => [
    solid(loft([[0, -0.02, 0.385], [0, 0.1, 0.36], [0, 0.2, 0.25], [0, 0.22, 0]]), x => x < 0 ? RED : PURPLE),
    ...[-1, 1].flatMap(s => [
      solid(loft([[s * 0.13, 0.1, 0.24], [s * 0.24, 0.28, 0.185, -s * 0.5], [s * 0.38, 0.34, 0.13, -s * 1.15], [s * 0.5, 0.27, 0.085, -s * 1.9], [s * 0.555, 0.16, 0.045, -s * 2.5]], 8), s < 0 ? RED : PURPLE),
      solid(ball(0.065, s * 0.575, 0.09), GOLD),
    ]),
    solid(loft([[0, -0.05, 0.395], [0, -0.04, 0.405], [0, 0.04, 0.405], [0, 0.05, 0.39]]), GOLD),
  ],
  tophat: () => [
    solid(loft([[0, 0, 0.32], [0, -0.01, 0.53], [0, 0.02, 0.54], [0, 0.035, 0.38], [0, 0.2, 0.35], [0, 0.43, 0.385], [0, 0.45, 0.37]], 14, (p, j, t) => { if (j === 1 || j === 2) p[1] += 0.06 * angle(t)[0] ** 2; return p; }), 0x2b2433),
    solid(loft([[0, 0.035, 0.395], [0, 0.13, 0.378]], 14), RED),
    solid(new BoxGeometry(0.1, 0.075, 0.02).translate(0, 0.083, 0.345), IVORY),
  ],
};

const MATERIAL = new MeshBasicMaterial({ vertexColors: true });
const HATS = {};
for (const key in BUILD) {
  HATS[key] = merged(BUILD[key]());
  HATS[key].computeBoundingBox();
}
// From hat space to the head bone's own: the brow is 1.46 m up the model.
const skinned = MODEL.scene.getObjectByProperty('isSkinnedMesh', true).skeleton;
const ON_HEAD = skinned.boneInverses[skinned.bones.findIndex(b => b.name === 'head')].clone().multiply(new Matrix4().makeTranslation(0, 1.46, -0.01));

// Puts hat `key` on a copy of the skeleton, in place of the one it wears. Returns how far it reaches above the brow.
export function wearHat(model, key) {
  const head = model.getObjectByName('head');
  head.getObjectByName('hat')?.removeFromParent();
  if (!HATS[key]) return 0;
  const hat = new Mesh(HATS[key], MATERIAL);
  hat.name = 'hat';
  hat.matrixAutoUpdate = false;
  hat.matrix.copy(ON_HEAD);
  hat.matrixWorldNeedsUpdate = true; // three.js can't see that the line above moved it
  head.add(hat);
  return HATS[key].boundingBox.max.y;
}
