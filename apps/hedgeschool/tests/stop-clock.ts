// The stopped clock of a page, for the cases that move its time by themselves.
import type { Page } from "./page-log.ts";

/** Stops the clock of the page: its timers and its animation frames run only when a case moves the clock
 *  (page.clock.runFor). Call it before the page opens. */
export async function stopClock(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
}
