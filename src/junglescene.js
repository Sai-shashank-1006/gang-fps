import {
  Group, Mesh, InstancedMesh, Matrix4, Quaternion, Euler, Vector3, Color, BufferGeometry, Float32BufferAttribute, SphereGeometry, PlaneGeometry,
  MeshBasicMaterial, CanvasTexture, RepeatWrapping, SRGBColorSpace, BackSide, DoubleSide, Fog, HemisphereLight, DirectionalLight, Sprite, SpriteMaterial,
} from 'three';
import { Pile, comicMaterial, tickShapes } from './shapes.js';
import { LAYER, dice, skullFace } from './paint.js';
import { skull, skullBoard, banner, barrel, bones, rope } from './props.js';
import { BOXES, SLOPES, CHANNELS, PATHS, WATER, FLOOR, DECK } from './jungle.js';
import { MAPS } from './rules.js';
import { spray } from './effects.js';
import { eye } from './player.js';

// Jungle Ruins dressed up (jungle.js has where everything is; world.js builds what you bump into from the same
// numbers). Every box is drawn as its look says, inside its own outline, so what you see is what stops you; what has
// no box (plants, torches, banners, vines) has no collision and is either low, thin, or out of reach.
// A bright tropical day: the sun high in the south-east, a blue sky, and colours from the brief's palette.
const P = {
  darkStone: 0x454b50, stone: 0x69736f, lightStone: 0xa0a58b, moss: 0x728c43,
  darkGreen: 0x245b38, green: 0x4f9a47, leaf: 0x83c94e, pale: 0xb1dd68,
  darkWood: 0x70462f, wood: 0xa96b3f, lightWood: 0xc89059,
  deep: 0x176d9b, water: 0x35a7d5, foam: 0x79d9ef,
  red: 0xe83245, blue: 0x3979e8, ink: 0x17141d, bone: 0xe8dcc0, flame: 0xffb84a,
};
const SUN = new Vector3(0.2, 0.85, -0.45).normalize(); // high in the south, a little east: it favours neither team much
export const DAY = { moon: SUN, shade: new Vector3(0.6, 0.66, 0.66), sun: new Vector3(0.68, 0.64, 0.52) }; // shapes.js: setLight
const { x: MX, z: MZ } = MAPS.jungle;
const rock = (color, more) => ({ color, layer: LAYER.rock, vary: 0.08, ...more });
const brick = (color, more) => ({ color, layer: LAYER.brick, vary: 0.05, ...more });
const oak = (color, more) => ({ color, layer: LAYER.wood, vary: 0.1, ...more });
const plain = (color, more) => ({ color, vary: 0.07, ...more });
const team = x => (x < 0 ? P.red : P.blue); // Red's end is the west
const STEP = 0.25; // m: how high a stair step is

