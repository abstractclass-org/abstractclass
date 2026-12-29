// Where the marks of one place stand (design 33, "The board's numbers"): one above the other, the earliest highest. The
// numbers of the engine's line on the field (Board.svelte) and in the hands (Hand.svelte), and the hands' quality labels.
// And where the field's marks stand when its hexes are small, each beside its hex (`markPlaces`): a line's numbers, or the
// candidates' ranks and the quality labels. Geometry only, but for the colour of a label's short line (`labelLine`).
import type { Label } from "@abstractclass/analysis/labels.ts";
import { center, hexAt, sameHex, type Hex } from "./hex.ts";
import { clamp, toArea, toPlane, type Rect, type Size, type View } from "./view.ts";

/** The height of the mark `i` of `ats`, the marks' places, where a mark alone on its place stands at the height `y`. The
 *  marks of one place (`same`) are `step` apart. The stack goes down from `y`, where its first mark stands, or up from
 *  there, where its last one stands. */
export function stackY<T>(ats: readonly T[], i: number, same: (a: T, b: T) => boolean, y: number, step: number,
                          way: "down" | "up"): number {
  const others = way === "down" ? ats.slice(0, i) : ats.slice(i + 1);
  return y + (way === "down" ? step : -step) * others.filter(o => same(o, ats[i])).length;
}

/** The disc of a line's number on the field, in the plane's units: its radius, the width of its outline, and its place
 *  from the middle of its hex, at the upper right corner, so that the cell stays in view. */
export const DISC = { r: 0.38, outline: 0.08, dx: 0.6, dy: -0.52 } as const;

/** The outline of a disc of the radius `r`: two discs of one hex have it alone between them. */
export const outlineAt = (r: number) => DISC.outline * (r / DISC.r);

const sameAnchor = (a: Hex | null, b: Hex | null) => !!a && !!b && sameHex(a, b);
/** The middle of the disc of a line's move `i` in its usual place, on its anchor hex, where the discs have the radius
 *  `r`. `anchors` has each move's anchor hex, or null for a move with no number on the field (an edit). Where the line
 *  places twice on one anchor hex, the later number stands below the earlier one, which keeps its place. Above it, a
 *  number would stand in the middle of the next hex and read as that hex's. Two numbers fit on a hex: a third would be on
 *  the lower right hex, and no stored line has one. */
export function discAt(anchors: readonly (Hex | null)[], i: number, r: number = DISC.r): [number, number] | null {
  const at = anchors[i];
  if (!at) return null;
  const [x, y] = center(at);
  return [x + DISC.dx, stackY(anchors, i, sameAnchor, y + DISC.dy, 2 * r + outlineAt(r), "down")];
}

/** The least width of a mark of the field on the screen, in pixels: a number's digits are then about 8 pixels high. This
 *  size and `ON_HEX` are our choices, judged on pictures of a stored game. */
export const MARK_MIN = 14;
/** The candidates' ranks that keep that width: the first three, and the active candidate's. Each other rank stays small on
 *  its hex in a small view. With every rank large, the hardest stored position has 139 of its 717 cells covered on a
 *  phone. With three, no stored position has more than 26. */
export const LARGE_RANKS = 3;
/** The widest mark that stands on its hex, as a part of the hex's width: a wider one hides the cell. */
const ON_HEX = 0.65;
/** The pixels kept free between a mark beside its hex and the other marks. */
const ROOM = 1.5;
/** How far a held mark looks for a free place inside the field's edge, in its half widths. */
const HELD_WITHIN = 6;
/** How far a mark beside its hex keeps its edge from the middle of a hex that has a mark, in the plane's units: a hex's
 *  edges are 0.87 from its middle. */
export const HEX_ROOM = 0.9;
/** The radius of the dot on a hex whose mark stands beside it, in the plane's units, at a view's scale: at least 2
 *  pixels. */
export const dotRadius = (scale: number) => Math.max(0.3, 2 / scale);
/** The directions from a hex in which its mark looks for a place, in twelfths of a turn from the upper right, where the
 *  usual place of a number and of a label is. */
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];

type Point = readonly [x: number, y: number];
/** What a player sees of the field: its view, its size, and the rectangles that lie over it (the hands' panel, the zoom's
 *  buttons), in the field's pixels. */
