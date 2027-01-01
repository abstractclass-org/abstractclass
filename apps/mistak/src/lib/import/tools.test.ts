// Checks Mistak's tools for playtak.com (tools.ts, playtakPage.ts): the userscript's header and the bookmark's loader,
// that the code they carry as text parses, and what the bookmarklet's code does on a playtak page that this test makes
// from two games written by hand (a finished game, and one in progress), with made-up players: the import page's hash
// that it sends, as the import page reads it (@abstractclass/import's importHash.ts), the record that Mistak takes from
// it, and the messages for a page with no game, which reach the player although playtak's page replaces `alert` with
// its own. It also checks which rows of playtak's list of past games get a button, on a table that this test makes.
// The browser tests on saved pages are apps/hedgeschool/tests/mistak-tools.spec.ts and mistak-list.spec.ts.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { carriedFiles } from "@abstractclass/import/carriedFiles.ts";
import { readImportHash, staleTool } from "@abstractclass/import/importHash.ts";
import { messageFrames, pageAlert } from "@abstractclass/import/messageFrames.ts";
import { holdsGame } from "@abstractclass/site/addressHash.ts";
import { TRAINED_SIZES } from "#lib/game/komi.ts";
import { parseRecord, writeRecord } from "#lib/game/record.ts";
import { SITE_COPYRIGHT } from "#lib/site.ts";
import { playtakRows } from "./playtakPage.ts";
import { GAME_ID } from "./playtakProxy.ts";
import { bringRecord } from "./ways.ts";
import { TOOL_NAME, bookmarkletHref, bookmarkletScript, userscriptHeader, userscriptSource } from "./tools.ts";
import { USERSCRIPT_FILES } from "./userscriptFiles.ts";

const ORIGIN = "https://mistak.example";

/** The values of the userscript's header lines `// @<key>`. */
const meta = (text: string, key: string) => [...text.matchAll(new RegExp(`^// @${key} +(.*)$`, "gm"))].map(m => m[1]);

test("the userscript's header names the script, playtak's pages, its rights and its files", () => {
  const text = userscriptSource(ORIGIN, "2026.11.26.1200", "abc");
  assert.deepEqual(meta(text, "name"), [TOOL_NAME]);
  assert.deepEqual(meta(text, "match"), ["https://playtak.com/*", "https://www.playtak.com/*"]);
  assert.deepEqual(meta(text, "sandbox"), ["raw"]);
  assert.deepEqual(meta(text, "grant").sort(), ["GM_openInTab", "GM_registerMenuCommand"]);
  assert.deepEqual(meta(text, "connect"), []); // it fetches nothing
  assert.deepEqual(meta(text, "updateURL"), [`${ORIGIN}/mistak.meta.js`]);
  assert.deepEqual(meta(text, "downloadURL"), [`${ORIGIN}/mistak.user.js`]);
  assert.match(meta(text, "icon")[0], /^data:image\/svg\+xml;base64,/);
  assert.ok(text.startsWith(userscriptHeader(ORIGIN, "2026.11.26.1200")));
});

test("the userscript's author is the holder in the sites' copyright line, with no sign and no year", () => {
  // tools.ts takes the name from copyright.ts, whose one line is where the hooks' check of private words allows it.
  const author = meta(userscriptHeader(ORIGIN, "2026.11.26.1200"), "author");
  assert.equal(author.length, 1);
  assert.match(author[0], /\S/);
  assert.doesNotMatch(author[0], /©|\d{4}/);
  assert.ok(SITE_COPYRIGHT.endsWith(` ${author[0]}`));
});

test("the version of the script's code counts each file that the script carries, and no other", () => {
  const tools = fileURLToPath(new URL("./tools.ts", import.meta.url));
  const { carried, others } = carriedFiles(tools, userscriptSource(ORIGIN, "1", "abc"));
  assert.deepEqual([...USERSCRIPT_FILES].sort(), carried.sort());
  // The script has no code of these. Their names and pictures do not count. Other data of the script belongs in a file that does.
  assert.deepEqual(others.map(file => basename(file)).sort(), ["bookmarklet.ts", "brand.ts", "brandGradient.ts", "copyright.ts", "logo.ts", "site.ts"]);
});

