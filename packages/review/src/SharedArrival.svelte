<script lang="ts">
  // A review shared by link (`/review#packed=…`, Hedge School's design 13, item 8; design 33): Cyanotype's and Mistak's
  // review pages show this before anything runs. Its intro (SharedIntro.svelte, Hedge School's too) says what the link
  // holds, and that this browser reviews the game again. "Review it" keeps the game in the player's games, as Hedge
  // School's shared review does: the engine's rules check it, as the import page checks a game, then the list keeps the
  // game, the sender's variations (beside the recipient's own for that game) and the sender's network and depth for its
  // review, when this site ships that network (a game's own settings, Hedge School's design 09). Other games review as
  // before. A game that the rules refuse is not kept: the page says why. The link's open, its load and a failure count as
  // Hedge School's do (its design 17): the review page has started the analytics, after the link left the address.
  import { onMount } from "svelte";
  import { sameSearch } from "@abstractclass/engine/client.ts";
  import { errorSentence } from "@abstractclass/engine/errors.ts";
  import { keepHelp, loadFailure } from "@abstractclass/analysis/games.ts";
  import { reviewDepthText } from "@abstractclass/analysis/settings.ts";
  import type { SharedReview } from "@abstractclass/analysis/share.ts";
  import { openHeld, openReview } from "@abstractclass/import/openReview.ts";
  import { reportCheck } from "@abstractclass/site/checkReport.ts";
  import { inLinkWords } from "@abstractclass/site/engineLines.ts";
  import { openArrived } from "@abstractclass/site/tabPage.svelte.ts";
  import ArrivalFailure from "./ArrivalFailure.svelte";
  import SharedIntro from "./SharedIntro.svelte";
  import type { ArrivalSite } from "./arrivals.ts";

  let { site, packed, class: box }: { site: ArrivalSite; packed: string; class: string } = $props();

  // The link's review, and what this site makes of it: the sender's network here (null when the site does not ship
  // it), and whether the site's engine is the sender's. A failure says what went wrong, in a whole sentence: the
  // import's own, or why the link does not read.
  type Here = { network: string | null; sameEngine: boolean };
  let phase = $state.raw<{ at: "reading" } | { at: "share"; shared: SharedReview; here: Here } | { at: "keeping" }
    | { at: "failed"; message: string; help: string | null }>({ at: "reading" });

  onMount(async () => {
    try {
      const shared = site.decodeShare(packed), manifest = await site.manifest();
      const network = manifest.artifacts.find(a => a.kind === "model" && a.sha256.startsWith(shared.model))?.id ?? null;
      const here = { network, sameEngine: sameSearch(manifest, shared.module) };
      phase = { at: "share", shared, here };
      site.track("review_share_open", { network_found: !!network, same_engine: here.sameEngine });
    } catch (e) {
      phase = { at: "failed", help: null,
                message: `${site.name} could not load the review: ${errorSentence(inLinkWords(e, site.engine))}` };
      site.trackLoadFailed("review_share_link", loadFailure(e, "link"));
      reportCheck(e, site.engineError);
    }
  });

  /** Keeps the shared game, its variations and the sender's network and depth for it, and opens its review
   *  (openReview). */
  async function review(shared: SharedReview, here: Here) {
    phase = { at: "keeping" };
    try {
      const id = await site.importShare(shared, here.network);
      site.trackLoad("review_share_link", shared.moves.length, { with_branches: shared.branches.length > 0 });
      openReview(id);
    } catch (e) {
      phase = { at: "failed", message: errorSentence(inLinkWords(e, site.engine)), help: keepHelp(e) };
      site.trackLoadFailed("review_share_link", loadFailure(e, "rejected")); // the link was read
      reportCheck(e, site.engineError);
      openHeld(e); // a fault: the tab's memory holds the game
    }
  }
</script>

<!-- The link has left the address. Its line for an engine that failed says to open it again (inLinkWords), which
     works in this tab too. -->
<svelte:window onhashchange={openArrived} />

<main class={["grid gap-4", box]}>
  {#if phase.at === "reading"}
    <p class="text-muted">Reading the link…</p>
  {:else if phase.at === "keeping"}
    <p class="text-muted">Loading the review…</p>
  {:else if phase.at === "share"}
    {@const { shared, here } = phase}
    <SharedIntro players={site.playerNames(shared.tags)} moves={shared.moves.length} branches={shared.branches.length}
                 words={site.words} network={here.network ? site.networkName(here.network) : null}
                 depth={reviewDepthText(shared.visits)} sameEngine={here.sameEngine}
                 onreview={() => review(shared, here)} />
  {:else}
    <ArrivalFailure {site} message={phase.message} help={phase.help} />
  {/if}
</main>
