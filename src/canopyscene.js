import {
  Mesh, InstancedMesh, Matrix4, Quaternion, Euler, Vector3, Color, BufferGeometry, Float32BufferAttribute, SphereGeometry, Group,
  MeshBasicMaterial, CanvasTexture, RepeatWrapping, SRGBColorSpace, BackSide, DoubleSide, Fog, HemisphereLight, DirectionalLight, Sprite, SpriteMaterial,
} from 'three';
import { Pile, comicMaterial, tickShapes } from './shapes.js';
import { LAYER, dice } from './paint.js';
import { skull, skullBoard, banner, barrel, bones, rope, lantern } from './props.js';
import { BOXES, SLOPES, HOLES, CHANNELS, TUNNELS, WATER, FLOOR, DECK, BED, POOL } from './canopy.js';
import { spray } from './effects.js';
import { eye } from './player.js';

// The Lost Canopy, dressed: an abandoned jungle fortress taken back by the jungle. canopy.js has where everything is
// (world.js builds what you bump into from the same numbers, and nothing here changes it). Every box is drawn as its
// look says, inside its own outline, so what you see is what stops you; what has no box (plants, vines, roots,
// torches, banners, carvings) is flat against a wall, low enough to step over, or overhead, out of everyone's way.
// The two halves mirror each other, as the layout does: decorations are placed on the east half (on paper, as
// canopy.js writes it) and copied to the west. Only the stone differs: the west is the ruined fortress (old sandstone,
// torches), the east the waterfall caves (wet rock, lanterns).
// Drawn in 16 pieces (4 x 4 across the map), so what is behind you is skipped; plants are one instanced mesh each.
const P = {
  darkStone: 0x454b50, stone: 0x69736f, lightStone: 0xa0a58b, moss: 0x728c43, grassTop: 0x5c9a46,
  sand: 0xc2a77a, sandDark: 0x95805c, sandLight: 0xd8c39a,   // the western ruins: old sandstone
  rock: 0x5f6b6c, rockLight: 0x80908b, rockDark: 0x414c52,  // the eastern caves: cool, wet-looking rock
  aqua: 0x93a8a0, aquaDark: 0x6d8079,                       // the aqueduct (under the ground everything is drawn darker: shapes.js)
  darkGreen: 0x245b38, green: 0x4f9a47, leaf: 0x83c94e, pale: 0xb1dd68, jungle: 0x2f7a3f,
  darkWood: 0x70462f, wood: 0xa96b3f, lightWood: 0xc89059, redWood: 0x9a5a3c, greyWood: 0x8f7c66, bark: 0x6e4c36, barkDark: 0x523829,
  thatch: 0xd6ae5f, thatchDark: 0xa98443,
  red: 0xe83245, blue: 0x3979e8, ink: 0x17141d, bone: 0xe8dcc0, flame: 0xffb84a, gold: 0xffc21a, goldDark: 0xc9951c, bronze: 0xa8742e,
  glowCyan: 0x5ef2d6, glowViolet: 0xc193ff,
};
const SUN = new Vector3(0.2, 0.85, -0.45).normalize();
export const DAY = { moon: SUN, shade: new Vector3(0.6, 0.66, 0.66), sun: new Vector3(0.68, 0.64, 0.52) }; // bright day (shapes.js: setLight; world.js)
const MX = 130, MZ = 100;
const DEEP = { glow: 1.4 }; // under the ground: a little light of its own, so the aqueduct stays easy to see in
const rock = (color, more) => ({ color, layer: LAYER.rock, vary: 0.08, ...more });
const brick = (color, more) => ({ color, layer: LAYER.brick, vary: 0.05, ...more });
const oak = (color, more) => ({ color, layer: LAYER.wood, vary: 0.1, ...more });
const plain = (color, more) => ({ color, vary: 0.07, ...more });
const team = x => (x < 0 ? P.red : P.blue); // Red's end is the west
const sideOf = x => (x < 0 ? -1 : 1);

// On paper (north = +z) as canopy.js, the east half: [x, z, a (the way it faces: 0 north, π/2 east), ...]. Copied
// mirrored to the west, then turned over onto the world (north is -z there), a becoming the yaw that faces that way.
const both = list => list.flatMap(([x, z, a = 0, ...r]) => (x ? [[x, z, a, ...r], [-x, z, -a, ...r]] : [[x, z, a, ...r]]))
  .map(([x, z, a, ...r]) => [x, -z, Math.PI - a, ...r]);
// [x0, z0, x1, z1, ...] on paper: the east half's copied mirrored (those starting at x < 0 cross the middle), to the world
const rects = list => list.flatMap(([x0, z0, x1, z1, ...r]) => (x0 >= 0 ? [[x0, z0, x1, z1, ...r], [-x1, z0, -x0, z1, ...r]] : [[x0, z0, x1, z1, ...r]]))
  .map(([x0, z0, x1, z1, ...r]) => [x0, -z1, x1, -z0, ...r]);
// [x, y, z, yaw, ...] in the world, the east half: with their mirror images
const twin = list => list.flatMap(([x, y, z, a = 0, ...r]) => (Math.abs(x) > 0.3 ? [[x, y, z, a, ...r], [-x, y, z, -a, ...r]] : []));

// ---------- what is where ----------
const SOLID = BOXES.filter(b => b[5] !== 'land');
const SLABS = BOXES.filter(b => b[5] === 'slab'), ROOFED = BOXES.filter(b => b[5] === 'caveroof');
const inside = ([bx, bz, w, d], x, z, pad = 0) => Math.abs(x - bx) < w / 2 + pad && Math.abs(z - bz) < d / 2 + pad;
// Boxes sorted by where they are, in 10 m squares (each holding every box within 1 m of it): asking what is at a spot
// looks at the few boxes near it, not at all 600.
function byPlace(list, rect) {
  const m = new Map(), key = (i, k) => i * 1000 + k;
  for (const b of list) {
    const [x0, z0, x1, z1] = rect(b);
    for (let i = Math.floor((x0 - 1) / 10); i <= Math.floor((x1 + 1) / 10); i++) for (let k = Math.floor((z0 - 1) / 10); k <= Math.floor((z1 + 1) / 10); k++) {
      if (!m.has(key(i, k))) m.set(key(i, k), []);
      m.get(key(i, k)).push(b);
    }
  }
  return (x, z) => m.get(key(Math.floor(x / 10), Math.floor(z / 10))) ?? [];
}
const outline = ([x, z, w, d]) => [x - w / 2, z - d / 2, x + w / 2, z + d / 2];
const HOLES_AT = byPlace(HOLES, h => h), SLABS_AT = byPlace(SLABS, outline), SOLID_AT = byPlace(SOLID, outline);
const holeFloor = (x, z) => HOLES_AT(x, z).reduce((f, [x0, z0, x1, z1, b]) => (x > x0 && x < x1 && z > z0 && z < z1 ? Math.min(f, b) : f), 0);
const underSlab = (x, z) => SLABS_AT(x, z).some(b => inside(b, x, z));
const ground0 = (x, z) => { const f = holeFloor(x, z); return f === 0 || (f === FLOOR && underSlab(x, z)); }; // the ground is at y = 0 here
const solidAt = (x, y, z) => SOLID_AT(x, z).some(([bx, bz, w, d, h, , b = 0]) => y > b && y < b + h && Math.abs(x - bx) < w / 2 && Math.abs(z - bz) < d / 2);
const roofed = (x, z, y) => SOLID.some(([bx, bz, w, d, , , b = 0]) => b >= y && Math.abs(x - bx) < w / 2 && Math.abs(z - bz) < d / 2);
const TEMPLE = (x, z) => Math.abs(x) < 34.6 && z > -44.6 && z < 14.6; // inside the temple's outer walls (world)
const caveAt = (x, z) => ROOFED.some(b => inside(b, x, z, 0.6));

// The map in 16 pieces, each one mesh.
const piles = new Map();
function chunk(x, z) {
  const k = Math.min(3, Math.max(0, Math.floor((x + MX) / 65))) * 4 + Math.min(3, Math.max(0, Math.floor((z + MZ) / 50)));
  if (!piles.has(k)) piles.set(k, new Pile(100 + k));
  return piles.get(k).at();
}
// Pile.add (a model copied in where p.at() put it), without making a vector for each corner: copying the small
// models in was a fifth of building the map.
function paste(p, model) {
  const e = p.matrix.elements, s = Math.hypot(e[0], e[1], e[2]) || 1, first = p.position.length / 3, to = p.position, tn = p.normal, from = model.position, n = model.normal;
  for (let i = 0; i < from.length; i += 3) {
    const x = from[i], y = from[i + 1], z = from[i + 2], a = n[i] / s, b = n[i + 1] / s, c = n[i + 2] / s;
    to.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    tn.push(e[0] * a + e[4] * b + e[8] * c, e[1] * a + e[5] * b + e[9] * c, e[2] * a + e[6] * b + e[10] * c);
  }
  for (const k of ['color', 'pattern', 'rim']) { const t = p[k], f = model[k]; for (let i = 0; i < f.length; i++) t.push(f[i]); }
  const ix = p.index, fi = model.index;
  for (let i = 0; i < fi.length; i++) ix.push(first + fi[i]);
  return p;
}
// A model built once, copied in at (x, y, z), turned to yaw.
const put = (model, x, y, z, yaw = 0, scale = 1) => { paste(chunk(x, z).at(x, y, z, yaw, 0, 0, scale), model).at(); };
// One flat face lying down, turned to face up.
function up(p, corners, look) {
  const [a, b, c] = corners, n = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  p.face(n < 0 ? [...corners].reverse() : corners, look);
}
// A face standing on the line `fixed` (x if nx, else z), from `from` to `to` along it, y0 to y1 high, facing (nx, nz).
function wall(p, nx, nz, fixed, from, to, y0, y1, look) {
  const mid = (from + to) / 2, len = to - from;
  if (nx) p.box(fixed - nx * 0.0005, y0, mid, 0.001, y1 - y0, len, look, nx > 0 ? 'X' : 'x');
  else p.box(mid, y0, fixed - nz * 0.0005, len, y1 - y0, 0.001, look, nz > 0 ? 'Z' : 'z');
}

