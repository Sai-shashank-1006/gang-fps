import { settings } from './settings.js';

export const isTouch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', isTouch);

// x = strafe, y = forward, both in [-1, 1]; yaw/pitch in radians; aim = aiming down sights;
// talk = my microphone is wanted on.
export const input = { x: 0, y: 0, yaw: 0, pitch: 0, jump: false, fire: false, sprint: false, crouch: false, aim: false, talk: false };

const MOUSE_SENS = 0.0022, TOUCH_SENS = 0.005; // radians per pixel at speed 1
const DEG = Math.PI / 180;
const JOY_DEAD = 0.12; // share of the joystick's radius: its dead centre
const SPRINT_SHOW = 0.7, SPRINT_CONE = 30, SPRINT_KEEP = 40; // phone SPRINT shows past this share, this many degrees off forward; ends past SPRINT_KEEP
const $ = id => document.getElementById(id);

// Turns the view; aiming down sights scales it by the ADS speed.
function look(dx, dy, sens) {
  sens *= input.aim ? settings.ads : 1;
  input.yaw -= dx * sens;
  input.pitch = Math.max(-1.5, Math.min(1.5, input.pitch - dy * sens));
}

// Full screen, held in landscape where the browser can. (iPhones can't: there, add the game to the Home Screen.)
export function goFullscreen() {
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation.lock('landscape')).catch(() => {});
}
const full = () => !!document.fullscreenElement;
for (const e of document.querySelectorAll('.full')) e.hidden = !document.fullscreenEnabled;
$('full').onclick = () => full() ? document.exitFullscreen() : goFullscreen();
document.addEventListener('fullscreenchange', () => { $('full').textContent = full() ? 'Exit full screen' : 'Full screen'; });

// Phones: a double tap on anything but a button or a field goes full screen, and another one leaves it. In a match it
// only goes in (a stray back swipe drops you out): leaving on fast taps would happen mid-fight, so ❚❚ has a button.
const near = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) < 30; // px
let lastDown = null, lastTap = null; // the last finger down, and the last quick tap
addEventListener('pointerdown', e => { lastDown = e; }, true);
addEventListener('pointerup', e => {
  const quick = e.pointerType === 'touch' && lastDown?.pointerId === e.pointerId && e.timeStamp - lastDown.timeStamp < 300 &&
    near(lastDown, e) && !e.target.closest('button, input, #gun, #top, .editing');
  if (quick && lastTap && e.timeStamp - lastTap.timeStamp < 450 && near(lastTap, e)) {
    lastTap = null;
    if (!full()) goFullscreen();
    else if (!e.target.closest('#touch')) document.exitFullscreen();
  } else lastTap = quick ? e : null;
}, true);

// The pause screen (Play / Settings / Leave): on PC whenever the mouse is free (Esc frees it), on phones from ❚❚.
const playPrompt = $('play');
let paused = false;
export function showPlayPrompt() {
  playPrompt.hidden = isTouch ? !paused : !!document.pointerLockElement;
}
$('resume').onclick = () => {
  paused = false;
  showPlayPrompt();
  if (!isTouch) document.body.requestPointerLock();
};
$('leave').onclick = $('back').onclick = () => location.replace(location.pathname); // the start screen; closing the page leaves the room
document.addEventListener('pointerlockchange', () => { showPlayPrompt(); if (!document.pointerLockElement) releaseAll(); });

// Crouch and (on a PC) sprint are held while their key or button is down, or in toggle mode (settings) flipped by
// each press. The phone buttons light up while on. Respawning turns them all off.
const crouchBtn = $('crouch'), sprintBtn = $('sprint'), aimBtn = $('aim');
let sprintLock = false, joyId = null, offered = false; // offered: the phone joystick is pushed far forward
function setToggles(crouch, sprint = sprintLock) {
  input.crouch = crouch;
  sprintLock = sprint;
  if (!isTouch) input.sprint = sprint;
  crouchBtn.classList.toggle('on', crouch);
}
// Phones: SPRINT shows just above the joystick while it is pushed far forward, and stays lit while I sprint.
function setSprint(on) {
  if (on && !input.sprint) setToggles(false); // starting a sprint stands me up
  input.sprint = on;
  sprintBtn.classList.toggle('on', on);
  sprintBtn.hidden = !on && !offered;
}
// Phones, every frame after moving: aiming, firing, reloading or crouching ends a sprint (a crouch while sprinting has
// started its slide by now).
export function phoneSprint(reloading) {
  if (isTouch && input.sprint && (input.aim || input.fire || reloading || input.crouch)) setSprint(false);
}
// Microphone on or off (voice.js does it). Like crouch and sprint, held or in toggle mode, but dying leaves it alone.
const micBtn = $('mic');
export function setTalk(on) {
  input.talk = on;
  for (const b of [micBtn, $('roomMic')]) b.classList.toggle('on', on);
  $('roomMic').lastChild.textContent = on ? ' Mic on' : ' Mic off';
}
export function resetToggles() {
  setToggles(false, false);
  if (isTouch) setSprint(false);
  aimBtn.classList.toggle('on', input.aim = false);
}

