import { CanvasTexture, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector3 } from 'three';
import { canvas, dice, skullFace } from './paint.js';

// Cartoon effects: muzzle flashes, sparks and chips where bullets hit, and the purple poof of a reload. Every one is a
// flat picture that always faces you, cut from one painted sheet (CELL), so a whole effect is one draw call.
const CELL = { puff: 0, star: 1, sparkle: 2, skull: 3, flash: 4, glow: 5, chip: 6, dust: 7, shell: 8 };
const INK = '#17141d', IVORY = '#f0e4ce';

// The sheet: 4 x 3 pictures of 128 px, painted once at load.
function sheet() {
  const S = 128, g = canvas(4 * S, 3 * S);
  g.lineJoin = 'round';
  const at = (cell, draw) => { g.save(); g.translate((cell % 4) * S + S / 2, (cell >> 2) * S + S / 2); draw(); g.restore(); };
  const path = pts => { g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); };
  const star = (n, r0, r1, turn = -Math.PI / 2) => Array.from({ length: 2 * n }, (_, i) => { const a = turn + i * Math.PI / n, r = i % 2 ? r1 : r0; return [Math.cos(a) * r, Math.sin(a) * r]; });
  const inked = (pts, fill, w = 9) => { path(pts); g.strokeStyle = INK; g.lineWidth = w; g.stroke(); g.fillStyle = fill; g.fill(); };
  at(CELL.puff, () => { // a round cloud: dark below, light on top, inked
    const blob = () => { g.beginPath(); for (const [x, y, r] of [[-22, 8, 30], [20, 10, 28], [0, -14, 34], [-30, -10, 20], [30, -8, 20]]) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } };
    blob(); g.strokeStyle = INK; g.lineWidth = 12; g.stroke();
    blob(); g.fillStyle = '#542b82'; g.fill();
    g.save(); blob(); g.clip();
    g.fillStyle = '#9b55e8'; g.beginPath(); g.ellipse(-4, -8, 52, 38, 0, 0, 7); g.fill();
    g.fillStyle = '#d7a5ff'; g.beginPath(); g.ellipse(-12, -26, 24, 13, -0.3, 0, 7); g.fill();
    g.restore();
  });
  at(CELL.star, () => inked(star(5, 50, 21), IVORY, 10));
  at(CELL.sparkle, () => inked(star(4, 54, 12), '#fff', 8));
  at(CELL.skull, () => skullFace(g, 0, 0, 52, IVORY, INK, INK));
  at(CELL.flash, () => { // a jagged burst: orange, yellow, a white core
    const r = dice(4), spikes = Array.from({ length: 18 }, (_, i) => { const a = i * Math.PI / 9, q = i % 2 ? 26 + r() * 6 : 46 + r() * 14; return [Math.cos(a) * q, Math.sin(a) * q]; });
    inked(spikes, '#ff8a1f', 8);
    path(spikes.map(([x, y]) => [x * 0.66, y * 0.66])); g.fillStyle = '#ffe14a'; g.fill();
    g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(0, 0, 15, 0, 7); g.fill();
  });
  at(CELL.glow, () => { const s = g.createRadialGradient(0, 0, 0, 0, 0, 62); s.addColorStop(0, 'rgba(255, 236, 170, 0.95)'); s.addColorStop(0.35, 'rgba(255, 180, 80, 0.45)'); s.addColorStop(1, 'rgba(255, 140, 40, 0)'); g.fillStyle = s; g.fillRect(-64, -64, 128, 128); });
  at(CELL.chip, () => inked([[-30, -20], [8, -34], [34, -6], [20, 28], [-18, 30], [-36, 4]], '#ffffff', 10));
  at(CELL.dust, () => { g.beginPath(); for (const [x, y, r] of [[-16, 6, 26], [16, 8, 24], [0, -12, 28]]) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } g.strokeStyle = INK; g.lineWidth = 7; g.stroke(); g.fillStyle = '#ffffff'; g.fill(); });
  at(CELL.shell, () => { // a brass cartridge case, lying down
    inked([[-50, -17], [36, -17], [36, -22], [50, -22], [50, 22], [36, 22], [36, 17], [-50, 17]], '#f0ae1e', 10);
    g.fillStyle = '#ffe07a'; g.fillRect(-46, -12, 80, 8);
    g.fillStyle = '#a86a10'; g.fillRect(33, -17, 5, 34);
  });
  const t = new CanvasTexture(g.canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}
