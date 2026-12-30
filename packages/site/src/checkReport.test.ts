// Checks the error report of an engine that failed in a check (checkReport.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Stopped } from "@abstractclass/engine/channel.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { inSiteWords } from "./engineLines.ts";
import { boardOpens, reportCheck, reviewOpens } from "./checkReport.ts";

test("an engine that failed in a check sends one `load` report, with the engine's own error as its cause", () => {
  const trap = new Error("RuntimeError: unreachable"), sent: [unknown, string][] = [];
  const failed = inSiteWords(new EngineFailed("error", trap), "StampDuty");
  reportCheck(failed, (e, kind) => sent.push([e, kind]));
  assert.deepEqual(sent, [[failed, "load"]]);
  assert.equal((sent[0][0] as Error).cause, trap);
});

test("any other failure of a way in sends no report: the rules' refusal, a record not read, a game not kept", () => {
  const sent: unknown[] = [];
  for (const e of [new Error("the move 3 is not legal"), "a text", null, undefined]) reportCheck(e, x => sent.push(x));
  assert.deepEqual(sent, []);
});

test("a check that the page ended as it went sends no report: the engine did not fail", () => {
  const sent: unknown[] = [];
  reportCheck(new EngineFailed("error", new Stopped()), x => sent.push(x));
  assert.deepEqual(sent, []);
});

/** What a review's page sends as its game opens, and whether the review goes on. `sent`: each report's kind, then each
 *  event's. */
function opens(g: { rulesReady: boolean; refused: boolean; openFailure: EngineFailed | null }, refused = false) {
  const sent: string[] = [];
  const goes = reviewOpens(g, refused, (_, kind) => sent.push(`report ${kind}`),
                           (name, { error_kind }) => sent.push(`${name} ${error_kind}`));
  return { goes, sent };
}
const trapped = new EngineFailed("error", new Error("RuntimeError: unreachable"));

test("a review whose engine fails at the game sends one `load` report, and counts no refusal of the rules", () => {
  assert.deepEqual(opens({ rulesReady: false, refused: false, openFailure: trapped }), { goes: false, sent: ["report load"] });
});

test("a review whose game the rules refuse, or whose record the site refuses, sends the event `rules` alone", () => {
  const rules = { goes: false, sent: ["engine_error rules"] };
  assert.deepEqual(opens({ rulesReady: false, refused: true, openFailure: null }), rules);
  assert.deepEqual(opens({ rulesReady: true, refused: false, openFailure: null }, true), rules);
});

test("a review whose engine fails at a kept line sends one `load` report, and goes on", () => {
  assert.deepEqual(opens({ rulesReady: true, refused: false, openFailure: trapped }), { goes: true, sent: ["report load"] });
});

test("a review whose record the site refuses, and whose engine failed at a kept line, sends both: they are two faults", () => {
  assert.deepEqual(opens({ rulesReady: true, refused: false, openFailure: trapped }, true),
                   { goes: false, sent: ["report load", "engine_error rules"] });
});

test("a review that opens sends nothing, and neither does one whose engine the page ended", () => {
  assert.deepEqual(opens({ rulesReady: true, refused: false, openFailure: null }), { goes: true, sent: [] });
  assert.deepEqual(opens({ rulesReady: false, refused: false, openFailure: null }), { goes: false, sent: [] });
});

/** The errors that an Analysis board's page reports as its board opens. */
function boardReports(openFailure: EngineFailed | null, uncheckedFailure: unknown, broughtFailed = false): unknown[] {
  const sent: unknown[] = [];
  boardOpens({ openFailure }, uncheckedFailure, broughtFailed, e => sent.push(e));
  return sent;
}
const keptTrap = new EngineFailed("error", new Error("RuntimeError: in the kept board's check"));

test("a board whose engine fails only in the check of the kept board's start sends that failure", () => {
  assert.deepEqual(boardReports(null, keptTrap), [keptTrap]);
});

test("a board whose engine fails in the kept board's check and as the board opens sends one report", () => {
  assert.deepEqual(boardReports(trapped, keptTrap), [trapped]);
  assert.deepEqual(boardReports(trapped, null), [trapped]);
});

test("a board whose engine failed in the check of what was brought sends no other report: that check sent its own", () => {
  assert.deepEqual(boardReports(trapped, keptTrap, true), []);
  assert.deepEqual(boardReports(null, keptTrap, true), []);
});

test("a board that opens sends nothing, and neither does one whose page ended the engine in the kept board's check", () => {
  assert.deepEqual(boardReports(null, null), []);
  assert.deepEqual(boardReports(null, new EngineFailed("error", new Stopped())), []);
});