// PC: keys as set in Settings (WASD, space, Shift, C by default; never Ctrl: Ctrl+W closes the tab),
// pointer-lock mouse look, left button fires, right button aims down sights while held.
const K = settings.keys;
let keys = {};
function onKey(e) {
  if (e.target.tagName === 'INPUT') return;
  const down = e.type === 'keydown', code = e.code;
  if (down && !e.repeat) {
    if (code === K.crouch && settings.crouchToggle) setToggles(!input.crouch);
    if (code === K.talk && settings.talkToggle) setTalk(!input.talk);
    if (code === K.sprint && settings.sprintToggle) setToggles(input.crouch, !sprintLock);
  }
  keys[code] = down;
  input.x = (keys[K.right] ? 1 : 0) - (keys[K.left] ? 1 : 0);
  input.y = (keys[K.forward] ? 1 : 0) - (keys[K.back] ? 1 : 0);
  input.jump = !!keys[K.jump];
  if (code === K.talk && !settings.talkToggle && !e.repeat) setTalk(down);
  if (!settings.crouchToggle) input.crouch = !!keys[K.crouch];
  if (!settings.sprintToggle) input.sprint = !!keys[K.sprint];
}
addEventListener('keydown', onKey);
addEventListener('keyup', onKey);
// Losing the window or the mouse lock lets go of everything.
export function releaseAll() {
  keys = {};
  if (!settings.talkToggle) setTalk(false);
  input.x = input.y = 0;
  input.jump = input.fire = false;
  resetToggles();
}
addEventListener('blur', releaseAll);
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement) look(e.movementX, e.movementY, MOUSE_SENS * settings.look);
});
document.addEventListener('mousedown', e => {
  if (!document.pointerLockElement) return;
  if (e.button === 0) input.fire = true;
  if (e.button === 2) input.aim = true;
});
document.addEventListener('mouseup', e => {
  if (e.button === 0) input.fire = false;
  if (e.button === 2) input.aim = false;
});
document.addEventListener('contextmenu', e => e.preventDefault());

// Phones, with gyro aim on: the view turns the way the phone turns, one to one at gyro speed 1. rotationRate is in
// degrees a second about the phone's own axes: alpha = x (along its short side), beta = y (its long side), gamma = z
// (out of the screen). The screen's axes are those turned by its angle, so either way round works.
// Up/down is the turn about the screen's left-right line. Left/right is the turn about the real vertical, which gravity
// gives, so it works with the phone upright, leaned back or nearly flat.
const UP = /Apple/.test(navigator.vendor) ? -1 : 1; // iPhones report gravity the other way round
let gyroAt = 0, upY = 1, upZ = 0; // the real "up", smoothed, along the screen's up and out of the screen
addEventListener('devicemotion', e => {
  const r = e.rotationRate, g = e.accelerationIncludingGravity, now = performance.now(), dt = Math.min(0.1, (now - gyroAt) / 1000);
  gyroAt = now;
  if (!settings.gyro || r?.alpha == null) return;
  const a = (screen.orientation?.angle ?? window.orientation ?? 0) * DEG, cos = Math.cos(a), sin = Math.sin(a);
  if (g?.x != null) {
    const k = Math.min(1, 5 * dt);
    upY += (UP * (g.x * sin + g.y * cos) - upY) * k;
    upZ += (UP * g.z - upZ) * k;
  }
  const tilt = r.alpha * cos - r.beta * sin, turn = r.alpha * sin + r.beta * cos, spin = r.gamma;
  // The share of the turn about the real vertical, made up to the whole turn when the phone's own axis is near it.
  const level = (turn * upY + spin * upZ) / (Math.hypot(upY, upZ) || 1);
  const yaw = Math.sign(level) * Math.min(Math.abs(level) * 1.41, Math.hypot(turn, spin));
  look(-yaw, -tilt, settings.gyroSens * DEG * dt);
});

