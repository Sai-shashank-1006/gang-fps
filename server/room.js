import { DurableObject } from 'cloudflare:workers';
import { RULES, GUNS, HATS, MAPS, SKULL_RUSH, healed, baseAt, outside, canTalk, teamMode, respawnTime, matchTime } from '../src/rules.js';
import { SkullRush } from './skull.js';

const MAX_PLAYERS = 12;
// Each tick the room sends everyone one message with all the positions that came in since the last: 20 a second here, 30
// on a LAN (lan.js sets TICK_MS). It also looks for players who have gone, and at the match clock.
const TICK_MS = globalThis.TICK_MS ?? 50;
const SILENT_MS = 65000; // clients say something every 3 s (a hidden tab every minute); silence means the connection died without closing
const IDLE_MS = 180000; // 3 minutes of a match without moving, turning or firing get you kicked (a minute caught players on the pause screen)
const LAG_MS = 250; // the network bunches shots up, so one may arrive this much sooner than its gun could fire it
const CHAT_MS = 400, CHAT_MAX = 100; // at most one chat line in this time, and its most letters
// m/s: no faster than walking (6.25 m/s) unless they say they are fast (sprinting, sliding, on a wall: player.js), or were
// in the last FAST_MS (a jump carries the speed). Some room for uneven frames.
const WALK_MAX = 8.1, FAST_MAX = 18, FAST_MS = 1500;
const GOAL = { ffa: 20, tdm: 30, skull: SKULL_RUSH.goal }; // to win: one player's kills in FFA, a team's in TDM, a team's points in Skull Rush
const MODES = Object.keys(GOAL);
const TEAMS = ['Blue', 'Red'];

// Routes wss://…/room/CODE to that room's Durable Object.
export default {
  fetch(req, env) {
    const code = new URL(req.url).pathname.match(/^\/room\/([A-Z0-9]{4})$/)?.[1];
    if (!code || req.headers.get('Upgrade') !== 'websocket') return new Response('Not found', { status: 404 });
    // A room runs where its first visitor opened it, and nowhere in India can. The nearest place is Singapore, but left to
    // itself Cloudflare now and then picks Marseille or Osaka.
    const near = req.cf?.country === 'IN' ? { locationHint: 'apac-se' } : {};
    return env.ROOMS.getByName(code, near).fetch(req);
  },
};

// A newcomer's starting team: the smaller one; on a tie a PC goes to the team with fewer PCs. Players then pick their own.
function pickTeam(pc, list) {
  const size = [0, 0], pcs = [0, 0];
  for (const p of list) { size[p.team]++; if (p.pc) pcs[p.team]++; }
  const d = size[0] - size[1] || (pc ? pcs[0] - pcs[1] : 0);
  return d > 0 ? 1 : d < 0 ? 0 : Math.round(Math.random());
}

// One room: passes positions on, and owns the host, mode (ffa, tdm, skull), phase, teams, health, scores and match clock.
// players[0] is the host. Phases: lobby → play → over → play (host restarts) …
// Each device moves its own player and says what its shots hit; the server checks every shot against the gun
// table, deals the damage and decides who dies.
export class Room extends DurableObject {
  players = [];
  mode = 'ffa';
  map = 'fortress'; // which map (rules.js: MAPS), picked by the host like the mode
  phase = 'lobby';
  nextId = 1;
  timer = 0;
  teams = [0, 0]; // team kills in TDM, team points in Skull Rush
  rush = new SkullRush(this); // the Golden Skull, Skull Rush only (skull.js)
  ends = 0; // when the match clock runs out
  win = ''; // the result, shown after a match
  seed = 0; // a new random number each match: where everyone starts in FFA (life.js)
  gone = new Map(); // token → { k, d, name } of players who left this match, given back if they rejoin

  fetch(req) {
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    this.connect(ws, new URL(req.url).searchParams);
    return new Response(null, { status: 101, webSocket: client });
  }

