// Game rules shared by the game and the room server (server/room.js imports this file, so no browser code here).

// Loadout: one primary + pistol (keys 1/2, phone: tap the gun box).
export const RULES = {
  hp: 100, regenAfter: 5, regenPerSec: 25, // heal after 5 s without damage
  headshot: 1.5, pastRange: 0.6,           // damage multipliers; a gun's own `head` goes before headshot
  spawnShield: 2,                          // seconds, ends when you fire
  baseTime: 10,                            // seconds you may stay in your own TDM base after spawning; then it kills you
  aimAssistRange: 30,                      // metres, phones only
  respawn: 3,                              // seconds dead
  match: 300,                              // seconds a match lasts
};

// Skull Rush (server/skull.js decides, skullrush.js shows): one Golden Skull, on the temple in the middle of the map
// (layout.js: OBJECTIVE). Whoever walks onto it carries it, and their team scores while they hold it. Only their
// own team is told who has it. Blue against Red, with the TDM bases and their rules.
export const SKULL_RUSH = {
  goal: 90,         // points to win
  perSec: 1,        // points a second the carrying team gets
  match: 600,       // seconds; if it ends level, sudden death: the next point wins
  respawn: 5,       // seconds dead
  resetAfter: 10,   // seconds a dropped skull lies there before it goes back to the temple
  countdown: 5,     // seconds after the start before anyone can take it
  returning: 1,     // seconds it is away on its way back to the temple
  grabDelay: 0.5,   // seconds after a drop before anyone can take it, while it bounces
  reach: 1.5,       // metres from its middle, along the ground, that a player takes it
};
// Modes where Blue plays Red, with the bases (TDM, Skull Rush); in FFA everyone is on their own.
export const teamMode = mode => mode !== 'ffa';
export const respawnTime = mode => (mode === 'skull' ? SKULL_RUSH.respawn : RULES.respawn); // seconds
export const matchTime = mode => (mode === 'skull' ? SKULL_RUSH.match : RULES.match);       // seconds

// rps = shots/sec, range in metres, spread = most degrees a pellet strays (aimSpread: while aiming). Comment = time to kill, body shots.
// scope: no aim assist with it. kick = degrees the view climbs per shot (recoil).
export const GUNS = {
  ar:      { dmg: 20, rps: 8,  mag: 30, reload: 2,   range: 40, kick: 0.6 },                       // 0.50 s
  smg:     { dmg: 17, rps: 12, mag: 30, reload: 1.6, range: 15, kick: 0.5 },                       // 0.42 s
  lmg:     { dmg: 18, rps: 9,  mag: 75, reload: 4,   range: 40, moveSpeed: 0.85, kick: 0.6 },      // 0.56 s
  sniper:  { dmg: 50, head: 2.5, rps: 3, mag: 5, reload: 2.5, range: Infinity, scope: true, kick: 2.5 }, // 0.33 s: 2 body shots, or 1 headshot; 5 rounds, so no spamming
  shotgun: { dmg: 15, rps: 1.6, mag: 8, reload: 2.5, range: 12, pellets: 8, spread: 3.5, aimSpread: 2.5, kick: 3.5 }, // 1 shot up close (8 x 15), 2 quick ones at mid range
  pistol:  { dmg: 25, rps: 4,  mag: 12, reload: 1.2, range: 20, kick: 1.5 },                       // 0.75 s
};

// The headwear to choose from (hats.js draws them).
export const HATS = ['none', 'straw', 'crown', 'pirate', 'cap', 'beanie', 'cowboy', 'wizard', 'jester', 'tophat',
  'goggles', 'bandana', 'gasmask', 'demon', 'bunny', 'angel', 'royal', 'candy', 'piratebandana',
  'bucket', 'cactus', 'mushroom', 'rabbit', 'pilot', 'knight', 'viking', 'sus'];

// Health after healing: hp is what the last damage left, at time `hurt` (ms); healing starts regenAfter s later.
export const healed = (hp, hurt, now) =>
  Math.min(RULES.hp, hp + Math.max(0, (now - hurt) / 1000 - RULES.regenAfter) * RULES.regenPerSec);

// Who may talk to whom, by voice and in writing: everyone in the room and in FFA, only the team in a team match.
export const canTalk = (room, a, b) => room.phase !== 'play' || room.mode === 'ffa' || a.team === b.team;

// The maps (layout.js and jungle.js lay them out): the playing area is |x| < x and |z| < z, below `floor` you have left
// it, and the two bases fill its ends beyond x = ±base, the Blue team's at the end `blue` (-1: west, 1: east).
export const MAPS = {
  fortress: { name: 'Haunted Fortress', x: 45, z: 32.5, base: 38.25, blue: -1, floor: -1 },
  jungle: { name: 'Jungle Ruins', x: 64, z: 44, base: 48, blue: 1, floor: -2.5 },
  canopy: { name: 'The Lost Canopy', x: 130, z: 100, base: 105, blue: 1, floor: -7 },
};
export const mapOf = map => MAPS[map] ?? MAPS.fortress;
export const MAP_X = 45, MAP_Z = 32.5, BASE_X = 38.25; // the Haunted Fortress's (layout.js, ground.js)

// Whose base x is in (0 or 1), or -1. In team modes nobody in a base deals or takes damage, and enemies can't get in.
export const baseAt = (x, map) => {
  const m = mapOf(map), end = x < -m.base ? -1 : x > m.base ? 1 : 0;
  return end ? (end === m.blue ? 0 : 1) : -1;
};
// The end of the map (-1 or 1) with team t's base.
export const homeEnd = (t, map) => (t ? -1 : 1) * mapOf(map).blue;

// Fell through the floor or got past a boundary wall: the server counts it as a death.
export const outside = (x, y, z, map) => { const m = mapOf(map); return y < m.floor || Math.abs(x) > m.x || Math.abs(z) > m.z; };
