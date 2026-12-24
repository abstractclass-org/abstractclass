import { test } from "node:test";
import assert from "node:assert/strict";
import { komiLine, komiRule, komiTaken, newPractice, nextStart, practiceHref } from "@abstractclass/practice/practice.ts";
import { practiceEvents } from "@abstractclass/practice/practiceEvents.ts";
import { parseRecord, takeRecord } from "../game/record.ts";
import { emptyBoard } from "../game/tps.ts";
import { ownResult } from "../review/tak.ts";
import { botCommands, botName, NETWORKS, networkName, PRACTICE_EVENT, PRACTICE_RULES, practiceChoices, practiceRecord,
         resignedResult, startOfGame, type KeptPractice } from "./takumi.ts";

const BOT = { network: NETWORKS[0].id, visits: 64, variety: "low" } as const;
const SET_UP = "x5/x5/x5/x5/1,2,x3 1 2";
const kept = (more: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: { ...BOT }, human: 0, name: "", seed: 1, moves: [], builds: ["engine-a", "engine-b"],
  started: "2026-12-11T12:00:00", start: emptyBoard(6), ...more,
});

test("the card has 6x6 at first, and komi 0", () => {
  const choices = practiceChoices.defaults();
  assert.equal(choices.size, "6x6");
  assert.equal(choices.komi, 0);
  assert.equal(nextStart(choices, null, PRACTICE_RULES), emptyBoard(6));
  assert.equal(nextStart({ size: "5x5" }, null, PRACTICE_RULES), emptyBoard(5));
});

test("the komi is in half flats, within the size's range", () => {
  const five = komiRule(PRACTICE_RULES, emptyBoard(5)), six = komiRule(PRACTICE_RULES, emptyBoard(6));
  for (const komi of [0, 0.5, -0.5, 2.5, 3, -3]) assert.ok(komiTaken(komi, five), `5x5: ${komi}`);
  for (const komi of [3.5, -3.5, 0.25, 5]) assert.ok(!komiTaken(komi, five), `5x5: ${komi}`);
  for (const komi of [3.5, 5, -5]) assert.ok(komiTaken(komi, six), `6x6: ${komi}`);
  for (const komi of [5.5, -5.5, 15]) assert.ok(!komiTaken(komi, six), `6x6: ${komi}`);
});

test("the komi is Black's, whichever side the player has", () => {
  for (const side of ["blue", "red"] as const) {
    const game = newPractice({ ...practiceChoices.defaults(), komi: 2, side }, null, () => 0.5, PRACTICE_RULES);
    assert.equal(game.komi, 2, side);
    assert.equal(komiLine(game, "Takumi", PRACTICE_RULES), "Black's flat count gets 2 flats.", side);
  }
  const rule = komiRule(PRACTICE_RULES, emptyBoard(6));
  assert.equal(rule.help(1, "Takumi"), "Black's flat count gets 1 flat.");
  assert.equal(rule.help(-1.5, "Takumi"), "Black's flat count loses 1.5 flats.");
});

test("the bot gets the size before the komi, and no komi at 0", () => {
  const commands = botCommands(BOT, 5, -1.5);
  assert.equal(commands[0], "boardsize 5");
  assert.equal(commands.at(-1), "komi -1.5");
  assert.ok(commands.includes("kata-set-param maxVisits 64"));
  assert.ok(!botCommands(BOT, 6).some(c => c.startsWith("komi")));
});

test("a game's start gives its size, and a set-up start only where it is one", () => {
  assert.deepEqual(startOfGame({ start: emptyBoard(5) }), { setUp: undefined, size: 5 });
  assert.deepEqual(startOfGame({ start: SET_UP }), { setUp: SET_UP, size: 5 });
  assert.throws(() => startOfGame({}), /the game's start/);
  assert.throws(() => startOfGame({ start: "nonsense" }), /the game's start/);
});

test("the Analysis board's address gives a size by its name, and a set-up start as TPS", () => {
  assert.equal(practiceHref(emptyBoard(5), ["a1"], PRACTICE_RULES), "/practice#size=5x5&record=a1");
  assert.equal(practiceHref(SET_UP, [], PRACTICE_RULES), `/practice#${new URLSearchParams({ position: SET_UP })}`);
});

test("a game from the standard start is a record in PTN, which the import takes", () => {
  const text = practiceRecord(kept({ moves: ["a1", "f6", "b2"], human: 1, name: "Ada", komi: 2.5 }),
                              [false, false, false], "*");
  const record = takeRecord(text);
  assert.deepEqual(record.moves, ["a1", "f6", "b2"]);
  assert.equal(record.komi, 2.5);
  assert.equal(record.tags.Event, PRACTICE_EVENT);
  assert.equal(record.tags.Player1, botName(BOT));
  assert.equal(record.tags.Player2, "Ada");
  assert.equal(record.tags.Size, "6");
  assert.equal(record.tags.Date, "2026.12.11");
  assert.match(record.tags.Bot, /64 visits a move, Low variety, engine engine-a, then engine-b$/);
  for (const tag of ["Blue", "Red", "TPS", "Termination", "Result", "Position"]) assert.equal(record.tags[tag], undefined, tag);
  assert.match(text, /\n1\. a1 f6\n2\. b2 \*\n$/);
});

test("a set-up start goes in the TPS tag, and a flattening has its mark", () => {
  const text = practiceRecord(kept({ start: "x5/x5/x5/x5/1C,2S,x3 1 5", moves: ["a1>", "e5"] }), [true, false], "*");
  const record = parseRecord(text);
  assert.equal(record.tags.TPS, "x5/x5/x5/x5/1C,2S,x3 1 5");
  assert.equal(record.tags.Size, "5");
  assert.deepEqual(record.marked, [true, false]);
  assert.match(text, /\n5\. a1>\* e5 \*\n$/);
});

test("a resignation is the bot's win in PTN, with its termination", () => {
  for (const [human, result, words] of [[0, "0-1", "Black won"], [1, "1-0", "White won"]] as const) {
    assert.equal(resignedResult(human), result);
    const record = parseRecord(practiceRecord(kept({ human, moves: ["a1"] }), [false], resignedResult(human), "resignation"));
    assert.equal(record.result, result);
    assert.equal(record.tags.Result, result);
    assert.equal(record.tags.Termination, "resignation");
    assert.ok(ownResult(record.result)!.words.startsWith(words));
  }
});

test("a game with komi 0 has no Komi tag", () => {
  assert.equal(parseRecord(practiceRecord(kept({ moves: ["a1"] }), [false], "*")).tags.Komi, undefined);
});

// The Practice page gives the events the site's networkName: the name of a network that the site ships (its id while the
// lock gives it no name, as the test network), and else the id.
test("a game's events name its network as the site does", () => {
  const { practiceParams } = practiceEvents(networkName);
  assert.equal(practiceParams(kept(), "cpu", 4).network, NETWORKS[0].name);
  assert.equal(practiceParams(kept({ bot: { ...BOT, network: "gone" } }), "cpu", 4).network, "gone");
});