test("the code that the userscript and the bookmarklet carry parses, with the site's address and name in it", () => {
  const script = userscriptSource(ORIGIN, "1", "abc");
  assert.doesNotThrow(() => new Function(script));
  assert.ok(script.includes(JSON.stringify(ORIGIN)) && script.includes("Open this game in Mistak"));
  const href = bookmarkletHref(ORIGIN);
  assert.ok(href.startsWith("javascript:"));
  const loader = decodeURIComponent(href.slice("javascript:".length));
  assert.doesNotThrow(() => new Function(loader));
  assert.ok(loader.includes(JSON.stringify(ORIGIN)) && loader.includes("/bookmarklet.js?bookmark=") && loader.includes('"Mistak"'));
  assert.doesNotThrow(() => new Function(bookmarkletScript()));
});

/** A playtak page as the reader sees it: the page's `gameData`, its move list's rows (each row's cells as text), and
 *  the players' names. `null` for a part that the page lacks. */
interface Page { data: object | null; rows: string[][] | null; names?: [string, string]; path?: string }

/** Runs the bookmarklet's code on `page`: the messages that the player sees, and the address that it opens. */
function click({ data, rows, names = ["alder_test", "birch_test"], path = "/" }: Page) {
  const done: { alerts: string[]; opened: string[] } = { alerts: [], opened: [] };
  const frames = messageFrames(done.alerts);
  const element = (text: string) => ({ textContent: text });
  const list = rows && {
    querySelectorAll: (selector: string) => {
      assert.equal(selector, "tr");
      return rows.map(cells => ({ querySelectorAll: (td: string) => (assert.equal(td, "td"), cells.map(element)) }));
    },
  };
  const stubs = {
    gameData: data ?? undefined,
    document: {
      currentScript: { src: `${ORIGIN}/bookmarklet.js?bookmark=1` },
      createElement: frames.createElement,
      documentElement: { ...frames.documentElement, hasAttribute: () => false }, // no buttons in a list (historyButtons.ts)
      querySelector: (selector: string) => (selector === "#moveslist" ? list
        : selector === ".player1-name" ? element(names[0]) : selector === ".player2-name" ? element(names[1]) : null),
    },
    location: { hostname: "playtak.com", origin: "https://playtak.com", pathname: path },
    alert: pageAlert, // playtak's page declares its own alert(type, msg), which loses a message given to it alone
    window: { open: (url: string) => { done.opened.push(url); return {}; } },
  };
  Object.assign(globalThis, stubs);
  try {
    new Function(bookmarkletScript())();
    assert.equal(frames.frames.size, 0); // the frame of a message goes once the player closes it
  } finally {
    for (const name of Object.keys(stubs)) delete (globalThis as Record<string, unknown>)[name];
  }
  return done;
}

/** What the import page reads from the one address that the click opens. */
function sent(page: Page) {
  const { alerts, opened } = click(page);
  assert.deepEqual(alerts, []);
  assert.equal(opened.length, 1);
  assert.ok(opened[0].startsWith(`${ORIGIN}/import#`));
  const hash = new URL(opened[0]).hash;
  assert.equal(holdsGame(hash), true); // the import page takes it, and does not go to the tools
  return readImportHash(hash.slice(1), "playtak");
}

// A finished game on 5×5, written by hand: a road for White on the third row. Swap opening, komi 2 (playtak keeps
// 4, in half flats). The move list ends with the result's own row. The game's number is made up.
const FINISHED: Page = {
  data: { id: 999999901, size: 5, komi: 4, pieces: 21, capstones: 1, opening: "swap", result: "R-0", move_start: 0,
          move_shown: 11, is_game_end: true },
  rows: [["1.", "e5", "a1"], ["2.", "a3", "e4"], ["3.", "b3", "Sd4"], ["4.", "c3", "c4"], ["5.", "d3", "b4"],
         ["6.", "e3", ""], ["", "R-0"]],
};