// ---------- small models, built once ----------
function sconce() { // a torch on a wall bracket; the flame 2.5 to 3 m up
  const p = new Pile(61);
  p.box(0, 1.9, 0.04, 0.18, 0.36, 0.08, plain(P.darkStone));
  p.rod([0, 2.0, 0.06], [0, 2.3, 0.3], 0.04, 0.04, 4, plain(P.ink));
  p.rod([0, 2.1, 0.3], [0, 2.45, 0.3], 0.05, 0.05, 5, oak(P.darkWood));
  p.rod([0, 2.4, 0.3], [0, 2.56, 0.3], 0.07, 0.14, 6, plain(P.darkStone));
  p.rod([0, 2.55, 0.3], [0, 3.0, 0.3], 0.13, 0, 5, plain(P.flame, { glow: 2.1, ink: false }));
  p.rod([0, 2.55, 0.3], [0, 2.8, 0.3], 0.08, 0, 5, plain(0xfff1a0, { glow: 2.4, ink: false }));
  return p;
}
function hangLamp() { // a lantern hanging from (0, 0, 0) on a chain
  const p = new Pile(63), iron = plain(0x3a3447);
  for (let i = 0; i < 4; i++) p.box(0, -0.15 * (i + 1), 0, i % 2 ? 0.05 : 0.02, 0.15, i % 2 ? 0.02 : 0.05, { color: 0x4a4459 }, 'xXzZ');
  p.rod([0, -0.6, 0], [0, -0.74, 0], 0.06, 0.22, 4, iron);
  p.box(0, -1.14, 0, 0.26, 0.4, 0.26, plain(P.flame, { ink: false, glow: 2.2 }), 'xXzZ');
  for (const x of [-0.13, 0.13]) for (const z of [-0.13, 0.13]) p.box(x, -1.14, z, 0.035, 0.4, 0.035, plain(P.ink, { ink: false }), 'xXzZ');
  p.box(0, -1.22, 0, 0.32, 0.08, 0.32, iron);
  return p;
}
function brazier() { // a fire bowl on top of a tall pillar
  const p = new Pile(65);
  p.rod([0, 0, 0], [0, 0.25, 0], 0.32, 0.24, 8, plain(P.darkStone));
  p.rod([0, 0.25, 0], [0, 0.6, 0], 0.24, 0.52, 8, plain(P.bronze));
  p.rod([0, 0.55, 0], [0, 1.4, 0], 0.42, 0, 6, plain(P.flame, { glow: 2, ink: false }));
  p.rod([0, 0.55, 0], [0, 1.08, 0], 0.26, 0, 6, plain(0xfff1a0, { glow: 2.4, ink: false }));
  return p;
}
function vase() { // a pot, and the shards of another
  const p = new Pile(37), look = plain(0xb8653a, { vary: 0.15 }), ring = [[0, 0.12], [0.12, 0.2], [0.32, 0.24], [0.5, 0.16], [0.58, 0.09], [0.66, 0.11]];
  for (let i = 1; i < ring.length; i++) p.rod([0, ring[i - 1][0], 0], [0, ring[i][0], 0], ring[i - 1][1], ring[i][1], 7, look, false);
  p.outline(0.015);
  for (const [x, z, t] of [[0.42, 0.1, 0.3], [0.3, -0.32, 1.9], [-0.38, 0.26, 4]]) p.at(x, 0.03, z, t, -1.45).slab([[-0.1, -0.06], [0.11, -0.05], [0.07, 0.09], [-0.06, 0.08]], 0.02, plain(0xa8582f));
  return p.at();
}
function camp() { // a cold fire ring, two logs and a bedroll, 2.8 x 3 m, 0.45 m high
  const p = new Pile(43);
  for (let i = 0; i < 8; i++) { const t = i / 8 * 2 * Math.PI; p.box(Math.cos(t) * 0.62, 0, Math.sin(t) * 0.62, 0.3, 0.22, 0.3, rock(P.stone)); }
  p.box(0, 0, 0, 0.9, 0.04, 0.9, plain(0x3a2a22, { ink: false }), 'Y').rod([-0.3, 0.1, 0], [0.3, 0.15, 0.1], 0.07, 0.07, 5, oak(P.darkWood)).rod([0, 0.1, -0.3], [0.1, 0.15, 0.3], 0.07, 0.07, 5, oak(P.darkWood));
  p.rod([0, 0.12, 0], [0, 0.55, 0], 0.22, 0, 5, plain(P.flame, { glow: 2, ink: false })).rod([0, 0.12, 0], [0, 0.36, 0], 0.13, 0, 5, plain(0xfff1a0, { glow: 2.3, ink: false }));
  for (const s of [-1, 1]) p.rod([s * 1.18, 0.22, 0.75], [s * 1.18, 0.22, -0.75], 0.21, 0.21, 7, oak(P.wood));
  p.box(0.2, 0, -1.25, 1.8, 0.06, 0.7, plain(0x7a4b6b, { ink: false }), 'xXzZY');
  return p;
}
function lowSkull() { // a small skull, cheap enough to scatter (about 60 triangles): a round head, a jaw, its face
  const p = new Pile(73), bone = plain(P.bone, { vary: 0.05 });
  p.rod([0, 0.08, -0.03], [0, 0.3, -0.03], 0.14, 0.1, 6, bone);
  p.box(0, 0.01, 0.02, 0.16, 0.09, 0.15, bone);
  skullBoard(p, 0, 0.17, 0.11, 0.125, 0.02, P.bone, P.ink, 1);
  return p;
}
function sign() {
  const p = new Pile(45);
  p.rod([0, 0, 0], [0, 1.45, 0], 0.06, 0.06, 5, oak(P.darkWood)).box(0, 1.02, 0.08, 0.9, 0.42, 0.06, oak(P.lightWood));
  p.at(0, 1.23, 0.12).slab([[-0.28, -0.09], [0.12, -0.09], [0.12, -0.16], [0.32, 0], [0.12, 0.16], [0.12, 0.09], [-0.28, 0.09]], 0.02, plain(P.darkWood, { ink: false }));
  return p.at();
}

