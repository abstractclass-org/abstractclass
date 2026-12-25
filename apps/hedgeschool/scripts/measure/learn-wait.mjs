// The wait for a verdict in "learning from mistakes" (docs/design/35-learning-from-mistakes.md, item 4), in a real
// browser on the CPU: a player's tries at made-up mistakes of the tests' games, each played on the board by clicks, with
// the time from the last click to the verdict. And how often the page refuses a right turn, by a reference that does
// not come from the page's search: far deeper searches of the mistake's start and of the position after the try, in
// Node (SITES, `reference`: the visits). Run it in apps/hedgeschool:
//
//   node scripts/measure/learn-wait.mjs plan [--site cyanotype]
//   node scripts/measure/learn-wait.mjs run --out F [--site cyanotype] [--workers 1] [--scene ready|soon|idle] [--minutes 4]
//     [--each 2] [--game NAME] [--tries N] [--build DIR] [--port 4202]
//   node scripts/measure/learn-wait.mjs reference --out F --tries-of R [--site cyanotype] [--part 0/2] [--minutes 4]
//   node scripts/measure/learn-wait.mjs summary --out F [--site cyanotype]
//
// Before a run or a reference, in the site's own folder: `npm run engine` (the engine and the networks, the one that the
// games' files name too), then `npm run build`. The run serves that build itself, or the folder of --build.
// A run on Cyanotype needs CYANOTYPE_BASE_URL=http://127.0.0.1:4203, which the tests' helpers read as they load. Its port
// is the port of the run. `plan` lists the tries, and needs no build. --game and --tries play one game, or N tries.
// A site has its own file F, and two commands that run at the same time each have their own file and port: `summary`
// takes several files, with commas between them.
// Each run adds its results to the file F, a line each, stops after its minutes and goes on from there the next time.
// `summary` reads the value before each mistake from the tests' games, and not from F. So read an old F with the commit
// that made it, or with one whose tests' games are the same.
// Without --workers the page has its default number. The scenes:
// - ready: no other search runs when the player plays, and the engine's workers have started;
// - soon: the review file lacks the searches that confirm a Great, and the player plays as soon as the mode opens. The
//   mistakes are the game's own;
// - idle: the player plays after the pool ended its idle workers (pool.ts, IDLE_RELEASE_MS).
//
// The mistakes of "ready" and "idle" are made: the game's own turn gets a lower win chance than the review found, so that
// more of the game's turns are mistakes. The start's stored analysis, from which the page judges a try, stays the
// engine's own.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { LABEL_VISITS, readAnalysisKey } from "../../../../packages/analysis/src/cache.ts";
import { GOOD_WIN } from "../../../../packages/analysis/src/labels.ts";
import { SECOND_LOOK_SECONDS, lookDue } from "../../../../packages/analysis/src/learn.ts";
import { moverWin } from "../../../../packages/analysis/src/model.ts";
import { nodeEngine, searchToEnd } from "../../../../packages/engine/src/node-engine.mjs";
import config from "../../playwright.config.ts";
import { edgeName } from "../../src/lib/engine/notation.ts";
import { ENGINE_KEY } from "../../src/lib/keys.ts";
import { parseRecord } from "../../src/lib/game/record.ts";
import { board, button, card, openLearn, playEdges, text } from "../../tests/learn-review.ts";
import { openReviewFile } from "../../tests/review-file.ts";
import { launch, machineLoad, preview, searchesEnded, watchSweep } from "./speed.mjs";

const SIDES = ["Blue", "Red"], DEPTH = 512; // the review's depth Lite (settings.ts), which the tests' games have
const LOSS = GOOD_WIN; // a turn that loses more is an Inaccuracy or worse (labels.ts, classify): the page refuses it
const FAR = 0.15; // 3 times LOSS: the reference leaves out a refused try that lost more than this by the page's whole search

/** Each site: its port, its games, a game's review file (`read`), and how a player opens it and plays a turn. `network`
 *  is the network of the games' stored results, with which the page searches them. `reference`: the visits of the
 *  reference's searches. `starts`: the most mistakes to make for one side of a game. `bands`: the losses by the start's
 *  stored candidates from which the tries come, each with its number of tries for a mistake: most tries are near the
 *  line between a right turn and a wrong one. `speeds`: design 35's, in visits a second (item 4's table). */
