import { settings } from './settings.js';

export const isTouch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', isTouch);

// x = strafe, y = forward, both in [-1, 1]; yaw/pitch in radians; lean -1 left, 0, 1 right; aim = aiming down sights.
export const input = { x: 0, y: 0, yaw: 0, pitch: 0, jump: false, fire: false, sprint: false, crouch: false, lean: 0, aim: false };

const MOUSE_SENS = 0.0022, TOUCH_SENS = 0.005; // radians per pixel at speed 1
const DEG = Math.PI / 180;
const JOY_RADIUS = 55, JOY_SPRINT = 0.95, JOY_DEAD = 0.12; // px; shares of the radius: the edge, and the dead centre
const $ = id => document.getElementById(id);

// Turns the view; aiming down sights scales it by the ADS speed.
function look(dx, dy, sens) {
  sens *= input.aim ? settings.ads : 1;
  input.yaw -= dx * sens;
  input.pitch = Math.max(-1.5, Math.min(1.5, input.pitch - dy * sens));
}

export function goFullscreen() {
  document.documentElement.requestFullscreen?.().then(() => screen.orientation.lock('landscape')).catch(() => {});
}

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
$('leave').onclick = () => location.replace(location.pathname); // the start screen; closing the page leaves the room
document.addEventListener('pointerlockchange', () => { showPlayPrompt(); if (!document.pointerLockElement) releaseAll(); });

// Crouch, lean and sprint are held while their key or button is down, or in toggle mode (settings) flipped by
// each press. The phone buttons light up while on. Respawning turns them all off.
const crouchBtn = $('crouch'), sprintBtn = $('sprint'), aimBtn = $('aim'), leanBtns = document.querySelectorAll('[data-lean]');
let sprintLock = false, joyId = null;
function setToggles(crouch, lean, sprint = sprintLock) {
  input.crouch = crouch;
  input.lean = lean;
  input.sprint = sprintLock = sprint;
  crouchBtn.classList.toggle('on', crouch);
  sprintBtn.classList.toggle('on', sprint);
  for (const b of leanBtns) b.classList.toggle('on', +b.dataset.lean === lean);
  autoRun();
}
// Phones: SPRINT on with the joystick left alone runs straight ahead.
function autoRun() {
  if (isTouch && joyId === null) { input.x = 0; input.y = sprintLock ? 1 : 0; }
}
export function resetToggles() {
  setToggles(false, 0, false);
  aimBtn.classList.toggle('on', input.aim = false);
}

