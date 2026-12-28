// Practice's start (design 24; the practice's page, @abstractclass/practice/page.svelte.ts): the page resumes a kept
// game only when it found one as it mounted. A game that another tab keeps while this tab's engine loads does not
// replace the settings card that the player sees, and a game that another tab ends meanwhile gives way to the card.
// The engine's manifest waits here until the other tab has kept or ended its game.
// Cyanotype's Practice has the same case (cyanotype-practice.spec.ts). A record brought that the page refuses while a
// game is in progress keeps its notice beside the game, which goes on. A kept game's set-up start that no game reaches
// stops the game before the bot gets anything, as Cyanotype's does. The rules check a record or a position that a link
// brings before the page offers its game, and the page says why it refuses one. An engine that fails in that check is
// in check-failure.spec.ts. Two tabs with the browser's own stores: a game that the other tab starts while this one
// sets the game in progress aside goes into Your games too (the practice package's page.test.ts has the other cases).
// And two tabs that play a game each lose neither (the package's practice.test.ts and game.test.ts have the other cases).
// Run:
// npm run test:layout -- tests/practice-start.spec.ts --project=chromium, with BASE_URL.
import { keepBefore } from "./keep-before.ts";
import { holdGames, storedRecords } from "./kept-game.ts";
import { expect, test, type Page } from "./page-log.ts";
import { CONSENT_KEY, PRACTICE_GAME_KEY as GAME } from "../src/lib/keys.ts";

/** A kept game (hedgefund.ts, KeptPractice) with no moves, the player Blue, and `more`. */
const keptPractice = (more: object = {}) => ({
  version: 1, bot: { network: "b10c128-s89066368-d17827487", visits: 1, variety: "low" }, human: 0, name: "", seed: 1,
  moves: [], builds: [], started: new Date().toISOString(), ...more,
});

test("a game kept after the page mounts, while the engine loads, does not open: the settings card stays", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  let keptElsewhere = () => {};
  const kept = new Promise<void>(r => (keptElsewhere = r));
  await page.route("**/engine/manifest.json", async route => { await kept; await route.continue(); });
  await page.goto("/practice");
  const blue = page.getByRole("button", { name: "Play as Blue" });
  await expect(blue).toBeDisabled({ timeout: 60_000 }); // the settings card, before the rules are loaded
  // Another tab starts a game now.
  await page.evaluate(([key, game]) => localStorage.setItem(key, JSON.stringify(game)), [GAME, keptPractice()] as const);
  keptElsewhere();
  await expect(blue).toBeEnabled({ timeout: 120_000 }); // the rules are loaded, and the card stays
  await expect(page.getByRole("button", { name: "Abort" })).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), GAME)).not.toBeNull(); // the other tab's game stays kept
  expect(errors).toEqual([]);
});

