// The Export menu's entries, the clipboard, and a shared review's intro, for the browser tests of the exports on each
// site: exports.spec.ts (Hedge School and Cyanotype), Mistak's mistak-review-file.spec.ts, and the specs that save a
// file from the menu.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

/** Chooses the entry `entry` of the page's first Export menu (the review's, or the first game's in the Review tab). */
export async function choose(page: Page, entry: RegExp) {
  await page.getByRole("button", { name: "Export" }).first().click();
  await page.getByRole("menuitem", { name: entry }).click();
}

/** Chooses the entry `entry` of the page's first Export menu, and answers the file that it saves: its name and text. */
export async function savedExport(page: Page, entry: RegExp): Promise<{ name: string; text: string }> {
  const [file] = await Promise.all([page.waitForEvent("download"), choose(page, entry)]);
  return { name: file.suggestedFilename(), text: readFileSync((await file.path())!, "utf8") };
}

/** The clipboard's text. Windows' clipboard gives each line end back as CR LF. */
export const clipboard = async (page: Page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");

/** A pattern of the text `text`, as it is. */
export const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** A shared review's intro: the paragraph on how the review works, the same on every site. */
export const HOW_IT_WORKS = "The link carries the game, not the engine's work. Your browser reviews the game again, "
  + "as it does a game that you import. The review shows each result when the engine finds it. With the sender's engine, "
  + "network and depth, your review is the same as the sender's: the same quality labels, lines and accuracy. A GPU "
  + "computes the network a little differently, so on a GPU a close call can rarely give another result.";
/** A shared review's intro for a network that the site has and the site's own engine: the game keeps them, and the
 *  intro says nothing of the engine. The network's name is the site's. Each break in the template's lines gives white
 *  space, which a pattern does not collapse. */
export const KEPT = new RegExp("^The sender's review: .+, at\\s+Standard \\(1,024 visits a position\\)\\.\\s+The game "
  + "keeps them for its review\\. Other games review as before\\.\\s*$");
/** The paragraphs of a shared review's intro, once its heading shows. */
export async function intro(page: Page) {
  const heading = page.getByRole("heading", { name: "A shared review" });
  await expect(heading).toBeVisible({ timeout: 60_000 });
  return heading.locator("xpath=..").locator("p");
}
