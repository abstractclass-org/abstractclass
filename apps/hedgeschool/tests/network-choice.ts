// A network chosen in the engine settings, for the specs of a choice while the first network loads
// (tests/network-race.spec.ts) and of a chosen network that does not load (tests/network-failure.spec.ts): the two
// networks, the engine's settings, the game, the Network setting, and a hold of one network's file. The game is the
// first turns of the layout test's game, and the engine runs on the CPU.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { network } from "./networks.ts";
import { firstTurns } from "./records.ts";

export const FIXTURE_PATH = "tests/fixtures/hedgefund-review.json";
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as Record<string, unknown> & { record: string };
/** The game's first three turns, and their number of moves. */
export const RECORD = firstTurns(FIXTURE.record, 3), MOVES = 5;

/** The network of the settings, which the page loads first, and the network that the case chooses: the two on the
 *  menu. */
export const FIRST = network("HedgeFund 0.2").id, CHOSEN = network("HedgeFund 0.2 Lite").id;
/** The two networks' choices in the Network setting: each its name, then its download, with no-break spaces. */
export const FIRST_RADIO = /^HedgeFund\s0\.2\s\(/, CHOSEN_RADIO = /^HedgeFund\s0\.2\sLite\s\(/;
/** The engine's settings: on at the lite review, on the CPU, with two workers. */
export const ENGINE = { on: true, review: "lite", visits: 512, gpu: "off", workers: 2, network: FIRST };

/** The game's record alone, as a review file with no review and no results: the review starts from the rules. */
export const NEW_GAME = { name: "new-game.json", mimeType: "application/json",
                          buffer: Buffer.from(JSON.stringify({ ...FIXTURE, record: RECORD, review: null, branches: null,
                                                                analyses: [] })) };

/** Opens the engine settings' panel, and gives its Network setting. */
export async function networkSetting(page: Page) {
  const button = page.getByRole("button", { name: "Engine settings" });
  const panel = page.getByRole("region", { name: "Engine settings" });
  if (!(await panel.isVisible())) await button.click();
  return panel.getByRole("radiogroup", { name: "Network" });
}

/** A network's file held until `release` runs. `asked` says whether the page asked for it. */
export type Held = { asked: () => boolean; release: () => void };
/** Holds the file of the network `id`. Once released, its download goes on, or fails (`then`). */
export async function holdNetwork(page: Page, id: string, then: "continue" | "abort" = "continue"): Promise<Held> {
  let release!: () => void, asked = false;
  const released = new Promise<void>(resolve => (release = resolve));
  await page.route(new RegExp(`/engine/${id}/model[^/]*$`), async route => {
    asked = true;
    await released;
    await route[then]().catch(() => {}); // the pool that asked may have ended meanwhile
  });
  return { asked: () => asked, release };
}
