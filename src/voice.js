import { input, setTalk } from './input.js';
import { settings } from './settings.js';
import { room, on, send, nameOf } from './net.js';
import { canTalk } from './rules.js';
import { remotes } from './avatars.js';
import { eye } from './player.js';
import { setText } from './hud.js';
import { note } from './chat.js';

// Voice chat. The sound goes straight from player to player (WebRTC); the room server only passes on the first
// messages ('v') with which two players find each other, and only between players who may talk (canTalk in rules.js).
// Two players connect once either of them has switched a microphone on; the one with the lower id calls.
const FULL = 5, NONE = 30; // m, FFA: full volume up to here, and silent from here on
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }]; // tells each player the address others can reach them at
const peers = new Map(); // player id → { pc, sender, sent, gain, pan, meter, source, tap, heardAt }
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
    send({ t: 'mic' });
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

// After every room message: hang up on those I may no longer talk to (or who left), and call the new ones.
export function syncVoice() {
  const me = room.players.find(p => p.id === room.myId), may = p => p && canTalk(room, me, p);
  for (const id of peers.keys()) if (!may(room.players.find(p => p.id === id))) hangUp(id);
  for (const p of room.players) if (me.id < p.id && !peers.has(p.id) && (me.mic || p.mic) && may(p)) call(p.id);
}

function connect(id) {
  hangUp(id);
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.connect(ctx.destination);
  }
  const pc = new RTCPeerConnection({ iceServers: STUN });
  const p = { pc, sender: null, sent: null, gain: ctx.createGain(), pan: ctx.createStereoPanner(), meter: ctx.createAnalyser(), source: null, heardAt: -1e9 };
  p.meter.fftSize = samples.length;
  p.gain.connect(p.pan).connect(p.meter).connect(out);
  pc.onicecandidate = e => e.candidate && send({ t: 'v', to: id, d: { ice: e.candidate } });
  pc.ontrack = e => {
    const stream = new MediaStream([e.track]);
    p.tap = Object.assign(new Audio(), { muted: true, srcObject: stream }); // without it Chrome gives the mixer only silence
    p.source = ctx.createMediaStreamSource(stream);
    p.source.connect(p.gain);
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState !== 'failed') return;
    hangUp(id);
    setTimeout(syncVoice, 3000); // try again
  };
  peers.set(id, p);
  return p;
}

function hangUp(id) {
  const p = peers.get(id);
  if (!p) return;
  peers.delete(id);
  p.pc.close();
  p.source?.disconnect();
  p.meter.disconnect();
}

// Call, answer, and the addresses to try. usedtx: silence is hardly sent at all, so an open microphone costs little.
// The sound line goes both ways from the start, so microphones can go on and off without calling again.
async function describe(id, p) {
  await p.pc.setLocalDescription();
  const { type, sdp } = p.pc.localDescription;
  send({ t: 'v', to: id, d: { type, sdp: sdp.replace('useinbandfec=1', 'useinbandfec=1;usedtx=1') } });
}
function call(id) {
  const p = connect(id);
  p.sender = p.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
  describe(id, p).catch(failed);
}
on.v = async ({ from, d }) => {
  try {
    if (d.type === 'offer') {
      const p = connect(from);
      await p.pc.setRemoteDescription(d);
      const [line] = p.pc.getTransceivers();
      line.direction = 'sendrecv';
      p.sender = line.sender;
      await describe(from, p);
    } else if (d.type) await peers.get(from)?.pc.setRemoteDescription(d);
    else await peers.get(from)?.pc.addIceCandidate(d.ice);
  } catch (e) { failed(e); }
};
const failed = e => console.info('voice:', e.message); // e.g. they left, or changed teams, half-way through a call

// Browsers keep the mixer silent until a tap or a key.
for (const type of ['pointerup', 'keydown']) addEventListener(type, () => ctx && ctx.state !== 'running' && ctx.resume(), true);

// Every frame. In an FFA match a voice fades with distance and comes from the side its player is on; out of range I
// don't send them mine either. Everywhere else: full volume.
export function updateVoice(now) {
  if (!room.code) return void (input.talk && setTalk(false));
  followMic();
  if (!ctx) return showTalkers(now);
  out.gain.value = settings.voice;
  const proximity = room.phase === 'play' && room.mode === 'ffa', cos = Math.cos(input.yaw), sin = Math.sin(input.yaw);
  for (const [id, p] of peers) {
    const r = proximity && remotes.find(r => r.id === id);
    let gain = 1, pan = 0;
    if (r) {
      const x = r.eye.x - eye.x, z = r.eye.z - eye.z, far = r.eye.distanceTo(eye);
      gain = Math.max(0, Math.min(1, (NONE - far) / (NONE - FULL)));
      pan = 0.7 * (x * cos - z * sin) / Math.max(far, 2);
    }
    p.gain.gain.value = gain;
    p.pan.pan.value = pan;
    const heard = gain > 0 ? mic : null;
    if (p.sender && p.sent !== heard) p.sender.replaceTrack(p.sent = heard).catch(failed);
  }
  showTalkers(now);
}

// Who I hear right now, under the chat line.
function showTalkers(now) {
  if (now - checkedAt < 100) return;
  checkedAt = now;
  const names = mic && input.talk ? ['You'] : [];
  for (const [id, p] of peers) {
    p.meter.getFloatTimeDomainData(samples);
    if (samples.some(s => Math.abs(s) > 0.01)) p.heardAt = now;
    if (now - p.heardAt < 500) names.push(nameOf(id));
  }
  setText('talkers', names.length ? '🎤 ' + names.join(', ') : '');
}
