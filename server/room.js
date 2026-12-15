import { DurableObject } from 'cloudflare:workers';

const MAX_PLAYERS = 12;
const TICK_MS = 50; // 20 snapshots a second
const SILENT_MS = 65000; // clients send a keepalive every 30 s; silence means the connection died without closing
const MATCH_MS = 5 * 60 * 1000;
const GOAL = { ffa: 20, tdm: 30 }; // kills to win: one player's in FFA, a team's in TDM
const TEAMS = ['Blue', 'Red'];
const MAX_DAMAGE = 200; // more than any one shot can do (8 shotgun pellets to the head: 156)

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

// One room: relays positions and hits, and owns the host, mode, phase, teams, scores and match clock.
// players[0] is the host. Phases: lobby → play → over → play (host restarts) …
export class Room extends DurableObject {
  players = [];
  mode = 'ffa';
  phase = 'lobby';
  nextId = 1;
  dirty = false;
  timer = 0;
  teams = [0, 0]; // team kills, TDM
  ends = 0; // when the match clock runs out
  win = ''; // the result, shown after a match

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
    const pl = { id: this.nextId++, name: (q.get('name') || 'Player').slice(0, 12), pc, team: pickTeam(pc, this.players), k: 0, d: 0, p: null, ws, seen: Date.now() };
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
      if (Array.isArray(m.p) && m.p.length === 6 && m.p.every(Number.isFinite)) { pl.p = m.p; this.dirty = true; }
    } else if (this.phase === 'play') {
      if (m.t === 'hit') this.hit(pl, m);
      else if (m.t === 'die') this.die(pl, m);
    } else if (pl !== this.players[0]) {
      // outside a match, only the host changes the room
    } else if (m.t === 'mode' && (m.mode === 'ffa' || m.mode === 'tdm')) {
      this.mode = m.mode;
      this.sendRoom();
    } else if (m.t === 'start') {
      this.start();
    }
  }

  // The shooter's device decided it hit player v: pass that on, unless v is a teammate or the damage is impossible.
  hit(pl, { v, d, g }) {
    const victim = this.players.find(p => p.id === v);
    if (victim && victim !== pl && typeof d === 'number' && d > 0 && d <= MAX_DAMAGE && (this.mode === 'ffa' || victim.team !== pl.team))
      sendTo(victim, JSON.stringify({ t: 'hit', by: pl.id, d, g: String(g).slice(0, 8) }));
  }

  // The victim's device reports its death: score it, tell everyone, and end the match at the goal.
  die(pl, { by, g }) {
    const killer = this.players.find(p => p.id === by && p !== pl);
    pl.d++;
    pl.p = null; // left out of snapshots until it respawns and moves
    if (killer) { killer.k++; this.teams[killer.team]++; }
    this.broadcast({ t: 'kill', k: killer ? killer.id : 0, v: pl.id, g: String(g).slice(0, 8) });
    if (killer && (this.mode === 'tdm' ? this.teams[killer.team] : killer.k) >= GOAL[this.mode]) this.end();
    else this.sendRoom();
  }

  start() {
    for (const p of this.players) p.k = p.d = 0;
    this.teams = [0, 0];
    this.balance();
    this.phase = 'play';
    this.ends = Date.now() + MATCH_MS;
    this.sendRoom();
  }

  // Goal reached or time up: the player (FFA) or team (TDM) with the most kills wins; level is a draw.
  end() {
    const tdm = this.mode === 'tdm';
    const [first, second] = tdm ? this.teams : this.players.map(p => p.k).sort((a, b) => b - a);
    const leader = tdm ? `${TEAMS[first > second ? 0 : 1]} team` : this.players.find(p => p.k === first).name;
    this.win = first === second ? 'Draw' : `${leader} wins`;
    this.phase = 'over';
    this.sendRoom();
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
    if (this.phase === 'play' && now >= this.ends && this.players.length) this.end();
    if (!this.dirty) return;
    this.dirty = false;
    const p = {};
    for (const pl of this.players) if (pl.p) p[pl.id] = pl.p;
    this.broadcast({ t: 's', p });
  }

  sendRoom() {
    const players = this.players.map(({ id, name, team, pc, k, d }) => ({ id, name, team, pc, k, d }));
    this.broadcast({
      t: 'room', host: this.players[0].id, mode: this.mode, phase: this.phase, players,
      left: Math.max(0, this.ends - Date.now()), teams: this.teams, goal: GOAL[this.mode], win: this.win,
    });
  }

  broadcast(m) {
    const s = JSON.stringify(m);
    for (const p of this.players) sendTo(p, s);
  }
}

// A socket that is closing throws on send; its close event removes the player.
function sendTo(p, s) {
  try { p.ws.send(s); } catch {}
}
