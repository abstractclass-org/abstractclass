/** A caught error as text for the page: its message, without the "Error: " that String() puts before it. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A text that ends its sentence itself: with ".", "?", "!" or "…", and any closing quotes or brackets after it. */
const ENDED = /[.?!…]["'”’»)\]}]*$/;
/** A "…" right after 10 digits ends no sentence: it marks a long number that the site cut (Mistak's game/record.ts). */
const CUT_NUMBER = /\d{10}…["'”’»)\]}]*$/;

/** A caught error, or a problem's text, as the end of a whole sentence on the page: its text (errorText) with no space
 *  or line break at its end, ended once (ENDED, CUT_NUMBER). */
export const errorSentence = (e: unknown) => {
  const text = errorText(e).trimEnd();
  return ENDED.test(text) && !CUT_NUMBER.test(text) ? text : `${text}.`;
};

/** Why a site's review refuses a game, as the page says it: the site's name `site`, then the problem as a whole
 *  sentence (errorSentence). */
export const cannotReview = (site: string, problem: unknown) =>
  `${site} cannot review this game: ${errorSentence(problem)}`;

/** Why a request failed, for a script's line in Node. Node's fetch throws "fetch failed" and gives the reason as the
 *  error's cause. The cause's message comes first, because it says more than its code ("getaddrinfo ENOTFOUND
 *  example.org", not "ENOTFOUND"). Then the code, for a cause with an empty message, then the error's own text.
 *  fetch-engine.mjs and the site package's release-check.mjs both use it. */
export const fetchReason = (e: unknown) => {
  const cause = e instanceof Error ? (e.cause as { message?: unknown; code?: unknown } | undefined) : undefined;
  return String(cause?.message || cause?.code || errorText(e));
};
