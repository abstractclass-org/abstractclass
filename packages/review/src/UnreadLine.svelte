<script lang="ts">
	// The line of the player's changes that the browser does not keep, because it failed to read the kept variations of the
	// game (@abstractclass/analysis's GameAnalysis, changesUnkept): they are on this tab's screen alone. The review shows it
	// over the game (LinesOver.svelte), and Hedge School's Openings over its board (`lines`: that page has lines and no
	// game). The page renders it from its opening on, where the browser did not give the variations (openedUnread), and
	// `shows` says when the text is there: until then it is invisible and holds its room, so that nothing moves when it
	// comes or goes. The status itself is always there, so that a screen reader says the text as it comes. It is no error:
	// the review works. Text that a player follows: strict Simplified Technical English.
	let { shows, lines = false, class: cls = '' }: { shows: boolean; lines?: boolean; class?: string } = $props();
	const read = $derived(lines ? 'your lines on Openings' : 'your variations of this game');
</script>

<div class={['text-sm', cls]} role="status" data-unread-line>
	<p class={[!shows && 'invisible']}>The browser did not read {read}, so it does not keep your new ones. It still keeps the
		earlier ones. Load the page again to see them.</p>
</div>
