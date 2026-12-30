// The layout test (CLAUDE.md, "How to work"): each page at every window width from 360 to 1,920 pixels, by steps of
// 10, at three heights (860: where the review's board is as wide as its column allows, and its move list was cut),
// with the browser's scroll bars shown (playwright.config.ts). At each size:
//   - the page does not scroll sideways;
//   - no area that clips or scrolls hides its content sideways (its content is no wider than its inside), but text cut
//     with an ellipsis or a fade at its end, which shows that it is cut (the analysis table's moves), what no one sees (hidden for screen readers alone, or unseen, as the
//     players' row's twin cards), a code block, which scrolls sideways on purpose, a text field, which scrolls its
//     text by design (the board editor's position), and a moving gleam that its bar clips (Lichess's bar-glider);
//   - the header is one row, each child of the header stays inside the header's content box, and the header keeps its
//     height (--site-header).
// The review shows a game of HedgeFund against itself, reviewed (tests/fixtures/hedgefund-review.json, made by
// scripts/test-fixture.mjs), in each display, then while the engine's network loads, the Review tab with that game
// kept, and Practice a game in progress from it. A second review case shows that game at its end with the gauge in
// place of the win bar, and one case each does so on Cyanotype and on Mistak, at the position where that site's
// players' cards are widest. The import page shows the choice for a userscript's game, with the notice to update the
// userscript. Three tests check that the monospaced font draws no ligatures, on Hedge School, on Cyanotype
// (CYANOTYPE_BASE_URL) and on Mistak (MISTAK_BASE_URL). Five sweep Cyanotype's home page, Notices page,
// How a review works, page for developers and tools page. Seven sweep Mistak's home page, About page, Notation page,
// Notices page, How a review works, tools page and its board lab.
// One walks Mistak's board with the keys. Four sweep Mistak's Review tab and import page, and one checks where that
// page leads. One sweeps Mistak's review while the engine's network loads, once it has loaded, and with its Analysis
// tab. One sweeps its Analysis board in the same two states of the network, and one its board editor with a position
// that no game reaches. One sweeps Mistak's threat, on a review snapshot and on the Analysis board. Three check the
// site's menu open on a narrow window, on each site. Three check the Support Us dialog, on each site, in a wide window
// and on a phone. Six check the header's "Early Access" link, on each site in each
// theme. Two check Cyanotype's Practice (CYANOTYPE_BASE_URL): its page, and a game in progress when the site has its
// practice bot. Two check Mistak's in the same way, its game with a piece chosen in the reserve. Five check that a
// practice game's one column (on each site) and a review's (on Hedge School and Cyanotype) agree with themselves between
// 799 and 800 pixels wide. Two check Cyanotype's import page: the choice for a tool's game, and a record that
// the engine refuses. One checks Cyanotype's board with the player's notes, at design 06's sizes. One checks
// Openings (design 32) on the test book, with the book's table, where the build has it (edition.ts, OPENINGS), while
// the engine's network loads and once it has loaded. One checks that the sentence under the book's table keeps the
// move list in place, on Openings and the Analysis board (the review's book table test checks the review). Every
// page's sweep checks the header's row, with Openings' fourth tab where the build has it. A last test checks the step
// bar on a phone, on the review, the Analysis board, Openings and Practice. Run: npm run test:layout (the site running
// first).
import type { Browser, LaunchOptions } from "@playwright/test";
import { expect, test, type Locator, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import { ONE_COLUMN } from "../../../packages/review/src/oneColumn.ts";
import { keepAll, keepBefore } from "./keep-before.ts";
import { expectNumbersInCards } from "./card-numbers.ts";
import { EARLIER_REVIEWED, earlierReview, loadReviewFile, openReviewFile, type ReviewFileInput } from "./review-file.ts";
import { BAD_TRY, FIRST_EDGE_RIGHT, GOOD_TRY, TRIES, card, cardIs, learnFile, openLearn, playEdges } from "./learn-review.ts";
import * as cyanotypeLearn from "./cyanotype-learn-review.ts";
import { BOARD_AT_KEY as MISTAK_BOARD_AT_KEY, CONSENT_KEY as MISTAK_CONSENT_KEY, DISPLAY_KEY as MISTAK_DISPLAY_KEY,
  ENGINE_KEY as MISTAK_ENGINE_KEY, PRACTICE_DISPLAY_KEY as MISTAK_PRACTICE_DISPLAY_KEY } from "../../mistak/src/lib/site.ts";
import { boardLink as mistakBoardLink } from "../../mistak/src/lib/game/board.ts";
import { boardOfLine } from "../../../packages/analysis/src/kept.ts";
import { START_5, keepPractice, practiceGameOn, reservePiece, square } from "./mistak-practice.ts";
import { expectNoSearch as expectNoMistakSearch, openMistakReview, threatNote, threatTriangles, withStoredThreat }
  from "./mistak-review.ts";
import { REFUSED, SPREAD_BOARD, STORED, expectNoSearch, loadStoredFile, noReview, reviewStoredFile, storeReview,
         testRecord, toolLink, wholeReview } from "./cyanotype-review.ts";
import { analysisAt, drawEach } from "./cyanotype-notes.ts";
import { openPuzzlesPage } from "./learn-page.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { toMove } from "./move-header.ts";
import { sidewaysScroll, type Problem } from "./sideways-scroll.ts";
import { openSupport } from "./support-dialog.ts";
import { NETWORK_WORDS, headerLine, holdNetworks } from "./network-hold.ts";
import { CONSENT_KEY, DISPLAY_KEY, ENGINE_KEY, PRACTICE_GAME_KEY } from "../src/lib/keys.ts";
import { CONSENT_KEY as CYANOTYPE_CONSENT_KEY, PRACTICE_GAME_KEY as CYANOTYPE_GAME_KEY } from "../../cyanotype/src/lib/site.ts";

/** Every 10 pixels, and the first width of each of the header's rows that is not on a step: 1,024, where Hedge
 *  School's links show. Each row is tightest at its first width, since the room grows with the window. */
const WIDTHS = [...Array.from({ length: (1920 - 360) / 10 + 1 }, (_, k) => 360 + 10 * k), 1024].sort((a, b) => a - b);
const HEIGHTS = [700, 860, 1000];
const FIXTURE = "tests/fixtures/hedgefund-review.json";
/** The fixture's game record. */
const fixtureRecord = () => JSON.parse(readFileSync(FIXTURE, "utf8")).record as string;

/** A problem, with the window's size where it showed. */
interface ProblemAt extends Problem { width: number; height: number }
/** A page's own rules, checked at each size besides the rules of `problems()`: what breaks them, as text. */
type OwnRules = (page: Page) => Promise<string[]>;

/** What breaks the rules at the page's current size: empty when nothing does. The first rule, no sideways scroll, is
 *  sidewaysScroll's, whose detail names what is too wide. */
async function problems(page: Page): Promise<Problem[]> {
  return [...await page.evaluate(sidewaysScroll), ...await page.evaluate(() => {
    const out: Problem[] = [];
    const name = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}.${[...e.classList].slice(0, 4).join(".")}`;
    for (const e of document.querySelectorAll("body *")) {
      if (!(e instanceof HTMLElement) || !e.offsetParent && getComputedStyle(e).position !== "fixed") continue;
      const s = getComputedStyle(e);
      if (!/auto|scroll|hidden|clip/.test(s.overflowX) || e.clientWidth <= 1) continue;
      if (s.textOverflow === "ellipsis" || s.maskImage !== "none" || e.classList.contains("sr-only") || s.visibility === "hidden") continue;
      if (["PRE", "INPUT", "TEXTAREA"].includes(e.tagName)) continue;
      if (["::before", "::after"].some(p => getComputedStyle(e, p).animationName !== "none")) continue;
      if (e.scrollWidth > e.clientWidth + 1) out.push({ problem: `${name(e)} hides ${e.scrollWidth - e.clientWidth} pixels sideways (${e.scrollWidth} in ${e.clientWidth})` });
    }
    const header = document.querySelector("header");
    if (header) {
      const shown = [...header.children].filter(c => (c as HTMLElement).offsetWidth > 0).map(c => ({ c, r: c.getBoundingClientRect() }));
      const tops = shown.map(({ r }) => Math.round(r.top));
      if (Math.max(...tops) - Math.min(...tops) > 20) out.push({ problem: "the header takes more than one row" });
      // The header's row does not wrap (SiteFrame.svelte), so a row that does not fit pushes its last child into the
      // header's padding and past the window's edge, where nothing clips it and the page does not scroll sideways
      // (abscls-8tl1.89: Cyanotype's theme menu at 640 and 650 pixels). The header has no side borders.
      const s = getComputedStyle(header), box = header.getBoundingClientRect();
      const left = box.left + parseFloat(s.paddingLeft), right = box.right - parseFloat(s.paddingRight);
      for (const { c, r } of shown) if (r.left < left - 0.5 || r.right > right + 0.5)
        out.push({ problem: `the header's child ${name(c)} leaves its content box ` +
                            `(${r.left.toFixed(1)} to ${r.right.toFixed(1)} in ${left.toFixed(1)} to ${right.toFixed(1)})` });
      // The header keeps its height, --site-header (site.css), from which pages size their boards. A row that is short
      // of room can keep its children in one row and in the box, and still grow: a nav wraps, or a name goes onto a
      // second line (abscls-s36t, in DejaVu Sans, CI's Linux font). The tolerance takes subpixel rounding only.
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;visibility:hidden;height:var(--site-header)";
      document.body.append(probe);
      const want = probe.getBoundingClientRect().height;
      probe.remove();
      if (Math.abs(box.height - want) > 0.5) {
        const tallest = shown.reduce((a, b) => (b.r.height > a.r.height ? b : a));
        out.push({ problem: `the header is ${box.height.toFixed(1)} pixels high, not --site-header's ${want.toFixed(1)} ` +
                            `(its tallest child: ${name(tallest.c)}, ${tallest.r.height.toFixed(1)})` });
      }
    }
    // A player's card in the row above the board (PlayerCard.svelte) holds its text. Nothing clips a card, so a text
    // wider than its card runs under the bar or into the other player's card. Two such faults: Tak's reserve, "30
    // stones, 1 capstone", at 320 and 390 pixels (abscls-shfz.18.22), and Hedge School's "5,492 points · 156 area" in
    // DejaVu Sans, 182 pixels in 166 at 490 pixels, in the case "layout of the area map's note in a review snapshot"
    // (abscls-hy5yu). The rule checks every card on the three sites. A card's numbers stay on one line, and go into a
    // column where the row is narrower than PlayerCard's widths, which are in the font's digits. A card's text in
    // place of the second number (data-card-text: Tak's reserve on Mistak) breaks where its text lets it (TEXT_BREAKS).
    for (const card of document.querySelectorAll<HTMLElement>("[data-player-card]"))
      if (card.offsetWidth > 0 && card.scrollWidth > card.clientWidth + 1)
        out.push({ problem: `a player's card runs ${card.scrollWidth - card.clientWidth} pixels past its box ` +
                            `(${card.scrollWidth} in ${card.clientWidth}): ${card.textContent?.replace(/\s+/g, " ").trim()}` });
    return out;
  })];
}

/** The problems found, one line for each kind (its text without its numbers), with the sizes where it shows: the
 *  widths in runs, at each height. A kind's detail comes once, under its line, from the first size where it shows. */
function report(label: string, found: ProblemAt[]): string {
  const kinds = new Map<string, { example: string; detail?: string; at: Map<number, number[]> }>();
  for (const f of found) {
    const kind = f.problem.replace(/\d+/g, "N");
    const k = kinds.get(kind) ?? { example: f.problem, detail: f.detail, at: new Map<number, number[]>() };
    k.at.set(f.height, [...(k.at.get(f.height) ?? []), f.width]);
    kinds.set(kind, k);
  }
  const runs = (ws: number[]) => [...new Set(ws)].sort((a, b) => a - b)
    .reduce<number[][]>((out, w) => (out.at(-1) && w - out.at(-1)!.at(-1)! <= 10 ? out.at(-1)!.push(w) : out.push([w]), out), [])
    .map(r => (r.length > 1 ? `${r[0]} to ${r.at(-1)}` : `${r[0]}`)).join(", ");
  return [...kinds.values()].map(k => `${label}: ${k.example}, at widths ${[...k.at].map(([h, ws]) => `${runs(ws)} (height ${h})`).join("; ")}` +
    (k.detail ? `\n${k.detail}` : "")).join("\n");
}

/** Two frames, for the layout and what the page measures after it (the review's side columns, ResizeObserver). */
const settle = (page: Page) => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))));

/** The rules' problems and the page's own (`own`), at the page's current size. */
async function allProblems(page: Page, own?: OwnRules): Promise<Problem[]> {
  return [...await problems(page), ...(await own?.(page) ?? []).map(problem => ({ problem }))];
}

/** Sweeps the page at every size: the report of what broke the rules, empty when nothing did. `ownRules`: the page's
 *  own rules, checked at each size too. `heights`: the heights of the sweep, HEIGHTS by default. `byDesign`: whether a
 *  problem is the page's by design at the size where it shows, measured there: the report leaves it out. The
 *  candidates' box of the review's table scrolls sideways by design on every page (candidatesScroll). */
async function sweep(page: Page, label: string, ownRules?: OwnRules, heights = HEIGHTS,
                     byDesign?: (page: Page, problem: string) => Promise<boolean>): Promise<string> {
  // The browser must show scroll bars: without them, the sweep misses the room that they take.
  const bar = await page.evaluate(() => {
    const d = document.createElement("div");
    d.style.cssText = "position:absolute;width:100px;height:100px;overflow:scroll;visibility:hidden";
    document.body.append(d);
    const w = d.offsetWidth - d.clientWidth;
    d.remove();
    return w;
  });
  expect(bar, "the browser shows scroll bars").toBeGreaterThan(0);
  const found: ProblemAt[] = [];
  for (const height of heights) for (const width of WIDTHS) {
    await page.setViewportSize({ width, height });
    await settle(page);
    for (const p of await allProblems(page, ownRules))
      if (!await byDesign?.(page, p.problem) && !await candidatesScroll(page, p.problem)) found.push({ width, height, ...p });
  }
  return found.length ? report(label, found) : "";
}

/** A sweep's `byDesign` rule for a box that scrolls sideways by design, `box` being its name in a problem: at each
 *  size, the box is narrower than the least width that `leastOf` measures there (NaN where the box must not scroll),
 *  and its content is no wider. Each size where the box scrolls goes into `scrolled`, for the case's annotation. */
