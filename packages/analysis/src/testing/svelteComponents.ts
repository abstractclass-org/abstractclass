// Lets a test in Node import a component (`*.svelte`) as the server's build, so that `render` of `svelte/server` gives
// its text. A module of a component library that uses Svelte's runes (`*.svelte.js`, as bits-ui's) is compiled as the
// server's too. Import this first, and the component after it by a dynamic import: a static import loads before this runs.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile, compileModule } from "svelte/compiler";

registerHooks({
  load(url, context, next) {
    if (!/\.svelte(\.js)?$/.test(url)) return next(url, context);
    const file = fileURLToPath(url), source = readFileSync(file, "utf8"), options = { filename: file, generate: "server" } as const;
    const { js } = url.endsWith(".js") ? compileModule(source, options) : compile(source, options);
    return { format: "module", source: js.code, shortCircuit: true };
  },
});
