// The measuring with PostHog (design 11 and 17), on the sites' builds of check:all, each with a made-up PostHog key
// (scripts/check-all.mjs). The pages send PostHog's requests to the site's own path (design 27, item 6), whose
// Function the previews do not run. No request reaches PostHog: tests/posthog.ts answers the path and PostHog's
// addresses in PostHog's place, and keeps what the pages sent. That a build without the key holds none of PostHog's
// code is check:all's steps `cyanotype-no-posthog` and `mistak-no-posthog`, each on a build without the key.
import { test, expect, type BrowserContext, type Page, type Request } from "./page-log.ts";
import { answerPostHog, engineReports, keepBeacons, lookLikeAVisitor, named, withBeacons } from "./posthog.ts";
import { leavePage } from "./review-events.ts";
import { EDGE_RANGES, range } from "../../../packages/site/src/measure.ts";
import { CONSENT_KEY } from "../src/lib/keys.ts";
import { CONSENT_KEY as CYANOTYPE_CONSENT_KEY } from "../../cyanotype/src/lib/site.ts";
import { CONSENT_KEY as MISTAK_CONSENT_KEY } from "../../mistak/src/lib/site.ts";
import { STANDARD_START } from "../../cyanotype/src/lib/game/position.ts";
import { LITE, keepSettings, noReview, sharedReview, testRecord } from "./cyanotype-review.ts";
import { BAD_TRY, GOOD_TRY, TRIES, card, cardIs, learnFile, openLearn, playEdges } from "./learn-review.ts";
import { openReviewFile } from "./review-file.ts";
import { MISTAK } from "./mistak-address.ts";
import { SITES } from "./three-sites.ts";
import { POSTHOG_PATH } from "../../../packages/site/src/posthogProxy.ts";

const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;

lookLikeAVisitor();

/** What this site keeps in the browser: its cookies, and the keys of its local and session storage. PostHog's own keys
 *  start with `ph_`, or `__ph_` for its consent (`__ph_opt_in_out_` and the project's key). */
const kept = (page: Page) => page.evaluate(() => ({
  cookies: document.cookie,
  keys: [...Object.keys(localStorage), ...Object.keys(sessionStorage)],
}));

test("Hedge School, a build with PostHog's key: after ?internal=on, its page views carry internal: true, and no `#` part", async ({ context, baseURL }) => {
  const sent = await answerPostHog(context);
  const page = await context.newPage();
  // A review's address names its game's id after the `#` (design 22): PostHog must not receive it.
  await page.goto("/notation?internal=on#game=test-id");
  const views = () => sent.filter(e => e.event === "$pageview");
  await expect.poll(() => views().length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  expect(views()[0].properties).toMatchObject({ internal: true, $current_url: `${baseURL}/notation`, $pathname: "/notation" });

  // The next page, by the site's router: a page view of its own, still internal.
  await page.getByRole("link", { name: "About" }).first().click();
  await page.waitForURL("**/about");
  await expect.poll(() => views().map(e => e.properties.$pathname), { timeout: 15_000 }).toContain("/about");
  expect(views().every(e => e.properties.internal === true)).toBe(true);
  for (const e of sent) expect(String(e.properties.$current_url ?? "")).not.toContain("#");

  // Only events, to the site's own address and its path for PostHog: none to PostHog's hosts, no feature flags, no
  // remote settings, no script from PostHog.
  expect([...new Set(sent.map(e => e.origin))]).toEqual([new URL(baseURL!).origin]);
  expect([...new Set(sent.map(e => e.path))]).toEqual([`${POSTHOG_PATH}/e/`]);
  expect(sent.map(e => e.event).filter(e => !["$pageview", "$pageleave"].includes(e))).toEqual([]);
});

test("Hedge School, a build with PostHog's key: without the flag, no `internal`, and PostHog keeps nothing in the browser", async ({ context }) => {
  const sent = await answerPostHog(context);
  const page = await context.newPage();
  await page.goto("/about?internal=off");
  await expect.poll(() => sent.filter(e => e.event === "$pageview").length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  const view = sent.find(e => e.event === "$pageview")!;
  expect(view.properties.internal).toBeUndefined();
  expect(view.properties.$cookieless_mode).toBe(true);
  const { cookies, keys } = await kept(page);
  expect(cookies).toBe("");
  expect(keys.filter(k => /(^|_)ph_|posthog/i.test(k))).toEqual([]);
});

test("Hedge School: the consent banner asks only about the practice games' random ID", async ({ context }) => {
  await answerPostHog(context);
  const page = await context.newPage();
  await page.goto("/");
  const banner = page.getByRole("region", { name: "Help the school get better" });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole("listitem")).toHaveCount(1);
  await expect(banner.getByRole("listitem")).toContainText("A random ID in this browser groups your games against bots");
  await expect(banner).not.toContainText(/cookie|Google|PostHog/i);
  await banner.getByRole("button", { name: "Accept" }).click();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(k => localStorage.getItem(k), CONSENT_KEY)).toBe(JSON.stringify({ games: "granted" }));
});

