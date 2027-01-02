// The problem of the Analysis board's Import (packages/review/src/ImportDialog.svelte) on the three sites: which of the
// dialog's two boxes it marks (aria-invalid and the red border), and that a marked box's description starts with the
// problem's line. A box that holds the only text is the one marked. With text in both, a position that does not read or
// that no game reaches marks the position, and moves that do not read or that the rules refuse mark the moves. A record
// whose own start is another position is about both boxes, and marks both. So does a first number in the moves that is
// not the position's. A change of a marked box takes the line and each mark away, also while the check runs. The same
// problem again is a new line. A problem of the position has the same words with moves as with none, and a start in the
// moves' own tag has the words of the moves. A box changed while a check of right texts runs opens nothing: the dialog
// keeps what the player typed. A dialog closed while its check runs, and a page left, open nothing and show nothing of
// that check. The boards' engine is off: the check runs in a rules worker of its own. Cyanotype's cases skip when
// CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none. Run:
// npm run test:layout -- tests/import-dialog-problem.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "./page-log.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { moveText } from "../../cyanotype/src/lib/game/notation.ts";
import { STANDARD_START, writePosition } from "../../cyanotype/src/lib/game/position.ts";
import { openEditorPage } from "./editor-page.ts";
import type { SiteName } from "./engine-page.ts";
import { expectErrorColour } from "./error-colour.ts";
import { newMenu } from "./keep-board.ts";
import { markOld, newLine } from "./new-line.ts";
import { QUIET } from "./quiet-site.ts";
import { SITES } from "./three-sites.ts";

interface Site {
  tag: string; // a record's tag for its start
  start: string; // a position that a game reaches
  legal: string; // a move there
  illegal: string; // a move that the rules refuse there
  other: string; // another position
  unread: string; // what the line says of "not a position"
  unreadTag: string; // and of moves whose own tag gives that start
  unreached?: string; // a position that reads and that no game reaches (Cyanotype's: cyanotype-editor.spec.ts)
}
const middle = (JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; position: SitePosition; legal: string[] }[]).find(f => f.name === "A middle game")!;
const SEVEN_FIELDS = "a position has seven fields: Blue's cells, Red's cells, Blue's hand, Red's hand, the mover, "
  + "the scores and the moves played.";
const OF: Record<SiteName, Site> = {
  "Hedge School": {
    tag: "Position", start: "A10-D10,D10-E13* Q10-T10 r2 0/0 1", legal: "N11-Q10", illegal: "A10-D10",
    other: "A10-D10 Q10-T10 r1 0/0 0", unreached: "A1-B2,A10-D10 Q10-T10 b1 0/0 0",
    unread: "Hedge School cannot read the position: a position has 5 fields, not 3 (position).",
    unreadTag: "The engine refused the game: a position has 5 fields, not 3 (position).",
  },
  Cyanotype: {
    tag: "Position", start: writePosition(middle.position), legal: moveText(middle.legal[0], null),
    illegal: `1@${Object.keys(middle.position.cells)[0]}`, other: STANDARD_START,
    unread: `Cyanotype cannot open this position: ${SEVEN_FIELDS}`,
    unreadTag: `Cyanotype cannot open these moves: ${SEVEN_FIELDS}`,
  },
  Mistak: {
    tag: "TPS", start: "x6/x6/x6/x6/x6/2,1,x4 1 2", legal: "c3", illegal: "a1",
    other: "x6/x6/x6/x6/x6/x6 1 1", unreached: "x5/x5/x5/x5/1,1,x3 1 2",
    unread: "Mistak cannot open this position: a position must look like x5/x5/x5/x5/x5 1 1.",
    unreadTag: 'The TPS tag "not a position": a position must look like x5/x5/x5/x5/x5 1 1 (line 1, column 1).',
  },
};

/** The Import's dialog, open on the site's Analysis board, with its boxes, their hints and its line. `go`: the way to
 *  the board, its address when not given. */
