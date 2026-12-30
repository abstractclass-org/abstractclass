// Hedge School when its engine fails in the check of a record or a position alone (abscls-75zv4): only the engine's
// answer refuses (@abstractclass/engine's startCheck.ts, answered). A failure refuses nothing: the page gives the
// site's line for it ("The engine has an error. Load the page again.", @abstractclass/site's engineLines.ts), and
// import_failed counts it as `engine`, not as the rules' refusal (`rejected`). On the Analysis board the board kept
// here opens in its place. The failure is the engine module's "error" reply, as a trap of the module gives it
// (keep-board.ts): to the position's describe, or to the record's describe_game. The board's engine is off: the check
// runs in a rules worker of its own (check.ts). Hedge School's import page takes a record only: a position alone comes
// by the Analysis board's link or its Import. The Import's dialog counts no import_failed, for a refusal as for a
// failure. Each of these ways in, the dialog too, sends the engine's error as a `load` report (abscls-6w2qz).
// An engine whose manifest answers 404 did not start: each of these ways in says so, and keeps no game (abscls-0rncw).
// The Review tab's loads of saved work with such a manifest are in load-failure.spec.ts.
// The other side of the check is here too: a record that the engine's rules refuse, in the Review tab's box, on the
// import page, in the Analysis board's Import and in a link to that board. The page names the edge and its turn
// (abscls-3cjgp). A review file's is in review-file.spec.ts, and Practice's in practice-start.spec.ts.
// Practice checks a start brought on its own rules worker: a failure there stops the page with the line for an engine
// that did not start, as any failure of the page's engine does (@abstractclass/practice's PracticePage.mount). A visitor
// who leaves Practice for another page of the site ends its engine: that is no failure, and nothing starts after. Run:
// npm run test:layout -- tests/check-failure.spec.ts --project=chromium, with BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { CONSENT_KEY, ENGINE_KEY, PRACTICE_GAME_KEY } from "../src/lib/keys.ts";
import { keepBefore } from "./keep-before.ts";
import { boardMoves, expectBoard, failFirstDescribe, failFirstGame, failNextGame, trapped } from "./keep-board.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { expectNothingKept } from "./not-kept.ts";
import { fileInput, openReviewFile } from "./review-file.ts";

/** A set-up start that a game reaches: one edge played (analysis-unreached.spec.ts). */
const POSITION = "A10-D10,D10-E13* Q10-T10 r2 0/0 1";
/** A record from the usual start (corner-card.spec.ts). */
const RECORD = "1. D10-G10 2. N11-Q10 L10-N11 *";
/** The site's line for an engine that fails in a check. */
const FAILED = "The engine has an error. Load the page again.";
/** The site's line for an engine that did not start. */
const UNSTARTED = "The engine did not start. Load the page again.";
/** The same lines for a game or a start that a link brought and that has left the address: the import page
 *  (abscls-r4d11), and the Analysis board (abscls-utjmu). */
const FAILED_LINK = "The engine has an error. Open the link again.";
const UNSTARTED_LINK = "The engine did not start. Open the link again.";
const HERE = "Your own analysis is here instead.";
const address = (parts: Record<string, string>) => `/analysis#${new URLSearchParams(parts)}`;

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  sent = await answerPostHog(context);
  await keepBeacons(context);
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
});

/** The parameters of each import_failed that the pages of the tab sent so far. */
const importFailed = async (page: Page) => named(await withBeacons(page, sent), "import_failed");
/** The kind of each error report that the pages of the tab sent so far (@abstractclass/site's checkReport.ts). */
const reports = async (page: Page) => named(await withBeacons(page, sent), "engine_error").map(e => e.error_kind);

