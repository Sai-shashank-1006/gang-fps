import { CanvasTexture, DataArrayTexture, DataTexture, RepeatWrapping, LinearMipmapLinearFilter, LinearFilter, SRGBColorSpace } from 'three';

// Every picture on the map is painted here in code when the game loads: nothing to download, and one place to change
// the look. The stone, wood and shingle patterns are near white: they are multiplied with the colour of what they cover.
export const PALETTE = {
  env: 0x393343, stone: 0x696071, dark: 0x393441, wood: 0x76503b, red: 0xe83245, blue: 0x3979e8, ivory: 0xf0e4ce, ink: 0x17141d,
  gold: 0xffc21a, // the menus' yellow: the crown, the lanterns
};
const INK = '#17141d', IVORY = '#f0e4ce', RED = '#e83245', BLUE = '#3979e8', GOLD = '#ffc21a';

// Random numbers that come out the same every time, so everybody's map has its cracks in the same places.
export function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h = w) {
  const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  g.lineCap = g.lineJoin = 'round';
  return g;
}
const grey = v => `rgb(${v * 255 | 0}, ${v * 255 | 0}, ${Math.min(255, v * 262) | 0})`; // a touch of blue in it

// A shaky hand-drawn line through the points [[x, y], …].
function scribble(g, pts, r, shake = 2) {
  g.beginPath();
  pts.forEach(([x, y], i) => {
    if (!i) return g.moveTo(x, y);
    const [px, py] = pts[i - 1], n = Math.max(1, Math.hypot(x - px, y - py) / 22 | 0);
    for (let k = 1; k <= n; k++) g.lineTo(px + (x - px) * k / n + (k < n ? (r() - 0.5) * 2 * shake : 0), py + (y - py) * k / n + (k < n ? (r() - 0.5) * 2 * shake : 0));
  });
  g.stroke();
}

// One stone: a wobbly four-sided shape, light along its top, shaded along its bottom, now and then cracked.
function stone(g, pts, shade, r) {
  const [a, b, c, d] = pts, path = () => { g.beginPath(); for (const [x, y] of pts) g.lineTo(x, y); g.closePath(); };
  g.save();
  g.lineWidth = 12; // its own colour as a round-cornered border
  g.fillStyle = g.strokeStyle = grey(shade);
  path(); g.fill(); g.stroke();
  g.clip();
  g.restore();
  g.lineWidth = 5;
  g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  scribble(g, [[d[0], d[1] - 8], [a[0], a[1]], [b[0] - 8, b[1]]], r, 1.5);
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(23, 20, 29, 0.2)';
  scribble(g, [[b[0], b[1] + 10], [c[0], c[1]], [d[0] + 10, d[1]]], r, 1.5);
  const w = b[0] - a[0], h = d[1] - a[1], x = a[0] + w * (0.25 + r() * 0.5), y = a[1];
  if (r() < 0.22) { // a crack from the top
    g.strokeStyle = 'rgba(23, 20, 29, 0.6)';
    g.lineWidth = 3;
    scribble(g, [[x, y - 4], [x + (r() - 0.5) * 24, y + h * 0.35], [x + (r() - 0.5) * 40, y + h * 0.65]], r, 4);
  } else if (r() < 0.4) { // a few chips
    g.fillStyle = 'rgba(23, 20, 29, 0.22)';
    for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(a[0] + w * (0.2 + r() * 0.6), a[1] + h * (0.3 + r() * 0.5), 3 + r() * 5, 2 + r() * 3, r() * 3, 0, 7); g.fill(); }
  }
}

// --- Patterns that repeat. Each is a layer of one stacked texture, so the whole map is drawn with one material. ---
const N = 512;
export const LAYER = { plain: 0, brick: 1, wood: 2, shingle: 3, crate: 4, rock: 5 };

