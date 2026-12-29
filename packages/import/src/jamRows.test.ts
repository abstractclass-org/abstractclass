// Checks which rows of a strategyjam.org history list get a button (jamRows.ts), on a stand-in of the list's elements
// with made-up players. The list in a browser is apps/hedgeschool/tests/history-jam.spec.ts. Run: npm test.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { jamRows } from "./jamRows.ts";

const SITE = "https://strategyjam.org";
let list: object[];
/** A row's link: its address, the text of its second line (null: it has none), and its names. */
function add(href: string, how: string | null, names = ["alder_test", "birch_test"]) {
  const { origin, pathname, href: whole } = new URL(href, SITE), under = how === null ? null : { textContent: how };
  const link = { origin, pathname, href: whole, querySelector: () => under, querySelectorAll: () => names.map(textContent => ({ textContent })) };
  list.push(link);
  return { link, under };
}
const show = (address: string) => {
  const { origin, pathname, hash } = new URL(address, SITE);
  Object.assign(globalThis, { location: { origin, pathname, hash },
                              document: { querySelectorAll: (parts: string) => (parts === "li.game-row > a.game-pick" ? list : []) } });
};
const ids = (game = "enclosure") => jamRows(game).map(row => ("id" in row ? row.id : ""));

beforeEach(() => { list = []; show("/enclosure/#history"); });

test("a row gives its link, its players, its second line, and its page's address as the id", () => {
  const { link, under } = add("/enclosure/game/made01?from=list", "Higher score · 120 moves · 21 min · Casual", [" alder_test ", "<b>birch</b>"]);
  assert.deepEqual(jamRows("enclosure"), [{ row: link, players: ["alder_test", "<b>birch</b>"], under, flow: true,
    url: `${SITE}/enclosure/game/made01?from=list`, id: `${SITE}/enclosure/game/made01` }]);
});

test("a game with one move or more has a button, in each form of the second line", () => {
  for (const [i, how] of ["Resignation · 1 move · 1 min", "Equal scores · 120 moves · 21 min · Rated", "Resignation31 moves2 min"].entries())
    add(`/enclosure/game/made${i}`, how);
  assert.equal(ids().length, 3);
});

test("a row with no move, another game's page, or parts that the tool does not know has none", () => {
  add("/enclosure/game/a", "Tournament-start adjudication · 0 moves · 0 min");
  add("/blueprints/game/b", "Resignation · 12 moves");
  add("/enclosure/game/c/record", "Resignation · 12 moves");
  add("/enclosure/", "Resignation · 12 moves");
  add("https://else.example/enclosure/game/d", "Resignation · 12 moves");
  add("/enclosure/game/e", null);
  add("/enclosure/game/f", "Resignation · 12 min");
  add("/enclosure/game/g", "Resignation · 12 moves", ["alder_test"]);
  add("/enclosure/game/h", "Resignation · 12 moves", ["alder_test", " "]);
  assert.deepEqual(ids(), []);
  assert.deepEqual(ids("blueprints"), [], "the page is Enclosure's");
});

test("the list is each address of the game's page whose hash starts with history", () => {
  add("/enclosure/game/made01", "Resignation · 12 moves");
  for (const [address, count] of [["/enclosure/#history", 1], ["/enclosure#history", 1], ["/enclosure/#history?result=draw&player=NAME", 1],
                                  ["/enclosure/", 0], ["/enclosure/#play", 0], ["/enclosure/#players?tab=history", 0],
                                  ["/blueprints/#history", 0], ["/enclosure/game/made01#history", 0]] as const) {
    show(address);
    assert.equal(ids().length, count, address);
  }
});
