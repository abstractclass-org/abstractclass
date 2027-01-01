// The Review tab's two error lines on the three sites: the form's line (a game record that the site cannot read) and
// the file's line (a file that is not a review file). Each line takes the error's colour (`text-error`, --error in
// packages/site/src/site.css), in both themes, and so does the border of the game record field (aria-invalid). The
// field's description starts with the form's line. The line and the border go when the player types. The same
// text again gives a new line, and so does a second text in the board editor's field that fails for the same reason.
// That line is the field's description, and it moves no button of the editor, so the first click on a button counts.
// Analyze with such a text keeps the player on the editor, in the field. A press on Analyze before the engine has
// judged the position opens the board at its answer. While a text does not read, no line judges the position before
// it. A line about a click on the board, above the buttons, goes as the player types in the field: no press meets it.
// Copy says so when the browser refuses the clipboard, and selects the position in the field.
// The Import dialog's line is in import-dialog-problem.spec.ts. Cyanotype's cases skip when CYANOTYPE_BASE_URL gives no
// preview, and Mistak's when MISTAK_BASE_URL gives none. Run:
// npx playwright test tests/review-error-lines.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "./page-log.ts";
import { expectErrorColour } from "./error-colour.ts";
import { openEditorPage } from "./editor-page.ts";
import { markOld, newLine } from "./new-line.ts";
import { answerRequests } from "./engine-fault.ts";
import { fileInput, loadReviewFile } from "./review-file.ts";
import { SITES } from "./three-sites.ts";
import { writePosition } from "../../cyanotype/src/lib/game/position.ts";

type SiteName = (typeof SITES)[number]["name"];
/** Each site's position that reads, and that its engine turns down: no game reaches it, or a hand lacks its cells. */
const TURNED_DOWN: Record<SiteName, string> = {
  "Hedge School": "- - b1 0/0 0",
  "Cyanotype": "0,0 - -|-|- -|-|- b1 0/0 0",
  "Mistak": "x5/x5/x5/x5/1212121,x4 1 2",
};
/** Cyanotype's test positions. */
const fixtures = JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; position: Parameters<typeof writePosition>[0] }[];
/** Another position that a game reaches, as the site writes it. */
const OTHER: Record<SiteName, string> = {
  "Hedge School": "A10-D10,D10-G12 L10-O9*,O9-Q10*,Q10-T10 b2 0/0 3",
  "Cyanotype": writePosition(fixtures.find(f => f.name === "A middle game")!.position),
  "Mistak": "2,x4/x5/x5/x5/x5 2 1",
};
/** The position of OTHER at a count that no game has there, the box of the count, and
 *  the count that a game has. */
const MISCOUNTED: Record<SiteName, { text: string; box: string; count: string }> = {
  "Hedge School": { text: "A10-D10,D10-G12 L10-O9*,O9-Q10*,Q10-T10 b1 0/0 0", box: "#edge-count", count: "3" },
  "Cyanotype": miscounted(fixtures.find(f => f.name === "A middle game")!.position),
  "Mistak": { text: "2,x4/x5/x5/x5/x5 2 5", box: "#move-number", count: "1" },
};
function miscounted(position: Parameters<typeof writePosition>[0]) {
  return { text: writePosition({ ...position, ply: 0 }), box: "#move-count", count: String(position.ply) };
}
/** What the engine says of a position that it turns down. */
const turnedDown = (page: Page) =>
  page.getByRole("status").filter({ hasText: /No game reaches|cannot read this position/ });

/** Why each site's reader does not read "not a position", as the player sees it. */
const REASON: Record<SiteName, string> = {
  "Hedge School": "a position has five fields: Blue's edges, Red's edges, the mover, the scores and the edge count",
  "Cyanotype": "a position has seven fields: Blue's cells, Red's cells, Blue's hand, Red's hand, the mover, the scores and the moves played",
  "Mistak": "a position must look like x5/x5/x5/x5/x5 1 1",
};
/** What the engine says of a position: a game reaches it, no game does, or the engine refuses it. */
const verdict = (page: Page) =>
  page.getByRole("status").filter({ hasText: /A game can reach|No game reaches|cannot read this position/ });

