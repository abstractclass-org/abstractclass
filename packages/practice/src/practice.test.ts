// Checks the practice's shared part (practice.ts) on a test game unlike Enclosure (design 29, item 6): its moves are
// words, and a turn is the moves of one player in a row. Hedge School's src/lib/practice/practice.test.ts checks
// Enclosure through it. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  botLabel, broughtLine, choicesStore, gtpAnswer, HEAD_START, keptStore, komiHelp, komiLine, komiSide, komiTaken, newPractice,
  nextStart, gaugeWidth, practiceFrom, practiceHref, practiceOutcome, resignResult, scoreResult, scoreStore, scoreTitle,
  networkLabel, settingsCommands, stoppedLine, takebackCount,
  runOf, takePlace, turnsOf, UNMADE_LINES, upright, visitsStop, visitsTaken, type KeptPractice, type KomiRule, type PracticeRules,
} from "./practice.ts";
import { numberedRows } from "@abstractclass/analysis/model.ts";
import { memoryStorage } from "./testing/stores.ts";

const browser = memoryStorage();
globalThis.localStorage = browser as unknown as Storage;

test("a network's label keeps its size's number with its unit, where the name wraps", () => {
  assert.equal(networkLabel("HedgeFund 0.2 Lite", "6.5"), "HedgeFund 0.2 Lite (6.5\u00a0MB)");
  assert.equal(networkLabel("takumi-test-b4c256h4-s0-d0", "4.5").split(" ").at(-1), "(4.5\u00a0MB)");
});

test("the visits: any whole number from 1 to 8,192, and the slider's doubling at or below it", () => {
  for (const v of [1, 64, 3000, 8192]) assert.equal(visitsTaken(v), true, String(v));
  for (const v of [0, 8193, 2.5, "64", null]) assert.equal(visitsTaken(v), false, String(v));
  assert.deepEqual([1, 2, 3, 3000, 8192].map(visitsStop), [0, 1, 1, 11, 13]);
});

test("the choices are kept under the site's key, and a network that the site no longer offers takes its first", () => {
  const offered = ["new", "newer"], store = choicesStore("test:choices", "new", id => offered.includes(id ?? ""));
  assert.deepEqual(store.load(), store.defaults());
  store.save({ bot: { network: "newer", visits: 300, variety: "high" }, komi: -250, side: "red", name: "Ada" });
  assert.deepEqual(store.load(), { bot: { network: "newer", visits: 300, variety: "high" }, komi: -250, side: "red", name: "Ada" });
  store.save({ bot: { network: "old", visits: 0, variety: "low" }, komi: 5000, side: "blue", name: "Ada" });
  assert.deepEqual(store.load().bot, { network: "new", visits: 64, variety: "low" });
  assert.equal(store.load().komi, 0); // a komi outside the range takes the default
  // Choices kept before the komi: komi 0.
  localStorage.setItem("test:choices", JSON.stringify({ bot: { network: "new", visits: 8, variety: "low" }, side: "red", name: "" }));
  assert.equal(store.load().komi, 0);
});

test("the game in progress is kept under the site's key, and a game of another form is not", () => {
  const store = keptStore<"cpu">("test:game");
  const game: KeptPractice<"cpu"> = {
    version: 1, bot: { network: "new", visits: 16, variety: "low" }, human: 1, name: "", seed: 7,
    moves: ["north", "east"], builds: ["b1"], started: "2026-10-30T00:00:00Z", form: "cpu",
  };
  store.keep(game);
  assert.deepEqual(store.load(), game);
  store.keep({ ...game, human: 2 as 0 });
  assert.equal(store.load(), null);
  // A game with a komi keeps it, and a komi that the card does not take is not a game kept.
  store.keep({ ...game, komi: -300 });
  assert.equal(store.load()?.komi, -300);
  store.keep({ ...game, komi: 0.5 });
  assert.equal(store.load(), null);
  store.keep(null);
  assert.equal(store.load(), null);
});

