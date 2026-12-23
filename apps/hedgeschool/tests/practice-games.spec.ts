// Hedge School's practice games stored on the site (design 25), on a build that stores them
// (VITE_STORE_PRACTICE_GAMES=on, as CI builds), with /api/practice-games answered here. The consent across tabs: a
// Decline in one tab reaches a practice game open in another, with no reload. A build that stores none skips that case.
// That a game sent before a delete is not kept after it is the Function's check, in src/lib/practice/stored.test.ts.
// Then the games stored on the site, as Mistak's and Cyanotype's (mistak-practice.spec.ts and
// cyanotype-practice.spec.ts, "the games stored on the site", and practice-store.ts): after the visitor's Accept on the
// consent banner, a game that ends goes to the site with the browser's number, also when the browser keeps no site data
// (its review then opens from the tab) and after a fault of the store (the end says the fault, then its review opens
// from the tab, and no store_refused goes while the game's practice_end does: check:all's build has a made-up PostHog
// key, posthog.ts). After the visitor's Decline on the banner, a game goes with no number. The Privacy page deletes the
// games sent with the browser's number, and forgets it. The games with the number that still wait in the browser never
// go then, and one with no number goes on a later visit. While the site has no database, a game waits in the browser.
// The cases that answer the banner have the tag @consent. The bot plays first at 1 visit, and the engine is off: no
// case depends on what it plays. The cases skip when the preview has no practice bot, and fail in CI. Run: npm run
// test:layout -- tests/practice-games.spec.ts --project=chromium, with BASE_URL.
import { test, expect, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import { keepBefore } from "./keep-before.ts";
import { blockStorage, expectFaultEnd, expectFaultReview, expectTabOnly, expectTabReview, faultWrites }
  from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor } from "./posthog.ts";
import { practiceBot } from "./practice-bot.ts";
import { expectEndNotRefused, practiceStore, siteDeletes, siteStore } from "./practice-store.ts";
import { BROWSER_NUMBER_KEY, CONSENT_KEY, ENGINE_KEY, PRACTICE_CHOICES_KEY, PRACTICE_GAME_KEY, PRACTICE_OUTBOX_KEY }
  from "../src/lib/keys.ts";

const NUMBER = "c9d8e7f6-a5b4-4c3d-8e2f-1a0b9c8d7e6f";

test("a Decline in another tab: the practice tab's game goes with no number, and its page shows the Decline", async ({ context }) => {
  const sent: { browser: string | null }[] = [];
  await context.route("**/api/practice-games", async r => {
    if (r.request().method() === "POST") sent.push(JSON.parse(r.request().postData()!));
    await r.fulfill({ status: 201, contentType: "application/json", body: "{}" });
  });
  const practice = await context.newPage();
  await practice.goto("/privacy");
  test.skip(!(await practice.getByRole("heading", { name: "Your games against HedgeFund" }).count()), "this build stores no practice games");

  // A game in progress, the player to move (as the layout test's), with the visitor's consent to the link.
  const moves = (JSON.parse(readFileSync("tests/fixtures/hedgefund-review.json", "utf8")).record as string)
    .replace(/\[[^\]]*\]/g, "").split(/\s+/).filter(t => /^[A-T]\d+-[A-T]\d+$/.test(t)).slice(0, 20);
  await practice.evaluate(([number, kept, consent, numberKey, game]) => {
    localStorage.clear();
    localStorage.setItem(consent, JSON.stringify({ games: "granted" }));
    localStorage.setItem(numberKey, number as string);
    localStorage.setItem(game, JSON.stringify(kept));
  }, [NUMBER, { version: 1, bot: { network: "b10c128-s66625408-d13350730", visits: 64, variety: "low" }, human: 0,
                name: "", seed: 1, moves, builds: [], started: new Date().toISOString() },
      CONSENT_KEY, BROWSER_NUMBER_KEY, PRACTICE_GAME_KEY] as const);
  await practice.goto("/practice");
  const abort = practice.getByRole("button", { name: "Abort" });
  await expect(abort).toBeEnabled({ timeout: 120_000 });

  // The Decline, in another tab.
  const privacy = await context.newPage();
  await privacy.goto("/privacy");
  const link = privacy.getByRole("switch", { name: /Group my games/ });
  await expect(link).toBeChecked();
  await link.click();
  await expect(link).not.toBeChecked();

  // The practice tab ends its game: it goes with no number.
  await practice.bringToFront();
  await abort.click();
  await practice.getByRole("alertdialog").getByRole("button", { name: "Abort" }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].browser).toBeNull();

  // The practice tab's own privacy page, by a link that the site's router follows (no reload), shows the Decline.
  await practice.evaluate(() => document.body.append(Object.assign(document.createElement("a"), { href: "/privacy", id: "to-privacy", textContent: "Privacy" })));
  await practice.locator("#to-privacy").click({ timeout: 10_000 });
  await practice.waitForURL("**/privacy", { timeout: 10_000 });
  expect(await practice.evaluate(() => performance.getEntriesByType("navigation").length)).toBe(1);
  await expect(practice.getByRole("switch", { name: /Group my games/ })).not.toBeChecked();
});

