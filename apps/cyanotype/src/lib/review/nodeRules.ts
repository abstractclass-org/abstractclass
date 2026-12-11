// The engine's rules in Node, for the engine tests (*.engine.test.ts): Blueprints' CPU module from the site's
// static/engine. The pages use a rules worker (rulesBy).
import { join } from "node:path";
import * as engine from "@abstractclass/engine/nodeRules.ts";
import { rulesBy, type Rules } from "./recordCheck.ts";

/** The engine's rules on its CPU module in Node, from the site's folder, which holds static/engine. */
export const nodeRules = async (): Promise<Rules> =>
  rulesBy(await engine.nodeRules(join(import.meta.dirname, "..", "..", "..")));
