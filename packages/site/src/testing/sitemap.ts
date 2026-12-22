// The test that each site runs on its sitemap (design 23): the list against the site's own routes, so that a new page
// cannot be missing from it, nor a removed one stay in it. The test of the response's form is in sitemap.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";

/** The path of each route with a page, under the folder `dir` (a URL that ends with a slash). */
const pagePaths = (dir: URL, path = ""): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? pagePaths(new URL(`${e.name}/`, dir), `${path}/${e.name}`)
      : e.name === "+page.svelte" ? [path || "/"] : []);

/** Adds the test of a site's sitemap: `get` is its route's GET, `origin` the live address and `routes` the folder of
 *  the site's routes. `leftOut` names the pages that the sitemap leaves out, each with its reason: a path, or a folder
 *  of pages as a path that ends with a slash. */
export function testSitemap(get: () => Response, origin: string, routes: URL, leftOut: Record<string, string>) {
  const pages = pagePaths(routes), leftOutPaths = Object.keys(leftOut);
  const covers = (out: string, page: string) => out.endsWith("/") ? page.startsWith(out) : page === out;

  test("the sitemap lists each page that a visitor opens, at the live address", async () => {
    const listed = [...(await get().text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
    const opened = pages.filter(page => !leftOutPaths.some(out => covers(out, page)));
    assert.deepEqual(listed.sort(), opened.map(page => `${origin}${page}`).sort());
  });

  test("each page that the sitemap leaves out is a route of the site", () => {
    assert.deepEqual(leftOutPaths.filter(out => !pages.some(page => covers(out, page))), []);
  });
}