function brick(g) { // six rows of three stones
  const r = dice(7), H = N / 6;
  g.fillStyle = '#3c3646';
  g.fillRect(0, 0, N, N);
  for (let row = 0; row < 6; row++) {
    const cuts = [0, 1 / 3 + (r() - 0.5) * 0.14, 2 / 3 + (r() - 0.5) * 0.14, 1].map(c => c * N + (row % 2) * N / 6);
    for (let i = 0; i < 3; i++) {
      const j = () => (r() - 0.5) * 7, x0 = cuts[i] + 10, x1 = cuts[i + 1] - 10, y0 = row * H + 10, y1 = (row + 1) * H - 10;
      const pts = [[x0 + j(), y0 + j()], [x1 + j(), y0 + j()], [x1 + j(), y1 + j()], [x0 + j(), y1 + j()]], shade = 0.8 + r() * 0.2, seed = r() * 1e9 | 0;
      for (const shift of [0, -N]) stone(g, pts.map(([x, y]) => [x + shift, y]), shade, dice(seed)); // over the edge and back in
    }
  }
}

function wood(g) { // five planks side by side, the grain running up
  const r = dice(21), W = N / 5;
  for (let i = 0; i < 5; i++) {
    const x = i * W, shade = 0.78 + r() * 0.22;
    g.fillStyle = grey(shade);
    g.fillRect(x, 0, W, N);
    g.fillStyle = 'rgba(255, 255, 255, 0.28)';
    g.fillRect(x + 6, 0, 7, N);
    g.strokeStyle = 'rgba(23, 20, 29, 0.28)';
    g.lineWidth = 3;
    for (let k = 0; k < 3; k++) { // grain
      const gx = x + W * (0.28 + 0.24 * k) + (r() - 0.5) * 10, y0 = r() * N, len = 90 + r() * 200;
      for (const s of [0, -N]) scribble(g, [[gx, y0 + s], [gx + (r() - 0.5) * 8, y0 + len + s]], dice(k + i * 9), 2);
    }
    if (r() < 0.6) { // a knot
      const kx = x + W * 0.55, ky = 60 + r() * (N - 120);
      for (const q of [12, 5]) { g.beginPath(); g.ellipse(kx, ky, q * 0.8, q * 1.5, 0, 0, 7); g.stroke(); }
    }
    const cut = 40 + r() * (N - 80); // where two planks meet end to end, nailed
    g.strokeStyle = g.fillStyle = 'rgba(23, 20, 29, 0.85)';
    g.lineWidth = 6;
    scribble(g, [[x, cut], [x + W, cut]], r, 1.5);
    for (const dx of [0.28, 0.72]) for (const dy of [-18, 18]) { g.beginPath(); g.arc(x + W * dx, cut + dy, 4.5, 0, 7); g.fill(); }
    g.lineWidth = 9;
    for (const s of i ? [0] : [0, N]) scribble(g, [[x + s, -5], [x + s, N + 5]], dice(i + 40), 2);
  }
}

function shingle(g) { // rows of rounded roof tiles, each row hanging over the one below
  const r = dice(33), W = N / 4, H = N / 4;
  g.fillStyle = '#4a4356';
  g.fillRect(0, 0, N, N);
  for (let row = 4; row >= -1; row--) for (let i = -1; i < 5; i++) {
    const x = i * W + (row & 1) * W / 2, y = row * H, s = dice(((i + 4) % 4) * 7 + ((row + 4) % 4) * 31)() * 0.24;
    g.beginPath();
    g.moveTo(x + 4, y - 30); g.lineTo(x + 4, y + H * 0.62); g.quadraticCurveTo(x + W / 2, y + H * 1.32, x + W - 4, y + H * 0.62); g.lineTo(x + W - 4, y - 30);
    g.fillStyle = grey(0.76 + s);
    g.strokeStyle = '#2a2533';
    g.lineWidth = 9;
    g.fill(); g.stroke();
    g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    g.lineWidth = 6;
    scribble(g, [[x + 20, y + H * 0.1], [x + 20, y + H * 0.55]], r, 1);
  }
}

