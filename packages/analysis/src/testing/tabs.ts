// Two tabs of a browser in one test: an import of a module with `?tab=<name>` gives that tab its own copy of the module
// and of each module of the repository that it imports, so that each tab has its own memory (@abstractclass/storage,
// db.ts, `tab`), and both share the browser's store (memoryDb). Import this first, and the tabs' modules by dynamic
// imports.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context), tab = /\?tab=\w+$/.exec(context.parentURL ?? "")?.[0];
    const ours = found.url.startsWith("file:") && !found.url.includes("/node_modules/") && !found.url.includes("?");
    return tab && ours ? { ...found, url: found.url + tab } : found;
  },
});

/** The module at `url` (of the caller: `new URL(...)`), as the tab `name` has it. */
export const inTab = <M>(url: URL, name: string): Promise<M> => import(`${url.href}?tab=${name}`) as Promise<M>;
