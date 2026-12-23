// The practice games stored on the site (Hedge School's design 25), for the browser tests of each site that stores
// them: the site's store, answered here (/api/practice-games), the visitor's answer on the site's consent control, and
// what the browser keeps then (the visitor's choice, the browser's number, and the games that wait to go). Mistak's,
// Cyanotype's and Hedge School's Practice cases use it (mistak-practice.spec.ts, cyanotype-practice.spec.ts and
// practice-games.spec.ts, "the games stored on the site").
//
// Each site's spec calls practiceStore once with the site's own parts, and uses the functions that it gives in its
// cases. Each of the three specs above holds such a call. The parts:
// - consent: the name of the region that asks for the games' link: the title of the site's consent banner
//   (packages/site's ConsentBanner, at the window's lower left on each page). The region has the buttons Accept and
//   Decline. Mistak's specs call it the card.
// - consentKey: the local storage key of the visitor's choice (the site's analytics: { games: "granted" }).
// - numberKey: the key of the browser's number, which goes with each game after Accept.
// - outboxKey: the key of the games that wait to go to the site (the key that the site's src/lib/practice/send.ts
//   gives to practiceSender).
// expectDeleteTakesWaiting is a whole case, the same on each site: the delete on the Privacy page, while games wait.
// siteStore, siteDeletes and expectEndNotRefused take no part of a site. A case that answers the consent control
// itself has the tag @consent: each spec's beforeEach keeps the Decline before the page loads for the other cases.
import { expect, type Page } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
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

/** The browser's number in expectDeleteTakesWaiting, and the games that wait there, oldest first: one with no number
 *  between two with the number. The queue reads only a game's id and its number (packages/practice/src/send.ts). */
const NUMBER = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const NO_NUMBER = { version: 1, id: "22222222-2222-4222-8222-222222222222", browser: null, outcome: "resigned" };
const WAITING = [{ ...NO_NUMBER, id: "11111111-1111-4111-8111-111111111111", browser: NUMBER }, NO_NUMBER,
                 { ...NO_NUMBER, id: "33333333-3333-4333-8333-333333333333", browser: NUMBER }];

/** The functions of the games stored on the site, for one site. */
export function practiceStore(site: StoreSite) {
  const kept = (page: Page, key: string) => page.evaluate(k => localStorage.getItem(k), key);
  const consent = (page: Page) => page.getByRole("region", { name: site.consent });
  const number = (page: Page) => kept(page, site.numberKey);
  const waiting = async (page: Page) =>
    JSON.parse((await kept(page, site.outboxKey)) ?? "[]") as { browser: unknown }[];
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
    waiting,
    /** The one game sent, with the browser's number and `game`'s fields, and none waits once the site answered. */
    async expectSentWithNumber(page: Page, sent: SentGame[], game: SentGame) {
      await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
      const browser = await number(page);
      expect(browser).toMatch(/^[0-9a-f-]{36}$/);
      expect(sent[0]).toMatchObject({ browser, ...game });
      await expect.poll(() => kept(page, site.outboxKey)).toBeNull(); // sent, so none waits once the site answers
    },
    /** The delete on the Privacy page (at `privacy`), while games wait to go to the site (design 25): those with the
     *  browser's number leave the browser unsent, and the one with no number stays, and goes on a later visit. The
     *  games are told apart by their ids: a game left behind would go with no number, which the delete forgets. */
    async expectDeleteTakesWaiting(page: Page, privacy: string) {
      const posts: SentGame[] = [], deletes: unknown[] = [];
      let status = 503; // the site has no database yet, so the games wait
      await page.route("**/api/practice-games", async r => {
        const body = JSON.parse(r.request().postData()!) as SentGame;
        if (r.request().method() === "DELETE") {
          deletes.push(body);
          await r.fulfill({ status: 200, contentType: "application/json", body: '{"deleted":3}' });
        } else {
          posts.push(body);
          await r.fulfill({ status, body: "" });
        }
      });
      await keepBefore(page, site.consentKey, { games: "granted" });
      // The number and the games, at the first load only: a later load finds what the delete left
      await page.addInitScript(([numberKey, id, outboxKey, games]) => {
        if (sessionStorage.getItem("test:kept")) return;
        sessionStorage.setItem("test:kept", "1");
        localStorage.setItem(numberKey, id);
        localStorage.setItem(outboxKey, games);
      }, [site.numberKey, NUMBER, site.outboxKey, JSON.stringify(WAITING)]);

      // The load tries the oldest game, with the number, and all of them still wait
      await page.goto(privacy);
      await expect.poll(() => posts, { timeout: 30_000 }).toEqual([WAITING[0]]);
      expect(await waiting(page)).toEqual(WAITING);

      await page.getByRole("button", { name: "Delete my practice games" }).click({ timeout: 30_000 });
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "Deleted 3 games." })).toBeVisible();
      expect(deletes).toEqual([{ browser: NUMBER }]);
      expect(await waiting(page)).toEqual([NO_NUMBER]);

      // A new load tries the games that wait: only the one with no number, which waits again
      posts.length = 0;
      await page.reload();
      await expect.poll(() => posts, { timeout: 30_000 }).toEqual([NO_NUMBER]);
      expect(await waiting(page)).toEqual([NO_NUMBER]);
      // The next try, now that the site takes games, sends all that wait: that one alone
      status = 201;
      await page.reload();
      await expect.poll(() => kept(page, site.outboxKey), { timeout: 30_000 }).toBeNull();
      expect(posts).toEqual([NO_NUMBER, NO_NUMBER]);
      expect(await number(page)).toBeNull();
    },
  };
}
