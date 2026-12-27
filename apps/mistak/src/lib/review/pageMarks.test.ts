// Checks the script in the head of Mistak's review page and of its Analysis page (pageMarks.ts) as each page holds it, as
// Hedge School's test does: the marks that it puts on the root element before the first paint, for each way in after the
// `#` and for a last review kept. The record is made up. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ANALYSIS_PAGE_SCRIPT, REVIEW_PAGE_SCRIPT } from "./pageMarks.ts";
import { reviewLoads } from "@abstractclass/import/importHash.ts";
import { pageMarks } from "@abstractclass/review/testing/pageMarks.ts";
import { LAST_REVIEW_KEY } from "#lib/site.ts";

const record = '[Size "5"]\n\n1. a1 e5 2. c3 c2 *';
const ORIGIN = "https://mistak.abstractclass.org";
const marks = pageMarks(REVIEW_PAGE_SCRIPT, ORIGIN);

/** Whether the page's code finds a game in the address (src/routes/review/+page.svelte): a review to load after the `#`
 *  (reviewLoads), else a kept game's id (the first `game`, when it is not empty). The script must agree with it. */
function namesGame(address: string): boolean {
  const { hash } = new URL(address, ORIGIN);
  return reviewLoads(hash) || !!new URLSearchParams(hash.slice(1)).get("game");
}

test("an address that names a game marks the page, in each of its forms", () => {
  for (const address of [
    "/review#game=g1", "/review#game=g1&at=3", "/review#game=g1&game=",
    "/review#packed=AbC", `/review#${new URLSearchParams({ from: "https://www.example.org" })}`,
    `/review#${new URLSearchParams({ from: "https://www.example.org", save: "https://www.example.org/s" })}`,
    "/review#packed=", "/review#from=", // the page takes the link and says what is wrong with it
    "/review#game=g1&packed=AbC", "/review#packed=AbC&game=g1", "/review#game=g1&from=x", // the review to load first
  ]) {
    assert.ok(namesGame(address), address);
    assert.deepEqual(marks(address), { reviewGame: "" }, address);
  }
});

test("an address that names no game leaves the page unmarked: the Review tab shows", () => {
  // The page reads the first `game`: `#game=&game=g1` names none. Hedge School's older query (`?game=`) is not Mistak's.
  // A playtak game's number, a tool's game and a record are the import page's (design 34, item 10).
  for (const address of ["/review", "/review#", "/review#at=3", "/review#game=", "/review#game=&game=g1",
                         "/review?game=g1", "/review#playtak=1", "/review#packed", "/review#from",
                         `/review#${new URLSearchParams({ tool: "userscript", v: "1", record })}`,
                         `/review#${new URLSearchParams({ record })}`, `/review#${encodeURIComponent(record)}`]) {
    assert.ok(!namesGame(address), address);
    assert.deepEqual(marks(address), {}, address);
  }
});

test("a last review that the store keeps marks the page, and a mark that no longer holds goes", () => {
  const root = { dataset: {} as Record<string, string> };
  assert.deepEqual(marks("/review#game=g1", { [LAST_REVIEW_KEY]: "g1" }, root), { reviewGame: "", reviewLast: "" });
  // The page's code runs the script again for an address that a navigation in the page opened.
  assert.deepEqual(marks("/review", {}, root), {});
});

test("blocked storage keeps no room for the last review, and the address still marks the page", () => {
  assert.deepEqual(marks("/review#game=g1", null), { reviewGame: "" });
  assert.deepEqual(marks("/review", null), {});
});

test("an address that brings a board marks the Analysis page, and no other address does", () => {
  const board = pageMarks(ANALYSIS_PAGE_SCRIPT, ORIGIN);
  const links: Record<string, string>[] =
    [{ record }, { position: "x5/x5/x5/x5/x5 1 1" }, { packed: "AbC", at: "3" }, { via: "editor", record }];
  for (const link of links) {
    const address = `/analysis#${new URLSearchParams(link)}`;
    assert.deepEqual(board(address), { boardLink: "" }, address);
  }
  // The kept board or the new one opens: the prerendered cards stay on screen.
  for (const address of ["/analysis", "/analysis#", "/analysis#at=3", "/analysis?record=1", "/analysis#my-record=1"])
    assert.deepEqual(board(address), {}, address);
});
