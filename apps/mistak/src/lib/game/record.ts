// Tak's game record: a PTN file (docs/design/34-tak-site.md, item 6), with Tak's moves (notation.ts) and its start in TPS
// (tps.ts). The reader is the shared one, in PTN's form (@abstractclass/record/record.ts): it keeps the main line and the
// tags. A record names its board by its `Size` tag or by a set-up start's `TPS` tag.
//
// The reader checks the notation, not the rules: the engine checks that each move is legal, that its `*` is true and
// that the reserve tags are the size's (review/recordCheck.ts), and the import refuses a size, an opening or a komi
// that the network does not learn (takeRecord).
import * as shared from "@abstractclass/record/record.ts";
import { moveName } from "@abstractclass/record/check.ts";
import { komiLimit, LEARNED_SIZES, TRAINED_SIZES } from "./komi.ts";
import { readMove } from "./notation.ts";
import { BARE_COMMA, emptyBoard, readPosition, setUpStart, writePosition } from "./tps.ts";
export { RecordError } from "@abstractclass/record/record.ts";

/** A game record of Tak: `marked` gives, by move, whether the record marks it as a flattening (`*`). The `result` is
 *  PTN's, `*` for a game with no result yet, or null where the record gives none. */
export type GameRecord = shared.GameRecord<boolean>;

/** PTN's tags in the order in which a record writes them, playtak's: a tag's name reads in any case. */
const TAGS = ["Site", "Event", "Date", "Time", "Round", "Player1", "Rating1", "Player2", "Rating2", "Clock", "Points",
              "Result", "Size", "Komi", "Flats", "Caps", "Flats1", "Caps1", "Flats2", "Caps2", "Opening", "TPS", "PlayTakID"];

const OPENINGS = ["swap", "no-swap", "double black stack"] as const;
export type Opening = (typeof OPENINGS)[number];

/** A tag's value, or null for none. */
const value = (tags: Record<string, string>, name: string): string | null => shared.tagValue(tags[name]);

/** The opening of a record: the swap opening without an `Opening` tag. Null for a tag that names none. */
export function openingOf(tags: Record<string, string>): Opening | null {
  const named = (value(tags, "Opening") ?? "swap").toLowerCase();
  return OPENINGS.find(o => o === named) ?? null;
}

/** The start of a record that the reader took, in TPS's one spelling: its `TPS` tag's, or its size's empty board. */
export function startOf(tags: Record<string, string>): string {
  const tps = value(tags, "TPS");
  if (tps === null) return emptyBoard(Number(value(tags, "Size")));
  const position = readPosition(tps);
  return typeof position === "string" ? tps : writePosition(position);
}

/** What is wrong with the tags of the reserve (`Flats` and `Caps`, and `Flats1` to `Caps2` for one player each), or
 *  null: another reserve is another game, which the engine would play with the size's own. `own` is each player's
 *  reserve on an empty board of `size`, from the engine (review/recordCheck.ts). A tag that names the size's own count
 *  is taken, as playtak writes it on every game. */
export function reservesProblem(tags: Record<string, string>, size: number,
                                own: { stones: number; capstones: number }): string | null {
  for (const [kind, what] of [["Flats", "stones"], ["Caps", "capstones"]] as const) {
    for (const player of ["", "1", "2"]) {
      const tag = kind + player, count = value(tags, tag);
      if (count !== null && Number(count) !== own[what])
        return `${shared.quotedTag(tag, count)} must be ${own[what]}, each player's ${what} on ${size} × ${size}`;
    }
  }
  return null;
}

/** What is wrong with a record's tags. `trained`: the game must be of a size and an opening that the network learns. A
 *  problem that makes the record unreadable comes first, then the size and the opening. The komi comes last (the shared
 *  reader checks it after these), and the engine checks the reserve (reservesProblem). */
