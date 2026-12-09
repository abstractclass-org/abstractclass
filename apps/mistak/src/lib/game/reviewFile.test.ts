// Checks Mistak's review file (reviewFile.ts) of a game from a set-up start (a record with a TPS tag) and of a game
// from its size's empty board: its export holds every result of the game, keyed by its start (record.ts, startOf), and
// its load in another browser keeps the game and those results. The store in memory stands in for IndexedDB. The
// engine's check is the test's own. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisKey, keyMoves, lineKeyMoves } from "@abstractclass/analysis/cache.ts";
import { STORES, dbGet, dbPutMany } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import type { Checked } from "../review/recordCheck.ts";
import { parseRecord, startOf } from "./record.ts";
import { mistakFiles } from "./reviewFile.ts";
import { loadGame, saveGame } from "./store.ts";

const db = memoryDb(); // this browser's store

/** A check that accepts every record: no move flattens a wall. */
const accepts = async (r: { moves: string[] }): Promise<Checked> =>
  ({ problem: null, flattens: r.moves.map(() => false), outcome: null });
const files = mistakFiles(accepts);

const SET_UP = "x5/x5/x2,1,x2/x5/x5 2 4";
const TPS_RECORD = `[Blue "Ann"]\n[Red "Bo"]\n[Size "5"]\n[TPS "${SET_UP}"]\n\n4... a1 5. b1 c1 *\n`;
const EMPTY_RECORD = '[Blue "Ann"]\n[Red "Bo"]\n[Size "5"]\n\n1. a1 e5 2. c3 *\n';
/** The key of a result at a position, by its moves part (cache.ts, keyMoves). */
const key = (moves: string[]) => analysisKey("s1", "ab12", moves, 512);
/** Empties this browser's games and results. */
const clear = () => { db.rows(STORES.games).clear(); db.rows(STORES.analysis).clear(); };

for (const [name, record] of [["a set-up start (a TPS tag)", TPS_RECORD], ["its size's empty board", EMPTY_RECORD]]) {
  test(`a game from ${name} exports every result, keyed by its start, and loads back with them`, async () => {
    clear();
    const parsed = parseRecord(record), start = startOf(parsed.tags), moves = parsed.moves;
    const ours = lineKeyMoves(moves, 0, start).map(key); // the start and after each move
    const other = key(keyMoves(start === SET_UP ? startOf({ Size: "5" }) : SET_UP, moves.slice(0, 1))); // another start's
    await dbPutMany(STORES.analysis, [...ours, other].map(k => [k, { blueWin: 0.5 }]));
    const { id } = await saveGame(record, parsed);
    assert.equal((await loadGame(id))?.start, start);

    const file = await files.exportReview(id, "abc1234", null);
    assert.deepEqual(file.analyses.map(([k]) => k).sort(), [...ours].sort());
    assert.deepEqual(files.build(record, null, [...file.analyses, [other, {}]], "abc1234").analyses, file.analyses);

    clear(); // another browser
    const loaded = await files.load(JSON.stringify(file), null);
    assert.equal(loaded.id, id);
    for (const k of ours) assert.deepEqual(await dbGet(STORES.analysis, k), { blueWin: 0.5 });
    assert.deepEqual((await files.exportReview(id, "abc1234", null)).analyses, file.analyses);
  });
}