/** Clicks on each site's board that do nothing, and leave a line under the tools that says why. */
const HINT: Record<SiteName, (page: Page, field: Locator) => Promise<void>> = {
  "Hedge School": async (page, field) => {
    await field.fill("A10-D10,E5-G5*,E15-G15*,E10-G10 Q10-T10 b1 0/0 3"); // Blue has two marks and an edge with none
    await field.press("Enter");
    await page.getByRole("radio", { name: "Marks" }).click();
    for (const name of ["E10", "G10"])
      await page.locator("svg.board").getByRole("button", { name, exact: true }).click();
  },
  "Cyanotype": async page => { // an empty hex of a hand, with no cell chosen: the lower right corner of a blueprint
    const grid = page.locator("svg.hand.p0 > svg").first(), { width, height } = (await grid.boundingBox())!;
    await grid.click({ position: { x: width - 5, y: height - 5 } });
  },
  "Mistak": async page => { // a wall on a capstone
    const square = page.getByRole("gridcell", { name: /^a1\b/ });
    for (const piece of ["Capstone", "Wall"]) {
      await page.getByRole("radio", { name: piece, exact: true }).click();
      await square.click();
    }
  },
};

/** A page that holds each request to the engine once `held` is there. A call of one of `held` sends its request. */
type Holds = { held?: (() => void)[] };
/** Before the page opens: makes it one that can hold the engine's requests. */
const canHold = (page: Page) => answerRequests(page, () => (m, send) => {
  const { held } = window as Holds;
  if (m.request?.action !== "describe" || !held) return;
  held.push(send);
  return "held";
}, null);
const hold = (page: Page) => page.evaluate(() => { (window as Holds).held = []; });
/** Lets the requests go, once there are `count`, and holds none after them. */
const letGo = async (page: Page, count: number) => {
  await page.waitForFunction(count => (window as Holds).held!.length >= count, count, { timeout: 60_000 });
  await page.evaluate(() => {
    const { held } = window as Holds;
    delete (window as Holds).held;
    held!.forEach(send => send());
  });
};

/** Fingers on the page, from before it opens: the touch emulation changes the layout. The call gives the points that the
 *  fingers touch from now on. */
