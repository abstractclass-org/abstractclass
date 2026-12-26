// Checks takeHash (takeHash.ts): what it returns, the address that it leaves, and the state that the history's entry
// keeps. The browser test checks the pages (apps/hedgeschool/tests/back-address.spec.ts). Run: npm test.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { takeHash } from "./takeHash.ts";

/** A browser's page at `href`, whose entry of the history has `state`. */
function pageAt(t: TestContext, href: string, state: unknown) {
  let url = new URL(href);
  const page = {
    location: { get hash() { return url.hash; }, get pathname() { return url.pathname; }, get href() { return url.href; } },
    history: { state, replaceState(next: unknown, _: string, to: string) { this.state = next; url = new URL(to, url); } },
  };
  for (const [name, value] of Object.entries(page)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => before ? Object.defineProperty(globalThis, name, before) : Reflect.deleteProperty(globalThis, name));
  }
  return page;
}

test("the part after the # leaves the address at once, and the entry keeps the router's state", t => {
  const state = { "sveltekit:history": { historyIndex: 7 } };
  const { location, history } = pageAt(t, "https://site.example/practice#record=1.%20a1%20e5&at=1", state);
  assert.equal(takeHash(), "record=1.%20a1%20e5&at=1");
  assert.equal(location.href, "https://site.example/practice");
  assert.equal(history.state, state);
});

test("an address with no # stays, and gives an empty text", t => {
  const { location } = pageAt(t, "https://site.example/practice", null);
  assert.equal(takeHash(), "");
  assert.equal(location.href, "https://site.example/practice");
});