// ---------- the boxes, each drawn as its look ----------
let BARREL, BRAZIER, STATUE, LOW_Y, SKULL_H, SKULL_W; // built once a build; the skull's lowest point, height and width
const LOOKS = {
  land() {}, // its top is the painted ground; its sides are drawn where they show (sides())
  slab(p, { x, z, w, d, h, y }) { // the aqueduct's roof: its top is the ground, from below a vault
    p.box(x, y, z, w, h, d, brick(P.aqua, DEEP), 'xXzZ');
    p.box(x, y, z, w, h, d, brick(P.aquaDark, DEEP), 'y');
  },
  cliff(p, { x, z, w, d, h, y }) {
    const top = y + h;
    p.box(x, y, z, w, h, d, rock(P.rock), 'xXzZ');
    for (let k = 1; k * 2.3 < h - 1; k++) p.box(x, y + k * 2.3 - 0.2, z, w + 0.14, 0.34, d + 0.14, rock(k % 2 ? P.rockDark : P.rockLight, { ink: false }), 'xXzZ');
    p.box(x, top - 0.4, z, w + 0.3, 0.4, d + 0.3, plain(P.moss), 'xXzZY');
  },
  basewall(p, { x, z, w, d, h }) {
    p.box(x, 0, z, w, h, d, brick(P.stone), 'xXzZ');
    p.box(x, h - 1.4, z, w + 0.1, 0.4, d + 0.1, plain(team(x)), 'xXzZ');
    p.box(x, h, z, w + 0.2, 0.3, d + 0.2, rock(P.lightStone));
    const long = Math.max(w, d), n = Math.max(1, Math.round(long / 1.6));
    for (let i = 0; i < n; i++) {
      const t = -long / 2 + (i + 0.5) * long / n;
      if (w > d) p.box(x + t, h + 0.3, z, long / n * 0.55, 0.55, d + 0.1, rock(P.stone)); else p.box(x, h + 0.3, z + t, w + 0.1, 0.55, long / n * 0.55, rock(P.stone));
    }
    p.box(x, 0, z, w + 0.04, 0.45, d + 0.04, plain(P.moss, { ink: false }), 'xXzZ');
  },
  ruin(p, { x, z, w, d, h, y }) {
    const west = x < 0, sx = sideOf(x), r = dice(Math.round(Math.abs(x) * 7 + z * 13) + 999), long = w > d, n = Math.max(1, Math.round((long ? w : d) / 1.2));
    p.box(x, y, z, w, h, d, brick(west ? P.sand : P.lightStone, y < -1 ? DEEP : {}), 'xXzZY');
    for (let i = 0; i < n; i++) { // loose capstones on top
      if (r() < 0.45) continue;
      const t = ((i + 0.5) / n - 0.5) * (long ? sx : 1), k = 0.15 + r() * 0.3;
      p.box(x + (long ? t * w : 0), y + h, z + (long ? 0 : t * d), long ? w / n * 0.8 : d + 0.05, k, long ? d + 0.05 : d / n * 0.8, rock(r() < 0.5 ? (west ? P.sandDark : P.stone) : (west ? P.sandLight : P.lightStone)));
    }
    p.box(x, y, z, w + 0.04, 0.45, d + 0.04, plain(P.moss, { ink: false }), 'xXzZ');
    if (Math.max(w, d) >= 5 && r() < 0.6) { // a carved skull on one of its long faces
      const side = r() < 0.5 ? -1 : 1, off = (r() - 0.5) * 0.5;
      if (long) p.at(x + off * w * sx, 0, z + side * d / 2, side > 0 ? 0 : Math.PI); else p.at(x + side * sx * w / 2, 0, z + off * d, side * sx * Math.PI / 2);
      skullBoard(p, 0, y + h * 0.55, 0, 0.42, 0.06, west ? P.sandLight : P.lightStone, P.darkStone, 1);
      p.at();
    }
  },
  hut(p, { x, z, w, d, h }) {
    const s = sideOf(x);
    p.box(x, 0, z, w, h, d, brick(P.lightStone), 'xXzZ');
    p.box(x, h, z, w + 0.6, 0.3, d + 0.6, oak(P.darkWood));
    p.box(x, h + 0.3, z, w, 0.9, d, plain(team(x)), 'xXzZY'); // a cloth roof in the team's colour
    p.at(x - s * (w / 2 + 0.02), 0, z, -s * Math.PI / 2);
    skullBoard(p, 0, 2.3, 0, 1.4, 0.15, P.bone, team(x), 1.5);
    p.at();
  },
  crate(p, { x, z, w, h, y }) { // a stack of crates, one big crate or a barrel, filling the box
    const look = { color: P.wood, layer: LAYER.crate, vary: 0.08 }, kind = Math.round(Math.abs(x) * 3 + Math.abs(z) * 5) % 3;
    if (kind === 2 && h < 1.5) return void paste(p.at(x, y, z, Math.abs(x), 0, 0, Math.min(h / 1.05, w / 0.9)), BARREL).at();
    const n = kind === 1 ? 1 : Math.max(1, Math.round(h / w));
    for (let k = 0; k < n; k++) p.at(x, y + k * h / n, z, k * 0.25 * sideOf(x)).box(0, 0, 0, w, h / n, w, look);
    p.at();
  },
  temple(p, { x, z, w, d, h, y }) {
    const top = y + h;
    p.box(x, y, z, w, h, d, brick(P.stone), y > 0.01 ? 'xXzZy' : 'xXzZ');
    p.box(x, top - 0.35, z, w + 0.16, 0.35, d + 0.16, rock(P.lightStone), 'xXzZY');
    p.box(x, top - 0.47, z, w + 0.2, 0.12, d + 0.2, plain(P.moss, { ink: false }), 'xXzZ');
    if (y < 0.01) p.box(x, 0, z, w + 0.06, 0.6, d + 0.06, plain(P.moss, { ink: false }), 'xXzZ');
  },
  lintel(p, { x, z, w, d, h, y }) {
    p.box(x, y, z, w, h, d, brick(P.lightStone));
    p.box(x, y, z, w + 0.12, 0.32, d + 0.12, rock(P.stone), 'xXzZy');
    if (h < 1.5) return;
    const s = Math.min(0.7, h * 0.22), cy = y + 0.32 + s + 0.18;
    for (const side of [-1, 1]) { // a skull over the door, both ways
      if (w > d) p.at(x, 0, z + side * d / 2, side > 0 ? 0 : Math.PI); else p.at(x + side * w / 2, 0, z, side * Math.PI / 2);
      skullBoard(p, 0, cy, 0, s, 0.08, P.bone, P.ink, 1);
    }
    p.at();
  },
  roof(p, { x, z, w, d, h, y }) {
    p.box(x, y, z, w, h, d, rock(P.stone), 'xXzZY');
    p.box(x, y, z, w, h, d, brick(P.darkStone), 'y'); // the ceiling
    p.box(x, y + h, z, w - 0.6, 0.2, d - 0.6, plain(P.moss), 'xXzZY');
  },
  pillar(p, { x, z, w, h, y }) {
    const top = y + h, west = x < 0, deep = y < -1, cave = caveAt(x, z), more = deep ? DEEP : {};
    if (cave && !west) { // in the eastern caves: a column of rough rock
      const q = dice(Math.round(Math.abs(x) * 11 + Math.abs(z) * 7));
      for (let yy = y, k = 0; yy < top - 0.01; k++) {
        const t = Math.min(top, yy + 0.9 + q() * 0.8), s = w + 0.15 - q() * 0.2;
        p.box(x + (q() - 0.5) * 0.12, yy, z + (q() - 0.5) * 0.12, s, t - yy, s, rock(k % 2 ? P.rock : P.rockLight));
        yy = t;
      }
      return void p.box(x, y, z, w + 0.2, 0.5, w + 0.2, plain(P.moss, { ink: false }), 'xXzZ');
    }
    const r = w * 0.56, whole = h > 2, col = deep ? P.aqua : (west && !TEMPLE(x, z)) ? P.sand : P.lightStone;
    p.box(x, y, z, w + 0.3, 0.35, w + 0.3, rock(P.darkStone, more));
    p.rod([x, y + 0.35, z], [x, top - (whole ? 0.35 : 0), z], r, r * 0.94, 8, rock(col, more));
    if (whole) p.box(x, top - 0.35, z, w + 0.35, 0.35, w + 0.35, rock(P.stone, more));
    else for (const [dx, dz, k] of [[-0.15, 0.1, 0.25], [0.18, -0.12, 0.12]]) p.box(x + dx, top, z + dz, 0.4, k, 0.35, rock(col));
    p.box(x, y + 0.35, z, w + 0.05, 0.25, w + 0.05, plain(P.moss, { ink: false, ...more }), 'xXzZ');
    if (h >= 8) for (let k = 0; k < 4; k++) { p.at(x, 0, z, k * Math.PI / 2); skullBoard(p, 0, y + h * 0.62, r - 0.04, 0.34, 0.06, P.bone, P.ink, 1); } // a band of skulls, high up
    p.at();
    if (h >= 4 && Math.abs(y) < 0.01 && !cave && !TEMPLE(x, z)) paste(p.at(x, top, z), BRAZIER).at(); // a fire on top, out of reach
  },
  post(p, { x, z, w, h, y }) {
    p.box(x, y, z, w + 0.2, 0.3, w + 0.2, rock(P.stone));
    p.rod([x, y + 0.3, z], [x, y + h - 0.3, z], w * 0.5, w * 0.46, 8, rock(P.lightStone));
    p.box(x, y + h - 0.3, z, w + 0.25, 0.3, w + 0.25, rock(P.stone));
  },
  rail(p, { x, z, w, d, h, y }) {
    if (TEMPLE(x, z)) { // a stone parapet
      p.box(x, y, z, w, h - 0.15, d, brick(P.lightStone));
      p.box(x, y + h - 0.15, z, w + 0.1, 0.15, d + 0.1, rock(P.stone));
      return void p.box(x, y, z, w + 0.06, 0.18, d + 0.06, rock(P.stone), 'xXzZY');
    }
    p.box(x, y, z, w, h - 0.1, d, oak(P.greyWood)); // a plank fence
    p.box(x, y + h - 0.1, z, w + 0.06, 0.1, d + 0.06, oak(P.darkWood));
  },
  block(p, { x, z, w, d, h, y }) {
    const deep = y < -1, more = deep ? DEEP : {};
    p.box(x, y, z, w, h - 0.15, d, rock(deep ? P.aqua : P.stone, more));
    p.box(x, y + h - 0.15, z, w + 0.06, 0.15, d + 0.06, plain(P.moss, more));
  },
  terrace(p, { x, z, w, d, h }) {
    p.box(x, 0, z, w, h - 0.25, d, brick(P.stone), 'xXzZ');
    p.box(x, h - 0.25, z, w + 0.1, 0.25, d + 0.1, rock(P.lightStone));
    p.box(x, 0, z, w + 0.06, 0.6, d + 0.06, plain(P.moss, { ink: false }), 'xXzZ');
    for (const s of [-1, 1]) { p.at(x + s * w / 2, 0, z, s * Math.PI / 2); skullBoard(p, 0, 2.1, 0, 0.75, 0.1, P.lightStone, P.darkStone, 1); }
    p.at();
  },
  stonebridge(p, { x, z, w, d, h, y }) {
    p.box(x, y, z, w, h, d, brick(P.lightStone));
    p.box(x, y + h - 0.08, z, w + 0.1, 0.08, d, plain(P.moss, { ink: false }), 'xX');
    for (let t = z - d / 2 + 1; t < z + d / 2 - 0.5; t += 2) for (const s of [-1, 1]) p.box(x + s * (w / 2 + 0.1), y - 0.45, t, 0.2, 0.45, 0.35, rock(P.stone)); // corbels
  },
  statue(p, { x, z, w, d, h, y }) {
    const plinth = Math.min(1.1, h * 0.42), s = Math.min((h - plinth) / SKULL_H, w * 0.92 / SKULL_W);
    p.box(x, y, z, w, plinth - 0.2, d, brick(P.stone));
    p.box(x, y + plinth - 0.2, z, w + 0.12, 0.2, d + 0.12, rock(P.lightStone));
    p.box(x, y, z, w + 0.06, 0.5, d + 0.06, plain(P.moss, { ink: false }), 'xXzZ');
    paste(p.at(x, y + plinth - LOW_Y * s, z, 0, 0, 0, s), STATUE).at(); // a skull guardian, looking south
  },
  dais(p, { x, z, w, d, h, y }) { // dark stone with gold edges, so the Golden Skull on it stands out
    p.box(x, y, z, w, h * 0.5, d, brick(P.darkStone));
    p.box(x, y + h * 0.5 - 0.03, z, w + 0.04, 0.06, d + 0.04, plain(P.gold, { ink: false, glow: 1.2 }), 'xXzZ');
    p.box(x, y + h * 0.5, z, w - 0.5, h * 0.5, d - 0.5, rock(0x343a40));
    p.box(x, y + h - 0.05, z, w - 0.46, 0.05, d - 0.46, plain(P.gold, { ink: false, glow: 1.2 }), 'xXzZ');
    for (let k = 0; k < 4; k++) { p.at(x, 0, z, k * Math.PI / 2); skullBoard(p, 0, y + 0.08, d / 2, 0.07, 0.02, P.gold, P.ink, 1.2); }
    p.at();
  },
  deck(p, b) { (TEMPLE(b.x, b.z) ? gallery : deck)(p, b); },
  plank(p, { x, z, w, d, h, y }) { // a treehouse's wall
    const q = dice(Math.round(Math.abs(x) * 7 + Math.abs(z) * 11)), tone = [P.wood, P.lightWood, P.redWood][Math.floor(q() * 3)];
    p.box(x, y, z, w, h, d, oak(tone));
    p.box(x, y + h - 0.2, z, w + 0.1, 0.2, d + 0.1, oak(P.darkWood));
    p.box(x, y, z, w + 0.1, 0.25, d + 0.1, oak(P.darkWood), 'xXzZ');
    if (Math.max(w, d) < 4) return;
    for (const side of [-1, 1]) { // a window, painted dark (the wall is solid), with a cross bar
      if (w > d) p.at(x, y, z + side * d / 2, side > 0 ? 0 : Math.PI); else p.at(x + side * w / 2, y, z, side * Math.PI / 2);
      p.box(0, 1.1, 0.005, 1.0, 0.8, 0.01, plain(0x241c18, { ink: false }), 'Z').box(0, 1.47, 0.02, 1.0, 0.07, 0.04, oak(P.darkWood), 'xXyYZ').box(0, 1.1, 0.02, 0.07, 0.8, 0.04, oak(P.darkWood), 'xXyYZ');
      p.box(0, 1.02, 0.03, 1.2, 0.08, 0.06, oak(P.darkWood), 'xXyYZ').box(0, 1.9, 0.03, 1.2, 0.08, 0.06, oak(P.darkWood), 'xXyYZ');
    }
    p.at();
  },
  thatch(p, { x, z, w, d, h, y }) { // a pitched straw roof on the treehouse
    const along = w > d, long = Math.max(w, d), wide = Math.min(w, d), rise = wide * 0.38, L = long / 2 + 0.25, H = wide / 2 + 0.35, y0 = y + h, top = y0 + rise;
    const straw = { color: P.thatch, layer: LAYER.shingle, vary: 0.08 }, under = plain(P.thatchDark, { ink: false });
    p.box(x, y, z, w, h, d, plain(P.thatchDark));
    p.at(x, 0, z, along ? 0 : Math.PI / 2);
    const s1 = [[L, y0, -H], [-L, y0, -H], [-L, top, 0], [L, top, 0]], s2 = [[-L, y0, H], [L, y0, H], [L, top, 0], [-L, top, 0]];
    p.face(s1, straw).face(s2, straw).face([...s1].reverse(), under).face([...s2].reverse(), under);
    p.face([[L, y0, H], [L, y0, -H], [L, top, 0]], plain(P.thatchDark)).face([[-L, y0, -H], [-L, y0, H], [-L, top, 0]], plain(P.thatchDark));
    p.rod([-L - 0.1, top + 0.02, 0], [L + 0.1, top + 0.02, 0], 0.12, 0.12, 6, oak(P.darkWood));
    p.at();
  },
  rope(p, b) { bridge(p, b); },
  trunk(p, b) { giantTree(p, b); },
  rock(p, { x, z, w, d, h, y }) {
    const sx = sideOf(x);
    p.box(x, y, z, w, h * 0.7, d, rock(P.rock));
    p.box(x + 0.1 * sx, y + h * 0.7, z - 0.05, w * 0.75, h * 0.3, d * 0.7, rock(P.rockLight));
    p.box(x + 0.1 * sx, y + h - 0.06, z - 0.05, w * 0.6, 0.08, d * 0.55, plain(P.moss, { ink: false }), 'Y');
  },
  cave(p, b) { (b.x < 0 ? masonry : crag)(p, b); },
  caveroof(p, { x, z, w, d, h, y }) {
    const west = x < 0;
    p.box(x, y, z, w, h, d, west ? brick(P.sand) : rock(P.rock), 'xXzZ');
    p.box(x, y, z, w, h, d, west ? brick(P.sandDark) : rock(P.rockDark), 'y'); // the ceiling
    p.box(x, y + h + 0.01, z, w, 0.001, d, plain(P.grassTop, { ink: false }), 'Y');
  },
  stone(p, { x, z, w, h, y }) {
    p.rod([x, y, z], [x, y + h, z], w * 0.55, w * 0.48, 7, rock(P.rockLight));
    p.rod([x, y + h - 0.02, z], [x, y + h + 0.02, z], w * 0.4, w * 0.3, 7, plain(P.moss, { ink: false }));
  },
  tower(p, { x, z, w, d, h, y }) {
    p.box(x, y, z, w, h - 0.3, d, brick(x < 0 ? P.sand : P.lightStone), 'xXzZ');
    p.box(x, y + h - 0.3, z, w + 0.3, 0.3, d + 0.3, oak(P.wood));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.box(x + a * (w / 2 - 0.12), y, z + b * (d / 2 - 0.12), 0.3, h - 0.3, 0.3, oak(P.darkWood), 'xXzZ');
    p.box(x, y, z, w + 0.06, 0.5, d + 0.06, plain(P.moss, { ink: false }), 'xXzZ');
  },
  barricade(p, { x, z, w, d, h, y }) {
    const along = w > d, long = Math.max(w, d), wide = Math.min(w, d), n = Math.max(2, Math.round(long / 0.5));
    for (let i = 0; i < n; i++) {
      const t = -long / 2 + (i + 0.5) * long / n, k = h - (i % 2) * 0.12, look = oak(i % 3 ? P.wood : P.lightWood);
      if (along) p.box(x + t, y, z, long / n * 0.92, k, wide, look); else p.box(x, y, z + t, wide, k, long / n * 0.92, look);
    }
    for (const s of [-1, 1]) for (const e of [-1, 1]) { // a cross of boards on both faces
      const a = along ? [x - e * long / 2 + e * 0.15, y + 0.2, z + s * (wide / 2 + 0.05)] : [x + s * (wide / 2 + 0.05), y + 0.2, z - e * long / 2 + e * 0.15];
      const b = along ? [x + e * long / 2 - e * 0.15, y + h - 0.25, z + s * (wide / 2 + 0.05)] : [x + s * (wide / 2 + 0.05), y + h - 0.25, z + e * long / 2 - e * 0.15];
      p.rod(a, b, 0.06, 0.06, 4, oak(P.darkWood));
    }
  },
  arch(p, { x, z, w, d, h, y }) { // a stone beam across the great cistern, on its pillar
    p.box(x, y, z, w, h, d, brick(P.lightStone));
    p.box(x, y - 0.35, z, w - 0.6, 0.35, d, brick(P.aqua, DEEP), 'xXzZy');
  },
};

