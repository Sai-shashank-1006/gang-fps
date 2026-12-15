import { isTouch, goFullscreen } from './input.js';
import { room, join, send, inviteLink } from './net.js';

const $ = id => document.getElementById(id);

// Start screen (name, create, join by code), then the room screen until the host starts.
// Calls onPlay once the match is running, straight away for late joiners.
export function startMenu(onPlay) {
  const name = $('name'), code = $('code'), status = $('status');
  name.value = localStorage.getItem('name') || '';
  code.value = location.hash.slice(1); // invite links end in #CODE
  let playing = false;

  function render() {
    if (room.phase === 'play' && !playing) {
      playing = true;
      $('menu').hidden = true;
      return onPlay();
    }
    const host = room.host === room.myId;
    $('roomCode').textContent = room.code;
    $('list').textContent = room.players.map(p => p.name).join(' · ');
    for (const b of $('modes').children) b.classList.toggle('on', b.dataset.mode === room.mode);
    $('modes').classList.toggle('locked', !host);
    $('go').hidden = !host;
    $('wait').hidden = host;
  }

  async function enter(roomCode) {
    const n = name.value.trim();
    if (!n) return name.focus();
    localStorage.setItem('name', n);
    if (isTouch) goFullscreen();
    $('create').disabled = $('join').disabled = true;
    status.textContent = 'Connecting…';
    try {
      await join(n, roomCode, render, () => { $('lost').hidden = false; });
    } catch (e) {
      status.textContent = e.message;
      $('create').disabled = $('join').disabled = false;
      return;
    }
    $('start').hidden = true;
    $('room').hidden = false;
    render();
  }

  $('create').onclick = () => enter('');
  $('join').onclick = () => (code.value.trim() ? enter(code.value.trim().toUpperCase()) : code.focus());
  $('copy').onclick = () => navigator.clipboard
    ? navigator.clipboard.writeText(inviteLink()).then(() => { $('copy').textContent = 'Link copied!'; })
    : prompt('Copy this link:', inviteLink()); // clipboard needs https; plain-http LAN testing falls back here
  $('modes').onclick = e => { if (e.target.dataset.mode) send({ t: 'mode', mode: e.target.dataset.mode }); };
  $('go').onclick = () => send({ t: 'start' });
  $('lost').onclick = () => location.reload(); // the #CODE in the address keeps the room for rejoining
}
