// A position that the player types in a board editor's field before the page's code runs (Cyanotype's design 33, "The
// position in the notation"). Each site's page is prerendered with its position field, and its code starts later. The
// cases hold the page's scripts, type in the field and press Enter, then let the scripts run. The page reads
// the typed text after the position that the browser kept or the address brought. A position that reads opens on the
// board in place of that one. A text that does not read stays in the field, with the reason, also after the engine has
// loaded, and the board keeps that position. A player who only clicks in the empty field before the code runs, and
// pastes after it, gets the pasted text alone: the page selects the position that it writes there (abscls-53rpm).
// Cyanotype's cases run when CYANOTYPE_BASE_URL gives its preview with the engine files, and Mistak's when
// MISTAK_BASE_URL gives its. Run, with BASE_URL (and CYANOTYPE_BASE_URL, MISTAK_BASE_URL):
//   npm run test:layout -- tests/editor-typed-early.spec.ts --project=chromium
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { writePosition } from "../../cyanotype/src/lib/game/position.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { EDITOR_KEY } from "../../cyanotype/src/lib/site.ts";
import { EDITOR_KEY as MISTAK_EDITOR_KEY } from "../../mistak/src/lib/site.ts";
import { CYANOTYPE, noReview } from "./cyanotype-review.ts";
import { atMistak, MISTAK, NO_MISTAK } from "./mistak-review.ts";
import { holdScripts } from "./script-hold.ts";

/** Opens `url` with every script of the page held: the server-rendered page shows, and its code does not start. Returns
 *  the release, which lets the scripts run. The release fails when the hold stopped no script, as then the code could
 *  have run before. */
async function openHeld(page: Page, url: string) {
  const hold = await holdScripts(page);
  // The held scripts stop DOMContentLoaded: the locators wait until the page has the element
  await page.goto(url, { waitUntil: "commit" });
  return () => {
    expect(hold.held(), "the page's scripts are held").toBeGreaterThan(0);
    hold.release();
  };
}

const positionField = (page: Page) => page.getByLabel("Position, in the notation");

/** Clicks in the empty position field of the editor at `url` with its scripts held, lets them run until the page has
 *  written its position in the field, and pastes `text` with the keyboard. */
async function pasteInClicked(page: Page, url: string, text: string) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const release = await openHeld(page, url), field = page.locator("#position-text");
  await field.click();
  await expect(field).toHaveValue("");
  await page.evaluate(text => navigator.clipboard.writeText(text), text);
  release();
  await expect(field).not.toHaveValue("", { timeout: 60_000 });
  await page.keyboard.press("ControlOrMeta+V");
}
/** The text that is selected in the position field. */
const selectedText = (page: Page) => page.locator("#position-text").evaluate((field: HTMLInputElement) =>
  field.value.slice(field.selectionStart!, field.selectionEnd!));

/** The cases of Hedge School's editor and of Mistak's: a position and a text that is no position, each typed before the
 *  page's code runs over the position `kept` at the browser's `key`, and a position pasted. `label`: the field's.
 *  `problem`: why the text does not read. */
function earlyCases({ url, label, key, typed, kept, problem }:
  { url: () => string; label: string; key: string; typed: string; kept: string; problem: RegExp }) {
  const field = (page: Page) => page.getByLabel(label);
  const alert = (page: Page) => page.locator("main").getByRole("alert");

  for (const { text, keeps, alerts } of [
    { text: typed, keeps: typed, alerts: 0 },
    { text: "not a position", keeps: kept, alerts: 1 },
  ]) test(`the editor reads "${text}", typed before its code ran, over the position that the browser kept`, async ({ page }) => {
    await page.addInitScript(([key, kept]) => localStorage.setItem(key, kept), [key, kept]);
    const release = await openHeld(page, url());
    await field(page).fill(text);
    await field(page).press("Enter");
    release();
    // The engine has read the board's position by then: its arrival leaves the field as it is. Beside a reason, its
    // line goes at its answer, and nothing stands there for the board's position
    const status = page.getByRole("status").filter({ hasText: "position" });
    if (alerts) {
      await expect(alert(page)).toHaveText(problem, { timeout: 120_000 });
      await expect(status).toHaveCount(0, { timeout: 120_000 });
    } else await expect(status).toHaveText("A game can reach this position.", { timeout: 120_000 });
    await expect(field(page)).toHaveValue(text);
    expect(await selectedText(page), "the text selected after the typing").toBe("");
    await expect(alert(page)).toHaveCount(alerts);
    expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe(keeps);
  });

  test("a position pasted in the field that was clicked before its code ran takes it alone", async ({ page }) => {
    await pasteInClicked(page, url(), typed);
    await expect(field(page), "the pasted text alone").toHaveValue(typed);
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(k => localStorage.getItem(k), key)).toBe(typed);
    await expect(alert(page)).toHaveCount(0);
    expect(await selectedText(page), "the text selected after Enter").toBe("");
  });
}

