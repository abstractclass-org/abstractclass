// A quiet Analysis board on each of the three sites (three-sites.ts), for a spec that needs no search: the board's
// engine turned off, and no card of a question over the board.
import type { Page } from "./page-log.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { LITE } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { keepEngineOff } from "./mistak-review.ts";
import type { SITES } from "./three-sites.ts";

export type SiteName = (typeof SITES)[number]["name"];
export const QUIET: Record<SiteName, (page: Page) => Promise<unknown>> = {
  "Hedge School": async page => {
    await keepBefore(page, CONSENT_KEY, { games: "denied" });
    await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
  },
  Cyanotype: async page => {
    await declineGames(page.context());
    await keepBefore(page, CYANOTYPE_ENGINE_KEY, { ...LITE, on: false });
  },
  Mistak: async page => {
    await declineMistakGames(page.context());
    await keepEngineOff(page);
  },
};
