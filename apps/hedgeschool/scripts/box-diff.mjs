// The part of compare-boxes.mjs that needs no browser: it pairs the elements of two builds' pages, finds where a change
// begins, and gives the runs of widths that have it. It takes no package. Tests: scripts/box-diff.test.mjs, at the
// repository's root.
//
// What compare-boxes-page.mjs reads of a page is { names, looks }. `names` has each element that the page showed, by
// its number: { tag, name, text, landmark }. `looks` has one look for each width: the numbers of the elements in the
// document's order (`ids`), the index of each one's parent in that list, or -1 (`parents`), and its box [x, y, width,
// height], or null for an element that is not drawn (`boxes`).

/** The boxes are read to 0.01 pixel, and the browser lays out in steps of 1/64 (0.016): each difference that they show
 *  is one. The bound is for the sums of the computer's numbers alone. */
const differs = d => Math.abs(d) > 0.005;
/** An element that moved as far as what holds it, to this many pixels, moved with it: each of the four boxes is rounded
 *  by itself, to 0.01 pixel. It chooses the lines alone: the element still counts. */
const ROUNDING = 0.05;

/** The widths of `range` ("320-1280", or one width), each `step` pixels, and the last one in each case. */
export function widthsOf(range, step) {
  const [, first, last = first] = range.match(/^(\d+)(?:-(\d+))?$/)?.map(Number).map(n => (n || undefined)) ?? [];
  if (!first || last < first) throw new Error(`the widths are FIRST-LAST, such as 320-1280, not "${range}"`);
  if (!(Number.isInteger(step) && step > 0)) throw new Error("the step is a whole number of pixels, 1 or more");
  const widths = [];
  for (let width = first; width < last; width += step) widths.push(width);
  return [...widths, last];
}

/** The widths to read on the way back: 15 over the whole range, its ends too, and those where a run of differences
 *  begins or ends in `results` (comparePages), the largest differences first, up to 30 more. */
export function sampleOf(widths, results) {
  const end = widths.length - 1, spread = Math.min(end, 14);
  const sample = new Set(Array.from({ length: spread + 1 }, (_, i) => widths[Math.round(i * end / (spread || 1))]));
  const most = sample.size + 30;
  for (const { runs } of results.flatMap(r => r.begins).sort((a, b) => b.far - a.far))
    for (const width of runs.flat()) if (sample.size < most) sample.add(width);
  return [...sample].sort((a, b) => a - b);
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

/** Pairs two lists of siblings, { tag, name, text } each, and keeps their order: [index in a, index in b] of each pair.
 *  An element of `b` that `a` has too, by its name and text, pairs with that one alone, and any other with one of its
 *  tag. So the lists pair by their places, unless an element came, went or changed places. Then the pairs are those of
 *  a longest common subsequence, in which a pair with the same text counts more than any without. */
function pairSiblings(a, b) {
  const [keysA, keysB] = [a, b].map(list => list.map(e => `${e.name} ${e.text}`)), inA = new Set(keysA);
  const same = Math.min(a.length, b.length) + 1;
  const may = (i, j) => (inA.has(keysB[j]) ? keysA[i] === keysB[j] : a[i].tag === b[j].tag);
  const worth = (i, j) => (!may(i, j) ? 0 : a[i].text === b[j].text ? same : 1);
  if (a.length === b.length && a.every((_, i) => may(i, i))) return a.map((_, i) => [i, i]);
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
 *  the looks, and one is -1 for an element of one build alone and for all that it holds. `parent` is the parent's index
 *  in this list. `key` names the element's place, the same at each width where the place stands. */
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
    const inA = kidsA[a] ?? [], inB = kidsB[b] ?? [], pairs = pairSiblings(inA.map(nameA), inB.map(nameB));
    const child = (i, j) => add(inA[i] ?? -1, inB[j] ?? -1, at,
      `${key}/${i < 0 ? `+${nameB(inB[j]).tag}${j}` : `${nameA(inA[i]).tag}${i}`}`);
    let i = 0, j = 0;
    for (const [nextI, nextJ] of [...pairs, [inA.length, inB.length]]) {
      while (i < nextI) child(i++, -1);
      while (j < nextJ) child(-1, j++);
      if (nextI < inA.length) child(i++, j++);
    }
  };
  add(0, 0, -1, "");
  return list;
}