  // A new socket, here or on a LAN (lan.js): in, or closed with the reason.
  connect(ws, q) {
    const n = this.players.length, create = q.has('create');
    const error = create && n ? [4009, 'Code taken'] : !create && !n ? [4004, 'Room not found'] : n >= MAX_PLAYERS ? [4003, 'Room is full'] : null;
    if (error) ws.close(...error);
    else this.add(ws, q);
  }

  add(ws, q) {
    const now = Date.now(), token = q.get('token') || String(Math.random());
    if (q.has('create')) {
      this.mode = 'ffa';
      this.map = 'fortress';
      this.phase = 'lobby';
      this.gone.clear();
    }
    this.timer ||= setInterval(() => this.tick(), TICK_MS);
    // The same tab again, e.g. reloaded after its connection dropped: the old socket may still look open.
    const twin = this.players.find(p => p.token === token);
    if (twin) this.drop(twin, 4011, 'You joined again elsewhere');
    const pc = q.get('pc') === '1', name = (q.get('name') || 'Player').slice(0, 12);
    // Their score, if they left this match: by the tab's own token, or else by name (a closed tab or app forgets its token).
    const back = this.gone.has(token) ? token : [...this.gone.keys()].find(t => this.gone.get(t).name === name && !this.players.some(p => p.name === name));
    const score = back ? this.gone.get(back) : {};
    this.gone.delete(back);
    const pl = {
      id: this.nextId++, token, name, pc, team: pickTeam(pc, this.players), hat: hatOf(q.get('hat')),
      k: score.k ?? 0, d: score.d ?? 0, p: null, gun: 'ar', mic: false, said: 0, ws, seen: now, active: now,
    };
    this.spawn(pl, now);
    this.players.push(pl);
    ws.send(JSON.stringify({ t: 'welcome', id: pl.id }));
    ws.addEventListener('message', e => this.onMessage(pl, e.data));
    ws.addEventListener('close', () => this.remove(pl));
    this.sendRoom();
    sendTo(pl, JSON.stringify({ t: 's', p: Object.fromEntries(this.players.filter(p => p.p).map(p => [p.id, p.p])) })); // where everyone is
    if (this.skullMatch()) this.rush.send(now, '', pl); // and where the Golden Skull is
  }

  skullMatch() {
    return this.mode === 'skull' && this.phase === 'play';
  }

  // A player left or was dropped: keep their score in case they rejoin.
  remove(pl) {
    const i = this.players.indexOf(pl);
    if (i < 0) return;
    this.players.splice(i, 1);
    if (this.skullMatch()) this.rush.lost(pl, Date.now()); // the carrier left: it drops
    this.gone.set(pl.token, { k: pl.k, d: pl.d, name: pl.name });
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
    if (this.phase === 'play' && (m.t === 'p' || m.t === 'f' || m.t === 'r' || m.t === 'g')) {
      pl.active = now;
      if (m.t === 'p') this.move(pl, m.p, now);
      else if (m.t === 'f') this.fire(pl, m, now);
      else if (!Object.hasOwn(GUNS, m.g)) return;
      else if (m.t === 'r') {
        reload(magOf(pl, m.g), GUNS[m.g], now);
        this.broadcast({ t: 'r', id: pl.id, g: m.g }); // the others see them reload
      }
      else pl.gun = m.g; // only for drawing it, with their next position: shots name their own gun
    } else if (m.t === 'k') sendTo(pl, '{"t":"k"}'); // they measure how long the answer takes
    else if (m.t === 'c') this.say(pl, m.s, now);
    else if (m.t === 'v') { // two players' devices setting up a straight line between them, for positions and voices
      const to = this.players.find(p => p.id === m.to);
      if (to && to !== pl) sendTo(to, JSON.stringify({ t: 'v', from: pl.id, d: m.d }));
    } else if (m.t === 'mic') {
      if (pl.mic) return;
      pl.mic = true; // they have switched their microphone on: the others listen to them
      this.sendRoom();
    } else if (m.t === 'team' && this.phase !== 'play' && (m.team === 0 || m.team === 1)) {
      pl.team = m.team; // anyone picks their own team between matches
      this.sendRoom();
    } else if (pl === this.players[0] && this.phase !== 'play') {
      // outside a match, only the host changes the room
      if (m.t === 'mode' && MODES.includes(m.mode)) {
        this.mode = m.mode;
        this.sendRoom();
      } else if (m.t === 'map' && Object.hasOwn(MAPS, m.map)) {
        this.map = m.map;
        this.sendRoom();
      } else if (m.t === 'start') this.start(now);
    }
  }

