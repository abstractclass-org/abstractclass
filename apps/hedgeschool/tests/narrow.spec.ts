// Below the layout test's 360 pixels: pages that were wider than a 320-pixel window, each on every site that has it.
// Each case checks that neither the page nor the page area (#page, which scrolls with a mouse) scrolls sideways, and
// the header's cases check its label and its buttons too. The faults showed in Linux's font, DejaVu Sans, which is wider
// than Windows' Segoe UI: run them with HS_TEST_FONTS on Windows (page-log.ts). The Tests workflow draws them in DejaVu
// Sans by itself.
//   - The board editor: the position's field kept its default width of 20 characters as its least width, which made
//     the panel wider than the window (each site's editor page, the field's `w-0`).
//   - The Notices page: a library's URL in its copyright line could not break (packages/site, LibraryNotices.svelte).
//   - The header: in the early edition, in DejaVu Sans, the row did not fit 320 pixels with "Early Access" on Hedge
//     School and Cyanotype, and pushed the theme button out of the window (packages/site, SiteName.svelte). Where the
//     label shows nothing, the keyboard's focus drew an empty ring.
//   - A player's long name with no space: the import page, a shared review's arrival and the Review tab's list of games
//     were as wide as the name, and it ran out of the question before a delete (packages/import, ToolChoice.svelte, and
//     packages/review, SharedIntro.svelte and GameList.svelte). These cases fail in Segoe UI too.
//   - A refusal that quotes a long word: each page's line was as wide as the word, or the word ran out of its box
//     (the class `error-quote` of packages/site, site.css). So was the import page's refusal of a game with other rules
//     (packages/import, ToolChoice.svelte), and the board editor's of a position (packages/review,
//     EditorPosition.svelte). These cases fail in Segoe UI too. A partner's own message has its case in
//     load-failure.spec.ts, which runs on the partners' test builds of Cyanotype and Mistak.
//   - The candidates' table, at 320 to 390 pixels: a mirror mark passed its cell's edge and was cut (Hedge School
//     and Mistak), or took its room from a move that was then cut (Cyanotype). In both fonts (packages/review,
//     fitNames). A mark with no room is gone, and a tap on the Move header shows it.
//   - The area map's line over the board, at 320 to 390 pixels: the reading under the pointer lost its start, the
//     point's name. In both fonts (packages/review, ReviewView.svelte).
// Run: npx playwright test tests/narrow.spec.ts (the previews running first).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { openEditorPage } from "./editor-page.ts";
import { newMenu } from "./keep-board.ts";
import { answeredAndOff, keepBefore } from "./keep-before.ts";
import { keptRows, openKeptGames } from "./kept-game.ts";
import { learnFile, movesOf } from "./cyanotype-learn-data.ts";
import { CYANOTYPE, LITE, reviewStoredFile, toolLink } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, THREE_MOVES, atMistak, keepEngineOff, openMistakReview } from "./mistak-review.ts";
import { readTable, tableBox, toMove } from "./move-header.ts";
import { openKeptReview, servePartner } from "./partner-page.ts";
import { asFile, loadReviewFile, openReviewFile, type ReviewFileInput } from "./review-file.ts";
import { sidewaysScroll } from "./sideways-scroll.ts";
import { PHONE } from "./touch.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";
import { encodeShare } from "../src/lib/game/share.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { encodeShare as encodeCyanotype } from "../../cyanotype/src/lib/game/share.ts";
import { moveName, parseMove, type Move } from "../../cyanotype/src/lib/game/notation.ts";
import { parseRecord as parseCyanotype } from "../../cyanotype/src/lib/game/record.ts";
import { encodeShare as encodeMistak } from "../../mistak/src/lib/game/share.ts";
import { parseRecord as parseMistak } from "../../mistak/src/lib/game/record.ts";
import { readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";

/** The sites: each one's preview (Hedge School's is the run's own address, BASE_URL) or why the run has none, its
 *  engine off before each load, its board editor (Mistak's with a position that no game reaches, whose two reasons are
 *  the panel's longest text), the pages whose header the cases check, and what its label shows in DejaVu Sans at 320
 *  pixels and at 280. */
const SITES = [
  { site: "Hedge School", skip: "", at: (path: string) => path,
    engineOff: (page: Page) => keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" }),
    editor: "/editor", paths: ["/", "/review"], at320: "EA", at280: "nothing" },
  { site: "Cyanotype", skip: CYANOTYPE ? "" : "CYANOTYPE_BASE_URL gives no Cyanotype preview",
    at: (path: string) => new URL(path, CYANOTYPE).href,
    engineOff: (page: Page) => keepBefore(page, CYANOTYPE_ENGINE_KEY, { on: false, ...LITE }),
    editor: "/editor", paths: ["/", "/review", "/import"], at320: "EA", at280: "EA" },
  { site: "Mistak", skip: MISTAK ? "" : NO_MISTAK, at: atMistak, engineOff: keepEngineOff,
    editor: `/editor#${new URLSearchParams({ position: "x6/x6/x2,2C,x3/x2,1C,x3/x,2S,x4/2,1,1212121,x3 1 5" })}`,
    paths: ["/", "/review", "/editor"], at320: "Early Access", at280: "EA" },
];

const setWidth = (page: Page, width: number) => page.setViewportSize({ width, height: 700 });

/** Opens the site's page at `path`, and waits for what its code draws. The import page gets a tool's game in its
 *  address: alone, it leads to the tools page. */
async function open(page: Page, { at }: (typeof SITES)[number], path: string) {
  if (path === "/import") {
    await page.goto(toolLink({ at: 5 }));
    await expect(page.getByRole("button", { name: "Analyze on the board" })).toBeVisible({ timeout: 120_000 });
  } else if (path.startsWith("/editor")) await openEditorPage(page, at(path));
  else await page.goto(at(path));
}

/** Waits until every font face that the page asked for has loaded and the layout has followed. The position's
 *  monospaced font (Fira Code) comes after the field shows, and makes the field's default width a sixth wider. */
async function settled(page: Page) {
  await page.waitForFunction(() => document.fonts.status === "loaded");
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** The page's and the page area's sideways scroll once the page has settled, each with what passes its right edge
 *  furthest (sidewaysScroll): empty when neither scrolls sideways. */
async function scrollsSideways(page: Page): Promise<string[]> {
  await settled(page);
  return (await page.evaluate(sidewaysScroll)).map(({ problem, detail }) => `${problem}\n${detail}`);
}

for (const s of SITES) {
  test(`${s.site}'s board editor at 320 pixels does not scroll sideways`, async ({ page }) => {
    test.skip(s.skip !== "", s.skip);
    await s.engineOff(page);
    await setWidth(page, 320);
    await open(page, s, s.editor);
    if (s.site === "Mistak") await expect(page.getByText("No game reaches this position:")).toBeVisible({ timeout: 120_000 });
    expect(await scrollsSideways(page)).toEqual([]);
  });

  test(`${s.site}'s Notices page at 320 pixels does not scroll sideways`, async ({ page }) => {
    test.skip(s.skip !== "", s.skip);
    await setWidth(page, 320);
    await open(page, s, "/notices");
    await expect(page.getByText("These libraries are under the MIT licence")).toBeVisible();
    expect(await scrollsSideways(page)).toEqual([]);
  });
}

/** Whether the case draws the pages in Linux's font, DejaVu Sans: in the Tests workflow, or with HS_TEST_FONTS. */
const LINUX_FONT = Boolean(process.env.HS_TEST_FONTS) || process.platform === "linux";
/** The label that shows in DejaVu Sans. In another font the row may fit another form: any one passes, but no cut one. */
const inDejaVu = (label: string) => LINUX_FONT ? label : expect.stringMatching(/^(Early Access|EA|nothing)$/);
/** The same with the keyboard's focus on the label: it shows "EA" where it shows nothing without the focus. */
const focusedInDejaVu = (label: string) =>
  LINUX_FONT ? (label === "nothing" ? "EA" : label) : expect.stringMatching(/^(Early Access|EA)$/);

/** Checks the header as it shows at the window's width: the edition's link is named "Early Access" for assistive
 *  technology, with no description that says it again, it shows `label` alone and whole, and no link or button of the
 *  header leaves the window. */
async function expectHeader(page: Page, label: unknown, where: string) {
  await settled(page);
  const link = page.locator("header").getByRole("link", { name: "Early Access", exact: true });
  await expect.soft(link, where).toHaveAccessibleDescription("");
  expect.soft(await page.evaluate(() => {
    // What shows of the link's texts, read from the texts' own boxes against the link's, which clips them.
    const a = document.querySelector('header a[href="/about#early-access"]')!, box = a.getBoundingClientRect();
    const shows: string[] = [], walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      const lines = [...range.getClientRects()].filter(r => r.width > 0);
      const seen = lines.filter(r => Math.min(r.right, box.right) - Math.max(r.left, box.left) > 0.5
        && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 0.5);
      const whole = seen.length === lines.length && seen.every(r => r.left >= box.left - 0.5 && r.right <= box.right + 0.5
        && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5);
      if (seen.length) shows.push(n.textContent!.replace("\u200b", "").trim() + (whole ? "" : ", cut"));
    }
    const width = document.documentElement.clientWidth;
    const out = [...document.querySelectorAll("header a, header button")]
      .map(e => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.left < -0.5 || r.right > width + 0.5))
      .map(({ e, r }) => `${e.getAttribute("aria-label") ?? (e.textContent ?? "").trim()} at ${r.left.toFixed(1)} to ${r.right.toFixed(1)} of ${width}`);
    return { label: shows.join(" and ") || "nothing", out };
  }), where).toEqual({ label, out: [] });
}