function crate(g) { // one whole side of a crate: boards, a frame round them and a brace across
  const r = dice(51), F = 74, board = (pts, shade) => {
    g.beginPath(); for (const q of pts) g.lineTo(...q); g.closePath();
    g.fillStyle = grey(shade); g.strokeStyle = 'rgba(23, 20, 29, 0.9)'; g.lineWidth = 9; g.fill(); g.stroke();
    g.strokeStyle = 'rgba(255, 255, 255, 0.4)'; g.lineWidth = 6;
    const [a, b] = pts, d = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / d * 12, ny = (b[0] - a[0]) / d * 12;
    scribble(g, [[a[0] + nx + 10, a[1] + ny], [b[0] + nx - 10, b[1] + ny]], r, 1.5);
  };
  for (let i = 0; i < 5; i++) board([[0, i * N / 5], [N, i * N / 5], [N, (i + 1) * N / 5], [0, (i + 1) * N / 5]], 0.6 + r() * 0.14);
  board([[F - 20, N - F - 62], [N - F - 62, F - 20], [N - F + 20, F + 62], [F + 62, N - F + 20]], 0.86);
  board([[0, 0], [N, 0], [N, F], [0, F]], 0.98);
  board([[0, N - F], [N, N - F], [N, N], [0, N]], 0.9);
  board([[0, F], [F, F], [F, N - F], [0, N - F]], 0.94);
  board([[N - F, F], [N, F], [N, N - F], [N - F, N - F]], 0.94);
  g.fillStyle = 'rgba(23, 20, 29, 0.9)';
  for (const x of [F / 2, N - F / 2]) for (const y of [F / 2, N - F / 2]) for (const d of [-13, 13]) { g.beginPath(); g.arc(x + d, y + d, 6, 0, 7); g.fill(); }
}

function rock(g) { // one smooth piece of stone: brush strokes, chips and a few cracks
  const r = dice(61), twice = draw => { for (const x of [0, -N]) for (const y of [0, -N]) { g.save(); g.translate(x, y); draw(); g.restore(); } };
  g.fillStyle = grey(0.9);
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 46; i++) { // broad strokes, lighter and darker
    const x = r() * N, y = r() * N, w = 30 + r() * 110, h = 5 + r() * 16, a = (r() - 0.5) * 0.5, c = r() < 0.5 ? `rgba(255, 255, 255, ${0.25 + r() * 0.3})` : `rgba(60, 48, 84, ${0.07 + r() * 0.1})`;
    twice(() => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, w, h, a, 0, 7); g.fill(); });
  }
  for (let i = 0; i < 9; i++) { // cracks
    const x = r() * N, y = r() * N, pts = [[x, y], [x + (r() - 0.5) * 60, y + 30 + r() * 30], [x + (r() - 0.5) * 80, y + 70 + r() * 50]], s = r() * 1e6 | 0;
    twice(() => { g.strokeStyle = 'rgba(23, 20, 29, 0.55)'; g.lineWidth = 4.5; scribble(g, pts, dice(s), 5); });
  }
  for (let i = 0; i < 16; i++) { const x = r() * N, y = r() * N, w = 4 + r() * 8, a = r() * 3; twice(() => { g.fillStyle = 'rgba(23, 20, 29, 0.28)'; g.beginPath(); g.ellipse(x, y, w, w * 0.55, a, 0, 7); g.fill(); }); }
}

export function patterns() {
  const layers = [g => { g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); }, brick, wood, shingle, crate, rock], data = new Uint8Array(N * N * 4 * layers.length);
  layers.forEach((draw, i) => { const g = canvas(N); draw(g); data.set(g.getImageData(0, 0, N, N).data, i * N * N * 4); });
  const t = new DataArrayTexture(data, N, N, layers.length);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// The courtyard's paving: big uneven slabs between dark joints. Its alpha says how far inside a slab a spot is (0 in
