// The candidates table's columns (ReviewView.svelte, design 06, item 12): each column holds its widest text, in the
// page's font, at every position of a review, on Hedge School, Cyanotype and Mistak, with and without the Draw column.
// At each window and each position: every header and cell of the fixed columns fits its column; the Move column holds
// its header (with its mark, where it is a button); no name passes its cell; a name that is smaller or cut makes the
// Move header a button; the box scrolls sideways only where it is narrower than the table's least width. At each
// window: the columns keep their widths from position to position, no name is cut at 1366 px and wider, and the Lead
// column keeps its own width (4.75rem, 5.5rem from a 24rem box) where the box has room, or its widest text where that
// is wider (abscls-8tl1.78). Mistak's table has no Lead column: Tak's engine gives no lead (game.ts, `noLead`;
// abscls-shfz.18.43). Hedge School's names keep one size at every position, at 360 and 390 px (abscls-os8k).
// The engine is off, so that the pages show the stored results.
// Run: npx playwright test tests/table-columns.spec.ts --project=chromium. In CI's Linux font on another system:
// HS_TEST_FONTS=<a folder with DejaVuSans.ttf and DejaVuSans-Bold.ttf> (page-log.ts).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import type { ReviewFileInput } from "./review-file.ts";
import { edgeName, parseEdge, type Edge } from "../src/lib/engine/notation.ts";
import { changed, FIXTURE, openReview } from "./win-review.ts";
import { CYANOTYPE, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, openMistakReview, readMistakReview } from "./mistak-review.ts";
import { tableBox } from "./move-header.ts";

const WINDOWS = [[320, 700], [360, 780], [390, 844], [1366, 768], [1376, 768], [1920, 1080]] as const;

