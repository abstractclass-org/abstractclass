// What the pages' code shares with the load notice (loadNotice.ts): its words, the browsers' words for a module that
// did not load, and what the error page tells it. loadNotice.ts holds the text of the notice's scripts, and code that
// imports it carries that text too. Only the build needs the text, so the pages' code imports this module.

/** The notice's words (strict Simplified Technical English: the player follows them). "Load the page again" is the
 *  way out that the Practice page's own notices use (@abstractclass/practice's practice.ts). */
export const LOAD_NOTICE = { text: "Part of this page did not load.", action: "Load the page again" } as const;

/** The browsers' words for a module that did not load: Chrome's and Firefox's, which the module's address follows, and
 *  Safari's, which name no module. */
export const NAMES_MODULE = "dynamically imported module", NAMES_NONE = "Importing a module script failed";

/** A browser's message for a module that did not load. */
export const MODULE_NOT_LOADED = new RegExp(`${NAMES_MODULE}|${NAMES_NONE}`);

/** The window's event that tells the script that the error page shows. */
export const ERROR_PAGE_SHOWS = "load-notice-stand-down";

/** The value of the notice's attribute data-load-notice once its words have stood for ALERT_DELAY. */
export const SAID = "said";

/** Takes the notice away, and keeps it away while the error page ([data-error-page]) shows. The error page calls it
 *  once it is in the page. It gives whether the notice's alert had its words for long enough (SAID), so that the error
 *  page does not say them again. */
export function standDown(): boolean {
  const said = document.querySelector(`[data-load-notice="${SAID}"]`) !== null;
  dispatchEvent(new Event(ERROR_PAGE_SHOWS));
  return said;
}