// The western caves are the ruined fortress: big blocks of old sandstone, courses, a cornice, grass on top.
function masonry(p, { x, z, w, d, h, y }) {
  p.box(x, y, z, w, h, d, brick(P.sand), 'xXzZ');
  p.box(x, y, z, w + 0.12, 0.7, d + 0.12, brick(P.sandDark), 'xXzZY');
  for (let k = 1; k * 1.9 < h - 0.8; k++) p.box(x, y + k * 1.9, z, w + 0.06, 0.14, d + 0.06, rock(P.sandLight, { ink: false }), 'xXzZ');
  p.box(x, y + h - 0.3, z, w + 0.2, 0.3, d + 0.2, rock(P.sandLight), 'xXzZ');
  p.box(x, y + h + 0.01, z, w, 0.001, d, plain(P.grassTop, { ink: false }), 'Y');
  p.box(x, y, z, w + 0.16, 0.45, d + 0.16, plain(P.moss, { ink: false }), 'xXzZ');
}
// The eastern caves: layers of wet rock, a mossy lip, grass on top.
function crag(p, { x, z, w, d, h, y }) {
  const q = dice(Math.round(Math.abs(x) * 17 + Math.abs(z) * 5));
  p.box(x, y, z, w, h, d, rock(P.rock), 'xXzZ');
  for (let k = 1; k * 1.6 < h - 0.6; k++) p.box(x, y + k * 1.6 - 0.15, z, w + 0.12 + q() * 0.1, 0.3, d + 0.12 + q() * 0.1, rock(k % 2 ? P.rockDark : P.rockLight, { ink: false }), 'xXzZ');
  p.box(x, y + h - 0.3, z, w + 0.24, 0.3, d + 0.24, plain(P.moss), 'xXzZ');
  p.box(x, y + h + 0.01, z, w, 0.001, d, plain(P.grassTop, { ink: false }), 'Y');
  p.box(x, y, z, w + 0.1, 0.5, d + 0.1, plain(P.moss, { ink: false }), 'xXzZ');
}
// The chamber's gallery: a stone balcony on its posts, a gold edge facing the skull.
function gallery(p, { x, z, w, d, h, y }) {
  p.box(x, y, z, w, h, d, brick(P.lightStone));
  p.box(x, y - 0.25, z, w - 0.4, 0.25, d - 0.4, rock(P.stone), 'xXzZy');
  p.box(x, y + h - 0.06, z, w + 0.12, 0.06, d + 0.12, plain(P.gold, { ink: false }), 'xXzZ');
}
// A tree fort deck: planks across it on a dark frame, beams under it, braces from the giant trunk beside it.
function deck(p, { x, z, w, d, h, y }) {
  const q = dice(Math.round(Math.abs(x) * 13 + Math.abs(z) * 3)), tone = [P.wood, P.lightWood, P.redWood, P.greyWood][Math.floor(q() * 4)];
  const along = w > d, long = Math.max(w, d), wide = Math.min(w, d), n = Math.round(long / 0.45), top = y + h;
  p.box(x, y, z, w, h - 0.12, d, oak(P.darkWood));
  for (let i = 0; i < n; i++) {
    const t = -long / 2 + (i + 0.5) * long / n, look = oak(i % 4 === 1 ? P.lightWood : i % 7 === 3 ? P.darkWood : tone);
    if (along) p.box(x + t, top - 0.12, z, long / n - 0.05, 0.12, wide, look, 'xXzZY'); else p.box(x, top - 0.12, z + t, wide, 0.12, long / n - 0.05, look, 'xXzZY');
  }
  for (let t = -long / 2 + 0.3; t <= long / 2 - 0.2; t += 2.4) { // beams under it
    if (along) p.box(x + t, y - 0.3, z, 0.3, 0.3, wide - 0.2, oak(P.darkWood)); else p.box(x, y - 0.3, z + t, wide - 0.2, 0.3, 0.3, oak(P.darkWood));
  }
  const tree = BOXES.find(b => b[5] === 'trunk' && Math.abs(b[0] - x) < (w + b[2]) / 2 + 1 && Math.abs(b[1] - z) < (d + b[3]) / 2 + 1);
  if (tree) for (let k = 0; k < 4; k++) { // braces from the trunk to the deck's underside, well over everyone's head
    const t = k * Math.PI / 2 + 0.6, r = tree[2] * 0.42, a = [tree[0] + Math.cos(t) * r, y - 2.2, tree[1] + Math.sin(t) * r];
    const b = [Math.max(x - w / 2 + 0.3, Math.min(x + w / 2 - 0.3, tree[0] + Math.cos(t) * (r + 2))), y - 0.3, Math.max(z - d / 2 + 0.3, Math.min(z + d / 2 - 0.3, tree[1] + Math.sin(t) * (r + 2)))];
    p.rod(a, b, 0.14, 0.12, 5, oak(P.darkWood));
  }
}
// A rope bridge: planks across the way you walk, beams under the edges, posts at the ends and rope rails.
function bridge(p, { x, z, w, d, h, y }) {
  const along = w > d ? 'x' : 'z', long = Math.max(w, d), wide = Math.min(w, d), n = Math.round(long / 0.5);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n * long - long / 2;
    if (along === 'x') p.box(x + t, y + 0.05, z, long / n * 0.9, h - 0.05, wide, oak(i % 3 ? P.wood : P.lightWood));
    else p.box(x, y + 0.05, z + t, wide, h - 0.05, long / n * 0.9, oak(i % 3 ? P.wood : P.lightWood));
  }
  for (const s of [-1, 1]) {
    const off = s * (wide / 2 - 0.15);
    if (along === 'x') p.box(x, y - 0.2, z + off, long + 0.2, 0.3, 0.3, oak(P.darkWood)); else p.box(x + off, y - 0.2, z, 0.3, 0.3, long + 0.2, oak(P.darkWood));
    const ends = [-1, 1].map(e => (along === 'x' ? [x + e * long / 2, y + h, z + off] : [x + off, y + h, z + e * long / 2]));
    for (const [ex, ey, ez] of ends) p.rod([ex, ey, ez], [ex, ey + 1.1, ez], 0.09, 0.08, 5, oak(P.darkWood));
    rope(p, [ends[0][0], y + h + 1, ends[0][2]], [ends[1][0], y + h + 1, ends[1][2]], 0.25, 0.035, 8);
  }
}
// A giant jungle tree on its trunk's box: roots inside the box, branches from 9.5 m up, crowns (instanced) on them.
const CROWNS = [];
function giantTree(p, { x, z, w, h }) {
  const q = dice(Math.round(Math.abs(x) * 31 + Math.abs(z) * 17)), r = w * 0.5, sx = sideOf(x), bark = oak(q() < 0.5 ? P.bark : P.barkDark);
  p.rod([x, -0.3, z], [x, h * 0.55, z], r * 0.9, r * 0.66, 10, bark);
  p.rod([x, h * 0.55, z], [x, h + 1, z], r * 0.66, r * 0.42, 9, bark);
  for (let i = 0; i < 6; i++) {
    const t = i / 6 * 2 * Math.PI + q() * 0.4;
    p.rod([x + sx * Math.cos(t) * r * 0.5, 1.6 + q() * 1.2, z + Math.sin(t) * r * 0.5], [x + sx * Math.cos(t) * r * 0.97, 0, z + Math.sin(t) * r * 0.97], 0.3 + w * 0.06, 0.14, 5, bark);
  }
  const nb = 3 + Math.floor(q() * 3), from = Math.max(9.5, h * 0.62);
  for (let i = 0; i < nb; i++) {
    const t = i / nb * 2 * Math.PI + q(), len = 3 + w * 0.6 + q() * 2, a = [x, from + i * 0.6, z], b = [x + sx * Math.cos(t) * len, from + 2.5 + q() * 2.5 + i * 0.4, z + Math.sin(t) * len];
    p.rod(a, b, r * 0.3, r * 0.13, 6, bark);
    CROWNS.push([b[0], b[1] + 0.5, b[2], q() * 6.3, 2.4 + q() * 1.3 + w * 0.2]);
  }
  CROWNS.push([x, h + 2.2, z, q() * 6.3, 3.4 + w * 0.35]);
}

// Stairs over a ramp: steps whose fronts sit on the slope you really walk on. Wood in the tree fort and up the
// outpost's lookout, rock (or sandstone) up the cave blocks, the aqueduct's stone below ground, else temple stone.
function stairs([top, foot, across, width, axis = 'x', h = DECK, bottom = 0]) {
  const n = Math.max(2, Math.round(h / 0.25)), run = (foot - top) / n;
  const mx = axis === 'x' ? (top + foot) / 2 : across, mz = axis === 'x' ? across : (top + foot) / 2, deep = bottom < -1;
  const wood = !deep && (mz < -50 || (mz > 40 && Math.abs(mx) > 80)), cave = !deep && !wood && Math.abs(h - DECK) < 0.01 && bottom === 0;
  const tones = deep ? [P.aqua, P.aquaDark] : wood ? [P.wood, P.lightWood] : cave ? (mx < 0 ? [P.sand, P.sandLight] : [P.rock, P.rockLight]) : [P.stone, P.lightStone];
  const look = i => (wood ? oak(tones[i % 2]) : rock(tones[i % 2], deep ? DEEP : {}));
  const p = chunk(mx, mz);
  for (let i = 0; i < n; i++) {
    const from = foot - run * i, to = foot - run * (i + 1), mid = (from + to) / 2, len = Math.abs(run) + 0.02, tall = h * (i + 0.5) / n + 0.02;
    if (axis === 'x') p.box(mid, bottom - 0.02, across, len, tall, width, look(i), 'xXzZY');
    else p.box(across, bottom - 0.02, mid, width, tall, len, look(i), 'xXzZY');
  }
}

// ---------- the ground's sides: river banks, the aqueduct's walls, the sinkholes ----------
// Each side of a land box, cut where what lies beyond it changes: { nx, nz, fixed, from, to, f: the floor beyond, top }.
function sides() {
  const out = [];
  for (const [x, z, w, d, h, look, y] of BOXES) {
    if (look !== 'land') continue;
    const top = y + h, a = x - w / 2, A = x + w / 2, c = z - d / 2, C = z + d / 2;
    for (const [nx, nz, fixed, from, to] of [[-1, 0, a, c, C], [1, 0, A, c, C], [0, -1, c, a, A], [0, 1, C, a, A]]) {
      let run = null;
      for (let t = from; t < to - 1e-6; t += 0.5) {
        const m = Math.min(t + 0.25, to - 0.01), f = nx ? holeFloor(fixed + nx * 0.05, m) : holeFloor(m, fixed + nz * 0.05), seg = f < top - 0.01 ? f : null;
        if (run && run.f === seg) run.to = Math.min(t + 0.5, to);
        else { if (run && run.f !== null) out.push(run); run = { nx, nz, fixed, from: t, to: Math.min(t + 0.5, to), f: seg, top }; }
      }
      if (run && run.f !== null) out.push(run);
    }
  }
  return out;
}
const along = (s, t) => (s.nx ? [s.fixed, t] : [t, s.fixed]); // a point on side s, t along it
function drawSides(list) {
  for (const s of list) {
    const [mx, mz] = along(s, (s.from + s.to) / 2), p = chunk(mx, mz), go = (y0, y1, look) => wall(p, s.nx, s.nz, s.fixed, s.from, s.to, y0, y1, look);
    if (s.f === BED) { go(BED, -0.25, rock(P.rock)); go(-0.25, 0, plain(P.moss)); } // a river bank
    else if (s.top > -0.01) { go(FLOOR, FLOOR + 0.5, rock(P.aquaDark, DEEP)); go(FLOOR + 0.5, -0.3, brick(P.aqua, DEEP)); go(-0.3, 0, plain(P.moss)); } // the aqueduct's walls
    else go(FLOOR, s.top, rock(P.rockDark, DEEP)); // under the river, where it falls into the sinkhole
  }
}
// Each aqueduct floor: worn paving.
function floors() {
  for (const [x0, z0, x1, z1] of TUNNELS) up(chunk((x0 + x1) / 2, (z0 + z1) / 2), [[x0, FLOOR + 0.005, z0], [x1, FLOOR + 0.005, z0], [x1, FLOOR + 0.005, z1], [x0, FLOOR + 0.005, z1]], brick(P.aquaDark, { ink: false, glow: 1.5 }));
}

// ---------- the temple's dressing ----------
// Giant roots over the temple's outer walls, on paper: [x, z, the way out (nx, nz), the wall's height].
const ROOTS = [[14, -14.5, 0, -1, 7], [27, -14.5, 0, -1, 7], [34.5, -8, 1, 0, 7], [34.5, 10, 1, 0, 8.5], [34.5, 22, 1, 0, 8.5], [20, 44.5, 0, 1, 7], [30, 44.5, 0, 1, 7], [34.5, 40, 1, 0, 7]]
  .flatMap(([x, z, nx, nz, h]) => [[x, -z, nx, -nz, h], [-x, -z, -nx, -nz, h]]);
function temple() {
  // over the main gate: a stepped crest with the giant skull, its eyes gold
  const g = chunk(0, 14);
  for (const [y, w, hh] of [[8, 8, 1.2], [9.2, 6, 1.2], [10.4, 4.2, 1.8]]) g.box(0, y, 14, w, hh, 1, brick(P.lightStone)).box(0, y + hh - 0.15, 14, w + 0.15, 0.15, 1.12, rock(P.stone));
  g.at(0, 0, 14.5, 0);
  skullBoard(g, 0, 10.7, 0, 1.9, 0.3, P.bone, P.gold, 1.6);
  g.at();
  // skull guardians on the outer wall's corners, out of reach, looking out
  for (const [x, z, a] of both([[34, -14, 3 * Math.PI / 4], [34, 44, Math.PI / 4]])) put(STATUE, x, 7 - LOW_Y * 2.4, z, a, 2.4);
  // tiles: the hall, the chamber, the rooms east and west, the plaza and the bases' yards (none over an open hole)
  const tile = (x0, z0, x1, z1, color) => up(chunk((x0 + x1) / 2, (z0 + z1) / 2), [[x0, 0.02, z0], [x1, 0.02, z0], [x1, 0.02, z1], [x0, 0.02, z1]], brick(color, { ink: false, glow: 1.55 }));
  for (const [x0, z0, x1, z1] of rects([[-11, -13.5, 11, 3.5], [-22, -42, 22, -16]])) tile(x0, z0, x1, z1, P.lightStone);
  for (const [x0, z0, x1, z1] of rects([[-11, 4.5, 11, 26]])) tile(x0, z0, x1, z1, 0xb9b298);
  for (const [x0, z0, x1, z1] of rects([[12, 9.5, 33.5, 16.5], [12, 4.5, 20, 9.5], [32, 4.5, 33.5, 9.5], [20, 4.5, 32, 6], [12, 17.5, 33.5, 25.5]])) tile(x0, z0, x1, z1, P.stone);
  for (const [x0, z0, x1, z1] of rects([[106, -52, 130, -8]])) tile(x0, z0, x1, z1, 0xc9b48c);
  // round the dais, a gold ring and gold lines to the chamber's three doors; a gold band round its walls
  const c = chunk(0, -14), gold = plain(P.gold, { ink: false, glow: 1.2 });
  const ring = (r0, r1, look) => {
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * 2 * Math.PI, b = (i + 1) / 24 * 2 * Math.PI, at = (r, t) => [Math.cos(t) * r, 0.03, -14 + Math.sin(t) * r];
      up(c, [at(r0, a), at(r1, a), at(r1, b), at(r0, b)], look);
    }
  };
  ring(3.5, 3.9, gold);
  ring(5.4, 5.6, plain(P.goldDark, { ink: false, glow: 1.2 }));
  for (const [x0, z0, x1, z1] of [[-0.15, -9.5, 0.15, -4.6], [3.9, -14.15, 10.9, -13.85], [-10.9, -14.15, -3.9, -13.85]]) up(c, [[x0, 0.03, z0], [x1, 0.03, z0], [x1, 0.03, z1], [x0, 0.03, z1]], gold);
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [[-26, -16], [-12, -4.5]]) wall(c, -s, 0, s * 10.98, z0, z1, 2.9, 3.05, gold);
    wall(c, 0, -1, -4.52, s > 0 ? 3 : -11, s > 0 ? 11 : -3, 2.9, 3.05, gold);
  }
  // giant roots: over the wall's top, down its outside, flat against the stone
  for (const [x, z, nx, nz, top] of ROOTS) {
    const p = chunk(x, z), q = dice(Math.round(Math.abs(x) * 3 + Math.abs(z) * 7)), tx = -nz, tz = nx, sway = (q() - 0.5) * 1.6 * sideOf(x);
    const at = (out, y, side) => [x + nx * out + tx * side, y, z + nz * out + tz * side];
    const pts = [at(-0.4, top + 0.25, 0), at(0.15, top + 0.1, 0.1), at(0.2, top * 0.66, sway * 0.5), at(0.18, top * 0.33, sway), at(0.25, 0.4, sway * 1.4), at(0.15, -0.05, sway * 1.8)];
    for (let i = 1; i < pts.length; i++) p.rod(pts[i - 1], pts[i], 0.24 - i * 0.025, 0.24 - (i + 1) * 0.025, 6, oak(P.barkDark));
  }
}