// The import page with no game in its address goes on to the tools, and counts nothing (design 22). The tools page's
// document waits, as on a slow network, until the import page has had no request open for a second. A layout that
// starts the analytics there asks for PostHog's client as it mounts, so the client has come and run by then, and its
// page view goes as the page does. The beacons keep it (tests/posthog.ts). The requests alone tell when the page is
// done: Playwright looks into a page only once its open navigation has ended.
for (const { name, at, skip } of SITES) {
  test(`${name}, a build with PostHog's key: the import page with no game goes to the tools, and counts nothing`, async ({ context }) => {
    test.skip(!!skip, skip);
    const sent = await answerPostHog(context);
    await keepBeacons(context);
    const page = await context.newPage();
    let open = 0, last = 0; // the page's requests that are open, its documents' aside, and the last change
    const count = (step: number) => (r: Request) => {
      if (!r.isNavigationRequest()) { open += step; last = Date.now(); }
    };
    page.on("request", count(1));
    page.on("requestfinished", count(-1));
    page.on("requestfailed", count(-1));
    await page.route("**/tools", async route => {
      last = Date.now();
      await expect.poll(() => open === 0 && Date.now() - last >= 1_000, { timeout: 60_000 }).toBe(true);
      await route.continue();
    });
    await page.goto(at("/import"), { waitUntil: "commit" }); // the page goes on before its load ends
    await page.waitForURL("**/tools");
    // The tools page's view: the analytics run, and every event of the import page has come
    const seen = async () => (await withBeacons(page, sent)).map(e => `${e.event} ${String(e.properties.$pathname)}`);
    await expect.poll(seen, { timeout: 15_000 }).toContain("$pageview /tools");
    expect(await seen()).toEqual(["$pageview /tools"]);
  });
}

// Learning from mistakes (design 35, item 6): `learn_end`, once for each time that the mode was open with a try, and the
// feature `learning started`. The game is the layout test's (learn-review.ts), where Blue has one or two mistakes to
// find. The engine is off and the tries' results are in the file, so each verdict comes with no search. The beacons keep
// the events that a page sends as it goes (tests/posthog.ts).
const LEARN_END = {
  learn_side: "blue", learn_unit: "turn", learn_moments: "1", learn_solved: "1", learn_shown: "0", learn_skipped: "0",
  learn_tries: "1", learn_hints: "0", verdict_seconds: "none",
};
/** Opens the review and the mode on Blue's mistakes. `events` gives the parameters of the events of a name so far, and
 *  `leaves` the number of page leaves, which PostHog's client sends only as a page goes. `leave` loads another page, not
 *  by the site's router, and waits for one leave more: this page's last events come with it. The Review tab's page can
 *  have sent a leave before, as the file's review loaded. */
async function learning(context: BrowserContext, wins: Record<number, number> = {}) {
  const sent = await answerPostHog(context);
  await keepBeacons(context);
  const page = await context.newPage();
  await openReviewFile(page, learnFile({ wins, tries: TRIES }), { engine: { on: false }, consent: { games: "denied" } });
  await openLearn(page);
  await cardIs(page, "find");
  const events = async (name: string) => named(await withBeacons(page, sent), name);
  const leaves = async () => (await events("$pageleave")).length;
  const leave = () => leavePage(page, sent, "/about");
  return { page, events, leaves, leave, press: (name: string) => card(page).getByRole("button", { name, exact: true }).click() };
}

