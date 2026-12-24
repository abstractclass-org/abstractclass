// The site's sitemap against its routes, by the sites' test (@abstractclass/site/testing/sitemap.ts). Run: npm test.
import "@abstractclass/site/testing/buildValues.ts";
import { testSitemap } from "@abstractclass/site/testing/sitemap.ts";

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
