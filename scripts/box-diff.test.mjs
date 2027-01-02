// Tests of apps/hedgeschool/scripts/box-diff.mjs, the part of compare-boxes.mjs that needs no browser: the pairing of
// two builds' elements, where a change begins, and the runs of widths (abscls-jxc5.184).
// Run: node --test scripts/box-diff.test.mjs. It needs no packages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { comparePages, runsOf, sampleOf, widthsOf } from "../apps/hedgeschool/scripts/box-diff.mjs";

/** An element for `page`: its tag, its text, its box [x, y, width, height] (null: not drawn) and its children. */
const el = (tag, text, box, ...children) => ({ tag, text, box, children });
/** What compare-boxes-page.mjs reads of a page whose tree at each width is `at(width)`. */
function page(widths, at) {
  const names = [], ids = new Map();
  const looks = widths.map(width => {
    const look = { ids: [], parents: [], boxes: [] };
    const walk = (e, parent, path) => {
      const name = e.name ?? e.tag, key = `${path}/${name} ${e.text}`;
      if (!ids.has(key)) ids.set(key, names.push({ tag: e.tag, name, text: e.text }) - 1);
      const index = look.ids.push(ids.get(key)) - 1;
      look.parents.push(parent);
      look.boxes.push(e.box);
      e.children.forEach(child => walk(child, index, key));
    };
    walk(at(width), -1, "");
    return look;
  });
  return { names, looks };
}
const compare = (widths, before, after) => comparePages(widths, page(widths, before), page(widths, after));
/** What each line names: the element's text, and its runs. */
const named = result => result.begins.map(b => `${b.text}: ${b.runs.map(r => r.join("-")).join(", ")}`).sort();

/** A row of a card, a bar and a card, in a window of `width`, whose bar is `bar` wide. */
const row = (width, bar) => {
  const card = (width - bar) / 2;
  return el("main", "main", [0, 0, width, 40],
    el("div", "one", [0, 0, card, 40], el("span", "one's text", [4, 0, 20, 20])),
    el("div", "bar", [card, 0, bar, 40]),
    el("div", "two", [card + bar, 0, card, 40], el("span", "two's text", [card + bar + 4, 0, 20, 20])));
};
const range = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);

test("a page against itself has no difference", () => {
  const result = compare(range(320, 340), w => row(w, 96), w => row(w, 96));
  assert.deepEqual(result.begins, []);
  assert.deepEqual(result.widths, []);
  assert.equal(result.followed, 0);
});

test("a bar that is narrower at some widths is named there, with both boxes at the widest difference", () => {
  const result = compare(range(320, 360), w => row(w, 96), w => row(w, w < 322 || w > 332 ? 96 : w === 325 ? 89.8 : 93));
  const bar = result.begins.find(b => b.text === "bar");
  assert.deepEqual(bar.runs, [[322, 332]]);
  assert.equal(bar.width, 325);
  assert.deepEqual([bar.before[2], bar.after[2]], [96, 89.8]);
  assert.deepEqual(result.widths, [[322, 332]]);
});

test("the texts that a wider card takes with it are counted, not named", () => {
  const result = compare([320], w => row(w, 96), w => row(w, 90));
  assert.deepEqual(named(result), ["bar: 320-320", "one: 320-320", "two: 320-320"]);
  assert.equal(result.followed, 1); // two's text moves with its card, and one's stays
});

test("a line gives the nearest landmark that holds the element", () => {
  const widths = [400], at = x => page(widths, () => el("main", "main", [0, 0, 400, 40], el("section", "part", [0, 0, 400, 40],
    el("div", "box", [0, 0, 400, 40], el("p", "words", [x, 0, 50, 20])))));
  const marked = read => ({ ...read, names: read.names.map(n => ({ ...n, landmark: n.tag !== "div" })) });
  assert.deepEqual(comparePages(widths, marked(at(0)), marked(at(5))).begins.map(b => b.inside), ["section"]);
  assert.deepEqual(comparePages(widths, at(0), at(5)).begins.map(b => b.inside), [undefined]);
});

test("two runs of widths stay two", () => {
  const off = w => (w >= 320 && w <= 330) || (w >= 348 && w <= 354);
  const result = compare(range(320, 400), w => row(w, 96), w => row(w, off(w) ? 90 : 96));
  assert.deepEqual(result.begins.find(b => b.text === "bar").runs, [[320, 330], [348, 354]]);
});

