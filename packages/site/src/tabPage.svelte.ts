// Loads of the page, and ways to another page, that keep the tab's memory of the site's store
// (@abstractclass/storage/db.ts). When the browser refuses the store, the memory holds the player's games, their
// results and their variations, and a load of the page would lose them. So while the memory holds a record:
// - A load of the page (reloadPage) mounts the page again in place (SiteFrame keys the page by pageMount). The page's
//   own code ends as on a load: its onDestroy ends its engine's workers and its review, and the new mount starts fresh.
// - A way to another page (openPage, assignPage, and a link that the router would leave to the browser, keepTab) goes
//   through the router, which keeps the memory. The page left ends as above. A link to the same page with no `#`, which
//   the browser would load, goes through the router, then mounts the page again.
// - An entry of the history that a change of the `#` by location.assign makes (such as the review's `#game=`) gets
//   the router's state (keepEntries), so that Back to it from another page opens its page.
// While the memory holds nothing, each call is the browser's own load, as before the memory. The router's calls come
// from SiteFrame (useRouter), so that a package that uses these needs no SvelteKit of its own.
import { holdsTabOnly } from '@abstractclass/storage/db.ts';
import { holdsGame, opensGame } from './addressHash.ts';

/** The router's calls that the page's ways use: SvelteKit's goto and replaceState ($app/navigation). */
export type Router = {
	goto(url: URL, opts?: { replace?: boolean }): Promise<void>;
	replaceState(url: URL, state: object): Promise<void>;
};
let router: Router | null = null;
/** SiteFrame gives the router, as it mounts. */
export const useRouter = (r: Router) => void (router = r);
/** The router, while the tab's memory holds a record and SiteFrame has given it, else null: the browser's own load. */
const routed = () => (holdsTabOnly() ? router : null);

let mount = $state(0);

/** Gives the router's state to each entry of the history that a change of the `#` by location.assign makes while the
 *  tab's memory holds a record (such as the review's `#game=`). The router reads an entry with no state as a change of
 *  the `#` alone: Back to it from another page would change the address and keep that page. With the state, Back opens
 *  the entry's page, as the browser's load of it would. An entry that a game's `#` made before the memory held a record
 *  needs nothing here: the browser then loads the page again for that game (reloadPage), and the router's start gives
 *  the state to an entry that has none. SiteFrame starts this as it mounts. Returns its end. */
export function keepEntries() {
	const give = () => {
		if (history.state !== null) return;
		const r = routed();
		if (r) void r.replaceState(new URL(location.href), {});
	};
	addEventListener('hashchange', give);
	return () => removeEventListener('hashchange', give);
}

/** The number of the page's mount: SiteFrame mounts the page again when it changes. */
export const pageMount = () => mount;

/** Loads the page again: in place while the tab's memory holds a record, else the browser's reload. */
export function reloadPage() {
	if (routed()) mount++;
	else location.reload();
}

/** For `hashchange` on a page that has taken a link's game out of its address: a link with a game opened in this tab
 *  (the same one again after a failure, or another) loads the page again for it. A change of the `#` that holds no game
 *  loads nothing: a kept game's address (`#game=`) opens nothing on such a page. */
export const openLinked = () => { if (holdsGame(location.hash)) reloadPage(); };
/** The same on the review's arrivals (a shared review, a partner's review), for a kept game's address (`#game=`) too:
 *  an arrival shows no game yet, and the page's load opens the kept one. */
export const openArrived = () => { if (opensGame(location.hash)) reloadPage(); };

const otherPage = (url: URL) => url.origin !== location.origin || url.pathname !== location.pathname;

/** Opens the address `url` in this page's place in the history, then loads it, as a reload of the new address does. */
export async function openPage(url: string) {
	const r = routed();
	if (!r) {
		history.replaceState(null, '', url);
		location.reload();
		return;
	}
	const to = new URL(url, location.href);
	if (otherPage(to)) return void (await r.goto(to, { replace: true }));
	await r.replaceState(to, {});
	mount++;
}

/** Goes to the address `url`, as location.assign does: through the router to another page while the tab's memory
 *  holds a record. A change of the `#` alone is the browser's own, which loads nothing. */
export function assignPage(url: string) {
	const to = new URL(url, location.href), r = routed();
	if (r && otherPage(to)) void r.goto(to);
	else location.assign(to);
}

/** A click on a link of the site that the router leaves to the browser (data-sveltekit-reload): while the tab's memory
 *  holds a record, the router takes each link that the browser would load. A link to another page opens it. A link to
 *  this page with no `#` (such as `/review` on the review) mounts the page again, as its load did. A link to a place in
 *  this page (`#`) loads nothing, so it stays the browser's. A link to a file of the site (a script, a feed), a link to
 *  another tab and a click with a key held stay the browser's too. */
export function keepTab(event: MouseEvent) {
	if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
	const link = (event.target as Element | null)?.closest?.('a[href][data-sveltekit-reload]');
	const r = routed();
	if (!(link instanceof HTMLAnchorElement) || !r) return;
	if (link.target || link.hasAttribute('download') || link.getAttribute('data-sveltekit-reload') === 'off') return;
	const to = new URL(link.href);
	if (to.origin !== location.origin || /\.[a-z0-9]+$/i.test(to.pathname)) return;
	const samePage = !otherPage(to);
	if (samePage && to.hash) return;
	event.preventDefault();
	// The page that the navigation reaches may mount again on its own (the review's otherGame): then once only
	const at = mount;
	void r.goto(to).then(() => { if (samePage && mount === at) mount++; });
}
