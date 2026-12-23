// A review shared by link (Hedge School's design 13, item 8, as on Cyanotype): the game's record, the player's
// variations, and what the review ran with (the engine's build, the network, the review's visits), packed after the
// review's `#` (`/review#packed=…`). The browser never sends that part of an address to a server. The link holds no
// engine results: the recipient's browser reviews the game again. The format is the shared one
// (@abstractclass/analysis/share.ts). The tags carry the start (`Size`, `TPS`) and the komi.
//
// Tak's part: each move by its one spelling (notation.ts), as its kind in 2 bits (0 a flat, 1 a wall, 2 a capstone, 3 a
// stack move), then its square's file and rank in 3 bits each. A stack move then has its count less 1 in 3 bits, its
// direction in 2 bits, and one bit after each piece but the last: 1 where a drop ends. So a placement costs 8 bits, and
// a stack move of one piece 13.
import * as shared from "@abstractclass/analysis/share.ts";
import type { BitReader, BitWriter, MoveCode, ReviewRun, SharedReview } from "@abstractclass/analysis/share.ts";
import type { KeptNode } from "@abstractclass/analysis/kept.ts";
import { readMove } from "./notation.ts";
import { readResult, writeRecord, type GameRecord } from "./record.ts";
export type { ReviewRun, SharedReview } from "@abstractclass/analysis/share.ts";

const FLAT = 0, WALL = 1, CAP = 2, STACK = 3;
const DIRECTIONS = "<>+-";
/** A move's one spelling: a placement's piece and square, or a stack move's count, square, direction and drops. */
const MOVE = /^(?:([SC])|([2-8]))?([a-h])([1-8])(?:([<>+-])([1-8]*))?$/;
const broken = () => new Error("the link is broken");

/** Tak's moves in the link. A move that the notation refuses is a broken link. */
export const TAK_CODE: MoveCode = {
  put(w: BitWriter, name: string) {
    const m = MOVE.exec(name);
    if (!m) throw new Error(`${name}: not a move's one spelling`);
    const [, piece, count, file, rank, direction, drops] = m;
    w.put(direction ? STACK : piece === "S" ? WALL : piece === "C" ? CAP : FLAT, 2);
    w.put(file.charCodeAt(0) - 97, 3);
    w.put(Number(rank) - 1, 3);
    if (!direction) return;
    const carried = Number(count ?? 1), ends = new Set<number>();
    w.put(carried - 1, 3);
    w.put(DIRECTIONS.indexOf(direction), 2);
    let sum = 0;
    for (const d of drops.slice(0, -1)) ends.add((sum += Number(d)));
    for (let i = 1; i < carried; i++) w.bit(ends.has(i) ? 1 : 0);
  },
  get(r: BitReader): string {
    const kind = r.get(2), file = String.fromCharCode(97 + r.get(3)), square = file + (r.get(3) + 1);
    let name: string;
    if (kind !== STACK) name = (kind === WALL ? "S" : kind === CAP ? "C" : "") + square;
    else {
      const carried = r.get(3) + 1, direction = DIRECTIONS[r.get(2)], drops: number[] = [1];
      for (let i = 1; i < carried; i++) {
        if (r.bit()) drops.push(1);
        else drops[drops.length - 1]++;
      }
      name = (carried > 1 ? carried : "") + square + direction + (drops.length > 1 ? drops.join("") : "");
    }
    const read = readMove(name);
    if (typeof read === "string" || read.name !== name) throw broken();
    return name;
  },
};

/** The text after `#packed=` for a shared review. */
export const encodeShare = (s: SharedReview): string => shared.encodeShare(s, TAK_CODE);

/** A shared review from the text after `#packed=`. Throws an Error that says what is wrong with the link. */
export const decodeShare = (text: string): SharedReview => shared.decodeShare(text, TAK_CODE);

/** The link that shares a review: its game's record, its variations, and what the review ran with. */
export const reviewLink = (origin: string, record: GameRecord, branches: KeptNode[], run: ReviewRun): string =>
  shared.reviewLink(origin, run, record, branches, TAK_CODE);

/** The game's record from a shared review: its tags (with its start and its komi), then its moves. The link has no
 *  flattening marks: the import marks them from the engine's check, as for any record. The result after the moves is the
 *  `Result` tag's, when the reader knows it as one. Any other value (PGN's `?`) stays in the tag alone, and the game has
 *  no result. */
export function sharedRecord(s: SharedReview): string {
  const tag = s.tags.Result ?? "*", result = readResult(tag.trim()) ?? "*";
  return writeRecord({ tags: s.tags, moves: s.moves, marked: s.moves.map(() => false), result }, tag);
}
