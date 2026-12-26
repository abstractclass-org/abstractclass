<script lang="ts">
	// The line (`line`) in the place of an Analysis board, or of Hedge School's Openings, when the board does not show:
	// the engine did not start, or it did not read the board (engineLines.ts). It is an alert, so that a screen reader
	// says it. The page draws the board's skeleton first, and the line then takes its place. `class` gives the page's
	// width and margins. BoardLines.svelte has the lines over a board that shows.
	let { line, class: cls }: { line: string; class: string } = $props();
</script>

<p class="{cls} text-error" role="alert">{line}</p>
