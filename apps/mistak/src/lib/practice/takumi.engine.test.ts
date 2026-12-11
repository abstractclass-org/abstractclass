import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { PracticeLibrary } from "@abstractclass/engine/library.ts";
import { withKomi } from "@abstractclass/analysis/game.ts";
import { gtpAnswer, gtpColor, practiceOutcome } from "@abstractclass/practice/practice.ts";
import { resultAt } from "@abstractclass/analysis/result.ts";
import { PLAYER_OF } from "../board/described.ts";
import { parseRecord } from "../game/record.ts";
import { emptyBoard } from "../game/tps.ts";
import { APP, NEEDS_ENGINE, nodeRules } from "../review/nodeRules.ts";
import { recordChecked, takQuery } from "../review/recordCheck.ts";
import { ownResult, positionOf } from "../review/tak.ts";
import { botCommands, NETWORKS, playedOf, practiceRecord, startOfGame, type KeptPractice } from "./takumi.ts";

// Practice's games by the engine's rules and its practice bot, on the CPU in Node from the site's static/engine:
// without its files, this is skipped. The bot runs the one-thread form at 1 visit: what it plays means nothing here,
// as each test checks the game's flow and its ends, not the bot's play. The positions are made by hand.
const manifestPath = join(APP, "static", "engine", "manifest.json");
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : null;
const file = (kind: string): string | null => {
  const found = manifest?.artifacts.find((a: { kind: string }) => a.kind === kind) as { url: string } | undefined;
  return found ? join(APP, "static", found.url) : null;
};
const NEEDS_BOT = NEEDS_ENGINE || (file("practice-module") ? false : "no practice bot in static/engine (npm run engine)");

/** The practice bot, after `tak-start`: each command's answer, or the bot's refusal as an error. */
async function startBot(): Promise<(line: string) => string> {
  const library = await import(pathToFileURL(file("practice-library")!).href) as PracticeLibrary;
  const bot = await library.createPracticeBot(await WebAssembly.compile(readFileSync(file("practice-module")!)));
  bot.setModel(readFileSync(file("model")!));
  const command = (line: string) => gtpAnswer(bot.command(line) as string);
  command("tak-start 1");
  return command;
}

const game = (more: Partial<KeptPractice>): KeptPractice => ({
  version: 1, bot: { network: NETWORKS[0].id, visits: 1, variety: "high" }, human: 0, name: "", seed: 1, moves: [],
  builds: ["engine-test"], started: "2026-12-11T12:00:00", ...more,
});
const rules = NEEDS_ENGINE ? null : await nodeRules();
/** A kept game's positions by the rules, with its komi. */
function positions(k: KeptPractice) {
  const { setUp, size } = startOfGame(k);
  return rules!.describeGame(takQuery(setUp, size, k.moves, k.komi));
}
/** The result that the rules give after a game's moves, and what the page reads of it: the words' winner. */
async function end(k: KeptPractice) {
  const described = await positions(k), last = described.at(-1)!;
  return { result: last.outcome?.result ?? null, shown: withKomi(positionOf(last), k.komi ?? 0), described };
}

for (const size of [5, 6]) {
  test(`a whole game on ${size}x${size}: each of the bot's moves is legal, and the record passes the import's check`,
       { skip: NEEDS_BOT }, async () => {
    const bot = await startBot(), k = game({ start: emptyBoard(size), komi: 1.5 });
    for (const line of botCommands(k.bot, size, k.komi)) bot(line);
    let last = (await positions(k)).at(-1)!;
    while (!last.outcome && k.moves.length < 400) {
      const { setUp } = startOfGame(k);
      const { legal } = await rules!.describe(takQuery(setUp, size, k.moves, k.komi));
      const move = bot(`genmove ${gtpColor(PLAYER_OF[last.mover])}`);
      assert.ok(legal.includes(move), `ply ${k.moves.length + 1}: ${move}`);
      k.moves.push(move);
      last = (await positions(k)).at(-1)!;
    }
    assert.ok(last.outcome, `no end after ${k.moves.length} plies`);
    const described = await positions(k);
    const played = k.moves.map((m, i) => playedOf(m, described[i], described[i + 1]));
    const record = parseRecord(practiceRecord(k, played.map(m => m.flattened), last.outcome.result, "normal"));
    const checked = await recordChecked(rules!, record);
    assert.equal(checked.problem, null);
    assert.equal(checked.outcome?.result, record.result);
  });
}

