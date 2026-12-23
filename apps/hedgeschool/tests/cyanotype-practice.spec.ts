// Cyanotype's Practice (its design 33, "Practice against StampDuty"), on its preview (CYANOTYPE_BASE_URL): whole games
// against StampDuty's practice bot, one with each side to start. The player's moves are clicks on the page: a
// blueprint in the hand, then a marked anchor hex on the board, chosen at random, or a cell and a marked new place
// when no blueprint has a legal placement. Each game goes to its end with no page error and no stop. The page checks
// each of the bot's moves against the rules' legal moves, and stops the game when one is not legal. A reload in the
// middle keeps the game: the same moves, and the game goes on. The bot's visits are 32, so that a game takes minutes:
// the bot at 1 and 2 visits has its own test (apps/cyanotype/src/lib/practice/bot.engine.test.ts). The tests skip,
// with a message, when the preview has no practice bot: run `npm run engine` in apps/cyanotype before its build, as the
// Tests workflow does (design 33, "The engine's files"). In CI, they fail instead. A last test keeps a game whose
// network the site does not ship: the page drops it and shows the settings card. A game that another tab keeps while
// the engine loads does not replace the settings card, and a game that another tab ends meanwhile gives way to it. In a
// game, the confirm button of
// Abort and Resign has the blunder's red in both themes. A test with no bot checks the utility itself (`btn-danger`),
// so that it runs without the engine's files too. The last tests start Practice from a position: the Analysis board's
// "Play the bot from here" on a game's position and on a set-up start, a start that no game reaches, and the question
// when a start comes while a game is in progress, which sets the game in progress aside into Your games. The shortest
// game that the bot allows (1 visit, a Resign after its first move) goes into Your games, and to the site
// (/api/practice-games, answered here), and its review opens. The games stored on the site, as Mistak's
// (mistak-practice.spec.ts, "the games stored on the site", and practice-store.ts): after the visitor's Accept on the
// consent banner, a game that ends goes to the site with the browser's number, also when the browser keeps no site data
// (its review then opens from the tab) and after a fault of the store (the end says the fault, then its review opens
// from the tab, and no store_refused goes while the game's practice_end does: check:all's build has a made-up PostHog
// key, posthog.ts). After the visitor's Decline on the banner, a game goes with no number. The Privacy page deletes the
// games sent with the browser's number, and forgets it. While the site has no database, a game waits in the browser.
// The cases that answer the banner have the tag @consent. Run:
// npm run test:layout -- tests/cyanotype-practice.spec.ts, with CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { readFileSync } from "node:fs";
import { boardLink } from "../../cyanotype/src/lib/game/board.ts";
import { STANDARD_START, writePosition } from "../../cyanotype/src/lib/game/position.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { hexKey, parseHex, shift, TOUCHING } from "../../cyanotype/src/lib/board/hex.ts";
import { BROWSER_NUMBER_KEY, CONSENT_KEY, ENGINE_KEY, PRACTICE_CHOICES_KEY, PRACTICE_GAME_KEY, PRACTICE_OUTBOX_KEY }
  from "../../cyanotype/src/lib/site.ts";
import { LITE } from "./cyanotype-review.ts";
import { expectDangerStyle } from "./danger-style.ts";
import { keepBefore } from "./keep-before.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { blockStorage, expectFaultEnd, expectFaultReview, expectTabOnly, expectTabReview, faultWrites }
  from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor } from "./posthog.ts";
import { expectEndNotRefused, practiceStore, siteDeletes, siteStore } from "./practice-store.ts";

const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;
const STATUS = '[data-testid="practice-status"]';
const at = (path: string) => new URL(path, CYANOTYPE).href;

// The visitor's Decline of the practice games' link: the consent banner would cover the page (cyanotype-consent.ts).
// A case that answers the banner itself has the tag @consent.
test.beforeEach(async ({ context }, info) => {
  if (!info.tags.includes("@consent")) await declineGames(context);
});

/** The player's move, as a click on a blueprint, then on one of its marked anchor hexes, at random. A blueprint with
 *  no legal placement gives way to the next. With none, an edit: a cell, then one of its marked new places. */
