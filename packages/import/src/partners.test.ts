// Checks the partners' code with a site's parts (partners.ts): which addresses count as a partner's save page, the
// partners' test switch, and the window messages, which carry the site's name. Each site keeps a test of its own list
// (Hedge School's src/lib/game/partners.test.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NotKept, loadFailure, refusedGame } from "@abstractclass/analysis/games.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { PROTOCOL, partnerSite, type PartnerSite } from "./partners.ts";

const PARTNERS = [{ name: "partner.example", hosts: ["partner.example", "www.partner.example"] }];
const SITE: PartnerSite = { messages: "site-here", name: "The Site", partners: PARTNERS, test: false };

test("a save page counts only on a partner's own host, over https", () => {
  const { partnerOf, gamePartner } = partnerSite(SITE);
  assert.equal(partnerOf("https://www.partner.example/review/save?game=1")?.name, "partner.example");
  assert.equal(partnerOf("https://partner.example/save")?.name, "partner.example");
  assert.equal(partnerOf("http://www.partner.example/save"), null); // not https
  assert.equal(partnerOf("https://partner.example.example.net/save"), null); // another host
  assert.equal(partnerOf("https://example.com/?u=https://www.partner.example/"), null);
  assert.equal(partnerOf("javascript:alert(1)"), null);
  assert.equal(partnerOf("not an address"), null);
  assert.equal(partnerOf("http://127.0.0.1:5173/save"), null); // no test site unless the site turns it on
  assert.deepEqual(gamePartner("https://www.partner.example/s"), { name: "partner.example", save: "https://www.partner.example/s" });
  assert.equal(gamePartner(null), null);
  assert.equal(gamePartner("https://example.com/s"), null);
  assert.equal(partnerSite({ ...SITE, partners: [] }).partnerOf("https://partner.example/save"), null); // an empty list
});

test("the partners' test counts the developer's own computer, over http too", () => {
  const { partnerOf, gamePartner } = partnerSite({ ...SITE, test: true });
  assert.equal(partnerOf("http://127.0.0.1:5173/save")?.name, "the local test site");
  assert.equal(partnerOf("https://localhost/save")?.name, "the local test site");
  assert.equal(partnerOf("ftp://localhost/save"), null);
  assert.equal(partnerOf("https://partner.example/save")?.name, "partner.example"); // the list still counts
  assert.deepEqual(gamePartner("http://localhost:4000/s"), { name: "the local test site", save: "http://localhost:4000/s" });
});

/** A page's window, enough for the partners' messages: its listeners, what it posts to its opener or to the page it
 *  opened, and the message from another page. */
function fakeWindow(opener: object | null = null) {
  const listeners = new Set<(event: unknown) => unknown>();
  const posted: { to: string; data: Record<string, unknown>; origin: string }[] = [];
  const page = (to: string) => ({ postMessage: (data: Record<string, unknown>, origin: string) => posted.push({ to, data, origin }) });
  const opened = page("opened");
  const win = {
    opener: opener && Object.assign(opener, page("opener")),
    opened: [] as string[],
    open: (url: string) => { win.opened.push(url); return opened; },
    addEventListener: (_: string, f: (event: unknown) => unknown) => listeners.add(f),
    removeEventListener: (_: string, f: (event: unknown) => unknown) => listeners.delete(f),
  };
  /** A message from `source` on `origin`, after the listeners have run. */
  const receive = async (source: unknown, origin: string, data: unknown) => {
    for (const f of [...listeners]) await f({ source, origin, data });
  };
  return { win, opened, posted, receive, listening: () => listeners.size };
}

/** Runs `run` with `fake` as the page's window. */
async function withWindow<T>(fake: ReturnType<typeof fakeWindow>, run: () => Promise<T>): Promise<T> {
  const before = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = fake.win;
  try { return await run(); } finally { (globalThis as { window?: unknown }).window = before; }
}

