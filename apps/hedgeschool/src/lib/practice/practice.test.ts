// Checks Practice's pure parts (hedgefund.ts, and @abstractclass/practice's practice.ts through it): the takeback's
// reach, the results, the GTP answers, the bot's commands, and the record, read back by the record's reader. Run: npm
// test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NETWORKS, networkName } from "#lib/analysis/engineSettings.ts";
import { parseRecord } from "#lib/game/record.ts";
import { practiceEvents } from "@abstractclass/practice/practiceEvents.ts";
import { BOT_NAME, botCommands, gtpAnswer, keptGame, komiLine, PRACTICE_RULES, practiceChoices, practiceOutcome, practiceRecord, practiceTurn,
         resignResult, scoreResult, takebackCount, VISIT_STOPS, visitsStop, type KeptPractice } from "./hedgefund.ts";

// The events' parameters with Hedge School's names of its networks, as its Practice page gives them.
const { practiceParams, practiceEndParams } = practiceEvents(networkName);

// The browser's local storage, in memory: Node has none.
const stored = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
} as Storage;

test("the saved choices keep any whole number of visits from 1 to 8,192, and else the default", () => {
  const visits = (v: unknown) => {
    practiceChoices.save({ bot: { network: NETWORKS[0].id, visits: v as number, variety: "low" }, komi: 0, side: "random", name: "" });
    return practiceChoices.load().bot.visits;
  };
  for (const v of [1, 3, 100, 1000, 1024, 5000, 8191, 8192]) assert.equal(visits(v), v);
  for (const v of [0, -4, 8193, 16384, 1.5, "64", null]) assert.equal(visits(v), 64);
});

test("a takeback undoes the bot's turn after the player's last turn, then that turn", () => {
  // Blue (0) is the player. Blue 1 edge, Red 2, Blue 2, Red 2.
  assert.equal(takebackCount([0, 1, 1, 0, 0, 1, 1], 0), 4);
  assert.equal(takebackCount([0, 1, 1, 0, 0], 0), 2); // the bot has not answered yet
  assert.equal(takebackCount([0, 1, 1, 0], 0), 1); // the player's turn is half played
  assert.equal(takebackCount([0], 0), 1);
  // Red (1) is the player: Blue's first edge is the bot's, and stays.
  assert.equal(takebackCount([0], 1), 0);
  assert.equal(takebackCount([0, 1, 1, 0, 0], 1), 4);
  assert.equal(takebackCount([], 0), 0);
});

test("the result from the scores, as the meaf.us reader writes it", () => {
  assert.equal(scoreResult([60.5, 48]), "b+12.5");
  assert.equal(scoreResult([10, 13]), "r+3");
  assert.equal(scoreResult([7, 7]), "0");
  assert.equal(scoreResult([1183.2292748917748, 1024.404761904762]), "b+158.824513");
  assert.equal(resignResult(0), "r+R"); // the player is Blue and resigns: Red, the bot, wins
  assert.equal(resignResult(1), "b+R");
});

test("a GTP answer gives its text, and an error throws with the bot's message", () => {
  assert.equal(gtpAnswer("= N9-Q10"), "N9-Q10");
  assert.equal(gtpAnswer("="), "");
  assert.throws(() => gtpAnswer("? illegal move in this position: A1-B1"), /illegal move in this position: A1-B1/);
});

test("the bot's commands set the visits and the variety", () => {
  assert.deepEqual(botCommands({ network: NETWORKS[0].id, visits: 64, variety: "low" }), [
    "kata-set-param maxVisits 64", "kata-set-param chosenMoveTemperatureEarly 0.5", "kata-set-param chosenMoveTemperature 0.1",
    "kata-set-param chosenMoveTemperatureHalflife 19",
  ]);
});

const game = (over: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: { network: NETWORKS[0].id, visits: 64, variety: "low" }, human: 0, name: "Ann", seed: 1,
  moves: ["D10-G10", "N9-Q10", "O9-Q10", "G10-K9"], builds: ["54486cd"], started: "2026-10-14T12:00:00Z", ...over,
});

test("the slider's stops are the doublings from 1 to 8,192, and a typed number shows at the doubling at or below it", () => {
  assert.deepEqual(VISIT_STOPS, [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192]);
  assert.deepEqual([1, 2, 3, 4, 7, 64, 100, 1000, 1023, 1024, 5000, 8191, 8192].map(v => VISIT_STOPS[visitsStop(v)]),
                   [1, 2, 2, 4, 4, 64, 64, 512, 512, 1024, 4096, 4096, 8192]);
});

