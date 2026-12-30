// The problem of the Analysis board's Import (packages/review/src/ImportDialog.svelte) on the three sites: which of the
// dialog's two boxes it marks (aria-invalid and the red border), and that a marked box's description starts with the
// problem's line. A box that holds the only text is the one marked. With text in both, a position that does not read or
// that no game reaches marks the position, and moves that do not read or that the rules refuse mark the moves. A record
// whose own start is another position is about both boxes, and marks both. So does a first number in the moves that is
// not the position's. A change of a marked box takes the line and each mark away, also while the check runs. The same
// problem again is a new line. A problem of the position has the same words with moves as with none. A box changed while
// a check of right texts runs opens nothing: the dialog keeps what the player typed. The boards' engine is off: the check runs in a rules worker of its own. Cyanotype's cases
// skip when CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none. Run:
// npm run test:layout -- tests/import-dialog-problem.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "./page-log.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { moveText } from "../../cyanotype/src/lib/game/notation.ts";
import { STANDARD_START, writePosition } from "../../cyanotype/src/lib/game/position.ts";
import { expectErrorColour } from "./error-colour.ts";
import { newMenu } from "./keep-board.ts";
import { markOld, newLine } from "./new-line.ts";
import { QUIET, type SiteName } from "./quiet-site.ts";
import { SITES } from "./three-sites.ts";

interface Site {
  tag: string; // a record's tag for its start
  start: string; // a position that a game reaches
  legal: string; // a move there
  illegal: string; // a move that the rules refuse there
  other: string; // another position
  unread: string; // what the line says of "not a position"
  unreached?: string; // a position that reads and that no game reaches (Cyanotype's: cyanotype-editor.spec.ts)
}
const middle = (JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; position: SitePosition; legal: string[] }[]).find(f => f.name === "A middle game")!;
const OF: Record<SiteName, Site> = {
  "Hedge School": {
    tag: "Position", start: "A10-D10,D10-E13* Q10-T10 r2 0/0 1", legal: "N11-Q10", illegal: "A10-D10",
    other: "A10-D10 Q10-T10 r1 0/0 0", unreached: "A1-B2,A10-D10 Q10-T10 b1 0/0 0",
    unread: "Hedge School cannot read the position: a position has 5 fields, not 3 (position)",
  },
  Cyanotype: {
    tag: "Position", start: writePosition(middle.position), legal: moveText(middle.legal[0], null),
    illegal: `1@${Object.keys(middle.position.cells)[0]}`, other: STANDARD_START,
    unread: "Cyanotype cannot open this position: a position has seven fields: Blue's cells, Red's cells, Blue's hand, Red's hand, the mover, the scores and the moves played.",
  },
  Mistak: {
    tag: "TPS", start: "x6/x6/x6/x6/x6/2,1,x4 1 2", legal: "c3", illegal: "a1",
    other: "x6/x6/x6/x6/x6/x6 1 1", unreached: "x5/x5/x5/x5/1,1,x3 1 2",
    unread: "Mistak cannot open this position: a position must look like x5/x5/x5/x5/x5 1 1.",
  },
};

/** The Import's dialog, open on the site's Analysis board, with its boxes, their hints and its line. */
async function openImport(page: Page, site: (typeof SITES)[number]) {
  await QUIET[site.name](page);
  await page.goto(site.at("/analysis"));
  await newMenu(page, /^Import/);
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" });
  const boxes: Record<string, Locator> = { Position: dialog.getByLabel("Position"), Moves: dialog.getByLabel("Moves") };
  const hints: Record<string, string> = {
    Position: "Leave it empty for the standard start. Or set one up in the board editor.",
    Moves: (await dialog.getByText("The moves played from the position").textContent())!.replace(/\s+/g, " ").trim(),
  };
  const line = dialog.getByRole("alert"), button = dialog.getByRole("button", { name: "Import" });
  const fill = async (position: string, moves: string) => {
    await boxes.Position.fill(position);
    await boxes.Moves.fill(moves);
    await button.click();
  };
  return {
    boxes, line, button, fill,
    send: async (position: string, moves: string) => {
      await fill(position, moves);
      await expect(line).toBeVisible({ timeout: 120_000 });
    },
    /** Checks that the boxes of `names` alone are marked, each with the line first in its description. */
    marked: async (names: string[]) => {
      const problem = names.length ? `${await line.textContent()} ` : "";
      for (const [name, box] of Object.entries(boxes)) {
        const wrong = names.includes(name);
        await expect(box, name).toHaveAttribute("aria-invalid", String(wrong));
        await expect(box, name).toHaveAccessibleDescription(`${wrong ? problem : ""}${hints[name]}`);
      }
    },
  };
}

/** Holds the Import's next checks until `answer`. `asked`: the first one has started. Each check loads one engine file,
 *  the manifest: the page has compiled the module already (client.ts). */
async function holdCheck(page: Page) {
  let answer = () => {}, ask = () => {};
  const held = new Promise<void>(r => (answer = r)), asked = new Promise<void>(r => (ask = r));
  await page.route("**/engine/manifest.json", async route => { ask(); await held; await route.continue(); });
  return { asked, answer };
}

