// The worker thread of compare-boxes.mjs for one build: it opens the page at that build's address in each font, in the
// one browser of both workers, and reads the boxes of its elements at each width. A thread for each build, because the
// tests' helpers take their site's address from the environment as they load. It takes { widths, twice, wait } (sweep),
// more than once, and answers each with { pages }, what each font's page showed, or { failed }, the reason why a page
// was not read.
import { readFileSync } from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import { chromium, expect } from "@playwright/test";
import { NETWORK_LOADS } from "../../../packages/review/src/networkLoads.ts";
import * as cyanotypeSite from "../../cyanotype/src/lib/site.ts";
import * as mistakSite from "../../mistak/src/lib/site.ts";
import * as hedgeschoolSite from "../src/lib/keys.ts";
import { reviewStoredFile, wholeReview } from "../tests/cyanotype-review.ts";
import { keepAll } from "../tests/keep-before.ts";
import { practiceRecord } from "../tests/mistak-practice.ts";
import { openMistakReview } from "../tests/mistak-review.ts";
import { openReviewFile } from "../tests/review-file.ts";
import { TEST_FONT, drawInTestFonts, readTestFonts } from "../tests/test-fonts.ts";
import { comparePages } from "./box-diff.mjs";

const { endpoint, base, site, page: name, first, height, fonts } = workerData;
const OFF = { on: false, gpu: "off" }, DECLINED = { games: "denied" };
const keys = { hedgeschool: hedgeschoolSite, cyanotype: cyanotypeSite, mistak: mistakSite }[site];
const REVIEW = "tests/fixtures/hedgefund-review.json";

/** Opens `path` of the build. A page that the site does not have is an error, though its server answers with a page. */
async function goto(page, path) {
  const answer = await page.goto(new URL(path, base).href);
  if (!answer?.ok()) throw new Error(`${answer?.url()} answers ${answer?.status()}`);
}

/** A practice game in progress on each site, as its page keeps it: the player to move. */
const game = (network, visits, moves) => ({ version: 1, bot: { network, visits, variety: "low" }, human: 1, name: "",
                                            seed: 1, moves, builds: [], started: new Date().toISOString() });
const GAMES = {
  hedgeschool: network => game(network, 1, ["D10-G10"]),
  cyanotype: network => game(network, 32, JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8"))
    .fixtures.find(f => f.name === "A middle game").moves),
  mistak: network => practiceRecord(network),
};

/** Both player cards stand above the board, and the engine's network is there: a page loads it with the engine off too,
 *  and says so in the engine's header until then. */
async function boardReady(page) {
  await expect(page.locator("[data-player-card]").filter({ visible: true })).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByText(NETWORK_LOADS).filter({ visible: true })).toHaveCount(0, { timeout: 120_000 });
}

/** The pages with a state: `open` brings the page there, and `check` fails when the page does not stand there:
 *  it is called before the first width, and after each sweep. */
