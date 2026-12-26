// The pages that run the engine, on each site. Three specs share this module: an engine that fails
// (engine-failure.spec.ts), a page that the visitor leaves as its engine loads (engine-leave.spec.ts), and a practice
// bot that does not start (practice-stop.spec.ts). It holds the sites with their engines, the line of an engine that
// did not start, and a visitor's page with PostHog answered.
import type { BrowserContext, Page } from "./page-log.ts";
import type { Sent } from "./posthog.ts";
import { keepEvents } from "./review-events.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { SITES } from "./three-sites.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { ENGINE_KEY as MISTAK_ENGINE_KEY } from "../../mistak/src/lib/site.ts";

export type SiteName = (typeof SITES)[number]["name"];

/** Each site's engine, as its lines name it, and the key of its engine settings. The type check refuses a site of
 *  three-sites.ts that is not here, and a name that is no site there. */
const ENGINES = {
  "Hedge School": { engine: "The engine", engineKey: ENGINE_KEY },
  "Cyanotype": { engine: "StampDuty", engineKey: CYANOTYPE_ENGINE_KEY },
  "Mistak": { engine: "Takumi", engineKey: MISTAK_ENGINE_KEY },
} satisfies Record<SiteName, object>;

/** The three sites (three-sites.ts), each with its engine's name. */
export const ENGINE_SITES = SITES.map(site => ({ ...site, engine: ENGINES[site.name].engine }));

/** The line of a page whose engine did not start. */
export const UNSTARTED = (engine: string) => `${engine} did not start. Load the page again.`;

/** A new page of `context` for the site `name`, and the events that the context's pages send to PostHog, as keepEvents
 *  gives them (withBeacons adds the beacons). The visitor has answered the consent notices, and the site's engine is on,
 *  on the CPU. */
export async function openEnginePage(context: BrowserContext, name: SiteName): Promise<{ page: Page; sent: Sent[] }> {
  const sent = await keepEvents(context);
  const page = await context.newPage();
  await declineGames(context);
  if (name === "Mistak") await declineMistakGames(context);
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINES[name].engineKey, { on: true, review: "lite", gpu: "off" });
  return { page, sent };
}
