// Learning from mistakes on Hedge School's review (docs/design/35-learning-from-mistakes.md): the Report's buttons,
// each state of the card, and that the page holds the engine's best turn nowhere while a mistake is not solved: not in
// its text, its tooltips, its labels for a screen reader, its title or its address, and not on the board. The game is
// the layout test's, with made-up results where a case names them (learn-review.ts), and the engine is off, so that
// nothing searches. The last two cases run the real engine on the CPU. Run: npx playwright test tests/learn.spec.ts.
import { expect, test, type Page } from "./page-log.ts";
import { BAD_TRY, BLUNDER, FIXTURE, GAME_TURN, GOOD_TRY, MOVES, answerAt, bestTurn, board, card, cardIs, learnFile, openLearn,
         playEdges } from "./learn-review.ts";
import { armFault, failOnce } from "./engine-fault.ts";
import { toMove } from "./move-header.ts";
import { EARLIER_REVIEWED, earlierReview, openReviewFile, type ReviewFileInput } from "./review-file.ts";
import { loadStoredFile, noReview } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, openMistakReview } from "./mistak-review.ts";

const OFF = { on: false }, SECOND = 39; // the start of Blue's turn 21, a Blunder where `wins` says so
const TWO = { [SECOND]: 0.5 }; // Blue's win chance there, made up: turn 21 then loses about 0.47
const TRIES = [{ from: BLUNDER, turn: GOOD_TRY, blueWin: 0.45 }, { from: BLUNDER, turn: BAD_TRY, blueWin: 0.3 }];

async function open(page: Page, file: ReviewFileInput, { display = {}, engine = OFF as object, width = 1376, height = 952 } = {}) {
  await page.setViewportSize({ width, height });
  await openReviewFile(page, file, { engine, display, consent: { games: "denied" } });
}
/** Fails where the page holds one of `edges` anywhere: its elements with their attributes, its title and its
 *  address. */
async function noName(page: Page, state: string, edges = answerAt(BLUNDER)) {
  expect(edges.length, "an answer to look for").toBeGreaterThan(0);
  const all = [await page.content(), await page.title(), decodeURIComponent(page.url())].join("\n");
  for (const edge of edges) expect(all.includes(edge), `${state}: the page holds ${edge}`).toBe(false);
}
/** The same, and the board draws none of the engine's choices, which it shows without their names. */
async function noAnswer(page: Page, state: string, edges = answerAt(BLUNDER)) {
  await noName(page, state, edges);
  await expect(board(page).locator(".candidate, .line-edge, .preview"), `${state}: the board's marks`).toHaveCount(0);
  await expect(page.locator("section.side table"), `${state}: the candidates' or the book's table`).toHaveCount(0);
}
/** What the page shows of a position's value: the win-chance bar and the engine header's margin. */
const values = (page: Page) => page.locator("main.review").evaluate(main => {
  const text = (main as HTMLElement).innerText;
  return [...(text.match(/[<>]?\d+\.\d%/g) ?? []).slice(0, 2), /Expected final margin[^\n]*/.exec(text)?.[0]];
});
const text = (page: Page) => card(page).getByRole("status");
const button = (page: Page, name: string) => card(page).getByRole("button", { name, exact: true });
const status = (page: Page) => page.locator(".step-dock p").first();

