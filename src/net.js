import { input, isTouch } from './input.js';
import { collider } from './player.js';
import { syncRemotes, setRemote } from './avatars.js';

// Dev: Vite forwards /room to `wrangler dev`. Production: the deployed Worker.
const SERVER = import.meta.env.DEV ? `ws://${location.host}` : 'wss://arena-fps.WORKERS_SUBDOMAIN.workers.dev';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Kept in sync with the server's 'room' messages. players: [{ id, name, team, pc }]; host is a player id.
export const room = { code: '', myId: 0, host: 0, mode: 'ffa', phase: 'lobby', players: [] };
let ws;

// Connects to room `code`, or creates a new room when code is empty. Resolves once the server welcomes us.
export function join(name, code, onRoom, onLost) {
  const create = !code;
  if (create) code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
  return new Promise((resolve, reject) => {
    ws = new WebSocket(`${SERVER}/room/${code}?name=${encodeURIComponent(name)}&pc=${isTouch ? 0 : 1}${create ? '&create' : ''}`);
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 's') {
        for (const id in m.p) if (+id !== room.myId) setRemote(+id, m.p[id], performance.now());
      } else if (m.t === 'room') {
        Object.assign(room, m);
        syncRemotes(room);
        onRoom();
      } else if (m.t === 'welcome') {
        room.myId = m.id;
        room.code = code;
        history.replaceState(null, '', '#' + code); // the address bar is now the invite link
        setInterval(() => send({ t: 'k' }), 30000); // keep an idle lobby connection open
        resolve();
      }
    };
    ws.onclose = e => {
      if (e.code === 4009) join(name, '', onRoom, onLost).then(resolve, reject); // code taken: pick another
      else if (!room.myId) reject(new Error(e.reason || 'Could not reach the server'));
      else onLost();
    };
  });
}

export const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
export const inviteLink = () => `${location.origin}${location.pathname}#${room.code}`;

// Sends my eye position and aim 20 times a second, skipping sends when nothing changed.
export function startSending() {
  let last = '';
  setInterval(() => {
    const e = collider.end;
    const s = `{"t":"p","p":[${e.x.toFixed(2)},${e.y.toFixed(2)},${e.z.toFixed(2)},${input.yaw.toFixed(3)},${input.pitch.toFixed(3)}]}`;
    if (s !== last && ws.readyState === 1) ws.send(last = s);
  }, 50);
}
