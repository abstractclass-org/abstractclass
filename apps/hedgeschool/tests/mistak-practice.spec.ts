// Mistak's Practice (its design 34, "Practice against Takumi"), on its preview (MISTAK_BASE_URL) with the practice bot:
// a game's ways to start and to end, a start brought while a game is in progress (Go on with mine keeps the game, and
// Play from the position sets it aside, into Your games and to the site), the player's input by the mouse, the keys and
// touch, the card's komi and size, and a browser that refuses to keep the game: the tab holds it, its review opens, and
// Takumi's engine ends on the way to the review (not-kept.ts, expectWorkersEnd), at its fewest visits. After a fault of
// the store, Abort's card says the fault and has no line that says that the game is in Your games, and no store_refused
// goes, while the game's practice_end does (check:all's build has a made-up PostHog key: posthog.ts). After New game,
// the card says the fault of the game that Resign ended, the next game's review runs to its end from the tab, and Abort
// after a load of the page says the fault again (practice-not-kept.spec.ts). The bot plays at 1 visit, and no case
// depends on what it plays. Whole games, the ends by flats and by 50 plies, and PTN's tags are the engine tests'
// (apps/mistak/src/lib/practice). What each site's Practice shares is in practice-stop, practice-points-bar,
// practice-komi-row and layout. The games stored on the site (Hedge School's design 25), in a build that stores them,
// as check:all's and CI's: with the browser's number after the card's Accept, also when the browser keeps no site data
// (its review then opens from the tab) and after a fault of the store (the end says the fault, then its review opens
// from the tab, and no store_refused goes), with none after its Decline, deleted from the Privacy page, also those with
// the number that wait to go, and a game that waits while the site has no database (practice-store.ts, which
// Cyanotype's cases share). Each other case declines the games' link before the page loads: the card would cover the
// board. Run: npx playwright test tests/mistak-practice.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { BROWSER_NUMBER_KEY, CONSENT_KEY, ENGINE_KEY, PRACTICE_CHOICES_KEY, PRACTICE_GAME_KEY, PRACTICE_OUTBOX_KEY }
  from "../../mistak/src/lib/site.ts";
import { rightClick, rightDrag } from "./cyanotype-notes.ts";
import { keepBefore } from "./keep-before.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, atMistak, keepEngineOff } from "./mistak-review.ts";
import { keepPractice, mistakBot, moves, pieces, playersTurn, practiceGameOn, reserve, reservePiece, square, status }
  from "./mistak-practice.ts";
import { MAX_VISITS } from "../../../packages/practice/src/practice.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { NOT_KEPT, STORE_FAILURES, blockStorage, expectFaultEnd, expectFaultReview, expectTabOnly, expectTabReview,
         expectWorkersEnd, failAfterLoad, failBeforeLoad, faultWrites } from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor } from "./posthog.ts";
import { expectEndNotRefused, practiceStore, siteDeletes, siteStore } from "./practice-store.ts";

// The consent card's own cases have the tag @consent.
test.beforeEach(async ({ context }, info) => {
  if (!info.tags.includes("@consent")) await declineMistakGames(context);
});

/** A position that no game reaches: White has a capstone more than the 5x5 board gives. */
const UNREACHABLE = "x5/x5/x2,1C,x2/x2,1C,x2/2,1,x3 1 3";
/** The fewest visits that the review and the position on screen take (DEPTHS in @abstractclass/analysis): a case that
 *  runs a review checks that it opens and ends, not its depth. */
const SMALLEST = 256;

/** Resign or Abort, confirmed. */
async function end(page: Page, what: "Resign" | "Abort") {
  await page.getByRole("button", { name: what, exact: true }).click();
  await page.getByRole("alertdialog", { name: what }).getByRole("button", { name: what }).click();
}

