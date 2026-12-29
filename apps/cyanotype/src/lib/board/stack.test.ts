// Checks where the board's marks stand (stack.ts): the marks of one place (a line's numbers on the field and in the hands,
// and a turn's labels in the hands), and the field's marks where its hexes are small (a line's numbers, the candidates'
// ranks and the quality labels). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { center, hexAt, sameHex, TOUCHING, type Hex } from "./hex.ts";
import { coversMark, DISC, discAt, HEX_ROOM, inMark, LABEL, LARGE_RANKS, labelAndRankMarks, MARK_MIN, markPlaces, notePlace,
         numberMarks, RANK_R, stackY, type MarkPlace, type ScreenMark, type Sight } from "./stack.ts";
import { toArea, toPlane, type Rect } from "./view.ts";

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
/** The places of the numbers of a line with the anchor hexes `anchors`. */
const numberPlaces = (anchors: readonly (Hex | null)[], sight: Sight) => markPlaces(numberMarks(anchors), sight);
/** The scales of the seed12 game's board after move 86, on that page and on a phone. */
const PAGE = 5.45, PHONE = 2.854;
const shown = (places: (MarkPlace | null)[]) => places.filter(p => p !== null);
/** No two numbers touch, each is at least MARK_MIN pixels wide, and no short line of one goes under another. */
function assertReadable(places: (MarkPlace | null)[], scale: number, lines = true) {
  const all = shown(places);
  all.forEach((a, i) => {
    assert(2 * a.r * scale >= MARK_MIN - 1e-9, `${i}: ${2 * a.r * scale} pixels`);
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
  const line = [...STORED, null, [0, 0], [0, 0], [0, 0]] as (Hex | null)[], scale = MARK_MIN / 2 / DISC.r;
  // Also under the panel
  for (const sight of [bare(scale), bare(40), wide(scale), wide(30, 0, 9)])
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
const sameHexAt = (p: MarkPlace, h: Hex) => sameHex(hexAt(p.x, p.y), h);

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
    assert(far(strip(py, scale)) < 2 * MARK_MIN, `${py} at ${scale}`);
  // The whole dot shows: the number shows whole too, on the panel's other side
  assert(far(strip(3, PAGE)) > 160);
});

test("a number that the field's edge would cut is held inside, beside a hex that is outside too", () => {
  /** The stored line of seed 12 after move 59, rank 3. The fit holds the position's cells, not the line's second hex. */
  const line: Hex[] = [[-45, -4], [-45, -9]], [page, phone] = both(-24.6817, -6, 5.48974, 2.87478, [6, 452]);
  const inside = (p: MarkPlace, { view, field }: Sight) => {
    const [x, y] = toArea(view, field, p.x, p.y), r = p.r * view.scale - 1e-6;
    return x >= r && y >= r && x <= field.width - r && y <= field.height - r;
  };
  for (const sight of [phone, page]) {
    const places = shown(numberPlaces(line, sight));
    assert(toArea(sight.view, sight.field, ...center(line[1]))[0] < 0, "the second move's hex is outside the field");
    assert(places.every(p => inside(p, sight)), JSON.stringify(places));
    assertReadable(places, sight.view.scale);
    assert.deepEqual(numberPlaces(line.slice(0, 1), sight), places.slice(0, 1), "the first number keeps its place");
    assert.deepEqual(places[1].from, center(line[1]), "its short line leads to its hex");
  }
  // Each hex whose middle is in the field, at its edges and its corners too, alone and with two numbers
  for (const scale of [PHONE, PAGE, 12.5, 20, 40]) {
    const sight = bare(scale), [x0, y0] = toPlane(sight.view, sight.field, 0, 0), reach = Math.ceil(-y0 / 1.5);
    for (let r = -reach; r <= reach; r++) for (const side of [-1, 1]) {
      const q = Math.trunc((side * -x0) / Math.sqrt(3) - r / 2), hex: Hex = [q, r], [hx, hy] = toArea(sight.view, sight.field, ...center(hex));
      if (hx < 0 || hy < 0 || hx > 655 || hy > 688) continue;
      const two = shown(numberPlaces([hex, hex], sight));
      assert(two.every(p => inside(p, sight)), `${hex} at ${scale}: ${JSON.stringify(two)}`);
      assert(Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y) >= two[0].r + two[1].r, `${hex} at ${scale}: the two touch`);
      assert.deepEqual(numberPlaces([hex], sight), two.slice(0, 1));
    }
  }
  // A number whose whole disc is outside stays outside: held inside, it would read as another hex's
  const far = shown(numberPlaces([[-60, -9]], phone));
  assert(toArea(phone.view, phone.field, far[0].x, far[0].y)[0] < -MARK_MIN / 2);
});

