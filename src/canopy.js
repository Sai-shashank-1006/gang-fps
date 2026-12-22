// The Lost Canopy: the third map, as plain numbers (no three.js, so the room server can read it too). world.js builds
// its collision from this, canopyscene.js draws it, minimap.js draws it from above.
// Metres; +x is east, +z north; 260 x 200 m. Red spawns in the west, Blue in the east (rules.js: MAPS.canopy). Three
// levels: the ground (y = 0, the river's bed 1.2 m lower), the canopy (decks, rope bridges and cave tops 6 m up, the
// temple's terrace 4 m up) and the aqueduct (tunnels and cisterns 5 m down, y = FLOOR).
//   middle: the overgrown temple: a hall behind the main gate, the skull chamber (three doors and a gallery), rooms
//           and courtyards each side, a terrace behind it with a stone bridge up to the tree fort
//   north:  the tree fort: decks round giant trunks, treehouses, rope bridges, stairs down
//   sides:  the waterfall caves (east) and the western ruins (west): two rock blocks with tunnels through them and
//           walkable tops, a river from the waterfall pool, a sinkhole down into the aqueduct, a ruined outpost
//   south:  the plaza in front of the temple gate, the sunken great cistern, tunnels from it to everywhere
//   bases:  a walled yard each, its three exits screened inside and out
// The east half is written out (HALF) and copied mirrored to the west, so neither team is better off; CENTRE sits
// across x = 0.
// Written as on paper, north = +z; the world has north at -z (seen from above, with +x to the right, -z is up), so
// everything is turned over z once, where it is exported (onPaper), and the minimap shows the tree fort at the top.
export const DECK = 6;       // the canopy's height
export const FLOOR = -5;     // the aqueduct's floor: the lowest you can stand
export const BED = -1.2;     // the river's bed
export const WATER = -0.85;  // the river's surface
export const POOL = -4.8;    // shallow water on the aqueduct's floor (only to look at: ankle deep)

// A box by its corners: [x, z, width, depth, height, look, bottom], as in layout.js.
const B = (x0, z0, x1, z1, h, look, bottom = 0) => [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h, look, bottom];

// Where the ground is lower, [x0, z0, x1, z1, its floor]: the river (BED) and the aqueduct (FLOOR). East half.
const HOLES_HALF = [
  [80, 60, 105, 86, BED], [70, 62, 80, 68, BED], [64, -20, 70, 68, BED], [50, -20, 64, -14, BED], // the waterfall's pool, the river
  [42, -28, 50, -12, FLOOR],   // the sinkhole the river falls into
  [46, -62, 50, -28, FLOOR],   // from it south to the east cistern
  [46, -80, 60, -62, FLOOR],   // the east cistern
  [60, -73, 96, -68, FLOOR], [96, -73, 100, -56, FLOOR], // east to the stairs by the base
  [20, -73, 46, -68, FLOOR],   // west to the great cistern
  [16, -60, 20, -44, FLOOR], [12, -44, 26, -32, FLOOR], [16, -32, 20, -12, FLOOR], // north: the root chamber under the plaza
  [14, -12, 24, -2, FLOOR], [16, -2, 20, 9.5, FLOOR], [20, 6, 32, 9.5, FLOOR],       // a room under the court, up into the temple
];
const HOLES_CENTRE = [[-20, -80, 20, -60, FLOOR]]; // the great cistern, open to the sky
const mirrorHole = ([x0, z0, x1, z1, b]) => [-x1, z0, -x0, z1, b];
const onPaper = ([x, z, ...rest]) => [x, -z, ...rest]; // paper to world: north is -z
export const HOLES = [...HOLES_CENTRE, ...HOLES_HALF, ...HOLES_HALF.map(mirrorHole)].map(([x0, z0, x1, z1, b]) => [x0, -z1, x1, -z0, b]);
export const CHANNELS = HOLES.filter(h => h[4] === BED).map(([x0, z0, x1, z1]) => [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0]); // the water
export const TUNNELS = HOLES.filter(h => h[4] === FLOOR); // for the minimap

