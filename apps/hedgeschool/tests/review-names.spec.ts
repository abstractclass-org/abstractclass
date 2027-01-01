// The name slot of the candidates table (ReviewView.svelte, measureNames, `--name-em`; design 06, item 12) through a
// review whose results come one at a time, on Hedge School, Mistak and Cyanotype. Cyanotype's names are in their text
// form here (its display setting `notation`): in glyphs, its default, measureNames measures nothing, and fitNames
// measures the names. The review's searches are answered from the stored results of the test game (replay-results.ts),
// so nothing searches. A page script sees each probe of measureNames (a hidden column of spans in the table's box) with
// a MutationObserver, and keeps its names.
// - Each probe holds only names that the view has not measured since its last full measure, so a result with only
//   known names makes no probe, and neither does the load of a font that the table's font does not name (Fira Code, as
//   the page starts). After each probe the page script makes a full measure, as the load of a font of the table's does
//   (loadFont): the names that it holds were all measured before, and nameEm before it is the widest of every name,
//   measured again in the page (the cached nameEm against a fresh one). The slot grows with a new name, on Hedge
//   School and Mistak: the first result of Cyanotype's game has its widest name, so there the later names, which are
//   narrower, leave the slot as it is.
// - With the review done: a measure with only known names (the box shown again, another font's load) makes no probe,
//   and a load of the table's font and a zoom (devicePixelRatio) make the view measure every name again, also when they
//   come while the box has no width (a name is known only after a measure that ran).
// A full measure (a load of the table's font, a new font or size of the table, a zoom) starts the names that the view
// knows again. Run it in the system's font and in CI's (HS_TEST_FONTS, page-log.ts). MISTAK_NAMES_GAME=<a PTN
// file>,<its results as the measure script's capture case keeps them> adds a case: a review of that game of Mistak's.
// Run: npx playwright test tests/review-names.spec.ts --project=chromium, with BASE_URL, MISTAK_BASE_URL
// and CYANOTYPE_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { STORES } from "../../../packages/storage/src/db.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";
import { edgeName } from "../src/lib/engine/notation.ts";
import { moveName } from "../../cyanotype/src/lib/game/notation.ts";
import { DISPLAY_KEY as CYANOTYPE_DISPLAY_KEY, ENGINE_KEY as CYANOTYPE_ENGINE_KEY }
  from "../../cyanotype/src/lib/site.ts";
import { ENGINE_KEY as TAK_ENGINE_KEY } from "../../mistak/src/lib/site.ts";
import { CYANOTYPE, LITE, noReview, readStored, testRecord } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, TEST_GAME, atMistak, readMistakReview } from "./mistak-review.ts";
import { ownResults, replay, replies, type Names } from "./replay-results.ts";
import { FIXTURE } from "./win-review.ts";
import { putResults } from "./site-store.ts";

interface Game { record: string; results: [string, unknown][] }
/** A site's game: its label, and its record and results, read when a case runs (Mistak's need its repository). */
interface Games { label: string; load: () => Game }
/** A site: `kept`, what the page's local storage takes beside the engine's settings, each key with its value. `grows`:
 *  whether a later result has a wider name than the first ones, in every font. `skip`: why its cases cannot run here,
 *  or "" when they can. */
interface Site { name: string; url: (path: string) => string; engineKey: string; kept?: Record<string, object>;
  names: Names; games: Games[]; grows: boolean; skip: (page: Page) => string | Promise<string> }

const hedgeGame = (): Game => {
  const file = JSON.parse(readFileSync(FIXTURE, "utf8"));
  return { record: file.record, results: ownResults(file.analyses) };
};
const more = process.env.MISTAK_NAMES_GAME?.split(",");
const takGames: Games[] = [
  { label: "the 5x5 test game", load: () => ({ record: readFileSync(TEST_GAME, "utf8"),
    results: ownResults(readMistakReview().analyses as [string, unknown][]) }) },
  ...(more ? [{ label: more[0], load: () => ({ record: readFileSync(more[0], "utf8"),
    results: ownResults(JSON.parse(readFileSync(more[1], "utf8"))) }) }] : []),
];
const SITES: Site[] = [
  { name: "Hedge School", url: path => path, engineKey: ENGINE_KEY, names: { moveName: edgeName, view: false },
    games: [{ label: "the test game", load: hedgeGame }], grows: true, skip: () => "" },
  { name: "Mistak", url: atMistak, engineKey: TAK_ENGINE_KEY, names: { moveName: (m: string) => m, view: false },
    games: takGames, grows: true, skip: () => (MISTAK ? "" : NO_MISTAK) },
  // The review searches the opening position first, and its result has the game's widest name (1:-1,1>2:-2,3). A later
  // name is wider only in a font whose digits differ in width (Segoe UI's, not DejaVu Sans', CI's on Linux).
  { name: "Cyanotype", url: path => new URL(path, CYANOTYPE).href, engineKey: CYANOTYPE_ENGINE_KEY,
    kept: { [CYANOTYPE_DISPLAY_KEY]: { notation: "text" } }, names: { moveName, view: true },
    games: [{ label: "the test game, its moves as text", load: () => ({ record: testRecord(),
      results: ownResults(readStored().analyses) }) }], grows: false, skip: noReview },
];

