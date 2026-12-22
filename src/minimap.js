import { room } from './net.js';
import { remotes } from './avatars.js';
import { collider } from './player.js';
import { input } from './input.js';
import { alive } from './life.js';
import { mapOf, teamMode } from './rules.js';
import { layoutOf } from './maps.js';
import { skullOnMap } from './skullrush.js';
import { mapNow } from './world.js';

// The map in the top-right corner, drawn from the same boxes and ramps as the walls (maps.js), so it shows
// what really stops you. On it: me as an arrow, my teammates as dots in the team's colour, and in Skull Rush the
// temple's spot, the Golden Skull while it lies somewhere, and a ring round my teammate who carries it. Never an
// enemy, and never the enemy's carrier.
const STYLE = {
  fortress: { ground: '#2e2742', low: '#5d5379', mid: '#7f7599', high: '#aca2c6', ramp: '#6f6689' },
  jungle: { ground: '#3f8a3e', low: '#8b9079', mid: '#a7ab93', high: '#d2d4bf', ramp: '#b8a27a', water: '#3aa9d8', path: '#c9a26a', wood: '#a96b3f' },
  canopy: { ground: '#3f8a3e', low: '#8b9079', mid: '#a7ab93', high: '#d2d4bf', ramp: '#b8a27a', water: '#3aa9d8', wood: '#a96b3f', tunnel: '#2a2520' },
};
const WOOD = new Set(['bridge', 'deck', 'rope', 'plank', 'thatch']);
const TEAM = ['#4a8cff', '#ff4a5c'], INK = '#17141d', GOLD = '#ffc21a';
const EVERY = 66; // ms between redraws

const el = document.getElementById('minimap'), g = el.getContext('2d');
let still = null, stillFor = '', drawnAt = 0;

// The map without anything that moves, once per map and size.
function paint(map, W, H) {
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), p = c.getContext('2d');
  const { x: MX, z: MZ, base, blue } = mapOf(map), { BOXES, SLOPES, CHANNELS = [], PATHS = [], TUNNELS = [] } = layoutOf(map), s = STYLE[map] ?? STYLE.fortress;
  const k = W / (2 * MX), X = x => (x + MX) * k, Z = z => (MZ + z) * k; // +x to the right, -z up: the world as seen from above
  const rect = (x, z, w, d) => p.fillRect(X(x - w / 2), Z(z - d / 2), w * k, d * k);
  p.fillStyle = s.ground;
  p.fillRect(0, 0, W, H);
  if (s.path) {
    p.strokeStyle = s.path; p.lineCap = p.lineJoin = 'round';
    for (const [w, ...pts] of PATHS) { p.lineWidth = w * k * 0.8; p.beginPath(); for (const [x, z] of pts) p.lineTo(X(x), Z(z)); p.stroke(); }
    p.fillStyle = s.path; p.beginPath(); p.ellipse(X(0), Z(0), 15 * k, 12 * k, 0, 0, 7); p.fill(); // the courtyard
  }
  p.fillStyle = s.water;
  for (const [x, z, w, d] of CHANNELS) rect(x, z, w, d);
  p.fillStyle = s.tunnel; // the aqueduct, under the ground (its roof is not drawn)
  for (const [x0, z0, x1, z1] of TUNNELS) rect((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0);
  for (const end of [-1, 1]) { // the bases, in their team's colour
    p.fillStyle = TEAM[end === blue ? 0 : 1] + '55';
    p.fillRect(end < 0 ? 0 : X(base), 0, (MX - base) * k, H);
  }
  for (const [top, foot, across, w, axis = 'x'] of SLOPES) {
    p.fillStyle = s.ramp;
    const a = Math.min(top, foot), len = Math.abs(foot - top);
    if (axis === 'x') rect(a + len / 2, across, len, w); else rect(across, a + len / 2, w, len);
  }
  const solid = BOXES.filter(b => b[5] !== 'land' && b[5] !== 'slab').sort((a, b) => (a[6] ?? 0) + a[4] - (b[6] ?? 0) - b[4]); // low first, tall on top
  for (const [x, z, w, d, h, look, bottom = 0] of solid) {
    const top = bottom + h;
    if (top <= -0.3) continue; // under water: stepping stones show as stones below
    p.globalAlpha = bottom >= 2 ? 0.6 : 1; // a platform or roof you can walk under
    p.fillStyle = WOOD.has(look) && s.wood ? s.wood : top < 1.6 ? s.low : top < 3.6 ? s.mid : s.high;
    rect(x, z, Math.max(w, 0.6), Math.max(d, 0.6));
    p.globalAlpha = 1;
  }
  for (const [x, z, w, , h, look, bottom = 0] of BOXES) if (look === 'stone' && bottom + h > -0.8) { p.fillStyle = s.low; p.beginPath(); p.arc(X(x), Z(z), w * k * 0.5, 0, 7); p.fill(); }
  p.strokeStyle = INK; p.lineWidth = 2;
  p.strokeRect(1, 1, W - 2, H - 2);
  return c;
}