test("a link's position that the engine fails to check: the failure's line, and import_failed counts engine", async ({ page }) => {
  // Before, the notice read "cannot read the position: RuntimeError: unreachable", counted as rejected
  await failFirstDescribe(page, POSITION);
  await page.goto(address({ position: POSITION }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot import this position: ${FAILED_LINK} ${HERE}`, { timeout: 60_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("a link's record that the engine fails to check: the failure's line, and import_failed counts engine", async ({ page }) => {
  // Before, the notice read "The engine refused the game: RuntimeError: unreachable", counted as rejected
  await failFirstGame(page);
  await page.goto(address({ record: RECORD }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot import this record: ${FAILED_LINK} ${HERE}`, { timeout: 60_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

for (const [what, parts, fail] of [
  ["position", { position: POSITION }, (page: Page) => failFirstDescribe(page, POSITION)],
  ["record", { record: RECORD }, (page: Page) => failFirstGame(page)],
] as const) {
  test(`Practice's ${what} brought that the engine fails to check: the page stops, and refuses nothing`, async ({ page }) => {
    await fail(page);
    await page.goto(`/practice#${new URLSearchParams(parts)}`);
    await expect(page.getByRole("alert")).toHaveText(UNSTARTED_LINK, { timeout: 120_000 });
    expect(await trapped(page)).toBe(true);
    await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["practice"]);
    expect(await importFailed(page)).toEqual([]);
  });
}

/** Practice's game in progress, kept in this browser: Blue, the bot, has played, and the player is to move. */
const IN_PROGRESS = {
  version: 1, bot: { network: "b10c128-s89066368-d17827487", visits: 1, variety: "low" }, human: 1, name: "", seed: 1,
  moves: ["D10-G10"], builds: [], started: new Date().toISOString(),
};
/** Holds the rules' check of a record in the page: its request to describe the game, the page's first, waits (`waits`)
 *  until `answer` sends it. Later ones go at once: a game that goes on after the check describes its moves too. A page
 *  that the visitor leaves before that never gets an answer. */
async function holdCheck(page: Page) {
  type Held = { heldCheck?: () => void };
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const send = () => Reflect.apply(post, this, args);
      const check = (args[0] as { request?: { action?: string } })?.request?.action === "describe_game";
      if (!check || (window as Held).heldCheck) return send();
      (window as Held).heldCheck = send;
    };
  });
  return {
    waits: () => page.waitForFunction(() => !!(window as Held).heldCheck, null, { timeout: 120_000 }),
    answer: () => page.evaluate(() => (window as Held).heldCheck!()),
  };
}
/** Leaves Practice for the Review tab by the site's own menu, in the same document: the page ends its engine. */
async function leaveForReview(page: Page) {
  await page.getByRole("link", { name: "Review", exact: true }).first().click();
  await page.waitForURL("**/review");
}

test("Practice's record brought beside a game in progress: the question's answers wait for the rules' check", async ({ page }) => {
  await keepBefore(page, PRACTICE_GAME_KEY, IN_PROGRESS);
  const check = await holdCheck(page);
  await page.goto(`/practice#${new URLSearchParams({ record: RECORD })}`);
  await check.waits();
  const answers = page.getByRole("dialog").getByRole("button");
  await expect(answers).toHaveText(["Continue my game", "Play from the record"]);
  for (const answer of await answers.all()) await expect(answer).toBeDisabled();
  await check.answer();
  for (const answer of await answers.all()) await expect(answer).toBeEnabled();
});

// Before, either one closed the question for good: "Play as Blue" then started the record's game over the game in
// progress, which went nowhere. The question stays until the rules are ready, and closing it then goes on with that game.
for (const [what, dismiss] of [
  ["Escape", (page: Page) => page.keyboard.press("Escape")],
  ["a click outside", (page: Page) => page.mouse.click(5, 5)],
] as const) {
  test(`${what} on Practice's question, during the rules' check and after it: the game in progress goes on`, async ({ page }) => {
    await keepBefore(page, PRACTICE_GAME_KEY, IN_PROGRESS);
    const check = await holdCheck(page);
    await page.goto(`/practice#${new URLSearchParams({ record: RECORD })}`);
    await check.waits();
    const question = page.getByRole("dialog", { name: "Play from this record?" });
    await expect(question).toBeVisible();
    await dismiss(page);
    await page.waitForTimeout(500); // a dialog that closes has gone by then
    await expect(question).toBeVisible();
    expect(await question.evaluate(d => d.contains(document.activeElement))).toBe(true); // the keyboard stays in it
    await check.answer();
    await expect(question.getByRole("button", { name: "Continue my game" })).toBeEnabled();
    await dismiss(page);
    await expect(question).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: /^Your turn/ })).toBeVisible({ timeout: 120_000 });
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).moves, PRACTICE_GAME_KEY)).toEqual(IN_PROGRESS.moves);
  });
}

test("Practice left while the rules check a record brought: no side started a game, and no report goes", async ({ page }) => {
  const check = await holdCheck(page);
  await page.goto(`/practice#${new URLSearchParams({ record: RECORD })}`);
  await check.waits();
  await expect(page.getByRole("button", { name: "Play as Blue" })).toBeDisabled();
  await leaveForReview(page);
  await page.goto("/privacy"); // the document goes: its last events come by the beacons, with its page leave
  await expect.poll(async () => (await withBeacons(page, sent)).filter(e => e.event === "$pageleave").length, { timeout: 30_000 })
    .toBeGreaterThan(0);
  expect(await reports(page)).toEqual([]);
});