const scrollsByDesign = (box: RegExp, leastOf: (page: Page) => Promise<number>, scrolled: string[]) =>
  async (page: Page, problem: string) => {
    const hides = new RegExp(`^${box.source} hides \\d+ pixels sideways \\((\\d+) in (\\d+)\\)$`).exec(problem);
    if (!hides) return false;
    const least = await leastOf(page);
    const scrolls = Number(hides[2]) < least && Number(hides[1]) <= Math.ceil(least);
    if (scrolls) scrolled.push(`${page.viewportSize()!.width}x${page.viewportSize()!.height}`);
    return scrolls;
  };

/** The candidates' box (ReviewView.svelte) and its table's least width, which the view measures: the Move column's
 *  header with its mark beside the other columns' widest texts (measureColumns, design 06, item 12). Where the box is
 *  narrower, the table keeps that width and the box scrolls sideways, on every site. */
const CANDIDATES_BOX = /div\.@container\/candidates\S*/;
const candidatesLeast = (page: Page) => page.locator("div[class*='@container/candidates'] table").filter({ visible: true }).first()
  .evaluate(table => parseFloat(getComputedStyle(table).minWidth) || 0);
const candidatesScroll = scrollsByDesign(CANDIDATES_BOX, candidatesLeast, []);

/** The two players' cards (`cards`, the ones that show) at each size, as a page's own rule: both show. The card rule of
 *  problems() passes over a card that is hidden, so a case about the cards needs this rule too. */
const bothCards = (cards: Locator): OwnRules => async () => {
  const shown = await cards.count();
  return shown === 2 ? [] : [`${shown} of the two players' cards show`];
};

/** The engine header's state at each size, as a page's own rule: its line (`line`, from headerLine) has the words
 *  while the network loads (`loads`), and only then. A line that the page hides or removes is a problem at that size:
 *  the rule does not wait for it. A second line is a problem too. It reads the line in one call with no time limit of
 *  its own: a loaded machine can hold the browser and the test still for seconds. */
const headerSays = (line: Locator, loads: boolean): OwnRules => async () => {
  const [text, ...more] = await line.allTextContents();
  if (text === undefined) return ["the engine header's line is hidden or gone"];
  if (more.length) return [`the page shows ${1 + more.length} lines of the engine header`];
  if (text.includes(NETWORK_WORDS) === loads) return [];
  return [loads ? "the engine header does not say that the network loads"
    : "the engine header still says that the network loads"];
};

/** Sweeps the page `name` in both states of its engine header: while the network loads, which the case holds
 *  (holdNetworks), then once `release` has let the network's files go and the network has loaded. The two reports. */
async function sweepBothStates(page: Page, name: string, release: () => void): Promise<string[]> {
  const line = await headerLine(page);
  await expect(line).toContainText(NETWORK_WORDS);
  const loading = await sweep(page, `${name}, while the network loads`, headerSays(line, true));
  release();
  await expect(line).not.toContainText(NETWORK_WORDS, { timeout: 120_000 });
  return [loading, await sweep(page, `${name}, the network loaded`, headerSays(line, false))];
}

/** Loads a review file in the Review tab, the fixture's by default, which opens its review, with the settings that the
 *  case keeps already. The case waits for the review in its own way. */
const reviewedGame = (page: Page, file: ReviewFileInput = FIXTURE) => openReviewFile(page, file, { ready: false });

for (const path of ["/", "/about", "/privacy", "/notices", "/notation", "/developers", "/tools", "/editor", "/practice",
                    "/how-reviews-work"]) {
  test(`layout of ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await sweep(page, path)).toBe("");
  });
}

// The Analysis board, new: the empty board, in both states of the engine header, as in the case "layout of /openings".
// The engine is on, as a new visitor has it, so the position's search runs once the network has loaded.
test("layout of /analysis", async ({ page }) => {
  const release = await holdNetworks(page);
  await page.goto("/analysis");
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  const reports = await sweepBothStates(page, "/analysis", release);
  expect(reports.filter(Boolean).join("\n")).toBe("");
});

/** The monospaced font's ligature settings on the page: the font-mono utility's (a probe's), the elements in Fira Code
 *  (texts and fields) whose settings differ from it, and the probe's width in em a character. */
function monoSettings(page: Page) {
  return page.evaluate(() => {
    const name = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}.${[...e.classList].slice(0, 4).join(".")}`;
    const text = "k3x9q ?? => !=", probe = document.createElement("span");
    probe.textContent = text;
    probe.className = "font-mono";
    document.body.append(probe);
    const s = getComputedStyle(probe), utility = s.fontFeatureSettings;
    const emPerCharacter = probe.getBoundingClientRect().width / parseFloat(s.fontSize) / text.length;
    probe.remove();
    const differing = [...document.querySelectorAll("body *")].filter(e => {
      const t = getComputedStyle(e);
      return /Fira Code/.test(t.fontFamily) && t.fontFeatureSettings !== utility;
    });
    return { utility, differing: differing.map(name), emPerCharacter };
  });
}

// The monospaced font draws no ligatures (design 06, item 11), on each site: a record's text shows as it is, and the
// columns keep their width of 0.6 em a character. Fira Code's ligatures keep that width, so the settings show them,
// not the width. The pages: each site's Notation page and editor, whose position field is in Fira Code.
// Cyanotype's test runs when CYANOTYPE_BASE_URL gives its running preview, and Mistak's when MISTAK_BASE_URL gives its
// (in CI, playwright.config.ts requires both).
const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;
const MISTAK = process.env.MISTAK_BASE_URL;
/** Why a case of a site skips: no address of its preview. Hedge School's preview is always there (BASE_URL). */
const NO_PREVIEW: Record<string, string> = {
  "Cyanotype": "CYANOTYPE_BASE_URL gives no Cyanotype preview", "Mistak": "MISTAK_BASE_URL gives no Mistak preview",
};
for (const [site, urls] of Object.entries({
  "Hedge School": ["/notation", "/editor"],
  "Cyanotype": CYANOTYPE ? [new URL("/notation", CYANOTYPE).href, new URL("/editor", CYANOTYPE).href] : [],
  "Mistak": MISTAK ? [new URL("/notation", MISTAK).href, new URL("/editor", MISTAK).href] : [],
})) {
  test(`the monospaced font draws no ligatures on ${site}`, async ({ page }) => {
    test.skip(!urls.length, NO_PREVIEW[site]);
    for (const url of urls) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      const { utility, differing, emPerCharacter } = await monoSettings(page);
      expect(utility.split(", ").sort(), url).toEqual(['"calt" 0', '"liga" 0']);
      expect(differing, `${url}: Fira Code with other ligature settings`).toEqual([]);
      expect(emPerCharacter, url).toBeCloseTo(0.6, 2);
    }
  });
}

// Cyanotype's home page, Notices page, How a review works, page for developers and tools page (its design 33), when
// CYANOTYPE_BASE_URL gives its preview. The home page: the invitation, the board's scene from a reviewed game, and the
// ways in. The Notices page: the engine's terms and the licences, with their texts in code blocks, which scroll
// sideways on purpose. How a review works: its table of bands and its formulas in code blocks. For developers: its
// code blocks too. The tools page: as Mistak's. Each sweep checks the header's row, with the site's menu closed below
// 900 pixels.
for (const [name, path] of [["home page", "/"], ["Notices page", "/notices"],
                            ["How a review works", "/how-reviews-work"], ["page for developers", "/developers"],
                            ["tools page", "/tools"]]) {
  test(`layout of Cyanotype's ${name}`, async ({ page }) => {
    test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    await page.goto(new URL(path, CYANOTYPE).href);
    await page.waitForLoadState("networkidle");
    expect(await sweep(page, `Cyanotype's ${path}`)).toBe("");
  });
}

// The home page's list of ways in, in columns, and the cards of Puzzles' themes: in each item, each text starts right
// under the one above it. The item is a grid, stretched to its row's height, and without content-start it shared the
// rest of that height between its lines: the text of a shorter item then started lower than its neighbours', by 10 to
// 20 pixels in the home lists. The distance is from the last line of the text above, because a title can take two lines.
// Mistak's list has the same class and no case here.
const homeList = (home: string) => async (page: Page) => {
  await page.goto(home);
  return page.getByRole("region", { name: "Or start from a game of your own" }).getByRole("listitem");
};
const themeCards = async (page: Page) => {
  await openPuzzlesPage(page);
  await page.getByRole("button", { name: "Themes", exact: true }).click();
  const themes = page.locator("section", { has: page.getByRole("heading", { name: "Puzzle themes" }) });
  return themes.getByRole("button");
};
for (const { list, open, widths } of [
  { list: "Hedge School's home list", open: homeList("/"), widths: [768, 800, 900, 1024, 1280] },
  { list: "Cyanotype's home list", open: CYANOTYPE ? homeList(CYANOTYPE) : null, widths: [768, 800, 900, 1024, 1280] },
  { list: "Puzzles' theme cards", open: themeCards, widths: [900, 1024, 1100, 1280, 1920] },
]) {
  test(`each text of ${list} starts right under its title`, async ({ page }) => {
    test.skip(!open, NO_PREVIEW["Cyanotype"]);
    await page.setViewportSize({ width: widths[0], height: 900 });
    const items = await open!(page);
    await expect(items.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    let mostSpare = 0;
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const read = await items.evaluateAll(all => all.map(item => {
        const texts = [...item.children].map(e => {
          const range = document.createRange();
          range.selectNodeContents(e);
          return [...range.getClientRects()];
        });
        const box = item.getBoundingClientRect(), style = getComputedStyle(item);
        const inside = box.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom);
        return { top: box.top, under: texts.slice(1).map((text, k) => text[0].top - texts[k].at(-1)!.bottom),
                 spare: inside - texts.at(-1)!.at(-1)!.bottom };
      }));
      expect(new Set(read.map(r => r.top)).size, `${width} px: the rows of the list`).toBeLessThan(read.length);
      const least = read[0].under.map((_, k) => Math.min(...read.map(r => r.under[k])));
      const low = read.map(r => r.under.map((under, k) => Math.round(under - least[k])));
      expect(low, `${width} px: how far each text stands too low`).toEqual(read.map(r => r.under.map(() => 0)));
      mostSpare = Math.max(mostSpare, ...read.map(r => r.spare));
    }
    // An item shorter than its row by a line or more: with items of equal heights, the case would check nothing
    expect(mostSpare, "the room under the shortest item's text").toBeGreaterThan(18);
  });
}

// Mistak's pages (its design 34), when MISTAK_BASE_URL gives its preview: its frame and its texts, until its engine
// comes. The home page: the invitation and the logo. The About page: its texts and lists. The Notation page: its
// examples in code blocks, which scroll sideways on purpose, and its tables. The Notices page: the licences, with
// their texts in code blocks. How a review works: its table of bands and its formulas in code blocks. The tools page:
// the bookmarklet's button in its step, and the steps for Tampermonkey. The board lab:
// a game of 8x8 with a stack past the bars and a long TPS. Each sweep checks the header's row, with the site's menu
// closed below 900 pixels.
for (const [name, path] of [["home page", "/"], ["About page", "/about"], ["Notation page", "/notation"],
                            ["Notices page", "/notices"], ["How a review works", "/how-reviews-work"],
                            ["tools page", "/tools"], ["board lab", "/lab/board?p=23"]]) {
  test(`layout of Mistak's ${name}`, async ({ page }) => {
    test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
    await page.goto(new URL(path, MISTAK).href);
    await page.waitForLoadState("networkidle");
    expect(await sweep(page, `Mistak's ${path}`)).toBe("");
  });
}

