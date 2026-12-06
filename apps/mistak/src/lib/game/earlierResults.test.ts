// Checks Mistak's removal of earlier results (earlierResults.ts, as Hedge School's design 20) on the browser's store,
// with the store in memory in place of IndexedDB: an earlier engine's results go, but for those that a stored game's
// review snapshot reads. Every Tak game's results' keys name its start (record.ts, startOf): its size's empty board, or
// the record's TPS. The store's reader gives the removal that start (store.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisKey, lineKeyMoves } from "@abstractclass/analysis/cache.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { STORES } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import lock from "../../../engine.lock.json" with { type: "json" };
import { boardOfRecord } from "./board.ts";
import { removeEarlierResults } from "./earlierResults.ts";
import { parseRecord } from "./record.ts";
import { gameId, type ReviewMark } from "./store.ts";

const db = memoryDb(); // the browser's store, before the first read or write: db.ts opens the store once

test("the removal in the browser's store keeps what each game's review snapshot reads, from a size's empty board and a set-up start", async () => {
  // A game from 6x6's empty board and one from a TPS, each reviewed by an earlier engine whose search was "e1", with
  // the lock's network. Their results' keys name the board's start (board.ts, boardOfRecord).
  const network = (lock as unknown as Manifest).artifacts.find(a => a.kind === "model")!;
  const texts = ['[Size "6"]\n\n1. a1 f6 2. c3 *', '[TPS "x5/x5/x5/x5/x5 2 3"]\n\n3... a1 4. b1 *'];
  const reviewed: ReviewMark = { module: "an earlier build", model: network.sha256, network: network.id, visits: 512,
                                 at: "2026-11-01T00:00:00Z", search: "e1" };
  const keys = (search: string) => texts.flatMap(text => {
    const record = parseRecord(text), start = boardOfRecord(record).start ?? null;
    return lineKeyMoves(record.moves, record.komi, start).map(m => analysisKey(search, network.sha256, m, 512));
  });
  for (const text of texts) {
    const record = parseRecord(text), id = gameId(record.moves, record.komi, boardOfRecord(record).start!);
    db.rows(STORES.games).set(id, { version: 1, id, record: text, added: "2026-11-01T00:00:00Z", reviewed });
  }
  const read = keys("e1"), unread = keys("e0");
  assert.equal(read.filter(k => k.includes("|@x6/x6/x6/x6/x6/x6_1_1")).length, 4, "the empty board's keys name it");
  assert.equal(read.filter(k => k.includes("|@x5/x5/x5/x5/x5_2_3")).length, 3, "the TPS's keys name it");
  for (const key of [...read, ...unread]) db.rows(STORES.analysis).set(key, {});
  await removeEarlierResults("the site's engine files");
  assert.deepEqual([...db.rows(STORES.analysis).keys()].sort(), [...read].sort());
});
