<script lang="ts">
	// The text (`line`) of an alert that can come with its page or a moment after it: after a link of the site, a failed
	// engine's line can come a frame after the page and its title. A screen reader may not say an alert that comes into
	// the page with its text. So the alert is empty to a screen reader for ALERT_DELAY (alertDelay.ts says why), while
	// the line shows at once. A line whose words change in that time is said once. The caller's element has the role and
	// the look, and comes only with a line: <p class="text-error" role="alert"><AlertText line={failure} /></p>. An
	// alert that only an action of the player brings needs no wait and has its text itself. A file chosen or a text typed
	// before the page's code ran is no such action: its line comes with the page.
	//
	// A status that comes into the page with such an alert, under it, takes its text from here too
	// (packages/review/src/TabOnlyLine.svelte). With its text at once, the status would come first, and a screen reader
	// may drop a waiting status when an alert comes (WAI-ARIA 1.2, https://www.w3.org/TR/wai-aria-1.2/#aria-live). The
	// two waits are equal, so they end in the page's order: the alert's, then the status's.
	//
	// A line that holds a link comes as `children` in place of `line` (packages/review/src/SetUpRefusal.svelte). The
	// first copy is `inert`, so that the keyboard does not go to a link that a screen reader does not have yet.
	import type { Snippet } from "svelte";
	import { ALERT_DELAY } from "./alertDelay.ts";

	let { line, children }: { line: string; children?: never } | { line?: never; children: Snippet } = $props();

	let held = $state(true);
	$effect(() => {
		const timer = setTimeout(() => (held = false), ALERT_DELAY);
		return () => clearTimeout(timer);
	});
</script>

{#if children}{#if held}<span aria-hidden="true" inert>{@render children()}</span>{:else}{@render children()}{/if}
{:else if held}<span aria-hidden="true">{line}</span>{:else}{line}{/if}