export interface Sight { view: View; field: Size; over: readonly Rect[] }
/** A mark of the field: the hex that it belongs to, its usual half width `r` in the plane's units, and the middle of its
 *  usual place where its half width is the one given. A square's sides are straight, and any other mark is a disc. A
 *  `small` mark keeps its usual place and width in every view. `together`: how many of the marks, from the first, come at
 *  once with this one. Beside its hex, it keeps clear of all their hexes. `held`: the mark comes inside where the field's edge would cut it. */
export interface Mark {
  hex: Hex; r: number; at: (r: number) => Point; square?: boolean; small?: boolean; together?: number; held?: boolean;
}
/** A mark's place, in the plane's units: its middle and its half width. A mark beside its hex has the hex's middle too
 *  (`from`), where its short line starts. */
export interface MarkPlace { x: number; y: number; r: number; from: Point | null }

/** The distance of a point from the line between two points. */
function fromLine([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(ax + t * dx - x, ay + t * dy - y);
}
/** How far a point is from the middle of a mark, as the mark's shape measures it: less than its half width inside it. */
const fromMark = (dx: number, dy: number, square = false) => (square ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy));
/** Whether a point of the plane is in a mark at its place. */
export const inMark = (mark: Mark, at: MarkPlace, x: number, y: number) => fromMark(at.x - x, at.y - y, mark.square) <= at.r;
/** How far the outermost point of a mark is from its middle, as a part of its half width: a rank's rounded corner
 *  (Board.svelte, rankAt: 0.28 round on a half width of 0.6), or a disc's edge. */
const reachOf = (square = false) => (square ? 1.22 : 1);

/** The places of a position's marks on the field (design 33, "The board's numbers"): each mark that is not `small` is at
 *  least `least` pixels wide in the view. Where the hexes are large enough, each stands in its usual place. Else a mark
 *  stands beside its hex, at the nearest place that is clear of the marks and the short lines before it, and of the hexes
 *  of the marks up to its own and of those that come together with it. A mark whose hex shows stands where it shows whole.
 *  A hex shows when its whole dot does: a mark across the panel from a part of a dot would not read as that hex's. A `held`
 *  mark that the field's edge would cut comes inside, also where its hex is outside (`inField`): the fit holds the
 *  position's cells and not a line's. No mark after `together` moves the ones before it. */
