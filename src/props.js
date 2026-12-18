import { Pile } from './shapes.js';
import { LAYER, PALETTE, dice } from './paint.js';
import { MODEL } from './model.js';

// Small models for the map. Each function builds one, standing on the ground at (0, 0, 0) and facing +z.
export const C = { // colours, a little lighter than the palette where a pattern darkens them
  stone: 0x847a94, dark: 0x4a4258, light: 0xa398b4, pale: 0xb9aec6, wood: 0x96694e, plank: 0x7d5642, beam: 0x5d3f38,
  iron: 0x3a3447, bone: 0xdccdb2, shade: 0xb5a58f, ink: PALETTE.ink, red: PALETTE.red, blue: PALETTE.blue, gold: PALETTE.gold, rope: 0xb08d5e,
};
export const TEAMS = [PALETTE.blue, PALETTE.red];
const flat = (color, more) => ({ color, ...more }), bare = color => ({ color, ink: false }), rock = (color, more) => ({ color, layer: LAYER.rock, vary: 0.06, ...more }), oak = (color = C.wood, more) => ({ color, layer: LAYER.wood, vary: 0.1, ...more });

// The skull as the stickers draw it, cut out of a board: for signs, banners, keystones. s = half its height.
const HEAD = [[-0.44, -0.82], [0.46, -0.8], [0.5, -0.44], [0.8, -0.2], [0.86, 0.2], [0.68, 0.66], [0.28, 0.9], [-0.2, 0.92], [-0.62, 0.72], [-0.88, 0.2], [-0.8, -0.24], [-0.5, -0.46]];
const EYE = [[-0.46, -0.42], [-0.2, -0.36], [-0.12, -0.1], [-0.66, 0.16], [-0.66, -0.22]];
export function skullBoard(p, x, y, z, s, d = 0.12, color = C.bone, eyes = C.ink, glow = 1) {
  const put = (pts, flip = 1) => pts.map(([a, b]) => [x + a * s * flip, y + b * s, z + d + 0.012]), fan = (pts, look) => { for (let i = 2; i < pts.length; i++) p.face([pts[0], pts[i - 1], pts[i]], look); };
  const front = HEAD.map(([a, b]) => [x + a * s, y + b * s]), mid = [x, y, z + d];
  front.forEach((a, i) => {
    const b = front[(i + 1) % front.length];
    p.face([mid, [...a, z + d], [...b, z + d]], { color, ink: [0, 1, 0] });
    if (d) p.face([[...a, z + d], [...a, z], [...b, z], [...b, z + d]], flat(color));
  });
  fan(put(EYE), { ...bare(eyes), glow });
  fan(put(EYE, -1).reverse(), { ...bare(eyes), glow });
  fan(put([[-0.1, -0.52], [0.1, -0.52], [0, -0.28]]), bare(C.ink));
  for (const t of [-0.22, 0, 0.22]) fan(put([[t - 0.035, -0.8], [t + 0.035, -0.8], [t + 0.035, -0.62], [t - 0.035, -0.62]]), bare(C.ink));
}

// The players' own skull, with its outline: the model's triangles that hang on the head and jaw bones.
export function skull(bone, eyes, glow = 1.6) { // eyes: the colours of its left and right one
  const mesh = MODEL.scene.getObjectByProperty('isSkinnedMesh', true), { position, uv, skinIndex, skinWeight } = mesh.geometry.attributes, index = mesh.geometry.index;
  const names = mesh.skeleton.bones.map(b => b.name), p = new Pile(3), at = i => [position.getX(i), position.getY(i) - 1.29, position.getZ(i)];
  const onHead = i => { let best = 0; for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k; return ['head', 'jaw'].includes(names[skinIndex.getComponent(i, best)]); };
  for (let t = 0; t < index.count; t += 3) {
    const tri = [0, 1, 2].map(k => index.getX(t + k));
    if (!tri.every(onHead)) continue;
    const swatch = uv.getX(tri[0]) * 6 | 0, q = tri.map(at), x = q[0][0] + q[1][0] + q[2][0], y = q[0][1] + q[1][1] + q[2][1];
    const eye = swatch === 1 && Math.abs(x) > 0.25 && y > -0.36 ? eyes[x > 0 ? 0 : 1] : C.ink; // else the nose or the outline
    p.face(q, swatch === 0 ? { ...bare(bone), vary: 0.05 } : { ...bare(eye), glow: eye === C.ink ? 1 : glow });
  }
  return p;
}

