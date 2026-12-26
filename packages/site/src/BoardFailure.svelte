<script lang="ts">
	// The line (`line`) in the place of an Analysis board, or of Hedge School's Openings, when the board does not show:
	// the engine did not start, or it did not read the board (engineLines.ts). It is an alert, so that a screen reader
	// says it. `class` gives the page's width and margins. BoardLines.svelte has the lines over a board that shows.
	//
	// After a link of the site, the line can come a frame after the page and its title. So the alert is empty to a
	// screen reader for ALERT_DELAY (alertDelay.ts says why), while the line shows at once. A line whose words change in
	// that time is said once.
	import { ALERT_DELAY } from "./alertDelay.ts";

	let { line, class: cls }: { line: string; class: string } = $props();

	let held = $state(true);
	$effect(() => {
		const timer = setTimeout(() => (held = false), ALERT_DELAY);
		return () => clearTimeout(timer);
	});
</script>

<p class="{cls} text-error" role="alert">{#if held}<span aria-hidden="true">{line}</span>{:else}{line}{/if}</p>
