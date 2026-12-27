// Saved work that does not load counts in the event load_failed by why (design 17, @abstractclass/analysis/games.ts,
// loadFailure), on the three sites:
// - `engine`: the engine failed in the game's check, which refuses nothing (a review file in the Review tab, a shared
//   review, a review that a partner kept, and Hedge School's Analysis board). The failure is the engine module's
//   "error" reply, as a trap of the module gives it (keep-board.ts). The page shows the site's line for it. An engine
//   whose manifest does not load did not start, and it counts so on each of the Review tab's ways in. A link's game has
//   left the address by then, so its line says to open the link again, and that works in the same tab, also in one
//   whose memory alone holds the player's games (abscls-r4d11). So it does in Practice, and on the Analysis board and
//   in Openings when the manifest loads and the engine's module does not (abscls-utjmu). A link's board that a full
//   store refused says so too, in the panel as well, and the engine's own error goes in a `load` report
//   (abscls-6w2qz). A board's own start that the engine fails sends that report too, one for one failure
//   (abscls-f129p), and so do a review's game and a kept line of a review, a board or Openings (abscls-ae0un);
// - `link`: a review that a partner kept did not come, because the link names no partner of the site, or the partner's
//   page says that it cannot send it;
// - `file`: the partner's page sent a file that the site cannot read;
// - `rejected`: the rules refuse the game or the start.
// Cyanotype's and Mistak's boards are in cyanotype-start-failure.spec.ts and mistak-start-failure.spec.ts, and a store
// that does not keep the game in the keep-failure specs. Cyanotype and Mistak have no partner site: their cases of a
// partner's page run on the partners' test builds of the two sites (partner-build.ts), and skip where there is none.
// Playwright's routes serve the partner's page (partner-page.ts). The engine is off. The cases run on check:all's
// builds, which have a made-up PostHog key (posthog.ts). Run: npx playwright test tests/load-failure.spec.ts
// --project=chromium, with CYANOTYPE_BASE_URL and MISTAK_BASE_URL, and for the partners' cases of the two sites
// CYANOTYPE_PARTNER_BASE_URL and MISTAK_PARTNER_BASE_URL too.
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { keepAll, keepBefore } from "./keep-before.ts";
import { boardMoves, failFirstDescribe, failFirstGame, failLineOnce, keepBoard, loadAnalysisFile, trapped } from "./keep-board.ts";
import { blockStorage, expectReported, expectTabReview, FAULT, faultWrites, fillStorage, fillStorageAfterWrites }
  from "./not-kept.ts";
import { keptReview, openFromPartner, servePartner } from "./partner-page.ts";
import { CYANOTYPE_BUILD, LOCAL_PARTNER, MISTAK_BUILD, noPartnerBuild, partnerTag,
         type PartnerBuild } from "./partner-build.ts";
import { fileInput, loadReviewFile } from "./review-file.ts";
import { answerPostHog, expectLoadReport, expectOneBoardReport, keepBeacons, loadReports, lookLikeAVisitor, named,
         withBeacons, type Sent } from "./posthog.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, ILLEGAL, LITE, STORED, noReview, testRecord } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, THREE_MOVES } from "./mistak-review.ts";
import { boardOfLine } from "../../../packages/analysis/src/kept.ts";
import { ALERT_DELAY } from "../../../packages/site/src/alertDelay.ts";
import { answerRequests, failOnce } from "./engine-fault.ts";
import { holdScripts } from "./script-hold.ts";
import { stopClock } from "./stop-clock.ts";
import { holdNetworks } from "./network-hold.ts";
import { leavePage } from "./review-events.ts";
import { boardLink, boardOfRecord } from "../src/lib/game/board.ts";
import { encodeShare } from "../src/lib/game/share.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { OPENINGS_ID } from "../src/lib/game/store.ts";
import { CONSENT_KEY, ENGINE_KEY, PRACTICE_GAME_KEY } from "../src/lib/keys.ts";
import { boardLink as cyanotypeLink, boardOfRecord as cyanotypeBoard } from "../../cyanotype/src/lib/game/board.ts";
import { encodeShare as encodeCyanotype } from "../../cyanotype/src/lib/game/share.ts";
import { parseRecord as parseCyanotype } from "../../cyanotype/src/lib/game/record.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE } from "../../cyanotype/src/lib/site.ts";
import { boardLink as mistakLink, boardOfRecord as mistakBoard } from "../../mistak/src/lib/game/board.ts";
import { encodeShare as encodeMistak } from "../../mistak/src/lib/game/share.ts";
import { parseRecord as parseMistak } from "../../mistak/src/lib/game/record.ts";
import { ENGINE_KEY as MISTAK_ENGINE } from "../../mistak/src/lib/site.ts";

/** What the cases need of a site. */
interface Site {
  name: string;
  /** The preview's address: none for Hedge School's (the suite's baseURL). */
  base?: string;
  /** Why the cases cannot run here, or "". */
  skip?: (page: Page) => Promise<string>;
  /** The site's name for its engine, as its lines give it. */
  engine: string;
  /** The start of the site's messages' names (partners.ts), the partner's origin, and the partners' test build that
   *  takes it: none for Hedge School's, whose every build does. */
  messages: string;
  partner: string;
  build?: PartnerBuild;
  /** The text of a review file, and a record whose game the rules refuse. */
  file: string;
  illegal: string;
  /** The file's record, and the shared review of its game, as a link carries each. */
  record: string;
  packed: string;
  /** The first moves of a game, which a link brings to Practice, and the same moves as an Analysis board's link. */
  brought: string;
  board: string;
  /** The board's main line in the engine's form (failLineOnce). */
  line: string;
  /** Before each page of `context` loads: the visitor has answered the consent notice, and the engine is off. */
  before: (context: BrowserContext) => Promise<unknown>;
}

/** The site's lines for an engine that fails in a check, and for one that did not start. The player loads the page
 *  again for a file, and opens the link again for a game that a link or a partner's page brought. */