export function crown() {
  const p = new Pile(), n = 7, on = (i, r, y) => [Math.cos(i / n * 2 * Math.PI) * r, y, -Math.sin(i / n * 2 * Math.PI) * r];
  const band = i => [on(i, 1, 0), on(i + 1, 1, 0), on(i + 1, 1.06, 0.42), on(i, 1.06, 0.42)], tip = i => on(i + 0.5, 1.24, 1.2);
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = band(i);
    p.face([a, b, c, d], flat(C.gold, { ink: [1, 0, 0, 0] })).face([d, c, tip(i)], flat(C.gold, { ink: [0, 1, 1] }));
  }
  p.outline(0.045);
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = band(i);
    p.face([b, a, d, c], bare(0xa87414)).face([c, d, tip(i)], bare(0xc98d18)); // its inside
    p.rod(on(i + 0.5, 0.9, 0.21), on(i + 0.5, 1.1, 0.21), 0.15, 0.08, 5, bare(i % 2 ? C.red : C.blue)); // a jewel
  }
  return p;
}

// On a bracket from a wall behind it, or (hung = true) on a chain from above.
export function lantern(hung = false) {
  const p = new Pile(), iron = flat(C.iron);
  if (hung) chain(p, [0, 1.35, 0.36], [0, 0.66, 0.36], 0, 0.1);
  else p.box(0, 0.55, 0.03, 0.18, 0.42, 0.06, iron).rod([0, 0.88, 0.04], [0, 0.88, 0.4], 0.035, 0.035, 4, iron).rod([0, 0.9, 0.36], [0, 0.66, 0.36], 0.015, 0.015, 4, iron);
  p.rod([0, 0.5, 0.36], [0, 0.7, 0.36], 0.26, 0.04, 4, iron).box(0, 0, 0.36, 0.3, 0.07, 0.3, iron);
  p.box(0, 0.07, 0.36, 0.21, 0.43, 0.21, flat(0xffb84a, { ink: false, glow: 2.2 }), 'xXzZ');
  for (const x of [-0.12, 0.12]) for (const z of [0.24, 0.48]) p.box(x, 0.07, z, 0.035, 0.43, 0.035, bare(C.ink), 'xXzZ');
  return p;
}

// Hangs down from (0, 0, 0): the cloth in folds, its foot cut into two points, a skull on it.
export function banner(color, w = 1.3, h = 2.7) {
  const p = new Pile(), a = w / 2, rows = 5, z = i => 0.1 + 0.05 * Math.sin(i * 1.9), y = i => -0.06 - i / rows * (h - 0.6);
  p.rod([-a - 0.14, 0, 0.07], [a + 0.14, 0, 0.07], 0.05, 0.05, 6, flat(C.beam));
  for (const x of [-a - 0.16, a + 0.16]) p.rod([x - 0.05, 0, 0.07], [x + 0.05, 0, 0.07], 0.08, 0.08, 6, flat(C.gold));
  for (let i = 0; i < rows; i++) p.face([[-a, y(i + 1), z(i + 1)], [a, y(i + 1), z(i + 1)], [a, y(i), z(i)], [-a, y(i), z(i)]], flat(color, { ink: [0, 1, i === 0, 1], vary: 0.08 }));
  p.face([[-a, y(rows), z(rows)], [-a * 0.5, -h, z(rows)], [0, y(rows), z(rows)]], flat(color, { ink: [1, 1, 0] }));
  p.face([[0, y(rows), z(rows)], [a * 0.5, -h, z(rows)], [a, y(rows), z(rows)]], flat(color, { ink: [1, 1, 0] }));
  skullBoard(p, 0, -h * 0.42, 0.13, w * 0.36, 0.04, PALETTE.ivory);
  return p;
}

