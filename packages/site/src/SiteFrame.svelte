<script lang="ts">
	// The site's frame (design 33, item 4), around every page of a site: on a screen with a mouse, the site's header
	// over the page's own scrolling area, which fills the rest of the window (site.css). Each site's root layout gives
	// what its header holds, and the site's own values:
	// - `origin`: the live site's address, the canonical address of every page (origin.ts, PageMeta.svelte).
	// - `themeKey`: the key under which this browser keeps the visitor's theme (theme.svelte.ts). The script in the
	//   site's app.html reads it too, before the page draws.
	// - `placesKey`: the key under which an earlier build kept each page's scroll place in this tab.
	//
	// The router keeps the window's scroll only, so the area's is kept here, as the browser keeps a page's: a place for
	// each entry of the history, for Back, Forward and a reload, and the top of a page opened anew. A link to a place in a
	// page (`#`) scrolls to it on its own. The router's snapshot keeps the place under the entry's number, and never under
	// an address: the router's address of a page can still hold the game that the page took out of the address bar
	// (takeHash.ts). It restores the place after afterNavigate, so the top set there stays only where no place is kept.
	// The router takes no snapshot as a link to a place in the page leaves an entry, and Back over that link would bring
	// an older one. So the frame keeps that place itself, with the entry (`leave`).
	//
	// While the tab's memory holds the site's data (the browser refused its store, tabPage.svelte.ts), a load of the page
	// mounts the page again here (pageMount), and a link that the router leaves to the browser goes through the router
	// (keepTab), so that the memory stays.
	//
	// When a newer version of the site takes the store in another tab, the frame says once that this tab no longer saves
	// (NewerTabNote.svelte). The note comes before the page, so that a page's own short note shows over it.
	import { onMount, type Snippet } from 'svelte';
	import { afterNavigate, goto, replaceState, snapshot } from '$app/navigation';
	import { beforeLeave } from './leaving.ts';
	import { setSiteOrigin } from './origin.ts';
	import { startTheme } from './theme.svelte.ts';
	import NewerTabNote from './NewerTabNote.svelte';
	import { keepEntries, keepTab, pageMount, useRouter } from './tabPage.svelte.ts';

	let { header, children, origin, themeKey, placesKey }: {
		header: Snippet; children: Snippet; origin: string; themeKey: string; placesKey: string;
	} = $props();

	setSiteOrigin(() => origin);
	useRouter({ goto, replaceState });
	onMount(() => startTheme(themeKey));
	onMount(keepEntries);

	let area: HTMLElement;
	/** As a change of the `#` leaves an entry, the entry's own state (the Navigation API) takes the places of the area
	 *  and the window, which a reload keeps. They are used in place of the router's snapshot, which can be older. Any
	 *  other way out of the entry removes them, and so does a page that goes or is hidden, as the router then takes its
	 *  own. A browser with no Navigation API keeps none. The entry that such a link adds gets a copy of the state, so the
	 *  state names its entry. */
	type Left = { entry: string; top: number; windowTop: number } | null | undefined;
	const keep = (left: Left) => window.navigation?.updateCurrentEntry({ state: left ?? null });
	/** Goes to the places that the entry holds. Answers whether it holds them. */
	const toLeft = () => {
		const entry = window.navigation?.currentEntry, left = entry?.getState() as Left;
		if (!left || left.entry !== entry!.id) return false;
		area.scrollTop = left.top;
		scrollTo(scrollX, left.windowTop);
		return true;
	};
	onMount(() => {
		const leave = (e: NavigateEvent) => keep(e.hashChange
			? { entry: window.navigation!.currentEntry!.id, top: area.scrollTop, windowTop: scrollY } : null);
		const hide = () => { if (document.visibilityState === 'hidden') keep(null); };
		window.navigation?.addEventListener('navigate', leave);
		document.addEventListener('visibilitychange', hide);
		// The games that the tab's memory holds share one number of the router (keepEntries), so the router does
		// nothing for Back between them
		addEventListener('hashchange', toLeft);
		return () => {
			window.navigation?.removeEventListener('navigate', leave);
			document.removeEventListener('visibilitychange', hide);
			removeEventListener('hashchange', toLeft);
		};
	});
	/** Ends the wait for the consent notice's room (`bring`). */
	let endWait = () => {};
	/** Scrolls `box` to `top`. As a page loads, the room for the consent notice at the page's end (--corner-card,
	 *  site.css) comes a frame after the page's code draws the page, and until then a place in that room is cut. So a cut
	 *  place comes again with the room, unless the player has pressed, touched or scrolled before it, or another page has
	 *  opened. */
	const bring = (box: Element, top: number) => {
		box.scrollTop = top;
		const cut = box.scrollTop, style = document.documentElement.style;
		if (cut > top - 1) return; // a screen's scale can round a place
		endWait();
		const room = new MutationObserver(() => {
			if (!style.getPropertyValue('--corner-card')) return;
			endWait();
			if (box.scrollTop === cut) box.scrollTop = top;
		});
		const acts = ['pointerdown', 'keydown', 'wheel'];
		endWait = () => {
			room.disconnect();
			for (const act of acts) removeEventListener(act, endWait, true);
		};
		room.observe(document.documentElement, { attributeFilter: ['style'] });
		for (const act of acts) addEventListener(act, endWait, true);
	};
	const toPlace = (top = area.scrollTop) => { if (!toLeft()) bring(area, top); };
	// `reset`: the router has no snapshot of the entry
	snapshot({ id: 'scroll-place', capture: () => area.scrollTop, restore: toPlace, reset: toPlace });
	// As the page goes, the browser stops what still loads, and a page whose engine still loads then shows one line in
	// place of itself (Practice). The router takes the places once more after that. So the page keeps its height as it
	// goes. The line comes as soon as the first listener of `pagehide` ends, and beforeLeave's calls run in that one.
	onMount(() => {
		const height = document.createElement('div');
		const free = () => height.remove(); // a page that the browser brings back
		addEventListener('pageshow', free);
		const end = beforeLeave(() => { height.style.height = `${area.scrollHeight}px`; area.append(height); });
		return () => { end(); removeEventListener('pageshow', free); };
	});
	// The earlier build's places had the pages' addresses as their keys, which could hold a game
	onMount(() => { try { sessionStorage.removeItem(placesKey); } catch { /* storage blocked */ } });
	/** On a touch screen the window scrolls. As a page loads (a reload, or Back from another site), the router puts the
	 *  window at its kept place before this code draws the page. The prerendered page can be lower until then, which cuts
	 *  the place at the page's end. A window that is not at the end is at its place, or where the player has scrolled. */
	const atEnd = typeof window !== 'undefined' && scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
	afterNavigate(({ type, to }) => {
		endWait();
		if (type === 'enter' && atEnd && to?.scroll && to.scroll.y > scrollY) bring(document.documentElement, to.scroll.y);
		if (type === 'popstate' || (type !== 'enter' && !to?.url.hash)) area.scrollTop = 0;
		// The keys that scroll (Page Down, Space, the arrows) scroll what has the focus. The router gives it to the page
		// (the body) after a navigation. The area takes it in the body's place, so that the keys scroll it, unless the
		// page has given the focus to one of its own controls.
		if (document.activeElement === document.body || !document.activeElement) area.focus({ preventScroll: true });
	});
