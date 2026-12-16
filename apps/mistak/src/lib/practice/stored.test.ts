// Checks the stored practice game against Takumi (stored.ts) and the Function that keeps it
// (functions/api/practice-games.ts), as Cyanotype's stored.test.ts checks its own: the game as the practice's sender
// writes it from a kept game and its PTN record (takumi.ts), on the schema of migrations/ in Node's own SQLite, behind
// the part of D1's binding that the Function uses. The sender's queue runs on a stand-in for the browser's storage, and
// sends to the Function itself: the two states of a deployment before its database (docs/hosting.md, "Mistak's
// practice games"). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { practiceSender } from "@abstractclass/practice/send.ts";
import { komiRule } from "@abstractclass/practice/practice.ts";
import { onRequestDelete, onRequestPost, type D1 } from "../../../functions/api/practice-games.ts";
import { TRAINED_SIZES, sizeKomiLimit } from "../game/komi.ts";
import { parseRecord } from "../game/record.ts";
import { emptyBoard } from "../game/tps.ts";
import { recordTakMoves, storedProblem, TAK, type StoredPractice, type TakSide } from "./stored.ts";
import { NETWORKS, PRACTICE_RULES, practiceRecord, type KeptPractice } from "./takumi.ts";

const MOVES = ["a1", "f6", "Cc3", "Sd4", "c3+", "d4<"];
const FLATTENED = [false, false, false, false, false, true];
const kept = (more: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: { network: NETWORKS[0].id, visits: 64, variety: "low" }, human: 0, name: "Ann", seed: 1,
  moves: MOVES, builds: ["engine-a"], started: "2026-12-16T12:00:00", start: emptyBoard(6),
  id: "0b6a2c1e-5f3d-4a8b-9c7d-1e2f3a4b5c6d", form: "cpu", ms: [3000, 800, 790, 2500, 900, 40],
  undone: [{ at: 4, undone: ["3d4+12", "Sb2"] }], ...more,
});

const { storedGame } = practiceSender<TakSide>({
  outbox: "test:outbox", stores: false, version: "5183d8a", linksGames: () => false, keptNumber: () => null,
  forgetNumber() {}, rules: TAK,
});
/** The game as the browser sends it: the record with no name, as the page writes it (game.svelte.ts). */
function game(more: Partial<KeptPractice> = {}, over: Partial<StoredPractice<TakSide>> = {}): StoredPractice<TakSide> {
  const k = kept(more);
  return { ...storedGame(k, practiceRecord({ ...k, name: "" }, FLATTENED, "R-0", "normal"), "R-0", "won", null)!, ...over };
}

