// The notice of a komi past the range that the game's network learned (trainedKomi.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TRAINED_KOMI, trainedKomiNotice } from "./trainedKomi.ts";

test("a komi past the trained range, either way, has the notice with the game's komi and the range", () => {
  assert.equal(trainedKomiNotice(5000, TRAINED_KOMI.enclosure), "This game has a komi of 5,000 points. The engine " +
    "learned komi only from -3,000 to 3,000 points. At this komi, the engine's numbers can be very incorrect.");
  assert.match(trainedKomiNotice(-3000.5, TRAINED_KOMI.blueprints)!, /^This game has a komi of -3,000\.5 points\. /);
  assert.match(trainedKomiNotice(90_980, TRAINED_KOMI.blueprints)!, /a komi of 90,980 points/);
  // A game that names no unit for its komi
  assert.equal(trainedKomiNotice(5000, TRAINED_KOMI.enclosure, null), "This game has a komi of 5,000. The engine " +
    "learned komi only from -3,000 to 3,000. At this komi, the engine's numbers can be very incorrect.");
});

test("a komi within the trained range, its ends too, has no notice, and a game with no range has none", () => {
  for (const komi of [0, 300, -2999.5, 3000, -3000]) assert.equal(trainedKomiNotice(komi, 3000), null, `komi ${komi}`);
  assert.equal(trainedKomiNotice(90_980, undefined), null);
});