// ---------- lights, banners, carvings and odds and ends, on paper ----------
// [x, z, a, y, kind]: torch (on a wall), lamp (a lantern on a wall), side (a torch in the west's ruins, a lantern in
// the east's caves), hung (a lantern hanging from y).
const LIGHTS = [
  // the temple: either side of its gates, in the hall, the chamber and the rooms beside it, on the terrace
  [5.5, -14.5, Math.PI, 0, 'torch'], [5.5, -13.5, 0, 0, 'torch'], [6.5, 4.5, 0, 0, 'torch'], [11, 8.5, -Math.PI / 2, 0, 'torch'], [11, 20, -Math.PI / 2, 0, 'torch'],
  [34.5, -7.4, Math.PI / 2, 0, 'torch'], [34.5, -0.6, Math.PI / 2, 0, 'torch'], [34.5, 30.6, Math.PI / 2, 0, 'torch'], [34.5, 37.4, Math.PI / 2, 0, 'torch'],
  [12, 8, Math.PI / 2, 0, 'torch'], [12, 21, Math.PI / 2, 0, 'torch'], [11, -11, -Math.PI / 2, 0, 'torch'], [11, 0, -Math.PI / 2, 0, 'torch'], [7, 27, 0, 4, 'torch'],
  // the base: outside its exits, and in the yard
  [105, -49.3, -Math.PI / 2, 0, 'torch'], [105, -42.7, -Math.PI / 2, 0, 'torch'], [105, -33.3, -Math.PI / 2, 0, 'torch'], [105, -26.7, -Math.PI / 2, 0, 'torch'], [105, -17.3, -Math.PI / 2, 0, 'torch'], [105, -10.7, -Math.PI / 2, 0, 'torch'],
  [111, -44, Math.PI / 2, 0, 'torch'], [111, -30, Math.PI / 2, 0, 'torch'], [111, -16, Math.PI / 2, 0, 'torch'],
  // the outpost
  [79.5, -27, -Math.PI / 2, 0, 'lamp'], [91.5, -28, -Math.PI / 2, 0, 'lamp'], [88, -40, Math.PI / 2, 1.4, 'lamp'], [66.5, -44, Math.PI / 2, 0, 'lamp'],
  // the caves' tunnels
  [50, 19, Math.PI / 2, 0, 'side'], [54, 17, -Math.PI / 2, 0, 'side'], [50, 44, Math.PI / 2, 0, 'side'], [54, 41, -Math.PI / 2, 0, 'side'], [43, 28, 0, 0, 'side'], [61, 32, Math.PI, 0, 'side'],
  [94, 20, -Math.PI / 2, 0, 'side'], [94, 26, -Math.PI / 2, 0, 'side'], [84, 30, Math.PI, 0, 'side'], [92, 30, Math.PI, 0, 'side'], [82, 18, Math.PI / 2, 0, 'side'], [82, 27, Math.PI / 2, 0, 'side'],
  [84, 11, Math.PI / 2, 0, 'side'], [88, 9, -Math.PI / 2, 0, 'side'], [86, 37, Math.PI / 2, 0, 'side'], [90, 40, -Math.PI / 2, 0, 'side'], [79, 20, 0, 0, 'side'], [79, 24, Math.PI, 0, 'side'],
  // the tree fort: under the treehouses' eaves and the decks' corners
  [30.8, 77.8, 0, 9, 'hung'], [36.2, 77.8, 0, 9, 'hung'], [6.3, 84.7, 0, 9, 'hung'], [24.3, 66.3, 0, 5.5, 'hung'], [35.7, 81.7, 0, 5.5, 'hung'],
  [44.3, 56.3, 0, 5.5, 'hung'], [55.7, 67.7, 0, 5.5, 'hung'], [48.3, 91.7, 0, 5.5, 'hung'], [61.7, 78.3, 0, 5.5, 'hung'], [7.7, 72.3, 0, 5.5, 'hung'], [7.7, 64.3, 0, 5.5, 'hung'], [7.7, 89.7, 0, 5.5, 'hung'],
];
// [x, z, a, y]: hanging banners (red in the west, blue in the east): on the temple's face and its east and north-east
// walls, in the chamber over its side doors, on the bases' walls facing the field.
const BANNERS = [[10, -14.5, Math.PI, 6.8], [22, -14.5, Math.PI, 6.8], [34.5, 12, Math.PI / 2, 8.3], [11, 14, -Math.PI / 2, 10.6], [105, -38, -Math.PI / 2, 6.8], [105, -22, -Math.PI / 2, 6.8], [34.5, 40, Math.PI / 2, 6.8]];
// [x, z, a, y]: clutter, low enough to walk over.
const BONES = [[86, -27, 0, 0], [70, -40, 1, 0], [88, 22, 2, 0], [48, 30, 0, 0], [52, -71, 0, FLOOR], [18, -38, 0, FLOOR], [8, -66, 0, FLOOR], [30, 70, 0, 0], [10, -34, 0, 0], [56, -10, 0, 0], [92, 54, 1, 0], [3, 20, 2, 0]];
const POTS = [[80.9, -28.6, 0, 0], [91.1, -19.4, 1, 0], [66.9, -44.6, 2, 0], [77.1, -36.5, 3, 0], [39.4, 6, 0, 0], [48, -6.4, 1, 0], [7, -40.4, 2, 0], [93.6, 28.6, 0, 0], [82.4, 16.4, 1, 0], [10.6, 25.4, 2, 0], [33, 16, 0, 0]];
const SKULLS = [[10.4, 5.4, -0.6, 0], [46.5, -79.4, 0.4, FLOOR], [12.5, -43.4, 0, FLOOR], [82.5, 29.4, 2.4, 0], [12, 78.5, 1, 0], [19.4, -79.4, -0.3, FLOOR], [44.6, -27.4, 0.2, FLOOR], [30, 25, 3, 0]];
const CAMPS = [[88, -21.5, 0.3, 0]], SIGNS = [[40, -4.5, Math.PI / 2, 0], [58, 62, 0, 0], [44, 52, Math.PI, 0]];
// [x, z, a, y, size]: carved skulls flat on walls: on the cliff over the east's pool.
const CARVED = [[105, 84, -Math.PI / 2, 10, 1.1], [105, 62, -Math.PI / 2, 8, 0.8]];

function dress() {
  const TORCH = sconce(), LAMP = lantern(), HUNG = hangLamp(), POT = vase(), BONE = bones(3), CAMP = camp(), SIGN = sign();
  const SKULLS3 = new Pile(71), one = lowSkull();
  for (const [x, z, t, s] of [[0, 0, 0.2, 1], [0.36, 0.12, -0.5, 0.85], [0.12, 0.38, 0.9, 0.8]]) paste(SKULLS3.at(x, 0, z, t, 0, 0, s), one);
  SKULLS3.at();
  for (const [x, z, a, y, kind] of both(LIGHTS)) {
    const torch = kind === 'torch' || (kind === 'side' && x < 0);
    if (kind === 'hung') put(HUNG, x, y, z, a); else put(torch ? TORCH : LAMP, x, y + (torch ? 0 : 2), z, a);
  }
  for (const [x, z, a, y] of both(BONES)) put(BONE, x, y, z, a);
  for (const [x, z, a, y] of both(POTS)) put(POT, x, y, z, a, 0.75);
  for (const [x, z, a, y] of both(SKULLS)) put(SKULLS3, x, y, z, a);
  for (const [x, z, a, y] of both(CAMPS)) put(CAMP, x, y, z, a);
  for (const [x, z, a, y] of both(SIGNS)) put(SIGN, x, y, z, a);
  for (const [x, z, a, y, s] of both(CARVED)) { const p = chunk(x, z).at(x, 0, z, a); skullBoard(p, 0, y, 0, s, 0.1, x < 0 ? P.sandLight : P.rockLight, P.darkStone, 1); p.at(); }
  // the west's waterfall pours out of an old stone outlet in the cliff; the east's over a notch between boulders
  for (const s of [-1, 1]) {
    const p = chunk(s * 105, -73), fx = s * 105;
    if (s < 0) {
      for (const z of [-79, -67]) p.box(fx + 0.15, 9, z, 0.3, 5.6, 1.2, brick(P.sand));
      p.box(fx + 0.15, 13.4, -73, 0.34, 1.2, 13.2, brick(P.sandLight)).at(fx, 0, -73, Math.PI / 2);
      skullBoard(p, 0, 14.1, 0.17, 0.5, 0.06, P.sandLight, P.darkStone, 1);
      p.at();
    } else for (const [z, k] of [[-79.5, 1.6], [-66.5, 1.3], [-81, 1]]) p.box(fx + 1.2, 14, z, 2.4 * k, 1.4 * k, 1.8 * k, rock(P.rockLight)).box(fx + 1.2, 14 + 1.4 * k, z, 2 * k, 0.12, 1.4 * k, plain(P.moss, { ink: false }), 'Y');
  }
  // the aqueduct: lanterns along its walls
  for (const s of SIDES) {
    if (s.f !== FLOOR || s.top < -0.01) continue;
    const len = s.to - s.from, n = Math.floor(len / 11);
    for (let i = 0; i < n; i++) {
      const [x, z] = along(s, s.from + (i + 0.5) * len / n), a = Math.atan2(s.nx, s.nz);
      if (x > 0.3) { put(LAMP, x, FLOOR + 2.2, z, a); put(LAMP, -x, FLOOR + 2.2, z, -a); }
    }
  }
  // where a tunnel opens onto a cistern: a lintel and a skull over its mouth, pilasters either side, flat on the wall
  for (const [x, z, w, d, h, , y] of SLABS) {
    if (x < 0) continue;
    for (const [nx, nz, fx, from, to] of [[-1, 0, x - w / 2, z - d / 2, z + d / 2], [1, 0, x + w / 2, z - d / 2, z + d / 2], [0, -1, z - d / 2, x - w / 2, x + w / 2], [0, 1, z + d / 2, x - w / 2, x + w / 2]]) {
      const mid = (from + to) / 2, len = to - from, [mx, mz] = nx ? [fx + nx * 0.3, mid] : [mid, fx + nz * 0.3];
      if (holeFloor(mx, mz) !== FLOOR || underSlab(mx, mz)) continue; // not open to the sky beyond
      for (const sx of [1, -1]) {
        const p = chunk(sx * mx, mz);
        if (nx) p.at(sx * fx, 0, mid, sx * nx > 0 ? Math.PI / 2 : -Math.PI / 2); else p.at(sx * mid, 0, fx, nz > 0 ? 0 : Math.PI);
        skullBoard(p, 0, y + h / 2 - 0.05, 0, 0.26, 0.05, P.lightStone, P.ink, 1);
        p.box(0, y - 0.25, 0.06, len - 0.2, 0.25, 0.12, rock(P.lightStone, DEEP));
        for (const e of [-1, 1]) p.box(e * (len / 2 + 0.3), FLOOR, 0.06, 0.5, y + h - FLOOR, 0.12, brick(P.lightStone, DEEP));
        p.at();
      }
    }
  }
  // where a cave's tunnel opens: a skull carved over its mouth
  for (const [x, z, w, d, h, , y] of ROOFED) {
    if (x < 0) continue;
    for (const [nx, nz, fx, from, to] of [[-1, 0, x - w / 2, z - d / 2, z + d / 2], [1, 0, x + w / 2, z - d / 2, z + d / 2], [0, -1, z - d / 2, x - w / 2, x + w / 2], [0, 1, z + d / 2, x - w / 2, x + w / 2]]) {
      const mid = (from + to) / 2, [mx, mz] = nx ? [fx + nx * 0.5, mid] : [mid, fx + nz * 0.5];
      if (to - from < 3 || caveAt(mx, mz) && ROOFED.some(b => inside(b, mx, mz)) || solidAt(mx, 2, mz) || solidAt(mx, 5, mz)) continue; // under more roof, or against rock
      for (const sx of [1, -1]) {
        const p = chunk(sx * mx, mz);
        if (nx) p.at(sx * fx, 0, mid, sx * nx > 0 ? Math.PI / 2 : -Math.PI / 2); else p.at(sx * mid, 0, fx, nz > 0 ? 0 : Math.PI);
        skullBoard(p, 0, y + h / 2, 0, 0.55, 0.08, sx < 0 ? P.sandLight : P.rockLight, P.ink, 1);
        p.at();
      }
    }
  }
  // the treehouses: little skulls hanging from their eaves
  for (const [x, z, a, y] of both([[36.2, 82.2, 0, 8.4], [30.8, 82.2, 0, 8.4], [6.3, 90.3, 0, 8.4]])) {
    const p = chunk(x, z);
    rope(p, [x, y + 0.6, z], [x, y + 0.15, z], 0, 0.02, 2);
    paste(p.at(x, y - 0.17, z, a), one).at();
  }
}

