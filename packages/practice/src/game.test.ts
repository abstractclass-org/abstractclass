// Checks a practice game's flow (game.svelte.ts, PracticeGame) on a test game unlike Enclosure (design 29, item 6): its
// moves are words, each player plays one a turn, Blue first, and the game ends after six moves. The bot is a fake that
// answers `genmove` with the test's words. Each site's Practice checks its own game in the browser. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import { settle } from "@abstractclass/analysis/testing/pool.ts";
import type { Player } from "@abstractclass/analysis/game.ts";
import { NotKept } from "@abstractclass/analysis/games.ts";
import { EngineError, type EngineWorker } from "@abstractclass/engine/client.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { PracticeBot, refusal } from "./bot.ts";
import { keptStore, type KeptPractice, type KeptStore, type PracticeRules } from "./practice.ts";
import { practiceSender } from "./send.ts";
import { memorySides, memoryStorage } from "./testing/stores.ts";

const { PracticeGame, keptOrTold } = await import("./game.svelte.ts");

const LENGTH = 6; // the moves of a whole game
interface WordPosition { player: Player; over: boolean; scores: [number, number] }
interface WordMove { player: Player; word: string }

const { storedGame } = practiceSender({ outbox: "words:outbox", stores: false, version: "0.1.0", linksGames: () => false,
                                        keptNumber: () => null, forgetNumber: () => {} });

/** The position after `n` moves: each move is a point for its player. */
const positionAt = (n: number): WordPosition =>
  ({ player: (n % 2) as Player, over: n >= LENGTH, scores: [Math.ceil(n / 2), Math.floor(n / 2)] });

/** The test game: its positions from the move count, and each move's player by its place. */
class WordGame extends PracticeGame<KeptPractice, WordPosition, WordMove, string> {
  kepts: (KeptPractice | null)[]; // each keep, as the site's storage would hold it
  browser: { full: boolean }; // `full`: the site's storage refuses each write, and still forgets the game
  store: () => Promise<string> = async () => "kept-id"; // the site's keep in Your games
  records: string[] = []; // each record that it got: one for a game's end
  problem: string | null = null; // what `startProblem` answers: the site's check of the start
  checkFails: Error | null = null; // the engine's failure in that check, which `startProblem` throws
  rulesFail: Error | null = null; // what the rules throw for the moves kept: their refusal, or the engine's failure
  ruled: () => Promise<void> = async () => {}; // the rules' answer to a move played, or of the player's move: its wait
  constructor(k: KeptPractice, rules: EngineWorker, bot: PracticeBot, store?: KeptStore) {
    const kepts: (KeptPractice | null)[] = [], browser = { full: false };
    super(k, rules, bot, store ?? {
      load: () => kepts.at(-1) ?? null,
      keep: now => { if (!now || !browser.full) kepts.push(now && structuredClone(now)); return !now || !browser.full; },
      sides: memorySides(),
    });
    this.kepts = kepts;
    this.browser = browser;
  }
  get mover(): Player | null { return this.position?.player ?? null; }
  protected get over(): boolean { return !!this.position?.over; }
  protected async startProblem() {
    if (this.checkFails) throw this.checkFails;
    return this.problem;
  }
  protected async prepare() {
    await this.bot.command("words-new-game"); // the bot's part first, as each site's setUpBot
    await this.fromRules();
  }
  protected async fromRules() {
    if (this.rulesFail) throw this.rulesFail;
    this.positions = Array.from({ length: this.kept.moves.length + 1 }, (_, n) => positionAt(n));
    this.played = this.kept.moves.map((word, n) => ({ player: positionAt(n).player, word }));
  }
  protected async add(moves: string[]) {
    const n = moves.length;
    await this.ruled();
    return () => {
      this.played = [...this.played, { player: positionAt(n - 1).player, word: moves[n - 1] }];
      this.positions = [...this.positions, positionAt(n)];
    };
  }
  protected undid() {}
  protected async humanRules() {
    await this.ruled();
    return `${this.kept.moves.length} moves`;
  }
  protected recordResult() { return this.resigned ? "resigned" : this.over ? "over" : "*"; }
  record(k: KeptPractice = this.kept) { return `${k.name}: ${this.played.map(m => m.word).join(" ")} ${this.recordResult()}`; }
  protected keepRecord(record: string) {
    this.records.push(record);
    return this.store();
  }
  protected storedGame = storedGame;
}