for (const site of SITES) {
  test.describe(site.name, () => {
    test.skip(!!site.skip, site.skip);
    test.setTimeout(240_000);

    test("the Import: a problem marks the one box that holds text, until the player types there", async ({ page }) => {
      const { boxes, line, send, marked } = await openImport(page, site);
      await marked([]);
      await send("", "not a game");
      await marked(["Moves"]);
      await expectErrorColour(boxes.Moves, "border-top-color");
      await boxes.Position.press("x"); // the other box: the moves are as wrong as before
      await expect(line).toBeVisible();
      await marked(["Moves"]);
      await boxes.Moves.press("x");
      await expect(line).toHaveCount(0);
      await marked([]);
      await send("not a position", "");
      await marked(["Position"]);
      await expectErrorColour(boxes.Position, "border-top-color");
      await boxes.Position.press("x");
      await expect(line).toHaveCount(0);
      await marked([]);
    });

    test("the Import with text in both boxes: a problem marks the box that it is about", async ({ page }) => {
      const { boxes, line, send, marked } = await openImport(page, site);
      const { tag, start, legal, illegal, other, unreached } = OF[site.name];
      const cases: [why: string, position: string, moves: string, names: string[]][] = [
        ["a position that does not read", "not a position", legal, ["Position"]],
        ["moves that do not read", start, "not a game", ["Moves"]],
        ["a move that the rules refuse", start, illegal, ["Moves"]],
        ["a record from another start", start, `[${tag} "${other}"]\n\n${legal}`, ["Position", "Moves"]],
        ["moves numbered for another start", start, `1. ${legal}`, ["Position", "Moves"]],
      ];
      if (unreached) cases.push(["a position that no game reaches", unreached, legal, ["Position"]]);
      for (const [why, position, moves, names] of cases) {
        await test.step(why, async () => {
          await send(position, moves);
          await marked(names);
          await boxes[names[0]].press("x"); // one change takes the line and each mark away
          await expect(line).toHaveCount(0);
          await marked([]);
        });
      }
    });

    test("the Import: a problem of the position has the same words with moves as with none", async ({ page }) => {
      const { line, send, marked } = await openImport(page, site);
      const { legal, unread, unreached } = OF[site.name];
      await send("not a position", "");
      await expect(line).toHaveText(unread);
      await send("not a position", legal);
      await expect(line).toHaveText(unread);
      await marked(["Position"]);
      if (!unreached) return;
      await send(unreached, "");
      const alone = (await line.textContent())!;
      await send(unreached, legal);
      await expect(line).toHaveText(alone);
      await marked(["Position"]);
    });

    test("the Import: the same problem twice gives a new line, which a screen reader says again", async ({ page }) => {
      const { line, button, send } = await openImport(page, site);
      await send("", "not a game");
      const problem = (await line.textContent())!;
      await markOld(line);
      await button.click();
      await expect(newLine(line)).toHaveText(problem);
      await expect(line).toHaveCount(1);
    });

    test("the Import: a box changed while its check runs gets no mark for the text from before", async ({ page }) => {
      const { boxes, line, button, fill, marked } = await openImport(page, site);
      const { asked, answer } = await holdCheck(page);
      await fill(OF[site.name].start, OF[site.name].illegal);
      await asked;
      await boxes.Moves.press("x");
      answer();
      await expect(button).toBeEnabled({ timeout: 120_000 }); // the check has ended
      await expect(line).toHaveCount(0);
      await marked([]);
    });

    test("the Import: a box changed while its check runs opens nothing, and the next Import opens the new text", async ({ page }) => {
      // Each address that the Import opens: openPage (packages/site/src/tabPage.svelte.ts) sets it before the button is back
      const opened: string[] = [];
      await page.exposeFunction("importOpens", (url: string) => { opened.push(url); });
      await page.addInitScript(() => {
        const { replaceState } = history;
        history.replaceState = (state, title, url) => {
          if (String(url).includes("via=")) (window as unknown as { importOpens(url: string): void }).importOpens(String(url));
          replaceState.call(history, state, title, url);
        };
      });
      const { boxes, line, button, fill, marked } = await openImport(page, site);
      const { asked, answer } = await holdCheck(page);
      const { start, legal } = OF[site.name];
      await fill(start, legal);
      await asked;
      await boxes.Moves.fill("");
      answer();
      // The check has ended: the button has its name again, or the page went and the dialog with it
      await expect.poll(async () => await button.count() || !await boxes.Position.count(), { timeout: 120_000 }).toBeTruthy();
      expect(opened).toEqual([]);
      await expect(boxes.Position).toHaveValue(start);
      await expect(boxes.Moves).toHaveValue("");
      await expect(line).toHaveCount(0);
      await marked([]);
      await button.click();
      await expect.poll(() => opened, { timeout: 120_000 })
        .toEqual([`/analysis#${new URLSearchParams({ position: start, via: "pasted_position" })}`]);
    });
  });
}
