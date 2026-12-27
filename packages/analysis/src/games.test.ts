// Checks the store of the player's games (games.ts) on a site of words: a record is its moves as words, one that holds
// "!" does not read, and a game's id is its moves joined. The store in memory stands in for IndexedDB, and local storage
// is the test's own, as the browser's. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { STORES, dbGet, dbPut, holdsTabOnly, tabChange } from "@abstractclass/storage/db.ts";
import { readRecord, type GameRecord, type Notation } from "@abstractclass/record/record.ts";
import { NotKept, gameNotFound, gameStore, gameTabOnly, heldGame, heldOfGame, heldThen, keepHelp, keepThen, markReviewed,
         notKeptText, setGamePartner, setGameSettings, tabOnlyLines, type StoredGame, type WhyNotKept } from "./games.ts";

const db = memoryDb(); // before the first read or write: db.ts opens the store once
const local = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v),
  removeItem: (k: string) => void local.delete(k) } });
// The browser's answer to the request to keep the site's data (@abstractclass/storage/persist.ts): counted.
let persistAsked = 0;
Object.defineProperty(globalThis.navigator, "storage", { configurable: true, value: {
  persisted: async () => false, persist: async () => (persistAsked++, true) } });

type Words = { moves: string[] };
const LAST = "words:last-review:1";
const store = gameStore<Words>({
  parse: text => { if (text.includes("!")) throw new Error("not a record"); return { moves: text.split(" ") }; },
  id: record => `w-${record.moves.join("")}`, start: () => null, result: () => null,
  lastReviewKey: LAST,
});

test("a game that a full store refuses: the tab holds it, keepGame gives its id, and the page's words say so", async () => {
  assert.equal(await store.keepGame("k e p t", { moves: ["k", "e", "p", "t"] }), "w-kept");
  db.full();
  try {
    assert.equal(await store.keepGame("f u l l", { moves: ["f", "u", "l", "l"] }), "w-full");
    assert.deepEqual(gameTabOnly("w-full"), { why: "full", fault: false });
    assert.equal(gameTabOnly("w-kept"), null);
    assert.deepEqual(await store.saveGame("f u l l", { moves: ["f", "u", "l", "l"] }), { id: "w-full", kept: true });
    // A game kept already needs no write
    assert.equal(await store.keepGame("k e p t", { moves: ["k", "e", "p", "t"] }), "w-kept");
    const { line, help, why, until } = tabOnlyLines("full");
    assert.deepEqual({ line, help }, {
      line: "This browser's storage for the site is full. You can review this game until you close this tab or load the "
        + "page again.",
      help: "To keep your games, make space on this device, or delete the data of other sites in the browser's settings.",
    });
    assert.equal(`${why} ${until}`, line); // a fault's page shows them apart: why as its error, then until when
    assert.match(tabOnlyLines("full", true).line, /You can review your last game until/);
  } finally { db.full(false); }
  assert.equal(db.rows(STORES.games).has("w-full"), false); // the store itself holds nothing of it
  assert.equal((await store.loadGame("w-full"))?.game.record, "f u l l");
  assert.deepEqual((await store.listGames()).map(g => g.game.id).sort(), ["w-full", "w-kept"]);
  await store.deleteGame("w-full");
  await store.deleteGame("w-kept");
  assert.equal(gameTabOnly("w-full"), null);
});