test("the card goes through its states, and the page holds no answer until a mistake has its outcome", async ({ page }) => {
  await open(page, learnFile({ wins: TWO, tries: TRIES }));
  await expect(page.getByRole("button", { name: "Learn from Red's mistakes (0)" })).toBeVisible();
  // Without the mode, the page shows the answer: the search of the page finds it
  await toMove(page, BLUNDER);
  for (const edge of answerAt(BLUNDER)) expect(await page.content()).toContain(edge);
  const start = await values(page);

  await page.getByRole("button", { name: "Learn from Blue's mistakes (2)" }).click();
  await cardIs(page, "find");
  await expect(card(page)).toContainText("Blue's mistakes");
  await expect(card(page)).toContainText("1 / 2");
  await expect(text(page)).toHaveText("Blue played 7. G10-J13 H13-L14. Find a better turn for Blue.");
  await expect(board(page).locator(".ghost")).toHaveCount(2);
  await expect(status(page)).toContainText(`Edge ${BLUNDER + 1} of 120`);
  await noAnswer(page, "Find");
  await noAnswer(page, "Find, the second mistake", answerAt(SECOND));

  await playEdges(page, GOOD_TRY.slice(0, 1));
  await cardIs(page, "first");
  await expect(text(page)).toHaveText("First edge: D9-G6. Play the second edge.");
  expect(await values(page), "after a first edge").toEqual(start);
  await noAnswer(page, "After a first edge");
  await button(page, "Take back").click();
  await cardIs(page, "find");

  // A turn with no stored result waits for the engine, which is off
  await playEdges(page, ["D9-G6", "G10-H12"]); // BAD_TRY in the other order has no result of its own
  await cardIs(page, "off");
  await expect(text(page)).toHaveText("The engine is off. To evaluate your turn, set the engine switch to on.");
  expect(await values(page), "a try before its verdict").toEqual(start);
  await expect(board(page).locator(".mark")).toHaveCount(0);
  await noAnswer(page, "The engine is off");
  await button(page, "Take back").click();
  await expect(page.locator("button.mv").filter({ hasText: "G10-H12" })).toHaveCount(0); // the try left the tree

  await playEdges(page, BAD_TRY);
  await cardIs(page, "refused");
  await expect(text(page)).toHaveText(/^This turn loses 16\.\d% of win chance\. Try another turn for Blue\.$/);
  await expect(status(page)).toContainText(`Edge ${BLUNDER + 1} of 120`); // the board went back
  await noAnswer(page, "Refused");

  await playEdges(page, GAME_TURN);
  await cardIs(page, "game");
  await expect(text(page)).toHaveText("This is the turn from the game. Try another turn for Blue.");
  await noAnswer(page, "The game's turn");

  await playEdges(page, GOOD_TRY);
  await cardIs(page, "accepted");
  await expect(text(page)).toHaveText(new RegExp(`^Good turn\\. It loses 1\\.\\d% of win chance\\. The engine's best turn: ${bestTurn(BLUNDER).join(" ")}\\.$`));
  await expect(status(page)).toContainText(`A variation from edge ${BLUNDER + 1}`); // the board stays on the turn
  await expect(page.locator("tr[data-rank]").first()).toBeVisible(); // the candidates came back, under the card
  await noName(page, "Accepted, the second mistake", answerAt(SECOND));

  await button(page, "Next mistake").click();
  await cardIs(page, "find");
  await expect(card(page)).toContainText("2 / 2");
  await noAnswer(page, "Find, 2 of 2", answerAt(SECOND));
  await page.keyboard.press("ArrowLeft");
  await cardIs(page, "elsewhere");
  await expect(text(page)).toHaveText("You are at another position.");
  await button(page, "Back to the mistake").click();
  await cardIs(page, "find");
  await button(page, "Show the solution").click();
  await cardIs(page, "solution");
  await expect(text(page)).toHaveText(`The engine's best turn: ${bestTurn(SECOND).join(" ")}.`);
  await expect(status(page)).toContainText(`A variation from edge ${SECOND + 1}`);
  await button(page, "Finish").click(); // the last mistake: the summary comes
  await cardIs(page, "end");
  await expect(text(page)).toHaveText("You finished Blue's mistakes: 1 solved, 1 solution shown, 0 skipped.");
  await button(page, "Red's mistakes").click();
  await cardIs(page, "none");
  await expect(text(page)).toHaveText("Red has no Mistakes and no Blunders.");
  await button(page, "Close").click();
  await expect(card(page)).toHaveCount(0);
});

test("the engine's best turn is accepted, and a skipped mistake counts as skipped", async ({ page }) => {
  await open(page, learnFile({ wins: TWO }));
  await openLearn(page);
  await playEdges(page, bestTurn(BLUNDER));
  await cardIs(page, "best");
  await expect(text(page)).toHaveText("This is the engine's best turn.");
  await button(page, "Next mistake").click();
  await button(page, "Skip").click();
  await expect(text(page)).toHaveText("You finished Blue's mistakes: 1 solved, 0 solutions shown, 1 skipped.");
  await button(page, "Start again").click();
  await cardIs(page, "find");
  await noAnswer(page, "Started again: the accepted turn is a variation of the game");
});