test("from a set-up start, the player's road ends the game, and the Analysis board opens its record", async ({ page }) => {
  await practiceGameOn(page, { start: "x5/x5/x5/2,2,2,2,x/1,1,1,1,x 1 5", moves: [] });
  await square(page, "e1").click();
  await expect(status(page)).toHaveText("The game is over. White won by a road.");
  await expect(reserve(page).locator('[aria-pressed="true"]')).toHaveCount(0); // no piece shows as chosen
  await expect(page.getByRole("link", { name: "Review the game" })).toHaveCount(0);
  const analyze = page.getByRole("link", { name: "Analyze the game" });
  const record = new URLSearchParams(new URL((await analyze.getAttribute("href"))!, page.url()).hash.slice(1)).get("record")!;
  expect(record).toContain('[Result "R-0"]');
  expect(record).toContain('[TPS "x5/x5/x5/2,2,2,2,x/1,1,1,1,x 1 5"]');
  await analyze.click();
  await expect(page).toHaveURL(/\/analysis/);
  await expect(page.getByRole("button", { name: "e1", exact: true })).toBeVisible({ timeout: 60_000 });
});

test("a 6x6 game from the start: each first ply places the opponent's flat, a takeback, and the game after a reload", async ({ page }) => {
  const network = await mistakBot(page);
  await keepBefore(page, PRACTICE_CHOICES_KEY, { bot: { network, visits: 1, variety: "low" }, side: "random", name: "" });
  await page.goto(atMistak("/practice"));
  await expect(page.getByRole("radio", { name: "6x6" })).toBeChecked({ timeout: 60_000 });
  await page.getByRole("button", { name: "Play as White" }).click({ timeout: 120_000 });
  const first = "Click an empty square to place one of Black's flats.";
  await expect(status(page)).toHaveText(first, { timeout: 120_000 });
  await expect(reservePiece(page, "Black's flat")).toBeEnabled();
  await expect(reservePiece(page, "Black's flat")).toHaveAttribute("aria-pressed", "true"); // a new game's first ply
  await expect(reservePiece(page, "Capstone")).toBeDisabled();
  const opened = async () => {
    await playersTurn(page);
    await expect(square(page, "a1")).toHaveAccessibleName("a1: Black's flat");
    await expect(pieces(page)).toHaveCount(2);
    await expect(page.getByRole("gridcell", { name: /: White's flat$/ })).toHaveCount(1);
    await expect(moves(page)).toHaveCount(2);
  };
  await square(page, "a1").click();
  await opened();
  // The bot's ply and the player's go back
  await page.getByRole("button", { name: "Take back" }).click();
  await expect(status(page)).toHaveText(first);
  await expect(pieces(page)).toHaveCount(0);
  await square(page, "a1").click();
  await opened();
  await page.reload();
  await opened();
  await expect(reservePiece(page, "Flat")).toBeEnabled();
});

test("Resign: Takumi wins, and the review of the game opens in one click", async ({ page }) => {
  await practiceGameOn(page);
  await page.getByRole("button", { name: "Resign" }).click();
  const ask = page.getByRole("alertdialog", { name: "Resign" });
  await expect(ask).toContainText("Resign? Takumi wins, and the game goes into Your games.");
  await ask.getByRole("button", { name: "Resign" }).click();
  await expect(status(page)).toHaveText("You resigned. Takumi wins.");
  await page.getByRole("link", { name: "Review the game" }).click();
  await expect(page).toHaveURL(/\/review/);
  await expect(page.locator("main.review .side")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "c2", exact: true })).toBeVisible();
  await expect(page.getByText(/Black won/).first()).toBeVisible();
});

test("a start that no game reaches starts no game, on the card and beside a game in progress", async ({ page }) => {
  const network = await mistakBot(page);
  const brought = atMistak(`/practice#${new URLSearchParams({ position: UNREACHABLE })}`);
  const refused = page.getByRole("alert").filter({ hasText: /^Practice cannot start from this position: ./ });
  await page.goto(brought);
  await expect(refused).toBeVisible({ timeout: 120_000 });
  await expect(page).toHaveURL(url => url.hash === ""); // the start leaves the address
  await expect(page.getByText(/^The game starts/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play as White" })).toBeEnabled();
  // A game in progress goes on, with the notice beside it
  expect(network).toBeTruthy();
  await keepPractice(page);
  await page.goto("about:blank");
  await page.goto(brought);
  await expect(refused).toBeVisible({ timeout: 120_000 });
  await playersTurn(page);
  await expect(moves(page)).toHaveCount(4);
});

test("the player's input: the reserve, the keys, the way back, a placed piece that stays, and the notes", async ({ page }) => {
  await practiceGameOn(page);
  const flat = reservePiece(page, "Flat"), wall = reservePiece(page, "Wall"), capstone = reservePiece(page, "Capstone");
  const chosen = reserve(page).locator('[aria-pressed="true"]');
  await expect(flat).toHaveAccessibleName("Flat, 19 left"); // 21 stones, and 2 of White's are on the board
  // The flat shows as chosen: a click on it stands it up, and a click on the chosen wall lays it flat again
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  await flat.click();
  await expect(wall).toHaveAttribute("aria-pressed", "true");
  await expect(status(page)).toHaveText("Click an empty square to place a wall. To put it back, click outside the board.");
  await wall.click();
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  await expect(status(page)).toHaveText("Click an empty square to place a flat. For a wall, click the chosen flat again.");
  await flat.click();
  await expect(wall).toHaveAttribute("aria-pressed", "true");
  // Escape puts the wall back: the flat shows as chosen again
  await page.keyboard.press("Escape");
  await expect(chosen).toHaveCount(1);
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  // A click outside the board puts the piece back, and so does one after a key
  await page.keyboard.press("c");
  await expect(capstone).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("heading", { name: "Practice", exact: true }).click();
  await expect(chosen).toHaveCount(1);
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  // The right button draws the player's notes, and moves nothing
  const at = async (name: string) => {
    const box = (await square(page, name).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await rightClick(page, await at("b2"));
  await rightDrag(page, await at("a3"), await at("c4"));
  await expect(page.locator(".note-ring")).toHaveCount(1);
  await expect(page.locator(".note-arrow")).toHaveCount(1);
  await expect(moves(page)).toHaveCount(4);
  await expect(square(page, "b2")).toHaveAccessibleName("b2: empty");
  // A wall by its key. It is final: a click on it once the bot has moved begins a stack move, and changes no piece
  await page.keyboard.press("s");
  await square(page, "b2").click();
  await expect(moves(page)).toHaveCount(6, { timeout: 60_000 });
  await playersTurn(page);
  await expect(moves(page).nth(4)).toHaveText("Sb2");
  await square(page, "b2").click();
  await expect(status(page)).toHaveText(/^You carry 1 piece\. /);
  await page.keyboard.press("Escape");
  await playersTurn(page);
  await expect(square(page, "b2")).toHaveAccessibleName("b2: White's wall");
  await expect(moves(page)).toHaveCount(6);
});

test("the flat shows as chosen on each of the player's turns: at the first ply, after a wall, and after a takeback", async ({ page }) => {
  await practiceGameOn(page, { moves: [] });
  const flat = reservePiece(page, "Flat"), wall = reservePiece(page, "Wall");
  const chosen = reserve(page).locator('[aria-pressed="true"]');
  const empty = page.getByRole("gridcell", { name: /: empty$/ }).first();
  // The first ply places one of Black's flats, and the reserve shows it as chosen
  await expect(reservePiece(page, "Black's flat")).toHaveAttribute("aria-pressed", "true");
  await expect(chosen).toHaveCount(1);
  await square(page, "a1").click();
  await playersTurn(page);
  await expect(moves(page)).toHaveCount(2);
  // A wall placed: on the player's next turn the flat is chosen again
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  await flat.click();
  await expect(wall).toHaveAttribute("aria-pressed", "true");
  await empty.click();
  await expect(moves(page)).toHaveCount(4, { timeout: 60_000 });
  await expect(moves(page).nth(2)).toHaveText(/^S[a-e][1-5]$/);
  await playersTurn(page);
  await expect(chosen).toHaveCount(1);
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  // A click on an empty square places a flat
  await empty.click();
  await expect(moves(page)).toHaveCount(6, { timeout: 60_000 });
  await expect(moves(page).nth(4)).toHaveText(/^[a-e][1-5]$/);
  await playersTurn(page);
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  // After a takeback, the flat is chosen
  await page.getByRole("button", { name: "Take back" }).click();
  await expect(moves(page)).toHaveCount(4);
  await playersTurn(page);
  await expect(chosen).toHaveCount(1);
  await expect(flat).toHaveAttribute("aria-pressed", "true");
  // A position looked back at shows no piece as chosen, and the latest position the flat again
  await moves(page).first().click();
  await expect(status(page)).toHaveText(/^You look at move /);
  await expect(chosen).toHaveCount(0);
  await moves(page).last().click();
  await playersTurn(page);
  await expect(flat).toHaveAttribute("aria-pressed", "true");
});

test("the second ply: the player who moves second places one of White's flats, chosen at once", async ({ page }) => {
  await practiceGameOn(page, { human: 1, moves: ["a1"] });
  await expect(status(page)).toHaveText("Click an empty square to place one of White's flats.");
  await expect(reservePiece(page, "White's flat")).toHaveAttribute("aria-pressed", "true");
  await expect(reserve(page).locator('[aria-pressed="true"]')).toHaveCount(1);
  await expect(reservePiece(page, "Wall")).toBeDisabled();
  await expect(reservePiece(page, "Capstone")).toBeDisabled();
});

test("a long search: no piece shows as chosen while Takumi thinks, and Abort during the search ends the game", async ({ page }) => {
  // Takumi (Black) to move, at the most visits that the card takes: its search runs for seconds
  await keepPractice(page, { moves: ["a1", "e5", "c3"], visits: MAX_VISITS });
  await keepBefore(page, PRACTICE_CHOICES_KEY, { bot: { network: await mistakBot(page), visits: 1, variety: "low" }, side: "blue", name: "" });
  await page.goto(atMistak("/practice"));
  await expect(status(page)).toHaveText(/^Takumi thinks/, { timeout: 120_000 });
  await expect(reserve(page).locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(reservePiece(page, "Flat")).toBeDisabled();
  await page.waitForTimeout(1_000);
  await expect(status(page)).toHaveText(/^Takumi thinks/); // still searching
  await page.getByRole("button", { name: "Abort", exact: true }).click();
  await page.getByRole("alertdialog", { name: "Abort" }).getByRole("button", { name: "Abort", exact: true }).click();
  const white = page.getByRole("button", { name: "Play as White" });
  await expect(white).toBeEnabled({ timeout: 60_000 });
  expect(await page.evaluate(key => localStorage.getItem(key), PRACTICE_GAME_KEY)).toBeNull();
  // The search that Abort cut leaves no move behind, and the next game starts with the player's turn
  await white.click();
  await playersTurn(page);
  await expect(moves(page)).toHaveCount(0);
  await expect(reservePiece(page, "Black's flat")).toHaveAttribute("aria-pressed", "true");
});

test.describe("by touch, on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("the reserve, a stack in hand and its way back, and a piece placed", async ({ page }) => {
    await practiceGameOn(page);
    const flat = reservePiece(page, "Flat"), wall = reservePiece(page, "Wall");
    expect((await flat.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(flat).toHaveAttribute("aria-pressed", "true");
    await flat.tap();
    await expect(wall).toHaveAttribute("aria-pressed", "true");
    await expect(status(page)).toHaveText("Tap an empty square to place a wall. To put it back, tap outside the board.");
    await page.keyboard.press("Escape");
    // White's flat on c3, in hand: a tap on its own square puts it back
    await square(page, "c3").tap();
    await expect(status(page)).toHaveText("You carry 1 piece. Tap a marked square to drop it, or c3 to stop.");
    await expect(reserve(page).locator('[aria-pressed="true"]')).toHaveCount(0); // a stack in hand: no piece
    await square(page, "c3").tap();
    await playersTurn(page);
    await wall.tap();
    await square(page, "b2").tap();
    await expect(moves(page)).toHaveCount(6, { timeout: 60_000 });
    await expect(square(page, "b2")).toHaveAccessibleName("b2: White's wall");
  });
});

test("Play the bot from here, on the Analysis board: the size and the moves are the game's start", async ({ page }) => {
  await mistakBot(page);
  await keepEngineOff(page);
  // The board after the record's last move: the Analysis board opens a record at its start without `at`
  await page.goto(atMistak(`/analysis#${new URLSearchParams({ record: THREE_MOVES, at: "3" })}`));
  await page.getByRole("button", { name: "Play the bot from here" }).click({ timeout: 120_000 });
  await expect(page.getByText("The game starts after the record's 3 moves.")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText("5x5, from the position.")).toBeVisible();
  await expect(page.getByRole("radio", { name: "6x6" })).toHaveCount(0);
  await page.getByLabel("Visits for each move").first().fill("1");
  await page.getByRole("button", { name: "Play as Black" }).click({ timeout: 120_000 });
  await playersTurn(page);
  await expect(page.getByRole("gridcell")).toHaveCount(25);
  await expect(moves(page)).toHaveText(["a1", "e5", "c3"]);
  await expect(page.getByRole("button", { name: "Take back" })).toBeDisabled(); // nothing of the player's yet
});

test("a start brought while a game is in progress: the player chooses, and Go on with mine keeps the game", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  const sent = await siteStore(page);
  await practiceGameOn(page); // a1 e5 c3 c2, the player White
  const keptMoves = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null")?.moves ?? null, PRACTICE_GAME_KEY);
  const bring = async () => {
    await page.goto("about:blank");
    await page.goto(atMistak(`/practice#${new URLSearchParams({ record: THREE_MOVES })}`));
  };
  await bring();
  const question = page.getByRole("dialog", { name: "Play from this position?" });
  await question.getByRole("button", { name: "Go on with mine" }).click({ timeout: 120_000 });
  await playersTurn(page);
  await expect(moves(page)).toHaveText(["a1", "e5", "c3", "c2"]);
  expect(await keptMoves()).toEqual(["a1", "e5", "c3", "c2"]);
  // Again, and Play from the position: the card, with the start brought
  await bring();
  await question.getByRole("button", { name: "Play from the position" }).click({ timeout: 120_000 });
  await expect(page.getByText("The game starts after the record's 3 moves.")).toBeVisible();
  // The game set aside is in Your games, unfinished (saveUnfinished): `*` ends its moves, and Mistak writes no Result tag
  // for it (writeTags)
  const records = () => page.evaluate(([name, store]) => new Promise<string[]>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(store)) { db.close(); resolve([]); return; }
      const all = db.transaction(store, "readonly").objectStore(store).getAll();
      all.onsuccess = () => { db.close(); resolve(all.result.map(g => String((g as { record: string }).record))); };
    };
  }), [NAME, STORES.games] as const);
  await expect.poll(records).toEqual([
    expect.stringMatching(/\[Event "Mistak practice"\][^]*\n1\. a1 e5\n2\. c3 c2 \*\n$/)]);
  await expect.poll(keptMoves).toBeNull(); // no game in progress
  // The site gets it as set aside
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ side: "white", outcome: "set_aside", result: "*" });
  expect(errors).toEqual([]);
});

