import assert from "node:assert/strict";
import { engineTests } from "@abstractclass/engine/testing/engineTests.ts";
import { app, blueprintsEngine, describeGames } from "../../../scripts/board-fixtures.mjs";
import { FIXTURE_DATA as stored } from "./fixtures.ts";

// The data file (fixtures.json) against the engine itself: the site's build (`npm run engine`) plays each game again.
// Without the engine's files, this test fails (engineTests.ts). A difference means that the build or the games changed:
// run `npm run fixtures` and look at the change.
engineTests(app).engineTest("the lab's positions and legal moves are what the engine gives now", async () => {
  const { engine, call } = await blueprintsEngine();
  assert.deepEqual(engine, stored.engine);
  const now = describeGames(call);
  assert.deepEqual(now.map(f => f.name), stored.fixtures.map(f => f.name));
  for (const [i, f] of now.entries())
    for (const [key, value] of Object.entries(f))
      assert.deepEqual(value, stored.fixtures[i][key as keyof typeof stored.fixtures[number]], `${f.name}: ${key}`);
});
