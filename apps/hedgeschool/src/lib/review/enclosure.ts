// Enclosure as the shared packages read it (docs/design/29-shared-packages.md), and its own part of the review. The
// packages' model and analysis compute with a game (@abstractclass/analysis/game.ts): `enclosure` is Enclosure's, from
// its notation (engine/notation.ts) and its engine's fields (engine/position.ts). The site imports the review's model
// from here: the shared model's names, its types named for Enclosure's, its functions that compare moves with
// Enclosure's game given, and Enclosure's own part: the board's position, a move with the edge it cuts, the turns of the
// notation, who plays each edge of a line, the threat's turn and the texts that say "edge". The players' names and
// the score's format are the review package's (@abstractclass/review/game.ts): every game's.
import * as shared from "@abstractclass/analysis/model.ts";
import type { Game, Player } from "@abstractclass/analysis/game.ts";
import type { BranchNode as SharedNode } from "@abstractclass/analysis/analysis.svelte.ts";
import { edgeName, parseEdge, sameEdge, type Edge } from "#lib/engine/notation.ts";
import { boardPosition, playerOf, rulesOf, type DescribeReply, type GamePosition } from "#lib/engine/position.ts";
import type { EdgeInput, EdgeRules } from "#lib/board/edgeInput.svelte.ts";
import type { BoardNote } from "@abstractclass/review/notes.ts";
import type { BookPlace } from "#lib/book/place.svelte.ts";
import type { WeakWalls } from "@abstractclass/engine/protocol.ts";
import type { Display } from "./display.ts";
import { turnFromCount } from "@abstractclass/analysis/turns.ts";
import { endingWords, smallMargin, type GameWords, type LayerSetting,
         type ViewTypes } from "@abstractclass/review/game.ts";
export * from "@abstractclass/analysis/model.ts";
export { fmtScore, PLAYER_NAME } from "@abstractclass/review/game.ts";
export { edgeName, pointName, sameEdge, type Edge } from "#lib/engine/notation.ts";

export interface Region { area: number; rings: [number, number][][] }
export interface Position {
  edges: [Edge[], Edge[]];
  protected: Edge[];
  placed: Edge[];
  scores: [number, number];
  areas?: [number, number]; // the area each player encloses now, added to the score at each turn's end (the engine's)
  player: Player;
  movesLeft: number;
  regions: [Region[], Region[]];
  over: boolean; // the game has ended here (the engine's outcome)
  count?: number; // the edges played so far, forfeited ones too (the notation's edge count)
  notation?: string; // the position in the notation (the engine's describe)
}

export { turnFromCount }; // the notation's turns (the /notation page), which Blueprints shares

/** A move: an edge, or null for a timeout pass (the rest of the turn forfeited), and the enemy edge that it cut. */
export interface Move { player: Player; edge: Edge | null; cut: Edge | null }

export const otherPlayer = (p: Player): Player => (1 - p) as Player;
/** Enclosure's word for a move: the review's (enclosureView.ts) and a shared review's intro (Arrival.svelte). */
export const WORDS: GameWords = { move: "edge", moves: "edges", Move: "Edge" };
/** The area beside the scores in the players' cards (the review's, Practice's): its word, and the number's title. */
export const AREA = { word: "area", title: "The area enclosed now, added at the turn's end" } as const;
/** A move's text in the move lists (the review's, Practice's): as wide as the widest edge in the notation, 8
 *  characters (D10-G10x), in a monospaced font. */
export const MOVE_TEXT = "w-[8ch]";
/** The board's own layers in the display settings (the review's, Practice's): the regions, and the invincible edges
 *  after the area map's settings. */
export const LAYERS: LayerSetting<"regions" | "protected">[] = [
  { key: "regions", label: "Regions", help: "Shading on the areas each player encloses." },
  { key: "protected", label: "Invincible edges", help: "The edges that no player can cut in this turn.", afterMap: true },
];

/** An edge of a line, played: the edge it cuts (or null), and the regions and areas after it. An edge of the game's
 *  tree has its areas only where its position has them. */
export interface LineStep { cut: Edge | null; regions: Position["regions"]; areas?: [number, number] }

/** Who plays each of the next `n` edges from a position: the mover for the edges left in this turn, then each player
 *  for a turn of two edges. */
export function lineMovers(p: Position, n: number): Player[] {
  const movers: Player[] = [];
  let player = p.player, left = p.movesLeft;
  for (let i = 0; i < n; i++) {
    movers.push(player);
    if (--left === 0) { player = otherPlayer(player); left = 2; }
  }
  return movers;
}

/** The point that the mover of `p` clicks first to play `edge`, once the turn's edges `before` it are played: one of the
 *  mover's nodes (board/edgeInput.svelte.ts), and the edge's first where both ends are nodes. */
export function startPoint([ax, ay, bx, by]: Edge, p: Pick<Position, "edges" | "player">, before: Edge[] = []): [number, number] {
  const isNode = (x: number, y: number) =>
    [...p.edges[p.player], ...before].some(([cx, cy, dx, dy]) => (cx === x && cy === y) || (dx === x && dy === y));
  return !isNode(ax, ay) && isNode(bx, by) ? [bx, by] : [ax, ay];
}

/** The threat's turn (design 31): the line of the first choice `first` after a pass, as far as the search trusts it,
 *  cut to the turn of the side to move after the pass (`from`): what the enemy plays if the player does nothing. Its
 *  first edge where the search trusts none of the line. */
export const threatTurn = (first: Candidate, from: Position): Edge[] => shared.threatTurn(first, from.movesLeft);

