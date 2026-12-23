// A site's facts of its game (its review/gameFacts.ts) against its view, whole as the review's page loads it: the page
// "How a review works" reads the facts, and the review reads the view. Node loads the view's modules as Vite does for the
// browser: Svelte compiles the components and the runes, and the build's values (the edition, the version) are a test's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile, compileModule } from "svelte/compiler";
import "@abstractclass/analysis/testing/svelteModules.ts";
import type { GameFacts } from "../game.ts";

Object.assign(globalThis, { __SITE_VERSION__: "test", __ENGINE_FILES__: "test" });
registerHooks({
  load(url, context, next) {
    if (url.endsWith("/edition.ts")) {
      const loaded = next(url, context);
      return { ...loaded, source: `import.meta.env = { VITE_EDITION: "early" };${loaded.source}` };
    }
    if (!/\.svelte(\.js)?$/.test(url)) return next(url, context);
    const filename = fileURLToPath(url), source = readFileSync(filename, "utf8");
    const { js } = url.endsWith(".js") ? compileModule(source, { filename }) : compile(source, { filename, generate: "client" });
    return { format: "module", source: js.code, shortCircuit: true };
  },
});

/** `load` imports the view, by a dynamic import: a static one loads before the hooks above. */
export function testGameFacts(facts: GameFacts, load: () => Promise<Omit<GameFacts, "hints"> & { map?: unknown; startOf?: unknown }>) {
  test("the facts of the game are the view's: the switch, the words, the players, a turn and the hints", async () => {
    const view = await load();
    assert.deepEqual({
      noLearn: !!facts.noLearn, words: facts.words, players: facts.players, oneMoveATurn: !!facts.oneMoveATurn, hints: facts.hints,
    }, {
      noLearn: !!view.noLearn, words: view.words, players: view.players, oneMoveATurn: !!view.oneMoveATurn,
      hints: { map: !!view.map, startOf: !!view.startOf },
    });
  });
}
