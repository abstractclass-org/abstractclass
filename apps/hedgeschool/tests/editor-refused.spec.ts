// Hedge School's board editor opened with a position that the engine refuses (design 21, item 10). The page reads the
// form of an edge alone, so an edge listed twice, of no length or over 3 long reaches the engine, which refuses it. The
// editor then shows the position as it is made, with the engine's reason and the way out. An engine that fails refuses
// nothing: the page shows the site's line for it, and each position as it is made (abscls-tb20x). Before the engine's
// first answer the page shows the position as it is made too, and judges nothing (abscls-ky9wn). Run, with BASE_URL:
//   npm run test:layout -- tests/editor-refused.spec.ts --project=chromium
import { expect, test, type Page } from "./page-log.ts";
import { openEditorPage } from "./editor-page.ts";
import { answerRequests } from "./engine-fault.ts";
import { STANDARD_START } from "../src/lib/engine/notation.ts";

const KEPT = "hedge-school:editor"; // the page's key of the position being made
const TWICE = "A10-D10,D10-E12,D10-E12 Q10-T10 r1 0/0 2";
const NO_LENGTH = "A10-D10,D10-D10 Q10-T10 r2 0/0 1";
const TOO_LONG = "A10-D10,D10-H10 Q10-T10 r2 0/0 1";
const TWICE_REASON = "edge D10-E12 is listed twice";
const ENDS = "its ends must differ and be at most 3 apart";
// After 5 edges: Blue's close a triangle
const CLOSED = "A10-D10,A10-D13*,D10-D13,D13-E15* P12-Q10,Q10-T10,S12-T10 r2 4.5/0 5";

const link = (position: string) => `/editor#${new URLSearchParams({ position })}`;
const field = (page: Page) => page.getByLabel("Position, in the notation");
const READING = "The engine reads the position…"; // the page's line until the engine's first answer
const status = (page: Page) => page.locator("main").getByRole("status");
const edges = (page: Page) => page.locator("main svg.board line.edge");

/** The editor shows `position` as it is made, with `drawn` edges on the board, and the engine's reason. */
async function showsRefused(page: Page, position: string, reason: string, drawn: number) {
  await expect(status(page)).toContainText(`The engine cannot read this position: ${reason}`, { timeout: 120_000 });
  await expect(field(page)).toHaveValue(position);
  await expect(edges(page)).toHaveCount(drawn);
  await expect(page.getByRole("button", { name: "Analyze", exact: true })).toBeDisabled();
}

for (const [kind, position, reason, drawn] of [
  ["an edge listed twice", TWICE, TWICE_REASON, 4],
  ["an edge of no length", NO_LENGTH, `not an edge: D10-D10 (${ENDS})`, 3],
  ["an edge over 3 long", TOO_LONG, `not an edge: D10-H10 (${ENDS})`, 3],
] as const) test(`a link with ${kind} shows the position and the engine's reason`, async ({ page }) => {
  await page.goto(link(position));
  await showsRefused(page, position, reason, drawn);
});

test("a refused position kept from the last visit shows with the engine's reason", async ({ page }) => {
  await page.addInitScript(([key, kept]) => localStorage.setItem(key, kept), [KEPT, TWICE]);
  await page.goto("/editor");
  await showsRefused(page, TWICE, TWICE_REASON, 4);
});

test("a refused position that was pasted shows with the engine's reason after a reload", async ({ page }) => {
  await openEditorPage(page, "/editor");
  await field(page).fill(TWICE);
  await field(page).press("Enter");
  await expect(status(page)).toContainText(TWICE_REASON);
  await page.reload();
  await showsRefused(page, TWICE, TWICE_REASON, 4);
});

// The way out, with no reload: each brings the board that the engine draws
const REACHED = "A game can reach this position.", UNREACHED = "No game reaches this position:";
for (const [way, leave, says, drawn, regions] of [
  ["Standard start", (page: Page) => page.getByRole("button", { name: "Standard start" }).click(), REACHED, 2, 0],
  ["a paste of a good position", async (page: Page) => {
    await field(page).fill(CLOSED);
    await field(page).press("Enter");
  }, REACHED, 7, 1],
  ["Remove all edges", (page: Page) => page.getByRole("button", { name: "Remove all edges" }).click(), UNREACHED, 0, 0],
] as const) test(`${way} brings the engine's board back from a refused position`, async ({ page }) => {
  await page.goto(link(TWICE));
  await showsRefused(page, TWICE, TWICE_REASON, 4);
  await leave(page);
  await expect(status(page)).toContainText(says);
  await expect(edges(page)).toHaveCount(drawn);
  await expect(page.locator("main svg.board path.region")).toHaveCount(regions); // only the engine draws a region
});

