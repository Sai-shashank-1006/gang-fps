import { SKULL_RUSH as S, baseAt, outside } from '../src/rules.js';
import { layoutOf, groundBelow } from '../src/maps.js';

// Skull Rush on the server, which alone decides where the Golden Skull is, who carries it and what it scores; the
// room (room.js) calls it during a Skull Rush match. Its states:
//   AT_BASE    on the temple; the first living player to reach it takes it
//   CARRIED    the carrier's team scores perSec points a second
//   DROPPED    where its carrier died or left, for resetAfter seconds; either team can take it
//   RESETTING  nobody can take it: on its way back to the temple, or the countdown at the start of a match
// Everyone hears what state it is in and where it lies; only the carrier's own team hears who has it.
const RADIUS = 0.35; // a position is the centre of the player's bottom ball, their feet this far below it

export class SkullRush {
  constructor(room) {
    this.room = room;
    this.clear();
  }

  clear() {
    this.state = 'RESETTING';
    this.at = this.home(); // where it lies (not CARRIED): the ground under its middle
    this.from = this.at[1]; // DROPPED: the height it fell from, so pages can show it bounce down
    this.carrier = null;
    this.until = 0;           // ms: when a DROPPED skull goes back, or a RESETTING one is on the temple again
    this.grabAt = 0;          // ms: before this nobody can take it
    this.owed = 0;            // ms carried that have not yet made a point
    this.last = 0;
    this.sudden = false;      // time ran out level: the next point wins
  }

  // Where it starts and goes back to, on the room's map (layout.js, canopy.js: OBJECTIVE).
  home() {
    return [...layoutOf(this.room.map).OBJECTIVE];
  }

  // A new match: the skull on the temple, out of reach for the countdown.
  start(now) {
    this.clear();
    this.last = now;
    this.until = now + S.countdown * 1000;
    this.send(now, 'start');
  }

  // Every room tick of the match: points for carrying, the dropped skull going back, and anyone close enough taking it.
  tick(now) {
    const dt = now - this.last;
    this.last = now;
    if (this.state === 'CARRIED') {
      const c = this.carrier;
      if (c.p && baseAt(c.p[0], this.room.map) >= 0) return this.reset(now); // no base hides it (a page that broke the base rules)
      this.owed += dt;
      while (this.owed >= 1000 / S.perSec && this.room.phase === 'play') {
        this.owed -= 1000 / S.perSec;
        this.room.point(c.team);
        if (this.room.phase === 'play') this.send(now, 'point');
      }
    } else if (this.state === 'RESETTING') {
      if (now >= this.until) this.set(now, 'AT_BASE', 'back');
    } else if (this.state === 'DROPPED' && now >= this.until) this.reset(now);
    else if (now >= this.grabAt) this.grab(now); // AT_BASE, or DROPPED and done bouncing
  }

  // The nearest living player within reach of it takes it; two at the same moment: the nearer.
  grab(now) {
    let best = null, near = S.reach;
    for (const p of this.room.players) {
      if (p.dead || !p.p) continue;
      const far = Math.hypot(p.p[0] - this.at[0], p.p[2] - this.at[2]), feet = p.p[1] - RADIUS;
      if (far <= near && feet > this.at[1] - 0.6 && feet < this.at[1] + 1.4) { best = p; near = far; }
    }
    if (!best) return;
    this.carrier = best;
    this.owed = 0;
    this.set(now, 'CARRIED', 'pick');
  }

  // Player pl died (out: by leaving the map) or left the room. If they carried it, it stops scoring at once and drops
  // to the ground where they were; off the map or in a base it goes straight back to the temple instead.
  lost(pl, now, out = false) {
    if (this.carrier !== pl) return;
    this.carrier = null;
    const p = pl.p;
    if (!p || out || outside(p[0], p[1], p[2], this.room.map) || baseAt(p[0], this.room.map) >= 0) return this.reset(now);
    this.from = p[1] - RADIUS;
    this.at = [p[0], groundBelow(this.room.map, p[0], this.from, p[2]), p[2]];
    this.grabAt = now + S.grabDelay * 1000;
    this.until = now + S.resetAfter * 1000;
    this.set(now, 'DROPPED', 'drop');
  }

  // Back to the temple: away for `returning` seconds, then AT_BASE.
  reset(now) {
    this.carrier = null;
    this.at = this.home();
    this.until = now + S.returning * 1000;
    this.set(now, 'RESETTING', 'reset');
  }

  // Time ran out with the scores level.
  suddenDeath(now) {
    if (this.sudden) return;
    this.sudden = true;
    this.send(now, 'sudden');
  }

  set(now, state, event) {
    this.state = state;
    this.send(now, event);
  }

  // Its state to every player (to = one player, e.g. one who just joined). e: what just happened (start, pick, point,
  // drop, reset, back, sudden). team: the carrier's team, which the score shows anyway; id: who the carrier is, only
  // for their own team.
  send(now, e = '', to = null) {
    const c = this.carrier, m = { t: 'skull', s: this.state, at: this.at, from: this.from, left: Math.max(0, this.until - now), teams: this.room.teams, sudden: this.sudden, e, team: c ? c.team : -1 };
    const told = JSON.stringify({ ...m, id: c ? c.id : 0 }), blind = JSON.stringify(m);
    for (const p of to ? [to] : this.room.players) {
      try { p.ws.send(c && p.team === c.team ? told : blind); } catch {}
    }
  }
}
