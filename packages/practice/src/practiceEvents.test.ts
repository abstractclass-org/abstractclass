// Checks a practice game's events (practiceEvents.ts, design 17) for a game with several board sizes and for one with
// one board. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { practiceEvents } from "./practiceEvents.ts";
import type { KeptPractice } from "./practice.ts";

const kept: KeptPractice = {
  version: 1, bot: { network: "new", visits: 16, variety: "low" }, human: 1, name: "Ada", seed: 7, moves: ["north"], builds: ["b1"],
  started: "2026-12-11T00:00:00Z", start: ".... 1",
};

test("the board's size goes with both events, in a game with sizes", () => {
  const events = practiceEvents(id => `Bot ${id}`, k => (k.start === ".... 1" ? "4x4" : "3x3"));
  assert.equal(events.practiceParams(kept, "cpu", 8).board_size, "4x4");
  const end: Record<string, unknown> = events.practiceEndParams({ ...kept, start: "... 1" }, "cpu", 8, "won", 12);
  assert.deepEqual([end.board_size, end.practice_outcome], ["3x3", "won"]);
});

test("a game with one board sends no size", () => {
  const events = practiceEvents(id => `Bot ${id}`);
  assert.deepEqual(Object.keys(events.practiceParams(kept, "cpu", 8)),
                   ["network", "bot_visits", "bot_variety", "practice_side", "bot_form", "cores"]);
  assert.equal("board_size" in events.practiceEndParams(kept, "cpu", 8, "won", 12), false);
});
