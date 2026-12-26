// What Cyanotype keeps, sends and exports has one form, to the byte: a stored example of each, as the site wrote it before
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
import { buildReviewFile, cyanotypeFiles } from "./reviewFile.ts";
import { loadGame } from "./store.ts";
import { PRACTICE_CHOICES_KEY, PRACTICE_GAME_KEY } from "../site.ts";
import { keptGame, NETWORKS, practiceChoices, practiceRecord, type KeptPractice } from "../practice/stampduty.ts";

memoryDb(); // the browser's store
const kept = new Map<string, string>(); // the browser's localStorage
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k), key: (i: number) => [...kept.keys()][i] ?? null,
  get length() { return kept.size; },
} });

const NOW = new Date("2026-12-26T00:00:00.000Z");
const files = cyanotypeFiles(async (r: { moves: string[] }) => ({ problem: null, captures: r.moves.map(() => null) })); // a check that accepts every record
const KOMI = -300;
const BOARD: KeptBoard = { version: 2, nodes: [["2@-6,-2", 0], ["2@-6,-2 1@0,0", 0, 1], ["2@-6,-2 1@1,1", 1]], main: ["2@-6,-2", "1@0,0"], komi: KOMI };
const PACKED = "AQAAAAAAAAAAiktvbWkJLTMwMKxGEEOg2Q";
const ANALYSIS = '{"format":"cyanotype-analysis","version":1,"exported":"2026-12-26T00:00:00.000Z","site":"abc1234",'
  + '"board":{"version":2,"nodes":[["2@-6,-2",0],["2@-6,-2 1@0,0",0,1],["2@-6,-2 1@1,1",1]],"main":["2@-6,-2",'
  + '"1@0,0"],"komi":-300},"analyses":[]}';

const RECORD = '[Blue "Ann"]\n[Red "Bo"]\n[Komi "-300"]\n\n1. 2@-6,-2 2. 1@0,0 pass *\n';
const BRANCHES: KeptBranches = { version: 2, nodes: [["2@-6,-2 1@1,1", 0]] };
const REVIEW = '{"format":"cyanotype-review","version":1,"exported":"2026-12-26T00:00:00.000Z","site":"abc1234",'
  + '"review":null,'
  + '"record":"[Blue \\"Ann\\"]\\n[Red \\"Bo\\"]\\n[Komi \\"-300\\"]\\n\\n1. 2@-6,-2 2. 1@0,0 pass *\\n",'
  + '"branches":{"version":2,"nodes":[["2@-6,-2 1@1,1",0]]},"analyses":[]}';

const GAME: KeptPractice = {
  version: 1, bot: { network: "net-1", visits: 64, variety: "low" }, human: 1, name: "Ann", seed: 1,
  moves: ["2@-6,-2", "1@0,0"], builds: ["54486cd"], started: "2026-12-11T12:00:00", komi: KOMI,
};
const PRACTICE = '{"version":1,"bot":{"network":"net-1","visits":64,"variety":"low"},"human":1,"name":"Ann","seed":1,'
  + '"moves":["2@-6,-2","1@0,0"],"builds":["54486cd"],"started":"2026-12-11T12:00:00","komi":-300}';
const PRACTICE_RECORD = '[Event "Cyanotype practice"]\n[Site "Cyanotype"]\n[Date "2026.12.11"]\n[Round "-"]\n'
  + '[Blue "StampDuty (net-1), 64 visits, Low variety"]\n[Red "Ann"]\n[Result "*"]\n'
  + '[Bot "net-1 (net-1), 64 visits a move, Low variety, engine 54486cd"]\n[Komi "-300"]\n\n'
  + '1. 2@-6,-2 2. 1@0,0 *\n';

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
  assert.equal(practiceRecord(GAME, GAME.moves, [0, 1], "*"), PRACTICE_RECORD);
});

test("Practice's choices are kept as before, and the ones kept before come back", () => {
  practiceChoices.save({ bot: { network: NETWORKS[0].id, visits: 64, variety: "low" }, komi: KOMI, side: "red", name: "Ann" });
  const text = `{"bot":{"network":"${NETWORKS[0].id}","visits":64,"variety":"low"},"komi":${KOMI},"side":"red","name":"Ann"}`;
  assert.equal(kept.get(PRACTICE_CHOICES_KEY), text);
  assert.equal(JSON.stringify(practiceChoices.load()), text);
});
