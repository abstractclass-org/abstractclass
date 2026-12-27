// Checks a site's files of saved work (files.ts) at a komi (Hedge School's design 24): which results belong in a file,
// and the analysis file's board, out and back in. And the analysis file's network (Hedge School's design 21): the
// file names it, and the board that opens the file takes it, or asks the player. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisKey, cacheGetAtLeast, cachePut } from "./cache.ts";
import { ANALYSIS_FILE_VERSION, addressNetwork, belongs, boardNetwork, boardRefusal, exportAnalysis, fileEngine, fileKind,
         fileNetwork, keepAnalyses, loadBoardFile, loadReviewTabFile, readAnalysisFile, withNetwork, type AnalysisFile } from "./files.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { errorText } from "@abstractclass/engine/errors.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { keptKomiProblem, type KeptBoard } from "./kept.ts";
import { NotKept, refusedGame } from "./games.ts";
import { STORES, dbPut } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";

memoryDb(); // the export's store

const key = (moves: string) => analysisKey("fdfe5ad", "ab12", [moves], 512);

test("a komi's start does not belong to a game at komi 0", () => {
  const even = new Set(["", "a"]), atKomi = new Set(["komi=300", "komi=300 a"]);
  // A start at a komi, or after a set-up start, is no move from the standard start at komi 0.
  for (const start of ["komi=300", "komi=-300", "@s", "@s komi=300"]) assert.equal(belongs(key(start), even, null), false, start);
  // A move from a game's position belongs to it, at its own komi only.
  assert.equal(belongs(key("a b"), even, null), true);
  assert.equal(belongs(key("komi=300 a b"), atKomi, null), true);
  assert.equal(belongs(key("komi=300 a b"), even, null), false);
  assert.equal(belongs(key("a b"), atKomi, null), false);
  assert.equal(belongs(key(""), atKomi, null), false);
});

const FORMAT = "test-analysis";
/** A komi limit that the tests do not reach. */
const NO_LIMIT = Infinity;
const file = (board: object) => JSON.stringify({ format: FORMAT, version: ANALYSIS_FILE_VERSION, exported: "", site: "x", board, analyses: [] });

test("an analysis file keeps its board's komi, and its results at that komi", async () => {
  const board: KeptBoard = { version: 2, main: ["a"], nodes: [["a", 0]], komi: -300 };
  for (const [moves, value] of [["", 1], ["a", 2], ["komi=-300", 3], ["komi=-300 a", 4], ["komi=-300 a b", 5]] as const)
    await dbPut(STORES.analysis, key(moves), { value });
  /** The values of a file's results, in order. */
  const values = (f: AnalysisFile) => f.analyses.map(a => (a[1] as { value: number }).value).sort();
  const out = await exportAnalysis(FORMAT, board, "x", null);
  assert.deepEqual(values(out), [3, 4, 5]);
  const back = readAnalysisFile(JSON.stringify(out), "Test", FORMAT, NO_LIMIT);
  assert.equal(back.board.komi, -300);
  // A board at komi 0 takes its own results, and none at the komi.
  assert.deepEqual(values(await exportAnalysis(FORMAT, { ...board, komi: undefined }, "x", null)), [1, 2]);
});