// The engine measure's page on each site (packages/measure, MeasurePage.svelte), before Start: its plan and its table of
// pool sizes. The table's box scrolls sideways by design where the table has no room, as in Linux's font at a phone's
// width, so that the page does not. Measured at each size: the box's content is its padding on the left and the table
// at its least width (min-content).
const measureTableLeast = (page: Page) => page.getByTestId("measure-pools").evaluate(table => {
  const t = table as HTMLElement, width = t.style.width;
  t.style.width = "min-content";
  const least = t.getBoundingClientRect().width;
  t.style.width = width;
  return least + parseFloat(getComputedStyle(t.parentElement!).paddingLeft);
});
for (const [site, base] of [["Hedge School", null], ["Cyanotype", CYANOTYPE], ["Mistak", MISTAK]] as const) {
  test(`layout of ${site}'s engine measure`, async ({ page }) => {
    test.skip(base === undefined, NO_PREVIEW[site]);
    await page.goto(base ? new URL("/lab/measure", base).href : "/lab/measure");
    await expect(page.getByTestId("measure-estimate")).toContainText("approximately", { timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    const scrolled: string[] = [];
    const tableScrolls = scrollsByDesign(/div\.mb-3\.-mx-4\.pl-4\.overflow-x-auto/, measureTableLeast, scrolled);
    expect(await sweep(page, `${site}'s /lab/measure`, undefined, HEIGHTS, tableScrolls)).toBe("");
    test.info().annotations.push({ type: "the table scrolls by design", description: scrolled.join(", ") || "nowhere" });
  });
}

// Mistak's board on its lab page (its design 34, "The board"): the keys walk its squares as the screen shows them, also
// on the turned board, and each square says its whole stack.
test("Mistak's board walks with the keys", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await page.goto(new URL("/lab/board", MISTAK).href);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Position").selectOption({ label: "6x6, stacks of 10 and 20" });
  const board = page.getByRole("grid");
  const cells = board.getByRole("gridcell");
  await expect(cells).toHaveCount(36);
  await expect(board.locator('[tabindex="0"]')).toHaveCount(1);
  await board.locator('[tabindex="0"]').focus();
  const focused = page.locator('[role="gridcell"]:focus');
  await expect(focused).toHaveAttribute("aria-label", /^a1: /);
  for (const key of ["ArrowUp", "ArrowUp", "ArrowRight", "ArrowRight"]) await page.keyboard.press(key);
  await expect(focused).toHaveAttribute("aria-label", "c3: White's capstone on a stack of 10. Under it, from the top: "
    + "2 of Black's flats, 2 of White's flats, 2 of Black's flats, White's flat, Black's flat, White's flat");
  // The height shows on the square with the keyboard's focus and on the one under the mouse, and on no other.
  const count = (square: number) => board.locator(`[data-square="${square}"] .count`);
  await expect(count(14)).toBeVisible(); // c3, with the focus
  await expect(count(21)).toBeHidden(); // d4
  // The line under the board has the whole stack of the square under the mouse, then of the one with the focus, and
  // the board keeps its place.
  const line = page.locator("[data-stack-line]");
  await board.locator('[data-square="21"]').hover();
  await expect(count(21)).toBeVisible();
  await expect(count(21)).toHaveText("20");
  await expect(line).toHaveText("d4, 20 pieces, from the top: B W W B B W | B W W B B W W B B W B W W B");
  await page.mouse.move(0, 0);
  await expect(count(21)).toBeHidden();
  await expect(line).toHaveText("c3, 10 pieces, from the top: WC B B W W B | B W B W");
  const place = await board.boundingBox();
  await page.keyboard.press("ArrowRight"); // d3 is empty
  await expect(line).toHaveText("");
  expect(await board.boundingBox()).toEqual(place);
  await page.keyboard.press("ArrowLeft");
  await page.getByLabel("Turn the board").check();
  await board.locator('[tabindex="0"]').focus();
  await expect(focused).toHaveAttribute("aria-label", /^c3: /);
  await page.keyboard.press("ArrowUp");
  await expect(focused).toHaveAttribute("aria-label", /^c2: /);
});

// Mistak's import (its design 34, item 10). The Review tab: its form, a record that the site refuses, with why under
// the box, and a record that it takes, with a long name and a long comment, which opens its review. The import page: a
// refusal. The records are written by hand for this test. The engine is off, so that a review searches nothing.
const MISTAK_TAKEN = `[Player1 "${"Ann".repeat(20)}"]\n[Player2 "Bob Example"]\n[Size "6"]\n[Komi "2"]\n[PlayTakID "123"]\n\n`
  + `1. a1 f6\n2. c3 {${"long".repeat(30)}} d4\n3. Sb2 Cc4 *\n`;
const MISTAK_REFUSED = MISTAK_TAKEN.replace('[Size "6"]', '[Size "8"]');
const mistakImport = (record: string) => new URL(`/import#${new URLSearchParams({ record })}`, MISTAK).href;
for (const [name, record, shows] of [["form", "", "Review your Tak game"], ["refusal", MISTAK_REFUSED, "a game of another size"],
                                     ["taken game", MISTAK_TAKEN, "View this game on playtak"]]) {
  test(`layout of Mistak's Review tab with its ${name}`, async ({ page }) => {
    test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
    await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
    await page.goto(new URL("/review", MISTAK).href);
    await page.waitForLoadState("networkidle");
    if (record) {
      await page.getByLabel("A link to a game, or a game record").fill(record);
      await page.getByRole("button", { name: "Review", exact: true }).click();
    }
    await expect(page.getByText(shows)).toBeVisible();
    expect(await sweep(page, `Mistak's Review tab, ${name}`)).toBe("");
  });
}
test("layout of Mistak's import page with its refusal", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await page.goto(mistakImport(MISTAK_REFUSED));
  await expect(page.getByRole("alert")).toContainText("a game of another size");
  expect(await sweep(page, "Mistak's import page, refusal")).toBe("");
});
test("Mistak's import page takes a game out of its address into its review, and alone leads to the tools page", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
  await page.goto(mistakImport(MISTAK_TAKEN));
  await page.waitForURL(url => url.pathname === "/review" && url.hash.startsWith("#game="));
  // The review reads the game with the engine's rules first: the wait of Mistak's review of a kept game
  // (mistak-review-address.spec.ts, reviewOpens).
  await expect(page.getByRole("link", { name: "View this game on playtak.com" })).toBeVisible({ timeout: 60_000 });
  expect(new URL(page.url()).hash).not.toContain("record");
  await page.goto("about:blank");
  await page.goto(new URL("/import", MISTAK).href);
  await page.waitForURL(url => url.pathname === "/tools");
  await expect(page.getByRole("heading", { name: "Bring your games from playtak.com" })).toBeVisible();
});

