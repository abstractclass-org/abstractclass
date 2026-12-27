<script lang="ts">
	// The note of a tab whose store a newer version of the site has, in another tab (newerTab.svelte.ts): this tab no longer
	// saves, and how to save again. The site's frame shows it at the moment that the store closes, on every page. It stays
	// until the player closes it, and does not come back: a player who changes nothing can go on. It is no error: the page
	// works from the tab's memory. Only a load by the browser gets the newer version, so the note has no button: the frame's
	// own load of a page (tabPage.svelte.ts) runs this version's code again. Its status comes into the page with the note
	// (Toast holds the text back for a screen reader): no other page has it. The toast stays in the page after its close,
	// with no text, so that it gives a key's focus back.
	import Toast from './Toast.svelte';
	import { newerTab } from './newerTab.svelte.ts';

	let closed = $state(false);
	// Text that a player follows: strict Simplified Technical English
	const TEXT = 'A newer version of this site is open in another tab, so this tab no longer saves. To keep your next '
		+ 'changes, load this page again. That load removes the changes that are in this tab only.';
</script>

{#if newerTab()}<Toast text={closed ? '' : TEXT} ms={null} onclose={() => (closed = true)} />{/if}