// Before, the game in progress went on here: its bot ran on a page that was gone, or its start failed with a report.
for (const [what, files] of [
  ["its rules load", /\/enclosure-engine\.wasm$/],
  ["its bot starts", /\/(enclosure-bot[^/]*|enclosure-eval)\.wasm$/],
] as const) {
  test(`Practice left with a game in progress while ${what}: no worker stays, and no report goes`, async ({ page }) => {
    await keepBefore(page, PRACTICE_GAME_KEY, IN_PROGRESS);
    let load = () => {}, ask = () => {};
    const loaded = new Promise<void>(r => (load = r)), asked = new Promise<void>(r => (ask = r));
    await page.route(url => files.test(url.pathname), async route => { ask(); await loaded; await route.continue(); });
    await page.goto("/practice");
    await asked;
    await expect.poll(() => page.workers().length).toBeGreaterThan(0);
    await leaveForReview(page);
    const answered = page.waitForResponse(r => files.test(new URL(r.url()).pathname));
    load();
    await answered;
    await expect.poll(() => page.workers().length, { timeout: 30_000 }).toBe(0);
    expect(await reports(page)).toEqual([]);
    expect(named(await withBeacons(page, sent), "practice_start")).toEqual([]);
  });
}

// The question on the record brought opens with the page, and its answers wait for the engine. An engine that does not
// start leaves no question over the page's line.
test("Practice's record brought beside a game in progress, and an engine that fails: the line shows, with no question", async ({ page }) => {
  await keepBefore(page, PRACTICE_GAME_KEY, IN_PROGRESS);
  await page.route("**/engine/manifest.json", r => r.fulfill({ status: 404, body: "" }));
  await page.goto(`/practice#${new URLSearchParams({ record: RECORD })}`);
  await expect(page.getByText(UNSTARTED_LINK)).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the Import of a position and of moves that the engine fails to check: the failure's line", async ({ page }) => {
  await failFirstDescribe(page, POSITION);
  await page.goto("/analysis");
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 60_000 });
  await page.getByRole("menuitem", { name: /^Import/ }).click();
  const dialog = page.getByRole("dialog"), problem = dialog.getByRole("alert");
  await dialog.getByLabel("Position").fill(POSITION);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(problem).toHaveText(FAILED, { timeout: 60_000 });
  await dialog.getByLabel("Position").fill("");
  await failNextGame(page); // the board has described its own game: the next description is the check's
  await dialog.getByLabel("Moves").fill(RECORD);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("button", { name: "Import" })).toBeEnabled({ timeout: 60_000 }); // checked again
  await expect(problem).toHaveText(FAILED);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load", "load"]); // one for each check
  expect(await importFailed(page)).toEqual([]);
});

