// The engine's rules in Node for the sites' engine tests (*.engine.test.ts): the CPU module of a site's static/engine
// (node-engine.mjs), which answers as a page's rules worker does. Each site wraps it in its own rules (its rulesBy).
import { EngineError, type Timed } from "./channel.ts";
import type { EngineWorker } from "./client.ts";
import { nodeEngine } from "./node-engine.mjs";
import type { DescribeGameReply, PositionQuery } from "./protocol.ts";

/** The describe and describe_game of a rules worker (client.ts, EngineWorker), on the engine of the site in `root`. An
 *  error reply throws an EngineError, as the worker's channel does (channel.ts). */
export async function nodeRules(root: string): Promise<Pick<EngineWorker, "describe" | "describeGame">> {
  const { call } = await nodeEngine(root);
  const send = async <T>(request: object): Promise<Timed<T>> => {
    const reply = call(request);
    if (reply.error) throw new EngineError(reply);
    return { reply, ms: 0, memory: 0 };
  };
  return {
    describe: <D>(q: PositionQuery) => send<D>({ id: "d", action: "describe", ...q }),
    describeGame: <F>(q: PositionQuery, from = 0) =>
      send<DescribeGameReply<F>>({ id: "g", action: "describe_game", ...q, from }),
  };
}
