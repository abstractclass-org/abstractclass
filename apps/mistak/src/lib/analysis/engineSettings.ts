// The engine's settings on Mistak (Hedge School's design 09), kept in this browser: their general part is the shared
// analysis's (@abstractclass/analysis/settings.ts), with a game's own network and depth, as on Cyanotype. Mistak's own
// part: its networks, from its engine.lock.json, and its defaults. The engine runs on the processor only until the GPU's
// path is measured (abscls-shfz.18.28): the GPU's setting stays "off", and the settings offer no choice of it. The pool
// is Hedge School's: half the processor's threads, at most 8 (@abstractclass/engine/pool.ts, defaultPoolSize).
import lock from "../../../engine.lock.json" with { type: "json" };
import { DEEP_VISITS } from "@abstractclass/analysis/cache.ts";
import { megabytes } from "@abstractclass/engine/client.ts";
import { defaultPoolSize } from "@abstractclass/engine/pool.ts";
import { ownSettingsOf, settingsStore, type EngineSettings } from "@abstractclass/analysis/settings.ts";
import { ENGINE_KEY } from "../site.ts";
export * from "@abstractclass/analysis/settings.ts";

type Locked = { id: string; kind: string; displayName?: string; bytes: number };
const MODELS = (lock.artifacts as Locked[]).filter(a => a.kind === "model"); // the networks that the lock pins

/** The networks that the site ships (engine.lock.json), the default first, each by its release's name (its manifest's
 *  `displayName`, else its id) and with its download in bytes. */
export const NETWORKS = MODELS.map(a => ({ id: a.id, name: a.displayName ?? a.id, bytes: a.bytes }));
/** Whether the settings offer the network `id`. */
export const offersNetwork = (id: string | undefined): boolean => NETWORKS.some(n => n.id === id);
/** Whether the site ships the network `id` (engine.lock.json pins it). */
export const shipsNetwork = (id: string): boolean => MODELS.some(a => a.id === id);
/** A game's own settings (@abstractclass/analysis/settings.ts, ownSettingsOf), as on Cyanotype. */
export const { ownSettings, settingsFor } = ownSettingsOf({ offers: offersNetwork, ships: shipsNetwork });
/** A network's name, or its id where the site does not ship it. */
export const networkName = (id: string): string => NETWORKS.find(n => n.id === id)?.name ?? id;
/** A network's download in MB. */
export const networkMB = (id: string): string => megabytes(NETWORKS.find(n => n.id === id)?.bytes ?? 0);

export const defaultEngine = (): EngineSettings => ({
  on: true, visits: DEEP_VISITS, seconds: 30, review: "lite", customReview: 512, network: NETWORKS[0].id,
  workers: defaultPoolSize(), gpu: "off",
});

/** The settings as kept, with the GPU's setting "off" whatever a browser kept: no page offers another. */
const store = settingsStore(ENGINE_KEY, defaultEngine, offersNetwork);
export const loadEngine = (): EngineSettings => ({ ...store.load(), gpu: "off" });
export const saveEngine = (s: EngineSettings): void => store.save({ ...s, gpu: "off" });
