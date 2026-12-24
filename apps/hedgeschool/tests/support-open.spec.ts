// The openings of Support Us, counted (packages/site/src/support.svelte.ts, design 17), on each site's build with a
// made-up PostHog key (scripts/check-all.mjs): each opening of the dialog sends `support_open` once, from the header's
// button in a window of 1,280 × 900 and from the site's menu on a phone of 390 × 844, and closing the dialog sends
// none. No request reaches PostHog (tests/posthog.ts) or Ko-fi. The dialog's layout is layout.spec.ts's.
import { test, expect } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { keepAll } from "./keep-before.ts";
import { lookLikeAVisitor } from "./posthog.ts";
import { eventsNamed, keepEvents, leavePage } from "./review-events.ts";
import { CONSENT_KEY } from "../src/lib/keys.ts";

const SITES = [
  { site: "Hedge School", base: "", variable: "" },
  { site: "Cyanotype", base: process.env.CYANOTYPE_BASE_URL, variable: "CYANOTYPE_BASE_URL" },
  { site: "Mistak", base: process.env.MISTAK_BASE_URL, variable: "MISTAK_BASE_URL" },
];

lookLikeAVisitor();

for (const { site, base, variable } of SITES) {
  test(`${site}: opening Support Us sends support_open once, and closing it sends none`, async ({ context }) => {
    test.skip(base === undefined, `${variable} gives no ${site} preview`);
    const sent = await keepEvents(context);
    await context.route(/ko-fi\.com/, route => route.abort());
    // The visitor has answered each site's consent banner, which would cover the page.
    await keepAll(context, { [CONSENT_KEY]: { games: "denied" } });
    await declineGames(context);
    await declineMistakGames(context);
    const page = await context.newPage();
    const at = (path: string) => base ? new URL(path, base).href : path;
    const views = () => sent.filter(e => e.event === "$pageview" && e.properties.$pathname === "/about").length;

    for (const [i, [width, height]] of [[1280, 900], [390, 844]].entries()) {
      await page.setViewportSize({ width, height });
      await page.goto(at("/about"));
      // The page counts events once its own page view has come. The view of /notation, from the pass before, can come
      // during this wait.
      await expect.poll(views, { timeout: 15_000 }).toBe(i + 1);
      if (width >= 640) await page.locator("header").getByRole("button", { name: "Support Us" }).click();
      else {
        await page.getByRole("button", { name: "Menu" }).click();
        await page.getByRole("menuitem", { name: "Support Us" }).click();
      }
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
      await leavePage(page, sent, at("/notation")); // every event of the page has come, one from the closing too
      expect(await eventsNamed(page, sent, "support_open"), `support_open after ${i + 1} openings`)
        .toEqual(Array(i + 1).fill({}));
    }
  });
}
