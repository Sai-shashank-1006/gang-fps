// Jungle Ruins: the second map, as plain numbers (no three.js, so the room server can read it too). world.js builds
// its collision from this and junglescene.js dresses every box; minimap.js draws it from above.
// Metres; +x is east, +z north. Red spawns in the west, Blue in the east (rules.js: MAPS.jungle). The land's top is
// y = 0; the river and the two streams are channels 1.2 m deeper (FLOOR), which players can wade along and climb out of.
//   north:  the skull temple on its terrace, a waterfall to its east, a spring to its west
//   middle: the courtyard round the raised altar, where the Golden Skull sits
//   sides:  the Western Jungle Route (giant tree, canopy platform, hidden passage) and the Eastern Waterfall Route
//           (rock column, stone balcony, cave): the same shapes, dressed differently, so neither team is better off
//   south:  the river, the lower route, under a bridge; past it a strip of jungle
export const DECK = 3;       // the altar's and the temple terrace's height
export const FLOOR = -1.2;   // the bottom of the river and the streams
export const WATER = -0.85;  // the water's surface

// Boxes are [x, z, width, depth, height, look, bottom = 0], as in layout.js. HALF is the east half (+x) and is copied
// mirrored to the west; CENTRE sits across x = 0. junglescene.js draws each look.
const LAND = [ // the ground: everything but the water, from the channel bottom up to 0
  [0, 11.5, 50, 65, 1.2, 'land', FLOOR],       // the middle island: x -25..25, z -21..44
  [47.5, 0, 33, 88, 1.2, 'land', FLOOR],       // east: x 31..64 (and its mirror)
  [0, -35.5, 62, 17, 1.2, 'land', FLOOR],      // south strip: z -44..-27
];
// The water, as [x, z, width, depth]: the streams (x ±25..31, from the north edge to the river) and the river (z -27..-21).
export const CHANNELS = [[28, 8.5, 6, 71], [-28, 8.5, 6, 71], [0, -24, 50, 6]];

