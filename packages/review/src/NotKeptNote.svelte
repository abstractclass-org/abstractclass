<script lang="ts">
	// The note of the player's changes that the browser did not keep, with the reason (@abstractclass/analysis's
	// GameAnalysis, whyNotKept). It comes in the middle of a visit, so it is a toast over the page's foot, and nothing on
	// the page moves. The review shows it (LinesOver.svelte), the Analysis boards, and Hedge School's Openings: `what`
	// names what the player changed there. It stays until `why` is null, as when the browser keeps the changes, or until
	// the player closes it. Once closed, it comes back only for another reason, or after a write that the browser kept.
	// A tab that a newer version of the site replaced shows none: the frame's note says that it no longer saves
	// (NewerTabNote.svelte), and another move there saves nothing.
	// `spaceTold`: a line on the page says how to make space already. It is no error: the page works.
	import { notKeptText, type Changed, type WhyNotKept } from '@abstractclass/analysis/games.ts';
	import { newerTab } from '@abstractclass/site/newerTab.svelte.ts';
	import Toast from '@abstractclass/site/Toast.svelte';

	let { why, what, spaceTold = false }: { why: WhyNotKept | null; what: Changed; spaceTold?: boolean } = $props();
	// Whether the player closed it: false again whenever `why` changes
	let closed = $derived.by(() => {
		void why;
		return false;
	});
	const text = $derived(why && why !== 'newerTab' && !closed && !newerTab() ? notKeptText(why, what, spaceTold) : '');
</script>

<Toast {text} ms={null} onclose={() => (closed = true)} />
