// Where the numbers of the engine's line stand (design 07): each at its edge's midpoint. Two edges can have one midpoint:
// two edges can cross there, or the line plays an edge again, as either player, after a cut took it off the board. The
// later number would hide the earlier one, so each then moves along its own edge, away from the other. Geometry only.
import type { Edge } from "#lib/engine/notation.ts";

type Point = readonly [number, number];
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const midpoint = ([x1, y1, x2, y2]: Edge): Point => [(x1 + x2) / 2, (y1 + y2) / 2];

/** How far a number moves from its edge's midpoint. Nearly all the crossings of the stored lines are of two edges of
 *  length 3.16 whose angle has the sine 0.6. The number's middle is then 0.39 from the other edge, which its disc (a
 *  radius of 0.3 and half an outline of 0.05) does not touch. On a shorter edge the number moves by SHARE of the half
 *  edge, so that it does not stand on the end. */
const STEP = 0.65, SHARE = 0.7;
/** From this distance on, a later disc (0.33 with its outline) leaves an earlier number's digit whole. For circles only:
 *  a threat has two edges at most, so its triangles meet no third number. */
const READABLE = 0.45;
/** The most numbers that take their places together: each has three places to try, so the ways grow threefold with each.
 *  Two edges that cross have five places, so of more numbers on them some hide in any way. */
const TOGETHER = 5;

/** The two ends that a number can move to along its edge, the upper left one first (y goes up), then its midpoint. */
function placesOn(edge: Edge): Point[] {
  const [x, y] = midpoint(edge), [, , x2, y2] = edge, half = Math.hypot(x2 - x, y2 - y);
  const share = Math.min(STEP / half, SHARE), dx = share * (x2 - x), dy = share * (y2 - y);
  const forward = dx - dy < 0 || (dx === dy && dx < 0) ? 1 : -1;
  return [[x + forward * dx, y + forward * dy], [x - forward * dx, y - forward * dy], [x, y]];
}

/** Each way to take one of each list, the first list's choice changing last. */
const choices = <T>(lists: T[][]): T[][] =>
  lists.reduce<T[][]>((all, list) => all.flatMap(way => list.map(one => [...way, one])), [[]]);

/** The place of each number of a line, in the board's coordinates. Numbers whose midpoints are `meet` apart or less move
 *  along their own edges, to the places that leave the most room between them and round them: 0 for circles, which hide
 *  each other only on one midpoint. A number stays on its midpoint where both ends are too near a third number. The room
 *  counts the line's numbers up to the later one of the pair, so an edge that the board draws next moves neither, unless
 *  its number would hide one of the two where it stands. */
export function numberPlaces(edges: readonly Edge[], meet = 0): Point[] {
  const mids = edges.map(midpoint), places = [...mids];
  const moved = new Set<number>();
  for (const [i, mid] of mids.entries()) {
    if (moved.has(i)) continue;
    const group = [...mids.keys()].filter(k => !moved.has(k) && distance(mid, mids[k]) <= meet).slice(0, TOGETHER);
    if (group.length < 2) continue;
    const others = (end?: number) => places.slice(0, end).filter((_, k) => !group.includes(k));
    const all = others(), earlier = others(group.at(-1));
    const nearest = (p: Point, of: Point[]) => Math.min(...of.map(o => distance(p, o)));
    const options = group.map(k => placesOn(edges[k])
      .map(at => ({ at, toAll: nearest(at, all), toEarlier: nearest(at, earlier) })));
    const ways = choices(options).map(way => {
      const between = Math.min(...way.map((p, k) => nearest(p.at, way.slice(0, k).map(o => o.at))));
      const readable = Math.min(READABLE, between, ...way.map(p => p.toAll));
      return { way, readable, room: Math.min(between, ...way.map(p => p.toEarlier)) };
    });
    const { way } = ways.reduce((a, b) => {
      const more = b.readable - a.readable;
      return more > 1e-9 || (more > -1e-9 && b.room > a.room + 1e-9) ? b : a;
    });
    for (const [n, k] of group.entries()) { places[k] = way[n].at; moved.add(k); }
  }
  return places;
}
