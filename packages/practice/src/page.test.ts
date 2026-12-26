// Checks what becomes of the game in progress, and of the last game's save, when the settings card starts a new one, or
// when the player plays from a start brought (page.svelte.ts, PracticePage): the browser keeps one game in progress, so
// a game with moves goes into Your games first. So do the side copies of games that closed tabs left. The page has a fake
// site, whose bot never starts, and whose games start only in the tests that make them (pageWithGame). The pages in the
// browser: tests/check-failure.spec.ts and practice-start.spec.ts of Hedge School. Run: npm test.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import { settle } from "@abstractclass/analysis/testing/pool.ts";
import { NotKept } from "@abstractclass/analysis/games.ts";
import { EngineError, type EngineWorker } from "@abstractclass/engine/client.ts";
import { STORES, dbDelete, dbPut } from "@abstractclass/storage/db.ts";
import { holdRun } from "./gameLock.ts";
import type { KeptPractice, PracticeChoices } from "./practice.ts";
import { memorySides } from "./testing/stores.ts";

const { PracticePage } = await import("./page.svelte.ts");
const { PracticeGame } = await import("./game.svelte.ts");
const { flushSync } = await import("svelte");
// A component's context, which the page's onDestroy needs: Svelte exports it to compiled components only
// @ts-expect-error Svelte gives this module no types
const { push, pop, effect_root, user_effect } = await import("svelte/internal/client") as {
  push(props: object, runes: boolean): void; pop(): void; effect_root(fn: () => void): () => void;
  user_effect(fn: () => void | (() => void)): void;
};

const CHOICES: PracticeChoices = { bot: { network: "test", visits: 1, variety: "low" }, komi: 0, side: "blue", name: "" };
const game = (moves: string[], more: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: CHOICES.bot, human: 0, name: "", seed: 1, moves, builds: [], started: "2026-12-24T00:00:00.000Z", ...more,
});

/** A page at its settings card, its rules loaded, in a browser that keeps `kept`. `aside` is the site's setAside. `leave`
 *  takes the visitor to another page of the site. */
function cardOver(t: TestContext, kept: KeptPractice | null, aside: () => Promise<string | null> = async () => "id") {
  const seen = { kept, aside: [] as string[][], runs: [] as unknown[], errors: [] as unknown[], sides: memorySides<KeptPractice>() };
  let page!: InstanceType<typeof PracticePage<KeptPractice, never>>;
  const leave = effect_root(() => {
    push({}, true);
    page = new PracticePage<KeptPractice, never>({
      game: "words", choices: { load: () => structuredClone(CHOICES), save: () => {} },
      kept: { load: () => seen.kept, keep: k => { seen.kept = k; return true; }, sides: seen.sides },
      networkName: id => id, engine: () => { throw new Error("no engine here"); }, create: () => { throw new Error("no game here"); },
      track: () => {}, trackOnce: () => {}, engineError: e => { seen.errors.push(e); },
      setAside: k => { seen.aside.push(k.moves); seen.runs.push(k.run); return aside(); },
    });
    pop();
  });
  t.after(leave);
  flushSync();
  Object.assign(page, { rules: { terminate() {} } as unknown as EngineWorker, phase: "settings", ready: true });
  return { page, seen, leave, moves: () => seen.kept?.moves };
}

