// A site's facts of its game (its review/gameFacts.ts) against its view, whole as the review's page loads it: the page
// "How a review works" reads the facts, and the review reads the view. Node loads the view's modules as Vite does for the
// browser: Svelte compiles the components and the runes, and the build's values (the edition, the version) are a test's.
// The facts must stay light too: the page loads each module that they import.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { compile, compileModule } from "svelte/compiler";
import "@abstractclass/analysis/testing/svelteModules.ts";
import type { GameFacts } from "../game.ts";

Object.assign(globalThis, { __SITE_VERSION__: "test", __ENGINE_FILES__: "test" });
const loaded: string[] = []; // the modules' URLs, in the order that they load
registerHooks({
  load(url, context, next) {
    loaded.push(url);
    if (url.endsWith("/edition.ts")) {
      const module = next(url, context);
      return { ...module, source: `import.meta.env = { VITE_EDITION: "early" };${module.source}` };
    }
    if (!/\.svelte(\.js)?$/.test(url)) return next(url, context);
    const filename = fileURLToPath(url), source = readFileSync(filename, "utf8");
    const { js } = url.endsWith(".js") ? compileModule(source, { filename }) : compile(source, { filename, generate: "client" });
    return { format: "module", source: js.code, shortCircuit: true };
  },
});

/** Whether a module is too heavy for the facts, by its path in the site's src/lib or from the repository's root: a
 *  component (a board), or a module of the engine, the analysis or the review. */
const HEAVY = /\.svelte\b|^(?:packages\/)?(?:engine|analysis|review)\//;

/** What the facts are compared with: the view's own fields, and its hints. */
type FactsOfView = Omit<GameFacts, "hints"> & { map?: unknown; kindOf?: unknown; startOf?: unknown };

/** `loadFacts` and `loadView` import the two, each by a dynamic import: a static one loads before the hooks above. */
export function testGameFacts(loadFacts: () => Promise<GameFacts>, loadView: () => Promise<FactsOfView>) {
  test("the facts of the game load no board, no rules and no engine code", async () => {
    loaded.length = 0;
    await loadFacts();
    const paths = loaded.map(url => url.replace(/^.*\/(?:src\/lib\/|(?=packages\/))/, ""));
    assert.deepEqual(paths.filter(path => HEAVY.test(path)), ["review/gameFacts.ts"]); // the facts' own module alone
  });
  test("the facts of the game are the view's: the switch, the words, the players, a turn and the hints", async () => {
    const facts = await loadFacts(), view = await loadView();
    assert.deepEqual({
      noLearn: !!facts.noLearn, words: facts.words, players: facts.players, oneMoveATurn: !!facts.oneMoveATurn, hints: facts.hints,
    }, {
      noLearn: !!view.noLearn, words: view.words, players: view.players, oneMoveATurn: !!view.oneMoveATurn,
      hints: { map: !!view.map, kindOf: !!view.kindOf, startOf: !!view.startOf },
    });
  });
}
