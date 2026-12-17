import { Mesh } from 'three';
import { Pile, comicMaterial, tickShapes } from './shapes.js';
import { LAYER } from './paint.js';
import { C, TEAMS, chain, crown, rope, skull, skullBoard } from './props.js';
import { buildGround } from './ground.js';
import { LANTERNS, buildDecor, tickDecor } from './decor.js';
import { eye } from './player.js';

// What the map looks like. world.js holds the list of boxes you can bump into; here every box is dressed as something
// (its look: a wall, a tomb, a crate …) without changing where you can walk or what stops a shot. The rules for that:
// what sticks out of its box sticks out 0.2 m at most, unless it is out of reach, higher than 4 m or so; and whatever
// has no box of its own (lanterns, graves, grass) hugs a wall or is too low to hide behind.
const stone = (color, more) => ({ color, layer: LAYER.rock, vary: 0.06, ...more });
const brick = (color, more) => ({ color, layer: LAYER.brick, ink: [0, 1, 0, 1], ...more });
const oak = (color, more) => ({ color, layer: LAYER.wood, vary: 0.1, ...more });
const ROOF = [0x5577b8, 0xb04a5c]; // the towers' shingles, by team
const teamAt = x => (x > 0 ? 1 : 0);

// Stands the pile at the middle of a long box's foot, with x running along it; returns its length and thickness.
function lengthways(p, { x, z, w, d }) {
  p.at(x, 0, z, w > d ? 0 : Math.PI / 2);
  return w > d ? [w, d] : [d, w];
}

// A castle wall: bricks on a dark foot, battlements on a pale cap, thicker pillars at both ends and every few metres.
function wall(p, b, { every = 8.5, color = C.stone, band } = {}) {
  const [long, thick] = lengthways(p, b), h = b.h;
  p.box(0, 0, 0, long, h - 0.3, thick, brick(color), 'xXzZ');
  p.box(0, 0, 0, long + 0.06, 0.38, thick + 0.16, stone(C.dark));
  p.box(0, h - 0.3, 0, long + 0.06, 0.3, thick + 0.22, stone(C.light));
  if (band) p.box(0, h - 1.3, 0, long + 0.02, 0.34, thick + 0.06, stone(band), 'zZyY');
  for (let i = 0, n = Math.floor(long / 1.5); i < n; i++) p.box((i + 0.5) * long / n - long / 2, h, 0, 0.82, 0.6, thick + 0.06, stone(C.stone), 'xXzZY');
  const n = Math.max(1, Math.round(long / every));
  for (let i = 0; i <= n; i++) pillar(p, 0.56 - long / 2 + i * (long - 1.12) / n, h, thick, color);
}
function pillar(p, s, h, thick, color) {
  p.box(s, 0, 0, 1.1, h + 0.2, thick + 0.3, brick(color), 'xXzZ').box(s, 0, 0, 1.22, 0.55, thick + 0.4, stone(C.dark));
  p.box(s, h + 0.2, 0, 1.3, 0.26, thick + 0.5, stone(C.light));
  p.rod([s, h + 0.46, 0], [s, h + 1.05, 0], 0.78, 0, 4, stone(C.stone));
}

// A stone arch across a gap in a wall. x runs across the gap; span: its width, spring: where the curve starts.
function arch(p, x, z, turn, span, spring, rise, top, thick, team) {
  p.at(x, 0, z, turn);
  const n = 7, on = (i, grow) => { const a = Math.PI * (1 - i / n); return [Math.cos(a) * (span / 2 + grow), spring + Math.sin(a) * (rise + grow)]; };
  for (let i = 0; i < n; i++) {
    const a = on(i, 0), b = on(i + 1, 0), c = on(i + 1, 0.42), d = on(i, 0.42), up = [[d[0], top], [c[0], top]], t = thick / 2;
    p.slab([a, b, c, d], thick + 0.42, stone(i % 2 ? C.light : C.pale));
    p.face([[...d, t], [...c, t], [...up[1], t], [...up[0], t]], brick(C.stone, { ink: false }));
    p.face([[...c, -t], [...d, -t], [...up[0], -t], [...up[1], -t]], brick(C.stone, { ink: false }));
  }
  p.box(0, top, 0, span + 1, 0.3, thick + 0.22, stone(C.light));
  for (const s of [-1, 0, 1]) p.box(s * span * 0.36, top + 0.3, 0, 0.62, 0.6, thick + 0.06, stone(C.stone));
  for (const f of [0, Math.PI]) { p.at(x, 0, z, turn + f); skullBoard(p, 0, spring + rise + 0.52, thick / 2 + 0.2, 0.5, 0.2, C.bone, TEAMS[team] ?? C.gold, 1.3); }
}