test("the keys give no answer and do not leave the mistake, and the left arrow takes a try back whole", async ({ page }) => {
  await open(page, learnFile());
  await openLearn(page);
  for (const key of ["Space", "x", "o", "ArrowRight", "j"]) {
    await page.keyboard.press(key);
    await cardIs(page, "find");
    await expect(status(page), key).toContainText(`Edge ${BLUNDER + 1} of 120`);
    await noAnswer(page, `the key ${key}`);
  }
  await expect(page.getByRole("button", { name: "Show threat" })).toBeDisabled();
  for (const [key, edges] of [["ArrowLeft", 1], ["Escape", 1], ["ArrowLeft", 2], ["k", 2], ["Escape", 2]] as const) {
    await playEdges(page, GOOD_TRY.slice(0, edges));
    await cardIs(page, edges === 1 ? "first" : "off");
    await page.keyboard.press(key);
    await cardIs(page, "find");
    await expect(status(page), `${key} after ${edges}`).toContainText(`Edge ${BLUNDER + 1} of 120`);
  }
  // The other keys work as before
  await page.keyboard.press("End");
  await cardIs(page, "elsewhere");
});

test("a candidate pinned and a threat asked for before the mode opens give no answer in it", async ({ page }) => {
  await open(page, learnFile());
  const threat = page.getByRole("button", { name: "Show threat" }), drawn = board(page).locator(".line-edge");
  await toMove(page, BLUNDER);
  await page.locator("tr[data-rank]").first().click(); // pinned: its line stays on the board
  await expect(drawn).not.toHaveCount(0);
  await page.keyboard.press("x");
  await expect(threat).toHaveAttribute("aria-pressed", "true");
  await openLearn(page);
  await cardIs(page, "find");
  await noAnswer(page, "Find, with a candidate pinned and the threat on before");
  await expect(threat).toBeDisabled();
  await expect(threat).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("ArrowLeft");
  await cardIs(page, "elsewhere");
  await expect(threat).toHaveAttribute("aria-pressed", "true"); // the switch is as the player left it
});

test("a move of the player's own after a whole try leaves it, and its line stays as a variation", async ({ page }) => {
  await open(page, learnFile());
  await openLearn(page);
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "off");
  await playEdges(page, ["N12-Q11"]); // Red's edge, as in the game
  await cardIs(page, "elsewhere");
  await expect(status(page)).toContainText("A variation from edge 12");
  await expect(page.locator("button.mv[aria-current=location]")).toHaveAttribute("title", /N12-Q11/);
});

test("the page hides each answer at other positions too: between the two edges, and in a line from before", async ({ page }) => {
  await open(page, learnFile({ wins: TWO }));
  // The engine's line from the position before Red's turn 6 goes through the mistake's start: the game's Red played it
  await toMove(page, BLUNDER - 1);
  const line = page.getByRole("group", { name: "The engine's line" }), edges = line.locator("[data-line-edge]");
  await expect(edges.first()).toBeVisible();
  await expect(edges.first()).toHaveAttribute("title", new RegExp(MOVES[BLUNDER - 1]));
  expect(await edges.count(), "the line goes on past the mistake's start").toBeGreaterThan(1);
  await openLearn(page);
  await toMove(page, BLUNDER - 1);
  await cardIs(page, "elsewhere");
  await expect(page.locator("tr[data-rank]").first()).toBeVisible(); // elsewhere the page is as usual
  await expect(edges).toHaveCount(1); // up to the mistake's start, and no further
  for (const [n, start] of [[BLUNDER + 1, BLUNDER], [SECOND, SECOND], [SECOND + 1, SECOND]]) {
    await page.locator(`button.mv[data-path="${MOVES.slice(0, n).join(" ")}"]`).click();
    await page.mouse.move(2, 2); // off the list, where the pointer shows a move's preview
    await expect(status(page)).toContainText(`Edge ${n + 1} of 120`);
    await noAnswer(page, `position ${n}`, answerAt(start));
  }
});