/** Checks the header as expectHeader does, with the keyboard's focus on the edition's link, then takes the focus away.
 *  Tab goes there from the site's name. */
async function expectFocusedHeader(page: Page, label: unknown, where: string) {
  const header = page.locator("header"), link = header.getByRole("link", { name: "Early Access", exact: true });
  await header.locator('a[href="/"]').focus();
  await page.keyboard.press("Tab");
  await expect(link, where).toBeFocused();
  await expectHeader(page, label, `${where}, with the focus on the label`);
  await link.blur();
}

// The header: in DejaVu Sans at 320 pixels the row does not fit with "Early Access" on Hedge School and Cyanotype, and
// the label shows "EA". Mistak's row fits. At 280 pixels Hedge School's has no room for "EA" either, and the label
// shows nothing until it has the keyboard's focus. Then it shows "EA", so that the focus ring is not empty. At 390
// pixels "Early Access" fits everywhere (decisions/product.md gives each row's need). The home page's widths follow each
// other with no reload, so the form also changes with the window, narrower and wider.
for (const s of SITES) for (const touch of [false, true]) {
  test.describe(`${s.site}'s header ${touch ? "with touch" : "with a mouse"}`, () => {
    test.use({ hasTouch: touch });
    test("keeps its items in a narrow window", async ({ page }) => {
      test.skip(s.skip !== "", s.skip);
      await s.engineOff(page);
      await setWidth(page, 390);
      await open(page, s, "/");
      await expectHeader(page, "Early Access", "/ at 390 pixels");
      await expectFocusedHeader(page, "Early Access", "/ at 390 pixels");
      // With touch, the document's scroll bar takes 15 pixels from the header here, as no phone's does: the narrowest
      // width is for the mouse's frame, where the header is as wide as the window.
      if (!touch) {
        await setWidth(page, 280);
        await expectHeader(page, inDejaVu(s.at280), "/ at 280 pixels");
        await expectFocusedHeader(page, focusedInDejaVu(s.at280), "/ at 280 pixels");
      }
      await setWidth(page, 320);
      for (const path of s.paths) {
        if (path !== "/") await open(page, s, path);
        await expectHeader(page, inDejaVu(s.at320), `${path} at 320 pixels`);
        expect.soft(await scrollsSideways(page), `${path} at 320 pixels`).toEqual([]);
        if (path === "/") await expectFocusedHeader(page, focusedInDejaVu(s.at320), "/ at 320 pixels");
        expect(new URL(page.url()).pathname).toBe(path);
      }
    });
  });
}