// Mistak's review and Analysis board (its design 34, "The review"), when MISTAK_BASE_URL gives its preview. The review:
// the 5x5 test game of 15 plies, reviewed with the engine's test network on the CPU and exported from the Export menu
// as a review file (tests/fixtures/mistak-review.json), with a variation of two plies that starts in the middle of a
// row, at Black's ply 14: the move list's rows of two plies, and the row that starts with "7...". The engine is off,
// so the page shows the stored results: the win bar in three parts, and the candidates' table with its Wins and Draw
// columns. The game has playtak's number here, so the links to playtak and to PTN Ninja share a line, which wraps on a
// phone and in the narrow panel of a wide window. It has no result, so the line on playtak's moves is under them. In
// one column, the sweep goes again with the panel's Analysis tab open. The Analysis board: the empty 5x5 board, the
// engine off. Each sweep checks the header's row, with its Review and Analysis tabs.
// The engine header has two states (design 06, item 7), as in the case "layout of /openings". So the review's case and
// the Analysis board's sweep every size while the network's file is held and the header says that the network loads,
// then again once the network has loaded.
const MISTAK_REVIEW = "tests/fixtures/mistak-review.json";
test("layout of Mistak's review", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
  const release = await holdNetworks(page);
  await page.goto(new URL("/review", MISTAK).href);
  const stored = JSON.parse(readFileSync(MISTAK_REVIEW, "utf8"));
  const numbered = { ...stored, record: stored.record.replace("\n\n", '\n[PlayTakID "123"]\n\n') };
  await loadReviewFile(page, { name: "review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(numbered)) });
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  // The flat bar, the only element with this title here: the gauge, which shares it, shows with its own display setting
  await expect(page.locator('div[title^="Win chance"]')).toHaveAttribute("title", / · Draw \d/);
  const line = await headerLine(page);
  await expect(line).toContainText(NETWORK_WORDS);
  const reports = [await sweep(page, "Mistak's review, while the network loads", headerSays(line, true))];
  release();
  await expect(line).not.toContainText(NETWORK_WORDS, { timeout: 120_000 });
  const links = ["View this game on playtak.com", "Open in PTN Ninja"].map(name => page.getByRole("link", { name }));
  for (const [width, lines] of [[360, 2], [700, 1], [1400, 2]]) {
    await page.setViewportSize({ width, height: 800 });
    // The page draws the panel again where its layout changes, so a link can be away for a moment after the resize
    await expect.poll(async () => {
      const boxes = await Promise.all(links.map(link => link.boundingBox({ timeout: 5_000 })));
      if (!boxes.every(b => b !== null)) return "a link is away";
      // Each link is on one line of its own text, inside the window
      const whole = boxes.every(b => b.height < 30 && b.x >= 0 && b.x + b.width <= width);
      return `${new Set(boxes.map(b => Math.round(b.y))).size} lines${whole ? "" : `, not whole: ${JSON.stringify(boxes)}`}`;
    }, `the two links at ${width} px`).toBe(`${lines} lines`);
  }
  reports.push(await sweep(page, "Mistak's review", headerSays(line, false)));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("tab", { name: "Analysis", exact: true }).click();
  await expect(page.locator("table").filter({ hasText: "Visits" }).first()).toBeVisible();
  // The candidates' box scrolls sideways by design where it is narrower than the table's least width (design 06,
  // item 12), so that the moves keep their room beside the Draw column. Measured at each size: the box's inside is
  // narrower than the table's least width, and the table is no wider than that. draw-chance.spec.ts and
  // table-columns.spec.ts check that scroll. The annotation lists the sizes where it scrolls.
  const scrolled: string[] = [];
  const tableScrolls = scrollsByDesign(CANDIDATES_BOX, candidatesLeast, scrolled);
  reports.push(await sweep(page, "Mistak's review, the Analysis tab", undefined, HEIGHTS, tableScrolls));
  test.info().annotations.push({ type: "the table scrolls by design", description: scrolled.join(", ") || "nowhere" });
  // The win bar's line of numbers (ShareBar.svelte, three parts) keeps its height at every move, shown or not: a step
  // through the game at each narrow width leaves the board in place, also where a part's text gains or loses room
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (const width of [360, 430, 600]) {
    await page.setViewportSize({ width, height: 800 });
    await page.keyboard.press("Home");
    const seen = new Set<string>(), tops = new Set<number>(), heights = new Set<number>();
    for (let ply = 0; ply <= 15; ply++) {
      if (ply) await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(250); // the bar's parts change width over 200 ms
      const at = await page.evaluate(() => {
        const line = document.querySelector('div[title^="Win chance"] > div:nth-child(2)');
        const board = document.querySelector(".board-wrap")!.getBoundingClientRect();
        return { top: Math.round(board.top + scrollY), line: line ? getComputedStyle(line).visibility : "none",
                 height: line ? Math.round(line.getBoundingClientRect().height) : -1 };
      });
      seen.add(at.line); tops.add(at.top); heights.add(at.height);
    }
    const where = `Mistak's review at ${width} px`;
    if (tops.size > 1) reports.push(`${where}: the board moves while the moves step: tops ${[...tops].join(", ")}`);
    if (seen.has("none")) reports.push(`${where}: the bar has no line of numbers`);
    else if (heights.size > 1 || heights.has(0))
      reports.push(`${where}: the bar's line of numbers changes height: ${[...heights].join(", ")}`);
    test.info().annotations.push({ type: "line of numbers", description: `${width} px: ${[...seen].join(" and ")}` });
  }
  expect(reports.filter(Boolean).join("\n")).toBe("");
});
// Mistak's review with the gauge, at the test game's start and at its end. The second number of a player's card is a
// text, the reserve, and Black's card names the komi after its flats. White's card is wider at the end, where its
// capstone is on the board ("16 stones, 0 capstones", for "21 stones, 1 capstone" at the start). Black's card is as
// wide at both. Hedge School's case, "layout of a review with the gauge, at the game's end", says why the gauge has a
// case of its own.
test("layout of Mistak's review with the gauge, at the game's start and end", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await keepBefore(page, MISTAK_DISPLAY_KEY, { win: "gauge" });
  await openMistakReview(page);
  await expect(page.locator("main.review")).toHaveClass(/\bgauge-mode\b/);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const cards = page.locator("[data-player-card]").filter({ visible: true }), reports: string[] = [];
  for (const [key, where, white, black] of [
    ["Home", "start", /21\sstones, 1\scapstone\s*$/, /flats\s\+2\s*·\s*21\sstones, 1\scapstone\s*$/],
    ["End", "end", /16\sstones, 0\scapstones\s*$/, /flats\s\+2\s*·\s*16\sstones, 1\scapstone\s*$/],
  ] as const) {
    await page.keyboard.press(key);
    await expect(cards).toHaveText([white, black]);
    reports.push(await sweep(page, `Mistak's review with the gauge, at the game's ${where}`, bothCards(cards)));
  }
  await expectNoMistakSearch(page);
  expect(reports.filter(Boolean).join("\n")).toBe("");
});
// The game's last position has the widest numbers: a score of 6,026 and an area of 157.
test("Hedge School's review at 320 pixels: a score of four digits stays in its card", async ({ page }) => {
  await openReviewFile(page, FIXTURE, { engine: { on: false }, consent: { games: "denied" }, display: { win: "bar" } });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("End");
  await expectNumbersInCards(page, /Score\s*\d,\d{3}.*Area\s*\d{3}/);
});
test("Cyanotype's review at 320 pixels: points of four digits stay in their card", async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await reviewStoredFile(page, wholeReview(), { win: "bar" });
  await page.keyboard.press("End");
  await expectNumbersInCards(page, /\d,\d{3}\s*points.*\d\s*stars/);
});
// A window of 320 pixels, narrower than the sweep's: there "0 capstones" is wider than its card at the numbers' size,
// and the text takes a smaller one (Mistak's app.css). In Segoe UI it ran 0.1 pixels past the card and in DejaVu Sans
// 12: on Windows, run the case with HS_TEST_FONTS too (page-log.ts).
test("the reserve stays in its card on Mistak's review at 320 pixels", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await openMistakReview(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  /** Each card's reserve: how far its text runs past the card in pixels, its size against the numbers', its height. */
  const reserves = () => cards.evaluateAll(all => all.map(card => {
    const text = card.querySelector("[data-card-text]")!, range = document.createRange();
    range.selectNodeContents(text);
    const box = range.getBoundingClientRect(), own = card.getBoundingClientRect();
    const size = (e: Element) => parseFloat(getComputedStyle(e).fontSize);
    return { past: Math.max(own.left - box.left, box.right - own.right), smaller: size(text) < size(text.parentElement!),
             height: text.getBoundingClientRect().height };
  }));
  const heights = new Set<number>();
  for (const [width, smaller] of [[320, true], [360, false], [390, false]] as const) {
    await page.setViewportSize({ width, height: 800 });
    for (const [key, white] of [["Home", /1\scapstone\s*$/], ["End", /0\scapstones\s*$/]] as const) {
      await page.keyboard.press(key);
      await expect(cards.first()).toHaveText(white);
      await settle(page);
      const found = await reserves(), at = `at ${width} px, ${key}`;
      expect(found.length, `the cards ${at}`).toBe(2);
      for (const reserve of found) {
        expect(reserve.past, `the text past its card ${at}`).toBeLessThanOrEqual(0);
        expect(reserve.smaller, `a smaller text ${at}`).toBe(smaller);
        heights.add(Math.round(reserve.height));
      }
    }
  }
  expect([...heights], "the text's height, the same at each width").toHaveLength(1);
  await expectNoMistakSearch(page);
});
// The reserve's grey bar in the cards' skeleton (PlayerCardSkeleton.svelte), which takes the same rule by the card's
// data-card-text. Without it, the bar ran as far past its card as the text above. The board after the `#` starts with
// both capstones placed: "0 capstones" is the widest line, and "1 capstone" fits in Segoe UI without the rule. The
// engine's manifest never comes, so the skeleton stays. Run this case with HS_TEST_FONTS too.
test("the reserve's grey bar stays in its card while Mistak's Analysis board loads, at 320 pixels", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await page.route("**/engine/manifest.json", () => {});
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(new URL(`/analysis#${new URLSearchParams({ position: "1C,x4/x5/x5/x5/x4,2C 1 5" })}`, MISTAK).href);
  const row = page.locator('main[aria-busy="true"] [data-strip]').filter({ visible: true });
  await expect(row).toBeVisible({ timeout: 60_000 });
  await expect(row.locator("[data-card-text]").filter({ visible: true })).toHaveText([/0\scapstones$/, /0\scapstones$/]);
  await page.waitForFunction(() => document.fonts.status === "loaded");
  await settle(page);
  /** How far the bars of each card run past it, in pixels. The dot between two numbers has no box here (NUMBER_DOT). */
  const past = await row.locator('[class~="max-w-64"]').filter({ visible: true }).evaluateAll(cards => cards.map(card => {
    const own = card.getBoundingClientRect();
    const bars = [...card.querySelectorAll("span")].map(e => e.getBoundingClientRect()).filter(bar => bar.width > 0);
    return Math.max(...bars.map(bar => Math.max(own.left - bar.left, bar.right - own.right)));
  }));
  expect(past.length, "the cards").toBe(2);
  expect(Math.max(...past), "a bar past its card").toBeLessThanOrEqual(0);
});
// With the gauge, the reserve breaks after its comma in some widths where "0 capstones" does not fit and "1 capstone" does:
// at 390 pixels in Segoe UI. The komi on Black's card moves the breaks: at 490. The skeleton holds the text of the
// cards that follow (Mistak's reserve.ts), so the board keeps its place. The new board's players have their capstones, and
// the kept board's and the link's placed them. In the game in progress White placed one: with the gauge, the two cards
// share the row's room, so each needs its own text. With the bar, each column is as wide as the wider card (PlayerRow).
// The skeleton's columns must be too: one capstone placed, or a komi, makes one card wider than the other. The
// widths where that matters come in bands as narrow as 6 pixels, so these go in steps of 5. Run the cases with
// HS_TEST_FONTS too.
const KOMI_RECORD = '[Size "6"]\n[Komi "2"]\n\n1. a1 f6\n2. c3 c2 *';
const PLACED = ["a1", "e5", "c3", "c2", "Cb3", "Cd2"]; // both capstones
const KOMI_BOARD = `/analysis#${new URLSearchParams({ record: KOMI_RECORD })}`;
for (const [name, path, moves, win] of [
  ["the new Analysis board", "/analysis", [], "gauge"],
  ["a kept Analysis board after both capstones", "/analysis", PLACED, "gauge"],
  ["a link's Analysis board after both capstones", mistakBoardLink("", boardOfLine(PLACED, START_5), PLACED.length), [], "gauge"],
  ["the Analysis board of a record with a komi", KOMI_BOARD, [], "gauge"],
  ["Practice with a komi, after a capstone", "/practice", ["a1", "e5", "c3", "c2", "Cb3", "d2"], "gauge"],
  ["a kept Analysis board after one capstone", "/analysis", PLACED.slice(0, 5), "bar"],
  ["the Analysis board of a record with a komi", KOMI_BOARD, [], "bar"],
] as const) test(`the board keeps its place when Mistak's cards come: ${name}, with the ${win}`, async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  if (path === "/practice") await keepPractice(page, { moves: [...moves], komi: 2 });
  else await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
  await keepBefore(page, MISTAK_DISPLAY_KEY, { win });
  await keepBefore(page, MISTAK_PRACTICE_DISPLAY_KEY, { bar: true, area: false, form: win });
  await keepBefore(page, MISTAK_CONSENT_KEY, { games: "denied" }); // no banner over the board
  if (path === "/analysis" && moves.length) { // the board that the page itself keeps, at its last move
    await page.goto(new URL(path, MISTAK).href);
    for (const [n, move] of moves.entries()) {
      if (move.startsWith("C")) await page.getByRole("button", { name: "Capstone", exact: true }).click();
      await square(page, move.slice(-2)).click({ timeout: 120_000 });
      await expect.poll(() => page.evaluate(key => localStorage.getItem(key), MISTAK_BOARD_AT_KEY), { timeout: 60_000 })
        .toBe(moves.slice(0, n + 1).join(" "));
    }
  }
  let release!: () => void;
  const released = new Promise<void>(resolve => (release = resolve));
  await page.route("**/engine/manifest.json", async route => { await released; await route.continue(); });
  await page.goto(new URL(path, MISTAK).href);
  const row = page.locator(`main [class~="@container/${win}"]`).filter({ visible: true });
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  /** Where the board starts, under the row, at each width: "390 px: 137.8". */
  const places = async () => {
    const all: string[] = [];
    const [from, to, step] = win === "bar" ? [440, 660, 5] : [320, 580, 10];
    for (let width = from; width <= to; width += step) {
      await page.setViewportSize({ width, height: 800 });
      await settle(page);
      const top = await row.evaluate(e => e.nextElementSibling!.getBoundingClientRect().top + window.scrollY);
      all.push(`${width} px: ${top.toFixed(1)}`);
    }
    return all;
  };
  await expect(row).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => document.fonts.status === "loaded");
  const skeleton = await places();
  await expect(cards, "the engine's manifest is held, so the skeleton stays").toHaveCount(0);
  release();
  await expect(cards).toHaveCount(2, { timeout: 120_000 });
  expect(await places(), "where the board starts, with the cards").toEqual(skeleton);
});
// The page's HTML holds the new 5x5 board's cards, and the link after the `#` is read only once the page's code runs. So
// from 400 pixels up the page shows no cards and no board before that (Mistak's pageMarks.ts), and then those of the link,
// in their place. In a narrower window each link's cards take the same lines as the new board's, so the skeleton shows
// from the first frame. The side panel shows from the first frame too, with its line, and stays at these widths. In DejaVu
// Sans at 1280 pixels, Black's card of a 6x6 board with a komi of 1.5 takes one line more than the new board's: the board
// moved 22 pixels down. In Segoe UI it takes no line more, so run the case with HS_TEST_FONTS on Windows. The scripts wait
// until the HTML has had its frames, and the engine's manifest until the skeleton has had its own.
const KOMI_LINK = '[Size "6"]\n[Komi "1.5"]\n\n1. a1 f6 *\n', LINK_5 = '[Size "5"]\n\n1. a1 e5 *\n';
for (const [name, record, stones, width, height] of [
  ["a 6x6 link with a komi, on a wide screen", KOMI_LINK, "30", 1280, 800],
  ["a 5x5 link", LINK_5, "21", 1280, 800],
  ["a 6x6 link with a komi, on a phone", KOMI_LINK, "30", 375, 667],
] as const) test(`Mistak's Analysis board keeps its place from the first frame: ${name}`, async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
  await keepBefore(page, MISTAK_CONSENT_KEY, { games: "denied" });
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    // Each change of what the page shows: its state and the board's top. The panel's places, and in frame 1 its line and
    // whether the cards and the board show
    const seen = { html: 0, frames: [] as string[], panel: [] as string[], line: "", board: false };
    Object.assign(window, { seen });
    const look = () => {
      requestAnimationFrame(look);
      const row = [...document.querySelectorAll('main [class~="@container/bar"]')].find(e => e.getClientRects().length);
      if (!row || document.fonts.status !== "loaded") return;
      const panel = row.closest("main")!.querySelector(".side")!, { left, top: y } = panel.getBoundingClientRect();
      const line = panel.querySelector("[role=status]");
      if (!seen.html++) {
        if (line?.checkVisibility({ visibilityProperty: true })) seen.line = line.textContent;
        seen.board = [row, row.nextElementSibling!].every(e => e.checkVisibility({ visibilityProperty: true }));
      }
      const place = `${left.toFixed(1)}, ${(y + window.scrollY).toFixed(1)}`;
      if (seen.panel.at(-1) !== place) seen.panel.push(place);
      if (!row.checkVisibility({ visibilityProperty: true })) return;
      const top = row.nextElementSibling!.getBoundingClientRect().top + window.scrollY;
      const now = `${row.closest("main")!.ariaBusy ? "skeleton" : "ready"} ${top.toFixed(1)}`;
      if (seen.frames.at(-1) !== now) seen.frames.push(now);
    };
    requestAnimationFrame(look);
  });
  type Seen = { html: number; frames: string[]; panel: string[]; line: string; board: boolean };
  const seen = () => page.evaluate(() => (window as unknown as { seen: Seen }).seen);
  const [scripts, manifest] = [0, 1].map(() => Promise.withResolvers<void>());
  await page.route("**/_app/immutable/**/*.js", async route => { await scripts.promise; await route.continue(); });
  await page.route("**/engine/manifest.json", async route => { await manifest.promise; await route.continue(); });
  await page.goto(new URL(`/analysis#${new URLSearchParams({ record, at: "0" })}`, MISTAK).href, { waitUntil: "commit" });
  await expect.poll(async () => (await seen()).html, { timeout: 60_000 }).toBeGreaterThan(3);
  scripts.resolve();
  const reserve = page.locator("[data-card-text]").filter({ hasText: `${stones}\u00a0stones`, visible: true });
  await expect(reserve, "the link's reserve on both cards").toHaveCount(2, { timeout: 60_000 });
  await expect.poll(async () => (await seen()).frames.join(), { timeout: 60_000 }).toMatch(/^skeleton/);
  manifest.resolve();
  await expect(page.locator("[data-player-card]").filter({ visible: true })).toHaveCount(2, { timeout: 120_000 });
  await expect.poll(async () => (await seen()).frames.at(-1), { timeout: 60_000 }).toMatch(/^ready/);
  const { frames, panel, line, board } = await seen(), place = frames.at(-1)!.replace("ready ", "");
  expect(board, "whether the cards and the board show in the first frame").toBe(width < 400);
  expect(line, "the panel's line in the first frame").toBe("Setting up the board with the engine's rules…");
  expect(panel, "the panel's places, from the first frame").toHaveLength(1);
  expect(frames, "the board's top, from the first frame that shows it").toEqual([`skeleton ${place}`, `ready ${place}`]);
});
// In one column the panel is under the board's place, and its line would be behind a tablet's step bar. Until the page's
// code has read the link, the line stands at the top of the empty place, and the panel keeps its room. The cards of the 5x5
// link take the lines of the new board's in each font, so the panel stays too.
test("Mistak's Analysis board shows its line on a tablet while a link loads", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
  await keepBefore(page, MISTAK_CONSENT_KEY, { games: "denied" });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.addInitScript(() => {
    const seen = { shows: [] as boolean[], bars: [] as string[] }; // `shows`: each frame before the link is read
    Object.assign(window, { seen });
    const look = () => {
      requestAnimationFrame(look);
      const line = document.querySelector('main[aria-busy="true"] .side [role="status"]'), bar = line?.nextElementSibling;
      if (!line || !bar || document.fonts.status !== "loaded") return;
      const { left, top, height } = line.getBoundingClientRect();
      if (document.documentElement.hasAttribute("data-board-link")) {
        seen.shows.push(document.elementFromPoint(left + 20, top + height / 2) === line);
      }
      const place = bar.getBoundingClientRect().top.toFixed(1);
      if (seen.bars.at(-1) !== place) seen.bars.push(place);
    };
    requestAnimationFrame(look);
  });
  type Seen = { shows: boolean[]; bars: string[] };
  const seen = () => page.evaluate(() => (window as unknown as { seen: Seen }).seen);
  const scripts = Promise.withResolvers<void>();
  await page.route("**/_app/immutable/**/*.js", async route => { await scripts.promise; await route.continue(); });
  await page.route("**/engine/manifest.json", () => {}); // held: the skeleton stays
  await page.goto(new URL(`/analysis#${new URLSearchParams({ record: LINK_5, at: "0" })}`, MISTAK).href, { waitUntil: "commit" });
  await expect.poll(async () => (await seen()).shows.length, { timeout: 60_000 }).toBeGreaterThan(3);
  scripts.resolve();
  await expect(page.locator("html[data-board-link]"), "the page's code has read the link").toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator("[data-card-text]").filter({ visible: true }), "the cards show").toHaveCount(2);
  const { shows, bars } = await seen();
  expect(new Set(shows), "the line is on the screen in each frame before the link is read").toEqual(new Set([true]));
  expect(bars, "the places of the panel's first bar").toHaveLength(1);
  await expect(page.locator('main [role="status"]'), "one line, in the panel again").toHaveCount(1);
});
test("layout of Mistak's Analysis board", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
  const release = await holdNetworks(page);
  await page.goto(new URL("/analysis", MISTAK).href);
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  const reports = await sweepBothStates(page, "Mistak's Analysis board", release);
  expect(reports.filter(Boolean).join("\n")).toBe("");
});
// Mistak's board editor (its design 34, "The board editor"), the engine's rules in its own worker: a 6x6 position made by
// hand, with tall stacks, a wall and capstones, that no game reaches. The panel lists the engine's two long reasons,
// and the board marks the six squares that they name. The board is beside the panel on a computer and above it on a
// phone. The editor at 320 pixels is in mistak-editor.spec.ts. No part of the page takes its size from the window's
// height, so the sweep takes one height: 700 pixels, where the page scrolls and its scroll bar takes its room.
test("layout of Mistak's board editor", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  const position = "x6/x6/x2,2C,x3/x2,1C,x3/x,2S,x4/2,1,1212121,x3 1 5";
  await page.goto(new URL(`/editor#${new URLSearchParams({ position })}`, MISTAK).href);
  await expect(page.getByText("No game reaches this position:")).toBeVisible({ timeout: 120_000 });
  expect(await sweep(page, "Mistak's /editor", undefined, [HEIGHTS[0]])).toBe("");
});
// Mistak's threat (its design 34, "The threat"), the engine off. A review snapshot of the test game with the threat that
// its file stores after the game's first 4 plies, the threat on: the header's switch, the second row ("If White skips
// a move"), the note with the threat's size, and the line's numbers in warning triangles on the board. Then the
// Analysis board at its first ply, the threat on: the note says why the opening has no threat.
test("layout of Mistak's threat", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  test.setTimeout(600_000);
  await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
  await page.goto(new URL("/review", MISTAK).href);
  await loadReviewFile(page, earlierReview(await withStoredThreat(4)));
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible({ timeout: 120_000 });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Home");
  for (let n = 0; n < 4; n++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("x");
  await expect(threatNote(page)).toHaveText(/^Threat to White: /, { timeout: 60_000 });
  await expect(threatTriangles(page).first()).toBeVisible();
  const reports = [await sweep(page, "Mistak's threat on a review snapshot")];
  await page.goto(new URL(`/analysis#${new URLSearchParams({ record: '[Size "5"]\n\n1. a1 e5 *\n', at: "0" })}`, MISTAK).href);
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  await page.keyboard.press("x");
  await expect(threatNote(page)).toHaveText(/^No threat: /);
  reports.push(await sweep(page, "Mistak's threat in the opening, on the Analysis board"));
  expect(reports.filter(Boolean).join("\n")).toBe("");
});