/** A store with one game in progress, and what the browser holds: the place's game, and each side copy. */
function placeOf(first: KeptPractice) {
  browser.full = () => false;
  const store = keptStore("test:place");
  for (const side of store.sides.all()) store.sides.drop(runOf(side));
  store.keep(first);
  const copy = (k: KeptPractice | null) => k && `${k.run}: ${k.moves.join(" ")}`;
  return { store, held: () => [copy(store.load()), ...store.sides.all().map(copy).sort()] };
}
const tabGame = (run: string, moves: string[], more: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: { network: "new", visits: 16, variety: "low" }, human: 1, name: "", seed: 7, moves, builds: [],
  started: `the start of ${run}`, run, ...more,
});

test("a game takes the place of another tab's game, which gets a side copy, and loses its own", () => {
  const { store, held } = placeOf(tabGame("a", ["x"]));
  takePlace(store, tabGame("b", ["y"]));
  assert.deepEqual(held(), ["b: y", "a: x"]);
  takePlace(store, tabGame("c", ["z"]));
  assert.deepEqual(held(), ["c: z", "a: x", "b: y"]);
  takePlace(store, tabGame("a", ["x", "x2"]));
  assert.deepEqual(held(), ["a: x x2", "b: y", "c: z"]);
});

test("a game with no moves gives its place up with no side copy", () => {
  const { store, held } = placeOf(tabGame("a", []));
  takePlace(store, tabGame("b", ["y"]));
  assert.deepEqual(held(), ["b: y"]);
});

test("one game open in two tabs: no side copy on the shared line, and one for each tab once they part", () => {
  const same = { started: "one start", id: "one id" }, { store, held } = placeOf(tabGame("a", ["x"], same));
  takePlace(store, tabGame("b", ["x", "y"], same)); // the second tab plays the game on
  assert.deepEqual(held(), ["b: x y"]);
  takePlace(store, tabGame("a", ["x", "z"], same)); // the first goes another way
  assert.deepEqual(held(), ["a: x z", "b: x y"]);
  takePlace(store, tabGame("c", ["w"])); // a third game: both ways have a copy
  assert.deepEqual(held(), ["c: w", "a: x z", "b: x y"]);
  takePlace(store, tabGame("b", ["x", "y", "y2"], same));
  assert.deepEqual(held(), ["b: x y y2", "a: x z", "c: w"]);
  takePlace(store, tabGame("d", ["x", "z", "z2"], same)); // a third tab of the game played the first's way on
  assert.deepEqual(held(), ["d: x z z2", "b: x y y2", "c: w"]);
  takePlace(store, tabGame("c", ["w", "w2"]));
  takePlace(store, tabGame("e", ["x"], { ...same, undone: [{ at: 3, undone: ["z2", "z"] }] })); // moves of both, taken back
  assert.deepEqual(held(), ["e: x", "b: x y y2", "c: w w2"]);
});

test("a full browser that refuses the side copy, or the game after it: the other tab's game keeps the place", () => {
  for (const refuses of [(key: string) => key.includes(":side:"), (key: string) => !key.includes(":side:"), () => true]) {
    const { store, held } = placeOf(tabGame("a", ["x"]));
    browser.full = refuses;
    takePlace(store, tabGame("b", ["y"]));
    assert.deepEqual(held(), ["a: x"], String(refuses));
    browser.full = () => false; // room again: the next write takes the place
    takePlace(store, tabGame("b", ["y", "y2"]));
    assert.deepEqual(held(), ["b: y y2", "a: x"]);
  }
});

test("a write of the same game, by its tab or another on the same line, needs no room for a side copy", () => {
  const same = { started: "one start" }, { store, held } = placeOf(tabGame("a", ["x"], same));
  browser.full = key => key.includes(":side:");
  takePlace(store, tabGame("a", ["x", "y"], same));
  assert.deepEqual(held(), ["a: x y"]);
  takePlace(store, tabGame("b", ["x", "y", "z"], same));
  assert.deepEqual(held(), ["b: x y z"]);
});