// Crates filling a box exactly, each close to a cube.
function crates(p, { x, z, w, d, h, y }, size = 1.15) {
  const n = [w, h, d].map(v => Math.max(1, Math.round(v / size))), r = p.r;
  p.at();
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    const color = [C.wood, 0x8a5f48, 0xa3755a][r() * 3 | 0], sides = (i ? '' : 'x') + (i < n[0] - 1 ? '' : 'X') + (k ? '' : 'z') + (k < n[2] - 1 ? '' : 'Z') + (j < n[1] - 1 ? '' : 'Y');
    p.box(x + ((i + 0.5) / n[0] - 0.5) * w, y + j * h / n[1], z + ((k + 0.5) / n[2] - 0.5) * d, w / n[0], h / n[1], d / n[2], { color, layer: LAYER.crate, fit: true, vary: 0.08 }, sides);
  }
}

// Big rough blocks in two rows under a long one.
function barricade(p, b) {
  const [long, thick] = lengthways(p, b), r = p.r, rows = [[0, 0.42, [0.36, 0.3, 0.34]], [0.42, 0.4, [0.52, 0.48]]];
  for (const [y, h, cuts] of rows) { let s = -long / 2; for (const c of cuts) { p.box(s + c * long / 2, y, 0, c * long, h, thick + (r() - 0.5) * 0.08, stone(r() < 0.5 ? C.stone : 0x766d88, { vary: 0.12 })); s += c * long; } }
  p.box(0, 0.82, 0, long + 0.08, b.h - 0.82, thick + 0.1, stone(C.light));
}

// A stone coffin as big as its box: foot, body with a panel on each side, and a lid in two steps.
function tomb(p, b) {
  const [long, thick] = lengthways(p, b);
  p.box(0, 0, 0, long + 0.06, 0.16, thick + 0.06, stone(C.dark));
  p.box(0, 0.16, 0, long - 0.1, 0.76, thick - 0.1, stone(0x7a7189));
  for (const s of [-1, 1]) p.box(s * long * 0.23, 0.3, 0, long * 0.36, 0.46, thick - 0.04, stone(C.light), 'xXyYzZ');
  p.box(0, 0.92, 0, long + 0.1, 0.16, thick + 0.1, stone(C.light)).box(0, 1.08, 0, long - 0.14, 0.12, thick - 0.14, stone(C.pale));
  p.box(0, 1.2, 0, long * 0.6, 0.02, 0.09, stone(C.dark)).box(long * 0.14, 1.2, 0, 0.09, 0.02, thick * 0.5, stone(C.dark));
}

// Sharpened logs side by side, tied with two beams.
function palisade(p, b) {
  const [long, thick] = lengthways(p, b), n = Math.round(long / 0.56), r = p.r;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * long / n - long / 2, h = b.h + r() * 0.25, look = oak([C.wood, C.plank, 0x87604a][i % 3], { vary: 0.16 }), w = long / n, t = thick - r() * 0.08;
    p.box(s, 0, 0, w, h, t, look, 'xXzZ');
    for (const q of [1, -1]) p.face(q > 0 ? [[s - w / 2, h, t / 2], [s + w / 2, h, t / 2], [s, h + 0.5, 0]] : [[s + w / 2, h, -t / 2], [s - w / 2, h, -t / 2], [s, h + 0.5, 0]], look);
    p.face([[s + w / 2, h, t / 2], [s + w / 2, h, -t / 2], [s, h + 0.5, 0]], look).face([[s - w / 2, h, -t / 2], [s - w / 2, h, t / 2], [s, h + 0.5, 0]], look);
  }
  for (const y of [0.8, 3]) p.box(0, y, 0, long + 0.06, 0.24, thick + 0.16, oak(C.beam));
}

