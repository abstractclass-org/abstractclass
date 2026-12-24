import { test } from "node:test";
import assert from "node:assert/strict";
import { practiceEvents } from "@abstractclass/practice/practiceEvents.ts";
import { botName, endResult, NETWORKS, networkName } from "./stampduty.ts";

// The bot's name on Practice: the network's release name, which already names StampDuty, and the engine's name with
// the network's id for a network that has no release name.
test("the bot's name is its network's release name, or StampDuty with the network's id", () => {
  assert.deepEqual(NETWORKS.map(n => n.name), ["StampDuty 0.2"]);
  assert.equal(botName({ network: NETWORKS[0].id, visits: 64, variety: "low" }), "StampDuty 0.2, 64 visits, Low variety");
  assert.equal(botName({ network: "b6c96-s22323968-d845223", visits: 1, variety: "low" }),
               "StampDuty (b6c96-s22323968-d845223), 1 visit, Low variety");
});

// The Practice page gives the events the site's networkName: the name of a network that the site ships, and else its id.
test("a game's events name its network as the site does", () => {
  const { practiceParams } = practiceEvents(networkName);
  const named = (network: string) => practiceParams({
    version: 1, bot: { network, visits: 64, variety: "low" }, human: 0, name: "", seed: 1, moves: [], builds: [],
    started: "2026-12-11T12:00:00",
  }, "cpu", 4).network;
  assert.equal(named(NETWORKS[0].id), "StampDuty 0.2");
  assert.equal(named("b6c96-s22323968-d845223"), "b6c96-s22323968-d845223");
});

// The kept result takes the scores by the one rule for a draw at every komi, not the rules' own result at komi 0.
test("the kept result takes the rule for a draw at every komi", () => {
  assert.deepEqual([endResult({ scores: [10.0000004, 10] }, 0), endResult({ scores: [400, 1130] }, -730)], ["0", "0"]);
});
