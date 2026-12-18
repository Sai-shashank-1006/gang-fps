import { input, setTalk } from './input.js';
import { settings } from './settings.js';
import { room, send, nameOf } from './net.js';
import { peers } from './peers.js';
import { canTalk } from './rules.js';
import { remotes } from './avatars.js';
import { eye } from './player.js';
import { setText } from './hud.js';
import { note } from './chat.js';

// Voice chat. The sound goes straight from player to player (peers.js), and only to those who may hear it (canTalk in
// rules.js).
const FULL = 5, NONE = 30; // m, FFA: full volume up to here, and silent from here on
const voices = new Map(); // player id → { peer, source, gain, pan, meter, tap, heardAt }: who has had a microphone on
const samples = new Float32Array(256);
let ctx, out; // the sound mixer, and its volume knob (Voice volume in Settings)
let mic = null, asking = false, checkedAt = 0;

// My microphone follows input.talk: the button or key. In toggle mode, off really lets go of it; in hold mode it is
// only muted between presses, as getting it back takes too long.
async function openMic() {
  asking = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    mic = stream.getAudioTracks()[0];
    mic.onended = () => { mic = null; setTalk(false); }; // unplugged, or taken away in the browser
    send({ t: 'mic' }); // now the others listen to my line
  } catch (e) {
    setTalk(false);
    note(e.name === 'NotAllowedError' ? 'Microphone blocked: allow it for this page in your browser' : 'No microphone found');
  }
  asking = false;
}
function followMic() {
  if (!mic) return void (input.talk && !asking && openMic());
  mic.enabled = input.talk;
  if (!input.talk && settings.talkToggle) { mic.stop(); mic = null; }
}

// Someone's first words: their line goes through a volume, a side (left or right) and a meter into the mixer.
function listen(id, peer) {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.connect(ctx.destination);
  }
  const stream = new MediaStream([peer.track]);
  const v = { peer, source: ctx.createMediaStreamSource(stream), gain: ctx.createGain(), pan: ctx.createStereoPanner(), meter: ctx.createAnalyser(), heardAt: -1e9 };
  v.tap = Object.assign(new Audio(), { muted: true, srcObject: stream }); // without it Chrome gives the mixer only silence
  v.meter.fftSize = samples.length;
  v.source.connect(v.gain).connect(v.pan).connect(v.meter).connect(out);
  voices.set(id, v);
}

// Browsers keep the mixer silent until a tap or a key.
for (const type of ['pointerup', 'keydown']) addEventListener(type, () => ctx && ctx.state !== 'running' && ctx.resume(), true);

// Every frame. In an FFA match a voice fades with distance and comes from the side its player is on; out of range I
// don't send them mine either. Everywhere else: full volume, or nothing between enemies in a TDM match.
export function updateVoice(now) {
  if (!room.code) return void (input.talk && setTalk(false));
  followMic();
  for (const [id, v] of voices) if (peers.get(id) !== v.peer) { // they left, or have a new line
    v.source.disconnect();
    v.meter.disconnect();
    voices.delete(id);
  }
  const me = room.players.find(p => p.id === room.myId), proximity = room.phase === 'play' && room.mode === 'ffa';
  const cos = Math.cos(input.yaw), sin = Math.sin(input.yaw);
  for (const [id, peer] of peers) {
    const they = room.players.find(p => p.id === id), r = proximity && remotes.find(r => r.id === id);
    let gain = canTalk(room, me, they) ? 1 : 0, pan = 0;
    if (r) {
      const x = r.eye.x - eye.x, z = r.eye.z - eye.z, far = r.eye.distanceTo(eye);
      gain = Math.max(0, Math.min(1, (NONE - far) / (NONE - FULL)));
      pan = 0.7 * (x * cos - z * sin) / Math.max(far, 2);
    }
    const heard = gain > 0 ? mic : null;
    if (peer.sender && peer.sent !== heard) peer.sender.replaceTrack(peer.sent = heard).catch(e => console.info('voice:', e.message));
    if (they.mic && peer.track && !voices.has(id)) listen(id, peer);
    const v = voices.get(id);
    if (v) { v.gain.gain.value = gain; v.pan.pan.value = pan; }
  }
  if (ctx) out.gain.value = settings.voice;
  showTalkers(now);
}

// Who I hear right now, under the chat line.
function showTalkers(now) {
  if (now - checkedAt < 100) return;
  checkedAt = now;
  const names = mic && input.talk ? ['You'] : [];
  for (const [id, v] of voices) {
    v.meter.getFloatTimeDomainData(samples);
    if (samples.some(s => Math.abs(s) > 0.01)) v.heardAt = now;
    if (now - v.heardAt < 500) names.push(nameOf(id));
  }
  setText('talkers', names.length ? '🎤 ' + names.join(', ') : '');
}
