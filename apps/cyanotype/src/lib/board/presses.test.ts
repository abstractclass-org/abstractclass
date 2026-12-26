// Checks how long a press holds the board's view and the hands' panel (presses.ts). Run: npm test.
import { type TestContext, test } from "node:test";
import assert from "node:assert/strict";
import { CLICK_WAIT, Presses } from "./presses.ts";

/** Presses whose hold a test can read, on a clock that the test moves. */
function start(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const board = { held: false };
  return { board, presses: new Presses(() => (board.held = true), () => (board.held = false)) };
}

test("a press on the field holds until its release", t => {
  const { board, presses } = start(t);
  presses.start(1, true);
  assert.equal(board.held, true);
  presses.end(1, false);
  assert.equal(board.held, false);
});

test("a press on a hand holds past its release, until its click", t => {
  const { board, presses } = start(t);
  presses.start(1, true);
  presses.end(1, true);
  presses.end(1, false); // a second end of the same press, as a lost capture after the release
  t.mock.timers.tick(CLICK_WAIT - 1);
  assert.equal(board.held, true);
  presses.clicked();
  assert.equal(board.held, false);
});

test("a release that no click follows holds for the wait alone", t => {
  const { board, presses } = start(t);
  presses.start(1, true);
  presses.end(1, true);
  t.mock.timers.tick(CLICK_WAIT);
  assert.equal(board.held, false);
});

test("a cancelled press ends its hold at once", t => {
  const { board, presses } = start(t);
  presses.start(1, true);
  presses.end(1, false);
  assert.equal(board.held, false);
});

test("with two fingers down, the hold ends after the last one", t => {
  const { board, presses } = start(t);
  presses.start(1, true);
  presses.start(2, false);
  presses.end(1, true);
  t.mock.timers.tick(CLICK_WAIT);
  assert.equal(board.held, true); // the second finger is down
  presses.end(2, true);
  assert.equal(board.held, true);
  t.mock.timers.tick(CLICK_WAIT);
  assert.equal(board.held, false);
});

test("a press during the wait for a click keeps its own hold when the wait ends", t => {
  const { board, presses } = start(t);
  presses.start(1, true);
  presses.end(1, true);
  presses.start(1, true); // a mouse has one id for all its presses
  t.mock.timers.tick(CLICK_WAIT);
  assert.equal(board.held, true);
  presses.end(1, false);
  assert.equal(board.held, false);
});

test("a press whose release was lost ends with the next press", t => {
  const { board, presses } = start(t);
  presses.start(1, true);
  presses.start(2, true);
  presses.end(2, false);
  assert.equal(board.held, false);
});

test("a click or a release with no press held changes nothing", t => {
  const { board, presses } = start(t);
  presses.end(1, true);
  presses.clicked();
  assert.equal(board.held, false);
});
