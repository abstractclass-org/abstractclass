// The panel of a board editor (design 21, item 10) after a click or a number that the page does not take.
// Hedge School: the line that says why a mark did nothing goes with the position that it was about.
// Run, with BASE_URL: npx playwright test tests/editor-panel.spec.ts --project=chromium
import { expect, test, type Page } from "./page-log.ts";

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
