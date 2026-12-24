// The label snapshot of Cyanotype: its quality labels on its stored reviews (apps/hedgeschool/tests/fixtures/
// cyanotype-review.json and the others of OTHER_STORED in apps/hedgeschool/tests/cyanotype-fixture.ts, which
// apps/hedgeschool/scripts/cyanotype-review-fixture.mjs writes), by move and by turn, in a committed text file for each
// (apps/hedgeschool/tests/snapshots/review-labels/<file's name less "-review.json">.txt), as Hedge School's label
// snapshot (apps/hedgeschool/src/lib/review/labels.snapshot.test.ts). The labels come from the code that the review
// page runs (routes/review/+page.svelte), with no engine search: GameAnalysis with Blueprints' game and the engine's
// rules (describe_game, the CPU module with no network), the steps of storedReview.ts (openStored: the page takes its
// first steps, then reads the stored results as it does), then data() and review(). So a change of
// @abstractclass/analysis, @abstractclass/review or Blueprints' game that moves a quality label of a stored review fails
// here. The failure names the move and its quality labels, old and new.
//
// The stored reviews, all at Lite (512 visits a position), on games of StampDuty against itself, Blue at 4 visits a
// move and Red at 64 (scripts/selfplay.mjs):
// - cyanotype-review.json: the game that Cyanotype's browser tests review (testRecord), the review's test game to the
//   end of turn 20. Its first note is a Mistake at turn 12. It reaches Best, Excellent, Good, Inaccuracy and Mistake.
// - cyanotype-whole-review.json: the whole test game. It reaches a Blunder by move and by turn (move 60, turn 31), 3
//   turns that play the engine's best turn in the other order (turn 25 at its score, turn 26 at 4 points more and turn
//   33 at 4 points fewer: each is Best), and twins (two moves that give one position, design 33, item 9) at the
//   positions after 85 and 93 moves (before turns 44 and 48).
// - cyanotype-seed12-review.json: the game of seed 12 (fixtures/stampduty-seed12.txt) to the end of turn 23. It
//   reaches a Great by move (move 39, turn 20, Red's placement 2@-27,-17).
// - cyanotype-seed12-whole-review.json, cyanotype-seed13-review.json and cyanotype-seed14-review.json: the whole games
//   of seeds 12, 13 and 14 (fixtures/stampduty-seed12.txt, stampduty-seed13.txt and stampduty-seed14.txt). Seed
//   14's reaches a Blunder on an edit (move 84, turn 43). The home page's board takes a scene from cyanotype-review.json
//   and from the whole games of seeds 12 and 14 (scripts/home-replay.mjs).
// - cyanotype-seed16-review.json: the whole game of seed 16 (fixtures/stampduty-seed16.txt). It reaches a Great by
//   turn (turn 12, Red's edit 3:1,0>2:-3,4 and placement 2@0,-11).
// - cyanotype-twin-turn-review.json: a short game to the end of turn 7 (fixtures/stampduty-twin-turn.txt), as Hedge
//   School's twin-turn-review.json. It reaches a played move that is a twin (move 12, turn 7). Its first 12 moves are
//   given, and the bot plays move 13. In them, each player makes blueprint 1 a line of three plain cells. An edit that
//   takes one end of the line to a place in blueprint 2 then gives the same hand as the edit that takes the other end
//   there. The search lists the edit of one end (1:0,0>2:1,-1), and Blue plays the other's (1:0,2>2:1,-1). Its command:
//     node scripts/selfplay.mjs --moves 13 --out src/lib/review/fixtures/stampduty-twin-turn.txt --opening \
//       "1:0,1>2:-1,0 1:0,1>2:-1,0 1:-1,2>2:3,-1 1:-1,1>2:3,1 1:-1,2>2:-1,3 1:-1,1>2:-2,4 1:0,2>2:-4,4 1:0,2>2:3,-1 \
//        1:0,0>1:1,-1 1:0,0>1:1,-1 2@0,2 1:0,2>2:1,-1"
// The last test fails when the stored reviews stop reaching one of these. The snapshot's header counts the labels by
// kind, the turns in the other order and the twins (reaches), so a change shows in its diff.
//
// cyanotype.txt and cyanotype-whole.txt have the same labels by move for moves 1 to 39, and the same labels by turn
// for turns 1 to 20. The review of an unfinished game searches the position after its last move (the game is not over
// there), and judges the last move and the last turn by that search, as the whole game's review does. So the stored
// reviews to the end of turn 20 and of turn 23 hold a result for that position too.
//
// After a change that moves labels on purpose, update the label snapshots: run
//   node --test --test-update-snapshots src/lib/review/labels.snapshot.engine.test.ts
// in apps/cyanotype, read the diff of the snapshot files, and commit them with the change. The commit message says why
// each label moved. Without that flag, a missing snapshot file fails the test. The test reads the engine from
// static/engine, and fails without it (@abstractclass/engine/testing/engineTests.ts). When Cyanotype's engine.lock.json
// takes a new release, write the stored reviews again (their script's header says how), then update the snapshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import "@abstractclass/analysis/testing/svelteModules.ts";
import { turnsAsVariations } from "@abstractclass/analysis/testing/asVariation.ts";
import type { EnginePool } from "@abstractclass/engine/pool.ts";
import { nodeRules } from "@abstractclass/engine/nodeRules.ts";
import { engineTests } from "@abstractclass/engine/testing/engineTests.ts";
import { LABEL_VISITS, analysisKey, readAnalysisKey } from "@abstractclass/analysis/cache.ts";
import { review, type Review, type Unit } from "@abstractclass/analysis/model.ts";
import { BAD_LABELS, LABELS, type Label } from "@abstractclass/analysis/labels.ts";
import { PLAYER_NAME } from "@abstractclass/review/game.ts";
import { STORES, dbPutMany } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { parseRecord, playerNames } from "../game/record.ts";
import { blueprints, playedText, type Blueprints } from "./blueprints.ts";
import { OTHER_STORED, STORED, TEST_GAME, TURNS, readStored, testRecord }
  from "../../../../hedgeschool/tests/cyanotype-fixture.ts";

