// Which boards that an address brings to the Analysis board count as an import (Hedge School's design 17), on the three
// sites. A board that a page of the site itself brings (the address's `via`: the editor, New, Practice, Your games, and
// Hedge School's Openings) counts as neither an import nor a load, whether it opens or is refused. The same board from
// a link counts as an import, or as a failed one. The boards are a start alone, so the board kept here has no moves,
// and nothing asks which board to keep. The engine is off. No request reaches PostHog (posthog.ts). Cyanotype's case
// skips when CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none. Run:
// npm run test:layout -- tests/analysis-own-via.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";
import { STANDARD_START } from "../src/lib/engine/notation.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { STANDARD_START as CYANOTYPE_START } from "../../cyanotype/src/lib/game/position.ts";
import { CYANOTYPE, LITE, noReview } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, keepEngineOff } from "./mistak-review.ts";
import { keepBefore } from "./keep-before.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons } from "./posthog.ts";

/** The pages of every site that bring a board to its Analysis board. */
const OWN = ["editor", "new", "practice", "your_games"];
/** Each site: its address, why its case skips, its own pages, its engine turned off, and a start that opens. */
const SITES = [
  { name: "Hedge School", origin: undefined, skip: async () => "", own: [...OWN, "openings"], start: STANDARD_START,
    engineOff: (page: Page) => keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" }) },
  { name: "Cyanotype", origin: CYANOTYPE, skip: noReview, own: OWN, start: CYANOTYPE_START,
    engineOff: (page: Page) => keepBefore(page, CYANOTYPE_ENGINE_KEY, { ...LITE, on: false }) },
  { name: "Mistak", origin: MISTAK, skip: async () => (MISTAK ? "" : NO_MISTAK), own: OWN,
    start: "x6/x6/x6/x6/x6/x6 1 1", engineOff: keepEngineOff },
];

lookLikeAVisitor();

for (const { name, origin, skip, own, start, engineOff } of SITES) {
  test(`${name}: a board from the site's own page counts as no import and no load`, async ({ page, context }) => {
    test.setTimeout(300_000);
    const why = await skip(page);
    test.skip(!!why, why);
    const sent = await answerPostHog(context);
    await keepBeacons(context);
    await engineOff(page);
    const events = async (event: string) => named(await withBeacons(page, sent), event);
    let opened = 0;
    /** Loads the Analysis board with a `position` as a new page (a change of the `#` alone would load nothing), until
     *  it has sent its open. */
    const bring = async (position: string, via?: string) => {
      const path = `/analysis#${new URLSearchParams({ position, ...(via ? { via } : {}) })}`;
      await page.goto("about:blank");
      await page.goto(origin ? new URL(path, origin).href : path);
      if (position !== start)
        await expect(page.getByRole("alert")).toContainText("Your own analysis is here instead.", { timeout: 120_000 });
      opened++;
      await expect.poll(async () => (await events("analysis_open")).length, { timeout: 120_000 }).toBe(opened);
    };
    for (const via of own) await bring(start, via);
    await bring("no position", "editor");
    // The same from a link. Its events come after those of every page before it.
    await bring("no position");
    await bring(start);
    const sources = async (event: string) => (await events(event)).map(e => e.import_source);
    await expect.poll(() => sources("import_game"), { timeout: 30_000 }).toEqual(["site_link"]);
    expect(await sources("import_failed")).toEqual(["site_link"]);
    expect(await events("load_saved")).toEqual([]);
    expect(await events("load_failed")).toEqual([]);
  });
}