// the joints), so that mud can fill the joints first (ground.js).
export function paving() {
  const S = 1024, K = 6, r = dice(5), g = canvas(S), deep = canvas(S / 4), smooth = canvas(S), cell = S / K;
  g.fillStyle = '#2a2533';
  g.fillRect(0, 0, S, S);
  deep.fillRect(0, 0, S, S);
  deep.scale(0.25, 0.25);
  const off = Array.from({ length: K * K }, () => [(r() - 0.5) * cell * 0.42, (r() - 0.5) * cell * 0.42]);
  const at = (i, j) => { const o = off[((j + K) % K) * K + (i + K) % K]; return [i * cell + o[0], j * cell + o[1]]; };
  for (let j = -1; j <= K; j++) for (let i = -1; i <= K; i++) {
    const c = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], mx = (c[0][0] + c[2][0]) / 2, my = (c[0][1] + c[2][1]) / 2;
    const seed = ((j + K) % K) * K + (i + K) % K, tint = dice(seed * 977 + 3);
    const slab = c.map(([x, y]) => [x + Math.sign(mx - x) * 10, y + Math.sign(my - y) * 10]);
    stone(g, slab, 0.74 + tint() * 0.26, tint);
    deep.save();
    deep.beginPath();
    for (const q of slab) deep.lineTo(...q);
    deep.closePath();
    deep.fillStyle = '#fff';
    deep.fill();
    deep.clip();
    for (let w = 100; w > 0; w -= 4) { deep.strokeStyle = grey(0.08 + w / 109); deep.lineWidth = w; deep.stroke(); }
    deep.restore();
  }
  smooth.drawImage(deep.canvas, 0, 0, S, S);
  const data = g.getImageData(0, 0, S, S), d = smooth.getImageData(0, 0, S, S).data;
  for (let i = 0; i < d.length; i += 4) data.data[i + 3] = d[i];
  const t = new DataTexture(new Uint8Array(data.data.buffer), S, S);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// --- Stickers: one sheet of everything stuck onto walls and floor: graffiti, signs, cracks, cobwebs, team marks. ---
// Each is [x, y, width, height] in pixels on the sheet. White ones (w…) are tinted where they are used.
export const STICKER = {
  bonk: [0, 0, 512, 208], boo: [512, 0, 256, 176], rip: [768, 0, 256, 176], graveyard: [0, 208, 512, 112], warehouse: [0, 320, 512, 112],
  skull: [512, 176, 256, 256], wskull: [768, 176, 256, 256], crack: [0, 432, 224, 224], web: [224, 432, 224, 224],
  crown: [736, 432, 160, 144], aim: [896, 432, 128, 144], peek: [0, 656, 256, 192], xskull: [256, 656, 128, 128],
  xbones: [384, 656, 144, 144], ghost: [528, 656, 100, 148], warrow: [628, 656, 108, 148], wring: [0, 848, 176, 176], wbar: [176, 848, 256, 64],
  naps: [432, 848, 304, 176], bones: [176, 912, 256, 112],
};
export const SHEET = 1024;

// The game's own skull, drawn flat: an ivory face with angry eyes.
export function skullFace(g, cx, cy, s, bone = IVORY, dark = INK, line = INK) {
  const P = (pts, c) => { g.beginPath(); for (const [x, y] of pts) g.lineTo(cx + x * s, cy + y * s); g.closePath(); g.fillStyle = c; g.fill(); };
  const head = [[-0.62, -0.72], [-0.2, -0.92], [0.28, -0.9], [0.68, -0.66], [0.86, -0.2], [0.8, 0.2], [0.5, 0.44], [0.46, 0.8], [-0.44, 0.82], [-0.5, 0.46], [-0.8, 0.24], [-0.88, -0.2]];
  g.beginPath();
  for (const [x, y] of head) g.lineTo(cx + x * s, cy + y * s);
  g.closePath();
  g.strokeStyle = line;
  g.lineWidth = s * 0.2;
  if (line) g.stroke();
  P(head, bone);
  P([[-0.66, -0.16], [-0.12, 0.1], [-0.2, 0.36], [-0.46, 0.42], [-0.66, 0.22]], dark);
  P([[0.66, -0.16], [0.12, 0.1], [0.2, 0.36], [0.46, 0.42], [0.66, 0.22]], dark);
  P([[0, 0.3], [-0.1, 0.52], [0.1, 0.52]], dark);
  g.strokeStyle = dark;
  g.lineWidth = s * 0.07;
  for (const x of [-0.22, 0, 0.22]) { g.beginPath(); g.moveTo(cx + x * s, cy + 0.64 * s); g.lineTo(cx + x * s, cy + 0.82 * s); g.stroke(); }
}

