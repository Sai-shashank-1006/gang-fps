export const isTouch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', isTouch);

// x = strafe, y = forward, both in [-1, 1]; yaw/pitch in radians; lean -1 left, 0, 1 right.
export const input = { x: 0, y: 0, yaw: 0, pitch: 0, jump: false, fire: false, sprint: false, crouch: false, lean: 0 };

const MOUSE_SENS = 0.0022;
const TOUCH_SENS = 0.005;
const JOY_RADIUS = 55, JOY_SPRINT = 0.95, JOY_DEAD = 0.12; // px; shares of the radius: the edge, and the dead centre

function look(dx, dy, sens) {
  input.yaw -= dx * sens;
  input.pitch = Math.max(-1.5, Math.min(1.5, input.pitch - dy * sens));
}

export function goFullscreen() {
  document.documentElement.requestFullscreen?.().then(() => screen.orientation.lock('landscape')).catch(() => {});
}

// PC: "Click to play" locks the mouse and comes back when the lock is released (Esc).
const playPrompt = document.getElementById('play');
playPrompt.onclick = () => document.body.requestPointerLock();
export function showPlayPrompt() {
  playPrompt.hidden = isTouch || !!document.pointerLockElement;
}
document.addEventListener('pointerlockchange', () => { showPlayPrompt(); if (!document.pointerLockElement) releaseAll(); });

// PC: WASD, space jumps, Shift sprints, hold C to crouch (never Ctrl: Ctrl+W closes the tab), hold Q/E to lean,
// pointer-lock mouse look, left button fires.
let keys = {};
function onKey(e) {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = e.type === 'keydown';
  input.x = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  input.y = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  input.jump = !!keys.Space;
  input.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
  input.crouch = !!keys.KeyC;
  input.lean = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0);
}
addEventListener('keydown', onKey);
addEventListener('keyup', onKey);
// Losing the window or the mouse lock lets go of every held key.
function releaseAll() { keys = {}; input.x = input.y = input.lean = 0; input.jump = input.fire = input.sprint = input.crouch = false; }
addEventListener('blur', releaseAll);
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement) look(e.movementX, e.movementY, MOUSE_SENS);
});
document.addEventListener('mousedown', e => { if (e.button === 0 && document.pointerLockElement) input.fire = true; });
document.addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; });

// Phone crouch, sprint and lean buttons are toggles that light up while on. Respawning turns them off.
const crouchBtn = document.getElementById('crouch'), sprintBtn = document.getElementById('sprint'), leanBtns = document.querySelectorAll('[data-lean]');
let sprintLock = false;
function setToggles(crouch, lean, sprint = sprintLock) {
  input.crouch = crouch;
  input.lean = lean;
  input.sprint = sprintLock = sprint;
  crouchBtn.classList.toggle('on', crouch);
  sprintBtn.classList.toggle('on', sprint);
  for (const b of leanBtns) b.classList.toggle('on', +b.dataset.lean === lean);
}
export const resetToggles = () => setToggles(false, 0, false);

// Phone: left 40% is a floating joystick (pushed to the edge it sprints, as does SPRINT when on), the rest is drag-to-look.
// Each finger is tracked by pointerId. Buttons with data-hold set that input flag while pressed;
// FIRE also looks, so one thumb can shoot and aim.
if (isTouch) {
  const pad = document.getElementById('touch');
  const joy = document.getElementById('joy');
  const knob = document.getElementById('knob');
  const held = {}; // pointerId → the input flag its button holds
  let joyId = null, lookId = null, ox = 0, oy = 0, lx = 0, ly = 0;
  joy.hidden = true;
  document.addEventListener('gesturestart', e => e.preventDefault()); // iOS pinch-zoom

  pad.addEventListener('pointerdown', e => {
    const lean = +e.target.dataset.lean, flag = e.target.dataset.hold;
    if (lean) return setToggles(input.crouch, input.lean === lean ? 0 : lean);
    if (e.target === crouchBtn) return setToggles(!input.crouch, input.lean);
    if (e.target === sprintBtn) return setToggles(input.crouch, input.lean, !sprintLock);
    if (flag) {
      held[e.pointerId] = flag;
      input[flag] = true;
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
      look(e.clientX - lx, e.clientY - ly, TOUCH_SENS);
      lx = e.clientX; ly = e.clientY;
    }
  });

  const end = e => {
    if (e.pointerId === joyId) { joyId = null; input.x = input.y = 0; input.sprint = sprintLock; joy.hidden = true; }
    if (e.pointerId === lookId) lookId = null;
    if (held[e.pointerId]) { input[held[e.pointerId]] = false; delete held[e.pointerId]; }
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
}