async function humanMove(page: Page, player: 0 | 1, random: () => number): Promise<string> {
  // Only a dot that a click reaches: not one under the hands' panel, and not one outside the board's view.
  const pick = async (dots: ReturnType<Page["locator"]>) => {
    const reached = (await dots.evaluateAll(els => els.map(el => {
      const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      let svg = (el as SVGElement).ownerSVGElement; // the dot's own drawing: the board, or a hand
      while (svg?.ownerSVGElement) svg = svg.ownerSVGElement;
      return !!at && !!svg && svg.contains(at);
    }))).flatMap((ok, i) => (ok ? [i] : []));
    if (!reached.length) return false;
    const box = (await dots.nth(reached[Math.floor(random() * reached.length)]).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    return true;
  };
  const cell = async (k: number) => {
    const c = page.locator(`svg.hand.p${player} > svg:nth-of-type(${k}) g.cell`).first();
    if (!(await c.count())) return false;
    const box = (await c.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    return true;
  };
  for (let k = 1; k <= 3; k++) if ((await cell(k)) && (await pick(page.locator("g.input circle.dot")))) return "placement";
  for (let k = 1; k <= 3; k++) if ((await cell(k)) && (await pick(page.locator(`svg.hand.p${player} circle.dot`)))) return "edit";
  throw new Error("the player has no legal move on the page");
}

/** Waits for the player's turn or the game's end: the status line's text. */
async function turn(page: Page): Promise<string> {
  await page.waitForFunction(s => /^(Your turn|The game is over|You resigned|StampDuty (cannot continue|has an error|stopped|did not start)|The page has an error)/
    .test(document.querySelector(s)?.textContent ?? ""), STATUS, { timeout: 300_000 });
  return (await page.locator(STATUS).textContent())!;
}

/** The game in progress, kept in this browser. */
const keptGame = (page: Page) => page.evaluate(key =>
  JSON.parse(localStorage.getItem(key) ?? "null") as
    { moves: string[]; start?: string; brought?: number } | null, PRACTICE_GAME_KEY);
const keptMoves = async (page: Page) => (await keptGame(page))?.moves ?? null;
/** The player's clicks, the same for each run (mulberry32). */
const seeded = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const listed = (page: Page) => page.locator(".movelist .mv").allTextContents();
/** The records of the games in the site's store (Your games). */
const storedRecords = (page: Page) => page.evaluate(([name, store]) => new Promise<string[]>((resolve, reject) => {
  const open = indexedDB.open(name);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    if (!open.result.objectStoreNames.contains(store)) { open.result.close(); resolve([]); return; }
    const all = open.result.transaction(store, "readonly").objectStore(store).getAll();
    all.onsuccess = () => { open.result.close(); resolve(all.result.map(g => String((g as { record: string }).record))); };
  };
}), [NAME, STORES.games] as const);

type BotManifest = { artifacts: { kind: string; id: string }[] };
/** The practice bot's network in the preview's engine manifest. */
const modelOf = (manifest: BotManifest) => manifest.artifacts.find(a => a.kind === "model")!.id;

/** The preview's engine manifest. Skips the test when there is no preview, or when it has no practice bot. In CI, a
 *  preview with no practice bot is an error: the Tests workflow builds Cyanotype with its engine's files. */
async function botManifest(page: Page): Promise<BotManifest> {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  const manifest = await page.request.get(new URL("/engine/manifest.json", CYANOTYPE).href).then(r => r.json()).catch(() => null);
  const why = "Cyanotype's preview has no practice bot: run `npm run engine` in apps/cyanotype before its build";
  const bot = manifest?.artifacts?.some((a: { kind: string }) => a.kind === "practice-module");
  if (!bot && process.env.CI) throw new Error(why);
  test.skip(!bot, why);
  return manifest;
}

/** Opens Practice with the card's choices kept: the bot at 32 visits with the preview's network, and `more`. */
async function openWithChoices(page: Page, manifest: BotManifest, more: object = {}) {
  await page.setViewportSize({ width: 1376, height: 952 });
  await keepBefore(page, PRACTICE_CHOICES_KEY,
                   { bot: { network: modelOf(manifest), visits: 32, variety: "low" }, side: "random", name: "", ...more });
  await page.goto(at("/practice"));
}

/** Starts a game against the practice bot at 32 visits, the player on a side. */
async function startGame(page: Page, manifest: BotManifest, side: "Blue" | "Red") {
  await openWithChoices(page, manifest);
  await page.getByRole("button", { name: `Play as ${side}` }).click({ timeout: 60_000 });
}

for (const side of ["Blue", "Red"] as const) {
  test(`a whole game against StampDuty on Cyanotype, the player ${side}`, async ({ page }) => {
    const manifest = await botManifest(page);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(String(e)));
    const random = seeded(side === "Blue" ? 1 : 2); // the same clicks for each run of a side
    await startGame(page, manifest, side);
    const player = side === "Blue" ? 0 : 1;
    let status = await turn(page), reloaded = false, moves = 0;
    while (status.startsWith("Your turn")) {
      if (!reloaded && (await keptMoves(page))!.length >= 40) {
        // A reload keeps the game: the same moves, kept and listed, and the player's turn again.
        const kept = await keptMoves(page), before = await listed(page);
        await page.reload();
        status = await turn(page);
        expect(await keptMoves(page)).toEqual(kept);
        expect(await listed(page)).toEqual(before);
        reloaded = true;
        continue;
      }
      await humanMove(page, player, random);
      moves++;
      status = await turn(page);
    }
    // An ended game is no longer kept: it goes into Your games first, then leaves the game in progress (Hedge School's
    // order)
    await expect.poll(() => keptMoves(page), { timeout: 30_000 }).toBeNull();
    const all = await listed(page);
    const points = await page.locator('[aria-label="Players and scores"] > div > div:first-child strong').allTextContents();
    console.log(`${side}: ${all.length} moves, ${moves} of them the player's; ${status} The cards' points: ${points.join(", ")}.`);
    console.log(`${side}'s moves: ${all.join(" ")}`);
    expect(status, `the game's moves: ${all.join(" ")}`).toMatch(/^The game is over/);
    expect(all.length).toBe(120);
    expect(reloaded).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("a kept game whose network the site does not ship gives way to the settings card", async ({ page }) => {
  await botManifest(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, PRACTICE_GAME_KEY, {
    version: 1, bot: { network: "no-such-network", visits: 32, variety: "low" }, human: 0, name: "", seed: 1,
    moves: ["1@-13,-1"], builds: [], started: new Date().toISOString(),
  });
  await page.goto(at("/practice"));
  await expect(page.getByRole("status").filter({ hasText: "does not have the network of your last game" }))
    .toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Play as Blue" })).toBeEnabled({ timeout: 60_000 });
  expect(await keptMoves(page)).toBeNull();
  expect(errors).toEqual([]);
});

// The shared start (@abstractclass/practice/page.svelte.ts), as on Hedge School's Practice (its practice-start.spec.ts):
// the page resumes a kept game only when it found one as it mounted. The engine's manifest waits until another tab
// has kept a game.
test("a game kept after the page mounts, while the engine loads, does not open: the settings card stays", async ({ page }) => {
  const network = modelOf(await botManifest(page));
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  let keptElsewhere = () => {};
  const kept = new Promise<void>(r => (keptElsewhere = r));
  await page.route("**/engine/manifest.json", async route => { await kept; await route.continue(); });
  await page.goto(at("/practice"));
  const blue = page.getByRole("button", { name: "Play as Blue" });
  await expect(blue).toBeDisabled({ timeout: 60_000 }); // the settings card, before the rules are loaded
  await page.evaluate(({ key, game }) => localStorage.setItem(key, JSON.stringify(game)), { key: PRACTICE_GAME_KEY,
    game: { version: 1, bot: { network, visits: 8, variety: "low" }, human: 0, name: "", seed: 1, moves: [], builds: [],
            started: new Date().toISOString() } });
  keptElsewhere();
  await expect(blue).toBeEnabled({ timeout: 120_000 }); // the rules are loaded, and the card stays
  await expect(page.locator(STATUS)).toHaveCount(0);
  expect(await keptGame(page)).not.toBeNull(); // the other tab's game stays kept
  expect(errors).toEqual([]);
});

// The other way round: the page found a game as it mounted, and another tab ends it while the engine loads. The page
// shows the settings card, not a game that never starts.
test("a game that another tab ends while the engine loads gives way to the settings card", async ({ page }) => {
  const network = modelOf(await botManifest(page));
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, PRACTICE_GAME_KEY, {
    version: 1, bot: { network, visits: 8, variety: "low" }, human: 0, name: "", seed: 1, moves: [], builds: [],
    started: new Date().toISOString(),
  });
  let endedElsewhere = () => {};
  const ended = new Promise<void>(r => (endedElsewhere = r));
  await page.route("**/engine/manifest.json", async route => { await ended; await route.continue(); });
  await page.goto(at("/practice"));
  await expect(page.locator(STATUS)).toBeVisible({ timeout: 60_000 }); // the game found, before the rules are loaded
  await page.evaluate(key => localStorage.removeItem(key), PRACTICE_GAME_KEY);
  endedElsewhere();
  await expect(page.getByRole("button", { name: "Play as Blue" })).toBeEnabled({ timeout: 120_000 });
  await expect(page.locator(STATUS)).toHaveCount(0);
  expect(errors).toEqual([]);
});

// The komi (Hedge School's design 24), from the shared card: a head start for the player or the bot, which the game's
// points count from the first position, and which the kept game keeps as Red's komi.
test("the komi on Cyanotype's card, and a game at it: the player's head start in the points from the start", async ({ page }) => {
  const manifest = await botManifest(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await openWithChoices(page, manifest, { komi: 300 });
  await expect(page.locator("#komi")).toHaveValue("300", { timeout: 60_000 });
  await expect(page.locator("#komi-help")).toContainText("You start 300 points ahead.");
  await expect(page.getByText("StampDuty ahead", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Play as Blue" }).click({ timeout: 60_000 });
  expect(await turn(page)).toMatch(/^Your turn/);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).komi, PRACTICE_GAME_KEY)).toBe(-300);
  // The bot's line: where it runs (the first of its forms that this browser runs), then the komi
  await expect(page.getByText(/, on (the GPU|the CPU workers|one thread)\. You start 300 points ahead\./)).toBeVisible();
  await expect(page.getByLabel("Players and scores").first()).toContainText(/You\s*300\s*points/);
  expect(errors).toEqual([]);
});

test("the confirm button of Abort and Resign has the blunder's red on Cyanotype, in both themes", async ({ page }) => {
  const manifest = await botManifest(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await startGame(page, manifest, "Blue");
  // One game for both: a click on Resign while Abort's step is open opens Resign's step.
  for (const action of ["Abort", "Resign"]) {
    const opener = page.getByRole("button", { name: action, exact: true });
    await expect(opener).toBeEnabled({ timeout: 60_000 });
    await opener.click();
    await expectDangerStyle(page.getByRole("alertdialog", { name: action }).getByRole("button", { name: action, exact: true }));
  }
  expect(errors).toEqual([]);
});

test("btn-danger has the blunder's red in Cyanotype's style, in both themes", async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  await page.goto(new URL("/about", CYANOTYPE).href); // a page with no engine: the site's style is the same
  await page.evaluate(() => document.body.append(Object.assign(document.createElement("button"),
                                                               { className: "btn-danger", textContent: "Resign" })));
  await expectDangerStyle(page.locator("body > button.btn-danger"));
});

// Practice from a position (Hedge School's design 24, item 4): the Analysis board's "Play the bot from here" opens
// Practice at the position on screen. A game's position goes to the bot as its moves from the standard start, and a
// set-up start as its own position, with the moves after it played. The moves brought are the game's start: a
// takeback stops there. A start that no game reaches starts no game, and the card gives the engine's reason. The
// positions are StampDuty's own (the lab's games, apps/cyanotype/src/lib/board/fixtures.json). The board's engine is
// off, and the bot runs on the CPU (LITE: the GPU off).
const fixtures = JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; moves: string[]; position: SitePosition; legal: string[] }[];
const middle = fixtures.find(f => f.name === "A middle game")!; // Red's first move of turn 6, after 9 moves
const MIDDLE = writePosition(middle.position);
/** MIDDLE with a Red cell beside a Blue cell that is not a wall: a placement would have captured one of the two, so no
 *  game reaches it (cyanotype-editor.spec.ts makes the same position). */
const UNREACHED = (() => {
  const cells = middle.position.cells;
  const beside = (hex: string) => TOUCHING.map(d => hexKey(shift([parseHex(hex)], d)[0]));
  const blue = (hex: string) => cells[hex]?.[0] === 0 && cells[hex][1] !== "wall";
  for (const hex of Object.keys(cells).filter(blue)) {
    const free = beside(hex).find(h => !cells[h] && beside(h).filter(blue).length === 1);
    if (free) return writePosition({ ...middle.position, cells: { ...cells, [free]: [1, "plain"] } });
  }
  throw new Error("no empty hex beside one Blue cell");
})();
/** Why no game reaches UNREACHED, in the notices' words (checkProblem): the site's lead, then the engine's reason. */
const TOUCH = "Blue's cell on \\S+ touches Red's cell on \\S+, and neither is a wall: a placement captures each cell "
  + "of the opponent that touches it, except walls\\.";
const WHY = { it: `no game can reach it\\. ${TOUCH}`, its: `no game can reach its start\\. ${TOUCH}` };
const PLAY_HERE = { name: "Play the bot from here" };
/** The status line of a game that stopped as the bot refused it (practice.ts, stoppedLine). */
const REFUSED = "StampDuty cannot continue this game. Abort the game. Then start a new game.";

/** The settings of a test from a position, for each page that opens: the board's engine off, the bot on the CPU, and
 *  the bot's choices at 8 visits, the player Red. Gives the bot's network. */
async function fromPosition(page: Page): Promise<string> {
  const network = modelOf(await botManifest(page));
  await page.setViewportSize({ width: 1376, height: 952 });
  await keepBefore(page, ENGINE_KEY, { ...LITE, on: false });
  await keepBefore(page, PRACTICE_CHOICES_KEY, { bot: { network, visits: 8, variety: "low" }, side: "red", name: "" });
  return network;
}

/** The player's turn, played whole by the seeded clicks: the moves that the status line gives, each kept before the
 *  next, then the bot's reply. */
async function playTurn(page: Page, player: 0 | 1, random: () => number) {
  const left = Number(/^Your turn: (\d) move/.exec(await turn(page))![1]);
  for (let k = 0; k < left; k++) {
    const n = (await keptGame(page))!.moves.length;
    await humanMove(page, player, random);
    await expect.poll(async () => (await keptGame(page))!.moves.length).toBeGreaterThan(n);
    await turn(page);
  }
}

test("Play the bot from here, on a game's position: its moves are the game's start, and a takeback stops at them", async ({ page }) => {
  await fromPosition(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(at(`/analysis#${new URLSearchParams({ record: middle.moves.join(" "), at: String(middle.moves.length) })}`));
  await page.getByRole("button", PLAY_HERE).click({ timeout: 120_000 });
  await expect(page).toHaveURL(/\/practice$/); // the start leaves the address
  await expect(page.getByText("The game starts after the record's 9 moves.")).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Play as Red" }).click({ timeout: 60_000 });
  expect(await turn(page)).toMatch(/^Your turn: 2 moves\./); // Red's turn 6, the position on screen
  expect(await listed(page)).toHaveLength(9); // the record's moves, from the standard start
  expect(await keptGame(page)).toMatchObject({ moves: middle.moves, brought: 9 });
  expect((await keptGame(page))!.start).toBeUndefined();
  await expect(page.getByRole("button", { name: "Take back" })).toBeDisabled(); // nothing of the player's yet
  // The player's turn, then the bot's reply: a takeback undoes both, back to the start, and no further.
  await playTurn(page, 1, seeded(3));
  expect(await turn(page)).toMatch(/^Your turn/);
  expect((await keptGame(page))!.moves).toHaveLength(13);
  await page.getByRole("button", { name: "Take back" }).click();
  await expect.poll(async () => (await keptGame(page))!.moves).toEqual(middle.moves);
  expect(await turn(page)).toMatch(/^Your turn: 2 moves\./);
  await expect(page.getByRole("button", { name: "Take back" })).toBeDisabled();
  expect(errors).toEqual([]);
});

test("Play the bot from here, on a set-up start: the bot starts from it, and the game numbers its turns from it", async ({ page }) => {
  await fromPosition(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  // The board from the editor's position, with Red's first move of turn 6 played from it
  const move = middle.legal[0];
  await page.goto(boardLink(CYANOTYPE!, { version: 2, main: [move], nodes: [[move, -1]], start: MIDDLE }, 1));
  await page.getByRole("button", PLAY_HERE).click({ timeout: 120_000 });
  await expect(page.getByText("The game starts from the Analysis board's set-up position, after the record's 1 move."))
    .toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Play as Red" }).click({ timeout: 60_000 });
  expect(await turn(page)).toMatch(/^Your turn: 1 move\./);
  expect(await keptGame(page)).toMatchObject({ start: MIDDLE, moves: [move], brought: 1 });
  await expect(page.locator(".movelist").getByText("6.", { exact: true })).toBeVisible(); // the start's own turn
  await expect(page.getByRole("button", { name: "Take back" })).toBeDisabled();
  await playTurn(page, 1, seeded(5));
  expect(await turn(page)).toMatch(/^Your turn/);
  expect((await keptGame(page))!.moves).toHaveLength(4); // the move brought, the player's one, and the bot's two
  // A reload keeps the game: the bot starts from the set-up start again, with the moves played after it.
  const before = await listed(page);
  await page.reload();
  expect(await turn(page)).toMatch(/^Your turn/);
  expect(await listed(page)).toEqual(before);
  await page.getByRole("button", { name: "Take back" }).click();
  await expect.poll(async () => (await keptGame(page))!.moves).toEqual([move]);
  expect(await turn(page)).toMatch(/^Your turn: 1 move\./);
  await expect(page.getByRole("button", { name: "Take back" })).toBeDisabled();
  expect(errors).toEqual([]);
});

test("a start that no game reaches starts no practice game, and the card gives the engine's reason", async ({ page }) => {
  await fromPosition(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(at(`/practice#${new URLSearchParams({ position: UNREACHED })}`));
  await expect(page.getByRole("alert")).toHaveText(new RegExp(`^Practice cannot start from this position: ${WHY.it}$`),
                                                   { timeout: 120_000 });
  await expect(page.getByText(/^The game starts/)).toHaveCount(0);
  // A record from that start: refused too
  await page.goto("about:blank");
  await page.goto(at(`/practice#${new URLSearchParams({ position: UNREACHED, record: middle.legal[0] })}`));
  await expect(page.getByRole("alert")).toHaveText(new RegExp(`^Practice cannot start from this record: ${WHY.its}$`),
                                                   { timeout: 120_000 });
  expect(await keptGame(page)).toBeNull();
  // The card's game then starts from the standard start.
  await page.getByRole("button", { name: "Play as Red" }).click({ timeout: 60_000 });
  expect(await turn(page)).toMatch(/^Your turn/);
  const game = await keptGame(page);
  expect(game?.start).toBeUndefined();
  expect(game?.brought).toBeUndefined();
  expect(game?.moves).toHaveLength(1); // the bot's first move, as Blue
  expect(errors).toEqual([]);
});

test("a kept game from a start that no game reaches stops before the bot plays, in the card's words", async ({ page }) => {
  const network = await fromPosition(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  // The page checks a start brought, not a game kept in this browser: the game checks its own start before the bot.
  await keepBefore(page, PRACTICE_GAME_KEY, {
    version: 1, bot: { network, visits: 8, variety: "low" }, human: 1, name: "", seed: 1, moves: [], builds: [],
    started: new Date().toISOString(), start: UNREACHED,
  });
  await page.goto(at("/practice"));
  // The page's check stands for the bot's refusal (the bot refuses such a start too): the site's words, not the reason.
  expect(await turn(page)).toBe(REFUSED);
  expect((await keptGame(page))?.moves).toEqual([]); // the bot played no move
  expect(errors).toEqual([]);
});

test("the standard start in the address brings nothing, and a kept start that the engine cannot read stops the game", async ({ page }) => {
  const network = await fromPosition(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  // As on Hedge School's Practice: no line on the start brought, and no notice
  await page.goto(at(`/practice#${new URLSearchParams({ position: STANDARD_START })}`));
  await expect(page.getByRole("button", { name: "Play as Red" })).toBeEnabled({ timeout: 120_000 });
  await expect(page.getByText(/^The game starts/)).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  // The game stops with the engine's refusal, not the page, and Abort ends it
  await keepBefore(page, PRACTICE_GAME_KEY, {
    version: 1, bot: { network, visits: 8, variety: "low" }, human: 1, name: "", seed: 1, moves: [], builds: [],
    started: new Date().toISOString(), start: "no position",
  });
  await page.goto(at("/practice"));
  expect(await turn(page)).toBe(REFUSED);
  await page.getByRole("button", { name: "Abort", exact: true }).click();
  await page.getByRole("alertdialog", { name: "Abort" }).getByRole("button", { name: "Abort", exact: true }).click();
  await expect(page.getByRole("button", { name: "Play as Red" })).toBeEnabled();
  expect(await keptGame(page)).toBeNull();
  expect(errors).toEqual([]);
});

test("a start brought while a game is in progress: the player chooses, and Go on with mine keeps the game", async ({ page }) => {
  await fromPosition(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(at("/practice"));
  await page.getByRole("button", { name: "Play as Red" }).click({ timeout: 60_000 });
  expect(await turn(page)).toMatch(/^Your turn/); // after the bot's first move, as Blue
  const inProgress = (await keptGame(page))!.moves;
  const bring = at(`/practice#${new URLSearchParams({ record: middle.moves.join(" ") })}`);
  await page.goto("about:blank");
  await page.goto(bring);
  const question = page.getByRole("dialog", { name: "Play from this position?" });
  await question.getByRole("button", { name: "Go on with mine" }).click({ timeout: 120_000 });
  expect(await turn(page)).toMatch(/^Your turn/);
  expect((await keptGame(page))!.moves).toEqual(inProgress);
  // Again, and Play from the position: the card, with the start brought, and no game in progress
  await page.goto("about:blank");
  await page.goto(bring);
  await question.getByRole("button", { name: "Play from the position" }).click({ timeout: 120_000 });
  await expect(page.getByText("The game starts after the record's 9 moves.")).toBeVisible();
  await expect.poll(() => keptGame(page)).toBeNull(); // once the game is set aside
  // The game set aside is in Your games, unfinished (Hedge School's saveUnfinished)
  const setAside = await storedRecords(page);
  expect(setAside).toHaveLength(1);
  expect(setAside[0]).toMatch(/\[Event "Cyanotype practice"\][^]*\[Result "\*"\]/);
  expect(errors).toEqual([]);
});

test("a game that ends goes into Your games and to the site, and its review opens it", async ({ page }) => {
  const manifest = await botManifest(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  const sent = await siteStore(page);
  // The shortest game that the bot allows: 1 visit, the player Red, a Resign after the bot's first move. The visitor
  // declined the games' link (beforeEach), so the game goes with no number.
  await page.setViewportSize({ width: 1376, height: 952 });
  await keepBefore(page, PRACTICE_CHOICES_KEY,
                   { bot: { network: modelOf(manifest), visits: 1, variety: "low" }, side: "random", name: "Ann" });
  await page.goto(at("/practice"));
  await page.getByRole("button", { name: "Play as Red" }).click({ timeout: 60_000 });
  expect(await turn(page)).toMatch(/^Your turn/);
  const [botMove] = (await keptGame(page))!.moves;
  await page.getByRole("button", { name: "Resign" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Resign" }).click();
  expect(await turn(page)).toBe("You resigned. StampDuty wins.");
  const reviewLink = page.getByRole("link", { name: "Review the game" });
  await expect(reviewLink).toBeVisible();
  // The stored game, as the site receives it: no name, no number without the visitor's consent, where the bot ran
  const records = await storedRecords(page);
  expect(records).toHaveLength(1);
  expect(records[0]).toMatch(/\[Event "Cyanotype practice"\]/);
  for (const tag of ['[Red "Ann"]', '[Result "b+R"]', '[Termination "resignation"]']) expect(records[0]).toContain(tag);
  await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
  expect(sent[0]).toMatchObject({ version: 1, browser: null, side: "red", outcome: "resigned", result: "b+R", brought: 0,
                                  bot: { network: modelOf(manifest), visits: 1, variety: "low" } });
  expect(["gpu", "cpu", "single"]).toContain((sent[0].bot as { form: string }).form);
  expect(sent[0].ms).toHaveLength(1);
  expect(String(sent[0].record)).toContain(`1. ${botMove}`);
  expect(String(sent[0].record)).not.toContain("Ann"); // the stored game has no name that the player typed
  // The review opens the game
  await reviewLink.click();
  await page.waitForURL(url => url.pathname === "/review" && url.hash.startsWith("#game=review-1-"), { timeout: 60_000 });
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 });
  // and the Review tab lists it
  await page.goto(at("/review"));
  await expect(page.getByRole("region", { name: "Review a game" }).locator("li").getByRole("link"))
    .toHaveText([/^StampDuty .* against Ann$/], { timeout: 60_000 });
  expect(errors).toEqual([]);
});

// The games stored on the site, as Mistak's cases (mistak-practice.spec.ts, "the games stored on the site", and
// practice-store.ts). After the visitor's Accept on the consent banner, a game goes with the browser's number, also when
// the store fails. After the visitor's Decline on the banner, it goes with none. The Privacy page deletes the games,
// also those with the number that wait to go, and a game waits while the site has no database. The bot plays at 1 visit
// and the engine is off: no case depends on what it plays.
test.describe("the games stored on the site", () => {
  const store = practiceStore({ consent: "Help Cyanotype get better", consentKey: CONSENT_KEY,
                                numberKey: BROWSER_NUMBER_KEY, outboxKey: PRACTICE_OUTBOX_KEY });
  /** Opens Practice, takes the visitor's `answer` on the banner (none: the Decline that beforeEach keeps), plays as Red
   *  until the player's turn, and resigns. Gives the bot's network and its first move, as the browser kept it. */
  async function playAndResign(page: Page, answer?: "Accept" | "Decline") {
    const manifest = await botManifest(page);
    await page.setViewportSize({ width: 1376, height: 952 });
    await keepBefore(page, ENGINE_KEY, { ...LITE, on: false });
    await keepBefore(page, PRACTICE_CHOICES_KEY,
                     { bot: { network: modelOf(manifest), visits: 1, variety: "low" }, side: "random", name: "" });
    await page.goto(at("/practice"));
    if (answer) await store.answer(page, answer);
    await page.getByRole("button", { name: "Play as Red" }).click({ timeout: 60_000 });
    expect(await turn(page)).toMatch(/^Your turn/);
    const botMove = (await keptGame(page))?.moves[0]; // none where the browser keeps no game
    await page.getByRole("button", { name: "Resign" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Resign" }).click();
    expect(await turn(page)).toBe("You resigned. StampDuty wins.");
    return { network: modelOf(manifest), botMove };
  }
  /** Each case's game, as the site gets it: Red resigned after the bot's first move. */
  const RESIGNED = { outcome: "resigned", result: "b+R" };

  test("Accept on the banner: a game that ends goes to the site with the browser's number", { tag: "@consent" },
       async ({ page }) => {
    const sent = await siteStore(page);
    const { network, botMove } = await playAndResign(page, "Accept");
    expect(await store.choice(page)).toEqual({ games: "granted" });
    await store.expectSentWithNumber(page, sent, { version: 1, side: "red", ...RESIGNED, brought: 0,
                                                   bot: { network, visits: 1, variety: "low" } });
    expect(botMove).toBeTruthy();
    expect(String(sent[0].record)).toContain(`1. ${botMove}`);
  });

  test("blocked site data: a game that ends goes to the site, and its review opens in this tab", { tag: "@consent" },
       async ({ page }) => {
    const sent = await siteStore(page);
    await blockStorage(page); // the browser opens no database: the tab holds the game
    await playAndResign(page, "Accept");
    await store.expectSentWithNumber(page, sent, RESIGNED);
    await expectTabOnly(page, "blocked");
    await page.getByRole("link", { name: "Review the game" }).click();
    await expectTabReview(page, "blocked");
  });

  test.describe("a fault of the store", () => {
    lookLikeAVisitor();
    test("a game that ends goes to the site, the end says the fault as before, its review opens in this tab, and no "
         + "store_refused", { tag: "@consent" }, async ({ page, context }) => {
      const events = await answerPostHog(context);
      await keepBeacons(context);
      const sent = await siteStore(page);
      await faultWrites(page); // each write fails for another reason than space: the tab holds the game
      await playAndResign(page, "Accept");
      await store.expectSentWithNumber(page, sent, RESIGNED);
      await expectFaultEnd(page);
      await page.getByRole("link", { name: "Review the game" }).click();
      await expectFaultReview(page);
      // A load of the page sends the events that PostHog's client still holds: a fault is no refusal, also after the
      // visitor's choice, which lets store_refused go
      await page.reload();
      await expectEndNotRefused(page, events);
    });
  });

  test("Decline on the banner: a game that ends goes with no number", { tag: "@consent" }, async ({ page }) => {
    const sent = await siteStore(page);
    await playAndResign(page, "Decline");
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
    expect(sent[0]).toMatchObject({ browser: null, side: "red", ...RESIGNED });
    expect(await store.number(page)).toBeNull();
  });

  test("the Privacy page deletes the games sent with the browser's number, and forgets the number", async ({ page }) => {
    test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    const number = "3f2e1d0c-9b8a-4765-8432-10fedcba9876";
    await keepBefore(page, CONSENT_KEY, { games: "granted" });
    await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [BROWSER_NUMBER_KEY, number]);
    const deletes = await siteDeletes(page, 3);
    await page.goto(at("/privacy"));
    await expect(page.getByRole("heading", { name: "Your games against StampDuty" })).toBeVisible();
    await page.getByRole("button", { name: "Delete my practice games" }).click({ timeout: 30_000 });
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Deleted 3 games." })).toBeVisible();
    expect(deletes).toEqual([{ browser: number }]);
    expect(await store.number(page)).toBeNull();
    await expect(page.getByRole("button", { name: "Delete my practice games" })).toHaveCount(0);
  });

  test("the Privacy page's delete also takes the waiting games with the number, and no other", async ({ page }) => {
    test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    await store.expectDeleteTakesWaiting(page, at("/privacy"));
  });

  test("while the site has no database (503), the game waits in the browser, and no line tells of an error", async ({ page }) => {
    const sent = await siteStore(page, 503);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(String(e)));
    await playAndResign(page);
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
    await expect(page.getByRole("link", { name: "Review the game" })).toBeVisible(); // the game is in Your games
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByText(/did not|could not/i)).toHaveCount(0);
    expect(await store.waiting(page)).toEqual([expect.objectContaining({ browser: null, outcome: "resigned" })]);
    // A later visit sends it again, and it still waits
    await page.goto(at("/about"));
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(2);
    expect(await store.waiting(page)).toHaveLength(1);
    expect(errors).toEqual([]);
  });
});

// The game in progress that the page found as it mounted, ended by another tab while the engine loads: the question
// does not ask about it, and the card keeps the start brought (the shared start, @abstractclass/practice/page.svelte.ts).
test("a start brought, and a game that another tab ends while the engine loads: no question, the start stays", async ({ page }) => {
  const network = await fromPosition(page);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, PRACTICE_GAME_KEY, {
    version: 1, bot: { network, visits: 8, variety: "low" }, human: 0, name: "", seed: 1, moves: middle.moves.slice(0, 1),
    builds: [], started: new Date().toISOString(),
  });
  let endedElsewhere = () => {};
  const ended = new Promise<void>(r => (endedElsewhere = r));
  await page.route("**/engine/manifest.json", async route => { await ended; await route.continue(); });
  await page.goto(at(`/practice#${new URLSearchParams({ record: middle.moves.join(" ") })}`));
  const red = page.getByRole("button", { name: "Play as Red" });
  await expect(red).toBeDisabled({ timeout: 60_000 }); // the card, before the rules are loaded
  await page.evaluate(key => localStorage.removeItem(key), PRACTICE_GAME_KEY);
  endedElsewhere();
  await expect(red).toBeEnabled({ timeout: 120_000 });
  await expect(page.getByText("The game starts after the record's 9 moves.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Play from this position?" })).toHaveCount(0);
  expect(errors).toEqual([]);
});
