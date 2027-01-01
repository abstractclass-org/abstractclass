// A board editor's page for the tests of its shell (editor.test.ts): a browser with an address and a storage, an
// engine whose start the test ends (`started`), and a site whose positions are words. It reads a word of letters only,
// and the test gives the engine's answers (`answer`) and failures (`fail`). The shell starts in a component of its own,
// as a page's does.
import { flushSync } from "svelte";
import type { EngineWorker } from "@abstractclass/engine/client.ts";
import { PROTOCOL } from "@abstractclass/engine/protocol.ts";
import { BoardEditor } from "../editor.svelte.ts";

// A component's context, which onMount and onDestroy need: Svelte exports it to compiled components only
// @ts-expect-error Svelte gives this module no types
const { push, pop, effect_root } = await import("svelte/internal/client") as {
  push(props: object, runes: boolean): void; pop(): void; effect_root(fn: () => void): () => void;
};

/** The engine's worker: it keeps its start's request until the test answers it. */
class FakeWorker {
  ended = false;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string; preventDefault(): void }) => void) | null = null;
  asked: number | null = null; // the start's request
  constructor() { worker = this; }
  postMessage(m: { id: number }) { this.asked = m.id; }
  terminate() { this.ended = true; }
}
let worker: FakeWorker | null = null;

/** Lets the promises in flight settle, then the effects run. */
export const settle = async () => { await new Promise(r => setImmediate(r)); flushSync(); };

export class EditorTestPage {
  word = $state("start"); // the position being made
  drag = $state(false); // a drag changes it
  log: string[] = []; // the calls that leave the page, in their order, with the address as they saw it
  asked: string[] = []; // the positions that the engine was asked about
  stored: Record<string, string>;
  // The engine's answers to come, one for each of `asked`, and its failures in their place
  answers: ((answer: string) => void)[] = [];
  failures: ((e: Error) => void)[] = [];
  readonly editor: BoardEditor<string>;
  readonly leave: () => void;
  /** Opens a link to the page in its tab: the address's `#` part changes, and the page hears it. */
  readonly link: (hash: string) => void;
  /** The browser leaves the page, and can keep it as it is to bring it back (its back/forward cache). */
  readonly hide: () => void;
  refuses = false; // the browser refuses the clipboard

  /** `typed`: a text in the field from before the page's code ran. `manifest`: the site's engine files, or none. */
  constructor({ hash = "", kept, typed = "", manifest = Promise.resolve(true) }:
    { hash?: string; kept?: string; typed?: string; manifest?: Promise<boolean> } = {}) {
    worker = null;
    this.stored = kept === undefined ? {} : { "test:editor": kept };
    const location = { hash, pathname: "/editor", href: "https://site.test/editor", origin: "https://site.test",
                       assign: (url: string) => { this.log.push(`open ${url}`); },
                       reload: () => { this.log.push(`load ${location.hash}`); } };
    const hears = new Set<[string, () => void]>();
    const send = (event: string) => { for (const [type, hear] of hears) if (type === event) hear(); };
    this.link = hash => { location.hash = hash; send("hashchange"); };
    this.hide = () => send("pagehide");
    const globals = {
      location,
      history: { state: null, replaceState: (_: unknown, __: string, url: string) => {
        location.hash = "";
        this.log.push(`address ${url}`);
      } },
      localStorage: { getItem: (k: string) => this.stored[k] ?? null, setItem: (k: string, v: string) => { this.stored[k] = v; } },
      navigator: { clipboard: { writeText: async (text: string) => {
        if (this.refuses) throw new DOMException("Write permission denied.", "NotAllowedError");
        this.log.push(`copy ${text}`);
      } } },
      addEventListener: (type: string, hear: () => void) => { hears.add([type, hear]); },
      removeEventListener: (type: string, hear: () => void) => {
        for (const heard of hears) if (heard[0] === type && heard[1] === hear) hears.delete(heard);
      },
      Worker: FakeWorker,
      fetch: async (url: string) => (url === "/engine/manifest.json" ? new Response(await manifest ? MANIFEST : null, { status: await manifest ? 200 : 404 }) : new Response("")),
    };
    for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    WebAssembly.compileStreaming = (async () => ({})) as unknown as typeof WebAssembly.compileStreaming;
    let editor!: BoardEditor<string>;
    this.leave = effect_root(() => {
      push({}, true);
      editor = new BoardEditor<string>({
        key: "test:editor",
        notation: () => (this.drag ? null : this.word),
        read: (text, from) => {
          this.log.push(`read ${text} (${from})`);
          if (!/^[a-z]+$/.test(text)) return `not a word: ${text}`;
          this.word = text;
          return null;
        },
        ask: (_: EngineWorker, n) => {
          this.asked.push(n);
          return new Promise((answer, fail) => { this.answers.push(answer); this.failures.push(fail); });
        },
        opens: answer => !answer.startsWith("no game"),
        analytics: {
          startAnalytics: () => { this.log.push(`analytics, address "${location.hash}"`); },
          track: name => { this.log.push(name); },
          engineError: (e, kind) => { this.log.push(`report ${kind}: ${(e as Error).message}`); },
        },
      });
      editor.field = typed;
      pop();
    });
    this.editor = editor;
    flushSync();
  }
  /** The engine's worker, or null before the page makes it. */
  get worker() { return worker; }
  /** Types a text in the field, which the page reads as the field loses the focus. */
  async type(text: string) { this.editor.field = text; this.editor.readField(); await settle(); }
  /** Ends the engine's start: it works, or its worker fails. */
  async started(failure?: string) {
    await settle();
    if (failure) worker!.onerror!({ message: failure, preventDefault() {} });
    else worker!.onmessage!({ data: { type: "reply", id: worker!.asked, reply: { id: "v", protocol: PROTOCOL }, ms: 0, memory: 0 } });
    await settle();
  }
  async set(word: string) { this.word = word; await settle(); }
  async answer(i: number, answer: string) { this.answers[i](answer); await settle(); }
  async fail(i: number, message: string) { this.failures[i](new Error(message)); await settle(); }
}

const MANIFEST = JSON.stringify({ artifacts: [
  { kind: "module", id: "module", url: "/engine/module/engine.wasm" },
  { kind: "gpu-library", id: "library", url: "/engine/library/library.js" },
] });
