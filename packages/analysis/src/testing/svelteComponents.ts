// Lets a test in Node import a component (`*.svelte`) as the server's build, so that `render` of `svelte/server` gives
// its text. Import this first, and the component after it by a dynamic import: a static import loads before this runs.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";

registerHooks({
  load(url, context, next) {
    if (!url.endsWith(".svelte")) return next(url, context);
    const file = fileURLToPath(url);
    const { js } = compile(readFileSync(file, "utf8"), { filename: file, generate: "server" });
    return { format: "module", source: js.code, shortCircuit: true };
  },
});