test.describe("Hedge School", () => {
  earlyCases({ url: () => "/editor", label: "Position, in the notation", key: "hedge-school:editor",
               typed: "A10-D10,D10-E12 Q10-T10 r2 0/0 1", kept: "A10-D10,D10-D13 Q10-T10 r2 0/0 1",
               problem: /: a position has five fields/ });
});

test.describe("Cyanotype", () => {
  const fixtures = JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
    { name: string; position: SitePosition }[];
  const position = (name: string) => writePosition(fixtures.find(f => f.name === name)!.position);
  const MIDDLE = position("A middle game"), CAPTURE = position("A capture"); // after 9 moves, and after 10
  const status = (page: Page) => page.getByRole("status").filter({ hasText: "position" });

  /** Opens the editor at `path` with its scripts held, types `text` in the position field and presses Enter, then
   *  lets the scripts run. */
  async function typeEarly(page: Page, path: string, text: string) {
    const release = await openHeld(page, new URL(path, CYANOTYPE).href);
    await positionField(page).fill(text);
    await positionField(page).press("Enter");
    release();
  }

  test.beforeEach(async ({ page }) => {
    const skip = await noReview(page);
    test.skip(!!skip, skip);
  });

  test("the editor reads a position typed before its code ran, over the one the browser kept", async ({ page }) => {
    await page.addInitScript(([key, kept]) => localStorage.setItem(key, kept), [EDITOR_KEY, CAPTURE]);
    await typeEarly(page, "/editor", MIDDLE);
    await expect(status(page)).toHaveText("A game can reach this position.", { timeout: 120_000 });
    await expect(page.getByLabel("Moves played")).toHaveValue("9");
    await expect(positionField(page)).toHaveValue(MIDDLE);
    expect(await selectedText(page), "the text selected after the typing").toBe("");
    expect(await page.evaluate(k => localStorage.getItem(k), EDITOR_KEY)).toBe(MIDDLE);
  });

  test("a position pasted in the field that was clicked before its code ran takes it alone", async ({ page }) => {
    await pasteInClicked(page, new URL("/editor", CYANOTYPE).href, MIDDLE);
    await expect(positionField(page), "the pasted text alone").toHaveValue(MIDDLE);
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Moves played")).toHaveValue("9");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await selectedText(page), "the text selected after Enter").toBe("");
  });

  test("the editor keeps a text typed before its code ran that is no position, and says why", async ({ page }) => {
    await typeEarly(page, `/editor#${new URLSearchParams({ position: CAPTURE })}`, "not a position");
    const reason = page.getByRole("alert");
    await expect(reason).toHaveText(/: a position has seven fields/, { timeout: 120_000 });
    // The engine loads after the page has read the text, and reads the position that the address brought: the text
    // and its reason stay. The engine's line goes at its answer, and nothing stands there for the other position
    await expect(status(page)).toHaveCount(0, { timeout: 120_000 });
    await expect(page.getByLabel("Moves played")).toHaveValue("10");
    await expect(positionField(page)).toHaveValue("not a position");
    await expect(reason).toHaveText(/: a position has seven fields/);
  });
});

test.describe("Mistak", () => {
  test.skip(!MISTAK, NO_MISTAK);
  // Two made-up positions after White's first ply, which places a flat of Black's: on a5, and on e1
  earlyCases({ url: () => atMistak("/editor"), label: "Position, in TPS", key: MISTAK_EDITOR_KEY,
               typed: "2,x4/x5/x5/x5/x5 2 1", kept: "x5/x5/x5/x5/x4,2 2 1", problem: /: a position must look like / });
});
