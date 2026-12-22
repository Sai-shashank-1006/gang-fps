// The maps' layouts by name (rules.js: MAPS has their sizes and bases). Plain numbers, read by the game and the server.
import * as fortress from './layout.js';
import * as jungle from './jungle.js';
import * as canopy from './canopy.js';

export const LAYOUTS = { fortress, jungle, canopy };
export const layoutOf = map => LAYOUTS[map] ?? fortress;

// The height of the ground under (x, z) on map `map` that something falling from height y lands on: the highest box
// top or ramp there that is not above y (half a metre of slack for feet that sink a little), or the map's floor.
export function groundBelow(map, x, y, z) {
  const { BOXES, SLOPES, DECK, FLOOR = 0 } = layoutOf(map);
  let best = FLOOR;
  for (const [bx, bz, w, d, h, , bottom = 0] of BOXES) {
    const top = bottom + h;
    if (top > best && top <= y + 0.5 && Math.abs(x - bx) <= w / 2 && Math.abs(z - bz) <= d / 2) best = top;
  }
  for (const [top, foot, across, w, axis = 'x', h = DECK, bottom = 0] of SLOPES) {
    const along = axis === 'x' ? x : z, side = axis === 'x' ? z : x;
    if (Math.abs(side - across) > w / 2 || (along - top) * (along - foot) > 0) continue; // not between its two edges
    const at = bottom + h * (foot - along) / (foot - top);
    if (at > best && at <= y + 0.5) best = at;
  }
  return best;
}
