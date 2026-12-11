// A set-up start that no game reaches does not open on Hedge School's Analysis board (design 21): the board's notice
// says, after its colon, the words that the three sites share (@abstractclass/engine/protocol.ts, unreached), then each
// of the engine's reasons as a sentence. The Import's dialog shows the problem alone, so its words are a sentence of
// their own. The engine of the board is off: the check runs in a rules worker of its own. Run:
// npm run test:layout -- tests/analysis-unreached.spec.ts --project=chromium, with BASE_URL.
import { expect, test } from "./page-log.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";

/** Blue has two edges, and no edge has been played. */
const UNREACHED = "A1-B2,A10-D10 Q10-T10 b1 0/0 0";
const WHY = "Before the first edge, Blue has only its start edge, A10-D10. Blue has 2 edges, but in 0 edges Blue can " +
  "have placed at most 0, and starts with 1.";
const HERE = "Your own analysis is here instead.";
const address = (parts: Record<string, string>) => `/analysis#${new URLSearchParams(parts)}`;

test.beforeEach(({ context }) => context.addInitScript(([consent, engine]) => {
  localStorage.setItem(consent, JSON.stringify({ games: "denied" }));
  localStorage.setItem(engine, JSON.stringify({ on: false, gpu: "off" }));
}, [CONSENT_KEY, ENGINE_KEY]));

test("a link's position that no game reaches: the notice goes on after its colon with the shared words", async ({ page }) => {
  await page.goto(address({ position: UNREACHED }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot import this position: no game can reach it. ${WHY} ${HERE}`, { timeout: 60_000 });
});

test("the editor's position that no game reaches: the same words after the site's own verb", async ({ page }) => {
  await page.goto(address({ position: UNREACHED, via: "editor" }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot analyze this position: no game can reach it. ${WHY} ${HERE}`, { timeout: 60_000 });
});

test("a link's record from a start that no game reaches: the notice names the record's start", async ({ page }) => {
  await page.goto(address({ record: `[Position "${UNREACHED}"]\n\n1. D10-G10` }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot import this record: no game can reach its start. ${WHY} ${HERE}`, { timeout: 60_000 });
});

test("the Import shows the problem alone, as a sentence, for a position and for moves from one", async ({ page }) => {
  await page.goto("/analysis");
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 60_000 });
  await page.getByRole("menuitem", { name: /^Import/ }).click();
  const dialog = page.getByRole("dialog"), problem = dialog.getByRole("alert");
  await dialog.getByLabel("Position").fill(UNREACHED);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(problem).toHaveText(`No game can reach this position. ${WHY}`, { timeout: 60_000 });
  await dialog.getByLabel("Moves").fill("1. D10-G10");
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("button", { name: "Import" })).toBeEnabled({ timeout: 60_000 }); // checked again
  await expect(problem).toHaveText(`No game can reach this position. ${WHY}`);
});
