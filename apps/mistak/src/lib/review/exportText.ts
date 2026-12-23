// The annotated record of a reviewed game (docs/design/34-tak-site.md, "The annotated record"), from the review page's
// own review, or from the browser's store alone where no review runs (the Review tab): the engine's rules give the
// positions, the record's flattening marks are checked against them, the stored results give the values, and nothing is
// searched (@abstractclass/analysis/storedReview.ts). Both write the same record, as Cyanotype's exportText.ts does.
// The review page's link to PTN Ninja holds the same record (ptnNinja.ts).
import { annotatedFromStore as fromStore } from "@abstractclass/analysis/storedReview.ts";
import { annotatedInput, annotatedText as textOf } from "@abstractclass/analysis/annotate.ts";
import { LABEL_VISITS } from "@abstractclass/analysis/cache.ts";
import { review, type Review, type Unit } from "@abstractclass/analysis/model.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { inSiteWords } from "@abstractclass/site/engineLines.ts";
import { loadEngine, networkName, settingsFor } from "../analysis/engineSettings.ts";
import { playerNames, startOf, type GameRecord } from "../game/record.ts";
import { loadGame } from "../game/store.ts";
import { ENGINE_NAME, SITE_NAME } from "../site.ts";
import { annotatedRecord, ptnGame, type AnnotateInput } from "./annotate.ts";
import { openInPtnNinja, type NinjaLink } from "./ptnNinja.ts";
import { openStored } from "./storedReview.ts";
import { tak, type Tak } from "./tak.ts";

const site = { name: SITE_NAME, networkName, write: annotatedRecord };
/** The annotated record of a review. Its note names the network and the least visits of the game's searches
 *  (@abstractclass/analysis/annotate.ts, annotatedText). */
export const annotatedText = textOf<Tak>(site);

/** The link that opens the annotated record of a review in PTN Ninja, at the position after `path`. */
export function ptnNinjaPage(R: Review<Tak>, unit: Unit, record: GameRecord, branches: AnnotateInput["branches"], network: string,
                             path: string[]): NinjaLink {
  const input = annotatedInput(site, R, unit, record, branches, network);
  return openInPtnNinja(ptnGame(input), input, path);
}

/** The annotated record of a stored game, from the stored results of the network and the review depth that the game
 *  reviews with (settingsFor), with the labels by turn, as the review page writes it: a turn is one move in Tak. Loads
 *  the engine's rules, not its network. An engine that fails there throws in Takumi's line for it (inSiteWords), which
 *  the Export menu shows. */
export async function annotatedFromStore(id: string, manifest: Manifest | null): Promise<string> {
  const stored = await loadGame(id);
  if (!stored) throw new Error(`This browser has no game ${id}.`);
  const { network, visits } = settingsFor(stored.game, loadEngine()), record = stored.record;
  return fromStore({
    game: tak, id, moves: record.moves, komi: record.komi, start: startOf(record.tags),
    // A record whose flattening marks the rules refuse: the review says why, and so does the export
    open: async (g, v, search, model) => {
      const problem = await openStored(g, record, v, search, model);
      return problem === false ? g.error : problem;
    },
  }, manifest, network, visits, playerNames(record.tags), (data, branches) =>
    annotatedText(review(tak, data, "margin", LABEL_VISITS), "turn", record, branches, network))
    .catch(e => { throw inSiteWords(e, ENGINE_NAME); });
}
