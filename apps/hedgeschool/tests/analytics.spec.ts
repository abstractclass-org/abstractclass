// The measuring with PostHog (design 11 and 17), on the sites' builds of check:all, each with a made-up PostHog key
// (scripts/check-all.mjs). The pages send PostHog's requests to the site's own path (design 27, item 6), whose
// Function the previews do not run. No request reaches PostHog: tests/posthog.ts answers the path and PostHog's
// addresses in PostHog's place, and keeps what the pages sent. That a build without the key holds none of PostHog's
// code is check:all's steps `cyanotype-no-posthog` and `mistak-no-posthog`, each on a build without the key.
import { test, expect, type Page } from "./page-log.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons } from "./posthog.ts";
import { EDGE_RANGES, range } from "../../../packages/site/src/measure.ts";
import { CONSENT_KEY } from "../src/lib/keys.ts";
import { CONSENT_KEY as CYANOTYPE_CONSENT_KEY } from "../../cyanotype/src/lib/site.ts";
import { CONSENT_KEY as MISTAK_CONSENT_KEY } from "../../mistak/src/lib/site.ts";
import { encodeShare } from "../../cyanotype/src/lib/game/share.ts";
import { parseRecord } from "../../cyanotype/src/lib/game/record.ts";
import { STANDARD_START } from "../../cyanotype/src/lib/game/position.ts";
import { LITE, keepSettings, noReview, testRecord } from "./cyanotype-review.ts";
import { POSTHOG_PATH } from "../../../packages/site/src/posthogProxy.ts";

const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;
const MISTAK = process.env.MISTAK_BASE_URL;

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
  const record = testRecord(), { tags, moves } = parseRecord(record);
  const packed = encodeShare({ module: "00000000", model: "00000000", visits: 512, tags, moves, branches: [] });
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
  await page.goto(at(`/review#packed=${packed}`));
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
  // engine failure (packages/site/src/leaving.ts, abscls-o7arq).
  expect(events.filter(e => e.event === "engine_error" || e.event === "$exception")
    .map(e => `${e.event} of ${String(e.properties.$pathname)}`)).toEqual([]);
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
