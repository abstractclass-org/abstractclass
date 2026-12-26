/** Takes the part after the `#` out of the page's address, and returns it without the `#`. For a page that a link brings a
 *  game or a position (Hedge School's design 22): the page keeps it, and then starts the analytics. The address has
 *  changed when this returns, so nothing can read the game there after it. SvelteKit's own replaceState
 *  ($app/navigation) changes the address only later, and only once the router has started.
 *
 *  The history's entry keeps its state, which the router writes before it mounts a page. By that state the router knows
 *  the entry's page at Back and Forward. With none, it takes Back to the entry for a change of the `#` alone, and the
 *  page that the player left stays on the screen (abscls-xkmk3). */
export function takeHash(): string {
	const hash = location.hash.slice(1);
	history.replaceState(history.state, '', location.pathname);
	return hash;
}
