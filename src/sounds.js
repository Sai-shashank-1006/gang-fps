import { settings } from './settings.js';
import { input } from './input.js';
import { eye } from './player.js';

// The game's sound effects, all made right here from tones and hiss (Web Audio), so there are no files to load:
// cartoon gunfire for each gun, the magic reload (POOF, sparkles, POP), bone-clack footsteps, landings, a skeleton
// laugh when I kill someone and a bone collapse when anyone dies. Each sound varies its pitch a little every time, so
// repeats don't sound the same. Other players' sounds fade with distance and come from their side, like their voices.
const FAR = 70; // m: silent from here on
let ctx, out, noise; // the mixer, its volume knob (Sound volume in Settings), one second of hiss to cut from

function mixer() {
  if (ctx) return;
  ctx = new AudioContext();
  out = ctx.createGain();
  const squash = ctx.createDynamicsCompressor(); // many shots at once get quieter instead of crackling
  out.connect(squash).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
// Made while the page loads: making it takes some PCs and phones about 0.4 s, which on the first tap swallowed a double
// tap. Browsers keep it silent until a tap or a key.
setTimeout(mixer, 500);
for (const type of ['pointerup', 'keydown']) addEventListener(type, () => { mixer(); if (ctx.state !== 'running') ctx.resume(); }, true);

// Where a sound goes: at = where it happens (null: on me), vol = how loud close by. Null if it would not be heard.
function place(at, vol) {
  if (!ctx || ctx.state !== 'running' || !settings.sfx) return null;
  out.gain.value = settings.sfx;
  let gain = vol, pan = 0;
  if (at) {
    const x = at.x - eye.x, z = at.z - eye.z, far = at.distanceTo(eye);
    gain *= Math.max(0, 1 - far / FAR) ** 2;
    pan = 0.7 * (x * Math.cos(input.yaw) - z * Math.sin(input.yaw)) / Math.max(far, 2);
  }
  if (gain < 0.01) return null;
  const g = ctx.createGain(), p = ctx.createStereoPanner();
  g.gain.value = gain;
  p.pan.value = pan;
  g.connect(p).connect(out);
  return g;
}

const rnd = (a, b) => a + Math.random() * (b - a);
const vary = (k = 0.06) => rnd(1 - k, 1 + k);

// A tone sliding from f0 to f1 Hz in dur s, starting at time t; it starts sharp and dies away.
function tone(dest, t, type, f0, f1, dur, vol, attack = 0.002) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  envelope(g.gain, t, vol, attack, dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + dur + 0.02);
  return o;
}
// Hiss through a filter (kind: lowpass, highpass, bandpass) whose pitch slides from f0 to f1.
function hiss(dest, t, kind, f0, f1, q, dur, vol, attack = 0.002) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise;
  s.loop = true;
  f.type = kind;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  envelope(g.gain, t, vol, attack, dur);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}
