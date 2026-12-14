export const isTouch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', isTouch);

// x = strafe, y = forward, both in [-1, 1]; yaw/pitch in radians.
export const input = { x: 0, y: 0, yaw: 0, pitch: 0, jump: false };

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

// PC: WASD + space, pointer-lock mouse look.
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
addEventListener('blur', () => { keys = {}; input.x = input.y = 0; input.jump = false; });
document.addEventListener('mousemove', e => {
  if (document.pointerLockElement) look(e.movementX, e.movementY, MOUSE_SENS);
});

// Phone: left 40% is a floating joystick, the rest is drag-to-look. Each finger is tracked by pointerId.
if (isTouch) {
  const pad = document.getElementById('touch');
  const joy = document.getElementById('joy');
  const knob = document.getElementById('knob');
  const jumpBtn = document.getElementById('jump');
  let joyId = null, lookId = null, jumpId = null, ox = 0, oy = 0, lx = 0, ly = 0;
  joy.hidden = true;
  document.addEventListener('gesturestart', e => e.preventDefault()); // iOS pinch-zoom

  pad.addEventListener('pointerdown', e => {
    if (e.target === jumpBtn) {
      jumpId = e.pointerId;
      input.jump = true;
    } else if (e.clientX < innerWidth * 0.4) {
      if (joyId !== null) return;
      joyId = e.pointerId; ox = e.clientX; oy = e.clientY;
      joy.style.left = ox + 'px';
      joy.style.top = oy + 'px';
      knob.style.transform = '';
      joy.hidden = false;
    } else if (lookId === null) {
      lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
    }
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
    else if (e.pointerId === lookId) lookId = null;
    else if (e.pointerId === jumpId) { jumpId = null; input.jump = false; }
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
}