/** A probe that the page script saw: its names, its key, and what made it (`new`: a result or the box's width; `full`:
 *  a new key). Its key is the view's: the table's font and size, how many web fonts of that font have loaded, and the
 *  screen's pixels (devicePixelRatio, which a zoom changes). The review's first probe, before any result, holds one
 *  empty name: the review has no name yet. */
interface Probe { names: string[]; key: string; kind: "new" | "full" }
/** A full measure after a probe: nameEm before it, the widest of every name measured in the page, the number of names
 *  that the view measured, and those of them that no probe had measured before. */
interface Check { before: number; fresh: number; names: number; missing: string[] }
interface Watch { probes: Probe[]; checks: Check[]; problems: string[]; check: () => Check | null;
  loadFont: (family?: string) => void }
declare global { interface Window { __names?: Watch } }

/** A font file for loadFont, in base64. */
const FONT = readFileSync(new URL(import.meta.resolve(
  "@fontsource-variable/fira-code/files/fira-code-latin-wght-normal.woff2"))).toString("base64");

/** In the page (an init script): sees each probe of measureNames, and with `auto` makes a full measure after each
 *  probe of new names. `problems`: each probe of new names that holds a name that the view had measured. */
function watchNames([auto, font]: readonly [boolean, string]) {
  const HIDDEN = "position: absolute; visibility: hidden; white-space: pre; display: flex; flex-direction: column; "
    + "align-items: start";
  const all = new Set<string>(); // every name that a probe measured
  let known = new Set<string>(), box: Element | null = null, queued = false;
  const w: Watch = window.__names = { probes: [], checks: [], problems: [], check: () => null, loadFont: () => {} };
  const take = (records: MutationRecord[]) => {
    for (const r of records) for (const node of r.addedNodes) {
      const div = node instanceof HTMLDivElement ? node : null;
      if (!div || div.style.visibility !== "hidden" || div.style.flexDirection !== "column") continue;
      box = r.target as Element;
      const names = [...div.children].map(span => span.textContent ?? "");
      // A new font or size of the table, a load of its font, or a zoom (new pixels) makes the view measure every name
      // again
      const { fontFamily, fontSize } = getComputedStyle(box.querySelector("table")!);
      const loaded = [...document.fonts].filter(f => f.status === "loaded" && fontFamily.includes(f.family)).length;
      const key = `${fontFamily} ${fontSize} ${loaded} ${devicePixelRatio}`;
      const kind = w.probes.length && w.probes.at(-1)!.key !== key ? "full" : "new";
      w.probes.push({ names, key, kind });
      if (kind === "full") known = new Set(names);
      else {
        const again = names.filter(n => known.has(n));
        if (!names.length || again.length)
          w.problems.push(`probe ${w.probes.length} (${key}): ${names.length} names, measured before: `
            + JSON.stringify(again));
        names.forEach(n => known.add(n));
      }
      names.forEach(n => all.add(n));
      if (kind === "new" && auto && !queued) { queued = true; setTimeout(() => { queued = false; w.check(); }); }
    }
  };
  const seen = new MutationObserver(take);
  seen.observe(document, { childList: true, subtree: true });
  // A font of `family` loads, by default one of the table's own. The face is made from the file's bytes, so it is loaded
  // at once, and it draws nothing: no text has its weight, or its one character. It hides an installed font of its name
  // (Segoe UI): no width changes, because system-ui comes before that name in the table's font.
  w.loadFont = family => {
    family ??= getComputedStyle(box!.querySelector("table")!).fontFamily.match(/"([^"]+)"/)![1];
    const bytes = Uint8Array.from(atob(font), c => c.charCodeAt(0));
    const face = new FontFace(family, bytes, { weight: "1", unicodeRange: "U+F8FF" });
    if (face.status !== "loaded") throw new Error(`the test's font is ${face.status}`);
    document.fonts.add(face);
    document.fonts.dispatchEvent(new Event("loadingdone"));
  };
  w.check = () => {
    const table = box?.querySelector("table");
    if (!box || !table) return null;
    const before = parseFloat(table.style.getPropertyValue("--name-em")) || 0;
    take(seen.takeRecords());
    const from = w.probes.length, measured = new Set(all);
    w.loadFont();
    take(seen.takeRecords());
    const names = w.probes.slice(from).flatMap(p => p.names);
    const missing = names.filter(n => !measured.has(n));
    // Every name, measured again as the view measures it: each in a span of its own, in the rows' two weights
    const probe = document.createElement("div");
    probe.style.cssText = HIDDEN;
    const spans = [...all].map(text => Object.assign(document.createElement("span"), { textContent: text }));
    probe.append(...spans);
    box.append(probe);
    const widest = Math.max(0, ...[400, 600].flatMap(weight => {
      probe.style.fontWeight = String(weight);
      return spans.map(span => span.getBoundingClientRect().width);
    }));
    probe.remove();
    seen.takeRecords();
    const fresh = Math.ceil(100 * widest / parseFloat(getComputedStyle(table).fontSize)) / 100;
    const c = { before, fresh, names: names.length, missing };
    w.checks.push(c);
    return c;
  };
}

