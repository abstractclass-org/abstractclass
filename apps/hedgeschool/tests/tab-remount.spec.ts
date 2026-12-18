// A tab whose browser keeps no site data (blocked, not-kept.ts) holds its games in the tab's memory
// (@abstractclass/storage/db.ts), so a change of the review's game mounts the page again in place of a load
// (@abstractclass/site/tabPage.svelte.ts, reloadPage). On each site: the review of game A, then game B by its address
// (the `#`, as the Review tab's list and an address pasted bring it). A's engine workers end, as a load of the page
// ended them, and B's review starts with its own. Then no more workers run than A's review had: one engine runs. Each
// review's engine is busy as the page changes: its rules' worker and its engine's worker run (a review on the CPU with
// one worker), and Cyanotype's review takes minutes on the CPU (cyanotype-review.ts, LIVE_WAIT). The Review tab with no
// game between them mounts the page again too. On Cyanotype and Mistak, a missing game's line links to the Review tab
// (`/review`, with no `#`), which the browser would load: the page mounts again, and the tab keeps its games. A tool's
// game that goes to the Analysis board, from Hedge School's arrival and from Cyanotype's import page, keeps the tab's
// games too: the board opens in the import page's place in the history, as the browser's load of its address did, and
// Back shows the tab's game. No page of a site links to the import page: the case adds a link of the site to the page
// (data-sveltekit-reload), as the bookmarklet's address in this tab, which the router takes as it takes the site's own
// links. Back and Forward between two of the tab's games, the Review tab and a page of the header show each entry's
// page and game, from the tab's memory. The review runs on the CPU at Lite, with one worker. Run: npx playwright test
// tests/tab-remount.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
import { fileInput } from "./review-file.ts";
import { blockStorage, expectTabReview, expectWorkersEnd } from "./not-kept.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, LITE, noReview, openReviewTab, testRecord, toolLink } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, keepEngineAt, reviewTab } from "./mistak-review.ts";
import { BOARD_AT_KEY, CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { BOARD_AT_KEY as CYANOTYPE_BOARD_AT_KEY, ENGINE_KEY as CYANOTYPE_ENGINE_KEY }
  from "../../cyanotype/src/lib/site.ts";
import { parseRecord as parseCyanotype } from "../../cyanotype/src/lib/game/record.ts";

/** The review's engine settings: the CPU at Lite, with one worker. */
const CPU_LITE = { on: true, review: "lite", gpu: "off", workers: 1 } as const;
/** The workers of a review whose engine runs, with CPU_LITE: the rules' worker and the engine's one worker. */
const ENGINE_WORKERS = 2;

/** Each site: how its case starts, the Review tab, its two games' records, and whether a missing game's line links to
 *  the Review tab. */
const SITES: { site: string; start(page: Page): Promise<string>; tab(page: Page): Promise<void>; label: string;
               games: [string, string]; missingLink: boolean }[] = [
  {
    site: "Hedge School",
    start: async page => {
      await keepBefore(page, CONSENT_KEY, { games: "denied" });
      await keepBefore(page, ENGINE_KEY, CPU_LITE);
      return "";
    },
    tab: async page => {
      await page.goto("/review");
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    },
    label: "A game record",
    games: ["1. A10-D9 *", "1. A10-D9 2. N11-Q10 K9-N11 *"],
    missingLink: false,
  },
  {
    site: "Cyanotype",
    start: async page => {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(page.context());
      await keepBefore(page, CYANOTYPE_ENGINE_KEY, { ...LITE, ...CPU_LITE });
      return "";
    },
    tab: page => openReviewTab(page),
    label: "A game record",
    games: [testRecord(2), testRecord(3)],
    missingLink: true,
  },
  {
    site: "Mistak",
    start: async page => {
      if (!MISTAK) return NO_MISTAK;
      await keepEngineAt(page, CPU_LITE);
      return "";
    },
    tab: page => reviewTab(page),
    label: "A link to a game, or a game record",
    games: ['[Size "5"]\n\n1. a1 e5 *\n', THREE_MOVES],
    missingLink: true,
  },
];

for (const { site, start, tab, label, games, missingLink } of SITES) {
  test(`${site}: another game's review in a tab that keeps nothing ends the first review's workers`, async ({ page }) => {
    test.setTimeout(240_000);
    test.skip(site === "Cyanotype" && !CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    const skip = await start(page);
    test.skip(!!skip, skip);
    await blockStorage(page);
    const paste = async (record: string) => {
      await page.getByLabel(label, { exact: true }).fill(record);
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const id = await expectTabReview(page, "blocked");
      await expect.poll(() => page.workers().length, { timeout: 120_000 }).toBeGreaterThanOrEqual(ENGINE_WORKERS);
      return id;
    };
    await tab(page);
    const b = await paste(games[1]);
    // The Review tab, with no game: the page mounts again, and its paste box shows
    await page.evaluate(() => { location.hash = ""; });
    await expect(page.getByLabel(label, { exact: true })).toBeVisible({ timeout: 60_000 });
    const a = await paste(games[0]);
    expect(a).not.toBe(b);
    // Game B by its address: A's workers end, and B's review starts with its own
    const { before } = await expectWorkersEnd(page, async () => {
      await page.evaluate(id => { location.hash = `#game=${id}`; }, b);
      await expectTabReview(page, "blocked");
      await expect(page).toHaveURL(url => url.hash === `#game=${b}`);
      await expect.poll(() => page.workers().length, { timeout: 120_000 }).toBeGreaterThanOrEqual(ENGINE_WORKERS);
    });
    // One engine runs: B's review has no more workers than A's had
    expect(page.workers().length).toBeLessThanOrEqual(before);
    if (!missingLink) return;
    // A missing game, then its line's link to the Review tab: the page mounts again with no load, so A stays in the tab
    await page.evaluate(() => { location.hash = "#game=none"; });
    await page.getByRole("link", { name: "Review tab", exact: true }).click({ timeout: 60_000 });
    await expect(page.getByLabel(label, { exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
    await page.evaluate(id => { location.hash = `#game=${id}`; }, a);
    await expectTabReview(page, "blocked");
  });
}

/** Each site's tool game at its first move: the import page's address, the board's key for its position, and the
 *  position. */
const MEAF = '[Blue "Ann"]\n[Red "Bo"]\n\n1. D10-E13 2. Q10-R8 O11-Q10 *\n';
const TOOL_GAMES: Record<string, () => { address: string; key: string; at: string }> = {
  "Hedge School": () => ({
    address: "/import#" + new URLSearchParams({ tool: "bookmarklet", v: "1", site: "meaf.us", at: "1", record: MEAF }),
    key: BOARD_AT_KEY,
    at: "D10-E13",
  }),
  Cyanotype: () => {
    const url = new URL(toolLink({ at: 1 }));
    return { address: url.pathname + url.hash, key: CYANOTYPE_BOARD_AT_KEY,
             at: parseCyanotype(new URLSearchParams(url.hash.slice(1)).get("record")!).moves.slice(0, 1).join(" ") };
  },
};

for (const { site, start, tab, label, games } of SITES.filter(s => s.site in TOOL_GAMES)) {
  test(`${site}: a tool's game on the Analysis board keeps the tab's games, and Back shows the tab's game`,
       async ({ page }) => {
    test.setTimeout(240_000);
    test.skip(site === "Cyanotype" && !CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    const skip = await start(page);
    test.skip(!!skip, skip);
    await blockStorage(page);
    await tab(page);
    await page.getByLabel(label, { exact: true }).fill(games[0]);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    const a = await expectTabReview(page, "blocked");
    // The tool's game, by a link of the site: the router opens the import page, and the tab keeps A
    const tool = TOOL_GAMES[site]();
    await page.evaluate(address => {
      const link = Object.assign(document.createElement("a"), { href: address, textContent: "The tool's game" });
      link.setAttribute("data-sveltekit-reload", "");
      document.body.append(link);
    }, tool.address);
    await page.getByRole("link", { name: "The tool's game" }).click();
    await expect(page).toHaveURL(url => url.pathname === "/import", { timeout: 60_000 });
    await page.getByRole("button", { name: "Analyze on the board" }).click({ timeout: 120_000 });
    await page.waitForURL(url => url.pathname === "/analysis" && !url.hash, { timeout: 60_000 });
    await expect.poll(() => page.evaluate(k => localStorage.getItem(k), tool.key), { timeout: 120_000 }).toBe(tool.at);
    // The board took the import page's place: Back shows A, from the tab's memory
    await page.goBack();
    await expect(page).toHaveURL(url => url.pathname === "/review" && url.hash === `#game=${a}`, { timeout: 60_000 });
    expect(await expectTabReview(page, "blocked")).toBe(a);
  });
}

// The review's `#game=` comes from location.assign, which makes an entry of the history with no state. The router
// read Back to it as a change of the `#` alone, so the address changed and the other page stayed. The entry gets the
// router's state (tabPage.svelte.ts, keepEntries): Back from a page that a link of the header opened shows A's review.
for (const { site, start, tab, label, games } of SITES) {
  test(`${site}: Back from a page that a link of the header opened shows the tab's game`, async ({ page }) => {
    test.setTimeout(240_000);
    const skip = await start(page);
    test.skip(!!skip, skip);
    await blockStorage(page);
    await tab(page);
    await page.getByLabel(label, { exact: true }).fill(games[0]);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    const a = await expectTabReview(page, "blocked");
    await page.getByRole("banner").getByRole("link", { name: "About", exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === "/about", { timeout: 60_000 });
    await page.goBack();
    await expect(page).toHaveURL(url => url.pathname === "/review" && url.hash === `#game=${a}`, { timeout: 60_000 });
    expect(await expectTabReview(page, "blocked")).toBe(a);
  });
}

// Back and Forward through the tab's own entries: two games of the review, the Review tab between them, and a page
// of the header. Each entry shows its page and game from the tab's memory, as a load of each address did.
for (const { site, start, tab, label, games } of SITES) {
  test(`${site}: Back and Forward between the tab's games and a page of the header`, async ({ page }) => {
    test.setTimeout(240_000);
    const skip = await start(page);
    test.skip(!!skip, skip);
    await blockStorage(page);
    await tab(page);
    const paste = async (record: string) => {
      await page.getByLabel(label, { exact: true }).fill(record);
      await page.getByRole("button", { name: "Review", exact: true }).click();
      return expectTabReview(page, "blocked");
    };
    const home = async () => {
      await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash, { timeout: 60_000 });
      await expect(page.getByLabel(label, { exact: true })).toBeVisible({ timeout: 60_000 });
    };
    const at = async (id: string) => {
      await expect(page).toHaveURL(url => url.pathname === "/review" && url.hash === `#game=${id}`,
                                   { timeout: 60_000 });
      expect(await expectTabReview(page, "blocked")).toBe(id);
    };
    const about = () => expect(page).toHaveURL(url => url.pathname === "/about", { timeout: 60_000 });
    const b = await paste(games[1]);
    await page.evaluate(() => { location.hash = ""; });
    await home();
    const a = await paste(games[0]);
    await page.goBack();
    await home();
    await page.goBack();
    await at(b);
    await page.goForward();
    await home();
    await page.goForward();
    await at(a);
    await page.getByRole("banner").getByRole("link", { name: "About", exact: true }).click();
    await about();
    await page.goBack();
    await at(a);
    await page.goForward();
    await about();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
}
