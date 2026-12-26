// Checks a set-up start's check by the engine's rules (startChecked, answeredStartProblem): the engine's refusal comes
// first, in the site's words, then whether a game can reach the start, in the words that all the sites share. Run:
// npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineError } from "./channel.ts";
import { answered, answeredStartProblem, checkGiven, EngineFailed, startChecked } from "./startCheck.ts";

const REACHED = { player: "b", check: { possible: true, reasons: [] } };
const UNREACHED = { player: "b", check: { possible: false, reasons: [{ code: "start", text: "No move has been played" }] } };
const refusal = (e: unknown) => `the engine says: ${(e as Error).message}`;
const unread = async (): Promise<typeof REACHED> => { throw new Error("the board has 2 rows"); };

test("a start that the engine reads gives its description, also when no game can reach it", async () => {
  assert.deepEqual(await startChecked(async () => REACHED, refusal), { refused: null, reply: REACHED });
  assert.deepEqual(await startChecked(async () => UNREACHED, refusal), { refused: null, reply: UNREACHED });
});

test("a start that the engine cannot read gives its refusal in the site's words", async () => {
  const refused = async (): Promise<typeof REACHED> => { throw new EngineError({ id: "1", error: "the board has 2 rows" }); };
  assert.deepEqual(await startChecked(refused, refusal), { refused: "the engine says: the board has 2 rows", reply: null });
});

test("an engine that fails on a start refuses nothing: the check throws EngineFailed", async () => {
  await assert.rejects(startChecked(unread, refusal),
    (e: unknown) => e instanceof EngineFailed && e.fault === "error" && e.message === "the board has 2 rows");
});

test("a start's problem: none when a game can reach it, else the shared words and the engine's reasons", async () => {
  assert.equal(await answeredStartProblem(async () => REACHED, refusal, "it"), null);
  assert.equal(await answeredStartProblem(async () => UNREACHED, refusal, "it"),
               "no game can reach it. No move has been played.");
  assert.equal(await answeredStartProblem(async () => UNREACHED, refusal, "its start"),
               "no game can reach its start. No move has been played.");
});

test("a description without its check is an error for a site that needs the check", () => {
  assert.equal(checkGiven(UNREACHED.check), UNREACHED.check);
  assert.throws(() => checkGiven(undefined), { message: "the engine did not check if a game can reach the position" });
});

test("a start's problem by the engine's answer only: its refusal answers, and any other failure throws", async () => {
  const refused = async (): Promise<typeof REACHED> => { throw new EngineError({ id: "1", error: "the board has 2 rows" }); };
  assert.equal(await answeredStartProblem(refused, e => `the engine says: ${e.error}`, "it"),
               "the engine says: the board has 2 rows");
  // A trap of the engine's module, or a worker that fails or ends, says nothing of the start
  await assert.rejects(answeredStartProblem(unread, refusal, "it"),
                       e => e instanceof EngineFailed && e.fault === "error" && e.message === "the board has 2 rows");
});

test("a check by the engine's answer only: an answer or a refusal answers, and any other failure throws EngineFailed",
     async () => {
  const words = (e: EngineError) => `refused: ${e.error}`;
  assert.equal(await answered(async () => "legal", words), "legal");
  assert.equal(await answered(async () => { throw new EngineError({ id: "1", error: "move 3: no such edge" }); }, words),
               "refused: move 3: no such edge");
  const trap = new Error("RuntimeError: unreachable");
  await assert.rejects(answered(async () => { throw trap; }, words),
                       e => e instanceof EngineFailed && e.fault === "error" && e.cause === trap
                         && e.message === "RuntimeError: unreachable");
  // A failure that is one already keeps its fault and its words
  const unstarted = new EngineFailed("unstarted", trap, "The engine did not start. Load the page again.");
  await assert.rejects(answered(async () => { throw unstarted; }, words), e => e === unstarted);
});