test("a write that fails for another reason than space: keepGame throws why, in the import's words, and the tab holds "
     + "the game", async () => {
  db.hold();
  const failed = store.keepGame("f a u l t", { moves: ["f", "a", "u", "l", "t"] }).catch((e: unknown) => e);
  while (!db.puts(STORES.games).includes("w-fault")) await new Promise(step => setTimeout(step));
  db.release(false);
  const e = await failed;
  assert.ok(e instanceof NotKept);
  assert.equal(e.message, "This browser does not let the site keep games (a private window, or blocked site data).");
  assert.equal(keepHelp(e), "Open this site in a window that is not private. Make sure that the browser's settings let the "
    + "site keep data. Then try again.");
  // The tab's memory holds the game, as after a refusal, and the error names it
  assert.equal(heldGame(e), "w-fault");
  assert.deepEqual(gameTabOnly("w-fault"), { why: "blocked", fault: true });
  assert.equal((await store.loadGame("w-fault"))?.game.record, "f a u l t");
  // What a way in keeps with the game goes on for the held game, then the fault is thrown
  let rest: string | null = null;
  const after = await keepThen(async () => { throw e; }, async id => { rest = id; }).catch((x: unknown) => x);
  assert.equal(rest, "w-fault");
  assert.equal(after, e);
  await store.deleteGame("w-fault");
  assert.equal(gameTabOnly("w-fault"), null);
  assert.equal(heldGame(new Error("Move 2 is illegal.")), null);
  // The page opens the held game, and nothing after a failure that holds none
  const opened: string[] = [];
  for (const failure of [e, new NotKept("full"), new Error("Move 2 is illegal.")])
    heldThen(failure, id => opened.push(id));
  assert.deepEqual(opened, ["w-fault"]);
  // A record that the rules refuse is no store's failure: its page keeps its own next line
  assert.equal(keepHelp(new Error("Move 2 is illegal.")), null);
});

test("a game kept once is one game, kept with its record and when it came, and asks the browser to keep the site's data", async () => {
  const first = await store.saveGame("a b c", { moves: ["a", "b", "c"] });
  assert.deepEqual(first, { id: "w-abc", kept: true });
  const again = await store.saveGame("a b c", { moves: ["a", "b", "c"] });
  assert.deepEqual(again, first);
  const stored = await dbGet<StoredGame>(STORES.games, "w-abc");
  assert.equal(stored?.record, "a b c");
  assert.equal(stored?.version, 1);
  assert.ok(stored && !Number.isNaN(Date.parse(stored.added)));
  assert.equal(persistAsked, 1); // once a page
  assert.deepEqual((await store.loadGame("w-abc"))?.record, { moves: ["a", "b", "c"] });
  assert.equal(await store.loadGame("w-none"), undefined);
});

test("the list: newest first, without a game whose record does not read, and with a game kept before the list", async () => {
  db.rows(STORES.games).clear();
  const game = (id: string, record: string, added: string): StoredGame => ({ version: 1, id, record, added });
  db.rows(STORES.games).set("w-ab", game("w-ab", "a b", "2026-11-01T10:00:00.000Z"));
  db.rows(STORES.games).set("w-cd", game("w-cd", "c d", "2026-11-03T10:00:00.000Z"));
  db.rows(STORES.games).set("w-bad", game("w-bad", "a !", "2026-11-04T10:00:00.000Z"));
  // A game that a site kept before it had a list (Cyanotype's review): its record and when it came, under its id
  db.rows(STORES.games).set("w-old", { record: "e f", added: "2026-11-02T10:00:00.000Z" });
  const listed = await store.listGames();
  assert.deepEqual(listed.map(g => g.game.id), ["w-cd", "w-old", "w-ab"]);
  assert.deepEqual(listed[1], { game: { version: 1, id: "w-old", record: "e f", added: "2026-11-02T10:00:00.000Z" },
                                record: { moves: ["e", "f"] }, start: null });
  assert.equal((await store.loadGame("w-old"))?.game.id, "w-old");
  // A mark or settings on such a game keep its record
  await setGameSettings("w-old", { network: "n1", visits: 1024 });
  assert.deepEqual((await store.loadGame("w-old"))?.game.settings, { network: "n1", visits: 1024 });
  assert.equal((await store.loadGame("w-old"))?.game.record, "e f");
});

test("a game that the open store lacks is missing, and the words give no other reason", async () => {
  assert.deepEqual(await gameNotFound("xy"), { missing: true, why: "This browser has no game xy." });
});