const SITES = {
  hedgeschool: async () => ({
    root: ".", port: Number(option("port", 4202)), engineKey: ENGINE_KEY, reference: 4096, starts: Infinity,
    network: JSON.parse(readFileSync("tests/fixtures/hedgefund-review.json", "utf8")).review.network,
    bands: [[-1, 0.03, 2], [0.03, 0.08, 2], [0.08, 0.3, 1]],
    speeds: { "Lite, desktop": 76, "Lite, fast laptop": 66, "Lite, slow device": 26, "the larger network's speed, fast laptop": 22 },
    games: ["hedgefund", "book-trap", "book-never", "book-left", "book-turn-label", "twin-turn"],
    read: game => {
      const file = JSON.parse(readFileSync(`tests/fixtures/${game}-review.json`, "utf8"));
      return { file, moves: parseRecord(file.record).moves };
    },
    moveName: edgeName,
    open: (page, file) => openReviewFile(page, file, { consent: { games: "denied" } }),
    /** An edge starts at one of the player's own points, and its name does not say which end that is. */
    play: async (page, turn) => {
      for (const edge of turn) {
        const [a, b] = edge.split("-"), hit = point => board(page).locator(`circle.hit[aria-label='${point}']`);
        await hit(a).or(hit(b)).first().waitFor();
        await playEdges(page, [await hit(a).count() ? edge : `${b}-${a}`]);
      }
    },
  }),
  cyanotype: async () => {
    const { hostname, port } = new URL(process.env.CYANOTYPE_BASE_URL ?? "http://unset");
    if (command === "run" && !(hostname === "127.0.0.1" && port)) throw new Error("set CYANOTYPE_BASE_URL=http://127.0.0.1:4203");
    const [{ OTHER_STORED, STORED, chooseReviewFile, readStored, testRecord }, { playMoves }, { declineGames }, notation, record, site] = await Promise.all([
      import("../../tests/cyanotype-review.ts"), import("../../tests/cyanotype-learn-review.ts"), import("../../tests/cyanotype-consent.ts"),
      import("../../../cyanotype/src/lib/game/notation.ts"), import("../../../cyanotype/src/lib/game/record.ts"), import("../../../cyanotype/src/lib/site.ts")]);
    const whole = OTHER_STORED.filter(o => o.turns === Infinity && !o.file.includes("twin"));
    return {
      root: "../cyanotype", port: Number(port), engineKey: site.ENGINE_KEY, network: readStored(STORED).network, reference: 2048, starts: 2,
      bands: [[-1, 0.03, 1], [0.03, 0.08, 1], [0.08, 0.3, 1]],
      speeds: { "desktop, one worker": 16, "desktop, four workers at work": 10, "slow device": 8.5 },
      games: whole.map(o => o.file),
      read: game => {
        const text = testRecord(Infinity, whole.find(o => o.file === game).game);
        const file = { ...JSON.parse(readFileSync(STORED, "utf8")), record: text, analyses: readStored(game).analyses };
        return { file, moves: record.parseRecord(text).moves };
      },
      moveName: notation.moveName,
      open: async (page, file) => { await declineGames(page.context()); await chooseReviewFile(page, file); },
      play: playMoves,
    };
  },
};

const [command, ...rest] = process.argv.slice(2);
const option = (name, or) => { const k = rest.indexOf(`--${name}`); return k < 0 ? or : rest[k + 1]; };
const out = option("out"), until = performance.now() + 60_000 * Number(option("minutes", 4));
const SITE = await SITES[option("site", "hedgeschool")]();
const late = () => performance.now() > until;
const saved = (files = out ?? "") => files.split(",").filter(existsSync)
  .flatMap(file => readFileSync(file, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)));
const save = row => appendFileSync(out, JSON.stringify(row) + "\n");

/** The mover's win chance, from Blue's. */
const own = (side, blueWin) => moverWin(blueWin, side);
const sameTurn = (a, b) => [...a].sort().join() === [...b].sort().join();

/** A game of the tests, from one side: its review file, its moves, the stored analysis after `n` of them (`at`), and
 *  the tries at a mistake that starts there (`tries`): turns of the engine's stored candidates, in SITE.bands, without the
 *  best turn, the game's turn and a turn whose result the file has. */