type Advice = "Load the page" | "Open the link";
const failed = (site: Site, advice: Advice) => `${site.engine} has an error. ${advice} again.`;
const unstarted = (site: Site, advice: Advice) => `${site.engine} did not start. ${advice} again.`;

/** A link's engine and depth: an engine and a network that the site lacks, and no variations. */
const SENDER = { module: "00000000", model: "00000000", visits: 512, branches: [] };
const read = (file: string) => {
  const text = readFileSync(file, "utf8");
  return { text, record: (JSON.parse(text) as { record: string }).record };
};
const enclosure = read("tests/fixtures/hedgefund-review.json"), cyanotype = read(STORED), mistak = read(MISTAK_REVIEW);
const ours = parseRecord(enclosure.record), blueprints = parseCyanotype(cyanotype.record);
const tak = parseMistak(mistak.record);

const BROUGHT = "1. D10-G10 2. N11-Q10 L10-N11 *";
const HEDGE_SCHOOL: Site = {
  name: "Hedge School", engine: "The engine",
  messages: "hedge-school", partner: "https://www.enclosuregame.com",
  file: enclosure.text, illegal: "1. A10-D9 2. N11-Q10 K9-N11 3. A10-D9 *", // the fourth edge is the first's again
  record: enclosure.record, packed: encodeShare({ ...SENDER, tags: ours.tags, moves: ours.moves }),
  brought: BROUGHT, board: boardLink("", boardOfRecord(parseRecord(BROUGHT)), 1),
  line: boardOfRecord(parseRecord(BROUGHT)).main.join(" "),
  before: context => keepAll(context, { [CONSENT_KEY]: { games: "denied" }, [ENGINE_KEY]: { on: false, gpu: "off" } }),
};
const SITES: Site[] = [HEDGE_SCHOOL, {
  name: "Cyanotype", base: CYANOTYPE, skip: noReview, engine: "StampDuty",
  messages: "cyanotype", partner: LOCAL_PARTNER, build: CYANOTYPE_BUILD, file: cyanotype.text, illegal: ILLEGAL,
  record: cyanotype.record, packed: encodeCyanotype({ ...SENDER, tags: blueprints.tags, moves: blueprints.moves }),
  brought: testRecord(2), board: cyanotypeLink("", cyanotypeBoard(parseCyanotype(testRecord(2))), 1),
  line: cyanotypeBoard(parseCyanotype(testRecord(2))).main.join(" "),
  before: async context => {
    await declineGames(context);
    await keepAll(context, { [CYANOTYPE_ENGINE]: { ...LITE, on: false } });
  },
}, {
  name: "Mistak", base: MISTAK, skip: async () => (MISTAK ? "" : NO_MISTAK), engine: "Takumi",
  messages: "mistak", partner: LOCAL_PARTNER, build: MISTAK_BUILD, file: mistak.text,
  illegal: '[Size "5"]\n\n1. a1 a1 *\n',
  record: mistak.record, packed: encodeMistak({ ...SENDER, tags: tak.tags, moves: tak.moves }),
  brought: THREE_MOVES, board: mistakLink("", mistakBoard(parseMistak(THREE_MOVES)), 1),
  line: mistakBoard(parseMistak(THREE_MOVES)).main.join(" "),
  before: async context => {
    await declineMistakGames(context);
    await keepAll(context, { [MISTAK_ENGINE]: { on: false, gpu: "off" } });
  },
}];

/** The ways that the engine's manifest does not load, each with the status of its answer (null: no answer comes). The
 *  page gets the same failure for a manifest that is not JSON as for one that does not come: packages/engine's
 *  client.test.ts checks both. */
const MANIFEST = "**/engine/manifest.json";
const NO_MANIFEST: [string, number | null][] = [["does not come", null], ["answers 404", 404]];

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ context }) => {
  sent = await answerPostHog(context);
  await keepBeacons(context);
});

/** The tab counted one load that failed, from `source` and as `failure`, and no load that came in. */
async function expectFailed(page: Page, source: string, failure: string) {
  await expectReported(page, sent, "load_failed", failure);
  expect(named(await withBeacons(page, sent), "load_failed").map(e => e.load_source)).toEqual([source]);
}

/** The page's failure went as one `load` report with its event, and no other failure went by the time that the page has
 *  left for `to`, another page of the site. */
async function expectOneFailure(page: Page, to: string) {
  await expectLoadReport(page, sent);
  await leavePage(page, sent, to);
  expect(await loadReports(page, sent)).toHaveLength(1);
  expect(named(await withBeacons(page, sent), "engine_error").map(e => e.error_kind)).toEqual(["load"]);
}

/** Fails each request of the page to describe a position or a game, as an engine does that works no more. */
const failDescribes = (page: Page) => answerRequests(page, message => m =>
  (m.request?.action?.startsWith("describe") ? { type: "error", id: m.id, message } : undefined), "RuntimeError: unreachable");

/** The line that stands in the place of a board or a review whose engine did not start or did not read it. The page has
 *  it once, as an alert, so that a screen reader says it (abscls-z8s8h). */
async function expectLine(page: Page, line: string, timeout = 60_000) {
  const shown = page.getByText(line, { exact: true });
  await expect(shown).toHaveRole("alert", { timeout });
  await expect(shown).toBeVisible();
}
/** The link has left the address. A board's page takes it out by the router, which can end after the engine's failure
 *  shows. */
const expectNoHash = (page: Page) => expect.poll(() => new URL(page.url()).hash).toBe("");

/** Opens Learn by a link in the page, as the full edition's header has one. The early edition's builds hold the page,
 *  and only its `load` (learn/+page.ts) leads its address home. So the page's module comes without its `load`, from a
 *  build or from the development server. The page's clock is stopped. */