async function openImport(page: Page, site: (typeof SITES)[number], go?: () => Promise<unknown>) {
  await QUIET[site.name](page);
  await (go ? go() : page.goto(site.at("/analysis")));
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
    dialog, boxes, line, button, fill,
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

/** Each address that the Import opens on `page`, from before its load: openPage (packages/site/src/tabPage.svelte.ts)
 *  sets it before the check's end shows in the page. */
async function recordOpens(page: Page) {
  const opened: string[] = [];
  await page.exposeFunction("importOpens", (url: string) => { opened.push(url); });
  await page.addInitScript(() => {
    const { replaceState } = history;
    history.replaceState = (state, title, url) => {
      if (String(url).includes("via=")) (window as unknown as { importOpens(url: string): void }).importOpens(String(url));
      replaceState.call(history, state, title, url);
    };
  });
  return opened;
}

/** Holds the Import's next checks until `answer`. `asked`: the first one has started. Each check loads one engine file,
 *  the manifest: the page has compiled the module already (client.ts). */
async function holdCheck(page: Page) {
  let answer = () => {}, ask = () => {};
  const held = new Promise<void>(r => (answer = r)), asked = new Promise<void>(r => (ask = r));
  await page.route("**/engine/manifest.json", async route => { ask(); await held; await route.continue(); });
  return { asked, answer };
}

/** Lets a held check go and waits for its end, for a page that shows no end: its rules worker closes with the check
 *  (packages/engine/src/ownWorker.ts), and each address that the check opened has come by then (recordOpens). */
async function endCheck(page: Page, answer: () => void) {
  const ended = new Promise<void>(r => page.on("worker", w => w.once("close", () => r())));
  answer();
  await ended;
  await page.evaluate(() => {}).catch(() => {}); // a page that loads again has no answer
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
      const { tag, legal, unread, unreadTag, unreached } = OF[site.name];
      await send("not a position", "");
      await expect(line).toHaveText(unread);
      await send("not a position", legal);
      await expect(line, "with moves").toHaveText(unread);
      await marked(["Position"]);
      // The same start in the moves' own tag, with no position given apart: the words of the moves
      await send("", `[${tag} "not a position"]\n\n${legal}`);
      await expect(line).toHaveText(unreadTag);
      await marked(["Moves"]);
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
      const opened = await recordOpens(page);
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

    test("the Import: a dialog closed while its check runs opens nothing and shows no line, also when it is open again", async ({ page }) => {
      const opened = await recordOpens(page);
      const { dialog, boxes, line, button, fill, marked } = await openImport(page, site);
      const { start, legal, illegal } = OF[site.name];
      /** Sends `moves` from the start, and closes the dialog by `close` while their check is held. */
      const leave = async (moves: string, close: () => Promise<unknown>) => {
        const { asked, answer } = await holdCheck(page);
        await fill(start, moves);
        await asked;
        await close();
        await expect(dialog).toHaveCount(0);
        return answer;
      };
      const escape = () => page.keyboard.press("Escape");
      const ways: [way: string, close: () => Promise<unknown>][] = [
        ["Escape", escape],
        ["Cancel", () => dialog.getByRole("button", { name: "Cancel" }).click()],
        ["a click beside the dialog", () => page.mouse.click(5, 5)],
      ];
      for (const [way, close] of ways) {
        await test.step(way, async () => {
          await endCheck(page, await leave(legal, close));
          expect(opened, "after the close").toEqual([]);
          await newMenu(page, /^Import/);
          await expect(boxes.Moves).toHaveValue(legal); // the texts stay for the next Import
        });
      }
      await test.step("moves that the rules refuse", async () => {
        await endCheck(page, await leave(illegal, escape));
        await newMenu(page, /^Import/);
        await expect(line).toHaveCount(0);
        await marked([]);
      });
      await test.step("open again before the check's end", async () => {
        const answer = await leave(legal, escape);
        await newMenu(page, /^Import/);
        await expect(button).toBeEnabled(); // no check of this dialog runs
        await endCheck(page, answer);
        expect(opened, "in the dialog open again").toEqual([]);
        await button.click();
        await expect.poll(() => opened.length, { timeout: 120_000 }).toBe(1);
      });
    });

    test("the Import: a page left while its check runs opens nothing", async ({ page }) => {
      const opened = await recordOpens(page);
      const { fill } = await openImport(page, site, async () => {
        await openEditorPage(page, site.at("/editor")); // its code runs, so the link and Back load no page
        await page.getByRole("banner").getByRole("link", { name: "Analysis", exact: true }).click();
      });
      const { asked, answer } = await holdCheck(page);
      await fill(OF[site.name].start, OF[site.name].legal);
      await asked;
      await page.goBack();
      await expect(page).toHaveURL(url => url.pathname === "/editor");
      await endCheck(page, answer);
      expect(opened).toEqual([]);
    });
  });
}