function sideOf(game, side) {
  const { file, moves } = SITE.read(game), stored = new Map(), known = new Set();
  for (const [key, a] of file.analyses) { // a position can also have a short search, for its map alone
    const { moves: path, visits } = readAnalysisKey(key);
    known.add(path);
    if (a.candidates && visits >= DEPTH) stored.set(path, a);
  }
  const at = n => stored.get(moves.slice(0, n).join(" "));
  const turnsAt = n => (at(n)?.candidates ?? []).filter(c => c.line?.length >= 2)
    .map(c => ({ turn: c.line.slice(0, 2).map(SITE.moveName), loss: own(side, at(n).candidates[0].blueWin) - own(side, c.blueWin) }));
  const bestTurn = n => turnsAt(n)[0]?.turn;
  const tries = n => {
    const taken = [bestTurn(n), moves.slice(n, n + 2)], found = [];
    for (const [from, to, count] of SITE.bands) {
      let left = count;
      for (const { turn, loss } of turnsAt(n)) {
        if (!left || loss <= from || loss > to || taken.some(t => sameTurn(t, turn)) || known.has([...moves.slice(0, n), ...turn].join(" "))) continue;
        taken.push(turn);
        found.push(turn);
        left--;
      }
    }
    return found;
  };
  const lossOf = (n, turn) => turnsAt(n).find(t => sameTurn(t.turn, turn))?.loss;
  return { game, side, name: SIDES[side], file, moves, at, bestTurn, tries, lossOf };
}
/** A row's game from its side, in the plan's `groups`. */
const groupOf = (groups, r) => groups.find(g => g.game === r.game && g.side === r.side);
/** The moves to a mistake's start and to the position after a try there, each as one text: a reference's `moves`. */
const positions = ({ moves }, n, turn) => [moves.slice(0, n), [...moves.slice(0, n), ...turn]].map(m => m.join(" "));

/** The games from each side, with their mistakes to make (`starts`): the starts of the side's turns that are not the
 *  engine's best, where its win chance is from 0.15 to 0.9, so that a turn can lose enough. A start that two games
 *  share counts once. */
function plan() {
  const seen = new Set();
  return SITE.games.flatMap(game => [0, 1].map(side => {
    const group = sideOf(game, side), { moves, at, bestTurn, tries } = group, starts = [];
    for (let n = side ? 1 : 3; n + 2 <= moves.length; n += 4) {
      const key = moves.slice(0, n).join(" "), win = at(n) && own(side, at(n).blueWin);
      if (win === undefined || !at(n + 2) || win < 0.15 || win > 0.9 || seen.has(key)) continue;
      if (!bestTurn(n) || sameTurn(bestTurn(n), moves.slice(n, n + 2)) || !tries(n).length) continue;
      seen.add(key);
      starts.push({ n, win, tries: tries(n) });
    }
    // The most that the site takes, spread over the game
    const some = starts.length <= SITE.starts ? starts
      : Array.from({ length: SITE.starts }, (_, k) => starts[Math.floor((k + 0.5) * starts.length / SITE.starts)]);
    return { ...group, starts: some };
  }));
}

/** The review file with a side's turns made mistakes: the position after each has a win chance 0.25 lower than its
 *  start's, but at least 0.01. The other results stay. */
function made({ file, moves, side, starts }) {
  const wins = new Map(starts.map(({ n, win }) => [moves.slice(0, n + 2).join(" "), own(side, Math.max(0.01, win - 0.25))]));
  const analyses = file.analyses.map(([key, a]) => {
    const win = wins.get(readAnalysisKey(key).moves);
    return [key, win === undefined ? a : { ...a, blueWin: win }];
  });
  return { ...file, analyses };
}
/** The review file with its game's positions only: it lacks the searches that confirm a Great. */
const unconfirmed = ({ file, moves }) => ({ ...file, analyses: file.analyses.filter(([key]) => {
  const names = readAnalysisKey(key).moves.split(" ").filter(Boolean);
  return names.every((m, k) => m === moves[k]);
}) });