const MAP = sheet();

const vertexShader = `
attribute vec4 a, b; attribute vec3 c; varying vec2 vUv; varying vec4 vTint;
void main() {
  vec4 at = modelViewMatrix * vec4(a.xyz, 1.0);
  float s = sin(b.x), k = cos(b.x);
  vec2 q = position.xy * a.w;
  at.xy += vec2(k * q.x - s * q.y, s * q.x + k * q.y);
  gl_Position = projectionMatrix * at;
  vUv = (vec2(mod(b.y, 4.0), 2.0 - floor(b.y / 4.0)) + uv) / vec2(4.0, 3.0);
  vTint = vec4(c, b.z);
}`;
const fragmentShader = `
uniform sampler2D map; varying vec2 vUv; varying vec4 vTint;
void main() {
  vec4 t = texture2D(map, vUv);
  gl_FragColor = vec4(t.rgb * vTint.rgb, t.a * vTint.a);
  #include <colorspace_fragment>
}`;

// A pool of pictures that fly, spin, grow and fade. a: x, y, z, size; b: turn, picture, opacity; c: colour.
class Pool {
  constructor(max, onTop) {
    this.max = max;
    this.list = [];
    const g = new InstancedBufferGeometry().copy(new PlaneGeometry(1, 1));
    g.instanceCount = max;
    this.a = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.b = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.c = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    for (const k of 'abc') g.setAttribute(k, this[k]);
    this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader, fragmentShader, uniforms: { map: { value: MAP } }, transparent: true, depthWrite: false, depthTest: !onTop }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10; // after what it flies in front of
  }

  // One picture. at: where; way: m/s; size: m, from size to grow; life: s; fall: m/s² down; spin: rad/s.
  add(cell, at, { way = [0, 0, 0], size = 0.1, grow = size, life = 0.3, fall = 0, drag = 0, spin = 0, color = 0xffffff, alpha = 1, delay = 0, fade = 0.5 }) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ cell, p: new Vector3().copy(at), v: new Vector3(...way), size, grow, life, age: -delay, fall, drag, spin, turn: Math.random() * 6.3, color: new Color(color), alpha, fade });
  }

  // Moves everything on by dt seconds and writes what is drawn.
  update(dt) {
    this.list = this.list.filter(q => (q.age += dt) < q.life);
    const { a, b, c } = this;
    a.array.fill(0);
    this.list.forEach((q, i) => {
      if (q.age < 0) return; // not yet
      q.v.y -= q.fall * dt;
      q.v.multiplyScalar(Math.exp(-q.drag * dt));
      q.p.addScaledVector(q.v, dt);
      q.turn += q.spin * dt;
      const k = q.age / q.life, left = 1 - k;
      a.array.set([q.p.x, q.p.y, q.p.z, q.size + (q.grow - q.size) * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2)], i * 4);
      b.array.set([q.turn, q.cell, q.alpha * Math.min(1, left / q.fade)], i * 4);
      c.array.set([q.color.r, q.color.g, q.color.b], i * 3);
    });
    a.needsUpdate = b.needsUpdate = c.needsUpdate = true;
  }
}

// Where my muzzle shows, as a point in the world (main.js keeps it up to date): my tracers start there.
export const muzzleSpot = new Vector3();
export const world = new Pool(400, false); // in the map: impacts, other players' flashes
export const view = new Pool(120, true);   // in front of my gun: my flash and the reload poof, over everything
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const out = new Vector3(), side = new Vector3();

