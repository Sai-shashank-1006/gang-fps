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

// After every room update: the top bar's score, the in-game board and the room screen's list.
export function showScores(room) {
  const mine = room.players.find(p => p.id === room.myId)?.k ?? 0;
  const best = Math.max(0, ...room.players.map(p => p.k));
  $('score').textContent = (room.mode === 'tdm' ? `Blue ${room.teams[0]} – ${room.teams[1]} Red` : `You ${mine} · Top ${best}`) + ` · to ${room.goal}`;
  fillBoard($('board'), room);
  fillBoard($('list'), room);
}

// Rows of name, kills, deaths: FFA by kills, TDM under each team's score.
function fillBoard(el, room) {
  el.textContent = '';
  const row = (cls, ...cells) => {
    const r = el.appendChild(document.createElement('div'));
    r.className = cls;
    for (const c of cells) r.appendChild(document.createElement('span')).textContent = c;
  };
  row('head', '', 'K', 'D');
  const players = [...room.players].sort((a, b) => b.k - a.k);
  for (const team of room.mode === 'tdm' ? [0, 1] : [-1]) {
    if (team >= 0) row('t' + team, TEAMS[team], room.teams[team], '');
    for (const p of players) if (team < 0 || p.team === team) row(p.id === room.myId ? 'me' : '', p.name, p.k, p.d);
  }
}

// The in-game board: hold Tab on PC, tap the top bar on a phone.
const board = $('board');
addEventListener('keydown', e => { if (e.code === 'Tab') { e.preventDefault(); board.hidden = false; } });
addEventListener('keyup', e => { if (e.code === 'Tab') board.hidden = true; });
$('top').onclick = () => { board.hidden = !board.hidden; };