function envelope(gain, t, vol, attack, dur) {
  gain.setValueAtTime(0.0001, t);
  gain.exponentialRampToValueAtTime(vol, t + attack);
  gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
// One bone knocking on something: a hollow tick with a dry click on top.
function clack(dest, t, f, vol) {
  tone(dest, t, 'triangle', f, f * 0.7, 0.04, vol);
  hiss(dest, t, 'bandpass', f * 2.2, f * 2, 6, 0.03, vol * 0.5);
}
const sparkle = (dest, t, n, vol) => {
  for (let i = 0; i < n; i++) {
    const f = rnd(2400, 4800);
    tone(dest, t + i * 0.05 + rnd(0, 0.03), 'sine', f, f * 1.03, 0.14, vol);
  }
};

// Each gun's shot. crack: the bang's hiss (Hz, s); thump: its punch (from Hz, to Hz, s); pew: a cartoon zap from this Hz;
// clack: the mechanism after so many s; echo: rings out; vol: how loud.
const GUN_SOUND = {
  pistol:  { crack: [3200, 0.09], thump: [420, 90, 0.09], pew: 1400, vol: 0.45 },   // PEW-POW
  smg:     { crack: [4200, 0.05], thump: [520, 140, 0.05], pew: 1900, vol: 0.3 },   // pupupup
  ar:      { crack: [2200, 0.09], thump: [240, 60, 0.1], vol: 0.42 },               // PAK-PAK
  lmg:     { crack: [1100, 0.12], thump: [150, 40, 0.14], clack: 0.05, vol: 0.48 }, // THUNK-THUNK
  sniper:  { crack: [1600, 0.45], thump: [110, 30, 0.35], echo: true, vol: 0.7 },   // KABOOM
  shotgun: { crack: [800, 0.32], thump: [95, 30, 0.3], clack: 0.24, vol: 0.7 },     // BOOM-CHUNK
};
export function shotSound(key, at = null) {
  const s = GUN_SOUND[key], dest = place(at, s.vol);
  if (!dest) return;
  const t = ctx.currentTime, k = vary(), [c, cd] = s.crack, [f0, f1, td] = s.thump;
  let bus = dest;
  if (s.echo) { // a short echo that rings out over a second
    bus = ctx.createGain();
    const delay = ctx.createDelay(1), back = ctx.createGain(), dull = ctx.createBiquadFilter();
    delay.delayTime.value = 0.17;
    dull.frequency.value = 900;
    back.gain.setValueAtTime(0.35, t);
    back.gain.setValueAtTime(0, t + 1.2);
    bus.connect(dest);
    bus.connect(delay).connect(dull).connect(back).connect(delay);
    dull.connect(dest);
  }
  hiss(bus, t, 'lowpass', c * k, c * 0.3, 1, cd, 1);
  tone(bus, t, 'sine', f0 * k, f1, td, 0.9);
  if (s.pew) tone(bus, t, 'square', s.pew * k, s.pew * 0.25, 0.08, 0.12);
  if (s.clack) for (const d of [0, 0.05]) tone(bus, t + s.clack + d, 'square', 900 * k, 600, 0.02, 0.2);
}

// The magic reload: the gun vanishes in a POOF of smoke with sparkles, and comes back with a POP.
export function poofSound(back, at = null) {
  const dest = place(at, 0.55);
  if (!dest) return;
  const t = ctx.currentTime, k = vary(0.08);
  if (!back) {
    tone(dest, t, 'sine', 520 * k, 140, 0.14, 0.7);
    hiss(dest, t, 'bandpass', 500, 3000, 1.5, 0.4, 0.35, 0.03); // the smoke puffing out
    sparkle(dest, t + 0.08, 5, 0.1);
  } else {
    tone(dest, t, 'sine', 260 * k, 900 * k, 0.07, 0.6);
    tone(dest, t + 0.03, 'square', 1200, 600, 0.03, 0.08);
    hiss(dest, t, 'bandpass', 2500, 800, 2, 0.15, 0.2);
    sparkle(dest, t + 0.04, 3, 0.08);
  }
}

// One footstep: heel and toe bones clacking on a hollow floor. Running steps are a little louder and higher.
export function stepSound(run, at = null) {
  const dest = place(at, run ? 0.32 : 0.2);
  if (!dest) return;
  const t = ctx.currentTime, f = (run ? 1150 : 950) * vary(0.12);
  clack(dest, t, f, 0.8);
  clack(dest, t + rnd(0.025, 0.045), f * 1.35, 0.35);
  hiss(dest, t, 'bandpass', 650, 500, 8, 0.06, 0.4);
}
// Landing: a thud and the bones rattling, more after a long fall.
export function landSound(hard, at = null) {
  const dest = place(at, hard ? 0.45 : 0.3);
  if (!dest) return;
  const t = ctx.currentTime;
  tone(dest, t, 'sine', 160, 60, 0.12, 0.6);
  for (let i = 0; i < (hard ? 5 : 3); i++) clack(dest, t + rnd(0, 0.12), rnd(800, 1600), 0.5);
}

// A slide: a long scrape along the floor, falling in pitch as it slows, with a few bones knocking.
export function slideSound(at = null) {
  const dest = place(at, 0.35);
  if (!dest) return;
  const t = ctx.currentTime;
  hiss(dest, t, 'bandpass', 1800, 450, 3, 1.0, 0.5, 0.03);
  for (let i = 0; i < 3; i++) clack(dest, t + rnd(0.02, 0.5), rnd(900, 1400), 0.3);
}

// Someone dies: they fall with a thud, bones scatter, and the skull bounces away.
export function bonesSound(at = null) {
  const dest = place(at, 0.6);
  if (!dest) return;
  const t = ctx.currentTime;
  tone(dest, t, 'sine', 130, 45, 0.25, 0.8);
  hiss(dest, t, 'lowpass', 500, 200, 1, 0.2, 0.4);
  for (let i = 0; i < 9; i++) clack(dest, t + 0.12 + rnd(0, 0.6), rnd(700, 1700), 0.6 - i * 0.05);
  let at2 = t + 0.85;
  for (const [gap, vol] of [[0, 0.5], [0.25, 0.32], [0.15, 0.2], [0.09, 0.12]]) {
    at2 += gap;
    tone(dest, at2, 'sine', 520, 470, 0.08, vol);
    hiss(dest, at2, 'bandpass', 1000, 1000, 10, 0.06, vol * 0.6);
  }
}

// My kill: a short skeleton laugh, one of three so it doesn't get old. Each syllable is a buzz shaped into a vowel,
// with a breathy h before it and the jaw clacking. [start s, pitch Hz, vowel, length s]
const VOWELS = { e: [530, 1840], a: [750, 1150], i: [320, 2300], u: [350, 900] };
const LAUGHS = [
  [[0, 340, 'e', 0.1], [0.16, 320, 'e', 0.1], [0.32, 400, 'a', 0.3]],                         // heh-heh-HA!
  [[0, 420, 'i', 0.09], [0.13, 450, 'i', 0.09], [0.26, 480, 'i', 0.09], [0.4, 380, 'a', 0.28]], // hee-hee-hee-HA!
  [[0, 380, 'e', 0.12], [0.17, 340, 'e', 0.1], [0.31, 300, 'e', 0.1], [0.45, 260, 'u', 0.25]],  // nyeh-heh-heh-hoo
];
let lastLaugh = -1;
export function laughSound() {
  const dest = place(null, 0.5);
  if (!dest) return;
  let n;
  do n = Math.floor(Math.random() * LAUGHS.length); while (n === lastLaugh);
  lastLaugh = n;
  const t = ctx.currentTime + 0.05, k = vary(0.05), last = LAUGHS[n].length - 1;
  LAUGHS[n].forEach(([at, f, vowel, dur], i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), s = t + at;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * k, s);
    o.frequency.exponentialRampToValueAtTime(f * k * (i === last ? 0.65 : 0.85), s + dur);
    envelope(g.gain, s, 0.5, 0.015, dur);
    for (const [hz, q, vol] of [[VOWELS[vowel][0], 5, 1], [VOWELS[vowel][1], 8, 0.6]]) {
      const f2 = ctx.createBiquadFilter(), v = ctx.createGain();
      f2.type = 'bandpass';
      f2.frequency.value = hz;
      f2.Q.value = q;
      v.gain.value = vol;
      o.connect(f2).connect(v).connect(g);
    }
    g.connect(dest);
    o.start(s);
    o.stop(s + dur + 0.02);
    hiss(dest, s - 0.035, 'bandpass', 1600, 1600, 1, 0.05, 0.12);
    clack(dest, s, 1500, 0.1);
  });
}

