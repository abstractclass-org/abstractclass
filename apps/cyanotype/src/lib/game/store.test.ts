// Checks Cyanotype's part of the player's games (store.ts): a game's id, as the review kept it before the list, covers
// its komi (Hedge School's design 24) and its set-up start, and a game that the review kept before the list is in the
// list. A record that has its result in its `Result` tag alone gives it in the list. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { STORES } from "@abstractclass/storage/db.ts";
import { parseRecord } from "./record.ts";
import { gameId, keepGame, listGames, loadGame } from "./store.ts";

const db = memoryDb(); // the browser's store of games

const MOVES = ["2@-6,-2", "1@0,0", "pass"];

test("a game's id: its moves alone at komi 0, as before, and its komi with them", () => {
  assert.equal(gameId(MOVES), "review-3-b8d5ec7d"); // the id before the komi
  assert.equal(gameId(MOVES, 0), gameId(MOVES));
  assert.notEqual(gameId(MOVES, 300), gameId(MOVES));
  assert.notEqual(gameId(MOVES, 300), gameId(MOVES, -300));
});

test("a game's id covers its set-up start (a practice game from the Analysis board's position), and none keeps the id", () => {
  assert.equal(gameId(MOVES, 0, undefined), "review-3-b8d5ec7d");
  assert.notEqual(gameId(MOVES, 0, "a start"), gameId(MOVES));
  assert.notEqual(gameId(MOVES, 0, "a start"), gameId(MOVES, 0, "another start"));
  assert.notEqual(gameId(MOVES, 300, "a start"), gameId(MOVES, 0, "a start"));
});

test("a game that the review kept before the list (its record and when it came) opens and is in the list", async () => {
  const id = gameId(MOVES), record = '[Blue "Ann"]\n[Red "Ben"]\n\n1. 2@-6,-2 2. 1@0,0 pass *\n';
  db.rows(STORES.games).set(id, { record, added: "2026-11-06T10:00:00.000Z" });
  const listed = await listGames();
  assert.deepEqual(listed.map(g => g.game.id), [id]);
  assert.deepEqual(listed[0].record.moves, MOVES);
  assert.equal((await loadGame(id))?.game.id, id);
});

test("the list gives the result of a record that has it in its Result tag alone, and the game keeps its id", async () => {
  const text = (tag: string, end = "") => `[Blue "Ann"]\n[Result "${tag}"]\n\n1. 2@-6,-2 2. 1@0,0 pass${end}\n`;
  const keep = (record: string) => keepGame(record, parseRecord(record));
  const listed = async () => (await listGames()).map(({ game, record }) => [game.id, game.record, record.result]);
  const id = gameId(MOVES);
  for (const tag of ["b+24", "r+R", "b+F", "0", " b+24 "]) {
    db.rows(STORES.games).clear();
    assert.equal(await keep(text(tag)), id);
    assert.deepEqual(await listed(), [[id, text(tag), tag.trim()]]);
    await keep(text("r+1", " r+1")); // a kept game with a result never changes
    assert.deepEqual(await listed(), [[id, text(tag), tag.trim()]]);
  }
  for (const tag of ["?", "-", "", "unknown"]) {
    db.rows(STORES.games).clear();
    await keep(text(tag));
    assert.deepEqual(await listed(), [[id, text(tag), null]]);
    await keep(text("b+R")); // one with no result takes the same game's record with one
    assert.deepEqual(await listed(), [[id, text("b+R"), "b+R"]]);
  }
});
