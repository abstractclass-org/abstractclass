// Where the numbers of the engine's line stand (design 07): each at its edge's midpoint. Two edges can have one midpoint:
// a player's edges can cross there, or the line plays an edge again after the enemy cut it. The later number would hide
// the earlier one, so each then moves along its own edge, away from the other. Geometry only.
import type { Edge } from "#lib/engine/notation.ts";

type Point = readonly [number, number];
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** How far a number moves from its edge's midpoint. Nearly all the crossings of the stored lines are of two edges of
 *  length 3.16 whose angle has the sine 0.6. The number's middle is then 0.39 from the other edge, which its disc (a
 *  radius of 0.3 and half an outline of 0.05) does not touch. On a shorter edge the number moves by SHARE of the half
 *  edge, so that it does not stand on the end. */
const STEP = 0.65, SHARE = 0.7;

/** The two ends that a number can move to along its edge, the upper left one first (y goes up), then its midpoint. */
function placesOn([x1, y1, x2, y2]: Edge): Point[] {
  const x = (x1 + x2) / 2, y = (y1 + y2) / 2, half = Math.hypot(x2 - x1, y2 - y1) / 2;
  const step = Math.min(STEP, SHARE * half) / half, dx = step * (x2 - x), dy = step * (y2 - y);
  const forward = dx - dy < 0 || (dx === dy && dx < 0) ? 1 : -1;
  return [[x + forward * dx, y + forward * dy], [x - forward * dx, y - forward * dy], [x, y]];
}

/** Each way to take one of each list, the first list's choice changing last. */
const choices = <T>(lists: T[][]): T[][] =>
  lists.reduce<T[][]>((all, list) => all.flatMap(way => list.map(one => [...way, one])), [[]]);

/** The place of each number of a line, in the board's coordinates. Numbers whose midpoints are `meet` apart or less move
 *  along their own edges, to the places that leave the most room between them and round them: 0 for circles, which hide
 *  each other only on one midpoint. A number stays on its midpoint where both ends are too near a third number. The room
 *  counts the line's numbers up to the later one of the pair, so the edges that the board draws next move neither. */
export function numberPlaces(edges: readonly Edge[], meet = 0): Point[] {
  const mids = edges.map(([x1, y1, x2, y2]): Point => [(x1 + x2) / 2, (y1 + y2) / 2]), places = [...mids];
  const moved = new Set<number>();
  for (const [i, mid] of mids.entries()) {
    const group = [...mids.keys()].filter(k => !moved.has(k) && distance(mid, mids[k]) <= meet);
    if (moved.has(i) || group.length < 2) continue;
    const others = places.slice(0, group.at(-1)!).filter((_, k) => !group.includes(k));
    const room = (way: Point[]) =>
      Math.min(...way.flatMap((p, k) => [...others, ...way.slice(0, k)].map(o => distance(p, o))));
    const best = choices(group.map(k => placesOn(edges[k]))).reduce((a, b) => (room(b) > room(a) + 1e-9 ? b : a));
    for (const [n, k] of group.entries()) { places[k] = best[n]; moved.add(k); }
  }
  return places;
}