test("the card's komi: half flats, each size's range, and a size that does not take the komi typed", async ({ page }) => {
  await mistakBot(page);
  await page.goto(atMistak("/practice"));
  const komi = page.getByRole("spinbutton", { name: "Komi" }), white = page.getByRole("button", { name: "Play as White" });
  const size = (name: string) => page.getByRole("radio", { name });
  await expect(white).toBeEnabled({ timeout: 120_000 });
  await expect(komi).toHaveValue("0");
  const type = async (value: string) => { await komi.fill(value); await komi.blur(); };
  // 6x6 takes up to 5 flats, and 5x5 up to 3
  await type("4.5");
  await expect(page.getByText("Black's flat count gets 4.5 flats.")).toBeVisible();
  await size("5x5").click();
  await expect(komi).toHaveValue("0");
  await type("4.5");
  await expect(page.getByRole("alert")).toHaveText("Type a multiple of 0.5 from -3 to 3.");
  await expect(white).toBeDisabled();
  // The text typed goes with the size, so the box shows the komi that the game gets
  await size("6x6").click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(komi).toHaveValue("0");
  await type("2.3");
  await expect(page.getByRole("alert")).toHaveText("Type a multiple of 0.5 from -5 to 5.");
  await type("2.5");
  await size("5x5").click();
  await expect(komi).toHaveValue("2.5"); // 5x5 takes it
  await page.getByLabel("Visits for each move").first().fill("1");
  await white.click();
  await playersTurn(page);
  const kept = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), PRACTICE_GAME_KEY);
  expect(kept).toMatchObject({ komi: 2.5, start: "x5/x5/x5/x5/x5 1 1" });
});

