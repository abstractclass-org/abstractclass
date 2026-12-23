// Checks the review's link to PTN Ninja (ptnNinja.ts): the record that it holds, the position that it opens, and its
// length. PTN Ninja's address names a position as `&ply=`, the move's place from the start with `!` for a move played,
// and `&targetBranch=`, packed as the record is. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import lz from "lz-string";
import { parseRecord } from "../game/record.ts";
import { readWay } from "../import/ways.ts";
import { MAX_LINK, openInPtnNinja } from "./ptnNinja.ts";
import { writePtn, type PtnGame, type PtnMove } from "./ptn.ts";

const TAGS = { Size: "5", Komi: "2" }, MAIN = ["a1", "e5", "c3", "c2"];
const analysis = { blueWin: 0.4, visits: 32, candidates: [{ edge: "c2", visits: 20, blueWin: 0.4 }] };
const move = (path: string[]): PtnMove => ({ path, text: path.at(-1)!, words: "", analysis });
const main = MAIN.map((_, i) => move(MAIN.slice(0, i + 1)));
const AFTER = [...MAIN, "e1"], BRANCH = ["a1", "e5", "b2"];
const game: PtnGame = { main, children: path => [...main, move(BRANCH), move(AFTER)].filter(m => m.path.slice(0, -1).join() === path.join()) };
const input = { tags: TAGS, result: "R-0", engine: "Takumi" };

/** What a link holds: the record, and the state after it. */
function read(link: string) {
  const [, record, state] = /^https:\/\/ptn\.ninja\/([^&]+)(.*)$/.exec(link)!;
  const at = new URLSearchParams(state.slice(1).replaceAll("+", "%2B")), branch = at.get("targetBranch");
  return { record: lz.decompressFromEncodedURIComponent(record), ply: at.get("ply"), branch: branch && lz.decompressFromEncodedURIComponent(branch) };
}

test("the link holds the annotated record, and opens it at the position on screen", () => {
  const record = writePtn(game, input);
  assert.deepEqual(read(openInPtnNinja(game, input, []).href), { record, ply: "0", branch: null });
  assert.deepEqual(read(openInPtnNinja(game, input, MAIN.slice(0, 3)).href), { record, ply: "2!", branch: null });
  assert.deepEqual(read(openInPtnNinja(game, input, BRANCH).href), { record, ply: "2!", branch: "2w1" });
});

test("a position after the game's last move is on the main line of the link's record", () => {
  const { record, ply, branch } = read(openInPtnNinja(game, input, AFTER).href);
  assert.deepEqual({ ply, branch }, { ply: "4!", branch: null });
  assert.deepEqual(parseRecord(record).moves, AFTER);
  assert.match(record, /\{\*The game ends here\.\}/);
});

test("the site's own reader takes the link's record, whatever position it opens", () => {
  const way = readWay(openInPtnNinja(game, input, BRANCH).href);
  assert.equal(way.way, "link");
  assert.deepEqual("record" in way && parseRecord(way.record).moves, MAIN);
});

test("a link over the limit leaves the engine's notes out and says so, and one at the limit keeps them", () => {
  // A line in a note that does not pack well: squares by a fixed generator
  let seed = 1;
  const square = () => "abcde"[(seed = (seed * 48271) % 2147483647) % 5] + (1 + ((seed = (seed * 48271) % 2147483647) % 5));
  const line = Array.from({ length: 9000 }, square);
  const withLine = (moves: number): PtnGame => {
    const long = main.map((m, i) => (i ? m : { ...m, analysis: { ...analysis, candidates: [{ ...analysis.candidates[0], line: line.slice(0, moves) }] } }));
    return { main: long, children: path => long.filter(m => m.path.slice(0, -1).join() === path.join()) };
  };
  const linkOf = (moves: number) => openInPtnNinja(withLine(moves), input, MAIN);
  const whole = (moves: number) => /pv>/.test(read(linkOf(moves).href).record);
  let most = 1;
  while (whole(most + 50)) most += 50;
  while (whole(most + 1)) most++;
  const at = linkOf(most), over = linkOf(most + 1);
  assert.ok(at.href.length <= MAX_LINK && at.href.length > MAX_LINK - 20, `${at.href.length}`);
  assert.deepEqual([at.notesLeftOut, over.notesLeftOut], [false, true]);
  assert.equal(read(over.href).record, writePtn(withLine(most + 1), { ...input, engineNotes: false }));
  assert.ok(over.href.length < 200);
});