// Every frame of mine while alive: footsteps by the distance walked, a landing and a slide. Crouching is silent: sneaking works.
let walked = 0;
export function mySteps(dt, feet) {
  if (feet.slid) { slideSound(); feet.slid = false; }
  if (feet.landed) { landSound(feet.landed > 0.5); feet.landed = 0; walked = 0; }
  if (!feet.ground || feet.speed < 1) return void (walked = Math.min(walked, 0.6));
  walked += feet.speed * dt;
  const run = feet.speed > 7, stride = run ? 2.4 : 1.8;
  if (walked < stride) return;
  walked -= stride;
  if (!feet.quiet) stepSound(run);
}

// Skull Rush (skullrush.js). The Golden Skull taken: a magic pop going up, and a twinkle. Only the carrier's own team
// hears it, so it can't give the carrier away.
export function popSound(at = null) {
  const dest = place(at, 0.6);
  if (!dest) return;
  const t = ctx.currentTime;
  tone(dest, t, 'sine', 320, 1250, 0.09, 0.7);
  tone(dest, t + 0.06, 'sine', 1250, 1900, 0.1, 0.3);
  hiss(dest, t, 'bandpass', 1800, 4000, 2, 0.12, 0.2);
  sparkle(dest, t + 0.06, 6, 0.1);
}

// A kill badge popping up (badges.js): a bright two-note ding with sparkles, higher for the bigger badges (step 0 to 2).
export function badgeSound(step = 0) {
  const dest = place(null, 0.45);
  if (!dest) return;
  const t = ctx.currentTime, k = 2 ** (step * 3 / 12);
  tone(dest, t, 'triangle', 880 * k, 900 * k, 0.07, 0.5);
  tone(dest, t + 0.07, 'triangle', 1320 * k, 1360 * k, 0.16, 0.45);
  sparkle(dest, t + 0.08, 5, 0.08);
}

// The Golden Skull hitting the ground: a hollow cartoon BONK, quieter with each bounce (vol).
export function bonkSound(at = null, vol = 1) {
  const dest = place(at, 0.7 * vol);
  if (!dest) return;
  const t = ctx.currentTime;
  tone(dest, t, 'sine', 720, 190, 0.16, 0.9);
  tone(dest, t, 'triangle', 1500, 1000, 0.04, 0.35);
  hiss(dest, t, 'bandpass', 1300, 900, 5, 0.05, 0.3);
}
