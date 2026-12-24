// The image of a line (design 07, item 17), Enclosure's part: its words in the caption under the board and in the saved
// file's name. The caption's and the name's rule, the line that an image draws, its animation's frames, the board's
// drawing apart from the page, the caption's place and the GIF are the review package's
// (@abstractclass/review/boardImage.ts, lineImage.ts, gif.ts). The board is board/Board.svelte, with the properties of
// enclosureView.ts's `imageBoard`.
import type { CaptionWords } from "@abstractclass/review/boardImage.ts";
import { fmtScore, type Position } from "./enclosure.ts";
import { WORDS } from "./gameFacts.ts";

/** Enclosure's words, which the view gives to imageParts: "edge", the file's "hedge-school"
 *  ("hedge-school-after-edge-N-line-M.png", or "-animated.gif" for a GIF), and the area that each player encloses now,
 *  when the position has them. */
export const IMAGE_WORDS: CaptionWords<Pick<Position, "scores" | "areas">> = {
  move: WORDS.move,
  moves: WORDS.moves,
  file: "hedge-school",
  more: ({ areas }, p) => (areas ? ` and an area of ${fmtScore(areas[p])}` : ""),
};