// A shot's flash: the burst, and a soft glow round it. size: m across.
export function muzzleFlash(pool, at, size) {
  pool.add(CELL.glow, at, { size: size * 2.6, grow: size * 3, life: 0.09, alpha: 0.85, fade: 0.8 });
  pool.add(CELL.flash, at, { size: size * 0.7, grow: size * rand(1, 1.25), life: 0.06, fade: 0.3 });
}

// The empty case of a shot, thrown out to the right of my gun at `at` (view space).
export function shell(at) {
  view.add(CELL.shell, at, { way: [rand(0.7, 1), rand(0.75, 1), rand(0, 0.2)], size: 0.04, life: 0.5, fall: 4.5, spin: rand(8, 16), fade: 0.2 });
}

// A puff of dust behind running feet at `at`.
let dust = 0x9a86c8; // the map's (world.js): the fortress's purple stone, the canopy's sand
export const setDust = color => { dust = color; };
export function footDust(at) {
  world.add(CELL.dust, at, { way: [rand(-0.2, 0.2), 0.5, rand(-0.2, 0.2)], size: 0.1, grow: 0.28, life: 0.4, spin: rand(-2, 2), color: dust, alpha: 0.7 });
}

// A bullet hit something at `at`. normal: the wall's, pointing out of it; bone: it hit a skeleton.
// Far off it is drawn bigger (k), so it looks about as big on screen as one close by.
export function impact(at, normal, bone = false) {
  const n = out.copy(normal).normalize(), p = side.copy(at).addScaledVector(n, 0.04);
  const k = Math.max(1, at.distanceTo(muzzleSpot) / 4);
  for (let i = 0; i < 8; i++) world.add(CELL.sparkle, p, { way: rand3(n, 3 * k, 2.5 * k), size: rand(0.14, 0.22) * k, grow: 0.09 * k, life: rand(0.25, 0.4), fall: 6 * k, drag: 3, spin: rand(-12, 12), color: i % 2 ? 0xffe14a : 0xffffff });
  for (let i = 0; i < 5; i++) world.add(CELL.chip, p, { way: rand3(n, 1.8 * k, 1.6 * k, 1.6 * k), size: rand(0.07, 0.12) * k, life: rand(0.45, 0.7), fall: 11 * k, spin: rand(-15, 15), color: bone ? 0xf0e4ce : [0x8a80a0, 0x6e6584, 0xa398b4][i % 3], fade: 0.3 });
  world.add(CELL.glow, p, { size: 0.25 * k, grow: 0.5 * k, life: 0.1, color: 0xffd36a, alpha: 0.9, fade: 0.8 });
  world.add(CELL.flash, p, { size: 0.12 * k, grow: 0.3 * k, life: 0.07, spin: rand(-3, 3), fade: 0.4 });
  world.add(bone ? CELL.star : CELL.dust, p, { way: n.clone().multiplyScalar(0.4 * k).toArray(), size: (bone ? 0.12 : 0.14) * k, grow: (bone ? 0.22 : 0.45) * k, life: 0.4, spin: rand(-3, 3), color: bone ? 0xffffff : 0xb7aecb, alpha: bone ? 1 : 0.8 });
}