const HALF = [
  // ---- the edge, and the cliffs that close the base strip in ----
  B(130, -100, 131, 100, 14, 'cliff', FLOOR), B(105, -8, 130, 100, 14, 'cliff'), B(105, -100, 130, -52, 14, 'cliff'),
  // ---- the base: a front wall with three exits (z -48..-44, -32..-28, -16..-12), porches outside them, and inside an
  // inner wall whose two ways through (z -40..-36, -24..-20) are 4 m long channels: no line from an exit fits through ----
  B(105, -52, 106, -48, 7, 'basewall'), B(105, -44, 106, -32, 7, 'basewall'), B(105, -28, 106, -16, 7, 'basewall'), B(105, -12, 106, -8, 7, 'basewall'),
  B(110, -52, 111, -40, 5, 'basewall'), B(110, -36, 111, -24, 5, 'basewall'), B(110, -20, 111, -8, 5, 'basewall'),
  B(111, -41, 115, -40, 5, 'basewall'), B(111, -36, 115, -35, 5, 'basewall'), B(111, -25, 115, -24, 5, 'basewall'), B(111, -20, 115, -19, 5, 'basewall'),
  B(100, -20, 101, -8, 5, 'ruin'), B(100, -36, 101, -24, 5, 'ruin'), B(100, -52, 101, -40, 5, 'ruin'),
  B(127, -36, 130, -24, 4.5, 'hut'), B(113, -45, 114.3, -43.7, 1.3, 'crate'), B(113, -16.3, 114.3, -15, 1.3, 'crate'),

  // ---- the temple (x -34..34, z -14..44) ----
  // outer walls: the south one with the main gate (x -4..4), the east one with two gates (z -6..-2, 32..36), the north
  B(4, -14.5, 34.5, -13.5, 7, 'temple'),
  B(33.5, -13.5, 34.5, -6, 7, 'temple'), B(33.5, -2, 34.5, 3.5, 7, 'temple'), B(33.5, 3.5, 34.5, 26.5, 8.5, 'temple'), B(33.5, 26.5, 34.5, 32, 7, 'temple'), B(33.5, 36, 34.5, 44.5, 7, 'temple'),
  B(33.5, -6, 34.5, -2, 3, 'lintel', 4), B(33.5, 32, 34.5, 36, 3, 'lintel', 4),
  B(12, 43.5, 33.5, 44.5, 7, 'temple'), B(3, 43.5, 12, 44.5, 3, 'temple', 4),
  // the hall behind the gate: its east wall with a door to the south-east court, pillars
  B(11, -13.5, 12, -8, 8, 'temple'), B(11, -4, 12, 3.5, 8, 'temple'), B(11, -8, 12, -4, 4, 'lintel', 4),
  B(4.7, -10.8, 6.3, -9.2, 8, 'pillar'), B(4.7, -0.8, 6.3, 0.8, 8, 'pillar'),
  // the skull chamber (x -11..11, z 4.5..26): its south wall (door x -3..3), east wall (door z 12..16), north wall over
  // the terrace (door x -3..3, 4 m up, onto the gallery); pillars, a low block, the gallery's posts and rail
  B(3, 3.5, 11, 4.5, 11, 'temple'), B(11, 3.5, 12, 12, 11, 'temple'), B(11, 16, 12, 27, 11, 'temple'), B(11, 12, 12, 16, 7, 'lintel', 4),
  B(3, 26, 11, 27, 7, 'temple', 4),
  B(5.2, 7.2, 6.8, 8.8, 11, 'pillar'), B(5.2, 17.2, 6.8, 18.8, 11, 'pillar'), B(7.6, 12.5, 8.8, 15.5, 1.2, 'block'),
  B(5.7, 21.6, 6.3, 22.2, 3.6, 'post'), B(2.5, 22, 11, 22.3, 1, 'rail', 4),
  // the rooms east of the chamber: E1 (z 4.5..16.5, the stairs down to the aqueduct), E2 (z 17.5..25.5); their roof
  B(12, 3.5, 13, 4.5, 8.5, 'temple'), B(17, 3.5, 33.5, 4.5, 8.5, 'temple'), B(13, 3.5, 17, 4.5, 4.5, 'lintel', 4),
  B(12, 16.5, 26, 17.5, 8.5, 'temple'), B(30, 16.5, 33.5, 17.5, 8.5, 'temple'), B(26, 16.5, 30, 17.5, 4.5, 'lintel', 4),
  B(12, 25.5, 15, 26.5, 8.5, 'temple'), B(19, 25.5, 33.5, 26.5, 8.5, 'temple'), B(15, 25.5, 19, 26.5, 4.5, 'lintel', 4),
  B(12, 3.5, 34.5, 26.5, 1, 'roof', 8.5),
  B(22, 9.5, 32, 9.8, 1, 'rail'), B(28, 12, 29.3, 13.3, 1.3, 'crate'), B(20, 20, 21.3, 21.3, 2.6, 'crate'), B(28.4, 21, 29.6, 22.2, 8.5, 'pillar'),
  // the south-east court (open): broken pillars, a ruined wall, crates
  B(17, -9, 18.2, -7.8, 2.4, 'pillar'), B(27.4, -1.6, 28.6, -0.4, 3.5, 'pillar'), B(22, -10, 23, -5, 2.6, 'ruin'), B(29, -11, 30.3, -9.7, 2.6, 'crate'),
  // the north-east court (open): stairs up to the terrace, a pillar, a ruined wall
  B(27, 40, 28.2, 41.2, 3, 'pillar'), B(24, 28.5, 30, 29.5, 2.4, 'ruin'),
  // the terrace behind the chamber (4 m up): low blocks; the stone bridge's pillars
  B(5, 33, 8, 34, 1.2, 'block', 4), B(8, 39, 9, 42, 1.2, 'block', 4), B(2, 50.5, 3, 51.5, 3.5, 'pillar'),

  // ---- the tree fort (north): decks 6 m up round giant trunks, rope bridges between them, treehouses ----
  B(3, 72, 8, 84, 0.5, 'deck', 5.5), B(5.5, 85, 6, 90, 3, 'plank', 6), B(1.5, 85, 5.5, 85.5, 3, 'plank', 6), // round the great tree; its treehouse
  B(8, 77, 24, 79, 0.3, 'rope', 5.7),
  B(28, 72, 32, 76, 16, 'trunk'), B(24, 66, 36, 82, 0.5, 'deck', 5.5),     // the second tree, and its treehouse
  B(31, 81.5, 36, 82, 3, 'plank', 6), B(31, 78, 31.5, 81.5, 3, 'plank', 6), B(35.5, 78, 36, 81.5, 3, 'plank', 6),
  B(31.5, 78, 32.5, 78.5, 3, 'plank', 6), B(34.5, 78, 35.5, 78.5, 3, 'plank', 6), B(30.8, 77.8, 36.2, 82.2, 0.4, 'thatch', 9),
  B(36, 66, 44, 68, 0.3, 'rope', 5.7),
  B(48, 60, 52, 64, 16, 'trunk'), B(44, 56, 56, 68, 0.5, 'deck', 5.5),     // the third, over the cave block's north end
  B(50, 68, 52, 78, 0.3, 'rope', 5.7), B(50, 50, 52, 56, 0.3, 'rope', 5.7),
  B(53, 83, 57, 87, 16, 'trunk'), B(48, 78, 62, 92, 0.5, 'deck', 5.5),     // the fourth, in the north-east corner
  // on the ground under them: more trunks, ruins, rocks
  B(12, 80, 14.5, 82.5, 14, 'trunk'), B(38, 92, 40.5, 94.5, 14, 'trunk'), B(70, 52, 72.5, 54.5, 14, 'trunk'),
  B(10, 50, 16, 51, 2.6, 'ruin'), B(36, 48, 37, 56, 2.6, 'ruin'), B(14, 60, 15, 66, 2.6, 'ruin'), B(40, 74, 41, 82, 2.6, 'ruin'), B(20, 92, 26, 93, 2.6, 'ruin'),
  B(42, 88, 45, 90.5, 1.8, 'rock'), B(18, 72, 20.5, 74, 1.6, 'rock'), B(64, 72, 67, 74, 1.8, 'rock'),

  // ---- the waterfall caves: two rock blocks 6 m tall with tunnels through them and walkable tops ----
  // west block (x 40..64, z 14..50): tunnels east-west (z 28..32) and north-south (x 50..54), a chamber where they cross
  B(40, 14, 50, 24, 6, 'cave'), B(40, 24, 46, 28, 6, 'cave'), B(54, 14, 64, 24, 6, 'cave'), B(58, 24, 64, 28, 6, 'cave'),
  B(40, 36, 50, 50, 6, 'cave'), B(40, 32, 46, 36, 6, 'cave'), B(54, 36, 64, 50, 6, 'cave'), B(58, 32, 64, 36, 6, 'cave'),
  B(50, 36, 54, 50, 1.5, 'caveroof', 4.5), B(50, 14, 54, 24, 1.5, 'caveroof', 4.5), B(40, 28, 46, 32, 1.5, 'caveroof', 4.5), B(58, 28, 64, 32, 1.5, 'caveroof', 4.5),
  B(46, 24, 58, 28, 1.5, 'caveroof', 4.5), B(46, 32, 58, 36, 1.5, 'caveroof', 4.5), B(46, 28, 50, 32, 1.5, 'caveroof', 4.5), B(54, 28, 58, 32, 1.5, 'caveroof', 4.5),
  B(47.5, 33.5, 48.5, 34.5, 4.5, 'pillar'), B(55.5, 25.5, 56.5, 26.5, 4.5, 'pillar'),
  B(42, 18, 44.5, 20, 2, 'rock', 6), B(60, 44, 62.5, 46, 2, 'rock', 6),
  // east block (x 76..105, z 6..44): a chamber (x 82..94, z 16..30) with tunnels south, west and north
  B(76, 6, 84, 16, 6, 'cave'), B(76, 16, 82, 20, 6, 'cave'), B(76, 24, 82, 44, 6, 'cave'), B(82, 30, 86, 44, 6, 'cave'),
  B(90, 30, 105, 44, 6, 'cave'), B(94, 16, 105, 30, 6, 'cave'), B(88, 6, 105, 16, 6, 'cave'),
  B(84, 6, 88, 16, 1.5, 'caveroof', 4.5), B(76, 20, 82, 24, 1.5, 'caveroof', 4.5), B(86, 30, 90, 44, 1.5, 'caveroof', 4.5),
  B(82, 16, 94, 21, 1.5, 'caveroof', 4.5), B(82, 25, 94, 30, 1.5, 'caveroof', 4.5), B(82, 21, 86, 25, 1.5, 'caveroof', 4.5), B(90, 21, 94, 25, 1.5, 'caveroof', 4.5),
  B(84, 27, 85, 28, 4.5, 'pillar'), B(91, 18, 92, 19, 4.5, 'pillar'),
  B(96, 34, 99, 37, 2.5, 'rock', 6), B(80, 10, 82.5, 12, 2, 'rock', 6),
  B(64, 38, 76, 40, 0.3, 'rope', 5.7),                                     // from top to top, over the river
  // the river's bridges (flat, at the banks' height) and stepping stones in the pool
  B(64, 28, 70, 32, 0.3, 'plank', -0.3), B(64, 0, 70, 4, 0.3, 'plank', -0.3), B(74, 61, 76, 69, 0.3, 'plank', -0.3),
  B(87.3, 69.3, 88.7, 70.7, 0.7, 'stone', BED), B(94.3, 75.3, 95.7, 76.7, 0.7, 'stone', BED),
  B(90, 50, 93, 52.5, 1.8, 'rock'), B(78, 90, 84, 91, 2.6, 'ruin'), B(98, 92, 100.5, 94.5, 1.8, 'rock'),
  // between the temple, the caves and the base
  B(38, 4, 39, 10, 2.6, 'ruin'), B(46, -6, 52, -5, 2.6, 'ruin'), B(56, 6, 59, 8.5, 1.8, 'rock'), B(36, -10, 37.3, -8.7, 1.3, 'crate'), B(54, -1, 56.5, 1.5, 12, 'trunk'),
  B(74, -6, 75, 2, 2.6, 'ruin'), B(84, -2, 90, -1, 2.6, 'ruin'), B(96, 0, 98.5, 2.5, 1.8, 'rock'), B(80, -12, 81.3, -10.7, 1.3, 'crate'),

  // ---- the ruined outpost south of the caves: two rooms, a lookout with stairs, barricades ----
  B(80, -18.5, 84, -17.5, 4, 'ruin'), B(88, -18.5, 92, -17.5, 4, 'ruin'), B(91.5, -30, 92.5, -26, 4, 'ruin'), B(91.5, -22, 92.5, -18.5, 4, 'ruin'),
  B(80, -30.5, 85, -29.5, 4, 'ruin'), B(89, -30.5, 92.5, -29.5, 4, 'ruin'), B(79.5, -29.5, 80.5, -25, 4, 'ruin'), B(79.5, -21, 80.5, -18.5, 4, 'ruin'),
  B(66, -34.5, 70, -33.5, 4, 'ruin'), B(74, -34.5, 78.5, -33.5, 4, 'ruin'), B(65.5, -46, 66.5, -42, 4, 'ruin'), B(65.5, -38, 66.5, -34.5, 4, 'ruin'),
  B(66, -46.5, 78.5, -45.5, 4, 'ruin'), B(77.5, -45.5, 78.5, -42, 4, 'ruin'), B(77.5, -38, 78.5, -34.5, 4, 'ruin'),
  B(84, -42, 88, -38, 4, 'tower'), B(84, -38.3, 88, -38, 1, 'rail', 4),
  B(72, -26, 76, -25.4, 1.3, 'barricade'), B(95, -40, 95.6, -36, 1.3, 'barricade'), B(84, -26, 85.3, -24.7, 1.3, 'crate'),

  // ---- south: the plaza before the temple's gate, the great cistern's arches, the jungle round the aqueduct ----
  B(8, -30, 9, -24, 2.6, 'ruin'), B(4, -40, 10, -39, 2.6, 'ruin'), B(13, -28, 14.6, -26.4, 5, 'pillar'), B(28, -24, 31, -21.5, 1.8, 'rock'),
  B(30, -38, 31, -30, 3, 'ruin'), B(12, -52, 18, -51, 2.6, 'ruin'), B(22, -52, 23.6, -50.4, 3.5, 'pillar'), B(4, -50, 5.3, -48.7, 1.3, 'crate'),
  B(26, -46, 28, -44, 12, 'trunk'), B(6, -18.5, 7.6, -16.9, 10, 'trunk'),
  B(10, -80, 14, -60, 1, 'arch', -1), B(11, -71, 13, -69, 4, 'pillar', FLOOR),   // an arch over the great cistern, on a pillar
  B(4, -78, 5.3, -76.7, 1.3, 'crate', FLOOR), B(16, -66, 17, -62, 1.5, 'block', FLOOR),
  B(10, -90, 11, -82, 2.6, 'ruin'), B(26, -88, 32, -87, 2.6, 'ruin'), B(38, -94, 41, -91.5, 1.8, 'rock'), B(40, -56, 41, -48, 2.6, 'ruin'),
  B(56, -90, 62, -89, 2.6, 'ruin'), B(70, -84, 73, -81.5, 1.8, 'rock'), B(82, -92, 83, -84, 2.6, 'ruin'), B(64, -56, 70, -55, 2.6, 'ruin'),
  B(88, -64, 90.5, -61.5, 1.8, 'rock'), B(76, -62, 77, -56, 2.6, 'ruin'), B(48, -94, 50, -92, 12, 'trunk'), B(92, -88, 94, -86, 12, 'trunk'), B(60, -46, 62, -44, 12, 'trunk'),
  // the aqueduct's roof over its tunnels (the ground's top, 0.6 m thick), and what stands in its rooms
  B(46, -62, 50, -28, 0.6, 'slab', -0.6), B(46, -80, 60, -73, 0.6, 'slab', -0.6), B(46, -69, 60, -62, 0.6, 'slab', -0.6), B(46, -73, 51, -69, 0.6, 'slab', -0.6), B(55, -73, 60, -69, 0.6, 'slab', -0.6),
  B(60, -73, 96, -68, 0.6, 'slab', -0.6), B(20, -73, 46, -68, 0.6, 'slab', -0.6), B(16, -60, 20, -44, 0.6, 'slab', -0.6), B(12, -44, 23, -32, 0.6, 'slab', -0.6),
  B(16, -32, 20, -12, 0.6, 'slab', -0.6), B(14, -12, 24, -2, 0.6, 'slab', -0.6), B(16, -2, 20, 9.5, 0.6, 'slab', -0.6),
  B(50, -66, 51, -65, 4.4, 'pillar', FLOOR), B(55, -77, 56, -76, 4.4, 'pillar', FLOOR), B(15, -40, 16, -39, 4.4, 'pillar', FLOOR),

  // ---- more cover where it was open ----
  // round the waterfall's pool: boulders, trunks, a ruined wall; rocks in the pool and the river
  B(72, 76, 76, 80, 3, 'rock'), B(86, 88, 90, 91, 3, 'rock'), B(100, 52, 104, 56, 3.5, 'rock'), B(102, 88, 105, 92, 4, 'rock'), B(80, 46, 84, 47, 2.6, 'ruin'), B(70, 84, 71, 92, 2.6, 'ruin'),
  B(76, 88, 78.5, 90.5, 14, 'trunk'), B(96, 46, 98.5, 48.5, 14, 'trunk'), B(84, 54, 86.5, 56.5, 14, 'trunk'),
  B(90, 64, 92.5, 66.5, 2.8, 'rock', BED), B(98, 80, 100.5, 82.5, 2.8, 'rock', BED),
  B(64.5, 20, 66.5, 22, 2.8, 'rock', BED), B(67.5, 44, 69.5, 46, 2.8, 'rock', BED), B(66, 56, 68, 58, 2.8, 'rock', BED), B(67.5, -8, 69.5, -6, 2.8, 'rock', BED),
  // under the tree fort
  B(22, 84, 23, 90, 2.6, 'ruin'), B(46, 96, 52, 97, 2.6, 'ruin'), B(4, 58, 9, 59, 2.6, 'ruin'), B(8, 94, 10.5, 96.5, 1.8, 'rock'), B(30, 58, 32.5, 60.5, 1.8, 'rock'), B(60, 96, 62.5, 98.5, 1.8, 'rock'),
  B(18, 54, 20.5, 56.5, 14, 'trunk'), B(66, 86, 68.5, 88.5, 14, 'trunk'),
  // the south: behind the great cistern, round the east cistern, by the base's stairs down; in the great cistern
  B(18, -96, 19, -88, 2.6, 'ruin'), B(36, -84, 38.5, -81.5, 1.8, 'rock'), B(50, -84, 51, -76, 2.6, 'ruin'), B(76, -96, 82, -95, 2.6, 'ruin'), B(40, -66, 41, -60, 2.6, 'ruin'),
  B(88, -76, 91, -73.5, 1.8, 'rock'), B(30, -64, 33, -61.5, 1.8, 'rock'), B(66, -78, 69, -75.5, 1.8, 'rock'), B(101, -66, 104, -63, 2, 'rock'),
  B(22, -84, 24.5, -81.5, 14, 'trunk'), B(66, -94, 68.5, -91.5, 14, 'trunk'), B(78, -66, 80.5, -63.5, 14, 'trunk'),
  B(5, -66, 6, -62, 1.5, 'block', FLOOR), B(8, -78, 9, -74, 2.6, 'ruin', FLOOR),
  // the plaza
  B(18, -20, 22, -19, 1.2, 'block'), B(26, -34, 27.6, -32.4, 4, 'pillar'),
];
const CENTRE = [
  B(-131, 100, 131, 101, 14, 'cliff', FLOOR), B(-131, -101, 131, -100, 14, 'cliff', FLOOR),
  // the temple: the gate's lintel, the hall's roof and its statue, the chamber's door lintels, roof and dais, the
  // gallery, the terrace, the stone bridge to the tree fort
  B(-4, -14.5, 4, -13.5, 3, 'lintel', 5), B(-12, -14.5, 12, 4.5, 1, 'roof', 8), B(-1.5, -6.5, 1.5, -3.5, 2.4, 'statue'),
  B(-3, 3.5, 3, 4.5, 7, 'lintel', 4), B(-12, 3.5, 12, 27, 1, 'roof', 11), B(-2.5, 11.5, 2.5, 16.5, 0.3, 'dais'),
  B(-11, 22, 11, 26, 0.4, 'deck', 3.6), B(-3, 26, 3, 27, 3, 'lintel', 8), B(-12, 26, 12, 44, 4, 'terrace'),
  B(-3, 44, 3, 58, 0.5, 'stonebridge', 3.5),
  // the tree fort's great tree: its trunk, decks south and north of it, the north one's treehouse
  B(-3, 75, 3, 81, 20, 'trunk'), B(-8, 64, 8, 72, 0.5, 'deck', 5.5), B(-8, 84, 8, 90, 0.5, 'deck', 5.5),
  B(-6, 89.5, 6, 90, 3, 'plank', 6), B(-6.3, 84.7, 6.3, 90.3, 0.4, 'thatch', 9),
  // the plaza's statue, a low wall in the great cistern
  B(-1.5, -36, 1.5, -33, 3, 'statue'), B(-6, -76.5, 6, -75.5, 1.4, 'block', FLOOR), B(-8, -92, 8, -91, 2.6, 'ruin'),
];

