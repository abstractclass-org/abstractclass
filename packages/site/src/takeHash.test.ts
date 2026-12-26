// Checks takeHash (takeHash.ts): what it returns, the address that it leaves, and the state that the history's entry
// keeps. The browser test checks the pages (apps/hedgeschool/tests/back-address.spec.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { takeHash } from "./takeHash.ts";

/** A browser's page at `href`, whose entry of the history has `state`. */
function pageAt(href: string, state: unknown) {
  const location = new URL(href);
  const history = { state, replaceState(next: unknown, _: string, to: string) {
    this.state = next;
    location.href = new URL(to, location).href;
  } };
  return Object.assign(globalThis, { location, history });
}

test("the part after the # leaves the address at once, and the entry keeps the router's state", () => {
  const state = { "sveltekit:history": { historyIndex: 7 } };
  const { location, history } = pageAt("https://site.example/practice#record=1.%20a1%20e5&at=1", state);
  assert.equal(takeHash(), "record=1.%20a1%20e5&at=1");
  assert.equal(location.href, "https://site.example/practice");
  assert.equal(history.state, state);
});

test("an address with no # stays, and gives an empty text", () => {
  const { location } = pageAt("https://site.example/practice", null);
  assert.equal(takeHash(), "");
  assert.equal(location.href, "https://site.example/practice");
});
