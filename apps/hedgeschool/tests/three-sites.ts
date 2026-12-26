// The three sites for a spec whose cases are the same on each: a site's name, the address of its page at a path, and
// why its cases skip ("" where they run). Hedge School is the project's own base (BASE_URL). Cyanotype's cases skip
// when CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none. Beside them, what the specs of
// a page whose code does not load share.
import type { BrowserContext, Page } from "./page-log.ts";
import { CYANOTYPE } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";
import { toPostHog } from "./posthog.ts";

/** Each route's node but the root layout's (nodes/0) and the error page's (nodes/1). */
export const PAGE_NODES = /\/_app\/immutable\/nodes\/(?![01]\.)[^/]+\.js$/;

/** The site's error page (@abstractclass/site's ErrorPage.svelte). */
export const errorPage = (page: Page) => page.locator("[data-error-page]");

/** Stops PostHog's requests in each page of the context. */
export const blockPostHog = (context: BrowserContext) => context.route(toPostHog, route => route.abort());

/** The address of a page on the site at `origin` (none: the tests' baseURL). */
export const pageAt = (origin: string | undefined) => (path: string) => (origin ? new URL(path, origin).href : path);

/** `as const` keeps each name's own text in its type, so the type check sees a list by name that lacks a site. */
export const SITES = [
  { name: "Hedge School", at: pageAt(undefined), skip: "" },
  { name: "Cyanotype", at: pageAt(CYANOTYPE), skip: CYANOTYPE ? "" : "CYANOTYPE_BASE_URL gives no Cyanotype preview" },
  { name: "Mistak", at: pageAt(MISTAK), skip: MISTAK ? "" : NO_MISTAK },
] as const;