// ---------- the boxes, each drawn as its look ----------
const LOOKS = {
  land(p, { x, z, w, d, h, y }) { // only its banks show: the top is the painted ground
    p.at();
    p.box(x, y, z, w, h - 0.2, d, rock(P.darkStone), 'xXzZ');
    p.box(x, -0.2, z, w + 0.06, 0.2, d + 0.06, plain(P.moss, { ink: false }), 'xXzZ');
  },
  cliff(p, { x, z, w, d, h, y }) {
    const top = y + h;
    p.at();
    p.box(x, y, z, w, h, d, rock(P.stone), 'xXzZ');
    for (let k = 1; k * 2.3 < top - 1; k++) p.box(x, k * 2.3 - 0.2, z, w + 0.14, 0.34, d + 0.14, rock(k % 2 ? P.darkStone : P.lightStone, { ink: false }), 'xXzZ');
    p.box(x, top - 0.4, z, w + 0.3, 0.4, d + 0.3, plain(P.moss), 'xXzZY');
  },
  temple(p, { x, z, w, d, h }) {
    p.at();
    const front = z - d / 2; // its face, towards the courtyard (south)
    p.box(x, 0, z, w, h, d, brick(P.stone), 'xXzZ');
    p.box(x, h, z + 1, w - 3, 2.4, d - 3, brick(P.lightStone));                // its tiers, out of reach
    p.box(x, h + 2.4, z + 2, w - 9, 2, d - 7, brick(P.stone));
    p.box(x, h + 4.4, z + 2.5, 4, 1.6, 4, brick(P.lightStone));
    for (const [y, inset] of [[h - 0.3, 0.2], [h + 2.1, 1.7], [h + 4.1, 4.7]]) p.box(x, y, z + inset * 0.6, w - inset * 2 + 0.4, 0.35, d - inset * 2 + 0.4, plain(P.moss));
    p.box(x, 3, front - 0.02, 4.2, 3.2, 0.06, plain(0x1d1a22, { ink: [0, 1, 1, 1] }), 'z');   // the dark doorway
    p.box(x, 6.2, front, 5.4, 0.5, 0.5, brick(P.lightStone));                                  // its lintel
    for (const s of [-1, 1]) p.rod([x + s * 3.4, 3, front + 0.15], [x + s * 3.4, 9.6, front + 0.15], 0.4, 0.36, 8, rock(P.lightStone)); // half in the wall
    p.at(x, 0, front - 0.05, Math.PI);
    skullBoard(p, 0, 8.4, 0, 2.3, 0.35, P.bone, P.ink, 1);                                    // the giant carved skull
    for (const s of [-1, 1]) skullBoard(p, s * 8.2, 5, 0, 0.8, 0.15, P.lightStone, P.darkStone, 1);
    p.at();
  },
  terrace(p, { x, z, w, d, h }) {
    p.at();
    p.box(x, 0, z, w, h - 0.25, d, brick(P.stone), 'xXzZ');
    p.box(x, h - 0.25, z, w + 0.1, 0.25, d + 0.1, rock(P.lightStone));
    for (const s of [-1, 1]) { p.at(x + s * 7.5, 0, z - d / 2, Math.PI); skullBoard(p, 0, 1.4, 0, 0.6, 0.1, P.lightStone, P.darkStone, 1); }
    p.at();
  },
  altar(p, { x, z, w, d, h }) {
    p.at();
    p.box(x, 0, z, w, h - 0.3, d, brick(P.stone), 'xXzZ');
    p.box(x, h - 0.3, z, w + 0.2, 0.3, d + 0.2, rock(P.lightStone));
    p.box(x, h, z, 1.7, 0.08, 1.7, rock(P.darkStone));   // the Golden Skull's place, flat enough to stand on
    p.box(x, h + 0.08, z, 1.1, 0.03, 1.1, plain(0xd9b24a));
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
      p.at(x, 0, z, k * Math.PI / 2);
      skullBoard(p, s * 4.1, 1.3, d / 2, 0.55, 0.12, P.lightStone, P.darkStone, 1);
    }
    p.at();
  },
  pillar(p, { x, z, w, h, y }) {
    const r = w * 0.56, top = y + h, whole = h > 2;
    p.at();
    p.box(x, y, z, w + 0.3, 0.35, w + 0.3, rock(P.darkStone));
    p.rod([x, y + 0.35, z], [x, top - (whole ? 0.35 : 0), z], r, r * 0.94, 8, rock(P.lightStone));
    if (whole) p.box(x, top - 0.35, z, w + 0.35, 0.35, w + 0.35, rock(P.stone));
    else for (const [dx, dz, k] of [[-0.15, 0.1, 0.25], [0.18, -0.12, 0.12]]) p.box(x + dx, top, z + dz, 0.4, k, 0.35, rock(P.lightStone));
    p.box(x, y + 0.35, z, w + 0.05, 0.25, w + 0.05, plain(P.moss, { ink: false }), 'xXzZ');
  },
  ruin(p, { x, z, w, d, h }) {
    p.at();
    p.box(x, 0, z, w, h, d, brick(P.lightStone), 'xXzZY');
    const long = w > d, n = Math.max(1, Math.round((long ? w : d) / 1.2)), r = dice(Math.round(x * 7 + z * 13));
    for (let i = 0; i < n; i++) { // loose capstones on top, and moss
      if (r() < 0.45) continue;
      const t = (i + 0.5) / n - 0.5, k = 0.15 + r() * 0.3;
      p.box(x + (long ? t * w : 0), h, z + (long ? 0 : t * d), long ? w / n * 0.8 : d + 0.05, k, long ? d + 0.05 : d / n * 0.8, rock(r() < 0.5 ? P.stone : P.lightStone));
    }
    p.box(x, 0, z, w + 0.04, 0.45, d + 0.04, plain(P.moss, { ink: false }), 'xXzZ');
  },
  block(p, { x, z, w, d, h, y }) {
    p.at();
    p.box(x, y, z, w, h - 0.15, d, rock(P.stone));
    p.box(x, y + h - 0.15, z, w + 0.06, 0.15, d + 0.06, plain(P.moss));
  },
  crate(p, { x, z, w, h }) {
    p.at();
    for (let k = 0, n = Math.max(1, Math.round(h / w)); k < n; k++) p.at(x, k * h / n, z, k * 0.25).box(0, 0, 0, w, h / n, w, { color: P.wood, layer: LAYER.crate, vary: 0.08 });
    p.at();
  },
  rock(p, { x, z, w, d, h }) {
    p.at();
    p.box(x, 0, z, w, h * 0.7, d, rock(P.stone));
    p.box(x + 0.1, h * 0.7, z - 0.05, w * 0.75, h * 0.3, d * 0.7, rock(P.lightStone));
    p.box(x + 0.1, h - 0.06, z - 0.05, w * 0.6, 0.08, d * 0.55, plain(P.moss, { ink: false }), 'Y');
  },
  stone(p, { x, z, w, h, y }) {
    p.at();
    p.rod([x, y, z], [x, y + h, z], w * 0.55, w * 0.48, 7, rock(P.stone));
  },
  palm() {}, // its trunk's box: the tree itself is one of the plants (palms below)
  giant(p, b) { (b.x < 0 ? giantTree : rockColumn)(p, b); },
  root(p, { x, z, w, d, h }) {
    p.at();
    const long = w > d, a = long ? [x - w / 2, 0.15, z] : [x, 0.15, z - d / 2], b = long ? [x + w / 2, h * 0.6, z] : [x, h * 0.6, z + d / 2];
    if (x < 0) p.rod(a, b, Math.min(w, d) * 0.55, Math.min(w, d) * 0.4, 6, oak(P.darkWood));
    else p.box(x, 0, z, w, h, d, rock(P.darkStone));
  },
  deck(p, { x, z, w, d, h, y }) {
    p.at();
    if (x < 0) { // wooden canopy platform
      p.box(x, y, z, w, h, d, oak(P.wood));
      for (const s of [-1, 1]) p.box(x, y - 0.3, z + s * (d / 2 - 0.3), w - 0.2, 0.3, 0.3, oak(P.darkWood));
    } else { // stone balcony
      p.box(x, y, z, w, h, d, brick(P.lightStone));
      p.box(x, y - 0.5, z, w - 0.6, 0.5, d - 0.6, rock(P.stone), 'xXzZy'); // 2.6 m up: room to walk under
    }
  },
  post(p, { x, z, w, h }) {
    p.at();
    if (x < 0) p.rod([x, 0, z], [x, h, z], w * 0.55, w * 0.5, 6, oak(P.darkWood));
    else p.box(x, 0, z, w, h, w, rock(P.stone));
  },
  tunnel(p, { x, z, w, d, h }) {
    p.at();
    p.box(x, 0, z, w, h, d, x < 0 ? brick(P.lightStone) : rock(P.darkStone));
    p.box(x, 0, z, w + 0.04, 0.5, d + 0.04, plain(P.moss, { ink: false }), 'xXzZ');
  },
  roof(p, { x, z, w, d, h, y }) {
    p.at();
    p.box(x, y, z, w, h, d, x < 0 ? rock(P.stone) : rock(P.darkStone));
    p.box(x, y + h, z, w - 0.4, 0.25, d - 0.4, plain(P.moss), 'xXzZY');
  },
  basewall(p, { x, z, w, d, h }) {
    p.at();
    p.box(x, 0, z, w, h, d, brick(P.stone), 'xXzZ');
    p.box(x, h - 1.4, z, w + 0.1, 0.4, d + 0.02, plain(team(x)), 'xXzZ');
    p.box(x, h, z, w + 0.2, 0.3, d + 0.2, rock(P.lightStone));
    for (let i = 0, n = Math.max(1, Math.round(d / 1.6)); i < n; i++) p.box(x, h + 0.3, z - d / 2 + (i + 0.5) * d / n, w + 0.1, 0.55, d / n * 0.55, rock(P.stone));
  },
  hut(p, { x, z, w, d, h }) {
    const s = Math.sign(x);
    p.at();
    p.box(x, 0, z, w, h, d, brick(P.lightStone), 'xXzZ');
    p.box(x, h, z, w + 0.6, 0.3, d + 0.6, oak(P.darkWood));
    p.box(x, h + 0.3, z, w, 0.9, d, plain(team(x)), 'xXzZY'); // a cloth roof in the team's colour
    p.at(x - s * (w / 2 + 0.02), 0, z, -s * Math.PI / 2);
    skullBoard(p, 0, 2.3, 0, 1.4, 0.15, P.bone, team(x), 1.5); // the team's skull, facing the field
    p.at();
  },
  bridge(p, { x, z, w, d, h, y }) {
    p.at();
    const along = w > d ? 'x' : 'z', long = Math.max(w, d), wide = Math.min(w, d), n = Math.round(long / 0.5);
    for (let i = 0; i < n; i++) { // the planks, across the way you walk
      const t = (i + 0.5) / n * long - long / 2;
      if (along === 'x') p.box(x + t, y + 0.05, z, long / n * 0.9, h - 0.05, wide, oak(i % 3 ? P.wood : P.lightWood));
      else p.box(x, y + 0.05, z + t, wide, h - 0.05, long / n * 0.9, oak(i % 3 ? P.wood : P.lightWood));
    }
    for (const s of [-1, 1]) { // beams under the edges, posts and rope rails
      const off = s * (wide / 2 - 0.15);
      if (along === 'x') p.box(x, y - 0.2, z + off, long + 0.2, 0.3, 0.3, oak(P.darkWood)); else p.box(x + off, y - 0.2, z, 0.3, 0.3, long + 0.2, oak(P.darkWood));
      const ends = [-1, 1].map(e => (along === 'x' ? [x + e * long / 2, y + h, z + off] : [x + off, y + h, z + e * long / 2]));
      for (const [ex, ey, ez] of ends) p.rod([ex, ey, ez], [ex, ey + 1.1, ez], 0.09, 0.08, 5, oak(P.darkWood));
      rope(p, [ends[0][0], y + h + 1, ends[0][2]], [ends[1][0], y + h + 1, ends[1][2]], 0.25, 0.035, 8);
    }
  },
  walkway(p, { x, z, w, d, h, y }) {
    p.at();
    p.box(x, y, z, w, h, d, brick(P.lightStone));
    p.box(x, y - 0.15, z, w, 0.15, d - 0.6, rock(P.stone), 'xXzZy'); // thin, so whoever wades under it has headroom
  },
  barrel(p, { x, z }) { p.at(x, 0, z, x).add(BARREL); p.at(); },
  pot(p, { x, z }) { p.at(x, 0, z, x + z).add(POT); p.at(); },
  torch(p, { x, z, y }) { p.at(x, y, z).add(TORCH); p.at(); },
  sign(p, { x, z, w, d }) { p.at(x, 0, z, w < d ? -Math.sign(x) * Math.PI / 2 : 0).add(SIGN); p.at(); }, // facing whoever comes from the middle
  camp(p, { x, z }) { p.at(x, 0, z).add(CAMP); p.at(); },
};

