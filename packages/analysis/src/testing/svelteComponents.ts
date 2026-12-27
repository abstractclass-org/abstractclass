// Lets a test in Node import a component (`*.svelte`) as the server's build, so that `render` of `svelte/server` gives
// its text. A module that uses Svelte's runes, the site's (`*.svelte.ts`) or a component library's (`*.svelte.js`, as
// bits-ui's), is compiled as the server's too. Import this first, and the component after it by a dynamic import: a
// static import loads before this runs.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { compile, compileModule } from "svelte/compiler";

const withoutTypes = (source: string) => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: true },
}).outputText;

registerHooks({
  load(url, context, next) {
    if (!/\.svelte(\.[jt]s)?$/.test(url)) return next(url, context);
    const file = fileURLToPath(url), source = readFileSync(file, "utf8"), options = { filename: file, generate: "server" } as const;
    const { js } = url.endsWith(".svelte") ? compile(source, options)
      : compileModule(url.endsWith(".ts") ? withoutTypes(source) : source, options);
    return { format: "module", source: js.code, shortCircuit: true };
  },
});
