// Checks what becomes of the game in progress when the settings card starts a new one, or when the player plays from a
// start brought (page.svelte.ts, PracticePage):
// the browser keeps one game in progress, so a game with moves goes into Your games first. The page has a fake site,
// whose game and bot never start: the test has no manifest. The pages in the browser: tests/check-failure.spec.ts and
// practice-start.spec.ts of Hedge School. Run: npm test.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import { NotKept } from "@abstractclass/analysis/games.ts";
import { EngineError, type EngineWorker } from "@abstractclass/engine/client.ts";
import type { PracticeBot } from "./bot.ts";
import type { KeptPractice, PracticeChoices } from "./practice.ts";

const { PracticePage } = await import("./page.svelte.ts");
const { PracticeGame } = await import("./game.svelte.ts");
const { flushSync } = await import("svelte");
// A component's context, which the page's onDestroy needs: Svelte exports it to compiled components only
// @ts-expect-error Svelte gives this module no types
const { push, pop, effect_root } = await import("svelte/internal/client") as {
  push(props: object, runes: boolean): void; pop(): void; effect_root(fn: () => void): () => void;
};

const CHOICES: PracticeChoices = { bot: { network: "test", visits: 1, variety: "low" }, komi: 0, side: "blue", name: "" };
const game = (moves: string[], more: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: CHOICES.bot, human: 0, name: "", seed: 1, moves, builds: [], started: "2026-12-24T00:00:00.000Z", ...more,
});

/** A page at its settings card, its rules loaded, in a browser that keeps `kept`. `aside` is the site's setAside. */
function cardOver(t: TestContext, kept: KeptPractice | null, aside: () => Promise<string | null> = async () => "id") {
  const seen = { kept, aside: [] as string[][], errors: [] as unknown[] };
  let page!: InstanceType<typeof PracticePage<KeptPractice, never>>;
  t.after(effect_root(() => {
    push({}, true);
    page = new PracticePage<KeptPractice, never>({
      game: "words", choices: { load: () => structuredClone(CHOICES), save: () => {} },
      kept: { load: () => seen.kept, keep: k => { seen.kept = k; } },
      networkName: id => id, engine: () => { throw new Error("no engine here"); }, create: () => { throw new Error("no game here"); },
      track: () => {}, trackOnce: () => {}, engineError: e => { seen.errors.push(e); },
      setAside: k => { seen.aside.push(k.moves); return aside(); },
    });
    pop();
  }));
  flushSync();
  Object.assign(page, { rules: { terminate() {} } as unknown as EngineWorker, phase: "settings", ready: true });
  return { page, seen, moves: () => seen.kept?.moves };
}

test("a new game sets a game in progress with moves aside first, into Your games", async t => {
  const { page, seen, moves } = cardOver(t, game(["a", "b"]));
  page.brought = { start: null, moves: ["x"] };
  await page.newGame("blue");
  assert.deepEqual(seen.aside, [["a", "b"]]);
  assert.deepEqual(moves(), ["x"]);
  assert.equal(page.brought, null);
});

test("a new game with no game in progress, or one with no moves, sets nothing aside", async t => {
  for (const kept of [null, game([])]) {
    const { page, seen } = cardOver(t, kept);
    await page.newGame("red");
    assert.deepEqual(seen.aside, []);
    assert.equal(seen.kept?.human, 1);
  }
});

test("a side pressed again while the game is set aside starts no second game", async t => {
  let save = () => {};
  const { page, seen, moves } = cardOver(t, game(["a"]), () => new Promise(r => { save = () => r("id"); }));
  const first = page.newGame("blue");
  await page.newGame("red");
  assert.deepEqual(moves(), ["a"]); // still the game in progress, until it is in Your games
  save();
  await first;
  assert.equal(seen.aside.length, 1);
  assert.equal(seen.kept?.human, 0);
});

test("a game that the browser does not keep in Your games: the card says why first, and the next press starts", async t => {
  const why = new NotKept("blocked", "held"); // this tab's memory holds it
  const { page, seen, moves } = cardOver(t, game(["a"]), async () => { throw why; });
  await page.newGame("blue");
  assert.equal(page.notKept, why);
  assert.equal(page.phase, "settings");
  assert.equal(seen.kept, null);
  await page.newGame("blue");
  assert.deepEqual(moves(), []);
});

test("a game that cannot be set aside stays, and the card says so before a new game replaces it", async t => {
  const refused = new EngineError({ error: "not legal" } as ConstructorParameters<typeof EngineError>[0]);
  const throws = (error: Error) => async () => { throw error; };
  for (const [aside, reports] of [
    [throws(new Error("a fault")), 1], [throws(refused), 0],
    [async () => null, 0], // the site cannot read it
    [throws(new NotKept("blocked")), 0], // not even this tab's memory holds it
  ] as const) {
    const { page, seen, moves } = cardOver(t, game(["a"]), aside);
    await page.newGame("blue");
    assert.equal(page.unmade, true);
    assert.deepEqual(moves(), ["a"]);
    assert.equal(seen.errors.length, reports); // a refusal's fault is in the game kept
    await page.newGame("blue");
    assert.equal(page.unmade, false);
    assert.deepEqual(moves(), []);
    assert.equal(seen.errors.length, reports);
  }
});

