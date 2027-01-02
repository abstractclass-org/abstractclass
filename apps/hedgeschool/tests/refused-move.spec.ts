// A shared analysis (a link) or an analysis file with a move that the rules refuse, on the Analysis board of the three
// sites (design 21, items 5 and 7, abscls-bvkgn):
// - in the main line: the board refuses the whole. The notice names the move in the site's own words, the player's own
//   board stays, the link leaves the address, the board does not ask "Replace your analysis?", and load_failed counts
//   the load as `rejected`;
// - in variations: the board opens without each such move and the moves after it, and one notice says so. The check of
//   the main line is done by then, so the board asks its question first, as for any link or file.
// A record's refused move is in check-failure.spec.ts, cyanotype-editor.spec.ts and mistak-check-failure.spec.ts, and an
// engine that fails, which refuses nothing, is in load-failure.spec.ts. The board that this browser keeps drops such a
// line with no word (kept-lines-failure.spec.ts has its engine that fails). The engine is off. The cases run on
// check:all's builds, which have a made-up PostHog key (posthog.ts). Run: npx playwright test
// tests/refused-move.spec.ts --project=chromium, with CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { keepAll } from "./keep-before.ts";
import { boardMoves, keepBoard, loadAnalysisFile, storedBoard } from "./keep-board.ts";
import { expectReported } from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, noReview } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";
import { boardOfLine, type KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { prefixKeys } from "../../../packages/analysis/src/tree.ts";
import { boardLink } from "../src/lib/game/board.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { boardLink as cyanotypeLink } from "../../cyanotype/src/lib/game/board.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE } from "../../cyanotype/src/lib/site.ts";
import { boardLink as mistakLink } from "../../mistak/src/lib/game/board.ts";
import { ENGINE_KEY as MISTAK_ENGINE } from "../../mistak/src/lib/site.ts";

interface Site {
  name: string;
  /** The site's preview: Hedge School's is the tests' base URL. */
  base?: string;
  /** Why the site's cases cannot run, or "". */
  skip?: (page: Page) => Promise<string>;
  link: (origin: string, board: KeptBoard, at: number) => string;
  /** The analysis file's format (the site's analysisFile.ts). */
  format: string;
  start?: string;
  /** A game, in the engine's form. */
  game: string[];
  /** A move that the rules refuse after the game's third move, and the words for it there. */
  bad: string;
  why: string;
  /** A variation after the game's first `at` moves: a move that the rules allow there, and one after `bad`. */
  at: number;
  other: string;
  after: string;
  /** Before each page of `context` loads: the visitor has answered the consent notice, and the engine is off. */
  before: (context: BrowserContext) => Promise<unknown>;
}

const SITES: Site[] = [{
  name: "Hedge School", link: boardLink, format: "hedge-school-analysis",
  game: ["A10-D9", "N11-Q10", "K9-N11", "D9-G10", "D10-G9"], bad: "A10-D9", at: 2, other: "L10-N11", after: "D9-G10",
  why: "Edge 4 (A10-D9), in turn 3, is not legal in its position.",
  before: context => keepAll(context, { [CONSENT_KEY]: { games: "denied" }, [ENGINE_KEY]: { on: false, gpu: "off" } }),
}, {
  name: "Cyanotype", base: CYANOTYPE, skip: noReview, link: cyanotypeLink, format: "cyanotype-analysis",
  game: ["1:-1,1>2:0,-1", "1:-1,1>2:-2,1", "1:0,2>2:0,3", "1:0,2>2:2,2", "2@1,-5"], bad: "1:-1,1>2:0,-1", at: 3,
  other: "2@1,-5", after: "2@6,-5", why: "Move 4 (1:-1,1>2:0,-1), in turn 3, is not legal in its position.",
  before: async context => {
    await declineGames(context);
    await keepAll(context, { [CYANOTYPE_ENGINE]: { on: false, gpu: "off" } });
  },
}, {
  name: "Mistak", base: MISTAK, skip: async () => (MISTAK ? "" : NO_MISTAK), link: mistakLink, format: "mistak-analysis",
  start: "x5/x5/x5/x5/x5 1 1", game: ["a1", "e5", "c3", "c2", "b3"], bad: "a1", at: 2, other: "d4", after: "b4",
  why: "Move 4 (a1), in turn 2, is not legal in its position: a1 is not empty.",
  before: async context => {
    await declineMistakGames(context);
    await keepAll(context, { [MISTAK_ENGINE]: { on: false, gpu: "off" } });
  },
}];

