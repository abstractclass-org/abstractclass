// The start that Practice's address gives after the `#` (docs/design/34-tak-site.md, "Practice against Takumi"), as the
// Analysis board's "Play the bot from here" writes it (@abstractclass/practice/practice.ts, practiceHref): `size=`, a
// board size by its name, or `position=`, a set-up start in TPS, and `record=`, the moves from the start. The engine's
// rules check the start and the moves after (review/recordCheck.ts).
import { errorSentence } from "@abstractclass/engine/errors.ts";
import { givenStart, readPasted } from "../game/paste.ts";
import { startOf, type GameRecord } from "../game/record.ts";
import { setUpStart } from "../game/tps.ts";
import { SIZES } from "../review/tak.ts";
import { PRACTICE_RULES } from "./takumi.ts";

/** What an address gives. `size`: the name of the start's size, which the settings card then has. `start`: the start in
 *  TPS, a size's empty board too, so that the moves go on the board of their own size. Null for no set-up start and no
 *  moves: the card's size alone makes that game. `record`: the moves. */
export interface Given { size?: string; start: string | null; record: GameRecord | null }
/** An address that cannot be read: what it gave, and why not, for the page's notice (PracticePage.refuse). */
export interface Unread { what: "record" | "position"; reason: string }

/** Reads the address's part after the `#`. `size`: the name of the size that the card has, for moves alone. */
export function readAddress(hash: string, size: string | undefined): Given | Unread {
  const p = new URLSearchParams(hash), text = p.get("record"), position = p.get("position");
  const board = SIZES.find(s => s.name === p.get("size")) ?? SIZES.find(s => s.name === size) ?? PRACTICE_RULES.sizes![0];
  try {
    const record = text === null ? null : readPasted(text, position, Number(board.name.split("x")[0])).record;
    const start = record ? startOf(record.tags) : position ? givenStart(position) : board.start;
    return { size: SIZES.find(s => s.start.split("/").length === start.split("/").length)?.name,
             start: record?.moves.length || setUpStart(start) ? start : null, record: record?.moves.length ? record : null };
  } catch (e) {
    return { what: text === null ? "position" : "record", reason: errorSentence(e) };
  }
}