// The ground: the whole map from FLOOR up to 0, less the holes, cut into as few boxes as a sweep across x gives.
function ground(holes, x0, x1, z0, z1) {
  const xs = [...new Set([x0, x1, ...holes.flatMap(h => [h[0], h[2]])])].sort((a, b) => a - b), out = [];
  let open = new Map(); // a run of ground along z, "z0,z1,top", to where it started along x
  const close = (k, from, to) => { const [c, d, top] = k.split(',').map(Number); out.push(B(from, c, to, d, top - FLOOR, 'land', FLOOR)); };
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1], mid = (a + b) / 2, cut = holes.filter(h => h[0] < mid && mid < h[2]);
    const zs = [...new Set([z0, z1, ...cut.flatMap(h => [h[1], h[3]])])].sort((p, q) => p - q), runs = [];
    for (let j = 0; j + 1 < zs.length; j++) {
      const n = (zs[j] + zs[j + 1]) / 2, top = Math.min(0, ...cut.filter(h => h[1] < n && n < h[3]).map(h => h[4]));
      const last = runs[runs.length - 1];
      if (top <= FLOOR) continue;
      if (last && last[1] === zs[j] && last[2] === top) last[1] = zs[j + 1]; else runs.push([zs[j], zs[j + 1], top]);
    }
    const next = new Map();
    for (const r of runs) { const k = r.join(','); next.set(k, open.get(k) ?? a); }
    for (const [k, from] of open) if (!next.has(k)) close(k, from, a);
    open = next;
  }
  for (const [k, from] of open) close(k, from, x1);
  return out;
}