const HALF = [
  // edges: cliffs round the outside make the arena an oval and close the bases in at the sides
  [64.5, 0, 1, 90, 8, 'cliff'], [56, 30, 16, 28, 8, 'cliff'], [56, -30, 16, 28, 8, 'cliff'],
  [44, -38, 8, 12, 6, 'cliff'], [18, 41.5, 14, 5, 7, 'cliff'],
  // the base: a wall with three exits (z -11..-6, -2.5..2.5, 6..11), and the ruined hut at its back
  [48.5, -13.5, 1, 5, 6, 'basewall'], [48.5, -4.25, 1, 3.5, 6, 'basewall'], [48.5, 4.25, 1, 3.5, 6, 'basewall'], [48.5, 13.5, 1, 5, 6, 'basewall'],
  [62.5, 0, 3, 10, 4.5, 'hut'],
  // the route between the base and the stream: tall rock (west: giant tree), its roots, a raised platform with stairs,
  // a covered passage (west: hidden passage, east: cave), and cover in front of the base so it sees nothing far
  [38, 18, 3, 3, 14, 'giant'], [37.4, 20.1, 1.6, 0.8, 0.7, 'root'], [40.1, 18.6, 0.8, 1.6, 0.7, 'root'],
  [41, 36, 8, 8, 0.4, 'deck', 3.1], [37.3, 32.3, 0.5, 0.5, 3.1, 'post'], [44.7, 32.3, 0.5, 0.5, 3.1, 'post'], [37.3, 39.7, 0.5, 0.5, 3.1, 'post'], [44.7, 39.7, 0.5, 0.5, 3.1, 'post'],
  [37.5, -12, 1, 8, 3.2, 'tunnel'], [42.5, -12, 1, 8, 3.2, 'tunnel'], [40, -12, 6, 8, 0.6, 'roof', 3.2],
  [43, 0, 1, 5, 2.8, 'ruin'], [45, 8.5, 1, 4, 2.6, 'ruin'], [45, -8.5, 1, 4, 2.6, 'ruin'], [35.5, -2, 2.5, 1, 1.2, 'block'], [45, -21, 1.3, 1.3, 1.3, 'crate'], [34.5, 27, 1.3, 1.3, 1.3, 'crate'],
  // the courtyard: L-shaped ruins, a wall that hides the altar from the base, low blocks, crates, broken pillars, palms
  [16, 9, 6, 1, 2.6, 'ruin'], [18.5, 6, 1, 5, 2.6, 'ruin'], [15, -11, 6, 1, 2.6, 'ruin'], [17.5, -8, 1, 5, 2.6, 'ruin'],
  [19, -1, 1, 4, 3, 'ruin'], [11, 5, 1.2, 1.2, 1.2, 'block'], [10, -6, 1.2, 1.2, 1.2, 'block'], [5, -16, 1.2, 1.2, 1.2, 'block'],
  [6, 14, 1.3, 1.3, 1.3, 'crate'], [13, -15, 1.3, 1.3, 1.3, 'crate'], [21.5, 12, 1.3, 1.3, 2.6, 'crate'],
  [9, 12, 1.1, 1.1, 3.2, 'pillar'], [21, -16, 1.1, 1.1, 1.6, 'pillar'], [20, 21, 0.7, 0.7, 6, 'palm'], [6.5, -31, 0.7, 0.7, 6, 'palm'],
  // the temple's pillars, on its terrace either side of the stairs
  [5.5, 25.5, 1.4, 1.4, 4.5, 'pillar', DECK],
  // the altar's corners: low broken walls on top, cover for whoever holds the skull
  [4.6, 4.6, 2.2, 0.8, 1.1, 'block', DECK], [4.6, -4.6, 2.2, 0.8, 1.1, 'block', DECK],
  // south of the river: rocks and a ruin to hide behind
  [12, -34, 3, 2, 1.3, 'rock'], [22, -38, 2, 3, 1.3, 'rock'], [17, -30.5, 5, 1, 2.2, 'ruin'],
  // bridges (decks 1.2 m up, so there is room to wade under them) and stepping stones
  [28, 16, 6, 3, 0.3, 'bridge', 0.9], [28, -10, 6, 4, 0.3, 'walkway', 0.9],
  [12, -24, 1.4, 1.4, 0.7, 'stone', FLOOR], [20, -24, 1.4, 1.4, 0.7, 'stone', FLOOR], [28, 5, 1.4, 1.4, 0.7, 'stone', FLOOR], [28, 30, 1.4, 1.4, 0.7, 'stone', FLOOR],
  // small things, solid like the rest: barrels, pots, signposts at the bridges, torches, a camp in the south
  [7.6, 14.6, 0.85, 0.85, 1.05, 'barrel'], [46.5, -21.4, 0.85, 0.85, 1.05, 'barrel'], [23, 12.6, 0.85, 0.85, 1.05, 'barrel'],
  [16.8, 9.9, 0.5, 0.5, 0.66, 'pot'], [14, -10.2, 0.5, 0.5, 0.66, 'pot'], [18, -29.7, 0.5, 0.5, 0.66, 'pot'], [44, 0.9, 0.5, 0.5, 0.66, 'pot'], [8.6, 11, 0.5, 0.5, 0.66, 'pot'],
  [21.4, 19, 0.25, 1, 1.5, 'sign'], [21.4, -7.2, 0.25, 1, 1.5, 'sign'],
  ...[[4.9, 15.6], [10.4, 24.4, DECK], [5.5, 5.5, DECK], [5.5, -5.5, DECK], [21.6, 14], [34.4, 18], [21.6, -12.4], [34.4, -7.6], [47.6, 3], [47.6, -3]]
    .map(([x, z, bottom = 0]) => [x, z, 0.3, 0.3, 1.95, 'torch', bottom]),
  [8, -40.5, 2.8, 1.8, 0.45, 'camp'],
];
const CENTRE = [
  [0, 44.5, 130, 1, 9.2, 'cliff', FLOOR], [0, -44.5, 130, 1, 8, 'cliff'], // the north one goes down into the streams' ends
  [0, 37, 22, 14, 10, 'temple'], [0, 27, 22, 6, DECK, 'terrace'],  // the temple (x -11..11, z 30..44) and its terrace in front
  [0, 0, 12, 12, DECK, 'altar'],                                     // the altar: x -6..6, z -6..6, 3 m up
  [0, -24, 3.5, 6, 0.3, 'bridge', 0.9],                              // the south bridge, over the river
  [0, -38, 4, 1.5, 1.2, 'rock'],
  [3.3, -17.6, 1, 0.25, 1.5, 'sign'], [2.4, -18.3, 0.3, 0.3, 1.95, 'torch'], [-2.4, -18.3, 0.3, 0.3, 1.95, 'torch'],
];
// Ramps and stairs: [where the top edge is, where the foot is, across, width, axis (the way they climb), height, bottom].
const SLOPES_HALF = [
  [6, 13, 0, 5, 'x', DECK],                  // the altar's east stairs
  [11, 17, 27.5, 3, 'x', DECK],              // the temple terrace's east stairs
  [32, 25, 38.5, 3, 'z', 3.5],               // up to the raised platform on the route
  [25, 22, 16, 3, 'x', 1.2], [31, 34, 16, 3, 'x', 1.2],     // the north bridge's ends
  [25, 22, -10, 4, 'x', 1.2], [31, 34, -10, 4, 'x', 1.2],   // the stone walkway's ends
];
const SLOPES_CENTRE = [
  [-6, -13, 0, 5, 'z', DECK], [6, 13, 0, 5, 'z', DECK],    // the altar's south and north stairs
  [24, 16, 0, 8, 'z', DECK],                                // the temple's wide stairs
  [-21, -18, 0, 3.5, 'z', 1.2], [-27, -30, 0, 3.5, 'z', 1.2], // the south bridge's ends
];