// ---------- the painted ground ----------
const PX = 4; // pixels per metre
const GX = x => (x + MX) * PX, GZ = z => (MZ - z) * PX;
// [width, ...points] on paper, the east half: dirt paths between the bases, the temple's gates, the caves and the
// tree fort (copied to the west, then into the world)
const PATHS = [
  [3.5, [105, -30], [96, -30], [86, -24], [72, -28], [58, -34], [40, -30], [24, -24], [6, -18], [0, -17]],
  [3, [105, -46], [96, -50], [80, -52], [66, -50]], [3, [105, -14], [96, -8], [86, 2]], [3, [86, -6], [72, 2], [60, 2], [52, 8], [52, 14]],
  [3, [34.5, -4], [44, -2], [52, 0]], [3, [34.5, 34], [40, 36], [44, 44], [40, 54], [30, 60], [16, 64]], [3, [64, 30], [70, 30], [76, 22]],
  [3, [52, 50], [54, 56], [60, 64], [74, 64]], [2.5, [88, 44], [88, 50], [84, 58], [76, 64]], [3, [0, -42], [0, -58]], [2.5, [20, -24], [18, -44], [10, -52]],
  [2.5, [0, 44], [0, 30]], [2.5, [40, 64], [28, 74], [16, 84]],
].flatMap(([w, ...pts]) => [[w, ...pts.map(([x, z]) => [x, -z])], [w, ...pts.map(([x, z]) => [-x, -z])]]);
// paved: the temple, the plaza and the bases' yards (world)
const PAVED = rects([[-34.5, -14.5, 34.5, 44.5], [-24, -44, 24, -14.5], [106, -52, 130, -8]]);
function paintGround() {
  const c = Object.assign(document.createElement('canvas'), { width: 2 * MX * PX, height: 2 * MZ * PX }), g = c.getContext('2d'), r = dice(31);
  g.fillStyle = '#4f9a47';
  g.fillRect(0, 0, c.width, c.height);
  const blot = (x, z, rad, color, a) => { g.globalAlpha = a; g.fillStyle = color; g.beginPath(); g.ellipse(GX(x), GZ(z), rad * PX, rad * PX * (0.6 + r() * 0.5), r() * 3, 0, 7); g.fill(); g.globalAlpha = 1; };
  for (let i = 0; i < 2600; i++) blot((r() * 2 - 1) * MX, (r() * 2 - 1) * MZ, 0.8 + r() * 3, ['#3f8a3e', '#5aa64c', '#2f6f3a', '#6db252'][i % 4], 0.55);
  for (let i = 0; i < 700; i++) blot((r() * 2 - 1) * MX, -50 - r() * 50, 0.5 + r() * 2.2, ['#2c5f31', '#6b5a37', '#3b6e33'][i % 3], 0.5); // leaf litter under the tree fort
  g.fillStyle = '#cdb27c'; // sandy banks
  for (const [x, z, w, d] of CHANNELS) g.fillRect(GX(x - w / 2 - 1.6), GZ(z + d / 2 + 1.6), (w + 3.2) * PX, (d + 3.2) * PX);
  g.strokeStyle = '#c9a26a'; g.lineCap = g.lineJoin = 'round';
  for (const [w, ...pts] of PATHS) { g.lineWidth = w * PX; g.beginPath(); for (const [x, z] of pts) g.lineTo(GX(x), GZ(z)); g.stroke(); }
  g.strokeStyle = '#d8b97e';
  for (const [w, ...pts] of PATHS) { g.lineWidth = w * PX * 0.4; g.beginPath(); for (const [x, z] of pts) g.lineTo(GX(x), GZ(z)); g.stroke(); }
  for (let i = 0; i < 1400; i++) blot((r() * 2 - 1) * MX, (r() * 2 - 1) * MZ, 0.3 + r() * 0.9, r() < 0.7 ? '#4f9a47' : '#a8916a', 0.5); // grass creeping back over the paths and banks, stones
  g.fillStyle = '#9a9a82';
  for (const [x0, z0, x1, z1] of PAVED) g.fillRect(GX(x0), GZ(z1), (x1 - x0) * PX, (z1 - z0) * PX); // under the tiles' edges
  // shadows of everything standing on the ground, thrown away from the sun
  g.filter = 'blur(3px)'; g.fillStyle = '#10301c'; g.globalAlpha = 0.33;
  for (const [x, z, w, d, h, look, y = 0] of BOXES) {
    if (look === 'land' || look === 'slab' || y > 0.5 || y < -0.5 || h < 0.5) continue;
    const k = Math.min(h, 8), ox = -SUN.x / SUN.y * k * 0.5, oz = -SUN.z / SUN.y * k * 0.5;
    g.fillRect(GX(x - w / 2 + Math.min(0, ox)), GZ(z + d / 2 + Math.max(0, oz)), (w + Math.abs(ox)) * PX, (d + Math.abs(oz)) * PX);
  }
  g.filter = 'none'; g.globalAlpha = 1;
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// Beyond the cliffs round the map (9 m tall and more): more jungle floor, just under their tops, so it is never seen
// from inside; the trees out there stand on it.
const OUTSIDE = 8.6;
function outside() {
  const pos = [];
  for (const [x0, z0, x1, z1] of [[-180, -150, 180, -100], [-180, 100, 180, 150], [-180, -100, -130, 100], [130, -100, 180, 100]]) {
    for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]]) pos.push(x, OUTSIDE, z);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  return new Mesh(g, new MeshBasicMaterial({ color: 0x3f7f4a }));
}
// The tops of the land boxes at y = 0 and of the aqueduct's roof, painted.
function ground() {
  const pos = [], uv = [], U = v => (v + MX) / (2 * MX), V = v => (v + MZ) / (2 * MZ);
  for (const [x, z, w, d, h, look, y] of BOXES) {
    if (!((look === 'land' || look === 'slab') && Math.abs(y + h) < 0.01)) continue;
    const a = x - w / 2, A = x + w / 2, c = z - d / 2, C = z + d / 2;
    for (const [px, pz] of [[a, C], [A, C], [A, c], [a, C], [A, c], [a, c]]) { pos.push(px, 0, pz); uv.push(U(px), V(pz)); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return new Mesh(g, new MeshBasicMaterial({ map: paintGround(), color: 0xeeeeee }));
}

// ---------- water: the river and the pool, the waterfalls, the aqueduct's channels and pools ----------
function waterTexture(foam) {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 128 }), g = c.getContext('2d'), r = dice(foam ? 3 : 2);
  g.fillStyle = foam ? '#c8f2fb' : '#35a7d5';
  g.fillRect(0, 0, 64, 128);
  for (let i = 0; i < (foam ? 40 : 26); i++) {
    g.strokeStyle = foam ? (i % 2 ? '#ffffff' : '#79d9ef') : (i % 3 ? '#79d9ef' : '#176d9b');
    g.lineWidth = foam ? 2 + r() * 3 : 1.5 + r() * 2;
    const x = r() * 64, y = r() * 128, len = foam ? 30 + r() * 50 : 8 + r() * 14;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (foam ? 0 : 4), y + len / 2, x, y + len); g.stroke();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}
// [x0, z0, x1, z1, the way it flows] on paper, the east half: the pool, out of it, down the river, into the sinkhole.
const FLOWS = rects([[80, 60, 105, 86, -1, 0], [70, 62, 80, 68, -1, 0], [64, -20, 70, 68, 0, -1], [50, -20, 64, -14, -1, 0]]).map(([x0, z0, x1, z1, fx, fz]) => [x0, z0, x1, z1, x0 < 0 ? -fx : fx, -fz]);
// Flat water [x0, z0, x1, z1, fx, fz, y]: its picture runs the way it flows, k metres a picture.
function flat(list, y, k = 8) {
  const pos = [], uv = [];
  for (const [x0, z0, x1, z1, fx, fz, h = y] of list) for (const [px, pz] of [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]]) {
    pos.push(px, h, pz);
    uv.push((px * -fz + pz * fx) / 6, -(px * fx + pz * fz) / k);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}
// The waterfalls, in the world: [x of their face, the way they face along x, z0, z1, foot, top]. Each falls flat
// against its cliff (the west's 0.35 m out, in front of its stone outlet): there is no room to hide behind one.
const FALLS = [[104.95, -1, -78, -68, WATER, 14], [-104.65, 1, -78, -68, WATER, 13.4], [49.95, -1, 14, 20, POOL, WATER], [-49.95, 1, 14, 20, POOL, WATER]];
const flows = [];
function water(group) {
  const flow = waterTexture(false), fall = waterTexture(true), foam = waterTexture(true);
  group.add(new Mesh(flat(FLOWS, WATER), new MeshBasicMaterial({ map: flow })));
  // the aqueduct: a channel down the middle of each long tunnel, ankle-deep pools in the cisterns
  const ch = [];
  for (const [x0, z0, x1, z1] of TUNNELS) {
    const w = x1 - x0, d = z1 - z0;
    if (Math.max(w, d) < 8 || Math.min(w, d) > 6) continue;
    if (w > d) ch.push([x0 + 1, (z0 + z1) / 2 - 0.45, x1 - 1, (z0 + z1) / 2 + 0.45, sideOf(x0 + x1), 0, FLOOR + 0.015]);
    else ch.push([(x0 + x1) / 2 - 0.45, z0 + 1, (x0 + x1) / 2 + 0.45, z1 - 1, 0, 1, FLOOR + 0.015]);
  }
  const pools = rects([[6, -78, 18, -64, 0, 1], [49, -77, 57, -65, 0, 1], [45.6, -21, 49.6, -13, -1, 0], [15, -42, 23, -34, 0, 1], [16, -10, 22, -4, 0, 1]]).map(([x0, z0, x1, z1, fx, fz]) => [x0, z0, x1, z1, fx, fz, POOL]);
  group.add(new Mesh(flat([...ch, ...pools], FLOOR), new MeshBasicMaterial({ map: flow, color: 0xb4cfdc })));
  // the falls, and foam where they land
  const pos = [], uv = [], fpos = [], fuv = [];
  for (const [x, s, z0, z1, foot, top] of FALLS) {
    for (const [pz, py] of [[z0, foot], [z1, foot], [z1, top], [z0, foot], [z1, top], [z0, top]]) { pos.push(x, py, pz); uv.push(pz / 5, (py - foot) / 6); }
    const x1 = x + s * 3.2;
    for (const [px, pz] of [[x, z0], [x1, z0], [x1, z1], [x, z0], [x1, z1], [x, z1]]) { fpos.push(px, foot + 0.02, pz); fuv.push(pz / 5, s * (px - x) / 3); }
  }
  const make = (p, u) => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(u, 2)); return g; };
  group.add(new Mesh(make(pos, uv), new MeshBasicMaterial({ map: fall, side: DoubleSide })));
  group.add(new Mesh(make(fpos, fuv), new MeshBasicMaterial({ map: foam, side: DoubleSide })));
  flows.push([flow, 0, 0.09], [fall, 0, 0.55], [foam, 0, -0.35]);
}