// Ramps and stairs: [where the top edge is, where the foot is, across, width, axis (the way they climb), height, bottom].
const SLOPES_HALF = [
  [32, 20, 7.75, 3.5, 'x', 5, FLOOR],        // down to the aqueduct, in the temple's east room
  [12, 22, 35, 4, 'x', 4],                   // the north-east court up to the terrace
  [66, 52, 26, 3, 'z', DECK], [78, 64, 60, 3, 'z', DECK], // the tree fort's stairs
  [14, 0, 44, 3, 'z', DECK], [6, -8, 93.5, 3, 'z', DECK], // up onto the cave blocks
  [-12, -24, 43.75, 3.5, 'z', 5, FLOOR],     // down into the sinkhole
  [-56, -68, 98, 4, 'z', 5, FLOOR],          // down to the aqueduct by the base
  [-32, -44, 24.5, 3, 'z', 5, FLOOR],        // down into the root chamber
  [-42, -52, 86, 3, 'z', 4],                 // up the outpost's lookout
];
const SLOPES_CENTRE = [
  [64, 58, 0, 6, 'z', 2, 4],                 // from the stone bridge up to the great tree's deck
  [-60, -72, 0, 4, 'z', 5, FLOOR],           // down into the great cistern
];

const mirror = list => list.flatMap(([x, ...rest]) => (x ? [[x, ...rest], [-x, ...rest]] : [[x, ...rest]]));
const mirrorSlopes = list => list.flatMap(s => (s[4] === 'x' ? [s, [-s[0], -s[1], ...s.slice(2)]] : [s, [s[0], s[1], -s[2], ...s.slice(3)]]));
export const BOXES = [...ground(HOLES, -130, 130, -100, 100), ...[...CENTRE, ...mirror(HALF)].map(onPaper)];
export const SLOPES = [...mirrorSlopes(SLOPES_HALF), ...SLOPES_CENTRE].map(([top, foot, across, ...rest]) => (rest[1] === 'z' ? [-top, -foot, across, ...rest] : [top, foot, -across, ...rest]));

// Feet positions [x, z]: six in each base (its team's in team modes), six more on each side round the map for FFA.
export const SPAWN_SPOTS = mirror([[116, -38], [116, -30], [116, -22], [123, -38], [123, -30], [123, -22], [61, 10], [88, 23], [40, 64], [30, -45], [70, -66], [86, -6]]).map(onPaper);

// Skull Rush: on the dais in the middle of the skull chamber.
export const OBJECTIVE = [0, 0.3, -14];