// The western twin of the rock column: a giant jungle tree, its crown far out of reach.
function giantTree(p, { x, z, w, h }) {
  const r = w * 0.58, look = oak(P.darkWood), q = dice(5);
  p.at();
  p.rod([x, 0, z], [x, h * 0.65, z], r, r * 0.72, 10, look);
  for (let i = 0; i < 6; i++) { // buttress roots, inside the box
    const t = i / 6 * 2 * Math.PI + 0.3;
    p.rod([x + Math.cos(t) * r * 0.6, 1.8, z + Math.sin(t) * r * 0.6], [x + Math.cos(t) * (w / 2 + 0.15), 0, z + Math.sin(t) * (w / 2 + 0.15)], 0.45, 0.2, 5, look);
  }
  for (let i = 0; i < 5; i++) { // branches up into the crown
    const t = i / 5 * 2 * Math.PI + q(), a = [x, h * 0.55 + i * 0.5, z], b = [x + Math.cos(t) * 4.5, h * 0.8 + q() * 2, z + Math.sin(t) * 4.5];
    p.rod(a, b, 0.6, 0.3, 6, look);
    canopyBlob(p, b[0], b[1] + 0.8, b[2], 3 + q() * 1.2, i % 2 ? P.green : P.leaf);
  }
  canopyBlob(p, x, h + 1.5, z, 4.2, P.green);
}
function rockColumn(p, { x, z, w, h }) {
  const q = dice(9);
  p.at();
  for (let y = 0, k = 0; y < h; k++) { // rough stacked blocks, a little in and out
    const tall = 1.6 + q() * 1.4, top = Math.min(h, y + tall), dx = (q() - 0.5) * 0.3, dz = (q() - 0.5) * 0.3;
    p.box(x + dx, y, z + dz, w + 0.25 - q() * 0.35, top - y, w + 0.25 - q() * 0.35, rock(k % 2 ? P.stone : P.darkStone));
    y = top;
  }
  p.box(x, h, z, w + 0.6, 0.5, w + 0.6, plain(P.moss));
  canopyBlob(p, x, h + 1.2, z, 2.2, P.green);
}
// A lumpy ball of leaves.
function canopyBlob(p, x, y, z, s, color) {
  const keep = p.matrix.clone();
  p.at(x, y, z, s * 3, 0, 0, s);
  for (const [a, b, c, k] of [[0, 0, 0, 1], [0.55, -0.15, 0.2, 0.7], [-0.5, -0.1, -0.25, 0.75], [0.1, 0.35, -0.45, 0.6], [-0.2, -0.3, 0.5, 0.65]]) {
    p.rod([a, b - k * 0.55, c], [a, b + k * 0.55, c], k * 0.85, k * 0.55, 7, plain(color, { vary: 0.12 }));
  }
  p.matrix.copy(keep);
}

