// Mistak's move sounds (its design 34, "The sounds"; Hedge School's design 08) on its preview (MISTAK_BASE_URL): which
// clip plays, and where none does. A stack move that covers an opponent's piece plays the removal's clip (cut.mp3), and
// each other move the move's clip (edge.mp3). The page's code decodes each clip that it fetched and starts it through
// Web Audio, so the cases read the clips that it starts (countClips), by their bytes. Each check names every clip since
// the page opened: a step that must be silent shows in the next step's check. The cases:
// - the review of the test game (its stored review, mistak-review.ts): steps, moves clicked in the move list, steps
//   back, jumps, and a move of the player's own, which makes a variation;
// - the Analysis board: the player's own moves;
// - the sounds off, then on and with the other set, in the display settings;
// - Practice: the player's move.
// The analysis engine is off: its rules alone run, on the CPU. Run, with MISTAK_BASE_URL:
// npm run test:layout -- --project=chromium tests/mistak-sounds.spec.ts.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { DISPLAY_KEY } from "../../mistak/src/lib/site.ts";
import { answerRequests } from "./engine-fault.ts";
import { keepBefore } from "./keep-before.ts";
import { MISTAK, NO_MISTAK, atMistak, keepEngineOff, openMistakReview } from "./mistak-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { moves, practiceGameOn, reserve, square } from "./mistak-practice.ts";

const CLIPS = ["button/edge", "button/cut", "pencil/edge", "pencil/cut"].map(name =>
  [name, readFileSync(new URL(`../../mistak/static/sounds/${name}.mp3`, import.meta.url), "latin1")] as const);

/** Keeps the names of the clips that the page starts, in their order. */
const countClips = (page: Page) => page.addInitScript(clips => {
  const started: string[] = [], names = new WeakMap<AudioBuffer, string>();
  (window as unknown as { startedClips: string[] }).startedClips = started;
  const decode = AudioContext.prototype.decodeAudioData, start = AudioBufferSourceNode.prototype.start;
  AudioContext.prototype.decodeAudioData = async function (this: AudioContext, data: ArrayBuffer) {
    const bytes = String.fromCharCode(...new Uint8Array(data)); // before the decoding, which empties `data`
    const buffer = await decode.call(this, data);
    names.set(buffer, clips.find(([, clip]) => clip === bytes)?.[0] ?? "another file");
    return buffer;
  };
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...when: number[]) {
    started.push((this.buffer && names.get(this.buffer)) ?? "no clip");
    start.apply(this, when as []);
  };
}, CLIPS);
/** The clips that the page started since it opened. */
const heard = (page: Page) => page.evaluate(() => (window as unknown as { startedClips: string[] }).startedClips);

/** The test game's first `ply` moves, as the move list's paths hold them. */
const GAME = "a1 e5 c3 c2 b3 d2 c3- d2< Cb2 Sd3 b3> d1 a2 3c2>12 e1".split(" ");
const path = (ply: number) => GAME.slice(0, ply).join(" ");
const listed = (page: Page, at: string) => page.locator(`.movelist .mv[data-path="${at}"]`);
/** Checks that the page is at the line `at`. */
const expectAt = (page: Page, at: string, timeout?: number) =>
  expect(listed(page, at)).toHaveAttribute("aria-current", "location", { timeout });
async function press(page: Page, key: string, at: string) {
  await page.keyboard.press(key);
  await expectAt(page, at);
}
/** Plays a move of the player's own by clicks on `squares`, to the line `at`. The board takes no click before the
 *  engine's rules for the position on screen, which come later on a busy machine: its pieces to place show with them. */
async function playOwn(page: Page, squares: string[], at: string) {
  await expect(reserve(page)).toBeVisible({ timeout: 60_000 });
  for (const name of squares) await square(page, name).click();
  await expectAt(page, at, 60_000); // the engine's rules add the move to the tree
}

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(async ({ page, context }) => {
  test.skip(!MISTAK, NO_MISTAK);
  test.setTimeout(240_000);
  await declineMistakGames(context);
  await countClips(page);
  await page.setViewportSize({ width: 1376, height: 952 });
});

