<script lang="ts">
  // Mistak's Review tab without a game (docs/design/34-tak-site.md, item 10): its words, its box, its games, its files,
  // its exports and its events, for the tab that every site shares (@abstractclass/review's ReviewTab.svelte). The box
  // takes a link to a playtak game, a PTN Ninja link or PTN (ways.ts tells them apart). A game that the site does not
  // take shows why under the box, and the text stays, so that the player can correct it. The box's border is then red
  // and the reason is in the text's own colour.
  import { goto } from "$app/navigation";
  import ReviewTab from "@abstractclass/review/ReviewTab.svelte";
  import { parseRecord, playerNames, startOf, type GameRecord } from "#lib/game/record.ts";
  import { setUpStart } from "#lib/game/tps.ts";
  import { PRACTICE_EVENT } from "#lib/practice/takumi.ts";
  import { keepChecked } from "#lib/game/import.ts";
  import { deleteGame, lastReview, listGames } from "#lib/game/store.ts";
  import { loadReviewFile } from "#lib/game/reviewFile.ts";
  import { fileKind, openAnalysisFile } from "#lib/game/analysisFile.ts";
  import { loadEngine, settingsFor } from "#lib/analysis/engineSettings.ts";
  import { bringGame, readWay, type Way } from "#lib/import/ways.ts";
  import { checkRecord, manifestToLoad } from "./recordCheck.ts";
  import { deliverExport, reviewExports } from "./reviewExports.ts";
  import { annotatedFromStore } from "./exportText.ts";
  import { ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
  import { engineError, setVisitor, siteError, track } from "#lib/analytics.svelte.ts";
  import { pastedSource, trackExport, trackImport, trackImportFailed, trackLoad,
           trackLoadFailed } from "#lib/game/sources.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";

  let { chosen }: { chosen: boolean } = $props(); // the page has chosen the Review tab (ReviewTab.svelte)
  const engine = loadEngine();
  const EXAMPLE = '[Size "6"]\n[Komi "2"]\n1. a1 f6\n2. c3 d4 …';

  /** The way of the text in the box (ways.ts): a link when it reads as no way. */
  const wayOf = (text: string): Way["way"] => { try { return readWay(text).way; } catch { return "link"; } };
  /** Whether the text is a game that another site holds, so that the button says what it waits for. */
  const asks = (text: string) => ["playtak", "short"].includes(wayOf(text));
  /** The board's size, from the start: "6x6". */
  const sizeText = (r: GameRecord) => { const n = r.tags.Size?.trim() || ""; return /^\d$/.test(n) ? `${n}x${n} · ` : ""; };
</script>

<!-- A practice game from a set-up start opens on the Analysis board, as its own "Analyze the game" does and as on both
     sites. An imported record with a `TPS` tag keeps its review. -->
<ReviewTab {chosen} site={SITE_NAME} heading="Review your Tak game"
           intro="See where the game turned, which moves cost you, and what was better. {ENGINE_NAME}, our engine, runs in your browser."
           problemClass="[overflow-wrap:anywhere]" hintId="game-hint"
           fileHint="Load a review file that {SITE_NAME} exported, from this browser or from a different browser. You can also drop the file on this page. The review opens immediately, with the results of the engine in the file."
           store={{ listGames, lastReview, deleteGame }}
           describe={({ game, record }) => ({
             players: playerNames(record.tags), before: sizeText(record),
             length: `${record.moves.length} ${record.moves.length === 1 ? "move" : "moves"}`,
             setUp: record.tags.Event === PRACTICE_EVENT && !!setUpStart(startOf(record.tags)), settings: settingsFor(game, engine),
           })}
           imports={{
             source: text => pastedSource(wayOf(text)), unread: text => (wayOf(text) === "pasted" ? "record" : "link"),
             waiting: text => (asks(text) ? "Getting the game…" : "Checking…"),
             read: async given => {
               const { text, game } = await bringGame(given, fetch);
               return { moves: game.moves, keep: async () => keepChecked(text, game, await checkRecord(game)) };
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
    <label for="game" class="block mb-1 text-sm font-semibold">A link to a game, or a game record</label>
    <textarea id="game" rows="4" bind:value={form.text} oninput={() => (form.problem = "")} spellcheck="false" autocomplete="off"
              aria-describedby="game-hint" aria-invalid={form.problem !== ""}
              class="w-full px-2.5 py-2 font-mono text-sm/[1.4] bg-page text-ink border border-line aria-invalid:border-(--error) rounded resize-y focus:outline-2 focus:outline-accent"
              placeholder={EXAMPLE}></textarea>
  {/snippet}
  {#snippet hint()}Paste a link to a finished game on playtak.com, a
    PTN Ninja link, or the game's record in <a href="/notation">PTN</a>.{/snippet}
  {#snippet from()}For a game on playtak.com that is not finished, use the
    <a href="/tools">bookmarklet or the userscript</a>: one click on the game's page.{/snippet}
  {#snippet footer()}<SiteFooter />{/snippet}
</ReviewTab>