// A game in progress on 6×6, written by hand: a capstone, a wall and a stack move, komi 2.5. The page shows the
// position after Black's third move.
const PLAYING: Page = {
  data: { id: 999999902, size: 6, komi: 5, pieces: 30, capstones: 1, opening: "swap", result: "", move_start: 0,
          move_shown: 6 },
  rows: [["1.", "a6", "f1"], ["2.", "c3", "d3"], ["3.", "c4", "Cd4"], ["4.", "Sc2", "1d4<"], ["5.", "b3", ""]],
};

test("a finished game: the tool, its version, the site, the position on the page, and the record with its result", () => {
  const read = sent(FINISHED);
  assert.deepEqual([read.tool, read.version, read.site, read.at, read.link, read.id],
                   ["bookmarklet", "1", "playtak.com", 11, false, null]);
  assert.equal(staleTool(read, { bookmarklet: "1", userscript: "abc" }), null);
  assert.equal(read.record, [
    '[Site "PlayTak.com"]', '[Player1 "alder_test"]', '[Player2 "birch_test"]', '[Result "R-0"]', '[Size "5"]',
    '[Komi "2"]', '[Flats "21"]', '[Caps "1"]', '[PlayTakID "999999901"]', "",
    "1. e5 a1", "2. a3 e4", "3. b3 Sd4", "4. c3 c4", "5. d3 b4", "6. e3 R-0", "",
  ].join("\n"));
  const r = parseRecord(read.record);
  assert.deepEqual([r.moves.length, r.result, r.komi], [11, "R-0", 2]);
  // The page code writes the tags and the lines as Mistak's own writer does, which it cannot import, as it runs in
  // playtak's page. It keeps each move as the page writes it (the writer writes `1d4<` as `d4<`).
  assert.equal(writeRecord(r), read.record);
  // What the import page does with it.
  assert.equal(bringRecord(read.record, false).game.moves.length, 11);
});

test("a game in progress: no result, half a flat of komi, and the position on the page", () => {
  const read = sent(PLAYING);
  assert.equal(read.at, 6);
  const r = parseRecord(read.record);
  assert.deepEqual([r.moves.length, r.result, r.komi], [9, "*", 2.5]);
  assert.deepEqual([r.tags.Size, r.tags.Opening, r.tags.Result, r.tags.PlayTakID], ["6", undefined, undefined, "999999902"]);
  assert.match(read.record, /\n\n1\. a6 f1\n2\. c3 d3\n3\. c4 Cd4\n4\. Sc2 1d4<\n5\. b3 \*\n$/);
  assert.equal(bringRecord(read.record, false).game.moves.length, 9);
});

test("the double black stack: the record names the opening and reads `2a1`, and the import says why it refuses it", () => {
  const page = { data: { ...PLAYING.data, opening: "double black stack" }, rows: [["1.", "2a1", "f6"], ["2.", "c3", ""]] };
  const read = sent(page);
  const r = parseRecord(read.record);
  assert.deepEqual([r.tags.Opening, r.moves.length], ["double black stack", 3]);
  assert.throws(() => bringRecord(read.record, false), /^Error: The Opening tag "double black stack": .* does not take a game with another opening\.$/);
});

test("what the page gives: no number for a loaded game, a name's quote, no position, and the end of an aborted game", () => {
  // A game that a link loaded has the number 0, and the page shows a position past its moves: neither goes.
  const loaded = sent({ ...FINISHED, data: { ...FINISHED.data, id: 0, move_shown: 40 } });
  assert.equal(parseRecord(loaded.record).tags.PlayTakID, undefined);
  assert.equal(loaded.at, null);
  // PTN has no escapes: a `"` in a name is written as two `'`.
  assert.match(sent({ ...FINISHED, names: ['a"b', "c"] }).record, /\[Player1 "a''b"\]/);
  // playtak writes "0-0" in a move's cell, and "Game Over" (the 2D board's scratch game) as its result: no move, and
  // no result that PTN knows.
  const aborted = sent({ data: { ...FINISHED.data, result: "0-0" }, rows: [["1.", "e5", "a1"], ["2.", "0-0", ""]] });
  assert.equal(parseRecord(aborted.record).moves.length, 2);
  const scratch = sent({ data: { ...FINISHED.data, result: "Game Over" }, rows: [["1.", "e5", "a1"]] });
  assert.equal(parseRecord(scratch.record).result, "*");
});

