<script lang="ts">
  // Cyanotype's Review tab without a game (design 33): its words, its box, its games, its files, its exports and its
  // events, for the tab that every site shares (@abstractclass/review's ReviewTab.svelte).
  import { goto } from "$app/navigation";
  import ReviewTab from "@abstractclass/review/ReviewTab.svelte";
  import { parseRecord, playerNames } from "#lib/game/record.ts";
  import { readPasted } from "#lib/game/paste.ts";
  import { setUpStart } from "#lib/game/position.ts";
  import { importRecord } from "#lib/game/import.ts";
  import { deleteGame, lastReview, listGames } from "#lib/game/store.ts";
  import { fileKind, openAnalysisFile } from "#lib/game/analysisFile.ts";
  import { loadReviewFile } from "#lib/game/reviewFile.ts";
  import { loadEngine, settingsFor } from "#lib/analysis/engineSettings.ts";
  import { manifestToLoad } from "./recordCheck.ts";
  import { deliverExport, reviewExports } from "./reviewExports.ts";
  import { annotatedFromStore } from "./exportText.ts";
  import { ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
  import { engineError, setVisitor, siteError, track } from "#lib/analytics.svelte.ts";
  import { trackExport, trackImport, trackImportFailed, trackLoad, trackLoadFailed } from "#lib/game/sources.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";

  let { chosen }: { chosen: boolean } = $props(); // the page has chosen the Review tab (ReviewTab.svelte)
  const engine = loadEngine();
</script>

<ReviewTab {chosen} site={SITE_NAME} heading="Review your Blueprints game"
           intro="See where the game turned, which moves cost you, and what was better. The engine runs in your browser."
           store={{ listGames, lastReview, deleteGame }}
           describe={({ game, record }) => ({
             players: playerNames(record.tags), length: `${record.moves.length} ${record.moves.length === 1 ? "move" : "moves"}`,
             setUp: !!setUpStart(record.tags.Position), settings: settingsFor(game, engine),
           })}
           imports={{
             source: () => "pasted_record", unread: () => "record", waiting: () => "Checking…",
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
             items: reviewExports, engine: ENGINE_NAME,
             run: (kind, id, record, m) => deliverExport(kind, id, record, m, () => annotatedFromStore(id, m)),
           }}
           events={{ track, setVisitor, engineError, siteError, trackExport, trackImport, trackImportFailed, trackLoad,
                     trackLoadFailed }}>
  {#snippet box(form)}
    <label for="record" class="block mb-1 text-sm font-semibold">A game record</label>
    <textarea id="record" rows="4" bind:value={form.text} spellcheck="false"
              class="w-full px-2.5 py-2 font-mono text-sm/[1.4] bg-page text-ink border border-line rounded resize-y focus:outline-2 focus:outline-accent"
              placeholder={'[Blue "you"] [Red "them"]\n1. 1:-1,1>2:0,-1 2. 1:-1,1>2:-2,1 1:0,2>2:0,3 3. 1:0,2>2:2,2 2@1,-5 4. 2@6,-5x 2@3,-7x+10 …'}></textarea>
  {/snippet}
  {#snippet hint()}In the <a href="/notation">notation</a>: turns as <code>1.</code> and <code>2.</code>,
    a placement as <code>2@1,-5</code>, an edit as <code>1:0,2>2:2,2</code>, a capture as <code>2@6,-5x</code> or
    <code>2@3,-7x+10</code>, a timeout as <code>pass</code>. A plain list of moves works too.{/snippet}
  {#snippet from()}From <a href="https://strategyjam.org/blueprints/" target="_blank" rel="noopener noreferrer">strategyjam.org</a>:
    use the <a href="/tools">bookmarklet or the userscript</a>, one click on the game's page.{/snippet}
  {#snippet footer()}<SiteFooter />{/snippet}
</ReviewTab>