// The buttons for partner sites on both sites' pages for developers (Hedge School's design 18, item 11, and
// Cyanotype's design 33, "Partner sites", item 11): the four samples on a light and a dark ground, each with the
// site's head, which the site serves for partners to download. The style is one for both sites (buttonStyle.ts):
// near-black text on the pale lavender accent, which both sites share.
for (const [site, name] of [["Hedge School", "hedge-school"], ["Cyanotype", "cyanotype"]]) {
  test(`${site}'s page for developers shows the buttons with its head`, async ({ page, baseURL }) => {
    const origin = site === "Cyanotype" ? CYANOTYPE : baseURL;
    test.skip(!origin, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    await page.goto(new URL("/developers#buttons", origin).href);
    await page.waitForLoadState("networkidle");
    const samples = page.locator(`.${name}-button`);
    await expect(samples).toHaveCount(8);
    await expect(samples.first()).toHaveCSS("background-color", "rgb(184, 166, 232)");
    await expect(samples.first()).toHaveCSS("color", "rgb(22, 24, 28)");
    const heads = await samples.locator("img").evaluateAll((images: HTMLImageElement[]) =>
      Promise.all(images.map(i => i.decode().then(() => i.getAttribute("src"), () => "not loaded"))));
    expect(heads).toEqual(Array(8).fill(`/brand/${name}.svg`));
    const file = await page.request.get(new URL(`/brand/${name}.svg`, origin).href);
    expect(file.headers()["content-type"]).toMatch(/^image\/svg\+xml/);
  });
}

// Cyanotype's board editor (its design 33, as Hedge School's design 21), when CYANOTYPE_BASE_URL gives its preview: the
// board with both hands in its box, beside the panel on a computer and above it on a phone, with the engine's answer
// in the panel's status when the preview has the engine's files.
test("layout of Cyanotype's board editor", async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  await page.goto(new URL("/editor", CYANOTYPE).href);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/A game can reach|No game reaches|The engine cannot|no engine on this site/)).toBeVisible({ timeout: 120_000 });
  expect(await sweep(page, "Cyanotype's /editor")).toBe("");
});

/** The visitor's Decline, as each site's consent banner keeps it, for keepAll: a site reads its own key alone. */
const DECLINED = Object.fromEntries([CONSENT_KEY, CYANOTYPE_CONSENT_KEY, MISTAK_CONSENT_KEY].map(key => [key, { games: "denied" }]));
/** The consent notice does not show, as the visitor has answered it (DECLINED). */
const noNotice = (page: Page) =>
  expect(page.locator("div.fixed[role=region]"), "the consent notice, answered above").toHaveCount(0);

// The site's menu open (packages/site/src/SiteMenu.svelte, design 22), on each site, at each width where the header
// shows it, by steps of 10, at the lowest of the sweep's heights: Hedge School's below 1,024 pixels, Cyanotype's and
// Mistak's below 900. At each width, the menu opens from the header's button. Its links are the header's own (Tools
// only from 640 pixels), each in view and inside the menu, and nothing covers it. The page keeps the sweep's rules. The
// visitor has answered the consent notice, which would cover the menu until they choose.
for (const [site, base, below] of [["Hedge School", "", 1024], ["Cyanotype", CYANOTYPE, 900],
                                   ["Mistak", MISTAK, 900]] as const) {
  test(`layout of the site's menu on ${site}`, async ({ page }) => {
    test.skip(base === undefined, NO_PREVIEW[site]);
    await keepAll(page, DECLINED);
    await page.goto(base ? new URL("/about", base).href : "/about");
    await page.waitForLoadState("networkidle");
    await noNotice(page);
    const header = await page.locator("header nav a").evaluateAll(as => as.map(a => a.getAttribute("href")!));
    const found: ProblemAt[] = [];
    const height = HEIGHTS[0];
    for (const width of WIDTHS.filter(w => w < below)) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await page.getByRole("button", { name: "Menu" }).click();
      const menu = page.getByRole("menu");
      await expect(menu).toBeVisible();
      await settle(page);
      const expected = header.filter(href => width >= 640 || href !== "/tools");
      const own: OwnRules = () => menu.evaluate((box, expected) => {
        const out: string[] = [], r = box.getBoundingClientRect();
        if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
          out.push(`the menu leaves the window (${Math.round(r.left)}, ${Math.round(r.top)}, ${Math.round(r.right)}, ${Math.round(r.bottom)})`);
        const links = [...box.querySelectorAll("a")].filter(a => a.offsetWidth > 0);
        const hrefs = links.map(a => a.getAttribute("href"));
        if (hrefs.join(" ") !== expected.join(" ")) out.push(`the menu's links are ${hrefs.join(" ")}, not ${expected.join(" ")}`);
        for (const a of links) {
          const l = a.getBoundingClientRect(), hit = document.elementFromPoint(l.x + l.width / 2, l.y + l.height / 2);
          if (l.left < r.left - 1 || l.right > r.right + 1 || l.top < r.top - 1 || l.bottom > r.bottom + 1)
            out.push(`the menu's link ${a.getAttribute("href")} leaves the menu`);
          else if (!a.contains(hit)) out.push(`something covers the menu's link ${a.getAttribute("href")}`);
          if (a.scrollWidth > a.clientWidth + 1) out.push(`the menu's link ${a.getAttribute("href")} cuts its text`);
        }
        return out;
      }, expected);
      for (const p of await allProblems(page, own)) found.push({ width, height, ...p });
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
    }
    expect(report(`${site}'s menu`, found)).toBe("");
  });
}

// The Support Us dialog (packages/site/src/SupportDialog.svelte, design 22), on each site: from the header's button
// in a window of 1,280 × 900, and from the site's menu on a phone of 390 × 844. In the wide window the dialog has no
// scroll bar of its own, and the note under Ko-fi's panel is in view (Cyanotype's design 33, "Support Us": its first,
// longer words cut the note off). On the phone the dialog stays inside the window's width, and it can scroll. At both
// sizes the page keeps the sweep's rules. No request goes to Ko-fi: its frame keeps its height. Mistak's test opens its
// home page: with the dialog open, the page has two large logos, its own at 192 pixels and the dialog's. Mistak's logo
// has a gradient (brandGradient.ts), and each logo's stone must take its own: an id that both had would give the
// dialog's stone the home page's gradient. The two other sites open their About page.
for (const [site, base] of [["Hedge School", ""], ["Cyanotype", CYANOTYPE], ["Mistak", MISTAK]] as const) {
  test(`layout of the Support Us dialog on ${site}`, async ({ page }) => {
    test.skip(base === undefined, NO_PREVIEW[site]);
    await keepAll(page, DECLINED);
    await page.route(/ko-fi\.com/, route => route.abort());
    const found: ProblemAt[] = [];
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const path = site === "Mistak" ? "/" : "/about";
      await page.goto(base ? new URL(path, base).href : path);
      await page.waitForLoadState("networkidle");
      const dialog = await openSupport(page);
      await noNotice(page);
      await expect(dialog.getByRole("link", { name: "open the page on Ko-fi" })).toBeAttached();
      // The home page's logo and the dialog's: the consent card, answered above, would show a third.
      if (site === "Mistak") await expect(page.locator('svg [fill^="url(#"]')).toHaveCount(2);
      await settle(page);
      const own: OwnRules = () => dialog.evaluate((box, wide) => {
        const out: string[] = [], r = box.getBoundingClientRect();
        if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
          out.push(`the dialog leaves the window (${Math.round(r.left)}, ${Math.round(r.top)}, ${Math.round(r.right)}, ${Math.round(r.bottom)})`);
        if (box.scrollWidth > box.clientWidth + 1) out.push("the dialog scrolls sideways");
        if (wide && box.scrollHeight > box.clientHeight + 1)
          out.push(`the dialog scrolls: ${box.scrollHeight} pixels in ${box.clientHeight}`);
        for (const shape of document.querySelectorAll('svg [fill^="url(#"]')) {
          const id = shape.getAttribute("fill")!.slice("url(#".length, -1);
          if (document.getElementById(id)?.closest("svg") !== shape.closest("svg"))
            out.push(`a shape takes the gradient ${id} of another drawing`);
        }
        const note = box.querySelector("a[target=_blank]")!.closest("p")!.getBoundingClientRect();
        if (wide && note.bottom > r.bottom + 1) out.push("the note under Ko-fi's panel is cut off");
        return out;
      }, width >= 640);
      for (const p of await allProblems(page, own)) found.push({ width, height, ...p });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
    expect(report(`${site}'s Support Us dialog`, found)).toBe("");
  });
}

// The header's "Early Access" link (design 11, "The header", and packages/site/src/SiteName.svelte), on each site, in
// the early edition that check:all and the workflows build (VITE_EDITION=early), at 360 and 1,280 pixels, in each
// theme (the theme menu's System, on the browser's scheme). On the home page, the link is in the header, after the
// name, in the accent colour, in the window, with nothing over it. The sweeps of each home page check the header's own
// rules (one row, inside its content box, its own height) at every width. A click on the link opens the About page at
// its section on the early access, in the window. The header is never over the page (SiteFrame.svelte: the page area
// is below it, or scrolls with it), so it cannot cover the section.
for (const [site, base] of [["Hedge School", ""], ["Cyanotype", CYANOTYPE], ["Mistak", MISTAK]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`the Early Access link on ${site}, ${colorScheme}`, async ({ page }) => {
      test.skip(base === undefined, NO_PREVIEW[site]);
      await keepAll(page, DECLINED);
      await page.emulateMedia({ colorScheme });
      const found: string[] = [];
      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: HEIGHTS[0] });
        await page.goto(base ? new URL("/", base).href : "/");
        await page.waitForLoadState("networkidle");
        await settle(page);
        const at = `at ${width} pixels`;
        expect(await page.evaluate(() => document.documentElement.dataset.theme), at).toBe(colorScheme);
        await noNotice(page);
        const link = page.locator("header").getByRole("link", { name: "Early Access", exact: true });
        await expect(link, at).toBeVisible();
        await expect(link, at).toHaveAttribute("href", "/about#early-access");
        const own = await link.evaluate(a => {
          const out: string[] = [], r = a.getBoundingClientRect();
          const probe = document.createElement("span");
          probe.style.color = "var(--accent)";
          document.body.append(probe);
          const accent = getComputedStyle(probe).color, colour = getComputedStyle(a).color;
          probe.remove();
          if (colour !== accent) out.push(`the link's colour is ${colour}, not the accent's ${accent}`);
          if (r.left < 0 || r.right > innerWidth) out.push(`the link leaves the window (${Math.round(r.left)} to ${Math.round(r.right)})`);
          const home = document.querySelector('header a[href="/"]')?.getBoundingClientRect();
          if (!home || r.left < home.right) out.push("the link is not after the site's name");
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (!a.contains(hit)) out.push("something covers the link");
          return out;
        });
        found.push(...own.map(p => `${at}: ${p}`));
        await link.click();
        await page.waitForURL(/\/about#early-access$/);
        const heading = page.locator("#early-access");
        await expect(heading, at).toHaveText("Early access");
        await expect(heading, at).toBeInViewport();
      }
      expect(found).toEqual([]);
    });
  }
}

// Cyanotype's Practice (its design 33, "Practice against StampDuty"), when CYANOTYPE_BASE_URL gives its preview. The
// page as the site's build gives it: the settings card with the engine's files (the Tests workflow's build has them),
// a notice without them (a build made before `npm run engine`). With the practice bot, a game in progress, the player
// to move: the lab's middle game, StampDuty's own moves (apps/cyanotype/src/lib/board/fixtures.json). Besides the
// sweep, design 06's window sizes, 2,560 x 1,440 among them.
// The page's own rules: the status line shows its whole text, the hands' panel stays on the board, and in one column
// (under 800 pixels) the field is at least as high as it is wide.
const CYANOTYPE_PRACTICE_SIZES = [[1376, 952], [1920, 1080], [2560, 1440], [390, 844]];
/** The problems at each of those sizes, with the page's own rules, one entry each with its size. A detail comes on
 *  lines of its own, under its problem's line. The candidates' box scrolls sideways by design, as in the sweep
 *  (candidatesScroll). */
async function problemsAtSizes(page: Page, own?: OwnRules): Promise<string[]> {
  const found: string[] = [];
  for (const [width, height] of CYANOTYPE_PRACTICE_SIZES) {
    await page.setViewportSize({ width, height });
    await settle(page);
    for (const p of await allProblems(page, own))
      if (!await candidatesScroll(page, p.problem)) found.push(`${width} x ${height}: ${p.problem}${p.detail ? `\n${p.detail}` : ""}`);
  }
  return found;
}
test("layout of Cyanotype's /practice", async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  await page.goto(new URL("/practice", CYANOTYPE).href);
  await page.evaluate(key => localStorage.removeItem(key), CYANOTYPE_GAME_KEY);
  await page.reload();
  await expect(page.getByRole("button", { name: "Play as Blue" }).or(page.getByRole("alert"))).toBeVisible({ timeout: 60_000 });
  expect(await sweep(page, "Cyanotype's /practice")).toBe("");
});

/** The practice bot's network in Cyanotype's preview, from its engine manifest. Skips the test when there is no
 *  Cyanotype preview, or when it has no practice bot. */
async function cyanotypeBot(page: Page): Promise<string> {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  const manifest = await page.request.get(new URL("/engine/manifest.json", CYANOTYPE).href).then(r => r.json()).catch(() => null);
  test.skip(!manifest?.artifacts?.some((a: { kind: string }) => a.kind === "practice-module"),
            "Cyanotype's preview has no practice bot: run `npm run engine` in apps/cyanotype before its build");
  return manifest.artifacts.find((a: { kind: string }) => a.kind === "model").id;
}

/** Opens Cyanotype's Practice in a game in progress against the bot with the network `model`, kept in this browser:
 *  the board's test position "A middle game", the player (Red) to move. */
async function cyanotypePracticeGame(page: Page, model: string) {
  const fixtures = JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as { name: string; moves: string[] }[];
  const moves = fixtures.find(f => f.name === "A middle game")!.moves; // Red to move
  await keepBefore(page, CYANOTYPE_GAME_KEY,
    { version: 1, bot: { network: model, visits: 32, variety: "low" }, human: 1, name: "", seed: 1, moves, builds: [],
      started: new Date().toISOString() });
  await page.goto(new URL("/practice", CYANOTYPE).href);
  await expect(page.getByTestId("practice-status")).toHaveText(/^Your turn/, { timeout: 120_000 });
}

test("layout of a practice game on Cyanotype", async ({ page }) => {
  await cyanotypePracticeGame(page, await cyanotypeBot(page));
  const own = (p: Page) => p.evaluate(() => {
    const out: string[] = [], status = document.querySelector('[data-testid="practice-status"]');
    if (status && status.scrollHeight > status.clientHeight + 1) out.push(`the status line cuts its text (${status.scrollHeight} in ${status.clientHeight})`);
    const field = document.querySelector(".board .field")?.getBoundingClientRect(), panel = document.querySelector(".hands-panel")?.getBoundingClientRect();
    if (field && panel && (panel.left < field.left - 1 || panel.top < field.top - 1 || panel.right > field.right + 1 || panel.bottom > field.bottom + 1))
      out.push("the hands' panel leaves the board");
    if (innerWidth < 800 && field && field.height < field.width - 1) out.push(`the field is ${Math.round(field.width)} wide and ${Math.round(field.height)} high`);
    return out;
  });
  expect(await sweep(page, "a practice game on Cyanotype", own)).toBe("");
  expect(await problemsAtSizes(page, own)).toEqual([]);
});

