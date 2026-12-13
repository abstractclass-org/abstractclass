// A set-up start's check by the engine's rules, as each site makes it: the engine reads the start, then says whether a
// game can reach it. Each site gives its own call of describe and its own words for the engine's refusal. The words for
// a start that no game reaches are the same on each site (protocol.ts, unreached). A record's and a position's check
// go by the engine's own answer only (answered): a failure of the engine throws an EngineFailed.
import { EngineError } from "./channel.ts";
import { errorText } from "./errors.ts";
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

/** Why the engine failed in a check, as the sites' lines for a failure tell it (@abstractclass/site's engineLines.ts):
 *  - "unstarted": it did not start. Its files, its module or its worker did not load.
 *  - "error": it failed at a task after its start, such as a check that a trap of its module ended. */
export type EngineFault = "unstarted" | "error";

/** A failure of the engine in a check: no answer of its rules (its worker did not start, failed or ended, or a trap of
 *  its module ended the check). It is no refusal of what the engine checks. `cause` is the engine's own error. The
 *  message is the error's text, or the site's line for the failure (@abstractclass/site's engineLines.ts, inSiteWords),
 *  which the page shows. */
export class EngineFailed extends Error {
  readonly fault: EngineFault;
  constructor(fault: EngineFault, cause: unknown, message = errorText(cause)) {
    super(message, { cause });
    this.fault = fault;
  }
}

/** `check`'s answer by the engine's own answer only, the three sites' rule for a record's and a position's check
 *  (design 29, item 11): the engine's refusal (an EngineError) gives `refusal`'s answer. Any other failure (a worker
 *  that fails or ends, a trap of its module) says nothing of what the engine checks, and throws as an EngineFailed. */
export async function answered<T>(check: () => Promise<T>, refusal: (e: EngineError) => T): Promise<T> {
  try {
    return await check();
  } catch (e) {
    if (e instanceof EngineError) return refusal(e);
    throw e instanceof EngineFailed ? e : new EngineFailed("error", e);
  }
}

/** startProblem by the engine's own answer only (answered): its check, or its refusal of a start that it cannot read,
 *  which `refusal` gives in the site's words. Any other failure throws an EngineFailed. Each site's Analysis board checks
 *  a link's, a file's and the kept board's start with it: a failure of the engine must not take the player's own board
 *  away. A position alone takes it too. */
export const answeredStartProblem = (describe: () => Promise<{ check?: PositionCheck | null }>,
                                     refusal: (e: EngineError) => string, what: Unreached): Promise<string | null> =>
  answered(async () => unreached((await describe()).check, what), refusal);

/** describe's check of a position, for a site whose engine always gives it: a reply without one is an error, not a
 *  position that passes. */
export function checkGiven<R extends CheckReason>(check: PositionCheck<R> | null | undefined): PositionCheck<R> {
  if (!check) throw new Error("the engine did not check if a game can reach the position");
  return check;
}
