import { isTouch, goFullscreen } from './input.js';
import { room, on, join, send, inviteLink } from './net.js';
import { TEAMS } from './hud.js';
import { myHat } from './wardrobe.js';
import { teamMode } from './rules.js';
import { skullIcon } from './skullrush.js';

const $ = id => document.getElementById(id);
const teamBtns = document.querySelectorAll('[data-team]');
// Under the mode buttons: what the chosen mode is about, and whether it is played in teams.
const MODE_INFO = {
  ffa: ['Solo', 'Everyone against everyone. First to 20 kills wins.'],
  tdm: ['Team-Based', 'Blue against Red. First team to 30 kills wins.'],
  skull: ['Team-Based', 'Grab the Golden Skull and hold it to score. Your team knows the carrier. The enemy must figure it out. First to 90 wins.'],
};
document.querySelector('[data-mode="skull"]').prepend(skullIcon(48));
document.getElementById('rushIcon').append(skullIcon(64));

// Outside a match the menu shows the room screen: code, gun, the host's mode and map buttons and Start, after a match the
// result, and down both sides the players (hud.js), in TDM with a button to join that team.
export function renderMenu() {
  const host = room.host === room.myId, playing = room.phase === 'play';
  $('menu').hidden = playing;
  $('hud').hidden = !playing;
  $('roomCode').textContent = $('pauseCode').textContent = room.code; // also on the pause screen, for friends who join mid-match
  $('win').textContent = room.win;
  $('win').hidden = room.phase !== 'over';
  for (const b of $('modes').children) b.classList.toggle('on', b.dataset.mode === room.mode);
  const [kind, about] = MODE_INFO[room.mode] ?? ['', ''];
  $('modeInfo').replaceChildren(Object.assign(document.createElement('b'), { textContent: kind }), ' ' + about);
  $('modes').classList.toggle('locked', !host);
  for (const b of $('maps').children) b.classList.toggle('on', b.dataset.map === room.map);
  $('maps').classList.toggle('locked', !host);
  for (const b of teamBtns) {
    const team = +b.dataset.team, mine = team === room.team;
    b.hidden = !teamMode(room.mode);
    b.classList.toggle('on', mine);
    b.textContent = mine ? 'Your team' : `Join ${TEAMS[team]}`;
  }
  $('go').hidden = !host;
  $('wait').hidden = host;
}

// Start screen: name, create a room, or join one by code (invite links fill the code in).
export function startMenu() {
  const name = $('name'), code = $('code'), status = $('status');
  name.value = localStorage.getItem('name') || '';
  code.value = location.hash.slice(1); // invite links end in #CODE
  if (isTouch && document.fullscreenEnabled) status.textContent = 'Double-tap anywhere: full screen on / off';

  async function enter(roomCode) {
    const n = name.value.trim();
    if (!n) return name.focus();
    localStorage.setItem('name', n);
    if (isTouch) goFullscreen();
    $('create').disabled = $('join').disabled = true;
    status.textContent = 'Connecting…';
    try {
      await join(n, roomCode, myHat);
    } catch (e) {
      status.textContent = e.message;
      $('create').disabled = $('join').disabled = false;
      return;
    }
    $('start').hidden = true;
    $('room').hidden = false;
    renderMenu();
  }

  $('create').onclick = () => enter('');
  $('join').onclick = () => (code.value.trim() ? enter(code.value.trim().toUpperCase()) : code.focus());
  $('copy').onclick = () => navigator.clipboard
    ? navigator.clipboard.writeText(inviteLink()).then(() => { $('copy').textContent = 'Link copied!'; })
    : prompt('Copy this link:', inviteLink()); // clipboard needs https; plain-http LAN testing falls back here
  $('modes').onclick = e => { const b = e.target.closest('[data-mode]'); if (b) send({ t: 'mode', mode: b.dataset.mode }); }; // also a tap on the skull icon
  $('maps').onclick = e => { const b = e.target.closest('[data-map]'); if (b) send({ t: 'map', map: b.dataset.map }); };
  for (const b of teamBtns) b.onclick = () => send({ t: 'team', team: +b.dataset.team });
  $('go').onclick = () => send({ t: 'start' });
  on.lost = reason => {
    $('lost').textContent = `${reason || 'Connection lost'} — tap to rejoin`;
    $('lost').hidden = false;
  };
  $('lost').onclick = () => location.reload(); // the #CODE in the address keeps the room for rejoining
}