test("Save to: the save page opens, gets the review once ready, in the site's messages, and its answer ends it", async () => {
  const { saveToPartner } = partnerSite(SITE);
  const fake = fakeWindow(), partner = { name: "partner.example", save: "https://www.partner.example/save?game=1" };
  const target = "https://www.partner.example";
  await withWindow(fake, async () => {
    const saving = saveToPartner(partner, Promise.resolve({ name: "game.json", review: { format: "x" } }));
    assert.deepEqual(fake.win.opened, [partner.save]);
    await fake.receive(fake.opened, "https://partner.example", { type: "site-here:ready" }); // another origin
    await fake.receive({}, target, { type: "site-here:ready" }); // another page
    await fake.receive(fake.opened, target, { type: "hedge-school:ready" }); // another site's message
    assert.deepEqual(fake.posted, []);
    await fake.receive(fake.opened, target, { type: "site-here:ready" });
    assert.deepEqual(fake.posted, [{ to: "opened", origin: target,
      data: { type: "site-here:review", protocol: PROTOCOL, name: "game.json", review: { format: "x" } } }]);
    await fake.receive(fake.opened, target, { type: "site-here:saved" });
    await saving;
    assert.equal(fake.listening(), 0);
  });
  const failing = fakeWindow();
  await withWindow(failing, async () => {
    const saving = saveToPartner(partner, Promise.resolve({ name: "game.json", review: {} }));
    await failing.receive(failing.opened, target, { type: "site-here:failed", message: "sign in first" });
    // The partner's refusal: its reason, in the site's line, which the Export menu shows as it is
    await assert.rejects(saving, { name: "LineError", line: "partner.example did not save the review: sign in first" });
  });
  const silent = fakeWindow();
  await withWindow(silent, async () => {
    const saving = saveToPartner(partner, Promise.resolve({ name: "game.json", review: {} }));
    await silent.receive(silent.opened, target, { type: "site-here:failed" }); // a refusal with no reason
    await assert.rejects(saving, { name: "LineError", line: "partner.example did not save the review. Try again." });
  });
  const blocked = fakeWindow();
  Object.assign(blocked.win, { open: () => null }); // the browser refused the pop-up
  await withWindow(blocked, () =>
    assert.rejects(saveToPartner(partner, Promise.resolve({ name: "", review: {} })),
                   { name: "LineError",
                     line: "The browser did not open partner.example. Let this site open pop-ups. Then try again." }));
});

test("a kept review: the page asks its opener in the site's messages, loads the file and keeps the save page", async () => {
  const { receiveKeptReview } = partnerSite(SITE);
  const opener = {}, fake = fakeWindow(opener), from = "https://www.partner.example";
  const waited: string[] = [], loaded: string[] = [], kept: unknown[] = [];
  const steps = {
    waiting: (sender: string) => { waited.push(sender); },
    load: async (text: string) => { loaded.push(text); return { id: "abc", text }; },
    keep: async (id: string, partner: unknown) => { kept.push([id, partner]); },
  };
  await withWindow(fake, async () => {
    const receiving = receiveKeptReview(from, "https://www.partner.example/save", steps);
    assert.deepEqual(fake.posted, [{ to: "opener", origin: from, data: { type: "site-here:ready", protocol: PROTOCOL } }]);
    assert.deepEqual(waited, ["partner.example"]);
    // Another origin, another page, and another site's message
    await fake.receive(opener, "https://partner.example", { type: "site-here:review", review: { no: 1 } });
    await fake.receive({}, from, { type: "site-here:review", review: { no: 2 } });
    await fake.receive(opener, from, { type: "hedge-school:review", review: { no: 3 } });
    await fake.receive(opener, from, { type: "site-here:review", review: { format: "x" } });
    assert.deepEqual(await receiving, { id: "abc", text: '{"format":"x"}' });
    assert.deepEqual(kept, [["abc", { name: "partner.example", save: "https://www.partner.example/save" }]]);
  });
  // A save page that is no partner's: the review loads, and the game keeps no save page
  const foreign = fakeWindow(opener);
  await withWindow(foreign, async () => {
    const receiving = receiveKeptReview(from, "https://example.com/save",
                                        { ...steps, load: async text => ({ id: "def", text }) });
    await foreign.receive(opener, from, { type: "site-here:review", review: {} });
    assert.equal((await receiving).id, "def");
    assert.equal(kept.length, 1);
  });
  for (const other of ["https://example.com", ""]) { // "": a link's empty `from` (importHash.ts)
    await withWindow(fake, () => assert.rejects(receiveKeptReview(other, null, steps),
      { message: "the link names a site that is not one of The Site's partners" }));
  }
  await withWindow(fakeWindow(), () => assert.rejects(receiveKeptReview(from, null, steps),
    { message: "partner.example's page is gone, or did not let this page answer it. Open the review again from partner.example." }));
  assert.deepEqual(loaded, ['{"format":"x"}']);
});