// Such a tab writes with no look and no run, from before a deploy
test("an earlier build's tab that plays on: its game has one side copy, at its latest moves, and this tab's stays its own", () => {
  for (const [id, key] of [["its id", "its id"], [undefined, "its start"]] as const) {
    const older = (...moves: string[]) => tabGame("", moves, { run: undefined, started: "its start", id });
    const { store } = placeOf(older("x")), sides = () => store.sides.all().map(k => [runOf(k), k.moves]);
    takePlace(store, tabGame("a", ["y"]));
    store.keep(older("x", "x2")); // it takes the place back
    takePlace(store, tabGame("a", ["y", "y2"]));
    assert.deepEqual([store.load()?.run, sides()], ["a", [[key, ["x", "x2"]]]]);
  }
});

test("a takeback of the game's own moves makes no side copy", () => {
  const { store, held } = placeOf(tabGame("a", ["x", "y", "z"]));
  takePlace(store, tabGame("a", ["x"], { undone: [{ at: 3, undone: ["z", "y"] }] }));
  assert.deepEqual(held(), ["a: x"]);
});

test("a takeback undoes the bot's turn after the player's last turn, then that turn", () => {
  // The words' game: the player (0) moves twice, the bot (1) twice, the player once.
  assert.equal(takebackCount([0, 0, 1, 1, 0], 0), 1); // the player's turn under way: its one move
  assert.equal(takebackCount([0, 0, 1, 1], 0), 4); // the bot's turn, then the player's
  assert.equal(takebackCount([1, 1], 0), 0); // nothing of the player's yet
  assert.equal(takebackCount([], 1), 0);
  // The moves brought are the game's start (design 24, item 4): a takeback stops at them.
  assert.equal(takebackCount([0, 0, 1, 1], 0, 4), 0); // nothing played against the bot yet
  assert.equal(takebackCount([0, 0, 1, 1, 0, 0, 1, 1], 0, 4), 4);
  assert.equal(takebackCount([0, 0, 1, 1], 0, 1), 3); // the start at a turn's second move: not the move before it
});

test("the results and the player's outcome", () => {
  assert.equal(resignResult(0), "r+R");
  assert.equal(resignResult(1), "b+R");
  assert.deepEqual([scoreResult([12.5, 0]), scoreResult([3, 6]), scoreResult([4, 4])], ["b+12.5", "r+3", "0"]);
  assert.equal(practiceOutcome([10, 2], 0, false), "won");
  assert.equal(practiceOutcome([10, 2], 1, false), "lost");
  // One rule for a draw, the record's: a tie is "0" and a draw, and a floating-point error in a sum of areas does not
  // break it. A margin under the record's six decimals is a draw, and any other margin is a win, 0.03 too.
  assert.deepEqual([scoreResult([0.1 + 0.2, 0.3]), practiceOutcome([0.1 + 0.2, 0.3], 0, false)], ["0", "draw"]);
  assert.deepEqual([scoreResult([5.0000004, 5]), practiceOutcome([5.0000004, 5], 1, false)], ["0", "draw"]);
  assert.deepEqual([scoreResult([5, 5.03]), practiceOutcome([5, 5.03], 1, false)], ["r+0.03", "won"]);
  assert.equal(practiceOutcome([5, 5.01], 0, false), "lost");
  assert.equal(practiceOutcome([10, 2], 0, true), "resigned");
});

test("a game that stopped says why in the site's words, with the site's bot, and what the player can do", () => {
  assert.equal(stoppedLine("unstarted", "Bot"), "Bot did not start. Load the page again.");
  assert.equal(stoppedLine("refused", "Bot"), "Bot cannot continue this game. Abort the game. Then start a new game.");
  assert.equal(stoppedLine("threw", "Bot"), "Bot has an error. Abort the game. Then start a new game.");
  assert.equal(stoppedLine("crashed", "Bot"), "Bot stopped. Load the page again.");
  assert.equal(stoppedLine("page", "Bot"), "The page has an error. Abort the game. Then load the page again.");
  for (const line of ["starting", "human", "bot", "over", "resigned", "failed", "toString"])
    assert.equal(stoppedLine(line, "Bot"), null, line);
});

