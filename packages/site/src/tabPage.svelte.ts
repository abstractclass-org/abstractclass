// Loads of the page, and ways to another page, that keep the tab's memory of the site's store
// (@abstractclass/storage/db.ts). When the browser refuses the store, the memory holds the player's games, their
// results and their variations, and a load of the page would lose them. So while the memory holds a record:
// - A load of the page (reloadPage) mounts the page again in place (SiteFrame keys the page by pageMount). The page's
//   own code ends as on a load: its onDestroy ends its engine's workers and its review, and the new mount starts fresh.
// - A way to another page (openPage, assignPage, and a link that the router would leave to the browser, keepTab) goes
//   through the router, which keeps the memory. The page left ends as above.
// While the memory holds nothing, each call is the browser's own load, as before the memory. The router's calls come
// from SiteFrame (useRouter), so that a package that uses these needs no SvelteKit of its own.
import { holdsTabOnly } from '@abstractclass/storage/db.ts';

/** The router's calls that the page's ways use: SvelteKit's goto and replaceState ($app/navigation). */
export type Router = {
	goto(url: URL, opts?: { replace?: boolean }): Promise<void>;
	replaceState(url: URL, state: object): Promise<void>;
};
let router: Router | null = null;
/** SiteFrame gives the router, as it mounts. */
export const useRouter = (r: Router) => void (router = r);
const routed = () => holdsTabOnly() && !!router;

let mount = $state(0);

/** The number of the page's mount: SiteFrame mounts the page again when it changes. */
export const pageMount = () => mount;

/** Loads the page again: in place while the tab's memory holds a record, else the browser's reload. */
export function reloadPage() {
	if (routed()) mount++;
	else location.reload();
}

const otherPage = (url: URL) => url.origin !== location.origin || url.pathname !== location.pathname;

/** Opens the address `url` in this page's place in the history, then loads it, as a reload of the new address does. */
export async function openPage(url: string) {
	if (!routed()) {
		history.replaceState(null, '', url);
		location.reload();
		return;
	}
	const to = new URL(url, location.href);
	if (otherPage(to)) return void (await router!.goto(to, { replace: true }));
	await router!.replaceState(to, {});
	mount++;
}

/** Goes to the address `url`, as location.assign does: through the router to another page while the tab's memory
 *  holds a record. A change of the `#` alone is the browser's own, which loads nothing. */
export function assignPage(url: string) {
	const to = new URL(url, location.href);
	if (routed() && otherPage(to)) void router!.goto(to);
	else location.assign(to);
}

/** A click on a link of the site that the router leaves to the browser (data-sveltekit-reload): while the tab's memory
 *  holds a record, the router takes a link to another page of the site. A link to a file of the site (a script, a
 *  feed), a link to another tab and a click with a key held stay the browser's. */
export function keepTab(event: MouseEvent) {
	if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
	const link = (event.target as Element | null)?.closest?.('a[href][data-sveltekit-reload]');
	if (!(link instanceof HTMLAnchorElement) || !routed()) return;
	if (link.target || link.hasAttribute('download') || link.getAttribute('data-sveltekit-reload') === 'off') return;
	const to = new URL(link.href);
	if (to.origin !== location.origin || /\.[a-z0-9]+$/i.test(to.pathname) || !otherPage(to)) return;
	event.preventDefault();
	void router!.goto(to);
}
