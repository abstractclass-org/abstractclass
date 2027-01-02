// The words of a record's check that the sites share (design 29): how a problem names a move of a record, and what a
// page shows when the rules refuse a move. Each site checks its records with its engine (Hedge School's game/check.ts,
// Cyanotype's game/check.ts and review/recordCheck.ts) and names the move in its own notation, with its own noun for
// a move.

/** A move of a record as the subject of a problem's sentence: the move's number from 1, as the record counts it, and
 *  the move as the record writes it. `noun` is the site's word for a move ("Edge", "Move"), `index` counts the
 *  record's moves from 0, and `turn` is the number of the move's turn in the record, as each site counts it by its own
 *  rules. Commas set the turn apart, so that "Move 3 in turn 2" cannot read as the third move of turn 2:
 *  `moveName("Move", 2, "1:-1,1>2:0,3", 2)` is "Move 3 (1:-1,1>2:0,3), in turn 2,". */
export const moveName = (noun: string, index: number, notation: string, turn: number): string =>
  `${noun} ${index + 1} (${notation}), in turn ${turn},`;

/** A move that the rules refuse, in a player's words, by its name (moveName): the line of a link or of an analysis file,
 *  which holds no record that the player could check. `why` is the engine's reason, for a site whose engine gives one
 *  in words that a player can read: it follows a colon, and its sentence ends once, also when the reason brings its
 *  own full stop. `moveRefused("Move", 3, "b1", 2, "b1 is not empty")`: "Move 4 (b1), in turn 2, is not legal in its
 *  position: b1 is not empty." */
export const moveRefused = (noun: string, index: number, notation: string, turn: number, why = ""): string =>
  `${moveName(noun, index, notation, turn)} is not legal in its position${why && `: ${why.replace(/\.$/, "")}`}.`;

/** A move of a record that the rules refuse: moveRefused's words, and what to do.
 *  `illegalMoveProblem("Edge", 3, "A10-D9", 3)`: "Edge 4 (A10-D9), in turn 3, is not legal in its position. Check the
 *  record from there." */
export const illegalMoveProblem = (...refused: Parameters<typeof moveRefused>): string =>
  `${moveRefused(...refused)} Check the record from there.`;