const fingersOn = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  return (type: "touchStart" | "touchEnd", ...points: { x: number; y: number; id?: number }[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
};
const middle = async (target: Locator) => {
  const { x, y, width, height } = (await target.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};

/** The board editor's button with this name. */
const button = (page: Page, name: "Analyze" | "Copy" | "Standard start") => page.getByRole("button", { name, exact: true });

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
      await expect(field).toHaveAttribute("aria-invalid", "true");
      await expect(field).toHaveAccessibleDescription(problem); // the line stands behind the buttons
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("nor a position");
      await expectErrorColour(field, "border-top-color");
    });

    // A press takes the focus from the field, so the page reads the field's text before the release. What it then says
    // must move no button: a button that leaves the pointer gets no click.
    /** Types `text`, then holds `pressed` down until `said` shows (`lines` 0: until it has gone) and 100 ms more. The
     *  caller lets the mouse go. It gives where the panel's buttons stood before the press and at its end. */
    const pressAfter = async (page: Page, field: Locator, text: string, pressed: Locator, said: Locator, lines = 1) => {
      const buttons = page.locator("section").filter({ has: field }).getByRole("button");
      const places = () => buttons.evaluateAll(all =>
        all.map(b => `${b.textContent!.trim()} ${b.getBoundingClientRect().y}`));
      await field.fill(text);
      await pressed.hover();
      const before = await places();
      await page.mouse.down();
      await expect(said).toHaveCount(lines, { timeout: 60_000 });
      await page.waitForTimeout(100); // a player's press
      return { before, after: await places() };
    };

    /** Scrolls to the end of the page, where a player reads the reasons. */
    const toEnd = (page: Page, last = turnedDown(page)) => last.evaluate(async line => {
      for (let box: Element | null = line; box; box = box.parentElement) box.scrollTop = box.scrollHeight;
      await new Promise(requestAnimationFrame);
    });

    /** The board opens with `position`, which the address gives until the page's code takes it. */
    const opensWith = (page: Page, position: string) => page.waitForURL(url =>
      url.pathname === "/analysis" && new URLSearchParams(url.hash.slice(1)).get("position") === position,
      { waitUntil: "commit", timeout: 30_000 });

    for (const width of [390, 1280]) {
      test(`the board editor at ${width} pixels: a wrong text, then the first click on Analyze leads to the field`, async ({ page }) => {
        await page.setViewportSize({ width, height: 720 });
        const field = await openEditorPage(page, site.at("/editor")), position = await field.inputValue();
        const analyze = button(page, "Analyze"), line = page.locator("p[role=alert]");
        await expect(analyze).toBeEnabled({ timeout: 60_000 });
        const { before, after } = await pressAfter(page, field, "not a position", analyze, line);
        expect(after).toEqual(before);
        await page.mouse.up();
        await expect(field, "the click counts, and the page stays").toBeFocused();
        await expect(line).toBeVisible();
        await expect(field).toHaveValue("not a position");
        // A button's position takes the text and its reason away, and Analyze opens the board from it
        await button(page, "Standard start").click();
        await expect(line).toHaveCount(0);
        await expect(field).toHaveValue(position);
        await Promise.all([opensWith(page, position), analyze.click()]);
      });
    }

    test("the board editor: the reason for a wrong text is a whole sentence", async ({ page }) => {
      const field = await openEditorPage(page, site.at("/editor"));
      await field.fill("not a position");
      await field.press("Enter");
      await expect(page.locator("p[role=alert]"))
        .toHaveText(`This is not a position that the editor can set up: ${REASON[site.name]}.`);
    });

    // The engine's verdict is of the position that read before. Under the reason, it would seem to be of the text.
    test("the board editor: while a text does not read, no line judges the position before it", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 720 }); // the page's end is in view: a shorter page moves it
      const field = await openEditorPage(page, site.at("/editor")), line = page.locator("p[role=alert]");
      const read = async (text: string) => { await field.fill(text); await field.press("Enter"); };
      await read(TURNED_DOWN[site.name]);
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      await toEnd(page);
      const { before, after } = await pressAfter(page, field, "not a position", button(page, "Analyze"), line);
      expect(after).toEqual(before);
      await expect(verdict(page), "in the press").toHaveCount(0);
      await page.mouse.up();
      await expect(field).toBeFocused();
      await expect(verdict(page), "after it").toHaveCount(0);
      await read(TURNED_DOWN[site.name]); // the same position, so the engine has nothing new to say
      await expect(turnedDown(page), "the text reads again").toBeVisible();
      await expect(line).toHaveCount(0);
      await read("nor a position");
      await expect(line).toBeVisible();
      await expect(verdict(page)).toHaveCount(0);
      await button(page, "Standard start").click();
      await expect(verdict(page), "another position").toBeVisible({ timeout: 60_000 });
      await expect(line).toHaveCount(0);
    });

    // Hedge School's editor has no such line. No test.skip: GitHub's Tests refuse a skipped case
    if (site.name !== "Hedge School") test("the board editor: a text that does not read leaves the line that the engine reads the position", async ({ page }) => {
      await canHold(page);
      const field = await openEditorPage(page, site.at("/editor")), reading = page.getByText("The engine reads the position…");
      await expect(verdict(page)).toBeVisible({ timeout: 60_000 });
      await hold(page);
      await field.fill(OTHER[site.name]);
      await field.press("Enter");
      await expect(reading).toBeVisible();
      await field.fill("not a position");
      await field.press("Enter");
      await expect(page.locator("p[role=alert]")).toBeVisible();
      await expect(reading, "beside the reason").toBeVisible();
      await letGo(page, 1);
      await expect(reading).toHaveCount(0);
      await expect(verdict(page)).toHaveCount(0);
    });

    test("the board editor: a wrong text, then Analyze by the keyboard leads to the field", async ({ page }) => {
      const field = await openEditorPage(page, site.at("/editor")), analyze = button(page, "Analyze");
      await expect(analyze).toBeEnabled({ timeout: 60_000 });
      for (const key of ["Enter", "Space"]) {
        await field.fill(`not a position: ${key}`);
        await analyze.focus();
        await expect(page.locator("p[role=alert]")).toBeVisible();
        await expect(analyze).toBeFocused();
        await page.keyboard.press(key);
        await expect(field, key).toBeFocused();
      }
    });

    // The page holds the engine's answer until the test lets it go, so the press comes before it on each machine
    test("the board editor: a new position, then a press on Analyze before the engine's answer opens the board", async ({ page }) => {
      await canHold(page);
      const field = await openEditorPage(page, site.at("/editor")), analyze = button(page, "Analyze");
      await field.fill(TURNED_DOWN[site.name]); // Analyze is off here
      await field.press("Enter");
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      await expect(analyze).toBeDisabled();
      await hold(page);
      await field.fill(OTHER[site.name]);
      await analyze.click({ delay: 100 });
      await Promise.all([opensWith(page, OTHER[site.name]), letGo(page, 1)]);
    });

    test("the board editor: a position turned down, then a press on Analyze for a new one moves no button", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 720 }); // the page's end is in view: a shorter page moves it
      const field = await openEditorPage(page, site.at("/editor")), analyze = button(page, "Analyze");
      await field.fill(TURNED_DOWN[site.name]);
      await field.press("Enter");
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      await toEnd(page);
      const { before, after } = await pressAfter(page, field, OTHER[site.name], analyze, turnedDown(page), 0);
      expect(after).toEqual(before);
      await Promise.all([opensWith(page, OTHER[site.name]), page.mouse.up()]);
    });

    // Chromium sends the finger's click after the up, as an event of its own, and the page reads the text between the
    // two: a page that lets its lines go at the up moves the button before the click. Cyanotype and Mistak take the
    // engine's lines away for each new text. Hedge School keeps them until the engine's answer, which came 14 ms after
    // the click (Chromium 153), so a new position moves nothing there in time. A text that does not read does.
    const wrong = site.name === "Hedge School", next = wrong ? "not a position" : OTHER[site.name];
    test(`the board editor: a position turned down, then a finger's press on Analyze for a ${
      wrong ? "wrong one leads to the field" : "new one opens it"}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 720 });
      const touch = await fingersOn(page);
      const field = await openEditorPage(page, site.at("/editor")), analyze = button(page, "Analyze");
      await field.fill(TURNED_DOWN[site.name]);
      await field.press("Enter");
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      await toEnd(page);
      await field.fill(next);
      await analyze.hover(); // in view, and under no other box
      await touch("touchStart", await middle(analyze));
      await page.waitForTimeout(100); // a player's press
      if (!wrong) return void await Promise.all([opensWith(page, next), touch("touchEnd")]);
      await touch("touchEnd");
      await expect(page.locator("p[role=alert]")).toBeVisible();
      await expect(field, "the finger's click").toBeFocused();
    });

    // A tap sends the button's down, up and click at once, after the finger. The down ends the number, so the click comes
    // before the engine's answer on it.
    test("the board editor: a position turned down, then its count typed and a tap on Analyze opens the board", async ({ page }) => {
      const { text, box, count } = MISCOUNTED[site.name];
      await page.setViewportSize({ width: 390, height: 720 });
      const touch = await fingersOn(page);
      const field = await openEditorPage(page, site.at("/editor")), analyze = button(page, "Analyze");
      await field.fill(text);
      await field.press("Enter");
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      await page.locator(box).fill(count);
      await expect(analyze, "the page has not read the number").toBeDisabled();
      await analyze.scrollIntoViewIfNeeded();
      await touch("touchStart", await middle(analyze));
      await Promise.all([page.waitForURL(url => url.pathname === "/analysis", { waitUntil: "commit", timeout: 30_000 }), touch("touchEnd")]);
    });

    test("the board editor: two fingers that leave the page take no room from the next press", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 720 }); // the page's end is in view: a shorter page moves it
      const touch = await fingersOn(page);
      const field = await openEditorPage(page, site.at("/editor")), analyze = button(page, "Analyze");
      await field.fill(TURNED_DOWN[site.name]);
      await field.press("Enter");
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      await toEnd(page);
      await field.fill(OTHER[site.name]);
      await analyze.hover();
      const place = () => analyze.evaluate(b => b.getBoundingClientRect().y), before = await place();
      const text = (await page.getByText("Paste a position here to set it up.").boundingBox())!;
      const [one, two] = [20, 90].map((x, id) => ({ x: text.x + x, y: text.y + text.height / 2, id }));
      await touch("touchStart", one);
      await touch("touchStart", one, two);
      await touch("touchEnd", two);
      await touch("touchEnd");
      await page.mouse.down();
      await expect(turnedDown(page)).toHaveCount(0, { timeout: 60_000 });
      await page.waitForTimeout(700); // over the half second after which a pointer's up lets the room go
      expect(await place(), "Analyze's place in the press").toBe(before);
      await Promise.all([opensWith(page, OTHER[site.name]), page.mouse.up()]);
    });

    test("the board editor: a press that ends with no click leaves no empty room under the buttons", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 720 }); // beside the board, the panel can be taller than its lines
      const field = await openEditorPage(page, site.at("/editor"));
      await field.fill(TURNED_DOWN[site.name]);
      await field.press("Enter");
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      const under = () => page.locator("section").filter({ has: field }).evaluate(panel => // from the last line to the panel's end
        Math.round(panel.getBoundingClientRect().bottom
                   - [...panel.querySelectorAll("[role=status]")].at(-1)!.lastElementChild!.getBoundingClientRect().bottom));
      const before = await under();
      await field.fill(OTHER[site.name]);
      await button(page, "Analyze").click({ button: "right" });
      await expect(turnedDown(page)).toHaveCount(0, { timeout: 60_000 });
      await expect.poll(under).toBe(before);
    });

    // A system's own menu can take the up of a right click, so the page gets its `contextmenu` and no up. Windows sends
    // that event after the up, and Linux at the down, so the page gets the case's own alone, before the up.
    test("the board editor: a right click whose up the system's menu takes leaves no empty room", async ({ page }) => {
      await page.addInitScript(() => addEventListener("contextmenu", e => {
        if (e.isTrusted) e.stopImmediatePropagation();
      }, true));
      await page.setViewportSize({ width: 390, height: 720 });
      const field = await openEditorPage(page, site.at("/editor")), analyze = button(page, "Analyze");
      await field.fill(TURNED_DOWN[site.name]);
      await field.press("Enter");
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      const room = page.locator("[style*=min-height]");
      await analyze.hover();
      await page.mouse.down({ button: "right" });
      await expect(room).not.toHaveCSS("min-height", "0px");
      await analyze.dispatchEvent("contextmenu", { button: 2 });
      await expect(room, "with no up").toHaveCSS("min-height", "0px");
      await page.mouse.up({ button: "right" });
    });

    test("the board editor: Copy that the browser refuses says so and selects the position", async ({ page }) => {
      const thrown: string[] = [];
      page.on("pageerror", e => thrown.push(e.message));
      await page.context().grantPermissions([]); // the browser then refuses every permission, the clipboard's too
      await page.setViewportSize({ width: 390, height: 720 }); // the page's end is in view: a shorter page moves it
      const field = await openEditorPage(page, site.at("/editor")), position = await field.inputValue();
      const note = page.getByRole("alert").filter({ hasText: "The browser did not let the page copy the position." });
      const copy = button(page, "Copy"), start = button(page, "Standard start");
      const selected = () => field.evaluate((input: HTMLInputElement) =>
        document.activeElement === input ? input.value.slice(input.selectionStart!, input.selectionEnd!) : null);
      await expect(verdict(page)).toBeVisible({ timeout: 60_000 }); // no later line of the engine
      await copy.hover();
      const place = () => start.evaluate(b => b.getBoundingClientRect().y), before = await place();
      await copy.click();
      await expect(note).toContainText("The page selected it in the field.");
      await expect.poll(selected).toBe(position);
      expect(await place(), "the note stands under the buttons").toBe(before);
      // Another position takes the note away in the press on a button, which stays under the pointer
      await toEnd(page, note);
      const places = await pressAfter(page, field, OTHER[site.name], start, note, 0);
      expect(places.after).toEqual(places.before);
      await page.mouse.up();
      await expect(field).toHaveValue(position);
      // The field does not hold the position: the page selects nothing
      await field.fill("not a position");
      await copy.click();
      await expect(note).toContainText("Try again.");
      await expect(copy).toBeFocused();
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await copy.click();
      await expect(note).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Copied", exact: true })).toBeVisible();
      expect(thrown).toEqual([]);
    });

    // The widths are many, as the width at which the words take a line of their own depends on the font. Mistak's move
    // number has no words
    if (site.name !== "Mistak") test("the board editor: the words beside the count move no button", async ({ page }) => {
      await openEditorPage(page, site.at("/editor"));
      const count = page.locator("#edge-count, #move-count"), last = (await count.getAttribute("max"))!;
      const moved: string[] = [], said = new Set<string>();
      for (let width = 320; width <= 400; width += 10) {
        await page.setViewportSize({ width, height: 900 });
        const places = new Set<number>();
        for (const number of ["0", "1", last]) {
          await count.fill(number);
          await count.press("Enter");
          said.add(await count.evaluate(input => (input.nextElementSibling as HTMLElement).innerText.trim()));
          places.add(await button(page, "Analyze").evaluate(b =>
            Math.round(b.getBoundingClientRect().y - b.closest("section")!.getBoundingClientRect().y)));
        }
        if (places.size > 1) moved.push(`${width} px: ${[...places].join(", ")}`);
      }
      expect([...said], "one left, two left, and none").toHaveLength(3);
      expect(moved, "the widths where the button moves, and its places").toEqual([]);
    });

    test("the board editor: a press on Analyze before the engine turns the position down keeps the page", async ({ page }) => {
      await canHold(page);
      const field = await openEditorPage(page, site.at("/editor")), analyze = button(page, "Analyze");
      await expect(analyze).toBeEnabled({ timeout: 60_000 });
      await hold(page);
      await field.fill(TURNED_DOWN[site.name]);
      await analyze.click({ delay: 100 });
      await letGo(page, 1);
      await expect(turnedDown(page)).toBeVisible({ timeout: 60_000 });
      await expect(analyze).toBeDisabled();
      await expect(field).toHaveValue(TURNED_DOWN[site.name]);
    });

    test("the board editor: another button ends the wait of a press on Analyze", async ({ page }) => {
      await canHold(page);
      const field = await openEditorPage(page, site.at("/editor")), position = await field.inputValue();
      const analyze = button(page, "Analyze");
      await expect(analyze).toBeEnabled({ timeout: 60_000 });
      await hold(page);
      await field.fill(OTHER[site.name]);
      await analyze.click({ delay: 100 });
      await button(page, "Copy").click(); // the position stays, and the player asked for no board last
      await letGo(page, 1);
      await expect(analyze).toBeEnabled({ timeout: 60_000 });
      await button(page, "Standard start").click();
      await Promise.all([opensWith(page, position), analyze.click()]);
    });

    test("the board editor: a position turned down, then the first click on Standard start counts", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 720 });
      const field = await openEditorPage(page, site.at("/editor")), position = await field.inputValue();
      await expect(button(page, "Analyze")).toBeEnabled({ timeout: 60_000 }); // the engine answers
      const { before, after } =
        await pressAfter(page, field, TURNED_DOWN[site.name], button(page, "Standard start"), turnedDown(page));
      expect(after).toEqual(before);
      await page.mouse.up();
      await expect(field).toHaveValue(position);
    });

    test("the board editor: a line about a click on the board goes before a press, and no button moves", async ({ page }) => {
      // The whole page is in view. On a page that scrolls, the browser scrolls to make up for a line that goes
      await page.setViewportSize({ width: 390, height: 2400 });
      const field = await openEditorPage(page, site.at("/editor")), position = await field.inputValue();
      const start = button(page, "Standard start"), hint = page.locator("section p.text-error[role=status]");
      await expect(button(page, "Analyze")).toBeEnabled({ timeout: 60_000 }); // the board is there
      await HINT[site.name](page, field);
      await expect(hint).toBeVisible();
      const { before, after } = await pressAfter(page, field, OTHER[site.name], start, hint, 0);
      expect(after).toEqual(before);
      await page.mouse.up();
      await expect(field).toHaveValue(position);
    });

    test("the board editor: an arrow of the count's box stays under the pointer beside a line about a click", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 2400 }); // the whole page is in view, as in the case before
      const field = await openEditorPage(page, site.at("/editor")), count = page.locator(MISCOUNTED[site.name].box);
      await expect(button(page, "Analyze")).toBeEnabled({ timeout: 60_000 }); // the board is there
      await HINT[site.name](page, field);
      await expect(page.locator("section p.text-error[role=status]")).toBeVisible();
      const first = Number(await count.inputValue()), { x, y, width, height } = (await count.boundingBox())!;
      await page.mouse.move(x + width - 16, y + height * 0.35); // the upper arrow, which shows under the pointer
      for (const more of [1, 2]) {
        await page.mouse.down();
        await page.mouse.up();
        await expect(count, `click ${more}`).toHaveValue(String(first + more));
      }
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