async function openLearnPage(page: Page, at: (path: string) => string) {
  await page.route("**/_app/immutable/nodes/*.js", async route => {
    const response = await route.fetch(), code = await response.text();
    await route.fulfill({ response, body: code.includes("Learn the game")
      ? code.replace(/,[\w$]+ as universal\b|\b[\w$]+ as universal,/, "") : code });
  });
  await page.route("**/routes/learn/+page.ts*", route =>
    route.fulfill({ contentType: "text/javascript", body: "export {};" }));
  await page.goto(at("/about"), { waitUntil: "networkidle" });
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "/learn";
    link.textContent = "Learn, for this test";
    document.querySelector("main")!.prepend(link);
  });
  await page.getByRole("link", { name: "Learn, for this test" }).click();
  await expect(async () => {
    await page.clock.runFor(ALERT_DELAY / 5); // SvelteKit follows a link after a frame of the clock
    expect(await page.getByRole("heading", { name: "Learn the game" }).isVisible()).toBe(true);
  }).toPass({ timeout: 60_000, intervals: [50] });
}
/** Notes each alert and status whose content changes from now on. Answers the call that gives their roles, in the order
 *  of the changes. */
async function regionOrder(page: Page) {
  await page.evaluate(() => {
    const roles: string[] = (window as { regionOrder?: string[] }).regionOrder = [];
    new MutationObserver(changes => {
      for (const { target } of changes) {
        const role = target instanceof Element && target.getAttribute("role");
        if (role && ["alert", "status"].includes(role) && roles.at(-1) !== role) roles.push(role);
      }
    }).observe(document, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => (window as { regionOrder?: string[] }).regionOrder);
}

for (const site of SITES) {
  test.describe(site.name, () => {
    const at = (path: string, baseURL: string | undefined) => new URL(path, site.base ?? baseURL).href;
    /** The site's review file, or its file with the record `record`, as the text that a page sends. */
    const withRecord = (record: string) => JSON.stringify({ ...JSON.parse(site.file), record });
    const alert = (page: Page) => page.getByRole("alert");
    const tag = partnerTag(site.build);
    /** The button of a shared review that the page has read. */
    const reviewIt = (page: Page) => page.getByRole("button", { name: "Review it" });

    test.beforeEach(async ({ page, context }) => {
      const skip = (await site.skip?.(page)) ?? "";
      test.skip(!!skip, skip);
      await site.before(context);
    });

    test("a review file whose game the engine fails to check counts as `engine`", async ({ page, baseURL }) => {
      await failFirstGame(page);
      await page.goto(at("/review", baseURL));
      await loadReviewFile(page, { name: "review.json", mimeType: "application/json", buffer: Buffer.from(site.file) });
      await expect(alert(page)).toContainText(failed(site, "Load the page"), { timeout: 120_000 });
      expect(await trapped(page)).toBe(true);
      await expectFailed(page, "review_file", "engine");
      await expectLoadReport(page, sent);
    });

    test("a shared review whose game the engine fails to check counts as `engine`", async ({ page, baseURL }) => {
      await failFirstGame(page);
      await page.goto(at(`/review#packed=${site.packed}`, baseURL));
      await reviewIt(page).click({ timeout: 60_000 });
      await expect(alert(page)).toContainText(failed(site, "Open the link"), { timeout: 120_000 });
      expect(await trapped(page)).toBe(true);
      await expectFailed(page, "review_share_link", "engine");
      await expectLoadReport(page, sent);
    });

    test("a kept review from a site that is no partner counts as `link`", async ({ page, baseURL }) => {
      await page.goto(at("/review#" + new URLSearchParams({ from: "https://example.com" }), baseURL));
      await expect(alert(page)).toContainText(`the link names a site that is not one of ${site.name}'s partners`,
                                              { timeout: 60_000 });
      await expectFailed(page, "partner_review", "link");
    });

    test("a link opened in the tab of a partner's review that failed opens", async ({ page, baseURL }) => {
      await page.goto(at("/review#" + new URLSearchParams({ from: "https://example.com" }), baseURL));
      await expect(alert(page)).toBeVisible({ timeout: 60_000 });
      expect(new URL(page.url()).hash).toBe("");
      await page.goto(at(`/review#packed=${site.packed}`, baseURL));
      await expect(reviewIt(page)).toBeVisible({ timeout: 60_000 });
    });

    // The arrival shows no game yet, so the review's own handler (otherGame) does nothing there (tabPage.svelte.ts,
    // openArrived).
    test("a kept game's address opened in the tab of a shared review's arrival opens the game",
         async ({ page, baseURL }) => {
      const ready = page.locator("main.review:not([aria-busy])");
      await page.goto(at("/review", baseURL));
      await loadReviewFile(page, { name: "review.json", mimeType: "application/json", buffer: Buffer.from(site.file) });
      await expect(page).toHaveURL(/\/review#game=/, { timeout: 120_000 });
      await expect(ready).toBeVisible({ timeout: 120_000 });
      const kept = page.url();
      await page.goto(at(`/review#packed=${site.packed}`, baseURL));
      await expect(reviewIt(page)).toBeVisible({ timeout: 60_000 });
      await page.goto(kept);
      await expect(ready).toBeVisible({ timeout: 120_000 });
      await expect(reviewIt(page)).toHaveCount(0);
      expect(page.url()).toBe(kept);
    });

    // The link has left the address, and a full store keeps nothing of its board: a new load would show an empty board.
    test("a link's board not kept, which the engine fails to read: the line says to open the link again",
         async ({ page, baseURL }) => {
      await page.goto(at("/", baseURL));
      await fillStorage(page);
      await failFirstGame(page); // the board's own start: a link with no set-up start has no check before it
      await page.goto(at(site.board, baseURL));
      await expectLine(page, failed(site, "Open the link"), 120_000);
      expect(await trapped(page)).toBe(true);
      await expectNoHash(page);
      await expectOneBoardReport(page, sent);
    });

    // The board shows without its line, with the panel's own line for the failure (ReviewView's opensAgain).
    test("a link's board not kept, whose line the engine fails to read: the panel says to open the link again",
         async ({ page, baseURL }) => {
      await page.goto(at("/", baseURL));
      await fillStorage(page);
      await failLineOnce(page, site.line);
      await page.goto(at(site.board, baseURL));
      await expect(alert(page).filter({ hasText: site.engine })).toHaveText(failed(site, "Open the link"), { timeout: 120_000 });
      expect(await trapped(page)).toBe(true);
      await expect(boardMoves(page)).toHaveCount(0);
      await expectNoHash(page);
      await expectOneBoardReport(page, sent);
      // The tab's memory holds the board that the store refused, so the link asks before it replaces that one
      await page.goto(at(site.board, baseURL));
      await page.getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 });
      await expect(boardMoves(page)).toHaveCount(site.line.split(" ").length, { timeout: 120_000 });
    });

    // The check of the record fails first, and then the start of the player's own board.
    test("an engine that fails at a link's check and at the board's start sends one report", async ({ page, baseURL }) => {
      await failDescribes(page);
      await page.goto(at(`/analysis#${new URLSearchParams({ record: site.brought })}`, baseURL));
      await expectLine(page, failed(site, "Open the link"), 120_000);
      await expectOneBoardReport(page, sent);
    });

    // After a link of the header, the line can come a frame after the page and its title. The alert is empty to a screen
    // reader first (BoardFailure.svelte), and `ariaSnapshot` gives what a screen reader gets.
    test("the board's line after a link of the site shows at once, and the alert says it ALERT_DELAY later",
         async ({ page, context, baseURL }) => {
      const line = unstarted(site, "Load the page");
      await context.route(MANIFEST, route => route.fulfill({ status: 404, body: "" }));
      await stopClock(page);
      await page.goto(at("/about", baseURL), { waitUntil: "networkidle" });
      await page.getByRole("banner").locator('a[href="/analysis"]').click();
      await page.clock.runFor(ALERT_DELAY / 5); // SvelteKit follows a link after a frame of the clock
      await expect(page.getByText(line, { exact: true })).toBeVisible({ timeout: 60_000 });
      expect(await alert(page).ariaSnapshot()).toBe("- alert");
      await page.clock.runFor(ALERT_DELAY);
      expect(await alert(page).ariaSnapshot()).toBe(`- alert: ${line}`);
    });

    // The lines of Practice, the review, the editors, the import pages, the book and the engine measure that can come
    // with their page, or as soon as the engine or the store answers, with no action of the player. Each has the same
    // wait (packages/site/src/AlertText.svelte). `title`: the line, in the case's title. `says`: a part of it.
    // `within`: what holds its alert, where the page before says the same in an alert of its own. `open`: brings the
    // page, after the clock stops. `under`: a part of the status that stands under the alert, which has the same wait
    // and comes after the alert.
    const noManifest = (page: Page) => page.route(MANIFEST, route => route.fulfill({ status: 404, body: "" }));
    type Bring = (page: Page, at: (path: string) => string) => Promise<unknown>;
    const early: { title: string; says: string; within?: string; under?: string; before?: Bring; open: Bring }[] = [
      { title: "Practice's line for an engine that does not start, after a link of the header",
        says: unstarted(site, "Load the page"),
        before: async (page, at) => { await noManifest(page); await page.goto(at("/about"), { waitUntil: "networkidle" }); },
        open: page => page.getByRole("banner").locator('a[href="/practice"]').click() },
      { title: "the editor's line for an engine that does not start", says: unstarted(site, "Load the page"),
        before: noManifest, open: (page, at) => page.goto(at("/editor")) },
      { title: "the review's line for a game that is not here", says: "This browser has no game none.",
        open: (page, at) => page.goto(at("/review#game=none")) },
      { title: "the review's line for a shared review that does not read", says: "the link is from another version",
        open: (page, at) => page.goto(at("/review#packed=AAAA")) },
      { title: "the review's line for a site that is no partner", says: "the link names a site that is not one of",
        open: (page, at) => page.goto(at("/review#" + new URLSearchParams({ from: "https://example.com" }))) },
      { title: "the import page's line for a record that does not read",
        says: `could not ${site === HEDGE_SCHOOL ? "import" : "read"} the game: `,
        open: (page, at) => page.goto(at("/import#" + new URLSearchParams({ record: "not a record" }))) },
      { title: "the review's line for a kept game that the engine fails to read", says: failed(site, "Load the page"),
        before: async (page, at) => {
          await page.goto(at("/review"));
          await loadReviewFile(page, { name: "review.json", mimeType: "application/json", buffer: Buffer.from(site.file) });
          await expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 120_000 });
          await failDescribes(page);
        },
        open: page => page.reload() },
      // The import page keeps the link's game and opens its review by itself. It says the fault too, until the router
      // opens the review.
      { title: "the review's line for a link's game that only this tab holds after a fault of the store",
        says: FAULT.why, within: "[data-tab-only]", under: FAULT.until(), before: page => faultWrites(page),
        open: (page, at) => page.goto(at("/import#" + new URLSearchParams({ record: site.record }))) },
    ];
    /** Keeps a practice game as the game in progress, with no moves where the case gives none. `builds` null: a game
     *  that the page cannot make, as in engine-failure.spec.ts. */
    const keepPractice = (builds: string[] | null, moves: string[] = []): Bring => async (page, at) => {
      const manifest = await page.request.get(at("/engine/manifest.json")).then(r => r.json());
      const network = (manifest.artifacts as { kind: string; id: string }[]).find(a => a.kind === "model")!.id;
      await keepBefore(page, PRACTICE_GAME_KEY, { version: 1, bot: { network, visits: 8, variety: "low" }, human: 0,
        name: "", seed: 1, moves, builds, started: new Date().toISOString() });
    };
    const refused = "/practice#" + new URLSearchParams({ record: site.illegal });
    // The parts that every site's page shows from the packages: one site is enough
    if (site === HEDGE_SCHOOL) early.push(
      { title: "Practice's line for a start that the rules refuse", says: "Practice cannot start from this record",
        open: (page, at) => page.goto(at(refused)) },
      { title: "Practice's line beside a game in progress for a start that the rules refuse",
        says: "Practice cannot start from this record", before: keepPractice([]), open: async (page, at) => {
          await page.goto(at(refused));
          await expect(page.getByRole("button", { name: "Abort" })).toBeVisible({ timeout: 60_000 }); // it goes on
        } },
      { title: "the Review tab's line for a file chosen before the page's code ran",
        says: "This is not a Hedge School review file.",
        open: async (page, at) => {
          const hold = await holdScripts(page);
          await page.goto(at("/review"), { waitUntil: "commit" });
          await fileInput(page).setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
          expect(hold.held(), "the page's scripts are held").toBeGreaterThan(0);
          hold.release();
        } },
      { title: "Practice's line for a kept game that the page cannot make",
        says: "The page has an error. Start a new game.",
        before: keepPractice(null), open: (page, at) => page.goto(at("/practice")) },
      // A tab closed during the save of a game's end leaves the game in progress. The page resumes it at its end, and
      // saves it again.
      { title: "Practice's line for a resumed game that a fault of the store keeps out of Your games",
        says: FAULT.practice, under: FAULT.until(true), open: (page, at) => page.goto(at("/practice")),
        before: async (page, at) => { await keepPractice([], ours.moves)(page, at); await faultWrites(page); } },
      { title: "Practice's line for a resumed game whose save fails in the site's own code",
        says: "The page has an error. Your last game is not in Your games.",
        open: (page, at) => page.goto(at("/practice")),
        before: async (page, at) => {
          await keepPractice([], ours.moves)(page, at);
          // The save makes the game's id from a hash of its moves (store.ts, gameId). The engine's files have hashes too,
          // which must work: the bot starts first.
          await page.addInitScript(moves => {
            const { digest } = SubtleCrypto.prototype;
            SubtleCrypto.prototype.digest = function (algorithm, data) {
              if (new TextDecoder().decode(data) === moves) throw new TypeError("a fault");
              return digest.call(this, algorithm, data);
            };
          }, ours.moves.join(" "));
        } },
      { title: "the book's line for a part that does not load, after a link of the header",
        says: "The book did not load. Check your connection, then try again.",
        before: async (page, at) => {
          await page.route(/\/test-book\/(?!.*index\.json)/, route => route.abort()); // as in error-lines.spec.ts
          await page.goto(at("/about"), { waitUntil: "networkidle" });
        },
        open: page => page.getByRole("banner").locator('a[href="/openings"]').click() },
      { title: "Learn's line for an engine that does not start, after a lesson opens",
        says: "The engine did not start. This page cannot check your edge.",
        before: async (page, at) => { await noManifest(page); await openLearnPage(page, at); },
        open: page => page.getByRole("button", { name: "Edges" }).click() },
      { title: "the engine measure's line for a site with no engine", says: "The measure cannot run here: ",
        before: noManifest, open: (page, at) => page.goto(at("/lab/measure")) },
      { title: "the panel's line for a link's board whose line the engine fails to read",
        says: failed(site, "Load the page"), before: page => failLineOnce(page, site.line),
        open: (page, at) => page.goto(at(site.board)) },
      { title: "the Analysis board's notice of a kept board that it cannot open",
        says: "The Analysis board cannot open your own analysis",
        before: page => keepBoard(page, { ...boardOfLine([]), komi: 1_000_000 }),
        open: (page, at) => page.goto(at("/analysis")) },
    );
    if (site.name === "Cyanotype") early.push(
      { title: "the editor's reason for a text typed before the page's code ran", says: "a position has seven fields",
        open: async (page, at) => {
          const hold = await holdScripts(page);
          await page.goto(at("/editor"), { waitUntil: "commit" });
          const field = page.getByLabel("Position, in the notation");
          await field.fill("not a position");
          await field.press("Enter");
          expect(hold.held(), "the page's scripts are held").toBeGreaterThan(0);
          hold.release();
        } },
    );
    for (const { title, says, within, under, before, open } of early) {
      test(`${title} shows at once, and the alert says it ALERT_DELAY later`, async ({ page, baseURL }) => {
        const url = (path: string) => at(path, baseURL);
        const shown = (within ? page.locator(within).getByRole("alert") : alert(page)).filter({ hasText: says });
        await stopClock(page);
        await before?.(page, url);
        await open(page, url);
        // The page's own timers must run before some of the lines come. A step is short, so that the line has most of its
        // wait left when it shows.
        await expect(async () => {
          if (!await shown.isVisible()) await page.clock.runFor(ALERT_DELAY / 5);
          expect(await shown.isVisible()).toBe(true);
        }).toPass({ timeout: 120_000, intervals: [50] });
        expect(await shown.ariaSnapshot()).toBe("- alert");
        const status = page.getByRole("status").filter({ hasText: under });
        if (under) expect(await status.ariaSnapshot()).toBe("- status");
        const order = await regionOrder(page);
        await page.clock.runFor(ALERT_DELAY);
        expect(await shown.ariaSnapshot()).toContain(says);
        if (under) {
          expect(await status.ariaSnapshot()).toContain(under);
          expect(await order()).toEqual(["alert", "status"]);
        }
      });
    }

    // The page's line says to load it again as soon as the engine fails, so the report does not wait for the network,
    // which the case holds. It is no refusal by the rules (`rules`).
    test("a review whose game the engine fails to read sends one `load` report while the network loads",
         async ({ page, baseURL }) => {
      await page.goto(at("/review", baseURL));
      await loadReviewFile(page, { name: "review.json", mimeType: "application/json", buffer: Buffer.from(site.file) });
      await expect(page).toHaveURL(/\/review#game=/, { timeout: 120_000 });
      await expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 120_000 });
      await holdNetworks(page);
      await failDescribes(page);
      await page.reload();
      await expectLine(page, failed(site, "Load the page"));
      await expectOneFailure(page, at("/about", baseURL));
    });

    // The tab's memory holds a game, so the page mounts again in place of a load (tabPage.svelte.ts, reloadPage).
    test("a link opened again in a tab that alone holds a game opens, and the tab keeps its game",
         async ({ page, context, baseURL }) => {
      await blockStorage(page);
      await page.goto(at("/review", baseURL));
      await loadReviewFile(page, { name: "review.json", mimeType: "application/json", buffer: Buffer.from(site.file) });
      const id = await expectTabReview(page, "blocked");
      await page.evaluate(() => { document.documentElement.dataset.sameLoad = ""; }); // a load of the page drops it
      await context.route(MANIFEST, route => route.abort("internetdisconnected"));
      await page.goto(at(`/review#packed=${site.packed}`, baseURL));
      await expect(alert(page)).toContainText(unstarted(site, "Open the link"), { timeout: 60_000 });
      await context.unroute(MANIFEST);
      await page.goto(at(`/review#packed=${site.packed}`, baseURL));
      await reviewIt(page).click({ timeout: 60_000 });
      expect(await expectTabReview(page, "blocked")).toBe(id);
      await expect(page.locator("html[data-same-load]")).toBeAttached();
    });

    // The engine's manifest does not load, on each way in. The partner's case takes sendKept and review, which this
    // file defines below: the case runs after the whole file is read.
    for (const [how, status] of NO_MANIFEST) {
      test.describe(`the engine's manifest ${how}`, () => {
        test.beforeEach(({ context }) => context.route(MANIFEST, route =>
          (status ? route.fulfill({ status, contentType: "text/html", body: "<!doctype html>" })
            : route.abort("internetdisconnected"))));

        // The tab asks for the manifest as it opens: that failure alone is no error of the page, which the error report
        // would count beside the load (PostHog's capture_unhandled_rejections).
        test("a review file counts as `engine`", async ({ page, baseURL }) => {
          const errors: string[] = [];
          page.on("pageerror", e => errors.push(String(e)));
          await page.goto(at("/review", baseURL));
          await loadReviewFile(page, { name: "review.json", mimeType: "application/json",
                                       buffer: Buffer.from(site.file) });
          await expect(alert(page)).toHaveText(
            `${site.name} could not load this file: ${unstarted(site, "Load the page")}`, { timeout: 60_000 });
          await expectFailed(page, "review_file", "engine");
          expect(errors).toEqual([]);
        });

        // The tab asks for the manifest before it reads the file's board, which is an empty one here.
        test("an analysis file in the Review tab counts as `engine`", async ({ page, baseURL }) => {
          await page.goto(at("/review", baseURL));
          await loadAnalysisFile(page, { version: 2, nodes: [], main: [] }, `${site.messages}-analysis`);
          await expect(alert(page)).toHaveText(
            `${site.name} could not load this file: ${unstarted(site, "Load the page")}`, { timeout: 60_000 });
          await expectFailed(page, "analysis_file", "engine");
        });

        test("a shared review counts as `engine`", async ({ page, baseURL }) => {
          await page.goto(at(`/review#packed=${site.packed}`, baseURL));
          await expect(alert(page)).toHaveText(
            `${site.name} could not load the review: ${unstarted(site, "Open the link")}`, { timeout: 60_000 });
          await expectFailed(page, "review_share_link", "engine");
        });

        // The page took the link out of the address, so a new load would show no game. The link again, in the same tab,
        // changes the `#` alone: the page loads itself again for it.
        for (const [what, path, opened] of [
          ["a shared review", `/review#packed=${site.packed}`,
           (page: Page) => expect(reviewIt(page)).toBeVisible({ timeout: 60_000 })],
          ["a site's link to the import page", `/import#${new URLSearchParams({ record: site.record })}`,
           (page: Page) => expect(page).toHaveURL(/\/review#game=/, { timeout: 120_000 })],
        ] as const) {
          test(`${what}: the line says to open the link again, which works once the manifest loads`,
               async ({ page, context, baseURL }) => {
            await page.goto(at(path, baseURL));
            await expect(alert(page)).toContainText(unstarted(site, "Open the link"), { timeout: 60_000 });
            expect(new URL(page.url()).hash).toBe("");
            await context.unroute(MANIFEST);
            await page.goto(at(path, baseURL));
            await opened(page);
          });
        }

        // The start leaves the address before the manifest loads
        test("a start brought to Practice: the line says to open the link again, which works once the manifest loads",
             async ({ page, context, baseURL }) => {
          const path = `/practice#${new URLSearchParams({ record: site.brought })}`;
          await page.goto(at(path, baseURL));
          await expect(alert(page)).toHaveText(unstarted(site, "Open the link"), { timeout: 60_000 });
          expect(new URL(page.url()).hash).toBe("");
          await context.unroute(MANIFEST);
          await page.goto(at(path, baseURL));
          await expect(page.getByText(/^The game starts (after the record's|from the Analysis board's)/))
            .toBeVisible({ timeout: 120_000 });
          await expect(alert(page)).toHaveCount(0);
        });

        test("Practice with no start brought: the line says to load the page again", async ({ page, baseURL }) => {
          await page.goto(at("/practice", baseURL));
          await expect(alert(page)).toHaveText(unstarted(site, "Load the page"), { timeout: 60_000 });
        });

        test("a partner's file counts as `engine`", { tag }, async ({ page, context, baseURL }) => {
          const arrival = await sendKept(page, context, baseURL, review(site.file));
          await expect(alert(arrival)).toHaveText(
            `${site.name} could not load the review: ${unstarted(site, "Open the link")}`, { timeout: 60_000 });
          await expectFailed(arrival, "partner_review", "engine");
        });
      });
    }

    test("a shared review whose link the site cannot read counts as `link`", async ({ page, baseURL }) => {
      await page.goto(at("/review#packed=AAAA", baseURL));
      await expect(alert(page)).toContainText(`${site.name} could not load the review`, { timeout: 60_000 });
      // Cyanotype's and Mistak's line is a whole sentence (abscls-8tl1.93)
      if (site.base) await expect(alert(page)).toHaveText(/[^.]\.$/);
      await expectFailed(page, "review_share_link", "link");
    });

    // An empty `from` names no sender, so it is no partner's: one answer on the three sites and on both pages
    for (const path of ["/review", "/import"]) {
      test(`${path}#from= with no sender: the line says that the link names no partner`, async ({ page, baseURL }) => {
        await page.goto(at(`${path}#from=`, baseURL));
        await expect(alert(page)).toContainText(`${site.name} could not load the review: the link names a site that is `
                                                + `not one of ${site.name}'s partners`, { timeout: 60_000 });
        expect(new URL(page.url()).hash, "the link has left the address").toBe("");
        await expectFailed(page, "partner_review", "link");
      });
    }

    /** Opens the review from the partner's page, as window.open does, and answers the review's page. The partner's page
     *  sends `answer` when the review asks for its file. Skips the case where the site has no partners' test build. */
    async function sendKept(page: Page, context: BrowserContext, baseURL: string | undefined,
                            answer: object): Promise<Page> {
      const skip = noPartnerBuild(site.build);
      test.skip(!!skip, skip);
      const address = new URL("/review#" + new URLSearchParams({ from: site.partner }), site.build?.base ?? baseURL).href;
      await servePartner(context, site.partner);
      return openFromPartner(page, site.partner, { address, messages: site.messages, answer });
    }
    const review = (file: string) => keptReview(site.messages, file);

    test("a kept review that the partner's page cannot send counts as `link`", { tag },
         async ({ page, context, baseURL }) => {
      const arrival = await sendKept(page, context, baseURL,
                                     { type: `${site.messages}:failed`, message: "sign in first" });
      await expect(alert(arrival)).toContainText("sign in first", { timeout: 60_000 });
      await expectFailed(arrival, "partner_review", "link");
    });

    test("a partner's message with a long word is no wider than a phone", { tag },
         async ({ page, context, baseURL }) => {
      const word = "Bartholomew_the_Extraordinarily_Patient_Rival";
      const arrival = await sendKept(page, context, baseURL, { type: `${site.messages}:failed`, message: word });
      await arrival.setViewportSize({ width: 320, height: 700 });
      await expect(alert(arrival)).toContainText(word, { timeout: 60_000 });
      await arrival.waitForFunction(() => document.fonts.status === "loaded");
      // The page, and the page area, which scrolls with a mouse
      expect(await arrival.evaluate(() => [document.documentElement, document.getElementById("page")!]
        .map(e => e.scrollWidth - e.clientWidth))).toEqual([0, 0]);
    });

    test("a partner's file that the site cannot read counts as `file`", { tag }, async ({ page, context, baseURL }) => {
      const arrival = await sendKept(page, context, baseURL, review("{}"));
      await expect(alert(arrival)).toContainText(`${site.name} could not load the review`, { timeout: 60_000 });
      await expectFailed(arrival, "partner_review", "file");
    });

    test("a partner's file whose game the rules refuse counts as `rejected`", { tag },
         async ({ page, context, baseURL }) => {
      const arrival = await sendKept(page, context, baseURL, review(withRecord(site.illegal)));
      await expect(alert(arrival)).toContainText(`${site.name} could not load the review`, { timeout: 120_000 });
      await expectFailed(arrival, "partner_review", "rejected");
    });

    test("a partner's file that the engine fails to check counts as `engine`", { tag },
         async ({ page, context, baseURL }) => {
      await failFirstGame(context); // the partner's page opens the review in a new tab
      const arrival = await sendKept(page, context, baseURL, review(site.file));
      await expect(alert(arrival)).toContainText(failed(site, "Open the link"), { timeout: 120_000 });
      expect(await trapped(arrival)).toBe(true);
      await expectFailed(arrival, "partner_review", "engine");
      await expectLoadReport(arrival, sent);
    });
  });
}

