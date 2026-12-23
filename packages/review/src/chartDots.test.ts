import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";
import { LABELS, listed, type Label } from "@abstractclass/analysis/labels.ts";

// Node loads the charts as the server's build, so that a test renders them to text (as Cyanotype's cellMarks.test.ts).
registerHooks({
  load(url, context, next) {
    if (!url.endsWith(".svelte")) return next(url, context);
    const file = fileURLToPath(url);
    const { js } = compile(readFileSync(file, "utf8"), { filename: file, generate: "server" });
    return { format: "module", source: js.code, shortCircuit: true };
  },
});
const { default: AdvantageChart } = await import("./AdvantageChart.svelte");
const { default: DifficultyChart } = await import("./DifficultyChart.svelte");

/** The labels of a game's edges, one after the other: each pair of labels occurs in both orders. */
const PLAYED: Label[] = ["blunder", "great", "mistake", "inaccuracy", "great", "inaccuracy", "mistake", "blunder"];
const dots = PLAYED.map((label, index) => ({ index, label }));
const positions = PLAYED.length + 1, onjump = () => {};
const CHARTS: Record<string, () => string> = {
  Advantage: () => render(AdvantageChart, { props: {
    blueWin: Array(positions).fill(0.5), scoreDiff: Array(positions).fill(0), areaDiff: Array(positions).fill(0),
    settled: Array(positions).fill(true), current: 0, dots, showScore: false, showArea: false,
    tip: () => ({ title: "", value: "" }), onjump,
  } }).body,
  Difficulty: () => render(DifficultyChart, { props: {
    positions, current: 0, dots, onjump,
    bars: PLAYED.map((_, i) => ({ from: i, to: i + 1, c: 1, hard: false, title: "", details: [] })),
  } }).body,
};
/** The drawn dots in the page's order: each dot's label and its place in the paint order. */
const drawn = (html: string) => [...html.matchAll(/<span[^>]*style="([^"]*var\(--\w+\)[^"]*)"/g)].map(([, style]) => ({
  label: /var\(--(\w+)\)/.exec(style)![1] as Label, z: Number(/z-index: ?(\d+)/.exec(style)?.[1] ?? NaN),
}));

for (const [name, html] of Object.entries(CHARTS)) {
  test(`the ${name} chart paints a worse label's dot over a better one's, and keeps the dots in the game's order`, () => {
    const marks = drawn(html());
    assert.deepEqual(marks.map(m => m.label), PLAYED);
    const bottomUp = [...new Set(marks.toSorted((a, b) => a.z - b.z).map(m => m.label))];
    assert.deepEqual(bottomUp, LABELS.filter(listed));
    for (const label of bottomUp) assert.equal(new Set(marks.filter(m => m.label === label).map(m => m.z)).size, 1, label);
  });
}
