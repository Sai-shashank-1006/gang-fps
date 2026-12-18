import { Color, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Small comic models made in code (optics.js, hats.js): plain colours, lighter on top and darker below like the guns'
// paint, each part with an ink outline. Materials need only vertexColors.
export const INK = 0x17141d;

// One colour (and see-through-ness) on every corner. hex: a colour, or x => colour, by where each triangle is.
export function colored(g, hex, alpha = 1, lit = false) {
  g.deleteAttribute('uv');
  const c = new Color(), n = g.attributes.normal, p = g.attributes.position, out = [];
  for (let i = 0; i < n.count; i++) {
    const t = i - i % 3;
    c.set(typeof hex === 'function' ? hex((p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3) : hex);
    const k = lit ? 0.9 + 0.5 * Math.max(0, n.getY(i)) - 0.3 * Math.max(0, -n.getY(i)) + 0.1 * n.getX(i) : 1;
    out.push(c.r * k, c.g * k, c.b * k, alpha);
  }
  return g.setAttribute('color', new Float32BufferAttribute(out, 4));
}

// A solid part and its outline, `thick` metres: the same part a little fatter, inside out, in ink.
export function part(g, hex, thick) {
  if (g.index) g = g.toNonIndexed();
  const ink = g.clone(), p = ink.attributes.position, n = g.attributes.normal, out = new Map();
  const spot = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e5)).join();
  for (let i = 0; i < p.count; i++) { // the way out of each corner: between the faces that meet there
    const k = spot(i), o = out.get(k) ?? out.set(k, [0, 0, 0]).get(k);
    o[0] += n.getX(i); o[1] += n.getY(i); o[2] += n.getZ(i);
  }
  const ways = Array.from({ length: p.count }, (_, i) => out.get(spot(i)));
  ways.forEach(([x, y, z], i) => {
    const k = thick * 1.4 / (Math.hypot(x, y, z) || 1);
    p.setXYZ(i, p.getX(i) + x * k, p.getY(i) + y * k, p.getZ(i) + z * k);
  });
  for (let i = 0; i < p.count; i += 3) { // swapping two corners turns a triangle inside out
    const [a, b] = [1, 2].map(j => [p.getX(i + j), p.getY(i + j), p.getZ(i + j)]);
    p.setXYZ(i + 1, ...b);
    p.setXYZ(i + 2, ...a);
  }
  return [colored(g, hex, 1, true), colored(ink, INK)];
}

// All the parts as one geometry: one draw call.
export const merged = parts => mergeGeometries(parts.flat());