test("an analysis file whose komi is not one says so", () => {
  const board = { version: 2, main: [], nodes: [] };
  assert.equal(readAnalysisFile(file({ ...board, komi: 7.5 }), "Test", FORMAT, NO_LIMIT).board.komi, 7.5);
  for (const komi of [2.25, "300", null, 1e6])
    assert.throws(() => readAnalysisFile(file({ ...board, komi }), "Test", FORMAT, NO_LIMIT), /cannot read the analysis file's lines/, String(komi));
  // A number that no Komi tag can give, as the file's text writes it: JSON reads the last three as Infinity.
  for (const komi of ["100000", "-100000.5", "1".repeat(17), "9".repeat(400), `-${"9".repeat(400)}.5`, "1e400"])
    assert.throws(() => readAnalysisFile(file({ ...board, komi: 7.5 }).replace("7.5", komi), "Test", FORMAT, NO_LIMIT),
                  /cannot read the analysis file's lines/, komi);
});

test("an analysis file whose komi is beyond the game's limit says so (Hedge School's design 24)", () => {
  const board = { version: 2, main: [], nodes: [] };
  assert.equal(readAnalysisFile(file({ ...board, komi: -5000 }), "Test", FORMAT, 5000).board.komi, -5000);
  assert.throws(() => readAnalysisFile(file({ ...board, komi: 5000.5 }), "Test", FORMAT, 5000),
    (e: Error) => e.message === 'the analysis file\'s komi "5000.5" must be from -5,000 to 5,000 points');
});

test("a game of several board sizes: an analysis file's and a kept board's komi within their size's limit", () => {
  // Tak's limit depends on the size (Mistak's design 34, item 8): here 2 on 5x5 and 4 on 6x6, by the size's TPS.
  const five = "x5/x5/x5/x5/x5 1 1", six = "x6/x6/x6/x6/x6/x6 1 1", bySize = (start: string | null) => (start === six ? 4 : 2);
  const board = (start: string, komi: number): KeptBoard => ({ version: 2, main: [], nodes: [], start, komi });
  assert.equal(readAnalysisFile(file(board(six, 4)), "Test", FORMAT, bySize).board.komi, 4);
  assert.throws(() => readAnalysisFile(file(board(five, 4)), "Test", FORMAT, bySize),
    (e: Error) => e.message === 'the analysis file\'s komi "4" must be from -2 to 2 points');
  assert.equal(keptKomiProblem(board(six, -4), bySize), null);
  assert.equal(keptKomiProblem(board(five, -4), bySize), 'its komi "-4" must be from -2 to 2 points');
});

const MANIFEST = { artifacts: [{ kind: "module", sha256: "m1", search: "s1" },
                               { kind: "model", sha256: "aa", id: "net-a", displayName: "Net A" },
                               { kind: "model", sha256: "bb", id: "net-b", displayName: "Net B" }] } as Manifest;
/** A file's results: one for each of `models`, in that order, of the search `search`. */
const results = (models: string[], search = "s1") => models.map((m, i): [string, unknown] => [analysisKey(search, m, [`m${i}`], 512), {}]);

test("an analysis file's network: the one it names, else the one network of its results that the site ships", () => {
  const named = { engine: { network: "net-b", networkName: "Net B", model: "bb" }, analyses: results(["aa", "aa"]) };
  assert.deepEqual(fileNetwork(named, MANIFEST), { kind: "one", network: "net-b" });
  assert.deepEqual(fileNetwork({ analyses: results(["bb", "bb"]) }, MANIFEST), { kind: "one", network: "net-b" });
  // A network that the site no longer ships beside a shipped one: its results are of no use here
  assert.deepEqual(fileNetwork({ analyses: results(["bb", "0dd"]) }, MANIFEST), { kind: "one", network: "net-b" });
  // Several: the most results first
  assert.deepEqual(fileNetwork({ analyses: results(["aa", "bb", "bb"]) }, MANIFEST),
                   { kind: "several", networks: [{ network: "net-b", results: 2 }, { network: "net-a", results: 1 }] });
  // A network that has gone: by the name the file gives, else none
  assert.deepEqual(fileNetwork({ ...named, engine: { ...named.engine, model: "0dd", networkName: "Old" } }, MANIFEST),
                   { kind: "gone", name: "Old" });
  assert.deepEqual(fileNetwork({ analyses: results(["0dd"]) }, MANIFEST), { kind: "gone", name: null });
  // No result that the site's search reads, or no manifest: the browser's network
  assert.deepEqual(fileNetwork({ analyses: results(["aa"], "s0") }, MANIFEST), { kind: "none" });
  assert.deepEqual(fileNetwork({ analyses: [] }, MANIFEST), { kind: "none" });
  assert.deepEqual(fileNetwork({ analyses: results(["aa"]) }, null), { kind: "none" });
});

test("the board's network of an analysis file: the file's, the player's choice, or none after a cancel", async () => {
  const read = (extra: object) => readAnalysisFile(JSON.stringify({ ...JSON.parse(file({ version: 2, main: [], nodes: [] })), ...extra }),
                                                   "Test", FORMAT, NO_LIMIT);
  const site = { site: "Test", name: (id: string) => id.toUpperCase(), offered: ["net-a"] };
  const never = async (): Promise<string | null> => assert.fail("asked");
  assert.deepEqual(await boardNetwork(read({ analyses: results(["aa"]) }), MANIFEST, site, never), { network: "net-a" });
  assert.deepEqual(await boardNetwork(read({}), MANIFEST, site, never), { network: null }); // the browser's
  const several = read({ analyses: results(["aa", "bb"]) });
  assert.deepEqual(await boardNetwork(several, MANIFEST, site, async q => q.choices[1].network), { network: "net-b" });
  assert.equal(await boardNetwork(several, MANIFEST, site, async () => null), null); // a cancel
  const gone = read({ analyses: results(["0dd"]) });
  assert.deepEqual(await boardNetwork(gone, MANIFEST, site, async q => {
    assert.deepEqual(q.choices, [{ network: "net-a", name: "NET-A" }]); // the networks that the settings offer
    return q.choices[0].network;
  }), { network: "net-a" });
  assert.equal(withNetwork("/analysis#packed=x", null), "/analysis#packed=x");
  // The board reads it back from its address, while the site ships it, and only from an analysis file's address
  const address = withNetwork("/analysis#packed=x&via=analysis_file", "net-a"), ships = (id: string) => id === "net-a";
  assert.equal(address, "/analysis#packed=x&via=analysis_file&network=net-a");
  assert.equal(addressNetwork(new URLSearchParams(address.split("#")[1]), ships), "net-a");
  assert.equal(addressNetwork(new URLSearchParams("packed=x&via=analysis_file&network=net-b"), ships), null);
  assert.equal(addressNetwork(new URLSearchParams("packed=x&network=net-a"), ships), null); // a shared link's
});

test("an analysis file names the board's network, out and back in, and not the board's own in its lines", async () => {
  const engine = fileEngine(MANIFEST, "net-a");
  assert.deepEqual(engine, { network: "net-a", networkName: "Net A", model: "aa", search: "s1" });
  assert.equal(fileEngine(MANIFEST, "net-c"), null);
  const out = await exportAnalysis(FORMAT, { version: 2, main: [], nodes: [], network: "net-b" }, "x", null, engine);
  assert.equal("network" in out.board, false);
  const back = readAnalysisFile(JSON.stringify(out), "Test", FORMAT, NO_LIMIT);
  assert.deepEqual(back.engine, engine);
  // An engine that the reader cannot use is as none
  for (const bad of [null, "net-a", { network: "net-a" }, { network: 1, model: "aa" }])
    assert.equal(readAnalysisFile(JSON.stringify({ ...out, engine: bad }), "Test", FORMAT, NO_LIMIT).engine, undefined, JSON.stringify(bad));
  // An older file has none
  assert.equal(readAnalysisFile(file({ version: 2, main: [], nodes: [] }), "Test", FORMAT, NO_LIMIT).engine, undefined);
});

test("the Analysis board loads an analysis file at its address, and refuses a review file or a broken one", async () => {
  const kind = (text: string) => fileKind(text, "test-review", "test-analysis");
  const open = async (text: string) => {
    if (text.includes("cancel")) return null;
    readAnalysisFile(text, "Test", "test-analysis", 5000); // throws for a file that does not read
    return "/analysis#packed=AAAA";
  };
  /** The addresses that the board went to. */
  const went: string[] = [];
  const load = (data: unknown, go = (address: string) => { went.push(address); }) =>
    loadBoardFile(new Blob([typeof data === "string" ? data : JSON.stringify(data)]), kind, open, go);
  assert.equal(await load(file({ version: 2, main: [], nodes: [] })), null);
  assert.equal(await load({ format: "test-analysis", cancel: true }), null);
  assert.deepEqual(went, ["/analysis#packed=AAAA"]);
  assert.equal(await load({ format: "test-review" }),
               "The Analysis board cannot load this file: this is a review file: load it in the Review tab.");
  assert.equal(await load({ format: "other" }),
               "The Analysis board cannot load this file: This is not a Test analysis file.");
  // A board that cannot go to the address says so too
  assert.equal(await load(file({ version: 2, main: [], nodes: [] }), () => { throw new Error("the address is refused"); }),
               "The Analysis board cannot load this file: the address is refused.");
  assert.deepEqual(went, ["/analysis#packed=AAAA"]);
});

test("the Review tab opens an analysis file on the board and a review file in its review, or says why not", async () => {
  const kind = (text: string) => fileKind(text, "test-review", "test-analysis");
  /** What each step did, in its order. */
  const done: string[] = [];
  const load = (data: unknown, fail?: "open" | "go" | "review" | "refused" | "engine" | "full" | "fault") =>
    loadReviewTabFile(new Blob([JSON.stringify(data)]), "Test", kind, {
      open: async text => {
        if (fail === "open") throw new Error("the file has no board");
        return text.includes("cancel") ? null : "/analysis#packed=AAAA";
      },
      go: async address => {
        if (fail === "go") throw new Error("the address is refused");
        done.push(`go ${address}`);
      },
      review: async () => {
        if (fail === "review") throw new Error("This is not a Test review file.");
        if (fail === "refused") throw refusedGame(new Error("The rules refuse move 3."));
        if (fail === "engine") throw refusedGame(new EngineFailed("error", new Error("a trap"), "The engine has an error."));
        if (fail === "full") throw new NotKept("full");
        if (fail === "fault") throw new NotKept("blocked", "g-held"); // a fault: the tab's memory holds the game
        done.push("review");
      },
      failed: (source, failure, e) => {
        done.push(`failed ${source} ${failure}`);
        if (e instanceof EngineFailed) done.push(`report ${errorText(e.cause)}`);
      },
      held: id => { done.push(`held ${id}`); },
    });
  assert.equal(await load({ format: "test-analysis" }), null);
  assert.equal(await load({ format: "test-analysis", cancel: true }), null);
  assert.equal(await load({ format: "test-review" }), null);
  assert.deepEqual(done, ["go /analysis#packed=AAAA", "review"]);
  done.length = 0;
  // The tab's notice keeps the error's own text: it adds no period
  const problem = (text: string) => ({ text, help: null });
  assert.deepEqual(await load({ format: "test-analysis" }, "open"), problem("Test could not load this file: the file has no board"));
  assert.deepEqual(await load({ format: "test-analysis" }, "go"), problem("Test could not load this file: the address is refused"));
  // Any file that is not an analysis file goes to the review's reader, which says what is wrong with it
  assert.deepEqual(await load({ format: "other" }, "review"),
                   problem("Test could not load this file: This is not a Test review file."));
  // A review file whose game the site refuses: the problem in the refusal's words
  assert.deepEqual(await load({ format: "test-review" }, "refused"),
                   problem("Test could not load this file: The rules refuse move 3."));
  // An engine that fails in the game's check: the problem in the failure's words
  assert.deepEqual(await load({ format: "test-review" }, "engine"),
                   problem("Test could not load this file: The engine has an error."));
  // A review file whose game the browser does not keep: the problem says why, then the line that helps
  assert.deepEqual(await load({ format: "test-review" }, "full"),
                   { text: "Test could not load this file: This browser's storage for the site is full.",
                     help: "Make space on this device, or delete the data of other sites in the browser's settings. "
                       + "Then try again." });
  // Each failure counts by its source and why (games.ts, loadFailure), and comes with its error, for the report
  assert.deepEqual(done, ["failed analysis_file file", "failed analysis_file file", "failed review_file file",
                          "failed review_file rejected", "failed review_file engine", "report a trap",
                          "failed review_file rejected"]);
  done.length = 0;
  // A fault of the store: the problem and its event as before, then the review of the game that the tab holds
  assert.deepEqual(await load({ format: "test-review" }, "fault"),
                   { text: "Test could not load this file: This browser does not let the site keep games (a private "
                       + "window, or blocked site data).",
                     help: "Open this site in a window that is not private. Make sure that the browser's settings let "
                       + "the site keep data. Then try again." });
  assert.deepEqual(done, ["failed review_file rejected", "held g-held"]);
});

/** A file that the browser cannot read: one deleted or moved after the player chose it. */
const unreadable = () => {
  const file = new Blob(["{}"]);
  file.text = () => Promise.reject(new DOMException("The requested file could not be read.", "NotReadableError"));
  return file;
};

test("a file that the browser cannot read gives the board's notice and the tab's, and the tab counts it", async () => {
  const kind = (text: string) => fileKind(text, "test-review", "test-analysis");
  const never = async () => { throw new Error("no step runs"); };
  assert.equal(await loadBoardFile(unreadable(), kind, never, never),
               "The Analysis board cannot load this file: the browser cannot read it. Load the file again.");
  const failed: string[] = [];
  assert.deepEqual(await loadReviewTabFile(unreadable(), "Test", kind,
                                           { open: never, go: never, review: never,
                                             failed: (s, failure) => { failed.push(`${s} ${failure}`); },
                                             held: never }),
                   { text: "Test could not load this file: the browser cannot read it. Load the file again.", help: null });
  // The tab does not know the file's kind: it counts it as every file that is not an analysis file
  assert.deepEqual(failed, ["review_file file"]);
});

test("the Analysis board's notice says what it cannot take, and why, as one sentence", () => {
  assert.equal(boardRefusal("open", "record", "move 3 is not legal"),
               "The Analysis board cannot open this record: move 3 is not legal.");
  assert.equal(boardRefusal("load", "link", new Error("the link is broken.")),
               "The Analysis board cannot load this link: the link is broken.");
});

test("the tab shows a loaded file's results at once: over a position noted as not stored, and over a result that it holds", async () => {
  const read = (moves: string[]) => cacheGetAtLeast("load", "a1", moves, 256);
  const at = (moves: string[], visits: number) => analysisKey("load", "a1", moves, visits);
  await cachePut(at(["b"], 256), { visits: 256 });
  await cachePut(at(["c"], 512), { visits: 512, from: "the tab" });
  // The board looks at the three positions, then the player loads the file in the same tab
  assert.deepEqual([await read(["a"]), await read(["b"]), await read(["c"])],
    [undefined, { visits: 256 }, { visits: 512, from: "the tab" }]);
  const loaded = JSON.parse(file({ version: 2, main: ["a"], nodes: [["a", 0]] })) as AnalysisFile;
  await keepAnalyses({ ...loaded, analyses: [[at(["a"], 512), { visits: 512 }], [at(["b"], 1024), { visits: 1024 }],
                                             [at(["c"], 512), { visits: 512, from: "the file" }]] }, null);
  assert.deepEqual(await read(["a"]), { visits: 512 });
  assert.deepEqual(await read(["b"]), { visits: 1024 }); // the deeper one, as after a new load of the page
  assert.deepEqual(await read(["c"]), { visits: 512, from: "the file" });
});
