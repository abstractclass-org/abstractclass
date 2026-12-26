// What Hedge School keeps, sends and exports has one form, to the byte: a stored example of each, as the site wrote it before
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
import { buildReviewFile, hedgeSchoolFiles } from "./reviewFile.ts";
import { loadGame } from "./store.ts";
import { PRACTICE_CHOICES_KEY, PRACTICE_GAME_KEY } from "../keys.ts";
import { keptGame, practiceChoices, practiceRecord, type KeptPractice } from "../practice/hedgefund.ts";
import { NETWORKS } from "../analysis/engineSettings.ts";

memoryDb(); // the browser's store
const kept = new Map<string, string>(); // the browser's localStorage
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k), key: (i: number) => [...kept.keys()][i] ?? null,
  get length() { return kept.size; },
} });

const NOW = new Date("2026-12-26T00:00:00.000Z");
const files = hedgeSchoolFiles(async () => ({ problem: null, cuts: null })); // a check that accepts every record
const KOMI = -300;
const BOARD: KeptBoard = { version: 2, nodes: [["D10-G10", 0], ["D10-G10 N11-Q10", 0, 1], ["D10-G10 N11-Q11", 1]], main: ["D10-G10", "N11-Q10"], komi: KOMI };
const PACKED = "AQAAAAAAAAAAiktvbWkJLTMwMKyEexd0mruk5A";
const ANALYSIS = '{"format":"hedge-school-analysis","version":1,"exported":"2026-12-26T00:00:00.000Z","site":"abc1234",'
  + '"board":{"version":2,"nodes":[["D10-G10",0],["D10-G10 N11-Q10",0,1],["D10-G10 N11-Q11",1]],'
  + '"main":["D10-G10","N11-Q10"],"komi":-300},"analyses":[]}';

const RECORD = '[Blue "Ann"]\n[Red "Bo"]\n[Komi "-300"]\n\n1. D10-G10 2. N11-Q10 L10-N11 *';
const BRANCHES: KeptBranches = { version: 2, nodes: [["D10-G10 N11-Q11", 0]] };
const REVIEW = '{"format":"hedge-school-review","version":1,"exported":"2026-12-26T00:00:00.000Z","site":"abc1234",'
  + '"review":null,'
  + '"record":"[Blue \\"Ann\\"]\\n[Red \\"Bo\\"]\\n[Komi \\"-300\\"]\\n\\n1. D10-G10 2. N11-Q10 L10-N11 *",'
  + '"branches":{"version":2,"nodes":[["D10-G10 N11-Q11",0]]},"analyses":[]}';

const GAME: KeptPractice = {
  version: 1, bot: { network: "net-1", visits: 64, variety: "low" }, human: 1, name: "Ann", seed: 1,
  moves: ["D10-G10", "N11-Q10"], builds: ["54486cd"], started: "2026-12-11T12:00:00", komi: KOMI,
};
const PRACTICE = '{"version":1,"bot":{"network":"net-1","visits":64,"variety":"low"},"human":1,"name":"Ann","seed":1,'
  + '"moves":["D10-G10","N11-Q10"],"builds":["54486cd"],"started":"2026-12-11T12:00:00","komi":-300}';
const PRACTICE_RECORD = '[Event "Hedge School practice"]\n[Site "Hedge School"]\n[Date "2026.12.11"]\n[Round "-"]\n'
  + '[Blue "net-1, 64 visits, Low variety"]\n[Red "Ann"]\n[Result "*"]\n'
  + '[Bot "net-1 (net-1), 64 visits a move, Low variety, engine 54486cd"]\n[Komi "-300"]\n\n'
  + '1. D10-G10 2. N11-Q10 *\n';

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
  assert.equal(practiceRecord(GAME, [0, 1], [false, false], "*"), PRACTICE_RECORD);
});

test("Practice's choices are kept as before, and the ones kept before come back", () => {
  practiceChoices.save({ bot: { network: NETWORKS[0].id, visits: 64, variety: "low" }, komi: KOMI, side: "red", name: "Ann" });
  const text = `{"bot":{"network":"${NETWORKS[0].id}","visits":64,"variety":"low"},"komi":${KOMI},"side":"red","name":"Ann"}`;
  assert.equal(kept.get(PRACTICE_CHOICES_KEY), text);
  assert.equal(JSON.stringify(practiceChoices.load()), text);
});
