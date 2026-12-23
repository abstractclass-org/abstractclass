// Error lines that no other spec shows, each by its real cause: the book's table when a part of the book does not load, the
// board lab's two lines on a position (Mistak), and the engine measure's lines when the tab was hidden and when the
// browser refuses the clipboard (packages/measure). The failure's own text has the error's colour (`text-error`,
// --error in packages/site/src/site.css) in both themes, and the button and the next step beside it keep the page's.
// scripts/error-lines.test.mjs checks the class in every source file, and review-error-lines.spec.ts the Review tab's
// lines. Mistak's case skips when MISTAK_BASE_URL gives no preview. The browser gives no GPU adapter
// (playwright.config.ts), so the measure's engine runs on the CPU.
import { expect, test, type Locator } from "./page-log.ts";
import { inEachTheme } from "./each-theme.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";

/** The error's colour (--error, site.css) in each theme. */
const ERROR = { light: "rgb(198, 43, 47)", dark: "rgb(226, 72, 69)" } as const;

/** Waits until a text has the error's colour in both themes, or, with `error` false, has it in neither. */
const expectErrorColour = (text: Locator, error = true) => inEachTheme(text.page(), theme =>
  error ? expect(text, theme).toHaveCSS("color", ERROR[theme]) : expect(text, theme).not.toHaveCSS("color", ERROR[theme]));

test("Openings: the book that did not load has the error's colour, and its button keeps the page's", async ({ page }) => {
  // The table needs the book's index. The part that holds the position is what fails.
  await page.route(/\/test-book\/(?!.*index\.json)/, route => route.abort());
  await page.goto("/openings");
  const alert = page.getByRole("alert").filter({ hasText: "The book did not load." });
  await expect(alert).toBeVisible({ timeout: 60_000 });
  await expectErrorColour(alert.getByText("The book did not load."));
  await expectErrorColour(alert.getByRole("button", { name: "Try again" }), false);
});

test("Mistak's board lab: a refused position and one that no game reaches have the error's colour", async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await declineMistakGames(page.context());
  await page.goto(new URL("/lab/board", MISTAK).href);
  const show = async (tps: string) => {
    await page.getByLabel("TPS").fill(tps);
    await page.getByRole("button", { name: "Show", exact: true }).click();
  };
  await page.waitForLoadState("networkidle"); // the page's code runs, so the form takes the position itself
  await show("1C,1C,x3/x5/x5/x5/2,2,x3 2 5");
  const refused = page.locator("[data-refused]");
  await expect(refused).toContainText("The engine refuses this position. White has 2 capstones", { timeout: 60_000 });
  await expectErrorColour(refused);
  await show("x5/x5/x5/x5/1C,2,x3 1 2");
  const unreached = page.locator("[data-unreached]");
  await expect(unreached.getByText("No game can reach this position:")).toBeVisible();
  await expectErrorColour(unreached.getByText("No game can reach this position:"));
  await expectErrorColour(unreached.getByRole("listitem").first());
});

test("the engine measure: the hidden tab's line and the refused copy have the error's colour", async ({ page }) => {
  await page.context().grantPermissions([]); // the browser then refuses every permission, the clipboard's too
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 2 });
    const w = window as unknown as { hidden: boolean };
    w.hidden = false;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (w.hidden ? "hidden" : "visible") });
  });
  await page.goto("/lab/measure?seconds=1");
  await page.getByRole("button", { name: "Start" }).click({ timeout: 60_000 });
  await expect(page.getByTestId("measure-progress")).toContainText("searching", { timeout: 3 * 60_000 });
  // Hides the tab, as the browser tells a page (engine-measure.spec.ts). The page then stops the measure for good.
  await page.evaluate(() => {
    (window as unknown as { hidden: boolean }).hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hidden = page.getByRole("alert").filter({ hasText: "The tab was hidden" });
  await expectErrorColour(hidden.getByText("The tab was hidden"));
  await expectErrorColour(hidden.getByText("Keep this tab in front"), false);
  await expectErrorColour(hidden.getByRole("button", { name: "Run it again" }), false);
  await page.getByRole("button", { name: "Copy results" }).click();
  await expectErrorColour(page.getByRole("alert").filter({ hasText: "did not let the page copy the results." }));
});
