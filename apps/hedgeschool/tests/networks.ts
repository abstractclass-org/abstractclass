// Hedge School's networks, from its engine lock, for the specs that choose one in the engine's settings, and stored
// results given to another network, which a site may not have, for the specs that open a board on them.
import { readFileSync } from "node:fs";
import { readAnalysisKey } from "../../../packages/analysis/src/cache.ts";

/** Hedge School's engine lock: its engine files, its networks among them. */
export const LOCK = JSON.parse(readFileSync(new URL("../engine.lock.json", import.meta.url), "utf8")) as
  { artifacts: { id: string; kind: string; sha256: string; displayName?: string }[] };
/** Hedge School's network whose name is `name`. */
export const network = (name: string) => LOCK.artifacts.find(a => a.kind === "model" && a.displayName === name)!;
/** A network file that no lock ships: the results' keys of a network that no site has name it. */
export const GONE = "ab".repeat(32);

/** The results `analyses` as another network's, whose file's SHA-256 is `model`: the keys name it in their place. */
export const asModel = (analyses: [string, unknown][], model: string) =>
  analyses.map(([key, value]): [string, unknown] => {
    const k = readAnalysisKey(key);
    return [key.replace(`|${k.model}|`, `|${model}|`), value];
  });
