// The komi on Black's card (docs/design/34-tak-site.md, "The komi"): the cards show the flats on top, which leave the
// komi out, so Black's card names it. Two looks, for a choice of one (abscls-shfz.18.20): "a" after Black's flats, as
// PTN Ninja's bar puts it after Black's flat count ("2 flats +1½"), and "b" as a tag on the name's line, as PlayTak
// shows a rule's tag above its board ("Komi +1½"). The look is "a" unless the browser keeps "b" under KOMI_LOOK_KEY.
// The build keeps one look and drops the switch.
import type { CardKomi } from "@abstractclass/review/game.ts";

/** The browser's key of the look: "a" or "b". */
export const KOMI_LOOK_KEY = "mistak-komi-look";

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

/** Black's card's komi in a look, or null at komi 0. */
export function cardKomi(komi: number, look: "a" | "b"): CardKomi | null {
  if (!komi) return null;
  const text = komiText(komi);
  return look === "b" ? { text: `Komi ${text}`, title: komiTitle(komi), place: "tag" }
    : { text, title: komiTitle(komi), place: "count" };
}

/** The look that the browser keeps: "b", else "a". */
export function komiLook(): "a" | "b" {
  try {
    return globalThis.localStorage?.getItem(KOMI_LOOK_KEY) === "b" ? "b" : "a";
  } catch {
    return "a";
  }
}
