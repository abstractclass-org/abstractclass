// Mistak's Practice (its design 34, "Practice against Takumi") for the browser tests: its preview's practice bot, a game
// in progress kept in this browser, and the page's parts.
import { expect, test, type Page } from "./page-log.ts";
import { ENGINE_KEY, PRACTICE_GAME_KEY } from "../../mistak/src/lib/site.ts";
import { keepBefore } from "./keep-before.ts";
import { MISTAK, NO_MISTAK, atMistak } from "./mistak-review.ts";

/** The 5x5 board's standard start, in TPS. */
export const START_5 = "x5/x5/x5/x5/x5 1 1";

/** The practice bot's network in Mistak's preview, from its engine manifest. Skips the test when there is no Mistak
 *  preview, or when it has no practice bot (a build made before `npm run engine`), which fails in CI. */
export async function mistakBot(page: Page): Promise<string> {
  test.skip(!MISTAK, NO_MISTAK);
  const manifest = await page.request.get(atMistak("/engine/manifest.json")).then(r => r.json()).catch(() => null);
  const why = "Mistak's preview has no practice bot: run `npm run engine` in apps/mistak before its build";
  const bot = manifest?.artifacts?.some((a: { kind: string }) => a.kind === "practice-module");
  if (!bot && process.env.CI) throw new Error(why);
  test.skip(!bot, why);
  return manifest.artifacts.find((a: { kind: string }) => a.kind === "model").id;
}

/** A game's fields that a case gives: the player's side (0: White), its start, its moves and its komi. */
interface Game { human?: 0 | 1; start?: string; moves?: string[]; komi?: number; visits?: number }

/** A game in progress as the site keeps it, against the bot with `network`: 5x5 after four plies, White to move, the
 *  player White, and the bot at 1 visit, where the case gives nothing else. */
export const practiceRecord = (network: string, { human = 0, start = START_5, moves = ["a1", "e5", "c3", "c2"], komi,
                                                  visits = 1 }: Game = {}) => ({
  version: 1, bot: { network, visits, variety: "low" }, human, name: "", seed: 1, start, moves, builds: [],
  started: new Date().toISOString(), ...(komi ? { komi } : {}),
});

/** Keeps a game in progress (practiceRecord) before each load of the page. The analysis engine is off. */
export async function keepPractice(page: Page, game?: Game) {
  const network = await mistakBot(page);
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
  await keepBefore(page, PRACTICE_GAME_KEY, practiceRecord(network, game));
}

export const status = (page: Page) => page.getByTestId("practice-status");
/** The player can move: the status line says what a click places. */
export const playersTurn = (page: Page) =>
  expect(status(page)).toHaveText(/^(Click|Tap) an empty square to place/, { timeout: 120_000 });

/** Opens Practice in the game in progress that `game` gives, on the player's turn. */
export async function practiceGameOn(page: Page, game?: Game) {
  await keepPractice(page, game);
  await page.goto(atMistak("/practice"));
  await playersTurn(page);
}

/** A square of the board, by its name. Its label says what stands there ("a1: White's flat", "a1: empty"). */
export const square = (page: Page, name: string) => page.getByRole("gridcell", { name: new RegExp(`^${name}:`) });
/** The squares that are not empty. */
export const pieces = (page: Page) => page.getByRole("gridcell", { name: /^[a-h][1-8]: (?!empty)/ });
/** The reserve under the board, and one of its pieces by its name ("Flat", "Wall", "Capstone", "Black's flat"). */
export const reserve = (page: Page) => page.getByRole("group", { name: "The piece to place" });
export const reservePiece = (page: Page, name: string) => reserve(page).getByRole("button", { name: new RegExp(`^${name}, `) });
/** The moves in the move list. */
export const moves = (page: Page) => page.locator(".movelist .mv");