// The tall block in the middle of each half: a small stone keep with a wooden watchtower on one end.
function keep(p, b) {
  const [long, thick] = lengthways(p, b), team = teamAt(b.x);
  p.box(0, 0, 0, long, b.h - 0.3, thick, brick(C.stone), 'xXzZ').box(0, 0, 0, long + 0.1, 0.4, thick + 0.16, stone(C.dark));
  for (const s of [-1, 1]) for (const t of [-1, 1]) p.box(s * (long / 2 - 0.3), 0, t * (thick / 2 - 0.3), 0.76, b.h - 0.2, 0.76, brick(0x988da9)).box(s * (long / 2 - 0.3), 0, t * (thick / 2 - 0.3), 0.84, 0.5, 0.84, stone(C.dark));
  p.box(0, b.h - 0.3, 0, long + 0.22, 0.3, thick + 0.22, stone(C.light));
  for (const s of [-0.42, -0.21, 0, 0.21, 0.42]) for (const t of [-1, 1]) p.box(s * long, b.h, t * (thick / 2 - 0.12), 0.7, 0.5, 0.3, stone(C.stone));
  const q = long / 2 - 1.05, floor = 6, roof = 8; // the watchtower
  for (const s of [-0.85, 0.85]) for (const t of [-0.85, 0.85]) p.rod([q + s * 1.05, b.h, t * 1.05], [q + s * 0.9, roof, t * 0.9], 0.12, 0.1, 4, oak(C.beam));
  for (const t of [-0.82, 0.82]) p.rod([q - 0.85, b.h + 0.2, t], [q + 0.85, floor - 0.1, t], 0.07, 0.07, 4, oak(C.plank)).rod([q + 0.85, b.h + 0.2, t], [q - 0.85, floor - 0.1, t], 0.07, 0.07, 4, oak(C.plank));
  p.box(q, floor, 0, 2.3, 0.16, 2.3, oak(C.wood));
  for (const t of [-1, 1]) p.box(q, floor + 0.65, t * 1.02, 2.1, 0.14, 0.1, oak(C.wood)).box(q + t * 1.02, floor + 0.65, 0, 0.1, 0.14, 2.1, oak(C.wood));
  p.rod([q, roof, 0], [q, roof + 1.7, 0], 2.1, 0, 4, { color: ROOF[team], layer: LAYER.shingle }).rod([q, roof + 1.6, 0], [q, roof + 2.9, 0], 0.05, 0.04, 4, oak(C.beam));
  p.face([[q, roof + 2.2, 0], [q + 1.1, roof + 2.5, 0], [q, roof + 2.8, 0]], stone(TEAMS[team])).face([[q + 1.1, roof + 2.5, 0], [q, roof + 2.2, 0], [q, roof + 2.8, 0]], stone(TEAMS[team]));
}

// The warehouse: boards between posts on a stone foot. Its roof hangs over the walls and sags in the middle.
function barn(p, b) {
  const [long, thick] = lengthways(p, b), n = Math.max(1, Math.round(long / 2.7));
  p.box(0, 0.7, 0, long, b.h - 0.7, thick, oak(C.plank, { vary: 0 }), 'xXzZ').box(0, 0, 0, long + 0.04, 0.75, thick + 0.12, brick(C.stone, { ink: true }));
  p.box(0, b.h - 0.42, 0, long + 0.04, 0.42, thick + 0.16, oak(C.beam)).box(0, 2.5, 0, long + 0.02, 0.22, thick + 0.1, oak(C.beam));
  for (let i = 0; i <= n; i++) p.box(0.18 - long / 2 + i * (long - 0.36) / n, 0.7, 0, 0.34, b.h - 0.7, thick + 0.2, oak(C.beam), 'xXzZ');
  for (let i = 0; i < n; i++) for (const t of [-1, 1]) { // a brace across each panel
    const s = (i + 0.5) * (long - 0.36) / n + 0.18 - long / 2, q = (long / n - 0.4) / 2, o = i % 2 ? 1 : -1;
    p.rod([s - o * q, 2.75, t * (thick / 2 + 0.01)], [s + o * q, b.h - 0.45, t * (thick / 2 + 0.01)], 0.12, 0.12, 4, oak(C.beam), false);
  }
}
function roof(p, { x, z, w, d, h, y }) {
  p.at(x, 0, z).box(0, y, 0, w, h, d, oak(0x4b3437, { vary: 0 }), 'xXzZy');
  for (let s = -d / 2 + 1; s < d / 2; s += 2.1) p.box(0, y - 0.22, s, w - 0.2, 0.24, 0.26, oak(C.beam));
  const eave = w / 2 + 0.5, front = d / 2 + 0.7, top = s => y + h + 3.4 - 0.75 * Math.cos(s / eave * Math.PI / 2), n = 4, at = i => (i / n * 2 - 1) * eave;
  for (const t of [1, -1]) for (let i = 0; i < n; i++) {
    const a = t > 0 ? at(i) : at(i + 1), c = t > 0 ? at(i + 1) : at(i), lookUp = { color: 0x6e5a94, layer: LAYER.shingle, ink: [1, i === (t > 0 ? n - 1 : 0), 1, i === (t > 0 ? 0 : n - 1)] };
    p.face([[a, y + h - 0.25, t * front], [c, y + h - 0.25, t * front], [c, top(c), 0], [a, top(a), 0]], lookUp);
    p.box((a + c) / 2, y + h - 0.45, t * front, eave * 2 / n, 0.24, 0.14, oak(C.beam), 'zZyY');
  }
  for (const s of [-1, 1]) { // the gables
    const g = s * (w / 2 + 0.02), e = front - 0.35, t = top(eave) - 0.3, look = oak(C.plank, { ink: [1, 1, 1] });
    p.face(s > 0 ? [[g, y + h, e], [g, y + h, -e], [g, t, 0]] : [[g, y + h, -e], [g, y + h, e], [g, t, 0]], look);
    for (const q of [-1, 1]) p.rod([s * eave, y + h - 0.3, q * front], [s * eave, top(eave) + 0.1, 0], 0.17, 0.17, 4, oak(C.beam));
    p.at(x + g, y + h + 1.45, z, s * Math.PI / 2);
    skullBoard(p, 0, 0, 0.02, 1.1, 0.16, C.bone, C.ink);
    p.at(x, 0, z);
  }
}

