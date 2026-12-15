// The player's own moves on Tak's board (docs/design/34-tak-site.md, "How the board takes a move"): what a click does,
// from the position's legal moves as strings (the engine's describe). The site has no rules: the input never computes
// which moves are legal. It only matches what the player points at against the list. The clicks are PTN Ninja's
// (its BoardIX.selectSquare and dropSelection, read for the method: the design's "How the board takes a move" names
// what Mistak takes and where it departs).
// - A placement: a click on an empty square places a flat at once. A click on the piece just placed changes it: a flat
//   to a wall, a wall to a capstone, a capstone to a flat, among the pieces legal there. A piece chosen first (the
//   page's Flat, Wall and Capstone, PTN Ninja's unplayed pieces) goes on the next empty square clicked.
// - A stack move: a click on a stack with the mover's piece on top picks up as many pieces as a move can carry. A click
//   on the stack again carries one fewer. Then a click on a square next to it drops the lowest carried piece there, a
//   click on the same square drops one more, and a click on the next square goes on. When the pieces can go no
//   farther, the rest drop at once. A capstone carried with other pieces flattens a wall: the click on the wall drops
//   the others on the square before it. After a drop, a click on the stack's square stops the move.
// - The keys 1 to 8 pick up or drop that many pieces on the square pointed at.
// - In Practice (`final`), a placed piece stays as it is, as in a game on playtak: a click on it does not change it. The
//   piece is chosen before the click, in the reserve under the board (`clickReserve`), and stays chosen until it is
//   placed or put back: a click on an occupied square does nothing then.
// No right click: on every board of Mistak, the right button draws the player's notes, as on the two other sites. PTN
// Ninja's right clicks are not taken (design 34, "The board"). The left clicks, the piece buttons and the keys enter
// every legal move (input.engine.test.ts).
// Pure functions, for the board's input (takInput.svelte.ts) and its tests.
import type { Stone, StoneKind } from "../game/tps.ts";
import { squareOf } from "./described.ts";
import { ownerOf, PLAYER_NAMES, type BoardPosition, type Player } from "./position.ts";
import { squareName } from "./squares.ts";

/** The position's rules for the player's own moves: the position, and every legal move as a string (the engine's
 *  describe). `final`: a move made is final, as in Practice, so a click does not change the piece just placed. */
export interface InputRules { position: BoardPosition; legal: readonly string[]; final?: boolean }

export type Direction = "+" | "-" | "<" | ">";
const DIRECTIONS: readonly Direction[] = ["+", "-", "<", ">"];
/** A legal stack move: its stack, the pieces that it carries, its direction, the pieces that it drops on each square
 *  of its path, and the move as the engine gives it. */
export interface StackMove { from: number; count: number; direction: Direction; drops: number[]; move: string }
/** The legal moves, as the input matches them: the placements by square, with the move of each piece, and the stack
 *  moves. */
export interface Legal { placements: Map<number, Map<StoneKind, string>>; stackMoves: StackMove[] }

const KINDS: Record<string, StoneKind> = { "": "flat", F: "flat", S: "wall", C: "capstone" };
/** The pieces in the order in which a click on the piece just placed changes it. */
export const PIECES: readonly StoneKind[] = ["flat", "wall", "capstone"];

const STEP: Record<Direction, [number, number]> = { "+": [0, 1], "-": [0, -1], ">": [1, 0], "<": [-1, 0] };

/** The square `steps` squares from `square` in `direction`, or null past the board's edge. */
export function squareAlong(size: number, square: number, direction: Direction, steps: number): number | null {
  const [df, dr] = STEP[direction], file = (square % size) + df * steps, rank = Math.floor(square / size) + dr * steps;
  return file < 0 || rank < 0 || file >= size || rank >= size ? null : rank * size + file;
}

/** One move in the short form: a placement's square and piece, or a stack move. A text that is not one throws. */
export function partsOf(size: number, move: string): { square: number; piece: StoneKind; move: string } | StackMove {
  const place = /^([FSC]?)([a-h][1-8])$/.exec(move);
  if (place) return { square: squareOf(size, place[2]), piece: KINDS[place[1]], move };
  const spread = /^([1-8]?)([a-h][1-8])([-+<>])([1-8]*)$/.exec(move);
  if (!spread) throw new Error(`not a move in the short form: ${move}`);
  const count = Number(spread[1] || 1), drops = spread[4] ? [...spread[4]].map(Number) : [count];
  return { from: squareOf(size, spread[2]), count, direction: spread[3] as Direction, drops, move };
}