test("the kept game comes back with any whole number of visits from 1 to 8,192, and not with others", () => {
  const visits = (v: unknown) => {
    keptGame.keep(game({ bot: { network: NETWORKS[0].id, visits: v as number, variety: "low" } }));
    return keptGame.load()?.bot.visits ?? null;
  };
  for (const v of [1, 3, 1000, 8192]) assert.equal(visits(v), v);
  for (const v of [0, 8193, 2.5, undefined]) assert.equal(visits(v), null);
  keptGame.keep(null);
});

test("the record names both sides and the bot, and reads back with its moves and cut marks", () => {
  const text = practiceRecord(game(), [0, 1, 1, 0], [false, false, true, false], "*");
  const r = parseRecord(text);
  assert.deepEqual(r.moves, ["D10-G10", "N9-Q10", "O9-Q10", "G10-K9"]);
  assert.deepEqual(r.marked, [false, false, true, false]);
  assert.equal(r.tags.Blue, "Ann");
  assert.equal(r.tags.Red, "HedgeFund 0.2 Lite, 64 visits, Low variety");
  assert.equal(r.tags.Event, "Hedge School practice");
  assert.equal(r.tags.Termination, undefined);
  assert.match(r.tags.Bot, /^HedgeFund 0\.2 Lite \(b10c128-s89066368-d17827487\), 64 visits a move, Low variety, engine 54486cd$/);
  assert.equal(r.result, "*");
  assert.match(text, /\n1\. D10-G10 2\. N9-Q10 O9-Q10x 3\. G10-K9 \*\n$/);
});

test("a game at a komi: the bot gets it, its record keeps it as Red's starting score, and a game at 0 records as before", () => {
  const bot = { network: NETWORKS[0].id, visits: 64, variety: "low" } as const;
  assert.equal(botCommands(bot, -300).at(-1), "komi -300");
  assert.deepEqual(botCommands(bot, 0), botCommands(bot));
  // The player (Blue) started 300 points ahead: Red's komi is -300
  const ahead = game({ komi: -300 });
  const r = parseRecord(practiceRecord(ahead, [0, 1, 1, 0], [false, false, true, false], "b+120.5", "normal"));
  assert.deepEqual([r.tags.Komi, r.komi, r.result], ["-300", -300, "b+120.5"]);
  assert.equal(komiLine(ahead, BOT_NAME, PRACTICE_RULES), "You start with a score of 300.");
  assert.equal(komiLine(game({ komi: -300, human: 1 }), BOT_NAME, PRACTICE_RULES), "HedgeFund starts with a score of 300.");
  assert.equal(komiLine(game(), BOT_NAME, PRACTICE_RULES), "");
  // The card's line at each komi: thousands separated, and at 0 the words that both sites have
  const { help, what } = PRACTICE_RULES.komi!(null);
  assert.equal(what, "The score that one side has before the first move.");
  assert.deepEqual([1, -3000, 0].map(n => help(n, BOT_NAME)),
    ["You start with a score of 1.", "HedgeFund starts with a score of 3,000.", "Neither side starts ahead, as in a game online."]);
  // A game kept from an earlier visit goes on with its komi; a game at 0 has no tag, as before the komi
  keptGame.keep(ahead);
  assert.equal(keptGame.load()?.komi, -300);
  keptGame.keep(null);
  assert.equal(practiceRecord(game({ komi: 0 }), [0, 1, 1, 0], [false, false, true, false], "*"),
               practiceRecord(game(), [0, 1, 1, 0], [false, false, true, false], "*"));
  assert.doesNotMatch(practiceRecord(game(), [0, 1, 1, 0], [false, false, true, false], "*"), /Komi/);
  // The player's head start is kept for the next game
  practiceChoices.save({ bot, komi: 250, side: "red", name: "" });
  assert.equal(practiceChoices.load().komi, 250);
});

