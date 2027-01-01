// Checks the board editor's shell (editor.svelte.ts, BoardEditor), which the three sites' editors share: which position
// it opens with, that the position leaves the address before the analytics start, that a link opened over the page
// loads it again, that only the engine's latest answer counts, that the engine's arrival leaves a refused text's reason
// in the field, that a button's position takes both away, what a press on Analyze does before the engine has answered on
// the position and with a text that does not read, what Copy says when the browser refuses the clipboard, that one
// opening of the board counts once, that a page left and brought back opens no board by itself, that an engine that
// does not start, or that fails after its start, makes one report, and that a page left ends its worker and reports
// nothing. The pages in the browser: Hedge School's tests/editor-refused.spec.ts, engine-failure.spec.ts,
// back-address.spec.ts, editor-panel.spec.ts, editor-typed-early.spec.ts, review-error-lines.spec.ts,
// cyanotype-editor.spec.ts and mistak-editor.spec.ts. Run: npm test.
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

/** What the field's line says of the text "no word". */
const REFUSED = "This is not a position that the editor can set up: not a word: no word.";

test("a text typed before the page's code ran counts last, and shows why it does not read", async t => {
  const page = open(t, { hash: "#position=brought", typed: "typed" });
  await settle();
  assert.deepEqual([page.word, page.editor.field], ["typed", "typed"]);
  const wrong = open(t, { hash: "#position=brought", typed: "no word" });
  await settle();
  assert.deepEqual([wrong.word, wrong.editor.field, wrong.editor.fieldError?.reason], ["brought", "no word", REFUSED]);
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
  assert.deepEqual([page.asked, editor.field, editor.fieldError?.reason], [["start"], "no word", REFUSED]);
  await page.set("one");
  assert.deepEqual([editor.field, editor.fieldError], ["one", null]);
});

test("a button's position takes the place of a text that did not read, also when the board holds it already", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  const unread = async () => { editor.field = "no word"; editor.readField(); await settle(); };
  await unread();
  assert.deepEqual([editor.field, editor.fieldError?.reason], ["no word", REFUSED]);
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
  const page = open(t), { editor } = page, reason = REFUSED;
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

test("Copy and Analyze take the position, not the field's text", async t => {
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

/** What the page says when the browser refuses the clipboard, with the position in the field and without it. */
const IN_FIELD = "The browser did not let the page copy the position. The page selected it in the field. Press Ctrl+C, "
  + "or touch and hold the position and select Copy.";
const NOT_IN_FIELD = "The browser did not let the page copy the position. Try again.";

test("Copy that the browser refuses says so, until a Copy that works or another position", async t => {
  const page = open(t), { editor } = page;
  page.refuses = true;
  await editor.copy();
  const first = editor.copyRefused;
  assert.deepEqual([first, editor.copied], [{ line: IN_FIELD, inField: true }, false]);
  await editor.copy();
  assert.deepEqual(editor.copyRefused, first);
  assert.notEqual(editor.copyRefused, first, "a new line, which a screen reader says again");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  page.refuses = false;
  await editor.copy();
  assert.deepEqual([editor.copyRefused, editor.copied], [null, true]);
  page.refuses = true;
  await editor.copy();
  assert.deepEqual([editor.copyRefused?.line, editor.copied], [IN_FIELD, false], "no Copied beside it");
  t.mock.timers.reset();
  await page.set("one"); // an edit of the board
  assert.equal(editor.copyRefused, null);
  await editor.copy();
  await page.type("two");
  assert.equal(editor.copyRefused, null);
});

test("Copy that the browser refuses beside a text that does not read: the field holds no position", async t => {
  const page = open(t), { editor } = page;
  await page.type("no word");
  page.refuses = true;
  await editor.copy();
  assert.deepEqual(editor.copyRefused, { line: NOT_IN_FIELD, inField: false });
  await page.type("nor this 1");
  assert.equal(editor.copyRefused, null, "the new reason stands alone");
});

test("a refusal that comes after the position has changed says nothing of the new one", async t => {
  const page = open(t), { editor } = page;
  page.refuses = true;
  const copied = editor.copy();
  editor.press(() => { page.word = "one"; });
  await copied;
  assert.equal(editor.copyRefused, null);
});

/** The boards that a page opened, each by its position. */
const boards = (page: InstanceType<typeof EditorTestPage>) =>
  page.log.filter(l => l.startsWith("open ")).map(l => new URLSearchParams(l.split("#")[1]).get("position"));

test("Analyze opens the board from a position that the engine lets it open from, and counts it", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  assert.equal(editor.pressable, false, "no answer yet");
  await page.answer(0, "on start");
  assert.equal(editor.pressable, true);
  page.log.length = 0;
  assert.equal(editor.analyze(), true);
  assert.deepEqual(page.log, ["editor_analyze", "open https://site.test/analysis#position=start&via=editor"]);
  await page.set("one");
  await page.answer(1, "no game reaches it");
  assert.equal(editor.pressable, false);
  editor.analyze();
  assert.deepEqual(boards(page), ["start"]);
});

test("a second press on Analyze while the board's page loads counts no second opening", async t => {
  const page = open(t), { editor } = page, counted = () => page.log.filter(l => l === "editor_analyze").length;
  await page.started();
  await page.answer(0, "on start");
  editor.analyze();
  editor.analyze();
  assert.deepEqual([counted(), boards(page)], [1, ["start", "start"]], "each press opens it, as a link does");
  page.hide(); // the board's page is there, and then the player comes back to this one
  editor.analyze();
  editor.analyze();
  assert.equal(counted(), 2);
});

test("a page left while a press on Analyze waits opens no board by itself when the browser brings it back", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "on start");
  await page.type("one");
  editor.analyze();
  page.hide();
  await page.answer(1, "on one"); // the engine's answer comes once the page is back
  assert.deepEqual([boards(page), editor.waiting, editor.pressable], [[], false, true]);
});

