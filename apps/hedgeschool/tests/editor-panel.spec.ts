// The panel of a board editor (design 21, item 10) after a click or a number that the page does not take.
// Hedge School: the line that says why a mark did nothing goes with the position that it was about.
// Hedge School and Cyanotype: a number that a box does not take goes back to the one that the position has.
// Run, with BASE_URL and CYANOTYPE_BASE_URL: npx playwright test tests/editor-panel.spec.ts --project=chromium
import { expect, test, type Page } from "./page-log.ts";
import { CYANOTYPE } from "./cyanotype-review.ts";
import { LAST_COUNT } from "../../../packages/analysis/src/turns.ts";

/** Opens an editor, and waits until the engine has answered on its first position: the page's code runs. */
async function openEditor(page: Page, url: string) {
  await page.goto(url);
  await expect(page.getByRole("status").filter({ hasText: "position" })).toHaveText("A game can reach this position.",
    { timeout: 120_000 });
}

test.describe("Hedge School: the line for a third mark goes with a new position", () => {
  const WAYS: [string, (page: Page) => Promise<void>][] = [
    ["Standard start", page => page.getByRole("button", { name: "Standard start" }).click()],
    ["Remove all edges", page => page.getByRole("button", { name: "Remove all edges" }).click()],
    ["a position pasted in the field", async page => {
      const field = page.getByLabel("Position, in the notation");
      await field.fill("A10-D10,E5-G5 Q10-T10 b1 0/0 1");
      await field.press("Enter");
    }],
  ];
  for (const [name, change] of WAYS) test(name, async ({ page }) => {
    await openEditor(page, "/editor");
    const field = page.getByLabel("Position, in the notation");
    await field.fill("A10-D10,E5-G5*,E15-G15*,E10-G10 Q10-T10 b1 0/0 3"); // Blue has two marks and an edge with none
    await field.press("Enter");
    await page.getByRole("radio", { name: "Marks" }).click();
    for (const point of ["E10", "G10"])
      await page.locator("svg.board").getByRole("button", { name: point, exact: true }).click();
    const line = page.getByText("A player has at most two marked edges");
    await expect(line).toBeVisible();
    await change(page);
    await expect(line, "the line of the position before").toHaveCount(0);
  });
});

/** Each site's boxes: the count's label, and the two scores' labels. */
const SITES = [
  { name: "Hedge School", url: "/editor", skip: "", count: "Edges played", scores: ["Blue's score", "Red's score"] },
  { name: "Cyanotype", url: CYANOTYPE ? new URL("/editor", CYANOTYPE).href : "",
    skip: CYANOTYPE ? "" : "CYANOTYPE_BASE_URL gives no Cyanotype preview", count: "Moves played",
    scores: ["Blue's points", "Red's points"] },
];
for (const { name, url, skip, count, scores } of SITES) test.describe(`${name}: a refused number goes back`, () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!!skip, skip);
    await openEditor(page, url);
  });
  /** Types a number in a box. Two numbers that the box takes go first: the box's first change after the page loads is
   *  no proof, as Svelte then writes the box of a prerendered page once more by itself (remove_input_defaults). */
  const type = async (page: Page, label: string, text: string, first = "0") => {
    const box = page.getByLabel(label);
    for (const number of ["3", first, text]) {
      await box.fill(number);
      await box.press("Enter");
      if (number !== text) await expect(box).toHaveValue(number);
    }
    return box;
  };
  for (const label of [count, ...scores]) {
    test(`${label}, a negative number`, async ({ page }) => {
      await expect(await type(page, label, "-5"), "after a negative number").toHaveValue("0");
    });
    test(`${label}, an empty box`, async ({ page }) => {
      await expect(await type(page, label, ""), "after an empty box").toHaveValue("0");
    });
  }
  test(`${count}, a number over the greatest count`, async ({ page }) => {
    const last = String(LAST_COUNT), box = await type(page, count, String(LAST_COUNT + 1), last);
    await expect(box, "after a number over the greatest").toHaveValue(last);
  });
});
