<script lang="ts">
  // Hedge School's Review tab without a game (design 22): its words, its box, its games, its files, its exports and its
  // events, for the tab that every site shares (@abstractclass/review's ReviewTab.svelte).
  import { goto } from "$app/navigation";
  import ReviewTab from "@abstractclass/review/ReviewTab.svelte";
  import { playerNames, parseRecord } from "#lib/game/record.ts";
  import { setUpStart } from "#lib/engine/notation.ts";
  import { deleteGame, lastReview, listGames } from "#lib/game/store.ts";
  import { loadEngine, settingsFor } from "#lib/analysis/engineSettings.ts";
  import { manifestToLoad } from "#lib/game/check.ts";
  import { importRecord } from "#lib/game/import.ts";
  import { pastedSource, readPasted } from "#lib/game/paste.ts";
  import { fileKind, openAnalysisFile } from "#lib/game/analysisFile.ts";
  import { SITE_NAME, SITE_VERSION } from "#lib/edition.ts";
  import { deliverExport, loadReviewFile, reviewExports } from "#lib/game/reviewFile.ts";
  import { annotatedFromStore } from "#lib/review/exportText.ts";
  import { engineError, setVisitor, siteError, track } from "#lib/analytics.svelte.ts";
  import { trackExport, trackImport, trackImportFailed, trackLoad, trackLoadFailed } from "#lib/game/sources.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";

  let { chosen }: { chosen: boolean } = $props(); // the page has chosen the Review tab (ReviewTab.svelte)
  const engine = loadEngine();
</script>

<ReviewTab {chosen} site={SITE_NAME} heading="Review your Enclosure game"
           intro="See where the game turned, which edges cost you, and what was better. The engine runs in your browser."
           store={{ listGames, lastReview, deleteGame }}
           describe={({ game, record }) => ({
             players: playerNames(record.tags), length: `${record.moves.length} edges`,
             setUp: !!setUpStart(record.tags.Position), settings: settingsFor(game, engine),
           })}
           imports={{
             source: pastedSource, unread: () => "record", waiting: () => "Checking…",
             read: text => {
               const { recordText, record } = readPasted(text);
               return { moves: record.moves, keep: () => importRecord(recordText, record) };
             },
           }}
           files={{
             kind: fileKind, go: goto,
             open: async (text, load, ask) => openAnalysisFile(text, await manifestToLoad(load), ask),
             review: async (text, load) => {
               const { id, file } = await loadReviewFile(text, await manifestToLoad(load));
               return { id, moves: parseRecord(file.record).moves.length, results: file.analyses.length > 0 };
             },
           }}
           exports={{
             items: reviewExports,
             run: (kind, id, record, m) => deliverExport(kind, id, record, m, SITE_VERSION, () => annotatedFromStore(id, m)),
           }}
           events={{ track, setVisitor, engineError, siteError, trackExport, trackImport, trackImportFailed, trackLoad,
                     trackLoadFailed }}>
  {#snippet box(form)}
    <label for="record" class="block mb-1 text-sm font-semibold">A game record</label>
    <textarea id="record" rows="4" bind:value={form.text} spellcheck="false"
              class="w-full px-2.5 py-2 font-mono text-sm/[1.4] bg-page text-ink border border-line rounded resize-y focus:outline-2 focus:outline-accent"
              placeholder={'[Blue "you"] [Red "them"]\n1. D10-G10 2. N11-Q10 L10-N11 3. D10-G9 G9-H10 …'}></textarea>
  {/snippet}
  {#snippet hint()}In the engine's <a href="/notation">notation</a>: turns as <code>1.</code> and <code>2.</code>, edges as
    <code>D10-G10</code>, a cut as <code>D10-G10x</code>, a timeout as <code>pass</code>. A plain list of edges works too.{/snippet}
  {#snippet from()}From <a href="https://strategyjam.org/enclosure/" target="_blank" rel="noopener noreferrer">strategyjam.org</a>
    or <a href="https://meaf.us/sst1/" target="_blank" rel="noopener noreferrer">meaf.us</a>: use the <a href="/tools">bookmarklet or the
    userscript</a>, one click on the game's page.{/snippet}
  {#snippet footer()}<SiteFooter />{/snippet}
</ReviewTab>