/** A bot that answers `genmove` with `words`, in order, and each other command with nothing. With `hold`, a `genmove`
 *  waits until the test calls `release`. With `late`, a `genmove` answers after the bot's worker has ended too: its
 *  reply was on its way. */
function fakeBot(words: string[], hold = false, late = false) {
  const lines: string[] = [];
  let release = () => {}, terminated = false;
  const bot = {
    mode: "single", lines, release: () => release(),
    get terminated() { return terminated; },
    async command(line: string) {
      lines.push(line);
      if (!line.startsWith("genmove")) return "";
      if (hold) await new Promise<void>(r => (release = r));
      if (terminated && !late) throw new Error("the bot's worker has ended");
      const word = words.shift();
      if (!word) throw new Error("the bot has no move");
      return word;
    },
    terminate() { terminated = true; },
  };
  return bot;
}

const kept = (human: Player, more: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: { network: "test", visits: 1, variety: "low" }, human, name: "", seed: 1, moves: [], builds: [],
  started: "2026-11-11T00:00:00.000Z", ...more,
});
const gameOf = (k: KeptPractice, bot: ReturnType<typeof fakeBot>) => new WordGame(k, null!, bot as unknown as PracticeBot);

test("a whole game: the bot plays its turns, the player plays theirs, and the rules end the game", async () => {
  const bot = fakeBot(["b1", "b2", "b3"]), game = gameOf(kept(1), bot);
  await game.start();
  assert.equal(game.status, "human");
  assert.equal(game.rules, "1 moves"); // the player's rules, after the bot's first move
  for (const word of ["r1", "r2", "r3"]) await game.play(word);
  assert.equal(game.status, "over");
  assert.deepEqual(game.played.map(m => m.word), ["b1", "r1", "b2", "r2", "b3", "r3"]);
  assert.deepEqual(bot.lines.filter(l => l.startsWith("play")), ["play w r1", "play w r2", "play w r3"]);
  assert.equal(game.kept.botTurns, 3);
  assert.equal(game.rules, null);
  assert.equal(game.thinkingSince, null);
  assert.equal(typeof game.lastTurnMs, "number");
  assert.deepEqual(game.records, [": b1 r1 b2 r2 b3 r3 over"]); // one end, by the rules
  assert.equal(game.kepts.at(-1), null); // no longer the game in progress
  assert.equal(bot.terminated, true);
});

test("a takeback undoes the player's last turn and the bot's turn after it, and stops at the moves brought", async () => {
  const bot = fakeBot(["b2", "b3"]), game = gameOf(kept(1, { moves: ["b1", "r1"], brought: 2 }), bot);
  await game.start();
  assert.equal(game.canTakeBack, false); // the moves brought are the game's start
  await game.play("r2");
  assert.deepEqual(game.played.map(m => m.word), ["b1", "r1", "b2", "r2", "b3"]);
  assert.equal(game.canTakeBack, true);
  await game.takeback();
  assert.deepEqual(bot.lines.filter(l => l === "undo"), ["undo", "undo"]);
  assert.deepEqual(game.kept.moves, ["b1", "r1", "b2"]);
  assert.deepEqual(game.played.map(m => m.word), ["b1", "r1", "b2"]);
  assert.equal(game.positions.length, 4);
  assert.equal(game.kept.takebacks, 1);
  assert.equal(game.status, "human");
  assert.deepEqual(game.kepts.at(-1)?.moves, ["b1", "r1", "b2"]);
  assert.equal(game.canTakeBack, false);
});

test("Resign while the bot searches: the bot wins, its worker ends, and its search does not stop the game", async () => {
  const bot = fakeBot(["b1"], true), game = gameOf(kept(1), bot);
  const starting = game.start();
  await new Promise(r => setTimeout(r));
  assert.equal(game.status, "bot");
  assert.notEqual(game.thinkingSince, null);
  await game.resign();
  bot.release();
  await starting;
  assert.equal(game.status, "over");
  assert.equal(game.resigned, true);
  assert.equal(game.error, "");
  assert.deepEqual(game.records, [":  resigned"]); // one end, with no move
  assert.equal(game.kepts.at(-1), null);
});

