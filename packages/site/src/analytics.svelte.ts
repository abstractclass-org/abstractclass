// A site's visit counts (Hedge School's design 11): Cloudflare Web Analytics and PostHog, both with no cookies and
// nothing stored in the browser for them, so neither asks for consent. PostHog runs in its cookieless mode
// (posthog.ts): it counts visitors by a hash on its servers.
//
// Each site makes one Analytics with its build's Cloudflare token and its own keys in the browser (Hedge School's and
// Cyanotype's src/lib/analytics.svelte.ts). PostHog's key is the build's, the same project for every site (POSTHOG).
// Without the services, as in development and in the previews, nothing loads. Neither service sees a game: a page whose address holds a game after its `#` (a record, a packed review or
// analysis, Hedge School's design 22) takes it out of the address before it starts them, every other page starts them
// from the layout, and the review names its game's id after the `#`, which neither records.
//
// PostHog also takes events (Hedge School's design 17): what a visitor did, in counts and ranges (measure.ts), for the
// decisions in that design. A browser with the flag of internal traffic (internalTraffic.ts) marks its events, so that
// the owner's visits stay out. It takes the error reports too (engineError, siteError and its pageError, and the page's
// uncaught errors in posthog.ts), with no game, record or name in them (scrub.ts).
//
// The consent has one purpose (Hedge School's design 25), in a build that stores practice games: the random number
// that links this browser's practice games, where the site stores them. The banner's Accept and Decline set it, and
// the privacy page's switch. A build that stores no practice games asks for no consent.
//
// A browser that refuses the site's store (@abstractclass/storage/db.ts, onRefusal) sends the event store_refused once
// in a page's life, with why (`store_failure`): the count of the browsers that keep no data. A site that asks for
// consent sends it only once the visitor has chosen.
import { readLocalJson, readLocal, writeLocal } from "@abstractclass/storage/local.ts";
import { onRefusal, type StoreFailure } from "@abstractclass/storage/db.ts";
// A type only: the build drops it, so a build without PostHog's key holds none of its code.
import type { PostHogClient } from "./posthog.ts";
import { Leaving } from "./leaving.ts";

export type Consent = "granted" | "denied";
export type Purpose = "games";
export type EventParams = Record<string, string | number | boolean>;

/** The kinds of the engine's caught failures (Analytics.engineError, Hedge School's design 17): a network or a bot that
 *  did not load, the GPU worker lost, a practice game's bot, and a search worker lost after it loaded. */
export type EngineErrorKind = "load" | "gpu" | "practice" | "worker";

/** The kinds of the site's other caught failures (Analytics.siteError, Hedge School's design 17): a page that failed,
 *  which the error page shows in its place (pageError), the image of a line that the review did not make, an export of
 *  the Export menu that did not complete, and what the browser did not delete: the practice games, or a game of the
 *  Review tab's list. */
export type SiteErrorKind = "page" | "image" | "export" | "delete";

/** What a site gives its analytics: Cloudflare Web Analytics' token from its build (none in development), the keys of
 *  the practice games' consent where the build stores them, and the flag of internal traffic. PostHog's key is the
 *  build's VITE_POSTHOG_KEY, the same for every site (POSTHOG). */
export interface AnalyticsOptions {
  cfToken: string | undefined; // Cloudflare Web Analytics' token
  /** Where a build that stores practice games keeps the consent (the purpose "games"), and the random number. */
  games: { consent: string; number: string } | undefined;
  isInternal: () => boolean;
}

/** PostHog's key and the import of its client, from the build's VITE_POSTHOG_KEY: one project for all the sites. A
 *  build without the key has none: the build drops the import with its branch, so it holds none of PostHog's code
 *  (check:all's steps `cyanotype-no-posthog` and `mistak-no-posthog`). */
const POSTHOG = import.meta.env.VITE_POSTHOG_KEY
  ? { key: import.meta.env.VITE_POSTHOG_KEY as string, load: () => import("./posthog.ts") }
  : undefined;