test("the review: a step or a clicked move plays its move's clip, and a step back or a jump plays none", async ({ page }) => {
  await openMistakReview(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press("Home");
  await press(page, "ArrowRight", path(1)); // a placement
  await expect.poll(() => heard(page)).toEqual(["button/edge"]);
  await listed(page, path(6)).click(); // over five moves, to a placement
  await expect.poll(() => heard(page)).toEqual(["button/edge", "button/edge"]);
  await press(page, "ArrowRight", path(7)); // c3-, White's flat onto Black's
  await expect.poll(() => heard(page)).toEqual(["button/edge", "button/edge", "button/cut"]);
  await press(page, "ArrowRight", path(8)); // d2<, Black's flat onto White's
  await expect.poll(() => heard(page)).toEqual(["button/edge", "button/edge", "button/cut", "button/cut"]);

  // Steps back, the end and the start are silent. Then b3>, a stack move onto an empty square, has the move's clip
  await press(page, "ArrowLeft", path(7));
  await press(page, "End", path(15));
  await press(page, "ArrowLeft", path(14));
  await page.keyboard.press("Home");
  await listed(page, path(11)).click();
  const before = ["button/edge", "button/edge", "button/cut", "button/cut", "button/edge"];
  await expect.poll(() => heard(page)).toEqual(before);
  await listed(page, path(7)).click(); // back over four moves by a click, to c3-: the clip of the move clicked
  await expect.poll(() => heard(page)).toEqual([...before, "button/cut"]);

  // A move of the player's own makes a variation: Black's c2+ onto White's c3, after the game's b3
  await listed(page, path(5)).click();
  await expect.poll(() => heard(page)).toEqual([...before, "button/cut", "button/edge"]);
  await playOwn(page, ["c2", "c3"], `${path(5)} c2+`);
  await expect.poll(() => heard(page)).toEqual([...before, "button/cut", "button/edge", "button/cut"]);
});

test("the Analysis board: the player's own moves play their clips", async ({ page }) => {
  await keepEngineOff(page);
  await page.goto(atMistak(`/analysis#${new URLSearchParams({ record: '[Size "5"]\n\n1. a1 e5\n2. c3 c2 *\n', at: "4" })}`));
  await expectAt(page, path(4), 120_000);
  await playOwn(page, ["c3", "c2"], `${path(4)} c3-`);
  await expect.poll(() => heard(page)).toEqual(["button/cut"]);
  await playOwn(page, ["a5"], `${path(4)} c3- a5`);
  await expect.poll(() => heard(page)).toEqual(["button/cut", "button/edge"]);
});

test("the display settings: no clip plays with the sounds off, and the set chosen plays with them on", async ({ page }) => {
  await keepBefore(page, DISPLAY_KEY, { sound: false });
  await openMistakReview(page);
  await listed(page, path(6)).click();
  await press(page, "ArrowRight", path(7));
  await page.getByRole("button", { name: "Display settings" }).click();
  const settings = page.getByRole("region", { name: "Display settings" });
  const sounds = settings.getByRole("switch", { name: "Move sounds" });
  await expect(sounds).toHaveAttribute("aria-checked", "false");
  await sounds.click();
  await settings.getByRole("radio", { name: "Pencil" }).click(); // the choice plays the set's clip of a move
  await expect.poll(() => heard(page)).toEqual(["pencil/edge"]);
  await settings.getByRole("button", { name: "Done" }).click();
  await listed(page, path(8)).click();
  await expect.poll(() => heard(page)).toEqual(["pencil/edge", "pencil/cut"]);
});

/** Holds the bot's search until the page has started a clip, the player's. A bot that answers while that clip still
 *  decodes drops it (sound.ts), and at 1 visit the bot is fast. */
const botAfterClip = (page: Page) => answerRequests(page, () => (m, send) => {
  const started = () => (window as unknown as { startedClips: string[] }).startedClips.length > 0;
  if (!m.line?.startsWith("genmove") || started()) return;
  const wait = setInterval(() => { if (started()) { clearInterval(wait); send(); } }, 10);
  return "held";
}, null);

test("Practice: the player's move onto the bot's piece plays the removal's clip", async ({ page }) => {
  await botAfterClip(page);
  await practiceGameOn(page, { moves: GAME.slice(0, 4) });
  await square(page, "c3").click();
  await square(page, "c2").click();
  await expect.poll(async () => (await heard(page))[0]).toBe("button/cut"); // the bot's answer may follow it
  await expect(moves(page)).toHaveCount(6, { timeout: 60_000 }); // the bot has answered: one clip for each move
  await expect.poll(async () => (await heard(page)).length).toBe(2);
});
