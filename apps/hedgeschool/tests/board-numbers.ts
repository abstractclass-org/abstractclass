// The board's numbers and its drawn line by their edges, for the specs of the opening book (openings.spec.ts and
// book-review.spec.ts).
import type { Page } from "./page-log.ts";
import { parseEdge } from "../src/lib/engine/notation.ts";

/** An edge's line on the board, by its ends as the board draws them (y down). `of`: the line's class. */
function edgeLine(edge: string, of: string): string {
  const [ax, ay, bx, by] = parseEdge(edge);
  return `line.${of}[x1="${ax}"][y1="${18 - ay}"][x2="${bx}"][y2="${18 - by}"]`;
}
/** The board's number on an edge. */
export const numberOn = (page: Page, edge: string) =>
  page.locator(`svg.board g.candidate:has(${edgeLine(edge, "cand-hit")})`);
/** An edge of the line that the board draws. */
export const drawnEdge = (page: Page, edge: string) => page.locator(`svg.board ${edgeLine(edge, "line-edge")}`);
/** The test book's mirror pairs at the start, in its rows' order: the row's edge, then its twin. */
export const START_PAIRS = [["A10-D9", "A10-D11"], ["D10-G9", "D10-G11"], ["D10-F9", "D10-F11"], ["A10-C9", "A10-C11"]];
/** A row of the book's table that is lit. */
export const LIT = /(^| )bg-panel-2( |$)/;