// Mistak's Practice (its design 34, "Practice against Takumi"), when MISTAK_BASE_URL gives its preview: the settings card,
// with the board's size, and a game in progress, the player to move with a wall chosen. The card's own rule: each of its
// controls stays inside its border and shows its whole text, in the sweep and at 320 pixels on each size (the test
// network's name, "takumi-test-b4c256h4-s0-d0 (4.5 MB)", once kept the card's column wider than the card at 320). The
// game's own rules: the status line shows its whole text, the reserve stays directly under the board, at least 44 pixels
// high, and its row cuts no piece's number.
const insideCard: OwnRules = p => p.evaluate(() => {
  const card = [...document.querySelectorAll("section")].find(s => s.querySelector("h1")?.textContent === "Practice against bot");
  if (!card) return [];
  const box = card.getBoundingClientRect(), style = getComputedStyle(card), out: string[] = [];
  const left = box.left + parseFloat(style.borderLeftWidth), right = box.right - parseFloat(style.borderRightWidth);
  for (const c of card.querySelectorAll<HTMLElement>("input, button")) {
    const r = c.getBoundingClientRect(), name = c.getAttribute("aria-label") || c.textContent?.trim() || `#${c.id}`;
    if (r.width && (r.left < left - 1 || r.right > right + 1))
      out.push(`${name} runs ${Math.round(Math.max(left - r.left, r.right - right))} pixels past the card's border`);
    else if (c.scrollWidth > c.clientWidth + 1) out.push(`${name} cuts its text (${c.scrollWidth} in ${c.clientWidth})`);
  }
  return out;
});

test("layout of Mistak's /practice", async ({ page }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  await page.goto(new URL("/practice", MISTAK).href);
  await expect(page.getByRole("button", { name: "Play as White" }).or(page.getByRole("alert"))).toBeVisible({ timeout: 60_000 });
  expect(await sweep(page, "Mistak's /practice", insideCard)).toBe("");
  await page.setViewportSize({ width: 320, height: 700 });
  for (const size of ["6x6", "5x5"]) {
    await page.getByRole("radio", { name: size }).click();
    await settle(page);
    expect(await insideCard(page), `320 pixels, ${size}`).toEqual([]);
  }
});

test("layout of a practice game on Mistak", async ({ page }) => {
  await declineMistakGames(page.context()); // the consent card would cover the reserve
  await practiceGameOn(page);
  await reservePiece(page, "Wall").click();
  const own = (p: Page) => p.evaluate(() => {
    const out: string[] = [], status = document.querySelector('[data-testid="practice-status"]');
    if (status && status.scrollHeight > status.clientHeight + 1) out.push(`the status line cuts its text (${status.scrollHeight} in ${status.clientHeight})`);
    const board = document.querySelector("svg.board")?.getBoundingClientRect(), row = document.querySelector("[data-reserve]");
    const r = row?.getBoundingClientRect();
    if (!board || !row || !r) return ["the page has no board or no reserve"];
    if (r.top < board.bottom - 1 || r.top > board.bottom + 24)
      out.push(`the reserve starts ${Math.round(r.top - board.bottom)} pixels under the board`);
    if (r.height < 44) out.push(`the reserve is ${Math.round(r.height)} pixels high`);
    for (const b of row.querySelectorAll("button"))
      if (b.scrollWidth > b.clientWidth + 1) out.push(`the reserve cuts ${b.getAttribute("aria-label")}`);
    return out;
  });
  expect(await sweep(page, "a practice game on Mistak", own)).toBe("");
});

// Cyanotype's review and Analysis board (its design 33), when CYANOTYPE_BASE_URL gives its preview with the engine's
// files: the review's test game up to turn 20, and the Analysis board on the practice bot's position of more views,
// with its candidates. Both cases load the stored review (cyanotype-review.ts) with the engine off, and nothing
// searches here: only cyanotype-review.spec.ts reviews the test game with the engine. The review loads the stored
// review as a review file in the Review tab (reviewStoredFile), as a player loads one. The board takes its results in
// the browser's store (storeReview), and shows the stored result of its position with the engine off, as the review
// does (board-stored-result.spec.ts). Each case checks that the page asked the engine for no search (expectNoSearch).
// Besides the sweep, design 06's window sizes.
// The engine header has two states (design 06, item 7), as in the case "layout of /openings", and Cyanotype draws it in
// its own fonts. So each case sweeps every size while the network's files are held and the header says that the network
// loads, then again once the network has loaded.
// After the review, its Review tab with the game kept, as Hedge School's: "Continue your last review", and the list of
// games (design 33, "The player's games").
for (const [name, path] of [["review", ""], ["Analysis board", SPREAD_BOARD]] as const) {
  test(`layout of Cyanotype's ${name}`, async ({ page }) => {
    const skip = await noReview(page);
    test.skip(!!skip, skip);
    const release = await holdNetworks(page);
    if (path) {
      await storeReview(page);
      await page.goto(new URL(path, CYANOTYPE).href);
      await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
      const candidates = page.locator("table").filter({ hasText: "Visits" }).first().locator("[data-name]");
      await expect(candidates.first()).toBeVisible({ timeout: 120_000 });
    } else await reviewStoredFile(page);
    const reports = await sweepBothStates(page, `Cyanotype's ${name}`, release);
    await expectNoSearch(page);
    reports.push(...await problemsAtSizes(page));
    if (!path) {
      await page.goto(new URL("/review", CYANOTYPE).href);
      await expect(page.getByText("Continue your last review")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole("heading", { name: "Your games" })).toBeVisible();
      reports.push(await sweep(page, "Cyanotype's Review tab"), ...await problemsAtSizes(page));
    }
    expect(reports.filter(Boolean).join("\n")).toBe("");
  });
}

// Cyanotype's review with the gauge, at the end of the whole test game, where its players' cards are widest: points in
// thousands and the stars. Hedge School's case, "layout of a review with the gauge, at the game's end", says why the
// gauge has a case of its own.
test("layout of Cyanotype's review with the gauge, at the game's end", async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await reviewStoredFile(page, wholeReview(), { win: "gauge" });
  await expect(page.locator("main.review")).toHaveClass(/\bgauge-mode\b/);
  await page.keyboard.press("End");
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  await expect(cards.filter({ hasText: /\d,\d{3}\s*points/ }).filter({ hasText: /\d\s*stars/ })).toHaveCount(2);
  await expectNoSearch(page);
  expect(await sweep(page, "Cyanotype's review with the gauge, at the game's end", bothCards(cards))).toBe("");
});

// Cyanotype's board with the player's notes (its design 33, "The player's notes"), on the Analysis board with the
// review's test game, the engine off: in each colour four hexes marked by a right drag with Shift and an arrow, at
// design 06's sizes. The notes stay with the board when the window's size changes, and stay inside the field.
test("layout of Cyanotype's board with notes", async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await page.setViewportSize({ width: 1376, height: 952 });
  await analysisAt(page, 10);
  await drawEach(page);
  const own = (p: Page) => p.evaluate(() => {
    const out: string[] = [], field = document.querySelector(".board .field")!.getBoundingClientRect();
    const notes = [...document.querySelectorAll(".board .field g.note")];
    if (notes.length !== 20) out.push(`${notes.length} notes on the board, not 20`);
    for (const n of notes) {
      const r = n.getBoundingClientRect();
      if (r.left < field.left - 1 || r.top < field.top - 1 || r.right > field.right + 1 || r.bottom > field.bottom + 1)
        out.push(`a note leaves the field (${Math.round(r.left)}, ${Math.round(r.top)})`);
    }
    return out;
  });
  expect(await problemsAtSizes(page, own)).toEqual([]);
});

// The import page's choice for a tool's game (design 21), below the notice that an out-of-date userscript gets.
test("layout of the choice for a tool's game", async ({ page }) => {
  const record = '[Blue "Ann"]\n[Red "Bo"]\n\n1. D10-E13 2. Q10-R8 O11-Q10 *\n';
  await page.goto("/import#" + new URLSearchParams({ tool: "userscript", v: "old", site: "strategyjam.org", at: "1", record }));
  await expect(page.getByRole("button", { name: "Analyze on the board" })).toBeVisible();
  expect(await sweep(page, "/import, a tool's game")).toBe("");
});

// Cyanotype's import page (its design 33), when CYANOTYPE_BASE_URL gives its preview with the engine's files: the
// choice for the review's test game, below the notice that an out-of-date userscript gets, and a record that the engine
// refuses (REFUSED: an x on a move that captures nothing). Besides the sweep, design 06's window sizes.
const IMPORT_PAGES: [string, string | undefined, (p: Page) => Locator][] = [
  ["the choice", undefined, p => p.getByRole("button", { name: "Analyze on the board" })],
  ["a refused record", REFUSED, p => p.getByRole("alert")],
];
for (const [name, record, shown] of IMPORT_PAGES) {
  test(`layout of Cyanotype's import page: ${name}`, async ({ page }) => {
    const skip = await noReview(page);
    test.skip(!!skip, skip);
    await page.goto(toolLink({ tool: "userscript", v: "old", at: 5, record }));
    await expect(shown(page)).toBeVisible({ timeout: 120_000 });
    const found = await problemsAtSizes(page);
    expect([await sweep(page, `Cyanotype's /import, ${name}`), ...found].filter(Boolean).join("\n")).toBe("");
  });
}

// The review's display settings that change its move list's width (review/display.ts): by turn, the turn's label and
// loss in a fourth column; by edge, each edge's in its own cell, wider (the move list cut at 1,280 pixels showed by
// edge only); and the labels as text, not badges. In the early edition, the book moves' marks take the labels' slots:
// the label on the book's brown by default, and an open book as a mark alone, the widest mark.
const REVIEW_DISPLAYS: [string, Record<string, string>][] = [
  ["the default display", {}],
  ["labels by edge", { judge: "edge" }],
  ["labels by edge, as text", { judge: "edge", marks: "text", branchForm: "text" }],
  ["labels by edge, as text, the book moves as a book", { judge: "edge", marks: "text", bookMoves: "book" }],
];

/** Reloads the review in a display (`display`) and waits for "Review done": the move list's labels and numbers are in,
 *  which make it widest. A build that does not know the file's engine reviews the game again, from its results. */
async function reloadReviewIn(page: Page, display: Record<string, string>) {
  await page.evaluate(([k, d]) => localStorage.setItem(k, JSON.stringify(d)), [DISPLAY_KEY, display] as const);
  await page.reload();
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 });
}

test("layout of a review", async ({ page }) => {
  await reviewedGame(page); // the review opens the game: a second opening would find it open "in another tab"
  const reports: string[] = [];
  for (const [name, display] of REVIEW_DISPLAYS) {
    // The page settled first: the import opens the review by a navigation of its own.
    await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 });
    await reloadReviewIn(page, display);
    reports.push(await sweep(page, `/review, ${name}`));
  }
  // The review done while the engine's network still loads: its results come from its file, and the engine header
  // says "Loading the engine's network…". Without the hold, only a sweep's first size could see these words
  // (abscls-zt9j, docs/decisions/product.md). The held files keep them at every size, in the default display.
  const release = await holdNetworks(page);
  await reloadReviewIn(page, {});
  const line = await headerLine(page);
  await expect(line).toContainText(NETWORK_WORDS);
  reports.push(await sweep(page, "/review, while the engine's network loads", headerSays(line, true)));
  release();
  // The Review tab with the game kept: "Continue your last review", its game cut to fit, and the list of games.
  await page.goto("/review");
  await expect(page.getByText("Continue your last review")).toBeVisible();
  reports.push(await sweep(page, "/review, the Review tab"));
  expect(reports.filter(Boolean).join("\n")).toBe("");
});

// The review with the gauge, at the game's end. The gauge shows the win chance as a vertical bar beside the board (the
// display's `win`). At the game's end, the players' cards hold the game's widest numbers: a score in thousands and the
// area. The row's width where the cards' numbers go into a column is smaller with the gauge than with the bar
// (PlayerCard.svelte), so here the card rule of problems() meets other widths (abscls-lj8qu). The widths are in ch,
// the width of the digit "0" in the row's font, and the numbers grow with the same font. So the case covers only the
// fonts that draw the page in CI: Segoe UI on Windows and DejaVu Sans on Linux. It does not measure a third font, such
// as macOS's SF Pro or Android's Roboto. The engine is off: the cards show the review file's results.
test("layout of a review with the gauge, at the game's end", async ({ page }) => {
  await openReviewFile(page, FIXTURE, { engine: { on: false }, display: { win: "gauge" } });
  await expect(page.locator("main.review")).toHaveClass(/\bgauge-mode\b/);
  await page.keyboard.press("End");
  await expect(page.getByText(/^Game over/).first()).toBeVisible();
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  await expect(cards.filter({ hasText: /Score \d,\d{3}\s*·\s*Area \d/ }).first()).toBeVisible();
  expect(await sweep(page, "/review with the gauge, at the game's end", bothCards(cards))).toBe("");
});

// The card of learning from mistakes (design 35) above the move list, by made-up results (learn-review.ts): with its most
// buttons (a turn refused), the hints given and the enemy's answer on the board; with the longest text of a hint, its ring
// and the area map; and with the game's turn on the board and the candidates back under it (a turn accepted). Each part
// of the card holds what it shows, so that the card keeps its one height. The case of each state's height is in
// learn.spec.ts.
/** The card of learning from mistakes cuts none of its texts. */
const cardHolds: OwnRules = page => card(page).filter({ visible: true }).locator("p, div").evaluateAll(es =>
  es.filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map(e => `the card cuts "${e.textContent?.trim()}"`));
test("layout of learning from mistakes", async ({ page }) => {
  await openReviewFile(page, learnFile({ tries: TRIES, first: FIRST_EDGE_RIGHT }), // the first edge of the game's turn is right
                       { engine: { on: false }, consent: { games: "denied" } });
  await page.setViewportSize({ width: 1376, height: 952 });
  const reports: string[] = [], press = (name: string) => card(page).getByRole("button", { name, exact: true }).click();
  const swept = async (state: string) => {
    reports.push(await sweep(page, `/review, learning from mistakes, ${state}`, cardHolds));
    await page.setViewportSize({ width: 1376, height: 952 });
  };
  await openLearn(page);
  await press("Hint");
  await press("Next hint");
  await swept("the hints");
  await playEdges(page, BAD_TRY);
  await cardIs(page, "refused");
  await press("Show the enemy's answer");
  await swept("a turn refused, with the enemy's answer");
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "accepted");
  await press("Show the game's turn");
  await swept("a turn accepted, with the game's turn");
  expect(reports.filter(Boolean).join("\n")).toBe("");
});