memoryDb(queueMicrotask); // the store that fromStore reads
const { GameAnalysis } = await import("@abstractclass/analysis/analysis.svelte.ts");
const { openStored } = await import("./storedReview.ts");

const app = join(import.meta.dirname, "..", "..", "..");
const snapshots = join(app, "..", "hedgeschool", "tests", "snapshots", "review-labels");
/** A stored review (cyanotype-review.ts): its file in apps/hedgeschool, its game and the turns that it reviews. Its
 *  label snapshot's file has its file's name, less "-review.json". */
interface StoredReview { file: string; game: string; turns: number }
const REVIEWS: readonly StoredReview[] = [{ file: STORED, game: TEST_GAME, turns: TURNS }, ...OTHER_STORED];
const nameOf = (file: string) => basename(file, "-review.json");
/** The first lines of each stored review's label snapshot, which name its file and its game. */
const TITLES: Record<string, string[]> = {
  [STORED]: [`# Cyanotype's quality labels on apps/hedgeschool/${STORED}, the test game to the end of`,
             `# turn ${TURNS} (apps/cyanotype/src/lib/review/labels.snapshot.engine.test.ts).`],
  "tests/fixtures/cyanotype-whole-review.json": [
    "# Cyanotype's quality labels on apps/hedgeschool/tests/fixtures/cyanotype-whole-review.json, the whole test game",
    "# (apps/cyanotype/src/lib/review/labels.snapshot.engine.test.ts)."],
  "tests/fixtures/cyanotype-seed12-review.json": [
    "# Cyanotype's quality labels on apps/hedgeschool/tests/fixtures/cyanotype-seed12-review.json, the game",
    "# apps/cyanotype/src/lib/review/fixtures/stampduty-seed12.txt to the end of turn 23",
    "# (apps/cyanotype/src/lib/review/labels.snapshot.engine.test.ts)."],
  "tests/fixtures/cyanotype-seed12-whole-review.json": [
    "# Cyanotype's quality labels on apps/hedgeschool/tests/fixtures/cyanotype-seed12-whole-review.json, the whole",
    "# game apps/cyanotype/src/lib/review/fixtures/stampduty-seed12.txt",
    "# (apps/cyanotype/src/lib/review/labels.snapshot.engine.test.ts)."],
  "tests/fixtures/cyanotype-seed13-review.json": [
    "# Cyanotype's quality labels on apps/hedgeschool/tests/fixtures/cyanotype-seed13-review.json, the whole",
    "# game apps/cyanotype/src/lib/review/fixtures/stampduty-seed13.txt",
    "# (apps/cyanotype/src/lib/review/labels.snapshot.engine.test.ts)."],
  "tests/fixtures/cyanotype-seed14-review.json": [
    "# Cyanotype's quality labels on apps/hedgeschool/tests/fixtures/cyanotype-seed14-review.json, the whole",
    "# game apps/cyanotype/src/lib/review/fixtures/stampduty-seed14.txt",
    "# (apps/cyanotype/src/lib/review/labels.snapshot.engine.test.ts)."],
  "tests/fixtures/cyanotype-seed16-review.json": [
    "# Cyanotype's quality labels on apps/hedgeschool/tests/fixtures/cyanotype-seed16-review.json, the whole",
    "# game apps/cyanotype/src/lib/review/fixtures/stampduty-seed16.txt",
    "# (apps/cyanotype/src/lib/review/labels.snapshot.engine.test.ts)."],
  "tests/fixtures/cyanotype-twin-turn-review.json": [
    "# Cyanotype's quality labels on apps/hedgeschool/tests/fixtures/cyanotype-twin-turn-review.json, the short",
    "# game apps/cyanotype/src/lib/review/fixtures/stampduty-twin-turn.txt",
    "# (apps/cyanotype/src/lib/review/labels.snapshot.engine.test.ts)."],
};
/** A stored review's title (TITLES): a stored review of OTHER_STORED with none fails its test, so that each one has
 *  its label snapshot. */
