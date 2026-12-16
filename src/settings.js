// Player settings, kept on this device: look speeds, hold or toggle, PC keys, and on phones gyro aim,
// aim assist and where the touch buttons sit. The Settings screen edits them; every change is saved at once.
const touch = matchMedia('(pointer: coarse)').matches;
const KEYS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft',
  crouch: 'KeyC', leanL: 'KeyQ', leanR: 'KeyE', reload: 'KeyR',
};
const NAMES = {
  forward: 'Forward', back: 'Back', left: 'Left', right: 'Right', jump: 'Jump', sprint: 'Sprint',
  crouch: 'Crouch', leanL: 'Peek left', leanR: 'Peek right', reload: 'Reload',
};
const saved = JSON.parse(localStorage.getItem('settings') || '{}');
// look / ads / gyroSens: multipliers. The toggles start as each device had them: phones toggle, PC holds.
export const settings = {
  look: 1, ads: 0.6, gyro: false, gyroSens: 1, assist: true,
  crouchToggle: touch, leanToggle: touch, sprintToggle: touch, layout: {},
  ...saved, keys: { ...KEYS, ...saved.keys },
};
const save = () => localStorage.setItem('settings', JSON.stringify(settings));

const $ = id => document.getElementById(id);
const opts = $('opts'), pad = $('touch');

function row(label, ...els) {
  const r = opts.appendChild(document.createElement('div'));
  r.className = 'opt';
  r.append(label, ...els);
}
function slider(label, key, min, max) {
  const s = Object.assign(document.createElement('input'), { type: 'range', min, max, step: 0.05, value: settings[key] });
  const out = document.createElement('span');
  (s.oninput = () => { out.textContent = (settings[key] = +s.value).toFixed(2); save(); })();
  row(label, s, out);
}
// A two-way switch. check, if given, may refuse turning it on (e.g. the gyro permission is denied).
function flip(label, key, off, on, check) {
  const b = document.createElement('button');
  const show = () => { b.textContent = settings[key] ? on : off; b.classList.toggle('on', settings[key]); };
  b.onclick = async () => { settings[key] = !settings[key] && (!check || await check()); show(); save(); };
  show();
  row(label, b);
}
function button(label, text, onclick) {
  const b = Object.assign(document.createElement('button'), { textContent: text, onclick });
  row(label, b);
  return b;
}

slider(touch ? 'Look speed' : 'Mouse speed', 'look', 0.2, 3);
slider('Aim (ADS) speed', 'ads', 0.2, 1.5);
if (touch) {
  // iPhones ask permission for motion, and only from a tap; elsewhere it just works.
  flip('Gyro aim', 'gyro', 'Off', 'On', () => DeviceMotionEvent.requestPermission?.().then(r => r === 'granted', () => false) ?? true);
  slider('Gyro speed', 'gyroSens', 0.2, 3);
  flip('Aim assist', 'assist', 'Off', 'On');
}
flip('Crouch mode', 'crouchToggle', 'Hold', 'Toggle');
flip('Peek mode', 'leanToggle', 'Hold', 'Toggle');
flip('Sprint mode', 'sprintToggle', 'Hold', 'Toggle');

// PC keys: pick an action, then press its new key (Esc cancels). A key another action had swaps over to it.
const keyBtns = {};
let waiting = null;
const showKeys = () => { for (const a in keyBtns) keyBtns[a].textContent = settings.keys[a].replace(/^(Key|Digit)/, ''); };
if (!touch) for (const a in NAMES) keyBtns[a] = button(NAMES[a], '', () => { showKeys(); waiting = a; keyBtns[a].textContent = 'Press a key…'; });
showKeys();
addEventListener('keydown', e => {
  if (!waiting) return;
  e.preventDefault();
  e.stopImmediatePropagation(); // the game doesn't see it
  const K = settings.keys, taken = Object.keys(K).find(a => K[a] === e.code);
  if (e.code !== 'Escape') {
    if (taken) K[taken] = K[waiting];
    K[waiting] = e.code;
    save();
  }
  waiting = null;
  showKeys();
}, true);

for (const b of document.querySelectorAll('.openSettings')) b.onclick = () => { $('settings').hidden = false; };
$('done').onclick = () => { $('settings').hidden = true; waiting = null; showKeys(); };

// Phones: in layout editing, drag any button where you like. Positions are kept as shares of the screen.
function placeButtons() {
  for (const b of pad.querySelectorAll('button')) {
    const p = settings.layout[b.id];
    Object.assign(b.style, p
      ? { left: p[0] * 100 + 'vw', top: p[1] * 100 + 'vh', right: 'auto', bottom: 'auto', transform: 'translate(-50%, -50%)' }
      : { left: '', top: '', right: '', bottom: '', transform: '' });
  }
}
placeButtons();
if (touch) button('', 'Edit button layout', () => document.body.classList.add('editing'));
const editing = () => document.body.classList.contains('editing');
let dragging = null;
// Capturing on the pad stops the game's own button handling while editing.
pad.addEventListener('pointerdown', e => { if (editing()) { e.stopPropagation(); dragging = e.target.closest('button'); } }, true);
pad.addEventListener('pointermove', e => {
  if (!editing()) return;
  e.stopPropagation();
  if (dragging) { settings.layout[dragging.id] = [e.clientX / innerWidth, e.clientY / innerHeight]; placeButtons(); }
}, true);
for (const type of ['pointerup', 'pointercancel']) pad.addEventListener(type, e => { if (editing()) { e.stopPropagation(); dragging = null; save(); } }, true);
$('layoutDone').onclick = () => document.body.classList.remove('editing');
$('layoutReset').onclick = () => { settings.layout = {}; placeButtons(); save(); };