// The games stored on the site, as Mistak's and Cyanotype's cases: the header above says what each case checks.
test.describe("the games stored on the site", () => {
  /** Hedge School's parts of the games stored on the site: its consent banner (src/routes/+layout.svelte), and its keys
   *  (src/lib/keys.ts). */
  const store = practiceStore({ consent: "Help the school get better", consentKey: CONSENT_KEY,
                                numberKey: BROWSER_NUMBER_KEY, outboxKey: PRACTICE_OUTBOX_KEY });
  /** Each case's game, as the site gets it: Red resigned after the bot's first move. */
  const RESIGNED = { outcome: "resigned", result: "b+R" };

  // A case that answers the banner itself has the tag @consent. The others keep the Decline before the page loads, so
  // that the banner does not cover the page. A choice that a case keeps after this one replaces it.
  test.beforeEach(async ({ page }, info) => {
    if (!info.tags.includes("@consent")) await keepBefore(page, CONSENT_KEY, { games: "denied" });
  });

  /** Opens Practice, takes the visitor's `answer` on the banner (none: the Decline that beforeEach keeps), plays as Red
   *  until the player's turn, and resigns. Gives the bot's network and its first move, as the browser kept it. */
  async function playAndResign(page: Page, answer?: "Accept" | "Decline") {
    const { network } = await practiceBot(page, test.info().project.use.baseURL!);
    await keepBefore(page, ENGINE_KEY, { on: false });
    await keepBefore(page, PRACTICE_CHOICES_KEY, { bot: { network, visits: 1, variety: "low" }, side: "red", name: "" });
    await page.goto("/practice");
    if (answer) await store.answer(page, answer);
    const red = page.getByRole("button", { name: "Play as Red" });
    await expect(red).toBeEnabled({ timeout: 120_000 });
    await red.click();
    await expect(page.getByRole("status").filter({ hasText: /Your turn:/ })).toBeVisible({ timeout: 120_000 });
    const kept = await page.evaluate(key => localStorage.getItem(key), PRACTICE_GAME_KEY);
    const botMove = kept ? (JSON.parse(kept) as { moves: string[] }).moves[0] : undefined;
    await page.getByRole("button", { name: "Resign", exact: true }).click();
    await page.getByRole("alertdialog", { name: "Resign" }).getByRole("button", { name: "Resign", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: /^You resigned/ })).toBeVisible();
    return { network, botMove };
  }

  test("Accept on the banner: a game that ends goes to the site with the browser's number", { tag: "@consent" },
       async ({ page }) => {
    const sent = await siteStore(page);
    const { network, botMove } = await playAndResign(page, "Accept");
    expect(await store.choice(page)).toEqual({ games: "granted" });
    await store.expectSentWithNumber(page, sent, { version: 1, side: "red", ...RESIGNED, brought: 0,
                                                   bot: { network, visits: 1, variety: "low" } });
    expect(botMove).toBeTruthy();
    expect(String(sent[0].record)).toContain(`1. ${botMove}`);
  });

  test("blocked site data: a game that ends goes to the site, and its review opens in this tab", { tag: "@consent" },
       async ({ page }) => {
    const sent = await siteStore(page);
    await blockStorage(page); // the browser opens no database: the tab holds the game
    await playAndResign(page, "Accept");
    await store.expectSentWithNumber(page, sent, RESIGNED);
    await expectTabOnly(page, "blocked");
    await page.getByRole("link", { name: "Review the game" }).click();
    await expectTabReview(page, "blocked");
  });

  test.describe("a fault of the store", () => {
    lookLikeAVisitor();
    test("a game that ends goes to the site, the end says the fault as before, its review opens in this tab, and no "
         + "store_refused", { tag: "@consent" }, async ({ page, context }) => {
      const events = await answerPostHog(context);
      await keepBeacons(context);
      const sent = await siteStore(page);
      await faultWrites(page); // each write fails for another reason than space: the tab holds the game
      await playAndResign(page, "Accept");
      await store.expectSentWithNumber(page, sent, RESIGNED);
      await expectFaultEnd(page);
      await page.getByRole("link", { name: "Review the game" }).click();
      await expectFaultReview(page);
      // A load of the page sends the events that PostHog's client still holds: a fault is no refusal, also after the
      // visitor's choice, which lets store_refused go
      await page.reload();
      await expectEndNotRefused(page, events);
    });
  });

  test("Decline on the banner: a game that ends goes with no number", { tag: "@consent" }, async ({ page }) => {
    const sent = await siteStore(page);
    await playAndResign(page, "Decline");
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
    expect(sent[0]).toMatchObject({ browser: null, side: "red", ...RESIGNED });
    expect(await store.number(page)).toBeNull();
  });

  test("the Privacy page deletes the games sent with the browser's number, and forgets the number", async ({ page }) => {
    await keepBefore(page, CONSENT_KEY, { games: "granted" });
    await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [BROWSER_NUMBER_KEY, NUMBER]);
    const deletes = await siteDeletes(page, 3);
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "Your games against HedgeFund" })).toBeVisible();
    await page.getByRole("button", { name: "Delete my practice games" }).click({ timeout: 30_000 });
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Deleted 3 games." })).toBeVisible();
    expect(deletes).toEqual([{ browser: NUMBER }]);
    expect(await store.number(page)).toBeNull();
    await expect(page.getByRole("button", { name: "Delete my practice games" })).toHaveCount(0);
  });

  test("the Privacy page's delete also takes the waiting games with the number, and no other", async ({ page }) => {
    await store.expectDeleteTakesWaiting(page, "/privacy");
  });

  test("while the site has no database (503), the game waits in the browser, and no line tells of an error", async ({ page }) => {
    const sent = await siteStore(page, 503);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(String(e)));
    await playAndResign(page);
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
    await expect(page.getByRole("link", { name: "Review the game" })).toBeVisible(); // the game is in Your games
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByText(/did not|could not/i)).toHaveCount(0);
    expect(await store.waiting(page)).toEqual([expect.objectContaining({ browser: null, outcome: "resigned" })]);
    // A later visit sends it again, and it still waits
    await page.goto("/about");
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(2);
    expect(await store.waiting(page)).toHaveLength(1);
    expect(errors).toEqual([]);
  });
});
