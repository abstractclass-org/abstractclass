// The focus in Learn's lessons (design 28, item 5). "Try again" goes away on its press. For a player at the keys the
// focus goes to the step's goal, which stays, so that a screen reader says the task again. A mouse's click gives the
// goal no focus, and neither does a lesson that opens or a step that follows. The engine's rules check each edge, on
// the CPU. The early edition's builds lead Learn's address home, so learn-page.ts opens the page. Run, with BASE_URL:
//   npm run test:layout -- tests/learn-page.spec.ts --project=chromium
import { expect, test, type Page } from "./page-log.ts";
import { openLearnPage } from "./learn-page.ts";

const GOAL = "Cut the red edge with an edge from C7."; // the first step of the lesson "Cuts"
const goal = (page: Page) => page.getByText(GOAL, { exact: true });
const again = (page: Page) => page.getByRole("button", { name: "Try again" });

/** Draws an edge on the lesson's board, by mouse. */
async function draw(page: Page, from: string, to: string) {
  for (const point of [from, to]) await page.getByRole("button", { name: point, exact: true }).click();
}

/** Opens the lesson "Cuts" by a key, and draws an edge that cuts nothing: "Try again" shows. */
async function openRefusedEdge(page: Page) {
  await openLearnPage(page);
  await page.getByRole("button", { name: "Cuts" }).press("Enter");
  await expect(goal(page)).toBeVisible();
  await expect(goal(page), "a lesson that opens leaves the focus").not.toBeFocused();
  await draw(page, "C7", "C10");
  await expect(page.getByText("Not quite. Your edge must cross or touch the red edge."))
    .toBeVisible({ timeout: 60_000 });
}

for (const key of ["Enter", "Space"]) {
  test(`Try again in a lesson, pressed with ${key}: the step's goal takes the focus`, async ({ page }) => {
    await openRefusedEdge(page);
    await again(page).press(key);
    await expect(again(page)).toHaveCount(0);
    await expect(goal(page)).toBeFocused();
    // The step takes an edge again, and the next step leaves the focus
    await draw(page, "C7", "E7");
    await page.getByRole("button", { name: "Next", exact: true }).press("Enter", { timeout: 60_000 });
    const next = page.getByText("Cut the red edge that is not invincible.", { exact: true });
    await expect(next).toBeVisible();
    await expect(next, "a step that follows leaves the focus").not.toBeFocused();
  });
}

test("Try again in a lesson, clicked with the mouse: the click moves the focus nowhere", async ({ page }) => {
  await openRefusedEdge(page);
  await again(page).click();
  await expect(again(page)).toHaveCount(0);
  await expect(goal(page)).toBeVisible();
  await expect(goal(page)).not.toBeFocused();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
});