// Stairs over a ramp: steps whose fronts sit on the slope you really walk on. [top, foot, across, width, axis, h, bottom].
function stairs(p, [top, foot, across, width, axis = 'x', h = DECK, bottom = 0]) {
  const n = Math.max(2, Math.round(h / STEP)), run = (foot - top) / n;
  const wood = (h < 1.5 && !(axis === 'x' && Math.abs(across + 10) < 1)) || (h > 3.2 && across < 0); // to the bridges, and the west's canopy platform
  const look = i => (wood ? oak(i % 2 ? P.wood : P.lightWood) : rock(i % 2 ? P.stone : P.lightStone));
  p.at();
  for (let i = 0; i < n; i++) { // each step's top is the slope's height at its middle
    const from = foot - run * i, to = foot - run * (i + 1), mid = (from + to) / 2, len = Math.abs(run) + 0.02, tall = h * (i + 0.5) / n + 0.02;
    if (axis === 'x') p.box(mid, bottom - 0.02, across, len, tall, width, look(i), 'xXzZY');
    else p.box(across, bottom - 0.02, mid, width, tall, len, look(i), 'xXzZY');
  }
}

// ---------- the ground, the water and the sky ----------
const PX = 8; // pixels per metre of the painted ground
const GX = x => (x + MX) * PX, GZ = z => (MZ - z) * PX;
function paintGround() {
  const c = Object.assign(document.createElement('canvas'), { width: 2 * MX * PX, height: 2 * MZ * PX }), g = c.getContext('2d'), r = dice(31);
  g.fillStyle = '#4f9a47';
  g.fillRect(0, 0, c.width, c.height);
  const blot = (x, z, rad, color, a) => { g.globalAlpha = a; g.fillStyle = color; g.beginPath(); g.ellipse(GX(x), GZ(z), rad * PX, rad * PX * (0.6 + r() * 0.5), r() * 3, 0, 7); g.fill(); g.globalAlpha = 1; };
  for (let i = 0; i < 900; i++) blot((r() * 2 - 1) * MX, (r() * 2 - 1) * MZ, 0.6 + r() * 2.2, ['#3f8a3e', '#5aa64c', '#2f6f3a', '#6db252'][i % 4], 0.55);
  // sand: the courtyard round the altar, the paths, and the bases' floors
  const sand = '#d2a868';
  g.fillStyle = sand;
  g.beginPath(); g.ellipse(GX(0), GZ(0), 17 * PX, 14 * PX, 0, 0, 7); g.fill();
  g.strokeStyle = sand; g.lineCap = g.lineJoin = 'round';
  for (const [w, ...pts] of PATHS) { g.lineWidth = w * PX; g.beginPath(); for (const [x, z] of pts) g.lineTo(GX(x), GZ(z)); g.stroke(); }
  for (const s of [-1, 1]) {
    g.fillStyle = '#c9a26a'; g.fillRect(GX(s > 0 ? 48 : -64), GZ(16), 16 * PX, 32 * PX);
    g.strokeStyle = team(s) === P.red ? '#e83245' : '#3979e8'; g.lineWidth = 0.6 * PX; g.globalAlpha = 0.85; // the spawn's octagon
    g.beginPath(); for (let i = 0; i <= 8; i++) { const t = (i + 0.5) / 8 * 2 * Math.PI; g.lineTo(GX(s * 56.5 + Math.cos(t) * 5.5), GZ(Math.sin(t) * 5.5)); } g.stroke(); g.globalAlpha = 1;
  }
  for (let i = 0; i < 260; i++) { // grass creeping over the sand's edges, and stones in it
    const x = (r() * 2 - 1) * MX, z = (r() * 2 - 1) * MZ;
    blot(x, z, 0.3 + r() * 0.9, r() < 0.7 ? '#4f9a47' : '#b79466', 0.5);
  }
  // paving: under the altar, in front of the temple
  g.fillStyle = '#a0a58b';
  g.fillRect(GX(-8.5), GZ(8.5), 17 * PX, 17 * PX);
  g.fillRect(GX(-5), GZ(24), 10 * PX, 8 * PX);
  g.strokeStyle = '#7b806b'; g.lineWidth = 1;
  for (let k = -8; k <= 8; k += 1.7) { g.beginPath(); g.moveTo(GX(k), GZ(8.5)); g.lineTo(GX(k), GZ(-8.5)); g.moveTo(GX(-8.5), GZ(k)); g.lineTo(GX(8.5), GZ(k)); g.stroke(); }
  // shadows of everything standing on the ground, thrown away from the sun
  g.filter = 'blur(4px)'; g.fillStyle = '#10301c'; g.globalAlpha = 0.35;
  for (const [x, z, w, d, h, look, y = 0] of BOXES) {
    if (look === 'land' || y > 0.5 || y < -0.5 || h < 0.5) continue;
    const k = Math.min(h, 8), ox = -SUN.x / SUN.y * k * 0.5, oz = -SUN.z / SUN.y * k * 0.5;
    g.fillRect(GX(x - w / 2 + ox), GZ(z + d / 2 + oz), (w + Math.abs(ox)) * PX, (d + Math.abs(oz)) * PX);
  }
  g.filter = 'none'; g.globalAlpha = 1;
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The tops of the land boxes, at y = 0, painted.
function ground() {
  const pos = [], uv = [];
  for (const [x, z, w, d, , look] of BOXES) {
    if (look !== 'land') continue;
    const a = x - w / 2, A = x + w / 2, c = z - d / 2, C = z + d / 2, U = v => (v + MX) / (2 * MX), V = v => (v + MZ) / (2 * MZ);
    for (const [px, pz] of [[a, C], [A, C], [A, c], [a, C], [A, c], [a, c]]) { pos.push(px, 0, pz); uv.push(U(px), V(pz)); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return new Mesh(g, new MeshBasicMaterial({ map: paintGround(), color: 0xeeeeee }));
}

// Water: a painted surface that flows. Streams run south, the river east.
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
const flows = []; // [texture, metres a second along u, along v]
function water(group) {
  const flow = waterTexture(false), fall = waterTexture(true), still = new MeshBasicMaterial({ map: flow });
  for (const [x, z, w, d] of CHANNELS) {
    const along = d > w, plane = new PlaneGeometry(w, d), uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) along ? uv.setXY(i, uv.getX(i) * w / 6, uv.getY(i) * d / 8) : uv.setXY(i, uv.getY(i) * d / 6, uv.getX(i) * w / 8); // the river's pictures turned to run along it
    const m = new Mesh(plane, still);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, WATER, z);
    group.add(m);
  }
  flows.push([flow, 0, 0.09]);
  // The waterfall in the north-east, from the cliff top; in the north-west a smaller one out of a cave.
  for (const [x, top, wide] of [[28, 8, 6], [-28, 3.2, 3.6]]) {
    const plane = new PlaneGeometry(wide, top - WATER, 1, 1), uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide / 5, uv.getY(i) * (top - WATER) / 6);
    const m = new Mesh(plane, new MeshBasicMaterial({ map: fall }));
    m.position.set(x, (top + WATER) / 2, MZ - 0.12);
    m.rotation.y = Math.PI;
    group.add(m);
    falls.push(new Vector3(x, WATER + 0.2, MZ - 1.2));
  }
  flows.push([fall, 0, 0.55]);
}
const falls = [];