function tagsProblem(tags: Record<string, string>, trained: boolean): ReturnType<shared.Ptn["tagsProblem"]> {
  const size = value(tags, "Size"), tps = value(tags, "TPS");
  const named = (tag: string) => shared.quotedTag(tag, tags[tag]);
  if (value(tags, "Position") !== null)
    return { tag: "Position", problem: `${named("Position")}: a Tak record gives its start in a TPS tag, not in a Position tag` };
  if (size !== null && !/^[3-8]$/.test(size)) return { tag: "Size", problem: `${named("Size")} must be a number from 3 to 8` };
  let side = Number(size);
  if (tps !== null) {
    const position = readPosition(tps);
    if (typeof position === "string") {
      const [problem, whatToDo] = position === BARE_COMMA.join(". ") ? BARE_COMMA : [position];
      return { tag: "TPS", problem: `${named("TPS")}: ${problem}`, whatToDo };
    }
    if (size !== null && side !== position.size)
      return { tag: "Size", problem: `${named("Size")} is not the size of the TPS tag's board (${position.size})` };
    side = position.size;
  } else if (size === null) return { tag: null, problem: "the record must have a Size tag, such as [Size \"6\"]" };
  const opening = openingOf(tags);
  if (opening === null) return { tag: "Opening", problem: `${named("Opening")} must be one of ${OPENINGS.join(", ")}` };
  if (trained && !TRAINED_SIZES.includes(side)) {
    const problem = `${LEARNED_SIZES}, so the site does not take a game of another size`;
    return size === null ? { tag: null, problem: `${problem}: ${side}` } : { tag: "Size", problem: `${named("Size")}: ${problem}` };
  }
  if (trained && opening !== "swap")
    return { tag: "Opening", problem: `${named("Opening")}: the engine learned the swap opening only, so the site does not take ` +
      "a game with another opening" };
  return null;
}

/** A result in its one spelling, or null. playtak writes `0-0` for a game with no result. */
export function readResult(word: string): string | null {
  const result = word.toUpperCase();
  if (result === "*" || result === "0-0") return "*";
  if (result === "1/2" || result === "1/2-1/2") return "1/2-1/2";
  return /^(?:[RF1]-0|0-[RF1])$/.test(result) ? result : null;
}

/** The number of a record's first move, and whether it is White's. */
function startTurn(tags: Record<string, string>): { turn: number; first: boolean } {
  const position = readPosition(startOf(tags));
  return typeof position === "string" ? { turn: 1, first: true } : { turn: position.number, first: position.player === 1 };
}

/** Whether a record's first move is the first of the double black stack opening, which PTN writes with a 2 (`2a1`) and
 *  the engine names without it (`a1`), the form to which ptn.ninja normalizes it. */
export const opensWithStack = (tags: Record<string, string>): boolean =>
  openingOf(tags) === "double black stack" && setUpStart(startOf(tags)) === undefined;

/** Tak's moves, marks, starts and tags, for the shared record. `trained`: for a game that comes in (tagsProblem). */
const notation = (trained: boolean): shared.Notation<boolean> => ({
  read(word, { tags, first }) {
    const stack = first && opensWithStack(tags) && /^2[a-h][1-8](?!.*[<>+-])/i.test(word);
    const move = readMove(stack ? word.slice(1) : word);
    return stack && typeof move !== "string" ? { ...move, markAt: move.markAt + 1 } : move;
  },
  mark: flattens => (flattens ? "*" : ""),
  none: false,
  start: startTurn,
  maxKomi: tags => komiLimit(startOf(tags)),
  komiWords: { unit: "flats", example: "2" },
  ptn: {
    result: readResult,
    tagName: name => [...TAGS, "Position"].find(tag => tag.toLowerCase() === name.toLowerCase()) ?? name,
    tagsProblem: tags => tagsProblem(tags, trained),
  },
});
const moveNotation = notation(false), takenNotation = notation(true);

/** A number of more than 20 digits in a refusal's sentence: its first 10 digits stay, and "…" stands for the others, also
 *  for those that the shared reader cut (quoted). The reader takes a number of any length, such as a TPS tag's number of
 *  the move, and its sentences quote the record. */
const LONG_NUMBER = /(\d{10})\d{11,}…?/g;

/** The shared reader's record of a text. A RecordError keeps its offset and its words, and its long numbers are short
 *  (LONG_NUMBER). */
function read(text: string, how: shared.Notation<boolean>): GameRecord {
  try {
    return shared.readRecord(text, how);
  } catch (e) {
    if (!(e instanceof shared.RecordError)) throw e;
    throw new shared.RecordError(e.problem.replace(LONG_NUMBER, "$1…"), e.offset, e.whatToDo);
  }
}

