// Checks where marks of one place stand (stack.ts): a line's numbers on the field and in the hands, and a turn's labels
// in the hands. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { center, hexAt, sameHex, TOUCHING, type Hex } from "./hex.ts";
import { DISC, discAt, HEX_ROOM, NUMBER_MIN, numberPlaces, stackY, type NumberPlace, type Sight } from "./stack.ts";
import { toArea, toPlane } from "./view.ts";

const same = (a: string, b: string) => a === b;
const heights = (places: string, way: "down" | "up") => [...places].map((_, i) => stackY([...places], i, same, 10, 2, way));

test("a mark alone on its place stands at its own height, either way", () => {
  for (const way of ["down", "up"] as const) assert.deepEqual(heights("abc", way), [10, 10, 10]);
});

test("the marks of one place stand one above the other, the earliest highest", () => {
  // Down: the first keeps its height. Up: the last does. The marks between them, of other places, count for nothing.
  assert.deepEqual(heights("abca", "down"), [10, 10, 10, 12]);
  assert.deepEqual(heights("abca", "up"), [8, 10, 10, 10]);
  assert.deepEqual(heights("aaba", "down"), [10, 12, 10, 14]);
  assert.deepEqual(heights("aaba", "up"), [6, 8, 10, 10]);
});

/** The discs of a line's placements with the anchor hexes `anchors`: an edit has none. */
const discs = (anchors: (Hex | null)[]) => anchors.flatMap((at, i) => (at ? [{ at, disc: discAt(anchors, i)! }] : []));
/** No disc of `all` touches or covers another, their outlines too. */
function assertApart(all: ReturnType<typeof discs>) {
  const apart = ([ax, ay]: readonly number[], [bx, by]: readonly number[]) => Math.hypot(ax - bx, ay - by);
  const least = 2 * DISC.r + DISC.outline - 1e-9;
  all.forEach((a, i) => all.slice(i + 1).forEach(b => assert(apart(a.disc, b.disc) >= least, `${a.disc} and ${b.disc}`)));
}
/** The stored line after move 86 of the seed12 game: its moves 1 and 5 are on -6,5. */
const STORED: Hex[] = [[-6, 5], [-8, 7], [-4, 5], [-6, 4], [-6, 5]];

test("a placement alone on its anchor hex has its number at the hex's upper right corner", () => {
  const line: (Hex | null)[] = [[0, 0], null, [3, -2], [1, 0]];
  for (const { at, disc } of discs(line)) assert.deepEqual(disc, [center(at)[0] + 0.6, center(at)[1] - 0.52]);
  assert.equal(discAt(line, 1), null, "an edit has no number on the field");
});

test("two numbers of one anchor hex both stand on it, the earlier one above, and cover no number", () => {
  // Made up: a hex and the six round it, each with a number, then each of the seven a second one
  const seven: Hex[] = [[0, 0], ...TOUCHING];
  for (const anchors of [STORED, [...seven, ...seven]]) {
    const all = discs(anchors);
    for (const { at, disc } of all) assert.deepEqual(hexAt(...disc), at, "the number is on its own hex");
    assertApart(all);
  }
  const [first, , , , fifth] = discs(STORED);
  assert.equal(first.disc[0], fifth.disc[0]);
  assert(first.disc[1] < fifth.disc[1], "the earlier one is above");
});

test("a number keeps its place as more of the line is drawn", () => {
  for (let n = 1; n <= STORED.length; n++) assert.deepEqual(discs(STORED.slice(0, n)), discs(STORED).slice(0, n));
});

test("a third number of one anchor hex covers none, but stands on the lower right hex", () => {
  const all = discs([[0, 0], ...TOUCHING, [0, 0], [0, 0]]);
  assertApart(all);
  assert.deepEqual(all.slice(-2).map(({ disc }) => hexAt(...disc)), [[0, 0], [0, 1]]);
});

/** The field of a page 1,376 pixels wide, with the hands' panel in a corner and the zoom's buttons, at `scale`. */
const wide = (scale: number, cx = 0, cy = 0): Sight => ({ view: { cx, cy, scale }, field: { width: 655, height: 688 },
  over: [{ x: 323, y: 6, width: 326, height: 230 }, { x: 551, y: 652, width: 98, height: 30 }] });