/** The move as text: its edge, or "pass". */
export const moveName = (edge: Edge | null) => (edge ? edgeName(edge) : "pass");

/** The move in the record's notation: its edge with the cut mark when it cuts (`D10-G10x`), or "pass". */
export const moveNotation = (m: { edge: Edge | null; cut: Edge | null }) => `${moveName(m.edge)}${m.cut ? "x" : ""}`;

// --- Enclosure's game, as the packages take it ----------------------------------------------------------------------
/** Enclosure's types (GameTypes): a move is an edge, a position the board's, a move played has its cut, the engine's
 *  fields are describe_game's, the rules are the edge input's, and a line's step is its cut, regions and areas. The
 *  weak walls are the engine's (the protocol's). And the review's view's (ViewTypes, enclosureView.ts): the review's
 *  display settings (display.ts), the board's notes, the edge input, a point of the lattice, and the opening book's
 *  place. */
export interface Enclosure extends ViewTypes {
  move: Edge;
  position: Position;
  played: Move;
  fields: GamePosition;
  described: DescribeReply;
  rules: EdgeRules;
  step: LineStep;
  walls: WeakWalls;
  display: Display;
  note: BoardNote;
  input: EdgeInput;
  point: [number, number];
  book: BookPlace;
}

/** A move's cut edge, from describe_game's `cuts`. */
const cutOf = (cuts: string | null) => (cuts === null ? null : parseEdge(cuts));

/** Enclosure's game. An edge's name puts its lower point first (edgeName), so two edges have one name exactly when
 *  sameEdge holds. Its engine's score is in its own unit, 12 to one of Go's points (KataGame's SCORE_SCALE). */
export const enclosure: Game<Enclosure> = {
  equal: sameEdge,
  moveName,
  parseMove: parseEdge,
  position: boardPosition,
  played: (name, before, after) =>
    ({ player: playerOf(before.mover), edge: name === "pass" ? null : parseEdge(name), cut: cutOf(after.cuts) }),
  rules: rulesOf,
  step: after => ({ cut: cutOf(after.cuts), regions: boardPosition(after).regions, areas: after.areas }),
  turn: turnFromCount,
  scoreScale: 12,
};

// --- The shared types and functions, for Enclosure --------------------------------------------------------------------
export type Candidate = shared.Candidate<Edge>;
export type Analysis = shared.Analysis<Edge>;
export type ReviewData = shared.ReviewData<Enclosure>;
export type EdgeReview = shared.MoveReview<Enclosure>;
export type TurnReview = shared.TurnReview<Enclosure>;
export type Review = shared.Review<Enclosure>;
export type RankedCandidate = shared.RankedCandidate<Edge>;
/** A position of a variation, as the analysis keeps it (@abstractclass/analysis/analysis.svelte.ts). */
export type BranchNode = SharedNode<Enclosure>;

/** A shared function with Enclosure's game given: the site calls it as it called the review's model before. */
const withGame = <A extends unknown[], R>(f: (game: Game<Enclosure>, ...rest: A) => R) => (...rest: A): R => f(enclosure, ...rest);

export const review = withGame(shared.review<Enclosure>);
export const sameMove = withGame(shared.sameMove<Edge>);
export const twinsOf = withGame(shared.twinsOf<Edge>);
export const rankOf = withGame(shared.rankOf<Edge>);
export const otherCandidate = withGame(shared.otherCandidate<Edge>);
export const shownCandidates = withGame(shared.shownCandidates<Edge>);
export const judgeBranchEdge = withGame(shared.judgeBranchMove<Edge>);

// --- Enclosure's texts ----------------------------------------------------------------------------------------------
/** The note's word on what a Great does besides being the only good move (design 10): it keeps what the enemy's
 *  last turn gave. */
const KEPT_NOTE = "It keeps the gain from the enemy's last turn.";

/** A turn's note for the move list, in one line: its label, and the engine's best turn when the turn was not it. */
export function turnShortNote(t: TurnReview): string {
  if (t.label === "great") return `Great. The only good ${t.edges.length > 1 ? "edges" : "edge"}. ${KEPT_NOTE}`;
  const better = t.best && t.label !== "best" ? ` ${t.best.map(edgeName).join(" ")} was best.` : "";
  return `${t.label ? shared.LABEL_TEXT[t.label] : "Not analyzed yet"}.${better}`;
}

/** A note for the move list, in one line: the label, and the engine's choice when the edge was not it. */
export function shortNote(e: EdgeReview): string {
  if (e.label === "great") return `Great. The only good edge. ${KEPT_NOTE}`;
  // Not when the edge is Best: it may be the best edge's symmetric twin (sameMove), another edge with the same move.
  const better = e.best && e.edge && e.label !== "best" && !sameEdge(e.best.edge, e.edge) ? ` ${edgeName(e.best.edge)} was best.` : "";
  return `${e.label ? shared.LABEL_TEXT[e.label] : "Not analyzed yet"}.${better}`;
}

/** A margin in Enclosure's format: one decimal, "27.5". Its areas are exact rationals, so a margin can be any number
 *  (docs/design/24-practice.md, "Whole points"): a win that one decimal writes as 0.0 takes more decimals, "0.03"
 *  (smallMargin). */
export const fmtMargin = (m: number) => smallMargin(m) ?? m.toFixed(1);

/** The game's outcome in words, in the view's words and by its rule for a draw (endingWords). The game ended by the
 *  rules unless its last position says otherwise. */
export const endingText = (data: ReviewData): string =>
  endingWords(data, data.positions[data.moves.length]?.over ?? true, "edge", fmtMargin);
