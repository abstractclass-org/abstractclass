// The candidates table's columns (ReviewView.svelte, design 06, item 12): each column holds its widest text, in the
// page's font, at every position of a review, on Hedge School, Cyanotype and Mistak, with and without the Draw column.
// At each window and each position: every header and cell of the fixed columns fits its column; the Move column holds
// its header (with its mark, where it is a button); no name passes its cell; a name that is smaller or cut makes the
// Move header a button; the box scrolls sideways only where it is narrower than the table's least width. At each
// window: the columns keep their widths from position to position, no name is cut at 1366 px and wider, and the Lead
// column keeps its own width (4.75rem, 5.5rem from a 24rem box) where the box has room, or its widest text where that
// is wider (abscls-8tl1.78). The engine is off, so that the pages show the stored results.
// Run: npx playwright test tests/table-columns.spec.ts --project=chromium. In CI's Linux font on another system:
// HS_TEST_FONTS=<a folder with DejaVuSans.ttf and DejaVuSans-Bold.ttf> (page-log.ts).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
import { loadReviewFile, type ReviewFileInput } from "./review-file.ts";
import { changed, FIXTURE, openReview } from "./win-review.ts";
import { CYANOTYPE, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { ENGINE_KEY as MISTAK_ENGINE_KEY } from "../../mistak/src/lib/site.ts";

const MISTAK = process.env.MISTAK_BASE_URL;
const MISTAK_REVIEW = "tests/fixtures/mistak-review.json";
const WINDOWS = [[320, 700], [360, 780], [390, 844], [1366, 768], [1376, 768], [1920, 1080]] as const;

/** The fixture with a draw chance in each result (draw-chance.spec.ts's): the first candidate's 99.96%. */
const withDraws = () => changed("draws-review.json", (value, place) => {
  value.draw = place === undefined ? 0.125 : place ? 0.0625 : 0.9996;
});
/** Mistak's review with no draw chance in its results. */
function mistakNoDraws(): ReviewFileInput {
  const file: { analyses: [string, { draw?: number; candidates?: { draw?: number }[] }][] } =
    JSON.parse(readFileSync(MISTAK_REVIEW, "utf8"));
  for (const [, value] of file.analyses) {
    if (!value?.candidates) continue;
    delete value.draw;
    for (const c of value.candidates) delete c.draw;
  }
  return { name: "no-draws-review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };
}

async function openMistak(page: Page, file: ReviewFileInput) {
  await keepBefore(page, MISTAK_ENGINE_KEY, { on: false });
  await page.goto(new URL("/review", MISTAK).href);
  await loadReviewFile(page, file);
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
}

const tableBox = (page: Page) => page.locator("div[class*='@container/candidates']").filter({ visible: true }).first();

/** In the page, after two frames: the table's problems at this position, its columns' widths, the Move column's least
 *  width (its word and its mark, as the button lays them out, with the cell's padding) and the Lead column's texts.
 *  A text's width is its content's, in fractions of a pixel (win-review.ts, fits). */
async function readTable(box: Element) {
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const table = box.querySelector("table")!;
  const range = document.createRange();
  const textWidth = (el: Element) => { range.selectNodeContents(el); return range.getBoundingClientRect().width; };
  const padding = (el: Element) => {
    const s = getComputedStyle(el);
    return parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
  };
  const heads = [...table.querySelectorAll("thead th")], rows = [...table.querySelectorAll("tbody tr[data-rank]")];
  const problems: string[] = [];
  heads.forEach((th, c) => {
    for (const cell of [th, ...(c === 1 ? [] : rows.map(tr => tr.children[c]))]) {
      const need = textWidth(cell), room = cell.getBoundingClientRect().width - padding(cell);
      if (need > room + 0.05)
        problems.push(`${th.textContent!.trim()}: "${cell.textContent!.trim()}" needs ${need.toFixed(1)} px, `
          + `has ${room.toFixed(1)}`);
    }
  });
  let short = false, cut = 0;
  for (const name of table.querySelectorAll<HTMLElement>("[data-name]")) {
    const td = name.closest("td")!;
    const right = td.getBoundingClientRect().right - parseFloat(getComputedStyle(td).paddingRight);
    if (name.getBoundingClientRect().right > right + 0.5) problems.push(`the name ${name.textContent} passes its cell`);
    const isCut = textWidth(name) > name.clientWidth + 0.5;
    if (isCut) cut++;
    short ||= isCut || parseFloat(getComputedStyle(name).fontSize) < parseFloat(getComputedStyle(td).fontSize) - 0.05;
  }
  if (short && !heads[1].querySelector("button"))
    problems.push("a name is smaller or cut, and the Move header is no button");
  const least = parseFloat(getComputedStyle(table).minWidth) || 0, sideways = box.scrollWidth > box.clientWidth;
  if (sideways !== least > box.clientWidth + 0.5)
    problems.push(`the box ${sideways ? "scrolls" : "does not scroll"} sideways: ${box.clientWidth} px, `
      + `the table's least width ${least}`);
  const probe = document.createElement("span");
  probe.style.cssText = "position: absolute; visibility: hidden; white-space: pre; display: inline-flex; gap: 0.3em; "
    + "font-weight: 500";
  const mark = Object.assign(document.createElement("span"), { textContent: "›" });
  probe.replaceChildren(heads[1].textContent!.replace(/[›‹]/g, "").trim(), mark);
  box.append(probe);
  const move = probe.getBoundingClientRect().width + padding(heads[1]);
  probe.remove();
  return { problems, cut, cols: heads.map(th => th.getBoundingClientRect().width), box: box.clientWidth, move,
           leads: rows.map(tr => tr.children[heads.length - 2].textContent!.trim()),
           rem: parseFloat(getComputedStyle(document.documentElement).fontSize), padding: padding(heads[0]) };
}

/** In the page: the Lead column's need, as the view measures it (measureColumns): its header in medium, and each lead
 *  text in the first row's semibold, each digit as an 8, for either side. */
function leadNeed(box: Element, [leads, sides]: [string[], string[]]) {
  const probe = document.createElement("span");
  probe.style.cssText = "position: absolute; visibility: hidden; white-space: pre";
  box.append(probe);
  const width = (text: string, weight: number) => {
    probe.textContent = text;
    probe.style.fontWeight = String(weight);
    return probe.getBoundingClientRect().width;
  };
  const forms = leads.flatMap(t => {
    const lead = /^\S+ (\+.*)$/.exec(t.replace(/\d/g, "8"));
    return lead ? sides.map(side => `${side} ${lead[1]}`) : [t.replace(/\d/g, "8")];
  });
  const need = Math.max(width("Lead", 500), ...forms.map(t => width(t, 600)));
  probe.remove();
  return need;
}

/** The position's number and the number of positions, from the side's "Edge 11 of 101" (or "Move", "Ply"). */
const positions = async (page: Page) => {
  const m = (await page.locator("section.side").first().innerText()).match(/(?:Edge|Move|Ply) \d+ of (\d+)/);
  return m ? Number(m[1]) : 0;
};

/** Every window and every position: the table's problems, each with where it shows. `sides`: the players' names. */
async function checkColumns(page: Page, sides: string[]) {
  const n = await positions(page);
  expect(n, "the review's positions").toBeGreaterThan(1);
  const found: string[] = [];
  for (const [width, height] of WINDOWS) {
    const at = `${width}x${height}`;
    await page.setViewportSize({ width, height });
    // Two frames, so that the page has its layout at this size: a wide window has no tabs
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const tab = page.getByRole("tab", { name: "Analysis", exact: true });
    if (await tab.isVisible()) await tab.click();
    await expect(tableBox(page)).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Home");
    const seen = new Set<string>(), leads = new Set<string>();
    let last: Awaited<ReturnType<typeof readTable>> | null = null, cut = 0;
    for (let k = 0; k < n; k++) {
      if (k) await page.keyboard.press("ArrowRight");
      const t = await tableBox(page).evaluate(readTable);
      for (const p of t.problems) if (!seen.has(p)) { seen.add(p); found.push(`${at}, position ${k}: ${p}`); }
      if (last && t.cols.some((w, i) => Math.abs(w - last!.cols[i]) > 0.5))
        found.push(`${at}, position ${k}: the columns ${t.cols.map(w => w.toFixed(1))} `
          + `were ${last.cols.map(w => w.toFixed(1))}`);
      t.leads.forEach(l => leads.add(l));
      cut += t.cut;
      last = t;
    }
    if (width >= 1366 && cut) found.push(`${at}: ${cut} names are cut`);
    // The Lead column's rule, where the box has room: the Move column wider than its least width. Where the box has
    // less room, the other columns give theirs, each down to its widest text, and the Move column keeps its least.
    const { cols, box, rem, move, padding } = last!;
    const lead = cols[cols.length - 2], own = (box >= 24 * rem ? 5.5 : 4.75) * rem;
    if (cols[1] > Math.ceil(move) + 0.5) {
      const texts: [string[], string[]] = [[...leads], sides];
      const width = Math.max(own, Math.ceil(await tableBox(page).evaluate(leadNeed, texts) + padding));
      if (Math.abs(lead - width) > 0.5) found.push(`${at}: the Lead column is ${lead} px, not ${width}`);
    }
  }
  return found;
}

test.describe.configure({ timeout: 600_000 });

for (const draws of [false, true])
  test(`Hedge School's table, ${draws ? "with" : "without"} the Draw column: each column holds its widest text`,
    async ({ page }) => {
      await openReview(page, draws ? withDraws() : FIXTURE, 1920);
      expect(await checkColumns(page, ["Blue", "Red"])).toEqual([]);
    });

test("Cyanotype's table: each column holds its widest text", async ({ page }) => {
  const why = await noReview(page);
  test.skip(!!why, why);
  await reviewStoredFile(page);
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  expect(CYANOTYPE).toBeTruthy();
  expect(await checkColumns(page, ["Blue", "Red"])).toEqual([]);
});

for (const draws of [true, false])
  test(`Mistak's table, ${draws ? "with" : "without"} the Draw column: each column holds its widest text`,
    async ({ page }) => {
      test.skip(!MISTAK, "MISTAK_BASE_URL gives no Mistak preview");
      await openMistak(page, draws ? MISTAK_REVIEW : mistakNoDraws());
      expect(await checkColumns(page, ["White", "Black"])).toEqual([]);
    });
