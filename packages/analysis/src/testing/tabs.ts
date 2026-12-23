// Two tabs of a browser in one test: inTab gives a tab its own copy of a module and of each module of the repository
// that it imports, so that each tab has its own memory (@abstractclass/storage, db.ts, `tab`), and both share the
// browser's store (memoryDb). A module's copy has `?tab=<name>` after its address.
import { registerHooks } from "node:module";

let opening: string | null = null; // the tab whose module inTab imports now
registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    const tab = /\?tab=\w+$/.exec(context.parentURL ?? "")?.[0] ?? (opening && `?tab=${opening}`);
    const ours = found.url.startsWith("file:") && !found.url.includes("/node_modules/") && !found.url.includes("?");
    return tab && ours ? { ...found, url: found.url + tab } : found;
  },
});

/** The module that `load` imports, as the tab `name` has it: `() => import("./games.ts")`. One call at a time. */
export async function inTab<M>(name: string, load: () => Promise<M>): Promise<M> {
  opening = name;
  try { return await load(); } finally { opening = null; }
}
