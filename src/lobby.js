import { isTouch, goFullscreen } from './input.js';
import { room, on, join, send, inviteLink } from './net.js';

const $ = id => document.getElementById(id);

// Outside a match the menu shows the room screen: code, scoreboard, the host's mode buttons and Start,
// and after a match the result.
export function renderMenu() {
  const host = room.host === room.myId, playing = room.phase === 'play';
  $('menu').hidden = playing;
  $('hud').hidden = !playing;
  $('roomCode').textContent = room.code;
  $('win').textContent = room.win;
  $('win').hidden = room.phase !== 'over';
  for (const b of $('modes').children) b.classList.toggle('on', b.dataset.mode === room.mode);
  $('modes').classList.toggle('locked', !host);
  $('teams').hidden = room.mode !== 'tdm';
  for (const b of $('teams').children) b.classList.toggle('on', +b.dataset.team === room.team);
  $('go').hidden = !host;
  $('wait').hidden = host;
}

// Start screen: name, create a room, or join one by code (invite links fill the code in).
export function startMenu() {
  const name = $('name'), code = $('code'), status = $('status');
  name.value = localStorage.getItem('name') || '';
  code.value = location.hash.slice(1); // invite links end in #CODE

  async function enter(roomCode) {
    const n = name.value.trim();
    if (!n) return name.focus();
    localStorage.setItem('name', n);
    if (isTouch) goFullscreen();
    $('create').disabled = $('join').disabled = true;
    status.textContent = 'Connecting…';
    try {
      await join(n, roomCode);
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
  $('modes').onclick = e => { if (e.target.dataset.mode) send({ t: 'mode', mode: e.target.dataset.mode }); };
  $('teams').onclick = e => { if (e.target.dataset.team) send({ t: 'team', team: +e.target.dataset.team }); };
  $('go').onclick = () => send({ t: 'start' });
  on.lost = reason => {
    $('lost').textContent = `${reason || 'Connection lost'} — tap to rejoin`;
    $('lost').hidden = false;
  };
  $('lost').onclick = () => location.reload(); // the #CODE in the address keeps the room for rejoining
}