test("learning from mistakes, closed after a try: learn_end once, and learning started once in the review", async ({ context }) => {
  const { page, events, leave, press } = await learning(context);
  await playEdges(page, BAD_TRY);
  await cardIs(page, "refused");
  await press("Show the solution");
  await cardIs(page, "solution");
  await press("Close");
  await expect.poll(() => events("learn_end"), { timeout: 15_000 }).toEqual([{ ...LEARN_END, learn_solved: "0", learn_shown: "1" }]);
  await openLearn(page); // again, with no try
  await cardIs(page, "find");
  await press("Close");
  await leave();
  expect(await events("learn_end")).toHaveLength(1);
  // A try's edges and the solution are no features of their own: learn_end counts them
  const features = (await events("feature")).map(e => e.feature_name);
  expect(features.filter(name => name === "learning started")).toHaveLength(1);
  expect(features).not.toContain("listed line played");
  expect(features).not.toContain("own edge played");
});

test("learning from mistakes, to its end: learn_end at the last mistake, and none as the card closes or the page goes", async ({ context }) => {
  const { page, events, leave, press } = await learning(context, { 39: 0.5 }); // a second mistake, Blue's turn 21
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "accepted");
  await press("Next mistake");
  await cardIs(page, "find");
  await press("Skip");
  await cardIs(page, "end");
  const end = { ...LEARN_END, learn_moments: "2-4", learn_skipped: "1" };
  await expect.poll(() => events("learn_end"), { timeout: 15_000 }).toEqual([end]);
  await press("Close");
  await expect(card(page)).toHaveCount(0);
  await leave();
  expect(await events("learn_end")).toEqual([end]);
});

test("learning from mistakes, a page that goes after a try: learn_end goes with the page's last events", async ({ context }) => {
  const { page, events, leave } = await learning(context);
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "accepted");
  expect(await events("learn_end")).toEqual([]);
  await leave();
  expect(await events("learn_end")).toEqual([LEARN_END]);
});

test("learning from mistakes, another page by the site's router after a try: learn_end as the view goes, once", async ({ context }) => {
  const { page, events, leaves, leave } = await learning(context);
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "accepted");
  const before = await leaves();
  await page.getByRole("link", { name: "About" }).first().click();
  await expect(page).toHaveURL(/\/about$/);
  await expect.poll(() => events("learn_end"), { timeout: 15_000 }).toEqual([LEARN_END]);
  expect(await leaves()).toBe(before); // the router's: no page went
  await leave();
  expect(await events("learn_end")).toEqual([LEARN_END]);
});

test("learning from mistakes, with no try: no learn_end, by Close or as the page goes", async ({ context }) => {
  const { page, events, leave, press } = await learning(context);
  await press("Close");
  await openLearn(page);
  await cardIs(page, "find");
  await playEdges(page, GOOD_TRY.slice(0, 1)); // half a turn is no try
  await cardIs(page, "first");
  await leave();
  expect(await events("learn_end")).toEqual([]);
  expect((await events("feature")).filter(e => e.feature_name === "learning started")).toHaveLength(1);
});

