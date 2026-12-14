import { insertCoin, onPlayerJoin, myPlayer, isHost, getState, setState, getRoomCode } from 'playroomkit';
import { addRemote, removeRemote } from './avatars.js';
import { collider } from './player.js';
import { input } from './input.js';

export { isHost, getState, setState, getRoomCode };
export const players = []; // everyone in the room, me included

// Joins room `code`, or creates a new private room when code is empty.
export async function join(name, code) {
  history.replaceState(null, '', location.pathname + location.search); // a stale #r= would override the code
  await insertCoin({ skipLobby: true, roomCode: code || undefined });
  myPlayer().setState('name', name, true);
  onPlayerJoin(p => {
    if (players.some(q => q.id === p.id)) return;
    players.push(p);
    if (p.id !== myPlayer().id) addRemote(p);
    p.onQuit(() => {
      const i = players.findIndex(q => q.id === p.id);
      if (i >= 0) players.splice(i, 1);
      removeRemote(p.id);
    });
  });
}

export const roomLink = () => `${location.origin}${location.pathname}#r=R${getRoomCode()}`;

// Sends my eye position and aim ~20 times a second. Playroom skips the send when nothing changed.
export function startSending() {
  setInterval(() => {
    const e = collider.end;
    const p = `${e.x.toFixed(2)},${e.y.toFixed(2)},${e.z.toFixed(2)},${input.yaw.toFixed(3)},${input.pitch.toFixed(3)}`;
    myPlayer().setState('p', p, false);
  }, 50);
}
