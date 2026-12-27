<script lang="ts">
	// The line of a game that this tab alone holds: the browser did not keep it (@abstractclass/storage/db.ts), so the
	// game and its review last until the tab closes or the page loads again (@abstractclass/analysis/games.ts,
	// tabOnlyLines). Under it, how to keep games. The review shows it over the game, Practice at the game's end and on
	// its card (`last`: the words of the last game). After the browser's refusal it is a status, in the text's own
	// colour: the game works, so the line is no error. After a fault (a write that failed for another reason) why the
	// browser did not keep the game comes first, as the error that it is (site.css's error text), then the rest. When
	// the page said the fault and its help already (`told`: Practice's NotKeptLine), only until when shows, in the
	// words of the last game. For a change that the browser refused of a game that it keeps (`why.change`: the result that
	// the game was brought again with), the line has no until when: the game stays. When a newer version of the site has
	// the store, only until when shows too: the site's frame says the rest (@abstractclass/site/NewerTabNote.svelte).
	// A status under a fault's alert (this one's, or NotKeptLine's when `told`) waits as long as the alert does, so that
	// the alert comes first (AlertText.svelte). The other two come with no alert, so their text is there at once.
	import AlertText from '@abstractclass/site/AlertText.svelte';
	import { tabOnlyLines, type HeldOfGame } from '@abstractclass/analysis/games.ts';

	let {
		why,
		last = false,
		told = false,
		class: cls = ''
	}: { why: HeldOfGame; last?: boolean; told?: boolean; class?: string } = $props();
	const words = $derived(tabOnlyLines(why.why, last || told));
</script>

{#if told}
	<p class={['text-sm', cls]} role="status" data-tab-only={why.why}><AlertText line={words.until} /></p>
{:else if why.why === 'newerTab'}
	<p class={['text-sm', cls]} role="status" data-tab-only={why.why}>{words.until}</p>
{:else if why.fault}
	<div class={['text-sm', cls]} data-tab-only={why.why} data-fault>
		<p class="text-error" role="alert"><AlertText line={words.why} /></p>
		<p class="mt-1" role="status"><AlertText line="{words.until} {words.help}" /></p>
	</div>
{:else}
	<p class={['text-sm', cls]} role="status" data-tab-only={why.why}>{why.change ? words.why : words.line} {words.help}</p>
{/if}