/** A database with the schema (each migration, in order), and the binding as the Function sees it. */
function database() {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync("migrations").filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(`migrations/${file}`, "utf8"));
  const binding: D1 = {
    prepare(sql) {
      let values: unknown[] = [];
      const statement = {
        bind(...v: unknown[]) { values = v; return statement; },
        async run() { return { meta: { changes: Number(db.prepare(sql).run(...(values as never[])).changes) } }; },
      };
      return statement;
    },
  };
  return { db, env: { GAMES: binding } };
}
const URL_ = "https://mistak.example/api/practice-games";
const post = (body: unknown) => new Request(URL_, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const del = (browser: string) => new Request(URL_, { method: "DELETE", body: JSON.stringify({ browser }) });

test("a game is valid as the browser writes it: White or Black, Tak's moves, and each field checked", () => {
  assert.equal(storedProblem(game()), null);
  assert.equal(game().side, "white");
  assert.equal(game({ human: 1 }).side, "black");
  assert.equal(storedProblem(game({ human: 1 })), null);
  assert.doesNotMatch(game().record, /Ann/); // the stored game has no name that the player typed
  assert.equal(storedProblem(game({}, { browser: "c9d8e7f6-a5b4-4c3d-8e2f-1a0b9c8d7e6f" })), null);
  assert.equal(storedProblem(game({}, { outcome: "set_aside", result: "*" })), null); // left for a new start
  for (const side of ["blue", "red", "White"]) assert.equal(storedProblem(game({}, { side: side as never })), "side", side);
  // A takeback holds the engine's names of moves, with no mark, and nothing else
  for (const undone of [["a1*"], ["1a1>"], ["a9"], ["Fa1"], ["2@-6,-2"], ["a1; DROP TABLE"], ["pass"]]) {
    const problem = storedProblem(game({ undone: [{ at: 2, undone }] }));
    assert.equal(problem, undone[0] === "pass" ? null : "takebacks", undone[0]); // every game takes "pass"
  }
  assert.equal(storedProblem(null), "not an object");
});

test("the komi: half flats, within the limit of the record's size, and the card's limit is the server's", () => {
  for (const [komi, size] of [[0.5, 5], [-3, 5], [2.5, 6], [5, 6], [-5, 6]])
    assert.equal(storedProblem(game({ komi, start: emptyBoard(size) })), null, `${komi} on ${size}x${size}`);
  for (const [komi, size] of [[3.5, 5], [5.5, 6], [0.25, 6], [15, 6]])
    assert.equal(storedProblem(game({ komi, start: emptyBoard(size) })), "komi", `${komi} on ${size}x${size}`);
  // A record with no Size tag names no limit
  const sized = game({ komi: 2 });
  assert.equal(storedProblem({ ...sized, record: sized.record.replace(/\[Size "6"\]\n/, "") }), "komi");
  for (const size of TRAINED_SIZES)
    assert.equal(komiRule(PRACTICE_RULES, emptyBoard(size))?.largest, sizeKomiLimit(size), `${size}x${size}`);
});

test("a record's moves are its main line's, with the stack opening's 2 and the flattening's mark", () => {
  const { record } = game();
  assert.match(record, /d4<\*/);
  assert.equal(recordTakMoves(record), MOVES.length);
  assert.equal(recordTakMoves(record), parseRecord(record).moves.length, "the record's reader counts the same");
  const others = '[Size "5"]\n[TPS "x5/x5/x5/x5/1,2,x3 1 2"]\n\n2. 2a1> {a note: b2} (2. e5 a2) 3b2+12* 1/2-1/2\n';
  assert.equal(recordTakMoves(others), 2);
  assert.equal(recordTakMoves('[Opening "double black stack"]\n\n1. 2a1 e5 0-R\n'), 2);
});

test("the Function keeps a game once, with its moves, and deletes a browser's games", async () => {
  const { db, env } = database();
  const browser = "c9d8e7f6-a5b4-4c3d-8e2f-1a0b9c8d7e6f";
  assert.equal((await onRequestPost({ request: post(game({}, { browser })), env })).status, 201);
  assert.equal((await onRequestPost({ request: post(game({}, { browser })), env })).status, 200); // the same game again
  assert.equal((await onRequestPost({ request: post(game({ id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", human: 1 })), env })).status, 201);
  const rows = db.prepare("SELECT id, browser, network, visits, form, side, outcome, moves FROM practice_games ORDER BY id").all();
  assert.equal(rows.length, 2);
  assert.deepEqual({ ...rows[0] }, { id: "0b6a2c1e-5f3d-4a8b-9c7d-1e2f3a4b5c6d", browser, network: NETWORKS[0].id,
                                     visits: 64, form: "cpu", side: "white", outcome: "won", moves: MOVES.length });
  assert.equal({ ...rows[1] }.side, "black");
  assert.deepEqual((await (await onRequestDelete({ request: del(browser), env })).json()), { deleted: 1 });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM practice_games").get()!.n, 1); // the game sent with no number stays
  // A game with the deleted number that arrives later is not kept
  assert.equal((await onRequestPost({ request: post(game({ id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e" }, { browser })), env })).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM practice_games WHERE browser = ?").get(browser)!.n, 0);
});

test("the Function refuses what Mistak does not keep, and answers 503 without its database", async () => {
  const { db, env } = database();
  const status = async (body: unknown) => (await onRequestPost({ request: post(body), env })).status;
  assert.equal(await status("{not json"), 400); // a body that is not JSON
  assert.equal(await status(game({ undone: [{ at: 2, undone: ["2@5,-2"] }] })), 400); // a move that Tak's rules refuse
  assert.equal(await status(game({}, { side: "blue" as never })), 400); // a side that Tak has not
  assert.equal(await status(game({ komi: 3.5, start: emptyBoard(5) })), 400); // a komi outside the size's limit
  assert.equal(await status(game({ komi: 1.25 })), 400); // a komi that is not in half flats
  assert.equal(await status("x".repeat(70_000)), 413); // a body over the size limit
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM practice_games").get()!.n, 0);
  assert.equal((await onRequestPost({ request: post(game()), env: {} })).status, 503); // a deployment with no database
  assert.equal((await onRequestDelete({ request: del("*"), env })).status, 400);
  assert.equal((await onRequestDelete({ request: del("c9d8e7f6-a5b4-4c3d-8e2f-1a0b9c8d7e6f"), env: {} })).status, 503);
});

/** The browser's storage, in memory, for the sender's queue. */
function memoryStorage() {
  const items = new Map<string, string>();
  const storage = {
    getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, String(v)),
    removeItem: (k: string) => void items.delete(k), clear: () => items.clear(), key: () => null, get length() { return items.size; },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  return items;
}
/** The site's answers: the Function itself, with the environment that the case gives. Counts the requests. */
function siteAt(env: { GAMES?: D1 }) {
  const requests: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    requests.push(init.method!);
    const request = new Request(new URL(url, URL_), init);
    return init.method === "DELETE" ? onRequestDelete({ request, env }) : onRequestPost({ request, env });
  }) as typeof fetch;
  return requests;
}
const OUTBOX = "test:outbox";
const sender = (stores: boolean) => practiceSender<TakSide>({
  outbox: OUTBOX, stores, version: "5183d8a", linksGames: () => false, keptNumber: () => null, forgetNumber() {},
  rules: TAK,
});

test("a build without MISTAK_STORE_PRACTICE_GAMES sends no game and keeps none waiting", async () => {
  const items = memoryStorage();
  const requests = siteAt({});
  const { sendPractice, flushPractice } = sender(false);
  sendPractice(game());
  await flushPractice();
  assert.deepEqual(requests, []);
  assert.equal(items.has(OUTBOX), false);
});

test("a build with the variable and no database bound: each game waits in the browser, 50 at most, then goes", async () => {
  const items = memoryStorage();
  const requests = siteAt({}); // no binding: the Function answers 503
  const { sendPractice, flushPractice } = sender(true);
  const ids = Array.from({ length: 52 }, () => crypto.randomUUID());
  const settled = () => new Promise(resolve => setTimeout(resolve, 20)); // the send that the game started has its answer
  for (const id of ids) {
    sendPractice(game({ id }));
    await settled();
  }
  assert.equal(requests.length, ids.length); // each end tried, and each got the 503 that keeps the game waiting
  assert.ok(requests.every(m => m === "POST"));
  const waiting = JSON.parse(items.get(OUTBOX)!) as StoredPractice<TakSide>[];
  assert.deepEqual(waiting.map(g => g.id), ids.slice(-50)); // the oldest go
  // The database bound: the next visit sends them all, and the queue is empty
  const { db, env } = database();
  siteAt(env);
  await flushPractice();
  assert.equal(items.has(OUTBOX), false);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM practice_games").get()!.n, 50);
});