// Phone: a thumb on the joystick or anywhere in the left 40% brings the joystick under it (pushed far forward, it shows
// SPRINT above it: a tap, or sliding the thumb onto it, sprints), the rest is drag-to-look.
// Each finger is tracked by pointerId. Buttons with data-hold set that input flag while pressed; FIRE also looks
// (data-look), so one thumb can shoot and aim; the left FIRE only if chosen in Settings. AIM toggles aiming down
// sights; ❚❚ pauses; 🎤 and 💬 talk (voice.js, chat.js).
if (isTouch) {
  const pad = $('touch'), joy = $('joy'), knob = $('knob'), pauseBtn = $('pause');
  const held = {}; // pointerId → what letting go of its button does
  const looks = {}; // pointerId → where it was last, of every finger that turns the view: with two FIREs it can be both thumbs
  let ox = 0, oy = 0, radius = 55; // px
  const onJoy = (e, r = joy.getBoundingClientRect()) => Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) < r.width / 2;
  document.addEventListener('gesturestart', e => e.preventDefault()); // iOS pinch-zoom

  // The crouch or sprint button: in toggle mode a tap flips it; in hold mode it is on while pressed.
  function press(e, toggle, on, set) {
    if (toggle) return set(!on);
    set(true);
    held[e.pointerId] = () => set(false);
  }

  pad.addEventListener('pointerdown', e => {
    const t = e.target, flag = t.dataset.hold;
    if (t === crouchBtn) return press(e, settings.crouchToggle, input.crouch, on => setToggles(on));
    if (t === sprintBtn) return setSprint(!input.sprint);
    if (t === micBtn) return press(e, settings.talkToggle, input.talk, setTalk);
    if (t === aimBtn) return aimBtn.classList.toggle('on', input.aim = !input.aim);
    if (t.id === 'say') return; // chat.js
    if (t === pauseBtn) { paused = true; return showPlayPrompt(); }
    if (flag) {
      input[flag] = true;
      held[e.pointerId] = Object.assign(() => { input[flag] = Object.values(held).some(h => h.flag === flag); }, { flag }); // still on if the other FIRE is held
      if (!('look' in t.dataset)) return;
    } else if (e.clientX < innerWidth * 0.4 || onJoy(e)) {
      if (joyId !== null) return;
      joyId = e.pointerId; ox = e.clientX; oy = e.clientY;
      radius = joy.offsetWidth / 2; // the player's own size
      joy.style.left = ox + 'px';
      joy.style.top = oy + 'px';
      joy.classList.add('live');
      const r = joy.getBoundingClientRect(); // SPRINT goes just above it
      sprintBtn.style.setProperty('--jx', r.left + r.width / 2 + 'px');
      sprintBtn.style.setProperty('--jy', r.top + 'px');
      return;
    }
    looks[e.pointerId] = { x: e.clientX, y: e.clientY };
  });

  pad.addEventListener('pointermove', e => {
    if (e.pointerId === joyId) {
      let dx = e.clientX - ox, dy = e.clientY - oy;
      const len = Math.hypot(dx, dy), off = Math.abs(Math.atan2(dx, -dy)) * 180 / Math.PI; // degrees from straight forward
      offered = len >= radius * SPRINT_SHOW && off <= SPRINT_CONE;
      const b = sprintBtn.getBoundingClientRect(), onBtn = !sprintBtn.hidden && e.clientX > b.left && e.clientX < b.right && e.clientY > b.top && e.clientY < b.bottom;
      setSprint(input.sprint ? off <= SPRINT_KEEP && len >= radius * JOY_DEAD : onBtn); // the thumb slid onto it
      if (len > radius) { dx *= radius / len; dy *= radius / len; }
      const live = len >= radius * JOY_DEAD; // a resting thumb doesn't push
      input.x = live ? dx / radius : 0;
      input.y = live ? -dy / radius : 0;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (looks[e.pointerId]) {
      const last = looks[e.pointerId];
      look(e.clientX - last.x, e.clientY - last.y, TOUCH_SENS * settings.look);
      last.x = e.clientX; last.y = e.clientY;
    }
  });

  const end = e => {
    if (e.pointerId === joyId) { // back to its place
      joyId = null;
      offered = false;
      setSprint(false);
      input.x = input.y = 0;
      joy.classList.remove('live');
      joy.style.left = joy.style.top = knob.style.transform = '';
    }
    delete looks[e.pointerId];
    const off = held[e.pointerId];
    delete held[e.pointerId];
    off?.();
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
}
