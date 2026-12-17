import { Mesh, PlaneGeometry, ShaderMaterial, CanvasTexture, DataTexture, LinearFilter, SRGBColorSpace, UniformsLib, UniformsUtils, Vector2 } from 'three';
import { canvas, dice, paving, skullFace } from './paint.js';
import { MAP_X, MAP_Z } from './rules.js';
import { LIGHT } from './sky.js';

// The courtyard floor: one picture of paving repeated, times one small map of the whole arena painted once at the start
// with everything that gives it depth: the moon's shadows, darker corners, lantern light, mud, and a hint of blue or
// red towards each base. So the floor has shadows without working any out while you play.
const PX = 8, SLABS = 9; // pixels per metre of the map; metres one picture of paving covers
const W = (2 * MAP_X + 2) * PX, H = (2 * MAP_Z + 2) * PX;
const X = x => (x + MAP_X + 1) * PX, Z = z => (z + MAP_Z + 1) * PX;
const SHADOW = LIGHT.z / LIGHT.y; // metres of shadow, towards -z, per metre of height

function pool(g, x, z, r, color, strength) { // a soft round spot
  const s = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * PX);
  s.addColorStop(0, `rgba(${color}, ${strength})`);
  s.addColorStop(0.5, `rgba(${color}, ${strength * 0.45})`);
  s.addColorStop(1, `rgba(${color}, 0)`);
  g.fillStyle = s;
  g.fillRect(X(x - r), Z(z - r), 2 * r * PX, 2 * r * PX);
}

// What lights the floor, as a picture. boxes: the map's, as in world.js; lamps: [x, z].
function paintLight(boxes, lamps) {
  const g = canvas(W, H), dark = canvas(W, H), r = dice(77);
  g.fillStyle = '#aaa2bd';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) pool(g, (r() * 2 - 1) * MAP_X, (r() * 2 - 1) * MAP_Z, 3 + r() * 7, r() < 0.5 ? '60, 40, 110' : '225, 205, 245', 0.22);
  for (const [side, color] of [[-1, '57, 121, 232'], [1, '232, 50, 69']]) { // the bases' colours
    const s = g.createLinearGradient(X(side * MAP_X), 0, X(side * 20), 0);
    s.addColorStop(0, `rgba(${color}, 0.3)`);
    s.addColorStop(1, `rgba(${color}, 0)`);
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
  }
  g.fillStyle = 'rgba(70, 130, 120, 0.2)'; // the graveyard is a little green
  g.fillRect(0, Z(16), W, H);

  dark.fillStyle = dark.shadowColor = '#000';
  dark.shadowBlur = 0.35 * PX;
  for (const [x, z, w, d, h, , bottom = 0] of boxes) dark.fillRect(X(x - w / 2), Z(z - d / 2 - (bottom + h) * SHADOW), w * PX, (d + h * SHADOW) * PX);
  skullFace(dark, X(0), Z(-11.4 * SHADOW), 2.9 * PX, '#000', '#000', '#000'); // the monument on top of the tower
  g.globalAlpha = 0.5;
  g.drawImage(dark.canvas, 0, 0);
  g.globalAlpha = 1;
  g.shadowColor = 'rgba(14, 6, 34, 0.85)'; // dark where things meet the floor
  g.shadowBlur = 1.5 * PX;
  g.fillStyle = '#140a26';
  for (const [x, z, w, d, , , bottom = 0] of boxes) if (bottom < 1) g.fillRect(X(x - w / 2), Z(z - d / 2), w * PX, d * PX);
  g.shadowColor = 'transparent';
  g.globalCompositeOperation = 'lighter';
  for (const [x, z] of lamps) pool(g, x, z, 4.2, '255, 150, 60', 0.5);
  return g;
}

// Where mud covers the stones: white = all of it, grey = only the joints between them.
function paintMud() {
  const g = canvas(W, H), r = dice(31), white = '255, 255, 255';
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255, 255, 255, 0.3)'; // the graveyard is half overgrown
  g.fillRect(0, Z(16), W, H);
  for (let i = 0; i < 26; i++) pool(g, (r() * 2 - 1) * MAP_X, 17 + r() * 15, 2 + r() * 3.5, white, 0.9);
  for (let i = 0; i < 22; i++) pool(g, (r() * 2 - 1) * 37, -32 + r() * 48, 1 + r() * 2.4, white, 0.85);
  for (let x = -MAP_X; x <= MAP_X; x += 2) for (const z of [-MAP_Z, MAP_Z]) pool(g, x, z, 1.5 + r() * 2, white, 0.7);
  for (let z = -MAP_Z; z <= MAP_Z; z += 2) for (const x of [-MAP_X, MAP_X]) pool(g, x, z, 1 + r() * 2, white, 0.6);
  return g;
}

const vertexShader = `
uniform vec2 size; varying vec2 vStone, vMap;
#include <fog_pars_vertex>
void main() {
  vStone = position.xy / ${SLABS.toFixed(1)}; vMap = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const fragmentShader = `
uniform sampler2D stones, map; varying vec2 vStone, vMap;
#include <fog_pars_fragment>
void main() {
  vec4 stone = texture2D(stones, vStone); // a: how far inside a slab
  vec4 m = texture2D(map, vMap); // rgb: light, a: mud
  float mud = m.a * 1.25 - stone.a - 0.05; // above 0: covered. It fills the joints first, then creeps over the slabs
  vec3 c = mix(stone.rgb * vec3(0.275, 0.245, 0.315), mix(vec3(0.085, 0.056, 0.066), vec3(0.15, 0.1, 0.105), smoothstep(0.02, 0.2, mud)), smoothstep(-0.02, 0.02, mud));
  gl_FragColor = vec4(c * m.rgb * 2.3, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function buildGround(scene, boxes, lamps) {
  const light = paintLight(boxes, lamps).getImageData(0, 0, W, H), mud = paintMud().getImageData(0, 0, W, H).data;
  for (let i = 0; i < mud.length; i += 4) light.data[i + 3] = mud[i];
  const map = new DataTexture(new Uint8Array(light.data.buffer), W, H);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = map.magFilter = LinearFilter;
  map.flipY = false;
  map.needsUpdate = true;
  const floor = new PlaneGeometry(2 * MAP_X + 2, 2 * MAP_Z + 2);
  for (let i = 1; i < floor.attributes.uv.array.length; i += 2) floor.attributes.uv.array[i] = 1 - floor.attributes.uv.array[i]; // the map's first row is at -z
  const ground = new Mesh(floor, new ShaderMaterial({ vertexShader, fragmentShader, fog: true, uniforms: { ...UniformsUtils.clone(UniformsLib.fog), stones: { value: paving() }, map: { value: map } } }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
}
