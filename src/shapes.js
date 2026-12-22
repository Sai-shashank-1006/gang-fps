import { BufferGeometry, Float32BufferAttribute, Color, Euler, Matrix4, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { LAYER, PALETTE, dice, patterns } from './paint.js';
import { LIGHT } from './sky.js';

// The building kit for everything on the map that never moves. A Pile collects flat faces and becomes one geometry.
// All of it is drawn with one material, which paints the pattern, the moonlight and the thick dark comic outlines, so
// a thousand bricks and beams cost one draw call and the outlines cost no extra shapes.
const METRES = [1, 3, 2, 2.4, 1, 2.2]; // how much wall one picture of each pattern covers (paint.js: LAYER)
const PLANK = METRES[LAYER.wood] / 5;
const FAR = 9; // "no outline near here"

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const d = Math.hypot(...a) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };
const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const tint = new Color(), point = new Vector3();

export class Pile {
  constructor(seed = 1) {
    this.position = []; this.normal = []; this.color = []; this.pattern = []; this.rim = []; this.index = [];
    this.matrix = new Matrix4();
    this.r = dice(seed);
  }

  // What is added from now on stands at (x, y, z), turned by yaw, then tipped by pitch and roll, and scaled.
  at(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, scale = 1) {
    this.matrix.compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ')), new Vector3(scale, scale, scale));
    return this;
  }

  // One flat face with 3 or 4 corners [x, y, z], anticlockwise as seen from its front, the first two along its foot.
  // look = { color, layer: the pattern, ink: outlined or not (or one answer per edge), fit: one picture on the whole
  // face, vary: how much its brightness may differ, glow: how many times brighter than its colour }.
  face(corners, { color = 0xffffff, layer = LAYER.plain, ink = true, fit = false, vary = 0, glow = 1 }) {
    const p = corners.map(c => point.fromArray(c).applyMatrix4(this.matrix).toArray()), n = p.length, first = this.position.length / 3;
    const front = unit(cross(minus(p[1], p[0]), minus(p[2], p[0])));
    const right = n === 4 ? unit(minus(p[1], p[0])) : Math.abs(front[1]) > 0.9 ? [1, 0, 0] : unit([front[2], 0, -front[0]]), up = cross(front, right); // the pattern's
    const us = p.map(q => dot(q, right)), vs = p.map(q => dot(q, up)), u0 = Math.min(...us), v0 = Math.min(...vs);
    const W = Math.max(...us) - u0, H = Math.max(...vs) - v0, m = METRES[layer], k = glow * (1 + (this.r() * 2 - 1) * vary), shift = this.r();
    const { r, g, b } = tint.set(color);
    for (let i = 0; i < n; i++) {
      let u = us[i] / m, v = vs[i] / m;
      if (fit) { u = (us[i] - u0) / W; v = (vs[i] - v0) / H; } else if (layer === LAYER.wood) {
        const lying = W > H, across = lying ? vs[i] - v0 : us[i] - u0, wide = lying ? H : W; // the grain runs the long way
        u = wide < 1.1 * PLANK ? ((shift * 5 | 0) + 0.1 + 0.8 * across / wide) / 5 : across / m; // a beam is one plank
        v = (lying ? us[i] : vs[i]) / m + shift;
      }
      this.position.push(...p[i]); this.normal.push(...front); this.color.push(r * k, g * k, b * k); this.pattern.push(u, v, layer);
      for (let e = 0; e < 4; e++) { // how far this corner is from each edge: the shader inks what is close to one
        const inked = e < n && (Array.isArray(ink) ? ink[e] : ink);
        this.rim.push(inked ? Math.hypot(...cross(minus(p[i], p[e]), unit(minus(p[(e + 1) % n], p[e])))) : FAR);
      }
    }
    this.index.push(first, first + 1, first + 2);
    if (n === 4) this.index.push(first, first + 2, first + 3);
    return this;
  }

