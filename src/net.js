import { input, isTouch } from './input.js';
import { collider } from './player.js';

// Dev: Vite forwards /room to `wrangler dev`. Production: the deployed Worker.
const SERVER = import.meta.env.DEV ? `ws://${location.host}` : 'wss://arena-fps.WORKERS_SUBDOMAIN.workers.dev';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Kept in sync with the server's 'room' messages. players: [{ id, name, team, pc, k, d }]; host is a player id;
// phase: lobby | play | over; left: ms of the match left; teams: TDM team kills; goal: kills to win; win: the result.
export const room = { code: '', myId: 0, host: 0, mode: 'ffa', phase: 'lobby', players: [], left: 0, teams: [0, 0], goal: 20, win: '' };
// Handlers by message type: room, s (positions), hit, kill, and lost when the connection drops.
export const on = {};
let ws;

// Connects to room `code`, or creates a new room when code is empty. Resolves once the server welcomes us.
export function join(name, code) {
  const create = !code;
  if (create) code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
  return new Promise((resolve, reject) => {
    ws = new WebSocket(`${SERVER}/room/${code}?name=${encodeURIComponent(name)}&pc=${isTouch ? 0 : 1}${create ? '&create' : ''}`);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'welcome') {
        room.myId = m.id;
        room.code = code;
        history.replaceState(null, '', '#' + code); // the address bar is now the invite link
        setInterval(() => send({ t: 'k' }), 30000); // keep an idle lobby connection open
        resolve();
      }
      if (m.t === 'room') Object.assign(room, m);
      on[m.t]?.(m);
    };
    ws.onclose = e => {
      if (e.code === 4009) join(name, '').then(resolve, reject); // code taken: pick another
      else if (!room.myId) reject(new Error(e.reason || 'Could not reach the server'));
      else on.lost?.();
    };
  });
}

export const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
export const inviteLink = () => `${location.origin}${location.pathname}#${room.code}`;
export const nameOf = id => room.players.find(p => p.id === id)?.name ?? '?';

// My eye position, aim and shot count. Called 20 times a second; sends only what changed.
let lastPose = '';
export function sendPose(shots) {
  const e = collider.end;
  const s = `{"t":"p","p":[${e.x.toFixed(2)},${e.y.toFixed(2)},${e.z.toFixed(2)},${input.yaw.toFixed(3)},${input.pitch.toFixed(3)},${shots}]}`;
  if (s !== lastPose && ws.readyState === 1) ws.send(lastPose = s);
}
export const forgetPose = () => { lastPose = ''; };
