// The Review tab's two error lines on the three sites: the form's line (a game record that the site cannot read) and
// the file's line (a file that is not a review file). Each line takes the error's colour (`text-error`, --error in
// packages/site/src/site.css), in both themes, and so does the border of the game record field (aria-invalid). The
// field's description starts with the form's line. The line and the border go when the player types. The same
// text again gives a new line, and so does a second text in the board editor's field that fails for the same reason.
// That line moves no button of the editor, so the first click on Analyze counts, and a press on Analyze before the
// engine has judged the position gets what the button shows. The Import dialog's line is in
// import-dialog-problem.spec.ts. Cyanotype's cases skip when CYANOTYPE_BASE_URL gives no preview, and Mistak's when
// MISTAK_BASE_URL gives none. Run:
// npx playwright test tests/review-error-lines.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test, type Locator, type Page } from "./page-log.ts";
import { expectErrorColour } from "./error-colour.ts";
import { openEditorPage } from "./editor-page.ts";
import { markOld, newLine } from "./new-line.ts";
import { keepAll } from "./keep-before.ts";
import { fileInput, loadReviewFile } from "./review-file.ts";
import { SITES } from "./three-sites.ts";
import { CONSENT_KEY as CYANOTYPE_CONSENT_KEY } from "../../cyanotype/src/lib/site.ts";
import { CONSENT_KEY as MISTAK_CONSENT_KEY } from "../../mistak/src/lib/site.ts";
import { CONSENT_KEY } from "../src/lib/keys.ts";

/** The visitor's Decline, as each site's consent card keeps it, for keepAll: a site reads its own key alone. */
const DECLINED = Object.fromEntries([CONSENT_KEY, CYANOTYPE_CONSENT_KEY, MISTAK_CONSENT_KEY]
  .map(key => [key, { games: "denied" }]));

/** Each site's position that reads, and that its engine turns down: no game reaches it, or a hand lacks its cells. */
const TURNED_DOWN: Record<(typeof SITES)[number]["name"], string> = {
  "Hedge School": "- - b1 0/0 0",
  "Cyanotype": "0,0 - -|-|- -|-|- b1 0/0 0",
  "Mistak": "x5/x5/x5/x5/1212121,x4 1 2",
};

