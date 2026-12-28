// A stand-in for the engine's worker, for a test in Node of a stored game's annotated record: the engine starts, and
// describes each position of a line with the fields that the test gives. No engine runs: the test's store holds the
// results. Import testing/svelteModules.ts first, and the module under test by a dynamic import.
import type { Manifest } from "@abstractclass/engine/client.ts";
import { PROTOCOL } from "@abstractclass/engine/protocol.ts";

/** A manifest of one engine, whose one network is `network`, a file with the SHA-256 `model`. */
export const manifestOf = (network: string, model: string) => ({ artifacts: [
  { kind: "module", id: "module", url: "/engine/module/engine.wasm" },
  { kind: "gpu-library", id: "library", url: "/engine/library/library.mjs" },
  { kind: "model", id: network, url: "/engine/net/model.bin", sha256: model },
] }) as unknown as Manifest;

/** Makes the page's workers the stand-in's: an engine of the search `search`, whose position after `count` moves has
 *  the fields `fields(count)`. */
export function standInRules(search: string, fields: (count: number) => unknown): void {
  globalThis.Worker = class {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: unknown = null;
    postMessage(m: { type: string; id: number; request?: { moves: string[] } }) {
      const reply = m.type === "init" ? { id: "v", protocol: PROTOCOL, build: "b", search, rules: "r", model: null, trained: [] }
        : { id: "g", positions: Array.from({ length: m.request!.moves.length + 1 }, (_, count) => fields(count)) };
      setImmediate(() => this.onmessage?.({ data: { type: "reply", id: m.id, reply, ms: 0, memory: 0 } }));
    }
    terminate() {}
  } as unknown as typeof Worker;
  globalThis.fetch = (async () => new Response("")) as typeof fetch;
  WebAssembly.compileStreaming = (async () => ({})) as unknown as typeof WebAssembly.compileStreaming;
}
