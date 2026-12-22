// A game with its review's notes and the player's lines as PTN, in PTN Ninja's form (docs/design/34-tak-site.md, "The
// annotated record"), so that PTN Ninja opens it with its branches and notes, and Mistak's reader (game/record.ts) gives
// the game's own line back. What each part holds, as PTN Ninja reads it:
// - A line of the player's is a branch, after the main line: a blank line, the branch's name in a comment, and its moves.
//   The name is the number, the player and the place among the others there (`{3w1}`), after the name of the branch that
//   it leaves (`{3w1/4b1}`). A branch at Black's move starts with the placeholder: PTN Ninja reads the move after `3...`
//   at a branch's start as White's. On the main line no `N...` follows a comment: PTN Ninja writes none.
// - A line after the game's last move is a note there: PTN Ninja attaches a branch only to a move that its parent has,
//   and Mistak's reader takes the next number as the main line's.
// - The engine's view after a move is PTN Ninja's engine note: the engine's name, White's advantage from -1 to +1 (the
//   win chance less the loss chance), the visits, and the engine's line from there on.
// - The review's words are a user note, which starts with `*`: PTN Ninja looks for no numbers in it.
// - A game with no result ends with no `*`: PTN Ninja reads it as Black's placeholder, and fails on it with a branch.
import type { Analysis } from "@abstractclass/analysis/model.ts";
import { opensWithStack, startTurn, writeTags } from "../game/record.ts";

/** A move of the game or of the player's lines: its path from the start, as the record writes it (`text`), the review's
 *  words on it, its quality mark, and the engine's result after it. */
export interface PtnMove { path: string[]; text: string; words: string; mark?: string; analysis?: Analysis<string> }
/** The game's moves, and the moves that follow a path: the game's own first, then the player's in the order made. */
export interface PtnGame { main: PtnMove[]; children(path: string[]): PtnMove[] }

export interface PtnInput {
  tags: Record<string, string>;
  result: string | null;
  note?: string; // before the first move
  engine?: string; // the engine's name in its notes
  engineNotes?: boolean; // whether the engine's notes are there: they are, if not said
  // For PTN Ninja's link: a position after the game's last move, which only the main line can reach there. The main
  // line goes on to it, and a note says where the game ends.
  through?: string[];
}

/** A branch as the record writes it: its name ("" for the main line) and its moves. */
interface Branch { name: string; moves: PtnMove[] }

/** The number of a record's move at the place `i` from its first, and whether it is White's. */
function numbers(tags: Record<string, string>): (i: number) => { turn: number; white: boolean } {
  const { turn, first } = startTurn(tags);
  return i => {
    const at = i + (first ? 0 : 1);
    return { turn: turn + Math.floor(at / 2), white: at % 2 === 0 };
  };
}

const goesAlong = (path: string[], along: string[]) => path.length <= along.length && path.every((move, i) => move === along[i]);

/** The main line, then each branch after the one that it leaves, in the order of its moves. */
function branchesOf(game: PtnGame, tags: Record<string, string>, through: string[] = []): Branch[] {
  const numberAt = numbers(tags), n = game.main.length, out: Branch[] = [];
  function add(name: string, start: PtnMove[]) {
    const branch: Branch = { name, moves: start }, leaving: [string, PtnMove][] = [];
    out.push(branch);
    /** The moves that take the place of `move`, each the start of a branch. */
    const leave = (others: PtnMove[]) => others.forEach((other, i) => {
      const { turn, white } = numberAt(other.path.length - 1);
      leaving.push([`${name && `${name}/`}${turn}${white ? "w" : "b"}${i + 1}`, other]);
    });
    if (!name) {
      for (let i = 0; i < n; i++) leave(game.children(game.main[i].path.slice(0, -1)).slice(1));
      if (through.length <= n) return leaving.forEach(([to, move]) => add(to, [move]));
    }
    for (;;) {
      const next = game.children(branch.moves.at(-1)?.path ?? []);
      const on = (!name && next.find(move => goesAlong(move.path, through))) || next[0];
      if (!on) break;
      leave(next.filter(move => move !== on));
      branch.moves.push(on);
    }
    leaving.forEach(([to, move]) => add(to, [move]));
  }
  add("", [...game.main]);
  return out;
}