  // A box standing on y, centred on x and z. sides: which faces to make (x = the -x one, X = the +x one, …).
  box(x, y, z, w, h, d, look, sides = y > 0.01 ? 'xXyYzZ' : 'xXYzZ') {
    const a = x - w / 2, A = x + w / 2, B = y + h, c = z - d / 2, C = z + d / 2;
    const F = {
      x: [[a, y, c], [a, y, C], [a, B, C], [a, B, c]], X: [[A, y, C], [A, y, c], [A, B, c], [A, B, C]],
      z: [[A, y, c], [a, y, c], [a, B, c], [A, B, c]], Z: [[a, y, C], [A, y, C], [A, B, C], [a, B, C]],
      y: [[a, y, c], [A, y, c], [A, y, C], [a, y, C]], Y: [[a, B, C], [A, B, C], [A, B, c], [a, B, c]],
    };
    for (const s of sides) this.face(F[s], look);
    return this;
  }

  // A rod with n sides from point a to point b, r0 thick at a and r1 at b (0: a point). ends: close them or not.
  rod(a, b, r0, r1, n, look, ends = true) {
    const way = unit(minus(b, a)), side = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, way);
    const ring = (c, r) => Array.from({ length: n }, (_, i) => { const t = (i + 0.5) / n * 2 * Math.PI; return plus(plus(c, side, Math.cos(t) * r), up, Math.sin(t) * r); });
    const A = ring(a, r0), B = ring(b, r1), only = e => ({ ...look, ink: look.ink === false ? false : e });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, long = n < 5 ? 1 : 0; // only beams have edges along their length
      if (r1) this.face([A[j], A[i], B[i], B[j]], only([1, long, 1, long])); else this.face([A[j], A[i], b], only([1, long, long]));
      if (ends && r1) this.face([b, B[j], B[i]], only([0, 1, 0]));
      if (ends && r0) this.face([a, A[i], A[j]], only([0, 1, 0]));
    }
    return this;
  }

  // A flat board cut to a shape: its outline as [x, y] corners, anticlockwise, bulging outward; d thick, facing +z.
  slab(outline, d, look, back = true) {
    const n = outline.length, mid = [outline.reduce((s, q) => s + q[0], 0) / n, outline.reduce((s, q) => s + q[1], 0) / n], rim = { ...look, ink: look.ink === false ? false : [0, 1, 0] };
    for (let i = 0; i < n; i++) {
      const [a, b] = [outline[i], outline[(i + 1) % n]], h = d / 2;
      this.face([[...mid, h], [...a, h], [...b, h]], rim);
      if (back) this.face([[...mid, -h], [...b, -h], [...a, -h]], rim);
      if (d) this.face([[...a, h], [...a, -h], [...b, -h], [...b, h]], look);
    }
    return this;
  }

  // Everything from another pile or geometry (with the same lists), moved like the rest.
  add(other) {
    const first = this.position.length / 3, turn = new Matrix4().extractRotation(this.matrix);
    for (let i = 0; i < other.position.length; i += 3) {
      this.position.push(...point.fromArray(other.position, i).applyMatrix4(this.matrix));
      this.normal.push(...point.fromArray(other.normal, i).applyMatrix4(turn));
    }
    for (const k of ['color', 'pattern', 'rim']) for (const v of other[k]) this[k].push(v);
    for (const i of other.index) this.index.push(first + i);
    return this;
  }

  // For round things: a dark shell t metres outside everything so far, showing only its far side: an outline.
  outline(t, color = PALETTE.ink) {
    const out = new Map(), key = i => this.position.slice(i * 3, i * 3 + 3).map(v => Math.round(v * 500)).join(), n = this.index.length, shell = new Map();
    for (let i = 0; i < this.position.length / 3; i++) out.set(key(i), plus(out.get(key(i)) ?? [0, 0, 0], this.normal.slice(i * 3, i * 3 + 3)));
    const { r, g, b } = tint.set(color), corner = i => {
      const k = key(i);
      if (!shell.has(k)) {
        shell.set(k, this.position.length / 3);
        this.position.push(...plus(this.position.slice(i * 3, i * 3 + 3), unit(out.get(k)), t));
        this.normal.push(0, 0, 0); this.color.push(r, g, b); this.pattern.push(0, 0, 0); this.rim.push(FAR, FAR, FAR, FAR);
      }
      return shell.get(k);
    };
    for (let i = 0; i < n; i += 3) this.index.push(corner(this.index[i]), corner(this.index[i + 2]), corner(this.index[i + 1]));
    return this;
  }

  geometry() {
    const g = new BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['pattern', 3], ['rim', 4]]) g.setAttribute(name, new Float32BufferAttribute(this[name], size));
    g.setIndex(this.index);
    return g;
  }
}

