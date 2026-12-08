// The words of a record's check that the sites share (design 29): what a page shows when the rules refuse a move of a
// record. Each site checks its records with its engine (Hedge School's game/check.ts, Cyanotype's review/recordCheck.ts)
// and names the move in its own notation, with its own noun for a move.

/** A move of a record that the rules refuse, in a player's words: the move's number from 1, as the record counts it,
 *  the move as the record writes it, and what to do. `noun` is the site's word for a move ("Edge", "Move"), `index`
 *  counts the record's moves from 0, and `turn`, when the site gives it, is the number of the move's turn in the
 *  record. `illegalMoveProblem("Edge", 3, "A10-D9")`: "Edge 4 (A10-D9) is not legal in its position. Check the record
 *  from there." */
export const illegalMoveProblem = (noun: string, index: number, notation: string, turn?: number): string =>
  `${noun} ${index + 1} (${notation})${turn === undefined ? "" : `, in turn ${turn},`} is not legal in its position. `
  + "Check the record from there.";
