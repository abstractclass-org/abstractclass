// For each site's engine test of its practice game (its src/lib/practice/game.engine.test.ts): a game that Resign or
// Abort ends while the rules' answer to its last move is held. That move does not count, as the board does not show it
// yet: the game in Your games, the game sent to the site and the board all end at the move before it. The rules are the
// site's engine in Node, and the bot is a stand-in that plays the test's moves.
import assert from "node:assert/strict";
import type { EngineWorker } from "@abstractclass/engine/client.ts";
import type { EngineTest } from "@abstractclass/engine/testing/engineTests.ts";
import type { PracticeBot } from "../bot.ts";
import type { PracticeGame } from "../game.svelte.ts";
import type { KeptPractice, KeptStore, PracticeOutcome } from "../practice.ts";
import type { StoredPractice } from "../stored.ts";

type Rules = Pick<EngineWorker, "describe" | "describeGame">;
type SiteGame<K extends KeptPractice> = PracticeGame<K, unknown, { player: 0 | 1 }, unknown> & {
  stored(outcome: PracticeOutcome, browser: string | null): StoredPractice<string> | null;
};

/** A site's part: its game (`create`, as its page's), a kept game on the player's turn, the player's next move and the
 *  bot's answer to it, the record of a game in Your games by its id, and the count of a record's moves (stored.ts). */
export interface EndCase<K extends KeptPractice> {
  create(kept: K, rules: EngineWorker, bot: PracticeBot, store: KeptStore<K>): SiteGame<K>;
  rules: Rules;
  kept: K;
  next: readonly [string, string];
  saved(id: string): Promise<string | undefined>;
  recordMoves(record: string): number;
}

/** A site's tests, by its `engineTest`: each end, at a move of each side. `site` gives each test a new case. */
export function endDuringAnswerTests<K extends KeptPractice>(engineTest: EngineTest, site: () => EndCase<K>): void {
  for (const end of ["resign", "abort"] as const) for (const whose of ["player", "bot"] as const)
    void engineTest(`${end} during the rules' answer to a move of the ${whose}: no record has it`,
                    () => checkEnd(site(), end, whose));
}

/** Ends the game by `end` while the rules' answer to a move of `whose` is held, then lets the answer come. */
async function checkEnd<K extends KeptPractice>(site: EndCase<K>, end: "resign" | "abort",
                                                whose: "player" | "bot"): Promise<void> {
  const [move, reply] = site.next, line = [...site.kept.moves, move, ...(whose === "bot" ? [reply] : [])];
  const answered = line.slice(0, -1); // the moves that the rules have answered at the end
  let ask = () => {}, release = () => {};
  const asked = new Promise<void>(r => (ask = r)), held = new Promise<void>(r => (release = r));
  const rules: Rules = {
    describe: site.rules.describe,
    describeGame: async (q, from) => {
      if (q.moves?.length === line.length) { ask(); await held; }
      return site.rules.describeGame(q, from);
    },
  };
  const bot = {
    mode: "single", terminate() {},
    command: async (command: string) =>
      command.endsWith("-bot-info") ? '{"build":"test"}' : command.startsWith("genmove") ? reply : "",
  };
  let browser: K | null = structuredClone(site.kept); // the game in progress, as the browser holds it
  const store: KeptStore<K> = { load: () => browser, keep: k => { browser = k && structuredClone(k); } };
  const game = site.create(site.kept, rules as EngineWorker, bot as unknown as PracticeBot, store);
  await game.start();
  assert.equal(game.status, "human", game.error);
  const playing = game.play(move);
  await asked;
  assert.deepEqual(store.load()?.moves, line); // a load of the page now goes on from the move

  // As the page does: Abort sends the game to the site before it ends, and Resign once it has ended
  const aborted = end === "abort" ? game.stored("aborted", null) : null;
  const ending = end === "abort" ? game.abort() : game.resign();
  const sent = aborted ?? game.stored("resigned", null);
  await ending;
  const saved = await site.saved(game.savedId!);
  assert.ok(saved, "the game is in Your games");
  assert.equal(site.recordMoves(saved), answered.length, saved);
  assert.equal(site.recordMoves(sent!.record), answered.length, sent!.record);
  assert.equal(sent!.ms.length, answered.length); // a time for each move
  assert.equal(store.load(), null); // no longer the game in progress

  release();
  await playing;
  assert.deepEqual([game.positions.length, game.played.length], [answered.length + 1, answered.length]); // the board
  assert.equal(store.load(), null);
}