const titleOf = ({ file }: StoredReview) => TITLES[file] ?? assert.fail(`TITLES has no title for ${file}`);

const { engineTest, manifest } = engineTests(app);
/** The engine's rules, as the pool's rules worker answers them: a refusal throws. */
const rules = manifest && await nodeRules(app);

/** A stored review as the review page labels it from the store alone. */
async function labelled({ file, game, turns }: StoredReview): Promise<Review<Blueprints>> {
  const stored = readStored(file), record = parseRecord(testRecord(turns, game));
  // The results go to the store under a search of this review's own, as in Hedge School's label snapshot: the reviews
  // share positions, and the other review's result after this review's last move would answer there. The labels read
  // no area map (`map|` keys).
  const search = `labels-${nameOf(file)}`;
  const entries = stored.analyses.map(([key, value]): [string, unknown] => {
    const k = readAnalysisKey(key);
    assert.ok(!k.map, `${file}: the test reads no area map`);
    return [analysisKey(search, k.model, k.moves.split(" "), k.visits, k.shape), value];
  });
  assert.equal(await dbPutMany(STORES.analysis, entries), entries.length);
  // How the record says the game ended, as the page gives it
  const ending = { result: record.result, termination: record.tags.Termination };
  const pool = { rules, cancel() {} } as unknown as EnginePool;
  const g = new GameAnalysis(blueprints, pool, record.moves, search);
  const problem = await openStored(g, record, stored.visits, search, stored.model);
  assert.notEqual(problem, false, `the rules refused the game: ${g.error}`);
  assert.equal(problem, null, "the record's capture marks are the engine's");
  const d = g.data(playerNames(record.tags), ending);
  assert.ok(d, "the engine could not read the game");
  // fromStore passes over a position whose result the store lacks: each position that the review searches has its
  // stored result (passCount: each position before a move, and the end of an unfinished game)
  const unread = Array.from({ length: g.passCount }, (_, i) => i)
    .filter(i => (d.analysis[i]?.visits ?? 0) < stored.visits);
  assert.deepEqual(unread, [], "the positions with no stored result at the review's depth");
  return review(blueprints, d, "lead", LABEL_VISITS);
}
const reviews = new Map<string, Promise<Review<Blueprints>>>();
const labelledOnce = (s: StoredReview) => reviews.get(s.file) ?? reviews.set(s.file, labelled(s)).get(s.file)!;

/** How many labels of each kind the review has, by move (`edge`) or by turn (`turn`): its summary, which the page
 *  shows, for both players. */
const counts = (R: Review<Blueprints>, unit: Unit) =>
  Object.fromEntries(LABELS.map(l => [l, R.summary[unit][0].counts[l] + R.summary[unit][1].counts[l]])) as
    Record<Label, number>;

/** What a stored review reaches of the rules that Hedge School's label snapshot reports too: the turns that play the
 *  engine's best turn in the other order (model.ts, reachesTurn), and the twins (a candidate's `twinOf`: two moves that
 *  give one position, design 33, item 9). A stored review that stops reaching one shows in the snapshot's diff. */
function reaches(R: Review<Blueprints>) {
  const twins = (i: number) => R.data.analysis[i]?.candidates.filter(c => c.twinOf) ?? [];
  const twoMoves = R.turns.filter(t => t.label !== null && t.edges.length === 2);
  return {
    swapped: twoMoves.filter(({ edges: [a, b], best }) => best?.length === 2
      && blueprints.equal(a.edge!, best[1]) && blueprints.equal(b.edge!, best[0])).length,
    twinPositions: R.data.analysis.flatMap((_, i) => (twins(i).length ? [i] : [])),
    // The turn rule must not take a twin at the start of a turn of two moves as the same turn
    twinStarts: twoMoves.filter(t => twins(t.start).length).length,
    playedTwins: R.edges.filter(e => e.edge && twins(e.index).some(c => blueprints.equal(c.edge, e.edge!))).length,
  };
}

/** The text of the label snapshot: a header, then one line for each move with its label by move, and one for each
 *  turn with its label by turn. */
