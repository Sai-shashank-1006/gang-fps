import { isTouch } from './input.js';

// Dev: Vite forwards /room to `wrangler dev`. LAN (`npm run lan`, plain http): the computer the page came from. Online
// (GitHub Pages, https): the Worker's wss:// URL, which the Pages build gets from the repository variable SERVER_URL.
export const LAN = !import.meta.env.DEV && location.protocol === 'http:';
const SERVER = import.meta.env.DEV || LAN ? `ws://${location.host}` : import.meta.env.VITE_SERVER;
export const SEND_MS = 1000 / (LAN ? 30 : 20); // positions a second each way, as many as the room server's ticks
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// This tab's id for the server. It survives reloads, and rejoining a match with it gives back your score.
const TOKEN = (sessionStorage.token ||= Math.random().toString(36).slice(2));

// Kept in sync with the server's 'room' messages. players: [{ id, name, team, pc, hat, mic, k, d }]; host is a player id;
// mode: ffa | tdm | skull; phase: lobby | play | over; left: ms of the match left; teams: TDM team kills or Skull Rush
// points; goal: kills or points to win; win: the result;
// team: mine; ping: ms to the server and back; seed: the match's random number.
export const room = { code: '', myId: 0, host: 0, mode: 'ffa', map: 'fortress', phase: 'lobby', players: [], left: 0, teams: [0, 0], goal: 20, win: '', team: 0, ping: 0, seed: 0 };
// Handlers by message type: room, s (positions), r (someone reloads), hit, kill, skull (Skull Rush), c (a chat line), v (setting up a
// straight line to another player: peers.js), pose (a position that came over one), and lost (with the server's
// reason) when the connection drops.
export const on = {};
const PING_MS = 3000;
let ws, askedAt = 0;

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
        ask();
        setInterval(ask, PING_MS);
        resolve();
      }
      if (m.t === 'k') room.ping = performance.now() - askedAt;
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

// The server answers at once, which gives room.ping; it also keeps an idle connection open.
function ask() {
  askedAt = performance.now();
  send({ t: 'k' });
}

export const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
export const inviteLink = () => `${location.origin}${location.pathname}#${room.code}`;
export const nameOf = id => room.players.find(p => p.id === id)?.name ?? '?';