test("a delete removes the game, its variations and the last review's pointer to it, and leaves the others", async () => {
  db.rows(STORES.games).clear();
  await store.saveGame("a b", { moves: ["a", "b"] });
  await store.saveGame("c d", { moves: ["c", "d"] });
  await dbPut(STORES.branches, "w-ab", { version: 2, nodes: [["a b x", 0]] });
  store.rememberReview("w-ab");
  assert.equal(store.lastReview(), "w-ab");
  await store.deleteGame("w-ab");
  assert.equal(await store.loadGame("w-ab"), undefined);
  assert.equal(await dbGet(STORES.branches, "w-ab"), undefined);
  assert.equal(store.lastReview(), null);
  assert.deepEqual((await store.listGames()).map(g => g.game.id), ["w-cd"]);
  // The delete of another game leaves the last review's pointer
  store.rememberReview("w-cd");
  await store.saveGame("e f", { moves: ["e", "f"] });
  await store.deleteGame("w-ef");
  assert.equal(store.lastReview(), "w-cd");
});

test("a delete that the browser fails throws, and leaves the game, its variations and the pointer to it", async () => {
  db.rows(STORES.games).clear();
  const words = { moves: ["a", "b"] }, tree = { version: 2, nodes: [["a b x", 0]] };
  await store.saveGame("a b", words);
  await dbPut(STORES.branches, "w-ab", tree);
  store.rememberReview("w-ab");
  const { record } = (await store.listGames())[0];
  const before = new Map(local);
  const left = db.fail(1, "readwrite", STORES.games);
  await assert.rejects(store.deleteGame("w-ab"), { message: "the browser did not delete the game" });
  assert.equal(left(), 0);
  assert.deepEqual((await store.listGames()).map(g => g.game.id), ["w-ab"]);
  assert.deepEqual(await dbGet(STORES.branches, "w-ab"), tree);
  assert.deepEqual(local, before); // the last review's pointer, and no removal of earlier results due
  assert.equal((await store.loadGame("w-ab"))?.record, record); // still parsed
  // The next delete, which the browser takes, removes both
  await store.deleteGame("w-ab");
  assert.equal(await store.loadGame("w-ab"), undefined);
  assert.equal(await dbGet(STORES.branches, "w-ab"), undefined);
});

test("a delete whose variations the browser does not remove: the game is gone, and nothing is thrown", async () => {
  db.rows(STORES.games).clear();
  await store.saveGame("a b", { moves: ["a", "b"] });
  await dbPut(STORES.branches, "w-ab", { version: 2, nodes: [["a b x", 0]] });
  store.rememberReview("w-ab");
  const left = db.fail(1, "readwrite", STORES.branches);
  await store.deleteGame("w-ab");
  assert.equal(left(), 0);
  assert.equal(await store.loadGame("w-ab"), undefined);
  assert.equal(store.lastReview(), null);
  db.rows(STORES.branches).clear();
});

test("a delete that the browser fails throws also when the tab holds a later change of the game: both are still there", async () => {
  db.rows(STORES.games).clear();
  await store.saveGame("a b", { moves: ["a", "b"] });
  const settings = { network: "n1", visits: 1024 };
  db.full();
  await setGameSettings("w-ab", settings);
  db.full(false);
  const left = db.fail(1, "readwrite", STORES.games);
  await assert.rejects(store.deleteGame("w-ab"), { message: "the browser did not delete the game" });
  assert.equal(left(), 0);
  assert.equal((db.rows(STORES.games).get("w-ab") as StoredGame).settings, undefined); // the store's older game
  assert.deepEqual((await store.loadGame("w-ab"))?.game.settings, settings);
  assert.deepEqual(tabChange(STORES.games, "w-ab"), { why: "full", fault: false });
  await store.deleteGame("w-ab");
  assert.equal(await store.loadGame("w-ab"), undefined);
  assert.equal(holdsTabOnly(), false);
});

