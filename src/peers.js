import { room, on, send } from './net.js';

// Straight lines (WebRTC) from my device to every other player's, without the detour over the room server: positions
// (pose.js) and voices (voice.js) travel on them. The server only passes on the first messages ('v') with which two
// devices find each other. Some mobile networks allow no straight line: there, positions still come over the server.
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }]; // tells each device the address others can reach it at
const RETRY_MS = 30000; // until I try again where no line came about; one that worked and broke is tried again at once
const PING_MS = 3000;
// Player id → { pc, data: the line for positions, sender and sent: my voice to them, track: theirs to me, ping: ms }.
export const peers = new Map();

// After every room message: hang up on those who left, and call the new ones. Of two players the one with the lower id
// calls.
export function syncPeers() {
  for (const id of peers.keys()) if (!room.players.some(p => p.id === id)) hangUp(id);
  for (const { id } of room.players) if (room.myId < id && !peers.has(id)) call(id).catch(failed);
}

function connect(id) {
  hangUp(id);
  const pc = new RTCPeerConnection({ iceServers: STUN, bundlePolicy: 'max-bundle' });
  // A lost position is not sent again and a late one holds nothing up: the next is on its way already.
  const data = pc.createDataChannel('positions', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
  const p = { pc, data, sender: null, sent: null, track: null, ping: 0 };
  let worked = false;
  data.onopen = () => { worked = true; };
  data.onmessage = e => hear(id, p, JSON.parse(e.data));
  pc.onicecandidate = e => e.candidate && send({ t: 'v', to: id, d: { ice: e.candidate } });
  pc.ontrack = e => { p.track = e.track; };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState !== 'failed') return;
    setTimeout(() => { if (peers.get(id) === p) { hangUp(id); syncPeers(); } }, worked ? 0 : RETRY_MS);
  };
  peers.set(id, p);
  return p;
}

function hangUp(id) {
  peers.get(id)?.pc.close();
  peers.delete(id);
}

// Call, answer, and the addresses to try. The sound line goes both ways from the start, so microphones can go on and
// off without calling again. usedtx: silence is hardly sent at all, so an open microphone costs little.
async function describe(id, p) {
  await p.pc.setLocalDescription();
  const { type, sdp } = p.pc.localDescription;
  send({ t: 'v', to: id, d: { type, sdp: sdp.replace('useinbandfec=1', 'useinbandfec=1;usedtx=1') } });
}
async function call(id) {
  const p = connect(id);
  p.sender = p.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
  await describe(id, p);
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
const failed = e => console.info('straight line:', e.message); // e.g. they left half-way through a call

// Sends m to everyone I have a straight line to. A line that can't keep up misses one instead of piling them up.
export function tell(m) {
  const s = JSON.stringify(m);
  for (const { data } of peers.values()) if (data.readyState === 'open' && data.bufferedAmount < 1000) data.send(s);
}

// What comes in: a position with the gun in their hand (a list, see pose.js), or a ping to answer, or my answer back.
function hear(id, p, m) {
  if (Array.isArray(m)) { if (m.length === 12 && m.every((v, i) => i === 8 || Number.isFinite(v))) on.pose(id, m); }
  else if (m.ping) p.data.send(JSON.stringify({ back: m.ping }));
  else { p.ping = performance.now() - m.back; p.heardAt = performance.now(); }
}
setInterval(() => tell({ ping: performance.now() }), PING_MS);

// How many ms a move of theirs takes to get here. Their moves come both ways and the first to arrive is drawn
// (avatars.js), so it is the quicker of the two: half the way there and back on our straight line (while it answers),
// or over the server half of mine there and back and half of theirs, which I take to be as long as mine. So a slow
// straight line never shows as lag that isn't there. 0: not known yet.
export function delayFrom(id) {
  const p = peers.get(id), now = performance.now();
  const direct = p?.pc.connectionState === 'connected' && p.ping && now - p.heardAt < 2.5 * PING_MS ? p.ping / 2 : Infinity;
  const best = Math.min(direct, room.ping || Infinity);
  return best === Infinity ? 0 : Math.ceil(best);
}
