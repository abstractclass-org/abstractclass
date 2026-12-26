// The komi that a game's network learned (Hedge School's design 24, item 15, "The komi's range"): the review and the
// Analysis board open a record's komi up to the engine's cap (the record's limit, record.ts), and past the range that
// the network learned they say so, as the engine's numbers there can be far off.
import { komiRange, withUnit, type KomiUnit } from "@abstractclass/record/record.ts";

/** The komi, either way, out to which each game's network learned it, in points. Enclosure's run and Blueprints' run
 *  (StampDuty's) train komi in every self-play game out to ±3,000 points (Hedge School's design 24, "The komi's range",
 *  and design 33, "The komi"). Past it, Blueprints' lead follows the komi out to 10,000 points, with its visits spread
 *  over more moves, and not at 30,000 (decisions/product.md, "A komi past the network's trained range"). */
export const TRAINED_KOMI = { enclosure: 3000, blueprints: 3000 } as const;

/** The notice of a game whose komi is past the range `trained`, either way, or null within it (at the range's end too)
 *  and with no range (a site that gives its view none). Text that a player follows: strict Simplified Technical
 *  English. "This game has a komi of 5,000 points. The engine learned komi only from -3,000 to 3,000 points. At this
 *  komi, the engine's numbers can be very incorrect." `unit`: the komi's unit (KomiUnit: Hedge School's none). */
export const trainedKomiNotice = (komi: number, trained: number | undefined, unit: KomiUnit = "points"): string | null =>
  trained !== undefined && Math.abs(komi) > trained
    ? `This game has a komi of ${withUnit(komi.toLocaleString("en"), unit)}. The engine learned komi only ` +
      `${komiRange(trained, unit)}. At this komi, the engine's numbers can be very incorrect.`
    : null;