const vertexShader = `
attribute vec3 pattern; attribute vec4 rim;
uniform vec3 moon, shade, sun; uniform float time;
varying vec3 vColor, vPattern; varying vec4 vRim; varying float vHigh;
#include <fog_pars_vertex>
void main() {
  vec4 at = vec4(position, 1.0); vec3 n = normal;
  vColor = color; vPattern = pattern; vRim = rim;
  #ifdef USE_INSTANCING
    #ifdef SWAY
      at.z += SWAY * abs(position.y) * (1.0 + sin(time * 1.6 + instanceMatrix[3].x + instanceMatrix[3].z * 1.7 + position.y)); // out from the wall, never into it
    #endif
    at = instanceMatrix * at; n = mat3(instanceMatrix) * n;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vColor *= instanceColor;
  #endif
  at = modelMatrix * at; n = normalize(mat3(modelMatrix) * n + vec3(0.0, 1e-4, 0.0));
  float lit = dot(n, moon) * 0.5 + 0.5; // the moon's (or sun's) light wraps round a little, the sky (shade) fills in the rest
  vColor *= shade + vec3(0.03, 0.04, 0.05) * n.y + sun * lit * lit;
  vHigh = at.y;
  vec4 mvPosition = viewMatrix * at;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const fragmentShader = `
uniform highp sampler2DArray patterns; uniform vec3 ink;
varying vec3 vColor, vPattern; varying vec4 vRim; varying float vHigh;
#include <fog_pars_fragment>
void main() {
  vec3 c = vColor * texture(patterns, vPattern).rgb;
  c *= 1.0 - 0.45 * exp(-1.7 * max(vHigh, 0.0)); // it gets darker down by the floor
  float d = min(min(vRim.x, vRim.y), min(vRim.z, vRim.w)), px = max(fwidth(d), 1e-5); // px: one screen pixel, in metres
  float wide = clamp(1.5 * px, 0.028, 0.1);
  c = mix(c, ink, clamp((wide - d) / px + 0.5, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// The map's light (world.js sets it for each map): where it comes from, the colour of the sky's fill and of the light.
export const NIGHT = { moon: LIGHT, shade: new Vector3(0.78, 0.72, 0.96), sun: new Vector3(1.02, 0.95, 0.78) };
const uniforms = { ...UniformsUtils.clone(UniformsLib.fog), patterns: { value: null }, ink: { value: new Color(PALETTE.ink) }, moon: { value: LIGHT.clone().normalize() },
  shade: { value: NIGHT.shade.clone() }, sun: { value: NIGHT.sun.clone() }, time: { value: 0 } };
export function setLight({ moon, shade, sun }) {
  uniforms.moon.value.copy(moon).normalize();
  uniforms.shade.value.copy(shade);
  uniforms.sun.value.copy(sun);
}
export const tickShapes = now => { uniforms.time.value = now / 1000; };
// sway: metres that something a metre long moves in the wind.
export function comicMaterial(sway = 0) {
  uniforms.patterns.value ??= patterns();
  return new ShaderMaterial({ vertexShader, fragmentShader, uniforms, vertexColors: true, fog: true, defines: sway ? { SWAY: sway.toFixed(3) } : {} });
}