test("a game kept with a network off the menu goes on with it, and names it: HedgeFund 0.1 Lite", () => {
  keptGame.keep(game({ bot: { network: "b10c128-s66625408-d13350730", visits: 64, variety: "low" } }));
  const k = keptGame.load()!;
  keptGame.keep(null);
  assert.equal(k.bot.network, "b10c128-s66625408-d13350730");
  const r = parseRecord(practiceRecord(k, [0, 1, 1, 0], [false, false, false, false], "*"));
  assert.equal(r.tags.Red, "HedgeFund 0.1 Lite, 64 visits, Low variety");
  assert.equal(practiceParams(k, "cpu", 4).network, "HedgeFund 0.1 Lite");
});

test("the saved choices of a network off the menu take the default", () => {
  practiceChoices.save({ bot: { network: "b10c128-s66625408-d13350730", visits: 64, variety: "low" }, komi: 0, side: "random", name: "" });
  assert.equal(practiceChoices.load().bot.network, "b10c128-s89066368-d17827487"); // HedgeFund 0.2 Lite
});

test("a game from a set-up start has its Position tag, and numbers its turns from the start's own (design 04)", () => {
  // Edge count 2: Red to play the second edge of turn 2, written `2...`.
  const second = game({ start: "A10-D10 Q10-T10 r1 0/0 2", moves: ["N9-Q10", "D10-G10", "G10-K9", "O9-Q10"] });
  assert.deepEqual(practiceTurn(second), { turn: 2, first: false });
  const text = practiceRecord(second, [1, 0, 0, 1], [false, false, false, false], "*");
  assert.match(text, /\[Position "A10-D10 Q10-T10 r1 0\/0 2"\]/);
  assert.match(text, /\n2\.\.\. N9-Q10 3\. D10-G10 G10-K9 4\. O9-Q10 \*\n$/);
  assert.deepEqual(parseRecord(text).moves, second.moves); // the reader takes only the start's own number
  // Edge count 3: Blue to play the first edge of turn 3.
  const first = game({ start: "A10-D10 Q10-T10 b2 0/0 3" });
  assert.match(practiceRecord(first, [0, 0, 1, 1], [false, false, false, false], "*"), /\n3\. D10-G10 N9-Q10 4\. O9-Q10 G10-K9 \*\n$/);
  assert.deepEqual(practiceTurn(game()), { turn: 1, first: true });
});

test("the player's side is \"You\" without a name, and a finished game has its result and termination", () => {
  const text = practiceRecord(game({ human: 1, name: " " }), [0, 1, 1, 0], [false, false, false, false], "b+R", "resignation");
  const r = parseRecord(text);
  assert.equal(r.tags.Red, "You");
  assert.equal(r.tags.Blue, "HedgeFund 0.2 Lite, 64 visits, Low variety");
  assert.equal(r.result, "b+R");
  assert.equal(r.tags.Termination, "resignation");
});

test("the events about a game carry its settings and counts as ranges, never a move or a name (design 17)", () => {
  const k = game({ human: 1, bot: { network: NETWORKS[1].id, visits: 256, variety: "medium" }, takebacks: 3, botTurns: 4, botMs: 9_000 });
  assert.deepEqual(practiceParams(k, "gpu", 16), {
    network: "HedgeFund 0.2", bot_visits: 256, bot_variety: "medium", practice_side: "red", bot_form: "gpu", cores: "9-16",
  });
  const end = practiceEndParams(k, "gpu", 16, "won", 61);
  assert.equal(end.practice_outcome, "won");
  assert.equal(end.edges, "60-89");
  assert.equal(end.practice_takebacks, "2-4");
  assert.equal(end.bot_seconds, "1-2"); // 9 s over 4 turns: 2.25 s a turn
  assert.ok(!JSON.stringify(end).includes("Ann") && !JSON.stringify(end).includes("D10-G10"));
  assert.equal(practiceEndParams(game(), "cpu", 4, "aborted", 1).bot_seconds, "none");
  assert.equal(practiceEndParams(game({ botTurns: 2, botMs: 500 }), "single", 2, "lost", 10).bot_seconds, "0"); // under a second
});

test("a game's outcome is the player's", () => {
  assert.equal(practiceOutcome([60, 50], 0, false), "won");
  assert.equal(practiceOutcome([60, 50], 1, false), "lost");
  assert.equal(practiceOutcome([50.02, 50], 1, false), "lost"); // a margin can be any number: 0.02 wins (design 24)
  assert.equal(practiceOutcome([50.0000004, 50], 1, false), "draw"); // under the record's six decimals: `0`
  assert.equal(practiceOutcome([60, 50], 0, true), "resigned");
});