  // A chat line, to everyone they may talk to (and back to them).
  say(pl, s, now) {
    if (typeof s !== 'string' || now - pl.said < CHAT_MS) return;
    s = s.trim().slice(0, CHAT_MAX);
    if (!s) return;
    pl.said = now;
    const line = JSON.stringify({ t: 'c', id: pl.id, s });
    for (const p of this.players) if (canTalk(this, pl, p)) sendTo(p, line);
  }

  // A new position [x, y, z, yaw, pitch, shots, len, time, vx, vz, fast], passed on with the next tick. The dead stay hidden
  // until their respawn time is up; leaving the map counts as a death; one too fast for how they move is dropped.
  move(pl, p, now) {
    while (Array.isArray(p) && p.length >= 8 && p.length < 11) p.push(0); // an older page sends no speed or fast
    if (!Array.isArray(p) || p.length !== 11 || !p.every(Number.isFinite)) return;
    if (p[10]) pl.fastAt = now;
    const was = pl.p, dt = was ? (p[7] - was[7]) / 1000 : 0;
    if (dt > 0 && dt < 1 && Math.hypot(p[0] - was[0], p[2] - was[2]) / dt > (now - (pl.fastAt || 0) < FAST_MS ? FAST_MAX : WALK_MAX)) return;
    if (pl.dead) {
      if (now - pl.dead < respawnTime(this.mode) * 1000) return;
      this.spawn(pl, now);
    }
    p.splice(8, 0, pl.gun); // so others draw the gun in their hand
    pl.p = p;
    pl.moved = true;
    if (outside(p[0], p[1], p[2], this.map)) this.kill(pl, null, 'out');
  }

  // Alive with full health, full magazines and the spawn shield.
  spawn(pl, now) {
    Object.assign(pl, { hp: RULES.hp, hurt: 0, dead: 0, shield: now + RULES.spawnShield * 1000, next: 0, mags: {}, born: now });
  }