// Every frame (it redraws 15 times a second): only in a match.
export function updateMinimap(now) {
  const on = room.phase === 'play';
  el.hidden = !on;
  if (!on || now - drawnAt < EVERY) return;
  drawnAt = now;
  const map = mapNow, { x: MX, z: MZ } = mapOf(map), dpr = Math.min(devicePixelRatio || 1, 2);
  const W = Math.round(el.clientWidth * dpr), H = Math.round(W * MZ / MX);
  if (!W) return;
  if (el.width !== W || el.height !== H || stillFor !== map) {
    el.width = W; el.height = H;
    el.style.height = `${H / dpr}px`;
    still = paint(map, W, H);
    stillFor = map;
  }
  const k = W / (2 * MX), X = x => (x + MX) * k, Z = z => (MZ + z) * k, u = dpr * (W / dpr < 150 ? 0.8 : 1);
  g.drawImage(still, 0, 0);
  const dot = (x, z, r, fill, ring = INK) => { g.beginPath(); g.arc(X(x), Z(z), r * u, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = ring; g.stroke(); };
  const team = teamMode(room.mode);
  if (room.mode === 'skull') {
    const [hx, , hz] = layoutOf(map).OBJECTIVE; // the temple's spot
    g.beginPath(); g.arc(X(hx), Z(hz), 5 * u, 0, 7); g.lineWidth = 2 * u; g.strokeStyle = GOLD; g.stroke();
  }
  const sk = skullOnMap(); // where my team may know the Golden Skull is
  let carrier = null;
  if (sk?.carrier === room.myId) carrier = collider.start;
  else if (sk?.carrier) carrier = remotes.find(r => r.id === sk.carrier && r.alive)?.group.position;
  if (team) for (const r of remotes) if (r.alive && !r.enemy) dot(r.group.position.x, r.group.position.z, 3.2, TEAM[room.team]);
  if (carrier) { g.beginPath(); g.arc(X(carrier.x), Z(carrier.z), 7 * u, 0, 7); g.lineWidth = 2.5 * u; g.strokeStyle = GOLD; g.stroke(); }
  if (sk && !sk.carrier) dot(sk.x, sk.z, 4.2, GOLD);
  if (alive) { // me: an arrow the way I look
    const a = Math.atan2(-Math.cos(input.yaw), -Math.sin(input.yaw)), // I look along (-sin yaw, -cos yaw)
      x = X(collider.start.x), y = Z(collider.start.z), r = 6.5 * u;
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.moveTo(r, 0); g.lineTo(-r * 0.7, r * 0.65); g.lineTo(-r * 0.35, 0); g.lineTo(-r * 0.7, -r * 0.65); g.closePath();
    g.fillStyle = team ? '#fff' : GOLD; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = INK; g.stroke();
    g.restore();
  }
}
