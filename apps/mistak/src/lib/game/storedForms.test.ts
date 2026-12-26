// What Mistak keeps, sends and exports has one form, to the byte: a stored example of each, as the site wrote it before
// this test. A change of the words on the screen changes none of them, and each example still opens: the Analysis board's
// link and file, the review file, the practice game under way with its record, and Practice's choices. Each has a komi,
// whose words differ between the sites. They hold no result of the engine: a result's form has its own version (cache.ts).
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { KeptBoard, KeptBranches } from "@abstractclass/analysis/kept.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { exportAnalysis, readAnalysisFile } from "./analysisFile.ts";
import { boardLink, readBoardLink } from "./board.ts";
import { buildReviewFile, mistakFiles } from "./reviewFile.ts";
import { loadGame } from "./store.ts";
import { emptyBoard } from "./tps.ts";
import { PRACTICE_CHOICES_KEY, PRACTICE_GAME_KEY } from "../site.ts";
import { keptGame, NETWORKS, practiceChoices, practiceRecord, type KeptPractice } from "../practice/takumi.ts";

memoryDb(); // the browser's store
const kept = new Map<string, string>(); // the browser's localStorage
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k), key: (i: number) => [...kept.keys()][i] ?? null,
  get length() { return kept.size; },
} });

const NOW = new Date("2026-12-26T00:00:00.000Z");
const files = mistakFiles(async (r: { moves: string[] }) => ({ problem: null, flattens: r.moves.map(() => false), outcome: null })); // a check that accepts every record
const KOMI = 2.5;
const BOARD: KeptBoard = { version: 2, nodes: [["a1", 0], ["a1 f6", 0, 1], ["a1 b2", 1]], main: ["a1", "f6"], start: emptyBoard(6), komi: KOMI };
const PACKED = "AQAAAAAAAAAAgoUG9zaXRpb24JeDYveDYveDYveDYveDYveDYgMSAxCktvbWkJMi41rABLaEkA";
const ANALYSIS = '{"format":"mistak-analysis","version":1,"exported":"2026-12-26T00:00:00.000Z","site":"abc1234",'
  + '"board":{"version":2,"nodes":[["a1",0],["a1 f6",0,1],["a1 b2",1]],"main":["a1","f6"],'
  + '"start":"x6/x6/x6/x6/x6/x6 1 1","komi":2.5},"analyses":[]}';

const RECORD = '[Player1 "Ann"]\n[Player2 "Bo"]\n[Size "6"]\n[Komi "2.5"]\n\n1. a1 f6 2. b2 *\n';
const BRANCHES: KeptBranches = { version: 2, nodes: [["a1 b2", 0]] };
const REVIEW = '{"format":"mistak-review","version":1,"exported":"2026-12-26T00:00:00.000Z","site":"abc1234","review":null,'
  + '"record":"[Player1 \\"Ann\\"]\\n[Player2 \\"Bo\\"]\\n[Size \\"6\\"]\\n[Komi \\"2.5\\"]\\n\\n1. a1 f6 2. b2 *\\n",'
  + '"branches":{"version":2,"nodes":[["a1 b2",0]]},"analyses":[]}';

const GAME: KeptPractice = {
  version: 1, bot: { network: "net-1", visits: 64, variety: "low" }, human: 1, name: "Ann", seed: 1,
  moves: ["a1", "f6"], builds: ["54486cd"], started: "2026-12-11T12:00:00", start: emptyBoard(6), komi: KOMI,
};
const PRACTICE = '{"version":1,"bot":{"network":"net-1","visits":64,"variety":"low"},"human":1,"name":"Ann","seed":1,'
  + '"moves":["a1","f6"],"builds":["54486cd"],"started":"2026-12-11T12:00:00","start":"x6/x6/x6/x6/x6/x6 1 1",'
  + '"komi":2.5}';
const PRACTICE_RECORD = '[Site "Mistak"]\n[Event "Mistak practice"]\n[Date "2026.12.11"]\n'
  + '[Player1 "Takumi (net-1), 64 visits, Low variety"]\n[Player2 "Ann"]\n[Size "6"]\n[Komi "2.5"]\n'
  + '[Bot "net-1 (net-1), 64 visits a move, Low variety, engine 54486cd"]\n\n1. a1 f6 *\n';

test("the Analysis board's link is written as before, and the one written before opens", () => {
  assert.equal(boardLink("", BOARD, 1), `/analysis#packed=${PACKED}&at=1`);
  const { board, at } = readBoardLink(PACKED, "1"); // a link numbers its nodes in their order
  assert.deepEqual({ ...board, main: BOARD.main }, { ...BOARD, nodes: BOARD.nodes.map((n, i) => n.with(1, i)) });
  assert.equal(at, 1);
});

test("an analysis file is written as before, and the one written before opens", async () => {
  assert.equal(JSON.stringify(await exportAnalysis(BOARD, "abc1234", null, null, NOW)), ANALYSIS);
  assert.deepEqual(readAnalysisFile(ANALYSIS).board, BOARD);
});

test("a review file is written as before, and the one written before opens with its komi", async () => {
  assert.equal(JSON.stringify(buildReviewFile(RECORD, BRANCHES, [], "abc1234", null, null, NOW)), REVIEW);
  const { id, file } = await files.load(REVIEW, null);
  const game = await loadGame(id);
  assert.deepEqual([game?.game.record, game?.record.komi, file.branches], [RECORD, KOMI, BRANCHES]);
});

test("a practice game under way is kept as before, and the one kept before resumes", () => {
  assert.ok(keptGame.keep(GAME));
  assert.equal(kept.get(PRACTICE_GAME_KEY), PRACTICE);
  assert.deepEqual(keptGame.load(), GAME);
  assert.equal(practiceRecord(GAME, [false, false], "*"), PRACTICE_RECORD);
});

test("Practice's choices are kept as before, and the ones kept before come back", () => {
  practiceChoices.save({ bot: { network: NETWORKS[0].id, visits: 64, variety: "low" }, komi: KOMI, side: "red", name: "Ann", size: "6x6" });
  const text = `{"bot":{"network":"${NETWORKS[0].id}","visits":64,"variety":"low"},"komi":${KOMI},"side":"red","name":"Ann","size":"6x6"}`;
  assert.equal(kept.get(PRACTICE_CHOICES_KEY), text);
  assert.equal(JSON.stringify(practiceChoices.load()), text);
});
