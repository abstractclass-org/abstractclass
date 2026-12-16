<script lang="ts">
	// The line of a game that this tab alone holds: the browser refused to keep it (@abstractclass/storage/db.ts), so the
	// game and its review last until the tab closes or the page loads again (@abstractclass/analysis/games.ts,
	// tabOnlyLines). Under it, how to keep games. The review shows it over the game, Practice at the game's end and on
	// its card (`last`: the words of the last game). A status, in the text's own colour: the game works, so the line is
	// no error.
	import type { StoreFailure } from '@abstractclass/storage/db.ts';
	import { tabOnlyLines } from '@abstractclass/analysis/games.ts';

	let { why, last = false, class: cls = '' }: { why: StoreFailure; last?: boolean; class?: string } = $props();
	const words = $derived(tabOnlyLines(why, last));
</script>

<p class={['text-sm', cls]} role="status" data-tab-only={why}>{words.line} {words.help}</p>
