import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { reviewVisits } from "@abstractclass/analysis/settings.ts";
import { measureSite } from "./measureSite.ts";
import { defaultEngine, NETWORKS } from "./engineSettings.ts";

// Mistak's part of the engine measure (measureSite.ts): the review's test game, our own game of 5x5 at komi 2, with its
// start in TPS (the engine's default start is 6x6), and the site's engine defaults: the lock's network at Lite's depth,
// on the processor only.
const RECORD = readFileSync(join(import.meta.dirname, "..", "review", "fixtures", "test-game.ptn"), "utf8");

test("the measure searches the review's test game from its own start, at its komi", () => {
  const site = measureSite(RECORD, "abc1234");
  assert.deepEqual(site.moves, ["a1", "e5", "c3", "c2", "b3", "d2", "c3-", "d2<", "Cb2", "Sd3", "b3>", "d1", "a2",
                                "3c2>12", "e1"]);
  assert.equal(site.start, "x5/x5/x5/x5/x5 1 1");
  assert.equal(site.komi, 2);
  assert.equal(site.game, "Tak 5x5, komi 2, the review's test game (15 positions)");
  assert.equal(site.commit, "abc1234");
});

test("the measure takes the site's engine defaults: the lock's network, Lite's depth, the processor only", () => {
  const site = measureSite(RECORD, "abc1234");
  assert.deepEqual(site.settings, defaultEngine());
  assert.equal(site.settings.network, NETWORKS[0].id);
  assert.equal(site.networkName, NETWORKS[0].name);
  assert.equal(reviewVisits(site.settings), 512);
  assert.equal(site.settings.gpu, "off");
  assert.ok(site.searchSeconds > 0);
});
