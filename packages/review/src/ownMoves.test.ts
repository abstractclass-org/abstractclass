// The player's own moves on the view's board (ownMoves.ts): a move entered, a move replaced, and an input with one
// callback, as Hedge School's and Cyanotype's. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ViewTypes } from "./game.ts";
import { ownMoves } from "./ownMoves.ts";

/** A game's tree as far as the test needs it: the record's line, and the variations that the view's moves add. A path
 *  that is the record's goes along it, and another adds a variation. */
function tree(record: string[]) {
  const variations: string[][] = [];
  const go = (target: string[]) => {
    if (target.every((m, i) => record[i] === m)) return;
    if (!variations.some(v => v.join(" ") === target.join(" "))) variations.push(target);
  };
  return { record, variations, go };
}

/** A view whose input keeps its callbacks, and counts its resets and forgets when it has `forget`. */
function view(withForget: boolean) {
  const calls = { reset: 0, forget: 0 };
  let made: { play: (m: string) => void; replace?: (m: string) => void } | null = null;
  const v = {
    moveName: (m: string | null) => m ?? "pass",
    input: (play: (m: string) => void, replace?: (m: string) => void) => {
      made = { play, replace };
      return { rules: null, pending: null, reset: () => void calls.reset++,
               ...(withForget ? { forget: () => void calls.forget++ } : {}) };
    },
  };
  return { v: v as never, calls, cb: () => made! };
}

test("a move replaced plays from the position before it: the record's move stays, and the new one is a variation", () => {
  const t = tree(["a1", "e5", "b2"]), { v, calls, cb } = view(true);
  let path = ["a1"];
  const went: string[][] = [];
  const own = ownMoves<ViewTypes>(v, () => path, target => target, target => { went.push(target); t.go(target); path = target; });
  // The player enters the record's own move: the view goes along the record
  cb().play("e5");
  own.shown(path.join(" "));
  assert.deepEqual([went.at(-1), calls.forget], [["a1", "e5"], 0]);
  // The player changes the piece just placed: the new move goes from a1, beside the record's e5
  cb().replace!("Se5");
  own.shown(path.join(" "));
  assert.deepEqual(went.at(-1), ["a1", "Se5"]);
  assert.deepEqual(t.record, ["a1", "e5", "b2"]);
  assert.deepEqual(t.variations, [["a1", "Se5"]]);
  assert.equal(calls.forget, 0); // the replaced move made this position: it can change again
});

test("a step through the game forgets the input's last move: a record's move is never replaced", () => {
  const { v, calls, cb } = view(true);
  let path = ["a1"];
  const own = ownMoves<ViewTypes>(v, () => path, target => target, target => { path = target; });
  cb().play("c3");
  own.shown("a1 c3");
  assert.equal(calls.forget, 0);
  path = ["a1", "e5"]; // a step to the record's move
  own.shown("a1 e5");
  assert.deepEqual([calls.reset, calls.forget], [2, 1]);
  // A position shown twice by steps: the input forgets each time, as no own move made it
  own.shown("a1");
  assert.equal(calls.forget, 2);
});

test("a replace after a step back, or on a position of the record, rewrites nothing, whatever the input asks", () => {
  const t = tree(["a1", "e5", "b2"]), { v, cb } = view(false); // an input with no forget: the view's guard alone
  let path = ["a1"];
  const went: string[][] = [];
  const own = ownMoves<ViewTypes>(v, () => path, target => target, target => { went.push(target); t.go(target); path = target; });
  cb().play("c3");
  own.shown("a1 c3");
  // A step back to an earlier position: the move that led to it (a1) is the record's
  path = ["a1"];
  own.shown("a1");
  cb().replace!("Sa1");
  // A step forward along the record to e5, a move that the player did not enter
  path = ["a1", "e5"];
  own.shown("a1 e5");
  cb().replace!("Se5");
  // Back to the player's own c3 by a step: no longer the move just entered
  path = ["a1", "c3"];
  own.shown("a1 c3");
  cb().replace!("Sc3");
  assert.deepEqual(went, [["a1", "c3"]]);
  assert.deepEqual(t.variations, [["a1", "c3"]]);
  assert.deepEqual(t.record, ["a1", "e5", "b2"]);
});

test("the path that the view resolves to (a move that gives a node's position) counts as the move's own", () => {
  const { v, calls, cb } = view(true);
  const own = ownMoves<ViewTypes>(v, () => ["a1"], () => ["a1", "e5"], () => {});
  cb().play("Fe5");
  own.shown("a1 e5");
  assert.equal(calls.forget, 0);
});

test("an input with one callback and no forget (Hedge School's, Cyanotype's) plays and resets as on dev", () => {
  const went: string[][] = [];
  let reset = 0, made: ((m: string) => void) | null = null;
  const one = { moveName: (m: string | null) => m ?? "pass",
                input: (play: (m: string) => void) => { made = play; return { rules: null, pending: null, reset: () => void reset++ }; } };
  const own = ownMoves<ViewTypes>(one as never, () => ["d4"], target => target, target => void went.push(target));
  made!("e5");
  assert.deepEqual(went, [["d4", "e5"]]);
  own.shown("d4 e5");
  own.shown("d4");
  assert.equal(reset, 2);
});