test("the lines on a last game that the page could not make, set aside or save: what is so, and what a new game does", () => {
  assert.deepEqual(UNMADE_LINES, {
    unmade: "The page has an error. Start a new game.",
    fault: "The page has an error. Your last game is not in Your games. To try to open that game again, load the page again. "
      + "If you start a new game, you can lose that game.",
    unread: "The page cannot read your last game. That game is not in Your games. If you start a new game, you lose that game.",
    unkept: "To open that game again, load the page again. If you start a new game, you can lose that game.",
    unsaved: "The page has an error. Your last game is not in Your games. When you start a new game, the page tries again to "
      + "put your last game into Your games.",
  });
});

test("the bot's GTP: its answers, its settings with the site's half-life, and its name", () => {
  assert.equal(gtpAnswer("= north\n\n"), "north");
  assert.throws(() => gtpAnswer("? illegal move"), /illegal move/);
  assert.throws(() => gtpAnswer("north"), /not a GTP response/);
  assert.deepEqual(settingsCommands({ network: "new", visits: 32, variety: "medium" }, 11.5), [
    "kata-set-param maxVisits 32", "kata-set-param chosenMoveTemperatureEarly 0.8", "kata-set-param chosenMoveTemperature 0.3",
    "kata-set-param chosenMoveTemperatureHalflife 11.5",
  ]);
  assert.equal(botLabel("Test Bot 1", { network: "new", visits: 1, variety: "low" }), "Test Bot 1, 1 visit, Low variety");
  // A komi after the settings, and none at komi 0: such a game plays as before the komi.
  const bot = { network: "new", visits: 32, variety: "low" } as const;
  assert.deepEqual(settingsCommands(bot, 19, -300).at(-1), "komi -300");
  assert.deepEqual(settingsCommands(bot, 19, 0), settingsCommands(bot, 19));
  assert.equal(settingsCommands(bot, 19).length, 4);
});

test("the komi: any whole number from -3,000 to 3,000 on the card, from the player's side, Red's in the game", () => {
  for (const k of [0, 1, -1, 125, -3000, 3000]) assert.equal(komiTaken(k), true, String(k));
  for (const k of [3001, -3050, 0.5, "300", null, NaN]) assert.equal(komiTaken(k), false, String(k));
  // The player's head start of 300 points: Red's komi 300 when the player is Red, -300 when Blue, and back.
  assert.deepEqual([komiSide(300, 1), komiSide(300, 0), komiSide(-300, 0), komiSide(0, 0)], [300, -300, 300, 0]);
  assert.equal(Object.is(komiSide(0, 0), -0), false);
  assert.equal(komiHelp(300), "You start 300 points ahead.");
  assert.equal(komiHelp(-1500, "StampDuty"), "StampDuty starts 1,500 points ahead.");
  assert.equal(komiHelp(1), "You start 1 point ahead.");
  assert.equal(komiHelp(0), "Neither side starts ahead, as in a game online.");
  // A game's line: Red's komi -300 is Blue's head start, the player's when Blue, the bot's when Red; none at 0
  assert.equal(komiLine({ komi: -300, human: 0 }, "StampDuty"), "You start 300 points ahead.");
  assert.equal(komiLine({ komi: -300, human: 1 }, "StampDuty"), "StampDuty starts 300 points ahead.");
  assert.equal(komiLine({ human: 1 }), "");
});

// A test game with two board sizes, whose komi is the second player's, in half points, with a range for each size.
const halves = (largest: number): KomiRule => ({
  largest, grain: 0.5, step: 1, whose: "second", what: "Points added to Second's count.",
  help: komi => `Second's komi is ${komi}.`, ends: () => ["Less", "More"], typed: "Type a multiple of 0.5",
});

