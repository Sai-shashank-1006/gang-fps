import { Mesh, BufferGeometry, Float32BufferAttribute, ShaderMaterial, DoubleSide, HemisphereLight, DirectionalLight, Fog, Color, Vector3 } from 'three';
import { dice, PALETTE } from './paint.js';

// The sky: purple twilight, a big moon, stars, clouds, and a castle behind each base whose windows glow in that team's
// colour. It is all flat shapes in one mesh, without pictures: one draw call, and sharp on every screen.
export const LIGHT = new Vector3(0, 0.75, 0.66); // where the moonlight comes from: the north, so it favours neither team
const FOG = 0x6f5b9e;
const RAD = Math.PI / 180, UP = new Vector3(0, 1, 0);
const pos = [], tone = [], drift = []; // per corner: direction, colour + how much it covers the sky, rad/s it drifts

// One convex shape. cover 0 = see-through, 1 = solid; a list of two gives [first half of the corners, the rest].
const tint = new Color();
function shape(points, color, cover = 1, speed = 0) {
  const { r, g, b } = tint.set(color).convertLinearToSRGB(), n = points.length; // mixed as painted, not as light
  const put = i => { pos.push(...points[i]); tone.push(r, g, b, Array.isArray(cover) ? cover[i < n / 2 ? 0 : 1] : cover); drift.push(speed); };
  for (let i = 2; i < n; i++) [0, i - 1, i].forEach(put);
}

// A drawing board on the sky, facing az degrees (0 = the Red end, 90 = north, 180 = the Blue end) and el degrees up.
// It turns x (right) and y (up), in degrees, into a direction to look in.
function board(az, el) {
  const c = new Vector3(Math.cos(el * RAD) * Math.cos(az * RAD), Math.sin(el * RAD), Math.cos(el * RAD) * Math.sin(az * RAD));
  const right = new Vector3().crossVectors(c, UP).normalize(), up = new Vector3().crossVectors(right, c);
  return (x, y) => c.clone().addScaledVector(right, Math.tan(x * RAD)).addScaledVector(up, Math.tan(y * RAD)).normalize().toArray();
}
const round = (at, x, y, rx, ry = rx, n = 10, turn = 0) => Array.from({ length: n }, (_, i) => {
  const a = i / n * 2 * Math.PI + turn;
  return at(x + Math.cos(a) * rx, y + Math.sin(a) * ry);
});

function moon() {
  const at = board(90, 28), r = dice(2);
  shape(round(at, 0, 0, 8.4, 8.4, 28), '#cdb4dc', 0.5); // a pale ring round it
  shape(round(at, 0, 0, 7.6, 7.6, 28), '#f0e4ce');
  for (const [x, y, w, h] of [[-2.9, 0.9, 1.75, 1.5], [2.7, 1.1, 1.6, 1.4]]) { // two big craters: is that a face?
    shape(round(at, x, y, w, h, 9, 0.3), '#cbb8ac');
    shape(round(at, x + 0.2, y - 0.25, w * 0.72, h * 0.72, 9, 0.3), '#b8a3a6');
  }
  shape([at(-0.5, -1.9), at(0.6, -1.9), at(0, -0.8)], '#cbb8ac');
  for (let i = 0; i < 9; i++) { const a = r() * 7, q = 3.6 + r() * 3, s = 0.25 + r() * 0.5; shape(round(at, Math.cos(a) * q, Math.sin(a) * q, s, s * 0.85, 7, a), '#dccbb8'); }
}

function stars() {
  const r = dice(8);
  for (let i = 0; i < 170; i++) {
    const at = board(r() * 360, 12 + 72 * Math.sqrt(r())), s = 0.14 + r() * r() * 0.75, t = s * 0.28;
    for (const [w, h] of [[s, t], [t, s]]) shape([at(-w, 0), at(0, -h), at(w, 0), at(0, h)], '#f6ecdc', 0.45 + r() * 0.55);
  }
}

// A cloud: round puffs on a flat base, drawn three times: its dark edge, its body, the light on top.
function cloud(az, el, size, seed) {
  const at = board(az, el), r = dice(seed), puffs = [];
  for (let x = -3; x <= 3; x += 1.1) puffs.push([x * size, (3.1 - Math.abs(x)) * 0.34 * size, (1.15 - Math.abs(x) * 0.18 + r() * 0.35) * size]);
  const pass = (grow, dx, dy, k, color) => {
    for (const [x, y, q] of puffs) shape(round((a, b) => at(a, Math.max(b, -0.35 * size - grow)), x + dx * q, y + dy * q, q * k + grow, (q * k + grow) * 0.8, 9, seed), color, 1, 0.003);
  };
  pass(0.32, 0, 0, 1, '#3d2d74');
  pass(0, 0, 0, 1, '#8467b6');
  pass(0, 0.06, 0.24, 0.72, '#a98bd3');
}