/** Reads a game record. Throws a RecordError with the offset of the first problem. */
export const parseRecord = (text: string): GameRecord => read(text, moveNotation);

/** Reads a game record that comes in (the import). Throws a RecordError as parseRecord does, and for a size or an
 *  opening that the network does not learn: the engine gives no true values for such a game. */
export const takeRecord = (text: string): GameRecord => read(text, takenNotation);

/** Adds `*` to every flattening that has none yet. `flattens` is by move, from the engine. */
export const markFlattenings = (text: string, record: GameRecord, flattens: boolean[]): string =>
  shared.markMoves(text, record, flattens, moveNotation);

/** A turn of a record as it is written: its number, and each player's move, null where the record has none (Black's
 *  move comes first from a set-up start, and the last turn can have White's alone). */
export interface Turn { number: number; white: string | null; black: string | null }

/** The turns of a record, in its moves' one spelling. */
export function turnsOf({ tags, moves, marked }: Pick<GameRecord, "tags" | "moves" | "marked">): Turn[] {
  const { turn, first } = startTurn(tags);
  const written: (string | null)[] = moves.map((move, i) => (i === 0 && opensWithStack(tags) ? "2" : "") + move + (marked[i] ? "*" : ""));
  if (!first) written.unshift(null);
  const turns: Turn[] = [];
  for (let i = 0; i < written.length; i += 2)
    turns.push({ number: turn + i / 2, white: written[i], black: written[i + 1] ?? null });
  return turns;
}

/** The number of a record's move at the place `i` from its first, and whether it is White's. */
export function numbering(tags: Record<string, string>): (i: number) => { turn: number; white: boolean } {
  const { turn, first } = startTurn(tags);
  return i => {
    const at = i + (first ? 0 : 1);
    return { turn: turn + Math.floor(at / 2), white: at % 2 === 0 };
  };
}

/** The record's move at `i`, counted from its first, as the sites' shared words take a move (moveName in
 *  @abstractclass/record's check.ts): the noun, the place, the move as the record writes it, and its turn. The turn is
 *  the number that PTN writes before the move. */
export const namedMove = (record: Pick<GameRecord, "tags" | "moves" | "marked">, i: number) =>
  ["Move", i, record.moves[i] + (record.marked[i] ? "*" : ""), numbering(record.tags)(i).turn] as const;

/** What is wrong with the record's mark `*` on its move at `i`, which flattens no wall. */
export const markProblem = (record: Pick<GameRecord, "tags" | "moves" | "marked">, i: number): string =>
  `${moveName(...namedMove(record, i))} has the mark *, but the move flattens no wall.`;

/** A record's tags as it writes them, a line for each, in PTN's order. The `Result` tag is `result` as given, and null
 *  or `*` writes none, as ptn.ninja takes no `*` there. A tag's value holds no `"`, because PTN has no escapes: it is
 *  written as two `'`, as ptn.ninja writes it. */
export function writeTags(tags: Record<string, string>, result: string | null): string {
  const all: Record<string, string> = { ...tags };
  delete all.Result;
  if (result !== null && result !== "*") all.Result = result;
  const names = [...TAGS.filter(name => name in all), ...Object.keys(all).filter(name => !TAGS.includes(name))];
  return names.map(name => `[${name} "${all[name].replaceAll('"', "''")}"]`).join("\n");
}

/** Writes a game record: its tags (writeTags), then a line for each number, with the result after the last move.
 *  `resultTag` is the `Result` tag's value: the result, if not given. */
export function writeRecord({ tags, moves, marked, result }: Pick<GameRecord, "tags" | "moves" | "marked" | "result">,
                            resultTag = result): string {
  const lines = turnsOf({ tags, moves, marked }).map(({ number, white, black }) =>
    `${number}. ${white ?? "--"}${black === null ? "" : ` ${black}`}`);
  return `${writeTags(tags, resultTag)}\n\n${lines.join("\n")} ${result ?? "*"}\n`;
}

/** The players' names from the record's tags, `Player1` White's and `Player2` Black's, or the player's colour where a
 *  tag is missing or "?". The shared parts name the players `blue` (the first player) and `red`. */
export function playerNames(tags: Record<string, string>): { blue: string; red: string } {
  const name = (tag: string, side: string) => value(tags, tag) ?? side;
  return { blue: name("Player1", "White"), red: name("Player2", "Black") };
}