// Gravestones, at most 0.3 m deep so they can stand against a wall. kind: 0 round, 1 cross, 2 pointed, 3 broken.
export function grave(kind, seed = 1) {
  const p = new Pile(seed), look = rock([C.stone, C.light, 0x7c7690, C.stone][kind]), d = 0.17;
  p.box(0, 0, 0, 0.86, 0.14, 0.3, rock(C.dark));
  if (kind === 1) return p.box(0, 0.14, 0, 0.2, 1.02, d, look).box(-0.24, 0.68, 0, 0.28, 0.2, d, look).box(0.24, 0.68, 0, 0.28, 0.2, d, look);
  const top = [[[0.32, 0.72], [0.23, 0.93], [0.08, 1.02], [-0.08, 1.02], [-0.23, 0.93], [-0.32, 0.72]], 0, [[0.34, 0.8], [0, 1.12], [-0.34, 0.8]], [[0.33, 0.5], [0.12, 0.62], [0.02, 0.46], [-0.18, 0.74], [-0.33, 0.66]]][kind];
  p.slab([[-0.34, 0.14], [0.34, 0.14], ...top], d, look);
  if (kind === 0) skullBoard(p, 0, 0.66, d / 2, 0.17, 0.03, C.light);
  else if (kind === 2) p.box(0, 0.4, d / 2 + 0.015, 0.08, 0.46, 0.03, flat(C.dark)).box(0, 0.64, d / 2 + 0.02, 0.28, 0.08, 0.03, flat(C.dark));
  return p;
}

// A coffin standing up against a wall, its lid a little off.
export function coffin() {
  const p = new Pile(4), cut = s => [[-0.24 * s, 0], [0.24 * s, 0], [0.42 * s, 1.34 * s], [0.26 * s, 1.92 * s], [-0.26 * s, 1.92 * s], [-0.42 * s, 1.34 * s]];
  p.at(0, 0, -0.06).slab(cut(1), 0.2, oak(C.beam));
  p.at(0.05, 0.02, 0.09, 0, 0, -0.06).slab(cut(0.96), 0.07, oak(C.wood)).box(0, 0.85, 0.045, 0.09, 0.8, 0.04, flat(C.gold)).box(0, 1.32, 0.045, 0.36, 0.09, 0.04, flat(C.gold));
  return p.at();
}

export function barrel(r = 0.42, h = 1.05) {
  const p = new Pile(9), n = 8, rings = [[0, 0.82], [0.28, 0.98], [0.5, 1.02], [0.72, 0.98], [1, 0.82]];
  for (let i = 1; i < rings.length; i++) p.rod([0, rings[i - 1][0] * h, 0], [0, rings[i][0] * h, 0], rings[i - 1][1] * r, rings[i][1] * r, n, oak(C.wood, { ink: false }), false);
  p.face([[-r * 0.5, h - 0.02, r * 0.5], [r * 0.5, h - 0.02, r * 0.5], [r * 0.5, h - 0.02, -r * 0.5], [-r * 0.5, h - 0.02, -r * 0.5]], oak(C.plank, { ink: false }));
  p.rod([0, h - 0.03, 0], [0, h - 0.02, 0], r * 0.8, r * 0.8, n, oak(C.plank));
  for (const y of [0.16, 0.76]) p.rod([0, y * h, 0], [0, y * h + 0.09, 0], r * 1.01, r * 1.03, n, flat(C.iron, { ink: false }), false);
  return p.outline(0.028);
}

// A bare, crooked tree about 9 m high; its lowest branch is out of reach.
export function tree(seed = 1) {
  const p = new Pile(seed), r = dice(seed), look = { color: 0x54415c, ink: false, vary: 0.14 };
  const grow = (a, way, len, w, left) => {
    const b = [0, 1, 2].map(i => a[i] + way[i] * len);
    p.rod(a, b, w, left ? w * 0.66 : 0, left > 2 ? 5 : 4, look, false);
    if (!left) return;
    for (let i = 0, n = left > 1 ? 3 : 2; i < n; i++) {
      const t = (i / n + r() * 0.3) * 2 * Math.PI, lean = 0.45 + r() * 0.55, q = [way[0] * 0.75 + Math.cos(t) * lean, way[1] * 0.8 + r() * 0.15, way[2] * 0.75 + Math.sin(t) * lean], d = Math.hypot(...q);
      grow(b, q.map(v => v / d), len * (left > 2 ? 0.46 : 0.62) * (1 + r() * 0.35), w * 0.62, left - 1);
    }
  };
  grow([0, -0.4, 0], [0.04, 0.999, 0.02], 4.6, 0.42, 3);
  for (let i = 0; i < 4; i++) { const t = i * 1.6 + r(); p.rod([0, 0.5, 0], [Math.cos(t) * 0.9, -0.1, Math.sin(t) * 0.9], 0.26, 0, 4, look, false); } // roots
  return p.outline(0.05);
}

