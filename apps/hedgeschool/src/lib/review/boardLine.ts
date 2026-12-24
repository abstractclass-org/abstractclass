// A line of the view as Hedge School's board draws it (board/Board.svelte), for the review's board
// (EnclosureBoard.svelte), the area map and the image of a line (enclosureView.ts).
import type { BoardLineEdge } from "#lib/board/Board.svelte";
import type { LineMove } from "@abstractclass/review/game.ts";
import type { Enclosure } from "./enclosure.ts";

/** Each edge of the line with its mover, and, once the rules have played it, the edge it cuts and the regions after
 *  it. */
export const boardLine = (line: LineMove<Enclosure>[]): BoardLineEdge[] =>
  line.map(l => ({ edge: l.move, player: l.player, cut: l.step?.cut, regions: l.step?.regions }));
