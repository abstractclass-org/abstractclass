// Tak's view for the shared review (@abstractclass/review/game.ts, ViewGame; docs/design/34-tak-site.md, "The
// review"): the game (tak.ts), its board with the review's marks (ReviewBoard.svelte), the move's shape in the lists,
// the players' names and numbers, the texts, the move sounds and the image. The players are White and Black. The
// score is the flat count, in flats: the cards show each player's flats on top, and the pieces left in reserve under
// them, which have no line on the chart. The move sounds are Hedge School's (@abstractclass/site/sound.ts), and a stack
// move that covers an opponent's piece has the removal's sound (sound.ts). No area map, no weak walls and no opening
// book.
import type { ImageBoard, ViewGame } from "@abstractclass/review/game.ts";
import type { ComponentProps } from "svelte";
import type { SkeletonParts } from "@abstractclass/review/ReviewView.svelte";
import { imageParts, joinedSvg } from "@abstractclass/review/boardImage.ts";
import { BRUSH_KEYS } from "@abstractclass/review/notes.ts";
import { playMove, preload } from "@abstractclass/site/sound.ts";
import SoundSettings from "@abstractclass/site/SoundSettings.svelte";
import { inputStatus } from "../board/input.ts";
import { TakInput } from "../board/takInput.svelte.ts";
import { NETWORKS, networkMB, networkName } from "../analysis/engineSettings.ts";
import { ENGINE_NAME, SITE_NAME } from "../site.ts";
import { loadDisplay, saveDisplay } from "./display.ts";
import EmptyBoard from "./EmptyBoard.svelte";
import { GAME_FACTS } from "./gameFacts.ts";
import { cardKomi } from "./komiCard.ts";
import MoveShape from "./MoveShape.svelte";
import { reserveText, skeletonReserve, WIDEST_RESERVE } from "./reserve.ts";
import ReviewBoard from "./ReviewBoard.svelte";
import { endingText, fmtMargin, lineMovers, shortNote, tak, turnShortNote, type Tak } from "./tak.ts";
import { FILE_WORDS, imageCaption } from "./takImage.ts";

/** The board's box in one column: the window's width, and the room under the board for the pieces' row. */
const ONE_COLUMN_HEIGHT = "calc(100vw + 4.5rem)";

/** No moves for the board of an image: it takes none. */
const STILL = new TakInput(() => {}, () => {});

/** The board's properties for an image: the position, the move that led to it, the line and the notes, with no
 *  candidates and no labels. */
export const imageBoard = (b: ImageBoard<Tak>): ComponentProps<typeof ReviewBoard> => ({
  position: b.position, last: b.last, earlier: [], candidates: [], pointed: null, line: b.line.length ? b.line : null,
  lineShape: "circle", preview: null, previewPlayer: 0, marks: [], layers: b.layers, input: STILL, inputOn: false,
  areaMap: null, areaOf: null, walls: null, notes: b.notes, oncandidate: () => {}, oncandidateclick: () => {},
  onpointat: () => {}, image: true,
});

/** The board's drawing for an image: its SVG, in its own proportions (the room over the board for the tallest pile). */
export const boardSvg = joinedSvg("[data-board-image]", "svg.board");

export const takView: ViewGame<Tak> = {
  ...tak,

  Board: ReviewBoard,
  EmptyBoard,
  box: { form: "fill", oneColumn: ONE_COLUMN_HEIGHT },
  layers: [],
  // Hedge School's keys for the notes' colours, as chessground picks its brushes (ReviewBoard.svelte draws the notes)
  noteKeys: BRUSH_KEYS,

  input: (play, replace) => new TakInput(play, replace),
  inputStatus,
  clicks: [
    ["Click an empty square", "Place a flat. To place a wall or a capstone, click the piece again, or choose the piece first"],
    ["Click the piece that you just placed", "Change it: a flat to a wall, a wall to a capstone, a capstone to a flat"],
    ["Click a stack that you control", "Pick up as many pieces as you can carry. Click the stack again to carry one fewer"],
    ["Click a square next to the stack, then the squares after it", "Drop the lowest piece that you carry. Click the same square again to drop one more there"],
    ["Right-click a square, or right-drag to another square", "Highlight the square, or draw an arrow, as a note. Do it again to remove the note. Do it in another colour (below) to change the colour of the note"],
    ["Click the board", "Clear the position's notes"],
  ],

  notation: played => played.edge ?? "",
  lineNotation: move => move,
  Shape: MoveShape,
  shape: {
    name: "Pieces",
    help: "Each move as a small piece or arrow, or its notation. A placement is the piece that it places, in the mover's colour. A stack move is an arrow in its direction. In the engine's line, the board numbers the moves.",
  },
  // PTN's moves run from 2 characters (a1) to 9 (6a1>1113, on 6x6 and less): two moves fit a row of the move list
  moveText: "min-w-[7ch]",
  engineName: ENGINE_NAME,
  nameText: "w-[9ch] font-mono",
  twinWords: "Same position",
  oneMoveATurn: GAME_FACTS.oneMoveATurn,
  // The network's lead is not trained (design 34, "The lead"): the page shows no lead, and the threat's size and a
  // candidate's cost are in win chance alone
  noLead: true,
  noLearn: GAME_FACTS.noLearn,

  movesLeft: () => 1,
  lineMovers,
  treeStep: (played, after) => ({ flattened: played.flattened, reserves: after.reserves, flats: after.scores,
                                  squares: after.squares }),

  second: {
    of: (p, step) => {
      const r = step ? step.reserves : p.reserves;
      return [r[0].stones + r[0].capstones, r[1].stones + r[1].capstones];
    },
    word: "in reserve",
    title: "The pieces left in reserve",
    after: "The pieces in reserve after",
    name: "Reserve",
    card: {
      of: (p, step) => {
        const r = step ? step.reserves : p.reserves;
        return [reserveText(r[0]), reserveText(r[1])];
      },
      widest: WIDEST_RESERVE,
    },
  },
  score: {
    word: "flats",
    chart: {
      legend: "Flat count difference",
      name: "Flat count",
      setting: "Flat count line",
      help: "Shown when a review opens: the difference of the players' flats on top after each move, above the middle when White has more. Its box under the chart shows or hides it for the moment.",
    },
    card: p => p.flats,
    // The cards' flats leave the komi out: Black's card names it (komiCard.ts)
    komi: cardKomi,
  },
  players: GAME_FACTS.players,

  words: GAME_FACTS.words,
  ending: endingText,
  fmtMargin,
  shortNote,
  turnShortNote,

  display: { load: loadDisplay, save: saveDisplay },
  sounds: {
    Settings: SoundSettings,
    play: (volume, set, played) => void playMove(volume, set, played?.covers),
    preload,
  },

  networks: {
    offered: NETWORKS,
    name: networkName,
    mb: networkMB,
    help: board => `The network that ${board ? "searches the positions" : "reviews the game"}. A change ${board ? "searches the positions again" : "reviews the game again"}. A network downloads once, and the browser keeps it.`,
  },

  image: imageParts({
    Board: ReviewBoard,
    props: imageBoard,
    svg: boardSvg,
    words: FILE_WORDS,
    caption: imageCaption,
    site: SITE_NAME,
  }),
};

/** The view's parts for the skeleton of a game that opens after `moves` from `start` (TPS), with the gauge or the bar:
 *  its cards hold the reserve of that position (reserve.ts). */
export const skeletonView = (gauge: boolean, start: string | null | undefined, moves: readonly string[] = []): SkeletonParts =>
  ({ ...takView, second: { word: takView.second!.word, card: { widest: skeletonReserve(gauge, start, moves) } } });
