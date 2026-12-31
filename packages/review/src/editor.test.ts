// Checks the board editor's shell (editor.svelte.ts, BoardEditor), which the three sites' editors share: which position
// it opens with, that the position leaves the address before the analytics start, that a link opened over the page
// loads it again, that only the engine's latest answer counts, that the engine's arrival leaves a refused text's reason
// in the field, that a button's position takes both away, that an engine that does not start, or that fails after its
// start, makes one report, and that a page left ends its worker and reports nothing. The pages in the browser: Hedge
// School's tests/editor-refused.spec.ts, engine-failure.spec.ts, back-address.spec.ts, editor-panel.spec.ts,
// editor-typed-early.spec.ts, cyanotype-editor.spec.ts and mistak-editor.spec.ts. Run: npm test.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";

const { EditorTestPage, settle } = await import("./testing/editorPage.svelte.ts");
/** A page, left at the test's end. */
function open(t: TestContext, given: ConstructorParameters<typeof EditorTestPage>[0] = {}) {
  const page = new EditorTestPage(given);
  t.after(page.leave);
  return page;
}
/** The error reports that a page sent. */
const reports = (page: InstanceType<typeof EditorTestPage>) => page.log.filter(l => l.startsWith("report"));

test("the position from the address counts before the browser's, and leaves the address before the analytics start", t => {
  const page = open(t, { hash: "#position=brought", kept: "kept" });
  assert.deepEqual(page.log, ["address /editor", 'analytics, address ""', "read brought (address)", "editor_open"]);
  assert.equal(page.editor.field, "brought");
  assert.equal(page.stored["test:editor"], "brought");
});

test("a position from the address that does not read leaves the browser's", t => {
  const page = open(t, { hash: "#position=no+word", kept: "kept" });
  assert.equal(page.editor.field, "kept");
  assert.equal(page.editor.fieldError, null, "the player typed nothing that did not read");
});

test("a text typed before the page's code ran counts last, and shows why it does not read", async t => {
  const page = open(t, { hash: "#position=brought", typed: "typed" });
  await settle();
  assert.deepEqual([page.word, page.editor.field], ["typed", "typed"]);
  const wrong = open(t, { hash: "#position=brought", typed: "no word" });
  await settle();
  assert.deepEqual([wrong.word, wrong.editor.field, wrong.editor.fieldError?.reason], ["brought", "no word", "not a word: no word"]);
});

test("a link with a position opened over the page loads it again, also when the engine did not start", async t => {
  const page = open(t);
  page.log.length = 0;
  page.link("#position=other");
  page.link(""); // Back to the page's own address brings no position
  assert.deepEqual(page.log, ["load #position=other"]);
  const none = open(t, { manifest: Promise.resolve(false) });
  await settle();
  assert.equal(none.editor.failed, true);
  none.log.length = 0;
  none.link("#position=other");
  assert.deepEqual(none.log, ["load #position=other"]);
  none.leave();
  none.link("#position=third");
  assert.deepEqual(none.log, ["load #position=other"], "a page left hears nothing");
});

test("only the engine's latest answer counts, and the last one stays while the engine reads", async t => {
  const page = open(t), { editor } = page;
  assert.deepEqual([editor.reading, editor.answer], [true, null]);
  await page.started();
  await page.answer(0, "on start");
  assert.deepEqual([editor.reading, editor.answer], [false, "on start"]);
  await page.set("one");
  await page.set("two");
  assert.deepEqual(page.asked, ["start", "one", "two"]);
  await page.answer(1, "on one");
  assert.deepEqual([editor.reading, editor.answer], [true, "on start"], "an answer on an earlier position");
  await page.answer(2, "on two");
  assert.deepEqual([editor.reading, editor.answer], [false, "on two"]);
});

test("a drag counts at its end", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "on start");
  page.drag = true;
  await page.set("one");
  await page.set("two");
  assert.deepEqual([page.asked.length, editor.field, page.stored["test:editor"], editor.reading], [1, "start", "start", true]);
  page.drag = false;
  await settle();
  assert.deepEqual([page.asked, editor.field, page.stored["test:editor"]], [["start", "two"], "two", "two"]);
});

test("Copy in a drag takes the position from before it, not a text in the field that did not read", async t => {
  const page = open(t), { editor } = page;
  editor.field = "no word";
  editor.readField();
  page.drag = true;
  await page.set("one");
  assert.equal(editor.field, "no word");
  page.log.length = 0;
  await editor.copy();
  assert.deepEqual(page.log, ["copy start"]);
});

test("the engine's arrival leaves the field's text and its reason, and the next change clears them", async t => {
  const page = open(t), { editor } = page;
  await settle();
  editor.field = "no word";
  editor.readField();
  await page.started();
  assert.deepEqual([page.asked, editor.field, editor.fieldError?.reason], [["start"], "no word", "not a word: no word"]);
  await page.set("one");
  assert.deepEqual([editor.field, editor.fieldError], ["one", null]);
});

test("a button's position takes the place of a text that did not read, also when the board holds it already", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  const unread = async () => { editor.field = "no word"; editor.readField(); await settle(); };
  await unread();
  assert.deepEqual([editor.field, editor.fieldError?.reason], ["no word", "not a word: no word"]);
  editor.press(() => { page.word = "start"; }); // the position that the board holds
  await settle();
  assert.deepEqual([editor.field, editor.fieldError, page.asked], ["start", null, ["start"]]);
  await unread();
  editor.press(() => { page.word = "other"; });
  await settle();
  assert.deepEqual([editor.field, editor.fieldError, page.stored["test:editor"]], ["other", null, "other"]);
  assert.deepEqual(page.asked, ["start", "other"]);
});

