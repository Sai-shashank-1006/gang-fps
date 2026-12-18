// Screen text and effects. Uses no game modules, so any of them can call it.
const $ = id => document.getElementById(id);
export const TEAMS = ['Blue', 'Red'];
const last = {};

// Writes an element's text only when the value changed, so it can run every frame.
export function setText(id, value, format = String) {
  if (last[id] === value) return;
  last[id] = value;
  $(id).textContent = format(value);
}
export const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// A short animation, e.g. the crosshair turning red on a hit.
export const flash = (id, keyframes, ms) => $(id).animate(keyframes, ms);

// What marks the middle of the screen: '' the white crosshair, 'dot' an optic's red dot, 'scope' the view through the
// sniper's scope (#scope).
export function showSight(sight) {
  if (last.sight === sight) return;
  last.sight = sight;
  $('crosshair').className = sight;
  $('scope').classList.toggle('on', sight === 'scope');
}

export function showHp(hp) {
  hp = Math.ceil(hp);
  if (last.hp === hp) return;
  last.hp = hp;
  $('hp').style.setProperty('--hp', hp + '%');
  $('hp').textContent = hp;
}

export function addFeed(text, mine) {
  const feed = $('feed'), line = feed.appendChild(document.createElement('div'));
  line.textContent = text;
  line.classList.toggle('me', mine);
  if (feed.children.length > 5) feed.firstChild.remove();
  setTimeout(() => line.remove(), 6000);
}

// After every room update: the top bar's score, and the players with their kills and deaths on the two sides of the
// room screen and of the in-game board.
export function showScores(room) {
  const mine = room.players.find(p => p.id === room.myId)?.k ?? 0;
  const best = Math.max(0, ...room.players.map(p => p.k));
  $('score').textContent = (room.mode === 'tdm' ? `Blue ${room.teams[0]} – ${room.teams[1]} Red` : `You ${mine} · Top ${best}`) + ` · to ${room.goal}`;
  for (const el of document.querySelectorAll('[data-side]')) fillBoard(el, room, +el.dataset.side);
}

// One side's rows of name, kills, deaths, most kills first. TDM: Blue on the left (side 0), Red on the right, each
// under its score. FFA: the better half on the left.
function fillBoard(el, room, side) {
  const tdm = room.mode === 'tdm', all = [...room.players].sort((a, b) => b.k - a.k), half = Math.ceil(all.length / 2);
  const players = tdm ? all.filter(p => p.team === side) : side ? all.slice(half) : all.slice(0, half);
  el.textContent = '';
  el.hidden = !tdm && !players.length;
  const row = (cls, ...cells) => {
    const r = el.appendChild(document.createElement('div'));
    r.className = cls;
    for (const c of cells) r.appendChild(document.createElement('span')).textContent = c;
  };
  if (tdm) row('team t' + side, TEAMS[side], room.teams[side]);
  row('head', '', 'K', 'D');
  for (const p of players) row(p.id === room.myId ? 'me' : '', p.name, p.k, p.d);
}

// The in-game board: hold Tab on PC, tap the top bar on a phone.
const board = $('board');
addEventListener('keydown', e => { if (e.code === 'Tab') { e.preventDefault(); board.hidden = false; } });
addEventListener('keyup', e => { if (e.code === 'Tab') board.hidden = true; });
$('top').onpointerdown = () => { board.hidden = !board.hidden; };