test("a game's own komi rule: half points, in its range, and the second player's on each side", () => {
  const rule = halves(2);
  for (const k of [0, 0.5, -0.5, 1.5, 2, -2]) assert.equal(komiTaken(k, rule), true, String(k));
  for (const k of [2.5, -3, 0.25, "1", null, NaN]) assert.equal(komiTaken(k, rule), false, String(k));
  // The card's komi is the engine's: the player's side does not turn it
  assert.deepEqual([komiSide(1.5, 1, rule), komiSide(1.5, 0, rule), komiSide(-0.5, 0, rule)], [1.5, 1.5, -0.5]);
  // The rule of a game that gives none, as the card shows it
  assert.deepEqual([HEAD_START.largest, HEAD_START.grain, HEAD_START.step, HEAD_START.whose], [3000, 1, 50, "player"]);
  assert.deepEqual(HEAD_START.ends("StampDuty"), ["StampDuty ahead", "You ahead"]);
});

// Its sizes, the first one the card's: an empty board has only dots. The big board takes a komi to 2, and the small one
// to 1.
const BIG = { name: "4x4", start: ".... 1" }, SMALL = { name: "3x3", start: "... 1" };
const RULES: PracticeRules = { sizes: [BIG, SMALL], komi: start => halves((start ?? BIG.start).startsWith("....") ? 2 : 1) };

test("a game's own komi in words, by the rule at the game's start", () => {
  const named: PracticeRules = { komi: start => ({ ...halves(2), help: komi => `Second has ${komi} on ${start}.` }) };
  assert.equal(komiLine({ komi: 1.5, human: 0, start: SMALL.start }, "Bot", named), "Second has 1.5 on ... 1.");
  assert.equal(komiLine({ komi: -0.5, human: 1 }, "Bot", named), "Second has -0.5 on null.");
  assert.equal(komiLine({ human: 0, start: SMALL.start }, "Bot", named), "");
});

test("the choices of a game with sizes keep the size, and a komi in that size's range", () => {
  const store = choicesStore("test:sizes", "new", id => id === "new", RULES);
  assert.equal(store.defaults().size, "4x4");
  const chosen = { bot: { network: "new", visits: 8, variety: "low" as const }, komi: -1.5, side: "red" as const, name: "", size: "4x4" };
  store.save(chosen);
  assert.deepEqual(store.load(), chosen);
  store.save({ ...chosen, komi: 0.5, size: "3x3" });
  assert.deepEqual([store.load().size, store.load().komi], ["3x3", 0.5]);
  store.save({ ...chosen, size: "3x3" }); // past the small board's range
  assert.equal(store.load().komi, 0);
  store.save({ ...chosen, size: "9x9" }); // a size that the site does not offer
  assert.equal(store.load().size, "4x4");
  assert.equal("size" in choicesStore("test:choices", "new", () => true).load(), false); // a game with one board
});

test("the game in progress of a game with sizes: a komi in the range of its start's size", () => {
  const store = keptStore("test:sized-game", RULES);
  const game: KeptPractice = {
    version: 1, bot: { network: "new", visits: 16, variety: "low" }, human: 1, name: "", seed: 7, moves: [], builds: [],
    started: "2026-10-30T00:00:00Z", start: BIG.start, komi: 1.5,
  };
  store.keep(game);
  assert.deepEqual(store.load(), game);
  store.keep({ ...game, start: SMALL.start });
  assert.equal(store.load(), null);
  // The page takes the rules from the store (PracticePage.gameRules)
  assert.equal(store.rules, RULES);
  assert.equal(keptStore("test:game").rules, undefined);
});

// Practice from a position (design 24, item 4): the Analysis board's way in, and the game that starts from it.
test("Practice's address from a position: the set-up start, and the moves from it, as a record", () => {
  assert.equal(practiceHref(null, []), "/practice");
  assert.equal(practiceHref(undefined, ["north", "east"]), "/practice#record=north+east");
  assert.equal(practiceHref("a b 1", []), "/practice#position=a+b+1");
  assert.equal(practiceHref("a b 1", ["north"]), "/practice#position=a+b+1&record=north");
});

test("a new game's practice_from: the standard start, the Analysis board's position, or its set-up start", () => {
  assert.equal(practiceFrom(null), "new");
  assert.equal(practiceFrom({ start: null, moves: ["north"] }), "analysis_board");
  assert.equal(practiceFrom({ start: "s", moves: [] }), "set_up_start");
  assert.equal(practiceFrom({ start: "s", moves: ["north"] }), "set_up_start");
});