// A far-off castle: towers with pointed roofs, the light on their moon side (moonward: 1 = right, -1 = left).
function castle(az, glow, moonward) {
  const at = board(az, 0), EDGE = '#2a1e55', WALL = '#59458f', LIT = '#7660ae', ROOF = '#3c2d70';
  const DEEP = -30, rect = (x, y, w, h, c, g = 0) => shape([at(x - w / 2 - g, y - g), at(x + w / 2 + g, y - g), at(x + w / 2 + g, y + h + g), at(x - w / 2 - g, y + h + g)], c);
  const window = (x, y, s) => { shape([at(x - s, y), at(x + s, y), at(x + s, y + s * 2), at(x, y + s * 3.4), at(x - s, y + s * 2)], glow); };
  const tower = (x, w, h, roof) => {
    rect(x, DEEP, w, h - DEEP, EDGE, 0.28);
    rect(x, DEEP, w, h - DEEP, WALL);
    rect(x + moonward * w * 0.36, DEEP, w * 0.28, h - DEEP, LIT);
    rect(x, h - 0.6, w * 1.24, 1.1, EDGE, 0.25);
    rect(x, h - 0.6, w * 1.24, 1.1, LIT);
    if (roof) {
      for (const [g, c] of [[0.35, EDGE], [0, ROOF]]) shape([at(x - w * 0.72 - g * 1.5, h + 0.5 - g), at(x + w * 0.72 + g * 1.5, h + 0.5 - g), at(x, h + roof + g * 2.2)], c);
      shape([at(x + moonward * w * 0.72, h + 0.5), at(x + moonward * w * 0.3, h + 0.5), at(x, h + roof)], '#54409a');
      rect(x, h + roof - 0.1, 0.12, 2.1, EDGE);
      shape([at(x, h + roof + 2), at(x + 1.7, h + roof + 1.5), at(x, h + roof + 1)], glow);
    } else for (let i = -1; i <= 1; i++) rect(x + i * w * 0.46, h + 0.5, w * 0.24, 0.8, LIT);
    for (let y = h - 3; y > 4; y -= 4.2) window(x - moonward * w * 0.1, y, Math.min(0.42, w * 0.11));
  };
  rect(0, DEEP, 62, 5.5 - DEEP, EDGE, 0.28);
  rect(0, DEEP, 62, 5.5 - DEEP, '#4b3a80');
  for (let x = -30; x <= 30; x += 2.4) rect(x, 5.5, 1.2, 0.9, '#4b3a80');
  for (const t of [[-31, 3.4, 10, 4.5], [30, 3.6, 11.5, 5], [-21, 2.6, 13, 0], [21.5, 2.8, 12.5, 4], [-12, 3.2, 17.5, 6], [12.5, 3, 16, 0], [5.6, 2.6, 21, 6.2], [-4.6, 2.2, 19, 5], [0.4, 5.4, 15, 0]]) tower(...t);
}

// Low hills all round, with crosses and bare trees, and behind the warehouse a giant's hand reaching out of them.
function hills() {
  const r = dice(17);
  for (const [color, base, rough, step] of [['#6a4f9b', 5, 4, 9], ['#463575', 2.5, 3, 7]]) {
    let last = base;
    for (let az = 0; az < 360; az += step) {
      const next = az + step >= 360 ? base : base + r() * rough, a = board(az, 0), b = board(az + step, 0);
      shape([a(0, -75), b(0, -75), b(0, next), a(0, last)], color);
      last = next;
    }
  }
  const at = board(270, 0), rod = (x0, y0, x1, y1, w, c, g) => {
    const d = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / d * (w + g), ny = (x1 - x0) / d * (w + g);
    shape([at(x0 - nx, y0 - ny), at(x1 - nx, y1 - ny), at(x1 + nx, y1 + ny), at(x0 + nx, y0 + ny)], c);
    for (const [x, y] of [[x0, y0], [x1, y1]]) shape(round(at, x, y, w * 1.45 + g, w * 1.45 + g, 8), c);
  };
  const fingers = [[-7, 12, -11.5, 17, -13, 22], [-3, 14, -4.6, 21, -4.2, 27], [1.6, 14.5, 2, 22, 3.6, 28.5], [6, 13, 8.2, 19.5, 11, 24.5], [8, 6, 14, 10, 17, 15]];
  for (const [g, c] of [[0.45, '#2a1e55'], [0, '#8f78bd']]) {
    for (const x of [-3, 2.6]) rod(x, -20, x * 1.2, 6, 1.5, c, g);
    for (const [x0, y0, x1, y1, x2, y2] of fingers) { rod(x0 * 0.5, 5, x0, y0, 1.05, c, g); rod(x0, y0, x1, y1, 0.95, c, g); rod(x1, y1, x2, y2, 0.8, c, g); }
  }
  for (const az of [52, 68, 112, 127, 222, 238, 304, 322]) { // bare trees and crosses on the hills
    const p = board(az, 0), twig = (x, y, a, len, w, n) => {
      const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len, dx = Math.sin(a) * w, dy = Math.cos(a) * w;
      shape([p(x - dx, y + dy), p(x + dx, y - dy), p(x1 + dx * 0.6, y1 - dy * 0.6), p(x1 - dx * 0.6, y1 + dy * 0.6)], '#2e2259');
      if (n) for (const s of [-1, 1]) twig(x1, y1, a + s * (0.3 + r() * 0.5), len * (0.6 + r() * 0.2), w * 0.6, n - 1);
    };
    twig(0, 0, Math.PI / 2 + (r() - 0.5) * 0.2, 7.5 + r() * 3, 0.55, 3);
  }
}