/** A made-up name of 45 characters with no space. Practice takes 40, and a pasted record takes any. */
const LONG_NAME = "Bartholomew_the_Extraordinarily_Patient_Rival";
/** The sender's side of a shared review: a network and an engine that the sites lack, and no variations. */
const SENDER = { module: "00000000", model: "00000000", visits: 512, branches: [] };
/** Each site's short game of LONG_NAME against Bo: its record, the play site that a tool brings it from, and the text
 *  of its shared review's link. */
const NAMED: Record<string, { record: string; from: string; packed: (record: string) => string }> = {
  "Hedge School": { record: `[Blue "${LONG_NAME}"]\n[Red "Bo"]\n\n1. D10-G10 2. N11-Q10 L10-N11 *`,
    from: "strategyjam.org", packed: record => encodeShare({ ...SENDER, ...parseRecord(record) }) },
  "Cyanotype": { record: `[Blue "${LONG_NAME}"]\n[Red "Bo"]\n\n1. 1:-1,1>2:0,-1 2. 1:-1,1>2:-2,1 1:0,2>2:0,3 *`,
    from: "strategyjam.org", packed: record => encodeCyanotype({ ...SENDER, ...parseCyanotype(record) }) },
  "Mistak": { record: `[Player1 "${LONG_NAME}"]\n[Player2 "Bo"]\n${THREE_MOVES}`,
    from: "playtak.com", packed: record => encodeMistak({ ...SENDER, ...parseMistak(record) }) },
};

