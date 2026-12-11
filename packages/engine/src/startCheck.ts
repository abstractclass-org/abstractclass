// A set-up start's check by the engine's rules, as each site makes it: the engine reads the start, then says whether a
// game can reach it. Each site gives its own call of describe and its own words for the engine's refusal. The words for
// a start that no game reaches are the same on each site (protocol.ts, unreached).
import { unreached, type CheckReason, type PositionCheck, type Unreached } from "./protocol.ts";

/** The engine's answer on a set-up start: its refusal in the site's words, or its description of the start. */
export type StartChecked<D> = { refused: string; reply: null } | { refused: null; reply: D };

/** The engine's answer on the start that `describe` asks about. `refusal` gives the site's words for an engine that
 *  cannot read it. */
export async function startChecked<D>(describe: () => Promise<D>, refusal: (e: unknown) => string): Promise<StartChecked<D>> {
  try {
    return { refused: null, reply: await describe() };
  } catch (e) {
    return { refused: refusal(e), reply: null };
  }
}

/** What is wrong with the start that `describe` asks about, or null: the engine reads it, and a game can reach it.
 *  `what` names the start in the problem's words (Unreached). */
export async function startProblem(describe: () => Promise<{ check?: PositionCheck | null }>,
                                   refusal: (e: unknown) => string, what: Unreached): Promise<string | null> {
  const { refused, reply } = await startChecked(describe, refusal);
  return refused ?? unreached(reply.check, what);
}

/** describe's check of a position, for a site whose engine always gives it: a reply without one is an error, not a
 *  position that passes. */
export function checkGiven<R extends CheckReason>(check: PositionCheck<R> | null | undefined): PositionCheck<R> {
  if (!check) throw new Error("the engine did not check if a game can reach the position");
  return check;
}
