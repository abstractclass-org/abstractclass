// The site's name and version (docs/design/34-tak-site.md, "Decision", item 2). The version is the commit the site
// was built from (vite.config.ts).
export const SITE_NAME = "Mistak";
/** The engine's name, as the site shows it: its practice bot and the engine that reviews games. */
export const ENGINE_NAME = "Takumi";
export const SITE_VERSION: string = typeof __SITE_VERSION__ === "string" ? __SITE_VERSION__ : "unknown";
/** The engine files that the build ships (vite.config.ts): its CPU module and networks, by SHA-256. A release that
 *  changes one makes the removal of earlier results due (review/earlierResults.ts). */
export const ENGINE_FILES: string = typeof __ENGINE_FILES__ === "string" ? __ENGINE_FILES__ : "";
/** The live site's address: the canonical address of every page, wherever the page is served (design 23). */
export const SITE_ORIGIN = "https://mistak.abstractclass.org";
/** The site's own copyright: its code, text and design, as every site has it. The works of others that it ships are
 *  on the notices page. */
export { SITE_COPYRIGHT } from "@abstractclass/site/copyright.ts";
/** The key under which this browser keeps the visitor's theme. Also in src/app.html, which reads it before the page
 *  draws. */
export const THEME_KEY = "mistak:theme:1";
/** The key under which an earlier build kept each page's scroll place in this tab. SiteFrame removes what it holds. */
export const PLACES_KEY = "mistak:scroll-places:1";
/** The keys under which this browser keeps the review's display settings, the engine's settings, the id of the last
 *  game reviewed (the Review tab's "Continue your last review": the game is in the browser's store of games,
 *  review/store.ts), and the Analysis board's position on screen. */
export const DISPLAY_KEY = "mistak:review-display:1";
export const ENGINE_KEY = "mistak:engine:1";
export const LAST_REVIEW_KEY = "mistak:review-game:1";
export const BOARD_AT_KEY = "mistak:board-at:1";
/** The position being made in the board editor, in TPS. */
export const EDITOR_KEY = "mistak:editor:1";
/** Practice's keys: the choices on the settings card, the game in progress, and the page's display settings. */
export const PRACTICE_CHOICES_KEY = "mistak:practice-choices:1";
export const PRACTICE_GAME_KEY = "mistak:practice-game:1";
export const PRACTICE_DISPLAY_KEY = "mistak:practice-display:1";
/** The keys that only a build that stores practice games writes: the games that wait to go to the site
 *  (practice/send.ts), the visitor's choice of the games' link and the browser's random number
 *  (analytics.svelte.ts). */
export const PRACTICE_OUTBOX_KEY = "mistak:practice-outbox:1";
export const CONSENT_KEY = "mistak:consent:1";
export const BROWSER_NUMBER_KEY = "mistak:browser-number:1";