/** The branch of PTN Ninja's that holds the position after `path`, by the name that writePtn gives it: "" for the main
 *  line, and for a position that no branch holds (one after the game's last move, without `through`). */
export const branchAt = (game: PtnGame, tags: Record<string, string>, path: string[], through?: string[]): string =>
  branchesOf(game, tags, through).find(b => b.moves.some(m => m.path.length === path.length && goesAlong(m.path, path)))?.name ?? "";

/** PTN Ninja's engine note, or "" for no result. A name holds no quotation mark, backslash or brace there. */
function engineNote(a: Analysis<string> | undefined, engine = ""): string {
  if (!a) return "";
  const value = 2 * a.blueWin - 1, first = a.candidates[0], line = first?.line ?? (first ? [first.edge] : []);
  const name = engine.replace(/["\\{}]/g, "");
  return `{${name && `name:"${name}" `}${value < -0.0005 ? "-" : "+"}${Math.abs(value).toFixed(3)} ${a.visits} visits`
    + `${line.length ? ` pv> ${line.join(" ")}` : ""}}`;
}

/** The annotated record as PTN. */
export function writePtn(game: PtnGame, { tags, result, note, engine, engineNotes = true, through = [] }: PtnInput): string {
  const numberAt = numbers(tags), n = game.main.length, goesOn = through.length > n;
  const ends = goesOn || result === "*" ? null : result;

  /** The player's line from `move` on in words, with the lines that leave it in brackets. */
  function inWords(move: PtnMove): string {
    const words: string[] = [];
    for (let at: PtnMove | undefined = move, first = true; at; first = false) {
      const { turn, white } = numberAt(at.path.length - 1);
      const others: PtnMove[] = first ? [] : game.children(at.path.slice(0, -1)).slice(1);
      words.push(`${white ? `${turn}. ` : first ? `${turn}... ` : ""}${at.text}`, ...others.map(other => `(${inWords(other)})`));
      at = game.children(at.path)[0];
    }
    return words.join(" ");
  }

  /** What follows a move: the review's words, the engine's note, and at the game's last move the lines after it. */
  function notes(move: PtnMove, last: boolean): string[] {
    return [move.words && `{*${move.words}}`, engineNotes ? engineNote(move.analysis, engine) : "",
            ...(!last ? [] : goesOn ? ["{*The game ends here.}"]
              : game.children(move.path).map(after => `{*After the game: ${inWords(after)}}`))].filter(Boolean);
  }

  function lines({ name, moves }: Branch): string {
    const out: string[] = [];
    moves.forEach((move, i) => {
      const { turn, white } = numberAt(move.path.length - 1);
      const count = move.path.length === 1 && opensWithStack(tags) ? "2" : "";
      const text = [`${count}${move.text}${move.mark ?? ""}`, ...notes(move, !name && i === n - 1)].join(" ");
      if (white) out.push(`${turn}. ${text}`);
      else if (i === 0) out.push(`${turn}. -- ${text}`);
      else out[out.length - 1] += ` ${text}`;
    });
    return out.join("\n");
  }

  const [main, ...branches] = branchesOf(game, tags, through);
  // PTN Ninja takes a komi of digits with at most `.5` after them
  const komi: Record<string, string> = tags.Komi?.trim() && Number.isFinite(Number(tags.Komi)) ? { Komi: String(Number(tags.Komi)) } : {};
  return [writeTags({ ...tags, ...komi }, ends), ...(note ? [`{*${note}}`] : []), `${lines(main)}${ends ? ` ${ends}` : ""}`,
          ...branches.map(b => `{${b.name}}\n${lines(b)}`)].join("\n\n") + "\n";
}
