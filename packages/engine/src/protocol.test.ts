// Checks which engine protocols a site takes (speaksProtocol): a site written for 0.6.1, which brings describe_game,
// takes a later 0.6.x, and a site written for 0.8.0, whose position check (Blueprints' build) refuses an analysis of a
// position that no game reaches, takes a later 0.8.x. Before 1.0 a breaking change takes the next minor version, and a
// compatible one the next patch (the engine repository's design 04, "Versioning"). Also the words of the position
// check that the sites show (checkProblem, unreached). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkVersion } from "./client.ts";
import { checkProblem, ROOT_VIEWS_PROTOCOL, speaksProtocol, unreached } from "./protocol.ts";

test("the site takes 0.6.1 and every later 0.6.x", () => {
  for (const v of ["0.6.1", "0.6.2", "0.6.10"]) assert.equal(speaksProtocol(v), true, v);
});

test("the site refuses another minor version, and 0.6.0, which has no describe_game", () => {
  for (const v of ["0.5", "0.6", "0.6.0", "0.7", "0.7.1", "1.0", "0.60", "0.6.1.1", "0.6.x", ""]) assert.equal(speaksProtocol(v), false, v);
});

test("a site written for Blueprints' position check takes 0.8.0 and every later 0.8.x, and refuses 0.7.x", () => {
  for (const v of ["0.8.0", "0.8.1", "0.8.12"]) assert.equal(speaksProtocol(v, ROOT_VIEWS_PROTOCOL), true, v);
  for (const v of ["0.7.1", "0.7.2", "0.6.1", "0.8", "0.9.0", "1.0.0", ""]) assert.equal(speaksProtocol(v, ROOT_VIEWS_PROTOCOL), false, v);
});

test("a module's version is checked against the protocol that the manifest names, or 0.6.1", () => {
  const version = (protocol: string) => ({ id: "v", protocol, build: "b", search: "s", rules: "r", model: null, trained: [] });
  assert.equal(checkVersion(version("0.6.2")).protocol, "0.6.2");
  assert.throws(() => checkVersion(version("0.7.0")), /engine protocol 0.7.0: this site speaks 0.6.1/);
  assert.equal(checkVersion(version("0.8.0"), ROOT_VIEWS_PROTOCOL).protocol, "0.8.0");
  assert.throws(() => checkVersion(version("0.7.1"), ROOT_VIEWS_PROTOCOL), /this site speaks 0.8.0/);
});

test("a position that no game reaches: the site's lead, then each reason in the engine's words, each a sentence", () => {
  assert.equal(checkProblem(null, "no game can reach it"), null);
  assert.equal(checkProblem({ possible: true, reasons: [] }, "no game can reach it"), null);
  const reasons = [{ code: "start", text: "No move has been played." }, { code: "touch", text: "Two cells touch" }];
  assert.equal(checkProblem({ possible: false, reasons }, "no game can reach it"),
               "no game can reach it. No move has been played. Two cells touch.");
});

test("a start that no game reaches: the words that the three sites share, by what the notice names", () => {
  const check = { possible: false, reasons: [{ code: "touch", text: "Two cells touch" }] };
  assert.equal(unreached(check, "it"), "no game can reach it. Two cells touch.");
  assert.equal(unreached(check, "its start"), "no game can reach its start. Two cells touch.");
  assert.equal(unreached(check, "their start"), "no game can reach their start. Two cells touch.");
  assert.equal(unreached({ possible: true, reasons: [] }, "it"), null);
});