for (const failure of STORE_FAILURES) {
  test(`${NOT_KEPT[failure].title}: a game's end and Abort keep the game in this tab, and its review opens`,
       async ({ page }) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(String(e)));
    await keepPractice(page);
    // The review runs on the CPU at its fewest visits, with one worker
    await keepBefore(page, ENGINE_KEY, { on: true, visits: SMALLEST, review: "custom", customReview: SMALLEST,
                                        gpu: "off", workers: 1 });
    await failBeforeLoad(failure, page);
    await page.goto(atMistak("/practice"));
    await playersTurn(page);
    await failAfterLoad(failure, page);
    await end(page, "Abort");
    await expect(page.getByRole("button", { name: "Play as White" })).toBeVisible();
    await expectTabOnly(page, failure, true);
    await expect(page.getByText(/^The game you aborted is in/)).toBeVisible();
    await page.reload(); // the game kept before the load, again: its moves are in local storage
    await playersTurn(page);
    await end(page, "Resign");
    await expect(status(page)).toHaveText("You resigned. Takumi wins.");
    await expectTabOnly(page, failure);
    // The review opens with no load of the page: Takumi's workers end, and the review shows its labels
    await expectWorkersEnd(page, async () => {
      await page.getByRole("link", { name: "Review the game" }).click();
      await expectTabReview(page, failure);
    });
    // The page names the review's depth: the setting is in use
    await expect(page.getByText(`Review done: ${SMALLEST} visits a move.`)).toBeVisible({ timeout: 120_000 });
    expect(errors).toEqual([]);
  });
}

