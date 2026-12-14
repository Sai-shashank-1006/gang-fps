import { isTouch, goFullscreen } from './input.js';
import { join, players, roomLink, isHost, getState, setState, getRoomCode } from './net.js';

const $ = id => document.getElementById(id);

// Start screen (name, create, join by code), then the room screen until the host starts.
// Calls onPlay once the match is running, straight away for late joiners.
export function startMenu(onPlay) {
  const name = $('name'), code = $('code'), status = $('status');
  name.value = localStorage.getItem('name') || '';
  code.value = new URLSearchParams(location.hash.slice(1)).get('r')?.slice(1) || ''; // invite link: #r=R<code>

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
      status.textContent = `Could not connect: ${e.message}`;
      $('create').disabled = $('join').disabled = false;
      return;
    }
    $('start').hidden = true;
    $('room').hidden = false;
    const timer = setInterval(() => {
      if (getState('phase') === 'play') {
        clearInterval(timer);
        $('menu').hidden = true;
        return onPlay();
      }
      const host = isHost(), mode = getState('mode') || 'ffa';
      $('roomCode').textContent = getRoomCode();
      $('list').textContent = players.map(p => p.getState('name') || '…').join(' · ');
      for (const b of $('modes').children) b.classList.toggle('on', b.dataset.mode === mode);
      $('modes').classList.toggle('locked', !host);
      $('go').hidden = !host;
      $('wait').hidden = host;
    }, 250);
  }

  $('create').onclick = () => enter('');
  $('join').onclick = () => (code.value.trim() ? enter(code.value.trim().toUpperCase()) : code.focus());
  $('copy').onclick = () => navigator.clipboard
    ? navigator.clipboard.writeText(roomLink()).then(() => { $('copy').textContent = 'Link copied!'; })
    : prompt('Copy this link:', roomLink()); // clipboard needs https; plain-http LAN testing falls back here
  $('modes').onclick = e => { if (isHost() && e.target.dataset.mode) setState('mode', e.target.dataset.mode); };
  $('go').onclick = () => setState('phase', 'play');
}