// PC: keys as set in Settings (WASD, space, Shift, C, Q/E by default; never Ctrl: Ctrl+W closes the tab),
// pointer-lock mouse look, left button fires, right button aims down sights while held.
const K = settings.keys;
let keys = {};
function onKey(e) {
  if (e.target.tagName === 'INPUT') return;
  const down = e.type === 'keydown', code = e.code;
  if (down && !e.repeat) {
    const lean = code === K.leanR ? 1 : code === K.leanL ? -1 : 0;
    if (code === K.crouch && settings.crouchToggle) setToggles(!input.crouch, input.lean);
    if (code === K.sprint && settings.sprintToggle) setToggles(input.crouch, input.lean, !sprintLock);
    if (lean && settings.leanToggle) setToggles(input.crouch, input.lean === lean ? 0 : lean);
  }
  keys[code] = down;
  input.x = (keys[K.right] ? 1 : 0) - (keys[K.left] ? 1 : 0);
  input.y = (keys[K.forward] ? 1 : 0) - (keys[K.back] ? 1 : 0);
  input.jump = !!keys[K.jump];
  if (!settings.crouchToggle) input.crouch = !!keys[K.crouch];
  if (!settings.sprintToggle) input.sprint = !!keys[K.sprint];
  if (!settings.leanToggle) input.lean = (keys[K.leanR] ? 1 : 0) - (keys[K.leanL] ? 1 : 0);
}
addEventListener('keydown', onKey);
addEventListener('keyup', onKey);
// Losing the window or the mouse lock lets go of everything.
function releaseAll() {
  keys = {};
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

// Phones, with gyro aim on: turning the phone turns the view, one to one at gyro speed 1. rotationRate is in
// degrees a second around the phone's own axes; held sideways, its x axis is the world's up and y the screen's
// side-to-side (both flipped when it is turned the other way round).
let gyroAt = 0;
addEventListener('devicemotion', e => {
  const r = e.rotationRate, now = performance.now(), dt = Math.min(0.1, (now - gyroAt) / 1000);
  gyroAt = now;
  if (!settings.gyro || r?.beta == null) return;
  const s = (screen.orientation?.angle === 270 ? -1 : 1) * settings.gyroSens * DEG * dt;
  look(-r.beta, r.gamma, s);
});

// Phone: left 40% is a floating joystick (pushed to the edge it sprints, as does SPRINT when on), the rest is drag-to-look.
// Each finger is tracked by pointerId. Buttons with data-hold set that input flag while pressed;
// FIRE also looks, so one thumb can shoot and aim. AIM toggles aiming down sights; ❚❚ pauses.
if (isTouch) {
  const pad = $('touch'), joy = $('joy'), knob = $('knob'), pauseBtn = $('pause');
  const held = {}; // pointerId → what letting go of its button does
  let lookId = null, ox = 0, oy = 0, lx = 0, ly = 0;
  joy.hidden = true;
  document.addEventListener('gesturestart', e => e.preventDefault()); // iOS pinch-zoom

  // A crouch, lean or sprint button: in toggle mode a tap flips it; in hold mode it is on while pressed.
  function press(e, toggle, on, set) {
    if (toggle) return set(!on);
    set(true);
    held[e.pointerId] = () => set(false);
  }

  pad.addEventListener('pointerdown', e => {
    const t = e.target, lean = +t.dataset.lean, flag = t.dataset.hold;
    if (lean) return press(e, settings.leanToggle, input.lean === lean, on => setToggles(input.crouch, on ? lean : 0));
    if (t === crouchBtn) return press(e, settings.crouchToggle, input.crouch, on => setToggles(on, input.lean));
    if (t === sprintBtn) return press(e, settings.sprintToggle, sprintLock, on => setToggles(input.crouch, input.lean, on));
    if (t === aimBtn) return aimBtn.classList.toggle('on', input.aim = !input.aim);
    if (t === pauseBtn) { paused = true; return showPlayPrompt(); }
    if (flag) {
      input[flag] = true;
      held[e.pointerId] = () => { input[flag] = false; };
      if (flag !== 'fire') return;
    } else if (e.clientX < innerWidth * 0.4) {
      if (joyId !== null) return;
      joyId = e.pointerId; ox = e.clientX; oy = e.clientY;
      joy.style.left = ox + 'px';
      joy.style.top = oy + 'px';
      knob.style.transform = '';
      joy.hidden = false;
      return;
    }
    if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });

  pad.addEventListener('pointermove', e => {
    if (e.pointerId === joyId) {
      let dx = e.clientX - ox, dy = e.clientY - oy;
      const len = Math.hypot(dx, dy);
      input.sprint = sprintLock || len >= JOY_RADIUS * JOY_SPRINT;
      if (len > JOY_RADIUS) { dx *= JOY_RADIUS / len; dy *= JOY_RADIUS / len; }
      const live = len >= JOY_RADIUS * JOY_DEAD; // a resting thumb doesn't push
      input.x = live ? dx / JOY_RADIUS : 0;
      input.y = live ? -dy / JOY_RADIUS : 0;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (e.pointerId === lookId) {
      look(e.clientX - lx, e.clientY - ly, TOUCH_SENS * settings.look);
      lx = e.clientX; ly = e.clientY;
    }
  });

  const end = e => {
    if (e.pointerId === joyId) { joyId = null; input.sprint = sprintLock; joy.hidden = true; autoRun(); }
    if (e.pointerId === lookId) lookId = null;
    if (held[e.pointerId]) { held[e.pointerId](); delete held[e.pointerId]; }
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
}