function snapshotOf(R: Review<Blueprints>, title: string[]): string {
  const reached = reaches(R);
  const tally = (unit: Unit) => {
    const n = counts(R, unit);
    return LABELS.filter(l => n[l]).map(l => `${l} ${n[l]}`).join(", ") || "none";
  };
  const side = (player: number) => PLAYER_NAME[player].padEnd(4);
  const byEdge = R.edges.map(e => `${String(e.index + 1).padStart(3)}`
    + `  turn ${String(R.turnOf[e.index].number).padStart(2)}  ${side(e.player)}  ${playedText(e).padEnd(16)}`
    + `  ${e.label ?? "-"}`);
  const byTurn = R.turns.map(t => `turn ${String(t.number).padStart(2)}  ${side(t.player)}`
    + `  ${t.edges.map(e => playedText(e)).join(" ").padEnd(33)}  ${t.label ?? "-"}`);
  return [
    ...title,
    "# Update this file only as the test's header says. The commit message says why each label moved.",
    `# "-": no label.`,
    `# Labels by move: ${tally("edge")}`,
    `# Labels by turn: ${tally("turn")}`,
    `# Turns of two moves in the other order than the engine's best turn: ${reached.swapped}`,
    `# Positions with a twin: ${reached.twinPositions.join(" ") || "none"}. Turns of two moves that start at one:`
      + ` ${reached.twinStarts}. Played moves that are a twin: ${reached.playedTwins}`,
    "", "[by move]", ...byEdge, "", "[by turn]", ...byTurn, "",
  ].join("\n");
}

for (const s of REVIEWS) {
  engineTest(`every quality label of ${s.file}, by move and by turn, is the label snapshot's`, async t => {
    t.assert.fileSnapshot(snapshotOf(await labelledOnce(s), titleOf(s)), join(snapshots, `${nameOf(s.file)}.txt`),
                          { serializers: [text => text] });
  });
}

engineTest("a turn's moves have the same labels by move as a variation's as they have as the game's, the engine's best turn "
           + "in the other order too", async () => {
  let differ = 0;
  for (const s of REVIEWS) for (const t of turnsAsVariations(blueprints, await labelledOnce(s), LABEL_VISITS)) {
    assert.deepEqual(t.variation, t.game, `${s.file}, turn ${t.turn}: ${t.moves.join(" ")}`);
    if (t.alone.join() !== t.game.join()) differ++;
  }
  assert.ok(differ, "no turn has another label where each of its moves is judged alone");
});

engineTest("the stored reviews reach each kind of quality label, the turn order and the twins that the label snapshot is for",
           async () => {
  const all = await Promise.all(REVIEWS.map(labelledOnce));
  const some = (unit: Unit, l: Label) => all.some(R => counts(R, unit)[l]);
  for (const l of LABELS) {
    assert.ok(some("edge", l), `no ${l} by move: the stored reviews no longer reach it`);
    assert.ok(some("turn", l), `no ${l} by turn: the stored reviews no longer reach it`);
  }
  assert.ok(all.some(R => reaches(R).swapped), "no turn plays the engine's best turn in the other order");
  assert.ok(all.some(R => reaches(R).twinPositions.length), "no position with a twin");
  // The whole test game has two (turns 44 and 48), and the short game one (turn 7)
  assert.ok(all.some(R => reaches(R).twinStarts), "no turn of two moves starts at a position with a twin");
  assert.ok(all.some(R => reaches(R).playedTwins), "no played move is a twin");
});

// The home page's board plays scenes from stored reviews (scripts/home-replay.mjs writes them, with their engine in
// `made`). A stored review made again with another engine gives other labels: the scenes must then be made again.
// Each scene shows a moment that a label explains: a bad move's label, and a good move's.
test("the home board's scenes: their stored reviews' engine, and a bad and a good move's label each", () => {
  const { made, scenes } = JSON.parse(readFileSync(join(app, "src", "lib", "home", "replay.json"), "utf8")) as {
    made: { labelVisits: number; search: string; network: string; games: { review: string; record: string }[] };
    scenes: { frames: { m: { label: Label }[] }[] }[];
  };
  assert.equal(made.labelVisits, LABEL_VISITS, "the scenes' label depth");
  assert.equal(made.games?.length, scenes.length, "replay.json names the stored review of each scene");
  for (const [k, g] of made.games.entries()) {
    const s = REVIEWS.find(r => basename(r.file) === g.review) ?? assert.fail(`${g.review} is no stored review here`);
    assert.equal(s.game, g.record, `${g.review}'s game`);
    const { search, network } = readStored(s.file);
    assert.deepEqual({ search, network }, { search: made.search, network: made.network },
                     `the engine of ${g.review}: run scripts/home-replay.mjs again`);
    const labels = scenes[k].frames.flatMap(f => f.m.map(m => m.label));
    assert.ok(labels.some(l => BAD_LABELS.includes(l)), `scene ${k + 1} shows no bad move's label`);
    assert.ok(labels.some(l => !BAD_LABELS.includes(l)), `scene ${k + 1} shows no good move's label`);
  }
});
