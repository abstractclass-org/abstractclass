<script lang="ts">
	// The lines over an Analysis board, and over Hedge School's Openings: the network put back (`back`, engineLines.ts's
	// sessionLines), then the notice of what the board cannot open (`notice`). Each is an alert of its own, and an empty
	// one leaves no element in the page. `class` gives each line the page's width and margins. A review has LinesOver.svelte
	// of the review package.
	let { back, notice, class: cls }: { back: string; notice: string; class: string } = $props();
</script>

{#if back}<p class="{cls} mb-0 text-error" role="alert">{back}</p>{/if}
{#if notice}<p class="{cls} mb-0 error-quote" role="alert">{notice}</p>{/if}