/** Opens the site's review of `game` in a new page, its searches answered from the game's results each `pace` ms. */
async function review(page: Page, site: Site, game: Game, pace: number, auto: boolean) {
  await page.goto(site.url("/about"));
  await page.evaluate(kept => { for (const [key, value] of kept) localStorage.setItem(key, JSON.stringify(value)); },
    Object.entries({ [site.engineKey]: { ...LITE, on: true, workers: 2 }, ...site.kept }));
  const stored = { version: 1, id: "names", record: game.record, added: new Date(1.79e12).toISOString() };
  await putResults(page, [[stored.id, stored]], STORES.games);
  await page.addInitScript(replay, { table: replies(game.results, site.names), pace });
  await page.addInitScript(watchNames, [auto, FONT] as const);
  await page.goto(site.url("/review#game=names"));
  await page.getByText(/^Review done/).waitFor({ timeout: 5 * 60_000 });
}

const watched = (page: Page) => page.evaluate(() => {
  const { probes, checks, problems } = window.__names!;
  return { probes, checks, problems, answers: window.__cost?.answers ?? 0, unknown: window.__cost?.unknown ?? 0 };
});
const frames = (page: Page) =>
  page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

test.describe.configure({ timeout: 10 * 60_000 });

for (const site of SITES)
  for (const game of site.games)
    test(`${site.name}'s name slot through a review of ${game.label}: each name measured once, nameEm the widest`,
      async ({ page }) => {
        const skip = await site.skip(page);
        test.skip(!!skip, skip);
        await page.setViewportSize({ width: 1376, height: 952 });
        await review(page, site, game.load(), 20, true);
        await frames(page);
        await page.evaluate(() => window.__names!.check());
        const w = await watched(page);
        const found: string[] = [...w.problems];
        w.checks.forEach((c, i) => {
          if (c.missing.length)
            found.push(`check ${i}: names that no probe measured before: ${c.missing.join(", ")}`);
          if (Math.abs(c.before - c.fresh) > 0.001)
            found.push(`check ${i}: nameEm ${c.before}, the widest name ${c.fresh}`);
        });
        const own = w.probes.filter(p => p.kind === "new");
        const most = Math.max(...w.checks.map(c => c.names)), newNames = own.reduce((n, p) => n + p.names.length, 0);
        test.info().annotations.push({ type: "measured", description: `${site.name}, ${game.label}: `
          + `${w.answers} answers (${w.unknown} with no stored result), ${own.length} probes of new names `
          + `(${newNames} names), ${w.checks.length} full measures of up to ${most} names, `
          + `nameEm ${[...new Set(w.checks.map(c => c.before))].join(", ")}, `
          + `the probes' keys: ${JSON.stringify([...new Set(w.probes.map(p => p.key))])}` });
        expect(w.checks.length, "the full measures").toBeGreaterThan(2);
        expect(own.length, "the probes of new names, fewer than the answers").toBeLessThan(w.answers);
        // A new name grows the slot: nameEm takes more than one width (each the widest name then, as the checks show).
        // The first check can hold 0: the review's first probe has only an empty name. Where the first result has the
        // widest name (`grows`), one width is right.
        const ems = [...new Set(w.checks.map(c => c.before).filter(em => em > 0))];
        expect(ems.length, `the slot's widths: ${ems.join(", ")}`).toBeGreaterThan(site.grows ? 1 : 0);
        expect(found).toEqual([]);
      });

