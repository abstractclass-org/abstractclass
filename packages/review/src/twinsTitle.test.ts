import { test } from "node:test";
import assert from "node:assert/strict";
import type { Candidate } from "@abstractclass/analysis/model.ts";
import { twinsTitle } from "./twinsTitle.ts";

const moveName = (m: string) => m.toUpperCase();
const twin = (edge: string, samePosition?: true): Candidate<string> =>
  ({ edge, visits: 9, blueWin: 0.5, twinOf: "a", ...(samePosition ? { samePosition } : {}) });

test("the mark's title names each twin by its kind: a move that gives the same position, or a symmetric one", () => {
  assert.equal(twinsTitle({ moveName }, [twin("b", true), twin("c", true)]), "Same position: B, C");
  assert.equal(twinsTitle({ moveName }, [twin("b"), twin("c")]), "Mirror: B, C"); // Enclosure's
  assert.equal(twinsTitle({ moveName }, [twin("b"), twin("c", true)]), "Same position: C · Mirror: B");
  // A game's own words are its symmetric twins'
  assert.equal(twinsTitle({ moveName, twinWords: "Turned" }, [twin("b"), twin("c", true)]), "Same position: C · Turned: B");
});
