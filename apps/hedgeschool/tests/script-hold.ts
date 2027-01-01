// A page before its code runs: a test holds the page's scripts, so the prerendered page and the script in its head act
// alone, and may then let the scripts go. review-file.spec.ts, cyanotype-review-early.spec.ts,
// mistak-review-early.spec.ts and editor-typed-early.spec.ts use it.
import { expect, type Page } from "@playwright/test";
import { fileInput } from "./review-file.ts";

/** The hold of a page's scripts: `release` lets them go, and `held` counts the scripts held. */
export type Hold = { release: () => void; held: () => number };

/** Holds every script that `page` asks for from now on, until a call of `release`. A test checks that `held` grows, as
 *  a hold that stopped no script lets the page's code run. The held scripts stop DOMContentLoaded (the page's code is
 *  in module scripts, and so is Vite's client on the dev server), so a test opens the page with
 *  `waitUntil: "commit"`. */
export async function holdScripts(page: Page): Promise<Hold> {
  let release!: () => void, held = 0;
  const released = new Promise<void>(resolve => (release = resolve));
  await page.route("**/*", async route => {
    if (route.request().resourceType() === "script") {
      held++;
      await released;
    }
    await route.continue();
  });
  return { release, held: () => held };
}

/** Opens a site's review page at `url` as a new page load, with its scripts held by `hold`: a change of the `#` alone
 *  would not load the page again. Waits until the prerendered page holds the Review tab's file input, which comes after
 *  the line "Reading the game…" and the tab's heading, and checks that the hold stopped the page's scripts, as then its
 *  code has not run. */
export async function openHeldReview(page: Page, hold: Hold, url: string) {
  const before = hold.held();
  await page.goto("about:blank");
  await page.goto(url, { waitUntil: "commit" });
  await expect(fileInput(page)).toBeAttached();
  await expect.poll(hold.held, `${url}: the page's scripts are held`).toBeGreaterThan(before);
}

/** The line that an address of a game shows in place of the Review tab until the game opens. */
export const reading = (page: Page) => page.getByText("Reading the game with the engine's rules…");
/** The room of "Continue your last review": its text, in a row that keeps its height and shows nothing. The row is in
 *  every prerendered Review tab, with no box where no last review is kept (ReviewTab.svelte). Playwright takes both for
 *  hidden, so the box alone tells whether the room is kept. */
export const lastRoom = (page: Page) => page.locator("strong", { hasText: "Continue your last review" });