test("a kept review after a fault: the game that the tab's memory holds keeps the save page, then the fault goes on",
     async () => {
  const { receiveKeptReview } = partnerSite(SITE);
  const from = "https://www.partner.example", save = "https://www.partner.example/save";
  /** Receives the review with a loader that throws `error`, and answers what the game kept, and the error. */
  const receive = async (error: Error) => {
    const opener = {}, fake = fakeWindow(opener), kept: unknown[] = [];
    const steps = {
      waiting: () => {},
      load: async (): Promise<{ id: string }> => { throw error; },
      keep: async (id: string, partner: unknown) => { kept.push([id, partner]); },
    };
    const thrown = await withWindow(fake, async () => {
      const receiving = receiveKeptReview(from, save, steps).then(() => null, (e: unknown) => e);
      await fake.receive(opener, from, { type: "site-here:review", review: { format: "x" } });
      return receiving;
    });
    return { kept, thrown };
  };
  const fault = new NotKept("blocked", "abc"); // the tab's memory holds the game abc
  assert.deepEqual(await receive(fault), { kept: [["abc", { name: "partner.example", save }]], thrown: fault });
  const refused = new NotKept("blocked"); // nothing holds the game
  assert.deepEqual(await receive(refused), { kept: [], thrown: refused });
  const other = new Error("the file does not read");
  assert.deepEqual(await receive(other), { kept: [], thrown: other });
});

test("a kept review that does not load counts by why: its sender did not send it, or the loader failed", async t => {
  const { receiveKeptReview } = partnerSite(SITE), from = "https://www.partner.example";
  /** Why the load failed, as load_failed counts it: the review from `sender`, whose page answers with `answer` when it
   *  has one, by a loader that throws `error`. */
  const failure = (sender: string, answer: object | null, error: unknown = null, opener: object | null = {}) => {
    const fake = fakeWindow(opener);
    const load = async () => { if (error) throw error; return { id: "abc" }; };
    const steps = { waiting: () => {}, keep: async () => {}, load };
    return withWindow(fake, async () => {
      const receiving = receiveKeptReview(sender, null, steps).then(() => "loaded", (e: unknown) => loadFailure(e));
      if (answer) await fake.receive(opener, from, answer);
      else t.mock.timers.tick(24 * 60 * 60_000); // no answer: the page's wait ends
      return receiving;
    });
  };
  const review = { type: "site-here:review", review: { format: "x" } };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  assert.equal(await failure(from, review), "loaded");
  // Nothing came to read: the sender is no partner, its page is gone, it says that it failed, or it does not answer
  assert.equal(await failure("https://example.com", review), "link");
  assert.equal(await failure(from, review, null, null), "link");
  assert.equal(await failure(from, { type: "site-here:failed", message: "sign in first" }), "link");
  assert.equal(await failure(from, null), "link");
  // The file came: the loader's failure
  assert.equal(await failure(from, review, new Error("the file does not read")), "file");
  assert.equal(await failure(from, review, refusedGame(new Error("the rules refuse move 2"))), "rejected");
  assert.equal(await failure(from, review, new NotKept("full")), "rejected");
  assert.equal(await failure(from, review, refusedGame(new EngineFailed("error", new Error("a trap")))), "engine");
});