// The platform in the middle: stone between wooden posts, planks on top.
function platform(p, { x, z, w, d, h }) {
  p.at(x, 0, z).box(0, 0, 0, w, h, d, brick(C.stone, { ink: false }), 'xXzZ').box(0, 0, 0, w + 0.14, 0.4, d + 0.14, stone(C.dark));
  p.face([[-w / 2, h, d / 2], [w / 2, h, d / 2], [w / 2, h, -d / 2], [-w / 2, h, -d / 2]], oak(C.wood, { vary: 0 }));
  for (const t of [-1, 1]) {
    p.box(0, h - 0.4, t * (d / 2 - 0.1), w + 0.2, 0.43, 0.42, oak(C.beam)).box(t * (w / 2 - 0.1), h - 0.4, 0, 0.42, 0.43, d + 0.2, oak(C.beam));
    for (const s of [-1, -0.34, 0.34, 1]) p.box(s * (w / 2 - 0.16), 0, t * (d / 2 - 0.1), 0.4, h - 0.4, 0.42, oak(C.beam), 'xXzZ');
    for (const s of [-1, 1]) p.box(t * (w / 2 - 0.1), 0, s * 2.4, 0.42, h - 0.4, 0.4, oak(C.beam), 'xXzZ');
    for (const s of [-0.67, 0.67]) for (const q of [-1, 1]) p.rod([s * (w / 2 - 0.16) + q * 1.35, 1.5, t * (d / 2 + 0.03)], [s * (w / 2 - 0.16) + q * 0.4, h - 0.45, t * (d / 2 + 0.03)], 0.11, 0.11, 4, oak(C.plank), false);
  }
}

// The tower on it: a stone column up to where nobody can reach, where the monument (below) sits, chained to the walls.
function column(p, { x, z, w, d }) {
  const y = 3;
  for (const s of [-1, 1]) for (const t of [-1, 1]) chain(p.at(), [s * 1.6, 9.7, t * 1.7], [s * 12.38, 5.9, t * 15.93], 1.6, 0.3);
  p.at(x, 0, z).box(0, y, 0, w, 6.4, d, brick(0x948aa4), 'xXzZ').box(0, y, 0, w + 0.36, 0.35, d + 0.36, stone(C.dark)).box(0, y + 0.35, 0, w + 0.2, 0.25, d + 0.2, stone(C.light));
  for (const [q, over, c] of [[6, 0.2, C.light], [9, 0.5, C.stone], [9.3, 1, C.light], [9.65, 1.6, C.pale]]) p.box(0, q, 0, w + over, 0.35, d + over, stone(c));
  for (const s of [-1, 1]) for (const t of [-1, 1]) p.box(s * w / 2, y + 0.6, t * d / 2, 0.3, 5.4, 0.3, stone(C.light), 'xXzZ');
}