test("in large hexes, a number whose hex is outside comes inside onto its own hex, and never onto another", () => {
  // The line of the stampduty game after move 14, rank 1, on a wide page: the fifth move's hex is 7 pixels outside
  const line: (Hex | null)[] = [[-1, -14], null, [-4, -12], [-5, -14], [-7, -11], [-6, -7], [-9, -9], null, [-11, -12]];
  const sight: Sight = { view: { cx: 2.16506, cy: -14.59201, scale: 14.0389 }, field: { width: 655, height: 688 },
                         over: [{ x: 323, y: 6, width: 326, height: 230 }, zoomButtons] };
  const fifth = numberPlaces(line, sight)[4]!, [x] = toArea(sight.view, sight.field, fifth.x, fifth.y);
  assert(toArea(sight.view, sight.field, ...center(line[4]!))[0] < 0 && x > 0 && x < MARK_MIN / 2, "the edge cuts it, as its hex");
  assert(sameHex(hexAt(fifth.x, fifth.y), line[4]!), JSON.stringify(fifth));
  // A hex whose middle is outside, and which holds a whole number inside: the number comes inside onto it
  const large = bare(40), [left] = toPlane(large.view, large.field, 0, 0), q = Math.ceil(left / Math.sqrt(3));
  const near = { ...large, view: { ...large.view, cx: large.view.cx + center([q, 0])[0] - left + 0.25 } };
  const [own] = shown(numberPlaces([[q, 0]], near)), [ox] = toArea(near.view, near.field, own.x, own.y);
  assert(toArea(near.view, near.field, ...center([q, 0]))[0] < 0 && ox >= own.r * 40 - 1e-6, JSON.stringify([ox, own]));
  assert(sameHex(hexAt(own.x, own.y), [q, 0]) && own.from === null);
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

/** Positions of the stored reviews, by turn: the hexes of the labels, the ranks with their hexes, and what the player sees
 *  at 1,376 pixels wide and on a phone. Seed 13's after move 105 has the most cells covered on a phone. */
const zoomButtons = { x: 551, y: 652, width: 98, height: 30 }, phoneButtons = { x: 239, y: 373, width: 98, height: 30 };
const both = (cx: number, cy: number, page: number, phone: number, panel: [x: number, y: number]): Sight[] => [
  { view: { cx, cy, scale: page }, field: { width: 655, height: 688 }, over: [{ x: panel[0], y: panel[1], width: 326, height: 230 }, zoomButtons] },
  { view: { cx, cy, scale: phone }, field: { width: 343, height: 409 }, over: [phoneButtons] }];
const STORED_MARKS: { name: string; labels: Hex[]; ranks: [rank: number, hex: Hex][]; sights: Sight[] }[] = [
  { name: "seed 12 after move 59", labels: [[6, -16], [10, -19]], ranks: [[1, [13, -17]], [2, [15, -17]], [3, [-45, -2]], [4, [-45, -3]]],
    sights: both(-24.6817, -6, 5.48974, 2.87478, [6, 452]) },
  { name: "seed 12 after move 101", labels: [[-31, -7], [-32, -8]],
    ranks: [[1, [-37, -4]], [2, [-5, 4]], [3, [10, -16]], [4, [7, -10]], [5, [13, -22]], [11, [-31, -9]], [13, [-33, -8]], [14, [16, -29]],
            [15, [0, 1]], [16, [13, -26]]],
    sights: both(-29.44486, -18, 5.45018, 2.85407, [6, 6]) },
  { name: "seed 13 after move 105", labels: [[-20, -34], [-18, -36]],
    ranks: [[1, [-28, -33]], [2, [-15, -30]], [3, [-16, -31]], [4, [-7, -38]]], sights: both(-36.80608, -42, 5.33485, 2.79367, [323, 6]) },
];
/** The marks of a stored position with their places, where the candidate of the rank `active` is the active one. */
function marksOf({ labels, ranks }: Pick<typeof STORED_MARKS[number], "labels" | "ranks">, sight: Sight, active = 0) {
  const marks = labelAndRankMarks(labels, ranks.map(([rank, hex]) => ({ rank, hex, active: rank === active })));
  const all = [...marks.labels.map((mark, i) => ({ mark, name: `label ${i}` })), ...marks.ranks.map(mark => ({ mark, name: `rank ${mark.of.rank}` }))];
  const places = markPlaces(all.map(m => m.mark), sight);
  return all.map((m, i) => ({ ...m, at: places[i]! }));
}
const usualPlace = ({ mark }: ReturnType<typeof marksOf>[number]): MarkPlace => ({ x: mark.at(mark.r)[0], y: mark.at(mark.r)[1], r: mark.r, from: null });

test("the labels, the first three ranks and the active one can be read, and each other rank stays small on its hex", () => {
  for (const at of STORED_MARKS) for (const sight of at.sights) for (const active of [0, 1, 4]) {
    const { scale } = sight.view, where = `${at.name} at ${scale}, rank ${active} active`, all = marksOf(at, sight, active);
    const large = all.filter(m => !m.name.startsWith("rank") || Number(m.name.slice(5)) <= 3 || m.name === `rank ${active}`);
    assert.equal(LARGE_RANKS, 3);
    for (const m of large) {
      assert(2 * m.at.r * scale >= MARK_MIN - 1e-9, `${where}: ${m.name} is ${2 * m.at.r * scale} pixels wide`);
      assert.deepEqual(m.at.from, center(m.mark.hex), `${where}: the short line of ${m.name} starts on its hex`);
    }
    for (const m of all.filter(m => !large.includes(m))) assert.deepEqual(m.at, usualPlace(m), `${where}: ${m.name}`);
    large.forEach((a, i) => large.slice(i + 1).forEach(b => {
      const dx = Math.abs(a.at.x - b.at.x), dy = Math.abs(a.at.y - b.at.y), square = a.mark.square || b.mark.square;
      assert((square ? Math.max(dx, dy) : Math.hypot(dx, dy)) >= a.at.r + b.at.r, `${where}: ${a.name} and ${b.name} touch`);
    }));
  }
});

test("a rank beside its hex covers no hex of a label or of the first three ranks", () => {
  for (const at of STORED_MARKS) for (const sight of at.sights) {
    const all = marksOf(at, sight), hexes = all.filter(m => !m.mark.small);
    for (const m of all.filter(m => m.mark.square && !m.mark.small)) for (const other of hexes)
      assert(!inMark(m.mark, m.at, ...center(other.mark.hex)), `${at.name} at ${sight.view.scale}: ${m.name} on the hex of ${other.name}`);
  }
});

test("the pointer on a small rank moves no other mark, and new ranks move no label", () => {
  for (const at of STORED_MARKS) for (const sight of at.sights) {
    const still = marksOf(at, sight), placeOf = (all: typeof still, name: string) => all.find(m => m.name === name)!.at;
    for (const [rank] of at.ranks.filter(([rank]) => rank > 3)) {
      const pointed = marksOf(at, sight, rank);
      assert(placeOf(pointed, `rank ${rank}`).r > RANK_R, `rank ${rank} turns large`);
      for (const { name } of still) if (name !== `rank ${rank}`) assert.deepEqual(placeOf(pointed, name), placeOf(still, name), `${at.name}: ${name}`);
    }
    // A search in progress: the first rank comes to the hex under a label
    for (const under of ["label 0", "label 1"]) {
      const { x, y } = placeOf(still, under), searched = marksOf({ ...at, ranks: [[1, hexAt(x, y)], ...at.ranks.slice(1)] }, sight);
      for (const name of ["label 0", "label 1"]) assert.deepEqual(placeOf(searched, name), placeOf(still, name), `${at.name}: ${name}`);
    }
  }
});

test("a rank and a label that are wide enough in their usual places stay there, to the pixel", () => {
  const fits = MARK_MIN / 2 / RANK_R;
  for (const at of STORED_MARKS) for (const scale of [fits, 20, 40]) {
    // Also where the field's edge cuts them, or the panel covers them
    const all = marksOf(at, { ...at.sights[0], view: { ...at.sights[0].view, scale } }, 4);
    for (const m of all) assert.deepEqual(m.at, usualPlace(m), `${at.name} at ${scale}: ${m.name}`);
  }
  assert.deepEqual([LABEL.r, LABEL.dx, LABEL.dy, RANK_R], [0.62, 0.75, -0.55, 0.6]);
  // Just under that size a rank leaves its hex, and at no least size (a still board) none does
  const [at] = STORED_MARKS, under = { ...bare(fits - 0.01), view: { cx: -4.33, cy: -26, scale: fits - 0.01 } };
  assert(marksOf(at, under).find(m => m.name === "rank 1")!.at.from);
  const marks = labelAndRankMarks(at.labels, []).labels;
  assert(markPlaces(marks, bare(PHONE), 0).every(p => p!.from === null && p!.r === LABEL.r));
});

test("a press on the whole of a mark finds it: a rank's corners, and no more than a label's disc", () => {
  const { labels: [label], ranks: [rank] } = labelAndRankMarks([[0, 0]], [{ hex: [5, 0], rank: 1, active: false }]);
  const at: MarkPlace = { x: 3, y: -2, r: 1.5, from: [0, 0] };
  for (const [dx, dy] of [[1.45, 1.45], [-1.45, 1.45], [1.45, -1.45], [-1.45, -1.45]]) {
    assert(inMark(rank, at, 3 + dx, -2 + dy));
    assert(!inMark(label, at, 3 + dx, -2 + dy));
  }
  assert(inMark(label, at, 4.45, -2) && !inMark(rank, at, 4.55, -2));
});

/** A phone's field, a note of a usual size, and the room that a place has at each side of it. */
const FIELD = { field: { width: 343, height: 409 }, over: [] as Rect[] }, NOTE = { width: 90, height: 23 };
const mark = (x: number, y: number, r = 7): ScreenMark => ({ x, y, r, square: true });
const noteRect = ([x, y]: readonly [number, number]) => ({ x, y, ...NOTE });

test("a candidate's note stands above its mark, or below it where there is no room", () => {
  assert.deepEqual(notePlace(mark(170, 200), [], [], NOTE, FIELD), [125, 200 - 7 - 3 - 23]);
  assert.deepEqual(notePlace(mark(170, 20), [], [], NOTE, FIELD), [125, 20 + 7 + 3]);
  const panel = { x: 100, y: 150, width: 200, height: 40 }; // what lies over the field takes the room above
  assert.deepEqual(notePlace(mark(170, 200), [], [], NOTE, { ...FIELD, over: [panel] }), [125, 210]);
});

test("a candidate's note is held inside the field's width, and never covers its own mark", () => {
  for (const x of [0, 7, 40, 300, 336, 343]) for (const y of [7, 25, 200, 400]) {
    const at = noteRect(notePlace(mark(x, y), [], [], NOTE, FIELD));
    assert(at.x >= 0 && at.x + at.width <= 343 && at.y >= 0 && at.y + at.height <= 409, `${x}, ${y}: ${JSON.stringify(at)}`);
    assert(!coversMark(at, mark(x, y)), `${x}, ${y}`);
  }
});

test("a candidate's note covers no other mark where a place above or below is free of them", () => {
  const own = mark(170, 200), covers = (others: ScreenMark[]) => {
    const at = noteRect(notePlace(own, others, [], NOTE, FIELD));
    assert(!coversMark(at, own));
    return { at, n: others.filter(o => coversMark(at, o)).length };
  };
  const aside = covers([mark(135, 180)]); // a little to the right, still above
  assert.equal(aside.n, 0);
  assert(aside.at.y < 200 && aside.at.x > 125 && aside.at.x <= 170);
  const below = covers([mark(140, 180), mark(170, 180), mark(200, 180)]);
  assert.equal(below.n, 0);
  assert.equal(below.at.y, 210);
  const farther = covers([140, 170, 200].flatMap(x => [mark(x, 185), mark(x, 215)])); // over the first row of marks
  assert.equal(farther.n, 0);
  // No place is free: the one that covers the fewest, and still not its own mark
  const full = Array.from({ length: 200 }, (_, i) => mark(8 + 17 * (i % 20), 8 + 17 * Math.floor(i / 20) + 100)).filter(m => Math.hypot(m.x - 170, m.y - 200) > 14);
  assert(covers(full).n > 0);
});

test("a candidate's note stands clear of its own move, no farther than it needs, and rather on the move than on a mark", () => {
  // The first choice after move 43 of the seed12 game, on a phone: the line's numbers, the first one its own, and the cells
  // of move 1. Numbers stand above its own, and the move is right below it
  const numbers = ([[258.9, 182], [238.5, 166.9], [49.2, 182], [218.1, 171.9], [224, 141.7], [203.6, 156.8], [183.2, 151.8],
                    [197.8, 136.6], [69.6, 177], [55, 202.2], [119.1, 171.9], [34.7, 197.2]]).map(([x, y]) => ({ x, y, r: 7 }));
  const cells = [[251.6, 199.5], [254.5, 204.5], [245.8, 199.5], [251.6, 209.5], [251.6, 189.4], [254.5, 194.4], [257.4, 199.5],
                 [260.3, 204.5], [263.2, 209.5], [260.3, 194.4], [263.2, 199.5], [263.2, 189.4], [269.1, 199.5], [274.9, 199.5]]
    .map(([x, y]) => ({ x, y, r: 3.4 }));
  const size = { width: 217, height: 23 }, [own, ...others] = numbers;
  const place = (marks: ScreenMark[]) => { const [x, y] = notePlace(own, marks, cells, size, FIELD); return { x, y, ...size }; };
  const at = place(others), foot = Math.max(...cells.map(c => c.y + c.r));
  assert.deepEqual([...others, ...cells].filter(m => coversMark(at, m)), []);
  assert(at.y >= foot && at.y < foot + 5, `right below the move, which ends at ${foot}: ${at.y}`);
  // Marks on every place that is clear of the move: the note goes on the move, and on no mark
  const crowd = Array.from({ length: 17 }, (_, i) => [[10 + 20 * i, 226], [10 + 20 * i, 241]]).flat().map(([x, y]) => ({ x, y, r: 7 }));
  const on = place([...others, ...crowd]);
  assert.deepEqual([...others, ...crowd].filter(m => coversMark(on, m)), []);
  assert(cells.some(m => coversMark(on, m)));
});