test("the import page's record that the engine fails to check: the failure's line, and import_failed counts engine", async ({ page }) => {
  // Before: "Hedge School could not import the game: The engine refused the game: RuntimeError: unreachable"
  await failFirstGame(page);
  await page.goto(`/import#${new URLSearchParams({ record: RECORD })}`);
  await expect(page.getByRole("alert")).toHaveText(`Hedge School could not import the game: ${FAILED_LINK}`,
                                                   { timeout: 60_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "review", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("the Review tab's paste that the engine fails to check: the failure's line, and import_failed counts engine", async ({ page }) => {
  await failFirstGame(page);
  await page.goto("/review");
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
  await page.getByLabel("A game record").fill(RECORD);
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(FAILED, { timeout: 60_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "review", import_source: "pasted_record", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

// Records that the rules refuse, each with what the page says of its last edge. Its turn is not its number: turn 1 has
// one edge, and the turns after it two.
const CUTS_NOTHING = { record: "1. A10-D9 2. N11-Q10 K9-N11 3. D10-G10x *", // the last edge crosses no enemy edge
  why: "Edge 4 (D10-G10x), in turn 3, has the cut mark, but it cuts nothing." };
const ILLEGAL = { record: "1. A10-D9 2. N11-Q10 K9-N11 3. A10-D9 *", // the last edge is the first's again
  why: "Edge 4 (A10-D9), in turn 3, is not legal in its position. Check the record from there." };
// From POSITION, after one edge: the record starts at turn 2. A count from turn 1 would give the last edge turn 2.
const START_CUTS_NOTHING = { record: "2. N11-Q10 L10-N11 3. D10-G10x *",
  why: "Edge 3 (D10-G10x), in turn 3, has the cut mark, but it cuts nothing." };
const START_ILLEGAL = { record: "2. N11-Q10 L10-N11 3. A10-D10 *", // an edge of the start
  why: "Edge 3 (A10-D10), in turn 3, is not legal in its position. Check the record from there." };

test("the Review tab's paste of a record that the rules refuse: the page names the edge and its turn, keeps nothing", async ({ page }) => {
  await page.goto("/review");
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
  for (const { record, why } of [CUTS_NOTHING, ILLEGAL]) {
    await page.getByLabel("A game record").fill(record);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText(why, { timeout: 60_000 });
  }
  await expectNothingKept(page);
});

for (const [what, { record, why }] of [["a cut mark on an edge that cuts nothing", CUTS_NOTHING],
                                       ["an illegal edge", ILLEGAL]] as const) {
  test(`the import page's record with ${what}: the page names the edge and its turn, keeps nothing`, async ({ page }) => {
    await page.goto(`/import#${new URLSearchParams({ record })}`);
    await expect(page.getByRole("alert")).toHaveText(`Hedge School could not import the game: ${why}`, { timeout: 60_000 });
    await expectNothingKept(page);
  });
}

for (const [start, position, refused] of [["the usual start", "", [CUTS_NOTHING, ILLEGAL]],
                                          ["a set-up start", POSITION, [START_CUTS_NOTHING, START_ILLEGAL]]] as const) {
  test(`the Import of moves that the rules refuse, from ${start}: the dialog names the edge and its turn`, async ({ page }) => {
    await page.goto("/analysis");
    await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 60_000 });
    await page.getByRole("menuitem", { name: /^Import/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Position").fill(position);
    for (const { record, why } of refused) {
      await dialog.getByLabel("Moves").fill(record);
      await dialog.getByRole("button", { name: "Import" }).click();
      await expect(dialog.getByRole("alert")).toHaveText(why, { timeout: 60_000 });
    }
    await expect(boardMoves(page)).toHaveCount(0);
  });
}

for (const [what, { record, why }] of [["a cut mark on an edge that cuts nothing", CUTS_NOTHING],
                                       ["an illegal edge", ILLEGAL]] as const) {
  test(`a link's record with ${what}: the notice names the edge and its turn, and the board kept here stays`, async ({ page }) => {
    // The player's own analysis, another game, after its 2nd edge
    const own = ["D10-G10", "N11-Q10", "L10-N11"], alert = page.getByRole("alert");
    await page.goto(address({ record: RECORD, at: "2" }));
    await expectBoard(page, { main: own });
    await expect(boardMoves(page).nth(1)).toHaveClass(/\bhere\b/, { timeout: 60_000 });
    await expect(alert).toHaveCount(0);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(String(e)));
    await page.goto("about:blank"); // else the link changes only the address's hash, and the board does not read it
    await page.goto(address({ record, at: "4" }));
    await expect(alert).toHaveText(`The Analysis board cannot import this record: ${why} ${HERE}`, { timeout: 60_000 });
    // The kept board is on screen at its kept place, with no question, and the record has left the address
    await expect(boardMoves(page)).toHaveCount(own.length, { timeout: 60_000 });
    await expect(boardMoves(page).nth(1)).toHaveClass(/\bhere\b/);
    await expect(page.getByRole("dialog", { name: "Replace your analysis?" })).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe("");
    await expectBoard(page, { main: own });
    await expect.poll(() => importFailed(page), { timeout: 30_000 })
      .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "rejected" }]);
    expect(errors).toEqual([]);
  });
}

test("a link's record on a board whose engine module does not load: one failure sends one report", async ({ page }) => {
  // The module fails in the check's own rules worker and in the board's start, which sends the report
  await page.route("**/engine/**/*.wasm", route => route.abort());
  await page.goto(address({ record: RECORD }));
  await expect(page.getByText(UNSTARTED_LINK, { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
  await page.goto("/about"); // the board's page sends what it still holds as it goes
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test.describe("the engine's manifest answers 404", () => {
  const MANIFEST = "**/engine/manifest.json";
  /** Answers 404 for the engine's manifest from now on, after its first `loads` loads. */
  const noManifest = (page: Page, loads = 0) => page.route(MANIFEST, route =>
    (loads-- > 0 ? route.continue() : route.fulfill({ status: 404, contentType: "text/html", body: "<!doctype html>" })));
  /** The records of the games that the browser keeps. */
  const keptGames = (page: Page) => page.evaluate(() => new Promise<unknown[]>(resolve => {
    const open = indexedDB.open("learn-enclosure");
    open.onsuccess = () => {
      const get = open.result.transaction("games").objectStore("games").getAll();
      get.onsuccess = () => { open.result.close(); resolve(get.result); };
    };
  }));

  test("the Review tab's paste: the line, the text stays, and the games kept stay as they were", async ({ page }) => {
    // Before, the game was kept with no check, and its review opened
    await openReviewFile(page, "tests/fixtures/hedgefund-review.json");
    const before = await keptGames(page);
    expect(before).toHaveLength(1);
    await noManifest(page);
    await page.goto("/review");
    await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    await page.getByLabel("A game record").fill(RECORD);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText(UNSTARTED, { timeout: 60_000 });
    await expect(page.getByLabel("A game record")).toHaveValue(RECORD);
    expect(await keptGames(page)).toEqual(before);
    await expect.poll(() => importFailed(page), { timeout: 30_000 })
      .toEqual([{ import_to: "review", import_source: "pasted_record", import_failure: "engine" }]);
  });

  // The import page reviews a link's record at once, and a tool's game after the player's choice
  for (const [what, source, parts] of [
    ["record from a site's link", "site_link", { record: RECORD }],
    ["game from a tool, reviewed", "bookmarklet", { tool: "bookmarklet", v: "1", site: "meaf.us", record: RECORD }],
  ] as const) {
    test(`the import page's ${what}: the line, and no game is kept`, async ({ page }) => {
      await noManifest(page);
      await page.goto(`/import#${new URLSearchParams(parts)}`);
      if (source === "bookmarklet") await page.getByRole("button", { name: "Review the game" }).click({ timeout: 60_000 });
      await expect(page.getByRole("alert")).toHaveText(`Hedge School could not import the game: ${UNSTARTED_LINK}`,
                                                       { timeout: 60_000 });
      await expectNothingKept(page);
      await expect.poll(() => importFailed(page), { timeout: 30_000 })
        .toEqual([{ import_to: "review", import_source: source, import_failure: "engine" }]);
    });
  }

  test("a link on the Analysis board whose own load answers 404: the line, and a new load opens the link", async ({ page }) => {
    await noManifest(page);
    await page.goto(address({ record: RECORD }));
    await expect(page.getByText(UNSTARTED)).toBeVisible({ timeout: 60_000 });
    await page.unroute(MANIFEST);
    await page.reload(); // as the line says: the link is still in the address
    await expect(boardMoves(page)).toHaveCount(3, { timeout: 60_000 });
  });

  // The Analysis board loads the manifest itself first (the case above). So these cases answer 404 from the check's own
  // load on.
  for (const [what, parts] of [["position", { position: POSITION }], ["record", { record: RECORD }]] as const) {
    test(`a link's ${what} on the Analysis board: the line, and import_failed counts engine`, async ({ page }) => {
      await noManifest(page, 1);
      await page.goto(address(parts));
      await expect(page.getByRole("alert")).toHaveText(
        `The Analysis board cannot import this ${what}: ${UNSTARTED_LINK} ${HERE}`, { timeout: 60_000 });
      await expect(boardMoves(page)).toHaveCount(0);
      await expect.poll(() => importFailed(page), { timeout: 30_000 })
        .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
    });
  }

  test("the Analysis board's Import of a position and of moves: the line, and the text stays", async ({ page }) => {
    await page.goto("/analysis");
    await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 60_000 });
    await page.getByRole("menuitem", { name: /^Import/ }).click();
    await noManifest(page);
    const dialog = page.getByRole("dialog"), problem = dialog.getByRole("alert");
    for (const [field, text] of [["Position", POSITION], ["Moves", RECORD]]) {
      await dialog.getByLabel("Position").fill("");
      await dialog.getByLabel(field).fill(text);
      const asked = page.waitForResponse(MANIFEST);
      await dialog.getByRole("button", { name: "Import" }).click();
      await asked;
      await expect(dialog.getByRole("button", { name: "Import" })).toBeEnabled({ timeout: 60_000 }); // checked
      await expect(problem).toHaveText(UNSTARTED);
      await expect(dialog.getByLabel(field)).toHaveValue(text);
    }
  });
});
