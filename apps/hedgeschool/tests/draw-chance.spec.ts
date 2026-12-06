// The draw chance in the shared view (design 34, "Draws"), where the results have one: the win-chance bar and the gauge
// in three parts (Blue's win, the draw and Red's win), their texts adding up to 100.0%, and the three chances in their
// tooltips; and in the analysis table, the mover's own win with the draw beside it. On a phone, where the Draw column
// has no room, the moves keep theirs and the table scrolls sideways. On the layout test's game with a draw chance
// written into its stored results (Enclosure's engine gives none), and on the game as it is, which shows no draw
// chance. And the loss of a move with no lead after it, as the last move's of a game with its own result: in the win
// chance. With the engine off, so that the page shows the stored results.
// Run: npx playwright test tests/draw-chance.spec.ts --project=chromium.
import { expect, test, type Page } from "./page-log.ts";
import { openReviewFile, type ReviewFileInput } from "./review-file.ts";
import { readTable, tableBox, toMove } from "./move-header.ts";
import { changed, fits, FIXTURE } from "./win-review.ts";

/** The fixture with a draw chance in each result, and in each of its candidates: 0.9996 for the first, which
 *  reads as the widest text. After the 10th edge, Red is to play, and the result is Blue's win chance 0.471717497 with
 *  the draw 0.125: Blue wins 40.9%, the draw 12.5% and Red wins 46.6%. The first two candidates' win chances are
 *  0.463103701 and 0.606932398: Red's own wins <0.1% and 36.2%, with the draws >99.9% and 6.2% (by the largest
 *  remainder: 57.6% + 6.2% + 36.2%, where each rounded alone would give 6.3% and 100.1% in all). */
const withDraws = () => changed("draws-review.json", (value, place) => {
  value.draw = place === undefined ? 0.125 : place ? 0.0625 : 0.9996;
});

const open = async (page: Page, file: ReviewFileInput, win: "bar" | "gauge", [width, height] = [1376, 952]) => {
  await page.setViewportSize({ width, height });
  await openReviewFile(page, file, { engine: { on: false }, consent: { games: "denied" }, display: { win } });
  await toMove(page, 10);
  await expect(page.locator("section.side")).toContainText("Edge 11 of ");
};
/** The width of the Move column, and the box's height with no scroll bar under its rows, in px. */
const moveColumn = (page: Page) => tableBox(page).locator("[data-move-head]").evaluate(el => el.getBoundingClientRect().width);
const rowsRoom = (page: Page) => tableBox(page).evaluate(el => el.clientHeight);
const headers = (page: Page) => tableBox(page).locator("th").allTextContents();
/** Whether the Draw column's header and its widest text, the first row's ">99.9%", have room, and the win column's
 *  texts beside it, the mover's own wins. */
async function drawColumnFits(page: Page) {
  const rows = tableBox(page).locator("tr[data-rank]");
  for (const cell of [tableBox(page).locator("th").nth(3), rows.first().locator("td:nth-child(4)"),
                      rows.nth(0).locator("td:nth-child(3)"), rows.nth(1).locator("td:nth-child(3)")])
    expect(await fits(cell), await cell.innerText()).toBe(true);
}
const THREE = "Win chance from the engine's search · Blue wins 40.9% · Draw 12.5% · Red wins 46.6%";

test("results with a draw chance: the bar's tooltip gives the three chances, and the table the mover's win and the draw", async ({ page }) => {
  await open(page, withDraws(), "bar");
  await expect(page.locator(`[title="${THREE}"]`)).toHaveCount(1);
  expect(await headers(page)).toEqual(["#", expect.stringMatching(/^Edge/), expect.stringMatching(/ wins$/), "Draw", "Lead", "Visits"]);
  const rows = tableBox(page).locator("tr[data-rank]");
  expect((await rows.locator("td:nth-child(3)").allTextContents()).slice(0, 2)).toEqual(["<0.1%", "36.2%"]);
  expect((await rows.locator("td:nth-child(4)").allTextContents()).slice(0, 2)).toEqual([">99.9%", "6.2%"]);
  await drawColumnFits(page);
});

test("results with a draw chance: the bar has three parts, each as wide as its chance, and a text only where it fits", async ({ page }) => {
  await open(page, withDraws(), "bar");
  const read = () => page.locator(`[title="${THREE}"] > div`).first().evaluate(bar => [...bar.children].map(part => {
    const text = part.querySelector("span");
    return { share: part.getBoundingClientRect().width / bar.getBoundingClientRect().width, text: text?.textContent ?? "",
             shown: !!text && getComputedStyle(text).visibility === "visible",
             room: text ? part.getBoundingClientRect().width - text.getBoundingClientRect().width : 0 };
  }));
  // A part changes width over 200 ms, so the check waits until the bar is at rest
  const shares = [0.409217497, 0.125, 0.465782503];
  await expect.poll(async () => Math.max(...(await read()).map((p, k) => Math.abs(p.share - shares[k]))),
                    { message: "each part as wide as its chance" }).toBeLessThan(0.002);
  const parts = await read();
  expect(parts.map(p => p.text)).toEqual(["40.9%", "12.5%", "46.6%"]);
  // A text shows where its part has room for it and 6 px more, else it hides, and never widens its part
  await expect.poll(async () => (await read()).map(p => p.shown === p.room >= 6)).toEqual([true, true, true]);
  expect((await read()).map(p => p.shown), "the sides' texts at 1376 px").toEqual([true, expect.any(Boolean), true]);
});

