import { Group, Mesh, PlaneGeometry, SphereGeometry, MeshBasicMaterial, Color, BackSide, Float32BufferAttribute, Fog, HemisphereLight, DirectionalLight, Vector3 } from 'three';
import { Pile, comicMaterial, tickShapes } from './shapes.js';
import { LAYER } from './paint.js';
import { BOXES, SLOPES, CHANNELS, TUNNELS, WATER, FLOOR, DECK } from './canopy.js';
import { eye } from './player.js';

// The Lost Canopy, greybox: every box (canopy.js) drawn plainly in its material's colour, inside its outline, so the
// layout can be played and tested before it is dressed. Stone grey, rock darker, wood brown, the ground green on top,
// the bases' walls in their team's colour, the river blue.
const C = {
  stone: 0xa3aa9c, roof: 0x7f877c, rock: 0x6c7268, wood: 0xa8734a, trunk: 0x6e4b34, thatch: 0xc9a35c,
  grass: 0x5a9c4c, dirt: 0x86704f, water: 0x35a7d5, red: 0xe83245, blue: 0x3979e8, gold: 0xffc21a,
};
const STONE = ['temple', 'lintel', 'pillar', 'statue', 'terrace', 'stonebridge', 'block', 'arch', 'ruin', 'tower', 'basewall'];
const ROCK = ['cliff', 'cave', 'caveroof', 'rock', 'stone'];
const WOODEN = ['deck', 'rail', 'post', 'rope', 'plank', 'crate', 'barricade', 'hut'];
const plain = (color, more) => ({ color, vary: 0.06, ...more });
const rock = color => ({ color, layer: LAYER.rock, vary: 0.08 });
const SUN = new Vector3(0.2, 0.85, -0.45).normalize(); // as the jungle's (junglescene.js: DAY)

function drawBox(p, [x, z, w, d, h, look, y = 0]) {
  if (look === 'land') return p.box(x, y, z, w, h, d, plain(C.dirt), 'xXzZ').box(x, y + h - 0.001, z, w, 0.001, d, plain(C.grass, { ink: false }), 'Y');
  if (look === 'slab') return p.box(x, y, z, w, h, d, rock(C.rock), 'xXzZy').box(x, y + h - 0.001, z, w, 0.001, d, plain(C.grass, { ink: false }), 'Y');
  if (look === 'dais') return p.box(x, y, z, w, h, d, plain(C.gold));
  if (look === 'basewall') {
    p.box(x, y, z, w, h, d, plain(C.stone));
    return p.box(x, y + h - 1.4, z, w + 0.06, 0.4, d + 0.06, plain(x < 0 ? C.red : C.blue), 'xXzZ');
  }
  const color = STONE.includes(look) ? C.stone : look === 'roof' ? C.roof : ROCK.includes(look) ? C.rock : WOODEN.includes(look) ? C.wood : look === 'trunk' ? C.trunk : look === 'thatch' ? C.thatch : 0xff00ff;
  return p.box(x, y, z, w, h, d, ROCK.includes(look) ? rock(color) : plain(color));
}

// Stairs over a ramp: steps whose fronts sit on the slope you really walk on.
function stairs(p, [top, foot, across, width, axis = 'x', h = DECK, bottom = 0]) {
  const n = Math.max(2, Math.round(h / 0.25)), run = (foot - top) / n;
  for (let i = 0; i < n; i++) {
    const from = foot - run * i, to = foot - run * (i + 1), mid = (from + to) / 2, len = Math.abs(run) + 0.02, tall = h * (i + 0.5) / n + 0.02, look = plain(i % 2 ? C.stone : C.roof);
    if (axis === 'x') p.box(mid, bottom - 0.02, across, len, tall, width, look, 'xXzZY');
    else p.box(across, bottom - 0.02, mid, width, tall, len, look, 'xXzZY');
  }
}

let dome = null;
export let FOG = null; // the map's fog (tests open it up to look over the whole map)
export function buildCanopy(group) {
  const p = new Pile(11);
  for (const b of BOXES) drawBox(p, b);
  for (const s of SLOPES) stairs(p, s);
  for (const [x0, z0, x1, z1] of TUNNELS) p.box((x0 + x1) / 2, FLOOR - 0.01, (z0 + z1) / 2, x1 - x0, 0.01, z1 - z0, rock(C.roof), 'Y'); // the aqueduct's floor
  group.add(new Mesh(p.geometry(), comicMaterial()));
  const water = new MeshBasicMaterial({ color: C.water });
  for (const [x, z, w, d] of CHANNELS) {
    const m = new Mesh(new PlaneGeometry(w, d), water);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, WATER, z);
    group.add(m);
  }
  // the sky: a dome round the camera, drawn behind everything; inside what phones draw (150 m), or its middle is cut away
  const g = new SphereGeometry(140, 24, 12), pos = g.attributes.position, col = [], c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const k = pos.getY(i) / 140;
    if (k < -0.02) c.set(0x3f7f4a); else c.set(0xd8f1fb).lerp(new Color(0x7cc6f2), Math.min(1, k * 3));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  dome = Object.assign(new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, depthWrite: false, fog: false })), { renderOrder: -10, frustumCulled: false });
  group.add(dome);
  group.add(new HemisphereLight(0xe8f6ff, 0x7aa86a, 2.9));
  const sun = new DirectionalLight(0xfff0d0, 1.4);
  sun.position.copy(SUN);
  group.add(sun);
  return (FOG = new Fog(0xc8e8f2, 60, 200));
}

export function updateCanopy(now) {
  tickShapes(now);
  dome?.position.copy(eye);
}
