// Checks which error reports go as a page leaves, and that the page's own last event comes before PostHog's client sends
// its queue (leaving.ts). The browser tests check the pages (apps/hedgeschool/tests/engine-leave.spec.ts and
// site-leave.spec.ts, and analytics.spec.ts for learn_end). Run: npm test.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { HOLD_MS, Leaving } from "./leaving.ts";

/** A page's events, a Leaving on them, and the reports that it sent, by name. `fire` with `persisted` sends a
 *  `pageshow` of a page back from the back/forward cache. */
function setUp(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const page = new EventTarget();
  const leaving = new Leaving(page);
  const sent: string[] = [];
  const fire = (type: string, persisted = false) => page.dispatchEvent(Object.assign(new Event(type), { persisted }));
  const report = (name: string) => leaving.report(() => sent.push(name));
  return { fire, report, sent, tick: (ms: number) => t.mock.timers.tick(ms) };
}

test("a page that stays sends its report at once", t => {
  const { report, sent } = setUp(t);
  report("failed");
  assert.deepEqual(sent, ["failed"]);
});

test("a page that has gone sends nothing (Chromium: the failure comes after pagehide)", t => {
  const { fire, report, sent, tick } = setUp(t);
  fire("beforeunload");
  tick(1500);
  fire("pagehide");
  report("cancelled");
  tick(HOLD_MS * 2);
  assert.deepEqual(sent, []);
});

test("a report after the leave's start waits, and the page's going drops it (WebKit: it comes before pagehide)", t => {
  const { fire, report, sent, tick } = setUp(t);
  fire("beforeunload");
  report("cancelled");
  tick(1500);
  assert.deepEqual(sent, []);
  fire("pagehide");
  tick(HOLD_MS * 2);
  assert.deepEqual(sent, []);
});

test("a visitor who starts to leave and stays: the report goes once the hold ends", t => {
  const { fire, report, sent, tick } = setUp(t);
  fire("beforeunload");
  tick(2000);
  report("failed"); // WebKit stopped the download for a link that started no page
  tick(HOLD_MS - 2001);
  assert.deepEqual(sent, []);
  tick(1);
  assert.deepEqual(sent, ["failed"]);
});

test("a failure long after a leave that did not happen goes at once", t => {
  const { fire, report, sent, tick } = setUp(t);
  fire("beforeunload");
  tick(HOLD_MS);
  report("failed");
  assert.deepEqual(sent, ["failed"]);
});

test("a clock set back after a leave that did not happen: the report waits no longer than the hold", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] }); // the clock is the test's own: the mock's setTime runs due timers
  const clock = t.mock.method(Date, "now", () => 3_600_000);
  const page = new EventTarget(), sent: string[] = [];
  const leaving = new Leaving(page);
  page.dispatchEvent(new Event("beforeunload"));
  clock.mock.mockImplementation(() => 0); // an hour back
  leaving.report(() => sent.push("failed"));
  t.mock.timers.tick(HOLD_MS - 1);
  assert.deepEqual(sent, []);
  t.mock.timers.tick(1);
  assert.deepEqual(sent, ["failed"]);
});

test("a page back from the back/forward cache reports again, at once", t => {
  const { fire, report, sent, tick } = setUp(t);
  fire("beforeunload");
  fire("pagehide");
  report("cancelled");
  fire("pageshow", true);
  report("failed");
  tick(HOLD_MS * 2);
  assert.deepEqual(sent, ["failed"]);
});

test("the page's first show, after its load, clears no leave that started before it", t => {
  const { fire, report, sent, tick } = setUp(t);
  fire("beforeunload");
  fire("pageshow");
  report("cancelled");
  tick(1500);
  fire("pagehide");
  tick(HOLD_MS * 2);
  assert.deepEqual(sent, []);
});

test("each report waits on its own, and all go when the page stays", t => {
  const { fire, report, sent, tick } = setUp(t);
  fire("beforeunload");
  report("first");
  tick(HOLD_MS / 2);
  report("second");
  tick(HOLD_MS / 2);
  assert.deepEqual(sent, ["first", "second"]);
});

test("a page's last call comes before a listener that was added after the module loaded, until it is taken back", async t => {
  const page = new EventTarget(), order: string[] = [];
  Object.assign(globalThis, { window: page });
  t.after(() => { delete (globalThis as { window?: unknown }).window; });
  const { beforeLeave } = (await import(`./leaving.ts?page=${1}`)) as typeof import("./leaving.ts"); // loaded with a window
  page.addEventListener("pagehide", () => order.push("PostHog's client")); // it starts later (Analytics)
  const takeBack = beforeLeave(() => order.push("the view")); // and the review shows later still
  page.dispatchEvent(new Event("pagehide"));
  assert.deepEqual(order, ["the view", "PostHog's client"]);
  takeBack();
  page.dispatchEvent(new Event("pagehide"));
  assert.deepEqual(order.slice(2), ["PostHog's client"]);
});
