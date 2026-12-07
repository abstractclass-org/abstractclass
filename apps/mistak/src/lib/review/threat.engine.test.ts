// The threat on Tak's board (design 34, "The threat"), with Takumi's CPU module in Node from the site's static/engine
// and the network that the site ships first: the search with the other player to move (the move `pass`), and the
// positions where the engine refuses it, which the site gives as `noPass`. The positions are made by hand. Without the
// engine's files (npm run engine), this is skipped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nodeEngine } from "@abstractclass/engine/node-engine.mjs";
import type { AnalysisReply } from "@abstractclass/engine/protocol.ts";
import { toAnalysis } from "@abstractclass/analysis/reply.ts";
import { moverWin } from "@abstractclass/analysis/model.ts";
import { APP, NEEDS_ENGINE } from "./nodeRules.ts";
import { noPass, tak } from "./tak.ts";

// The network that the site ships first (its manifest), which the review searches with
const network = NEEDS_ENGINE ? undefined
  : (JSON.parse(readFileSync(join(APP, "static", "engine", "manifest.json"), "utf8")).artifacts as
      { kind: string; id: string }[]).find(a => a.kind === "model")?.id;
const skip = NEEDS_ENGINE || (network ? false : "no network in static/engine's manifest");
// One engine for both tests, loaded once
const engine = skip ? null : nodeEngine(APP, { network });

// Black to move at ply 7, on 5x5: White's flats a2 to d2 are one move from a road (e2), and Black's three flats make
// none. After a pass of Black, White completes the road.
const ROAD_NEXT = "x4,2/2,x,2,x2/x5/1,1,1,1,x/x5 2 4";
// The visits of the searches. The test network's policy is near flat: at 256 visits the search visits 22 of the 69
// moves after the pass and not e2. At 2048 it finds the road (e2 and Ce2 win at once).
const VISITS = 2048;

/** The engine's search of `moves` after `position` to `visits`, in slices until it ends, as the review's worker runs
 *  it. */
function search(call: (r: object) => any, position: string, moves: string[], visits: number): AnalysisReply {
  let reply = call({ id: "q", position, moves, maxVisits: visits, includePVVisits: true });
  for (let n = 0; reply.isDuringSearch && n < 4000; n++) reply = call({ id: "q", action: "continue" });
  assert.ok(!reply.error, `the search of ${moves.join(" ") || "the position"}: ${reply.error}`);
  assert.ok(!reply.isDuringSearch, "the search ends");
  return reply;
}

test("the threat with a road one move away: the other player's best move completes it, and the pass costs", {
  skip,
}, async () => {
  const { call } = (await engine)!;
  const before = call({ id: "d", action: "describe", position: ROAD_NEXT, moves: [] });
  const position = tak.position(before);
  assert.deepEqual([position.player, position.count, noPass(position)], [1, 7, undefined]);
  // The threat: the position with White to move, searched as the review searches it
  const threat = toAnalysis(tak, search(call, ROAD_NEXT, ["pass"], VISITS));
  const best = tak.moveName(threat.candidates[0].edge);
  assert.ok(best === "e2" || best === "Ce2", `the threat's first move ${best}, not the road's e2`);
  assert.ok(moverWin(threat.blueWin, 0) > 0.9, `White's win chance after the pass: ${threat.blueWin}`);
  // The threat's size: Black's win chance now less after the pass, from two searches of the same settings
  const now = toAnalysis(tak, search(call, ROAD_NEXT, [], VISITS));
  const cost = moverWin(now.blueWin, 1) - moverWin(threat.blueWin, 1);
  assert.ok(cost > 0.2, `the cost of the pass ${cost}: Black ${moverWin(now.blueWin, 1)} now`);
});

test("the engine refuses the position after a pass where noPass gives the reason, and searches it elsewhere", {
  skip,
}, async () => {
  const { call } = (await engine)!;
  const START = "x5/x5/x5/x5/x5 1 1";
  // The first two plies, a position after them, and the end of a game (White's road with e2)
  const cases: { moves: string[]; refused: RegExp | null }[] = [
    { moves: [], refused: /^move 0: the opening has no pass/ },
    { moves: ["a1"], refused: /^move 1: the opening has no pass/ },
    { moves: ["a1", "e5"], refused: null },
  ];
  for (const { moves, refused } of cases) {
    const position = tak.position(call({ id: "d", action: "describe", position: START, moves }));
    const reply = call({ id: "d", action: "describe", position: START, moves: [...moves, "pass"] });
    assert.equal(reply.field ?? null, refused ? "moves" : null, `${moves.join(" ")} pass: ${reply.error}`);
    if (refused) assert.match(reply.error, refused);
    assert.equal(!!noPass(position), !!refused, `noPass after "${moves.join(" ")}": ${noPass(position)}`);
  }
  const over = call({ id: "d", action: "describe", position: ROAD_NEXT, moves: ["pass", "e2"] });
  assert.deepEqual([tak.position(over).over, noPass(tak.position(over))], [true, "the game is over"]);
  const after = call({ id: "d", action: "describe", position: ROAD_NEXT, moves: ["pass", "e2", "pass"] });
  assert.deepEqual([after.field, /^move 2: the game is over/.test(after.error)], ["moves", true]);
});
