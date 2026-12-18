import { input } from './input.js';
import { collider, pose } from './player.js';
import { send } from './net.js';
import { tell } from './peers.js';
import { shots, heldKey } from './guns.js';

// My position on its way to the others, everything they need to draw and hit me: [x, y, z of my bottom ball, yaw,
// pitch, shot count, capsule length, the time on my clock]. It goes two ways: straight to their devices (with my gun),
// which is the quickest, and to the server, which needs it to check shots and passes it on (adding my gun) to them too,
// for whoever has no straight line to me. They draw whichever comes first (replay.js).
const SEND_MS = 50; // every message to the server counts towards Cloudflare's free ones a day
let next = 0, last = '', twice = false;

// Every frame. Sends 20 times a second, but only while something changes, and the last one twice, so they see me stop.
export function sendPose(now) {
  if (now < next - 2) return; // 2: frames don't come at the exact ms
  const { x, y, z } = collider.start, gun = heldKey();
  const p = [x.toFixed(2), y.toFixed(2), z.toFixed(2), input.yaw.toFixed(3), input.pitch.toFixed(3), shots, pose.len.toFixed(2)].map(Number);
  const what = p + gun, same = what === last;
  if (same && twice) return;
  twice = same;
  last = what;
  next = Math.max(next + SEND_MS, now);
  p.push(+now.toFixed(1));
  send({ t: 'p', p });
  tell([...p, gun]);
}
export const forgetPose = () => { last = ''; };