test("a deleted game's variations leave the tab's memory, also when the browser keeps its older ones", async () => {
  db.rows(STORES.games).clear();
  await store.saveGame("a b", { moves: ["a", "b"] });
  const older = { version: 2, nodes: [["a b x", 0]] };
  await dbPut(STORES.branches, "w-ab", older);
  db.full();
  await dbPut(STORES.branches, "w-ab", { version: 2, nodes: [["a b x", 0], ["a b y", 0]] });
  db.full(false);
  assert.equal(holdsTabOnly(), true);
  const left = db.fail(1, "readwrite", STORES.branches);
  await store.deleteGame("w-ab");
  assert.equal(left(), 0);
  assert.equal(holdsTabOnly(), false); // a load of the page loses nothing now
  assert.deepEqual(await dbGet(STORES.branches, "w-ab"), older);
  db.rows(STORES.branches).clear();
});

test("a game that only the tab's memory holds is deleted, also while the browser fails", async () => {
  db.rows(STORES.games).clear();
  db.full();
  try {
    await store.saveGame("t a b", { moves: ["t", "a", "b"] });
    assert.deepEqual(gameTabOnly("w-tab"), { why: "full", fault: false });
    await store.deleteGame("w-tab"); // the store still refuses each write
  } finally { db.full(false); }
  assert.equal(gameTabOnly("w-tab"), null);
  assert.deepEqual(await store.listGames(), []);
});

test("a finished review's mark stays on its game, and a mark of a game no longer kept is not written", async () => {
  db.rows(STORES.games).clear();
  await store.saveGame("a b", { moves: ["a", "b"] });
  const done = { module: "m1", model: "n1", network: "lite", visits: 512, search: "s1", modules: ["m1"] };
  await markReviewed("w-ab", done);
  const { modules: _, ...mark } = done;
  assert.deepEqual({ ...(await store.loadGame("w-ab"))?.game.reviewed, at: undefined }, { ...mark, at: undefined });
  await markReviewed("w-gone", done);
  assert.equal(await dbGet(STORES.games, "w-gone"), undefined);
});

// The records that a store has read stay parsed for the page's visit, by their whole text (gameStore's `parsed`): a
// second read of the list parses none again. `parses` counts the site's parse calls.
let parses = 0;
const counted = gameStore<Words>({
  parse: text => {
    parses++;
    if (text.includes("!")) throw new Error("not a record");
    return { moves: text.split(" ") };
  },
  id: record => `w-${record.moves.join("")}`, start: () => null, result: () => null,
  lastReviewKey: "words:last-review:counted",
});
const kept = (id: string, record: string): StoredGame =>
  ({ version: 1, id, record, added: "2026-12-01T10:00:00.000Z" });

test("a second read of the stored games parses no record again, and a record that does not read is parsed each time",
     async () => {
  db.rows(STORES.games).clear();
  db.rows(STORES.games).set("w-ab", kept("w-ab", "a b"));
  db.rows(STORES.games).set("w-cd", kept("w-cd", "c d"));
  db.rows(STORES.games).set("w-bad", kept("w-bad", "a !"));
  parses = 0;
  const first = await counted.listGames();
  assert.equal(parses, 3);
  const again = await counted.listGames();
  assert.equal(parses, 4); // the bad record only: it is not kept
  assert.deepEqual(again.map(g => g.record), first.map(g => g.record));
  // The earlier results' removal (readGames) and a review's open (loadGame) take the parsed records too
  counted.readGames([...db.rows(STORES.games)] as [string, unknown][]);
  assert.equal((await counted.loadGame("w-ab"))?.record, first.find(g => g.game.id === "w-ab")?.record);
  assert.equal(parses, 5);
});

