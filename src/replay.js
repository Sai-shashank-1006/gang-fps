// How another player moves on my screen. Their positions arrive a little old and unevenly, so I replay them by the
// clock of the device that sent them (each comes with its time), two ticks behind (timing.tick: the ms between their
// positions), or more while they come unevenly. When the next one isn't there yet, they run on at the speed they sent,
// and when it comes they slide over to where they should be in BLEND ms instead of jumping.
// No other game modules in here, so it can be tested on its own.
export const timing = { tick: 50 }; // main.js sets it: 30 positions a second on a LAN, 20 online
const RUN_ON = 300; // ms they run on at most after their newest position; then they stand
const BLEND = 80; // ms to slide away a jump
const STILL = 120, STEP = 40; // ms: nothing is sent while nothing changes, so after a gap of STILL they only moved in the last STEP
const FAST = 0.03; // m per ms: nobody runs that fast, so they were put somewhere else
const KEPT = 60; // positions, at most (they pile up while my tab is hidden)

// list: their latest positions, oldest first; fastest: the quickest trip of any (my clock minus theirs, so only good for
// comparing); behind: how many ms after that quickest trip I draw; at: the time on their clock that I drew last.
// off: the slide still left [x, y, z], over the next `left` ms; last: where they were drawn; ahead: running on then;
// newest: their newest position then; snap: put somewhere else, no slide.
export const newPath = () => ({ list: [], fastest: 0, behind: 2 * timing.tick, at: 0, drawn: 0, off: [0, 0, 0], left: 0, last: [0, 0, 0], ahead: false, newest: null, snap: false });

// A position has arrived: [x, y, z, yaw, pitch, shots, len, time, gun, vx, vz]. Returns false if it is no newer than the ones I have:
// most come twice, straight from the player and over the server.
export function addPose(path, a, now) {
  const { list } = path, last = list.at(-1), trip = now - a[7], gap = last ? a[7] - last[7] : 0;
  if (last && gap <= 0) return false;
  if (!last) Object.assign(path, { fastest: trip, at: a[7] - path.behind, drawn: now });
  if (!last || Math.hypot(a[0] - last[0], a[1] - last[1], a[2] - last[2]) > 1 + gap * FAST) {
    path.list = [a];
    path.snap = true; // put somewhere else: no sliding there
    return true;
  }
  path.fastest = Math.min(path.fastest + 0.02, trip); // creeps up, as no two clocks run equally fast
  if (gap < 300) { // further behind at once when one comes late, and slowly closer again while they come in time
    const need = Math.max(2 * timing.tick, Math.min(250, trip - path.fastest + gap / 2));
    path.behind += (need - path.behind) * (need > path.behind ? 0.3 : 0.02);
  }
  if (gap > STILL) list.push(Object.assign([...last], { 7: a[7] - STEP, 9: 0, 10: 0 }));
  list.push(a);
  if (list.length > KEPT) list.splice(0, list.length - KEPT);
  return true;
}

// They died: no running on.
export function stopThere({ list }) {
  const last = list.at(-1);
  list.push(Object.assign([...last], { 7: last[7] + 1, 9: 0, 10: 0 }));
}

// Writes where they are drawn now into `out`: [x, y, z, yaw, pitch, shots, len].
export function poseNow(path, now, out) {
  const { list } = path, dt = now - path.drawn;
  path.drawn = now;
  // The clock runs up to a fifth faster or slower to get where it should be; only when far off does it jump there.
  const off = now - path.fastest - path.behind - path.at - dt;
  path.at += dt + (Math.abs(off) > 400 ? off : Math.max(-dt / 5, Math.min(dt / 5, off / 10)));
  while (list.length > 2 && list[1][7] <= path.at) list.shift();
  const [a, b = a] = list, k = Math.max(0, Math.min(1, (path.at - a[7]) / (b[7] - a[7] || 1))), ahead = path.at > b[7];
  for (let i = 0; i < 7; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  if (ahead) { // past their newest: on at its speed, along the ground only (not through the floor)
    const t = Math.min(RUN_ON, path.at - b[7]) / 1000;
    out[0] += (b[9] || 0) * t;
    out[2] += (b[10] || 0) * t;
  }
  const { off: slide, last } = path, step = Math.max(0, dt), fade = path.left > step ? (path.left - step) / path.left : 0; // dt < 0: a frame from just before the last arrival
  if (path.snap) slide.fill(0);
  if (!path.snap && path.ahead && b !== path.newest) { // a new one came while they ran on: slide from where they were drawn
    for (let i = 0; i < 3; i++) slide[i] = last[i] - out[i];
    path.left = BLEND;
  } else {
    for (let i = 0; i < 3; i++) slide[i] *= fade;
    path.left = Math.max(0, path.left - step);
  }
  for (let i = 0; i < 3; i++) last[i] = out[i] += slide[i];
  path.ahead = ahead;
  path.newest = b;
  path.snap = false;
}