const mirror = list => list.flatMap(([x, ...rest]) => (x ? [[x, ...rest], [-x, ...rest]] : [[x, ...rest]]));
const mirrorSlopes = list => list.flatMap(s => (s[4] === 'x' ? [s, [-s[0], -s[1], ...s.slice(2)]] : [s, [s[0], s[1], -s[2], ...s.slice(3)]]));
export const BOXES = [...mirror(LAND), ...CENTRE, ...mirror(HALF)];
export const SLOPES = [...mirrorSlopes(SLOPES_HALF), ...SLOPES_CENTRE];

// Feet positions [x, z]: six in each base (its team's in team modes), and eight round the map that FFA uses too.
export const SPAWN_SPOTS = mirror([[54, -10], [54, 0], [54, 10], [59, -10], [59, 0], [59, 10], [38, 4], [38, -30], [16, 34], [14, -17]]);

// Skull Rush: on top of the altar in the middle.
export const OBJECTIVE = [0, DECK, 0];

// The paths (only painted on the ground, and on the minimap): [width, ...points [x, z]], east ones copied to the west.
const PATHS_HALF = [
  [4.5, [8, 4], [14, 12], [22, 16], [34, 16], [40, 12], [45.5, 12], [48, 9]],      // from the altar over the north bridge to the base
  [4.5, [8, -4], [14, -8], [22, -10], [34, -10], [37, -6], [45.5, -5], [48, -8]],  // over the stone walkway to the base
  [4, [48, 0], [44.5, 4], [41, 9]],                                       // the base's middle exit, round the cover
  [3.5, [17, 27.5], [21, 22], [22, 16]],                                  // the temple terrace's side stairs
  [3, [38.5, 25], [36, 21], [34, 16]],                                    // down from the raised platform
  [4, [8, -33], [20, -36], [31, -33], [38, -30], [44, -22], [47, -12]],   // along the jungle south of the river, up to the base
];
const PATHS_CENTRE = [[5, [0, 6], [0, 16]], [5, [0, -6], [0, -18]], [4, [0, -30], [0, -41]], [4, [-8, -33], [0, -32], [8, -33]]];
export const PATHS = [...PATHS_CENTRE, ...PATHS_HALF.flatMap(([w, ...pts]) => [[w, ...pts], [w, ...pts.map(([x, z]) => [-x, z])]])];