/** The same field with nothing over it. */
const bare = (scale: number): Sight => ({ ...wide(scale), over: [] });
/** The scales of the seed12 game's board after move 86, on that page and on a phone. */
const PAGE = 5.45, PHONE = 2.854;
const shown = (places: (NumberPlace | null)[]) => places.filter(p => p !== null);
/** No two numbers touch, each is at least NUMBER_MIN pixels wide, and no short line of one goes under another. */
function assertReadable(places: (NumberPlace | null)[], scale: number, lines = true) {
  const all = shown(places);
  all.forEach((a, i) => {
    assert(2 * a.r * scale >= NUMBER_MIN - 1e-9, `${i}: ${2 * a.r * scale} pixels`);
    all.forEach((b, j) => {
      if (i === j) return;
      assert(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r, `${i} and ${j} touch`);
      for (let t = 0; lines && b.from && t <= 1; t += 0.02) {
        const x = b.from[0] + t * (b.x - b.from[0]), y = b.from[1] + t * (b.y - b.from[1]);
        // An earlier number can stand on the hex of a later one: only the part off that hex counts
        if (i > j || Math.hypot(a.x - b.from[0], a.y - b.from[1]) >= a.r)
          assert(Math.hypot(a.x - x, a.y - y) >= a.r - 1e-6, `the line of ${j} goes under ${i}`);
      }
    });
  });
}

test("a number that is wide enough in its usual place stays there, to the pixel", () => {
  const line = [...STORED, null, [0, 0], [0, 0], [0, 0]] as (Hex | null)[], scale = NUMBER_MIN / 2 / DISC.r;
  // Also under the panel, and in a view that cuts it
  for (const sight of [bare(scale), bare(40), wide(scale), wide(30, 9, 9)])
    assert.deepEqual(numberPlaces(line, sight), line.map((_, i) => {
      const at = discAt(line, i);
      return at && { x: at[0], y: at[1], r: DISC.r, from: null };
    }));
});

test("where the hexes get smaller, a number grows on its hex, then stands beside it", () => {
  const line: Hex[] = [[0, 0], [1, 0], [0, 3]];
  const on = numberPlaces(line, bare(12.5)), beside = numberPlaces(line, bare(12.4));
  assert(shown(on).every((p, i) => !p.from && sameHexAt(p, line[i])), "on the hexes at 12.5 pixels a unit");
  assert(shown(beside).every((p, i) => p.from && !sameHexAt(p, line[i])), "beside them at 12.4");
  assertReadable(on, 12.5);
  assertReadable(beside, 12.4);
  // The short line starts at the middle of the number's own hex
  beside.forEach((p, i) => assert.deepEqual(p!.from, center(line[i])));
});
const sameHexAt = (p: NumberPlace, h: Hex) => sameHex(hexAt(p.x, p.y), h);

test("beside the hexes, no number touches another or stands on an anchor hex before it", () => {
  const seven: Hex[] = [[0, 0], ...TOUCHING];
  // Seven touching hexes with two numbers each leave the middle one no way out: its second number's line goes under one
  assertReadable(numberPlaces([...seven, ...seven], bare(12)), 12, false);
  for (const scale of [PHONE, PAGE, 9, 12]) for (const line of [STORED, seven, [...STORED, null, [-7, 7], [-6, 4]] as (Hex | null)[]]) {
    const places = numberPlaces(line, bare(scale));
    assertReadable(places, scale);
    places.forEach((p, i) => line.slice(0, i + 1).forEach(a => {
      if (p && a) assert(Math.hypot(p.x - center(a)[0], p.y - center(a)[1]) >= p.r + HEX_ROOM - 1e-9);
    }));
  }
});

test("a line's number keeps its place as more of the line is drawn, at each size", () => {
  const line: (Hex | null)[] = [...STORED, null, [-7, 7], [-5, 5], [-6, 4], [-8, 7]];
  for (const scale of [PHONE, PAGE, 9, 12, 13, 20]) for (const sight of [bare(scale), wide(scale, -4, 6)]) {
    const all = numberPlaces(line, sight);
    for (let n = 1; n < line.length; n++) assert.deepEqual(numberPlaces(line.slice(0, n), sight), all.slice(0, n));
  }
});

