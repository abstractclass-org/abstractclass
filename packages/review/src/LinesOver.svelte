<script lang="ts">
	// The lines over a site's review, in this order: the game that this tab alone holds (TabOnlyLine.svelte), the player's
	// changes that the browser does not keep (UnreadLine.svelte), then the network put back (`back`, the engine lines'
	// sessionLines). A game that this tab alone holds has no UnreadLine: a new load of the page would lose the game, and
	// the first line says until when its review lasts. Where the browser keeps the game and refused a change of it alone
	// (`change`), both lines are true, and both show. Changes that a full store refused have a note over the page's foot
	// (FullStoreNote.svelte), and no UnreadLine meanwhile. The note leaves the help out where the first line gives it, and a
	// game that this tab alone holds has no such note.
	import type { HeldOfGame } from '@abstractclass/analysis/games.ts';
	import FullStoreNote from './FullStoreNote.svelte';
	import TabOnlyLine from './TabOnlyLine.svelte';
	import UnreadLine from './UnreadLine.svelte';

	let {
		tabOnly,
		game,
		back,
		class: cls = ''
	}: {
		tabOnly: HeldOfGame | null;
		game: { readonly openedUnread: boolean; readonly changesUnkept: boolean; readonly storeFull: boolean } | null;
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
<FullStoreNote shows={!!game?.storeFull && gameKept} help={!tabOnly} />
