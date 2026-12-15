import { DurableObject } from 'cloudflare:workers';

const MAX_PLAYERS = 12;
const TICK_MS = 50; // 20 snapshots a second
const SILENT_MS = 65000; // clients send a keepalive every 30 s; silence means the connection died without closing

// Routes wss://…/room/CODE to that room's Durable Object.
export default {
  fetch(req, env) {
    const code = new URL(req.url).pathname.match(/^\/room\/([A-Z0-9]{4})$/)?.[1];
    if (!code || req.headers.get('Upgrade') !== 'websocket') return new Response('Not found', { status: 404 });
    return env.ROOMS.getByName(code).fetch(req);
  },
};

// Smaller team first; on a tie a PC player goes to the team with fewer PCs.
function pickTeam(pc, list) {
  const size = [0, 0], pcs = [0, 0];
  for (const p of list) { size[p.team]++; if (p.pc) pcs[p.team]++; }
  const d = size[0] - size[1] || (pc ? pcs[0] - pcs[1] : 0);
  return d > 0 ? 1 : d < 0 ? 0 : Math.round(Math.random());
}

// One room: relays positions and owns the host, mode, phase and teams. players[0] is the host.
export class Room extends DurableObject {
  players = [];
  mode = 'ffa';
  phase = 'lobby';
  nextId = 1;
  dirty = false;
  timer = 0;

  fetch(req) {
    const q = new URL(req.url).searchParams;
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const n = this.players.length, create = q.has('create');
    const error = create && n ? [4009, 'Code taken'] : !create && !n ? [4004, 'Room not found'] : n >= MAX_PLAYERS ? [4003, 'Room is full'] : null;
    if (error) ws.close(...error);
    else this.add(ws, q);
    return new Response(null, { status: 101, webSocket: client });
  }

  add(ws, q) {
    if (!this.players.length) {
      this.mode = 'ffa';
      this.phase = 'lobby';
      this.timer = setInterval(() => this.tick(), TICK_MS);
    }
    const pc = q.get('pc') === '1';
    const pl = { id: this.nextId++, name: (q.get('name') || 'Player').slice(0, 12), pc, team: pickTeam(pc, this.players), p: null, ws, seen: Date.now() };
    this.players.push(pl);
    ws.send(JSON.stringify({ t: 'welcome', id: pl.id }));
    ws.addEventListener('message', e => this.onMessage(pl, e.data));
    ws.addEventListener('close', () => this.remove(pl));
    this.sendRoom();
    this.dirty = true; // the newcomer needs everyone's position
  }

  remove(pl) {
    const i = this.players.indexOf(pl);
    if (i < 0) return;
    this.players.splice(i, 1);
    if (this.players.length) this.sendRoom();
    else clearInterval(this.timer); // an empty room must not keep the object awake
  }

  onMessage(pl, data) {
    pl.seen = Date.now();
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (m.t === 'p') {
      if (Array.isArray(m.p) && m.p.length === 5 && m.p.every(Number.isFinite)) { pl.p = m.p; this.dirty = true; }
    } else if (pl !== this.players[0] || this.phase !== 'lobby') {
      // only the host changes the room, and only in the lobby
    } else if (m.t === 'mode' && (m.mode === 'ffa' || m.mode === 'tdm')) {
      this.mode = m.mode;
      this.sendRoom();
    } else if (m.t === 'start') {
      this.balance();
      this.phase = 'play';
      this.sendRoom();
    }
  }

  // Re-deals teams at the start: PCs first so they split evenly, then phones fill the smaller team.
  balance() {
    const placed = [];
    for (const p of [...this.players].sort((a, b) => b.pc - a.pc || Math.random() - 0.5)) {
      p.team = pickTeam(p.pc, placed);
      placed.push(p);
    }
  }

  tick() {
    const now = Date.now();
    for (const pl of this.players.filter(p => now - p.seen > SILENT_MS)) {
      try { pl.ws.close(4008, 'Timed out'); } catch {}
      this.remove(pl);
    }
    if (!this.dirty) return;
    this.dirty = false;
    const p = {};
    for (const pl of this.players) if (pl.p) p[pl.id] = pl.p;
    this.broadcast({ t: 's', p });
  }

  sendRoom() {
    const players = this.players.map(({ id, name, team, pc }) => ({ id, name, team, pc }));
    this.broadcast({ t: 'room', host: this.players[0].id, mode: this.mode, phase: this.phase, players });
  }

  broadcast(m) {
    const s = JSON.stringify(m);
    for (const p of this.players) try { p.ws.send(s); } catch {}
  }
}
