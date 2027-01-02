// The board editor's position (design 21): each player's edges, the edges of the turn (marked), the edge count and
// the scores, written as the notation's position (the /notation page, the engine repository's design 04). The editor
// writes the five fields. The engine checks that the position could occur in a game (protocol 0.5), so nothing here
// knows the rules: only the notation's form and its turn structure.
import { byPoints, canonical, edgeName, parseEdge, sameEdge, STANDARD_START } from "#lib/engine/notation.ts";
import { otherPlayer, type Edge, type Player, type Position } from "#lib/review/enclosure.ts";
import { countWithMover, LAST_COUNT, moverOf } from "@abstractclass/analysis/turns.ts";
import { refusedWord } from "@abstractclass/record/record.ts";
// The turn structure is the one that Blueprints shares (@abstractclass/analysis/turns.ts).

/** An edge on the editor's board. `marked`: an edge of the turn, written `*` (invincible: the last turn's, of the player
 *  not to move) or `+` (placed: the turn being played, of the mover), as the edge's player and the mover decide. */
export interface EditorEdge { edge: Edge; player: Player; marked: boolean }
export interface EditorPosition { edges: EditorEdge[]; count: number; scores: [number, number] }

/** Whether the editor can place an edge between two points: different points at most 3 apart in each direction (the
 *  engine's 48 directions). The engine's check then names what no game reaches. */
export const placeable = (ax: number, ay: number, bx: number, by: number) =>
  (ax !== bx || ay !== by) && Math.abs(ax - bx) <= 3 && Math.abs(ay - by) <= 3;

/** A number as the notation writes a score: exact to the rules' rounding, with no trailing zeros. */
const scoreText = (s: number) => String(Math.round(s * 1e9) / 1e9);

/** A score that the editor takes, typed or read: 0 or more, and at most 2^53 - 1. The engine reads a score as a double
 *  and gives no limit of its own. From 10^21 on, `scoreText` would write an exponent, which the notation does not
 *  have. */
const inLimits = (score: number) => Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, score || 0));

/** The position with a player's score set. */
export function withScore(p: EditorPosition, player: Player, score: number): EditorPosition {
  const scores: [number, number] = [...p.scores];
  scores[player] = inLimits(score);
  return { ...p, scores };
}

/** The position in the notation. */
export function writePosition(p: EditorPosition): string {
  const mover = moverOf(p.count);
  const field = (player: Player) => {
    const list = p.edges.filter(e => e.player === player).map(e => ({ ...e, edge: canonical(e.edge) })).sort((a, b) => byPoints(a.edge, b.edge));
    return list.length ? list.map(e => edgeName(e.edge) + (e.marked ? (player === mover.player ? "+" : "*") : "")).join(",") : "-";
  };
  return `${field(0)} ${field(1)} ${"br"[mover.player]}${mover.left} ${scoreText(p.scores[0])}/${scoreText(p.scores[1])} ${p.count}`;
}

/** A position in the notation, read. Throws an Error that says what is wrong with its form. The mover field is read
 *  for its form only: the edge count fixes the mover (moverOf). */
export function readPosition(text: string): EditorPosition {
  const fields = text.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error("a position has five fields: Blue's edges, Red's edges, the mover, the scores and the edge count");
  const [blue, red, mover, scores, count] = fields;
  const edges = (field: string, player: Player): EditorEdge[] =>
    field === "-" ? [] : field.split(",").map(item => {
      const marked = /[*+]$/.test(item), name = marked ? item.slice(0, -1) : item;
      if (!/^[A-HJ-T]\d{1,2}-[A-HJ-T]\d{1,2}$/.test(name)) throw new Error(refusedWord(item, "not an edge"));
      return { edge: parseEdge(name), player, marked };
    });
  if (!/^[br][0-2]$/.test(mover)) throw new Error(refusedWord(mover, "not a mover and its edges left"));
  const s = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(scores);
  if (!s) throw new Error(refusedWord(scores, "not two scores"));
  const n = Number(count);
  if (!/^\d+$/.test(count) || n > LAST_COUNT) throw new Error(refusedWord(count, `not an edge count from 0 to ${LAST_COUNT}`));
  return { edges: [...edges(blue, 0), ...edges(red, 1)], count: n,
           scores: [inLimits(Number(s[1])), inLimits(Number(s[2]))] };
}

