import type { BrowserContext, Page } from "@playwright/test";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";

/** Keeps `values`, each at its key, in the browser's storage before the page's code runs, on each load from now on, as
 *  from an earlier visit: of one page, or of each page of a context. A write after page.goto can come before the first
 *  load's code reads the storage (abscls-z0jz): docs/working-notes.md, "A page's code runs after page.goto returns". The
 *  script writes the values again at each later load: a change that the page makes at a key does not stay after the page
 *  loads again. A case that loads the page again and needs that change keeps the value in another way (keepGame in
 *  practice-komi.spec.ts). */
export const keepAll = (target: Page | BrowserContext, values: Record<string, object>) =>
  target.addInitScript(entries => {
    try {
      for (const [k, v] of entries) localStorage.setItem(k, v);
    } catch { /* about:blank has no storage */ }
  }, Object.entries(values).map(([k, v]) => [k, JSON.stringify(v)]));

/** Keeps one value, `value` at `key`, before the page's code runs (keepAll). */
export const keepBefore = (page: Page, key: string, value: object) => keepAll(page, { [key]: value });

/** Before each Hedge School page of a context: the visitor has answered the consent notice, which covers the page's foot
 *  until they choose. The engine's GPU is off, and so is the review's engine. */
export const answeredAndOff = (context: BrowserContext) =>
  keepAll(context, { [CONSENT_KEY]: { games: "denied" }, [ENGINE_KEY]: { on: false, gpu: "off" } });