// Grass, or (dead = true) a thorny dead bush: thin blades seen from both sides.
export function tuft(dead = false) {
  const p = new Pile(dead ? 6 : 5), r = p.r, n = dead ? 13 : 8, colors = dead ? [0x6b4f5c, 0x57404f] : [0x4f7466, 0x3d5d55, 0x688b72];
  for (let i = 0; i < n; i++) {
    const t = i / n * 2 * Math.PI + r() * 0.5, out = (dead ? 0.3 : 0.15) * (0.5 + r()), h = (dead ? 0.42 : 0.24) * (0.6 + r() * 0.6), w = dead ? 0.025 : 0.035, x = Math.cos(t), z = Math.sin(t);
    const a = [x * 0.05 - z * w, 0, z * 0.05 + x * w], b = [x * 0.05 + z * w, 0, z * 0.05 - x * w], tip = [x * out, h, z * out], look = bare(colors[i % colors.length]);
    p.face([a, b, tip], look).face([b, a, tip], look);
  }
  return p;
}

// A narrow window in a wall. inside: 'dark', 'lit' by a candle, or 'eyes' looking back at you.
export function slit(inside) {
  const p = new Pile(8), cut = (w, y0, y1, top) => [[-w, y0], [w, y0], [w, y1], [0, top], [-w, y1]];
  p.slab(cut(0.42, 0, 1.25, 1.75), 0.2, rock(C.light), false).box(0, -0.1, 0.02, 1, 0.16, 0.28, rock(C.pale));
  const put = (pts, z, look) => { for (let i = 2; i < pts.length; i++) p.face([pts[0], pts[i - 1], pts[i]].map(([x, y]) => [x, y, z]), look); };
  put(cut(0.25, 0.2, 1.2, 1.5), 0.11, { ...bare(inside === 'lit' ? 0xffab45 : C.ink), glow: inside === 'lit' ? 1.5 : 1 });
  if (inside === 'eyes') for (const s of [1, -1]) put([[s * 0.05, 0.82], [s * 0.19, 0.95], [s * 0.17, 0.8], [s * 0.09, 0.75]].slice()[s > 0 ? 'reverse' : 'slice'](), 0.12, { ...bare(C.gold), glow: 1.5 });
  else p.box(0, 0.2, 0.12, 0.05, 1.2, 0.04, flat(C.iron, { ink: false })).box(0, 0.75, 0.12, 0.5, 0.05, 0.04, flat(C.iron, { ink: false }));
  return p;
}

// Loose bones, low enough to walk over.
export function bones(seed = 1) {
  const p = new Pile(seed), r = p.r;
  for (let i = 0; i < 3; i++) {
    p.at((r() - 0.5) * 0.7, 0.06 + i * 0.04, (r() - 0.5) * 0.3, i * 1.1 + r(), 0, (r() - 0.5) * 0.3);
    p.rod([-0.2, 0, 0], [0.2, 0, 0], 0.04, 0.04, 4, bare(C.shade), false);
    for (const x of [-1, 1]) for (const z of [-0.04, 0.04]) p.rod([x * 0.17, 0, z], [x * 0.28, 0, z * 1.2], 0.055, 0.05, 4, bare(C.shade));
  }
  return p.at().outline(0.016);
}

// --- Things strung between two points, added straight to a pile ---
const hang = (a, b, sag, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; });
export function rope(p, a, b, sag = 0.3, thick = 0.03, n = 6) {
  const q = hang(a, b, sag, n);
  for (let i = 0; i < n; i++) p.rod(q[i], q[i + 1], thick, thick, 4, bare(C.rope), false);
}
export function chain(p, a, b, sag = 0, size = 0.16) { // links turned a quarter each time
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(d * (1 + sag / d) / size)), q = hang(a, b, sag, n), keep = p.matrix.clone();
  for (let i = 0; i < n; i++) {
    const [u, v] = [q[i], q[i + 1]], flatOn = Math.hypot(v[0] - u[0], v[2] - u[2]);
    p.at((u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2, Math.atan2(v[0] - u[0], v[2] - u[2]), Math.PI / 2 - Math.atan2(v[1] - u[1], flatOn), 0);
    p.box(0, -size * 0.68, 0, i % 2 ? size * 0.5 : size * 0.2, size * 1.36, i % 2 ? size * 0.2 : size * 0.5, { color: i % 2 ? 0x5c5570 : 0x4a4459 }, 'xXzZ');
  }
  p.matrix.copy(keep);
}
