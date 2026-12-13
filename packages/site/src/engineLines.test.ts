// Checks the page's lines for an engine that failed (engineLines.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { engineLine, inSiteWords, unreadLine } from "./engineLines.ts";

test("an engine's failure says what failed, then what the player can do, with the site's name for its engine", () => {
  assert.equal(engineLine("unstarted"), "The engine did not start. Load the page again.");
  assert.equal(engineLine("error"), "The engine has an error. Load the page again.");
  assert.equal(engineLine("unstarted", "StampDuty"), "StampDuty did not start. Load the page again.");
  assert.equal(engineLine("error", "StampDuty"), "StampDuty has an error. Load the page again.");
});

test("a game that the engine did not read: the rules' reason when they refused it, else the engine's error line", () => {
  const refused = { refused: true, error: "the move 3 is not legal" };
  assert.equal(unreadLine(refused, "game"), "The engine could not read this game: the move 3 is not legal");
  assert.equal(unreadLine(refused, "board", "StampDuty"), "The engine could not read this board: the move 3 is not legal");
  const failed = { refused: false, error: "RuntimeError: unreachable" };
  assert.equal(unreadLine(failed, "game"), "The engine has an error. Load the page again.");
  assert.equal(unreadLine(failed, "board", "StampDuty"), "StampDuty has an error. Load the page again.");
});

test("an engine's failure in a check takes the line for its fault, and keeps its error as the cause", () => {
  const trap = new Error("RuntimeError: unreachable");
  const worded = inSiteWords(new EngineFailed("error", trap), "StampDuty");
  assert.ok(worded instanceof EngineFailed);
  assert.equal(worded.message, "StampDuty has an error. Load the page again.");
  assert.equal(worded.fault, "error");
  assert.equal(worded.cause, trap);
  assert.equal((inSiteWords(new EngineFailed("unstarted", trap)) as Error).message,
               "The engine did not start. Load the page again.");
  // Any other error stays as it is
  assert.equal(inSiteWords(trap), trap);
});
