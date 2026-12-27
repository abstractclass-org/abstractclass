// Checks the analysis file (analysisFile.ts): it holds the board's lines and the results that belong to them, at the
// board's size, and it loads back into another browser as the same lines at the board's address, with its results in
// that browser's store. A file with no start, of a size that the network does not learn, or with a komi beyond its
// size's limit is refused. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { keyMoves, SHAPE } from "@abstractclass/analysis/cache.ts";
import type { KeptBoard } from "@abstractclass/analysis/kept.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { STORES, dbPutMany } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { ANALYSIS_FORMAT, analysisFileName, exportAnalysis, fileKind, openAnalysisFile, readAnalysisFile } from "./analysisFile.ts";
import { readBoardLink } from "./board.ts";
import { emptyBoard } from "./tps.ts";

const db = memoryDb(); // this browser's store

const SIX = emptyBoard(6);
const BOARD: KeptBoard = { version: 2, main: ["a1", "f6"], start: SIX, nodes: [["a1", -1], ["a1 f6", -1, 1], ["a1 b2", 2]] };
const key = (moves: string[], start = SIX, model = "ab12") => `${SHAPE}|s1|${model}|512|${keyMoves(start, moves).join(" ")}`;
const MANIFEST = { artifacts: [{ kind: "module", sha256: "m1", search: "s1" }, { kind: "model", sha256: "ab12", id: "net" }] } as Manifest;
const noQuestion = async (): Promise<string | null> => assert.fail("the load asked the player");

test("an analysis file loads back as the same lines and size, at the start, with its results", async () => {
  await dbPutMany(STORES.analysis, [
    [key([]), { blueWin: 0.5 }], [key(["a1", "f6"]), { blueWin: 0.6 }],
    [key(["a1", "f6", "c3"]), { blueWin: 0.7 }], // one move from the board's lines
    [key(["a1", "f6"], emptyBoard(5)), { blueWin: 0.1 }], // the same moves on 5x5: another board's
  ]);
  const file = await exportAnalysis(BOARD, "abc1234", new Set(["ab12"]), null, new Date(2026, 10, 7, 9, 5));
  assert.equal(file.format, ANALYSIS_FORMAT);
  assert.deepEqual(file.analyses.map(a => a[0]).sort(), [key([]), key(["a1", "f6"]), key(["a1", "f6", "c3"])].sort());
  assert.equal(analysisFileName(new Date(2026, 10, 7, 9, 5)), "mistak-analysis-20261107-0905.json");
  assert.equal(fileKind(JSON.stringify(file)), "analysis");

  db.rows(STORES.analysis).clear(); // another browser
  const link = await openAnalysisFile(JSON.stringify(file), MANIFEST, noQuestion);
  assert.ok(link && link.startsWith("/analysis#"));
  const hash = new URLSearchParams(link.split("#")[1]);
  assert.equal(hash.get("via"), "analysis_file");
  assert.equal(hash.get("network"), "net");
  const back = readBoardLink(hash.get("packed")!, hash.get("at"));
  assert.equal(back.board.start, SIX);
  assert.deepEqual(new Set(back.board.nodes.map(n => `${n[0]}|${n[2] ?? 0}`)), new Set(BOARD.nodes.map(n => `${n[0]}|${n[2] ?? 0}`)));
  assert.deepEqual([...db.rows(STORES.analysis).keys()].sort(), file.analyses.map(a => a[0]).sort());
});

test("a file with no start, of a size that the network does not learn, or beyond its komi limit is refused", async () => {
  const text = async (board: KeptBoard) => JSON.stringify(await exportAnalysis(board, "abc1234", null));
  const { start: _, ...noStart } = BOARD;
  assert.throws(() => readAnalysisFile(""), Error);
  await assert.rejects(async () => readAnalysisFile(await text(noStart)), /the analysis file has no position/);
  await assert.rejects(async () => readAnalysisFile(await text({ ...BOARD, start: emptyBoard(4) })),
                       /the board of the analysis file is 4 × 4/);
  await assert.rejects(async () => readAnalysisFile(await text({ ...BOARD, start: emptyBoard(5), komi: 3.5 })),
                       /the analysis file's komi "3\.5" must be from -3 to 3 flats$/);
  assert.equal(readAnalysisFile(await text({ ...BOARD, komi: 5 })).board.komi, 5);
});
