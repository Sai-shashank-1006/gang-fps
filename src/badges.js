// Kill badges: after every kill of mine, a badge pops up in the upper middle of the screen (only I see mine), one after
// another when one kill earns several, the biggest first:
//   RAMPAGE       every 5th kill in a row without dying
//   ZOOMIE, BLAM!, RATATA!, PEEKABOO!, BRRR... FOREVER: the match's 10th kill of mine, all 10 with the same gun
//                 (SMG, shotgun, AR, sniper, LMG)
//   TRIPLE CHAOS  the 3rd kill in a row without dying; DOUBLE BONK the 2nd
//   I'M BACK!     revenge: the one who killed me last
//   FIRST BLOOD   the match's first kill (the server says so)
//   FINISH HIM!   my own health was low (a quarter or less)
//   HEADSHOT      the shot that did it hit the head (the server says so)
//   SLIDE KILL!   fired while sliding
//   AIRHEAD       fired in the air (jumping, falling or running along a wall)
//   NO SCOPE      the sniper fired without aiming
//   SNEAKY BONK   fired while crouched
//   KILL!         a kill that earned none of these (shown smaller)
import { myShots } from './guns.js';
import { myHp } from './life.js';
import { badgeSound } from './sounds.js';

const RAMPAGE = 5, ONE_GUN = 10, LOW_HP = 25;
const MASTER = { smg: 'zoomie', shotgun: 'blam', ar: 'ratata', sniper: 'peekaboo', lmg: 'brrr' }; // 10 kills with only this gun
const SHOW_MS = 1400, QUICK_MS = 850, MOST = 4; // one on its own shows longer; never more than MOST waiting (the least go)
const BIG = { rampage: 2, triple: 2, double: 1, firstblood: 1, imback: 1, slide: 1, ...Object.fromEntries(Object.values(MASTER).map(n => [n, 2])) }; // how high the ding goes
const url = name => `${import.meta.env.BASE_URL}badges/${name}.webp`;
const preload = ['rampage', 'triple', 'double', 'firstblood', 'headshot', 'noscope', 'crouch', 'imback', 'finishhim', 'airhead', 'slide', 'kill', ...Object.values(MASTER)].map(name => {
  const img = new Image(); // fetched now, so the first badge doesn't pop up empty
  img.src = url(name);
  return img;
});

let streak = 0, showing = null; // streak: my kills since I last died
let kills = 0, gun = null, nemesis = 0; // this match: my kills, the one gun they were all made with (false: more than one), who killed me last
const waiting = [];

// The match starts: no kills yet, and nothing left to show.
export function resetBadges() {
  endStreak();
  kills = nemesis = 0;
  gun = null;
  waiting.length = 0;
  showing?.cancel();
  next();
}

// I died (killer: who did it, 0 if nobody): the next kill starts a new run.
export function endStreak(killer = 0) {
  if (killer) nemesis = killer;
  streak = 0;
}

// A kill message where I am the killer (m: the server's kill message, now: performance.now()).
export function badgesFor(m, now) {
  streak++;
  const shot = myShots.findLast(s => s.g === m.g); // the shot that did it: my last one with that gun
  kills++;
  gun = gun === null || gun === m.g ? m.g : false;
  const earned = [];
  if (streak % RAMPAGE === 0) earned.push('rampage');
  if (kills === ONE_GUN && MASTER[gun]) earned.push(MASTER[gun]);
  if (streak === 3) earned.push('triple');
  else if (streak === 2) earned.push('double');
  if (nemesis && m.v === nemesis) { earned.push('imback'); nemesis = 0; }
  if (m.first) earned.push('firstblood');
  if (myHp(now) > 0 && myHp(now) <= LOW_HP) earned.push('finishhim');
  if (m.h) earned.push('headshot');
  if (shot?.slide) earned.push('slide');
  if (shot?.air) earned.push('airhead');
  if (shot && m.g === 'sniper' && !shot.aimed) earned.push('noscope');
  if (shot?.crouched && !shot.slide) earned.push('crouch'); // a slide is a crouch too: SLIDE KILL! says it
  if (!earned.length) earned.push('kill');
  if (earned.includes('triple') && waiting.includes('double')) waiting.splice(waiting.indexOf('double'), 1); // TRIPLE says it
  waiting.push(...earned);
  while (waiting.length > MOST) waiting.splice(least(), 1); // kills come fast: the least go, so DOUBLE or TRIPLE never do
  if (!showing) next();
}

// Which waiting badge goes first when too many wait: a plain KILL!, then the ones with no big ding, the oldest first.
const worth = name => (BIG[name] || 0) * 2 - (name === 'kill');
function least() {
  let at = 0;
  waiting.forEach((name, i) => { if (worth(name) < worth(waiting[at])) at = i; });
  return at;
}

// The next badge: it pops in, stays, and fades out going up a little.
function next() {
  const el = document.getElementById('badge'), name = waiting.shift();
  showing = null;
  if (!name) return void (el.hidden = true);
  el.src = url(name);
  el.classList.toggle('small', name === 'kill');
  el.hidden = false;
  const at = 'translate(-50%, -50%)';
  showing = el.animate([
    { opacity: 0, transform: `${at} scale(0.3) rotate(-10deg)` },
    { opacity: 1, transform: `${at} scale(1.15) rotate(4deg)`, offset: 0.12 },
    { opacity: 1, transform: `${at} scale(1) rotate(0deg)`, offset: 0.2 },
    { opacity: 1, transform: `${at} scale(1)`, offset: 0.8 },
    { opacity: 0, transform: 'translate(-50%, -62%) scale(0.92)' },
  ], { duration: waiting.length ? QUICK_MS : SHOW_MS, easing: 'ease-out' });
  showing.onfinish = next;
  badgeSound(BIG[name] || 0);
}