for (const site of SITES)
  test(`${site.name}'s name slot after a review: known names make no probe, its font's load and a zoom measure all`,
    async ({ page }) => {
      const skip = await site.skip(page);
      test.skip(!!skip, skip);
      await page.setViewportSize({ width: 390, height: 844 });
      await review(page, site, site.games[0].load(), 5, false);
      const tab = (name: string) => page.getByRole("tab", { name, exact: true });
      const showAgain = async () => {
        await tab("Report").click();
        await frames(page);
        await tab("Analysis").click();
        await frames(page);
      };
      await tab("Analysis").click();
      await frames(page);
      // A font file is fetched when its text first shows, and a load of the table's font makes a full measure by design:
      // the first count waits for it.
      await page.waitForFunction(() => document.fonts.status === "loaded");
      await frames(page);
      const count = async () => (await watched(page)).probes.length;
      const first = await count();
      expect(first, "the probes once the table shows").toBeGreaterThan(0);
      // The box gets its width again: measureNames runs, and every name is known
      await showAgain();
      expect(await count(), "the probes after the box is shown again").toBe(first);
      // The load of a font that the table's font does not name: every name is known
      await page.evaluate(() => window.__names!.loadFont("Another font"));
      await frames(page);
      expect(await count(), "the probes after another font's load").toBe(first);
      // A load of the table's font (the page script's full measure): every name again. Each was measured before, and
      // nameEm was the widest of them all.
      const check = await page.evaluate(() => window.__names!.check());
      await frames(page);
      const font = (await watched(page)).probes.slice(first);
      expect(font.map(p => p.kind), "the probes of a font's load").toEqual(["full"]);
      expect(check?.missing, "the names that the font's measure took and no probe had measured").toEqual([]);
      expect(Math.abs(check!.before - check!.fresh), `nameEm ${check?.before}, the widest name ${check?.fresh}`)
        .toBeLessThanOrEqual(0.001);
      const every = new Set(font[0].names);
      const shown = await page.locator("table [data-name]").evaluateAll(els => els.map(el => el.textContent ?? ""));
      expect(shown.filter(n => !every.has(n)), "the table's names that the font's measure left out").toEqual([]);
      // A zoom: the next measure takes every name again, at the new pixels
      const cdp = await page.context().newCDPSession(page);
      const zoom = (deviceScaleFactor: number) =>
        cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor, mobile: false });
      await zoom(2);
      await showAgain();
      const zoomed = (await watched(page)).probes.slice(first + 1);
      expect(zoomed.map(p => [p.kind, p.key.endsWith(" 2")]), "the probes after the zoom").toEqual([["full", true]]);
      expect(new Set(zoomed[0].names), "the names that the zoom's measure took").toEqual(every);
      await showAgain();
      expect(await count(), "the probes when the box is shown again at the new pixels").toBe(first + 2);
      // A zoom back and a font's load while the box has no width (the Report shown): the view measures nothing then,
      // so it takes no name as measured, and the box measures every name when it is shown. (A view that has not
      // measured yet starts its names again at its first measure, so the review's own start does not show this.)
      await tab("Report").click();
      await zoom(1);
      await page.evaluate(() => window.__names!.loadFont());
      await frames(page);
      expect(await count(), "the probes of a font's load in a box with no width").toBe(first + 2);
      await tab("Analysis").click();
      await frames(page);
      const shownAgain = (await watched(page)).probes.slice(first + 2);
      expect(shownAgain.map(p => [p.kind, p.key.endsWith(" 1")]), "the probes when the box is shown")
        .toEqual([["full", true]]);
      expect(new Set(shownAgain[0].names), "the names that the box's measure took").toEqual(every);
      expect((await watched(page)).problems, "the probes' problems").toEqual([]);
    });
