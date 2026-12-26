// Checks the stored practice game (stored.ts) as the browser writes it (send.ts) and the server checks it, on a test
// game unlike Enclosure (design 29, item 6): its moves are words, its players are White and Black, and its komi is in
// halves, with a range for each size that the record's tag names. Each site's stored.test.ts checks its own game, and
// its Function by the cases of testing/storedFunction.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BotMode } from "./botMessages.ts";
import { MAX_KOMI as CARD_MAX_KOMI, type KeptPractice } from "./practice.ts";
import { practiceSender } from "./send.ts";
import { MAX_KOMI, storedProblem, type StoredPractice, type StoredRules } from "./stored.ts";

const site = {
  outbox: "test:outbox", stores: false, version: "abc1234", linksGames: () => false, keptNumber: () => null, forgetNumber() {},
};
const WORDS: StoredRules = { move: /^[a-z]+$/, recordMoves: record => record.split(" ").length };
const SIZED: StoredRules<"white" | "black"> = {
  ...WORDS, sides: ["white", "black"],
  komi: (komi, record) => Number.isInteger(komi * 2) && Math.abs(komi) <= (record.includes('[Size "4"]') ? 2 : 1),
};
const kept = (more: Partial<KeptPractice<BotMode>> = {}): KeptPractice<BotMode> => ({
  version: 1, bot: { network: "new", visits: 16, variety: "low" }, human: 0, name: "Ada", seed: 7, moves: ["north", "east"],
  builds: ["b1"], started: "2026-12-11T00:00:00Z", id: "0b6a2c1e-5f3d-4a8b-9c7d-1e2f3a4b5c6d", form: "cpu", ms: [900, 40], ...more,
});

test("a game is valid as the browser sends it, and each field is checked", () => {
  const sent = practiceSender(site).storedGame(kept({ undone: [{ at: 2, undone: ["west", "pass"] }] }), "north east", "b+12.5", "won", null)!;
  const game = (over: Partial<Record<keyof StoredPractice, unknown>> = {}) => ({ ...sent, ...over });
  assert.equal(storedProblem(game(), WORDS), null);
  assert.equal(storedProblem(game({ browser: "c9d8e7f6-a5b4-4c3d-8e2f-1a0b9c8d7e6f" }), WORDS), null);
  assert.equal(storedProblem(game({ outcome: "set_aside", result: "*" }), WORDS), null); // left for a new start
  assert.equal(storedProblem(game({ id: "1" }), WORDS), "id");
  assert.equal(storedProblem(game({ browser: "not a number" }), WORDS), "browser");
  assert.equal(storedProblem(game({ outcome: "quit" }), WORDS), "outcome");
  assert.equal(storedProblem(game({ takebacks: [{ at: 3, undone: ["west; DROP TABLE"] }] }), WORDS), "takebacks");
  for (const wrong of [{ visits: 0 }, { form: "wasm" }]) assert.equal(storedProblem(game({ bot: { ...sent.bot, ...wrong } }), WORDS), "bot");
  assert.equal(storedProblem(null, WORDS), "not an object");
  // A game with a komi (Hedge School's design 24): a whole number of points within the card's range, and none at 0
  assert.equal(storedProblem(game({ komi: -300 }), WORDS), null);
  for (const komi of [0, 0.5, 3001, "300"]) assert.equal(storedProblem(game({ komi }), WORDS), "komi", String(komi));
  assert.equal(MAX_KOMI, CARD_MAX_KOMI, "the server takes every komi that the card gives");
});

test("a game's own side words: the browser writes them, and the check takes them and no others", () => {
  const { storedGame } = practiceSender({ ...site, rules: SIZED });
  const white = storedGame(kept(), "north east", "1-0", "won", null), black = storedGame(kept({ human: 1 }), "north east", "1-0", "lost", null);
  assert.deepEqual([white?.side, black?.side], ["white", "black"]);
  assert.deepEqual([storedProblem(white, SIZED), storedProblem(black, SIZED)], [null, null]);
  assert.equal(storedProblem(white, WORDS), "side"); // a game with no words of its own has blue and red
  assert.equal(storedProblem({ ...white, side: "blue" }, SIZED), "side");
});

test("a game that gives no side words: blue and red, as written and as checked", () => {
  for (const given of [site, { ...site, rules: WORDS }]) {
    const { storedGame } = practiceSender(given);
    const blue = storedGame(kept(), "north east", "b+1", "won", null), red = storedGame(kept({ human: 1 }), "north east", "b+1", "lost", null);
    assert.deepEqual([blue?.side, red?.side], ["blue", "red"]);
    assert.deepEqual([storedProblem(blue, WORDS), storedProblem(red, WORDS)], [null, null]);
  }
});

test("a game set aside gets a new id: another tab can play it on, and its end goes to the site under its own", () => {
  const { storedGame } = practiceSender(site), k = kept();
  const aside = storedGame(k, "north east", "*", "set_aside", null), ended = storedGame(k, "north east", "*", "aborted", null);
  assert.notEqual(aside?.id, k.id);
  assert.equal(storedProblem(aside, WORDS), null); // the new id is one that the site takes
  assert.equal(ended?.id, k.id);
});

test("a side copy goes to the site under its tab's id (`run`) at each visit, so that the site keeps it once", () => {
  const { storedGame } = practiceSender(site), run = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", side = kept({ run });
  const [first, again] = [1, 2].map(() => storedGame(side, "north east", "*", "set_aside", null));
  assert.deepEqual([first?.id, again?.id, storedProblem(first, WORDS)], [run, run, null]);
  assert.equal(storedGame(side, "north east", "1-0", "won", null)?.id, side.id); // its end is another game to the site
  assert.ok(!JSON.stringify({ ...first, id: "" }).includes(run)); // the site gets it as the id alone
});

test("a game's own check of the komi, with the record that names its size", () => {
  const { storedGame } = practiceSender({ ...site, rules: SIZED });
  const at = (komi: number, size: number) => storedGame(kept({ komi }), `[Size "${size}"] north east`, "1-0", "won", null);
  for (const [komi, size] of [[1.5, 4], [-2, 4], [0.5, 3]]) assert.equal(storedProblem(at(komi, size), SIZED), null, `${komi}`);
  for (const [komi, size] of [[2.5, 4], [1.25, 4], [1.5, 3]]) assert.equal(storedProblem(at(komi, size), SIZED), "komi", `${komi}`);
  for (const komi of [0, "1", null]) assert.equal(storedProblem({ ...at(1, 4), komi }, SIZED), "komi", String(komi));
  assert.equal(storedProblem(at(1.5, 4), { ...SIZED, komi: undefined }), "komi"); // without it: whole points
});
