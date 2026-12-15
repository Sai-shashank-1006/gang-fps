export const isTouch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', isTouch);

// x = strafe, y = forward, both in [-1, 1]; yaw/pitch in radians.
export const input = { x: 0, y: 0, yaw: 0, pitch: 0, jump: false, fire: false };

const MOUSE_SENS = 0.0022;
const TOUCH_SENS = 0.005;
const JOY_RADIUS = 55;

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
document.addEventListener('pointerlockchange', showPlayPrompt);

// PC: WASD + space, pointer-lock mouse look, left button fires.
let keys = {};
function onKey(e) {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = e.type === 'keydown';
  input.x = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  input.y = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  input.jump = !!keys.Space;
}
addEventListener('keydown', onKey);
addEventListener('keyup', onKey);
addEventListener('blur', () => { keys = {}; input.x = input.y = 0; input.jump = input.fire = false; });
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement) look(e.movementX, e.movementY, MOUSE_SENS);
});
document.addEventListener('mousedown', e => { if (e.button === 0 && document.pointerLockElement) input.fire = true; });
document.addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; });

// Phone: left 40% is a floating joystick, the rest is drag-to-look. Each finger is tracked by pointerId.
// Buttons with data-hold set that input flag while pressed; FIRE also looks, so one thumb can shoot and aim.
if (isTouch) {
  const pad = document.getElementById('touch');
  const joy = document.getElementById('joy');
  const knob = document.getElementById('knob');
  const held = {}; // pointerId → the input flag its button holds
  let joyId = null, lookId = null, ox = 0, oy = 0, lx = 0, ly = 0;
  joy.hidden = true;
  document.addEventListener('gesturestart', e => e.preventDefault()); // iOS pinch-zoom

  pad.addEventListener('pointerdown', e => {
    const flag = e.target.dataset.hold;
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
      if (len > JOY_RADIUS) { dx *= JOY_RADIUS / len; dy *= JOY_RADIUS / len; }
      input.x = dx / JOY_RADIUS;
      input.y = -dy / JOY_RADIUS;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (e.pointerId === lookId) {
      look(e.clientX - lx, e.clientY - ly, TOUCH_SENS);
      lx = e.clientX; ly = e.clientY;
    }
  });

  const end = e => {
    if (e.pointerId === joyId) { joyId = null; input.x = input.y = 0; joy.hidden = true; }
    if (e.pointerId === lookId) lookId = null;
    if (held[e.pointerId]) { input[held[e.pointerId]] = false; delete held[e.pointerId]; }
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
}