// The same card on Cyanotype (design 35, item 7): the longest hint in words and the ring in a hand, then a turn refused
// with the opponent's answer, by made-up results (cyanotype-learn-review.ts). Each state's height, in both themes, is in
// cyanotype-learn.spec.ts.
test("layout of learning from mistakes on Cyanotype", async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await page.setViewportSize({ width: 1376, height: 952 });
  await declineGames(page.context());
  await loadStoredFile(page, cyanotypeLearn.learnFile("stored", { tries: cyanotypeLearn.TRIES,
    first: cyanotypeLearn.FIRST_MOVE_RIGHT }));
  const reports: string[] = [], press = (name: string) => card(page).getByRole("button", { name, exact: true }).click();
  const swept = async (state: string) => {
    reports.push(await sweep(page, `Cyanotype's /review, learning from mistakes, ${state}`, cardHolds));
    await page.setViewportSize({ width: 1376, height: 952 });
  };
  await openLearn(page);
  await press("Hint");
  await swept("the hint in words");
  await press("Next hint");
  await cyanotypeLearn.playMoves(page, cyanotypeLearn.BAD_TRY);
  await cardIs(page, "refused");
  await press("Show the opponent's answer");
  await swept("a turn refused, with the opponent's answer");
  expect(reports.filter(Boolean).join("\n")).toBe("");
});

// The area map's note in a review snapshot (design 30, item 9). Where the store has no map of a position, the note says
// "No map saved: review snapshots do no searches", wider than the board at 360 pixels. Where the board is narrower,
// the note ends with an ellipsis, its title gives it in full, and the board hides nothing sideways. The review file is
// the fixture's as an earlier engine's review, its results with no maps. The note does not depend on the height, so
// the sweep takes one.
test("layout of the area map's note in a review snapshot", async ({ page }) => {
  await keepBefore(page, ENGINE_KEY, { on: false });
  await reviewedGame(page, earlierReview(FIXTURE, { maps: false }));
  await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible({ timeout: 60_000 });
  // The map on, at the position before the game's last move. The game's end has a note of its own. The early
  // edition's test book does not hold this position.
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("t");
  const note = page.getByRole("status").filter({ hasText: /^No map saved/ });
  await expect(note).toHaveAttribute("title", "No map saved: review snapshots do no searches");
  // At 360 × 700 the note shows, and it is cut: the sweep then checks a note that ends with an ellipsis
  await page.setViewportSize({ width: 360, height: 700 });
  await expect(note).toBeVisible();
  expect(await note.evaluate(e => e.scrollWidth > e.clientWidth), "the note is cut at 360 pixels").toBe(true);
  expect(await sweep(page, "/review, a review snapshot with the area map's note", undefined, [700])).toBe("");
});

// The weak walls (design 30, "The weak walls"), a prototype: their switch in the board's margin beside the area map's,
// then their note or their legend. The site's engine (protocol 0.6.2) gives them, so the rings show, and the legend
// while the area map is off. The note or the legend fits the margin at every width, and its text ends with no
// ellipsis: a phone shows no title (decisions/product.md, "The review's one-line texts at 360 pixels"). On the review
// with the area map off and on, on the Analysis board and on the Openings page, at 360 × 700 and on a desktop. The
// review and the Analysis board show the fixture's position after 40 edges, which has rings (design 30, "Positions
// that show them"). The early edition's test book does not hold it.
test("layout of the weak walls", async ({ page }) => {
  /** The walls' rings, once their search has run. */
  const settled = () => expect(page.locator("g.walls circle").first()).toBeVisible({ timeout: 120_000 });
  const switchOn = () => expect(page.getByRole("button", { name: "Weak walls" })).toHaveAttribute("aria-pressed", "true");
  /** The walls' note, legend or reading that its line cuts with an ellipsis, and a note beside the walls' legend or
   *  reading: the two do not fit side by side at 360 pixels, so they never show together (design 30, "The weak
   *  walls", item 4). */
  const wallsFit: OwnRules = p => p.locator(".map-margin").evaluate(m => {
    const note = m.querySelector('[role="status"]'), legend = m.querySelector('div[aria-label="Weak walls"]');
    return [...m.querySelectorAll<HTMLElement>('[role="status"], div[aria-label="Weak walls"] > span')]
      .filter(e => e.textContent!.startsWith("Weak walls") || e.parentElement!.matches('[aria-label="Weak walls"]'))
      .filter(e => e.scrollWidth > e.clientWidth)
      .map(e => `the weak walls' text "${e.textContent}" is cut: ${e.scrollWidth} pixels in ${e.clientWidth}`)
      .concat(note && legend ? [`the note "${note.textContent}" shows beside the weak walls' "${legend.textContent}"`] : []);
  });
  const RINGS_AT = 40; // the fixture's position after 40 edges, which has rings
  const reports: string[] = [];
  await reviewedGame(page);
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 });
  await toMove(page, RINGS_AT);
  await page.keyboard.press("w");
  await switchOn();
  await settled();
  reports.push(await sweep(page, "/review, the weak walls on", wallsFit, [700, 1000]));
  // The area map too: its legend shows beside the two switches, or the walls' note in its place
  await page.keyboard.press("t");
  reports.push(await sweep(page, "/review, the weak walls and the area map", wallsFit, [700]));
  // The Analysis board keeps its own setting, and its area map is on by default
  await page.goto("/analysis#" + new URLSearchParams({ record: fixtureRecord(), at: String(RINGS_AT) }));
  await expect(page.getByRole("button", { name: "Weak walls" })).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("w");
  await switchOn();
  await settled();
  reports.push(await sweep(page, "/analysis, the weak walls on", wallsFit, [700, 1000]));
  // The Openings page takes the site's view, and with it the Analysis board's setting. Its engine waits at a book
  // position (design 32, item 5), so the note can stay "waiting" there.
  await page.goto("/openings");
  await expect(page.getByRole("button", { name: "Weak walls" })).toBeVisible({ timeout: 60_000 });
  await switchOn();
  reports.push(await sweep(page, "/openings, the weak walls on", wallsFit, [700]));
  expect(reports.filter(Boolean).join("\n")).toBe("");
});

// The book's table in the review's analysis column (design 32, items 3 and 10), after the game's first edge, by edge
// and by turn ("Review by"). By edge its six rows have edges of 6 and 7 characters. By turn it is turn 2's start, and
// its rows are whole turns of two edges: the best 8 and the best turn outside the book. The Report's end row turns the
// book on, and on a phone it opens the Analysis tab. At every size, the table fits its box, each head stays on one
// line, and the rows' quality label badges start at one place, after the edges' fixed width. By turn in a narrow box,
// a turn's second edge goes under its first. The test book is served by the dev and preview servers only, and the
// review shows the book in the early edition only: elsewhere the test is skipped.
test("layout of the book's table in a review", async ({ page }) => {
  const served = await page.request.get("/test-book/prototype/index.json");
  test.skip(!served.ok() || !(served.headers()["content-type"] ?? "").includes("json"), "the site serves no test book");
  // The visitor has answered the consent notice, which would cover the Report's row on a phone
  await keepAll(page, DECLINED);
  await page.goto("/review");
  test.skip(!(await page.getByRole("link", { name: "Early Access" }).count()), "not the early edition");
  await reviewedGame(page);
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 });
  for (const [judge, rows] of [["edge", 6], ["turn", 9]] as const) {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.evaluate(([k, j]) => localStorage.setItem(k, JSON.stringify({ judge: j })), [DISPLAY_KEY, judge] as const);
    await page.reload();
    await page.getByRole("button", { name: /^The game followed the book to its end/ }).click({ timeout: 300_000 });
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".mv.here")).toHaveText(/^A10-D9/);
    await expect(page.getByRole("region", { name: "Opening book" }).locator("tbody tr[data-move]")).toHaveCount(rows);
    const steady = await steadyMoveList(page, `/review by ${judge}, 360 pixels wide`);
    expect(await sweep(page, `/review, the book's table by ${judge}`, bookTableProblems)).toBe("");
    await page.setViewportSize({ width: 1400, height: 900 });
    steady.push(...await steadyMoveList(page, `/review by ${judge}, 1,400 pixels wide`));
    expect(steady).toEqual([]);
  }
});

/** The sentence under the book's table (design 32, item 6) keeps the move list in place: the move list's top does not
 *  move while the pointer goes over each row of the table, then while the focus does. The sentence changes on the way,
 *  else the check proves nothing. Gives the problems, each named by `where`. */
async function steadyMoveList(page: Page, where: string): Promise<string[]> {
  const book = page.getByRole("region", { name: "Opening book" });
  const rows = book.locator("tbody tr[data-item]");
  const count = await rows.count();
  if (!count) return [`${where}: the book's table has no rows`];
  // From the table's top, as a row that the pointer or the focus goes to scrolls the page on a phone
  const top = () => page.evaluate(() => {
    const list = document.querySelector(".movelist"), table = document.querySelector('[aria-label="Opening book"]');
    return list && table ? list.getBoundingClientRect().top - table.getBoundingClientRect().top : NaN;
  });
  const sentence = () => book.locator(".grid > div:not(.invisible)").first().textContent();
  await page.mouse.move(0, 0);
  const at = await top(), out: string[] = [], said = new Set([await sentence()]);
  for (const [how, go] of [["the pointer", (k: number) => rows.nth(k).hover()], ["the focus", (k: number) => rows.nth(k).focus()]] as const) {
    for (let k = 0; k < count; k++) {
      await go(k);
      said.add(await sentence());
      const now = await top();
      if (Math.abs(now - at) > 0.5) out.push(`${where}: with ${how} on row ${k + 1}, the move list moves ${Math.round(now - at)} pixels`);
    }
  }
  await page.keyboard.press("Escape");
  if (said.size < 2) out.push(`${where}: the sentence never changed, so the check proves nothing`);
  return out;
}

/** The book's table's own rules at the page's size: it fits its box, each head is one line box, and the rows' badges
 *  start at one place, though their edges differ in length. */
function bookTableProblems(page: Page) {
  return page.evaluate(() => {
    const table = document.querySelector('[aria-label="Opening book"] table');
    const heads = [...table?.querySelectorAll("thead th") ?? []];
    if (!table || !heads.length) return ["the book's table is not there"];
    const out: string[] = [];
    for (const head of heads) {
      const range = document.createRange();
      range.selectNodeContents(head);
      const lines = new Set([...range.getClientRects()].map(r => Math.round(r.top))).size;
      if (lines !== 1) out.push(`the head "${head.textContent?.trim()}" takes ${lines} lines`);
    }
    const box = table.parentElement!;
    if (table.scrollWidth > box.clientWidth) out.push(`the table is ${table.scrollWidth - box.clientWidth} pixels wider than its box`);
    // A row's badge is its second cell's image, whose name is its word
    const starts = new Set([...table.querySelectorAll('tbody td:nth-child(2) [role="img"]')]
      .map(b => Math.round(b.getBoundingClientRect().left)));
    if (starts.size !== 1) out.push(`the rows' badges start at ${starts.size} places`);
    const lengths = new Set([...table.querySelectorAll("tbody tr[data-move]")].map(r => r.getAttribute("data-move")!.length));
    if (lengths.size < 2) out.push("the rows' edges have one length, so the badges' places prove nothing");
    return out;
  });
}

// Openings (design 32, items 5 and 10): its first view at the start, with the book's table, and a fold of the move
// list open. Only where the build has Openings, which the test book's servers serve. The engine header has two states
// (design 06, item 7), and the case sweeps every size in each one. For the first sweep, the test holds the network's
// files, so the header's line says "Loading the engine's network…". Then it lets the files go, and the second sweep
// starts when the network has loaded. Without the hold, a sweep sees the words only while the network happens to load
// (abscls-0nax).
test("layout of /openings", async ({ page }) => {
  const served = await page.request.get("/test-book/prototype/index.json");
  test.skip(!served.ok() || !(served.headers()["content-type"] ?? "").includes("json"), "the site serves no test book");
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false });
  await page.goto("/about");
  test.skip(!(await page.locator('header a[href="/openings"]').count()), "a build without Openings");
  const release = await holdNetworks(page);
  await page.goto("/openings");
  await page.locator("button[aria-expanded]", { hasText: "instead of A10-D9" }).click({ timeout: 60_000 });
  await expect(page.locator('button[aria-expanded="true"]')).toHaveCount(1);
  const reports = await sweepBothStates(page, "/openings", release);
  expect(reports.filter(Boolean).join("\n")).toBe("");
});

// The sentence under the book's table keeps the move list in place (design 32, item 6), on Openings and on the
// Analysis board, by edge and by turn, at a desktop's size and a phone's: at turn 2's start, whose rows by turn are
// whole turns. The review's book table test checks the review. Only where the build has Openings.
test("the sentence under the book's table keeps the move list in place", async ({ browser }) => {
  test.setTimeout(240_000);
  const out: string[] = [];
  for (const size of [{ width: 1400, height: 900 }, { width: 360, height: 740 }]) {
    for (const judge of ["edge", "turn"]) {
      // A new browser each time: the Analysis board keeps its board and its choice of the book
      const phone = size.width < 400;
      const context = await browser.newContext({ viewport: size, isMobile: phone, hasTouch: phone });
      const page = await context.newPage();
      const served = await page.request.get("/test-book/prototype/index.json");
      if (!served.ok() || !(served.headers()["content-type"] ?? "").includes("json")) { await context.close(); test.skip(true, "the site serves no test book"); }
      await keepBefore(page, CONSENT_KEY, { games: "denied" });
      await keepBefore(page, ENGINE_KEY, { on: false });
      await keepBefore(page, DISPLAY_KEY, { judge });
      await page.goto("/about");
      if (!(await page.locator('header a[href="/openings"]').count())) { await context.close(); test.skip(true, "a build without Openings"); }
      await page.goto("/openings#record=A10-D9");
      await expect(page.locator('button.mv[aria-current="location"]')).toHaveAttribute("data-path", "A10-D9", { timeout: 60_000 });
      out.push(...await steadyMoveList(page, `/openings by ${judge}, ${size.width} pixels wide`));
      await page.goto("/analysis#" + new URLSearchParams({ record: "A10-D9", at: "1" }));
      await expect(page.locator('button.mv[aria-current="location"]')).toHaveAttribute("data-path", "A10-D9", { timeout: 60_000 });
      const book = page.getByRole("region", { name: "Opening book" });
      await book.getByRole("button", { name: "Book" }).click();
      out.push(...await steadyMoveList(page, `/analysis by ${judge}, ${size.width} pixels wide`));
      await context.close();
    }
  }
  expect(out).toEqual([]);
});

