// The examples of the Notation page (routes/notation/+page.svelte), in a module so that the page shows the same text
// that notationExamples.test.ts gives to Mistak's own reader. Each one is written by hand (design 34, item 14): no real
// game, position or player, and no number from an engine.

/** Moves in every form that the page shows. */
export const MOVES = {
  flat: "a1", wall: "Sd3", capstone: "Cb4", flatByLetter: "Fa1",
  spread: "3b2+111", allOnNext: "4c3>", one: "a1>",
  shortOne: "c3>", shortDrops: "3b2+12", long: "1e4<1", shortOfLong: "e4<",
};

/** A game's start: White's road of flats on rank 3 is one square short after move 7, so the move carries the mark of
 *  tak. Black's capstone flattens White's wall in move 5. */
export const FIRST_PAIR = "1. a6 f1";
export const RECORD = `[Size "6"]
[Komi "2"]
[Player1 "Ana"]
[Player2 "Bo"]

${FIRST_PAIR}
2. c3 d4
3. d3 c4 {Black builds towards the centre.}
4. Sd5 Cc5
5. e3 c5>*
6. b3 e4
7. a3' f3`;

/** The parts of the annotated record that the page explains one by one. */
export const WORDS = "{*Blunder. c4 was best.}";
/** The engine's note by its parts. Its line starts with another move than the one that WORDS names: WORDS is about
 *  White's move, and the line starts with Black's answer. */
export const NOTE = { name: 'name:"Takumi"', value: "-0.200", visits: "512 visits", line: "pv> e3 c2" };
export const ENGINE_NOTE = `{${NOTE.name} ${NOTE.value} ${NOTE.visits} ${NOTE.line}}`;
export const VARIATION = "{3w1}";
export const INNER_VARIATION = "{3w1/4b1}";
export const BLACK_FIRST = "3. -- e3";
/** The annotated record, as the site writes it (review/ptn.ts). */
export const ANNOTATED = `[Player1 "Ana"]
[Player2 "Bo"]
[Size "6"]
[Komi "2"]

{*Reviewed by Mistak.}

1. a6 f1
2. c3 d4
3. d3?? ${WORDS} ${ENGINE_NOTE} c4
4. e3 c5

${VARIATION}
3. c4 d3
4. e4 f4

${INNER_VARIATION}
4. -- e5

{3b1}
${BLACK_FIRST}
`;
/** The note at the last move for a line after it, and the note there in the link to PTN Ninja. */
export const AFTER_THE_GAME = "{*After the game: 5. d5 e4}";
export const GAME_ENDS = "{*The game ends here.}";

/** Positions: the empty board, the position after the first pair, and a stack. */
export const EMPTY = "x6/x6/x6/x6/x6/x6 1 1";
export const AFTER_ONE = "2,x5/x6/x6/x6/x6/x5,1 1 2";
export const TWO_FLATS = "12";
export const STACK = "2211C";
