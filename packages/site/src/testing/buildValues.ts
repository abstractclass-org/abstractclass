// The build's values, for a test in Node that imports a site's edition.ts or its analytics: Node has no import.meta.env
// and no defines of vite.config.ts, which the edition.ts and the analytics.svelte.ts of the site and of this package
// read. They get here the values that decide the live site's pages: the early access, with no test book
// (docs/hosting.md), and no analytics service. Import this first, but after svelteModules.ts (the analysis package's
// testing folder) when the test needs both, and the module that reads the values after it by a dynamic import: a static
// import loads before this runs.
import { registerHooks } from "node:module";

Object.assign(globalThis, { __SITE_VERSION__: "test", __ENGINE_FILES__: "test" });
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    return /\/(edition|analytics\.svelte)\.ts$/.test(url)
      ? { ...loaded, source: `import.meta.env = { VITE_EDITION: "early" };${loaded.source}` } : loaded;
  },
});