// The Marks tool shows the other end of each edge at the first point: once for an edge that is listed twice
test("an edge listed twice takes a mark on the refused position's board", async ({ page }) => {
  await page.goto(link(TWICE));
  await showsRefused(page, TWICE, TWICE_REASON, 4);
  const point = (name: string) => page.locator("main svg.board").getByRole("button", { name, exact: true });
  await page.getByRole("radio", { name: "Marks" }).click();
  await point("D10").click();
  await expect(page.locator("main svg.board circle.end")).toHaveCount(2); // A10 and E12
  await point("E12").click();
  await expect(field(page)).toHaveValue("A10-D10,D10-E12*,D10-E12 Q10-T10 r1 0/0 2");
});

/** Fails the engine once describe has answered `answers` positions, on each load of the page: its worker ends for good,
 *  or (`trap`) its module traps on the next position alone, and answers again after it. */
const failAfter = (page: Page, answers: number, trap = false) => answerRequests(page, ([answers, trap]) => {
  let asked = 0;
  return m => {
    if (m.request?.action !== "describe" || ++asked <= answers) return;
    if (!trap) return new ErrorEvent("error", { message: "the test ended this worker", cancelable: true });
    if (asked === answers + 1) return { type: "error", id: m.id, message: "the test trapped this module" };
  };
}, [answers, trap] as const);
const LINE = "The engine has an error. Load the page again.";
const removeAll = (page: Page) => page.getByRole("button", { name: "Remove all edges" }).click();

test("a worker that fails on the first position shows the position as it is made, with the engine's line", async ({ page }) => {
  await failAfter(page, 0);
  await page.goto(link(CLOSED));
  await expect(status(page)).toHaveText(LINE, { timeout: 120_000 });
  await expect(field(page)).toHaveValue(CLOSED);
  await expect(edges(page)).toHaveCount(7);
  await expect(page.locator("main svg.board path.region")).toHaveCount(0); // only the engine draws a region
  await expect(page.getByRole("button", { name: "Analyze", exact: true })).toBeDisabled();
  await removeAll(page);
  await expect(field(page)).toHaveValue("- - b1 4.5/0 0"); // the scores stay
  await expect(edges(page)).toHaveCount(0);
  await expect(status(page)).toHaveText(LINE);
});

test("a worker that fails after a refusal takes the refusal's reason away, and the board follows the position", async ({ page }) => {
  await failAfter(page, 1);
  await page.goto(link(TWICE));
  await showsRefused(page, TWICE, TWICE_REASON, 4);
  await removeAll(page);
  await expect(status(page)).toHaveText(LINE);
  await expect(field(page)).toHaveValue("- - b1 0/0 0");
  await expect(edges(page)).toHaveCount(0);
});

test("a worker that fails after a drawing leaves the board to follow the position", async ({ page }) => {
  await failAfter(page, 1);
  await page.goto(link(CLOSED));
  await expect(status(page)).toHaveText(REACHED, { timeout: 120_000 });
  await expect(page.locator("main svg.board path.region")).toHaveCount(1);
  await removeAll(page);
  await expect(status(page)).toHaveText(LINE);
  await expect(edges(page)).toHaveCount(0);
  await expect(page.locator("main svg.board path.region")).toHaveCount(0);
});

// The engine's drawing from before the failure is of a position that the player has left
test("a position that the engine refuses after a trap shows as it is made, not the drawing from before", async ({ page }) => {
  await failAfter(page, 1, true);
  await page.goto(link(CLOSED));
  await expect(status(page)).toHaveText(REACHED, { timeout: 120_000 });
  await expect(edges(page)).toHaveCount(7);
  await removeAll(page);
  await expect(status(page)).toHaveText(LINE);
  await field(page).fill(TWICE);
  await field(page).press("Enter");
  await expect(status(page)).toContainText(TWICE_REASON); // the engine answers again
  await expect(edges(page), "the refused position's edges").toHaveCount(4);
  await expect(page.locator("main svg.board path.region")).toHaveCount(0);
});

/** A page that holds describe's request until `letGo`. */
type Holds = { letGo?: () => void };
for (const [kind, position, drawn] of [["refuses", TWICE, 4], ["draws", CLOSED, 7]] as const)
test(`a slow engine: the page shows the position that it then ${kind} as it is made, and judges nothing`, async ({ page }) => {
  await answerRequests(page, () => (m, send) => {
    if (m.request?.action !== "describe") return;
    (window as Holds).letGo = send;
    return "held";
  }, null);
  await page.goto(link(position));
  await page.waitForFunction(() => !!(window as Holds).letGo, null, { timeout: 120_000 });
  const regions = page.locator("main svg.board path.region"); // only the engine draws a region
  await expect(field(page)).toHaveValue(position);
  await expect(edges(page)).toHaveCount(drawn);
  await expect(regions).toHaveCount(0);
  await expect(status(page)).toHaveText(READING);
  await expect(page.getByRole("button", { name: "Analyze", exact: true })).toBeDisabled();
  await page.evaluate(() => (window as Holds).letGo!());
  if (kind === "refuses") return showsRefused(page, TWICE, TWICE_REASON, drawn);
  await expect(status(page)).toHaveText(REACHED);
  await expect(regions).toHaveCount(1);
});