// The sky: a dome that follows the camera and is drawn first, behind everything; hills, clouds and the sun on it.
function sky(group) {
  const dome = new Group(), g = new SphereGeometry(140, 24, 12), col = [], p = g.attributes.position, c = new Color();
  for (let i = 0; i < p.count; i++) {
    const k = p.getY(i) / 140; // below the horizon: more jungle, as far as you can see
    if (k < -0.02) c.set(0x3f7f4a); else c.set(0xd8f1fb).lerp(new Color(0x7cc6f2), Math.min(1, k * 3)).lerp(new Color(0x3a8ee0), Math.max(0, k - 0.35));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  const behind = m => Object.assign(m, { renderOrder: -10, frustumCulled: false });
  const flat = () => new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false, depthTest: false });
  dome.add(behind(new Mesh(g, flat())));
  const hills = new Pile(3), q = dice(3);
  for (const [r, low, high, color, seed] of [[130, 9, 24, 0x7fb38c, 0.7], [124, 4, 14, 0x55965f, 2.1]]) { // rolling jungle hills all round: far ones paler
    const n = 160, top = a => low + (high - low) * (0.5 + 0.3 * Math.sin(3 * a + seed) + 0.2 * Math.sin(7 * a + 2 * seed) + 0.1 * Math.sin(19 * a + seed));
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, at = (t, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
      hills.face([at(a, -40), at(b, -40), at(b, top(b)), at(a, top(a))], { color, ink: false });
    }
  }
  for (let i = 0; i < 14; i++) { // clouds
    const a = q() * 2 * Math.PI, el = 0.25 + q() * 0.35, r = 118, s = 6 + q() * 8;
    hills.at(Math.cos(a) * r * Math.cos(el), r * Math.sin(el), Math.sin(a) * r * Math.cos(el), -a + Math.PI / 2);
    for (let k = 0; k < 5; k++) { // puffs: short rods pointing at the middle, so they look round from there
      const px = (k - 2) * s * 0.42, py = (k % 2 ? 0.12 : -0.05) * s, r = s * (k === 2 ? 0.42 : 0.3);
      hills.rod([px, py, -0.5 - k * 0.1], [px, py, 0.5 - k * 0.1], r, r, 9, { color: k % 2 ? 0xffffff : 0xeef5fa, ink: false });
    }
  }
  const m = new Mesh(hills.geometry(), new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false, depthTest: false }));
  dome.add(Object.assign(behind(m), { renderOrder: -9 }));
  const sun = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), sg = sun.getContext('2d'), grad = sg.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, '#fffdf0'); grad.addColorStop(0.3, '#fff3b0'); grad.addColorStop(1, 'rgba(255, 240, 170, 0)');
  sg.fillStyle = grad; sg.fillRect(0, 0, 64, 64);
  const disc = new Sprite(new SpriteMaterial({ map: new CanvasTexture(sun), depthTest: false, depthWrite: false, fog: false }));
  disc.position.copy(SUN).multiplyScalar(110);
  disc.scale.setScalar(26);
  dome.add(Object.assign(behind(disc), { renderOrder: -8 }));
  group.add(dome);
  return dome;
}