test("Hedge School: a review whose kept line the engine fails to read opens, and sends one `load` report",
     async ({ page, context }) => {
  const line = "D10-F12", file = { ...JSON.parse(enclosure.text), branches: { version: 2, nodes: [[line, 0]] } };
  await HEDGE_SCHOOL.before(context);
  await page.goto("/review");
  await loadReviewFile(page, { name: "review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.locator(`[data-path="${line}"]`).first()).toBeAttached({ timeout: 120_000 });
  await failLineOnce(page, line);
  await page.reload();
  await expect(page.getByRole("alert")).toHaveText(failed(HEDGE_SCHOOL, "Load the page"), { timeout: 120_000 });
  expect(await trapped(page)).toBe(true);
  await expect(page.locator("main.review:not([aria-busy])")).toBeVisible();
  await expectOneFailure(page, "/about");
});

test.describe("Hedge School's Analysis board", () => {
  /** A set-up start that a game reaches, and one that no game reaches (analysis-unreached.spec.ts). */
  const REACHED = "A10-D10,D10-E13* Q10-T10 r2 0/0 1", UNREACHED = "A1-B2,A10-D10 Q10-T10 b1 0/0 0";
  const HERE = "Your own analysis is here instead.";
  test.beforeEach(({ context }) => HEDGE_SCHOOL.before(context));

  test("a link whose start the engine fails to check counts as `engine`", async ({ page }) => {
    await failFirstDescribe(page, REACHED);
    await page.goto(boardLink("", boardOfLine([], REACHED), 0));
    await expect(page.getByRole("alert")).toHaveText(
      `The Analysis board cannot load this link: ${failed(HEDGE_SCHOOL, "Open the link")} ${HERE}`, { timeout: 60_000 });
    await expectFailed(page, "analysis_share_link", "engine");
    await expectLoadReport(page, sent);
  });

  test("an analysis file whose start the engine fails to check counts as `engine`", async ({ page }) => {
    await failFirstDescribe(page, REACHED);
    await page.goto("/analysis");
    await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible({ timeout: 60_000 });
    await loadAnalysisFile(page, boardOfLine([], REACHED));
    await expect(page.getByRole("alert")).toHaveText(
      `The Analysis board cannot load this file: ${failed(HEDGE_SCHOOL, "Load the page")} ${HERE}`, { timeout: 60_000 });
    await expectFailed(page, "analysis_file", "engine");
    await expectLoadReport(page, sent);
  });

  test("a link whose start no game reaches counts as `rejected`", async ({ page }) => {
    await page.goto(boardLink("", boardOfLine(["D10-G10"], UNREACHED), 1));
    await expect(page.getByRole("alert")).toContainText("no game can reach its start", { timeout: 60_000 });
    await expect(boardMoves(page)).toHaveCount(0);
    await expectFailed(page, "analysis_share_link", "rejected");
  });

  // The manifest loads and the engine's module does not (engine-fault.ts), so the link has left the address already. The
  // board kept here comes back at a new load, and the link's does not.
  test("a link whose engine does not start: the line says to open the link again, and that works in the tab",
       async ({ page }) => {
    const link = boardLink("", boardOfLine(["D10-G10"]), 1);
    await failOnce(page, "init");
    await page.goto(link);
    await expectLine(page, unstarted(HEDGE_SCHOOL, "Open the link"));
    await expectNoHash(page);
    await page.goto(link); // a change of the `#` alone
    await expect(boardMoves(page)).toHaveCount(1, { timeout: 60_000 });
    await expect(page.getByText(unstarted(HEDGE_SCHOOL, "Open the link"))).toHaveCount(0);
  });

  test("a kept game's address opened in the board's tab loads nothing: the board has no kept game to open",
       async ({ page }) => {
    await page.goto(boardLink("", boardOfLine(["D10-G10"]), 1));
    await expect(boardMoves(page)).toHaveCount(1, { timeout: 60_000 });
    await expectNoHash(page);
    await page.evaluate(() => { (window as { sameLoad?: boolean }).sameLoad = true; });
    await page.goto("/analysis#game=none"); // a change of the `#` alone
    await page.waitForTimeout(1_000); // time for a load, which would come at once
    expect(await page.evaluate(() => (window as { sameLoad?: boolean }).sameLoad)).toBe(true);
    await expect(boardMoves(page)).toHaveCount(1);
  });

  test("a board with no link whose engine does not start: the line says to load the page again", async ({ page }) => {
    await failOnce(page, "init");
    await page.goto("/analysis");
    await expectLine(page, unstarted(HEDGE_SCHOOL, "Load the page"));
  });

  test("a link that the site cannot read counts as `link`", async ({ page }) => {
    await page.goto("/analysis#packed=AAAA");
    await expect(page.getByRole("alert")).toContainText("cannot load this link", { timeout: 60_000 });
    await expectFailed(page, "analysis_share_link", "link");
  });
});

// A line brought to Openings leaves the address before the engine starts, as on the Analysis board. The builds with the
// test book have Openings (openings.spec.ts).
test.describe("Hedge School's Openings", () => {
  const LINE = "D10-F12 N11-Q10", LINK = `/openings#${new URLSearchParams({ record: LINE })}`;
  /** The position on screen, by its path in the move list. */
  const here = (page: Page) => page.locator('button.mv[aria-current="location"]');
  test.beforeEach(async ({ page, context }) => {
    await HEDGE_SCHOOL.before(context);
    await page.goto("/about");
    test.skip(!(await page.locator('header a[href="/openings"]').count()), "a build without Openings");
  });

  test("a line whose engine does not start: the line says to open the link again, and that works in the tab",
       async ({ page }) => {
    await failOnce(page, "init");
    await page.goto(LINK);
    await expectLine(page, unstarted(HEDGE_SCHOOL, "Open the link"));
    await expectNoHash(page);
    await page.goto(LINK); // a change of the `#` alone
    await expect(here(page)).toHaveAttribute("data-path", LINE, { timeout: 60_000 });
  });

  test("no line brought and an engine that does not start: the line says to load the page again", async ({ page }) => {
    await failOnce(page, "init");
    await page.goto("/openings");
    await expectLine(page, unstarted(HEDGE_SCHOOL, "Load the page"));
  });

  // The start fails, then the line brought, and the book's main line would.
  for (const [what, path, advice] of [["no line brought", "/openings", "Load the page"],
                                      ["a line brought", LINK, "Open the link"]] as [string, string, Advice][]) {
    test(`an engine that fails at the start and after it, with ${what}, sends one report`, async ({ page }) => {
      await failDescribes(page);
      await page.goto(path);
      await expectLine(page, failed(HEDGE_SCHOOL, advice));
      await expectOneBoardReport(page, sent, "openings_open");
    });
  }

  // The kept line fails, then the book's main line, which the case holds until the report has gone: the page shows the
  // engine's line before the book loads.
  test("an engine that fails at a kept line and at the book's main line sends one report, before the book loads",
       async ({ page }) => {
    let release!: () => void;
    const released = new Promise<void>(resolve => (release = resolve));
    await page.route("**/test-book/**", async route => { await released; await route.continue(); });
    await keepBoard(page, { version: 2, main: [], nodes: [["D10-G10", 0]] }, undefined, OPENINGS_ID);
    await answerRequests(page, message => m => (m.request?.action === "describe_game" && m.request.moves?.length
      ? { type: "error", id: m.id, message } : undefined), "RuntimeError: unreachable");
    await page.goto("/openings");
    await expectLoadReport(page, sent);
    release();
    await expectLine(page, unstarted(HEDGE_SCHOOL, "Load the page"));
    await expectOneFailure(page, "/about");
  });

  test("a line not kept beside a kept line that the engine fails to read: the panel says to open the link again",
       async ({ page }) => {
    const KEPT = "D10-G10 N11-Q10";
    await keepBoard(page, { version: 2, main: [], nodes: [["D10-G10", 0], [KEPT, 0]] }, undefined, OPENINGS_ID);
    await fillStorageAfterWrites(page);
    await failLineOnce(page, KEPT);
    await page.goto(LINK);
    await expect(page.getByRole("alert").filter({ hasText: "The engine" }))
      .toHaveText(failed(HEDGE_SCHOOL, "Open the link"), { timeout: 60_000 });
    expect(await trapped(page)).toBe(true);
    await expect(here(page)).toHaveAttribute("data-path", LINE);
  });

  test("a line that the engine fails to read: the notice has the site's line, and the link works again", async ({ page }) => {
    await failLineOnce(page, LINE);
    await page.goto(LINK);
    await expect(page.getByRole("alert")).toHaveText(`Openings cannot open this record: ${failed(HEDGE_SCHOOL, "Open the link")} `
      + "Openings shows your last position instead.", { timeout: 60_000 });
    expect(await trapped(page)).toBe(true);
    await expectLoadReport(page, sent);
    await page.goto(LINK);
    await expect(here(page)).toHaveAttribute("data-path", LINE, { timeout: 60_000 });
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});