// ---------- the sky: a dome round the camera, drawn first; hills, clouds and the sun on it ----------
function sky(group) {
  const R = 135, dome = new Group(), g = new SphereGeometry(R, 24, 12), col = [], p = g.attributes.position, c = new Color(); // inside what phones draw (150 m)
  for (let i = 0; i < p.count; i++) {
    const k = p.getY(i) / R;
    if (k < -0.02) c.set(0x3f7f4a); else c.set(0xd8f1fb).lerp(new Color(0x7cc6f2), Math.min(1, k * 3)).lerp(new Color(0x3a8ee0), Math.max(0, k - 0.35));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  const behind = m => Object.assign(m, { renderOrder: -10, frustumCulled: false });
  dome.add(behind(new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false, depthTest: false }))));
  const hills = new Pile(3), q = dice(3);
  for (const [r, low, high, color, seed] of [[128, 10, 26, 0x7fb38c, 0.7], [122, 5, 16, 0x55965f, 2.1]]) { // rolling jungle hills all round, the far ones paler
    const n = 160, top = a => low + (high - low) * (0.5 + 0.3 * Math.sin(3 * a + seed) + 0.2 * Math.sin(7 * a + 2 * seed) + 0.1 * Math.sin(19 * a + seed));
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, at = (t, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
      hills.face([at(a, -40), at(b, -40), at(b, top(b)), at(a, top(a))], { color, ink: false });
    }
  }
  for (let i = 0; i < 18; i++) { // clouds
    const a = q() * 2 * Math.PI, el = 0.22 + q() * 0.38, r = 112, s = 6 + q() * 9;
    hills.at(Math.cos(a) * r * Math.cos(el), r * Math.sin(el), Math.sin(a) * r * Math.cos(el), -a + Math.PI / 2);
    for (let k = 0; k < 5; k++) {
      const px = (k - 2) * s * 0.42, py = (k % 2 ? 0.12 : -0.05) * s, rr = s * (k === 2 ? 0.42 : 0.3);
      hills.rod([px, py, -0.5 - k * 0.1], [px, py, 0.5 - k * 0.1], rr, rr, 9, { color: k % 2 ? 0xffffff : 0xeef5fa, ink: false });
    }
  }
  dome.add(Object.assign(behind(new Mesh(hills.geometry(), new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false, depthTest: false }))), { renderOrder: -9 }));
  const sun = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), sg = sun.getContext('2d'), grad = sg.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, '#fffdf0'); grad.addColorStop(0.3, '#fff3b0'); grad.addColorStop(1, 'rgba(255, 240, 170, 0)');
  sg.fillStyle = grad; sg.fillRect(0, 0, 64, 64);
  const disc = new Sprite(new SpriteMaterial({ map: new CanvasTexture(sun), depthTest: false, depthWrite: false, fog: false }));
  disc.position.copy(SUN).multiplyScalar(105);
  disc.scale.setScalar(24);
  dome.add(Object.assign(behind(disc), { renderOrder: -8 }));
  group.add(dome);
  return dome;
}

// ---------- plants: one instanced mesh each, so a hundred bushes cost one draw ----------
function palm() {
  const p = new Pile(21), q = p.r, h = 6.5, bend = [0.9, 0, 0.3];
  let a = [0, 0, 0];
  for (let i = 1; i <= 6; i++) {
    const t = i / 6, b = [bend[0] * t * t, h * t, bend[2] * t * t];
    p.rod(a, b, 0.24 - t * 0.06, 0.24 - t * 0.07, 7, oak(i % 2 ? P.wood : P.lightWood, { layer: LAYER.plain }), false);
    a = b;
  }
  for (let i = 0; i < 8; i++) {
    const t = i / 8 * 2 * Math.PI + q() * 0.3, len = 3 + q() * 0.8, out = [Math.cos(t), 0, Math.sin(t)], side = [-out[2], 0, out[0]];
    const pt = (k, w, drop) => [a[0] + out[0] * len * k + side[0] * w, a[1] + 0.4 * Math.sin(k * 2.2) * 1.2 - drop * k * k, a[2] + out[2] * len * k + side[2] * w];
    const look = plain(i % 2 ? P.green : P.leaf, { vary: 0.1 });
    for (let k = 0; k < 4; k++) {
      const k0 = k / 4, k1 = (k + 1) / 4, w0 = 0.55 * Math.sin(Math.PI * Math.max(0.15, k0)), w1 = 0.55 * Math.sin(Math.PI * k1);
      const quad = [pt(k0, -w0, 2), pt(k1, -w1, 2), pt(k1, w1, 2), pt(k0, w0, 2)];
      p.face(quad, look).face([...quad].reverse(), look);
    }
  }
  return p;
}
function crown(color, seed) { // a lumpy ball of leaves about 2 across: the giant trees' crowns
  const p = new Pile(seed);
  for (const [a, b, c, k] of [[0, 0, 0, 1.05], [0.6, -0.15, 0.25, 0.75], [-0.55, -0.1, -0.3, 0.8], [0.05, 0.3, -0.5, 0.7]]) {
    p.rod([a, b - k * 0.55, c], [a, b + k * 0.55, c], k * 0.85, k * 0.55, 6, plain(color, { vary: 0.12 }));
  }
  return p.outline(0.035);
}
function smallTree(seed) { // a tropical tree 7 to 8 m tall, for the cliff tops and beyond the edge
  const p = new Pile(seed), q = p.r;
  p.rod([0, -1, 0], [0.3, 5.2, 0.1], 0.35, 0.22, 5, oak(P.bark, { layer: LAYER.plain }), false);
  for (const [x, y, z, s, c] of [[0.3, 6.3, 0.1, 2.4, P.jungle], [1.3, 5.6, 0.6, 1.6, P.green], [-0.9, 5.9, -0.5, 1.7, P.darkGreen]]) {
    const k = s * (0.9 + q() * 0.2);
    p.rod([x, y - k * 0.5, z], [x, y + k * 0.5, z], k * 0.9, k * 0.55, 6, plain(c, { vary: 0.12 }));
  }
  return p.outline(0.05);
}
function bush() {
  const p = new Pile(23);
  for (const [x, z, s, c] of [[0, 0, 0.78, P.green], [0.55, 0.2, 0.55, P.leaf], [-0.45, -0.3, 0.58, P.darkGreen]]) p.rod([x, 0, z], [x, s * 1.25, z], s, s * 0.45, 6, plain(c, { vary: 0.12 }));
  return p.outline(0.035);
}
function fern() {
  const p = new Pile(25), q = p.r;
  for (let i = 0; i < 6; i++) {
    const t = i / 6 * 2 * Math.PI + q() * 0.4, out = [Math.cos(t), Math.sin(t)], len = 0.9 + q() * 0.4, look = plain(i % 2 ? P.leaf : P.pale, { vary: 0.1 });
    const pt = (k, w) => [out[0] * len * k - out[1] * w, 0.7 * Math.sin(k * 2.3) * 0.8, out[1] * len * k + out[0] * w];
    for (let k = 0; k < 3; k++) {
      const k0 = k / 3, k1 = (k + 1) / 3, w0 = 0.16 * (1 - k0), w1 = 0.16 * (1 - k1), quad = [pt(k0, -w0), pt(k1, -w1), pt(k1, w1), pt(k0, w0)];
      p.face(quad, look).face([...quad].reverse(), look);
    }
  }
  return p;
}
function bigLeaf() {
  const p = new Pile(27), q = p.r;
  for (let i = 0; i < 4; i++) {
    const t = i / 4 * 2 * Math.PI + q(), h = 0.7 + q() * 0.6, tip = [Math.cos(t) * 0.5, h, Math.sin(t) * 0.5];
    p.rod([0, 0, 0], tip, 0.03, 0.025, 4, plain(P.darkGreen), false);
    p.at(tip[0], tip[1], tip[2], -t + Math.PI / 2, -0.6, 0);
    p.slab([[0, -0.05], [0.32, 0.25], [0.28, 0.65], [0, 0.85], [-0.28, 0.65], [-0.32, 0.25]], 0, plain(i % 2 ? P.green : P.leaf, { vary: 0.1 }));
    p.at();
  }
  return p;
}
function grass() {
  const p = new Pile(29), q = p.r;
  for (let i = 0; i < 9; i++) {
    const t = i / 9 * 2 * Math.PI + q() * 0.6, x = Math.cos(t), z = Math.sin(t), h = 0.3 + q() * 0.25, look = plain([P.green, P.leaf, P.pale][i % 3], { ink: false });
    const a = [x * 0.05 - z * 0.04, 0, z * 0.05 + x * 0.04], b = [x * 0.05 + z * 0.04, 0, z * 0.05 - x * 0.04], tip = [x * 0.22, h, z * 0.22];
    p.face([a, b, tip], look).face([b, a, tip], look);
  }
  return p;
}
function flowers() {
  const p = new Pile(31), q = p.r;
  for (let i = 0; i < 4; i++) {
    const x = (q() - 0.5) * 0.5, z = (q() - 0.5) * 0.5, h = 0.25 + q() * 0.2, c = [0xff5a7a, 0xffd23a, 0xff8a3a, 0xf07ae0][i];
    p.rod([x, 0, z], [x, h, z], 0.015, 0.015, 3, plain(P.darkGreen, { ink: false }), false);
    p.at(x, h, z, i * 1.6, -0.75).slab([[0, -0.1], [0.07, -0.03], [0.1, 0.07], [0, 0.11], [-0.1, 0.07], [-0.07, -0.03]], 0, plain(c, { glow: 1.1 })).at(); // tipped up, seen from the side and above
  }
  return p;
}
function mushrooms(glowing) {
  const p = new Pile(glowing ? 34 : 33);
  for (const [x, z, s, c] of [[0, 0, 1.1, glowing ? P.glowCyan : 0xd9483a], [0.22, 0.12, 0.75, glowing ? P.glowViolet : 0xe8a23a]]) {
    p.rod([x, 0, z], [x, 0.2 * s, z], 0.04 * s, 0.035 * s, 4, plain(P.bone, glowing ? { glow: 1.3 } : {}), false);
    p.rod([x, 0.18 * s, z], [x, 0.3 * s, z], 0.16 * s, 0.03, 6, plain(c, glowing ? { glow: 2.2 } : {}));
  }
  return p;
}
function vine(len, root) { // hangs down from (0, 0, 0), leaves out along +z; a root is thicker, darker, fewer leaves
  const p = new Pile(root ? 41 : 39), q = p.r;
  let a = [0, 0, 0];
  for (let i = 1; i <= 5; i++) {
    const b = [Math.sin(i * 1.3) * 0.08, -len * i / 5, 0];
    p.rod(a, b, root ? 0.06 - i * 0.008 : 0.03, root ? 0.05 - i * 0.008 : 0.03, 3, plain(root ? P.barkDark : P.darkGreen, { ink: false }), false);
    if (q() < (root ? 0.25 : 0.8)) p.at(b[0], b[1], b[2] + 0.02, q() * 6).slab([[0, 0], [0.12, 0.08], [0, 0.22], [-0.12, 0.08]], 0, plain(i % 2 ? P.green : P.leaf)).at();
    a = b;
  }
  return p;
}
const putM = new Matrix4(), atV = new Vector3(), turn = new Quaternion(), tilt = new Euler(), size = new Vector3();
function copies(group, pile, places, material) {
  if (!places.length) return;
  const m = new InstancedMesh(pile.geometry(), material, places.length);
  places.forEach(([x, y, z, way = 0, scale = 1, lean = 0], i) => m.setMatrixAt(i, putM.compose(atV.set(x, y, z), turn.setFromEuler(tilt.set(lean, way, 0)), size.setScalar(scale))));
  m.computeBoundingSphere();
  group.add(m);
}