const STATES = {
  /** The site's stored review, at its last move. */
  review: {
    async open(page) {
      if (site === "hedgeschool") await openReviewFile(page, REVIEW);
      else if (site === "cyanotype") await reviewStoredFile(page, wholeReview());
      else await openMistakReview(page);
      await boardReady(page);
      await page.evaluate(() => document.activeElement?.blur());
      // The move list's rows can come after the review (ReviewView.svelte, `rowsDrawn`)
      await expect(page.locator("[data-path]").first()).toBeAttached({ timeout: 60_000 });
      await page.keyboard.press("End");
    },
    async check(page) {
      await boardReady(page);
      await expect(page.getByText(/^Review done|^Reviewed on /).first()).toBeVisible({ timeout: 120_000 });
      // The path of the move on screen is as long as any in the move list
      await expect.poll(() => page.locator("[data-path]").evaluateAll(moves => {
        const length = m => m.dataset.path.split(" ").length, here = moves.find(m => m.getAttribute("aria-current"));
        return !!here && length(here) === Math.max(...moves.map(length));
      }), { message: "the review stands at its last move", timeout: 30_000 }).toBe(true);
    },
  },
  /** A game in progress against the practice bot. */
  practice: {
    async open(page) {
      const manifest = await page.request.get(new URL("/engine/manifest.json", base).href).then(r => r.json());
      const bot = manifest.artifacts.some(a => a.kind === "practice-module" || a.kind === "practice-library");
      const network = manifest.artifacts.find(a => a.kind === "model")?.id;
      if (!bot || !network) throw new Error("the build has no practice bot: `npm run engine` comes before its build");
      await keepAll(page, { [keys.PRACTICE_GAME_KEY]: GAMES[site](network) });
      await goto(page, "/practice");
    },
    async check(page) {
      await boardReady(page);
      await expect(page.locator('p[role="status"]').filter({ hasText: /^(Your turn|Click|Tap)/ }).first())
        .toBeVisible({ timeout: 120_000 });
    },
  },
  /** The Analysis board at the start. */
  analysis: { open: page => goto(page, "/analysis"), check: boardReady },
};
/** Any other page by its path, such as "about". */
const plain = path => ({
  open: page => goto(page, `/${path}`),
  check: page => expect(page.locator("main").first()).toBeVisible({ timeout: 60_000 }),
});

/** Runs in the page: keeps `window.boxesAt(width)`, which waits until the page's layout at the window's width
 *  stands still, and answers its elements and their boxes. */
function install() {
  const ids = new WeakMap(), r = n => Math.round(n * 100) / 100;
  let count = 0, sent = "", fresh = [];
  const words = text => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  /** How a person finds the element: its tag with its id, role and data attributes, or else its first classes. A
   *  `landmark` has such a mark, or is a part of the page by its tag. */
  const nameOf = el => {
    const tag = el.localName, role = el.getAttribute("role");
    const marks = (el.id ? `#${el.id}` : "") + (role ? `[role=${role}]` : "") + [...el.attributes]
      .filter(a => a.name.startsWith("data-")).slice(0, 2).map(a => `[${a.name}]`).join("");
    const classes = [...el.classList].filter(c => !c.startsWith("svelte-")).slice(0, 3).map(c => `.${c}`).join("");
    return { tag, name: tag + (marks || classes), text: words(el.getAttribute("aria-label") || el.textContent),
             landmark: !!marks || /^(header|main|nav|footer|section|form|table)$/.test(tag) };
  };
  const idOf = el => {
    let id = ids.get(el);
    if (id === undefined) { ids.set(el, id = count++); fresh.push(nameOf(el)); }
    return id;
  };
  const look = () => {
    const at = { ids: [], parents: [], boxes: [] };
    const walk = (el, parent) => {
      const laidOut = el.getClientRects().length > 0;
      if (!laidOut && getComputedStyle(el).display !== "contents") return; // not in the layout, nor what it holds
      const index = at.ids.push(idOf(el)) - 1, box = el.getBoundingClientRect();
      at.parents.push(parent);
      at.boxes.push(laidOut && el.checkVisibility({ visibilityProperty: true })
        ? [r(box.x + scrollX), r(box.y + scrollY), r(box.width), r(box.height)] : null);
      if (!(el instanceof SVGElement)) for (const child of el.children) walk(child, index); // a drawing is one box
    };
    walk(document.documentElement, -1);
    return at;
  };
  /** The next frame, once the browser has laid it out and told the page's observers. */
  const frame = () => new Promise(done => requestAnimationFrame(() => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = done;
    port2.postMessage(0);
  }));
  /** Each transition and animation at its end, and an endless one at its start. */
  const calm = () => {
    for (const a of document.getAnimations()) {
      if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
      else if (a.playState !== "paused") { a.pause(); a.currentTime = 0; }
    }
  };
  window.boxesAt = async width => {
    let now, text, last, frames = 0;
    do {
      if (++frames > 200) throw new Error(`the layout does not stand still at ${width} pixels`);
      last = text;
      await frame();
      calm();
      text = innerWidth === width ? JSON.stringify(now = look()) : undefined;
    } while (!text || text !== last);
    const structure = JSON.stringify([now.ids, now.parents]), names = fresh, same = structure === sent;
    sent = structure;
    fresh = [];
    return JSON.stringify({ frames, names, boxes: now.boxes, ...(same ? {} : { ids: now.ids, parents: now.parents }) });
  };
}

