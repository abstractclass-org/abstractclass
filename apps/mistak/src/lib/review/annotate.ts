// A review or the Analysis board's lines as an annotated record (docs/design/34-tak-site.md, "The annotated record"): the
// shared annotated game (@abstractclass/analysis/annotate.ts), with Tak's moves, written as PTN (ptn.ts). A move that
// flattened a wall has PTN's mark `*`. PTN Ninja warns of an `Annotator` tag each time it opens a record with one, so
// the record has none: the note before the first move names the site.
import * as shared from "@abstractclass/analysis/annotate.ts";
import { writePtn, type PtnGame } from "./ptn.ts";
import { tak, type Played, type Tak } from "./tak.ts";

export type AnnotateInput = shared.AnnotateInput<Tak>;

const playedText = (move: Played): string => `${move.edge ?? ""}${move.flattened ? "*" : ""}`;

/** The review's game with its notes and the player's lines, for PTN's writer. */
export const ptnGame = (input: AnnotateInput): PtnGame => shared.annotatedGame(tak, playedText, input);

/** The annotated record. */
export const annotatedRecord = (input: AnnotateInput): string => writePtn(ptnGame(input), input);
