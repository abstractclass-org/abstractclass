// The problem of the Analysis board's Import (packages/review/src/ImportDialog.svelte) on the three sites: which of the
// dialog's two boxes it marks (aria-invalid and the red border), and that a marked box's description starts with the
// problem's line. A box that holds the only text is the one marked. With text in both, a text that the site cannot read
// marks its own box: the moves on each site, and the position on Mistak, which reads it first. Hedge School's and
// Cyanotype's engine reads the position with the moves, and its answer does not say which of them is wrong: both boxes
// are marked. A change of a marked box takes the line and each mark away. The same problem again is a new line. The
// boards' engine is off: the check runs in a rules worker of its own. Cyanotype's cases skip when CYANOTYPE_BASE_URL
// gives no preview, and Mistak's when MISTAK_BASE_URL gives none. Run:
// npm run test:layout -- tests/import-dialog-problem.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test, type Locator, type Page } from "./page-log.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { LITE } from "./cyanotype-review.ts";
import { expectErrorColour } from "./error-colour.ts";
import { keepBefore } from "./keep-before.ts";
import { newMenu } from "./keep-board.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { keepEngineOff } from "./mistak-review.ts";
import { markOld, newLine } from "./new-line.ts";
import { SITES } from "./three-sites.ts";

type Name = (typeof SITES)[number]["name"];
/** Each site's engine turned off (and no card over the board), moves that it reads, and the boxes that a position that
 *  does not read marks when the moves are there too. */
const OF: Record<Name, { quiet: (page: Page) => Promise<unknown>; moves: string; both: string[] }> = {
  "Hedge School": { moves: "D10-G10", both: ["Position", "Moves"], quiet: async page => {
    await keepBefore(page, CONSENT_KEY, { games: "denied" });
    await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
  } },
  Cyanotype: { moves: "1@-1,1", both: ["Position", "Moves"],
               quiet: page => keepBefore(page, CYANOTYPE_ENGINE_KEY, { ...LITE, on: false }) },
  Mistak: { moves: "a1 e5", both: ["Position"], quiet: async page => {
    await declineMistakGames(page.context());
    await keepEngineOff(page);
  } },
};

/** The Import's dialog, open on the site's Analysis board, with its boxes, their hints and its line. */
async function openImport(page: Page, site: (typeof SITES)[number]) {
  await OF[site.name].quiet(page);
  await page.goto(site.at("/analysis"));
  await newMenu(page, /^Import/);
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" });
  const boxes: Record<string, Locator> = { Position: dialog.getByLabel("Position"), Moves: dialog.getByLabel("Moves") };
  const hints: Record<string, string> = {
    Position: "Leave it empty for the standard start. Or set one up in the board editor.",
    Moves: (await dialog.getByText("The moves played from the position").textContent())!.replace(/\s+/g, " ").trim(),
  };
  const line = dialog.getByRole("alert");
  return {
    boxes, line,
    send: async (position: string, moves: string) => {
      await boxes.Position.fill(position);
      await boxes.Moves.fill(moves);
      await dialog.getByRole("button", { name: "Import" }).click();
      await expect(line).toBeVisible({ timeout: 120_000 });
    },
    again: () => dialog.getByRole("button", { name: "Import" }).click(),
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

    test("the Import with text in both boxes: a problem marks the box that it is about, or both", async ({ page }) => {
      const { boxes, line, send, marked } = await openImport(page, site), { moves, both } = OF[site.name];
      await send("not a position", moves);
      await marked(both);
      await boxes.Position.press("x"); // one change takes each mark away
      await expect(line).toHaveCount(0);
      await marked([]);
      await send(site.name === "Mistak" ? "x5/x5/x5/x5/x5 1 1" : "not a position", "not a game");
      await marked(["Moves"]);
    });

    test("the Import: the same problem twice gives a new line, which a screen reader says again", async ({ page }) => {
      const { line, send, again } = await openImport(page, site);
      await send("", "not a game");
      const problem = (await line.textContent())!;
      await markOld(line);
      await again();
      await expect(newLine(line)).toHaveText(problem);
      await expect(line).toHaveCount(1);
    });
  });
}
