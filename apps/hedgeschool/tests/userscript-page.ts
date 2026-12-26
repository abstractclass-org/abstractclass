// What the tests of the sites' userscripts share (mistak-tools.spec.ts, userscripts.spec.ts): a game site's page that
// Playwright's routes serve at the site's own address, so that nothing goes to the site, and Tampermonkey's functions
// as stubs, which keep what the script asks of them.
import type { Page } from "./page-log.ts";

type Stubs = { menu: [string, () => void][]; tabs: string[] };

/** Serves `html` at `address` in the page's context, and aborts each other request to an address that `outside`
 *  matches. Gives each address that the browser asks for from then. */
export async function servePage(page: Page, outside: RegExp, address: string, html: string): Promise<string[]> {
  const asked: string[] = [];
  page.context().on("request", r => { asked.push(r.url()); });
  await page.context().route(outside, route =>
    (route.request().url() === address ? route.fulfill({ contentType: "text/html", body: html }) : route.abort()));
  return asked;
}

/** Gives the pages that `page` opens next Tampermonkey's functions that a userscript takes: its menu's entries, and a
 *  new tab. The userscript opens the site that built it (the build's SITE_ORIGIN), so the stub keeps the address, and
 *  the test opens its path on the preview. */
export const stubTampermonkey = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as Record<string, unknown> & Stubs;
  w.menu = [];
  w.tabs = [];
  w.GM_registerMenuCommand = (name: string, run: () => void) => w.menu.push([name, run]);
  w.GM_openInTab = (url: string) => w.tabs.push(url);
});

/** The names of the entries that the script added to Tampermonkey's menu. */
export const menuNames = (page: Page) => page.evaluate(() => (window as unknown as Stubs).menu.map(([name]) => name));

/** The addresses that the script opened in new tabs. */
export const openedTabs = (page: Page) => page.evaluate(() => (window as unknown as Stubs).tabs);