// ---------- plants and props: one instanced mesh each, so a hundred bushes cost one draw ----------
function palm() {
  const p = new Pile(21), q = p.r, h = 6.5, bend = [0.9, 0, 0.3];
  let a = [0, 0, 0];
  for (let i = 1; i <= 6; i++) { // the trunk, curving, in rings
    const t = i / 6, b = [bend[0] * t * t, h * t, bend[2] * t * t];
    p.rod(a, b, 0.24 - t * 0.06, 0.24 - t * 0.07, 7, oak(i % 2 ? P.wood : P.lightWood, { layer: LAYER.plain }), false);
    a = b;
  }
  for (let i = 0; i < 8; i++) { // fronds drooping out from the top
    const t = i / 8 * 2 * Math.PI + q() * 0.3, len = 3 + q() * 0.8, out = [Math.cos(t), 0, Math.sin(t)], side = [-out[2], 0, out[0]];
    const pt = (k, w, drop) => [a[0] + out[0] * len * k + side[0] * w, a[1] + 0.4 * Math.sin(k * 2.2) * 1.2 - drop * k * k, a[2] + out[2] * len * k + side[2] * w];
    const look = plain(i % 2 ? P.green : P.leaf, { vary: 0.1 });
    for (let k = 0; k < 4; k++) {
      const k0 = k / 4, k1 = (k + 1) / 4, w0 = 0.55 * Math.sin(Math.PI * Math.max(0.15, k0)), w1 = 0.55 * Math.sin(Math.PI * k1);
      const quad = [pt(k0, -w0, 2), pt(k1, -w1, 2), pt(k1, w1, 2), pt(k0, w0, 2)];
      p.face(quad, look).face([...quad].reverse(), look);
    }
  }
  for (let i = 0; i < 3; i++) p.rod([a[0] + 0.15 * Math.cos(i * 2), a[1] - 0.25, a[2] + 0.15 * Math.sin(i * 2)], [a[0] + 0.15 * Math.cos(i * 2), a[1] - 0.05, a[2] + 0.15 * Math.sin(i * 2)], 0.13, 0.13, 5, plain(0x6b4a2a));
  return p;
}
function bush() {
  const p = new Pile(23);
  for (const [x, z, s, c] of [[0, 0, 0.75, P.green], [0.55, 0.15, 0.5, P.leaf], [-0.5, 0.2, 0.55, P.darkGreen], [0.1, -0.5, 0.45, P.leaf]]) {
    p.rod([x, 0, z], [x, s * 1.25, z], s, s * 0.45, 7, plain(c, { vary: 0.12 }));
  }
  return p.outline(0.035);
}
function fern() {
  const p = new Pile(25), q = p.r;
  for (let i = 0; i < 7; i++) {
    const t = i / 7 * 2 * Math.PI + q() * 0.4, out = [Math.cos(t), Math.sin(t)], len = 0.9 + q() * 0.4, look = plain(i % 2 ? P.leaf : P.pale, { vary: 0.1 });
    const pt = (k, w) => [out[0] * len * k - out[1] * w, 0.7 * Math.sin(k * 2.3) * 0.8, out[1] * len * k + out[0] * w];
    for (let k = 0; k < 3; k++) {
      const k0 = k / 3, k1 = (k + 1) / 3, w0 = 0.16 * (1 - k0), w1 = 0.16 * (1 - k1);
      const quad = [pt(k0, -w0), pt(k1, -w1), pt(k1, w1), pt(k0, w0)];
      p.face(quad, look).face([...quad].reverse(), look);
    }
  }
  return p;
}
function bigLeaf() { // broad tropical leaves on stems
  const p = new Pile(27), q = p.r;
  for (let i = 0; i < 4; i++) {
    const t = i / 4 * 2 * Math.PI + q(), h = 0.7 + q() * 0.6, tip = [Math.cos(t) * 0.5, h, Math.sin(t) * 0.5];
    p.rod([0, 0, 0], tip, 0.03, 0.025, 4, plain(P.darkGreen), false);
    p.at(tip[0], tip[1], tip[2], -t + Math.PI / 2, -0.6, 0);
    p.slab([[0, -0.05], [0.32, 0.25], [0.28, 0.65], [0, 0.85], [-0.28, 0.65], [-0.32, 0.25]], 0.02, plain(i % 2 ? P.green : P.leaf, { vary: 0.1 }));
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
    p.at(x, h, z);
    p.slab([[0, -0.1], [0.07, -0.03], [0.1, 0.07], [0, 0.11], [-0.1, 0.07], [-0.07, -0.03]].map(([a, b]) => [a, b]), 0.02, plain(c, { glow: 1.1 }));
    p.at();
  }
  return p;
}
function mushrooms() {
  const p = new Pile(33);
  for (const [x, z, s, c] of [[0, 0, 1, 0xd9483a], [0.22, 0.1, 0.7, 0xe8a23a], [-0.15, 0.18, 0.6, 0xd9483a]]) {
    p.rod([x, 0, z], [x, 0.2 * s, z], 0.04 * s, 0.035 * s, 5, plain(P.bone));
    p.rod([x, 0.18 * s, z], [x, 0.3 * s, z], 0.16 * s, 0.03, 7, plain(c));
  }
  return p.outline(0.012);
}
function torch() {
  const p = new Pile(35);
  p.rod([0, 0, 0], [0, 1.3, 0], 0.06, 0.05, 5, oak(P.darkWood));
  p.rod([0, 1.25, 0], [0, 1.45, 0], 0.08, 0.2, 6, plain(P.darkStone));
  p.rod([0, 1.45, 0], [0, 1.95, 0], 0.16, 0, 5, plain(P.flame, { glow: 2.1, ink: false }));
  p.rod([0, 1.45, 0], [0, 1.72, 0], 0.1, 0, 5, plain(0xfff1a0, { glow: 2.4, ink: false }));
  return p;
}
function sign() {
  const p = new Pile(45);
  p.rod([0, 0, 0], [0, 1.45, 0], 0.06, 0.06, 5, oak(P.darkWood)).box(0, 1.02, 0.08, 0.9, 0.42, 0.06, oak(P.lightWood));
  p.at(0, 1.23, 0.12).slab([[-0.28, -0.09], [0.12, -0.09], [0.12, -0.16], [0.32, 0], [0.12, 0.16], [0.12, 0.09], [-0.28, 0.09]], 0.02, plain(P.darkWood, { ink: false })); // an arrow: to the skull
  return p.at();
}
function camp() { // a fire ring and two logs to sit on, 2.8 x 1.8 m, 0.45 m high
  const p = new Pile(43);
  for (let i = 0; i < 8; i++) { const t = i / 8 * 2 * Math.PI; p.box(Math.cos(t) * 0.62, 0, Math.sin(t) * 0.62, 0.3, 0.22, 0.3, rock(P.stone)); }
  p.box(0, 0, 0, 0.9, 0.04, 0.9, plain(0x3a2a22, { ink: false }), 'Y').rod([-0.3, 0.1, 0], [0.3, 0.15, 0.1], 0.07, 0.07, 5, oak(P.darkWood)).rod([0, 0.1, -0.3], [0.1, 0.15, 0.3], 0.07, 0.07, 5, oak(P.darkWood));
  p.rod([0, 0.12, 0], [0, 0.55, 0], 0.22, 0, 5, plain(P.flame, { glow: 2, ink: false })).rod([0, 0.12, 0], [0, 0.36, 0], 0.13, 0, 5, plain(0xfff1a0, { glow: 2.3, ink: false }));
  for (const s of [-1, 1]) p.rod([s * 1.18, 0.22, 0.75], [s * 1.18, 0.22, -0.75], 0.21, 0.21, 7, oak(P.wood));
  return p;
}
function vase() {
  const p = new Pile(37), look = plain(0xb8653a, { vary: 0.15 });
  const ring = [[0, 0.12], [0.12, 0.2], [0.32, 0.24], [0.5, 0.16], [0.58, 0.09], [0.66, 0.11]];
  for (let i = 1; i < ring.length; i++) p.rod([0, ring[i - 1][0], 0], [0, ring[i][0], 0], ring[i - 1][1], ring[i][1], 7, look, false);
  return p.outline(0.015);
}
function vine(len) { // hangs down from (0, 0, 0)
  const p = new Pile(39), q = p.r;
  let a = [0, 0, 0];
  for (let i = 1; i <= 5; i++) {
    const b = [Math.sin(i * 1.3) * 0.08, -len * i / 5, 0];
    p.rod(a, b, 0.03, 0.03, 4, plain(P.darkGreen, { ink: false }), false);
    if (q() < 0.8) p.at(b[0], b[1], b[2] + 0.02, q() * 6).slab([[0, 0], [0.12, 0.08], [0, 0.22], [-0.12, 0.08]], 0.01, plain(i % 2 ? P.green : P.leaf)), p.at();
    a = b;
  }
  return p;
}