// The other way round: the page found a game as it mounted, and another tab ends it while the engine loads. The page
// shows the settings card, not a game that never starts.
test("a game that another tab ends while the engine loads gives way to the settings card", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, GAME, keptPractice());
  let endedElsewhere = () => {};
  const ended = new Promise<void>(r => (endedElsewhere = r));
  await page.route("**/engine/manifest.json", async route => { await ended; await route.continue(); });
  await page.goto("/practice");
  await expect(page.getByRole("button", { name: "Abort" })).toBeVisible({ timeout: 60_000 }); // the game found
  await page.evaluate(key => localStorage.removeItem(key), GAME); // another tab ends it
  endedElsewhere();
  await expect(page.getByRole("button", { name: "Play as Blue" })).toBeEnabled({ timeout: 120_000 });
  await expect(page.getByRole("button", { name: "Abort" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

/** Writes the browser's game in progress from the tab `tab`. */
const keepIn = (tab: Page, more: Parameters<typeof keptPractice>[0]) =>
  tab.evaluate(([key, game]) => localStorage.setItem(key, JSON.stringify(game)), [GAME, keptPractice(more)] as const);
/** The moves of the game in progress, and of each side copy. */
const held = (tab: Page) => tab.evaluate(key => {
  const moves = (k: string): string[] => JSON.parse(localStorage.getItem(k) ?? "null")?.moves;
  return { place: moves(key), sides: Object.keys(localStorage).filter(k => k.startsWith(`${key}:side:`)).map(moves) };
}, GAME);
/** Waits for the player's turn in `tab`, whose engines can have to load first. */
const turn = (tab: Page) => expect(tab.getByRole("status").filter({ hasText: /Your turn:/ })).toBeVisible({ timeout: 120_000 });

// The other tab holds the store of Your games, so that this tab's set aside waits. Meanwhile it starts another game,
// which the side pressed must not replace.
test("another tab's new game while a side pressed sets the game in progress aside: both go into Your games", async ({ page, context }) => {
  await context.route("**/api/practice-games", r => r.fulfill({ status: 201, contentType: "application/json", body: "{}" }));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await page.goto("/practice");
  const blue = page.getByRole("button", { name: "Play as Blue" });
  await expect(blue).toBeEnabled({ timeout: 120_000 });
  const other = await context.newPage();
  await other.goto("/privacy");
  await keepIn(other, { human: 1, moves: ["D10-G10"] });
  const release = await holdGames(other);
  await blue.click();
  await expect(page.getByText("Saving your last game…")).toBeVisible({ timeout: 30_000 });
  await keepIn(other, { human: 1, moves: ["A10-D9"] });
  await release();
  // This tab's new game is the game in progress, with no moves
  await expect.poll(async () => (await held(page)).place, { timeout: 30_000 }).toEqual([]);
  const records = await storedRecords(page);
  expect(records).toHaveLength(2);
  for (const move of ["D10-G10", "A10-D9"]) expect(records.filter(r => r.includes(move))).toHaveLength(1);
});

// The first tab plays on after the second has started its game: a takeback, as a move does, writes the game. The game
// played last is then the game in progress, and the other tab's game goes into Your games once that tab is closed.
test("two tabs play a game each: a load opens the game played last, and the closed tab's game goes into Your games", async ({ page, context }) => {
  await context.route("**/api/practice-games", r => r.fulfill({ status: 201, contentType: "application/json", body: "{}" }));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  const second = await context.newPage();
  await second.goto("/practice");
  const red = second.getByRole("button", { name: "Play as Red" });
  await expect(red).toBeEnabled({ timeout: 120_000 }); // its card, before the first tab has a game
  await keepIn(second, { human: 1, moves: ["D10-G10", "N11-Q10", "O11-Q10"] });
  await page.goto("/practice");
  await turn(page);
  await red.click(); // the first tab's game goes into Your games, as it is now
  await turn(second);
  const theirs = (await held(page)).place;
  expect(theirs.length).toBeGreaterThan(0); // the bot has moved
  await page.getByRole("button", { name: "Take back" }).click();
  await expect.poll(() => held(page)).toEqual({ place: ["D10-G10"], sides: [theirs] });

  await page.reload();
  await turn(page); // the game played last, though the other started after it
  expect(await held(page)).toEqual({ place: ["D10-G10"], sides: [theirs] }); // the other tab still plays its game
  expect(await storedRecords(page)).toHaveLength(1);
  await second.close();
  await page.reload();
  await expect.poll(() => held(page), { timeout: 120_000 }).toEqual({ place: ["D10-G10"], sides: [] });
  const records = await storedRecords(page);
  expect(records).toHaveLength(2);
  expect(records.filter(r => theirs.every(move => r.includes(move)))).toHaveLength(1);
});

// The other tab's writes are the test's own: its game, played last, has the place, and this tab's game a side copy.
test("a load of the tab whose game is a side copy: the other tab's game opens, and its own goes into Your games", async ({ page, context }) => {
  await context.route("**/api/practice-games", r => r.fulfill({ status: 201, contentType: "application/json", body: "{}" }));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  const other = await context.newPage();
  await other.goto("/privacy");
  await keepIn(other, { human: 1, moves: ["D10-G10"] });
  await page.goto("/practice");
  await turn(page);
  await other.evaluate(key => {
    const own = localStorage.getItem(key)!;
    localStorage.setItem(`${key}:side:${JSON.parse(own).run}`, own);
  }, GAME);
  await keepIn(other, { human: 1, moves: ["A10-D9"] });
  await page.reload();
  await turn(page);
  await expect.poll(() => held(page), { timeout: 30_000 }).toEqual({ place: ["A10-D9"], sides: [] });
  const records = await storedRecords(page);
  expect(records).toHaveLength(1);
  expect(records[0]).toContain("D10-G10");
});

// A kept game whose start the engine cannot read stops before its first position: the rules' check refuses the start.
// The status line gives the bot's refusal in the site's words (practice.ts, stoppedLine), as on Cyanotype's Practice
// (one order for both sites, page.svelte.ts's PracticeLine), and not that the bot starts.
test("a game that fails before its first position says why it stopped", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, GAME, keptPractice({ start: "no position" }));
  await page.goto("/practice");
  const stopped = "HedgeFund cannot continue this game. Abort the game. Then start a new game.";
  await expect(page.getByRole("status").filter({ hasText: stopped })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText("The game stopped")).toHaveCount(0);
  await expect(page.getByText("Starting HedgeFund…")).toHaveCount(0);
  expect(errors).toEqual([]);
});

// A record brought that the page refuses (here, a game of other rules: import.ts, variantProblem) starts nothing. The
// game in progress goes on, and the notice says why, beside it, until a new game starts.
test("a record refused while a game is in progress keeps its notice beside the game, which goes on", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, GAME, keptPractice()); // the player Blue, to move
  await page.goto(`/practice#${new URLSearchParams({ record: '[Rules "Other"]\n\n1. A10-B10' })}`);
  await expect(page.getByRole("status").filter({ hasText: /^Your turn/ })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("alert")).toHaveText(
    "Practice cannot start from this record: This game uses other rules (Other). Practice plays games of the online rules only.");
  await expect(page.getByRole("button", { name: "Abort" })).toBeVisible();
  expect(errors).toEqual([]);
});