test("a move that the bot gives after Resign is not kept: the game has ended", async () => {
  const bot = fakeBot(["b1"], true, true), game = gameOf(kept(1), bot);
  const starting = game.start();
  await new Promise(r => setTimeout(r));
  await game.resign();
  bot.release();
  await starting;
  assert.deepEqual([game.status, game.error], ["over", ""]);
  assert.deepEqual(game.kept.moves, []);
  assert.deepEqual(game.played, []);
  assert.equal(game.kepts.at(-1), null);
});

test("the rules of the player's move stay through the bot's turn, until the player's next turn", async () => {
  const bot = fakeBot(["r1"], true), game = gameOf(kept(0), bot);
  await game.start();
  assert.deepEqual([game.status, game.rules], ["human", "0 moves"]);
  const playing = game.play("b1");
  await new Promise(r => setTimeout(r));
  assert.deepEqual([game.status, game.rules], ["bot", "0 moves"]); // a site's page gives its input no rules now
  bot.release();
  await playing;
  assert.deepEqual([game.status, game.rules], ["human", "2 moves"]);
});

test("Abort ends the game at any time, and answers the site's id of the game", async () => {
  const bot = fakeBot(["b1"]), game = gameOf(kept(1), bot);
  await game.start();
  assert.equal(await game.abort(), "kept-id");
  assert.equal(bot.terminated, true);
  assert.deepEqual(game.records, [": b1 *"]); // an aborted game has no result
  assert.equal(game.kepts.at(-1), null);
});

/** The test game with its rules in the bot's place, which notes what the page hears of a game that is not kept. */
class KeptWordGame extends WordGame {
  told: NotKept[] = []; // what the page heard (onNotKept)
  constructor(k: KeptPractice, bot: ReturnType<typeof fakeBot>) {
    super(k, null!, bot as unknown as PracticeBot);
    this.onNotKept = why => this.told.push(why);
  }
}

test("Your games gets the game's record, and the site's store the same with no name: the result of each end", async () => {
  for (const [end, result, outcome] of [["resign", "resigned", "resigned"], ["abort", "*", "aborted"]] as const) {
    const game = new KeptWordGame(kept(1, { name: "Ada" }), fakeBot(["b1"]));
    await game.start();
    await game[end]();
    const words = game.played.map(m => m.word).join(" ");
    assert.deepEqual(game.records, [`Ada: ${words} ${result}`], end);
    const stored = game.stored(outcome, "a number")!;
    assert.deepEqual([stored.record, stored.result, stored.outcome, stored.browser], [`: ${words} ${result}`, result, outcome, "a number"]);
    assert.equal(game.kept.name, "Ada"); // the game in this browser keeps its name
  }
});

test("Abort before any move keeps nothing in Your games, and gives the site nothing", async () => {
  const game = new KeptWordGame(kept(0, { human: 0 }), fakeBot([]));
  await game.start();
  assert.equal(await game.abort(), null);
  assert.deepEqual([game.records, game.savedId, game.stored("aborted", null)], [[], null, null]);
});

test("a game's end goes into Your games: the game has its id, and the page hears nothing", async () => {
  const game = new KeptWordGame(kept(1), fakeBot(["b1"]));
  await game.start();
  await game.resign();
  assert.equal(game.savedId, "kept-id");
  assert.deepEqual(game.told, []);
});

test("a game that the browser did not keep has no id, at its end and at Abort, and the page hears why", async () => {
  for (const end of ["resign", "abort"] as const) {
    const game = new KeptWordGame(kept(1), fakeBot(["b1"]));
    game.store = async () => { throw new NotKept("full"); };
    await game.start();
    if (end === "resign") await game.resign();
    else assert.equal(await game.abort(), null);
    assert.equal(game.savedId, null);
    assert.deepEqual(game.told.map(why => why.storeFailure), ["full"]);
  }
});

