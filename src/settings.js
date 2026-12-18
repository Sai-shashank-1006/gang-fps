// Player settings, kept on this device: look speeds, voice chat, hold or toggle, PC keys, and on phones gyro aim,
// aim assist and where the touch buttons sit and how big they are. The Settings screen edits them; every change is saved at once.
const touch = matchMedia('(pointer: coarse)').matches;
const KEYS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft',
  crouch: 'KeyC', reload: 'KeyR', talk: 'KeyV', chat: 'Enter',
};
const NAMES = {
  forward: 'Forward', back: 'Back', left: 'Left', right: 'Right', jump: 'Jump', sprint: 'Sprint',
  crouch: 'Crouch', reload: 'Reload', talk: 'Talk', chat: 'Chat',
};
const saved = JSON.parse(localStorage.getItem('settings') || '{}');
// look / ads / gyroSens: multipliers. The toggles start as each device had them: phones toggle, PC holds.
export const settings = {
  look: 1, ads: 0.6, gyro: false, gyroSens: 1, assist: true,
  crouchToggle: touch, sprintToggle: touch, talkToggle: touch, voice: 1, fire2: true, layout: {}, sizes: {},
  ...saved, keys: Object.fromEntries(Object.entries(KEYS).map(([a, key]) => [a, saved.keys?.[a] ?? key])),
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
// A two-way switch. check, if given, may refuse turning it on (e.g. the gyro permission is denied);
// changed, if given, puts it into effect.
function flip(label, key, off, on, check, changed) {
  const b = document.createElement('button');
  const show = () => { b.textContent = settings[key] ? on : off; b.classList.toggle('on', settings[key]); };
  b.onclick = async () => { settings[key] = !settings[key] && (!check || await check()); show(); save(); changed?.(); };
  show();
  row(label, b);
}
function button(label, text, onclick) {
  const b = Object.assign(document.createElement('button'), { textContent: text, onclick });
  row(label, b);
  return b;
}

if (touch) {
  button('Buttons', 'Customize layout', () => editLayout());
  flip('Left FIRE button', 'fire2', 'Off', 'On', null, () => placeButtons());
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
flip('Sprint mode', 'sprintToggle', 'Hold', 'Toggle');
flip('Mic mode', 'talkToggle', 'Hold', 'Toggle');
slider('Voice volume', 'voice', 0, 2);

// PC keys: pick an action, then press its new key (Esc cancels). A key another action had swaps over to it.
const keyBtns = {};
let waiting = null;
export const keyName = a => settings.keys[a].replace(/^(Key|Digit)/, '');
const showKeys = () => { for (const a in keyBtns) keyBtns[a].textContent = keyName(a); };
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

// Phones: the button layout. Every button and the joystick can be dragged anywhere and given its own size: the top bar
// sizes the one touched last, or all of them after a tap beside them. Positions are kept as shares of the screen, sizes
// as multiples of the normal one; style.css keeps the whole button on the screen, whatever its size and shape.
const all = [...pad.querySelectorAll('button, #joy')], size = $('btnSize');
function placeButtons() {
  for (const b of all) {
    const p = settings.layout[b.id];
    b.classList.toggle('placed', !!p);
    b.style.setProperty('--x', p?.[0] ?? '');
    b.style.setProperty('--y', p?.[1] ?? '');
    b.style.setProperty('--s', settings.sizes[b.id] ?? '');
  }
  $('fire2').hidden = !settings.fire2;
}
placeButtons();

const editing = () => document.body.classList.contains('editing');
let before = ''; // the layout as it was, for ✕
function editLayout() {
  before = JSON.stringify([settings.layout, settings.sizes]);
  document.body.classList.add('editing');
  choose(null);
}
function closeEditor() {
  placeButtons();
  save();
  document.body.classList.remove('editing');
}
$('layoutSave').onclick = closeEditor;
$('layoutClose').onclick = () => { [settings.layout, settings.sizes] = JSON.parse(before); closeEditor(); };
$('layoutReset').onclick = () => { settings.layout = {}; settings.sizes = {}; placeButtons(); choose(null); };

let dragging = null, chosen = null; // the button under the finger, and the one the bar sizes (null: all of them)
const sizeOf = b => settings.sizes[b.id] ?? 1;
function choose(b) {
  chosen = b;
  for (const x of all) x.classList.toggle('chosen', x === b);
  size.value = b ? sizeOf(b) : all.reduce((sum, x) => sum + sizeOf(x), 0) / all.length;
  showSize();
}
const showSize = () => { $('sizeOf').textContent = `${chosen ? chosen.dataset.name ?? chosen.textContent : 'ALL'} ${Math.round(size.value * 100)}%`; };
size.oninput = () => {
  for (const b of chosen ? [chosen] : all) settings.sizes[b.id] = +size.value;
  placeButtons();
  showSize();
};
for (const [id, step] of [['smaller', -0.05], ['bigger', 0.05]]) $(id).onclick = () => { size.value = +size.value + step; size.oninput(); };
// Capturing on the pad stops the game's own button handling while editing.
pad.addEventListener('pointerdown', e => { if (editing()) { e.stopPropagation(); choose(dragging = e.target.closest('button, #joy')); } }, true);
pad.addEventListener('pointermove', e => {
  if (!editing()) return;
  e.stopPropagation();
  if (dragging) { settings.layout[dragging.id] = [e.clientX / pad.clientWidth, e.clientY / pad.clientHeight]; placeButtons(); }
}, true);
for (const type of ['pointerup', 'pointercancel']) pad.addEventListener(type, e => { if (editing()) { e.stopPropagation(); dragging = null; } }, true);