test("a record with a new text under the same id parses again, as another tab can write it", async () => {
  db.rows(STORES.games).clear();
  db.rows(STORES.games).set("w-ab", kept("w-ab", "a b"));
  await counted.listGames();
  parses = 0;
  db.rows(STORES.games).set("w-ab", kept("w-ab", "a  b"));
  const [read] = await counted.listGames();
  assert.equal(parses, 1);
  assert.deepEqual(read.record, { moves: ["a", "", "b"] });
  assert.deepEqual((await counted.loadGame("w-ab"))?.record, { moves: ["a", "", "b"] });
  assert.equal(parses, 1);
});

test("a game deleted from the store leaves the parsed records: by deleteGame at once, by another tab at the next read",
     async () => {
  db.rows(STORES.games).clear();
  db.rows(STORES.games).set("w-ab", kept("w-ab", "a b"));
  db.rows(STORES.games).set("w-cd", kept("w-cd", "c d"));
  await counted.listGames();
  // deleteGame: the game's record goes at once. The same game kept again, with no read between, parses again.
  await counted.deleteGame("w-ab");
  db.rows(STORES.games).set("w-ab", kept("w-ab", "a b"));
  parses = 0;
  await counted.loadGame("w-ab");
  assert.equal(parses, 1);
  // Another tab's delete: the next read leaves it out of the parsed records
  await counted.listGames();
  db.rows(STORES.games).delete("w-cd");
  await counted.listGames();
  db.rows(STORES.games).set("w-cd", kept("w-cd", "c d"));
  parses = 0;
  await counted.listGames();
  assert.equal(parses, 1);
});

// Two Tak records (PTN, Mistak's frame: @abstractclass/record's readRecord) with one move list and other tags: a 5x5
// and a 6x6, and two komis. The key is the record's whole text, so each parses as its own record with its own size,
// komi, start and id. Mistak's own parse is in apps/mistak, which a package does not import: this notation reads the
// Size tag and takes every word as a move.
const tak: Notation<null> = {
  read: word => ({ name: word, mark: null, markAt: word.length }), mark: () => "", none: null,
  ptn: { result: word => (["R-0", "0-R", "1/2-1/2", "*"].includes(word) ? word : null),
         tagName: name => (name.toLowerCase() === "size" ? "Size" : name.toLowerCase() === "komi" ? "Komi" : name),
         tagsProblem: tags => (tags.Size ? null : { tag: null, problem: "no size" }) },
};
type Tak = GameRecord<null>;
const takStore = gameStore<Tak>({
  parse: text => { parses++; return readRecord(text, tak); },
  id: record => `t-${record.tags.Size}-${record.komi}-${record.moves.join("")}`,
  start: record => `x${record.tags.Size}`, result: record => record.result, lastReviewKey: "tak:last-review:test",
});

test("two Tak records with one move list and other tags parse as two records, each with its own size and komi",
     async () => {
  db.rows(STORES.games).clear();
  const moves = "\n\n1. a1 e5 2. b2 c3";
  const texts = { five: `[Size "5"]${moves}`, six: `[Size "6"]${moves}`, komi: `[Size "6"]\n[Komi "2"]${moves}` };
  const ids: string[] = [];
  for (const text of Object.values(texts)) ids.push(await takStore.keepGame(text, readRecord(text, tak)));
  assert.deepEqual(ids, ["t-5-0-a1e5b2c3", "t-6-0-a1e5b2c3", "t-6-2-a1e5b2c3"]);
  parses = 0;
  const list = await takStore.listGames(), again = await takStore.listGames();
  assert.equal(parses, 3);
  for (const read of [list, again]) {
    const byId = new Map(read.map(g => [g.game.id, g]));
    assert.deepEqual(ids.map(id => [byId.get(id)?.record.tags.Size, byId.get(id)?.record.komi, byId.get(id)?.start]),
                     [["5", 0, "x5"], ["6", 0, "x6"], ["6", 2, "x6"]]);
    assert.deepEqual(read.map(g => g.record.moves), [["a1", "e5", "b2", "c3"], ["a1", "e5", "b2", "c3"],
                                                    ["a1", "e5", "b2", "c3"]]);
  }
});

