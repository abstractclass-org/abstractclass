<script lang="ts">
  // A review that a partner site kept, sent back (`#from=<origin>`, with the partner's `save=`: Hedge School's design 18,
  // as on Cyanotype). The partner's page opened this one with window.open. The review page and the import page show
  // this once the address has lost its `#` part and the analytics have started. The shared step (game/partners.ts,
  // receiveKeptReview) finds the partner by the page's origin, posts `mistak:ready` to it, and takes the review file
  // from that page only. The file loads as one that the Review tab loads (game/reviewFile.ts), and the game keeps the
  // link's save page when it is the partner's. Then the review opens at once. The load and a failure count as Hedge
  // School's do (its design 17).
  import { onMount } from "svelte";
  import { errorSentence } from "@abstractclass/engine/errors.ts";
  import { keepHelp, loadFailure } from "@abstractclass/analysis/games.ts";
  import { openHeld, openReview } from "@abstractclass/import/openReview.ts";
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import { reportCheck } from "@abstractclass/site/checkReport.ts";
  import { inLinkWords } from "@abstractclass/site/engineLines.ts";
  import { openArrived } from "@abstractclass/site/tabPage.svelte.ts";
  import { receiveKeptReview } from "#lib/game/partners.ts";
  import { parseRecord } from "#lib/game/record.ts";
  import { loadReviewFile } from "#lib/game/reviewFile.ts";
  import { setGamePartner } from "#lib/game/store.ts";
  import { engineError } from "#lib/analytics.svelte.ts";
  import { trackLoad, trackLoadFailed } from "#lib/game/sources.ts";
  import { ENGINE_NAME, SITE_NAME } from "#lib/site.ts";
  import { manifestToLoad } from "./recordCheck.ts";

  let { from, save }: { from: string; save: string | null } = $props();

  let phase = $state.raw<{ at: "reading" } | { at: "receiving"; sender: string }
    | { at: "failed"; message: string; help: string | null }>({ at: "reading" });

  onMount(async () => {
    try {
      const { id, file } = await receiveKeptReview(from, save, {
        waiting: sender => { phase = { at: "receiving", sender }; },
        load: async text => loadReviewFile(text, await manifestToLoad()),
        keep: setGamePartner,
      });
      trackLoad("partner_review", parseRecord(file.record).moves.length, { with_results: file.analyses.length > 0 });
      openReview(id);
    } catch (e) {
      phase = { at: "failed", help: keepHelp(e),
                message: `${SITE_NAME} could not load the review: ${errorSentence(inLinkWords(e, ENGINE_NAME))}` };
      trackLoadFailed("partner_review", loadFailure(e));
      reportCheck(e, engineError);
      openHeld(e); // a fault: the tab's memory holds the game
    }
  });
</script>

<!-- The link has left the address. Its line for an engine that failed says to open it again (inLinkWords), which
     works in this tab too, on the review page as on the import page, whose own listener asks for the same load. -->
<svelte:window onhashchange={openArrived} />

<!-- The lines go in the page's message box (the review's or the import page's), which is a grid. -->
{#if phase.at === "reading"}
  <p class="text-muted">Reading the link…</p>
{:else if phase.at === "receiving"}
  <p class="text-muted">Waiting for {phase.sender} to send the review…</p>
{:else}
  <p class="error-quote" role="alert"><AlertText line={phase.message} /></p>
  <!-- After a game that the browser did not keep, the line that helps (keepHelp): the paste and the tools keep games in
       the same store. Text that a player follows, in strict Simplified Technical English. -->
  {#if phase.help}<p>{phase.help}</p>
  {:else}<p>You can paste a game's PTN in the <a href="/review" data-sveltekit-reload>Review tab</a>, or bring games from
    playtak.com with the <a href="/tools">tools</a>.</p>{/if}
{/if}
