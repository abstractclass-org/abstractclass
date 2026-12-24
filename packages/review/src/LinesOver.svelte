<script lang="ts">
	// The lines over a site's review, in this order: the game that this tab alone holds (TabOnlyLine.svelte), the player's
	// changes that the browser does not keep (UnreadLine.svelte), then the network put back (`back`, the engine lines'
	// sessionLines). A game that this tab alone holds has no UnreadLine: a new load of the page would lose the game, and
	// the first line says until when its review lasts. Where the browser keeps the game and refused a change of it alone
	// (`change`), both lines are true, and both show. Changes that the browser did not keep for another reason have a note
	// over the page's foot (NotKeptNote.svelte), and no UnreadLine meanwhile. The note leaves out how to make space where
	// the first line says it, and a game that this tab alone holds has no such note.
	import type { HeldOfGame, WhyNotKept } from '@abstractclass/analysis/games.ts';
		import NotKeptNote from './NotKeptNote.svelte';
	import TabOnlyLine from './TabOnlyLine.svelte';
	import UnreadLine from './UnreadLine.svelte';

	let {
		tabOnly,
		game,
		back,
		class: cls = ''
	}: {
		tabOnly: HeldOfGame | null;
		game: { readonly openedUnread: boolean; readonly changesUnkept: boolean; readonly whyNotKept: WhyNotKept | null } | null;
		back: string;
		class?: string;
	} = $props();
	const gameKept = $derived(!tabOnly || !!tabOnly.change); // the browser has the game
	const unread = $derived(!!game?.openedUnread && gameKept);
</script>

{#if tabOnly || unread || back}
	<div class={['flex flex-col gap-2', cls]}>
		{#if tabOnly}<TabOnlyLine why={tabOnly} />{/if}
		{#if game && unread}<UnreadLine shows={game.changesUnkept} />{/if}
		{#if back}<p class="text-error" role="alert">{back}</p>{/if}
	</div>
{/if}
<NotKeptNote why={(gameKept && game?.whyNotKept) || null} what="variations" spaceTold={!!tabOnly} />
