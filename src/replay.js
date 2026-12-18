// How another player moves on my screen. Their positions arrive a little old and unevenly, so I replay them by the
// clock of the device that sent them (each comes with its time), only just far enough behind that the next one is
// nearly always there already. When it isn't, they run on the way they were running for a moment.
// No other game modules in here, so it can be tested on its own.
const AHEAD = 100; // ms they run on at most
const STILL = 120, STEP = 40; // ms: nothing is sent while nothing changes, so after a gap of STILL they only moved in the last STEP
const FAST = 0.03; // m per ms: nobody runs that fast, so they were put somewhere else
const KEPT = 60; // positions, at most (they pile up while my tab is hidden)

// list: their latest positions, oldest first; fastest: the quickest trip of any (my clock minus theirs, so only good for
// comparing); behind: how many ms after that quickest trip I draw; at: the time on their clock that I drew last.
export const newPath = () => ({ list: [], fastest: 0, behind: 50, at: 0, drawn: 0 });

// A position has arrived: [x, y, z, yaw, pitch, shots, len, time]. Returns false if it is no newer than the ones I have:
// most come twice, straight from the player and over the server.
export function addPose(path, a, now) {
  const { list } = path, last = list.at(-1), trip = now - a[7], gap = last ? a[7] - last[7] : 0;
  if (last && gap <= 0) return false;
  if (!last) Object.assign(path, { fastest: trip, at: a[7] - path.behind, drawn: now });
  if (!last || Math.hypot(a[0] - last[0], a[1] - last[1], a[2] - last[2]) > 1 + gap * FAST) {
    path.list = [a];
    return true;
  }
  path.fastest = Math.min(path.fastest + 0.02, trip); // creeps up, as no two clocks run equally fast
  if (gap < 300) { // further behind at once when one comes late, and slowly closer again while they come in time
    const need = Math.min(250, trip - path.fastest + gap / 2);
    path.behind += (need - path.behind) * (need > path.behind ? 0.3 : 0.02);
  }
  if (gap > STILL) list.push(Object.assign([...last], { 7: a[7] - STEP }));
  list.push(a);
  if (list.length > KEPT) list.splice(0, list.length - KEPT);
  return true;
}

// They died: no running on.
export function stopThere({ list }) {
  const last = list.at(-1);
  list.push(Object.assign([...last], { 7: last[7] + 1 }));
}

// Writes where they are drawn now into `out`: [x, y, z, yaw, pitch, shots, len].
export function poseNow(path, now, out) {
  const { list } = path, dt = now - path.drawn;
  path.drawn = now;
  // The clock runs up to a fifth faster or slower to get where it should be; only when far off does it jump there.
  const off = now - path.fastest - path.behind - path.at - dt;
  path.at += dt + (Math.abs(off) > 400 ? off : Math.max(-dt / 5, Math.min(dt / 5, off / 10)));
  while (list.length > 2 && list[1][7] <= path.at) list.shift();
  const [a, b = a] = list, span = b[7] - a[7] || 1, k = Math.max(0, (path.at - a[7]) / span), far = 1 + AHEAD / span;
  for (let i = 0; i < 7; i++) out[i] = a[i] + (b[i] - a[i]) * Math.min(k, i === 0 || i === 2 ? far : 1); // only along the ground: not through the floor
}
