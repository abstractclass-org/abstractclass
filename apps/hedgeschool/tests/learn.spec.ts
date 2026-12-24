// Learning from mistakes on Hedge School's review (docs/design/35-learning-from-mistakes.md): the Report's buttons,
// each state of the card, and that the page holds the engine's best turn nowhere while a mistake is not solved: not in
// its text, its tooltips, its labels for a screen reader, its title or its address, and not on the board, also once a hint
// shows: the last one gives one point. The game is the layout test's, with made-up results where a case names them
// (learn-review.ts), and the engine is off, so that nothing searches. The last cases run the real engine on the CPU.
// Run: npx playwright test tests/learn.spec.ts.
import { expect, test, type Page } from "./page-log.ts";
import { BAD_TRY, BLUNDER, EDGE_TRIES, FIRST_EDGE_RIGHT, FIXTURE, GAME_TURN, GOOD_TRY, MOVES, OFF_TRY, OTHER_ORDER,
         SECOND, SHALLOW_TRIES, TRIES, TWO, answerAt, bestTurn, board, button, card, cardIs, learnFile, openLearn,
         playEdges, status, text } from "./learn-review.ts";
import { armFault, failOnce, faultMaps, mapHeld } from "./engine-fault.ts";
import { DISPLAY_KEY } from "../src/lib/keys.ts";
import { toMove } from "./move-header.ts";
import { EARLIER_REVIEWED, earlierReview, openReviewFile, type ReviewFileInput } from "./review-file.ts";
import { MISTAK, NO_MISTAK, openMistakReview } from "./mistak-review.ts";

const OFF = { on: false }, ON = { on: true, gpu: "off", workers: 1 };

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
/** The area map's signs of a fall: the map of After vs before, as the board draws it. */
const falls = (page: Page) => board(page).locator("rect[fill*='-fall']");
const ring = (page: Page) => board(page).locator("circle.ring");
/** The style that the area map's switch shows. */
const mapStyle = (page: Page) => page.getByRole("radiogroup", { name: "Area map style" }).getByRole("radio", { checked: true });
/** The edges' names in the card's text that a line breaks at some width up to the text's own. The widths are many, so that
 *  the answer does not depend on where the lines of one font end. */
const brokenNames = (page: Page) => text(page).evaluate(p => {
  const broken = new Set<string>(), full = p.clientWidth, walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), nodes: Node[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (let width = full; width >= 90; width -= 4) {
    p.style.width = `${width}px`;
    for (const node of nodes) for (const name of node.textContent!.matchAll(/\b[A-T]\d+-[A-T]\d+/g)) {
      const range = document.createRange();
      range.setStart(node, name.index);
      range.setEnd(node, name.index + name[0].length);
      if (new Set([...range.getClientRects()].map(r => r.top)).size > 1) broken.add(name[0]);
    }
  }
  p.style.width = "";
  return [...broken];
});
const MAP_WORDS = "The minus signs show where the game's turn lost area for Blue. Find a better turn for Blue.";
/** Fails where the card names an end of `edges`, but for the point `but`, or where the ring is not on that point alone. */
async function onlyPoint(page: Page, but: string | null, edges: string[]) {
  const said = await text(page).textContent();
  for (const point of new Set(edges.flatMap(edge => edge.split("-")))) expect(new RegExp(`\\b${point}\\b`).test(said!), `the card names ${point}`).toBe(point === but);
  await expect(ring(page)).toHaveCount(but ? 1 : 0);
  if (!but) return;
  const centre = (circle: ReturnType<typeof ring>) => circle.evaluate(e => [e.getAttribute("cx"), e.getAttribute("cy")]);
  expect(await centre(ring(page)), "the ring's point").toEqual(await centre(board(page).locator(`circle.hit[aria-label='${but}']`)));
}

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
  await playEdges(page, OFF_TRY);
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

