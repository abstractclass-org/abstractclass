// The lines over a site's review (LinesOver.svelte): which of them show, and in which order. The browser tests show each
// line on its page (Hedge School's tests/unread-line.spec.ts and tests/not-kept.ts), and no two of them at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteComponents.ts";
import { render } from "svelte/server";
import { notKeptText, type HeldOfGame, type WhyNotKept } from "@abstractclass/analysis/games.ts";

const { default: LinesOver } = await import("./LinesOver.svelte");

const GAME: HeldOfGame = { why: "full", fault: false }, CHANGE: HeldOfGame = { ...GAME, change: true };
const READ = { openedUnread: false, changesUnkept: false, whyNotKept: null as WhyNotKept | null }, ROOM = { ...READ, openedUnread: true };
const UNKEPT = { ...ROOM, changesUnkept: true }, FULL = { ...READ, whyNotKept: "full" as const }, BACK = "The network did not load.";
const html = (tabOnly: HeldOfGame | null, game: typeof READ | null, back = "") =>
  render(LinesOver, { props: { tabOnly, game, back } }).body.replace(/<!--.*?-->/gs, "").trim();
/** The lines in the page's order: the game or the change that this tab alone holds, the changes not kept (or their
 *  room), the network put back, and the note of the changes not kept. */
const lines = (...props: Parameters<typeof html>) =>
  [...html(...props).matchAll(/data-tab-only|class="invisible"|The browser did not read|The network did not load|The browser did not keep/g)].map(([found]) => ({
    "data-tab-only": "tab", 'class="invisible"': "hidden", "The browser did not read": "unread", "The network did not load": "back", "The browser did not keep": "note",
  })[found]);

test("a change of the game that a full store refused, and variations that the browser does not keep: both lines, then the network", () => {
  assert.deepEqual(lines(CHANGE, UNKEPT, BACK), ["tab", "unread", "back"]);
  assert.deepEqual(lines(CHANGE, ROOM, BACK), ["tab", "hidden", "unread", "back"]);
});

test("a game that this tab alone holds: its own line, and no room for the other, since a new load would lose the game", () => {
  assert.deepEqual([lines(GAME, UNKEPT), lines(GAME, UNKEPT, BACK)], [["tab"], ["tab", "back"]]);
});

test("the room of the line from the opening: a status that is there already, whose text is hidden until a change is not kept", () => {
  assert.match(html(null, ROOM), /role="status"[^>]*>\s*<p class="invisible">The browser did not read your variations of this game,/);
  assert.deepEqual([lines(null, ROOM), lines(null, UNKEPT)], [["hidden", "unread"], ["unread"]]);
  assert.doesNotMatch(html(null, UNKEPT), /role="alert"/);
});

test("changes that a full store refused: the note over the page's foot, and the room of the other line stays empty", () => {
  assert.deepEqual([lines(null, FULL), lines(null, { ...FULL, openedUnread: true }, BACK)], [["note"], ["hidden", "unread", "back", "note"]]);
  assert.match(html(null, FULL), /class="fixed[^>]*role="status"/); // it moves nothing, and is no error
  assert.match(html(null, FULL), /because its storage is full\. To keep them, make space on this device,/);
});

test("the note with a line of a full store over the review: how to make space once, and the move that keeps the changes", () => {
  assert.deepEqual(lines(CHANGE, FULL), ["tab", "note"]);
  assert.equal(html(CHANGE, FULL).split("make space on this device").length, 2);
  assert.match(html(CHANGE, FULL), /The browser did not keep your latest changes to the variations of this game, because its storage is full\. After you make space, add one more move in this tab\.</);
});

test("each other reason has its note beside that line, and a game that this tab alone holds has none", () => {
  for (const whyNotKept of ["full", "fault", "fullAtOpen", "otherTab", "blocked", "deleted"] as const) {
    const game = { ...READ, whyNotKept };
    assert.deepEqual([lines(null, game), lines(CHANGE, game), lines(GAME, game)], [["note"], ["tab", "note"], ["tab"]]);
    assert.ok(html(null, game).includes(`>${notKeptText(whyNotKept, "variations")}<`));
    assert.ok(html(CHANGE, game).includes(`>${notKeptText(whyNotKept, "variations", true)}<`));
  }
});

test("a tab that a newer version replaced: no note, as the site's frame has it, and its game's line says until when", () => {
  assert.deepEqual(lines(null, { ...READ, whyNotKept: "newerTab" }), []);
  const line = html({ why: "newerTab", fault: false }, READ);
  assert.match(line, /role="status"[^>]*>You can review this game until you close this tab or load the page again\.<\/p>/);
  assert.doesNotMatch(line, /newer version/);
});

test("a review with nothing to say has no block over it, and the note's status is there already, with no text", () => {
  for (const nothing of [html(null, READ), html(null, null)]) assert.match(nothing, /^<div class="fixed[^>]*role="status"[^>]*>\s*<\/div>$/);
});
