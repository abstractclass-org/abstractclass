<script lang="ts">
  // A review that a partner site kept, sent back (`#from=<origin>`, with the partner's `save=`: Hedge School's design
  // 18, and design 33, "Partner sites", item 7). The partner's page opened this one with window.open. Cyanotype's and
  // Mistak's review and import pages show this once the address has lost its `#` part and the analytics have started,
  // as Hedge School's arrival step (its Arrival.svelte) takes `from=` on both. The shared step
  // (@abstractclass/import/partners.ts, receiveKeptReview) finds the partner by the page's origin, posts the site's
  // `ready` to it, and takes the review file from that page only. The file loads as one that the Review tab loads, and
  // the game keeps the link's save page when it is the partner's. Then the review opens at once: with the file's
  // results it searches nothing, and a review by an earlier engine opens as its snapshot. The load and a failure count
  // as Hedge School's do (its design 17).
  import { onMount } from "svelte";
  import { errorSentence } from "@abstractclass/engine/errors.ts";
  import { keepHelp, loadFailure, setGamePartner } from "@abstractclass/analysis/games.ts";
  import { openHeld, openReview } from "@abstractclass/import/openReview.ts";
  import { reportCheck } from "@abstractclass/site/checkReport.ts";
  import { inLinkWords } from "@abstractclass/site/engineLines.ts";
  import { openArrived } from "@abstractclass/site/tabPage.svelte.ts";
  import ArrivalFailure from "./ArrivalFailure.svelte";
  import type { ArrivalSite } from "./arrivals.ts";

  let { site, from, save }: { site: ArrivalSite; from: string; save: string | null } = $props();

  let phase = $state.raw<{ at: "reading" } | { at: "receiving"; sender: string }
    | { at: "failed"; message: string; help: string | null }>({ at: "reading" });

  onMount(async () => {
    try {
      const { id, file } = await site.receiveKeptReview(from, save, {
        waiting: sender => { phase = { at: "receiving", sender }; },
        load: async text => site.loadReviewFile(text, await site.manifest()),
        keep: setGamePartner,
      });
      site.trackLoad("partner_review", site.moveCount(file.record), { with_results: file.analyses.length > 0 });
      openReview(id);
    } catch (e) {
      phase = { at: "failed", help: keepHelp(e),
                message: `${site.name} could not load the review: ${errorSentence(inLinkWords(e, site.engine))}` };
      site.trackLoadFailed("partner_review", loadFailure(e));
      reportCheck(e, site.engineError);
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
  <ArrivalFailure {site} message={phase.message} help={phase.help} />
{/if}