// Sprayed words: a thick ink outline, the colour, and drips.
function spray(g, [x, y, w, h], text, color, size, tilt = -0.06, drips = 4) {
  const r = dice(text.length * 31 + size);
  g.save();
  g.translate(x + w / 2, y + h / 2);
  g.rotate(tilt);
  g.font = `${size}px Bangers, Impact, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const half = Math.min(w * 0.42, g.measureText(text).width / 2);
  for (const [c, lw] of [[INK, size * 0.2], [color, 0]]) {
    g.strokeStyle = g.fillStyle = c;
    for (let i = 0; i < drips; i++) { const d = dice(i + size), dx = (d() * 2 - 1) * half * 0.9, len = size * (0.25 + d() * 0.22); g.lineWidth = size * 0.05 + lw; g.beginPath(); g.moveTo(dx, size * 0.15); g.lineTo(dx, size * 0.22 + len); g.stroke(); }
    if (lw) { g.lineWidth = lw; g.strokeText(text, 0, 0, w * 0.9); }
    g.fillText(text, 0, 0, w * 0.9);
  }
  g.globalAlpha = 0.5;
  g.fillStyle = color;
  for (let i = 0; i < 12; i++) { g.beginPath(); g.arc((r() - 0.5) * w * 0.9, (r() - 0.5) * h * 0.85, 1 + r() * 4, 0, 7); g.fill(); }
  g.restore();
}

const picture = name => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = `${import.meta.env.BASE_URL}doodles/${name}.webp`; });

export async function stickers() {
  const names = ['crown', 'aim', 'peek', 'xskull', 'xbones', 'ghost'];
  const [pics] = await Promise.all([Promise.all(names.map(picture)), document.fonts.load('40px Bangers').catch(() => {})]);
  const g = canvas(SHEET), S = STICKER, mid = ([x, y, w, h]) => [x + w / 2, y + h / 2];
  names.forEach((n, i) => { // the menu's stickers, as large as their place allows
    const p = pics[i], [x, y, w, h] = S[n];
    if (!p) return;
    const k = Math.min((w - 8) / p.width, (h - 8) / p.height);
    g.drawImage(p, x + (w - p.width * k) / 2, y + (h - p.height * k) / 2, p.width * k, p.height * k);
  });
  spray(g, S.bonk, 'BONK!', RED, 150);
  spray(g, S.boo, 'BOO!', IVORY, 110, 0.08, 3);
  spray(g, S.naps, 'NO NAPS', GOLD, 84, -0.05, 3);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [n, text] of [['graveyard', 'GRAVEYARD'], ['warehouse', 'WAREHOUSE']]) { g.font = '82px Bangers, Impact, sans-serif'; g.lineWidth = 12; g.strokeStyle = INK; g.fillStyle = IVORY; g.strokeText(text, ...mid(S[n]), 480); g.fillText(text, ...mid(S[n]), 480); }
  g.font = '92px Bangers, Impact, sans-serif';
  g.fillStyle = 'rgba(23, 20, 29, 0.85)'; // cut into the stone
  g.fillText('R.I.P.', ...mid(S.rip), 230);
  skullFace(g, ...mid(S.skull), 118);
  skullFace(g, ...mid(S.wskull), 124, '#fff', 'rgba(0, 0, 0, 0)', '');
  { // the white skull's eyes are holes
    const [x, y] = mid(S.wskull);
    g.globalCompositeOperation = 'destination-out';
    skullFace(g, x, y, 124, 'rgba(0, 0, 0, 0)', '#000', '');
    g.globalCompositeOperation = 'source-over';
  }
  g.strokeStyle = 'rgba(23, 20, 29, 0.9)'; // a crack
  { const [x, y] = S.crack, r = dice(3);
    for (const [w, pts] of [[9, [[110, 10], [96, 60], [124, 104], [100, 150], [116, 212]]], [6, [[124, 104], [168, 130], [184, 176]]], [6, [[96, 60], [52, 84], [30, 70]]], [4, [[100, 150], [58, 178]]]]) { g.lineWidth = w; scribble(g, pts.map(([a, b]) => [x + a, y + b]), r, 4); } }
  g.strokeStyle = 'rgba(240, 228, 206, 0.75)'; // a cobweb, spun from its top left corner
  { const [x, y] = S.web, ray = (a, q) => [x + 4 + Math.cos(a) * q, y + 4 + Math.sin(a) * q], A = [0, 0.32, 0.66, 0.98, 1.28, Math.PI / 2];
    g.lineWidth = 3.5;
    for (const a of A) { g.beginPath(); g.moveTo(...ray(0, 0)); g.lineTo(...ray(a, 214 - 34 * Math.sin(a * 2) * (a > 0.1))); g.stroke(); }
    for (const q of [56, 100, 146, 186]) { g.beginPath(); g.moveTo(...ray(0, q)); for (let i = 1; i < A.length; i++) g.quadraticCurveTo(...ray((A[i] + A[i - 1]) / 2, q * 0.82), ...ray(A[i], q * (i === A.length - 1 ? 1 : 0.94))); g.stroke(); } }
  g.strokeStyle = g.fillStyle = '#fff'; // team marks: ring, bar and arrow, worn at the edges
  { const [x, y] = mid(S.wring); g.lineWidth = 16; g.beginPath(); g.arc(x, y, 74, 0, 7); g.stroke(); g.lineWidth = 5; g.beginPath(); g.arc(x, y, 56, 0, 7); g.stroke(); }
  { const [x, y, w, h] = S.wbar; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(x + 12 + i * 50, y + h - 8); g.lineTo(x + 36 + i * 50, y + 8); g.lineTo(x + 58 + i * 50, y + 8); g.lineTo(x + 34 + i * 50, y + h - 8); g.fill(); } }
  { const [x, y, w] = S.warrow; g.lineWidth = 20; for (const d of [34, 78, 122]) scribble(g, [[x + 18, y + d + 14], [x + w / 2, y + d - 18], [x + w - 18, y + d + 14]], dice(d), 1.5); }
  for (const [dx, dy, a] of [[70, 60, 0.5], [160, 44, -0.4], [190, 78, 0.2]]) { // loose bones on the floor
    g.save(); g.translate(S.bones[0] + dx, S.bones[1] + dy); g.rotate(a);
    for (const [c, q] of [[INK, 7], [IVORY, 0]]) { g.fillStyle = g.strokeStyle = c; g.lineWidth = 12 + q * 2; g.beginPath(); g.moveTo(-28, 0); g.lineTo(28, 0); g.stroke(); for (const ex of [-32, 32]) for (const ey of [-7, 7]) { g.beginPath(); g.arc(ex, ey, 8 + q, 0, 7); g.fill(); } }
    g.restore();
  }
  for (const n of ['crack', 'xskull', 'aim']) rub(g, S[n]);
  const t = new CanvasTexture(g.canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Scratches paint off here and there.
function rub(g, [x, y, w, h]) {
  const r = dice(w + x);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 18; i++) { g.globalAlpha = 0.5; g.beginPath(); g.ellipse(x + r() * w, y + r() * h, 1 + r() * 5, 1 + r() * 2, r() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

export { canvas };
