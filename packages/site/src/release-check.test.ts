// The header's check of a deployed site (release-check.mjs, headerCheck), on the header's own component. The other
// checks need a server: they run against the previews and the live sites (docs/hosting.md). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteComponents.ts";
import "./testing/buildValues.ts"; // the early access
import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { headerCheck } from "./release-check.mjs";

const { default: SiteName } = await import("./SiteName.svelte");
/** The logo and the name, as the sites give them. */
const children = createRawSnippet(() => ({
  render: () => `<span><svg viewBox="0 0 9 9" aria-hidden="true"><path d="M0 0"></path><rect x="1"/></svg>Hedge School</span>`,
}));
const HEADER = `<header>${render(SiteName, { props: { children } }).body}`
  + `<nav><a href="/practice" class="[&>svg]:size-4">Practice</a> <a href="/about">About</a></nav></header>`;
const MENU = ["Early Access", "Practice", "About"];

test("the header of the early access shows its label, read whole and without the hidden EA", () => {
  assert.deepEqual(headerCheck(HEADER, MENU), [true, "Hedge School, Early Access, Practice, About"]);
});

test("a header that lost the label fails, and the line says what it holds", () => {
  const label = /<a [^>]*href="\/about#early-access"[\s\S]*?<\/a>/;
  assert.match(HEADER, label);
  assert.deepEqual(headerCheck(HEADER.replace(label, ""), MENU), [false, "Hedge School, Practice, About"]);
  // The link is there, with its hidden texts alone.
  const empty = HEADER.replace(/>Early Access</, "><");
  assert.notEqual(empty, HEADER);
  assert.equal(headerCheck(empty, MENU)[0], false);
  assert.deepEqual(headerCheck("<main></main>", MENU), [false, "no links"]);
});

test("a hidden element ends at its own end tag, also around elements that have none", () => {
  const html = `<header><a href="/"><i aria-hidden="true"><b>x</b><br><img src="a">y</i>Home<!-- z --> <b>page</b>\n</a></header>`;
  assert.deepEqual(headerCheck(html, ["Home page"]), [true, "Home page"]);
});