export function markPlaces(marks: readonly (Mark | null)[], { view, field, over }: Sight, least = MARK_MIN): (MarkPlace | null)[] {
  const room = ROOM / view.scale, out: (MarkPlace | null)[] = [];
  /** Whether a mark of the half width `by` shows whole: inside the field, and under nothing that lies over it. */
  const shows = (x: number, y: number, by: number) => {
    const [px, py] = toArea(view, field, x, y), pr = by * view.scale;
    return px >= pr && py >= pr && px <= field.width - pr && py <= field.height - pr && over.every(o => {
      const off = Math.hypot(px - clamp(px, o.x, o.x + o.width), py - clamp(py, o.y, o.y + o.height));
      return off > 0 && off >= pr;
    });
  };
  let cameInside = false; // the field's edge has moved a mark
  const farthest = Math.hypot(field.width, field.height) / view.scale; // the farthest place in the field
  marks.forEach((m, i) => {
    if (!m) { out.push(null); return; }
    const r = m.small ? m.r : Math.max(m.r, least / 2 / view.scale), [ux, uy] = m.at(r);
    const middle = center(m.hex), seen = shows(...middle, dotRadius(view.scale));
    const apart = (x: number, y: number, gap: number) => out.every((o, j) =>
      !o || fromMark(o.x - x, o.y - y, m.square || marks[j]!.square) >= o.r + r + gap - 1e-9);
    const good = (x: number, y: number, gap = room) => (!seen || shows(x, y, r)) && apart(x, y, gap);
    /** The place, or for a held mark that the field's edge cuts there, the nearest place inside at that edge that is clear
     *  of the marks before it. Once a mark has come inside, a held mark that touches one before it moves too, along either
     *  axis. With no such place near, the mark stays where it is. So does one that is wholly outside, as its hex's middle
     *  is: inside, it would read as another hex's. And one in its usual place, whose hex's middle is outside, comes inside
     *  only onto its own hex: it has no short line that shows, and on another hex it would read as that one's. */
    const inField = (p: MarkPlace): MarkPlace => {
      const [px, py] = toArea(view, field, p.x, p.y), pr = p.r * view.scale;
      const ix = clamp(px, pr, field.width - pr), iy = clamp(py, pr, field.height - pr);
      const cutX = ix !== px, cutY = iy !== py, cut = cutX || cutY;
      if (!m.held || (!cut && (!cameInside || apart(p.x, p.y, 0)))) return p;
      const [hx, hy] = toArea(view, field, ...middle), near = Math.max(Math.abs(px - ix), Math.abs(py - iy)) < 2 * pr;
      const hexOut = hx < 0 || hy < 0 || hx > field.width || hy > field.height;
      if (!near && hexOut) return p;
      for (let d = 0; d <= HELD_WITHIN * pr; d += pr / 4)
        for (const [ax, ay] of [[0, d], [0, -d], [d, 0], [-d, 0]]) {
          // Along the edge that cuts it, and in a corner along both
          if (cut && ((ax && !cutY) || (ay && !cutX))) continue;
          const [x, y] = toPlane(view, field, ix + ax, iy + ay);
          if (!shows(x, y, p.r - 1e-9) || !apart(x, y, p.from ? room : outlineAt(r))) continue;
          const onOwn = sameHex(hexAt(x, y), m.hex);
          if (hexOut && !p.from && !onOwn) continue;
          cameInside = true;
          return { x, y, r: p.r, from: p.from ?? (onOwn ? null : middle) };
        }
      return p;
    };
    const onHex = 2 * r <= ON_HEX * Math.sqrt(3) && sameHex(hexAt(ux, uy), m.hex) && good(ux, uy, outlineAt(r));
    if (r === m.r || onHex) {
      out.push(inField({ x: ux, y: uy, r, from: null }));
      return;
    }
    /** Whether a mark at the point is off each short line before it, and its own line off each mark before it. A mark
     *  before it that already covers its hex counts for nothing: the line starts under that one. */
    const offLines = (at: Point) => out.every((o, j) => {
      if (!o) return true;
      const { square } = marks[j]!;
      return (!o.from || fromLine(at, o.from, [o.x, o.y]) >= r * reachOf(m.square))
        && (fromMark(o.x - middle[0], o.y - middle[1], square) < o.r || fromLine([o.x, o.y], middle, at) >= o.r * reachOf(square));
    });
    const taken = marks.slice(0, Math.max(i + 1, m.together ?? 0)).flatMap(a => (a ? [center(a.hex)] : []));
    const offHexes = (x: number, y: number) => taken.every(([tx, ty]) => fromMark(tx - x, ty - y, m.square) >= r + HEX_ROOM);
    const beside = (clear: (x: number, y: number) => boolean): MarkPlace | null => {
      for (let d = r + 1; d <= farthest; d += r / 2)
        for (const turn of TURNS) {
          const angle = -Math.PI / 4 + turn * Math.PI / 6;
          const x = middle[0] + d * Math.cos(angle), y = middle[1] + d * Math.sin(angle);
          if (good(x, y) && clear(x, y)) return { x, y, r, from: middle };
        }
      return null;
    };
    const [sx, sy] = m.at(m.r);
    out.push(inField(beside((x, y) => offLines([x, y]) && offHexes(x, y))
      // No such place: the nearest one that is clear of the marks alone. In a full field, small in the usual place
      ?? beside(() => true) ?? { x: sx, y: sy, r: m.r, from: null }));
  });
  return out;
}

/** The marks of a line's numbers, one for each of its moves (`discAt`): each knows the ones before it alone, so none moves
 *  while more of the line is drawn. */
export const numberMarks = (anchors: readonly (Hex | null)[]): (Mark | null)[] =>
  anchors.map((hex, i) => hex && { hex, r: DISC.r, held: true, at: r => discAt(anchors, i, r)! });

/** The colour of a label's short line where the label's ink is under 3:1 on the light board: a darker one of its hue. */
const DARKER_LINE: Partial<Record<Label, string>> = { good: "--good-line", inaccuracy: "--sign-yellow" };
/** The token of the colour of a label's short line and its dot (design 33, "The board's numbers"): the label's ink, or the
 *  darker one. */
export const labelLine = (label: Label): string => DARKER_LINE[label] ?? `--${label}`;

/** A quality label's radius, and its place from its hex's middle, at the upper right corner. */
export const LABEL = { r: 0.62, dx: 0.75, dy: -0.55 } as const;
/** Half the width of a candidate's rank, a square in the middle of its hex. */
export const RANK_R = 0.6;
/** The marks of a position's quality labels and of its candidates' ranks, by the hexes of the labels and by each rank's
 *  hex, best first. Their order is what keeps them still. The labels come first: a search in progress renews the ranks, and
 *  no label moves with them. Then the first LARGE_RANKS ranks, then the active candidate's, so that no other mark moves
 *  when the pointer finds it. The other ranks are small and come last. */
