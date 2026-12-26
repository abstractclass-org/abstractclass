// Below the layout test's 360 pixels: pages that were wider than a 320-pixel window, each on every site that has it.
// Each case checks that neither the page nor the page area (#page, which scrolls with a mouse) scrolls sideways, and
// the header's cases check its label and its buttons too. The faults showed in Linux's font, DejaVu Sans, which is wider
// than Windows' Segoe UI: run them with HS_TEST_FONTS on Windows (page-log.ts). The Tests workflow draws them in DejaVu
// Sans by itself.
//   - The board editor: the position's field kept its default width of 20 characters as its least width, which made
//     the panel wider than the window (each site's editor page, the field's `w-0`).
//   - The Notices page: a library's URL in its copyright line could not break (packages/site, LibraryNotices.svelte).
//   - The header: in the early edition, in DejaVu Sans, the row did not fit 320 pixels with "Early Access" on Hedge
//     School and Cyanotype, and pushed the theme button out of the window (packages/site, SiteName.svelte).
//   - A player's long name with no space: the import page, a shared review's arrival and the Review tab's list of games
//     were as wide as the name, and it ran out of the question before a delete (packages/import, ToolChoice.svelte, and
//     packages/review, SharedIntro.svelte and GameList.svelte). These cases fail in Segoe UI too.
//   - A refusal that quotes a long word: each page's line was as wide as the word, or the word ran out of its box
//     (the class `error-quote` of packages/site, site.css). So was the import page's refusal of a game with other rules
//     (packages/import, ToolChoice.svelte), and the board editor's of a position (packages/review,
//     EditorPosition.svelte). These cases fail in Segoe UI too. A partner's own message has its case in
//     load-failure.spec.ts, which runs on the partners' test builds of Cyanotype and Mistak.
// Run: npx playwright test tests/narrow.spec.ts (the previews running first).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { newMenu } from "./keep-board.ts";
import { answeredAndOff, keepBefore } from "./keep-before.ts";
import { keptRows, openKeptGames } from "./kept-game.ts";
import { CYANOTYPE, LITE, toolLink } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, atMistak, keepEngineOff } from "./mistak-review.ts";
import { openKeptReview, servePartner } from "./partner-page.ts";
import { loadReviewFile } from "./review-file.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";
import { encodeShare } from "../src/lib/game/share.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { encodeShare as encodeCyanotype } from "../../cyanotype/src/lib/game/share.ts";
import { parseRecord as parseCyanotype } from "../../cyanotype/src/lib/game/record.ts";
import { encodeShare as encodeMistak } from "../../mistak/src/lib/game/share.ts";
import { parseRecord as parseMistak } from "../../mistak/src/lib/game/record.ts";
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
  } else await page.goto(at(path));
  if (path.startsWith("/editor")) {
    const field = page.locator("#position-text");
    await expect(field).toBeVisible({ timeout: 120_000 });
    // Cyanotype's and Mistak's fields are in the prerendered page, empty, and the page's code writes the position there
    // as it starts. A fill at that moment leaves its text behind the position.
    await expect(field).toHaveValue(/\S/, { timeout: 120_000 });
  }
}

/** Waits until every font face that the page asked for has loaded and the layout has followed. The position's
 *  monospaced font (Fira Code) comes after the field shows, and makes the field's default width a sixth wider. */
async function settled(page: Page) {
  await page.waitForFunction(() => document.fonts.status === "loaded");
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** The page's and the page area's sideways scroll, each with what passes its right edge furthest (the elements, then
 *  the text runs, outside any box that clips them): empty when neither scrolls sideways. */
async function scrollsSideways(page: Page): Promise<string[]> {
  await settled(page);
  return page.evaluate(() => {
    const root = document.documentElement, area = document.getElementById("page");
    const name = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}.${[...e.classList].slice(0, 4).join(".")}`;
    /** Whether a box between `e` and the page's scroller clips `e` sideways (`e` itself too, with `self`). */
    const clipped = (e: Element, self: boolean) => {
      for (let a = self ? e : e.parentElement; a && a !== root && a !== area; a = a.parentElement)
        if (getComputedStyle(a).overflowX !== "visible") return true;
      return false;
    };
    /** The text runs past the edge in an element that ends inside it, as a long word in a paragraph: the first 3. */
    const texts = (scroller: HTMLElement, edge: number) => {
      const found: string[] = [], walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n && found.length < 3; n = walker.nextNode()) {
        const range = document.createRange(), parent = n.parentElement!;
        range.selectNodeContents(n);
        const right = Math.max(...[...range.getClientRects()].map(r => r.right));
        if (right > edge + 0.5 && parent.getBoundingClientRect().right <= edge + 0.5 && !clipped(parent, true))
          found.push(`text in ${name(parent)} to ${right.toFixed(1)} "${(n.textContent ?? "").trim().slice(0, 60)}"`);
      }
      return found;
    };
    const past = (scroller: HTMLElement, edge: number) => [...scroller.querySelectorAll("*")]
      .map(e => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ e, r }) => r.width > 0 && r.right > edge + 0.5 && !clipped(e, false))
      .sort((a, b) => b.r.right - a.r.right).slice(0, 3)
      .map(({ e, r }) => `${name(e)} to ${r.right.toFixed(1)} "${(e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}"`)
      .concat(texts(scroller, edge)).join("; ");
    const out: string[] = [];
    if (root.scrollWidth > root.clientWidth + 1)
      out.push(`the page: ${root.scrollWidth} in ${root.clientWidth}; ${past(root, root.clientWidth)}`);
    if (area && area.scrollWidth > area.clientWidth + 1)
      out.push(`the page area: ${area.scrollWidth} in ${area.clientWidth}; ` +
               past(area, area.getBoundingClientRect().left + area.clientLeft + area.clientWidth));
    return out;
  });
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

// The header: in DejaVu Sans at 320 pixels the row does not fit with "Early Access" on Hedge School and Cyanotype, and
// the label shows "EA". Mistak's row fits. At 280 pixels Hedge School's has no room for "EA" either, and the label
// shows nothing. At 390 pixels "Early Access" fits everywhere (decisions/product.md gives each row's need). The home
// page's widths follow each other with no reload, so the form also changes with the window, narrower and wider.
for (const s of SITES) for (const touch of [false, true]) {
  test.describe(`${s.site}'s header ${touch ? "with touch" : "with a mouse"}`, () => {
    test.use({ hasTouch: touch });
    test("keeps its items in a narrow window", async ({ page }) => {
      test.skip(s.skip !== "", s.skip);
      await s.engineOff(page);
      await setWidth(page, 390);
      await open(page, s, "/");
      await expectHeader(page, "Early Access", "/ at 390 pixels");
      // With touch, the document's scroll bar takes 15 pixels from the header here, as no phone's does: the narrowest
      // width is for the mouse's frame, where the header is as wide as the window.
      if (!touch) {
        await setWidth(page, 280);
        await expectHeader(page, inDejaVu(s.at280), "/ at 280 pixels");
      }
      await setWidth(page, 320);
      for (const path of s.paths) {
        if (path !== "/") await open(page, s, path);
        await expectHeader(page, inDejaVu(s.at320), `${path} at 320 pixels`);
        expect.soft(await scrollsSideways(page), `${path} at 320 pixels`).toEqual([]);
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
