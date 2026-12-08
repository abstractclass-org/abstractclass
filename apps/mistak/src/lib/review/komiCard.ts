// The komi on Black's card (docs/design/34-tak-site.md, "The players' cards"): the cards show the flats on top, which
// leave the komi out, so Black's card names it after its flats ("2 flats +1½"), as PTN Ninja's turn indicator shows it
// after Black's flat count: beside the count that it adds to.
import type { CardKomi } from "@abstractclass/review/game.ts";

/** A komi in flats, with its sign and a half as "½": "+1½", "+½", "+2", "−1½". */
export function komiText(komi: number): string {
  const whole = Math.trunc(Math.abs(komi)), half = Math.abs(komi) % 1 ? "½" : "";
  return `${komi < 0 ? "−" : "+"}${whole || !half ? whole : ""}${half}`;
}

/** What the komi is, in the glossary's words: flats added to Black's flat count, which count only in a flat win. */
export function komiTitle(komi: number): string {
  const n = Math.abs(komi), flats = `${Number.isInteger(n) ? n : n.toFixed(1)} ${n === 1 ? "flat" : "flats"}`;
  return `Komi: ${flats} ${komi < 0 ? "taken from" : "added to"} Black's flat count. It counts only in a flat win.`;
}

/** Black's card's komi, or null at komi 0. */
export const cardKomi = (komi: number): CardKomi | null =>
  komi ? { text: komiText(komi), title: komiTitle(komi) } : null;
