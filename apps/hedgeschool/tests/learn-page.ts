// Learn's page (/learn, the lessons) on a build of the early edition, for the specs that need it.
import { expect, type Page } from "./page-log.ts";
import { ALERT_DELAY } from "../../../packages/site/src/alertDelay.ts";

/** Opens Learn by a link in the page, as the full edition's header has one. The early edition's builds hold the page,
 *  and only its `load` (learn/+page.ts) leads its address home. So the page's module comes without its `load`, from a
 *  build or from the development server. It moves the page's clock, which may be stopped (stop-clock.ts). `at` gives a
 *  path's address. */
export async function openLearnPage(page: Page, at = (path: string) => path) {
  await page.route("**/_app/immutable/nodes/*.js", async route => {
    const response = await route.fetch(), code = await response.text();
    await route.fulfill({ response, body: code.includes("Learn the game")
      ? code.replace(/,[\w$]+ as universal\b|\b[\w$]+ as universal,/, "") : code });
  });
  await page.route("**/routes/learn/+page.ts*", route =>
    route.fulfill({ contentType: "text/javascript", body: "export {};" }));
  await page.goto(at("/about"), { waitUntil: "networkidle" });
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "/learn";
    link.textContent = "Learn, for this test";
    document.querySelector("main")!.prepend(link);
  });
  await page.getByRole("link", { name: "Learn, for this test" }).click();
  await expect(async () => {
    await page.clock.runFor(ALERT_DELAY / 5); // SvelteKit follows a link after a frame of the clock
    expect(await page.getByRole("heading", { name: "Learn the game" }).isVisible()).toBe(true);
  }).toPass({ timeout: 60_000, intervals: [50] });
}