/** Where the change between two looks begins: { begins, followed }. `begins` has the index in `pairs` of each element
 *  that no other one explains, and `followed` is the count of the others that both builds draw and whose box differs. A
 *  width goes down the page's tree, from a box to what it holds, so the change begins at the highest box with another
 *  width. A height goes up, from a text to the boxes around it, so it begins at the lowest box with another height,
 *  unless the width explains it. An element that only moved, against its parent, begins a change when it is the first
 *  of its siblings to move and nothing beside or around it has another size. An element of one build alone is the
 *  beginning, or what it holds where it has no box itself (`display: contents`). Where a box differs, `begins` is never
 *  empty. */
function changeOf(pairs, boxesA, boxesB) {
  // `d`: the change of each number of the box. `alone`: one build alone draws it. `up`: the nearest one above that
  // both draw
  const all = pairs.map(({ a, b }) => {
    const before = a < 0 ? null : boxesA[a], after = b < 0 ? null : boxesB[b];
    return { alone: !before !== !after, d: before && after ? before.map((n, i) => after[i] - n) : null,
             up: null, inAlone: false, higherChild: false, sizedChild: false, movedChild: false };
  });
  const sized = e => differs(e.d[2]) || differs(e.d[3]);
  pairs.forEach(({ parent }, i) => {
    if (parent < 0) return;
    const e = all[i], above = all[parent];
    e.inAlone = above.alone || above.inAlone;
    const up = e.up = above.d ? above : above.up;
    if (!up) return;
    if (e.alone) up.higherChild = up.sizedChild = true;
    else if (e.d) {
      up.higherChild ||= differs(e.d[3]);
      up.sizedChild ||= sized(e);
    }
  });
  const begins = [];
  let followed = 0;
  all.forEach((e, i) => {
    if (e.alone) {
      if (!e.inAlone) begins.push(i);
      return;
    }
    if (!e.d?.some(differs)) return;
    const { up } = e, [x, y, w, h] = e.d;
    let first;
    if (differs(w)) first = !up || !differs(up.d[2]);
    else if (differs(h)) first = !e.higherChild;
    else {
      const moved = !up?.d.some(differs) || Math.abs(x - up.d[0]) > ROUNDING || Math.abs(y - up.d[1]) > ROUNDING;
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
 *  change begins, the largest difference first: its tag, name and text, the name of the nearest landmark that holds it
 *  (`inside`), its `runs` of widths, and at the width of its largest difference (`far`, at `width`) its box `before`
 *  and `after`, null where the build does not show it. `widths`: the runs of widths with any difference. `followed`:
 *  the most other elements at one width whose box differs too. */
export function comparePages(widths, before, after) {
  if (!widths.length || before.looks.length !== widths.length || after.looks.length !== widths.length)
    throw new Error(`the two pages were read at ${before.looks.length} and ${after.looks.length} widths, not at the ` +
                    `${widths.length} asked for`);
  const found = new Map(), differ = [];
  let followed = 0, pairs, structure;
  widths.forEach((width, at) => {
    const a = before.looks[at], b = after.looks[at];
    const now = JSON.stringify([a.ids, a.parents, b.ids, b.parents]);
    if (now !== structure) [structure, pairs] = [now, pairLooks(before.names, a, after.names, b)];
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
        let holder = pairs[pair.parent];
        while (holder && !nameOf(holder).landmark) holder = pairs[holder.parent];
        entry = { ...nameOf(pair), inside: holder && nameOf(holder).name, at: [], far: -1 };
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
