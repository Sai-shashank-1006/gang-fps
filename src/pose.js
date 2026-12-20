import { input } from './input.js';
import { collider, pose } from './player.js';
import { room, send } from './net.js';
import { peers, tell } from './peers.js';
import { shots, heldKey } from './guns.js';

// My position on its way to the others, everything they need to draw and hit me: [x, y, z of my bottom ball, yaw,
// pitch, shot count, capsule length, the time on my clock]. It goes two ways: straight to their devices (with my gun),
// which is the quickest, and to the server, which needs it to check shots and passes it on (adding my gun) to them too,
// for whoever has no straight line to me. They draw whichever comes first (replay.js).
// Straight to the others 20 times a second. To the server as well while someone has no straight line to me; when
// everyone has one, the server (which then only checks shots with it) gets 10 a second: half its work with a full room,
// and every message to it counts towards Cloudflare's free ones a day.
const DIRECT_MS = 50, SERVER_MS = 50, SERVER_IDLE_MS = 100;
let nextDirect = 0, nextServer = 0, lastDirect = '', lastServer = '', twice = false, twiceServer = false;
const allStraight = () => room.players.every(p => p.id === room.myId || peers.get(p.id)?.data.readyState === 'open');

// Every frame. Sends only while something changes, and the last one twice both ways: the same place twice is how the
// others know I stopped, rather than that my next position is late (replay.js).
export function sendPose(now) {
  if (now < nextDirect - 2 && now < nextServer - 2) return; // 2: frames don't come at the exact ms
  const { x, y, z } = collider.start, gun = heldKey();
  const p = [x.toFixed(2), y.toFixed(2), z.toFixed(2), input.yaw.toFixed(3), input.pitch.toFixed(3), shots, pose.len.toFixed(2)].map(Number);
  const what = p + gun;
  p.push(+now.toFixed(1));
  if (now >= nextDirect - 2 && !(what === lastDirect && twice)) {
    twice = what === lastDirect;
    lastDirect = what;
    nextDirect = Math.max(nextDirect + DIRECT_MS, now);
    tell([...p, gun]);
  }
  if (now >= nextServer - 2 && !(what === lastServer && twiceServer)) {
    twiceServer = what === lastServer;
    lastServer = what;
    nextServer = Math.max(nextServer + (allStraight() ? SERVER_IDLE_MS : SERVER_MS), now);
    send({ t: 'p', p });
  }
}
export const forgetPose = () => { lastDirect = lastServer = ''; nextServer = 0; };
