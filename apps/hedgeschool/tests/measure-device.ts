// The device that the engine measure's page (packages/measure) sees in the browser tests: its logical cores, and a tab
// that the test hides. engine-measure.spec.ts and error-lines.spec.ts use it.
import type { Page } from "./page-log.ts";

/** Gives the pages of the tab, from their next load on, a device of `cores` logical cores and a visibility that
 *  setHidden sets. */
export const setDevice = (page: Page, cores = 2) => page.addInitScript(n => {
  Object.defineProperty(navigator, "hardwareConcurrency", { get: () => n });
  const w = window as unknown as { hidden: boolean };
  w.hidden = false;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (w.hidden ? "hidden" : "visible") });
}, cores);

/** Hides the tab, or shows it again, as the browser tells a page. */
export const setHidden = (page: Page, hidden: boolean) => page.evaluate(h => {
  (window as unknown as { hidden: boolean }).hidden = h;
  document.dispatchEvent(new Event("visibilitychange"));
}, hidden);