  // One shot of gun g. h says what each pellet hit, as [player id, 1 for a headshot or 0] pairs in one flat list.
  // If the gun could fire it, each pellet deals the gun's damage × its headshot × past range, with the range measured
  // here between the two players' positions.
  fire(pl, { g, h }, now) {
    const gun = Object.hasOwn(GUNS, g) && GUNS[g];
    if (!gun || !Array.isArray(h) || pl.dead || !this.canFire(pl, g, gun, now)) return;
    pl.shield = 0; // firing ends your own spawn shield
    const dealt = new Map(), heads = new Set();
    for (let i = 0; i < Math.min(h.length, 2 * (gun.pellets || 1)); i += 2) {
      const v = this.players.find(p => p.id === h[i]);
      if (!this.canHurt(pl, v, now)) continue;
      const far = Math.hypot(v.p[0] - pl.p[0], v.p[1] - pl.p[1], v.p[2] - pl.p[2]) > gun.range;
      dealt.set(v, (dealt.get(v) || 0) + gun.dmg * (h[i + 1] ? gun.head ?? RULES.headshot : 1) * (far ? RULES.pastRange : 1));
      if (h[i + 1]) heads.add(v);
    }
    for (const [v, d] of dealt) {
      v.hp = healed(v.hp, v.hurt, now) - d;
      v.hurt = now;
      if (v.hp > 0) sendTo(v, JSON.stringify({ t: 'hit', hp: v.hp }));
      else this.kill(v, pl, g, heads.has(v));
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
      (this.mode === 'ffa' || (v.team !== pl.team && baseAt(pl.p[0], this.map) < 0 && baseAt(v.p[0], this.map) < 0));
  }

  // Scores a death (killer is null for leaving the map), tells everyone, and ends the match at the goal. The message
  // says if the shot that did it hit the head (h) and if it is the match's first kill (first): the killer's badges.
  kill(v, killer, g, head = false) {
    v.dead = Date.now();
    v.d++;
    if (this.skullMatch()) this.rush.lost(v, v.dead, g === 'out'); // a carrier drops it where they fell
    v.p = null; // nowhere until they respawn
    if (killer) killer.k++;
    if (killer && this.mode === 'tdm') this.teams[killer.team]++;
    const first = killer && !this.blooded;
    if (killer) this.blooded = true;
    this.broadcast({ t: 'kill', k: killer ? killer.id : 0, v: v.id, g, ...(head && { h: 1 }), ...(first && { first: 1 }) });
    if (killer && this.mode !== 'skull' && (this.mode === 'tdm' ? this.teams[killer.team] : killer.k) >= GOAL[this.mode]) this.end();
    else this.sendRoom();
  }

  start(now) {
    for (const p of this.players) {
      p.k = p.d = 0;
      p.p = null; // they start somewhere new: no speed from where they were
      p.active = now;
      this.spawn(p, now);
    }
    this.gone.clear();
    this.teams = [0, 0];
    this.blooded = false; // no kill yet: the next is First Blood
    this.phase = 'play';
    this.ends = now + matchTime(this.mode) * 1000;
    this.seed = Math.floor(Math.random() * 1e9);
    this.sendRoom();
    if (this.mode === 'skull') this.rush.start(now);
  }

  // Skull Rush: a point for team t, from carrying the skull (skull.js). The goal, or any point in sudden death, wins.
  point(t) {
    this.teams[t]++;
    if (this.teams[t] >= GOAL.skull || this.rush.sudden) this.end();
  }

  // Goal reached or time up: the player (FFA) or team (TDM, Skull Rush) with the most kills or points wins; level is a draw.
  end() {
    const tdm = teamMode(this.mode);
    this.rush.clear();
    const [first, second] = tdm ? this.teams : this.players.map(p => p.k).sort((a, b) => b - a);
    const leader = tdm ? `${TEAMS[first > second ? 0 : 1]} team` : this.players.find(p => p.k === first).name;
    this.win = first === second ? 'Draw' : `${leader} wins`;
    this.phase = 'over';
    this.sendRoom();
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
    if (this.phase === 'play' && teamMode(this.mode)) { // still in your own base long after spawning: it kills you
      for (const pl of this.players.filter(p => !p.dead && p.p && baseAt(p.p[0], this.map) === p.team && now - p.born > RULES.baseTime * 1000)) this.kill(pl, null, 'base');
    }
    if (this.skullMatch()) this.rush.tick(now);
    if (this.phase === 'play' && now >= this.ends && this.players.length) {
      if (this.skullMatch() && this.teams[0] === this.teams[1]) this.rush.suddenDeath(now); // level: the next point wins
      else this.end();
    }
    const moved = this.players.filter(p => p.moved && p.p); // one message, to everyone: each page skips its own
    for (const p of moved) p.moved = false;
    if (moved.length) this.broadcast({ t: 's', p: Object.fromEntries(moved.map(p => [p.id, p.p])) });
  }

  sendRoom() {
    const players = this.players.map(({ id, name, team, pc, hat, mic, k, d }) => ({ id, name, team, pc, hat, mic, k, d }));
    this.broadcast({
      t: 'room', host: this.players[0].id, mode: this.mode, map: this.map, phase: this.phase, players,
      left: Math.max(0, this.ends - Date.now()), teams: this.teams, goal: GOAL[this.mode], win: this.win, seed: this.seed,
    });
  }

  broadcast(m, except) {
    const s = JSON.stringify(m);
    for (const p of this.players) if (p !== except) sendTo(p, s);
  }
}

const hatOf = key => HATS.includes(key) ? key : 'none';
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