// Where plants may grow, on the east half (then copied to the west): on firm ground at y = 0, off the paths and the
// paving, clear of every box and stair. near: only this close to a wall, a cliff or the water, where they hide nobody
// in the open. open: this far from any doorway, gate, tunnel mouth, stair foot, and out of the bases' doorsteps.
const OPENINGS = both([[0, -14.5], [34.5, -4], [34.5, 34], [40, 30], [64, 30], [52, 14], [52, 50], [86, 6], [76, 22], [88, 44], [26, 51], [60, 63], [44, -1], [93.5, -9], [98, -55], [24.5, -31], [43.75, -11], [0, -59]]).map(([x, z]) => [x, z]);
const dist = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - t * dx, z - az - t * dz); };
const onPath = (x, z, pad) => PATHS.some(([w, ...pts]) => pts.slice(1).some((b, i) => dist(x, z, pts[i], b) < w / 2 + pad));
const paved = (x, z) => PAVED.some(([x0, z0, x1, z1]) => x > x0 - 0.5 && x < x1 + 0.5 && z > z0 - 0.5 && z < z1 + 0.5);
const onSlope = (x, z, pad) => SLOPES.some(([top, foot, across, w, axis = 'x']) => {
  const a = axis === 'x' ? x : z, s = axis === 'x' ? z : x;
  return Math.abs(s - across) < w / 2 + pad && a > Math.min(top, foot) - pad && a < Math.max(top, foot) + pad;
});
const LOW = SOLID.filter(([, , , , h, look, y = 0]) => look !== 'slab' && y < 1.5 && y + h > 0.05);
const LOW_AT = byPlace(LOW, outline), inBox = (x, z, pad) => (pad <= 1 ? LOW_AT(x, z) : LOW).some(b => inside(b, x, z, pad));
const firm = (x, z, pad) => ground0(x, z) && [0, 1, 2, 3, 4, 5, 6, 7].every(i => ground0(x + Math.cos(i * 0.785) * pad, z + Math.sin(i * 0.785) * pad));
function spots(seed, n, { pad = 0.6, near = 0, path = 1, open = 0, scale = [0.8, 1.3] } = {}) {
  const r = dice(seed), out = [];
  for (let tries = 0; out.length < n && tries < n * 80; tries++) {
    const x = 1.5 + r() * (MX - 3), z = (r() * 2 - 1) * (MZ - 1.5);
    if (paved(x, z) || onSlope(x, z, pad) || inBox(x, z, pad) || caveAt(x, z) || onPath(x, z, path) || !firm(x, z, pad)) continue;
    if (near && !inBox(x, z, near) && firm(x, z, near) && x < MX - near && Math.abs(z) < MZ - near) continue;
    if (open && ((x > 98 && x < 107 && z > 5 && z < 55) || OPENINGS.some(([ox, oz]) => Math.hypot(x - ox, z - oz) < open))) continue;
    out.push([x, 0, z, r() * 6.3, scale[0] + r() * (scale[1] - scale[0])]);
  }
  return twin(out);
}
// Along the faces of boxes of these looks, hanging from their tops: [x, top, z, yaw facing out, size] where the face
// is open to the sky, no further out than the map's edge; the east half, mirrored. size runs from lo to hi.
function onFaces(seed, looks, perMetre, [lo, hi], test = () => true) {
  const r = dice(seed), out = [];
  for (const [x, z, w, d, h, look, y = 0] of SOLID) {
    if (!looks.includes(look) || x < -0.5) continue;
    for (const [nx, nz, fx, from, to] of [[-1, 0, x - w / 2, z - d / 2, z + d / 2], [1, 0, x + w / 2, z - d / 2, z + d / 2], [0, -1, z - d / 2, x - w / 2, x + w / 2], [0, 1, z + d / 2, x - w / 2, x + w / 2]]) {
      for (let t = from + 0.4; t < to - 0.4; t += 1) {
        if (r() > perMetre) continue;
        const [px, pz] = nx ? [fx, t] : [t, fx], top = y + h, ox = px + nx * 0.3, oz = pz + nz * 0.3;
        if (px < 0.3 || Math.abs(ox) > MX || Math.abs(oz) > MZ || solidAt(ox, top - 0.6, oz) || roofed(ox, oz, top - 0.05) || !test(px, pz, top)) continue;
        out.push([px + nx * 0.04, top + 0.02, pz + nz * 0.04, Math.atan2(nx, nz), lo + r() * (hi - lo)]);
      }
    }
  }
  return twin(out);
}

function plants(group, still, windy) {
  const r = dice(77);
  // the giant trees' crowns, two greens
  copies(group, crown(P.jungle, 81), CROWNS.filter((_, i) => i % 2), windy);
  copies(group, crown(P.green, 83), CROWNS.filter((_, i) => !(i % 2)), windy);
  // the cliff tops: big bushes along them, palms and trees on the wide ones; more trees beyond the edge, so the
  // jungle goes on. All out of reach.
  const palms = [], trees = [], tops = [];
  for (const [x, z, w, d, h, look, y = 0] of SOLID) {
    if (look !== 'cliff' || x < -0.5) continue;
    const top = y + h, wide = w > 8 && d > 8;
    for (let i = 0, n = Math.round((w + d) / 5); i < n; i++) {
      const t = (i + 0.5) / n, px = w > d ? x - w / 2 + t * w : x + (r() - 0.5) * (w - 1), pz = w > d ? z + (r() - 0.5) * (d - 1) : z - d / 2 + t * d;
      if (px > 0.5 && i % 2) tops.push([px, top, pz, r() * 6.3, 1.9 + r() * 0.9]);
      if (wide && r() < 0.6) trees.push([x - w / 2 + 2 + r() * (w - 4), top, z - d / 2 + 2 + r() * (d - 4), r() * 6.3, 0.9 + r() * 0.5]);
      if (wide && r() < 0.35) palms.push([x - w / 2 + 1 + r() * 3, top, z - d / 2 + 2 + r() * (d - 4), r() * 6.3, 0.9 + r() * 0.3]);
    }
  }
  for (let i = 0; i < 55; i++) {
    const t = r(), side = Math.floor(r() * 3), k = 0.9 + r() * 0.6;
    if (side === 0) trees.push([132 + r() * 6, OUTSIDE - 0.4 + r() * 0.3, (t * 2 - 1) * 104, r() * 6.3, k * 1.25]);
    else trees.push([t * 138, OUTSIDE - 0.4 + r() * 0.3, (side === 1 ? 1 : -1) * (102 + r() * 6), r() * 6.3, k * 1.25]);
  }
  copies(group, palm(), twin(palms), windy);
  copies(group, smallTree(85), twin(trees), windy);
  copies(group, bush(), twin(tops), still);
  // grass, ferns and flowers on the cave tops (all lower than a crouching player)
  const caveTops = [];
  for (const [x, z, w, d, h, look, y = 0] of SOLID) {
    if (!(look === 'cave' || look === 'caveroof') || x < 0) continue;
    for (let i = 0, n = Math.round(w * d / 9); i < n; i++) {
      const px = x + (r() - 0.5) * (w - 0.8), pz = z + (r() - 0.5) * (d - 0.8);
      if (!solidAt(px, y + h + 0.5, pz) && !onSlope(px, pz, 0.4)) caveTops.push([px, y + h, pz, r() * 6.3, 0.9 + r() * 0.4]);
    }
  }
  const tops3 = k => twin(caveTops.filter((_, i) => i % 3 === k));
  // on the ground: bushes and broad leaves by walls and water, ferns, grass, flowers and mushrooms off the paths
  copies(group, bush(), spots(51, 75, { pad: 0.9, near: 2.2, open: 4, scale: [0.6, 0.8] }), windy);
  copies(group, bigLeaf(), spots(53, 60, { pad: 0.6, near: 2, open: 3 }), windy);
  copies(group, fern(), [...spots(55, 120, { pad: 0.5, near: 3.5, path: 0.6 }), ...tops3(1)], windy);
  copies(group, grass(), [...spots(57, 300, { pad: 0.3, path: 0.2 }), ...tops3(0)], windy);
  copies(group, flowers(), [...spots(59, 80, { pad: 0.4, path: 0.5 }), ...tops3(2)], still);
  copies(group, mushrooms(false), spots(61, 35, { pad: 0.3, near: 1.2, scale: [0.8, 1.4] }), still);
  // glowing mushrooms along the walls of the caves' tunnels and of the aqueduct
  const glow = [];
  for (const [x, z, w, d] of ROOFED) {
    if (x < 0) continue;
    for (let i = 0, n = Math.round(w * d / 28); i < n; i++) {
      const px = x + (r() - 0.5) * w, pz = z + (r() - 0.5) * d;
      if (!inBox(px, pz, 0.3) && inBox(px, pz, 0.9)) glow.push([px, 0, pz, r() * 6.3, 0.9 + r() * 0.6]);
    }
  }
  for (const s of SIDES) {
    if (s.f !== FLOOR || s.top < -0.01) continue;
    for (let t = s.from + 1; t < s.to - 1; t += 5) {
      if (r() < 0.55) continue;
      const [x, z] = along(s, t);
      glow.push([x + s.nx * 0.35, FLOOR, z + s.nz * 0.35, r() * 6.3, 0.9 + r() * 0.6]);
    }
  }
  copies(group, mushrooms(true), twin(glow), still);
  // vines down the temple's outer walls, the caves' faces, the stone bridge, the decks' edges and the cliffs (never
  // lower than 3.3 m over the ground, 2.4 m under the bridge, 4.2 m under a deck); roots hanging from the aqueduct's
  // roof and the caves' ceilings (2.4 and 3.4 m over the floor at the lowest)
  copies(group, vine(2, false), [
    ...onFaces(91, ['temple'], 0.14, [0.6, 1.7], (x, z, top) => top >= 6.9),
    ...onFaces(92, ['cave', 'caveroof'], 0.12, [0.5, 1.3]),
    ...onFaces(93, ['stonebridge'], 0.45, [0.3, 0.8]),
    ...onFaces(94, ['deck'], 0.12, [0.4, 0.9], (x, z) => !TEMPLE(x, z)),
    ...onFaces(95, ['cliff'], 0.07, [1, 2.5], (x, z, top) => top > 9.5),
  ], windy);
  const roots = [];
  for (const [x, z, w, d] of SLABS) {
    if (x < 0) continue;
    for (let i = 0, n = Math.round(w * d / 26); i < n; i++) roots.push([x + (r() - 0.5) * (w - 0.6), -0.6, z + (r() - 0.5) * (d - 0.6), r() * 6.3, 0.5 + r() * 0.5]);
  }
  for (const [x, z, w, d, , , y] of ROOFED) {
    if (x < 0) continue;
    for (let i = 0, n = Math.round(w * d / 22); i < n; i++) roots.push([x + (r() - 0.5) * (w - 0.6), y, z + (r() - 0.5) * (d - 0.6), r() * 6.3, 0.35 + r() * 0.2]);
  }
  copies(group, vine(2, true), twin(roots), windy);
  // banners
  const flags = [[], []];
  for (const [x, z, a, y] of both(BANNERS)) flags[x < 0 ? 1 : 0].push([x, y, z, a]);
  copies(group, banner(P.blue), flags[0], windy);
  copies(group, banner(P.red), flags[1], windy);
}

// ---------- all of it ----------
let dome = null, sprayAt = 0, SIDES = [];
export let FOG = null; // the map's fog (tests open it up to look over the whole map)
export function buildCanopy(group) {
  piles.clear(); flows.length = 0; CROWNS.length = 0;
  BARREL = barrel(); BRAZIER = brazier();
  STATUE = skull(P.lightStone, [P.gold, P.gold], 1.5);
  const ys = STATUE.position.filter((_, i) => i % 3 === 1), xs = STATUE.position.filter((_, i) => i % 3 === 0);
  LOW_Y = Math.min(...ys); SKULL_H = Math.max(...ys) - LOW_Y; SKULL_W = Math.max(...xs) - Math.min(...xs);
  for (const [x, z, w, d, h, look, y = 0] of BOXES) LOOKS[look](chunk(x, z), { x, z, w, d, h, look, y });
  for (const s of SLOPES) stairs(s);
  SIDES = sides();
  drawSides(SIDES);
  floors();
  temple();
  dress();
  const still = comicMaterial(), windy = comicMaterial(0.03);
  for (const p of piles.values()) group.add(new Mesh(p.geometry(), still));
  piles.clear();
  group.add(ground(), outside());
  water(group);
  dome = sky(group);
  plants(group, still, windy);
  // the light: the comic shapes take theirs from DAY (world.js), the players from these
  group.add(new HemisphereLight(0xe8f6ff, 0x7aa86a, 2.9));
  const sun = new DirectionalLight(0xfff0d0, 1.4);
  sun.position.copy(SUN);
  group.add(sun);
  return (FOG = new Fog(0xc8e8f2, 60, 200));
}

// Every frame: the water flows, the sky stays round the camera, spray rises where the falls land.
const at = new Vector3();
export function updateCanopy(now, dt = 0.016) {
  tickShapes(now);
  for (const [t, u, v] of flows) { t.offset.x = (t.offset.x + u * dt) % 1; t.offset.y = (t.offset.y + v * dt) % 1; }
  dome?.position.copy(eye);
  if (now > sprayAt) {
    sprayAt = now + 90;
    for (const [x, s, z0, z1, foot] of FALLS) if (Math.hypot(x - eye.x, (z0 + z1) / 2 - eye.z) < 70) spray(at.set(x + s * 0.6, foot + 0.2, z0 + Math.random() * (z1 - z0)), 0.3);
  }
}