/** Opens the page in `font`, and answers the reader of its boxes (sweep). */
async function open(browser, font) {
  const context = await browser.newContext({ baseURL: base, viewport: { width: first, height } });
  if (font.folder) await drawInTestFonts(context, readTestFonts(font.folder));
  await keepAll(context, { [keys.CONSENT_KEY]: DECLINED, [keys.ENGINE_KEY]: OFF });
  const page = await context.newPage(), errors = [], state = STATES[name] ?? plain(name);
  page.on("pageerror", e => errors.push(String(e).split("\n")[0]));
  const started = Date.now();
  await state.open(page);
  await state.check(page);
  // Each font of the page, also one that only some widths use: a font that comes in the middle would move the boxes
  const loaded = await page.evaluate(async family => {
    await Promise.allSettled([...document.fonts].map(f => f.load()));
    await document.fonts.ready;
    return [...document.fonts].filter(f => f.family.includes(family)).map(f => f.status);
  }, TEST_FONT);
  if (font.folder && !(loaded.length && loaded.every(status => status === "loaded"))) throw new Error(`the page did not take ${font.name}`);
  await page.evaluate(install);
  // What the page still brings after its state is there (a list's rows, a stored setting) ends before the first width
  let before = "";
  await expect.poll(async () => {
    const now = JSON.stringify(JSON.parse(await page.evaluate(w => window.boxesAt(w), first)).boxes);
    const still = now === before;
    before = now;
    return still;
  }, { message: "the page stands still", intervals: [500], timeout: 60_000 }).toBe(true);
  const address = page.url(), opening = Date.now() - started;

  /** Reads the page at each of `widths`, in their order, as soon as it stands still there. At those in `twice` it looks
   *  again `wait` ms later: `late` has the element with the largest change for each such width where a box changed. */
  async function sweep({ widths, twice, wait }) {
    await page.evaluate(install); // the numbers start again with each sweep
    const names = [], looks = [], frames = [], late = [], began = Date.now();
    let shape;
    const look = async width => {
      const { ids, parents, boxes, ...now } = JSON.parse(await page.evaluate(w => window.boxesAt(w), width));
      names.push(...now.names);
      frames.push(now.frames);
      if (ids) shape = { ids, parents };
      return { ...shape, boxes };
    };
    for (const width of widths) {
      // `look` waits for the width itself
      const [now] = await Promise.all([look(width), page.setViewportSize({ width, height })]);
      looks.push(now);
      if (!twice.includes(width)) continue;
      await page.waitForTimeout(wait);
      const [change] = comparePages([width], { names, looks: [now] }, { names, looks: [await look(width)] }).begins;
      if (change) late.push(change);
    }
    if (page.url() !== address) throw new Error(`the page went from ${address} to ${page.url()} during the sweep`);
    await state.check(page);
    return { names, looks, frames, late, errors, opening, time: Date.now() - began };
  }
  return sweep;
}

const each = (list, work) => Promise.all(list.map((item, i) => work(item).catch(e => {
  throw new Error(`in ${fonts[i].name}: ${e.message}`, { cause: e });
})));
let sweeps;
parentPort.on("message", async asked => {
  try {
    if (!sweeps) {
      const browser = await chromium.connect(endpoint);
      sweeps = await each(fonts, font => open(browser, font));
    }
    parentPort.postMessage({ pages: await each(sweeps, sweep => sweep(asked)) });
  } catch (e) {
    parentPort.postMessage({ failed: String(e.message ?? e) });
  }
});