test("the opening book's table is not on the page at a mistake that the book holds", async ({ page }) => {
  await open(page, "tests/fixtures/book-left-review.json"); // Blue left the book at turn 3, with a Blunder
  const book = page.getByRole("region", { name: "Opening book" }), row = page.getByRole("button", { name: /^The game left the book at turn 3/ });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click(); // to the mistake's start, with the book's table on
  const moves = book.locator("tr[data-move]");
  await expect(moves.first()).toBeVisible();
  const names = await moves.evaluateAll(rows => rows.map(r => r.getAttribute("data-move")!));
  const game = await page.locator("button.mv").evaluateAll(es => es.map(e => e.textContent!.trim().replace(/x$/, "")));
  const answers = names.flatMap(n => n.split(" ")).filter(edge => !game.includes(edge));
  await openLearn(page);
  await cardIs(page, "find");
  await expect(status(page)).toContainText("Edge 4 of 24");
  await expect(book).toHaveCount(0);
  await noAnswer(page, "Find, in the book", answers);
  await page.keyboard.press("o");
  await noAnswer(page, "the key o, in the book", answers);
  await page.keyboard.press("ArrowLeft");
  await cardIs(page, "elsewhere");
  await expect(book).toBeVisible(); // elsewhere the page is as usual
  await row.click();
  await cardIs(page, "find");
  await noAnswer(page, "the Report's row, in the book", answers);
});

test("a turn found in an earlier visit is no variation on the page until its mistake is solved", async ({ page }) => {
  const line = [...MOVES.slice(0, BLUNDER), ...bestTurn(BLUNDER)];
  await open(page, learnFile({ branches: [line] }));
  const kept = page.locator(`button[data-path="${line.join(" ")}"]`);
  await expect(kept.first()).toBeAttached();
  await openLearn(page);
  await expect(kept).toHaveCount(0);
  await noAnswer(page, "a kept variation");
  await playEdges(page, bestTurn(BLUNDER).slice(0, 1)); // the try begins as the kept turn: its second edge stays out
  await expect(kept).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await button(page, "Show the solution").click();
  await expect(kept.first()).toBeAttached();
});

test("a try along a turn that the player had evaluated shows no quality label before its verdict", async ({ page }) => {
  const line = [...MOVES.slice(0, BLUNDER), ...GOOD_TRY], last = page.locator(`button.mv[data-path="${line.join(" ")}"]`);
  // 300 visits give a label, and no verdict yet: the review's depth is 512. A loss of 0.08 is an Inaccuracy, which the
  // move list shows
  await open(page, learnFile({ branches: [line], judged: true, tries: [{ from: BLUNDER, turn: GOOD_TRY, blueWin: 0.38, visits: 300 }] }));
  await last.click();
  await page.mouse.move(2, 2);
  await expect(board(page).locator(".mark")).toHaveCount(2); // the turn's label, on both its edges
  const labels = page.locator(`button[data-path="${line.join(" ")}"]`);
  await expect(labels).toHaveCount(2); // the move, and the turn's label
  await openLearn(page);
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "off");
  await expect(board(page).locator(".mark")).toHaveCount(0);
  await expect(labels).toHaveCount(1);
});

test("by edge, each mistake is an edge, and the position after the turn's first edge starts it", async ({ page }) => {
  await open(page, learnFile(), { display: { judge: "edge" } });
  await openLearn(page);
  await expect(text(page)).toHaveText("Blue played 7... H13-L14. Find a better edge for Blue.");
  await expect(status(page)).toContainText(`Edge ${BLUNDER + 2} of 120`);
  await noAnswer(page, "Find, by edge", answerAt(BLUNDER + 1).slice(0, 1));
  await playEdges(page, bestTurn(BLUNDER + 1).slice(0, 1));
  await cardIs(page, "best");
  await expect(text(page)).toHaveText("This is the engine's best edge.");
});