test("the settings card's line on a start brought, in the game's word for a move", () => {
  const edge: [string, string] = ["edge", "edges"];
  assert.equal(broughtLine({ start: null, moves: ["a"] }, edge), "The game starts after the record's 1 edge.");
  assert.equal(broughtLine({ start: "s", moves: [] }, edge), "The game uses the set-up start from the Analysis board.");
  assert.equal(broughtLine({ start: "s", moves: ["a", "b"] }, ["move", "moves"]),
               "The game uses the set-up start from the Analysis board. It starts after the record's 2 moves.");
});

test("a new game: the choices, the player's side, and a start brought, whose moves the game counts as its start", () => {
  const choices = { bot: { network: "new", visits: 16, variety: "low" as const }, komi: 300, side: "red" as const, name: " Ada " };
  const plain = newPractice(choices, null);
  assert.equal(plain.human, 1);
  assert.equal(plain.name, "Ada");
  assert.equal(plain.komi, 300); // the player's head start, as Red's komi
  assert.deepEqual(plain.moves, []);
  assert.equal("start" in plain || "brought" in plain, false);
  const from = newPractice({ ...choices, komi: 0, side: "blue" }, { start: "s", moves: ["north", "east"] });
  assert.equal(from.human, 0);
  assert.equal("komi" in from, false);
  assert.deepEqual([from.start, from.moves, from.brought], ["s", ["north", "east"], 2]);
  // A start alone: no moves brought. Random takes the side from the random number.
  const alone = newPractice({ ...choices, side: "random" }, { start: "s", moves: [] }, () => 0.7);
  assert.deepEqual([alone.human, alone.start, alone.brought], [1, "s", undefined]);
  assert.equal(newPractice({ ...choices, side: "random" }, null, () => 0.2).human, 0);
});

test("the move list's turns: the moves of one player in a row, each with its position's index", () => {
  const played = [{ player: 0, word: "a" }, { player: 1, word: "b" }, { player: 1, word: "c" }, { player: 0, word: "d" }] as const;
  assert.deepEqual(turnsOf(played, m => m.word.toUpperCase()), [
    { player: 0, moves: [{ text: "A", at: 1 }] },
    { player: 1, moves: [{ text: "B", at: 2 }, { text: "C", at: 3 }] },
    { player: 0, moves: [{ text: "D", at: 4 }] },
  ]);
  assert.deepEqual(turnsOf([], () => ""), []);
});

test("the points bar's settings: kept under the site's key, the bar on and horizontal at first, an area only where offered", () => {
  const store = scoreStore("test:score", true);
  assert.deepEqual(store.load(), { bar: true, area: false, form: "bar" });
  store.save({ bar: false, area: true, form: "gauge" });
  assert.equal(browser.getItem("test:score"), '{"bar":false,"area":true,"form":"gauge"}');
  assert.deepEqual(store.load(), { bar: false, area: true, form: "gauge" });
  // A game with no area keeps the same values, with the area off
  assert.deepEqual(scoreStore("test:score", false).load(), { bar: false, area: false, form: "gauge" });
  browser.setItem("test:score", '{"form":"sideways"}');
  assert.deepEqual(store.load(), { bar: true, area: false, form: "bar" });
});

test("the upright bar and its room left of the board: the bar, its area's lane and its gap to the board", () => {
  assert.deepEqual([upright({ bar: true, area: false, form: "gauge" }), upright({ bar: false, area: false, form: "gauge" }),
                    upright({ bar: true, area: false, form: "bar" })], [true, false, false]);
  assert.equal(gaugeWidth({ bar: true, area: false, form: "gauge" }), "1.375rem");
  assert.equal(gaugeWidth({ bar: true, area: true, form: "gauge" }), "1.875rem");
  assert.equal(gaugeWidth({ bar: true, area: true, form: "bar" }), "0px");
  assert.equal(gaugeWidth({ bar: false, area: false, form: "gauge" }), "0px");
});

