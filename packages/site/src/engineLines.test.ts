// Checks the page's lines for an engine that failed (engineLines.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { boardAgain, engineLine, inLinkWords, inSiteWords, sessionLines, unreadLine } from "./engineLines.ts";

test("an engine's failure says what failed, then what the player can do, with the site's name for its engine", () => {
  assert.equal(engineLine("unstarted"), "The engine did not start. Load the page again.");
  assert.equal(engineLine("error"), "The engine has an error. Load the page again.");
  assert.equal(engineLine("unstarted", "StampDuty"), "StampDuty did not start. Load the page again.");
  assert.equal(engineLine("error", "StampDuty"), "StampDuty has an error. Load the page again.");
});

test("a game that has left the address: the player opens the link again, not the page", () => {
  assert.equal(engineLine("unstarted", undefined, "link"), "The engine did not start. Open the link again.");
  assert.equal(engineLine("error", "Takumi", "link"), "Takumi has an error. Open the link again.");
  // A site's check gives its failure in the page's words first, and the arrival then gives it in the link's
  const trap = new Error("RuntimeError: unreachable");
  const worded = inLinkWords(inSiteWords(new EngineFailed("error", trap), "StampDuty"), "StampDuty");
  assert.ok(worded instanceof EngineFailed);
  assert.equal(worded.message, "StampDuty has an error. Open the link again.");
  assert.equal(worded.fault, "error");
  assert.equal(worded.cause, trap);
  assert.equal((inLinkWords(new EngineFailed("unstarted", trap)) as Error).message,
               "The engine did not start. Open the link again.");
  // Any other error stays as it is, such as the rules' refusal of the game
  assert.equal(inLinkWords(trap), trap);
});

test("a board that a link brought: the player opens the link again, and the page for each way in with no link", () => {
  for (const source of ["analysis_share_link", "site_link", "bookmarklet", "strategyjam_userscript", "older_tool"])
    assert.equal(boardAgain(source), "link", source);
  // A pasted record, a file, and the site's own pages (the editor, New, Practice's game), which count as no import
  for (const source of ["pasted_record", "pasted_position", "analysis_file", undefined])
    assert.equal(boardAgain(source), "page", String(source));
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

test("a network selected that did not load: the line above the analysis, or the failure when nothing goes on", () => {
  assert.deepEqual(sessionLines({ error: "", wentBack: false }), { failure: "", back: "" });
  assert.deepEqual(sessionLines({ error: "no network", wentBack: true }, "Takumi"), { failure: "",
    back: "Takumi did not load the network that you selected. It continues with the network that it used before." });
  assert.deepEqual(sessionLines({ error: "no network", wentBack: false }),
                   { failure: "The engine did not start. Load the page again.", back: "" });
});