/** An init script: the card's steps and the player's last click, with their times. */
function watchCard() {
  const steps = (window.__steps = []);
  addEventListener("click", e => { window.__click = e.timeStamp; }, true);
  new MutationObserver(() => {
    const step = document.querySelector("[data-learn]")?.getAttribute("data-learn") ?? null;
    if (step !== (steps.at(-1)?.step ?? null)) steps.push({ step, at: performance.now() });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-learn"] });
}

const DONE = ["accepted", "refused", "best", "game", "off"];
/** Plays one try and gives its times, from the last click, in milliseconds. */
async function playTry(page, turn, side) {
  const before = await page.evaluate(() => window.__steps.length);
  await SITE.play(page, turn, side);
  await page.waitForFunction(([from, done]) => window.__steps.slice(from).some(s => done.includes(s.step)), [before, DONE], { timeout: 240_000, polling: 50 });
  // The page stops the search at its verdict, and the slice that runs then still ends. So a try accepted at the first look
  // has no values up to DEPTH, and its verdict at a faster speed is not known
  await page.waitForTimeout(300);
  await page.waitForFunction(names => window.__searches.every(s => s.ended !== undefined || s.sent < window.__click
    || !names.every(n => s.moves.split(" ").slice(-2).includes(n))), turn, { timeout: 60_000 });
  return page.evaluate(([from, done, names]) => {
    const click = window.__click, steps = window.__steps.slice(from).filter(s => s.at >= click);
    const end = steps.find(s => done.includes(s.step)), waiting = steps.find(s => s.step === "waiting");
    const after = waiting && steps[steps.indexOf(waiting) + 1];
    const ours = s => s.sent >= click && names.every(n => s.moves.split(" ").slice(-2).includes(n));
    const all = window.__searches, mine = all.filter(s => ours(s) && s.sent < end.at);
    const others = all.filter(s => !ours(s) && s.sent < end.at && (s.ended ?? Infinity) > click);
    return {
      verdict: end.step, wait: end.at - click, waiting: waiting ? (after?.at ?? end.at) - waiting.at : 0,
      deeper: steps.some(s => s.step === "deeper"),
      searches: mine.map(s => ({ queued: s.sent - click, ms: s.ms, visits: s.searched, slice: s.slice, slices: s.slices, values: s.values })),
      visitsAtVerdict: Math.max(0, ...mine.flatMap(s => s.values.filter((_, k) => s.sent + (s.slices[k] ?? s.ms) <= end.at + 5).map(([v]) => v))),
      others: others.length, othersVisits: others.map(s => s.visits),
      live: window.__workers.filter(w => w.ended === undefined).length,
    };
  }, [before, DONE, turn]);
}

/** In "soon": the searches that the page still ran when the mode opened, but for the try's own. Waits until they end, for
 *  3 minutes at most. `seconds`: from the mode's opening to the last one's end, the time in which a try can meet them. */
async function confirmations(page, turn) {
  const quiet = () => {
    const ends = window.__searches.map(s => s.ended);
    return ends.every(e => e !== undefined) && performance.now() - Math.max(...ends) > 1500;
  };
  const ended = await page.waitForFunction(quiet, null, { timeout: 180_000, polling: 250 }).then(() => true, () => false);
  return page.evaluate(([ended, turn]) => {
    const opened = window.__steps[0].at;
    const isTry = s => s.sent >= window.__click && turn.every(e => s.moves.split(" ").slice(-2).includes(e));
    const others = window.__searches.filter(s => !isTry(s) && (s.ended ?? Infinity) > opened);
    return { ended, count: others.length, seconds: (Math.max(opened, ...others.map(s => s.ended ?? performance.now())) - opened) / 1000 };
  }, [ended, turn]);
}

const step = page => card(page).getAttribute("data-learn");
/** The start of the mistake on the card, by its edges, or null at the summary. */
async function startOf(page) {
  if (["end", "none"].includes(await step(page))) return null;
  const turn = /played (\d+)\./.exec(await text(page).textContent());
  return turn ? 2 * Number(turn[1]) - 3 : null;
}

async function run() {
  const scene = option("scene", "ready"), workers = option("workers", "default"), only = option("game"), most = Number(option("tries", Infinity));
  const each = Number(option("each", 1)); // the tries for each side of a game in "soon" and "idle"
  const key = r => [r.scene, r.workers, r.game, r.side, r.n, r.turn.join("+")].join("|");
  const done = new Set(saved().filter(r => r.kind === "try").map(key)), slice = new Date().toISOString();
  const launchOptions = config.projects.find(p => p.name === "chromium").use.launchOptions;
  const site = await preview(option("build", join(SITE.root, "build")), SITE.port), browser = await launch(launchOptions);
  let played = 0;
  try {
    save({ kind: "slice", slice, scene, workers, load: machineLoad() });
    for (const group of plan().flatMap(g => Array(scene === "ready" ? 1 : each).fill(g))) {
      const { game, side, name, moves } = group;
      if (late() || played >= most) break;
      if (only && game !== only) continue;
      const row = (n, turn) => ({ kind: "try", slice, scene, workers, game, side, n, turn });
      const left = new Map(group.starts.map(({ n, tries }) => [n, tries.filter(turn => !done.has(key(row(n, turn))))]).filter(([, t]) => t.length));
      // In "soon" the confirmations run once for a page, and in "idle" each try waits a minute: one try for a page
      if (scene !== "ready" && [...done].filter(k => k.startsWith(`${scene}|${workers}|${game}|${side}|`)).length >= each) continue;
      const unplayed = n => (n < 1 ? undefined : group.tries(n).find(turn => !done.has(key(row(n, turn)))));
      if (!left.size && scene !== "soon") continue;
      const context = await browser.newContext({ baseURL: site.url, viewport: { width: 1376, height: 952 } });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        const settings = JSON.stringify({ on: true, gpu: "off", ...(workers === "default" ? {} : { workers: Number(workers) }) });
        await page.addInitScript(watchSweep, settings); // it keeps Hedge School's settings
        await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [SITE.engineKey, settings]);
        await page.addInitScript(watchCard);
        const file = scene === "soon" ? unconfirmed(group) : made(group);
        await SITE.open(page, { name: "game.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
        const learn = page.getByRole("button", { name: `Learn from ${name}'s mistakes` });
        await learn.waitFor();
        if (/\(0\)/.test(await learn.textContent())) { if (scene === "soon") continue; throw new Error(`${game}, ${name}: no mistakes`); }
        if (scene !== "soon") { await page.waitForTimeout(1500); await searchesEnded(page, 600_000); }
        await openLearn(page, name);
        const title = await page.title(), gpu = await page.evaluate(async () => (navigator.gpu ? !!(await navigator.gpu.requestAdapter()) : false));
        for (let missing = 0; (left.size || scene === "soon") && missing < 2 && !late() && played < most;) {
          const n = await startOf(page);
          if (n === null) { missing++; await button(page, "Close").click(); await openLearn(page, name); continue; }
          // The game's own mistakes ("soon") can start at a place that the plan leaves out. The first turn has one edge
          const turn = scene === "soon" ? unplayed(n) : left.get(n)?.shift();
          if (!turn) {
            const next = ["accepted", "best"].includes(await step(page)) ? "Next mistake" : "Skip";
            await button(page, next).or(button(page, "Finish")).first().click();
            continue;
          }
          if (!left.get(n)?.length) left.delete(n);
          if (scene === "idle") await page.waitForFunction(() => window.__workers.filter(w => w.ended === undefined).length <= 1, null, { timeout: 120_000 });
          const result = await playTry(page, turn, side).catch(async e => { // a run goes on from here the next time
            const state = await page.evaluate(() => ({ card: document.querySelector("[data-learn]")?.innerText, steps: window.__steps,
              hits: [...document.querySelectorAll("circle.hit")].map(c => c.getAttribute("aria-label")).join(" ") }));
            save({ ...row(n, turn), kind: "fault", slice, error: e.message.split("\n")[0], ...state, at: new Date().toISOString() });
            throw e;
          }), record = { ...row(n, turn), ...result, title, gpu, at: new Date().toISOString() };
          if (scene === "soon") record.confirmations = await confirmations(page, turn);
          save(record);
          done.add(key(record));
          played++;
          missing = 0;
          const speeds = result.searches.map(s => `${s.visits} visits at ${(1000 * s.visits / s.ms).toFixed(0)}/s`);
          console.log(`${game} ${name} ${n} ${turn.join(" ")}: ${result.verdict} in ${(result.wait / 1000).toFixed(1)} s, ${speeds}`);
          if (scene !== "ready") break;
          if (result.verdict === "off") throw new Error("the engine is off");
          if (["accepted", "best"].includes(result.verdict)) await button(page, "Next mistake").or(button(page, "Finish")).first().click();
        }
      } finally { await context.close(); }
    }
    save({ kind: "sliceEnd", slice, load: machineLoad() });
  } finally { await browser.close(); await site.stop(); }
  console.log(`played ${played} in this slice; ${late() || played >= most ? "more can be left" : "nothing is left"}`);
}

/** Is it a try that no deeper search needs to judge: refused, with a loss of more than FAR at the end of its search? */
const farOff = (r, startWin) => r.verdict === "refused" && r.searches.length === 1 && r.searches[0].visits >= DEPTH
  && startWin - own(r.side, r.searches[0].values.at(-1)[1]) > FAR;

/** The reference: the start and the position after each try of the runs in `--tries-of`, but for those that are far off,
 *  and after each try of the plan that is not played yet and near the line (its last band is not), searched far deeper,
 *  in Node on the CPU with the page's network. */
async function reference() {
  if (!option("tries-of")) throw new Error("--tries-of: the file of the runs' tries");
  const [part, parts] = option("part", "0/1").split("/").map(Number);
  const done = new Set(saved().filter(r => r.kind === "reference").map(r => r.moves));
  const tries = saved(option("tries-of")).filter(r => r.kind === "try"), groups = plan();
  const isPlayed = (g, n, turn) => tries.some(r => r.game === g.game && r.side === g.side && r.n === n && sameTurn(r.turn, turn));
  const played = tries.flatMap(r => {
    const group = groupOf(groups, r);
    return farOff(r, own(r.side, group.at(r.n).blueWin)) ? [] : positions(group, r.n, r.turn);
  });
  const near = groups.flatMap(g => g.starts.flatMap(({ n, tries }) => tries
    .filter(t => !isPlayed(g, n, t) && g.lossOf(n, t) <= SITE.bands.at(-1)[0]).flatMap(t => positions(g, n, t))));
  const paths = [...new Set([...played, ...near])];
  const { call } = await nodeEngine(resolve(SITE.root), { network: SITE.network });
  let count = 0;
  // A position keeps its part when later tries make the list longer
  const partOf = moves => [...moves].reduce((h, c) => (31 * h + c.charCodeAt(0)) >>> 0, 7) % parts;
  for (const moves of paths) {
    if (partOf(moves) !== part || done.has(moves)) continue;
    if (late()) break;
    const began = performance.now(), { rootInfo } = searchToEnd(call, { moves: moves.split(" "), maxVisits: SITE.reference });
    save({ kind: "reference", moves, visits: rootInfo.visits, blueWin: rootInfo.winrate, ms: performance.now() - began });
    count++;
  }
  console.log(`searched ${count} of ${paths.length} positions; ${late() ? "more can be left" : "nothing is left"}`);
}

/** The verdict on a try whose search goes on to DEPTH at `speed` visits a second: the page's rule (learn.ts, judgeTry), on
 *  the search's own win chances after each slice (`values`), from the mover's side. */
function verdictAt(values, start, side, secondsAt, limit = LOSS) {
  let looked = false;
  for (const [k, [visits, blueWin]] of values.entries()) {
    const seconds = secondsAt(visits, k), last = visits >= DEPTH || (seconds >= SECOND_LOOK_SECONDS && visits >= LABEL_VISITS);
    if (!last && (visits < LABEL_VISITS || !lookDue(seconds, looked))) continue;
    if (start - own(side, blueWin) <= limit) return { verdict: "accepted", seconds };
    if (last) return { verdict: "refused", seconds };
    looked = true;
  }
  return null;
}
/** Wilson's 95% interval for `k` of `n`, in percent. */
function wilson(k, n) {
  const z = 1.96, p = k / n, d = 1 + z * z / n, mid = (p + z * z / (2 * n)) / d, half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [100 * (mid - half), 100 * (mid + half)];
}
function quantile(xs, q) {
  const s = [...xs].sort((a, b) => a - b), k = q * (s.length - 1), i = Math.floor(k);
  return s[i] + (k - i) * ((s[i + 1] ?? s[i]) - s[i]);
}
/** The median, the quartiles and the slowest. */
function spread(xs, digits = 1) {
  if (!xs.length) return "none";
  const [median, low, high, most] = [0.5, 0.25, 0.75, 1].map(q => quantile(xs, q).toFixed(digits));
  return `${median} (${low} to ${high}) slowest ${most}`;
}
function summary() {
  const rows = saved(), tries = rows.filter(r => r.kind === "try"), slices = rows.filter(r => r.kind === "slice");
  const groups = plan(), startWin = r => own(r.side, groupOf(groups, r).at(r.n).blueWin);
  const rule = (r, secondsAt, limit) => verdictAt(r.searches[0].values, startWin(r), r.side, secondsAt, limit);
  const speedOf = rs => {
    const ss = rs.flatMap(r => r.searches).filter(s => s.ms), sum = key => ss.reduce((a, s) => a + s[key], 0);
    return 1000 * sum("visits") / sum("ms");
  };
  for (const f of rows.filter(r => r.kind === "fault")) console.log(`Fault: ${f.game} ${f.n} ${f.turn}, ${f.error}: ${f.card}`);
  console.log("Slices: speed of the tries' searches, in visits a second");
  for (const { slice, scene, workers, load } of slices) {
    const played = tries.filter(r => r.slice === slice);
    if (played.length) console.log(`  ${slice} ${scene}, workers ${workers}: ${speedOf(played).toFixed(0)}/s, ${played.length} tries, `
      + `${played[0].live} live workers with the rules'; WSL load ${load?.load}, jobs ${load?.jobs?.join("; ")}`);
  }
  console.log("Waits from the last click, in seconds: median (quartiles) slowest");
  for (const id of new Set(tries.map(r => `${r.scene}, workers ${r.workers}`))) {
    const played = tries.filter(r => `${r.scene}, workers ${r.workers}` === id), searched = played.filter(r => r.searches.length);
    for (const verdict of new Set(played.map(r => r.verdict))) {
      const of = played.filter(r => r.verdict === verdict), waited = of.filter(r => r.waiting > 100);
      console.log(`  ${id}, ${verdict}: ${of.length} tries, ${spread(of.map(r => r.wait / 1000))}; visits at the verdict `
        + `${spread(of.map(r => r.visitsAtVerdict), 0)}; ${speedOf(of).toFixed(0)}/s; "deeper" ${of.filter(r => r.deeper).length}`);
      console.log(`    "Waiting for the engine" over 0.1 s: ${waited.length} of ${of.length}, `
        + `${spread(waited.map(r => r.waiting / 1000))}; every try's: ${spread(of.map(r => r.waiting / 1000), 2)}`);
    }
    console.log(`  ${id}, all ${searched.length} tries that needed a search: "Waiting for the engine" ${spread(searched.map(r => r.waiting / 1000), 2)}; `
      + `${searched.filter(r => r.searches[0].visits < DEPTH).length} searches stopped before ${DEPTH} visits`);
    const sweeps = played.filter(r => r.confirmations?.ended).map(r => r.confirmations);
    if (sweeps.length) console.log(`    the confirmations: ${spread(sweeps.map(c => c.count), 0)} searches, which end ${
      spread(sweeps.map(c => c.seconds))} s after the mode opens`);
  }
  const whole = tries.filter(r => r.searches.length === 1 && r.searches[0].values.length);
  // The verdict of the page's rule on a search's own values, at the times when they came
  const replay = (r, limit) => rule(r, (_, k) => (r.searches[0].slices[k] ?? r.searches[0].ms) / 1000, limit)?.verdict;
  const wrong = whole.filter(r => replay(r) !== r.verdict);
  console.log(`The rule, on each search's own values at their own times, gives the page's verdict in ${whole.length - wrong.length} of ${whole.length}`);
  const deep = new Map(rows.filter(r => r.kind === "reference").map(r => [r.moves, r]));
  // A try played more than once counts once, by its first run, also where two games share its start
  const path = r => positions(groupOf(groups, r), r.n, r.turn)[1];
  // Its search to DEPTH, where one of its runs has one: a search of the same visits gives the same values (below, "searched twice")
  const full = new Map(whole.filter(r => r.searches[0].visits >= DEPTH).map(r => [path(r), r]));
  const each = [...new Map([...whole].reverse().map(r => [path(r), r])).values()], far = each.filter(r => farOff(r, startWin(r)));
  const judged = each.flatMap(r => {
    const [a, b] = positions(groupOf(groups, r), r.n, r.turn).map(p => deep.get(p));
    if (!a || !b) return [];
    const start = own(r.side, a.blueWin), after = own(r.side, b.blueWin), pageAfter = own(r.side, r.searches[0].values.at(-1)[1]);
    // `off`: how much more the page's search finds lost than the reference, by the start's value and by the try's
    return [{ ...r, loss: start - after, pageLoss: startWin(r) - pageAfter, off: [startWin(r) - start, after - pageAfter] }];
  });
  const right = judged.filter(r => r.loss <= LOSS), bad = judged.filter(r => r.loss > LOSS);
  const share = (k, n) => `${k} of ${n} (${wilson(k, n).map(x => x.toFixed(0)).join(" to ")}%)`;
  console.log(`Left out of the reference: ${far.length} refused tries, which lost more than ${FAR} by the page's own search`);
  console.log(`Reference: ${judged.length} tries, ${right.length} right (loss of at most ${LOSS}), ${bad.length} wrong`);
  if (right.length && bad.length) {
    const refused = right.filter(r => r.verdict === "refused"), accepted = bad.filter(r => r.verdict === "accepted");
    console.log(`  the page refused ${share(refused.length, right.length)} right turns, and accepted ${share(accepted.length, bad.length)} wrong ones`);
    console.log("  the refused right turns' losses, by the page's whole search and by the reference, and the difference from the start's value and the try's:");
    for (const r of refused) console.log(`    ${r.game} ${SIDES[r.side]} ${r.n} ${r.turn.join(" ")}: ${[r.pageLoss, r.loss, ...r.off].map(x => x.toFixed(3)).join(" ")}`);
    const ends = kind => spread(judged.map(kind), 3), toDepth = judged.filter(r => r.searches[0].visits >= DEPTH);
    const size = (kind, of = judged) => Math.sqrt(of.reduce((t, r) => t + kind(r) ** 2, 0) / of.length).toFixed(3);
    console.log(`  the page's loss less the reference's: ${ends(r => r.pageLoss - r.loss)}; from the start ${ends(r => r.off[0])}, from the try ${ends(r => r.off[1])}; `
      + `root mean square ${size(r => r.pageLoss - r.loss)}, from the start ${size(r => r.off[0])}, from the try ${size(r => r.off[1])}, `
      + `and ${size(r => r.pageLoss - r.loss, toDepth)} for the ${toDepth.length} searches to ${DEPTH} visits`);
    const pairs = [...Map.groupBy(whole.filter(r => r.searches[0].visits >= DEPTH), path).values()].filter(g => g.length > 1)
      .map(g => g[0].searches[0].values.at(-1)[1] - g[1].searches[0].values.at(-1)[1]);
    if (pairs.length) console.log(`  the same try searched twice to ${DEPTH} visits: ${pairs.length} pairs, the largest difference ${Math.max(...pairs.map(Math.abs)).toFixed(4)}`);
    console.log(`  with a margin on the limit of ${LOSS}: right turns refused, wrong turns accepted, and the losses by the reference of the wrong ones that it adds`);
    for (const margin of [0, 0.005, 0.01, 0.015, 0.02, 0.03]) {
      const takes = r => replay(r, LOSS + margin) === "accepted";
      const added = bad.filter(r => takes(r) && !(replay(r) === "accepted")).map(r => r.loss.toFixed(3));
      console.log(`    ${margin}: ${share(right.filter(r => !takes(r)).length, right.length)}, ${share(bad.filter(takes).length, bad.length)}; ${added.join(" ") || "none"}`);
    }
    const clear = right.filter(r => r.loss <= LOSS / 2);
    console.log(`  of the right turns that lose at most ${LOSS / 2}: refused ${share(clear.filter(r => r.verdict === "refused").length, clear.length)}`);
  }
  const refusedAtDepth = [...full.values()].filter(r => rule(r, () => 0).verdict === "refused");
  const passAt = visits => refusedAtDepth.filter(r => startWin(r) - own(r.side, r.searches[0].values.find(([v]) => v >= visits)[1]) <= LOSS).length;
  console.log(`Of ${refusedAtDepth.length} tries with a no at ${DEPTH} visits, a first look accepts ${[256, 288, 320].map(v => `${passAt(v)} at ${v} visits`).join(", ")}`);
  console.log("At design 35's speeds, by the same searches (no wait for a worker):");
  for (const [device, speed] of Object.entries(SITE.speeds)) {
    const at = tries => tries.map(r => rule(full.get(path(r)) ?? r, visits => visits / speed)), of = (tries, kind) => at(tries).filter(v => v?.verdict === kind);
    // Not known: the search stopped before the visits where this speed has its verdict
    const counts = tries => `${of(tries, "refused").length} refused, ${of(tries, "accepted").length} accepted, ${at(tries).filter(v => !v).length} not known`;
    const seconds = kind => spread(of(whole, kind).map(v => v.seconds));
    console.log(`  ${device} (${speed}/s): accepted ${seconds("accepted")}; refused ${seconds("refused")}; of all ${whole.length}: ${counts(whole)}`);
    if (right.length) console.log(`    of ${right.length} right turns: ${counts(right)}; of ${bad.length} wrong ones: ${counts(bad)}`);
  }
}

if (command === "plan") {
  const groups = plan();
  for (const { game, name, starts } of groups) console.log(game, name, starts.length, "starts", starts.reduce((s, x) => s + x.tries.length, 0), "tries");
} else if (command === "run") await run();
else if (command === "reference") await reference();
else if (command === "summary") summary();
else throw new Error("the command: plan, run, reference or summary");
