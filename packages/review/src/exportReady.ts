// Whether a kept game's Export menu opens in the Review tab, and if not, why (Hedge School's design 13, item 3), the
// same on each site. The menu opens for a review that is finished with the site's engine, and the network and the depth
// that the game reviews with. The engine's manifest names that engine and its networks, so no menu opens before it
// loads. The reason is text that a player follows, in strict Simplified Technical English.
import { reviewAgainWhy, reviewCovers, reviewMark, type ReviewMark } from "@abstractclass/analysis/games.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { engineLine } from "@abstractclass/site/engineLines.ts";

/** A kept game's Export: `ready` when it opens, else `why` not. `mark` is the game's finished review, and `setUp` says
 *  that the game has a set-up start. `settings` are the network and the depth that the game reviews with. `manifest` is
 *  undefined while it loads, and null when it did not load. `engine` is the site's name for its engine (engineLine). */
export function exportReady({ mark, setUp, settings, manifest, engine }: {
  mark: ReviewMark | undefined; setUp: boolean; settings: { network: string; visits: number };
  manifest: Manifest | null | undefined; engine?: string;
}): { ready: boolean; why: string } {
  const want = manifest ? reviewMark(manifest, settings.network, settings.visits) : null;
  if (reviewCovers(mark, want)) return { ready: true, why: "" };
  return { ready: false, why: whyNot() };

  function whyNot(): string {
    if (setUp) return "A game from a set-up start opens on the Analysis board: export it there.";
    if (!mark) return "Open the game to review it, then export.";
    // Without the manifest the site cannot tell whether the review is finished. While it loads, no reason is true yet.
    if (!manifest) return manifest === null ? engineLine("unstarted", engine) : "";
    if (reviewAgainWhy(mark, want))
      return "The engine has a new version: open the game, choose Review again, then export.";
    return "Open the game to finish its review with the engine settings now, then export.";
  }
}
