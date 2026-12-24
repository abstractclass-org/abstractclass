// The image of a line (Hedge School's design 07, item 17), Blueprints' part: its words in the caption under the board
// and in the saved file's name: "move" for Hedge School's "edge", and each player's stars on the board for the area.
// The caption's and the name's rule, the line that an image draws, its frames, the image's frame and the GIF are the
// review package's (@abstractclass/review/boardImage.ts, lineImage.ts, gif.ts). The board is board/image.ts.
import { fmtScore } from "@abstractclass/review/game.ts";
import type { CaptionWords } from "@abstractclass/review/boardImage.ts";
import type { Position } from "./blueprints.ts";
import { WORDS } from "./gameFacts.ts";

/** Blueprints' words, which the view gives to imageParts: "move", the file's "cyanotype"
 *  ("cyanotype-after-move-N-line-M.png", or "-animated.gif" for a GIF), and each player's stars on the board. */
export const IMAGE_WORDS: CaptionWords<Pick<Position, "scores" | "stars">> = {
  move: WORDS.move,
  moves: WORDS.moves,
  file: "cyanotype",
  more: ({ stars }, p) => ` and ${fmtScore(stars[p])} ${stars[p] === 1 ? "star" : "stars"} on the board`,
};