// The grey bars before the move list's rows (ReviewView.svelte, rowsDrawn) are one line a turn. In one column, by edge,
// a turn's row takes two, so the list grew where the player opened the Analysis tab before the rows came. The rows now
// come with the tab. The page opens the tab here as soon as it is there, when the list still shows its bars, and notes
// the list's size in each frame that shows it (a ResizeObserver reports before each paint).
for (const width of [360, 390])
  test(`the review's move list opens with its rows, not with bars of another height, at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(() => {
      const seen = { barsAtTap: false, painted: [] as string[] };
      Object.assign(window, { seen });
      const barsIn = (list: Element) => !!list.querySelector(':scope > [aria-hidden="true"][style*="repeating"]');
      const sizes = new ResizeObserver(([{ target }]) => {
        const { height } = target.getBoundingClientRect();
        if (height) seen.painted.push(barsIn(target) ? `bars, ${Math.round(height)} pixels` : "rows");
      });
      const opening = new MutationObserver(() => {
        const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(t => t.textContent === "Analysis");
        const list = document.querySelector("main.review:not([aria-busy]) .movelist");
        if (!tab || !list) return;
        opening.disconnect();
        seen.barsAtTap = barsIn(list);
        sizes.observe(list);
        tab.click();
      });
      opening.observe(document, { childList: true, subtree: true });
    });
    await openReviewFile(page, "tests/fixtures/book-turn-label-review.json",
                         { engine: { on: false, gpu: "off" }, consent: { games: "denied" }, display: { judge: "edge" } });
    const seen = () => page.evaluate(() => (window as unknown as { seen: { barsAtTap: boolean; painted: string[] } }).seen);
    await expect.poll(async () => (await seen()).painted).toContain("rows");
    const { barsAtTap, painted } = await seen();
    expect(barsAtTap, "the tab opens before the rows come").toBe(true);
    expect(painted.filter(state => state !== "rows"), "the list's sizes with the bars").toEqual([]);
    // The game's rows by edge do take two lines at this width
    const heights = await page.locator(".movelist .mv").evaluateAll(moves => new Set(moves.map(m =>
      Math.round(m.parentElement!.getBoundingClientRect().height))).size);
    expect(heights, "rows of one line and of two").toBeGreaterThan(1);
  });

/** Opens Practice in a game in progress, kept in this browser (hedgefund.ts, KeptPractice): the fixture's first 20
 *  edges, the player to move next, so that the bot does not search. */
async function practiceGame(page: Page) {
  const moves = fixtureRecord().replace(/\[[^\]]*\]/g, "").split(/\s+/).filter(t => /^[A-T]\d+-[A-T]\d+$/.test(t)).slice(0, 20);
  await keepBefore(page, PRACTICE_GAME_KEY, {
    version: 1, bot: { network: "b10c128-s66625408-d13350730", visits: 64, variety: "low" }, human: 0, name: "", seed: 1,
    moves, builds: [], started: new Date().toISOString(),
  });
  await page.goto("/practice");
  await expect(page.locator(".mv").first()).toBeVisible({ timeout: 120_000 });
}

test("layout of a practice game", async ({ page }) => {
  await practiceGame(page);
  expect(await sweep(page, "/practice in a game")).toBe("");
});

// Practice and the review at a width between 799 and 800 pixels, as a browser's zoom or a screen's scale gives it.
// Their one column, the fixed step bar and Cyanotype's hands under the board take one query, the one column's
// (ONE_COLUMN, packages/review/src/oneColumn.ts), so they agree at that width: the page has the one column's layout,
// or two columns with the side column as high as the script measures it. Chromium gives an iframe and an emulated
// window whole pixels, so each case starts a browser of its own, as its project starts one, at a scale of 1.5
// (Windows' 150 %): its window of 799 pixels is 1,199 device pixels, and its page is 799.33 pixels wide. The page log
// (page-log.ts) does not read that browser: a failure's evidence is the case's message and its numbers. On each site,
// a game in progress on Practice, and the review of the test game.
const BETWEEN = ["--force-device-scale-factor=1.5", "--window-size=799,900"];
/** The test's browser as its project starts it: its type, its launch options, its channel (Edge's project) and whether
 *  it shows its window. */
type Launch = { browser: Browser; launchOptions: LaunchOptions; channel?: string; headless: boolean };
/** What `check` finds on a page of a browser of its own (the test's, as its project starts it), between 799 and 800
 *  pixels wide, once `open` has opened it. Relative addresses go to `baseURL`. */
async function between({ browser, launchOptions, channel, headless }: Launch, baseURL: string,
                       open: (page: Page) => Promise<void>, check: (page: Page) => Promise<string[]>) {
  const own = await browser.browserType().launch({
    ...launchOptions, channel, headless, args: [...(launchOptions.args ?? []), ...BETWEEN],
  });
  try {
    const page = await (await own.newContext({ viewport: null, baseURL })).newPage();
    await open(page);
    await settle(page);
    const width = await page.evaluate(() => matchMedia("(799px < width < 800px)").matches ? null : visualViewport?.width);
    return width === null ? await check(page) : [`the page is ${width} pixels wide, not between 799 and 800`];
  } finally {
    await own.close();
  }
}

/** Where Practice's frame, the step bar's place and (with `hands`) the hands' place disagree with the one column's
 *  query. */
const practiceColumns = (hands: boolean) => (page: Page) => page.evaluate(({ query, hands }) => {
  const out: string[] = [], one = matchMedia(query).matches, matches = one ? "matches" : "does not match";
  const bar = document.querySelector(".step-dock"), main = bar?.closest("main");
  const columns = main ? getComputedStyle(main).gridTemplateColumns.split(" ").length : 0;
  if (columns !== (one ? 1 : 2)) out.push(`the frame has ${columns} columns, and the one column's query ${matches}`);
  if (bar && (getComputedStyle(bar).position === "fixed") !== one)
    out.push(`the step bar is ${one ? "not " : ""}fixed to the window's foot, and the one column's query ${matches}`);
  if (hands && !!document.querySelector(".hands-panel") === one)
    out.push(`the hands are ${one ? "in their panel" : "under the board"}, and the one column's query ${matches}`);
  return out;
}, { query: ONE_COLUMN, hands });

/** Where the review's columns disagree with the one column's query. Three checks: the review's column count, the side
 *  column's height outside the one column (the height to the window's bottom that the script measures, --side-h), and
 *  each media query of the review's own styles (its rules' selectors name `.review`) that turns between 798 and 800
 *  pixels. Such a query must match here as the one column's query does when it matches at 798 pixels, and else as its
 *  negation. Two frames of 798 and 800 pixels read each query at those widths. (At a scale of 1.5, a frame of 799
 *  pixels has no page of 799 pixels.) */
const reviewColumns = (page: Page) => page.evaluate(query => {
  const out: string[] = [], one = matchMedia(query).matches, matches = one ? "matches" : "does not match";
  const review = document.querySelector<HTMLElement>("main.review"), side = review?.querySelector<HTMLElement>(".side");
  if (!review || !side) return ["the page has no review"];
  const columns = getComputedStyle(review).gridTemplateColumns.split(" ").length;
  if ((columns === 1) !== one) out.push(`the review has ${columns} columns, and the one column's query ${matches}`);
  // The skeleton has the review's columns, but no height that the script measured (--side-h). A height that is not
  // measured fails the check too.
  if (review.ariaBusy === "true") return ["the page shows the review's skeleton, not the review"];
  const measured = parseFloat(side.style.getPropertyValue("--side-h")), height = side.getBoundingClientRect().height;
  if (!one && !(Math.abs(height - measured) <= 1))
    out.push(`the side column is ${height.toFixed(1)} pixels high, not the ${measured.toFixed(1)} that the script ` +
             `measures, and the one column's query ${matches}`);
  const queries = new Set<string>();
  const walk = (rules: CSSRuleList) => {
    for (const r of rules) {
      if (r instanceof CSSMediaRule && [...r.cssRules].some(i => i instanceof CSSStyleRule && i.selectorText.includes(".review")))
        queries.add(r.conditionText);
      if (r instanceof CSSGroupingRule) walk(r.cssRules);
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules); } catch { /* a sheet of another origin: its rules are not the review's */ }
  }
  const frameOf = (width: number) => {
    const frame = document.createElement("iframe");
    frame.style.cssText = `position: absolute; top: 0; left: 0; width: ${width}px; height: 20px; border: 0; visibility: hidden`;
    document.body.append(frame);
    frame.getBoundingClientRect(); // lays the frame out, so that its page has the frame's width
    return frame.contentWindow!;
  };
  const narrow = frameOf(798), broad = frameOf(800);
  if (!narrow.matchMedia(query).matches || broad.matchMedia(query).matches)
    out.push(`the frames of 798 and 800 pixels read the one column's query as ${narrow.innerWidth} and ${broad.innerWidth} ` +
             "pixels wide");
  for (const q of queries) {
    const below = narrow.matchMedia(q).matches, now = matchMedia(q).matches;
    if (below !== broad.matchMedia(q).matches && now !== (below ? one : !one))
      out.push(`the review's query ${q} ${now ? "matches" : "does not match"}, and the one column's query ${matches}`);
  }
  return out;
}, ONE_COLUMN);

test("a practice game's one column between 799 and 800 pixels wide", async ({ browser, launchOptions, channel, headless, baseURL }) => {
  const launch = { browser, launchOptions, channel, headless };
  expect(await between(launch, baseURL!, practiceGame, practiceColumns(false))).toEqual([]);
});

test("a practice game's one column on Mistak between 799 and 800 pixels wide", async ({ browser, launchOptions, channel, headless }) => {
  test.skip(!MISTAK, NO_PREVIEW["Mistak"]);
  const launch = { browser, launchOptions, channel, headless };
  expect(await between(launch, MISTAK!, practiceGameOn, practiceColumns(false))).toEqual([]);
});

test("a practice game's one column on Cyanotype between 799 and 800 pixels wide", async ({ browser, launchOptions, channel, headless, page }) => {
  const launch = { browser, launchOptions, channel, headless }, model = await cyanotypeBot(page);
  expect(await between(launch, CYANOTYPE!, p => cyanotypePracticeGame(p, model), practiceColumns(true))).toEqual([]);
});

test("a review's one column between 799 and 800 pixels wide", async ({ browser, launchOptions, channel, headless, baseURL }) => {
  const launch = { browser, launchOptions, channel, headless };
  expect(await between(launch, baseURL!, page => openReviewFile(page, FIXTURE), reviewColumns)).toEqual([]);
});

test("a review's one column on Cyanotype between 799 and 800 pixels wide", async ({ browser, launchOptions, channel, headless, page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  const launch = { browser, launchOptions, channel, headless };
  expect(await between(launch, CYANOTYPE!, reviewStoredFile, reviewColumns)).toEqual([]);
});

/** Where the step bar on a phone fails, as text: at every 100 pixels down the page, the board in view and the step back
 *  not in view or under something, and at the page's end, its last move under the bar. */
function stepBarProblems(page: Page) {
  return page.evaluate(async () => {
    const out: string[] = [];
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const scroller = document.scrollingElement!, board = document.querySelector("svg.board")!;
    const back = document.querySelector<HTMLElement>('.step-dock [aria-label="Back"]')!;
    for (let y = 0; ; y += 100) {
      scroller.scrollTop = y;
      await frame();
      const b = board.getBoundingClientRect(), r = back.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (b.bottom > 0 && b.top < innerHeight && (r.top < 0 || r.bottom > innerHeight || !back.contains(hit)))
        out.push(`at ${y} pixels down, the board is in view and the step back is not`);
      if (scroller.scrollTop < y) break;
    }
    // The move list scrolls in its own box where it is taller than its room (moveList.ts, MOVE_LIST): its end too.
    for (const list of document.querySelectorAll(".movelist")) list.scrollTop = list.scrollHeight;
    await frame();
    const moves = document.querySelectorAll(".mv"), last = moves[moves.length - 1].getBoundingClientRect();
    if (last.bottom > document.querySelector(".step-dock")!.getBoundingClientRect().top)
      out.push("at the page's end, the step bar covers the last move");
    return out;
  });
}

// The step bar gives the page its height (--step-dock) where it is fixed to the window's foot, in one column. In a wider
// window no style reads the height, and a write on <html> computes the style of every element again (StepBar.svelte).
test("the step bar gives the page its height in one column alone", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 657 });
  await openReviewFile(page, "tests/fixtures/hedgefund-review.json",
                       { engine: { on: false, gpu: "off" }, consent: { games: "denied" } });
  const height = () => settle(page).then(() => page.evaluate(() => {
    const bar = document.querySelector(".step-dock")!.getBoundingClientRect().height;
    const given = document.documentElement.style.getPropertyValue("--step-dock");
    const room = parseFloat(getComputedStyle(document.getElementById("page")!).paddingBottom);
    return { given: given && Math.round(parseFloat(given) - bar), room: Math.round(room - bar) === 0 };
  }));
  const beside = { given: "", room: false }, fixed = { given: 0, room: true };
  expect(await height(), "three columns").toEqual(beside);
  await page.setViewportSize({ width: 390, height: 760 });
  await expect.poll(height, "one column").toEqual(fixed);
  await page.setViewportSize({ width: 1366, height: 657 });
  await expect.poll(height, "three columns again").toEqual(beside);
});

// The step bar on a phone (design 06, item 4): on a touch screen of 360 × 640, the bar is fixed to the window's foot,
// on the review, the Analysis board, Openings (where the build has it) and Practice. The visitor has answered the
// consent notice, which covers the bar until they choose: a build that stores practice games, as CI's, asks for it.
test("the step bar on a phone", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
  await keepAll(context, DECLINED);
  const page = await context.newPage();
  const record = fixtureRecord();
  const found: string[] = [];
  await reviewedGame(page);
  await expect(page.getByText(/^Review done/).first()).toBeVisible({ timeout: 300_000 });
  for (const problem of await stepBarProblems(page)) found.push(`/review: ${problem}`);
  await page.goto("/analysis#" + new URLSearchParams({ record }));
  await expect(page.locator(".mv").first()).toBeVisible({ timeout: 60_000 });
  for (const problem of await stepBarProblems(page)) found.push(`/analysis: ${problem}`);
  // Openings, where the build has it (design 32, item 10)
  if (await page.locator('header a[href="/openings"]').count()) {
    await page.goto("/openings#" + new URLSearchParams({ record: "D10-G9 N11-Q10" }));
    await expect(page.locator('button.mv[aria-current="location"]')).toHaveAttribute("data-path", "D10-G9 N11-Q10", { timeout: 60_000 });
    for (const problem of await stepBarProblems(page)) found.push(`/openings: ${problem}`);
  }
  await practiceGame(page);
  for (const problem of await stepBarProblems(page)) found.push(`/practice: ${problem}`);
  await context.close();
  expect(found.join("\n")).toBe("");
});
