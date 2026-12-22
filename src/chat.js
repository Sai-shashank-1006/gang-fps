import { isTouch, input, setTalk, releaseAll } from './input.js';
import { settings, keyName } from './settings.js';
import { room, on, send, nameOf } from './net.js';
import { teamMode } from './rules.js';

// Text chat, top left: in the room and in FFA everyone reads it, in a TDM match only my team (the server decides).
// PC: Enter; phone: the chat button; both: the buttons at the top right of the room screen, which also has the mic.
const $ = id => document.getElementById(id);
const form = $('chatForm'), box = $('chatText'), log = $('chatLog');
const SHOWN_MS = 10000, KEPT = 8; // a line fades after this long; with the chat open, the last few show again

// Newest on top, right under the box you type in.
function addLine(name, text, cls) {
  const line = document.createElement('div');
  if (name) line.appendChild(document.createElement('b')).textContent = name + ': ';
  line.append(text);
  line.className = cls;
  log.prepend(line);
  if (log.children.length > KEPT) log.lastChild.remove();
  setTimeout(() => line.classList.add('old'), SHOWN_MS);
}
export const note = text => addLine('', text, 'note');
on.c = m => addLine(nameOf(m.id), m.s, m.id === room.myId ? 'me' : '');

const teamOnly = () => room.phase === 'play' && teamMode(room.mode);
function openChat() {
  if (!room.code || document.body.classList.contains('editing')) return;
  releaseAll(); // the keys I hold now come up in the text box
  box.placeholder = teamOnly() ? 'To your team' : 'To everyone';
  form.hidden = false;
  box.focus();
}
box.onblur = () => { form.hidden = true; box.value = ''; };
box.onkeydown = e => { if (e.code === 'Escape') box.blur(); };
form.onsubmit = e => {
  e.preventDefault();
  const s = box.value.trim();
  if (s) send({ t: 'c', s });
  box.blur();
};
addEventListener('keydown', e => {
  if (e.code !== settings.keys.chat || e.target.tagName === 'INPUT' || !$('settings').hidden) return;
  e.preventDefault(); // or this very press would send the empty box
  openChat();
});
$('say').onclick = $('roomSay').onclick = openChat;
$('roomMic').onclick = () => setTalk(!input.talk);

// Entering a match. Hold-to-talk starts quiet there, also when the room's button had the microphone on.
export function chatInMatch() {
  if (!settings.talkToggle) setTalk(false);
  if (!isTouch) note(`${keyName('talk')}: talk · ${keyName('chat')}: chat`);
}
