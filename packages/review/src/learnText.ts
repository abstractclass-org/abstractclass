// The words of the card of "learning from mistakes" (docs/design/35-learning-from-mistakes.md, item 3, the table), by
// the mode's step, and the card's buttons. Text that a player follows: strict Simplified Technical English.
import type { GameTypes } from "@abstractclass/analysis/game.ts";
import { learnAfter, learnCounts, type LearnState, type LearnStep } from "@abstractclass/analysis/learn.ts";
import { pct } from "@abstractclass/analysis/model.ts";
import type { MoveKind } from "./game.ts";

/** What the texts name: the side's name and the enemy's, the word for what a try is (`unit`: "turn", or by edge the
 *  game's word for a move) and for a move, the game's turn with its number, the try's first move and the engine's best
 *  turn. `kind`: the kind of the best turn's first move, and `ring`: the place that the hint of its start marks. `right`:
 *  the move of the game's turn that is right (learn.ts, BestStart), and the two hints are then about the other one.
 *  `answer`: the enemy's moves in the line on the board, or "". `wait`: why the try waits, in the page's own words, where
 *  it does not wait for a worker (the network loads, or the engine failed). */
export interface LearnWords {
  side: string; enemy: string; unit: string; move: string; played: string; first: string; best: string;
  right?: 0 | 1 | null; kind?: MoveKind | null; ring?: string; answer?: string; wait?: string;
}

/** The card's buttons, by what they do. `line`: the enemy's answer to a refused turn, or the game's turn after a solved
 *  mistake. `other`: the other side's mistakes. Close is beside the card's title. */
export type LearnButton = "back" | "line" | "hint" | "solution" | "skip" | "next" | "resume" | "again" | "other";
const OPEN_BUTTONS: LearnButton[] = ["hint", "solution", "skip"], DONE_BUTTONS: LearnButton[] = ["next", "line"];
export const LEARN_BUTTONS: Record<LearnStep, LearnButton[]> = {
  none: ["other"], find: OPEN_BUTTONS, refused: ["line", ...OPEN_BUTTONS], game: OPEN_BUTTONS, first: ["back"], waiting: ["back"],
  evaluating: ["back"], deeper: ["back"], off: ["back", "solution", "skip"], accepted: DONE_BUTTONS, best: DONE_BUTTONS, solution: DONE_BUTTONS,
  elsewhere: ["resume"], end: ["again", "other"],
};
export interface ButtonWords { other: string; unit: string; opponent: string }
/** A button's words in the state `s`. `next` says where it leads: on the last mistake, to the summary. `hint` keeps its
 *  words once the last hint shows (`more`: another one follows), so that no button moves under the pointer. `other`: the
 *  other side's name. `unit`: as LearnWords has it. `opponent`: the game's word (game.ts, GameWords). */
export const learnButtonText = <G extends GameTypes>(button: LearnButton, s: LearnState<G>, { other, unit, opponent }: ButtonWords, more: boolean): string => ({
  back: "Take back", solution: "Show the solution", skip: "Skip", resume: "Back to the mistake", again: "Start again",
  hint: s.hints.length > (more ? 0 : 1) ? "Next hint" : "Hint",
  line: s.step === "refused" ? `Show the ${opponent}'s answer` : `Show the game's ${unit}`,
  next: learnAfter(s, { type: "next" }).step === "end" ? "Finish" : "Next mistake", other: `${other}'s mistakes`,
})[button];

/** The words of the Report's button that opens the mode on the mistakes of `side`. The page "How a review works" names
 *  the button too (howReviews/LearnMistakes.svelte). */
export const openLearnText = (side: string): string => `Learn from ${side}'s mistakes`;

/** The words of the state `s`: the card's text, and `short`, which the status line of a phone shows: a sentence of the
 *  text, or a hint in words made short, because the line has room for some 60 letters. */