/** The keys of a line's positions after its first `from` moves. */
const keys = (line: string[], from = 0) => prefixKeys(line).slice(from + 1);

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ context }) => {
  sent = await answerPostHog(context);
  await keepBeacons(context);
});

for (const site of SITES) {
  test.describe(site.name, () => {
    const start = site.start ? { start: site.start } : {};
    /** The player's own analysis: the game's first two moves. */
    const own: KeptBoard = { ...boardOfLine(site.game.slice(0, 2)), ...start };
    const question = (page: Page) => page.getByRole("dialog", { name: "Replace your analysis?" });
    /** Brings `board` by `way` to a browser that keeps the player's own analysis. */
    async function bring(page: Page, way: "link" | "file", board: KeptBoard, baseURL: string) {
      const origin = site.base ?? baseURL;
      await keepBoard(page, own, origin);
      if (way === "link") return void await page.goto(site.link(origin, board, site.game.length));
      await page.goto(new URL("/analysis", origin).href);
      await expect(boardMoves(page)).toHaveCount(own.main.length, { timeout: 120_000 });
      await loadAnalysisFile(page, board, site.format);
    }

    test.beforeEach(async ({ page, context }) => {
      const skip = (await site.skip?.(page)) ?? "";
      test.skip(!!skip, skip);
      await site.before(context);
    });

    for (const [way, source] of [["link", "analysis_share_link"], ["file", "analysis_file"]] as const) {
      test(`a ${way} with a refused move in its main line: the notice names the move, and the player's own board stays`,
           async ({ page, baseURL }) => {
        const main = site.game.toSpliced(3, 1, site.bad);
        await bring(page, way, { ...boardOfLine(main), ...start }, baseURL!);
        await expect(page.getByRole("alert")).toHaveText(
          `The Analysis board cannot load this ${way}: ${site.why} Your own analysis is here instead.`, { timeout: 120_000 });
        await expect(boardMoves(page)).toHaveCount(own.main.length, { timeout: 120_000 });
        await expect(question(page)).toHaveCount(0);
        expect(new URL(page.url()).hash).toBe("");
        expect((await storedBoard(page))?.main).toEqual(own.main);
        await expectReported(page, sent, "load_failed", "rejected");
        expect(named(await withBeacons(page, sent), "load_failed").map(e => e.load_source)).toEqual([source]);
      });

      test(`a ${way} with refused moves in two variations: the board opens without them, and one notice says so`,
           async ({ page, baseURL }) => {
        const root = site.game.slice(0, site.at), other = [...root, site.other];
        const nodes = [...keys(site.game), ...keys([...other, site.bad, site.after], site.at),
                       ...keys([...site.game.slice(0, 3), site.bad], 3)];
        const board: KeptBoard = { version: 2, main: site.game, nodes: nodes.map((key, i) => [key, i]), ...start };
        await bring(page, way, board, baseURL!);
        await question(page).getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 });
        await expect(page.getByRole("alert")).toHaveText(`This ${way} has a move that the rules do not allow. `
          + "The board left out that move and the moves after it.", { timeout: 120_000 });
        const shown = () => boardMoves(page).evaluateAll(all => all.map(e => (e as HTMLElement).dataset.path).sort());
        await expect.poll(shown, { timeout: 120_000 }).toEqual([...keys(site.game), other.join(" ")].sort());
      });
    }
  });
}