// The bridge: planks on cross-logs, ropes along both sides. Under it is clear up to 2 m, as its box says.
function bridge(p, { x, z, w, d, h, y }) {
  const top = y + h, r = p.r, n = Math.round(w / 0.46);
  p.at(x, 0, z);
  for (let i = 0; i < n; i++) p.box((i + 0.5) * w / n - w / 2, top - 0.14, (r() - 0.5) * 0.1, w / n - 0.03, 0.14 - r() * 0.02, d + 0.16 + r() * 0.12, oak([C.wood, 0x8a5f48, 0xa3755a][r() * 3 | 0], { vary: 0.14 }));
  for (const t of [-1, 1]) {
    p.box(0, y + 0.3, t * (d / 2 - 0.16), w, 0.56, 0.28, oak(C.beam));
    const m = 8, s = i => i / m * w - w / 2, q = t * (d / 2 + 0.06);
    for (let i = 0; i <= m; i++) {
      p.box(s(i), y + 0.1, q, 0.17, 1.75, 0.17, oak(C.beam)).box(s(i), y + 1.72, q, 0.24, 0.12, 0.24, oak(C.wood));
      if (i < m) { rope(p, [s(i), y + 1.74, q], [s(i + 1), y + 1.74, q], 0.34); rope(p, [s(i), y + 0.95, q], [s(i + 1), y + 0.95, q], 0.45, 0.026); }
    }
  }
  for (let i = 0; i < 12; i++) p.rod([(i + 0.5) * w / 12 - w / 2, y + 0.16, -d / 2 - 0.1], [(i + 0.5) * w / 12 - w / 2, y + 0.16, d / 2 + 0.1], 0.16, 0.16, 6, oak(C.plank));
}

// A wooden slope: boards across it between two beams. [x of the top edge, x of the foot, z, width]
function slope(p, [top, foot, z, width], deck) {
  const run = foot - top, long = Math.hypot(run, deck), a = Math.atan2(deck, run), n = Math.round(long / 0.5);
  p.at((top + foot) / 2, deck / 2, z, 0, 0, -a);
  if (run < 0) p.at((top + foot) / 2, deck / 2, z, Math.PI, 0, -Math.atan2(deck, -run));
  p.box(0, -1, 0, long, 0.9, width - 0.1, oak(C.plank, { vary: 0 }), 'xXyzZ');
  for (let i = 0; i < n; i++) p.box((i + 0.5) * long / n - long / 2, -0.12, 0, long / n - 0.025, 0.12, width - 0.3, oak(i % 2 ? C.wood : 0x8a5f48, { vary: 0.12 }), 'xXY');
  for (const t of [-1, 1]) p.box(0, -0.42, t * (width / 2 - 0.08), long, 0.46, 0.2, oak(C.beam));
}

// The ways through the walls: an arch with a name board over each gap between the lanes, and the bases' gates. The
// middle ones are skulls (decor.js) between two big bones.
function gates(p) {
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      arch(p, s * 14.06, t * 15.925, 0, 2.25, 3, 1.05, 4.7, 1);
      for (const q of [-1.45, 1.45]) p.at(s * 14.06 + q, 0, t * 15.925).box(0, 5, 0, 0.18, 1.5, 0.18, oak(C.beam));
      p.at(s * 14.06, 0, t * 15.925).box(0, 5.5, 0, 3.4, 0.9, 0.14, oak(C.plank));
      arch(p, s * 38.75, t * 22.1, Math.PI / 2, 2.6, 3.2, 1.1, 5.7, 1, teamAt(s));
      for (const x of [38.13, 39.37]) { // half sunk into the pillars
        p.at(s * x, 0, t * 1.5).rod([0, 0.25, 0], [0, 3.3, 0], 0.13, 0.13, 8, { color: C.bone, ink: false });
        for (const [y, h] of [[0, 0.3], [3.1, 0.35]]) for (const q of [-0.13, 0.13]) p.rod([0, y, q], [0, y + h, q], 0.16, 0.16, 7, stone(C.bone));
      }
    }
    p.at(s * 38.75, 0, 0, Math.PI / 2).box(0, 4.3, 0, 2.7, 1.4, 1, brick(C.stone)).box(0, 5.7, 0, 3.2, 0.3, 1.22, stone(C.light));
  }
}

