import { input, isTouch } from './input.js';
import { collider, pose } from './player.js';

// Dev: Vite forwards /room to `wrangler dev`. Production: the Worker's wss:// URL, which the Pages build gets from
// the repository variable SERVER_URL.
const SERVER = import.meta.env.DEV ? `ws://${location.host}` : import.meta.env.VITE_SERVER;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// This tab's id for the server. It survives reloads, and rejoining a match with it gives back your score.
const TOKEN = (sessionStorage.token ||= Math.random().toString(36).slice(2));

// Kept in sync with the server's 'room' messages. players: [{ id, name, team, pc, hat, mic, k, d }]; host is a player id;
// phase: lobby | play | over; left: ms of the match left; teams: TDM team kills; goal: kills to win; win: the result;
// team: mine.
export const room = { code: '', myId: 0, host: 0, mode: 'ffa', phase: 'lobby', players: [], left: 0, teams: [0, 0], goal: 20, win: '', team: 0 };
// Handlers by message type: room, s (positions), r (someone reloads), hit, kill, c (a chat line),
// v (setting up voice chat), and lost (with the server's reason) when the connection drops.
export const on = {};
let ws;

// Connects to room `code`, or creates a new room when code is empty. Resolves once the server welcomes us.
export function join(name, code, hat) {
  const create = !code;
  if (create) code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
  return new Promise((resolve, reject) => {
    ws = new WebSocket(`${SERVER}/room/${code}?name=${encodeURIComponent(name)}&pc=${isTouch ? 0 : 1}&hat=${hat}&token=${TOKEN}${create ? '&create' : ''}`);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'welcome') {
        room.myId = m.id;
        room.code = code;
        history.replaceState(null, '', '#' + code); // the address bar is now the invite link
        setInterval(() => send({ t: 'k' }), 30000); // keep an idle lobby connection open
        resolve();
      }
      if (m.t === 'room') {
        Object.assign(room, m);
        room.team = room.players.find(p => p.id === room.myId)?.team ?? 0;
      }
      on[m.t]?.(m);
    };
    ws.onclose = e => {
      if (e.code === 4009) join(name, '', hat).then(resolve, reject); // code taken: pick another
      else if (!room.myId) reject(new Error(e.reason || 'Could not reach the server'));
      else on.lost?.(e.reason);
    };
  });
}

export const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
export const inviteLink = () => `${location.origin}${location.pathname}#${room.code}`;
export const nameOf = id => room.players.find(p => p.id === id)?.name ?? '?';

// [x, y, z of my bottom ball, yaw, pitch, shot count, capsule length, 0]: everything others need to draw and
// hit me (the 0 was peeking, and the server still counts eight). Called 20 times a second; sends only what changed.
let lastPose = '';
export function sendPose(shots) {
  const b = collider.start;
  const s = `{"t":"p","p":[${b.x.toFixed(2)},${b.y.toFixed(2)},${b.z.toFixed(2)},${input.yaw.toFixed(3)},${input.pitch.toFixed(3)},${shots},${pose.len.toFixed(2)},0]}`;
  if (s !== lastPose && ws.readyState === 1) ws.send(lastPose = s);
}
export const forgetPose = () => { lastPose = ''; };
