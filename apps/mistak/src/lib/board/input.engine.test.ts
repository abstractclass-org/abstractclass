import { test } from "node:test";
import assert from "node:assert/strict";
import { NEEDS_ENGINE, nodeRules } from "../review/nodeRules.ts";
import { boardOf } from "./described.ts";
import { FIXTURES, GAME_DATA } from "./fixtures.ts";
import { choosePiece, clickSquare, countKey, IDLE, legalOf, squareAlong, type Click, type InputRules } from "./input.ts";

// The board's input (input.ts) on the engine's legal moves: every legal move of each position of 5x5 and 6x6 in
// games.json (the engine repository's alpha-beta bot against itself), of the empty boards, and of the hand-made board
// with stacks of 10 and 20 (fixtures.ts), entered as a player enters it, must give that move. A placement is entered
// both ways: by its piece's button and a click, and by clicks on the piece just placed. A stack move is entered both
// ways: by clicks (the stack, the stack again for fewer pieces, then each square of the path), and by the count keys
// on the stack and on each square of the path. Every click is a left click: on a board that takes the player's notes,
// the right button draws them, and the input takes no right click (design 34, "How the board takes a move"). The engine
// runs on the CPU in Node from the site's static/engine: without its files, this is skipped.
const STARTS = [...GAME_DATA.positions.filter(p => p.size === 5 || p.size === 6).map(p => p.tps),
                "x5/x5/x5/x5/x5 1 1", "x6/x6/x6/x6/x6/x6 1 1", "x6/x6/x6/x6/x6/2,x5 2 1",
                FIXTURES.find(f => f.name === "6x6, stacks of 10 and 20")!.tps];

test("every legal move of the engine is entered by left clicks and keys, with no right click", { skip: NEEDS_ENGINE },
     async () => {
  const rules = await nodeRules();
  let moves = 0, stackMoves = 0;
  for (const tps of STARTS) {
    const reply = await rules.describe({ position: tps, moves: [] });
    const input: InputRules = { position: boardOf(reply), legal: reply.legal };
    const legal = legalOf(input), size = reply.size;
    const left = (state: Click["state"], square: number) => clickSquare(state, input, legal, square, "main");
    const placements = [...legal.placements.values()].reduce((n, kinds) => n + kinds.size, 0);
    assert.equal(placements + legal.stackMoves.length, reply.legal.length, `${tps}: each legal move is read`);

    const step = (click: Click | null, what: string): Click => {
      assert.ok(click, `${tps}: ${what} did nothing`);
      assert.equal(click.state.refused, null, `${tps}: ${what} was refused`);
      return click;
    };
    for (const [at, kinds] of legal.placements) {
      for (const [kind, move] of kinds) {
        const chosen = step(choosePiece(IDLE, legal, kind), `${move}'s piece`);
        assert.equal(step(left(chosen.state, at), `${move}'s square`).move, move, tps);
        let click = step(left(IDLE, at), `${move}'s square`);
        for (let n = 0; click.move !== move; n++) {
          assert.ok(n < 3, `${tps}: ${move} is not among the pieces of its square`);
          click = step(left(click.state, at), `${move}'s piece again`);
          assert.equal(click.replaces, true, `${tps}: the change of ${move} replaces the move`);
        }
        moves++;
      }
    }
    for (const sm of legal.stackMoves) {
      const counts = [...new Set(legal.stackMoves.filter(m => m.from === sm.from).map(m => m.count))].sort((a, b) => b - a);
      const path = sm.drops.map((_, k) => squareAlong(size, sm.from, sm.direction, k + 1)!);
      // By clicks: as soon as the pieces can go no farther, the rest drop, so the move can come before the last click.
      let click = step(left(IDLE, sm.from), `${sm.move}'s stack`);
      for (const _ of counts.slice(0, counts.indexOf(sm.count)))
        click = step(left(click.state, sm.from), `${sm.move}'s stack again`);
      for (const [k, square] of path.entries()) {
        for (let n = 0; n < sm.drops[k] && !click.move; n++)
          click = step(left(click.state, square), `${sm.move}'s drop`);
      }
      assert.equal(click.move, sm.move, `${tps} (clicks)`);
      // By the count keys.
      click = step(countKey(IDLE, input, legal, sm.from, sm.count), `${sm.move}'s count key`);
      for (const [k, square] of path.entries()) {
        if (click.move) break;
        click = step(countKey(click.state, input, legal, square, sm.drops[k]), `${sm.move}'s drop key`);
      }
      assert.equal(click.move, sm.move, `${tps} (keys)`);
      stackMoves++;
    }
  }
  // The positions hold stack moves of every kind: a test of placements alone would prove little
  assert.ok(moves > 600 && stackMoves > 600, `${moves} placements, ${stackMoves} stack moves`);
});