for (const s of SITES) {
  test(`${s.site}'s pages at 320 pixels do not scroll sideways for a player's long name`, async ({ page }) => {
    test.skip(s.skip !== "", s.skip);
    const { record, from, packed } = NAMED[s.site], named = page.locator("main strong", { hasText: LONG_NAME });
    await s.engineOff(page);
    await setWidth(page, 320);

    const sent = new URLSearchParams({ tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: from, record });
    await page.goto(s.at(`/import#${sent}`));
    await expect(page.getByRole("button", { name: "Analyze on the board" })).toBeVisible({ timeout: 120_000 });
    await expect(named).toBeVisible();
    expect(await scrollsSideways(page), "the import page").toEqual([]);

    await page.goto(s.at(`/review#packed=${packed(record)}`));
    await expect(named).toBeVisible({ timeout: 120_000 });
    expect(await scrollsSideways(page), "the shared review's arrival").toEqual([]);

    await openKeptGames(page, s.at("/review"), record);
    await expect(keptRows(page)).toContainText(LONG_NAME);
    expect(await scrollsSideways(page), "the Review tab").toEqual([]);

    await keptRows(page).getByRole("button", { name: /^Delete / }).click();
    const question = page.getByRole("alertdialog", { name: "Delete this game?" });
    await expect(question).toContainText(LONG_NAME);
    expect(await question.evaluate(e => e.scrollWidth - e.clientWidth), "past the question's box").toBe(0);
  });
}

/** Each site's refusals of LONG_NAME, given as a word that is no move and no number: a record, its review file's
 *  format, and the text of a shared review's link whose Komi tag is the word. */
const REFUSED: Record<string, { record: string; format: string; packed: string }> = {
  "Hedge School": { record: `1. ${LONG_NAME}`, format: "hedge-school-review",
    packed: encodeShare({ ...SENDER, tags: { Komi: LONG_NAME }, moves: ["D10-G10"] }) },
  "Cyanotype": { record: `1. ${LONG_NAME}`, format: "cyanotype-review",
    packed: encodeCyanotype({ ...SENDER, tags: { Komi: LONG_NAME }, moves: ["1:-1,1>2:0,-1"] }) },
  "Mistak": { record: `[Size "5"]\n\n1. a1 ${LONG_NAME}`, format: "mistak-review",
    packed: encodeMistak({ ...SENDER, tags: { Size: "5", Komi: LONG_NAME }, moves: ["a1"] }) },
};

