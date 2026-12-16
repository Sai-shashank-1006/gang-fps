import { DurableObject } from 'cloudflare:workers';
import { RULES, GUNS, healed, baseAt, outside } from '../src/rules.js';

const MAX_PLAYERS = 12;
const TICK_MS = 50; // 20 snapshots a second
const SILENT_MS = 65000; // clients send a keepalive every 30 s; silence means the connection died without closing
const IDLE_MS = 60000; // a minute of a match without moving, turning or firing gets you kicked
const LAG_MS = 250; // the network bunches shots up, so one may arrive this much sooner than its gun could fire it
const MATCH_MS = 5 * 60 * 1000;
const GOAL = { ffa: 20, tdm: 30 }; // kills to win: one player's in FFA, a team's in TDM
const TEAMS = ['Blue', 'Red'];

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

// One room: relays positions, and owns the host, mode, phase, teams, health, scores and match clock.
// players[0] is the host. Phases: lobby → play → over → play (host restarts) …
// Each device moves its own player and says what its shots hit; the server checks every shot against the gun
// table, deals the damage and decides who dies.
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
  gone = new Map(); // token → { k, d } of players who left this match, given back if they rejoin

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
    const now = Date.now(), token = q.get('token') || String(Math.random());
    if (q.has('create')) {
      this.mode = 'ffa';
      this.phase = 'lobby';
      this.gone.clear();
    }
    this.timer ||= setInterval(() => this.tick(), TICK_MS);
    // The same tab again, e.g. reloaded after its connection dropped: the old socket may still look open.
    const twin = this.players.find(p => p.token === token);
    if (twin) this.drop(twin, 4011, 'You joined again elsewhere');
    const pc = q.get('pc') === '1';
    const pl = {
      id: this.nextId++, token, name: (q.get('name') || 'Player').slice(0, 12), pc, team: pickTeam(pc, this.players),
      k: 0, d: 0, ...this.gone.get(token), p: null, ws, seen: now, active: now,
    };
    this.gone.delete(token);
    this.spawn(pl, now);
    this.players.push(pl);
    ws.send(JSON.stringify({ t: 'welcome', id: pl.id }));
    ws.addEventListener('message', e => this.onMessage(pl, e.data));
    ws.addEventListener('close', () => this.remove(pl));
    this.sendRoom();
    this.dirty = true; // the newcomer needs everyone's position
  }

  // A player left or was dropped: keep their score in case they rejoin, and even out the teams.
  remove(pl) {
    const i = this.players.indexOf(pl);
    if (i < 0) return;
    this.players.splice(i, 1);
    this.gone.set(pl.token, { k: pl.k, d: pl.d });
    this.rebalance(Date.now());
    if (this.players.length) this.sendRoom();
  }

  // Closes a player's socket and removes them at once: a dead connection may never fire its close event.
  drop(pl, code, reason) {
    try { pl.ws.close(code, reason); } catch {}
    this.remove(pl);
  }

  onMessage(pl, data) {
    const now = Date.now();
    pl.seen = now;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (this.phase === 'play' && (m.t === 'p' || m.t === 'f' || m.t === 'r')) {
      pl.active = now;
      if (m.t === 'p') this.move(pl, m.p, now);
      else if (m.t === 'f') this.fire(pl, m, now);
      else if (Object.hasOwn(GUNS, m.g)) reload(magOf(pl, m.g), GUNS[m.g], now);
    } else if (pl === this.players[0] && this.phase !== 'play') {
      // outside a match, only the host changes the room
      if (m.t === 'mode' && (m.mode === 'ffa' || m.mode === 'tdm')) {
        this.mode = m.mode;
        this.sendRoom();
      } else if (m.t === 'start') this.start(now);
    }
  }

  // A new position. The dead stay hidden until their respawn time is up; leaving the map counts as a death.
  move(pl, p, now) {
    if (!Array.isArray(p) || p.length !== 8 || !p.every(Number.isFinite)) return;
    if (pl.dead) {
      if (now - pl.dead < RULES.respawn * 1000) return;
      this.spawn(pl, now);
    }
    pl.p = p;
    this.dirty = true;
    if (outside(p[0], p[1], p[2])) this.kill(pl, null, 'out');
  }

  // Alive with full health, full magazines and the spawn shield.
  spawn(pl, now) {
    Object.assign(pl, { hp: RULES.hp, hurt: 0, dead: 0, shield: now + RULES.spawnShield * 1000, next: 0, mags: {} });
  }

  // One shot of gun g. h says what each pellet hit, as [player id, 1 for a headshot or 0] pairs in one flat list.
  // If the gun could fire it, each pellet deals the gun's damage × headshot × past range, with the range measured
  // here between the two players' positions.
  fire(pl, { g, h }, now) {
    const gun = Object.hasOwn(GUNS, g) && GUNS[g];
    if (!gun || !Array.isArray(h) || pl.dead || !this.canFire(pl, g, gun, now)) return;
    pl.shield = 0; // firing ends your own spawn shield
    const dealt = new Map();
    for (let i = 0; i < Math.min(h.length, 2 * (gun.pellets || 1)); i += 2) {
      const v = this.players.find(p => p.id === h[i]);
      if (!this.canHurt(pl, v, now)) continue;
      const far = Math.hypot(v.p[0] - pl.p[0], v.p[1] - pl.p[1], v.p[2] - pl.p[2]) > gun.range;
      dealt.set(v, (dealt.get(v) || 0) + gun.dmg * (h[i + 1] ? RULES.headshot : 1) * (far ? RULES.pastRange : 1));
    }
    for (const [v, d] of dealt) {
      v.hp = healed(v.hp, v.hurt, now) - d;
      v.hurt = now;
      if (v.hp > 0) sendTo(v, JSON.stringify({ t: 'hit', hp: v.hp }));
      else this.kill(v, pl, g);
    }
  }

  // Could the gun fire now? If so, uses up a round. Shots can't come faster than the gun's rate (one clock for
  // both guns, as on the device) or from an empty magazine: an empty gun reloads by itself, as on the device.
  canFire(pl, g, gun, now) {
    const mag = magOf(pl, g);
    if (pl.next > now + LAG_MS || mag.reloaded > now + LAG_MS) return false;
    pl.next = Math.max(pl.next, now) + 1000 / gun.rps;
    if (--mag.left === 0) reload(mag, gun, now);
    return true;
  }

  // Damage needs a living, unshielded enemy, both players' positions, and in TDM neither player in a base.
  canHurt(pl, v, now) {
    return v && v !== pl && !v.dead && v.p && pl.p && now >= v.shield &&
      (this.mode === 'ffa' || (v.team !== pl.team && baseAt(pl.p[0]) < 0 && baseAt(v.p[0]) < 0));
  }

  // Scores a death (killer is null for leaving the map), tells everyone, and ends the match at the goal.
  kill(v, killer, g) {
    v.dead = Date.now();
    v.d++;
    v.p = null; // left out of snapshots until it respawns
    if (killer) { killer.k++; this.teams[killer.team]++; }
    this.broadcast({ t: 'kill', k: killer ? killer.id : 0, v: v.id, g });
    if (killer && (this.mode === 'tdm' ? this.teams[killer.team] : killer.k) >= GOAL[this.mode]) this.end();
    else this.sendRoom();
  }

  start(now) {
    for (const p of this.players) {
      p.k = p.d = 0;
      p.active = now;
      this.spawn(p, now);
    }
    this.gone.clear();
    this.teams = [0, 0];
    this.balance();
    this.phase = 'play';
    this.ends = now + MATCH_MS;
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

  // TDM: when someone leaves and a team is two bigger, its newest player (a PC if that team has more PCs) moves
  // to the other team and respawns there.
  rebalance(now) {
    if (this.mode !== 'tdm' || this.phase !== 'play') return;
    const of = t => this.players.filter(p => p.team === t);
    const [big, small] = [of(0), of(1)].sort((a, b) => b.length - a.length);
    if (big.length - small.length < 2) return;
    const pc = big.filter(p => p.pc).length > small.filter(p => p.pc).length;
    const p = big.findLast(p => p.pc === pc) ?? big.at(-1);
    p.team = 1 - p.team;
    this.spawn(p, now);
  }

  tick() {
    const now = Date.now();
    if (!this.players.length) { // an empty room must not keep the object awake
      clearInterval(this.timer);
      this.timer = 0;
      return;
    }
    for (const pl of this.players.filter(p => now - p.seen > SILENT_MS)) this.drop(pl, 4008, 'Timed out');
    if (this.phase === 'play') for (const pl of this.players.filter(p => now - p.active > IDLE_MS)) this.drop(pl, 4010, 'Kicked for being idle');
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

const magOf = (pl, g) => (pl.mags[g] ??= { left: GUNS[g].mag, reloaded: 0 });

// Starts a reload (an empty mag, or R): full again, but no shot from this gun counts for `reload` seconds.
function reload(mag, gun, now) {
  mag.left = gun.mag;
  mag.reloaded = now + gun.reload * 1000;
}

// A socket that is closing throws on send; its close event removes the player.
function sendTo(p, s) {
  try { p.ws.send(s); } catch {}
}