test("results with a draw chance: the gauge's name and tooltip give the three chances", async ({ page }) => {
  await open(page, withDraws(), "gauge");
  const gauge = page.locator('[role="img"][aria-label^="Win chance from"]');
  await expect(gauge).toHaveAttribute("aria-label", THREE);
  expect(await gauge.getAttribute("title")).toBe(await gauge.getAttribute("aria-label"));
});

// The box of a phone's table is narrower than the columns with the Draw column (264 px at 360 px, where the moves have
// 49 px of it without that column in Segoe UI). At 430 px it has room in Segoe UI (334 px for 313). In Linux's font
// (CI's), the columns' widest texts need 359 px, so the box scrolls there too: it scrolls where it is narrower than the
// table's least width, which the view measures (design 06, item 12). The table keeps its place in the page from 430 to
// 360 px, so a window made narrow there measures the scroll bar again (ReviewView.svelte, boxWidth). In Linux's font, a
// phone's two widest names are cut without the Draw column too, so the names are compared with those.
for (const from of [360, 430])
  test(`on a phone, the moves keep their column beside the Draw column, and the table scrolls sideways: opened at ${from} px`, async ({ page }) => {
    const analysis = page.getByRole("tab", { name: "Analysis" });
    await open(page, FIXTURE, "bar", [360, 780]);
    await analysis.click();
    const without = { move: await moveColumn(page), rows: await rowsRoom(page), names: (await readTable(tableBox(page))).names };
    await open(page, withDraws(), "bar", [from, 780]);
    await analysis.click();
    const noRoom = () => tableBox(page).evaluate(el => parseFloat(getComputedStyle(el.querySelector("table")!).minWidth) > el.clientWidth + 0.5);
    await expect.poll(() => readTable(tableBox(page)).then(async t => t.sideways === await noRoom()), { message: "scrolls where it has no room" })
      .toBe(true);
    if (from === 360) expect(await noRoom(), "no room at 360 px").toBe(true);
    await page.setViewportSize({ width: 360, height: 780 });
    await expect.poll(() => readTable(tableBox(page)).then(t => t.sideways)).toBe(true);
    await expect.poll(() => rowsRoom(page), { message: "the box takes in the scroll bar's height" }).toBe(without.rows);
    expect(await moveColumn(page)).toBeGreaterThanOrEqual(without.move - 0.5); // subpixel widths
    expect((await readTable(tableBox(page))).names, "the names' sizes and cuts").toEqual(without.names);
    await drawColumnFits(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "the page's own overflow").toBe(0);
    // The column that the box cuts is in view at the scroll's end
    await tableBox(page).evaluate(el => { el.scrollLeft = el.scrollWidth; });
    await expect(tableBox(page).locator("th").last()).toBeInViewport({ ratio: 0.95 });
  });

test("results without a draw chance: the bar, the gauge and the table are as before", async ({ page }) => {
  await open(page, FIXTURE, "bar");
  await expect(page.locator(`[title="Win chance from the engine's search"]`)).toHaveCount(1);
  expect(await headers(page)).toEqual(["#", expect.stringMatching(/^Edge/), expect.stringMatching(/ wins$/), "Lead", "Visits"]);
  await expect(page.locator("[title*='Draw chance']")).toHaveCount(0);
  await open(page, FIXTURE, "gauge");
  const gauge = page.locator('[role="img"][aria-label^="Blue\'s win chance"]');
  await expect(gauge).toHaveAttribute("aria-label", /^Blue's win chance \d+\.\d%$/);
  await expect(gauge).not.toHaveAttribute("title");
});

test("the loss of a move with no lead: in the win chance, and 0 for no loss", async ({ page }) => {
  await open(page, changed("no-lead-review.json", value => { delete value.lead; }), "bar");
  const losses = (await page.locator("section.side").getByText(/^(0|−\d+%)$/).allTextContents()).map(t => t.trim());
  expect(losses, "some moves lose win chance").toContainEqual(expect.stringMatching(/^−[1-9]\d*%$/));
  expect(losses, "some moves lose none").toContain("0");
  expect(losses).not.toContain("−0%");
});
