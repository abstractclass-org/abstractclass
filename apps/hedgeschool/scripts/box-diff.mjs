// The part of compare-boxes.mjs that needs no browser: it pairs the elements of two builds' pages, finds where a change
// begins, and gives the runs of widths that have it. It takes no package. Tests: scripts/box-diff.test.mjs, at the
// repository's root.
//
// What compare-boxes-page.mjs reads of a page is { names, looks }. `names` has each element that the page showed, by
// its number: { tag, name, text }. `looks` has one look for each width: the numbers of the elements in the document's
// order (`ids`), the index of each one's parent in that list, or -1 (`parents`), and its box [x, y, width, height], or
// null for an element that is not drawn (`boxes`).

/** A difference up to this, in pixels, is none. The browser lays out in steps of 1/64 pixel (0.016), and the boxes are
 *  read to 0.01. */
export const TOLERANCE = 0.05;
const over = d => Math.abs(d) > TOLERANCE;

/** The widths of `range` ("320-1280", or one width), each `step` pixels, and the last one in each case. */
export function widthsOf(range, step) {
  const [, first, last = first] = range.match(/^(\d+)(?:-(\d+))?$/)?.map(Number).map(n => (n || undefined)) ?? [];
  if (!first || last < first) throw new Error(`the widths are FIRST-LAST, such as 320-1280, not "${range}"`);
  if (!(Number.isInteger(step) && step > 0)) throw new Error("the step is a whole number of pixels, 1 or more");
  const widths = [];
  for (let width = first; width < last; width += step) widths.push(width);
  return [...widths, last];
}

/** The runs of `widths` at the indexes `at`, in order: the first and the last width of each. */
export function runsOf(widths, at) {
  const runs = [];
  at.forEach((index, i) => {
    if (i && at[i - 1] === index - 1) runs.at(-1)[1] = widths[index];
    else runs.push([widths[index], widths[index]]);
  });
  return runs;
}

/** Pairs two lists of siblings, { tag, text } each, and keeps their order: [index in a, index in b] of each pair. Lists
 *  with the same tags pair by their places. Else the pairs are those of a longest common subsequence by the tag, in
 *  which a pair with the same text counts more than any without. */
function pairSiblings(a, b) {
  if (a.length === b.length && a.every((e, i) => e.tag === b[i].tag)) return a.map((_, i) => [i, i]);
  const same = Math.min(a.length, b.length) + 1;
  const worth = (i, j) => (a[i].tag !== b[j].tag ? 0 : a[i].text === b[j].text ? same : 1);
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], worth(i, j) && worth(i, j) + best[i + 1][j + 1]);
  const pairs = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (worth(i, j) && best[i][j] === worth(i, j) + best[i + 1][j + 1]) pairs.push([i++, j++]);
    else if (best[i][j] === best[i + 1][j]) i++;
    else j++;
  }
  return pairs;
}

/** The pairs of two looks' elements, from the root down: a list of { a, b, parent, key }. `a` and `b` are indexes in
 *  the looks, and one is -1 for an element of one build alone, whose own children are not in the list. `parent` is the
 *  parent's index in this list. `key` names the element's place, the same at each width where the place stands. */
function pairLooks(namesA, lookA, namesB, lookB) {
  const childrenOf = look => {
    const children = look.ids.map(() => []);
    look.parents.forEach((p, i) => { if (p >= 0) children[p].push(i); });
    return children;
  };
  const kidsA = childrenOf(lookA), kidsB = childrenOf(lookB), list = [];
  const nameA = i => namesA[lookA.ids[i]], nameB = i => namesB[lookB.ids[i]];
  const add = (a, b, parent, key) => {
    const at = list.push({ a, b, parent, key }) - 1;
    if (a < 0 || b < 0) return;
    const pairs = pairSiblings(kidsA[a].map(nameA), kidsB[b].map(nameB));
    const child = (i, j) => add(i < 0 ? -1 : kidsA[a][i], j < 0 ? -1 : kidsB[b][j], at,
      `${key}/${i < 0 ? `+${nameB(kidsB[b][j]).tag}${j}` : `${nameA(kidsA[a][i]).tag}${i}`}`);
    let i = 0, j = 0;
    for (const [nextI, nextJ] of [...pairs, [kidsA[a].length, kidsB[b].length]]) {
      while (i < nextI) child(i++, -1);
      while (j < nextJ) child(-1, j++);
      if (nextI < kidsA[a].length) child(i++, j++);
    }
  };
  add(0, 0, -1, "");
  return list;
}

/** Where the change between two looks begins: { begins, followed }. `begins` has the index in `pairs` of each element
 *  that no other one explains, and `followed` is the count of the others whose box differs. A width goes down the
 *  page's tree, from a box to what it holds, so the change begins at the highest box with another width. A height goes
 *  up, from a text to the boxes around it, so it begins at the lowest box with another height, unless the width
 *  explains it. An element that only moved, against its parent, begins a change when it is the first of its siblings to
 *  move and nothing beside or around it has another size. */