/** The board of a position as it is made, without the engine: the edges and their marks, with no regions. The edge count
 *  fixes the mover. It takes a position that the engine refuses too. */
export function madeBoard({ edges, count, scores }: EditorPosition): Position {
  const { player, left } = moverOf(count);
  const of = (p: Player) => edges.filter(e => e.player === p);
  const marked = (p: Player) => of(p).filter(e => e.marked).map(e => e.edge);
  return {
    edges: [of(0).map(e => e.edge), of(1).map(e => e.edge)], protected: marked(otherPlayer(player)),
    placed: marked(player), scores, player, movesLeft: left, regions: [[], []], over: false,
  };
}

/** The position after an edge drawn with a player's tool: a new edge, or the same edge again to remove it, or the other
 *  player's edge to give it to this one. */
export function drawEdge(p: EditorPosition, edge: Edge, player: Player): EditorPosition {
  const at = p.edges.findIndex(e => sameEdge(e.edge, edge));
  if (at < 0) return { ...p, edges: [...p.edges, { edge, player, marked: false }] };
  const old = p.edges[at];
  const edges = old.player === player ? p.edges.filter((_, i) => i !== at)
    : p.edges.map((e, i) => (i === at ? { edge, player, marked: false } : e));
  return { ...p, edges };
}

/** How the editor sets the edge count: from the board, or as the player typed it. From the board, the count is the
 *  edges drawn (`null`), or the first count from there with a chosen player to move. The edges drawn are the edges
 *  played when no edge was cut and no turn forfeited: neither follows from the board (the engine repository's design
 *  04), so a count typed stays. */
export type CountRule = Player | null | "typed";

const START_EDGES = readPosition(STANDARD_START).edges; // A10-D10 and Q10-T10, each player's edge before the first
/** The edges on the board that a game played: all but the start edges. */
const drawnCount = (p: EditorPosition) =>
  p.edges.filter(e => !START_EDGES.some(s => s.player === e.player && sameEdge(s.edge, e.edge))).length;

/** The position with the edge count that its rule gives. */
export function followBoard(p: EditorPosition, rule: CountRule): EditorPosition {
  if (rule === "typed") return p;
  const drawn = Math.min(drawnCount(p), LAST_COUNT);
  return { ...p, count: rule === null ? drawn : countWithMover(drawn, rule) };
}

/** The position and its rule after the player chooses who is to move: a typed count moves on from itself, and a count
 *  from the board keeps the choice as edges are drawn. */
export function chooseMover(p: EditorPosition, rule: CountRule, player: Player): { pos: EditorPosition; rule: CountRule } {
  if (rule === "typed") return { pos: { ...p, count: countWithMover(p.count, player) }, rule };
  return { pos: followBoard(p, player), rule: player };
}

/** The rule of a position read from the notation: from the board when its count is the one the board gives, else
 *  typed. */
export function ruleOf(p: EditorPosition): CountRule {
  for (const rule of [null, 0, 1] as const) if (followBoard(p, rule).count === p.count) return rule;
  return "typed";
}

/** The position with an edge's mark changed, or null when no edge is there. */
export function toggleMark(p: EditorPosition, edge: Edge): EditorPosition | null {
  const at = p.edges.findIndex(e => sameEdge(e.edge, edge));
  if (at < 0) return null;
  return { ...p, edges: p.edges.map((e, i) => (i === at ? { ...e, marked: !e.marked } : e)) };
}