test("a higher line names the text, and counts the page that moves down and its ancestors that grow", () => {
  const at = line => () => el("body", "body", [0, 0, 400, 500 + line],
    el("header", "header", [0, 0, 400, line], el("p", "words", [0, 0, 400, line])),
    ...range(1, 9).map(i => el("div", `row ${i}`, [0, line + 50 * i, 400, 50])));
  const result = compare([400], at(20), at(40));
  assert.deepEqual(named(result), ["words: 400-400"]);
  assert.equal(result.followed, 11);
});

test("a page whose column moves as a whole names the column", () => {
  const at = x => () => el("body", "body", [0, 0, 800, 500], el("main", "column", [x, 0, 400, 500],
    el("p", "words", [x + 10, 0, 100, 20]), el("p", "more", [x + 10, 20, 100, 20])));
  const result = compare([800], at(200), at(190));
  assert.deepEqual(named(result), ["column: 800-800"]);
  assert.equal(result.followed, 2);
});

test("a wider gap names the first element that it moves", () => {
  const at = gap => () => el("div", "list", [0, 0, 800, 20],
    ...range(0, 3).map(i => el("a", `link ${i}`, [i * (50 + gap), 0, 50, 20])));
  const result = compare([800], at(8), at(12));
  assert.deepEqual(named(result), ["link 1: 800-800"]);
  assert.equal(result.followed, 2);
});

test("a narrower column whose text then breaks names the column alone", () => {
  const at = (w, h) => () => el("body", "body", [0, 0, 800, 500 + h], el("main", "column", [0, 0, w, h],
    el("p", "words", [0, 0, w, h])));
  assert.deepEqual(named(compare([800], at(400, 20), at(380, 40))), ["column: 800-800"]);
});

test("an element of one build alone is a line of its own, and the same elements beside it stay pairs", () => {
  const list = extra => () => el("ul", "list", [0, 0, 400, 60 + (extra ? 20 : 0)],
    el("li", "first", [0, 0, 400, 20]), ...(extra ? [el("li", "new", [0, 20, 400, 20], el("b", "inside", [0, 20, 50, 20]))] : []),
    el("li", "second", [0, extra ? 40 : 20, 400, 20]), el("li", "third", [0, extra ? 60 : 40, 400, 20]));
  const added = compare([400], list(false), list(true));
  assert.deepEqual(added.begins.map(b => [b.text, b.before, b.after]), [["new", null, [0, 20, 400, 20]]]);
  assert.equal(added.followed, 3); // the list and the two elements below
  const gone = compare([400], list(true), list(false));
  assert.deepEqual(gone.begins.map(b => [b.text, b.before, b.after]), [["new", [0, 20, 400, 20], null]]);
});

test("an element that one build does not draw is of the other alone, at the widths where it is so", () => {
  const at = hidden => w => el("main", "main", [0, 0, w, 40], el("p", "note", hidden(w) ? null : [0, 0, 50, 20]));
  const result = compare(range(320, 330), at(() => false), at(w => w > 325));
  assert.deepEqual(named(result), ["note: 326-330"]);
  assert.equal(result.begins[0].after, null);
});

test("an element that is drawn in neither build is no difference, and the smallest step of a box is one", () => {
  const at = (x, w) => () => el("main", "main", [0, 0, 400, 40], el("p", "hidden", null), el("p", "words", [x, 0, w, 20]));
  assert.deepEqual(compare([400], at(10, 50), at(10, 50)).widths, []);
  assert.deepEqual(named(compare(range(320, 322), at(10, 50), at(10.02, 50))), ["words: 320-322"]);
  assert.deepEqual(named(compare(range(320, 322), at(10, 50), at(10, 49.98))), ["words: 320-322"]);
});

test("an element that moves with its holder, but for the rounding of the two boxes, is counted and not named", () => {
  const at = (x, inner) => () => el("main", "main", [0, 0, 400, 40], el("div", "card", [x, 0, 90, 20], el("p", "words", [inner, 0, 50, 20])));
  const result = compare([400], at(10, 14), at(12.02, 16.03));
  assert.deepEqual(named(result), ["card: 400-400"]);
  assert.equal(result.followed, 1);
});

