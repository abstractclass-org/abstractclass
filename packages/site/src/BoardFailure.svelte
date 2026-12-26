<script lang="ts">
	// The line (`line`) in the place of an Analysis board, or of Hedge School's Openings, when the board does not show:
	// the engine did not start, or it did not read the board (engineLines.ts). It is an alert, so that a screen reader
	// says it, and it can come a frame after its page (AlertText.svelte). `class` gives the page's width and margins.
	// BoardLines.svelte has the lines over a board that shows.
	import AlertText from "./AlertText.svelte";

	let { line, class: cls }: { line: string; class: string } = $props();
</script>

<p class="{cls} text-error" role="alert"><AlertText {line} /></p>