/** A set-up start that no game reaches: Blue has two edges, and no edge has been played (the engine's position check,
 *  its reason `start`). Blue, the bot, is to move. */
const UNREACHED = "A1-B2,A10-D10 Q10-T10 b1 0/0 0";

/** Why no game reaches it, in the engine's words (analysis-unreached.spec.ts). */
const WHY = "Before the first edge, Blue has only its start edge, A10-D10. Blue has 2 edges, but in 0 edges Blue can " +
  "have placed at most 0, and starts with 1.";
/** The links that the page refuses: a record with a word that is no edge, a fourth edge that is the
 *  first's again (review-file.spec.ts), a mark on an edge that cuts nothing, a start that no game reaches, alone and
 *  with a move, and a position that does not read. */
const REFUSED: { what: string; link: Record<string, string>; notice: string }[] = [
  { what: "a record that does not read", link: { record: "1. D10-G99? *" },
    notice: 'Practice cannot start from this record: "D10-G99?" is not an edge, a turn label or a result.' },
  { what: "a record with a move that is not legal", link: { record: "1. A10-D9 2. N11-Q10 K9-N11 3. A10-D9 *" },
    notice: "Practice cannot start from this record: Edge 4 (A10-D9), in turn 3, is not legal in its position. " +
      "Check the record from there." },
  { what: "a record with a wrong cut mark", link: { record: "1. A10-D9x *" },
    notice: "Practice cannot start from this record: Edge 1 (A10-D9x), in turn 1, has the cut mark, but it cuts nothing." },
  { what: "a position that no game reaches", link: { position: UNREACHED },
    notice: `Practice cannot start from this position: no game can reach it. ${WHY}` },
  { what: "a record from a start that no game reaches", link: { position: UNREACHED, record: "D10-G10" },
    notice: `Practice cannot start from this record: no game can reach its start. ${WHY}` },
  { what: "a position that does not read", link: { position: "A10-D99 - b1 0/0 0" },
    notice: "Practice cannot start from this position: not an edge: A10-D99 (position)." },
];
const practiceLink = (parts: Record<string, string>) => `/practice#${new URLSearchParams(parts)}`;