test("a game that the tab's memory holds after a fault has its id, at its end and at Abort, and the page hears why",
     async () => {
  for (const end of ["resign", "abort"] as const) {
    const game = new KeptWordGame(kept(1), fakeBot(["b1"]));
    game.store = async () => { throw new NotKept("blocked", "held-id"); };
    await game.start();
    if (end === "resign") await game.resign();
    else assert.equal(await game.abort(), "held-id");
    assert.equal(game.savedId, "held-id"); // its review opens: "Review the game"
    assert.deepEqual(game.told.map(why => why.storeFailure), ["blocked"]);
  }
});

test("a game's end clears the game in progress only when that is still the game that ended", async () => {
  const other = kept(0, { id: "new", started: "2026-11-11T01:00:00.000Z" }); // a new game, or another tab's
  for (const end of ["rules", "resign", "abort"] as const) {
    for (const now of ["the same", "another game", "played on", "taken back"] as const) {
      const game = new KeptWordGame(kept(1), fakeBot(["b1", "b2", "b3"])), what = `${end}, ${now}`;
      let saved = () => {};
      game.store = () => new Promise(r => { saved = () => r("kept-id"); });
      await game.start();
      for (const word of end === "rules" ? ["r1", "r2"] : []) await game.play(word);
      const ending = end === "rules" ? game.play("r3") : end === "resign" ? game.resign() : game.abort();
      await new Promise(r => setTimeout(r));
      const last = game.kepts.at(-1)!;
      assert.deepEqual(last.moves, game.kept.moves, what); // in progress until it is in Your games
      const kepts = {
        "the same": last, "another game": other, "played on": { ...last, moves: [...last.moves, "x"] },
        "taken back": { ...last, moves: last.moves.slice(0, -1), undone: [{ at: last.moves.length, undone: last.moves.slice(-1) }] },
      };
      game.kepts.push(kepts[now]);
      saved();
      await ending;
      assert.deepEqual(game.kepts.at(-1), now === "the same" ? null : kepts[now], what);
    }
  }
});

test("a game's end clears the copy of it that stayed behind, as the browser refused the later writes", async () => {
  const brought = kept(1, { moves: ["b1", "r1"], brought: 2 });
  for (const [refused, moves] of [["start", ["b1", "r1"]], ["takeback", ["b1", "r1", "b2", "r2", "b3"]]] as const) {
    const game = new KeptWordGame(brought, fakeBot(["b2", "b3", "b4"]));
    game.kepts.push(brought); // as the page keeps a new game, before its start
    game.browser.full = refused === "start";
    await game.start();
    await game.play("r2");
    game.browser.full = true;
    await game.takeback();
    await game.play("r3");
    assert.deepEqual(game.kepts.at(-1)?.moves, moves, refused);
    await game.resign();
    assert.equal(game.kepts.at(-1), null, refused);
  }
});

test("Abort of a game that the browser keeps with no id yet, as its bot did not start, clears it", async () => {
  const k = kept(0, { moves: ["b1", "r1"] });
  const game = new WordGame(k, null!, PracticeBot.failed("words", new Error("the engine worker failed: no message")));
  game.kepts.push(k); // as the page keeps a new game, before its start gives it an id
  await game.start();
  await game.abort();
  assert.equal(game.kepts.at(-1), null);
});

/** Holds the answer number `nth` from now: `ask` is each answer's wait, and `release` gives the answer held. */
function holdAnswer(nth: number) {
  let release = () => {};
  const ask = async () => { if (--nth === 0) await new Promise<void>(r => (release = r)); };
  return { ask, release: () => release() };
}

// Each answer that a turn waits for, by its number in the turn: the player's move r1 gets the first two of the rules,
// around the bot's search, and the third gives the rules of the next move.
const MOMENTS = [
  ["the rules of the player's move", "rules", 1, "play"], ["the rules of the bot's move", "rules", 2, "play"],
  ["the rules of the player's next move", "rules", 3, "play"], ["the rules after a takeback", "rules", 1, "takeback"],
  ["the bot's answer to the player's move", "bot", 1, "play"], ["the bot's move", "bot", 2, "play"],
  ["the bot's first undo", "bot", 1, "takeback"], ["the bot's last undo", "bot", 2, "takeback"],
] as const;

