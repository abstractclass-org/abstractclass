// The harness of each site's test of its review page's marks (its src/lib/review/pageMarks.test.ts): it runs the script
// in the page's head (../pageMarks.ts) at an address, outside a browser.

/** A stand-in for the page's root element, which holds the marks. */
export type Root = { dataset: Record<string, string> };

/** The marks of a site's `script` (its REVIEW_PAGE_SCRIPT) on the site at `origin`. The function that it returns runs
 *  the script at an address (`search` and `hash` as `location` gives them), with a browser's storage, and gives the
 *  root element's marks after it. `storage` null: the browser blocks storage, so that each read throws. */
export function pageMarks(script: string, origin: string) {
  const run = new Function("document", "location", "localStorage", script);
  return (address: string, storage: Record<string, string> | null = {}, root: Root = { dataset: {} }) => {
    const blocked = new Proxy({}, { get() { throw new Error("SecurityError"); } });
    const localStorage = storage ? { getItem: (key: string) => storage[key] ?? null } : blocked;
    run({ documentElement: root }, new URL(address, origin), localStorage);
    return root.dataset;
  };
}
