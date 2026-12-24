<script lang="ts">
	// The note of the player's changes that a full store refused (@abstractclass/analysis's GameAnalysis, storeFull): they
	// are in this tab alone. It comes in the middle of a visit, so it is a toast over the page's foot, and nothing on the
	// page moves. The review shows it (LinesOver.svelte), and Hedge School's Openings (`lines`: that page has lines and no
	// game). It stays until the browser keeps the changes (`shows` false) or the player closes it. Once closed, it comes
	// back only for a refusal after a write that the browser kept. `help` false: a line on the page says how to make space
	// already. It is no error: the page works.
	import { fullStoreLines } from '@abstractclass/analysis/games.ts';
	import Toast from '@abstractclass/site/Toast.svelte';

	let { shows, lines = false, help = true }: { shows: boolean; lines?: boolean; help?: boolean } = $props();
	const words = $derived(fullStoreLines(lines ? 'your lines on Openings' : 'the variations of this game'));
	// Whether the player closed it: false again whenever `shows` changes
	let closed = $derived.by(() => {
		void shows;
		return false;
	});
</script>

{#if shows && !closed}
	<Toast text={help ? `${words.why} ${words.help}` : words.why} ms={null} onclose={() => (closed = true)} />
{/if}
