// Mistak's visit counts and events (design 34, "The site's frame"; Hedge School's designs 11 and 17): the analytics of
// every site (@abstractclass/site/analytics.svelte.ts), with this build's two services. The build names the services
// (VITE_POSTHOG_KEY, VITE_CF_ANALYTICS_TOKEN): the one PostHog project of all the sites, and the domain's one
// Cloudflare Web Analytics site (docs/hosting.md, "Mistak (mistak.abstractclass.org)": the job's variables, and "No
// analytics on the previews"). Without them, as in development and in the previews, nothing loads, and a build without
// PostHog's key holds none of its code (the shared analytics read the key). The consent's one purpose, where the build
// stores practice games, is the random number that links them, as on the two other sites (Hedge School's design 25). A
// build that stores none asks for no consent.
import { STORES_PRACTICE_GAMES } from "@abstractclass/site/edition.ts";
import { isInternal } from "#lib/internalTraffic.ts";
import { BROWSER_NUMBER_KEY, CONSENT_KEY } from "#lib/site.ts";
import { Analytics } from "@abstractclass/site/analytics.svelte.ts";

export const analytics = new Analytics({
  cfToken: import.meta.env.VITE_CF_ANALYTICS_TOKEN,
  games: STORES_PRACTICE_GAMES ? { consent: CONSENT_KEY, number: BROWSER_NUMBER_KEY } : undefined,
  isInternal,
});

export const ASKS_CONSENT = analytics.asksConsent;
// The banner and the Privacy page's choices take `analytics` itself.
export const { consentChosen, linksGames, startAnalytics, track, trackOnce, engineError, siteError, setVisitor,
               browserNumber, keptNumber, forgetNumber } = analytics;