/** Changes the page's site. */
const patchSite = (page: object, more: object) => Object.assign((page as { site: object }).site, more);
/** Takes the page as far as its site's `create`, which throws (cardOver): it cannot make a game. */
function cannotMake(page: object) {
  patchSite(page, { engine: () => ({}) });
  Object.assign(page, { manifest: { artifacts: [] } });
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
  for (const [aside, reports, why] of [
    [throws(new Error("a fault")), 1, "fault"], [throws(refused), 0, "unread"],
    [async () => null, 0, "unread"], // the site cannot read it
    [throws(new NotKept("blocked")), 0, "unkept"], // not even this tab's memory holds it
  ] as const) {
    const { page, seen, moves } = cardOver(t, game(["a"]), aside);
    await page.newGame("blue");
    assert.equal(page.unmade, why);
    assert.deepEqual(moves(), ["a"]);
    assert.equal(seen.errors.length, reports); // a refusal's fault is in the game kept
    await page.newGame("blue");
    assert.equal(page.unmade, null);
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

/** The two ways in which another game takes the place of the game in progress. */
const WAYS = {
  "a side pressed": (page: Card) => page.newGame("blue"),
  "play from it": (page: Card) => { page.replacing = true; return page.answer(true); },
};
type Card = ReturnType<typeof cardOver>["page"];
const LATER = { started: "2026-12-24T01:00:00.000Z" };

/** A page at its card, while another tab writes: the browser has the next of `writes` as each set aside ends. */
function besideATab(t: TestContext, writes: (KeptPractice | null)[], aside: () => Promise<string | null> = async () => "id") {
  const on = cardOver(t, game(["a"]), () => {
    if (writes.length) on.seen.kept = writes.shift()!;
    return aside();
  });
  on.page.brought = { start: null, moves: ["x"] }; // the next game's moves, which tell it from the others
  return on;
}

test("another tab's game that comes during the set aside goes into Your games too, before another takes its place", async t => {
  for (const [what, now] of [
    ["a new game", game(["b"], LATER)], ["the same game, played on", game(["a", "b"])],
    ["the same game, with a move taken back and another played", game(["b"], { undone: [{ at: 1, undone: ["a"] }] })],
  ] as const) for (const [way, start] of Object.entries(WAYS)) {
    const { page, seen, moves } = besideATab(t, [now]);
    await start(page);
    assert.deepEqual(seen.aside, [["a"], now.moves], `${what}, ${way}`);
    assert.deepEqual(moves(), way === "a side pressed" ? ["x"] : undefined, `${what}, ${way}`);
  }
});

test("another tab's game with no move, or its end of the game, during the set aside: nothing more to set aside", async t => {
  for (const now of [game([], LATER), null]) for (const [way, start] of Object.entries(WAYS)) {
    const { page, seen, moves } = besideATab(t, [now]);
    await start(page);
    assert.deepEqual(seen.aside, [["a"]], way);
    if (way === "a side pressed") assert.deepEqual(moves(), ["x"]);
    else assert.deepEqual(seen.kept, now);
  }
});

test("another tab that writes during each set aside: the page stops after three, its game stays, and a new press starts", async t => {
  for (const [way, start] of Object.entries(WAYS)) {
    const { page, seen, moves } = besideATab(t, [game(["a", "b"]), game(["a", "b", "c"]), game(["d"], LATER)]);
    await start(page);
    assert.deepEqual([seen.aside, moves(), page.saving], [[["a"], ["a", "b"], ["a", "b", "c"]], ["d"], false], way);
    await page.newGame("blue");
    assert.deepEqual([seen.aside.at(-1), moves()], [["d"], ["x"]], way);
  }
});

test("a press that stops after three games leaves no line about an earlier game on the card", async t => {
  for (const why of [new Error("a fault"), new NotKept("blocked", "held")]) for (const [way, start] of Object.entries(WAYS)) {
    const answers = [why], later = (...moves: string[]) => game(moves, LATER);
    const { page, moves } = besideATab(t, [later("b"), later("b", "c"), later("b", "c", "d"), later("e")],
                                       async () => { const e = answers.shift(); if (e) throw e; return "id"; });
    await start(page);
    assert.ok(page.unmade ?? page.notKept, way);
    await start(page);
    assert.deepEqual([page.unmade, page.notKept, page.tabOnly, moves()], [null, null, null, ["e"]], way);
  }
});

test("a game that this tab alone holds, and another tab's game meanwhile: the card says so first, and that game stays", async t => {
  const answers = [new NotKept("blocked", "held")];
  const { page, seen, moves } = besideATab(t, [game(["b"], LATER)], async () => { const e = answers.shift(); if (e) throw e; return "id"; });
  await page.newGame("blue");
  assert.deepEqual([page.notKept?.held, moves()], ["held", ["b"]]);
  await page.newGame("blue");
  assert.deepEqual([seen.aside, moves()], [[["a"], ["b"]], ["x"]]);
});

test("a game that can go after its line, and another tab's game meanwhile: that one gets the line first", async t => {
  const { page, moves } = besideATab(t, [game(["a"]), game(["b"], LATER)], async () => null);
  await page.newGame("blue");
  assert.deepEqual([page.unmade, moves()], ["unread", ["a"]]);
  await page.newGame("blue");
  assert.deepEqual([page.unmade, moves()], ["unread", ["b"]]);
  await page.newGame("blue");
  assert.deepEqual([page.unmade, moves()], [null, ["x"]]);
});

test("the reason changes between two presses: the first line said that the game can go, so the second press starts", async t => {
  const ways = { fault: new Error("a fault"), unkept: new NotKept("full"), unread: null };
  for (const first of ["fault", "unkept", "unread"] as const) for (const second of ["fault", "unkept", "unread"] as const) {
    const answers = [ways[first], ways[second]];
    const { page, moves } = cardOver(t, game(["a"]), async () => { const e = answers.shift(); if (e) throw e; return null; });
    await page.newGame("blue");
    assert.deepEqual([page.unmade, moves()], [first, ["a"]]);
    await page.newGame("blue");
    assert.deepEqual([page.unmade, moves()], [null, []], `${first}, then ${second}`);
  }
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
  assert.deepEqual([page.unmade, moves(), page.brought?.moves, seen.errors.length], ["fault", ["a"], ["x"], 1]);
  await page.newGame("blue");
  assert.deepEqual([page.unmade, moves(), seen.errors.length], [null, ["x"], 1]);
});

test("a game that the page cannot make, and then cannot set aside: the card says so before a new game replaces it", async t => {
  const { page, seen, moves } = cardOver(t, game(["a"]), async () => null);
  cannotMake(page);
  await page.play(seen.kept!, "resumed");
  assert.deepEqual([page.phase, page.unmade], ["settings", "unmade"]); // this line does not say that the game can go
  await page.newGame("blue");
  assert.deepEqual([page.unmade, moves()], ["unread", ["a"]]);
  await page.newGame("blue");
  assert.deepEqual(moves(), []);
});

test("a game set aside after its line, which this tab then holds: the line goes, as the game is in progress no more", async t => {
  const answers = [new Error("a fault"), new NotKept("blocked", "held")];
  const { page, seen } = cardOver(t, game(["a"]), async () => { throw answers.shift()!; });
  await page.newGame("blue");
  assert.equal(page.unmade, "fault");
  await page.newGame("blue");
  assert.deepEqual([page.unmade, page.notKept?.held, seen.kept], [null, "held", null]);
});

/** The card's lines on the last game, in a window, as PracticeNotice shows them: what each scroll into view asked for.
 *  `gone` takes the card away. */
function linesOf(page: InstanceType<typeof PracticePage<KeptPractice, never>>, t: TestContext, reduced = false) {
  const scrolls: unknown[] = [], g = globalThis as { matchMedia?: unknown }, before = g.matchMedia;
  g.matchMedia = () => ({ matches: reduced });
  t.after(() => { g.matchMedia = before; });
  const box = { style: {}, scrollIntoView: (o: unknown) => { scrolls.push(o); } } as unknown as HTMLElement;
  const gone = effect_root(() => user_effect(() => {
    if (page.phase === "settings" && (page.notKept || page.tabOnly || page.unmade)) return page.linesAt(box);
  }));
  t.after(gone);
  return { scrolls, gone };
}
const SCROLL = { block: "nearest", behavior: "smooth" };

test("a side pressed that starts no game: the card brings the line that says why into view, once for each press", async t => {
  const asides: [string, () => Promise<string | null>][] = [
    ["the page failed", async () => { throw new Error("a fault"); }], ["not read", async () => null],
    ["this tab holds it", async () => { throw new NotKept("blocked", "held"); }],
    ["nothing holds it", async () => { throw new NotKept("full"); }]];
  for (const [what, aside] of asides) {
    const { page } = cardOver(t, game(["a"]), aside), { scrolls } = linesOf(page, t);
    await page.newGame("blue");
    assert.deepEqual(scrolls, [SCROLL], what);
    await page.newGame("blue"); // the game starts
    assert.deepEqual(scrolls, [SCROLL], what);
  }
});

test("the answer to play from a start brought: a set aside that fails brings its line into view, and no other", async t => {
  for (const [aside, scrolled] of [[async () => null, [{ block: "nearest", behavior: "instant" }]], [async () => "id", []]] as const) {
    const { page } = cardOver(t, game(["a"]), aside), { scrolls } = linesOf(page, t, true); // the player asks for reduced motion
    page.replacing = true;
    await page.answer(true);
    assert.deepEqual(scrolls, scrolled);
  }
});

test("a game that the page cannot make: the line comes into view after a side pressed, and not as the page opens", async t => {
  const { page, seen } = cardOver(t, game([])), { scrolls } = linesOf(page, t);
  cannotMake(page);
  await page.play(seen.kept!, "resumed");
  await settled();
  assert.deepEqual([page.unmade, scrolls], ["unmade", []]);
  await page.newGame("blue");
  while (page.phase === "game") await settle();
  await settled();
  assert.deepEqual([page.unmade, scrolls], ["unmade", [SCROLL]]);
});

test("a side pressed that starts a game, or a page that the visitor has left: no scroll", async t => {
  const { page } = cardOver(t, game(["a"])), { scrolls } = linesOf(page, t);
  await page.newGame("blue");
  assert.deepEqual(scrolls, []);
  let leave = () => {};
  const bad = cardOver(t, game(["a"]), async () => { leave(); return null; }), lines = linesOf(bad.page, t);
  await bad.page.newGame("blue");
  bad.seen.kept = game(["b"], { started: "2026-12-24T01:00:00.000Z" }); // another tab's game, which gets the line first
  leave = lines.gone; // the card goes during the set aside, with its lines
  await bad.page.newGame("blue");
  assert.deepEqual([bad.page.unmade, lines.scrolls], ["unread", [SCROLL]]);
});

test("a game set aside for over a second: the card says that the page saves it, until the wait ends", async t => {
  for (const start of ["new game", "brought"] as const) {
    let save = () => {};
    const { page } = cardOver(t, game(["a"]), () => new Promise(r => { save = () => r("id"); }));
    t.mock.timers.enable({ apis: ["setTimeout"] });
    page.replacing = start === "brought";
    const wait = start === "brought" ? page.answer(true) : page.newGame("blue");
    t.mock.timers.tick(999);
    assert.equal(page.saving, false, start);
    t.mock.timers.tick(1);
    assert.equal(page.saving, true, start);
    save();
    await wait;
    assert.equal(page.saving, false, start);
    t.mock.timers.reset();
  }
});

test("a game set aside in under a second shows no sign, then or later", async t => {
  const { page } = cardOver(t, game(["a"]));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await page.newGame("blue");
  t.mock.timers.tick(5000);
  assert.equal(page.saving, false);
});

/** A game on the page, on the player's turn, whose save at its end waits until the test calls the save that `saves`
 *  holds: with why the browser did not keep the game, or another error, for a save that fails. */
class SlowGame extends PracticeGame<KeptPractice, { scores: [number, number] }, { player: 0 | 1 }, null> {
  saves: ((why?: Error) => void)[] = [];
  mover = 0 as const;
  protected over = false;
  protected async prepare() { await this.fromRules(); }
  protected async fromRules() { [this.positions, this.played] = [[{ scores: [0, 0] }], [{ player: 0 }]]; } // Abort keeps it
  protected async add() { return () => {}; }
  protected async humanRules() { return null; }
  protected recordResult() { return "*"; }
  record() { return ""; }
  protected keepRecord() { return new Promise<string>((r, no) => { this.saves.push(why => (why ? no(why) : r("id"))); }); }
  protected storedGame = () => null;
}

/** The page's work so far: its promises, and the effects that they start. */
const settled = async () => { await settle(); flushSync(); };

/** The player's move `c`, by which the rules end the game. */
async function playLast(g: SlowGame) {
  Object.assign(g, { over: true, bot: { command: async () => "", terminate() {} } });
  const ending = g.play("c");
  await settled();
  return { ending };
}

/** A page with a game under way, of the moves `a` and `b`, which the page itself started. Its bot starts in no form, as
 *  the test has none, and its games need none. `games`: each game that the page made, in order. */
async function pageWithGame(t: TestContext) {
  const { page, seen, leave, moves } = cardOver(t, game(["a", "b"], { id: "last" })), games: SlowGame[] = [];
  const site = {
    engine: () => ({}),
    create: (...[kept, rules, bot, store]: ConstructorParameters<typeof SlowGame>) => {
      games.push(new SlowGame(kept, rules, bot, store));
      return games.at(-1);
    },
  };
  patchSite(page, site);
  Object.assign(page, { manifest: { artifacts: [] } });
  await page.play(seen.kept!, "resumed");
  page.brought = { start: null, moves: ["x"] }; // the next game's moves, which tell it from the last
  const end = (what: "resign" | "abort") => {
    page.confirming = what;
    const ending = page.confirm();
    flushSync(); // the game's end: its New game button shows, while the save runs
    return ending;
  };
  return { page, seen, leave, moves, games, end };
}

test("a side pressed while the last game, resigned, is still being saved starts the next game after it", async t => {
  const { page, seen, moves, games, end } = await pageWithGame(t);
  const ending = end("resign");
  page.toSettings();
  const next = page.newGame("blue");
  await page.newGame("red"); // pressed again: no second game
  await settled();
  assert.deepEqual([page.phase, moves()], ["settings", ["a", "b"]]);
  games[0].saves[0]();
  await Promise.all([ending, next]);
  await settled();
  assert.deepEqual([page.phase, moves(), games.length], ["game", ["x"], 2]);
  assert.equal(seen.kept?.human, 0);
  assert.deepEqual([seen.aside, seen.sides.all()], [[], []]); // the last game's own save keeps it
});

test("the last game's save fails after a side is pressed: the card says so, and the next press starts", async t => {
  const { page, moves, games, end } = await pageWithGame(t), why = new NotKept("blocked", "held"), { scrolls } = linesOf(page, t);
  const ending = end("resign");
  page.toSettings();
  const next = page.newGame("blue");
  await settled();
  games[0].saves[0](why);
  await Promise.all([ending, next]);
  assert.deepEqual([page.phase, page.notKept, games.length, scrolls], ["settings", why, 1, [SCROLL]]);
  await page.newGame("blue"); // the card has said it
  await settled();
  assert.deepEqual([page.phase, page.notKept, moves(), games.length], ["game", null, ["x"], 2]);
  void end("resign"); // its own save is on its way: its end says nothing of the last game's
  assert.deepEqual([games[1].status, page.notKept, page.tabOnly], ["over", null, null]);
});

test("a save of the last game that takes over a second: the next game starts, and that save's end leaves it alone", async t => {
  const { page, moves, games, end } = await pageWithGame(t);
  const ending = end("resign");
  page.toSettings();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const next = page.newGame("blue");
  t.mock.timers.tick(999);
  await settled();
  assert.deepEqual([page.phase, games.length], ["settings", 1]);
  t.mock.timers.tick(1);
  await next;
  await settled();
  assert.deepEqual([page.phase, moves(), games.length], ["game", ["x"], 2]);
  games[0].saves[0](new NotKept("blocked", "held")); // its review says so (gameTabOnly)
  await ending;
  assert.deepEqual([page.phase, moves(), page.notKept, page.tabOnly], ["game", ["x"], null, null]);
});

test("a fault of the last game's save that the card says before a side is pressed holds no new game back", async t => {
  const { page, games, end } = await pageWithGame(t), why = new NotKept("full");
  const ending = end("resign");
  page.toSettings();
  const { scrolls } = linesOf(page, t);
  games[0].saves[0](why);
  await ending;
  await settled();
  assert.deepEqual([page.notKept, scrolls], [why, []]); // no side was pressed
  await page.newGame("blue");
  await settled();
  assert.deepEqual([page.phase, page.notKept, games.length], ["game", null, 2]);
});

test("a visitor who leaves while a side waits for the last game's save starts no game", async t => {
  const { page, moves, games, end } = await pageWithGame(t);
  const ending = end("resign");
  page.toSettings();
  const next = page.newGame("blue");
  await settled();
  Object.assign(page, { left: true }); // as onDestroy does
  games[0].saves[0]();
  await Promise.all([ending, next]);
  assert.deepEqual([moves(), games.length], [undefined, 1]);
});

test("Abort confirmed again during a slow save: one save, and one report when it fails", async t => {
  for (const fault of [null, new TypeError("a fault")]) {
    const { page, seen, games, end } = await pageWithGame(t);
    const first = end("abort"), second = end("abort");
    assert.equal(games[0].saves.length, 1);
    games[0].saves[0](fault ?? undefined);
    await Promise.all([first, second]);
    assert.deepEqual([page.phase, page.abortedId, seen.errors], ["settings", fault ? null : "id", fault ? [fault] : []]);
  }
});

test("the site's code fails as it sends the stored game: the first Abort works, with one report", async t => {
  for (const saveFails of [false, true]) { // the save can fail on the same fault, which is no second report
    const { page, seen, games, end } = await pageWithGame(t), fault = new TypeError("a fault");
    patchSite(page, { ended: () => { throw fault; } });
    const ending = end("abort");
    games[0].saves[0](saveFails ? new TypeError("a fault") : undefined);
    await ending;
    assert.deepEqual([page.phase, page.abortedId, seen.errors.length], ["settings", saveFails ? null : "id", 1]);
  }
});

test("the site's code fails as it sends a resigned game: one report, and the game's end shows", async t => {
  const { page, seen, games, end } = await pageWithGame(t), fault = new TypeError("a fault");
  patchSite(page, { ended: () => { throw fault; } });
  const ending = end("resign");
  games[0].saves[0]();
  await ending;
  assert.deepEqual([page.phase, page.line, games[0].savedId, seen.errors], ["game", "resigned", "id", [fault]]);
});

test("the rules end the game while the question on Abort or Resign is open: the question goes, and the game stays", async t => {
  for (const what of ["abort", "resign"] as const) {
    const { page, games } = await pageWithGame(t);
    page.confirming = what;
    await playLast(games[0]);
    assert.deepEqual([games[0].status, page.confirming], ["over", null]);
    await page.confirm(); // a press that came late
    assert.deepEqual([page.phase, page.game === games[0], page.abortedId, games[0].saves.length], ["game", true, null, 1]);
  }
});

const ENDS = ["abort", "resign", "rules"] as const;
/** A page at its card, after a game that ended by `what` and whose save failed in the site's own code. `last`: its moves. */
async function endUnsaved(t: TestContext, what: typeof ENDS[number]) {
  const on = await pageWithGame(t), fault = new TypeError("a fault"), g = on.games[0];
  const ending = what === "rules" ? (await playLast(g)).ending : on.end(what);
  g.saves[0](fault);
  await ending;
  if (what !== "abort") on.page.toSettings(); // its New game button. Abort goes to the card itself
  return { ...on, fault, last: what === "rules" ? ["a", "b", "c"] : ["a", "b"] };
}

test("an error of the site's own code in the save of an end: one report, and the next game sets the game aside first",
     async t => {
  for (const what of ENDS) {
    const { page, seen, moves, fault, last } = await endUnsaved(t, what);
    assert.deepEqual([page.phase, page.abortedId, seen.errors, moves()], ["settings", null, [fault], last], what);
    assert.equal(page.unmade, "unsaved", what); // at the game's end and on the card
    await page.newGame("blue");
    await settled();
    assert.deepEqual([page.phase, moves(), seen.aside, seen.errors.length], ["game", ["x"], [last], 1], what);
    assert.equal(page.unmade, null, what);
  }
});

test("an end that the page could not save, and then cannot set aside: the card says so before a new game replaces it", async t => {
  for (const what of ENDS) for (const [why, aside] of [
    ["fault", async () => { throw new Error("a fault"); }], ["unread", async () => null],
    ["unkept", async () => { throw new NotKept("full"); }],
  ] as const) {
    const { page, moves, last } = await endUnsaved(t, what);
    patchSite(page, { setAside: aside });
    await page.newGame("blue"); // the line of the end does not say that the game can go
    assert.deepEqual([page.phase, page.unmade, moves()], ["settings", why, last], what);
    await page.newGame("blue");
    await settled();
    assert.deepEqual([page.phase, page.unmade, moves()], ["game", null, ["x"]], what);
  }
});

test("an error in the save of an end: no line says that the next game saves it again when that is not so", async t => {
  // The browser has no copy, another game, or a copy with no moves, which no game sets aside
  for (const now of [null, game(["c"], { started: "2026-12-24T01:00:00.000Z" }), game([])]) {
    const { page, seen, games, end } = await pageWithGame(t);
    const ending = end("resign");
    seen.kept = now;
    games[0].saves[0](new TypeError("a fault"));
    await ending;
    assert.equal(page.unmade, null);
    assert.deepEqual([seen.aside, seen.kept], [[["a", "b"]], now]); // nothing else holds it: from the page's memory
  }
  const { page, games, end } = await pageWithGame(t), ending = end("resign");
  games[0].savedId = "id"; // the game is in Your games: the site's code failed after its save
  games[0].saves[0](new TypeError("a fault"));
  await ending;
  assert.equal(page.unmade, null);
});

/** A side pressed, and the whole wait for the last game's save (SAVE_WAIT_MS). `next`: the press. */
async function pressPastWait(t: TestContext, page: Card) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const next = page.newGame("blue");
  t.mock.timers.tick(1000);
  await settled();
  return { next };
}

/** A page whose next game has started while the last one, resigned, is still being saved. `moves`: the last game's. */
async function nextGameDuringSave(t: TestContext, moves?: string[]) {
  const on = await pageWithGame(t);
  if (moves) on.games[0].kept.moves = moves;
  const ending = on.end("resign");
  on.page.toSettings();
  await (await pressPastWait(t, on.page)).next;
  await settled();
  t.mock.timers.reset();
  return { ...on, ending };
}

test("an error in the save of an end that comes once the next game has started is not that game's", async t => {
  const { page, seen, games, ending } = await nextGameDuringSave(t);
  // Another tab, which has the last game open too, wrote it back. The next game's own write replaces it there again
  seen.kept = game(["a", "b"], { id: "last" });
  games[0].saves[0](new TypeError("a fault"));
  await ending;
  assert.deepEqual([page.phase, page.unmade, seen.aside, seen.errors.length], ["game", null, [["a", "b"]], 1]);
});

test("an error in the save of an end once the next game has started: the last game goes into Your games from the page's memory",
     async t => {
  const { page, seen, moves, games, ending } = await nextGameDuringSave(t);
  games[0].saves[0](new TypeError("a fault"));
  await ending;
  await settled();
  assert.deepEqual([seen.aside, seen.errors.length], [[["a", "b"]], 1]);
  assert.deepEqual([page.phase, page.game === games[1], moves(), page.unmade], ["game", true, ["x"], null]);
});

test("an error in the save of an end while the page sets another tab's game aside: both games go into Your games", async t => {
  const { page, seen, moves, games, end } = await pageWithGame(t), ending = end("resign");
  page.toSettings();
  seen.kept = game(["c"], LATER); // another tab's game, in the last game's place
  let save = () => {};
  patchSite(page, { setAside: (k: KeptPractice) => {
    seen.aside.push(k.moves);
    return k.started === LATER.started ? new Promise(r => { save = () => r("other"); }) : Promise.resolve("last");
  } });
  const { next } = await pressPastWait(t, page);
  assert.deepEqual(seen.aside, [["c"]]);
  games[0].saves[0](new TypeError("a fault"));
  await ending;
  save();
  await next;
  await settled();
  assert.deepEqual([seen.aside, seen.errors.length], [[["c"], ["a", "b"]], 1]);
  assert.deepEqual([page.phase, moves(), page.unmade, games.length], ["game", ["x"], null, 2]);
});

test("the last game, which this tab alone holds, while the page sets another tab's game aside: its line stays, and comes first",
     async t => {
  await dbPut(STORES.games, "id", {}); // no store in Node: this tab's memory holds the last game (SlowGame's id)
  t.after(() => dbDelete(STORES.games, "id"));
  const { page, seen, moves, games, end } = await pageWithGame(t), ending = end("resign");
  page.toSettings();
  seen.kept = game(["c"], LATER); // another tab's game, in the last game's place
  let save = () => {};
  patchSite(page, { setAside: () => new Promise(r => { save = () => r("other"); }) });
  const { next } = await pressPastWait(t, page);
  games[0].saves[0]();
  await ending;
  assert.equal(page.tabOnly?.why, "blocked");
  save();
  await next;
  assert.deepEqual([page.phase, page.tabOnly?.why, moves()], ["settings", "blocked", undefined]);
  await page.newGame("blue"); // the card has said it
  await settled();
  assert.deepEqual([page.phase, page.tabOnly, moves()], ["game", null, ["x"]]);
});

test("the next game starts during the last game's save: a side copy has that game until its save ends", async t => {
  const { page, seen, moves, games, ending } = await nextGameDuringSave(t), sides = () => seen.sides.all().map(k => k.moves);
  assert.deepEqual([page.phase, moves(), sides()], ["game", ["x"], [["a", "b"]]]); // a tab that closes now loses nothing
  games[0].saves[0]();
  await ending;
  assert.deepEqual([moves(), sides(), seen.aside], [["x"], [], []]);
  assert.deepEqual((await nextGameDuringSave(t, [])).seen.sides.all(), []); // a game with no moves has nothing to lose
});

test("that set aside fails too: no second report, and the next game's page says nothing of it", async t => {
  for (const again of [new TypeError("a fault"), new NotKept("blocked", "held"), null]) {
    const { page, seen, moves, games, ending } = await nextGameDuringSave(t);
    let asked = 0;
    patchSite(page, { setAside: async () => { asked++; if (again) throw again; return null; } });
    games[0].saves[0](new TypeError("a fault"));
    await ending;
    await settled();
    assert.deepEqual([asked, seen.errors.length, page.notKept, page.tabOnly, page.unmade, moves()], [1, 1, null, null, null, ["x"]]);
    assert.deepEqual(seen.sides.all().map(k => k.moves), [["a", "b"]]); // it stays for the next load
  }
});

test("a late error of a last game that is in Your games already, or that has no moves: the page does not set it aside", async t => {
  for (const change of [(g: SlowGame) => { g.savedId = "id"; }, (g: SlowGame) => { g.kept.moves = []; }]) {
    const { seen, games, ending } = await nextGameDuringSave(t);
    change(games[0]);
    games[0].saves[0](new TypeError("a fault"));
    await ending;
    await settled();
    assert.deepEqual([seen.aside, seen.errors.length], [[], 1]);
  }
});

test("the last game's late set aside holds no press back: the game after the next one starts meanwhile", async t => {
  const { page, games, ending, end } = await nextGameDuringSave(t);
  patchSite(page, { setAside: () => new Promise(() => {}) }); // it does not end
  games[0].saves[0](new TypeError("a fault"));
  await ending;
  const second = end("resign");
  games[1].saves[0]();
  await second;
  page.toSettings();
  await page.newGame("blue");
  await settled();
  assert.deepEqual([page.phase, page.saving, games.length], ["game", false, 3]);
});

/** A card with no game in progress, in a browser with the side copy of a game `a b` of the run `left`. A side pressed
 *  starts a game, and `press` answers the moves of each game that has gone into Your games by then. */
function besideALeft(t: TestContext, aside: () => Promise<string | null> = async () => "id") {
  const over = cardOver(t, null, aside), left = game(["a", "b"], { ...LATER, run: "left" });
  over.seen.sides.put(left);
  const press = async () => {
    await over.page.newGame("blue");
    await new Promise(r => setTimeout(r, 20)); // the browser's locks answer in their own time
    return over.seen.aside;
  };
  return { ...over, press, sides: () => over.seen.sides.all().map(k => k.moves) };
}
/** A browser with these Web Locks, or with none. */
function withLocks(t: TestContext, locks?: Pick<LockManager, "request">) {
  const { navigator } = globalThis;
  Object.defineProperty(globalThis, "navigator", { value: { locks }, configurable: true, writable: true });
  t.after(() => { Object.defineProperty(globalThis, "navigator", { value: navigator, configurable: true, writable: true }); });
}

test("a side copy that a closed tab left goes into Your games before a new game, and is then gone", async t => {
  const { press, sides, page } = besideALeft(t);
  assert.deepEqual([await press(), sides()], [[["a", "b"]], []]);
  assert.deepEqual([page.notKept, page.tabOnly, page.unmade], [null, null, null]); // the card says nothing of it
});

// The browser frees a closed tab's lock up to a second or so after the close (gameLock.ts)
test("a side copy of a game that a tab still plays stays, until that tab closes, just after a look or before a later one", async t => {
  for (const waits of [true, false]) {
    const look = new AbortController();
    t.mock.method(AbortSignal, "timeout", () => look.signal);
    const { press, sides, seen } = besideALeft(t), close = holdRun("left");
    assert.deepEqual([await press(), sides()], [[], [["a", "b"]]]);
    if (!waits) look.abort(); // the look's wait has ended
    close();
    await isLeft("left");
    await settled();
    assert.deepEqual([seen.aside, sides()], waits ? [[["a", "b"]], []] : [[], [["a", "b"]]]);
    t.mock.reset();
    assert.deepEqual([await press(), sides()], [[["a", "b"]], []]);
  }
});

test("a side copy that does not get into Your games stays, tried once a visit, and only a fault is reported", async t => {
  await dbPut(STORES.games, "in this tab", {}); // no store in Node: this tab's memory alone holds that game
  t.after(() => dbDelete(STORES.games, "in this tab"));
  const ways: [string, () => Promise<string | null>, number][] = [
    ["this tab alone holds it", async () => "in this tab", 0],
    ["the browser refuses it", async () => { throw new NotKept("full"); }, 0],
    ["the rules cannot read it", async () => { throw new EngineError({ id: "a", error: "illegal move" }); }, 0],
    ["the site cannot read it", async () => null, 0],
    ["the page fails", async () => { throw new Error("a fault"); }, 1],
  ];
  for (const [what, aside, reports] of ways) {
    const { press, sides, seen } = besideALeft(t, aside);
    await press();
    assert.deepEqual([await press(), sides(), seen.errors.length], [[["a", "b"]], [["a", "b"]], reports], what);
  }
});

// The site keeps one game set aside for each run (send.ts, storedGame)
test("a side copy is set aside with its tab's run, and a game in progress with a run of its own each time", async t => {
  const { press, seen } = besideALeft(t, async () => { throw new NotKept("full"); });
  await press();
  assert.deepEqual(seen.runs, ["left"]);
  const { page, seen: { runs } } = besideATab(t, [game(["a", "b"], { run: "live" })]); // its tab plays it on meanwhile
  await page.newGame("blue");
  assert.equal(new Set([...runs, "live", undefined]).size, 4);
});

test("a browser with no Web Locks: a live tab's side copy goes into Your games once at each length", async t => {
  withLocks(t);
  const { press, sides, seen } = besideALeft(t);
  await press();
  assert.deepEqual([await press(), sides()], [[["a", "b"]], []]); // once, though pressed twice
  seen.sides.put(game(["a", "b", "c"], { ...LATER, run: "left" })); // its tab played on, and lost the place again
  assert.deepEqual([await press(), sides()], [[["a", "b"], ["a", "b", "c"]], []]);
});

test("a side copy that its tab plays on while the page saves it stays, with the moves since", async t => {
  withLocks(t);
  let saved = () => {};
  const { press, sides, seen } = besideALeft(t, () => new Promise(r => { saved = () => r("id"); }));
  await press();
  seen.sides.put(game(["a", "b", "c"], { ...LATER, run: "left" }));
  saved();
  await settled();
  assert.deepEqual(sides(), [["a", "b", "c"]]);
});

test("a browser that refuses the locks: a game plays, a side copy stays, and nothing is reported", async t => {
  withLocks(t, { request: async () => { throw new DOMException("no locks here", "SecurityError"); } });
  const { press, sides, seen } = besideALeft(t);
  assert.deepEqual([await press(), sides(), seen.errors], [[], [["a", "b"]], []]);
  const { page, games } = await pageWithGame(t);
  assert.deepEqual([page.phase, games[0].status], ["game", "human"]);
});

test("another tab saves the second of two side copies, or the visitor leaves, while the page saves the first", async t => {
  for (const what of ["saved there", "left"] as const) {
    let end = () => {};
    const { press, seen, leave } = besideALeft(t, () => new Promise((_, no) => { end = () => no(new Error("a fault")); }));
    seen.sides.put(game(["c"], { run: "second" }));
    const done = holdRun("second"); // the other tab saves that one, or still plays it
    await press();
    if (what === "left") leave(); else seen.sides.drop("second");
    done();
    end();
    await isLeft("second");
    await settled();
    assert.deepEqual([seen.aside, seen.errors.length], [[["a", "b"]], what === "left" ? 0 : 1], what);
  }
});

/** Whether no page holds the lock of the game `run`. */
async function isLeft(run: string) {
  await settled();
  return !(await navigator.locks.query()).held!.some(lock => lock.name!.endsWith(` ${run}`));
}

test("the page holds its game's lock until the game's end is saved, or its save fails", async t => {
  for (const what of ["resign", "abort"] as const) for (const fault of [undefined, new NotKept("full"), new TypeError("a fault")]) {
    const { seen, games, end } = await pageWithGame(t), run = seen.kept!.run!;
    assert.equal(await isLeft(run), false);
    if (what === "abort") Object.assign(games[0], { status: "failed" }); // an engine that failed: the player can still Abort
    const ending = end(what);
    assert.equal(await isLeft(run), false); // the save is on its way: another tab must not save the game too
    games[0].saves[0](fault);
    await ending;
    assert.equal(await isLeft(run), true, `${what}, ${fault}`);
  }
});

test("a visitor who leaves Practice during the save of an end: the save frees the lock, and not the leaving", async t => {
  for (const what of ["resign", "abort"] as const) {
    const { seen, games, end, leave } = await pageWithGame(t), run = seen.kept!.run!, ending = end(what);
    leave();
    assert.equal(await isLeft(run), false, what); // another tab must not save the game as unfinished meanwhile
    games[0].saves[0]();
    await ending;
    assert.equal(await isLeft(run), true, what);
  }
});

test("a visitor who leaves Practice, or a game that the page cannot make, frees the game's lock", async t => {
  const { seen, leave } = await pageWithGame(t);
  leave();
  assert.equal(await isLeft(seen.kept!.run!), true);
  const { page, seen: { kept } } = cardOver(t, game(["a"]));
  cannotMake(page);
  await page.play(kept!, "resumed");
  assert.equal(await isLeft(kept!.run!), true);
});

test("a live game's lock keeps no other game's side copy out of Your games", async t => {
  const { press, sides } = besideALeft(t);
  t.after(holdRun("live"));
  assert.deepEqual([await press(), sides()], [[["a", "b"]], []]);
});
