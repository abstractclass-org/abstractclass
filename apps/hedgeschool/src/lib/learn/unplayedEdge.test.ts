// Checks the Learn page's line for an edge that the engine did not play (unplayedEdge.ts). No browser test opens the
// page: the Early Access edition, which they run on, does not have it. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineError } from "@abstractclass/engine/client.ts";
import { unplayedEdge } from "./unplayedEdge.ts";

test("an edge that the rules do not allow is the player's mistake", () => {
  assert.deepEqual(unplayedEdge(new EngineError({ id: "g", error: "Illegal move 0: F7-G8", field: "moves" })),
                   { wrong: "The rules do not allow this edge.", failed: null });
});

test("an engine that failed is no mistake of the player's: the site's line for it", () => {
  const failed = { wrong: null, failed: "The engine has an error. Load the page again." };
  assert.deepEqual(unplayedEdge(new Error("RuntimeError: unreachable")), failed);
  assert.deepEqual(unplayedEdge(new EngineError({ id: "g", error: "Could not parse the position", field: "position" })), failed);
});
