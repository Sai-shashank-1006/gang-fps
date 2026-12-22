import { input } from './input.js';
import { collider, pose, feet, fast } from './player.js';
import { send, SEND_MS } from './net.js';
import { tell } from './peers.js';
import { shots, heldKey } from './guns.js';

// My position on its way to the others, everything they need to draw and hit me: [x, y, z of my bottom ball, yaw,
// pitch, shot count, capsule length, the time on my clock, ground speed x, z in m/s, 1 if fast (player.js)]. It goes two ways: straight to their
// devices (with my gun after the time), which is the quickest, and to the server, which needs it to check shots and
// passes it on (adding my gun) with its next tick, for whoever has no straight line to me. They draw whichever comes
// first (replay.js). Both ways SEND_MS apart (net.js).
const DIRECT_MS = SEND_MS, SERVER_MS = SEND_MS;
let nextDirect = 0, nextServer = 0, lastDirect = '', lastServer = '', twice = false, twiceServer = false;

// Every frame. Sends only while something changes, and the last one twice both ways: the same place twice is how the
// others know I stopped, rather than that my next position is late (replay.js).
export function sendPose(now) {
  if (now < nextDirect - 2 && now < nextServer - 2) return; // 2: frames don't come at the exact ms
  const { x, y, z } = collider.start, gun = heldKey();
  const p = [x.toFixed(2), y.toFixed(2), z.toFixed(2), input.yaw.toFixed(3), input.pitch.toFixed(3), shots, pose.len.toFixed(2)].map(Number);
  const v = [+feet.vx.toFixed(2), +feet.vz.toFixed(2), fast() ? 1 : 0], what = p + gun + v;
  p.push(+now.toFixed(1));
  if (now >= nextDirect - 2 && !(what === lastDirect && twice)) {
    twice = what === lastDirect;
    lastDirect = what;
    nextDirect = Math.max(nextDirect + DIRECT_MS, now);
    tell([...p, gun, ...v]);
  }
  if (now >= nextServer - 2 && !(what === lastServer && twiceServer)) {
    twiceServer = what === lastServer;
    lastServer = what;
    nextServer = Math.max(nextServer + SERVER_MS, now);
    send({ t: 'p', p: [...p, ...v] });
  }
}
export const forgetPose = () => { lastDirect = lastServer = ''; nextServer = 0; };
