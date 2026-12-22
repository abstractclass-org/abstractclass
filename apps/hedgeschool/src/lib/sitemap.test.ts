// The site's sitemap against its routes, by the sites' test (@abstractclass/site/testing/sitemap.ts). Run: npm test.
import { registerHooks } from "node:module";
import { testSitemap } from "@abstractclass/site/testing/sitemap.ts";

// Node has no import.meta.env and no defines of vite.config.ts, which the two edition.ts read. They get here the
// values that decide the live site's pages: the early access, with no test book (docs/hosting.md)
Object.assign(globalThis, { __SITE_VERSION__: "test", __ENGINE_FILES__: "test" });
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    return url.endsWith("/edition.ts")
      ? { ...loaded, source: `import.meta.env = { VITE_EDITION: "early" };${loaded.source}` } : loaded;
  },
});
const { OPENINGS, SITE_ORIGIN } = await import("./edition.ts");
const { GET } = await import("../routes/sitemap.xml/+server.ts");

testSitemap(GET, SITE_ORIGIN, new URL("../routes/", import.meta.url), {
  "/import": "it only takes a game that a link carries (design 22)",
  "/lab/": "the lab's pages are for the site's own work",
  "/puzzles": "not in the early access: its address leads home (its +page.ts)",
  "/learn": "not in the early access: its address leads home (its +page.ts)",
  // Once the live site has Openings, the sitemap must list it
  ...(OPENINGS ? {} : { "/openings": "only in a build with the test book, which the live site is not (edition.ts)" }),
});