for (const end of ["resign", "abort"] as const) {
  for (const [moment, from, nth, step] of MOMENTS) {
    test(`${end} during ${moment}: nothing after it changes the status, the rules or the browser's copy`, async () => {
      const bot = fakeBot(["b1", "b2", "b3"], false, true), game = new KeptWordGame(kept(1), bot);
      let saves = 0;
      const reported: unknown[] = [];
      game.store = async () => { saves++; return "kept-id"; };
      game.onFail = e => reported.push(e);
      await game.start();
      if (step === "takeback") await game.play("r1");
      const { ask, release } = holdAnswer(nth), command = bot.command;
      if (from === "rules") game.ruled = ask;
      else bot.command = async line => { const answer = await command(line); await ask(); return answer; };
      const going = step === "play" ? game.play("r1") : game.takeback();
      await settle();
      assert.ok(game.status === "playing" || game.status === "bot"); // the answer is held
      await game[end]();
      const now = () =>
        ({ status: game.status, rules: game.rules, moves: [...game.kept.moves], writes: game.kepts.length });
      const ended = now();
      if (end === "resign") assert.deepEqual([ended.status, ended.rules], ["over", null]);
      assert.equal(game.kepts.at(-1), null);
      release();
      await going;
      assert.deepEqual(now(), ended);
      assert.deepEqual([saves, reported, game.error], [1, [], ""]); // one end, and no report
    });
  }
}

test("Resign while the rules answer the move that ends the game: one end, the resignation", async () => {
  const game = gameOf(kept(1), fakeBot(["b1", "b2", "b3"]));
  await game.start();
  for (const word of ["r1", "r2"]) await game.play(word);
  const { ask, release } = holdAnswer(1);
  game.ruled = ask;
  const going = game.play("r3");
  await settle();
  await game.resign();
  const writes = game.kepts.length;
  release();
  await going;
  assert.deepEqual([game.status, game.resigned, game.kepts.length], ["over", true, writes]);
  assert.deepEqual(game.records, [": b1 r1 b2 r2 b3 resigned"]);
});

test("a move whose answer the end did not wait for counts nowhere, and the browser keeps it while the game goes on", async () => {
  for (const what of ["resign", "abort", "leave", "fail"] as const) {
    const game = new KeptWordGame(kept(1), fakeBot(["b1", "b2"]));
    await game.start();
    let answer = (_why?: Error) => {};
    game.ruled = () => new Promise((r, no) => { answer = why => (why ? no(why) : r()); });
    const going = game.play("r1");
    await settle();
    const all = () => [game.kept.moves, game.kept.ms?.length, game.played.map(m => m.word)];
    assert.deepEqual(game.kepts.at(-1)?.moves, ["b1", "r1"]); // a load of the page goes on from the move
    assert.equal(game.kepts.at(-1)?.ms?.length, 2);
    assert.deepEqual(all(), [["b1"], 1, ["b1"]], what);
    if (what === "leave") game.end(); // the visitor leaves the page: the game goes on at the next visit
    else if (what !== "fail") await game[what]();
    answer(what === "fail" ? new Error("RuntimeError: unreachable") : undefined);
    await going;
    assert.deepEqual(all(), [["b1"], 1, ["b1"]], what);
    if (what === "fail") {
      assert.deepEqual([game.status, game.kepts.at(-1)?.moves], ["failed", ["b1", "r1"]]);
      await game.abort(); // the way out: the game in progress goes, with the move that it holds
    }
    assert.deepEqual(game.kepts.at(-1)?.moves, what === "leave" ? ["b1", "r1"] : undefined, what);
  }
});

