// What the tests of the sites' tools share (mistak-tools.spec.ts, userscripts.spec.ts, history-buttons.spec.ts,
// history-jam.spec.ts): a game site's page that Playwright's routes serve at the site's own address, so that nothing goes
// to the site, Tampermonkey's functions as stubs, which keep what the script asks of them, the code of a site's two
// tools, and the watch for a read of the login.
import { expect, type Page } from "./page-log.ts";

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

/** The two tools of a site. */
export const TOOLS = ["userscript", "bookmarklet"] as const;
export type ToolName = (typeof TOOLS)[number];
/** What a tool's set-up takes of its site: `base`, its preview's address, `id`, the name of its script's files, and
 *  `tool`, the tools' own name, which the bookmark has on the tools page. */
export interface ToolSite { base: () => string; id: string; tool: string }

/** The code of a site's tool, for a page of `gameSite` (an origin), which the test opens next: the userscript, with
 *  Tampermonkey's functions as stubs there, or the bookmark of the site's tools page. The script opens the site that
 *  built it, as its header names it: the preview stands in for it. */
export async function toolCode(page: Page, site: ToolSite, tool: ToolName, gameSite: string): Promise<string> {
  const base = site.base();
  if (tool === "userscript") {
    const answer = await page.request.get(new URL(`/${site.id}.user.js`, base).href), run = await answer.text();
    expect(answer.status(), "the userscript's file").toBe(200);
    await stubTampermonkey(page);
    return run.replaceAll(/^\/\/ @namespace +(https?:\/\/[^/\n]+)\/$/m.exec(run)![1], new URL(base).origin);
  }
  await page.goto(new URL("/tools", base).href);
  const href = await page.getByRole("link", { name: site.tool, exact: true }).getAttribute("href");
  // The bookmark loads its code from the preview on this computer: a page on a public address needs the permission.
  await page.context().grantPermissions(["local-network-access"], { origin: gameSite });
  return decodeURIComponent(href!.slice("javascript:".length));
}

/** Watches the pages of `gameSite` (an origin) that this context opens next for a read of what a login can be in, by any
 *  code: the cookies, by both of the browser's ways to them, and its stores, of which the tab's own gives each key that
 *  is read. It also notes each socket, as the browser asks for no address before it resolves one. Gives the notes, each
 *  with its page's path, as they come. A new tab that a page opens has the window of its empty first page, whose address
 *  is about:blank and whose origin is that page's, and the browser runs this script there alone. */
export async function watchLogin(page: Page, gameSite: string): Promise<string[]> {
  const reads: string[] = [];
  await page.context().exposeFunction("noteRead", (what: string) => { reads.push(what); });
  await page.context().addInitScript(gameSite => {
    if (self.origin !== gameSite) return;
    const note = (what: string) => (window as unknown as { noteRead(what: string): void }).noteRead(`${location.pathname} ${what}`);
    const noted = (owner: object, name: string, give = (value: object) => { note(name); return value; }) => {
      const { get, ...own } = Object.getOwnPropertyDescriptor(owner, name)!;
      Object.defineProperty(owner, name, { ...own, get() { return give(get!.call(this)); } });
    };
    noted(Document.prototype, "cookie");
    for (const name of ["cookieStore", "localStorage", "indexedDB", "caches"]) noted(window, name);
    noted(window, "sessionStorage", store => new Proxy(store as Storage, {
      ownKeys: () => { note("every key"); return []; },
      get: (_, key) => (key === "getItem" ? (item: string) => { note(item); return (store as Storage).getItem(item); }
        : key === "setItem" || key === "removeItem" ? (store as Storage)[key].bind(store)
        : (note(String(key)), Reflect.get(store, key))),
    }));
    for (const name of ["WebSocket", "EventSource"] as const)
      Object.assign(window, { [name]: new Proxy(window[name], { construct(made, [url]: [string]) { note(`a socket to ${url}`); return new made(url); } }) });
  }, gameSite);
  return reads;
}