function changeOf(pairs, boxesA, boxesB) {
  // Each element's difference, `up`: the nearest element above it that both builds draw, and `alone`: of one build only
  const all = pairs.map(({ a, b }) => {
    const before = a < 0 ? null : boxesA[a], after = b < 0 ? null : boxesB[b];
    return { alone: !before !== !after, d: before && after ? before.map((n, i) => after[i] - n) : null,
             up: -1, inAlone: false, higherChild: false, sizedChild: false, movedChild: false };
  });
  const sized = e => over(e.d[2]) || over(e.d[3]);
  pairs.forEach(({ parent }, i) => {
    if (parent < 0) return;
    const e = all[i], above = all[parent];
    e.up = above.d ? parent : above.up;
    e.inAlone = above.alone || above.inAlone;
    const up = all[e.up];
    if (!up) return;
    if (e.alone) up.higherChild = up.sizedChild = true;
    else if (e.d && over(e.d[3])) up.higherChild = true;
    if (e.d && sized(e)) up.sizedChild = true;
  });
  const begins = [];
  let followed = 0;
  all.forEach((e, i) => {
    if (e.alone) {
      if (!e.inAlone) begins.push(i);
      return;
    }
    if (!e.d || !e.d.some(over)) return;
    const up = all[e.up], [x, y, w, h] = e.d;
    let first;
    if (over(w)) first = !up || !over(up.d[2]);
    else if (over(h)) first = !e.higherChild;
    else {
      const moved = !up || over(x - up.d[0]) || over(y - up.d[1]);
      first = moved && (!up || (!sized(up) && !up.sizedChild && !up.movedChild));
      if (moved && up) up.movedChild = true;
    }
    if (first) begins.push(i);
    else followed++;
  });
  return { begins, followed };
}

/** How far two boxes are apart: the largest difference of a place or a size. Infinity for a box of one build alone. */
const apart = (before, after) => (before && after ? Math.max(...before.map((n, i) => Math.abs(after[i] - n))) : Infinity);

/** Compares what two builds' pages showed at `widths`: { begins, widths, followed }. `begins` has each element where a
 *  change begins, the largest difference first: its tag, name and text, the names of what holds it (`inside`, the
 *  nearest first), its `runs` of widths, and at the width of its largest difference (`width`) its box `before` and
 *  `after`, null where the build does not show it. `widths`: the runs of widths with any difference. `followed`: the
 *  most other elements at one width whose box differs too. */
export function comparePages(widths, before, after) {
  if (!widths.length || before.looks.length !== widths.length || after.looks.length !== widths.length)
    throw new Error(`the two pages were read at ${before.looks.length} and ${after.looks.length} widths, not at the ` +
                    `${widths.length} asked for`);
  const found = new Map(), differ = [];
  let followed = 0, pairs, structure;
  widths.forEach((width, at) => {
    const a = before.looks[at], b = after.looks[at];
    const now = [a.ids, a.parents, b.ids, b.parents];
    if (!structure || now.some((list, i) => list.length !== structure[i].length || list.some((n, k) => n !== structure[i][k])))
      pairs = pairLooks(before.names, a, after.names, b);
    structure = now;
    const change = changeOf(pairs, a.boxes, b.boxes);
    if (change.begins.length || change.followed) differ.push(at);
    followed = Math.max(followed, change.followed);
    for (const i of change.begins) {
      const pair = pairs[i], boxA = a.boxes[pair.a] ?? null, boxB = b.boxes[pair.b] ?? null;
      const nameOf = p => (p.b < 0 ? before.names[a.ids[p.a]] : after.names[b.ids[p.b]]);
      // The element is known by its numbers, which it keeps where a sibling before it comes or goes, or else by its
      // place, which an element that the page makes anew at some width takes again
      const numbers = `${a.ids[pair.a] ?? ""}:${b.ids[pair.b] ?? ""}`, place = `${pair.key} ${nameOf(pair).name}`;
      let entry = found.get(numbers) ?? found.get(place);
      if (!entry) {
        const inside = [];
        for (let p = pairs[pair.parent]; p; p = pairs[p.parent]) inside.push(nameOf(p).name);
        entry = { ...nameOf(pair), inside, at: [], far: -1 };
      }
      found.set(numbers, entry).set(place, entry);
      entry.at.push(at);
      const far = apart(boxA, boxB);
      if (far > entry.far) Object.assign(entry, { far, width, before: boxA, after: boxB });
    }
  });
  const begins = [...new Set(found.values())].sort((a, b) => b.far - a.far || b.at.length - a.at.length)
    .map(({ at, ...entry }) => ({ ...entry, runs: runsOf(widths, at) }));
  return { begins, widths: runsOf(widths, differ), followed };
}