</script>

<svelte:window onclickcapture={keepTab} />

<div class="desktop:flex desktop:flex-col desktop:h-full print:block print:h-auto">
<!-- The header: one row, --site-header high (site.css), from which pages size their boards. The height is a minimum,
     so a row that does not fit makes the header taller, and the layout test sees it. Its gaps narrow on a phone, and
     its gaps and sides again below 400 pixels, so that what it holds fits in 360 pixels in Linux's font too (DejaVu
     Sans), which is wider than Windows'. -->
<header class="flex-none flex items-center gap-3 max-[400px]:gap-2 sm:gap-6 px-4 max-[400px]:px-3 py-2 min-h-(--site-header) bg-panel border-b border-line">
	{@render header()}
</header>
<NewerTabNote />
<!-- The area is not in the Tab order and shows no outline (tabindex -1). It takes the focus after each navigation, so
     that the keys scroll it. It is a container (`page`): a page sized to the window takes its width from the area
     (`100cqw`), which leaves out its scroll bar's room, where `100vw` would count that room in. -->
<div id="page" bind:this={area} tabindex="-1"
     class="@container/page outline-none desktop:flex-1 desktop:min-h-0 desktop:overflow-y-auto desktop:[scrollbar-gutter:stable] print:overflow-visible">
	{#key pageMount()}{@render children()}{/key}
</div>
</div>
