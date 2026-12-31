<script lang="ts">
	// The lines over an Analysis board, and over Hedge School's Openings: the network put back (`back`, engineLines.ts's
	// sessionLines), then the notice of what the board cannot open (`notice`). Each is an alert of its own, and an empty
	// one leaves no element in the page. The notice can come with the board, with no action of the player, so its alert
	// waits (AlertText.svelte). Only a network that the player selects brings the other. The page gives them to the view
	// (ReviewView.svelte's `linesOver`), which places them. A review has LinesOver.svelte of the review package.
	import AlertText from "./AlertText.svelte";

	let { back, notice }: { back: string; notice: string } = $props();
</script>

{#if back}<p class="text-error" role="alert">{back}</p>{/if}
{#if notice}<p class="error-quote" role="alert"><AlertText line={notice} /></p>{/if}
