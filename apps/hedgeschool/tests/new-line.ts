// Whether a page draws an alert again for the same problem. A screen reader says an alert that comes into the page, and
// it says nothing of an alert that stays as it is.
import type { Locator } from "@playwright/test";

/** Marks the alert `line` that is in the page now. */
export const markOld = (line: Locator) => line.evaluate(e => e.setAttribute("data-old", ""));
/** The alert that came into the page after markOld. */
export const newLine = (line: Locator) => line.and(line.page().locator(":not([data-old])"));
