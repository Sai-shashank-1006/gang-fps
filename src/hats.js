import { BoxGeometry, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, Shape, SphereGeometry } from 'three';
import { INK, colored, merged, part } from './comic.js';
import { MODEL } from './model.js';

// The headwear, each built here from a few simple shapes after the SkullBonk headwear sheet. In the skeleton model's
// metres: y up from the brow, z the way it faces, x to its left. The keys are the server's too (HATS in rules.js).
// Hats are only for show: shots go by the hitbox, which ends at the skull.
export const HAT_NAMES = { none: 'No hat', straw: 'Straw hat', crown: 'Crown', pirate: 'Pirate hat', cap: 'Cap', beanie: 'Beanie', cowboy: 'Cowboy hat', wizard: 'Wizard hat', jester: 'Jester hat', tophat: 'Top hat',
  goggles: 'Spiky goggles', bandana: 'Bandana', gasmask: 'Gas mask', monster: 'Monster hood', demon: 'Demon crown', bunny: 'Bunny ears',
  angel: 'Angel wings', shark: 'Shark hood', dino: 'Dino hood', royal: 'Crowned hat', gift: "Santa's gift", candy: 'Candy hat',
  piratebandana: 'Pirate bandana', bucket: 'Bucket hat', pumpkin: 'Pumpkin hat', cactus: 'Cactus hat', cape: 'Crowned cape',
  mushroom: 'Mushroom hat', tv: 'TV head', foxy: 'Foxy hood', rabbit: 'Rabbit mask', pilot: 'Pilot goggles', knight: 'Knight helmet',
  viking: 'Viking helmet', sus: 'Sus hat' };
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
const GREEN = 0x58a83a, IRON = 0x9c98b0, INKY = 0x2b2433, PINK = 0xff8fb8, BROWN = 0x7a4a26;

// A hood: a dome over the skull and a cowl round its back and sides down to the jaw; the face stays open.
const hood = (hex, r = 0.45, low = 0.46) => [
  solid(loft([[0, -0.06, r], [0, 0.14, r * 0.97], [0, 0.3, r * 0.75], [0, 0.39, r * 0.4], [0, 0.41, 0]], 16), hex),
  solid(wall(24, t => { const [x, z] = angle(t), h = low * Math.min(1, Math.max(0, (0.62 - z) / 0.35)); return [[x * r, -0.06 - h, z * r * DEEP], [x * r, -0.06, z * r * DEEP]]; }, 0.12), hex),
];
// A tight cloth cap, tied at the back left with two tails.
const bandanna = hex => [
  solid(loft([[0, -0.03, 0.392], [0, 0.1, 0.39], [0, 0.22, 0.32], [0, 0.29, 0.18], [0, 0.31, 0]], 14), hex),
  solid(ball(0.06, 0.2, 0.03, -0.31), hex),
  solid(put(cut([[0, 0], [0.06, -0.02], [0.16, -0.2], [0.1, -0.22]], 0.025), 0.21, 0.02, -0.32, 0, 0.6), hex),
  solid(put(cut([[0, 0], [0.05, 0.02], [0.2, -0.1], [0.18, -0.15]], 0.025), 0.21, 0.02, -0.32, 0, 0.9), hex),
];
// Goggles pushed up on the forehead, on a strap round the head.
const goggles = (lens, frame, y = 0.1) => [
  solid(loft([[0, y - 0.035, 0.405], [0, y + 0.035, 0.405]], 16), 0x3a2a22),
  ...[-1, 1].flatMap(s => [
    solid(put(cut(oval(0.1, 0.09, 0, 0, 12), 0.06), s * 0.13, y, 0.3, 0.25, s * 0.3), frame),
    colored(put(cut(oval(0.068, 0.06, 0, 0, 12), 0.068), s * 0.13, y, 0.302, 0.25, s * 0.3), lens),
  ]),
];
// A horn curling up and out on side s (1: its left).
const horn = (s, size = 1, hex = IVORY) => solid(loft([[s * 0.28, 0.16, 0.075 * size, -s * 0.7], [s * (0.28 + 0.1 * size), 0.22 + 0.06 * size, 0.06 * size, -s * 0.4],
  [s * (0.28 + 0.16 * size), 0.22 + 0.17 * size, 0.04 * size, -s * 0.1], [s * (0.28 + 0.15 * size), 0.22 + 0.27 * size, 0]], 8), hex);
