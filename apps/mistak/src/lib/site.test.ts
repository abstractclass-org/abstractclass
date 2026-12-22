import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { testSitemap } from "@abstractclass/site/testing/sitemap.ts";
import { GET } from "../routes/sitemap.xml/+server.ts";
import { ENGINE_NAME, SITE_NAME, SITE_ORIGIN, THEME_KEY } from "./site.ts";

test("the site and its engine have their names", () => {
  assert.equal(SITE_NAME, "Mistak");
  assert.equal(ENGINE_NAME, "Takumi");
});

// The files that cannot import site.ts, and repeat a value of it.
const file = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the script before the page draws reads the theme's own key", () => {
  assert.ok(file("../app.html").includes(`localStorage.getItem("${THEME_KEY}")`));
});

test("robots.txt names the sitemap at the live address", () => {
  assert.ok(file("../../static/robots.txt").includes(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`));
});

testSitemap(GET, SITE_ORIGIN, new URL("../routes/", import.meta.url), {
  "/import": "it only takes a game that a link carries",
  "/lab/": "the lab's pages are for the site's own work",
});
