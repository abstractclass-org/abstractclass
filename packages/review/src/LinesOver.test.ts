// The lines over a site's review (LinesOver.svelte): which of them show, and in which order. The browser tests show each
// line on its page (Hedge School's tests/unread-line.spec.ts and tests/not-kept.ts), and no two of them at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";
import type { HeldOfGame } from "@abstractclass/analysis/games.ts";

// Node loads the lines as the server's build, so that a test renders them to text (as chartDots.test.ts).
registerHooks({
  load(url, context, next) {
    if (!url.endsWith(".svelte")) return next(url, context);
    const file = fileURLToPath(url);
    const { js } = compile(readFileSync(file, "utf8"), { filename: file, generate: "server" });
    return { format: "module", source: js.code, shortCircuit: true };
  },
});
const { default: LinesOver } = await import("./LinesOver.svelte");

const GAME: HeldOfGame = { why: "full", fault: false }, CHANGE: HeldOfGame = { ...GAME, change: true };
const READ = { openedUnread: false, changesUnkept: false, storeFull: false }, ROOM = { ...READ, openedUnread: true };
const UNKEPT = { ...ROOM, changesUnkept: true }, FULL = { ...READ, storeFull: true }, BACK = "The network did not load.";
const html = (tabOnly: HeldOfGame | null, game: typeof READ | null, back = "") =>
  render(LinesOver, { props: { tabOnly, game, back } }).body.replace(/<!--.*?-->/gs, "").trim();
/** The lines in the page's order: the game or the change that this tab alone holds, the changes not kept (or their
 *  room), the network put back, and the note of a full store. */
const lines = (...props: Parameters<typeof html>) =>
  [...html(...props).matchAll(/data-tab-only|class="invisible"|The browser did not read|The network did not load|The browser did not keep/g)].map(([found]) => ({
    "data-tab-only": "tab", 'class="invisible"': "hidden", "The browser did not read": "unread", "The network did not load": "back", "The browser did not keep": "full",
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
  assert.deepEqual([lines(null, FULL), lines(null, { ...FULL, openedUnread: true }, BACK)], [["full"], ["hidden", "unread", "back", "full"]]);
  assert.match(html(null, FULL), /class="fixed[^>]*role="status"/); // it moves nothing, and is no error
  assert.match(html(null, FULL), /because its storage is full\. To keep them, make space on this device,/);
});

test("the note with a line of a full store over the review: no help twice, and none for a game that this tab alone holds", () => {
  assert.deepEqual([lines(CHANGE, FULL), lines(GAME, FULL)], [["tab", "full"], ["tab"]]);
  assert.equal(html(CHANGE, FULL).split("make space on this device").length, 2);
});

test("a review with nothing to say has no block over it", () => {
  assert.deepEqual([html(null, READ), html(null, null)], ["", ""]);
});