test("Analyze with a text that does not read opens nothing, and says that the field needs the player", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "on start");
  await page.type("no word");
  assert.equal(editor.pressable, true, "the press leads to the reason");
  assert.equal(editor.analyze(), false);
  assert.deepEqual([boards(page), editor.field, editor.fieldError?.reason], [[], "no word", REFUSED]);
  editor.press(() => { page.word = "start"; });
  assert.equal(editor.analyze(), true);
  assert.deepEqual(boards(page), ["start"], "a button's position takes the text away");
});

test("Analyze reads a text that the page has not read yet", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "on start");
  editor.field = "no word"; // no change event: an extension wrote it
  assert.equal(editor.analyze(), false);
  assert.equal(editor.fieldError?.reason, REFUSED);
  editor.field = "typed";
  assert.equal(editor.analyze(), true);
  await settle();
  await page.answer(1, "on typed");
  assert.deepEqual(boards(page), ["typed"]);
});

test("Analyze right after a new position waits for the engine's answer, and then opens the board", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "no game reaches it");
  assert.equal(editor.pressable, false);
  editor.field = "typed";
  assert.equal(editor.pressable, true, "the engine has not judged this text");
  editor.readField();
  await settle();
  assert.equal(editor.pressable, true, "also once the page has read it");
  editor.analyze();
  assert.deepEqual([boards(page), editor.waiting], [[], true]);
  await page.answer(1, "on typed");
  assert.deepEqual([boards(page), editor.waiting], [["typed"], false]);
});

test("Analyze before the engine's start waits for its first answer", async t => {
  const page = open(t), { editor } = page;
  await page.type("typed");
  editor.analyze();
  await page.started();
  assert.equal(editor.waiting, true);
  await page.answer(0, "on typed");
  assert.deepEqual(boards(page), ["typed"]);
});

test("Analyze that waits opens nothing when no game reaches the position, or when the engine fails on it", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "on start");
  await page.type("one");
  editor.analyze();
  await page.answer(1, "no game reaches it");
  assert.deepEqual([boards(page), editor.waiting, editor.pressable, editor.answer], [[], false, false, "no game reaches it"]);
  await page.type("two");
  editor.analyze();
  await page.fail(2, "out of memory");
  assert.deepEqual([boards(page), editor.waiting, editor.pressable, editor.broken], [[], false, false, true]);
  await page.type("three"); // the engine answers again, and the press before its failure is over
  await page.answer(3, "on three");
  assert.deepEqual([boards(page), editor.pressable], [[], true]);
});

test("what the player does next ends the wait of Analyze: no board opens that they did not ask for last", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "on start");
  const waits = async (word: string) => { await page.type(word); editor.analyze(); assert.equal(editor.waiting, true); };
  await waits("one");
  await page.set("two"); // an edit of the board
  assert.equal(editor.waiting, false);
  await page.answer(1, "on one");
  await page.answer(2, "on two");
  await waits("three");
  editor.press(() => { page.word = "three"; }); // a button that sets up the position of the board
  assert.equal(editor.waiting, false);
  await page.answer(3, "on three");
  await waits("four");
  editor.stay(); // a click elsewhere, or a letter in a field
  assert.equal(editor.waiting, false);
  await page.answer(4, "on four");
  await waits("five");
  page.drag = true;
  await settle();
  assert.equal(editor.waiting, false);
  page.drag = false;
  await settle();
  await page.answer(5, "on five");
  await page.answer(6, "on five");
  await waits("six");
  page.leave();
  await page.answer(7, "on six");
  assert.deepEqual(boards(page), []);
});

test("a text that reads as the position of the board leaves Analyze as the engine's answer has it", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "no game reaches it");
  await page.type("start");
  assert.deepEqual([editor.pressable, page.asked], [false, ["start"]]);
});

test("a number typed in the page gives a new position too: Analyze takes a press before the engine's answer", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "no game reaches it");
  editor.allowPress(); // a field that changed no position
  assert.equal(editor.pressable, false);
  await page.set("one"); // in a browser, the page has followed the number before the window hears its change
  assert.equal(editor.pressable, false);
  editor.allowPress();
  assert.equal(editor.pressable, true);
  editor.analyze();
  assert.deepEqual([boards(page), editor.waiting], [[], true]);
  await page.answer(1, "on one");
  assert.deepEqual(boards(page), ["one"]);
  await page.set("two");
  await page.answer(2, "no game reaches it");
  page.word = "three"; // and here it has not
  editor.allowPress();
  assert.equal(editor.pressable, true);
});

test("the engine's answer goes with a text that does not read, and comes back for its own position alone", async t => {
  const page = open(t), { editor } = page;
  await page.started();
  await page.answer(0, "on start");
  assert.equal(editor.showsAnswer, true);
  await page.type("no word");
  assert.equal(editor.showsAnswer, false);
  await page.type("start"); // the position that the answer is on
  assert.equal(editor.showsAnswer, true);
  await page.type("no word");
  await page.type("one");
  assert.deepEqual([editor.fieldError, editor.answer, editor.showsAnswer], [null, "on start", false]);
  await page.answer(1, "on one");
  assert.equal(editor.showsAnswer, true);
  await page.type("no word");
  await page.set("two"); // an edit of the board
  assert.deepEqual([editor.fieldError, editor.showsAnswer], [null, false]);
  await page.answer(2, "on two");
  assert.equal(editor.showsAnswer, true);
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