test("no game that the page can give: the bookmarklet says why, and opens nothing", () => {
  const says = (page: Page, message: RegExp) => {
    const { alerts, opened } = click(page);
    assert.deepEqual(opened, []);
    assert.equal(alerts.length, 1);
    assert.match(alerts[0], message);
  };
  says({ data: null, rows: null }, /^Mistak: this page shows no game that Mistak can read\..* https:\/\/mistak\.example\/tools\.$/);
  // A number in the address that is none of playtak's: a page with no game.
  for (const path of ["/games", "/games/", "/games/0", "/games/0123/view", "/games/12345678901", "/games/abc/view", "/games/12a", "/game/123"])
    says({ data: null, rows: null, path }, /^Mistak: this page shows no game that Mistak can read\./);
  says({ data: FINISHED.data, rows: [] }, /^Mistak: this game has no moves yet\./);
  // A game from a set-up start: the page keeps no position, only the cell "load", or the first move's number.
  says({ data: FINISHED.data, rows: [["1.", "--", "load"], ["2.", "a1", ""]] }, /^Mistak: this game has a set-up start\. The page does not keep the position of that start, /);
  says({ data: { ...FINISHED.data, move_start: 3 }, rows: FINISHED.rows }, /set-up start.* https:\/\/mistak\.example\/review\. Then paste the PTN or the link that loaded the game\.$/);
});

test("a game's own address in playtak's history: the tool sends its number alone, and the page's board goes before it", () => {
  for (const path of ["/games/123", "/games/123/", "/games/123/view", "/games/123/playtakviewer"]) {
    const read = sent({ data: null, rows: null, path });
    assert.deepEqual([read.tool, read.version, read.site, read.id, read.record, read.at, read.link],
                     ["bookmarklet", "1", "playtak.com", "123", "", null, false], path);
  }
  for (const id of ["1", "1234567890"]) {
    assert.ok(GAME_ID.test(id));
    assert.equal(sent({ data: null, rows: null, path: `/games/${id}/view` }).id, id);
  }
  // No page of playtak's has both. The board is what the player sees.
  const board = sent({ ...FINISHED, path: "/games/123" });
  assert.deepEqual([board.id, parseRecord(board.record).moves.length], [null, 11]);
});

// playtak's list of past games: its columns, in the page's order, and a row's texts. The game and its players are made
// up. The real table's elements are in apps/hedgeschool/tests/fixtures/playtak-history.html.
const COLUMNS = ["ID", "Size", "Rules", "Clock", "White", "Black", "Result", "Time UTC", "Type", "Notation", "Review"];
const ROW: Record<string, string> = { ID: "999999901", Size: "5x5", Rules: "Komi: 2.0", White: "alder_test", Black: "birch_test", Result: "R-0" };

/** The rows that get a button on a list of these games, each as "column number players": the column of its cell, the
 *  number that it opens, and the names. `hidden`: the columns that the player hides, whose cells leave the page. */
function listed(games: Record<string, string>[], { hidden = [] as string[], path = "/games/", heads = COLUMNS } = {}) {
  const shown = heads.filter(name => !hidden.includes(name));
  const cellOf = (name: string, row: Record<string, string>) => {
    const text = row[name] ?? "", link = { textContent: text, getAttribute: () => `/games/${row.ID}/playtakviewer` };
    // A name's cell holds its link and the rating, and a cell's text has the spaces and lines of the page's template.
    return { name, textContent: name === "White" || name === "Black" ? `${text} 1234` : `\n ${text} `, querySelector: () => link };
  };
  const trs = games.map(game => ({ children: shown.map(name => cellOf(name, { ...ROW, ...game })) }));
  const table = { querySelector: () => ({ children: shown.map(textContent => ({ textContent })) }), querySelectorAll: () => trs };
  const stubs = { location: { pathname: path }, document: { querySelector: (s: string) => (s === "table.q-table" ? table : null) } };
  Object.assign(globalThis, stubs);
  try {
    return playtakRows().map(r => {
      assert.ok(r.inside && "fetch" in r);
      assert.deepEqual(Object.keys(r.fetch), ["playtak"]); // the import page's parameter for a game's number
      return `${(r.row as unknown as { name: string }).name} ${r.fetch.playtak} ${r.players.join("/")}`;
    });
  } finally {
    for (const name of Object.keys(stubs)) delete (globalThis as Record<string, unknown>)[name];
  }
}

