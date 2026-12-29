// Learn's page (/learn, the lessons) and Puzzles' page (/puzzles) on a build of the early edition, for the specs that
// need them.
import { expect, type Locator, type Page } from "./page-log.ts";
import { ALERT_DELAY } from "../../../packages/site/src/alertDelay.ts";

/** Opens Learn by a link in the page (openByLink). `at` gives a path's address. */
export const openLearnPage = (page: Page, at = (path: string) => path) =>
  openByLink(page, "learn", "Learn the game", page.getByRole("heading", { name: "Learn the game" }), at);

/** Opens Puzzles by a link in the page (openByLink), at its first puzzle. */
export const openPuzzlesPage = (page: Page) =>
  openByLink(page, "puzzles", "Puzzle themes", page.getByRole("navigation", { name: "Puzzle modes" }));

/** Opens a page by a link in the page, as the full edition's header has one. The early edition's builds hold the page,
 *  and only its `load` (its +page.ts) leads its address home. So the page's module comes without its `load`, from a
 *  build or from the development server. `words` are words that the page's module alone holds, and `shown` is a part of
 *  the open page. It moves the page's clock, which may be stopped (stop-clock.ts). */
async function openByLink(page: Page, name: "learn" | "puzzles", words: string, shown: Locator,
                          at = (path: string) => path) {
  await page.route("**/_app/immutable/nodes/*.js", async route => {
    const response = await route.fetch(), code = await response.text();
    await route.fulfill({ response, body: code.includes(words)
      ? code.replace(/,[\w$]+ as universal\b|\b[\w$]+ as universal,/, "") : code });
  });
  await page.route(`**/routes/${name}/+page.ts*`, route =>
    route.fulfill({ contentType: "text/javascript", body: "export {};" }));
  await page.goto(at("/about"), { waitUntil: "networkidle" });
  await page.evaluate(name => {
    const link = document.createElement("a");
    link.href = `/${name}`;
    link.textContent = "The page, for this test";
    document.querySelector("main")!.prepend(link);
  }, name);
  await page.getByRole("link", { name: "The page, for this test" }).click();
  await expect(async () => {
    await page.clock.runFor(ALERT_DELAY / 5); // SvelteKit follows a link after a frame of the clock
    expect(await shown.isVisible()).toBe(true);
  }).toPass({ timeout: 60_000, intervals: [50] });
}