// Round towers outside the walls: red roofs at the Red end, blue at the Blue end. Nobody gets there.
function turrets(p) {
  for (const [x, z, r, h, roof, flag] of [[47.4, 34.6, 2.7, 10.5, ROOF[1], TEAMS[1]], [47.4, -34.6, 2.7, 12, ROOF[1], TEAMS[1]], [-47.4, 34.6, 2.7, 12, ROOF[0], TEAMS[0]], [-47.4, -34.6, 2.7, 10.5, ROOF[0], TEAMS[0]],
    [21, 35.6, 2, 9.5, 0x6e5a94, C.gold], [-19, 35.8, 2.2, 11, 0x6e5a94, C.gold], [24, -35.8, 2.2, 10.5, 0x6e5a94, C.gold], [-25, -35.6, 2, 9.5, 0x6e5a94, C.gold]]) {
    const t = new Pile(x | 0), n = 10, way = Math.atan2(-x, -z);
    t.rod([0, 3, 0], [0, h, 0], r, r * 0.92, n, brick(C.stone, { ink: false }), false).rod([0, h - 0.5, 0], [0, h, 0], r * 0.95, r * 1.2, n, stone(C.dark, { ink: false }), false).rod([0, h, 0], [0, h + 0.9, 0], r * 1.2, r * 1.2, n, stone(C.light, { ink: false }));
    t.rod([0, h + 0.9, 0], [0, h + 0.9 + r * 2.5, 0], r * 1.36, 0, n, { color: roof, layer: LAYER.shingle, ink: false });
    t.outline(0.07).rod([0, h + r * 2.5, 0], [0, h + r * 2.5 + 2.6, 0], 0.06, 0.05, 4, oak(C.beam));
    const f = h + r * 2.5 + 2.5, look = { color: flag };
    t.face([[0, f - 1, 0], [1.6, f - 0.5, 0], [0, f, 0]], look).face([[1.6, f - 0.5, 0], [0, f - 1, 0], [0, f, 0]], look);
    for (const [a, y] of [[-0.5, h - 2.6], [0.35, h - 1.9]]) { // lit windows facing in
      t.at(0, 0, 0, way + a).box(0, y, r * 0.9, 0.75, 1.3, 0.2, stone(C.dark), 'xXyYZ').box(0, y + 0.12, r * 0.9 + 0.02, 0.45, 1.06, 0.2, { color: 0xffb84a, glow: 1.7 }, 'Z').at();
    }
    p.at(x, 0, z).add(t);
  }
}

const LOOKS = {
  rim: (p, b) => wall(p, b, { every: 9, color: 0x776e88 }),
  front: (p, b) => wall(p, b, { every: 7, band: TEAMS[teamAt(b.x)] }),
  bay: (p, b) => wall(p, b, { every: 9, band: TEAMS[teamAt(b.x)] }),
  lane: (p, b) => wall(p, b),
  post: (p, b) => p.at(b.x, 0, b.z).box(0, 0, 0, b.w, b.h, b.d, brick(C.stone, { ink: true }), 'xXzZ').box(0, 0, 0, b.w + 0.1, 0.3, b.d + 0.1, stone(C.dark)),
  stack: (p, b) => crates(p, b, 1.25),
  crates, barricade, tomb, palisade, keep, barn, roof, platform, column, bridge,
};

let monument;
export function buildScenery(scene, list, ramps, deck) {
  const boxes = list.map(([x, z, w, d, h, look, y = 0]) => ({ x, z, w, d, h, look, y })), p = new Pile(11), still = comicMaterial();
  for (const b of boxes) LOOKS[b.look](p, b);
  for (const r of ramps) slope(p, r, deck);
  p.at(0, 0, -15.425).box(0, 3.15, 0.14, 5.6, 1.15, 0.1, oak(C.plank)); // the warehouse's name board, over the middle
  gates(p);
  turrets(p);

  // The giant skull on the column. It turns to look at you (updateScenery), so everybody sees its face.
  const giant = new Pile();
  giant.at(0, 0, 0, 0, 0.12, 0, 8).add(skull(0xe3d5bb, [0xff3b40, C.ink]));
  giant.at(0.5, 2.15, 0.1, 0, 0.02, -0.2, 1.75).add(crown());
  monument = new Mesh(giant.geometry(), still);
  monument.position.set(0, 12.45, 0);
  scene.add(monument);

  scene.add(new Mesh(p.geometry(), still));
  buildGround(scene, list, LANTERNS.map(([x, , z, way]) => [x + Math.sin(way), z + Math.cos(way)]));
  buildDecor(scene, still, list);
}

export function updateScenery(now, dt) {
  tickShapes(now);
  tickDecor(now);
  const want = Math.atan2(eye.x, eye.z), off = Math.atan2(Math.sin(want - monument.rotation.y), Math.cos(want - monument.rotation.y));
  monument.rotation.y += off * Math.min(1, 1.5 * dt);
}