test("what an element of one build alone holds is a difference where the element itself has no box", () => {
  // `display: contents`, or a hidden element with a visible one in it
  const at = extra => () => el("main", "main", [0, 0, 400, 40], el("p", "words", [0, 0, 50, 20]),
    ...(extra ? [el("div", "wrapper", null, el("div", "wrapper two", null, el("b", "new", [60, 0, 20, 20], el("i", "in new", [60, 0, 9, 9]))))] : []));
  assert.deepEqual(named(compare([400], at(false), at(true))), ["new: 400-400"]);
  assert.deepEqual(named(compare([400], at(true), at(false))), ["new: 400-400"]);
});

test("an element that only one build hides is a difference, and what it holds still shows is none", () => {
  const at = hidden => () => el("main", "main", [0, 0, 400, 40], el("div", "menu", hidden ? null : [0, 0, 50, 20], el("b", "item", [0, 0, 20, 20])));
  const result = compare([400], at(false), at(true));
  assert.deepEqual(named(result), ["menu: 400-400"]);
  assert.equal(result.begins[0].after, null);
});

test("two elements of one size that change places are a difference", () => {
  const at = (...texts) => () => el("main", "main", [0, 0, 400, 20], ...texts.map((t, i) => el("button", t, [i * 50, 0, 50, 20])));
  assert.deepEqual(named(compare([400], at("Undo", "Pass", "Resign"), at("Pass", "Undo", "Resign"))), ["Undo: 400-400", "Undo: 400-400"]);
});

test("elements that change places are a difference beside one that is renamed, and where their classes alone tell them apart", () => {
  const at = (...texts) => () => el("main", "main", [0, 0, 400, 20], ...texts.map((t, i) => el("button", t, [i * 50, 0, 50, 20])));
  assert.deepEqual(named(compare([400], at("Undo", "Pass", "Resign"), at("Pass", "Undo", "Give up"))), ["Undo: 400-400", "Undo: 400-400"]);
  assert.deepEqual(compare([400], at("Undo", "Pass", "Resign", "Flip"), at("Turn", "Pass", "Resign", "Undo")).widths, [[400, 400]]);
  const icons = (...names) => () => el("main", "main", [0, 0, 400, 20],
    ...names.map((name, i) => ({ ...el("svg", "", [i * 20, 0, 20, 20]), name })), el("p", names[0], null));
  assert.deepEqual(compare([400], icons("svg.up", "svg.down"), icons("svg.down", "svg.up")).widths, [[400, 400]]);
});

test("an element with a new class, and the same text, is the same one beside an element that is new", () => {
  const at = (name, extra) => () => el("main", "main", [0, 0, 400, 60], ...(extra ? [el("p", "new", [0, 40, 50, 20])] : []),
    { ...el("p", "words", [0, 0, 50, 20]), name });
  assert.deepEqual(named(compare([400], at("p.old", false), at("p.other", true))), ["new: 400-400"]);
});

test("one of a few siblings with one name and text that is gone is a difference", () => {
  const at = n => () => el("main", "main", [0, 0, 400, 20], ...range(0, n - 1).map(i => el("i", "", [i * 20, 0, 20, 20])));
  assert.deepEqual(compare([400], at(4), at(3)).widths, [[400, 400]]);
  assert.deepEqual(compare([400], at(3), at(4)).widths, [[400, 400]]);
});

test("an element that moves, and gets narrower by another cause, is in the count where its holder changes too", () => {
  const at = (w, x, bar) => () => el("main", "main", [0, 0, 400, 20], el("div", "row", [0, 0, w, 20], el("div", "bar", [x, 0, bar, 20])));
  const inside = compare([400], at(300, 100, 96), at(290, 95, 90));
  assert.deepEqual([named(inside), inside.followed], [["row: 400-400"], 1]);
  const alone = compare([400], at(300, 100, 96), at(300, 95, 90));
  assert.deepEqual([named(alone), alone.followed], [["bar: 400-400"], 0]);
});

test("two changes of one element at other widths are in one line, with each run", () => {
  const at = (w, h) => width => el("main", "main", [0, 0, 400, 90], el("div", "bar", [0, 0, w(width), h(width)]));
  const result = compare(range(320, 340), at(() => 96, () => 30), at(w => (w < 323 ? 90 : 96), w => (w > 335 ? 31 : 30)));
  assert.deepEqual(named(result), ["bar: 320-322, 336-340"]);
  assert.deepEqual(result.widths, [[320, 322], [336, 340]]);
});

test("another text in the same place is the same element", () => {
  const at = text => () => el("main", "main", [0, 0, 400, 40], el("p", text, [0, 0, 50, 20]), el("p", "words", [0, 20, 50, 20]));
  assert.deepEqual(compare([400], at("Reviewed at 12:09"), at("Reviewed at 12:10")).begins, []);
});

