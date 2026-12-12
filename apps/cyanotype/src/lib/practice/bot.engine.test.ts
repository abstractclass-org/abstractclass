import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileOf, type Manifest } from "@abstractclass/engine/client.ts";
import { gtpText } from "@abstractclass/engine/gtp.ts";
import { hasEngine, nodeEngine, nodePracticeBot } from "@abstractclass/engine/node-engine.mjs";
import { hasJspi } from "@abstractclass/engine/library.ts";
import { SPREAD } from "./spreadGame.ts";

// The practice bot at 1 and 2 visits on a position of more views, where the bot before the engine's fix (abscls-csmy,
// build engine-217be61f) answered "genmove returned null location or illegal move": its passes of one visit found no
// candidate. Since protocol 0.7.1 (engine-70dfdc0f) the search gives its first pass's policy move, so the page offers 1
// to 8,192 visits. The bot runs on the CPU in Node, as the page runs it, from the site's static/engine: without its
// files, this is skipped. The threaded bot (abscls-8tl1.29) runs on its CPU evaluator, with the network's sizes of the
// manifest, as the site's worker sets it up (packages/practice/src/botFormsWorker.ts). Below 16 visits it searches with
// one thread. At this position, with two threads and the seed 1, it plays the one-thread bot's moves at 1, 4 and 8
// visits; with more threads a few positions get another move (design 33, "Practice against StampDuty"). With
// Enclosure's sizes, the library's default, its evaluations are wrong, and it plays other moves or traps. It needs
// JSPI, which Node 24.21 and later have with no flag: without it, its test is skipped.
//
// The position: the game SPREAD (spreadGame.ts), in which Blue's placements spread to the left until its legal
// placements needed two views. Blue moves next.

const app = join(import.meta.dirname, "..", "..", "..");
const manifest: Manifest | null = hasEngine(app) ? JSON.parse(readFileSync(join(app, "static", "engine", "manifest.json"), "utf8")) : null;
const file = (kind: Parameters<typeof fileOf>[1]) => manifest && fileOf(manifest, kind);
/** A GTP reply's text, `= TEXT`: an error with the command and the reply when the bot refuses it. */
const answer = (line: string, reply: string) => gtpText(reply, r => new Error(`${line}: ${r}`));

test("the bot gives a legal move at 1 and 2 visits on a position of more views",
     { skip: file("practice-module") ? false : "no practice bot in static/engine (npm run engine)" }, async () => {
  const { call } = await nodeEngine(app);
  const position = call({ id: "d", action: "describe", moves: SPREAD });
  assert.equal(position.mover, "b");
  assert.ok(position.views.length >= 2, `a cover of ${position.views.length} views`);
  const { bot } = await nodePracticeBot(app, manifest!, { model: file("model")! });
  const command = (line: string) => answer(line, bot.command(line) as string);
  command("blueprints-start 1");
  command(`blueprints-set-game ${SPREAD.join(" ")}`);
  for (const visits of [1, 2]) {
    command(`kata-set-param maxVisits ${visits}`);
    const move = command("genmove b");
    assert.ok(position.legal.includes(move), `${visits} visits: ${move} is not a legal move`);
    command("undo");
  }
});

test("the threaded bot on its CPU evaluator, with the manifest's sizes, plays the one-thread bot's moves below 16 visits",
     { skip: !file("practice-threaded-module") ? "no threaded bot in static/engine (npm run engine)"
       : !hasJspi() ? "no JSPI in this Node (Node 24.21 and later have it)" : false }, async () => {
  const { call } = await nodeEngine(app);
  const position = call({ id: "d", action: "describe", moves: SPREAD });
  const model = file("model")!;
  assert.deepEqual(manifest!.sizes, { board: 67, policyChannels: 6 });
  // The one-thread bot's moves at 1, 4 and 8 visits, each taken back, from the seed 1
  const { bot: one } = await nodePracticeBot(app, manifest!, { model });
  const oneCommand = (line: string) => answer(line, one.command(line) as string);
  oneCommand("blueprints-start 1");
  oneCommand(`blueprints-set-game ${SPREAD.join(" ")}`);
  const BELOW = [1, 4, 8];
  const expected = BELOW.map(visits => {
    oneCommand(`kata-set-param maxVisits ${visits}`);
    const move = oneCommand("genmove b");
    oneCommand("undo");
    return move;
  });
  const { bot, release } = await nodePracticeBot(app, manifest!, { model, maxBatch: 2 });
  try {
    const command = async (line: string) => answer(line, await bot.command(line));
    await command("blueprints-start 1 2");
    await command(`blueprints-set-game ${SPREAD.join(" ")}`);
    for (const [k, visits] of [...BELOW, 16].entries()) {
      await command(`kata-set-param maxVisits ${visits}`);
      const move = await command("genmove b");
      assert.ok(position.legal.includes(move), `${visits} visits: ${move} is not a legal move`);
      if (k < BELOW.length) assert.equal(move, expected[k], `${visits} visits: the one-thread bot's move`);
      await command("undo");
    }
  } finally {
    await release();
  }
});