test("a second text that fails for the same reason gives a new reason, which the page draws as a new line", async t => {
  const page = open(t), { editor } = page, reason = "not a word: no word";
  await settle();
  const read = (text: string) => { editor.field = text; editor.readField(); return editor.fieldError; };
  const first = read("no word");
  await settle();
  assert.deepEqual([first, editor.fieldError === first], [{ reason }, true], "the page's update keeps it");
  const second = read("no word");
  assert.deepEqual(second, { reason });
  assert.notEqual(second, first);
});

test("a later text that reads takes a reason away at once, also when the board holds its position already", async t => {
  const { editor } = open(t);
  await settle();
  const read = (text: string) => { editor.field = text; editor.readField(); return editor.fieldError; };
  assert.notEqual(read("no word"), null);
  assert.equal(read("start"), null); // the board's own position, so no change of the position clears the reason
  await settle();
  assert.deepEqual([editor.field, editor.fieldError], ["start", null]);
});

test("Copy takes the position, not the field's text", async t => {
  const page = open(t), { editor } = page;
  editor.field = "no word";
  page.log.length = 0;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await editor.copy();
  assert.equal(editor.copied, true);
  t.mock.timers.tick(2000);
  assert.equal(editor.copied, false);
  assert.deepEqual(page.log, ["copy start"]);
});

test("Analyze opens the board from the position, but not while the field holds a text that does not read", async t => {
  const page = open(t), { editor } = page, opened = () => page.log.filter(l => /^(open |editor_analyze)/.test(l));
  page.log.length = 0;
  assert.equal(editor.unread, false);
  editor.field = "no word";
  assert.equal(editor.unread, true, "the page has not read it: the press leads to the reason");
  editor.readField();
  await settle();
  assert.equal(editor.unread, true);
  assert.equal(editor.analyze(), false, "the page stays, and the field needs the player");
  assert.deepEqual([opened(), editor.field, editor.fieldError?.reason], [[], "no word", "not a word: no word"]);
  editor.press(() => { page.word = "start"; }); // a button's position takes the text away
  assert.equal(editor.unread, false);
  assert.equal(editor.analyze(), true);
  assert.deepEqual(opened(), ["editor_analyze", "open https://site.test/analysis#position=start&via=editor"]);
});

test("an engine that does not start shows it, and makes one report", async t => {
  const none = open(t, { manifest: Promise.resolve(false) });
  await settle();
  assert.equal(none.editor.failed, true);
  assert.deepEqual(reports(none), ["report load: no engine on this site: run `npm run engine` first"]);
  const page = open(t);
  await page.started("its script did not load");
  assert.equal(page.editor.failed, true);
  assert.deepEqual(reports(page), ["report load: the engine worker failed: its script did not load"]);
  assert.deepEqual(page.asked, []);
});

test("an engine that fails after its start gives no answer, makes one report, and the position still changes", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "on start");
  assert.equal(editor.broken, false);
  await page.set("one");
  await page.fail(1, "out of memory");
  // The answer from before the failure goes too: a page that keeps a part of it (Hedge School's drawing) would show it
  assert.deepEqual([editor.broken, editor.failed, editor.reading, editor.answer], [true, false, true, null]);
  await page.set("two");
  assert.equal(editor.broken, true, "the line stays while the engine is asked again");
  await page.fail(2, "out of memory");
  assert.deepEqual([editor.broken, editor.field, page.stored["test:editor"]], [true, "two", "two"]);
  assert.deepEqual(reports(page), ["report load: out of memory"]);
  // An engine that answers again, as one does after a trap of its module
  await page.set("three");
  await page.answer(3, "on three");
  assert.deepEqual([editor.broken, editor.reading, editor.answer], [false, false, "on three"]);
  await page.set("four");
  await page.fail(4, "again");
  assert.deepEqual([editor.broken, reports(page).length], [true, 1]);
});

test("a failure on an earlier position makes the report, and the latest position's answer still counts", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.set("one");
  await page.fail(0, "a trap");
  assert.deepEqual([editor.broken, editor.reading, reports(page)], [false, true, ["report load: a trap"]]);
  await page.answer(1, "on one");
  assert.deepEqual([editor.broken, editor.reading, editor.answer], [false, false, "on one"]);
});

test("a page left while the engine reads a position makes no report", async t => {
  const page = open(t);
  await page.started();
  page.leave();
  await page.fail(0, "the engine was stopped");
  assert.deepEqual([page.editor.broken, reports(page)], [false, []]);
});

test("a page left during the engine's start ends its worker, and that end makes no report", async t => {
  const page = open(t);
  await settle();
  assert.equal(page.worker!.ended, false);
  page.leave();
  await settle();
  assert.equal(page.worker!.ended, true);
  assert.deepEqual([page.editor.failed, reports(page)], [false, []]);
});

test("a page left before its engine's files are known starts no worker", async t => {
  let known!: (there: boolean) => void;
  const page = open(t, { manifest: new Promise(r => { known = r; }) });
  page.leave();
  known(true);
  await settle();
  assert.equal(page.worker, null);
  assert.deepEqual(reports(page), []);
});

test("a page left after the start ends its worker, and a later answer counts for nothing", async t => {
  const page = open(t);
  await page.started();
  page.leave();
  assert.equal(page.worker!.ended, true);
  await page.answer(0, "late");
  assert.deepEqual([page.editor.answer, page.editor.reading], [null, true]);
});