test("each of the first two plies places the opponent's flat, for the player and for the bot", { skip: NEEDS_BOT }, async () => {
  const bot = await startBot(), k = game({ start: emptyBoard(6) });
  for (const line of botCommands(k.bot, 6)) bot(line);
  const { legal } = await rules!.describe(takQuery(undefined, 6, []));
  assert.ok(legal.every(move => /^[a-f][1-6]$/.test(move)), "flats only");
  bot("play b a1");
  const reply = bot("genmove w");
  k.moves.push("a1", reply);
  const [, first, second] = await positions(k);
  assert.deepEqual(first.stacks.a1, [["black", "flat"]]);
  assert.deepEqual(second.stacks[reply], [["white", "flat"]]);
});

test("a takeback in the first two plies gives the bot the start again", { skip: NEEDS_BOT }, async () => {
  const bot = await startBot();
  for (const line of botCommands(game({}).bot, 6)) bot(line);
  bot("play b a1");
  bot("genmove w");
  bot("undo");
  bot("undo");
  assert.throws(() => bot("undo"));
  assert.throws(() => bot("play b Sa1")); // a wall: the first ply places a flat alone
  bot("play b a1");
});

test("a game from a set-up start: the bot takes the position, then its moves", { skip: NEEDS_BOT }, async () => {
  const bot = await startBot(), k = game({ start: "x5/x5/x5/2,2,x3/1,1,x3 1 3", moves: ["Ce5", "Sd5"] });
  const { setUp, size } = startOfGame(k), described = await positions(k);
  for (const line of botCommands(k.bot, size)) bot(line);
  bot(`tak-set-position ${setUp}`);
  for (const [i, move] of k.moves.entries()) bot(`play ${gtpColor(PLAYER_OF[described[i].mover])} ${move}`);
  const { legal } = await rules!.describe(takQuery(setUp, size, k.moves));
  assert.ok(legal.includes(bot("genmove b")));
});

test("a road ends the game, with its result in PTN and the player's outcome", { skip: NEEDS_ENGINE }, async () => {
  const k = game({ start: "x5/x5/x5/2,2,2,2,x/1,1,1,1,x 1 5", moves: ["e1"], komi: 3 });
  const { result, shown } = await end(k);
  assert.equal(result, "R-0"); // a komi does not change a road
  assert.equal(shown.result?.words, "White won by a road");
  assert.equal(ownResult(result)!.words, "White won by a road");
  assert.equal(practiceOutcome(shown.scores, 0, false, shown.result), "won");
  assert.equal(practiceOutcome(shown.scores, 1, false, shown.result), "lost");
});

// A chequered 5x5 board with one square empty: after White's last flat, White has 13 flats and Black 12, with no road.
const CHEQUERED = "1,2,1,2,1/2,1,2,1,2/1,2,1,2,1/2,1,2,1,2/1,2,1,2,x 1 13";

test("the flat count ends the game, with the komi in the result, the scores and the player's outcome",
     { skip: NEEDS_ENGINE }, async () => {
  for (const [komi, result, outcome] of [[0, "F-0", "won"], [0.5, "F-0", "won"], [1, "1/2-1/2", "draw"],
                                         [1.5, "0-F", "lost"], [-2, "F-0", "won"]] as const) {
    const k = game({ start: CHEQUERED, moves: ["e1"], komi });
    const at = await end(k);
    assert.equal(at.result, result, `komi ${komi}`);
    assert.equal(at.shown.over, true);
    assert.equal(practiceOutcome(at.shown.scores, 0, false, at.shown.result), outcome, `komi ${komi}`);
    const shown = resultAt(at.shown), kept = ownResult(at.result)!;
    assert.equal(shown.winner, kept.winner, `komi ${komi}: the page's result and the record's`);
  }
});

test("50 plies with no placement and no flattening are a draw", { skip: NEEDS_ENGINE }, async () => {
  const round = ["a1>", "e5<", "b1<", "d5>"];
  const moves = Array.from({ length: 50 }, (_, i) => round[i % 4]);
  const k = game({ start: "x4,2/x5/x5/x5/1,x4 1 2", moves });
  const { result, shown, described } = await end(k);
  assert.equal(described.at(-2)!.outcome, null);
  assert.equal(result, "1/2-1/2");
  assert.equal(shown.result?.words, "A draw by the 50-ply rule");
  assert.equal(practiceOutcome(shown.scores, 0, false, shown.result), "draw");
});