export function labelAndRankMarks<R extends { hex: Hex; rank: number; active: boolean }>(labels: readonly Hex[], ranks: readonly R[]):
  { labels: Mark[]; ranks: (Mark & { of: R })[] } {
  const best = ranks.filter(c => c.rank <= LARGE_RANKS), others = ranks.filter(c => c.rank > LARGE_RANKS);
  const mark = (of: R, small: boolean) => ({ of, hex: of.hex, r: RANK_R, at: () => center(of.hex), square: true, small,
                                             together: labels.length + best.length });
  return {
    labels: labels.map(hex => ({ hex, r: LABEL.r, at: () => { const [x, y] = center(hex); return [x + LABEL.dx, y + LABEL.dy]; },
                                 together: labels.length })),
    ranks: [...best.map(c => mark(c, false)), ...others.filter(c => c.active).map(c => mark(c, false)),
            ...others.filter(c => !c.active).map(c => mark(c, true))],
  };
}

/** A mark on the screen: its middle and its half width, in the field's pixels. */
export interface ScreenMark { x: number; y: number; r: number; square?: boolean }
/** The pixels between a candidate's note and its mark, the step to a place farther off, and the least from the field's side. */
const NOTE_GAP = 3, NOTE_STEP = 5, NOTE_INSET = 2;
/** Whether a rectangle of the field covers a part of a mark. */
export function coversMark(b: Rect, { x, y, r, square }: ScreenMark): boolean {
  const dx = Math.abs(x - clamp(x, b.x, b.x + b.width)), dy = Math.abs(y - clamp(y, b.y, b.y + b.height));
  return fromMark(dx, dy, square) < r;
}
/** The place of a candidate's note of the size `note` (design 33, "The board's numbers"): its upper left corner, in the
 *  field's pixels. It stands above its mark `own` or below it, inside the field's width and never on the mark: over the
 *  mark's middle, or as little to a side as keeps it off the `others` and the move's own `cells`, but never past that
 *  middle. It takes the nearest such place, above first, and looks at most its own height past the mark, or past the
 *  move's cells where they reach farther. Where no place is free, it covers the fewest marks, then the fewest cells. A
 *  place under what lies over the field (`over`), or past the field's top or foot, comes last. */
export function notePlace(own: ScreenMark, others: readonly ScreenMark[], cells: readonly ScreenMark[], note: Size,
                          { field, over }: Pick<Sight, "field" | "over">): Point {
  const { width, height } = note, most = Math.max(NOTE_INSET, field.width - NOTE_INSET - width);
  const top = own.y - own.r, foot = own.y + own.r;
  const above = height + Math.max(0, ...cells.map(c => top - (c.y - c.r)));
  const below = height + Math.max(0, ...cells.map(c => c.y + c.r - foot));
  const xs = new Set<number>(); // each once: near the field's side, most of them are the same
  for (let d = 0; d <= width / 2; d += 2) for (const side of [1, -1]) xs.add(clamp(own.x + side * d - width / 2, NOTE_INSET, most));
  const covered = (at: Rect, marks: readonly ScreenMark[]) => marks.filter(m => coversMark(at, m)).length;
  let best: Point = [0, 0], least = Infinity;
  for (let gap = NOTE_GAP; gap <= Math.max(above, below); gap += NOTE_STEP)
    for (const [y, reach] of [[top - gap - height, above], [foot + gap, below]]) {
      if (gap > reach) continue;
      // The marks at the note's height alone: a pan places the note again at each of its frames
      const beside = (marks: readonly ScreenMark[]) => marks.filter(m => m.y + m.r > y && m.y - m.r < y + height);
      const near = beside(others), nearCells = beside(cells);
      for (const x of xs) {
        const at = { x, y, width, height }, hidden = y < 0 || y + height > field.height
          || over.some(o => x < o.x + o.width && o.x < x + width && y < o.y + o.height && o.y < y + height);
        const cost = (hidden ? 1e6 : 0) + 1000 * covered(at, near) + covered(at, nearCells);
        if (cost < least) { least = cost; best = [x, y]; }
        if (!cost) return best;
      }
    }
  return best;
}
