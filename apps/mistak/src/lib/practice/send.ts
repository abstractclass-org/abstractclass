// Practice games against Takumi sent to the site when they end (docs/design/34-tak-site.md, "Practice against Takumi";
// Hedge School's design 25): the practice's sending (@abstractclass/practice/send.ts), with Mistak's queue, version,
// analytics and Tak's check (stored.ts), the same object that the Function takes, as Cyanotype's
// src/lib/practice/send.ts. A game that could not be sent waits in this browser, and goes on a later visit (the layout
// sends it). Only a build that stores games sends them (STORES_PRACTICE_GAMES, the build's VITE_STORE_PRACTICE_GAMES):
// the site's production and preview deployments, each to its own database.
import { STORES_PRACTICE_GAMES } from "@abstractclass/site/edition.ts";
import { practiceSender } from "@abstractclass/practice/send.ts";
import { forgetNumber, keptNumber, linksGames } from "../analytics.svelte.ts";
import { PRACTICE_OUTBOX_KEY, SITE_VERSION } from "../site.ts";
import { TAK, type TakSide } from "./stored.ts";

export type { StoredPractice } from "./stored.ts";

export const { storedGame, sendPractice, flushPractice, deletePractice } = practiceSender<TakSide>({
  outbox: PRACTICE_OUTBOX_KEY, stores: STORES_PRACTICE_GAMES, version: SITE_VERSION,
  linksGames, keptNumber, forgetNumber, rules: TAK,
});