test("two numbers of one hex beside it have a line each, from the one dot", () => {
  const [first, , , , fifth] = numberPlaces(STORED, bare(PAGE));
  assert.deepEqual(first!.from, fifth!.from);
  assert.notDeepEqual([first!.x, first!.y], [fifth!.x, fifth!.y]);
  // On the hex, the later one stands below the earlier one, while both have room there
  const [a, , , , b] = numberPlaces(STORED, bare(14));
  assert(a!.from === null && b!.from === null && a!.x === b!.x && a!.y < b!.y);
});

test("a number whose hex shows stands where it shows whole", () => {
  // Hexes at the field's edges, and beside the panel and the zoom's buttons
  const at = ({ view, field }: Sight, px: number, py: number): Hex => hexAt(...toPlane(view, field, px, py));
  // At each of these scales the whole dot of each hex shows
  for (const scale of [PHONE, PAGE, 9, 13.2]) {
    const sight = wide(scale), spots = [[8, 8], [8, 680], [647, 400], [315, 100], [480, 245], [543, 665], [600, 643], [300, 8]];
    const line = spots.map(([x, y]) => at(sight, x, y));
    shown(numberPlaces(line, sight)).forEach((p, i) => {
      const [x, y] = toArea(sight.view, sight.field, p.x, p.y), r = p.r * scale;
      assert(x >= r && y >= r && x <= 655 - r && y <= 688 - r, `${spots[i]} at ${scale}: out of the field at ${x}, ${y}`);
      for (const o of sight.over) {
        const dx = Math.max(o.x - x, 0, x - o.x - o.width), dy = Math.max(o.y - y, 0, y - o.y - o.height);
        assert(Math.hypot(dx, dy) >= r - 1e-9, `${spots[i]} at ${scale}: covered at ${x}, ${y}`);
      }
    });
  }
  // A hex under the panel: its number stands as if no panel were there
  const under = wide(PAGE), hidden = [at(under, 480, 120)];
  assert.deepEqual(numberPlaces(hidden, under), numberPlaces(hidden, bare(PAGE)));
});

test("a hex of which only a part of the dot shows at the panel's edge gets no number across the panel", () => {
  // In the strip of 6 pixels between the field's top edge and the panel, 160 pixels from the panel's left side
  const hex: Hex = [0, 0], [x, y] = center(hex);
  const strip = (py: number, scale: number) => wide(scale, x - (483 - 655 / 2) / scale, y - (py - 688 / 2) / scale);
  const far = (sight: Sight) => {
    const [p] = numberPlaces([hex], sight);
    return Math.hypot(p!.x - x, p!.y - y) * sight.view.scale;
  };
  // The panel covers a part of the dot, then the field's edge cuts it: the number stands right beside its hex
  for (const [py, scale] of [[5, PAGE], [1, PAGE], [3, 12]])
    assert(far(strip(py, scale)) < 2 * NUMBER_MIN, `${py} at ${scale}`);
  // The whole dot shows: the number shows whole too, on the panel's other side
  assert(far(strip(3, PAGE)) > 160);
});

test("a long line finds a place for each number, and a full field makes them small", () => {
  // Made up: 120 placements, the most that a game has, in the field of a phone
  const phone: Sight = { view: { cx: 0, cy: 0, scale: PHONE }, field: { width: 343, height: 409 }, over: [] };
  const many = Array.from({ length: 120 }, (_, i): Hex => [(i * 7) % 23 - 11, (i * 5) % 19 - 9]);
  assertReadable(numberPlaces(many, phone), PHONE, false);
  // A field with room for about four numbers: the others are as small as before, in the usual place
  const tiny: Sight = { ...phone, field: { width: 40, height: 40 } }, places = shown(numberPlaces(many.map(() => [0, 0]), tiny));
  const small = places.filter(p => p.r === DISC.r);
  assert(small.length > 100 && small.every(p => p.from === null));
});