test("the list of past games: a button in the ID cell of each finished game that Mistak takes, and in no other", () => {
  const button = "ID 999999901 alder_test/birch_test";
  for (const Result of ["R-0", "0-R", "F-0", "0-F", "1-0", "0-1", "1/2-1/2"]) assert.deepEqual(listed([{ Result }]), [button], Result);
  for (const Result of ["0-0", "", "*"]) assert.deepEqual(listed([{ Result }]), [], Result);
  for (const Rules of ["", "Komi: 2.0", "Komi: 0.5"]) assert.deepEqual(listed([{ Rules }]), [button], Rules);
  for (const Rules of ["Double Black Stack", "Komi: 2.0 Double Black Stack", "Pieces: 25/2", "Komi: 2.0 Pieces: 25/2"])
    assert.deepEqual(listed([{ Rules }]), [], Rules);
  // The sizes are the ones that the engine learned: the page's code cannot import them (komi.ts).
  for (let n = 3; n <= 8; n++) assert.deepEqual(listed([{ Size: `${n}x${n}` }]), TRAINED_SIZES.some(size => size === n) ? [button] : [], `${n}`);
  // The numbers are the ones that the import page takes (GAME_ID), which the page's code cannot import either.
  for (const ID of ["", "0", "7", "0123", "1234567890", "12345678901", "abc", "1 2"])
    assert.equal(listed([{ ID }]).length, GAME_ID.test(ID) ? 1 : 0, ID);
  assert.deepEqual(listed([{ ID: "999999902", Black: "cedar_test" }, { Result: "0-0" }, {}]), ["ID 999999902 alder_test/cedar_test", button]);
});

test("a list with hidden columns: the Review cell takes the button without the ID, and a missing name leaves the number", () => {
  assert.deepEqual(listed([{}, { Size: "8x8" }], { hidden: ["ID"] }), ["Review 999999901 alder_test/birch_test"]);
  assert.deepEqual(listed([{}], { hidden: ["ID", "Review"] }), []); // no cell gives the number
  assert.deepEqual(listed([{}], { hidden: ["White"] }), ["ID 999999901 birch_test"]);
  assert.deepEqual(listed([{}], { hidden: ["White", "Black"] }), ["ID 999999901 game 999999901"]);
  // What a hidden column does not say, the import page says after the click.
  assert.deepEqual(listed([{ Size: "8x8", Rules: "Pieces: 25/2" }], { hidden: ["Size", "Rules"] }), ["ID 999999901 alder_test/birch_test"]);
});

test("another page, or a table with other columns, gets no button", () => {
  // The list shows under a game's own address too: with the game's PTN over it (/view), or beside its download.
  for (const path of ["/games", "/games/123", "/games/123/", "/games/123/view", "/games/123/view/"]) assert.equal(listed([{}], { path }).length, 1, path);
  for (const path of ["/", "/games/0/view", "/games/12345678901", "/games/abc", "/games/123/playtakviewer", "/games/123/ninjaviewer", "/ratings", "/games/view"]) assert.deepEqual(listed([{}], { path }), [], path);
  assert.deepEqual(listed([{}], { heads: ["Game", "Players"] }), []);
  // A head with another text, such as a sort's arrow or another language, is no hidden column: the row of a game that
  // Mistak refuses would get a button.
  for (const name of COLUMNS) for (const other of [`${name}arrow_upward`, "Spalte"])
    assert.deepEqual(listed([{}, { Size: "8x8" }], { heads: COLUMNS.map(head => (head === name ? other : head)) }), [], `${name}: ${other}`);
  assert.deepEqual(listed([{}], { heads: [...COLUMNS, "Event"] }), []);
});