export function legalOf({ position: { size }, legal }: InputRules): Legal {
  const placements = new Map<number, Map<StoneKind, string>>(), stackMoves: StackMove[] = [];
  for (const move of legal) {
    const parts = partsOf(size, move);
    if ("from" in parts) { stackMoves.push(parts); continue; }
    if (!placements.has(parts.square)) placements.set(parts.square, new Map());
    placements.get(parts.square)!.set(parts.piece, move);
  }
  return { placements, stackMoves };
}

/** Whether some empty square takes this piece now: the page's button for it is off otherwise. */
export const placeable = (legal: Legal, piece: StoneKind): boolean =>
  [...legal.placements.values()].some(kinds => kinds.has(piece));

/** The stack move begun: its stack, the pieces that it carries, the counts that its legal moves carry (the largest
 *  first), and the path so far (its direction and the pieces dropped on each square). */
export interface Begun { from: number; count: number; counts: number[]; direction: Direction | null; drops: number[] }
/** The placement that the input made last: its square, the move of each piece legal there, and the piece placed. A
 *  click on its square changes the piece while the page shows the position after it. */
export interface Placed { at: number; choices: ReadonlyMap<StoneKind, string>; piece: StoneKind }
/** Why the last click did nothing: no move starts on the square ("nothing"), the other player's piece is on top of the
 *  stack ("opponent"), or the square is not on a legal path of the carried pieces ("path"). */
export type Refusal = "nothing" | "opponent" | "path";
/** The input's state: the stack move begun, why the last click did nothing, the piece chosen for the next placement,
 *  and the placement made last. */
export interface InputState { begun: Begun | null; refused: Refusal | null; chosen: StoneKind | null; placed: Placed | null }
/** Nothing begun: the state at the start, and after another position. */
export const IDLE: InputState = { begun: null, refused: null, chosen: null, placed: null };
/** A click's result: the input's next state, and the move made, if any, as the engine gives it. `replaces`: the move
 *  takes the place of the placement made last (a click on the piece just placed). */
export interface Click { state: InputState; move: string | null; replaces?: boolean }
const sum = (drops: readonly number[]) => drops.reduce((a, b) => a + b, 0);
/** The drops, with `by` more pieces on the last square. */
const bump = (drops: readonly number[], by: number) => [...drops.slice(0, -1), drops.at(-1)! + by];
/** The pieces still carried by the stack move begun. */
export const carriedOf = (begun: Begun | null): number => (begun ? begun.count - sum(begun.drops) : 0);
/** The input's next state with the stack move begun changed, and no move made. */
const moving = (state: InputState, begun: Begun): Click =>
  ({ state: { ...state, begun, refused: null }, move: null });

/** The legal stack moves that begin as the move begun: the same stack, count and direction, and the drops so far. */
function matching(begun: Begun, legal: Legal, direction: Direction, drops: readonly number[]) {
  return legal.stackMoves.filter(m => m.from === begun.from && m.count === begun.count && m.direction === direction
    && drops.every((d, i) => (i < drops.length - 1 ? m.drops[i] === d : m.drops[i] >= d)));
}

/** Where a square is for the move begun: its stack's square, the square where the last pieces dropped ("here"), or
 *  the next square that the pieces can go to, with the direction. Null: none of these. */
type Where = { at: "from" } | { at: "here" } | { at: "next"; direction: Direction } | null;
function whereOf(size: number, begun: Begun, square: number): Where {
  if (square === begun.from) return { at: "from" };
  if (begun.direction === null) {
    const direction = DIRECTIONS.find(d => squareAlong(size, begun.from, d, 1) === square);
    return direction ? { at: "next", direction } : null;
  }
  if (squareAlong(size, begun.from, begun.direction, begun.drops.length) === square) return { at: "here" };
  if (squareAlong(size, begun.from, begun.direction, begun.drops.length + 1) === square)
    return { at: "next", direction: begun.direction };
  return null;
}

/** The result of a path for the move begun: the move, when the pieces are all dropped, or when they can go no farther
 *  and the rest drop on the last square. Else the move goes on. Null: no legal move begins with the path. */