/** What is too wide with the refusal that quotes LONG_NAME (`line`, by default the page's alert), once it shows: the
 *  page (scrollsSideways), and the line's text past the line's own box. Empty when both fit. */
async function refusalTooWide(page: Page, line = page.getByRole("alert").filter({ hasText: LONG_NAME })): Promise<string[]> {
  await expect(line).toBeVisible({ timeout: 60_000 });
  const wide = await scrollsSideways(page), past = await line.evaluate(e => e.scrollWidth - e.clientWidth);
  return past > 0 ? [...wide, `the line's text, ${past} pixels past its box`] : wide;
}

for (const s of SITES) {
  test(`${s.site}'s refusals at 320 pixels break a long word that they quote`, async ({ page, context }) => {
    test.skip(s.skip !== "", s.skip);
    // The consent notice, once answered, does not cover the board's toolbar.
    if (s.site === "Hedge School") await answeredAndOff(context);
    else await (s.site === "Mistak" ? declineMistakGames : declineGames)(context);
    const { record, format, packed } = REFUSED[s.site];
    const visit = (path: string, parts: Record<string, string>) =>
      page.goto(s.at(`${path}#${new URLSearchParams(parts)}`));
    await s.engineOff(page);
    await setWidth(page, 320);

    await visit("/import", { tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: NAMED[s.site].from, record });
    expect(await refusalTooWide(page), "the import page").toEqual([]);

    if (s.site === "Hedge School") { // before the click, under each way's button
      await page.goto("about:blank"); // another hash alone would not load the page again
      await visit("/import", { tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: NAMED[s.site].from,
        record: `[Rules "${LONG_NAME}"]\n\n1. D10-G10` });
      expect(await refusalTooWide(page, page.locator("section p", { hasText: LONG_NAME }).first()),
             "the import page's ways").toEqual([]);
    }

    await page.goto(s.at(`/review#packed=${packed}`));
    await page.getByRole("button", { name: "Review it" }).click({ timeout: 60_000 });
    expect(await refusalTooWide(page), "the shared review's arrival").toEqual([]);

    await visit("/review", { game: LONG_NAME });
    expect(await refusalTooWide(page), "the review of a game that the browser lacks").toEqual([]);

    await page.goto(s.at("/review"));
    await loadReviewFile(page, { name: "review.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ format, version: 1, record, branches: null, analyses: [] })) });
    expect(await refusalTooWide(page), "the Review tab's line for a file").toEqual([]);

    if (s.site === "Hedge School") {
      await visit("/openings", { record });
      expect(await refusalTooWide(page), "Openings").toEqual([]);
    }

    await visit("/analysis", { record });
    expect(await refusalTooWide(page), "the Analysis board").toEqual([]);

    await page.goto(s.at("/analysis"));
    await newMenu(page, /^Import/);
    const dialog = page.getByRole("dialog", { name: "Import a position or moves" });
    await dialog.getByLabel("Moves").fill(record);
    await dialog.getByRole("button", { name: "Import" }).click();
    expect(await refusalTooWide(page), "the board's Import dialog").toEqual([]);

    await visit("/practice", { record });
    expect(await refusalTooWide(page), "Practice's card").toEqual([]);

    await page.getByRole("button", { name: /^Play as (Blue|White)$/ }).click();
    await expect(page.locator("[data-player-card]").first()).toBeVisible({ timeout: 60_000 });
    await page.goto("about:blank"); // another hash alone would not load the page again
    await visit("/practice", { record });
    expect(await refusalTooWide(page), "Practice's game").toEqual([]);
  });
}

/** Each site's position that does not read for its first word, which the refusal quotes: LONG_NAME twice, in place of
 *  an edge or a cell, as one LONG_NAME fits the panel in the line's small text. Mistak's reader quotes only a TPS's own
 *  characters, so its word is a stack with two kinds of top piece. */
const UNREAD: Record<string, string> = {
  "Hedge School": `${LONG_NAME}_${LONG_NAME} - b1 0/0 0`,
  "Cyanotype": `${LONG_NAME}_${LONG_NAME} - -|-|- -|-|- b1 0/0 0`,
  "Mistak": `${"12".repeat(25)}SC 1 1`,
};

for (const s of SITES) {
  test(`${s.site}'s board editor at 320 pixels breaks a long word of a position that does not read`, async ({ page }) => {
    test.skip(s.skip !== "", s.skip);
    const position = UNREAD[s.site], refusal = page.getByRole("alert").filter({ hasText: position.split(" ")[0] });
    await s.engineOff(page);
    await setWidth(page, 320);
    await open(page, s, "/editor");
    await page.locator("#position-text").fill(position);
    await page.locator("#position-text").press("Enter");
    expect(await refusalTooWide(page, refusal)).toEqual([]);
  });
}

// The toast is one part of all three sites (packages/site, Toast.svelte). Hedge School alone has a partner in every
// build. The review is one that the partner kept, with its results: the Export menu needs a finished review.
test("a partner's refusal to save, at 320 pixels, breaks a long word inside the toast", async ({ page, context, baseURL }) => {
  const partner = "https://www.enclosuregame.com", save = `${partner}/save`, messages = "hedge-school";
  await servePartner(context, partner);
  await context.route(save, route => route.fulfill({ contentType: "text/html", body: `<!doctype html><script>
    addEventListener("message", event =>
      event.source.postMessage({ type: "${messages}:failed", message: "${LONG_NAME}" }, event.origin));
    opener.postMessage({ type: "${messages}:ready", protocol: 1 }, "*");
  </script>` }));
  await answeredAndOff(context); // the partner opens the review in a new tab
  const review = await openKeptReview(page, partner, { messages,
    address: new URL("/review#" + new URLSearchParams({ from: partner, save }), baseURL).href,
    file: readFileSync("tests/fixtures/hedgefund-review.json", "utf8") });
  await setWidth(review, 320);
  await expect(review.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
  await review.getByRole("button", { name: "Export" }).first().click();
  await review.getByRole("menuitem", { name: /^Save to enclosuregame\.com/ }).click();
  const toast = review.getByRole("status").filter({ hasText: LONG_NAME }).locator(".raised");
  await expect(toast).toBeVisible({ timeout: 60_000 });
  await settled(review);
  expect(await toast.evaluate(e => e.scrollWidth - e.clientWidth), "past the toast's box").toBe(0);
});

/** Each site's review whose candidates' table has a row with a mirror mark, and the moves from the start to it. The
 *  mark of Cyanotype's row is that of a turn that gives the same position. */
const HEDGE_SCHOOL_REVIEW = "tests/fixtures/hedgefund-review.json";
const MARKED = [
  { site: "Hedge School", moves: 0, open: (page: Page) =>
    openReviewFile(page, HEDGE_SCHOOL_REVIEW, { engine: { on: false }, consent: { games: "denied" } }) },
  { site: "Cyanotype", moves: 11, open: async (page: Page) => {
    await declineGames(page.context());
    await reviewStoredFile(page, learnFile("twin"));
  } },
  { site: "Mistak", moves: 0, open: (page: Page) => openMistakReview(page, MISTAK_REVIEW) },
];

/** Shows the position after the review's first `moves` moves at this width, with the Analysis tab open where the panel
 *  has tabs. */
async function showPosition(page: Page, width: number, moves: number) {
  await page.setViewportSize({ width, height: 844 });
  await settled(page);
  const tab = page.getByRole("tab", { name: "Analysis", exact: true });
  if (await tab.isVisible()) await tab.click();
  await toMove(page, moves);
  await settled(page);
}

/** The table's rows with a mirror mark: how many there are, how many show it, and each one's fault. A mark passes its
 *  cell, a move is cut while its mark takes room, or a mark is gone and the move's title does not have its words. */
const readMarks = (page: Page) => tableBox(page).evaluate(box => {
  const range = document.createRange(), problems: string[] = [];
  let marked = 0, shown = 0;
  for (const name of box.querySelectorAll<HTMLElement>("[data-name]")) {
    const mark = name.nextElementSibling as HTMLElement | null;
    if (!mark) continue;
    marked++;
    const text = name.textContent, cell = name.closest("td")!.getBoundingClientRect(), at = mark.getBoundingClientRect();
    range.selectNodeContents(name);
    const cut = range.getBoundingClientRect().width - name.clientWidth, room = name.parentElement!.clientWidth;
    if (at.width) {
      shown++;
      if (at.right > cell.right + 0.05) problems.push(`${text}: the mark is cut by ${(at.right - cell.right).toFixed(1)} px`);
      if (cut > 0.5) problems.push(`${text}: the move is cut by ${cut.toFixed(1)} px beside its mark`);
    } else {
      if (cut > 0.5 && name.clientWidth < room - 0.5) problems.push(`${text}: the move is cut in ${name.clientWidth} of ${room} px`);
      if (!mark.title || name.title !== mark.title) problems.push(`${text}: the move's title is "${name.title}"`);
    }
  }
  return { marked, shown, problems };
});

for (const m of MARKED) for (const width of [320, 390]) {
  test(`${m.site} at ${width} pixels shows a mirror mark whole or not at all, and cuts no move for it`, async ({ page }) => {
    const { skip } = SITES.find(s => s.site === m.site)!;
    test.skip(Boolean(skip), skip);
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 844 });
    await m.open(page);
    await showPosition(page, width, m.moves);
    const narrow = await readMarks(page);
    expect(narrow.marked, "the position has a row with a mark").toBeGreaterThan(0);
    expect(narrow.problems, "narrow").toEqual([]);
    // With room for both, each mark shows
    await showPosition(page, 1920, m.moves);
    expect(await readMarks(page), "with room").toEqual({ marked: narrow.marked, shown: narrow.marked, problems: [] });
  });
}

/** Three names of one edit of the twin game's position after 8 moves, each a legal move there: they leave blueprint 1
 *  with one shape. The first two are candidates, made up, and the third is a variation. The page leaves out a stored
 *  variation that the rules refuse. */
const ONE_EDIT = { first: "1:0,0>1:2,1", candidate: "1:1,0>1:0,1", variation: "1:1,1>1:0,-1" }, EDIT_AT = 8;
const BEFORE_EDIT = movesOf("twin").slice(0, EDIT_AT).join(" ");
const EDIT_PATH = `${BEFORE_EDIT} ${ONE_EDIT.variation}`;

function threeNames(): ReviewFileInput {
  const { buffer } = learnFile("twin") as { buffer: Buffer }, file = JSON.parse(buffer.toString());
  for (const [key, value] of file.analyses) {
    if (readAnalysisKey(key).moves !== BEFORE_EDIT || !value.candidates) continue;
    const made = [ONE_EDIT.first, ONE_EDIT.candidate].map(parseMove)
      .map(m => ({ ...value.candidates[0], edge: m, line: [m] }));
    const names = Object.values(ONE_EDIT);
    value.candidates = [...made, ...value.candidates.filter((c: { edge: Move }) => !names.includes(moveName(c.edge)))];
  }
  return asFile("three-names.json", JSON.stringify({ ...file, branches: { version: 2, nodes: [[EDIT_PATH, 0]] } }));
}

// A twin that goes while the position stays on screen changes no name and no mark of the table. The table measures its
// names again all the same (fitNames, tableNames), so that the title of a move without its mark loses the twin too.
test("Cyanotype at 320 pixels: a deleted variation leaves the title of its twin, whose mark is gone", async ({ page }) => {
  const { skip } = SITES.find(s => s.site === "Cyanotype")!;
  test.skip(Boolean(skip), skip);
  test.setTimeout(180_000);
  await declineGames(page.context());
  await reviewStoredFile(page, threeNames());
  await showPosition(page, 320, EDIT_AT);
  const name = tableBox(page).locator("[data-name]").first();
  await expect(name).toHaveAttribute("title", `Same position: ${ONE_EDIT.candidate}, ${ONE_EDIT.variation}`);
  const variation = page.locator(`button.mv[data-path="${EDIT_PATH}"]`);
  await variation.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete from here" }).click();
  await expect(variation).toHaveCount(0);
  await expect(name).toHaveAttribute("title", `Same position: ${ONE_EDIT.candidate}`);
  expect((await readMarks(page)).problems).toEqual([]);
});

// A phone's scroll bars take no room, so at 390 pixels Mistak's marks have theirs there. None has it at 320.
test.describe("by touch", () => {
  const width = 320;
  test.use({ ...PHONE, viewport: { width, height: 844 } });

  for (const m of MARKED) {
    test(`${m.site} on a phone shows a mirror mark that has no room after a tap on the Move header`, async ({ page }) => {
      const { skip } = SITES.find(s => s.site === m.site)!;
      test.skip(Boolean(skip), skip);
      test.setTimeout(180_000);
      await m.open(page);
      await showPosition(page, width, m.moves);
      const closed = await readMarks(page), { short } = await readTable(tableBox(page));
      expect(closed.marked, "the position has a row with a mark").toBeGreaterThan(0);
      expect(closed.shown, "no mark has room").toBe(0);
      const head = tableBox(page).locator("[data-move-head] button");
      await expect(head).toHaveAttribute("aria-expanded", "false");
      await expect(head).toHaveAttribute("title", short ? /^Show the (moves|edges) in full$/ : /^Show the (moves|edges) with their marks ⇅$/);
      await head.tap();
      await expect(head).toHaveAttribute("aria-expanded", "true");
      expect(await readMarks(page), "open").toEqual({ marked: closed.marked, shown: closed.marked, problems: [] });
      // The row can be under the ones that the table's box shows (Cyanotype's is the eighth): a scroll down brings it,
      // and the mark is then whole in view with no scroll to the side
      const mark = tableBox(page).locator("[data-name] + *").first();
      await mark.evaluate(el => {
        const row = el.closest("tr")!, box = el.closest("table")!.parentElement!;
        box.scrollTop = row.offsetTop - box.clientHeight / 2;
      });
      expect(await tableBox(page).evaluate(box => box.scrollLeft)).toBe(0);
      await expect(mark).toBeInViewport({ ratio: 1 });
      await head.tap();
      await expect(head).toHaveAttribute("aria-expanded", "false");
      expect(await readMarks(page), "closed again").toEqual(closed);
      // By the keyboard, one button opens and closes the column, so it keeps the focus
      await head.focus();
      await page.keyboard.press("Enter");
      await expect(head).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Enter");
      await expect(head).toHaveAttribute("aria-expanded", "false");
      await expect(head).toBeFocused();
    });
  }
});

for (const width of [320, 390]) {
  test(`Hedge School at ${width} pixels keeps the start of the area map's reading`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 844 });
    await openReviewFile(page, HEDGE_SCHOOL_REVIEW, { engine: { on: false }, consent: { games: "denied" },
      display: { areaMap: { review: true, board: true }, mapStyle: "ownership" } });
    await showPosition(page, width, 0);
    // The mouse on Q10, a point with no number of the engine's on its edges: its column is the 16th, its row the 10th
    const board = page.locator("svg[aria-label='Enclosure board']");
    await board.scrollIntoViewIfNeeded();
    const at = await board.evaluate((svg: SVGSVGElement) => {
      const p = new DOMPoint(15, 9).matrixTransform(svg.getScreenCTM()!);
      return { x: p.x, y: p.y };
    });
    await page.mouse.move(at.x, at.y);
    const line = page.locator(".map-legend");
    await expect(line).toHaveText(/^\s*Q10 · /);
    const read = await line.evaluate(el => {
      const box = el.getBoundingClientRect(), span = el.firstElementChild!, range = document.createRange();
      range.setStart(span.firstChild!, 0);
      range.setEnd(span.firstChild!, 1);
      const first = range.getBoundingClientRect();
      return { startCut: Math.max(0, box.left - first.left), endCut: Math.max(0, span.getBoundingClientRect().right - box.right),
               tooLong: span.scrollWidth > span.clientWidth, end: getComputedStyle(span).textOverflow };
    });
    expect(read, "the first letter is in the line's box, and the end has the ellipsis")
      .toEqual({ startCut: 0, endCut: 0, tooLong: true, end: "ellipsis" });
  });
}
