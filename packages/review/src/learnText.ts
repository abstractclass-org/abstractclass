// The words of the card of "learning from mistakes" (docs/design/35-learning-from-mistakes.md, item 3, the table), by
// the mode's step, and the card's buttons. Text that a player follows: strict Simplified Technical English. The buttons
// of the hints, of the enemy's answer and of the game's turn come with those parts (abscls-7e9.4): until then no step
// has them.
import type { GameTypes } from "@abstractclass/analysis/game.ts";
import { learnAfter, learnCounts, type LearnState, type LearnStep } from "@abstractclass/analysis/learn.ts";
import { pct } from "@abstractclass/analysis/model.ts";

/** What the texts name: the side's name, the word for what a try is (`unit`: "turn", or by edge the game's word for a
 *  move) and for a move, the game's turn with its number, the try's first move and the engine's best turn. `wait`: why
 *  the try waits, in the page's own words, where it does not wait for a worker (the network loads, or the engine
 *  failed). */
export interface LearnWords { side: string; unit: string; move: string; played: string; first: string; best: string; wait?: string }

/** The card's buttons, by what they do. `other`: the other side's mistakes. Close is beside the card's title. */
export type LearnButton = "back" | "solution" | "skip" | "next" | "resume" | "again" | "other";
const OPEN_BUTTONS: LearnButton[] = ["solution", "skip"]; // while the moment waits for a try
export const LEARN_BUTTONS: Record<LearnStep, LearnButton[]> = {
  none: ["other"], find: OPEN_BUTTONS, refused: OPEN_BUTTONS, game: OPEN_BUTTONS, first: ["back"], waiting: ["back"], evaluating: ["back"],
  deeper: ["back"], off: ["back", ...OPEN_BUTTONS], accepted: ["next"], best: ["next"], solution: ["next"], elsewhere: ["resume"],
  end: ["again", "other"],
};
/** A button's words in the state `s`. `next` says where it leads: on the last mistake, to the summary. `other`: the other
 *  side's name. */
export const learnButtonText = <G extends GameTypes>(button: LearnButton, s: LearnState<G>, other: string): string => ({
  back: "Take back", solution: "Show the solution", skip: "Skip", resume: "Back to the mistake", again: "Start again",
  next: learnAfter(s, { type: "next" }).step === "end" ? "Finish" : "Next mistake", other: `${other}'s mistakes`,
})[button];

/** The words of the state `s`: the card's text, and `short`, the sentence of it that the status line repeats on a
 *  phone. */
export function learnText<G extends GameTypes>(s: LearnState<G>, w: LearnWords): { text: string; short: string } {
  const { side, unit, move } = w, loss = s.verdict && "loss" in s.verdict ? pct(s.verdict.loss) : "";
  const same = (text: string) => ({ text, short: text });
  /** Two parts, of which the status line repeats one. */
  const parts = (before: string, short: string, after = "") => ({ text: [before, short, after].filter(Boolean).join(" "), short });
  const again = `Try another ${unit} for ${side}.`, best = `The engine's best ${unit}: ${w.best}.`;
  switch (s.step) {
    case "none": return same(`${side} has no Mistakes and no Blunders.`);
    case "find": return parts(`${side} played ${w.played}.`, `Find a better ${unit} for ${side}.`);
    case "first": return parts(`First ${move}: ${w.first}.`, `Play the second ${move}.`);
    case "waiting": return same(w.wait ?? "Waiting for the engine");
    case "evaluating": return same(`Evaluating your ${unit}…`);
    case "deeper": return parts("", `The engine is not sure about this ${unit}.`, "It searches deeper.");
    case "off": return parts("", "The engine is off.", `To evaluate your ${unit}, set the engine switch to on.`);
    case "refused": return parts("", `This ${unit} loses ${loss} of win chance.`, again);
    case "game": return parts("", `This is the ${unit} from the game.`, again);
    // No loss that reads 0.0%: the text of the number decides, also for one that rounding writes as -0.0%
    case "accepted": return parts("", `Good ${unit}.${parseFloat(loss) ? ` It loses ${loss} of win chance.` : ""}`, best);
    case "best": return same(`This is the engine's best ${unit}.`);
    case "solution": return same(best);
    case "elsewhere": return same("You are at another position.");
    case "end": {
      const { solved, shown, skipped } = learnCounts(s);
      return same(`You finished ${side}'s mistakes: ${solved} solved, ${shown} solution${shown === 1 ? "" : "s"} shown, ${skipped} skipped.`);
    }
  }
}