test("while the end of a game that lost its last move is saved, the browser's copy has no such move, and another tab's stays",
     async () => {
  for (const other of [null, kept(0, { id: "new", started: "2026-11-11T01:00:00.000Z" })]) {
    const game = new KeptWordGame(kept(1), fakeBot(["b1"])), { ask, release } = holdAnswer(1);
    let saved = () => {};
    game.store = () => new Promise(r => { saved = () => r("kept-id"); });
    await game.start();
    game.ruled = ask;
    const going = game.play("r1");
    await settle();
    if (other) game.kepts.push(other); // another tab started a game meanwhile
    const ending = game.resign();
    await settle();
    assert.deepEqual(game.kepts.at(-1)?.moves, other ? [] : ["b1"]);
    saved();
    release();
    await Promise.all([ending, going]);
    assert.deepEqual(game.kepts.at(-1), other);
  }
});

test("an error of the site's own code in the save of a game's end is reported once, and the game has ended", async () => {
  for (const end of ["rules", "resign", "abort"] as const) {
    const game = new KeptWordGame(kept(1), fakeBot(["b1", "b2", "b3"])), fault = new TypeError("a fault");
    const reported: unknown[] = [];
    game.onFail = e => reported.push(e);
    game.store = async () => { throw fault; };
    await game.start();
    if (end === "resign") await game.resign();
    else if (end === "abort") assert.equal(await game.abort(), null);
    else for (const word of ["r1", "r2", "r3"]) await game.play(word);
    await game.ending; // the next game waits for it (PracticePage's lastSaved)
    assert.deepEqual([reported, game.error, game.savedId], [[fault], "", null], end);
    assert.equal(game.status, end === "abort" ? "human" : "over"); // an Abort leaves the status as it is
    assert.deepEqual(game.kepts.at(-1)?.moves, game.kept.moves); // nothing else holds the game: the browser keeps it
  }
});

test("Resign confirmed while an Abort is still being saved does nothing: the game has ended once", async () => {
  const game = new KeptWordGame(kept(1), fakeBot(["b1"]));
  const saves: (() => void)[] = [];
  game.store = () => new Promise(r => { saves.push(() => r("kept-id")); });
  await game.start();
  const aborting = game.abort(), resigning = game.resign();
  for (const save of saves) save();
  assert.equal(await aborting, "kept-id");
  await resigning;
  assert.deepEqual([saves.length, game.resigned, game.status], [1, false, "human"]);
});

test("a game that ends as it starts is not written back as the game in progress", async () => {
  const game = gameOf(kept(0), fakeBot([])), { ask, release } = holdAnswer(1);
  Object.assign(game, { fromRules: ask }); // the last answer of the start, after which the bot gets nothing
  const starting = game.start();
  await settle();
  await game.abort();
  const writes = game.kepts.length;
  release();
  await starting;
  assert.deepEqual([game.status, game.rules, game.kepts.length], ["starting", null, writes]);
});

test("keptOrTold: the keep's answer, or why for a game not kept and the id that the tab holds. Another error goes on", async () => {
  const told: NotKept[] = [];
  assert.equal(await keptOrTold(async () => "id", why => told.push(why)), "id");
  assert.equal(await keptOrTold(async () => { throw new NotKept("blocked"); }, why => told.push(why)), null);
  assert.equal(await keptOrTold(async () => { throw new NotKept("blocked", "held"); }, why => told.push(why)), "held");
  assert.deepEqual(told.map(why => why.storeFailure), ["blocked", "blocked"]);
  await assert.rejects(keptOrTold(async () => { throw new Error("no rules"); }, why => told.push(why)), /no rules/);
  assert.equal(told.length, 2);
});

test("a bot that refuses stops the game with its message", async () => {
  const game = gameOf(kept(1), fakeBot([]));
  await game.start();
  assert.equal(game.status, "failed");
  assert.equal(game.error, "the bot has no move");
  assert.equal(game.thinkingSince, null);
  await game.play("r1"); // nothing moves after it
  assert.deepEqual(game.played, []);
});

test("a bot that started in no form stops the game's start with its error, reported once, and Abort ends the game", async () => {
  const game = new WordGame(kept(1), null!, PracticeBot.failed("words", new Error("the engine worker failed: no message")));
  const reported: unknown[] = [];
  game.onFail = e => reported.push(e);
  await game.start();
  assert.equal(game.status, "failed");
  assert.equal(game.error, "the engine worker failed: no message");
  assert.equal(game.mode, null); // it runs in no form
  assert.equal(reported.length, 1);
  assert.equal(await game.abort(), null); // the way out, as after a later failure: with no move, nothing to keep
  assert.deepEqual([game.unsaved, reported.length], [false, 1]); // the Abort did not fail
});