// A kept game with no result takes the record of the same game brought again with one (gameStore's save). The Tak
// store's id leaves the result out, so `inPlay` and `ended` are one game.
const inPlay = '[Player1 "Ann"]\n[Size "5"]\n\n1. a1 e5 2. b2 c3', ended = `${inPlay} R-0`;
const ID = "t-5-0-a1e5b2c3";
const bring = (text: string) => takStore.keepGame(text, readRecord(text, tak));

test("a kept game with no result takes the record of the same game brought with one, and keeps the rest", async () => {
  // No result, and the record's own `*` for none
  for (const first of [inPlay, `${inPlay} *`]) {
    db.rows(STORES.games).clear();
    assert.equal(await bring(first), ID);
    const mark = { module: "m1", model: "n1", network: "lite", visits: 512, search: "s1", modules: ["m1"] };
    await markReviewed(ID, mark);
    await setGameSettings(ID, { network: "n1", visits: 1024 });
    await setGamePartner(ID, { name: "Partner", save: "https://partner.example/save" });
    const lines = { version: 2, nodes: [["a1 e5 x", 0]] };
    await dbPut(STORES.branches, ID, lines);
    await takStore.listGames(); // the first text's record is parsed, as in a visit that showed the list
    const before = await dbGet<StoredGame>(STORES.games, ID);
    assert.ok(before?.reviewed && before.settings && before.partner);
    assert.equal(await bring(ended), ID);
    assert.deepEqual(await dbGet(STORES.games, ID), { ...before, record: ended });
    assert.deepEqual(await dbGet(STORES.branches, ID), lines);
    // The page's parsed records are by text: the list and the review read the new one
    assert.equal((await takStore.loadGame(ID))?.record.result, "R-0");
    assert.deepEqual((await takStore.listGames()).map(g => g.record.result), ["R-0"]);
  }
});

test("a kept game with a result never changes, and one with none changes for no copy without a result", async () => {
  const other = ended.replace("Ann", "Bo");
  for (const [first, ...again] of [[ended, other.replace("R-0", "0-R"), other, inPlay, `${inPlay} *`],
                                   [inPlay, `${inPlay.replace("Ann", "Bo")} *`, inPlay.replace("Ann", "Bo")]]) {
    db.rows(STORES.games).clear();
    await bring(first);
    const before = await dbGet(STORES.games, ID);
    for (const text of again) {
      assert.equal(await bring(text), ID);
      assert.deepEqual(await dbGet(STORES.games, ID), before);
    }
  }
});

// A record in Hedge School's form, whose Result tag can be any text: the reader refuses PTN's alone.
const words: Notation<null> = {
  read: word => (/^[a-z]\d$/.test(word) ? { name: word, mark: null, markAt: word.length } : "not a move"),
  mark: () => "", none: null,
};
const wordStore = gameStore<GameRecord<null>>({
  parse: text => readRecord(text, words), id: record => `g-${record.moves.join("")}`, start: () => null,
  result: record => record.result, lastReviewKey: "words:last-review:results",
});

test("a kept game whose Result tag says no ending takes the result, and a copy with such a tag takes no game's place",
     async () => {
  const text = (tag: string, end = "") => `[Result "${tag}"]\n\n1. a1 2. b2 c3${end}`;
  const keep = (record: string) => wordStore.keepGame(record, readRecord(record, words));
  const kept = async () => (await dbGet<StoredGame>(STORES.games, "g-a1b2c3"))?.record;
  for (const tag of ["?", "-", "", "unknown", "1-0"]) {
    db.rows(STORES.games).clear();
    await keep(text(tag));
    await keep(text("b+R", " b+R"));
    assert.equal(await kept(), text("b+R", " b+R"));
    db.rows(STORES.games).clear();
    await keep(text("*", " *"));
    await keep(text(tag));
    assert.equal(await kept(), text("*", " *"));
  }
});