const put = new Matrix4(), at = new Vector3(), turn = new Quaternion(), tilt = new Euler(), size = new Vector3();
function copies(group, pile, places, material) {
  if (!places.length) return;
  const m = new InstancedMesh(pile.geometry(), material, places.length);
  places.forEach(([x, y, z, way = 0, scale = 1, lean = 0], i) => m.setMatrixAt(i, put.compose(at.set(x, y, z), turn.setFromEuler(tilt.set(lean, way, 0)), size.setScalar(scale))));
  m.computeBoundingSphere();
  group.add(m);
}

// Where plants may grow: on land, off the paths and the sand, clear of every box. near: only this close to a wall,
// cliff or the water, where they hide nobody in the open.
const dist = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - t * dx, z - az - t * dz); };
const onPath = (x, z, pad) => (x / 17) ** 2 + (z / 14) ** 2 < 1.15 || Math.abs(x) > 47 || PATHS.some(([w, ...pts]) => pts.slice(1).some((b, i) => dist(x, z, pts[i], b) < w / 2 + pad));
const onSlope = (x, z, pad) => SLOPES.some(([top, foot, across, w, axis = 'x']) => {
  const along = axis === 'x' ? x : z, side = axis === 'x' ? z : x;
  return Math.abs(side - across) < w / 2 + pad && along > Math.min(top, foot) - pad && along < Math.max(top, foot) + pad;
});
const inBox = (x, z, pad) => BOXES.some(([bx, bz, w, d, h, look, y = 0]) => look !== 'land' && y < 1.5 && Math.abs(x - bx) < w / 2 + pad && Math.abs(z - bz) < d / 2 + pad);
const inWater = (x, z, pad) => CHANNELS.some(([cx, cz, w, d]) => Math.abs(x - cx) < w / 2 + pad && Math.abs(z - cz) < d / 2 + pad);
function spots(seed, n, { pad = 0.6, near = 0, path = 1 } = {}) {
  const r = dice(seed), out = [];
  for (let tries = 0; out.length < n && tries < n * 60; tries++) {
    const x = (r() * 2 - 1) * (MX - 1.5), z = (r() * 2 - 1) * (MZ - 1.5);
    if (inBox(x, z, pad) || inWater(x, z, pad) || onPath(x, z, path) || onSlope(x, z, pad)) continue;
    if (near && !inBox(x, z, near) && !inWater(x, z, near) && Math.abs(x) < MX - near && Math.abs(z) < MZ - near) continue;
    out.push([x, 0, z, r() * 6.3, 0.8 + r() * 0.5]);
  }
  return out;
}