/** The fixture with a draw chance in each result (draw-chance.spec.ts's): the first candidate's 99.96%. */
const withDraws = () => changed("draws-review.json", (value, place) => {
  value.draw = place === undefined ? 0.125 : place ? 0.0625 : 0.9996;
});
/** Mistak's review with no draw chance in its results. */
function mistakNoDraws(): ReviewFileInput {
  const file = readMistakReview();
  for (const [, value] of file.analyses as [string, { draw?: number; candidates?: { draw?: number }[] }][]) {
    if (!value?.candidates) continue;
    delete value.draw;
    for (const c of value.candidates) delete c.draw;
  }
  return { name: "no-draws-review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };
}

/** In the page, after two frames: the table's problems at this position, its columns' widths, the Move column's least
 *  width (its word and its mark, as the button lays them out, with the cell's padding), the Lead column's place (-1:
 *  none) and its texts. A text's width is its content's, in fractions of a pixel (win-review.ts, fits). */
async function readColumns(box: Element) {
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
  const leadAt = heads.findIndex(th => th.textContent!.trim() === "Lead");
  return { problems, cut, cols: heads.map(th => th.getBoundingClientRect().width), box: box.clientWidth, move, leadAt,
           leads: leadAt < 0 ? [] : rows.map(tr => tr.children[leadAt].textContent!.trim()),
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

/** Every window and every position: the table's problems, each with where it shows. `sides`: the players' names.
 *  `lead`: whether the table has a Lead column (false: the game's engine gives no lead, Mistak's). */
async function checkColumns(page: Page, sides: string[], lead = true) {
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
    let last: Awaited<ReturnType<typeof readColumns>> | null = null, cut = 0;
    for (let k = 0; k < n; k++) {
      if (k) await page.keyboard.press("ArrowRight");
      const t = await tableBox(page).evaluate(readColumns);
      for (const p of t.problems) if (!seen.has(p)) { seen.add(p); found.push(`${at}, position ${k}: ${p}`); }
      if (last && t.cols.some((w, i) => Math.abs(w - last!.cols[i]) > 0.5))
        found.push(`${at}, position ${k}: the columns ${t.cols.map(w => w.toFixed(1))} `
          + `were ${last.cols.map(w => w.toFixed(1))}`);
      t.leads.forEach(l => leads.add(l));
      if ((t.leadAt >= 0) !== lead && !seen.has("lead")) {
        seen.add("lead");
        found.push(`${at}, position ${k}: ${lead ? "no Lead column" : "a Lead column"}`);
      }
      cut += t.cut;
      last = t;
    }
    if (width >= 1366 && cut) found.push(`${at}: ${cut} names are cut`);
    // The Lead column's rule, where the box has room: the Move column wider than its least width. Where the box has
    // less room, the other columns give theirs, each down to its widest text, and the Move column keeps its least.
    const { cols, box, rem, move, padding, leadAt } = last!;
    const own = (box >= 24 * rem ? 5.5 : 4.75) * rem;
    if (leadAt >= 0 && cols[1] > Math.ceil(move) + 0.5) {
      const texts: [string[], string[]] = [[...leads], sides];
      const width = Math.max(own, Math.ceil(await tableBox(page).evaluate(leadNeed, texts) + padding));
      if (Math.abs(cols[leadAt] - width) > 0.5)
        found.push(`${at}: the Lead column is ${cols[leadAt]} px, not ${width}`);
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

/** In the page: the names' font sizes in px, the names that are cut while their cell has room for them (the slot cuts
 *  them), and the widest name's width at its cell's size, in em, in the rows' weights (the view's measure). */
function readNames(box: Element) {
  const names = [...box.querySelectorAll<HTMLElement>("[data-name]")], range = document.createRange();
  const textWidth = (el: Element) => { range.selectNodeContents(el); return range.getBoundingClientRect().width; };
  const room = (el: Element) => {
    const td = el.closest("td")!, s = getComputedStyle(td);
    return td.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  };
  const probe = document.createElement("span");
  probe.style.cssText = "position: absolute; visibility: hidden; white-space: pre";
  box.append(probe);
  const em = Math.max(...names.flatMap(el => [400, 600].map(weight => {
    probe.textContent = el.textContent;
    probe.style.fontWeight = String(weight);
    return probe.getBoundingClientRect().width / parseFloat(getComputedStyle(el.closest("td")!).fontSize);
  })));
  probe.remove();
  return { sizes: names.map(el => parseFloat(getComputedStyle(el).fontSize)), em,
           cut: names.filter(el => textWidth(el) > el.clientWidth + 0.5 && textWidth(el) <= room(el) + 0.5)
             .map(el => el.textContent) };
}

// Hedge School's names keep one size through a review (design 06, item 12): their slot is as wide as the review's
// widest name, measured when the review opens, so the names do not get smaller at the first position that has a wider
// name (abscls-os8k). The fixture's widest name is not at its first position. At 390 px the names are smaller than
// their full size, and the slot sets their size. At 360 px they are at their least size (70%), and the Move column is
// narrower than the review's widest names at that size: those are cut by their cell, and the slot cuts none.
for (const width of [360, 390])
  test(`Hedge School's table at ${width} px: the names keep one size at every position`, async ({ page }) => {
    await openReview(page, FIXTURE, width);
    await page.setViewportSize({ width, height: 780 });
    const tab = page.getByRole("tab", { name: "Analysis", exact: true });
    if (await tab.isVisible()) await tab.click();
    await expect(tableBox(page)).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Home");
    const n = await positions(page), found: string[] = [];
    expect(n, "the review's positions").toBeGreaterThan(1);
    let size = 0, firstEm = 0, widestEm = 0; // size: the first names' font size in px (0 until a position has names)
    for (let k = 0; k < n; k++) {
      if (k) await page.keyboard.press("ArrowRight");
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const t = await tableBox(page).evaluate(readNames);
      if (!t.sizes.length) continue;
      if (!size) { size = t.sizes[0]; firstEm = t.em; }
      widestEm = Math.max(widestEm, t.em);
      for (const s of new Set(t.sizes))
        if (Math.abs(s - size) > 0.01)
          found.push(`position ${k}: a name at ${s.toFixed(2)} px, not ${size.toFixed(2)}`);
      for (const name of t.cut) found.push(`position ${k}: the name ${name} is cut, and its cell has room for it`);
    }
    expect(firstEm, "the first position's widest name, narrower than the review's").toBeLessThan(widestEm - 0.01);
    expect(found).toEqual([]);
  });

/** The fixture with a stored variation: Red's M10-N11 in place of the game's K9-N11, then Blue's turn. Its last
 *  position has a stored result, made of the one after the game's first edge, whose two candidates (Red's edges from M10) have
 *  names wider than each name of the game's results: the game's candidates from M to M, the widest names of all, are
 *  left out. */
const VARIATION = ["M10-N11", "D9-G10", "D10-G9"], WIDE_NAMES = ["M10-M13", "M10-O13"];
const variationPath = (n: number) => ["A10-D9", "N11-Q10", ...VARIATION.slice(0, n)].join(" ");
function withWideVariation(): ReviewFileInput {
  const f = JSON.parse(readFileSync(FIXTURE, "utf8")), start = "|A10-D9";
  const analyses = f.analyses as [string, { candidates: { edge: Edge }[] }][];
  for (const [, result] of analyses)
    result.candidates = result.candidates.filter(c => !/^M.*-M/.test(edgeName(c.edge)));
  const results = analyses.filter(([key]) => key.endsWith(start));
  expect(results.length, "the fixture's results after its first edge").toBeGreaterThan(0);
  for (const [key, result] of results) {
    const candidates = WIDE_NAMES.map(parseEdge).map((edge, i) => ({ ...result.candidates[i], edge, line: [edge] }));
    analyses.push([`${key.slice(0, -start.length)}|${variationPath(VARIATION.length)}`, { ...result, candidates }]);
  }
  f.branches = { version: 2, nodes: VARIATION.map((_, i) => [variationPath(i + 1), 0]) };
  return { name: "wide-variation.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(f)) };
}

// The slot's measure at the open takes the stored variations' results too (abscls-snuy): a step into a variation whose
// names are wider than each name of the game leaves the names' size as it was. The slot sets the size where the names
// are smaller than their cell's text and larger than their least size: at 390 px in Segoe UI, and in a wider window in
// DejaVu Sans (HS_TEST_FONTS). So the case reads the size at each of these widths before the step and after it, and
// makes sure that the slot sets it at one of them.
test("Hedge School's table from 390 px: a step into a stored variation with wider names keeps the names' size",
  async ({ page }) => {
    await openReview(page, withWideVariation(), 390);
    const tab = page.getByRole("tab", { name: "Analysis", exact: true }), names = tableBox(page).locator("[data-name]");
    await tab.click();
    const read = async () => {
      const out: { width: number; share: number; em: number }[] = [];
      for (const width of [390, 420, 450, 480]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const { sizes, em, cut } = await tableBox(page).evaluate(readNames);
        const cell = await names.first().evaluate(el => parseFloat(getComputedStyle(el.closest("td")!).fontSize));
        expect(new Set(sizes).size, `the names' sizes at ${width} px`).toBe(1);
        expect(cut, `the names that the slot cuts at ${width} px`).toEqual([]);
        out.push({ width, share: Math.round(1000 * sizes[0] / cell) / 1000, em });
      }
      return out;
    };
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Home");
    for (let k = 0; k < 2; k++) await page.keyboard.press("ArrowRight");
    await expect(names.filter({ hasText: VARIATION[0] })).toBeVisible();
    const before = await read();
    await page.locator(`button.mv[data-path="${variationPath(VARIATION.length)}"]`).click();
    await expect(names.filter({ hasText: WIDE_NAMES[0] })).toBeVisible();
    const after = await read();
    expect(after[0].em, "the variation's widest name, wider than the game's").toBeGreaterThan(before[0].em + 0.01);
    const bySlot = before.filter(b => b.share > 0.705 && b.share < 0.995);
    expect(bySlot, "the widths where the slot sets the size").not.toEqual([]);
    const shares = (all: typeof before) => all.map(b => `${b.width} px: ${b.share}`);
    expect(shares(after), "the names' size as a share of their cell's text").toEqual(shares(before));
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
  test(`Mistak's table, ${draws ? "with" : "without"} the Draw column: each column holds its widest text, and no Lead`,
    async ({ page }) => {
      test.skip(!MISTAK, NO_MISTAK);
      await openMistakReview(page, draws ? MISTAK_REVIEW : mistakNoDraws());
      expect(await checkColumns(page, ["White", "Black"], false)).toEqual([]);
    });