function settle(state: InputState, begun: Begun, legal: Legal, direction: Direction, drops: number[]): Click | null {
  const moves = matching(begun, legal, direction, drops);
  if (!moves.length) return null;
  const rest = begun.count - sum(drops);
  if (rest > 0 && moves.some(m => m.drops.length > drops.length))
    return moving(state, { ...begun, direction, drops });
  const all = rest > 0 ? bump(drops, rest) : drops;
  const move = moves.find(m => m.drops.length === all.length && m.drops.every((d, i) => d === all[i]));
  return move ? { state: { ...state, begun: null, refused: null, placed: null }, move: move.move } : null;
}

/** `n` carried pieces dropped on `square`, the square where the last pieces dropped or the next one. Null when no
 *  legal move drops them so. A capstone carried with others flattens a wall: when the pieces
 *  cannot go to the next square, but the capstone alone can, the others drop on the square before it. */
function drop(state: InputState, begun: Begun, legal: Legal, where: Where, n: number): Click | null {
  if (where?.at !== "here" && where?.at !== "next") return null;
  const k = Math.min(n, carriedOf(begun));
  if (where.at === "here") return settle(state, begun, legal, begun.direction!, bump(begun.drops, k));
  const { direction } = where;
  const click = settle(state, begun, legal, direction, [...begun.drops, k]);
  if (click || carriedOf(begun) < 2) return click;
  if (!begun.drops.length) {
    // Next to the stack: the others stay on it, and the capstone goes alone.
    return begun.counts.includes(1) ? settle(state, { ...begun, count: 1 }, legal, direction, [1]) : null;
  }
  return settle(state, begun, legal, direction, [...bump(begun.drops, carriedOf(begun) - 1), 1]);
}

const keep = (state: InputState, refused: Refusal): Click => ({ state: { ...state, refused }, move: null });
const stopped = (state: InputState): Click => ({ state: { ...state, begun: null, refused: null }, move: null });

/** A click on the stack's square of the move begun: before a drop, it carries one fewer piece, and past the last count
 *  the move stops. After a drop, it stops the move. */
function onStack(state: InputState, begun: Begun): Click {
  if (begun.drops.length) return stopped(state);
  const count = begun.counts.find(c => c < begun.count);
  return count === undefined ? stopped(state) : moving(state, { ...begun, count });
}

/** A placement on an empty square: the piece chosen first, else a flat, or the piece that the reserve still has. */
function place(state: InputState, rules: InputRules, at: number, choices: Map<StoneKind, string>): Click {
  const piece = state.chosen && choices.has(state.chosen) ? state.chosen : PIECES.find(p => choices.has(p))!;
  return { state: { ...IDLE, placed: rules.final ? null : { at, choices, piece } }, move: choices.get(piece)! };
}

/** The piece that a click on the piece just placed changes it to: the next piece legal there, in the order flat,
 *  wall, capstone, and from the capstone to the flat again. Null when only one piece is legal there. */
function nextPiece(placed: Placed): StoneKind | null {
  const pieces = PIECES.filter(p => placed.choices.has(p));
  if (pieces.length < 2) return null;
  return pieces[(pieces.indexOf(placed.piece) + 1) % pieces.length];
}

/** A click on the piece just placed: the next piece's move (nextPiece) takes the place of the placement. */
function change(placed: Placed): Click | null {
  const piece = nextPiece(placed);
  if (piece === null) return null;
  return { state: { ...IDLE, placed: { ...placed, piece } }, move: placed.choices.get(piece)!, replaces: true };
}

/** The counts that the legal stack moves from `square` carry, the largest first. */
const countsOf = (legal: Legal, square: number) =>
  [...new Set(legal.stackMoves.filter(m => m.from === square).map(m => m.count))].sort((a, b) => b - a);

/** A click on a square with no move begun: the piece just placed changes, an empty square takes a piece, and a stack
 *  of the mover's is picked up. `count`: the pieces to pick up, by a key (the most that a legal move carries, up to
 *  it). */
function start(state: InputState, rules: InputRules, legal: Legal, square: number, count?: number): Click {
  if (count === undefined && state.placed?.at === square) {
    const changed = change(state.placed);
    if (changed) return changed;
  }
  const choices = legal.placements.get(square);
  if (choices?.size) return count === undefined ? place(state, rules, square, choices) : keep(state, "nothing");
  if (rules.final && state.chosen) return { state, move: null }; // the piece stays chosen, for an empty square
  const counts = countsOf(legal, square);
  if (counts.length) {
    const picked = count !== undefined ? counts.find(c => c <= count) : counts[0];
    if (picked === undefined) return keep(state, "nothing");
    const begun: Begun = { from: square, count: picked, counts, direction: null, drops: [] };
    return moving({ ...state, chosen: null }, begun);
  }
  const top = rules.position.squares[square]?.at(-1);
  return keep(state, top && ownerOf(top) !== rules.position.mover ? "opponent" : "nothing");
}

