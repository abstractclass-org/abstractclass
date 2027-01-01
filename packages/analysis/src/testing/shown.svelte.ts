// A value that a page shows, for the tests of the state that a page reads in a `$derived` value: it follows `read` as
// the page's own value does, in an effect root of its own. Import testing/svelteModules.ts first.
import { flushSync } from "svelte";

/** Shows what `read` gives. `now` answers the value on the page, and `leave` ends the page. */
export function shown<T>(read: () => T): { now(): T; leave(): void } {
  const value = $derived(read());
  let onPage!: T;
  const leave = $effect.root(() => { $effect(() => { onPage = value; }); });
  flushSync();
  return { now: () => { flushSync(); return onPage; }, leave };
}