test("a game kept with moves, whose bot started in no form, keeps its moves from the rules and names no form", async () => {
  const k = kept(0, { moves: ["b1", "r1"], form: "gpu" });
  const game = new WordGame(k, null!, PracticeBot.failed("words", new Error("the engine worker failed: no message")));
  await game.start();
  assert.equal(game.status, "failed");
  assert.deepEqual(game.played.map(m => m.word), ["b1", "r1"]);
  assert.equal(game.positions.length, 3);
  assert.equal(game.kept.form, null); // the stored game names no form (Hedge School's design 25)
  assert.deepEqual(game.kepts, []); // the game in progress stays as the browser keeps it, for a new load of the page
  assert.equal(await game.abort(), "kept-id"); // Abort keeps its moves in Your games
  assert.deepEqual(game.records, [": b1 r1 *"]);
  assert.equal(game.stored("aborted", null)?.record, ": b1 r1 *"); // and the site gets them
});

test("a start that the site's check refuses stops the game before the bot gets it, as the bot's refusal, with no report", async () => {
  const bot = fakeBot(["b1"]), game = gameOf(kept(1, { start: "a set-up start", moves: ["b1", "r1"] }), bot);
  game.problem = "no game can reach its start.";
  const reported: unknown[] = [];
  game.onFail = e => reported.push(e);
  await game.start();
  assert.equal(game.status, "failed");
  assert.equal(game.stop, "refused"); // the site's words for a start that the bot refuses (practice.ts, stoppedLine)
  assert.equal(game.error, "no game can reach its start.");
  assert.deepEqual(reported, []); // the fault is in the game kept, not in the engine or the site
  assert.deepEqual(bot.lines, []); // the bot got nothing
  assert.deepEqual(game.played.map(m => m.word), ["b1", "r1"]); // from the rules alone: Abort keeps them
  assert.equal(await game.abort(), "kept-id");
});

test("an engine that fails in the check of a kept start stops the game with one report, and keeps the moves", async () => {
  const bot = fakeBot(["b1"]), game = gameOf(kept(1, { start: "a set-up start", moves: ["b1", "r1"] }), bot);
  const failed = (game.checkFails = new EngineFailed("error", new Error("RuntimeError: unreachable")));
  const reported: unknown[] = [];
  game.onFail = e => reported.push(e);
  await game.start();
  assert.deepEqual([game.status, game.stop], ["failed", "page"]); // the page's rules engine failed (PracticeStop)
  assert.deepEqual(reported, [failed]);
  assert.deepEqual(bot.lines, []);
  assert.deepEqual(game.played.map(m => m.word), ["b1", "r1"]);
});

test("a start that the site's check takes and the bot refuses sends the report: the bot is at fault", async () => {
  const bot = fakeBot([]), refused = refusal("the bot refuses it"), reported: unknown[] = [];
  bot.command = async () => { throw refused; };
  const game = gameOf(kept(1, { start: "a set-up start" }), bot);
  game.onFail = e => reported.push(e);
  await game.start();
  assert.equal(game.stop, "refused");
  assert.deepEqual(reported, [refused]);
});

test("moves kept that the rules refuse send no report, and a failure of the engine at them sends one", async () => {
  const refused = new EngineError({ id: "g", error: "illegal move", field: "moves" });
  const trap = new Error("RuntimeError: unreachable");
  const reports = async (why: Error, moves: string[]) => {
    const game = gameOf(kept(1, { moves }), fakeBot([])), reported: unknown[] = [];
    game.rulesFail = why;
    game.onFail = e => reported.push(e);
    await game.start();
    assert.deepEqual([game.status, game.stop, game.played], ["failed", "page", []]);
    return reported;
  };
  assert.deepEqual(await reports(refused, ["b1", "r1"]), []); // the fault is in the game kept
  assert.deepEqual(await reports(trap, ["b1", "r1"]), [trap]);
  assert.deepEqual(await reports(refused, []), [refused]); // a new game: nothing kept is at fault
});

