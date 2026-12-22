// Screen text and effects. Uses no game modules (only the rules), so any of them can call it.
import { teamMode } from './rules.js';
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

// After every room update and every few seconds: the top bar's score, and the players with their kills and deaths on the
// two sides of the room screen and of the in-game board. delayFrom tells how many ms a move of a player takes to get
// here (peers.js); the top bar shows the average of all, or my own delay to the server while I am alone.
const colour = ms => ms < 60 ? 'quick' : ms < 140 ? 'fair' : 'slow';
export function showScores(room, delayFrom) {
  const mine = room.players.find(p => p.id === room.myId)?.k ?? 0;
  const best = Math.max(0, ...room.players.map(p => p.k));
  $('score').textContent = (teamMode(room.mode) ? `Blue ${room.teams[0]} – ${room.teams[1]} Red` : `You ${mine} · Top ${best}`) + ` · to ${room.goal}`;
  const all = room.players.filter(p => p.id !== room.myId).map(p => delayFrom(p.id)), ms = Math.round(all.length ? all.reduce((a, b) => a + b) / all.length : room.ping);
  $('delay').textContent = ms ? ` · ${ms} ms` : '';
  $('delay').className = colour(ms);
  for (const el of document.querySelectorAll('[data-side]')) fillBoard(el, room, +el.dataset.side, delayFrom);
}

// One side's rows of name, kills, deaths and delay, most kills first. TDM: Blue on the left (side 0), Red on the right, each
// under its score. FFA: the better half on the left.
function fillBoard(el, room, side, delayFrom) {
  const tdm = teamMode(room.mode), all = [...room.players].sort((a, b) => b.k - a.k), half = Math.ceil(all.length / 2);
  const players = tdm ? all.filter(p => p.team === side) : side ? all.slice(half) : all.slice(0, half);
  el.textContent = '';
  el.hidden = !tdm && !players.length;
  const row = (cls, ...cells) => {
    const r = el.appendChild(document.createElement('div'));
    r.className = cls;
    for (const c of cells) r.appendChild(document.createElement('span')).textContent = c;
    return r;
  };
  if (tdm) row('team t' + side, TEAMS[side], room.teams[side]);
  row('head', '', 'K', 'D', 'ms');
  for (const p of players) {
    const me = p.id === room.myId, ms = me ? 0 : delayFrom(p.id);
    row(me ? 'me' : '', p.name, p.k, p.d, ms || '').lastChild.className = colour(ms);
  }
}

// The in-game board: hold Tab on PC, tap the top bar on a phone.
const board = $('board');
addEventListener('keydown', e => { if (e.code === 'Tab') { e.preventDefault(); board.hidden = false; } });
addEventListener('keyup', e => { if (e.code === 'Tab') board.hidden = true; });
$('top').onpointerdown = () => { board.hidden = !board.hidden; };