for (const site of SITES) {
  test.describe(site.name, () => {
    test.skip(!!site.skip, site.skip);

    test("the Review tab: the form's error line and the field's border are red until the player types", async ({ page }) => {
      await page.goto(site.at("/review"));
      // The page has chosen the tab (ReviewTab.svelte, `data-ready`): Svelte has then attached the form's handler
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      const field = page.locator("form textarea");
      await field.fill("not a game");
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const line = page.locator("form [role=alert]");
      await expect(line).toBeVisible({ timeout: 60_000 });
      await expectErrorColour(line);
      await expect(field).toHaveAttribute("aria-invalid", "true");
      await expectErrorColour(field, "border-top-color");
      const problem = (await line.textContent())!, hint = (await page.locator("#game-hint").textContent())!;
      await expect(field).toHaveAccessibleDescription(`${problem} ${hint}`); // why a screen reader says "invalid"
      await field.press("End");
      await expect(line).toBeVisible(); // a key that changes no text leaves the line
      await field.press("x");
      await expect(line).toHaveCount(0);
      await expect(field).toHaveAttribute("aria-invalid", "false");
      await expect(field).toHaveAccessibleDescription(hint);
      await expect(field).toHaveValue("not a gamex");
    });

    test("the Review tab: the same problem twice gives a new line, which a screen reader says again", async ({ page }) => {
      await page.goto(site.at("/review"));
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      await page.locator("form textarea").fill("not a game");
      const review = page.getByRole("button", { name: "Review", exact: true }), line = page.locator("form [role=alert]");
      await review.click();
      await expect(line).toBeVisible({ timeout: 60_000 });
      const problem = (await line.textContent())!;
      await markOld(line);
      await review.click();
      await expect(newLine(line)).toHaveText(problem);
      await expect(line).toHaveCount(1);
      await expect(review).toBeFocused();
    });

    test("the board editor: a second text that fails for the same reason gives a new line", async ({ page }) => {
      const field = await openEditorPage(page, site.at("/editor")), line = page.locator("p[role=alert]");
      const read = async (text: string) => { await field.fill(text); await field.press("Enter"); };
      await read("not a position");
      await expect(line).toBeVisible();
      const problem = (await line.textContent())!;
      await markOld(line);
      await read("nor a position");
      await expect(newLine(line)).toHaveText(problem);
      await expect(line).toHaveCount(1);
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("nor a position");
    });

    // A press takes the focus from the field, so the page reads the field's text before the release. What it then says
    // must move no button: a button that leaves the pointer gets no click.
    /** Types `text`, then presses `button` for 100 ms, in which `said` shows. No button of the panel moves. */
    const pressAfter = async (page: Page, field: Locator, text: string, button: Locator, said: Locator) => {
      const buttons = page.locator("section").filter({ has: field }).getByRole("button");
      const places = () => buttons.evaluateAll(all =>
        all.map(b => `${b.textContent!.trim()} ${b.getBoundingClientRect().y}`));
      await expect(page.getByRole("button", { name: "Analyze", exact: true })).toBeEnabled({ timeout: 60_000 });
      await field.fill(text);
      await button.hover();
      const before = await places();
      await page.mouse.down();
      await expect(said).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(100); // a player's press
      return { before, after: await places() };
    };

    /** The board opens with `position`, which the address gives until the page's code takes it. */
    const opensWith = (page: Page, position: string) => page.waitForURL(url =>
      url.pathname === "/analysis" && new URLSearchParams(url.hash.slice(1)).get("position") === position,
      { waitUntil: "commit", timeout: 30_000 });

    for (const width of [390, 1280]) {
      test(`the board editor at ${width} pixels: a wrong text, then the first click on Analyze counts`, async ({ page }) => {
        await page.setViewportSize({ width, height: 720 });
        const field = await openEditorPage(page, site.at("/editor")), position = await field.inputValue();
        const analyze = page.getByRole("button", { name: "Analyze", exact: true });
        const line = page.locator("p[role=alert]");
        const { before, after } = await pressAfter(page, field, "not a position", analyze, line);
        expect(after).toEqual(before);
        await Promise.all([opensWith(page, position), page.mouse.up()]); // the last position that read
      });
    }

    // One player's steps on one page, with no wait for Analyze: the window's size changes, a position is turned down,
    // Standard start, a wrong text, then Analyze. Analyze is disabled until the engine has judged the position. So the
    // case reads the button at the press. Enabled, the press opens the board. Disabled, it opens nothing and the reason
    // shows, and the next press, once the button is enabled, opens the board. The visitor has declined the consent card
    // before each load: at 390 by 720 pixels it covers the window's lower part, where these buttons can stand.
    for (const again of [false, true]) {
      const name = again ? "the page opened again, then a press on Analyze" : "Standard start, then a press on Analyze";
      test(`the board editor at 390 pixels: ${name} at once gets what the button shows`, async ({ page }) => {
        await keepAll(page, DECLINED);
        const url = site.at("/editor"), field = await openEditorPage(page, url), position = await field.inputValue();
        await page.setViewportSize({ width: 390, height: 2400 });
        await page.setViewportSize({ width: 390, height: 720 });
        const analyze = page.getByRole("button", { name: "Analyze", exact: true });
        // The pointer goes to the button's place as a player's does: hover() would wait until the button stands still
        const down = async (button: Locator) => {
          await button.scrollIntoViewIfNeeded();
          const box = (await button.boundingBox())!;
          const x = box.x + box.width / 2, y = box.y + box.height / 2;
          const under = await button.evaluate((b, [x, y]) => { // null: the button itself
            const top = document.elementFromPoint(x, y);
            return b.contains(top) ? null : top?.textContent!.trim().slice(0, 60) ?? "nothing";
          }, [x, y]);
          expect(under, "what covers the button at the press").toBeNull();
          await page.mouse.move(x, y);
          const enabled = await button.isEnabled();
          await page.mouse.down();
          await page.waitForTimeout(100);
          return enabled;
        };
        await field.fill(TURNED_DOWN[site.name]);
        await down(page.getByRole("button", { name: "Standard start", exact: true }));
        await page.mouse.up();
        await expect(field).toHaveValue(position);
        if (again) {
          await page.evaluate(() => localStorage.clear());
          await openEditorPage(page, url);
          await expect(page.getByText("A game can reach this position")).toBeVisible({ timeout: 60_000 });
        }
        await field.fill("not a position");
        if (await down(analyze)) {
          console.log(`${site.name}, ${name}: enabled at the press`);
          const opens = opensWith(page, position).then(() => true, () => false);
          await page.mouse.up();
          expect(await opens, "enabled at the press, so the board opens").toBe(true);
          return;
        }
        await page.mouse.up();
        // One look at the page after the release. A button that is still disabled was so for the whole press.
        const still = await page.evaluate(() => location.pathname === "/editor" &&
          [...document.querySelectorAll("button")].some(b => b.textContent!.trim() === "Analyze" && b.disabled))
          .catch(() => false); // the page goes: the button was enabled before the release
        console.log(`${site.name}, ${name}: disabled at the press${still ? "" : ", enabled before the release"}`);
        if (!still) return; // enabled within the press: the browser may send the click or not, and both are right
        await expect(page.locator("p[role=alert]")).toBeVisible();
        await expect(analyze).toBeEnabled({ timeout: 60_000 });
        await down(analyze);
        await Promise.all([opensWith(page, position), page.mouse.up()]);
      });
    }

    test("the board editor: a position turned down, then the first click on Standard start counts", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 720 });
      const field = await openEditorPage(page, site.at("/editor")), position = await field.inputValue();
      const start = page.getByRole("button", { name: "Standard start", exact: true });
      const status = page.getByRole("status").filter({ hasText: /No game reaches|cannot read this position/ });
      const { before, after } = await pressAfter(page, field, TURNED_DOWN[site.name], start, status);
      expect(after).toEqual(before);
      await page.mouse.up();
      await expect(field).toHaveValue(position);
    });

    test("the Review tab: the file's error line has the error's colour, in both themes", async ({ page }) => {
      await page.goto(site.at("/review"));
      await loadReviewFile(page, { name: "not-a-review.json", mimeType: "application/json",
                                   buffer: Buffer.from("{}") });
      const line = page.getByRole("alert").filter({ hasText: `${site.name} could not load this file` });
      await expect(line).toBeVisible({ timeout: 60_000 });
      await expectErrorColour(line);
    });
  });
}