test("the card's line about one game lets no other game go: that one gets the line first", async t => {
  const { page, seen, moves } = cardOver(t, game(["a"]), async () => { throw new Error("a fault"); });
  await page.newGame("blue");
  seen.kept = game(["b"], { started: "2026-12-24T01:00:00.000Z" }); // another tab's game, meanwhile
  await page.newGame("blue");
  assert.deepEqual(moves(), ["b"]);
  assert.equal(seen.errors.length, 2);
  await page.newGame("blue");
  assert.deepEqual(moves(), []);
});

test("the last game, whose end this tab saves, is not set aside, unless another tab has played it on", async t => {
  for (const [now, aside] of [
    [["a", "b"], []],
    [["a"], []], // the browser refused the write of the last move
    [["a", "b", "c"], [["a", "b", "c"]]],
  ] as const) {
    const { page, seen } = cardOver(t, game([...now], { id: "one" }));
    Object.assign(page, { endSent: { kept: game(["a", "b"], { id: "one" }) } });
    await page.newGame("blue");
    assert.deepEqual(seen.aside, aside);
  }
});

test("the answer to play from a start brought sets the game in progress aside once, before the side is chosen", async t => {
  const { page, seen, moves } = cardOver(t, game(["a"]));
  page.brought = { start: null, moves: ["x"] };
  page.replacing = true;
  await Promise.all([page.answer(true), page.answer(true)]); // a double press answers once
  assert.equal(page.replacing, false);
  assert.equal(seen.kept, null);
  await page.newGame("blue");
  assert.deepEqual(seen.aside, [["a"]]);
  assert.deepEqual(moves(), ["x"]);
});

test("an engine that fails as the answer sets the game aside: one report, and the game and the start brought stay", async t => {
  const { page, seen, moves } = cardOver(t, game(["a"]), async () => { throw new Error("RuntimeError: unreachable"); });
  page.brought = { start: null, moves: ["x"] };
  page.replacing = true;
  await page.answer(true);
  assert.deepEqual([page.unmade, moves(), page.brought?.moves, seen.errors.length], [true, ["a"], ["x"], 1]);
  await page.newGame("blue");
  assert.deepEqual([page.unmade, moves(), seen.errors.length], [false, ["x"], 1]);
});

/** A game on the page, on the player's turn, whose save at its end waits until the test calls the save that `saves`
 *  holds. */
class SlowGame extends PracticeGame<KeptPractice, { scores: [number, number] }, { player: 0 | 1 }, null> {
  saves: (() => void)[] = [];
  mover = 0 as const;
  protected over = false;
  protected async prepare() { await this.fromRules(); }
  protected async fromRules() { this.positions = [{ scores: [0, 0] }]; }
  protected async add() {}
  protected async humanRules() { return null; }
  protected async finished() { await this.aborted(); }
  protected async aborted() { return this.saveWith(() => new Promise(r => { this.saves.push(() => r("id")); })); }
}

/** A page with a game under way, of the moves `a` and `b`. */
async function pageWithGame(t: TestContext) {
  const { page, seen, moves } = cardOver(t, game(["a", "b"], { id: "last" }));
  const bot = { mode: "single", command: async () => "", terminate() {} } as unknown as PracticeBot;
  const g = new SlowGame(seen.kept!, null!, bot, { load: () => seen.kept, keep: k => { seen.kept = k; } });
  await g.start();
  Object.assign(page, { game: g, phase: "game" });
  page.brought = { start: null, moves: ["x"] }; // the next game's moves, which tell it from the last
  return { page, seen, moves, g };
}

test("a new game started while the last one, resigned, is still being saved stays in the browser", async t => {
  const { page, seen, moves, g } = await pageWithGame(t);
  page.confirming = "resign";
  const ending = page.confirm();
  flushSync(); // the game's end: its New game button shows, while the save runs
  page.toSettings();
  await page.newGame("blue");
  assert.deepEqual(moves(), ["x"]);
  g.saves[0]();
  await ending;
  assert.deepEqual(moves(), ["x"]);
  assert.deepEqual(seen.aside, []); // the last game's own save keeps it
});

test("Abort pressed again during a slow save does not take the player out of the next game", async t => {
  const { page, moves, g } = await pageWithGame(t);
  const abort = () => { page.confirming = "abort"; return page.confirm(); };
  const first = abort(), second = abort();
  g.saves[0]();
  await first;
  assert.deepEqual([page.phase, page.abortedId, moves()], ["settings", "id", undefined]);
  await page.newGame("blue");
  Object.assign(page, { phase: "game", abortedId: null }); // as play does, which needs a manifest
  g.saves[1]();
  await second;
  assert.deepEqual([page.phase, page.abortedId, moves()], ["game", null, ["x"]]);
});