test("a kept game whose record does not read stays, and the import of its copy with a result does not fail",
     async () => {
  db.rows(STORES.games).clear();
  const broken = kept(ID, "not a record");
  db.rows(STORES.games).set(ID, broken);
  assert.equal(await bring(ended), ID);
  assert.deepEqual(db.rows(STORES.games).get(ID), broken);
});

test("a game in the tab's memory takes the result there, and a kept game whose write is refused stays kept",
     async () => {
  db.rows(STORES.games).clear();
  db.full();
  try {
    assert.equal(await bring(inPlay), ID);
    assert.equal(await bring(ended), ID);
    assert.deepEqual(gameTabOnly(ID), { why: "full", fault: false });
    assert.equal((await takStore.loadGame(ID))?.record.result, "R-0");
    assert.equal(db.rows(STORES.games).has(ID), false);
  } finally { db.full(false); }
  await takStore.deleteGame(ID);
  // The store holds the first copy and is then full: the import opens the game, the tab shows the result, and the
  // store's copy stays as it was. The store takes the result when the game is brought again with room.
  await bring(inPlay);
  db.full();
  try {
    assert.equal(await bring(ended), ID);
    assert.equal(gameTabOnly(ID), null);
    assert.equal((await takStore.loadGame(ID))?.record.result, "R-0");
    assert.equal((db.rows(STORES.games).get(ID) as StoredGame).record, inPlay);
    assert.deepEqual(heldOfGame(ID), { why: "full", fault: false, change: true }); // the review's line says it
  } finally { db.full(false); }
  assert.equal(await bring(ended), ID);
  assert.equal((db.rows(STORES.games).get(ID) as StoredGame).record, ended);
  assert.equal(heldOfGame(ID), null);
  await takStore.deleteGame(ID);
  // A fault of that write: the tab shows the result too, and no line, as no words of the site are true of it
  await bring(inPlay);
  db.hold();
  const before = db.puts(STORES.games).length, faulty = bring(ended);
  while (db.puts(STORES.games).length === before) await new Promise(step => setTimeout(step));
  db.release(false);
  assert.equal(await faulty, ID);
  assert.equal((await takStore.loadGame(ID))?.record.result, "R-0");
  assert.equal(heldOfGame(ID), null);
  await takStore.deleteGame(ID);
});

test("the words for changes that the browser did not keep: why, then what helps in that case, or when they are lost", () => {
  const start = "The browser did not keep your latest changes to this analysis, because ";
  const said = (why: Exclude<WhyNotKept, "newerTab">) => { // the site's frame says that one (NewerTabNote.svelte)
    const text = notKeptText(why, "analysis");
    assert.ok(text.startsWith(start));
    return text.slice(start.length);
  };
  const space = "make space on this device, or delete the data of other sites in the browser's settings.";
  assert.equal(said("full"), `its storage is full. To keep them, ${space} Then add one more move in this tab.`);
  assert.equal(said("fault"), "its storage had an error. To try again, add one more move in this tab.");
  // The store stays closed in this visit: one more move keeps nothing, and a load of the page loses the changes
  assert.equal(said("fullAtOpen"), `its storage is full. To keep your next changes, ${space} Then load the page again. `
    + "That load removes your latest changes.");
  assert.equal(said("blocked"), "it does not let this site keep data. You lose them when you close this tab or load the page "
    + "again. To keep your next changes, open this site in a window that is not private. Make sure that the browser's "
    + "settings let the site keep data.");
  assert.equal(said("deleted"), "you deleted the game in another tab. You lose them when you leave this page or load it again.");
  assert.match(notKeptText("full", "openings"), /changes to your lines on Openings, because/);
  assert.equal(notKeptText("full", "variations", true), "The browser did not keep your latest changes to the variations of "
    + "this game, because its storage is full. After you make space, add one more move in this tab.");
});