test("a change of Review by or Review for closes the mode, and the Report follows Review for", async ({ page }) => {
  await open(page, learnFile());
  await openLearn(page);
  await playEdges(page, GOOD_TRY.slice(0, 1));
  await page.getByRole("button", { name: "Display settings" }).click();
  await page.getByRole("radio", { name: "Edge", exact: true }).first().click();
  await page.getByRole("button", { name: "Display settings" }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(status(page)).toContainText(`Edge ${BLUNDER + 1} of 120`); // the try's position is gone
  await openLearn(page);
  await cardIs(page, "find");
  await page.getByRole("button", { name: "Display settings" }).click();
  await page.getByRole("radio", { name: "Red", exact: true }).click();
  await page.getByRole("button", { name: "Display settings" }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Learn from/ })).toHaveText([/^Learn from Red's mistakes/]);
});

test("the Report's buttons wait for the labels", async ({ page }) => {
  await open(page, learnFile({ drop: [60] }));
  await expect(page.getByText("Ready when the review is done")).toBeVisible();
  await expect(page.getByRole("button", { name: "Learn from Blue's mistakes" })).toBeDisabled();
});

test("in a review snapshot, the Report's button lights the bar that has Review again", async ({ page }) => {
  await open(page, earlierReview(FIXTURE));
  const bar = page.getByRole("status").filter({ hasText: EARLIER_REVIEWED }).or(page.locator("[role=status]", { has: page.getByText(EARLIER_REVIEWED) })).first();
  await expect(bar).toBeVisible();
  await expect(bar).not.toHaveClass(/border-accent/);
  await openLearn(page);
  await expect(bar).toHaveClass(/border-accent/);
  await expect(card(page)).toHaveCount(0);
});

for (const [width, height] of [[360, 640], [800, 900], [1260, 900]]) {
  test(`at ${width} pixels, the card has one height in all its states`, async ({ page }) => {
    await open(page, learnFile({ wins: TWO, tries: TRIES }), { width, height });
    await openLearn(page);
    const heights: Record<string, number> = {};
    /** The card's height, and that each of its parts holds what it shows. */
    async function measure(step: string) {
      await cardIs(page, step);
      heights[step] = await card(page).evaluate(e => e.getBoundingClientRect().height);
      const cut = await card(page).locator("p, div").evaluateAll(es => es.filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
        .map(e => e.textContent));
      expect(cut, `${step}: a part of the card is cut`).toEqual([]);
      if (width === 360) { // the fixed bar repeats the state, in a sentence of the card's
        const short = (await status(page).textContent())!.trim();
        expect(await text(page).textContent(), step).toContain(short);
      }
    }
    await measure("find");
    await playEdges(page, GOOD_TRY.slice(0, 1));
    await measure("first");
    await page.keyboard.press("Escape");
    await playEdges(page, ["D9-G6", "G10-H12"]);
    await measure("off");
    await page.keyboard.press("Escape");
    await playEdges(page, BAD_TRY);
    await measure("refused");
    await playEdges(page, GAME_TURN);
    await measure("game");
    await playEdges(page, GOOD_TRY);
    await measure("accepted");
    await button(page, "Next mistake").click();
    await page.keyboard.press("ArrowLeft");
    await measure("elsewhere");
    await button(page, "Back to the mistake").click();
    await button(page, "Show the solution").click();
    await measure("solution");
    await button(page, "Finish").click();
    await measure("end");
    await button(page, "Red's mistakes").click();
    await measure("none");
    expect(new Set(Object.values(heights)).size, JSON.stringify(heights)).toBe(1);
  });
}

// The switch `noLearn` (packages/review/src/game.ts) keeps the buttons out until these sites' own tickets
test("Cyanotype's Report has no button of the mode yet", async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await page.setViewportSize({ width: 1376, height: 952 });
  await loadStoredFile(page);
  await expect(page.getByRole("cell", { name: "Accuracy", exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/^Learn from/)).toHaveCount(0);
});
test("Mistak's Report has no button of the mode yet", async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await page.setViewportSize({ width: 1376, height: 952 });
  await openMistakReview(page);
  await expect(page.getByRole("cell", { name: "Accuracy", exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/^Learn from/)).toHaveCount(0);
});

// The real engine, on the CPU
test("a try is evaluated by a search, and its verdict comes", async ({ page }) => {
  await open(page, learnFile(), { engine: { on: true, gpu: "off", workers: 1 } });
  await openLearn(page);
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "evaluating", 60_000);
  await expect(text(page)).toHaveText("Evaluating your turn…");
  await expect(card(page).getByRole("progressbar")).toBeVisible();
  await noAnswer(page, "Evaluating");
  await expect(card(page)).toHaveAttribute("data-learn", /^(accepted|refused)$/, { timeout: 120_000 });
});

test("where the engine fails in the try's search, the card says so in the page's own words", async ({ page }) => {
  await failOnce(page, "search", false);
  await open(page, learnFile(), { engine: { on: true, gpu: "off", workers: 1 } });
  await openLearn(page);
  await armFault(page);
  await playEdges(page, GOOD_TRY);
  await expect(text(page)).toHaveText("The engine has an error. Load the page again.", { timeout: 60_000 });
  await cardIs(page, "waiting");
  await noAnswer(page, "The engine failed");
  await button(page, "Take back").click();
  await cardIs(page, "find");
});