// The glowing gradient behind it all is worked out per pixel; shapes cover it as much as they say.
const vertexShader = `
attribute vec4 tone; attribute float drift; uniform float time; varying vec3 vDir; varying vec4 vTone;
void main() {
  float s = sin(drift * time), c = cos(drift * time);
  vDir = vec3(c * position.x + s * position.z, position.y, c * position.z - s * position.x);
  vTone = tone;
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * vDir, 1.0)).xyww; // as far away as can be
}`;
const fragmentShader = `
uniform vec3 low, mid, high, top, moon; varying vec3 vDir; varying vec4 vTone;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = mix(low, mid, smoothstep(0.02, 0.3, d.y));
  c = mix(c, high, smoothstep(0.25, 0.6, d.y));
  c = mix(c, top, smoothstep(0.55, 1.0, d.y));
  float m = max(dot(d, moon), 0.0);
  c += vec3(0.5, 0.36, 0.42) * (pow(m, 60.0) * 0.5 + pow(m, 8.0) * 0.3);
  c = mix(c, vTone.rgb, vTone.a);
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // no stripes in the gradient
  gl_FragColor = vec4(c, 1.0);
}`;

const time = { value: 0 };
export function buildSky(scene) {
  const cube = [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  for (const turn of [p => p, ([x, y, z]) => [z, y, -x], ([x, y, z]) => [-x, y, -z], ([x, y, z]) => [-z, y, x], ([x, y, z]) => [x, z, -y], ([x, y, z]) => [x, -z, y]]) shape(cube.map(turn), '#000', 0);
  stars();
  moon();
  cloud(77, 20.5, 1.5, 3); // one across the moon's foot
  for (const [az, el, size, seed] of [[18, 25, 1.9, 5], [-24, 19, 2.3, 7], [42, 34, 1.3, 9], [118, 33, 1.6, 11], [146, 21, 2.2, 13], [196, 27, 1.9, 15], [226, 36, 1.4, 17], [262, 34, 2, 19], [300, 24, 2.1, 21], [328, 37, 1.3, 23]]) cloud(az, el, size, seed);
  hills();
  castle(0, '#ff6a5e', 1);
  castle(180, '#6fa8ff', -1);
  const g = new BufferGeometry();
  for (const [name, list, size] of [['position', pos, 3], ['tone', tone, 4], ['drift', drift, 1]]) g.setAttribute(name, new Float32BufferAttribute(list, size));
  const c = hex => ({ value: new Color(hex).convertLinearToSRGB() });
  const sky = new Mesh(g, new ShaderMaterial({
    vertexShader, fragmentShader, side: DoubleSide, depthWrite: false,
    uniforms: { time, low: c('#c585c4'), mid: c('#7d5bb5'), high: c('#463489'), top: c('#1f1850'), moon: { value: new Vector3(...board(90, 28)(0, 0)) } },
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 1; // after the walls, so only the sky that shows is worked out
  scene.add(sky);

  scene.fog = new Fog(FOG, 30, 190); // the far end of the long lane goes hazy
  // For the players; the map brings its own light (shapes.js). They are lit brighter than the walls, from every side,
  // so that a skeleton stands out wherever it is.
  scene.add(new HemisphereLight(0xffffff, 0xcfc2dc, 3.1));
  const light = new DirectionalLight(PALETTE.ivory, 1.4);
  light.position.copy(LIGHT);
  scene.add(light);
}

export const updateSky = now => { time.value = now / 1000; };