for (const { what, link, notice } of REFUSED) {
  test(`${what}, in a link: the card says why, and offers the standard start`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(String(e)));
    await keepBefore(page, CONSENT_KEY, { games: "denied" });
    await page.goto(practiceLink(link));
    await expect(page.getByRole("button", { name: "Play as Blue" })).toBeEnabled({ timeout: 120_000 });
    await expect(page.getByRole("alert")).toHaveText(notice);
    await expect(page.getByText(/^The game (starts|uses)/)).toHaveCount(0); // the next game has the standard start
    expect(await page.evaluate(key => localStorage.getItem(key), GAME)).toBeNull();
    expect(errors).toEqual([]);
  });
}

// The question on a start brought opens with the page, before the rules have checked the start. A refusal closes it.
test("a position refused while a game with moves is in progress: no question stays, and the game goes on", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  const moves = ["D10-G10"]; // Blue's first turn is one edge, and the player is Red, to move
  await keepBefore(page, GAME, keptPractice({ human: 1, moves }));
  await page.goto(practiceLink({ position: UNREACHED }));
  await expect(page.getByRole("status").filter({ hasText: /^Your turn/ })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveText(`Practice cannot start from this position: no game can reach it. ${WHY}`);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).moves, GAME)).toEqual(moves);
  expect(errors).toEqual([]);
});

// The card names the start brought at once, before the engine's files load, so the end of the check moves nothing.
test("a link that the rules take: its line shows at once, and nothing on the card moves when the check ends", async ({ page }) => {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  let load = () => {};
  const loaded = new Promise<void>(r => (load = r));
  await page.route("**/engine/manifest.json", async route => { await loaded; await route.continue(); });
  await page.goto(practiceLink({ position: "A10-D10,D10-E13* Q10-T10 r2 0/0 1", record: "N11-Q10" }));
  const line = page.getByText("The game uses the set-up start from the Analysis board. It starts after the record's 1 edge.");
  const blue = page.getByRole("button", { name: "Play as Blue" });
  await expect(line).toBeVisible({ timeout: 60_000 });
  await expect(blue).toBeDisabled();
  await page.evaluate(() => document.fonts.ready);
  const places = () => Promise.all([line.boundingBox(), blue.boundingBox()]);
  const before = await places();
  load();
  await expect(blue).toBeEnabled({ timeout: 120_000 });
  expect(await places()).toEqual(before);
  await expect(line).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

// The rules check a record from its own `Position` tag, so the game starts there too, and not from the `position`
// beside it. Before, the card offered the record's moves from that position, which nothing had checked.
test("a record whose own tag is the standard start, beside a set-up position: the game has the record's start", async ({ page }) => {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await page.goto(practiceLink({ position: UNREACHED, record: '[Position "-"]\n\n1. D10-G10 *' }));
  await expect(page.getByRole("button", { name: "Play as Blue" })).toBeEnabled({ timeout: 120_000 });
  await expect(page.getByText(/^The game starts/)).toHaveText("The game starts after the record's 1 edge.");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

// The page checks a start brought, not a game kept in this browser: the game checks its own start with the rules
// before the bot gets it (game/check.ts, answeredStartProblem). The status line gives the bot's refusal in the site's
// words. The bot gets no command, so it plays no move.
test("a kept game from a start that no game reaches stops before the bot gets it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, GAME, keptPractice({ human: 1, start: UNREACHED }));
  await page.addInitScript(() => { // each command that goes to the bot's worker (botWorker.ts's form)
    const sent: string[] = ((window as unknown as { botCommands: string[] }).botCommands = []);
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<Worker["postMessage"]>) {
      const m = args[0] as { type?: string; line?: string } | null;
      if (m?.type === "command" && m.line) sent.push(m.line);
      return (post as (...a: unknown[]) => void).apply(this, args);
    } as Worker["postMessage"];
  });
  await page.goto("/practice");
  const stopped = "HedgeFund cannot continue this game. Abort the game. Then start a new game.";
  await expect(page.getByRole("status").filter({ hasText: stopped })).toBeVisible({ timeout: 120_000 });
  expect(await page.evaluate(() => (window as unknown as { botCommands: string[] }).botCommands)).toEqual([]);
  const kept = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), GAME);
  expect(kept).toMatchObject({ start: UNREACHED, moves: [] });
  expect(errors).toEqual([]);
});