// A flat ear standing up on side s, w wide and h tall, with its inside in another colour.
const ear = (s, w, h, out, inner, x = 0.2, y = 0.26, roll = 0.25) => [
  solid(put(cut([[-w, 0], [w, 0], [w * 0.2, h], [-w * 0.2, h * 0.98]], 0.04), s * x, y, -0.02, 0.1, 0, -s * roll), out),
  colored(put(cut([[-w * 0.55, 0.02], [w * 0.55, 0.02], [w * 0.1, h * 0.75]], 0.046), s * x, y, -0.02, 0.1, 0, -s * roll), inner),
];
const bunnyEar = (s, inner) => [
  solid(put(cut(oval(0.07, 0.22, 0, 0.22, 12), 0.045), s * 0.14, 0.22, -0.03, 0.15, 0, -s * 0.2), IVORY),
  colored(put(cut(oval(0.038, 0.16, 0, 0.23, 10), 0.05), s * 0.14, 0.22, -0.03, 0.15, 0, -s * 0.2), inner),
];
// Teeth hanging from the front of a hood.
const teeth = (r = 0.45) => colored(put(cut([[-0.26, 0.03], [0.26, 0.03], ...Array.from({ length: 13 }, (_, i) => [0.26 - i * 0.52 / 12, i % 2 ? -0.07 : 0])], 0.03), 0, -0.07, r * DEEP - 0.03, 0.35), IVORY);
// A small crown, r round, standing at height y.
const crownlet = (r, y, h = 0.13) => [
  solid(wall(10, t => { const i = Math.round(t * 10), [x, z] = angle(t + 0.25); return [[x * r, y, z * r * DEEP], [x * r * 1.1, y + (i % 2 ? h * 0.45 : h), z * r * 1.1 * DEEP]]; }, 0.12), GOLD),
  solid(new OctahedronGeometry(0.025).translate(0, y + h * 0.4, r * DEEP + 0.01), RED),
];
const spike = (x, y, z, s = 0.06, hex = 0xb8b0c8) => solid(new OctahedronGeometry(s).scale(0.6, 1.4, 0.6).translate(x, y, z), hex);
// Fins and spines across the top: a flat triangle facing sideways, at z, y.
const fin = (z, y, w, h, hex, back = 0) => solid(put(cut([[-w, 0], [w, 0], [w * back, h]], 0.04), -0.02, y, z, 0, Math.PI / 2), hex);
const slab = (w, h, d) => new BoxGeometry(w, h, d).toNonIndexed(); // colored() needs loose triangles
const box = (w, h, d, x, y, z, hex) => solid(slab(w, h, d).translate(x, y, z), hex);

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
  goggles: () => [
    solid(loft([[0, -0.02, 0.39], [0, 0.12, 0.385], [0, 0.23, 0.32], [0, 0.3, 0.18], [0, 0.32, 0]], 14), BROWN),
    ...goggles(0x9b6bff, 0x5a4a3a),
    spike(0, 0.33, -0.02), spike(0.17, 0.28, -0.12), spike(-0.17, 0.28, -0.12),
  ],
  bandana: () => bandanna(RED),
  gasmask: () => [
    solid(loft([[0, -0.36, 0.38], [0, -0.31, 0.38]], 16), INKY), // the strap
    solid(put(cut(oval(0.2, 0.15, 0, 0, 14), 0.08), 0, -0.37, 0.27, 0.1), 0x4a4458),
    ...[-1, 1].flatMap(s => [
      solid(put(cut(oval(0.085, 0.085, 0, 0, 12), 0.09), s * 0.17, -0.4, 0.29, 0.1, s * 0.6), 0x8a84a0),
      colored(put(cut(oval(0.05, 0.05, 0, 0, 10), 0.096), s * 0.17, -0.4, 0.29, 0.1, s * 0.6), PURPLE),
    ]),
    colored(put(cut(oval(0.05, 0.04, 0, 0, 10), 0.09), 0, -0.43, 0.31, 0.1), INKY),
  ],
  monster: () => [
    ...hood(GREEN), horn(1, 0.9), horn(-1, 0.9),
    ...[-1, 1].flatMap(s => [0.785, -0.785].map(a => colored(put(slab(0.1, 0.025, 0.02), s * 0.13, 0.17, 0.395, 0.45, 0, a), INK))),
  ],
  demon: () => [
    solid(wall(SPIKES, t => { const i = Math.round(t * SPIKES), [x, z] = angle(t + 0.25), y = i % 2 ? 0.2 : i ? 0.36 : 0.44;
      return [[x * 0.37, 0.03, z * 0.37 * DEEP], [x * (0.37 + y * 0.18), y, z * (0.37 + y * 0.18) * DEEP]]; }), 0xd9263a),
    solid(wall(SPIKES, t => { const [x, z] = angle(t + 0.25); return [[x * 0.39, 0.0, z * 0.39 * DEEP], [x * 0.39, 0.12, z * 0.39 * DEEP]]; }), INKY),
    ...[[0, 0.06, 0.345], [0.25, 0.06, 0.255], [-0.25, 0.06, 0.255]].map(([x, y, z]) => solid(new OctahedronGeometry(0.035).scale(1, 1.4, 0.7).translate(x, y, z), 0xff5a2a)),
  ],
  bunny: () => [solid(loft([[0, 0.12, 0.33], [0, 0.18, 0.31]], 14), PINK), ...bunnyEar(1, PINK), ...bunnyEar(-1, PINK)],
  angel: () => [
    solid(loft([[0, 0.02, 0.4], [0, 0.11, 0.4]], 16), IVORY),
    ...[-1, 1].map(s => solid(put(cut([[0, 0], [0.24, 0.06], [0.3, 0.16], [0.2, 0.14], [0.24, 0.22], [0.12, 0.17], [0.1, 0.24], [0.02, 0.12]].map(([x, y]) => [s * x * 1.8, y * 1.8 - 0.1]), 0.035), s * 0.25, 0.0, -0.24, 0, s * -0.35), 0xffffff)),
    solid(loft([[0, 0.42, 0.2], [0, 0.45, 0.22], [0, 0.48, 0.2], [0, 0.45, 0.15]], 16), GOLD), // a halo
  ],
  shark: () => [
    ...hood(0x3f7fd9), teeth(), fin(-0.05, 0.38, 0.13, 0.22, 0x3f7fd9, 0.7),
    ...[-1, 1].map(s => solid(put(cut([[0, 0], [0.16, -0.05], [0.04, -0.14]].map(([x, y]) => [s * x, y]), 0.03), s * 0.43, -0.25, -0.05, 0, s * -0.4), 0x3f7fd9)),
  ],
  dino: () => [
    ...hood(GREEN), teeth(),
    ...[[0.3, 0.32], [0.12, 0.41], [-0.08, 0.41], [-0.27, 0.33], [-0.4, 0.17]].map(([z, y]) => fin(z, y - 0.02, 0.07, 0.13, 0xf08a24)),
  ],
  royal: () => [
    solid(loft([[0, -0.02, 0.4], [0, 0.1, 0.47], [0, 0.22, 0.44], [0, 0.3, 0.3], [0, 0.33, 0]], 16), x => Math.floor((x + 1) * 7) % 2 ? RED : PURPLE),
    solid(loft([[0, -0.05, 0.415], [0, 0.04, 0.415]], 16), GOLD),
    ...crownlet(0.14, 0.29),
  ],
  gift: () => [
    box(0.74, 0.4, 0.66, 0, 0.2, -0.02, RED),
    box(0.76, 0.41, 0.1, 0, 0.2, -0.02, GOLD), box(0.1, 0.41, 0.68, 0, 0.2, -0.02, GOLD),
    ...[-1, 1].map(s => solid(put(new SphereGeometry(0.1, 8, 6).scale(1, 0.6, 0.55), s * 0.1, 0.44, -0.02, 0, 0, -s * 0.35), GOLD)), solid(ball(0.045, 0, 0.43, -0.02), GOLD),
  ],
  candy: () => [
    solid(loft([[0, 0.06, 0.39], [0, 0.13, 0.385]], 16), PINK),
    box(0.03, 0.26, 0.03, 0, 0.4, 0, IVORY),
    ...[[0.15, IVORY], [0.115, RED], [0.075, IVORY], [0.035, RED]].map(([r, hex], i) => (i ? colored : solid)(put(cut(oval(r, r, 0, 0, 16), 0.04 + i * 0.004), 0, 0.62, -0.02), hex)),
    ...[-1, 1].flatMap(s => [solid(ball(0.075, s * 0.39, 0.12), 0xff7b2a), solid(new OctahedronGeometry(0.045).scale(1, 0.7, 0.4).translate(s * 0.39, 0.23, 0), RED), solid(new OctahedronGeometry(0.045).scale(1, 0.7, 0.4).translate(s * 0.39, 0.01, 0), RED)]),
  ],
  piratebandana: () => [...bandanna(INKY), ...badge(0.08, 0, 0.12, 0.33, 0.35)],
  bucket: () => [
    solid(loft([[0, -0.04, 0.33], [0, -0.08, 0.56], [0, -0.055, 0.57], [0, 0.02, 0.41], [0, 0.2, 0.37], [0, 0.27, 0.3], [0, 0.28, 0]], 16), 0x6b5a8e),
    colored(put(cut(oval(0.07, 0.07, 0, 0, 12), 0.04), 0.12, 0.13, 0.31, 0.25, 0.3), 0xffd23a),
    ...[-0.025, 0.025].map(x => colored(put(cut(oval(0.01, 0.016, 0, 0, 6), 0.046), 0.12 + x, 0.145, 0.31, 0.25, 0.3), INK)),
    colored(put(cut(moon(0.03).map(([x, y]) => [y, -x]), 0.046), 0.12, 0.115, 0.31, 0.25, 0.3), INK),
  ],
  pumpkin: () => [
    solid(loft([[0, -0.08, 0.39], [0, 0.02, 0.48], [0, 0.17, 0.5], [0, 0.32, 0.42], [0, 0.42, 0.2], [0, 0.43, 0]], 24,
      (p, j, t) => { const k = j > 0 && j < 4 ? 0.93 + 0.07 * Math.abs(Math.cos(t * Math.PI * 8)) : 1; return [p[0] * k, p[1], p[2] * k]; }), 0xf07b1c),
    solid(loft([[0, 0.4, 0.05], [0.02, 0.5, 0.04, -0.3], [0.07, 0.56, 0]], 6), 0x4f8a2a),
    ...[-1, 1].map(s => colored(put(cut([[-0.05, 0], [0.05, 0], [0, 0.07]], 0.03), s * 0.12, 0.2, 0.4, 0.3), INK)),
  ],
  cactus: () => [
    solid(loft([[0, -0.02, 0.39], [0, 0.12, 0.39], [0, 0.26, 0.33], [0, 0.36, 0.2], [0, 0.4, 0]], 16,
      (p, j, t) => { const k = 0.95 + 0.05 * Math.abs(Math.cos(t * Math.PI * 6)); return [p[0] * k, p[1], p[2] * k]; }), GREEN),
    solid(loft([[0.3, 0.06, 0.07], [0.42, 0.12, 0.065, -0.7], [0.48, 0.22, 0.06], [0.48, 0.36, 0]], 8), GREEN),
    ...[[0.2, 0.3, 0.2], [-0.25, 0.2, 0.25], [0, 0.38, -0.1], [0.32, 0.12, -0.15], [-0.3, 0.25, -0.15]].map(([x, y, z]) => spike(x, y, z, 0.02, 0xffe27a)),
    colored(put(cut(star(0.065), 0.03), -0.14, 0.32, 0.17, 0.6), PINK), solid(ball(0.025, -0.14, 0.335, 0.19), GOLD),
  ],
  cape: () => [...hood(0x4a1a2e, 0.46, 0.6), ...crownlet(0.17, 0.37)],
  mushroom: () => [
    solid(loft([[0, -0.03, 0.36], [0, -0.07, 0.62], [0, -0.03, 0.66], [0, 0.12, 0.6], [0, 0.3, 0.45], [0, 0.42, 0.22], [0, 0.45, 0]], 18), RED),
    ...[[0.25, 0.22, 0.53], [0.05, 0.12, 0.6], [0.45, 0.12, 0.6], [0.65, 0.3, 0.45], [0.85, 0.12, 0.6], [0.0, 0.4, 0.28], [0.5, 0.4, 0.28]].map(([a, y, r]) => {
      const [x, z] = angle(a); return solid(ball(0.06, x * r, y, z * r * DEEP), 0xfff4e6);
    }),
  ],
  tv: () => [
    box(0.86, 0.8, 0.8, 0, -0.12, -0.02, 0x3a3344),
    colored(slab(0.64, 0.5, 0.02).translate(0, -0.12, 0.385), 0x16283e),
    ...[-1, 1].map(s => colored(slab(0.09, 0.12, 0.02).translate(s * 0.13, -0.06, 0.396), 0x7fd8ff)),
    colored(slab(0.2, 0.04, 0.02).translate(0, -0.24, 0.396), 0x7fd8ff),
    ...[-1, 1].flatMap(s => [solid(put(slab(0.02, 0.24, 0.02).translate(0, 0.12, 0), s * 0.1, 0.28, 0, 0, 0, -s * 0.45), INKY), solid(ball(0.03, s * 0.21, 0.5), RED)]),
  ],
  foxy: () => [...hood(0xc8402e), ...ear(1, 0.12, 0.28, 0xc8402e, 0xffd2b0, 0.21, 0.28), ...ear(-1, 0.12, 0.28, 0xc8402e, 0xffd2b0, 0.21, 0.28)],
  rabbit: () => [
    solid(loft([[0, -0.07, 0.405], [0, 0.1, 0.4], [0, 0.25, 0.32], [0, 0.32, 0.16], [0, 0.34, 0]], 14), IVORY),
    ...bunnyEar(1, PINK), ...bunnyEar(-1, PINK),
    ...[0.785, -0.785].map(a => colored(put(slab(0.12, 0.03, 0.02), 0.14, 0.02, 0.37, 0.3, 0, a), PINK)),
  ],
  pilot: () => [...hood(BROWN, 0.43, 0.3), ...goggles(0x9b6bff, 0x8a6a3a, 0.12)],
  knight: () => [
    solid(loft([[0, -0.52, 0.42], [0, -0.25, 0.46], [0, 0.05, 0.46], [0, 0.25, 0.37], [0, 0.38, 0.18], [0, 0.41, 0]], 16), IRON),
    colored(slab(0.5, 0.05, 0.05).translate(0, -0.14, 0.4), INK),
    colored(slab(0.05, 0.22, 0.05).translate(0, -0.3, 0.4), INK),
    fin(-0.1, 0.36, 0.2, 0.3, RED, -0.8),
  ],
  viking: () => [
    solid(loft([[0, -0.02, 0.4], [0, 0.12, 0.4], [0, 0.27, 0.32], [0, 0.35, 0.15], [0, 0.37, 0]], 16), IRON),
    solid(loft([[0, -0.05, 0.415], [0, 0.04, 0.415]], 16), 0x8a5a2a),
    box(0.05, 0.16, 0.03, 0, -0.09, 0.36, IRON),
    horn(1, 1.1), horn(-1, 1.1),
  ],
  sus: () => [
    solid(loft([[0, -0.02, 0.38], [0, 0.1, 0.385], [0, 0.22, 0.33], [0, 0.3, 0.2], [0, 0.325, 0]]), RED),
    solid(loft([[0, -0.06, 0.395], [0, -0.045, 0.41], [0, 0.07, 0.41], [0, 0.085, 0.39]]), 0xa8152e),
    solid(put(cut(oval(0.14, 0.075, 0, 0, 14), 0.05), 0, 0.17, 0.3, 0.3), 0x8fd3ff),
    colored(put(cut(oval(0.05, 0.02, 0, 0, 8), 0.056), 0.04, 0.2, 0.3, 0.3), 0xffffff),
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