test("a changed tag is an element of each build alone", () => {
  const at = tag => () => el("main", "main", [0, 0, 400, 40], el(tag, "words", [0, 0, 50, 20]));
  assert.deepEqual(compare([400], at("p"), at("div")).begins.map(b => [b.tag, !!b.before]).sort(), [["div", false], ["p", true]]);
});

test("two looks at other widths, or with a width missing, are refused", () => {
  const one = page([320, 321], w => row(w, 96)), other = page([320], w => row(w, 96));
  assert.throws(() => comparePages([320, 321], one, other), /321|widths/);
  assert.throws(() => comparePages([], page([], w => row(w, 96)), page([], w => row(w, 96))), /widths/);
});

test("the runs follow the step of the widths", () => {
  assert.deepEqual(runsOf([320, 324, 328, 332, 336], [0, 1, 3, 4]), [[320, 324], [332, 336]]);
  assert.deepEqual(runsOf([320, 321], []), []);
});

test("the widths of a range: each one, or by a step with the last one in", () => {
  assert.equal(widthsOf("320-1280", 1).length, 961);
  assert.deepEqual(widthsOf("320-330", 4), [320, 324, 328, 330]);
  assert.deepEqual(widthsOf("400", 1), [400]);
  for (const wrong of ["", "330-320", "a-b", "320-", "0-10"]) assert.throws(() => widthsOf(wrong, 1), /widths/, wrong);
  assert.throws(() => widthsOf("320-330", 0), /step/);
});

test("an element keeps its one line where a sibling before it comes or goes at some width", () => {
  const at = bar => w => el("main", "main", [0, 0, w, 40], ...(w >= 330 ? [el("div", "menu", [0, 0, 20, 40])] : []),
    el("div", "bar", [20, 0, bar, 40]), el("div", "end", [200, 0, 20, 40]));
  const result = compare(range(320, 340), at(96), at(90));
  assert.deepEqual(named(result), ["bar: 320-340"]);
});

test("the second reading takes 15 widths over the range, and the ends of each run of differences", () => {
  const widths = range(320, 1280), sample = sampleOf(widths, []);
  assert.equal(sample.length, 15);
  assert.deepEqual([sample[0], sample[1], sample.at(-1)], [320, 389, 1280]);
  const result = compare(widths, w => row(w, 96), w => row(w, w < 322 || w > 332 ? 96 : 90));
  assert.deepEqual(sampleOf(widths, [result]), [...sample, 322, 332].sort((a, b) => a - b));
  assert.deepEqual(sampleOf([400], []), [400]);
  assert.deepEqual(sampleOf(range(320, 322), []), [320, 321, 322]);
});

test("the second reading stays short where the differences have many runs: the largest come first", () => {
  const widths = range(320, 1280), at = f => w => el("main", "main", [0, 0, 400, 40], el("p", "words", [0, 0, 50 + f(w), 20]),
    el("p", "far", [0, 20, w === 555 ? 50 + 9 * f(1) : 50, 20]));
  const sample = sampleOf(widths, [compare(widths, at(() => 0), at(w => w % 2))]);
  assert.equal(sample.length, 45);
  assert.ok(sample.includes(555));
});

test("a text at the right side of a wider box is counted, not named", () => {
  const at = w => () => el("main", "main", [0, 0, 800, 20], el("div", "box", [0, 0, w, 20], el("b", "end", [w - 30, 0, 30, 20])));
  const result = compare([800], at(400), at(420));
  assert.deepEqual([named(result), result.followed], [["box: 800-800"], 1]);
});

test("an element that the page makes anew at some width keeps its one line", () => {
  const at = w => width => el("main", "main", [0, 0, 400, 20], el("div", width < 330 ? "first" : "anew", [0, 0, w, 20]));
  assert.deepEqual(named(compare(range(320, 340), at(96), at(90))), ["first: 320-340"]);
});

test("an element that comes at a later width in one build alone is a difference from there", () => {
  const at = from => w => el("main", "main", [0, 0, 400, 40], el("p", "words", [0, 0, 50, 20]),
    ...(w >= from ? [el("p", "late", [0, 20, 50, 20])] : []));
  assert.deepEqual(named(compare(range(320, 340), at(999), at(333))), ["late: 333-340"]);
});
