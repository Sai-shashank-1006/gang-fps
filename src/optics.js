import { BoxGeometry, Color, ExtrudeGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Path, Shape, ShapeGeometry, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Aiming down sights, gun by gun. Places are in the gun's own metres: y up from the grip, z toward the muzzle.
// at: [y, z] of the point that goes to the middle of the screen, eye: how far in front of my eye it stops,
// tilt: the muzzle's lift (rad), zoom: how much the world is magnified, time: s to get there,
// sight: what marks the middle: 'dot' (red dot), 'scope' (the sniper's cross-hair) or '' (the usual crosshair).
export const ADS = {
  pistol:  { at: [0.117, 0],     eye: 0.27, tilt: 0,     zoom: 1.15, time: 0.14, sight: 'dot' },
  smg:     { at: [0.154, 0.06],  eye: 0.24, tilt: 0,     zoom: 1.2,  time: 0.15, sight: 'dot' },
  ar:      { at: [0.168, 0.07],  eye: 0.25, tilt: 0.04,  zoom: 1.25, time: 0.17, sight: 'dot' },
  lmg:     { at: [0.178, 0.1],   eye: 0.27, tilt: -0.02, zoom: 1.25, time: 0.21, sight: 'dot' },
  sniper:  { at: [0.155, -0.04], eye: 0.16, tilt: 0,     zoom: 2,    time: 0.2,  sight: 'scope' },
  shotgun: { at: [0.18, 0.478],  eye: 0.8,  tilt: 0.045, zoom: 1,    time: 0.16, sight: '' },
};

// The iron sights that were in the way of an optic, pressed flat onto the gun: [everything above y, from z, to z].
const FLAT = {
  pistol: [[0.08, -0.04, 0.025], [0.08, 0.14, 0.19]],
  smg: [[0.11, -0.05, 0.02], [0.094, 0.23, 0.3]],
  ar: [[0.114, -0.05, 0.024], [0.1, 0.335, 0.415]],
  lmg: [[0.131, -0.01, 0.15], [0.1, 0.455, 0.525]],
  shotgun: [[0.128, 0.075, 0.122]],
};
export function flattenSights(key, geometry) {
  const p = geometry.attributes.position;
  for (const [y, from, to] of FLAT[key] ?? []) for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > y && p.getZ(i) > from && p.getZ(i) < to) p.setY(i, y + (p.getY(i) - y) * 0.08);
  }
}

const GREY = 0x4a4458, DARK = 0x332e40, RED = 0xe8243c, IVORY = 0xf0e4ce, INK = 0x17141d, GLASS = 0x9fd8ff;
const OUTLINE = 0.0028; // m

// One colour (and see-through-ness) on every corner; `lit`: lighter on top, darker below, like the guns' paint.
function colored(g, hex, alpha = 1, lit = false) {
  const c = new Color(hex), n = g.attributes.normal, out = [];
  for (let i = 0; i < n.count; i++) {
    const k = lit ? 0.9 + 0.5 * Math.max(0, n.getY(i)) - 0.3 * Math.max(0, -n.getY(i)) + 0.1 * n.getX(i) : 1;
    out.push(c.r * k, c.g * k, c.b * k, alpha);
  }
  g.deleteAttribute('uv');
  return g.setAttribute('color', new Float32BufferAttribute(out, 4));
}

// A solid part and its comic outline: the same part a little fatter, inside out, in ink.
function part(g, hex) {
  if (g.index) g = g.toNonIndexed();
  const ink = g.clone(), p = ink.attributes.position, n = g.attributes.normal, out = new Map();
  const spot = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e5)).join();
  for (let i = 0; i < p.count; i++) { // the way out of each corner: between the faces that meet there
    const k = spot(i), o = out.get(k) ?? out.set(k, [0, 0, 0]).get(k);
    o[0] += n.getX(i); o[1] += n.getY(i); o[2] += n.getZ(i);
  }
  const ways = Array.from({ length: p.count }, (_, i) => out.get(spot(i)));
  ways.forEach(([x, y, z], i) => {
    const k = OUTLINE * 1.4 / (Math.hypot(x, y, z) || 1);
    p.setXYZ(i, p.getX(i) + x * k, p.getY(i) + y * k, p.getZ(i) + z * k);
  });
  for (let i = 0; i < p.count; i += 3) { // swapping two corners turns a triangle inside out
    const [a, b] = [1, 2].map(j => [p.getX(i + j), p.getY(i + j), p.getZ(i + j)]);
    p.setXYZ(i + 1, ...b);
    p.setXYZ(i + 2, ...a);
  }
  return [colored(g, hex, 1, true), colored(ink, INK)];
}
const box = (hex, w, h, d, x, y, z) => part(new BoxGeometry(w, h, d).translate(x, y, z), hex);