/** One site's analytics. Its members are arrows, so that a site can export them one by one. */
export class Analytics {
  /** The purposes that this build asks about: the games' link where the build stores practice games. */
  readonly purposes: Purpose[];
  /** Whether the site asks for consent: only a build with a purpose does. */
  readonly asksConsent: boolean;
  /** The visitor's choice for each purpose, null before they choose: read as the site starts (the constructor). */
  readonly consent = $state<Record<Purpose, Consent | null>>({ games: null });

  readonly #o: AnalyticsOptions;
  #started = false;
  /** PostHog's client, once its file has loaded and it has started: null where it did not, and no promise before the
   *  services start or in a build without the key. */
  #client: Promise<PostHogClient | null> | null = null;
  readonly #sent = new Set<string>();
  /** Why the browser refused the site's store, once it did, until the event store_refused goes. */
  #refusal: StoreFailure | null = null;
  /** The page's leave, which holds or drops the error reports (leaving.ts). Outside a browser no event comes, and each
   *  report goes at once. */
  readonly #leaving = new Leaving(typeof window === "undefined" ? new EventTarget() : window);

  constructor(o: AnalyticsOptions) {
    this.#o = o;
    this.purposes = o.games ? ["games"] : [];
    this.asksConsent = this.purposes.length > 0;
    Object.assign(this.consent, this.#readChoices());
    // A choice made in another tab of the site (its banner or its privacy page): the browser tells the other tabs when
    // one writes the key, and each takes the choice, so that its banner and its privacy page follow it.
    if (typeof window !== "undefined" && o.games) {
      const key = o.games.consent;
      window.addEventListener("storage", e => {
        if (e.key === key || e.key === null) Object.assign(this.consent, this.#readChoices()); // null: storage cleared
        this.#sendRefusal();
      });
    }
  }

  #readChoices(): Record<Purpose, Consent | null> {
    const kept = this.#o.games ? readLocalJson<Partial<Record<Purpose, unknown>>>(this.#o.games.consent) ?? {} : {};
    return { games: kept.games === "granted" || kept.games === "denied" ? kept.games : null };
  }

  /** Whether the visitor has chosen for every purpose that this build asks about: the banner shows until they have. */
  consentChosen = () => this.purposes.every(p => this.consent[p] !== null);

  /** Whether the visitor accepts the games' link now, as the browser keeps it, not as this page read it: another tab
   *  may have changed it since. Read before a game takes or sends the number. */
  linksGames = () => this.#readChoices().games === "granted";

  /** Loads both services once. Call it only when the address holds no record. */
  startAnalytics = () => {
    if (this.#started) return;
    this.#started = true;
    const { cfToken } = this.#o;
    const posthog = POSTHOG;
    if (cfToken) addScript("https://static.cloudflareinsights.com/beacon.min.js", { "data-cf-beacon": JSON.stringify({ token: cfToken }) });
    if (posthog) {
      // A browser with the flag of internal traffic (internalTraffic.ts): every event of the page has the property
      // `internal`, the first page view too, for PostHog's filter of internal and test users.
      const properties: EventParams = this.#o.isInternal() ? { internal: true } : {};
      // A client whose file did not load, or that did not start: the page counts nothing.
      this.#client = posthog.load().then(m => m.startPostHog(posthog.key, properties, this.#leaving)).catch(() => null);
    }
    onRefusal(why => {
      this.#refusal ??= why; // the first reason
      this.#sendRefusal();
    });
  };

  /** The event store_refused, once in the page's life, when the browser refused the site's store: after the visitor's
   *  choice, where the site asks for consent. Its one property says why: "blocked", "full", "otherTab" or
   *  "newerTab" (StoreFailure). */
  #sendRefusal() {
    if (!this.#refusal || !this.consentChosen()) return;
    this.trackOnce("store_refused", "store_refused", { store_failure: this.#refusal });
  }

  /** Calls PostHog's client once it has started, in the order of the calls. Nothing in a build without it, before the
   *  services start, or where it did not start. */
  #withClient(call: (client: PostHogClient) => void) {
    void this.#client?.then(c => c && call(c));
  }

  /** Sends an event to PostHog (Hedge School's design 17): its name and properties, counts and ranges only, never a
   *  game, a player's name or a game's id. */
  track = (name: string, params: EventParams = {}) => this.#withClient(c => c.capture(name, params));

  /** An engine's failure that the site caught (Hedge School's design 17): the event `engine_error`, which the
   *  reliability report counts, and the error itself to PostHog's error tracking ("Error reports"), each with its
   *  `error_kind`. PostHog's client takes the page's uncaught errors by itself (posthog.ts), and both lose a game, a
   *  record and a name before they go (scrub.ts). A game that the rules refuse is not the site's fault: its page sends
   *  only the event, with `error_kind` "rules". `params` go with both: a lost search worker's `rerun` ("worker"). A
   *  failure that comes as the page goes sends neither: the browser stopped the engine's download (leaving.ts). */
  engineError = (error: unknown, kind: EngineErrorKind, params: EventParams = {}) => {
    this.#leaving.report(() => {
      this.track("engine_error", { error_kind: kind, ...params });
      this.#withClient(c => c.captureException(error, { error_kind: kind, ...params }));
    });
  };

  /** A failure that the site caught, not the engine's (Hedge School's design 17): the error itself to PostHog's error
   *  tracking ("Error reports"), with its `error_kind`, and no event. The page shows the site's own line, and the
   *  error's message goes into the report only. The reliability report counts only the engine's failures
   *  (engineError). A failure that comes as the page goes sends none: the browser stopped the request (leaving.ts). */
  siteError = (error: unknown, kind: SiteErrorKind) => {
    this.#leaving.report(() => this.#withClient(c => c.captureException(error, { error_kind: kind })));
  };

  /** A page that failed, which the site's error page shows in its place (pageError.ts): a site's error of the kind
   *  "page", for SvelteKit's `handleError` (pageErrors), which gives the error alone. */
  pageError = (error: unknown) => this.siteError(error, "page");

  /** Sends an event once for each `key` in this page's life: a feature's first use in a review, not each use. The key
   *  stays in the page: it may name the game. */
  trackOnce = (key: string, name: string, params: EventParams = {}) => {
    if (this.#sent.has(key)) return;
    this.#sent.add(key);
    this.track(name, params);
  };

  /** Properties of the visitor (ranges only) that every later event of the page carries: PostHog's super properties,
   *  which cookieless mode keeps in the page's memory. Not a person property: the site makes no person profiles. */
  setVisitor = (properties: Record<string, string>) => this.#withClient(c => c.register(properties));

  /** Keeps the visitor's choice for a purpose. */
  choose = (purpose: Purpose, choice: Consent) => {
    if (!this.#o.games) return;
    this.consent[purpose] = choice;
    writeLocal(this.#o.games.consent, JSON.stringify(this.consent));
    this.#sendRefusal();
  };

  /** A switch on the privacy page: the choice for its purpose, and "denied" for each purpose not chosen yet, as its
   *  switch shows it off. So a visitor can accept one purpose and decline another without granting it first. */
  chooseShown = (purpose: Purpose, choice: Consent) => {
    for (const p of this.purposes) if (p !== purpose && this.consent[p] === null) this.choose(p, "denied");
    this.choose(purpose, choice);
  };

  /** The banner's Accept or Decline: the same choice for every purpose that this build asks about. */
  chooseAll = (choice: Consent) => {
    for (const p of this.purposes) this.choose(p, choice);
  };

  /** The random number that links this browser's practice games: made on the first game sent with the visitor's
   *  consent, and null without it. A number kept from before stays in the browser after a Decline, unsent, so that the
   *  privacy page can still delete its games (keptNumber). */
  browserNumber = (): string | null => {
    if (!this.#o.games || !this.linksGames()) return null;
    const kept = readLocal(this.#o.games.number);
    if (kept) return kept;
    const made = crypto.randomUUID();
    writeLocal(this.#o.games.number, made);
    return made;
  };

  /** The number kept in this browser, whatever the consent now: the games that went with it can be deleted. */
  keptNumber = () => (this.#o.games ? readLocal(this.#o.games.number) : null);

  /** Forgets the number, once its games are deleted: the next game with consent takes a new one. */
  forgetNumber = () => {
    if (this.#o.games) writeLocal(this.#o.games.number, null);
  };
}

function addScript(src: string, attributes: Record<string, string>) {
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
  document.head.append(script);
}
