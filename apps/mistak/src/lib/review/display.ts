// The review's display settings on Mistak (Hedge School's design 06), kept in this browser
// (@abstractclass/review/display.ts). They are the view's (@abstractclass/review/game.ts, Display, which says what each
// does), with Hedge School's defaults. The move sounds are ticket abscls-shfz.18.14's: until then the view offers
// none, and the setting keeps Hedge School's default set (@abstractclass/site/sound.ts).
import { displayStore } from "@abstractclass/review/display.ts";
import type { Display as ViewDisplay } from "@abstractclass/review/game.ts";
import { isMoveSound, type MoveSound } from "@abstractclass/site/sound.ts";
import { DISPLAY_KEY } from "../site.ts";

export type Display = ViewDisplay & { moveSound: MoveSound };

/** Hedge School's defaults (its review/display.ts says why each). Tak has no area map yet, no weak walls and no second
 *  line on the chart: their settings stay, and the view offers no switch. */
export const DEFAULT_DISPLAY: Display = {
  judge: "turn",
  reviewFor: "both",
  win: "bar",
  layers: { candidates: true, marks: true },
  areaMap: { review: false, board: true },
  mapStyle: "ownership",
  mapMin: { ownership: 5, change: 5, difference: 5 },
  weakWalls: { review: false, board: false },
  scoreLine: true,
  areaLine: true,
  lineSteps: true,
  branchForm: "pills",
  marks: "badges",
  bookMoves: "label",
  notes: true,
  previewMoves: true,
  previewBranches: true,
  sound: true,
  moveSound: "button",
  volume: 0.4,
};

const store = displayStore(DISPLAY_KEY, DEFAULT_DISPLAY, isMoveSound);
export const loadDisplay = store.load;
export const saveDisplay = store.save;
