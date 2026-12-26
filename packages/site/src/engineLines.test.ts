// Checks the page's lines for an engine that failed (engineLines.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { boardAgain, engineLine, inLinkWords, inSiteWords, sessionLines, unreadBoardLine, unreadLine }
  from "./engineLines.ts";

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
  // No `via`: another site's link or a shared analysis. Then each site's tools, and the site's own links to the board
  for (const via of [null, "site_link", "bookmarklet", "userscript", "strategyjam_bookmarklet", "strategyjam_userscript",
                     "playtak_bookmarklet", "playtak_userscript", "older_tool", "openings", "your_games"])
    assert.equal(boardAgain(via), "link", String(via));
  // A paste, a file, the site's own buttons, and a practice game's end, which a player cannot open again
  for (const via of ["pasted_record", "pasted_constellation", "pasted_position", "pasted_link", "pasted_playtak",
                     "analysis_file", "editor", "new", "practice"])
    assert.equal(boardAgain(via), "page", via);
});

test("a game that the engine did not read: the rules' reason when they refused it, else the engine's error line", () => {
  const refused = { refused: true, error: "the move 3 is not legal" };
  assert.equal(unreadLine(refused, "game"), "The engine could not read this game: the move 3 is not legal");
  assert.equal(unreadLine(refused, "board", "StampDuty"), "The engine could not read this board: the move 3 is not legal");
  const failed = { refused: false, error: "RuntimeError: unreachable" };
  assert.equal(unreadLine(failed, "game"), "The engine has an error. Load the page again.");
  assert.equal(unreadLine(failed, "board", "StampDuty"), "StampDuty has an error. Load the page again.");
  // A line brought to Openings that has left the address
  assert.equal(unreadLine(failed, "board", undefined, "link"), "The engine has an error. Open the link again.");
});

test("a board that the engine did not read has a line in its place only where the rules did not start", () => {
  const failed = { refused: false, error: "RuntimeError: unreachable", rulesReady: false };
  assert.equal(unreadBoardLine(failed), "The engine has an error. Load the page again.");
  assert.equal(unreadBoardLine(failed, "StampDuty", "link"), "StampDuty has an error. Open the link again.");
  assert.equal(unreadBoardLine({ refused: true, error: "the komi is too large", rulesReady: false }),
               "The engine could not read this board: the komi is too large");
  assert.equal(unreadBoardLine({ ...failed, rulesReady: true }), ""); // the board shows, and its panel has the line
  assert.equal(unreadBoardLine({ refused: false, error: "", rulesReady: false }), ""); // the board still opens
  assert.equal(unreadBoardLine(null), "");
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
  // A link's board that the browser did not keep
  assert.deepEqual(sessionLines({ error: "no network", wentBack: false }, "Takumi", "link"),
                   { failure: "Takumi did not start. Open the link again.", back: "" });
});
