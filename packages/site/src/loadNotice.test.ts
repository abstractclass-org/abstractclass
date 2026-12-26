// Checks how the build puts the notice's scripts in a page (loadNotice.ts, withLoadNotice). The browser tests check
// the notice itself on both sites (apps/hedgeschool/tests/load-notice.spec.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { LOAD_LINKS_MARK, LOAD_LINKS_SCRIPT, LOAD_NOTICE_MARK, LOAD_NOTICE_SCRIPT, withLoadNotice }
  from "./loadNotice.ts";
import { LOAD_NOTICE } from "./loadNoticeWords.ts";

test("each script takes the place of its mark in the page's head", () => {
  const html = withLoadNotice({
    html: `<html><head>${LOAD_LINKS_MARK}<link rel="modulepreload">${LOAD_NOTICE_MARK}</head><body></body></html>`,
  });
  assert.equal(html,
    `<html><head>${LOAD_LINKS_SCRIPT}<link rel="modulepreload">${LOAD_NOTICE_SCRIPT}</head><body></body></html>`);
  assert.ok(LOAD_NOTICE_SCRIPT.includes(JSON.stringify(LOAD_NOTICE.text)));
  assert.ok(LOAD_NOTICE_SCRIPT.includes(JSON.stringify(LOAD_NOTICE.action)));
});

test("a head without each mark stops the build, and a later part of a page passes", () => {
  assert.throws(() => withLoadNotice({ html: "<html><head></head><body></body></html>" }), /load-notice/);
  assert.throws(() => withLoadNotice({ html: `<html><head>${LOAD_NOTICE_MARK}</head></html>` }), /load-notice-links/);
  assert.throws(() => withLoadNotice({ html: `<html><head>${LOAD_LINKS_MARK}</head></html>` }), /load-notice -->/);
  assert.equal(withLoadNotice({ html: "<p>later</p></body></html>" }), "<p>later</p></body></html>");
});

test("only each site's server hook imports the scripts' module, so that no page's code carries their text", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const find = (pattern: string) => globSync(pattern, { cwd: root }).map(file => file.replaceAll("\\", "/")).sort();
  const imports = /(from|import)\s*\(?\s*["'][^"']*\/loadNotice(\.[jt]s)?["']/;
  const importers = find("{apps,packages}/*/src/**/*.{ts,js,svelte}")
    .filter(file => !file.endsWith(".test.ts") && statSync(join(root, file)).isFile()) // a route can be a folder x.js
    .filter(file => imports.test(readFileSync(join(root, file), "utf8")));
  const hooks = find("apps/*/src/app.html").map(file => file.replace("app.html", "hooks.server.ts")); // one a site
  assert.ok(hooks.length > 0);
  assert.deepEqual(importers, hooks);
});

test("each script is one script element that the head can hold", () => {
  for (const script of [LOAD_NOTICE_SCRIPT, LOAD_LINKS_SCRIPT]) {
    assert.equal(script.match(/<\/script>/g)?.length, 1);
    assert.ok(!script.includes("<!--"));
    // It parses as JavaScript.
    new Function(script.replace(/^<script>|<\/script>$/g, ""));
  }
});
