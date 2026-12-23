// For the engine tests (*.engine.test.ts): their `test`, and the engine's rules in Node, Takumi's CPU module from the
// site's static/engine. The pages use a rules worker (rulesBy).
import { join } from "node:path";
import * as engine from "@abstractclass/engine/nodeRules.ts";
import { engineTests } from "@abstractclass/engine/testing/engineTests.ts";
import { rulesBy, type Rules } from "./recordCheck.ts";

/** The site's folder, which holds static/engine. */
export const APP = join(import.meta.dirname, "..", "..", "..");
/** A test that needs the engine's files, which fails without them, and the files' manifest, null without them
 *  (engineTests.ts). */
export const { engineTest, manifest } = engineTests(APP);

/** The engine's rules on its CPU module in Node. */
export const nodeRules = async (): Promise<Rules> => rulesBy(await engine.nodeRules(APP));
