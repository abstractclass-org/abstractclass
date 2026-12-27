// What a site gives to the two reviews that arrive after its review page's `#`: a shared one (SharedArrival.svelte) and
// one that a partner site kept (PartnerArrival.svelte). Cyanotype's and Mistak's review pages show both, and their
// import pages show the partner's. Each site gives its parts once, in its src/lib/review/arrival.ts. Hedge School's
// arrival step (its Arrival.svelte) is its own: it takes a tool's game too.
import type { SharedReview } from "@abstractclass/analysis/share.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import type { importEvents } from "@abstractclass/import/importEvents.ts";
import type { KeptReviewSteps } from "@abstractclass/import/partners.ts";
import type { GameWords } from "./game.ts";

/** A review file's game, once the browser keeps it. */
export interface LoadedReview { id: string; file: { record: string; analyses: unknown[] } }

/** A site's parts of a review that arrives. */
export interface ArrivalSite extends Pick<ReturnType<typeof importEvents>, "trackLoad" | "trackLoadFailed"> {
  /** The site's name, and its name for its engine. */
  name: string;
  engine: string;
  words: GameWords;
  /** What the player can paste, and where the site's tools bring games from, for the line under a failure. */
  paste: string;
  source: string;
  /** The engine's manifest, or a throw of why the site has none. */
  manifest: () => Promise<Manifest>;
  /** Reads a shared review's text (`packed`). */
  decodeShare: (packed: string) => SharedReview;
  /** Keeps a shared review's game with the sender's network, null when the site does not ship it. The engine's rules
   *  check the game first. It answers the game's id. */
  importShare: (shared: SharedReview, network: string | null) => Promise<string>;
  /** Receives a review that a partner site kept: partnerSite's own (@abstractclass/import/partners.ts), which checks
   *  the link's partner, the page that sends the file, and the save page. */
  receiveKeptReview: (from: string, save: string | null, steps: KeptReviewSteps<LoadedReview>) => Promise<LoadedReview>;
  /** Checks a review file and keeps its game and its results. */
  loadReviewFile: (text: string, manifest: Manifest) => Promise<LoadedReview>;
  /** The number of moves of a file's record. */
  moveCount: (record: string) => number;
  playerNames: (tags: Record<string, string>) => { blue: string; red: string };
  networkName: (id: string) => string;
  /** The site's analytics (Hedge School's design 17), beside its load events. */
  track: (name: string, params: Record<string, string | number | boolean>) => void;
  engineError: Parameters<typeof import("@abstractclass/site/checkReport.ts").reportCheck>[1];
}