/** A click on a square (the left button's, a tap, or Enter or Space on the square with the focus). */
export function clickSquare(state: InputState, rules: InputRules, legal: Legal, square: number): Click {
  const begun = state.begun;
  if (!begun) return start(state, rules, legal, square);
  const where = whereOf(rules.position.size, begun, square);
  if (where?.at === "from") return onStack(state, begun);
  return drop(state, begun, legal, where, 1) ?? keep(state, "path");
}

/** The key of a count (1 to 8) on the square pointed at: with no move begun, pick up that many pieces from the stack
 *  there. With a move begun, put that many back on its stack before a drop, or drop that many on the square. Null when
 *  the key does nothing there. */
export function countKey(state: InputState, rules: InputRules, legal: Legal, square: number, n: number): Click | null {
  const begun = state.begun;
  if (!begun) return legal.placements.has(square) ? null : start(state, rules, legal, square, n);
  const where = whereOf(rules.position.size, begun, square);
  if (where?.at === "from") {
    if (begun.drops.length || n >= begun.count) return stopped(state);
    const count = begun.count - n;
    return begun.counts.includes(count) ? moving(state, { ...begun, count }) : keep(state, "path");
  }
  return drop(state, begun, legal, where, n) ?? keep(state, "path");
}

/** The piece chosen for the next placement (the page's Flat, Wall and Capstone): the same piece again unchooses it. It
 *  stops a stack move begun. Null when no empty square takes the piece now. */
export function choosePiece(state: InputState, legal: Legal, piece: StoneKind): Click | null {
  if (!placeable(legal, piece)) return null;
  return { state: { ...state, begun: null, refused: null, chosen: state.chosen === piece ? null : piece }, move: null };
}

/** The piece that the reserve under Practice's board shows as chosen when the player has chosen none: the piece that a
 *  click on an empty square places (place), so the flat while the player has stones. Null when no piece can be placed,
 *  and while a stack is in hand: the next click then moves the stack. */
export function defaultPiece(state: InputState, legal: Legal | null): StoneKind | null {
  if (state.begun || !legal) return null;
  return placeable(legal, "flat") ? "flat" : placeable(legal, "capstone") ? "capstone" : null;
}

/** The piece that the reserve shows as chosen: the piece chosen, else the default (defaultPiece). */
export const reserveChosen = (state: InputState, legal: Legal | null): StoneKind | null =>
  state.chosen ?? defaultPiece(state, legal);

/** A click on a piece of the reserve under Practice's board: it chooses the piece. A click on the chosen flat stands it
 *  up as a wall, and a click on the chosen wall lays it flat again, as on playtak. A click on the chosen capstone puts it
 *  back. The flat shown as chosen by default (defaultPiece) is the chosen flat. Null when the click does nothing. */
export function clickReserve(state: InputState, legal: Legal, piece: StoneKind): Click | null {
  const turned: StoneKind = piece === "flat" ? "wall" : piece === "wall" ? "flat" : piece;
  const chosen = reserveChosen(state, legal);
  return choosePiece({ ...state, chosen }, legal, chosen === piece ? turned : piece);
}

/** The squares that the next click can go to, as the board marks them: the squares of a legal path of the carried
 *  pieces (the square where the last pieces dropped, for one more piece, and the next one). Empty when nothing is
 *  begun. */
export function targetsOf(begun: Begun | null, rules: InputRules, legal: Legal): number[] {
  if (!begun) return [];
  const size = rules.position.size, state = { ...IDLE, begun };
  return Array.from({ length: size * size }, (_, i) => i).filter(square => {
    const where = whereOf(size, begun, square);
    return where?.at !== "from" && drop(state, begun, legal, where, 1) !== null;
  });
}

/** The board as the move begun shows it: the stack's square without the carried pieces, each square of the path with
 *  the pieces dropped on it (a wall under a capstone flattened), and the pieces still carried over the square where
 *  the last pieces dropped (`lifted`: that square, and how many of its top pieces are carried). */