// ---------- all of it ----------
let BARREL, POT, TORCH, SIGN, CAMP; // built once, copied into the map's one big pile wherever a box says
let dome = null, sprayAt = 0;
export function buildJungle(group) {
  BARREL = barrel(); POT = vase(); TORCH = torch(); SIGN = sign(); CAMP = camp();
  const p = new Pile(7), still = comicMaterial(), windy = comicMaterial(0.03);
  for (const [x, z, w, d, h, look, y = 0] of BOXES) LOOKS[look](p, { x, z, w, d, h, look, y });
  for (const s of SLOPES) stairs(p, s);
  // the north-west cave the spring falls out of, and vines over the temple's face, the passages and the platforms
  p.at().box(-28, 0, MZ - 0.02, 4.6, 3.6, 0.04, plain(0x1d1a22, { ink: [0, 1, 1, 1] }), 'z');
  const vines = new Pile(40);
  for (const [x, y, z, len] of [[-9.5, 10, 29.9, 3.5], [-6, 10, 29.9, 2.2], [7.5, 10, 29.9, 3], [10.2, 10, 29.9, 2], [-40, 3.8, -16.1, 1.6], [-38.5, 3.8, -16.1, 1.8], [-41.5, 3.8, -7.9, 1.6],
    [-44.9, 3.5, 34, 1.4], [-37.1, 3.5, 38, 1.3], [-42, 3.5, 40.1, 1.4], [40, 3.8, -16.1, 1.2], [-17, 7, 38.9, 3], [17, 7, 38.9, 2.6], [-33, 8, 43.9, 4], [24, 8, 43.9, 3.5]]) vines.at(x, y, z).add(vine(len));
  p.add(vines.at());
  // stone skulls on the temple's pillars, and on the courtyard's tall pillars
  for (const [x, y, z, e] of [[-5.5, 7.5, 25.5, P.red], [5.5, 7.5, 25.5, P.blue], [-9, 3.2, 12, P.darkStone], [9, 3.2, 12, P.darkStone]]) p.at(x, y, z, x < 0 ? 0.4 : -0.4, 0, 0, 2.2).add(skull(P.lightStone, [e, e], 1.3));
  p.at();
  group.add(new Mesh(p.geometry(), still));
  group.add(ground());
  water(group);
  dome = sky(group);
  // banners: on the temple's face, and on the bases' walls, facing the field
  const flags = [[], []]; // blue's, red's
  flags[1].push([-7.2, 9.9, 29.85, Math.PI]); flags[0].push([7.2, 9.9, 29.85, Math.PI]);
  for (const s of [-1, 1]) for (const z of [-13.5, 13.5]) flags[s < 0 ? 1 : 0].push([s * 47.95, 5.6, z, -s * Math.PI / 2]);
  copies(group, banner(P.blue), flags[0], windy);
  copies(group, banner(P.red), flags[1], windy);
  // plants. Palms: on their trunks' boxes in the courtyard, and on the cliff tops round the edge, out of reach. Bushes
  // and broad leaves by walls and water, ferns, grass, flowers and mushrooms anywhere off the paths. None of them
  // stops you (you walk through leaves); none is big enough to hide a standing player in the open.
  const palms = BOXES.filter(b => b[5] === 'palm').map(([x, z]) => [x, 0, z, x * 0.37, 1]);
  for (const s of [-1, 1]) palms.push(...[[54, 8, 22], [60, 8, 36], [52, 8, 40], [54, 8, -22], [60, 8, -36], [14, 7, 42], [22, 7, 42.5], [43, 6, -41], [46, 6, -35]]
    .map(([x, y, z], i) => [s * x, y, z, s * x + z, 0.95 + (i % 3) * 0.12]));
  copies(group, palm(), palms, windy);
  copies(group, bush(), spots(51, 70, { pad: 0.9, near: 2.5 }), windy);
  copies(group, bigLeaf(), spots(53, 40, { pad: 0.6, near: 2 }), windy);
  copies(group, fern(), spots(55, 70, { pad: 0.5, near: 3.5, path: 0.6 }), windy);
  copies(group, grass(), spots(57, 160, { pad: 0.3, path: 0.2 }), windy);
  copies(group, flowers(), spots(59, 50, { pad: 0.4, path: 0.5 }), still);
  copies(group, mushrooms(), spots(61, 24, { pad: 0.3, near: 1.2 }), still);
  // big bushes along the cliff tops, so the edge reads as a wall of jungle
  const tops = [];
  for (const [x, z, w, d, h, look, y = 0] of BOXES) if (look === 'cliff' && y + h >= 6) for (let i = 0, n = Math.round((w + d) / 6); i < n; i++) {
    const t = (i + 0.5) / n, edge = w > d ? [x - w / 2 + t * w, z + (i % 2 ? 0.3 : -0.3) * d] : [x + (i % 2 ? 0.3 : -0.3) * w, z - d / 2 + t * d];
    tops.push([edge[0], y + h, edge[1], i, 1.6 + (i % 3) * 0.4]);
  }
  copies(group, bush(), tops, still);
  copies(group, bones(3), [[15.4, 0, 7.8], [-15.4, 0, 7.8], [16.5, 0, -12.2], [-16.5, 0, -12.2], [11.5, 0, -33], [-11.5, 0, -33], [3, 0, -39.5]].map(([x, y, z], i) => [x, y, z, i * 1.7]), still);
  // the light: the comic shapes take theirs from DAY (world.js), the players from these
  group.add(new HemisphereLight(0xe8f6ff, 0x7aa86a, 2.9));
  const sun = new DirectionalLight(0xfff0d0, 1.4);
  sun.position.copy(SUN);
  group.add(sun);
  return new Fog(0xc8e8f2, 50, 200);
}

// Every frame: the water flows, the sky stays round the camera, spray rises at the waterfalls.
export function updateJungle(now, dt) {
  tickShapes(now);
  for (const [t, u, v] of flows) { t.offset.x = (t.offset.x + u * dt) % 1; t.offset.y = (t.offset.y + v * dt) % 1; }
  dome?.position.copy(eye);
  if (now > sprayAt) {
    sprayAt = now + 90;
    for (const f of falls) if (f.distanceTo(eye) < 70) spray(f, f.x > 0 ? 2.6 : 1.5);
  }
}