test("a size's empty board is a standard start: the address names the size, and the event and the card no set-up start", () => {
  assert.equal(practiceHref(SMALL.start, ["north"], RULES), "/practice#size=3x3&record=north");
  assert.equal(practiceHref(BIG.start, [], RULES), "/practice#size=4x4");
  assert.equal(practiceHref("a... 2", ["north"], RULES), "/practice#position=a...+2&record=north");
  assert.equal(practiceFrom({ start: SMALL.start, moves: [] }, RULES), "new");
  assert.equal(practiceFrom({ start: SMALL.start, moves: ["north"] }, RULES), "analysis_board");
  assert.equal(practiceFrom({ start: "a... 2", moves: [] }, RULES), "set_up_start");
  const word = ["move", "moves"] as const;
  assert.equal(broughtLine({ start: SMALL.start, moves: ["north"] }, word, RULES), "The game starts after the record's 1 move.");
  assert.equal(broughtLine({ start: "a... 2", moves: [] }, word, RULES), "The game uses the set-up start from the Analysis board.");
});

test("a new game of a game with sizes: the chosen size's empty board as its start, and the second player's komi", () => {
  const choices = { bot: { network: "new", visits: 16, variety: "low" as const }, komi: 0.5, side: "blue" as const, name: "", size: "3x3" };
  const plain = newPractice(choices, null, Math.random, RULES);
  assert.deepEqual([plain.start, plain.komi, plain.human], [SMALL.start, 0.5, 0]);
  const from = newPractice(choices, { start: BIG.start, moves: ["north"] }, Math.random, RULES); // the start brought counts
  assert.deepEqual([from.start, from.moves, from.brought], [BIG.start, ["north"], 1]);
  // The card's komi rule goes by the same start
  assert.deepEqual([nextStart(choices, null, RULES), nextStart(choices, { start: BIG.start, moves: [] }, RULES)], [SMALL.start, BIG.start]);
  assert.equal(nextStart({}, { start: null, moves: ["north"] }), null); // a game with one board
});

test("the player's outcome by the game's own result, where the scores do not decide it", () => {
  const road = { winner: 1, words: "Second won by a road" } as const;
  assert.equal(practiceOutcome([10, 2], 0, false, road), "lost");
  assert.equal(practiceOutcome([10, 2], 1, false, road), "won");
  assert.equal(practiceOutcome([10, 2], 0, false, { winner: null, words: "A draw by the rules" }), "draw");
  assert.equal(practiceOutcome([10, 2], 1, true, road), "resigned");
});

test("the move list's rows by the notation's numbers: two turns a row, from the number of the start", () => {
  const turns = turnsOf(["a", "b", "c"].map((word, i) => ({ player: (i % 2) as 0 | 1, word })), m => m.word);
  const numbers = (count: number) => ({ turn: Math.floor(count / 2) + 1, first: count % 2 === 0 });
  const rows = (count: number) =>
    numberedRows(turns, (_, k) => numbers(count + k)).map(r => [r.number, r.continued, r.turns.map(t => t.moves[0].text)]);
  assert.deepEqual(rows(0), [[1, false, ["a", "b"]], [2, false, ["c"]]]);
  // A start with three moves played: the first row starts in its middle
  assert.deepEqual(rows(3), [[2, true, ["a"]], [3, false, ["b", "c"]]]);
  assert.deepEqual(numberedRows([], () => numbers(0)), []);
});

test("the points bar's words: whole points of Blue and Red, or the game's own names, unit and numbers", () => {
  assert.equal(scoreTitle([12.6, 3], null), "Points: Blue 13, Red 3");
  assert.equal(scoreTitle([12.6, 3], [4.2, 0]), "Points: Blue 13, Red 3. Area: Blue 4, Red 0");
  const words = { names: ["First", "Second"], unit: "Stones", format: (n: number) => n.toFixed(1) } as const;
  assert.equal(scoreTitle([12, 3.5], null, words), "Stones: First 12.0, Second 3.5");
});