export function shownOf(begun: Begun | null, position: BoardPosition):
  { position: BoardPosition; lifted: { at: number; count: number } | null } {
  if (!begun) return { position, lifted: null };
  const squares = position.squares.map(stack => [...stack]);
  const hand = squares[begun.from].splice(squares[begun.from].length - begun.count);
  let at = begun.from;
  begun.drops.forEach((d, i) => {
    at = squareAlong(position.size, begun.from, begun.direction!, i + 1)!;
    const stack = squares[at], top = stack.at(-1), dropped = hand.splice(0, d);
    if (top?.kind === "wall" && dropped[0]?.kind === "capstone") stack[stack.length - 1] = { ...top, kind: "flat" };
    stack.push(...dropped);
  });
  squares[at].push(...hand);
  return { position: { ...position, squares: squares as Stone[][] }, lifted: { at, count: hand.length } };
}

/** What the input shows of itself, for its status: whether the player uses touch, so that the texts say "tap". */
export interface InputView {
  readonly rules: InputRules | null;
  readonly legal: Legal | null;
  readonly pending: Begun | null;
  readonly refused: Refusal | null;
  readonly chosen: StoneKind | null;
  readonly placed: Placed | null;
  readonly touch: boolean;
}

const pieceWords = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;
const article = (piece: StoneKind) => `a ${piece}`;

/** The text that asks for the first click, with its verb ("Click", "tap"), and the piece that a click on an empty
 *  square places. */
const startText = (verb: string, mover: Player, piece: StoneKind) =>
  `${verb} an empty square to place ${article(piece)}, or ${verb.toLowerCase()} a stack with ${PLAYER_NAMES[mover]}'s `
  + "piece on top to move it.";

/** The piece that a click on an empty square places: the first that the reserve has, in the order flat, capstone. */
const firstPiece = (legal: Legal | null): StoneKind =>
  legal && !placeable(legal, "flat") && placeable(legal, "capstone") ? "capstone" : "flat";

/** The status line while the input is on and nothing is begun: what to do first, and how to change the piece just
 *  placed. inputStatus is null then, as the view's game interface asks, so that a page chooses where this text goes.
 *  Strict Simplified Technical English, and "Tap" on a touch screen. */
export function firstStatus(input: Pick<InputView, "touch" | "legal" | "placed" | "rules">, mover: Player): string {
  const Verb = input.touch ? "Tap" : "Click", first = startText(Verb, mover, firstPiece(input.legal));
  const placed = input.placed, size = input.rules?.position.size, next = placed && nextPiece(placed);
  if (!placed || !next || size === undefined) return first;
  const at = squareName(size, placed.at);
  return `${first} To change the ${placed.piece} on ${at} to ${article(next)}, ${Verb.toLowerCase()} ${at} again.`;
}

/** The status line: what the move begun needs next, the piece chosen, or why a click did nothing. Null when nothing
 *  is begun or chosen. Strict Simplified Technical English, with the glossary's words ("piece", "wall", "stack move":
 *  CLAUDE.md, "Writing the site's text"), and "tap" on a touch screen. */
export function inputStatus(input: InputView, mover: Player): string | null {
  const { pending: begun, refused, rules } = input;
  const verb = input.touch ? "tap" : "click", Verb = input.touch ? "Tap" : "Click";
  const first = () => startText(Verb, mover, input.chosen ?? firstPiece(input.legal));
  if (refused === "nothing") return `No move starts on this square. ${first()}`;
  if (refused === "opponent") return `${PLAYER_NAMES[1 - mover]}'s piece is on top of this stack. ${first()}`;
  if (!begun) return input.chosen ? `${Verb} an empty square to place ${article(input.chosen)}.` : null;
  if (!rules) return null;
  const from = squareName(rules.position.size, begun.from), n = carriedOf(begun);
  const why = refused === "path" ? "The pieces cannot go to this square. " : "";
  if (!begun.drops.length) {
    const fewer = begun.counts.some(c => c < begun.count);
    return `${why}You carry ${pieceWords(n)} from ${from}. ${Verb} a marked square to drop 1 piece there.`
      + (fewer ? ` To carry fewer pieces, ${verb} ${from} again.` : ` To stop, ${verb} ${from} again.`);
  }
  return `${why}You carry ${pieceWords(n)}. ${Verb} a marked square to drop 1 more piece there. To stop the move, `
    + `${verb} ${from}.`;
}