test("the first hint is the area map of the game's turn, the second one point, and neither gives more of the answer", async ({ page }) => {
  await open(page, learnFile({ wins: TWO, tries: TRIES }));
  await openLearn(page);
  await expect(falls(page)).toHaveCount(0);
  await button(page, "Hint").click();
  await expect(text(page)).toHaveText(MAP_WORDS);
  await expect(falls(page)).not.toHaveCount(0);
  await expect(mapStyle(page)).toHaveAccessibleName("After vs before");
  await expect(page.locator(".map-legend")).toContainText("After turn 7 vs before it:");
  await expect(board(page).locator(".ghost")).toHaveCount(2);
  await noAnswer(page, "After the first hint");
  await onlyPoint(page, null, bestTurn(BLUNDER));
  // The map's switch and keys work on the hint's map, and leave the player's own setting as it is
  await page.keyboard.press("t");
  await expect(falls(page)).toHaveCount(0);
  await page.keyboard.press("t");
  await expect(falls(page)).not.toHaveCount(0);

  await button(page, "Next hint").click();
  await expect(text(page)).toHaveText("The engine's best turn starts at D9 (the ring). Find a better turn for Blue.");
  await expect(falls(page)).not.toHaveCount(0);
  await noAnswer(page, "After the second hint");
  await onlyPoint(page, "D9", bestTurn(BLUNDER));
  await expect(button(page, "Next hint")).toBeDisabled();

  await playEdges(page, GOOD_TRY.slice(0, 1)); // the hint was the first edge's: its ring goes, and the map stays
  await expect(ring(page)).toHaveCount(0);
  await expect(falls(page)).not.toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(ring(page)).toHaveCount(1);
  await playEdges(page, BAD_TRY);
  await cardIs(page, "refused");
  await expect(text(page)).toHaveText(/^This turn loses/); // the verdict's words, with the hints still on the board
  await expect(ring(page)).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  await cardIs(page, "elsewhere");
  await expect(falls(page).or(ring(page))).toHaveCount(0);
  await expect(mapStyle(page)).toHaveAccessibleName("Area map off"); // the player's own setting
  await button(page, "Back to the mistake").click();
  await expect(ring(page)).toHaveCount(1);
  await button(page, "Skip").click();
  await expect(falls(page).or(ring(page))).toHaveCount(0);
  await expect(button(page, "Hint")).toBeEnabled();
  await noAnswer(page, "The next mistake", answerAt(SECOND));
});

test("a hint's map that the player hides stays hidden until the mistake is solved, and the player's own setting stays", async ({ page }) => {
  await open(page, learnFile({ tries: TRIES }));
  const own = () => page.evaluate(key => localStorage.getItem(key), DISPLAY_KEY), before = await own();
  await openLearn(page);
  await button(page, "Hint").click();
  await expect(falls(page)).not.toHaveCount(0);
  await page.keyboard.press("t");
  const hidden = async (when: string) => {
    await expect(mapStyle(page), when).toHaveAccessibleName("Area map off");
    await expect(falls(page), when).toHaveCount(0);
  };
  await hidden("after the key t");
  await playEdges(page, BAD_TRY);
  await cardIs(page, "refused");
  await hidden("after a try");
  await button(page, "Show the enemy's answer").click();
  await button(page, "Show the enemy's answer").click();
  await hidden("after the enemy's answer");
  await page.keyboard.press("ArrowLeft");
  await button(page, "Back to the mistake").click();
  await hidden("after another position");
  await page.keyboard.press("Shift+T"); // the next style shows the map again
  await expect(mapStyle(page)).not.toHaveAccessibleName("Area map off");
  await page.keyboard.press("t");
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "accepted");
  await button(page, "Show the game's turn").click();
  await expect(mapStyle(page)).toHaveAccessibleName("After vs before"); // the button's own map
  await expect(falls(page)).not.toHaveCount(0);
  await button(page, "Close").click();
  await hidden("after the mode");
  expect(await own()).toBe(before);
});

test("a hint after a refused turn takes the place of its words, and by edge the words name the edge", async ({ page }) => {
  await open(page, learnFile({ tries: TRIES }));
  await openLearn(page);
  await playEdges(page, BAD_TRY);
  await cardIs(page, "refused");
  await button(page, "Hint").click();
  await cardIs(page, "refused");
  await expect(text(page)).toHaveText(MAP_WORDS.replace("Find a better turn", "Try another turn"));
  await page.getByRole("button", { name: "Display settings" }).click();
  await page.getByRole("radio", { name: "Edge", exact: true }).first().click();
  await page.getByRole("button", { name: "Display settings" }).click();
  await openLearn(page);
  await button(page, "Hint").click();
  await expect(text(page)).toHaveText(MAP_WORDS.replaceAll("turn", "edge"));
  await expect(page.locator(".map-legend")).toContainText("After 7... H13-L14 vs before it:");
});