test("a size's empty board is a standard start: the check of a set-up start does not run on it", async () => {
  const sizes = [{ name: "3x3", start: "... 1" }, { name: "4x4", start: ".... 1" }];
  const started = async (start: string, rules?: PracticeRules) => {
    const game = gameOf(kept(0, { start }), fakeBot([]));
    game.problem = "no game reaches this position";
    await game.start(rules);
    return game.status;
  };
  assert.equal(await started(".... 1", { sizes }), "human");
  assert.equal(await started("a... 2", { sizes }), "failed");
  assert.equal(await started(".... 1"), "failed"); // a game with no sizes checks each start that it keeps
});

/** Two tabs of one browser: each plays its own game, of the moves given, over one store. `same`: one game, open in both. */
async function twoTabs(first: string[], second: string[], same = false) {
  globalThis.localStorage = memoryStorage() as unknown as Storage;
  const store = keptStore("test:game"), words = ["b1", "b2", "b3"];
  const tab = async (run: string, moves: string[], started: string) => {
    const game = new WordGame(kept(0, { run, moves, started }), null!, fakeBot([...words]) as unknown as PracticeBot, store);
    await game.start();
    return game;
  };
  const a = await tab("a", first, "2026-12-25T00:00:00.000Z"), b = await tab("b", second, `2026-12-25T0${same ? 0 : 1}:00:00.000Z`);
  return { store, a, b, held: () => ({ place: store.load()?.run, sides: store.sides.all().map(k => [k.run, k.moves]) }) };
}

test("two tabs with a game each: the game played last is in progress, and the other has a side copy", async () => {
  const { a, b, held } = await twoTabs([], []);
  await b.play("r1");
  assert.deepEqual(held(), { place: "b", sides: [] }); // the first tab's game had no move
  await a.play("r1");
  assert.deepEqual(held(), { place: "a", sides: [["b", ["r1", "b1"]]] });
  await b.takeback(); // a takeback is a write too
  assert.deepEqual(held(), { place: "b", sides: [["a", ["r1", "b1"]]] });
});

test("a game that starts while another tab plays leaves the browser that tab's game", async () => {
  const { held } = await twoTabs(["r1", "b1"], ["r1", "b1"]);
  assert.deepEqual(held(), { place: "a", sides: [] });
});

test("one game in two tabs that went different ways: the end of one leaves the other's, in its place or beside it", async () => {
  for (const [first, left] of [["a", { place: "b", sides: [] }], ["b", { place: undefined, sides: [["a", ["r1", "b1"]]] }]] as const) {
    const { a, b, held } = await twoTabs([], [], true);
    await a.play("r1");
    await b.play("r2");
    assert.deepEqual(held(), { place: "b", sides: [["a", ["r1", "b1"]]] });
    await (first === "a" ? a : b).resign();
    assert.deepEqual(held(), left, `${first} ends`);
  }
});

test("a game that ends before the rules answer its move, while another tab's game has the place: no side copy stays", async () => {
  const { a, b, held } = await twoTabs([], []);
  await b.play("r1");
  a.ruled = () => new Promise(() => {}); // the rules do not answer
  void a.play("r1");
  await settle();
  await b.takeback();
  assert.deepEqual(held(), { place: "b", sides: [["a", ["r1"]]] }); // with the move, which the game does not have
  await a.resign();
  assert.deepEqual(held(), { place: "b", sides: [] });
});

for (const end of ["resign", "abort"] as const)
  test(`a game's end (${end}) leaves another tab's game in progress, and takes its own side copy away`, async () => {
    const { a, b, held } = await twoTabs([], []);
    await a.play("r1");
    await b.play("r1");
    assert.deepEqual(held(), { place: "b", sides: [["a", ["r1", "b1"]]] });
    await a[end]();
    assert.deepEqual(held(), { place: "b", sides: [] });
    await b[end]();
    assert.deepEqual(held(), { place: undefined, sides: [] });
  });