test("Cyanotype, a build with PostHog's key: its page views carry internal: true after ?internal=on, it asks only for the games' link, and keeps nothing for PostHog", async ({ context }) => {
  test.skip(CYANOTYPE === undefined, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  const at = (path: string) => new URL(path, CYANOTYPE).href;
  const sent = await answerPostHog(context);
  const page = await context.newPage();
  await page.goto(at("/?internal=on"));
  const views = () => sent.filter(e => e.event === "$pageview");
  await expect.poll(() => views().length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  expect(views()[0].properties).toMatchObject({ internal: true, $host: new URL(CYANOTYPE!).host, $pathname: "/" });
  // The next page, by the site's router: a page view of its own, still internal.
  await page.getByRole("link", { name: "About" }).first().click();
  await page.waitForURL("**/about");
  await expect.poll(() => views().map(e => e.properties.$pathname), { timeout: 15_000 }).toContain("/about");
  expect(views().every(e => e.properties.internal === true && e.properties.$cookieless_mode === true)).toBe(true);
  // Only events, to Cyanotype's own address and its path for PostHog.
  expect([...new Set(sent.map(e => e.origin))]).toEqual([new URL(CYANOTYPE!).origin]);
  expect([...new Set(sent.map(e => e.path))]).toEqual([`${POSTHOG_PATH}/e/`]);

  // The consent, in a build that stores practice games (check:all's): the banner asks for the games' link only, as
  // Hedge School's does, and the privacy page holds the same choice. Nothing of PostHog's in the browser, and no cookie.
  await page.goto(at("/privacy"));
  await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
  const banner = page.getByRole("region", { name: "Help Cyanotype get better" });
  await expect(banner.getByRole("listitem")).toHaveCount(1);
  await expect(banner.getByRole("listitem")).toContainText("A random ID in this browser groups your games against bots");
  await expect(banner).not.toContainText(/cookie|Google|PostHog/i);
  await expect(page.getByRole("heading", { name: "Your choices" })).toBeVisible();
  const link = page.getByRole("switch", { name: /Group my games/ });
  await expect(link).not.toBeChecked();
  await banner.getByRole("button", { name: "Decline" }).click();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(k => localStorage.getItem(k), CYANOTYPE_CONSENT_KEY)).toBe(JSON.stringify({ games: "denied" }));
  const { cookies, keys } = await kept(page);
  expect(cookies).toBe("");
  expect(keys.filter(k => /(^|_)ph_|posthog/i.test(k))).toEqual([]);
});

// A game that a link brings to Cyanotype travels in its address's `#` part: `#record=` (the import, Analysis and Practice
// pages), `#position=` (the editor, Analysis and Practice pages), `#packed=` (a shared review or analysis) and `#game=` (a
// kept game's review). An event that kept that part would send the game to PostHog. The test opens an address of each
// form. The beacons keep the events that a page sends as it goes (tests/posthog.ts).
test("Cyanotype, a build with PostHog's key: without the flag, no `internal`, and no `#` part after a link with a game", async ({ context }) => {
  const sent = await answerPostHog(context);
  await keepBeacons(context);
  const page = await context.newPage();
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  const at = (path: string) => new URL(path, CYANOTYPE).href;
  const record = testRecord();
  // The page views of the pages as they load, in their order. PostHog names the `navigation_type` of a change of the
  // address within a page: the import page names the review's address so, just before it loads the review.
  const pageViews = () => sent.filter(e => e.event === "$pageview" && !e.properties.navigation_type);
  let seen = 0;
  /** Waits for the page view of the next page that loads, `path`, so that no step leaves a page before it has come. */
  const nextView = (path: string) => {
    const i = seen++;
    return expect.poll(() => pageViews()[i]?.properties.$pathname, { timeout: 60_000 }).toBe(path);
  };
  await keepSettings(page, { on: false, ...LITE }, {}); // on /about: the reviews below search nothing
  await nextView("/about");
  // A link with a record: the import page keeps the game and opens its review, whose address names the game kept in this
  // browser (`#game=`).
  await page.goto(at(`/import#${new URLSearchParams({ record })}`));
  await page.waitForURL(/\/review#game=/, { timeout: 120_000 });
  await nextView("/import");
  await nextView("/review");
  // A shared review, over that one: its page asks before it keeps the game, then loads its review by the game's id.
  await page.goto(at(sharedReview()));
  await nextView("/review");
  await page.getByRole("button", { name: "Review it" }).click({ timeout: 60_000 });
  await page.waitForURL(/\/review#game=/, { timeout: 120_000 });
  await nextView("/review");
  // A record on the Analysis board, and a position in the board editor: each page takes it out of the address.
  await page.goto(at(`/analysis#${new URLSearchParams({ record })}`));
  await nextView("/analysis");
  await page.goto(at(`/editor#${new URLSearchParams({ position: STANDARD_START })}`));
  await nextView("/editor");
  // A page with no game after them: every event of the pages before it has come. The page leaves come by the beacons
  // alone, so the one of the editor shows that the beacons are here.
  await page.goto(at("/about"));
  await nextView("/about");
  const events = await withBeacons(page, sent);
  expect(events.filter(e => e.event === "$pageleave").map(e => e.properties.$pathname)).toContain("/editor");
  // Each step leaves its page as soon as its page view has come, often while its engine downloads: no page sent an
  // engine failure (packages/site/src/leaving.ts, abscls-o7arq). The test's own report beside the pages' events shows
  // that engineReports finds one.
  const own = { ...events[0], event: "engine_error", properties: { $pathname: "the test" } };
  const reported = engineReports([...events, own]).map(e => `${e.event} of ${String(e.properties.$pathname)}`);
  expect(reported).toEqual(["engine_error of the test"]);
  // Every address in every event (the page's, the one before it, the referrer's): no `#` part. No other property of an
  // event holds a `#` either.
  for (const e of events) {
    expect(e.properties.internal, `${e.event} of ${e.properties.$pathname}`).toBeUndefined();
    for (const [name, value] of Object.entries(e.properties)) {
      expect(JSON.stringify(value), `${e.event}'s ${name}`).not.toContain("#");
    }
  }
});

test("Mistak, a build with PostHog's key: its page views carry internal: true after ?internal=on, it asks for the games' link only, and keeps nothing for PostHog", async ({ context }) => {
  test.skip(MISTAK === undefined, "MISTAK_BASE_URL gives no Mistak preview");
  const at = (path: string) => new URL(path, MISTAK).href;
  const sent = await answerPostHog(context);
  const page = await context.newPage();
  await page.goto(at("/?internal=on"));
  const views = () => sent.filter(e => e.event === "$pageview");
  await expect.poll(() => views().length, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  expect(views()[0].properties).toMatchObject({ internal: true, $host: new URL(MISTAK!).host, $pathname: "/" });
  // The next page, by the site's router: a page view of its own, still internal.
  await page.getByRole("link", { name: "About" }).first().click();
  await page.waitForURL("**/about");
  await expect.poll(() => views().map(e => e.properties.$pathname), { timeout: 15_000 }).toContain("/about");
  expect(views().every(e => e.properties.internal === true && e.properties.$cookieless_mode === true)).toBe(true);
  // Only events, to Mistak's own address and its path for PostHog.
  expect([...new Set(sent.map(e => e.origin))]).toEqual([new URL(MISTAK!).origin]);
  expect([...new Set(sent.map(e => e.path))]).toEqual([`${POSTHOG_PATH}/e/`]);

  // The consent, in a build that stores practice games (check:all's): the banner asks for the games' link only, as the
  // two other sites' do, and the privacy page holds the same choice. Nothing of PostHog's in the browser, and no
  // cookie.
  await page.goto(at("/privacy"));
  await expect(page.getByRole("heading", { name: "Privacy", level: 1 })).toBeVisible();
  await expect.poll(() => views().map(e => e.properties.$pathname), { timeout: 15_000 }).toContain("/privacy");
  const banner = page.getByRole("region", { name: "Help Mistak get better" });
  await expect(banner.getByRole("listitem")).toHaveCount(1);
  await expect(banner.getByRole("listitem")).toContainText("A random ID in this browser groups your games against bots");
  await expect(banner).not.toContainText(/cookie|Google|PostHog/i);
  await expect(page.getByRole("heading", { name: "Your choices" })).toBeVisible();
  const link = page.getByRole("switch", { name: /Group my games/ });
  await expect(link).not.toBeChecked();
  await banner.getByRole("button", { name: "Decline" }).click();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(k => localStorage.getItem(k), MISTAK_CONSENT_KEY)).toBe(JSON.stringify({ games: "denied" }));
  const { cookies, keys } = await kept(page);
  expect(cookies).toBe("");
  expect(keys.filter(k => /(^|_)ph_|posthog/i.test(k))).toEqual([]);
});

// A game that a link brings to Mistak travels in its address's `#` part (its import page: `#record=`, `#playtak=`). An
// event that kept that part would send the game to PostHog. The record is written by hand for this test. The beacons
// keep the events that a page sends as it goes (tests/posthog.ts).
const MISTAK_RECORD = `[Player1 "Ann Example"]\n[Player2 "Bob Example"]\n[Size "6"]\n[Komi "2"]\n\n`
  + "1. a1 f6\n2. c3 d4 *\n";

test("Mistak, a build with PostHog's key: without the flag, no `internal`, and no `#` part after a link with a game", async ({ context }) => {
  test.skip(MISTAK === undefined, "MISTAK_BASE_URL gives no Mistak preview");
  const at = (path: string) => new URL(path, MISTAK).href;
  const sent = await answerPostHog(context);
  await keepBeacons(context);
  const page = await context.newPage();
  await page.goto(at(`/import#${new URLSearchParams({ record: MISTAK_RECORD })}`));
  // A link's game goes straight to its review, whose address names the game kept in this browser (`#game=`).
  await page.waitForURL(/\/review#game=/, { timeout: 60_000 });
  const views = () => sent.filter(e => e.event === "$pageview");
  await expect.poll(() => views().map(e => e.properties.$pathname), { timeout: 15_000 }).toContain("/review");
  expect(views()[0].properties).toMatchObject({ $current_url: at("/import"), $pathname: "/import" });
  for (const e of views()) expect(e.properties.internal, `the page view of ${e.properties.$pathname}`).toBeUndefined();
  // A page with no game after them: every event of the pages before it has come. The page leaves come by the beacons
  // alone, so the one of the review shows that the beacons are here.
  await page.goto(at("/about"));
  await expect.poll(() => views().map(e => e.properties.$pathname), { timeout: 15_000 }).toContain("/about");
  const events = await withBeacons(page, sent);
  expect(events.filter(e => e.event === "$pageleave").map(e => e.properties.$pathname)).toContain("/review");
  // Every address in every event (the page's, the one before it, the referrer's): no `#` part. No other property of an
  // event holds a `#` either.
  for (const e of events) {
    for (const [name, value] of Object.entries(e.properties)) {
      expect(JSON.stringify(value), `${e.event}'s ${name}`).not.toContain("#");
    }
  }
});

// Mistak's imports as events (Hedge School's design 17, as on Cyanotype): each import by its source and where it goes,
// each failure by its source and the step that failed, and a tool that is out of date. The beacons keep the events that
// a page sends as it goes (tests/posthog.ts).
test("Mistak, a build with PostHog's key: each import by its source, each failure by its step, and an out-of-date tool", async ({ context }) => {
  test.skip(MISTAK === undefined, "MISTAK_BASE_URL gives no Mistak preview");
  test.setTimeout(180_000);
  const at = (path: string) => new URL(path, MISTAK).href;
  const sent = await answerPostHog(context);
  await keepBeacons(context);
  const page = await context.newPage();
  const events = async (name: string) => named(await withBeacons(page, sent), name);
  /** The import page with `hash`, loaded as a new page: a change of the `#` alone would load nothing. */
  const open = async (hash: Record<string, string>) => {
    await page.goto("about:blank");
    await page.goto(at(`/import#${new URLSearchParams(hash)}`));
  };
  // A link's game: its review
  await open({ record: MISTAK_RECORD });
  await page.waitForURL(/\/review#game=/, { timeout: 60_000 });
  // An out-of-date userscript's game: its notice, then the Analysis board
  await open({ tool: "userscript", v: "old", site: "playtak.com", at: "2", record: MISTAK_RECORD });
  await expect(page.getByText("Your userscript is older than the userscript on this site.")).toBeVisible();
  await page.getByRole("button", { name: "Analyze on the board" }).click();
  await page.waitForURL(/\/analysis$/, { timeout: 30_000 });
  // The board counts the import once the engine's rules accepted the record, with its own open
  await expect.poll(async () => (await events("analysis_open")).length, { timeout: 60_000 }).toBe(1);
  // A record that the page cannot read: a size that the engine did not learn
  await open({ record: MISTAK_RECORD.replace('[Size "6"]', '[Size "4"]') });
  await expect(page.getByText(/^Mistak could not read the game/)).toBeVisible({ timeout: 30_000 });
  // PostHog sends it once its client is ready: then the next page
  await expect.poll(async () => (await events("import_failed")).length, { timeout: 15_000 }).toBe(1);
  // A record that the rules refuse: a stone on a square that a stone holds
  await open({ record: MISTAK_RECORD.replace("2. c3 d4", "2. c3 c3") });
  await expect(page.getByText(/^Mistak cannot open this game/)).toBeVisible({ timeout: 60_000 });
  // The page of the site after them: every event of the pages before it has come
  await page.goto(at("/about"));
  const edges = range(4, EDGE_RANGES);
  await expect.poll(() => events("import_game"), { timeout: 15_000 }).toEqual([
    { import_to: "review", import_source: "site_link", edges },
    { import_to: "analysis", import_source: "playtak_userscript", edges },
  ]);
  expect(await events("import_failed")).toEqual([
    { import_to: "review", import_source: "site_link", import_failure: "record" },
    { import_to: "review", import_source: "site_link", import_failure: "rejected" },
  ]);
  expect(await events("tool_out_of_date")).toEqual([{ stale_tool: "userscript" }]);
});
