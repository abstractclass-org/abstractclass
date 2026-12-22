// The practice games stored on the site (Hedge School's design 25), for the browser tests of each site that stores
// them: the site's store, answered here (/api/practice-games), the visitor's answer on the site's consent control, and
// what the browser keeps then (the visitor's choice, the browser's number, and the games that wait to go). Mistak's and
// Cyanotype's Practice cases use it (mistak-practice.spec.ts and cyanotype-practice.spec.ts, "the games stored on the
// site").
//
// A third site calls practiceStore once with its own parts, and uses the functions that it gives in its cases. Hedge
// School's parts are its consent banner's title (src/routes/+layout.svelte), its keys (src/lib/keys.ts) and its outbox
// key (src/lib/practice/send.ts):
//   const store = practiceStore({ consent: "Help the school get better", consentKey: CONSENT_KEY,
//                                 numberKey: BROWSER_NUMBER_KEY, outboxKey: "hedge-school:practice-outbox:1" });
// - consent: the name of the region that asks for the games' link: the title of the site's consent banner
//   (packages/site's ConsentBanner, at the window's lower left on each page). The region has the buttons Accept and
//   Decline. Mistak's specs call it the card.
// - consentKey: the local storage key of the visitor's choice (the site's analytics: { games: "granted" }).
// - numberKey: the key of the browser's number, which goes with each game after Accept.
// - outboxKey: the key of the games that wait to go to the site (the site's src/lib/practice/send.ts).
// siteStore, siteDeletes and expectEndNotRefused take no part of a site. A case that answers the consent control
// itself has the tag @consent: each spec's beforeEach keeps the Decline before the page loads for the other cases.
import { expect, type Page } from "./page-log.ts";
import { named, withBeacons, type Sent } from "./posthog.ts";

/** A game as the page sends it to the site's store. */
export type SentGame = Record<string, unknown>;

/** Answers each request to the site's store with `status` (201, the game added, or an error with no body), and gives
 *  the games that the page sends, in their order. */
export async function siteStore(page: Page, status = 201): Promise<SentGame[]> {
  const sent: SentGame[] = [];
  await page.route("**/api/practice-games", async r => {
    if (r.request().method() === "POST") sent.push(JSON.parse(r.request().postData()!));
    await r.fulfill(status === 201 ? { status, contentType: "application/json", body: '{"added":true}' }
                                   : { status, body: "" });
  });
  return sent;
}

/** Answers each request to the site's store as a delete of `deleted` games, and gives the bodies of the requests. */
export async function siteDeletes(page: Page, deleted: number): Promise<unknown[]> {
  const bodies: unknown[] = [];
  await page.route("**/api/practice-games", async r => {
    bodies.push(JSON.parse(r.request().postData()!));
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ deleted }) });
  });
  return bodies;
}

/** After a load of the page that sends the events that PostHog's client still holds (posthog.ts, keepBeacons): the
 *  game's practice_end came, once, within 30 s, and no store_refused came. The practice_end shows that the events
 *  came, so that a check of no store_refused cannot pass because no event came at all. */
export async function expectEndNotRefused(page: Page, events: Sent[]) {
  await expect.poll(async () => named(await withBeacons(page, events), "practice_end").length, { timeout: 30_000 })
    .toBe(1);
  expect(named(await withBeacons(page, events), "store_refused")).toEqual([]);
}

/** A site's own parts: the header above says what each one is. */
export interface StoreSite { consent: string; consentKey: string; numberKey: string; outboxKey: string }

/** The functions of the games stored on the site, for one site. */
export function practiceStore(site: StoreSite) {
  const kept = (page: Page, key: string) => page.evaluate(k => localStorage.getItem(k), key);
  const consent = (page: Page) => page.getByRole("region", { name: site.consent });
  const number = (page: Page) => kept(page, site.numberKey);
  return {
    /** The visitor's answer on the consent control: then the control goes. */
    async answer(page: Page, answer: "Accept" | "Decline") {
      await consent(page).getByRole("button", { name: answer }).click({ timeout: 60_000 });
      await expect(consent(page)).toHaveCount(0);
    },
    /** The visitor's choice that the site keeps, or null. */
    choice: async (page: Page) => JSON.parse((await kept(page, site.consentKey)) ?? "null") as unknown,
    /** The browser's number that the site keeps, or null. */
    number,
    /** The games that wait in the browser to go to the site. */
    waiting: async (page: Page) => JSON.parse((await kept(page, site.outboxKey)) ?? "[]") as { browser: unknown }[],
    /** The one game sent, with the browser's number and `game`'s fields, and none waits once the site answered. */
    async expectSentWithNumber(page: Page, sent: SentGame[], game: SentGame) {
      await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
      const browser = await number(page);
      expect(browser).toMatch(/^[0-9a-f-]{36}$/);
      expect(sent[0]).toMatchObject({ browser, ...game });
      await expect.poll(() => kept(page, site.outboxKey)).toBeNull(); // sent, so none waits once the site answers
    },
  };
}
