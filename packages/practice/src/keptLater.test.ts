// Checks that the practice page's line of a game that this tab alone holds goes once the store has kept that game
// (page.svelte.ts, tabOnly; @abstractclass/storage/db.ts, onKept). Your games has one game for the same moves from the
// same start, so the side copy of another game can keep it: the page saves the copy when its tab closes, up to 10
// seconds after it looked (gameLock.ts). Here the page has a store that can be full, and page.test.ts has none.
// Run: npm test.
import { beforeEach, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import { STORES, dbDelete } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import type { EngineWorker } from "@abstractclass/engine/client.ts";
import { holdRun, whenLeft } from "./gameLock.ts";
import type { KeptPractice, PracticeChoices } from "./practice.ts";
import type { NotKept } from "@abstractclass/analysis/games.ts";
import { memorySides } from "./testing/stores.ts";

const db = memoryDb();
const { gameStore } = await import("@abstractclass/analysis/games.ts");
const { PracticePage } = await import("./page.svelte.ts");
// A component's context, which the page's onDestroy needs: Svelte exports it to compiled components only
// @ts-expect-error Svelte gives this module no types
const { push, pop, effect_root } = await import("svelte/internal/client") as {
  push(props: object, runes: boolean): void; pop(): void; effect_root(fn: () => void): () => void;
};

const bot = { network: "test", visits: 1, variety: "low" } as const;
const CHOICES: PracticeChoices = { bot, komi: 0, side: "blue", name: "" };
const game = (moves: string[], day: number, run: string): KeptPractice => ({
  version: 1, bot, human: 0, name: "", seed: 1, moves, builds: [], started: `2027-01-0${day}T00:00:00.000Z`, run,
});
const { keepGame } = gameStore<{ moves: string[] }>({
  parse: text => ({ moves: text.split(" ") }), id: record => record.moves.join("-"), start: () => null,
  result: () => null, lastReviewKey: "last",
});

/** Keeps the game of `moves` in Your games. */
const keep = (moves: string[]) => keepGame(moves.join(" "), { moves });
type Page = InstanceType<typeof PracticePage<KeptPractice, never>>;

/** The settings card after a side was pressed: the browser did not keep the game `a b`, which was in progress, and this
 *  tab holds it. Another tab, which plays a game of the moves `theirs`, has left a side copy of it. `closes`: that tab
 *  closes, and the page has then saved the copy. `before`: what comes while the page sets the game in progress aside. */
async function besideAnOpenTab(t: TestContext, theirs: string[], refuse: () => void, before = async (_page: Page) => {}) {
  const sides = memorySides<KeptPractice>(), close = holdRun("theirs");
  const none = (): never => { throw new Error("no engine and no game here"); };
  let kept: KeptPractice | null = game(["a", "b"], 1, "ours");
  let page!: Page;
  sides.put(game(theirs, 2, "theirs"));
  t.after(effect_root(() => {
    push({}, true);
    page = new PracticePage<KeptPractice, never>({
      game: "words", choices: { load: () => structuredClone(CHOICES), save: () => {} },
      kept: { load: () => kept, keep: k => { kept = k; return true; }, sides },
      networkName: id => id, engine: none, create: none,
      track: () => {}, trackOnce: () => {}, engineError: e => { throw e; },
      setAside: async ({ moves }) => { await before(page); return keep(moves); },
    });
    pop();
  }));
  Object.assign(page, { rules: { terminate() {} } as unknown as EngineWorker, phase: "settings", ready: true });
  refuse();
  await page.newGame("blue");
  return { page, closes: async () => { close(); await whenLeft("theirs", async () => {}); } };
}
const inStore = () => [...db.rows(STORES.games).keys()];
const full = () => db.full(), fault = () => db.fail(1, "readwrite", STORES.games);

beforeEach(async () => {
  db.full(false);
  for (const id of ["a-b", "a-c"]) await dbDelete(STORES.games, id);
});

for (const [name, refuse] of [["a full store", full], ["a fault of the browser", fault]] as const) {
  test(`${name}, then the side copy of another game with the same moves: the lines go with its save`, async t => {
    const { page, closes } = await besideAnOpenTab(t, ["a", "b"], refuse);
    const held = refuse === full ? [false, undefined] : [true, "a-b"];
    assert.deepEqual([page.tabOnly?.fault, page.notKept?.held, inStore()], [...held, []]);
    db.full(false);
    await closes();
    assert.deepEqual([inStore(), page.tabOnly, page.notKept], [["a-b"], null, null]);
  });

  test(`${name}, then the side copy of a game with other moves: the lines stay`, async t => {
    const { page, closes } = await besideAnOpenTab(t, ["a", "c"], refuse), { tabOnly, notKept } = page;
    db.full(false);
    await closes();
    assert.deepEqual([inStore(), page.tabOnly, page.notKept], [["a-c"], tabOnly, notKept]);
    assert.ok(tabOnly);
  });
}

test("a store that is still full at the side copy's save: the card's line stays", async t => {
  const { page, closes } = await besideAnOpenTab(t, ["a", "b"], full);
  await closes();
  assert.deepEqual([inStore(), page.tabOnly?.why], [[], "full"]);
});

test("a fault of the last game's save while another game is refused: each game's line goes with its own save", async t => {
  // The last game's save ends while the page sets the game `a b` aside, which a full store refuses
  const { page } = await besideAnOpenTab(t, ["a", "d"], () => {}, async page => {
    fault();
    await assert.rejects(keep(["a", "c"]), (why: NotKept) => { page["tellNotKept"](why); return true; });
    page["tellKept"]("a-c");
    full();
  });
  assert.deepEqual([page.notKept?.held, page.tabOnly], ["a-c", { why: "full", fault: false, id: "a-b" }]);
  db.full(false);
  await keep(["a", "c"]);
  assert.deepEqual([page.notKept, page.tabOnly?.why], [null, "full"]);
  await keep(["a", "b"]);
  assert.equal(page.tabOnly, null);
});