test.describe("a fault of the store", () => {
  lookLikeAVisitor();
  test("Abort's card says the fault, then until when, no line of a game in Your games, and no store_refused",
       async ({ page, context }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(String(e)));
    const sent = await answerPostHog(context);
    await keepBeacons(context);
    await keepPractice(page);
    await faultWrites(page); // each write fails for another reason than space: the tab holds the game
    await page.goto(atMistak("/practice"));
    await playersTurn(page);
    await end(page, "Abort");
    await expect(page.getByRole("button", { name: "Play as White" })).toBeVisible();
    await expectFaultEnd(page);
    await expect(page.getByText(/^The game you aborted is in/)).toHaveCount(0);
    // A load of the page sends the events that PostHog's client still holds (posthog.ts, keepBeacons): a fault is no
    // refusal
    await page.reload();
    await expectEndNotRefused(page, sent);
    expect(errors).toEqual([]);
  });
});

test("a fault of the store: the card after New game says it, the next game's review runs in this tab, and Abort after "
     + "a load says it again", async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await keepPractice(page);
  await keepBefore(page, PRACTICE_CHOICES_KEY, { bot: { network: await mistakBot(page), visits: 1, variety: "low" },
                                                side: "blue", name: "" });
  // The review runs on the CPU at its fewest visits, with one worker
  await keepBefore(page, ENGINE_KEY, { on: true, visits: SMALLEST, review: "custom", customReview: SMALLEST,
                                      gpu: "off", workers: 1 });
  await faultWrites(page); // each write fails for another reason than space: the tab holds the game
  await page.goto(atMistak("/practice"));
  await playersTurn(page);
  await end(page, "Resign");
  // The card for a new game says the fault of the last game
  await page.getByRole("button", { name: "New game" }).click();
  const white = page.getByRole("button", { name: "Play as White" });
  await expect(white).toBeVisible();
  await expectFaultEnd(page);
  // The next game, from the card: one move of the player's and one of the bot's, so not the moves of the game before,
  // which the tab holds
  await page.getByRole("radio", { name: "5x5" }).click();
  await white.click({ timeout: 120_000 });
  await playersTurn(page);
  await square(page, "a1").click();
  await expect(moves(page)).toHaveCount(2, { timeout: 60_000 });
  await playersTurn(page);
  await end(page, "Resign");
  await page.getByRole("link", { name: "Review the game" }).click();
  await expectFaultReview(page);
  // The next game's review, of its two moves: the game before has four. The engine's line has no data-path
  await expect(page.locator(".movelist .mv[data-path]")).toHaveCount(2, { timeout: 60_000 });
  // The page names the review's depth: the setting is in use
  await expect(page.getByText(`Review done: ${SMALLEST} visits a move.`)).toBeVisible({ timeout: 120_000 });
  // Abort, after a load of the page, so that the tab holds no game: the game kept before the load is on the board again
  await page.goto(atMistak("/practice"));
  await playersTurn(page);
  await end(page, "Abort");
  await expect(white).toBeVisible();
  await expectFaultEnd(page);
  await expect(page.getByText(/^The game you aborted is in/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test.describe("the games stored on the site", () => {
  /** Mistak's parts of the games stored on the site: its consent card, and its keys (src/lib/site.ts). */
  const store = practiceStore({ consent: "Help Mistak get better", consentKey: CONSENT_KEY,
                                numberKey: BROWSER_NUMBER_KEY, outboxKey: PRACTICE_OUTBOX_KEY });
  /** Resigns the game in progress (practiceGameOn's: the player White, four plies). */
  async function resign(page: Page) {
    await page.getByRole("button", { name: "Resign" }).click();
    await page.getByRole("alertdialog", { name: "Resign" }).getByRole("button", { name: "Resign" }).click();
    await expect(status(page)).toHaveText("You resigned. Takumi wins.");
  }

  test("Accept on the card: a game that ends goes to the site with the browser's number", { tag: "@consent" },
       async ({ page }) => {
    const sent = await siteStore(page);
    await practiceGameOn(page);
    await store.answer(page, "Accept");
    expect(await store.choice(page)).toEqual({ games: "granted" });
    await resign(page);
    await store.expectSentWithNumber(page, sent, { version: 1, side: "white", outcome: "resigned", result: "0-1",
                                                   brought: 0, bot: { visits: 1, variety: "low" } });
    expect(String(sent[0].record)).toMatch(/\[Size "5"\][^]*1\. a1 e5\n2\. c3 c2/);
  });

  test("blocked site data: Accept on the card, a game that ends goes to the site, and its review opens in this tab",
       { tag: "@consent" }, async ({ page }) => {
    const sent = await siteStore(page);
    await blockStorage(page); // the browser opens no database: the tab holds the game
    await practiceGameOn(page);
    await store.answer(page, "Accept");
    await resign(page);
    await store.expectSentWithNumber(page, sent, { outcome: "resigned", result: "0-1" });
    await expectTabOnly(page, "blocked");
    await page.getByRole("link", { name: "Review the game" }).click();
    await expectTabReview(page, "blocked");
  });

  test.describe("a fault of the store", () => {
    lookLikeAVisitor();
    test("Accept on the card, a game that ends goes to the site, the end says the fault as before, its review opens in "
         + "this tab, and no store_refused", { tag: "@consent" }, async ({ page, context }) => {
      const events = await answerPostHog(context);
      await keepBeacons(context);
      const sent = await siteStore(page);
      await faultWrites(page); // each write fails for another reason than space: the tab holds the game
      await practiceGameOn(page);
      await store.answer(page, "Accept");
      await resign(page);
      await store.expectSentWithNumber(page, sent, { outcome: "resigned", result: "0-1" });
      await expectFaultEnd(page);
      await page.getByRole("link", { name: "Review the game" }).click();
      await expectFaultReview(page);
      // A load of the page sends the events that PostHog's client still holds: a fault is no refusal, also after the
      // visitor's choice, which lets store_refused go
      await page.reload();
      await expectEndNotRefused(page, events);
    });
  });

  test("Decline on the card: a game that ends goes with no number", { tag: "@consent" }, async ({ page }) => {
    const sent = await siteStore(page);
    await practiceGameOn(page, { human: 1, moves: ["a1", "e5", "c3"] });
    await store.answer(page, "Decline");
    await resign(page);
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
    expect(sent[0]).toMatchObject({ browser: null, side: "black", outcome: "resigned", result: "1-0" });
    expect(await store.number(page)).toBeNull();
  });

  test("the Privacy page deletes the games sent with the browser's number, and forgets the number", async ({ page }) => {
    test.skip(!MISTAK, NO_MISTAK);
    const number = "3f2e1d0c-9b8a-4765-8432-10fedcba9876";
    await keepBefore(page, CONSENT_KEY, { games: "granted" });
    await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [BROWSER_NUMBER_KEY, number]);
    const deletes = await siteDeletes(page, 3);
    await page.goto(atMistak("/privacy"));
    await expect(page.getByRole("heading", { name: "Your games against Takumi" })).toBeVisible();
    await page.getByRole("button", { name: "Delete my practice games" }).click({ timeout: 30_000 });
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Deleted 3 games." })).toBeVisible();
    expect(deletes).toEqual([{ browser: number }]);
    expect(await store.number(page)).toBeNull();
    await expect(page.getByRole("button", { name: "Delete my practice games" })).toHaveCount(0);
  });

  test("the Privacy page's delete also takes the waiting games with the number, and no other", async ({ page }) => {
    test.skip(!MISTAK, NO_MISTAK);
    await store.expectDeleteTakesWaiting(page, atMistak("/privacy"));
  });

  test("while the site has no database (503), the game waits in the browser, and no line tells of an error", async ({ page }) => {
    const sent = await siteStore(page, 503);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(String(e)));
    await practiceGameOn(page);
    await resign(page);
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(1);
    await expect(page.getByRole("link", { name: "Review the game" })).toBeVisible(); // the game is in Your games
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByText(/did not|could not/i)).toHaveCount(0);
    expect(await store.waiting(page)).toEqual([expect.objectContaining({ browser: null, outcome: "resigned" })]);
    // A later visit sends it again, and it still waits
    await page.goto(atMistak("/about"));
    await expect.poll(() => sent.length, { timeout: 30_000 }).toBe(2);
    expect(await store.waiting(page)).toHaveLength(1);
    expect(errors).toEqual([]);
  });
});