export function learnText<G extends GameTypes>(s: LearnState<G>, w: LearnWords): { text: string; short: string } {
  const { side, unit, move } = w, loss = s.verdict && "loss" in s.verdict ? pct(s.verdict.loss) : "";
  const same = (text: string) => ({ text, short: text });
  /** Two parts, of which the status line repeats one. */
  const parts = (before: string, short: string, after = "") => ({ text: [before, short, after].filter(Boolean).join(" "), short });
  const again = `Try another ${unit} for ${side}.`, best = `The engine's best ${unit}: ${w.best}.`;
  const find = `Find a better ${unit} for ${side}.`, refused = `This ${unit} loses ${loss} of win chance.`;
  if (s.asked === "line")
    return parts("", s.step === "refused" ? refused : `The game's ${unit} lost ${pct(s.moments[s.at].loss)} of win chance.`,
                 w.answer ? `${w.enemy}'s best answer: ${w.answer}.` : "");
  // The last hint's words stay while the mistake waits, and take the place of a verdict's when the player asks there
  const hint = s.step === "find" || s.asked === "hint" ? s.hints.at(-1) : undefined, next = s.step === "find" ? find : again;
  if (hint === "map") return parts(`The minus signs show where the game's ${unit} lost area for ${side}.`, next);
  const { right = null } = w;
  if (hint === "kind" && w.kind) {
    // Nothing on the board shows this hint, so the status line gives it, and not what to do next as it does beside a map
    const { noun, does = `is ${noun}`, short = noun } = w.kind;
    const said = (which: string, text: string) => ({ text, short: `${which} ${move}: ${short}.` });
    if (unit === move) return said("Best", `The best ${move} ${does}. ${next}`);
    if (right === null) return said("First", `The best ${unit} starts with ${noun}. ${next}`);
    return right === 0 ? said("Second", `The first ${move} of the game's turn is right. The best turn goes on with ${short}.`)
      : said("Other", `The second ${move} of the game's turn is right. The best turn also has ${short}.`);
  }
  if (hint === "start" && w.ring) {
    const at = w.ring;
    if (right === null) return parts("", `The engine's best ${unit} starts at ${at} (the ring).`, next);
    return right === 0 ? parts(`The first ${move} of the game's turn is right.`, `Find a different second ${move}.`, `It starts at ${at} (the ring).`)
      : parts(`The second ${move} of the game's turn is right.`, `Find the ${move} that starts at ${at} (the ring).`);
  }
  switch (s.step) {
    case "none": return same(`${side} has no Mistakes and no Blunders.`);
    case "find": return parts(`${side} played ${w.played}.`, find);
    case "first": return parts(`First ${move}: ${w.first}.`, `Play the second ${move}.`);
    case "waiting": return same(w.wait ?? "Waiting for the engine");
    case "evaluating": return same(`Evaluating your ${unit}…`);
    case "deeper": return parts("", `The engine is not sure about this ${unit}.`, "It searches deeper.");
    case "off": return parts("", "The engine is off.", `To evaluate your ${unit}, set the engine switch to on.`);
    case "refused": return parts("", refused, again);
    case "game": return parts("", `This is the ${unit} from the game.`, again);
    // No loss that reads 0.0%: the text of the number decides, also for one that rounding writes as -0.0%
    case "accepted": return parts("", `Good ${unit}.${parseFloat(loss) ? ` It loses ${loss} of win chance.` : ""}`, best);
    case "best": return same(s.verdict?.kind === "best" && s.verdict.otherMove ? `This ${unit} is in the engine's best turn too.`
      : `This is the engine's best ${unit}.`);
    case "solution": return same(best);
    case "elsewhere": return same("You are at another position.");
    case "end": {
      const { solved, shown, skipped } = learnCounts(s);
      return same(`You finished ${side}'s mistakes: ${solved} solved, ${shown} solution${shown === 1 ? "" : "s"} shown, ${skipped} skipped.`);
    }
  }
}
