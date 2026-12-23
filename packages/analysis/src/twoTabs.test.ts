// Checks the changes of one stored game by two tabs (games.ts, @abstractclass/storage/db.ts's dbUpdate): two changes at
// one moment both stay, and a tab whose earlier change the browser refused puts no old value back over another tab's
// newer one. Each tab has its own modules, and both have one store. Run: npm test.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { inTab } from "./testing/tabs.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { STORES } from "@abstractclass/storage/db.ts";
import type { StoredGame } from "./games.ts";
import type { KeptBranches } from "./kept.ts";

const db = memoryDb(); // the browser's one store
type Record = { moves: string[]; result: string | null };
const parse = (text: string): Record => {
  const [moves, result = null] = text.split(" = ");
  return { moves: moves.split(" "), result };
};
async function openTab(name: string) {
  const games = await inTab(name, () => import("./games.ts"));
  const store = games.gameStore<Record>({ parse, id: r => r.moves.join(""), start: () => null, result: r => r.result,
                                          lastReviewKey: `last-${name}` });
  const share = (nodes: string[]) => games.keepShare({ branches: nodes.map((k, i) => [k, i]) } as never, null, async () => "ab");
  return { ...games, ...store, share, bring: (text: string) => store.keepGame(text, parse(text)) };
}
const A = await openTab("a"), B = await openTab("b");
assert.notEqual(A.keepShare, B.keepShare); // two copies of the module, so two memories
const inStore = () => db.rows(STORES.games).get("ab") as StoredGame | undefined;
const linesInStore = () => (db.rows(STORES.branches).get("ab") as KeptBranches & { version: 2 }).nodes.map(n => n[0]);
const mark = { module: "m1", model: "n1", network: "lite", visits: 512, search: "s1", modules: ["m1"] };
const lite = { network: "lite", visits: 512 }, deep = { network: "main", visits: 4096 };
const partner = { name: "Partner", save: "https://partner.example/save" };
/** Runs `change` while the store is full. */
async function whileFull(change: () => Promise<unknown>) {
  db.full();
  try { await change(); } finally { db.full(false); }
}

beforeEach(async () => {
  for (const tab of [A, B]) await tab.deleteGame("ab"); // the tabs' memories too
  await A.bring("a b");
});

test("two tabs change one stored game at one moment: both changes stay", async () => {
  await Promise.all([A.setGameSettings("ab", lite), B.setGamePartner("ab", partner)]);
  assert.deepEqual([inStore()?.settings, inStore()?.partner], [lite, partner]);
  await Promise.all([A.markReviewed("ab", mark), B.bring("a b = 1-0")]);
  assert.deepEqual([inStore()?.reviewed?.visits, inStore()?.record], [512, "a b = 1-0"]);
});

test("two tabs keep one new game at one moment: the second takes nothing of the first away", async () => {
  await A.deleteGame("ab");
  await Promise.all([A.bring("a b = 1-0").then(() => A.setGameSettings("ab", lite)), B.bring("a b")]);
  assert.deepEqual([inStore()?.record, inStore()?.settings], ["a b = 1-0", lite]);
});

test("two tabs bring variations to one game at one moment: the store has both", async () => {
  await Promise.all([A.share(["a x"]), B.share(["a y"])]);
  assert.deepEqual(linesInStore(), ["a x", "a y"]);
});

test("a tab whose change was refused puts no old record over the result that another tab brought", async () => {
  await whileFull(() => A.setGameSettings("ab", lite));
  await B.bring("a b = 1-0");
  await A.markReviewed("ab", mark);
  // The refused change comes too: nothing newer took its place
  assert.deepEqual([inStore()?.record, inStore()?.settings, inStore()?.reviewed?.visits], ["a b = 1-0", lite, 512]);
  assert.equal((await A.loadGame("ab"))?.record.result, "1-0");
});

test("a tab's refused settings do not replace the newer ones of another tab", async () => {
  await whileFull(() => A.setGameSettings("ab", lite));
  await B.setGameSettings("ab", deep);
  await A.setGamePartner("ab", partner);
  assert.deepEqual([inStore()?.settings, inStore()?.partner], [deep, partner]);
});

test("a tab's refused mark of an earlier engine does not replace another tab's mark of the engine now", async () => {
  await whileFull(() => A.markReviewed("ab", mark));
  await B.markReviewed("ab", { ...mark, module: "m2", modules: ["m2"] });
  await A.setGamePartner("ab", partner);
  assert.deepEqual([inStore()?.reviewed?.module, inStore()?.partner], ["m2", partner]);
  // Of one engine and network, the deeper mark stays, whichever came first
  await whileFull(() => A.markReviewed("ab", { ...mark, module: "m2", modules: ["m2"], visits: 4096 }));
  await A.setGamePartner("ab", { ...partner, name: "Other" });
  assert.deepEqual([inStore()?.reviewed?.module, inStore()?.reviewed?.visits], ["m2", 4096]);
});

test("a review file's refused settings do not replace the newer ones of another tab", async () => {
  await whileFull(() => A.markReviewed("ab", mark, { settings: lite }));
  await B.setGameSettings("ab", deep);
  await A.setGamePartner("ab", partner);
  assert.deepEqual([inStore()?.settings, inStore()?.reviewed?.visits], [deep, 512]);
});

test("a refused result reaches the store with the tab's next change that the browser keeps", async () => {
  await whileFull(() => A.bring("a b = 1-0"));
  assert.equal(inStore()?.record, "a b");
  await A.markReviewed("ab", mark);
  assert.deepEqual([inStore()?.record, inStore()?.reviewed?.visits], ["a b = 1-0", 512]);
});

test("a game brought again once the store has room is kept, in the tab that held it alone", async () => {
  await A.deleteGame("ab");
  await whileFull(() => A.bring("a b"));
  assert.deepEqual([inStore(), A.gameTabOnly("ab")], [undefined, { why: "full", fault: false }]);
  await A.bring("a b");
  assert.deepEqual([inStore()?.record, A.gameTabOnly("ab")], ["a b", null]);
});

test("a game that one tab alone held, and that another tab kept and deleted, stays deleted", async () => {
  await A.deleteGame("ab");
  await whileFull(() => A.bring("a b"));
  await B.bring("a b");
  assert.deepEqual([(await A.loadGame("ab"))?.record.moves, A.gameTabOnly("ab")], [["a", "b"], null]);
  await B.deleteGame("ab");
  await A.setGamePartner("ab", partner);
  assert.equal(inStore(), undefined);
});

test("a game deleted in another tab stays deleted after a change that the browser refused here", async () => {
  await whileFull(() => A.setGameSettings("ab", lite));
  await B.deleteGame("ab");
  await A.markReviewed("ab", mark);
  assert.equal(inStore(), undefined);
});
