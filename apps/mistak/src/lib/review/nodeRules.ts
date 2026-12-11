// The engine's rules in Node, for the engine tests (*.engine.test.ts): Takumi's CPU module from the site's
// static/engine. The pages use a rules worker (rulesBy).
import { join } from "node:path";
import { hasEngine } from "@abstractclass/engine/node-engine.mjs";
import * as engine from "@abstractclass/engine/nodeRules.ts";
import { rulesBy, type Rules } from "./recordCheck.ts";

/** The site's folder, which holds static/engine. */
export const APP = join(import.meta.dirname, "..", "..", "..");
/** A test's `skip`: the engine tests need the engine's files (npm run engine). */
export const NEEDS_ENGINE = hasEngine(APP) ? false : "no engine in static/engine (npm run engine)";

/** The engine's rules on its CPU module in Node. */
export const nodeRules = async (): Promise<Rules> => rulesBy(await engine.nodeRules(APP));
