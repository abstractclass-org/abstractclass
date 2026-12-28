// Checks that a build with no opening book, as the live site is (edition.ts, HAS_BOOK), asks for no file of one: the site's
// book is none, and the review's view has no book. The build's values here are the live site's (buildValues.ts). The
// builds of the browser tests all serve the test book, so no browser case can see this. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import "@abstractclass/site/testing/buildValues.ts";

const { siteBook } = await import("./place.svelte.ts");

test("a build with no book opens none and sends no request for it", async t => {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    asked.push(url);
    return new Response("", { status: 404 });
  });
  Object.assign(globalThis, { window: globalThis }); // a browser, not the build's prerender
  t.after(() => { delete (globalThis as { window?: unknown }).window; });
  assert.equal(siteBook(), null);
  await new Promise(done => setTimeout(done, 0));
  assert.deepEqual(asked, []);
});
