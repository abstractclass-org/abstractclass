<script lang="ts">
  // Why a review that arrived did not open, and the line that helps: after a game that the browser did not keep, `help`
  // (keepHelp), as the paste and the tools keep games in the same store. Else the other ways in, by the site's parts.
  import AlertText from "@abstractclass/site/AlertText.svelte";
  import type { ArrivalSite } from "./arrivals.ts";

  let { site, message, help }:
    { site: Pick<ArrivalSite, "paste" | "source">; message: string; help: string | null } = $props();
</script>

<p class="error-quote" role="alert"><AlertText line={message} /></p>
<!-- Text that a player follows, in strict Simplified Technical English. -->
{#if help}<p>{help}</p>
{:else}<p>You can paste {site.paste} in the <a href="/review" data-sveltekit-reload>Review tab</a>, or bring games from
  {site.source} with the <a href="/tools">tools</a>.</p>{/if}