// Outlines of a window, w and h from its middle to its edges: a circle, or a box with round corners (r).
const circle = r => to => to.absarc(0, 0, r, 0, 2 * Math.PI);
const rounded = (w, h, r) => to => to.moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r)
  .quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);

// A frame round a window, its middle at height y, from z to z + depth, with a pane of faint glass in it.
function frame(hex, outer, inner, y, z, depth) {
  const s = outer(new Shape());
  s.holes.push(inner(new Path()));
  const glass = new ShapeGeometry(inner(new Shape()), 8).toNonIndexed().translate(0, y, z + depth / 2);
  const back = glass.clone().rotateY(Math.PI).translate(0, 0, 2 * z + depth);
  return { solid: part(new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 }).translate(0, y, z), hex),
    glass: [glass, back].map(g => colored(g, GLASS, 0.07)) };
}

// Glass goes last, so that everything behind it is drawn already.
const build = (window, ...parts) => mergeGeometries([...(window?.solid ?? []), ...parts.flat(), ...(window?.glass ?? [])]);

// The optic on each gun's rail, built here from a few simple shapes. The sniper's scope is part of its model.
const OPTICS = {
  pistol: build( // micro red dot
    frame(DARK, rounded(0.0235, 0.0205, 0.007), rounded(0.0205, 0.0175, 0.005), ADS.pistol.at[0], -0.005, 0.01),
    box(GREY, 0.034, 0.012, 0.046, 0, 0.088, 0.004), box(RED, 0.036, 0.004, 0.01, 0, 0.09, -0.012)),
  ar: build( // round red dot
    frame(GREY, circle(0.0315), circle(0.027), ADS.ar.at[0], 0.055, 0.03),
    box(DARK, 0.03, 0.027, 0.05, 0, 0.1235, 0.07), box(RED, 0.012, 0.014, 0.016, -0.036, 0.168, 0.07), box(DARK, 0.016, 0.006, 0.016, 0, 0.201, 0.07)),
  smg: build( // compact reflex: a wide, thin, open frame
    frame(RED, rounded(0.0285, 0.0215, 0.01), rounded(0.025, 0.018, 0.008), ADS.smg.at[0], 0.056, 0.01),
    box(DARK, 0.038, 0.02, 0.05, 0, 0.121, 0.046)),
  lmg: build( // holographic: a square hood on a long body
    frame(DARK, rounded(0.035, 0.0275, 0.005), rounded(0.029, 0.0215, 0.003), ADS.lmg.at[0], 0.088, 0.026),
    box(GREY, 0.052, 0.021, 0.095, 0, 0.1385, 0.085), box(RED, 0.005, 0.018, 0.016, -0.0375, 0.175, 0.1), box(RED, 0.005, 0.018, 0.016, 0.0375, 0.175, 0.1)),
  shotgun: build(null, part(new SphereGeometry(0.0055, 10, 8).translate(0, 0.163, 0.478), IVORY)), // front bead
};
const MATERIAL = new MeshBasicMaterial({ vertexColors: true, transparent: true });

// The optic of gun `key` on its mesh: the mesh's only child, swapped along with the gun.
export function mountOptic(key, gun) {
  if (!gun.children.length) gun.add(new Mesh(undefined, MATERIAL));
  const optic = gun.children[0];
  optic.visible = !!OPTICS[key];
  if (OPTICS[key]) optic.geometry = OPTICS[key];
}