// The purple poof round a gun at `at`, mine (view space) or someone else's (pool: world): clouds burst out, and stars, sparkles and little skulls fly off.
export function poof(at, size = 1, pool = view) {
  for (let i = 0; i < 7; i++) {
    const p = out.set(rand(-1, 1), rand(-0.7, 0.9), rand(-0.6, 0.6)).multiplyScalar(0.06 * size).add(at);
    pool.add(CELL.puff, p, { way: [p.x - at.x, p.y - at.y + 0.02, 0].map(v => v * 2.5), size: rand(0.07, 0.11) * size, grow: rand(0.17, 0.24) * size, life: rand(0.42, 0.55), drag: 4, spin: rand(-1.5, 1.5), delay: i * 0.012, fade: 0.4 });
  }
  for (let i = 0; i < 9; i++) {
    const a = rand(0, 6.3), cell = [CELL.star, CELL.sparkle, CELL.star, CELL.skull][i % 4];
    pool.add(cell, at, { way: [Math.cos(a) * rand(0.45, 0.75) * size, Math.sin(a) * rand(0.35, 0.6) * size + 0.25, pool === world ? rand(-0.6, 0.6) * size : 0], size: rand(0.022, 0.034) * size * (cell === CELL.skull ? 1.4 : 1), life: rand(0.5, 0.7), fall: 1.2, drag: 2.2, spin: cell === CELL.skull ? rand(-4, 4) : rand(-9, 9), delay: 0.05 + i * 0.01, color: cell === CELL.sparkle ? 0xfff6d8 : 0xffffff, fade: 0.35 });
  }
}

// One little sparkle or star drifting up near `at` (view space), while the gun is away.
export function twinkle(at) {
  const p = out.set(rand(-0.06, 0.06), rand(-0.03, 0.04), rand(-0.08, 0.08)).add(at);
  view.add(Math.random() < 0.6 ? CELL.sparkle : CELL.star, p, { way: [0, rand(0.04, 0.1), 0], size: rand(0.016, 0.028), grow: 0.004, life: rand(0.4, 0.6), spin: rand(-4, 4), color: Math.random() < 0.5 ? 0xd7a5ff : 0xfff6d8, fade: 0.5 });
}

// Skull Rush (skullrush.js): gold stars and sparkles bursting out of the Golden Skull at `at` as it is taken.
export function goldBurst(at) {
  for (let i = 0; i < 14; i++) {
    const a = rand(0, 6.3);
    world.add(i % 3 ? CELL.star : CELL.sparkle, at, { way: [Math.cos(a) * rand(1, 2.2), rand(1.2, 2.8), Math.sin(a) * rand(1, 2.2)], size: rand(0.1, 0.17), life: rand(0.5, 0.8), fall: 4, drag: 2, spin: rand(-9, 9), color: i % 2 ? 0xffd23a : 0xfff6d8, fade: 0.4 });
  }
  world.add(CELL.glow, at, { size: 0.4, grow: 1.4, life: 0.25, color: 0xffd23a, alpha: 0.8, fade: 0.8 });
}

// A puff of spray where a waterfall hits the water (canopyscene.js).
export function spray(at, wide = 2.5) {
  const p = out.set(rand(-wide, wide), 0, rand(-0.4, 0.4)).add(at);
  world.add(CELL.dust, p, { way: [rand(-0.3, 0.3), rand(0.6, 1.4), rand(-0.6, 0)], size: rand(0.3, 0.5), grow: rand(0.9, 1.3), life: rand(0.8, 1.2), drag: 1, spin: rand(-1, 1), color: 0xeafcff, alpha: 0.7, fade: 0.6 });
}

// One gold sparkle drifting up near the Golden Skull at `at`.
export function glint(at) {
  const p = out.set(rand(-0.35, 0.35), rand(-0.15, 0.35), rand(-0.35, 0.35)).add(at);
  world.add(Math.random() < 0.6 ? CELL.sparkle : CELL.star, p, { way: [0, rand(0.2, 0.5), 0], size: rand(0.06, 0.11), grow: 0.02, life: rand(0.5, 0.8), spin: rand(-4, 4), color: Math.random() < 0.5 ? 0xffd23a : 0xfff6d8, fade: 0.5 });
}

// A random way out from a wall: along its normal, plus some to every side (and up).
function rand3(n, along, wide, up = 0) {
  return [n.x * along * rand(0.5, 1) + rand(-wide, wide), n.y * along * rand(0.5, 1) + rand(-wide, wide) * 0.6 + up, n.z * along * rand(0.5, 1) + rand(-wide, wide)];
}

export function updateEffects(dt) {
  world.update(dt);
  view.update(dt);
}
