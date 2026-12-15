import { BufferGeometry, BufferAttribute, LineSegments, LineBasicMaterial } from 'three';

// Bullet streaks: one LineSegments with a fixed pool of segments, so firing allocates nothing.
const MAX = 64, LIFE_MS = 70;
const pos = new Float32Array(MAX * 6), until = new Float64Array(MAX);
const attr = new BufferAttribute(pos, 3);
let next = 0;

export const tracerLines = new LineSegments(new BufferGeometry().setAttribute('position', attr), new LineBasicMaterial({ color: 0xfff0a0 }));
tracerLines.frustumCulled = false;

export function tracer(a, b, now) {
  const o = next * 6;
  pos[o] = a.x; pos[o + 1] = a.y; pos[o + 2] = a.z;
  pos[o + 3] = b.x; pos[o + 4] = b.y; pos[o + 5] = b.z;
  until[next] = now + LIFE_MS;
  next = (next + 1) % MAX;
  attr.needsUpdate = true;
}

// Collapses streaks whose time is up to zero length.
export function updateTracers(now) {
  for (let i = 0; i < MAX; i++) {
    if (!until[i] || now < until[i]) continue;
    until[i] = 0;
    pos.fill(0, i * 6, i * 6 + 6);
    attr.needsUpdate = true;
  }
}