test("where the game's first edge is right, the last hint names the second one", async ({ page }) => {
  // After the game's first edge, the engine's own first choice is D9-F6
  const answer = ["D9-F6", "F6-G9"];
  await open(page, learnFile({ first: FIRST_EDGE_RIGHT }));
  await openLearn(page);
  await button(page, "Hint").click();
  await expect(text(page)).toHaveText(MAP_WORDS); // it does not say yet that an edge is right
  await noAnswer(page, "After the first hint, the first edge right", answer);
  await button(page, "Next hint").click();
  await expect(text(page)).toHaveText("The first edge of the game's turn is right. Find a different second edge. It starts at D9 (the ring).");
  await noAnswer(page, "After the second hint, the first edge right", answer);
  await onlyPoint(page, "D9", answer);
  await playEdges(page, GAME_TURN.slice(0, 1));
  await expect(ring(page)).toHaveCount(1); // the second edge is still to find
});

test("with no maps and the engine off, the ring is the first hint and the only one", async ({ page }) => {
  // The line whole at once: drawn one edge at a time, its four edges take 1.5 s at least, and more on a busy machine
  await open(page, learnFile({ maps: false }), { display: { lineSteps: false } });
  await openLearn(page);
  await button(page, "Hint").click();
  await onlyPoint(page, "D9", bestTurn(BLUNDER));
  await expect(falls(page)).toHaveCount(0);
  await expect(button(page, "Hint")).toBeDisabled();
  await noAnswer(page, "The only hint");
  await button(page, "Show the solution").click();
  await button(page, "Show the game's turn").click(); // the line alone
  await expect(board(page).locator(".line-edge")).toHaveCount(4);
  await expect(falls(page)).toHaveCount(0);
});

test("the enemy's answer to a refused turn shows on the board until the player plays on", async ({ page }) => {
  await open(page, learnFile({ tries: TRIES }), { display: { lineSteps: false } });
  await openLearn(page);
  await playEdges(page, BAD_TRY);
  await cardIs(page, "refused");
  const drawn = board(page).locator(".line-edge"), show = button(page, "Show the enemy's answer");
  await expect(drawn).toHaveCount(0);
  await expect(show).toHaveAttribute("aria-pressed", "false");
  await show.click();
  await expect(show).toHaveAttribute("aria-pressed", "true");
  await expect(board(page).locator(".line-edge.p0")).toHaveCount(2);
  await expect(board(page).locator(".line-edge.p1")).toHaveCount(2);
  await expect(text(page)).toHaveText(/^This turn loses 16\.\d% of win chance\. Red's best answer: N12-Q11 N11-Q11\.$/);
  await expect(status(page)).toHaveText(`Preview: 4 edges, numbered from the position after edge ${BLUNDER}.`);
  await noName(page, "The enemy's answer");
  await expect(board(page).locator(".candidate, .ghost")).toHaveCount(0);
  // An edge that the player begins takes the line off the board, and Escape brings it back
  await board(page).locator("circle.hit[aria-label='D9']").click();
  await expect(drawn).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(drawn).toHaveCount(4);
  await show.click();
  await expect(drawn).toHaveCount(0);
  await expect(text(page)).toHaveText(/Try another turn for Blue\.$/);
  await show.click();
  await playEdges(page, GAME_TURN);
  await cardIs(page, "game");
  await expect(show).toHaveCount(0);
  await expect(drawn).toHaveCount(0);
});

test("after a solved mistake, the game's turn shows with its cost, the answer to it and the area map", async ({ page }) => {
  // A display setting that draws no variation under the pointer does not hide the line of the card
  await open(page, learnFile({ tries: TRIES }), { display: { lineSteps: false, previewBranches: false } });
  await openLearn(page);
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "accepted");
  const drawn = board(page).locator(".line-edge"), show = button(page, "Show the game's turn");
  await show.click();
  await expect(text(page)).toHaveText("The game's turn lost 25.8% of win chance. Red's best answer: N12-Q11 N11-Q11.");
  await expect(drawn).toHaveCount(4);
  await expect(falls(page)).not.toHaveCount(0);
  await expect(page.locator(".map-legend")).toContainText("After turn 7 vs before it:");
  await show.click();
  await expect(text(page)).toHaveText(/^Good turn\./);
  await expect(drawn.or(falls(page))).toHaveCount(0);
  await show.click();
  await expect(drawn).toHaveCount(4);
  await page.locator("tr[data-rank]").first().hover(); // pointing at a candidate shows its own line
  await expect(drawn.first()).toHaveClass(/p1/); // Red's, and not the line of the card
  await expect(falls(page)).toHaveCount(0);
  await page.mouse.move(2, 2);
  await expect(drawn).toHaveCount(4);
  await page.keyboard.press("ArrowLeft"); // the board moves: the line goes, and the card keeps its state
  await expect(drawn.or(falls(page))).toHaveCount(0);
  await cardIs(page, "accepted");
});

