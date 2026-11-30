// The engine's rules in Node, for the engine tests (*.engine.test.ts): Takumi's CPU module from the site's
// static/engine, as Cyanotype's recordCheck.engine.test.ts runs Blueprints'. The pages use a rules worker (rulesBy).
import { join } from "node:path";
import { EngineError } from "@abstractclass/engine/client.ts";
import type { Timed } from "@abstractclass/engine/channel.ts";
import { hasEngine, nodeEngine } from "@abstractclass/engine/node-engine.mjs";
import type { DescribeGameReply, PositionQuery } from "@abstractclass/engine/protocol.ts";
import { rulesBy, type Rules } from "./recordCheck.ts";

/** The site's folder, which holds static/engine. */
export const APP = join(import.meta.dirname, "..", "..", "..");
/** A test's `skip`: the engine tests need the engine's files (npm run engine). */
export const NEEDS_ENGINE = hasEngine(APP) ? false : "no engine in static/engine (npm run engine)";

/** The engine's rules on its CPU module in Node. */
export async function nodeRules(): Promise<Rules> {
  const { call } = await nodeEngine(APP);
  const send = async <T>(request: object): Promise<Timed<T>> => {
    const reply = call(request);
    if (reply.error) throw new EngineError(reply);
    return { reply, ms: 0, memory: 0 };
  };
  return rulesBy({
    describe: <D>(q: PositionQuery) => send<D>({ id: "d", action: "describe", ...q }),
    describeGame: <F>(q: PositionQuery, from = 0) =>
      send<DescribeGameReply<F>>({ id: "g", action: "describe_game", ...q, from }),
  });
}