test("on a phone, a hint brings the board back into view", async ({ page }) => {
  await open(page, learnFile(), { width: 360, height: 640 });
  await openLearn(page);
  await card(page).evaluate(e => e.scrollIntoView({ block: "center" }));
  await expect(board(page)).not.toBeInViewport({ ratio: 0.9 });
  await button(page, "Hint").click();
  await expect(board(page)).toBeInViewport({ ratio: 0.9 });
  await expect(status(page)).toHaveText("Find a better turn for Blue.");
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
  await open(page, learnFile({ branches: [line], judged: true, tries: SHALLOW_TRIES }));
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

// By edge, a move that completes the engine's best turn makes both its edges Best (design 10, item 5). While a mistake is
// not solved, the page leaves out a kept turn there, so an edge's label must not count that turn: Best would tell of it.
// The label shows where the player plays the edge at another mistake than the card's: it is a move of their own there,
// and no try. As a try of its own mistake, the edge is the engine's best one, and the kept turn then shows and counts.
test("by edge, the label of an edge does not count a kept turn that the page leaves out", async ({ page }) => {
  const at = MOVES.slice(0, SECOND), line = [...at, ...OTHER_ORDER];
  const move = (moves: string[]) => page.locator(`button.mv[data-path="${moves.join(" ")}"]`);
  const first = move(line.slice(0, -1)), whole = move(line);
  await open(page, learnFile({ wins: TWO, tries: EDGE_TRIES, branches: [line], judged: true }),
             { display: { judge: "edge", branchForm: "text" } });
  await expect(whole).toBeAttached();
  await expect(first, "outside the mode, the turn counts").toHaveAttribute("title", /^Best\b/);
  await openLearn(page); // at the first mistake
  await expect(first).toHaveCount(0);
  await expect(whole).toHaveCount(0);
  await move(at).click(); // not toMove: the arrow keys stop at the first mistake
  await page.mouse.move(2, 2); // off the list: a move under the pointer shows its preview, and the board takes no click
  await cardIs(page, "elsewhere");
  for (const point of OTHER_ORDER[0].split("-")) await board(page).locator(`circle.hit[aria-label='${point}']`).click();
  await page.mouse.move(2, 2);
  await expect(status(page)).toContainText(`A variation from edge ${SECOND + 1}`);
  await expect(whole).toHaveCount(0);
  await expect(first, "the edge's own label").toHaveAttribute("title", /^Inaccuracy\b/);
  const badge = board(page).locator("g.mark-group g[role=img]");
  await expect(badge).toHaveCount(1);
  await expect(badge).toHaveAttribute("aria-label", "Inaccuracy");
  // The same edge as a try of its own mistake
  await button(page, "Back to the mistake").click();
  await button(page, "Skip").click();
  await playEdges(page, OTHER_ORDER.slice(0, 1));
  await cardIs(page, "best");
  await expect(text(page)).toHaveText("This edge is in the engine's best turn too.");
  await expect(whole).toBeAttached();
  await expect(first, "the mistake is solved").toHaveAttribute("title", /^Best\b/);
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
    async function measure(step: string, shown = "") {
      await cardIs(page, step);
      heights[`${step} ${shown}`] = await card(page).evaluate(e => e.getBoundingClientRect().height);
      const cut = await card(page).locator("p, div").evaluateAll(es => es.filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
        .map(e => e.textContent));
      expect(cut, `${step}: a part of the card is cut`).toEqual([]);
      if (width === 360) { // the fixed bar repeats the state, in a sentence of the card's
        const short = (await status(page).textContent())!.trim();
        expect(await text(page).textContent(), step).toContain(short);
        expect(await brokenNames(page), `${step} ${shown}: a line breaks inside an edge's name`).toEqual([]);
      }
    }
    await measure("find");
    await button(page, "Hint").click();
    await measure("find", "the area map");
    await button(page, "Next hint").click();
    await measure("find", "the ring");
    await playEdges(page, GOOD_TRY.slice(0, 1));
    await measure("first");
    await page.keyboard.press("Escape");
    await playEdges(page, OFF_TRY);
    await measure("off");
    await page.keyboard.press("Escape");
    await playEdges(page, BAD_TRY);
    await measure("refused"); // with the most buttons
    await button(page, "Show the enemy's answer").click();
    await measure("refused", "the enemy's answer");
    await playEdges(page, GAME_TURN);
    await measure("game");
    await playEdges(page, GOOD_TRY);
    await measure("accepted");
    await button(page, "Show the game's turn").click();
    await measure("accepted", "the game's turn");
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

// The switch `noLearn` (packages/review/src/game.ts) keeps the buttons out until Mistak's own ticket. Cyanotype's cases are
// in cyanotype-learn.spec.ts
test("Mistak's Report has no button of the mode yet", async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await page.setViewportSize({ width: 1376, height: 952 });
  await openMistakReview(page);
  await expect(page.getByRole("cell", { name: "Accuracy", exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/^Learn from/)).toHaveCount(0);
});

// The real engine, on the CPU
test("a try is evaluated by a search, and its verdict comes", async ({ page }) => {
  await open(page, learnFile(), { engine: ON });
  await openLearn(page);
  await playEdges(page, GOOD_TRY);
  await cardIs(page, "evaluating", 60_000);
  await expect(text(page)).toHaveText("Evaluating your turn…");
  await expect(card(page).getByRole("progressbar")).toBeVisible();
  await noAnswer(page, "Evaluating");
  await expect(card(page)).toHaveAttribute("data-learn", /^(accepted|refused)$/, { timeout: 120_000 });
});

test("with no maps and the engine on, the first hint's map comes from short searches", async ({ page }) => {
  await open(page, learnFile({ maps: false }), { engine: ON });
  await openLearn(page);
  await button(page, "Hint").click();
  await expect(text(page)).toHaveText(MAP_WORDS); // at once, whatever the map waits for
  await onlyPoint(page, null, bestTurn(BLUNDER));
  await expect(button(page, "Next hint")).toBeEnabled();
  await expect(falls(page)).not.toHaveCount(0, { timeout: 60_000 });
  await noAnswer(page, "The map searched");
});

test("where the map's search fails, the hint is the ring", async ({ page }) => {
  await faultMaps(page, "fail");
  await open(page, learnFile({ maps: false }), { engine: ON });
  await openLearn(page);
  await button(page, "Hint").click();
  await expect(ring(page)).toHaveCount(1, { timeout: 60_000 });
  await onlyPoint(page, "D9", bestTurn(BLUNDER));
  await expect(button(page, "Hint")).toBeDisabled();
  await noAnswer(page, "The map's search failed");
});

test("where the engine goes off before the map comes, the hint is the ring", async ({ page }) => {
  await faultMaps(page, "hold");
  await open(page, learnFile({ maps: false }), { engine: ON });
  await openLearn(page);
  await button(page, "Hint").click();
  await expect(text(page)).toHaveText(MAP_WORDS);
  await expect(page.getByText("Map: searching")).toBeVisible({ timeout: 60_000 }); // the area map's own words
  await mapHeld(page); // the search never ends, so no map can come before the key
  await page.keyboard.press("e");
  await onlyPoint(page, "D9", bestTurn(BLUNDER));
  await expect(falls(page)).toHaveCount(0);
  await expect(button(page, "Hint")).toBeDisabled();
});

test("at another position while a mistake is open, the threat's switch says why no threat shows", async ({ page }) => {
  await open(page, learnFile(), { engine: ON });
  await openLearn(page);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("x");
  const why = page.getByRole("status").filter({ hasText: "Threat: off while you look for a better turn" });
  await expect(why).toBeVisible();
  await button(page, "Back to the mistake").click();
  await button(page, "Show the solution").click(); // the mistake has its outcome: the threat's search starts again
  await expect(why).toHaveCount(0);
});

test("where the engine fails in the try's search, the card says so in the page's own words", async ({ page }) => {
  await failOnce(page, "search", false);
  await open(page, learnFile(), { engine: ON });
  await openLearn(page);
  await armFault(page);
  await playEdges(page, GOOD_TRY);
  await expect(text(page)).toHaveText("The engine has an error. Load the page again.", { timeout: 60_000 });
  await cardIs(page, "waiting");
  await noAnswer(page, "The engine failed");
  await button(page, "Take back").click();
  await cardIs(page, "find");
});
