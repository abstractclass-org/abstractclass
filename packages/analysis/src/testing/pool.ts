// The engine pools for the analysis's tests: one whose searches end when the test says, and one of the rules alone, which
// can fail. And the waits for their promises.
import { EngineError } from "@abstractclass/engine/channel.ts";
import type { AnalysisQuery, AnalysisReply, PositionQuery } from "@abstractclass/engine/protocol.ts";
import { Cancelled, type EnginePool, type Work } from "@abstractclass/engine/pool.ts";
import { reply, wordFields, wordRules } from "./game.ts";
import type { Player } from "../game.ts";

let models = 0;
/** A pool of `engines` engines (by default, as many as the tasks), whose searches end when the test says: `partial`
 *  posts a result so far, `end` the final result (`late`: its time limit ended it), `fail` an engine error. Each result
 *  takes the reply's other fields (`more`), and the search's milliseconds in the worker so far (`ms`). `stopped`
 *  once the page stops the search, `maxMs` its time limit. A task runs when an engine is free, the most urgent first,
 *  then first come first served, as the pool runs them (pool.ts). A more urgent task that finds no free engine stops the
 *  least urgent running search in slices, whose task runs again later (giveWay). `waiting`: the tasks that wait for an
 *  engine. `halt`
 *  drops the waiting tasks and stops the running searches in slices, as the pool does. `cancel` drops the waiting tasks
 *  of the tags that it takes, and lets the running ones end, as the pool does. `cpu`: the tags of the tasks that asked
 *  for a CPU worker alone. */
export function fakePool(engines = Infinity) {
  const cpu: string[] = [];
  const searches: { partial(visits: number, more?: Partial<AnalysisReply>, ms?: number): void;
                    end(visits: number, late?: boolean, more?: Partial<AnalysisReply>, ms?: number): void;
                    fail(e: Error): void; stopped: boolean; maxMs?: number; query: AnalysisQuery; moves: string[] }[] = [];
  const engine = {
    analyse(query: AnalysisQuery, onPartial: (r: AnalysisReply, ms: number) => void, maxMs?: number) {
      let end!: (t: { reply: AnalysisReply; late?: boolean; ms: number }) => void, fail!: (e: Error) => void;
      const done = new Promise((resolve, reject) => { end = resolve; fail = reject; });
      const search = {
        partial: (v: number, more = {}, ms = 0) => onPartial({ ...reply(v), ...more }, ms), fail: (e: Error) => fail(e), stopped: false, maxMs, query,
        moves: query.moves,
        // A search that the page stopped, or that its time limit ended, ends as terminated (the protocol's terminate).
        end: (v: number, late = false, more = {}, ms = 0) =>
          end({ reply: { ...(late || search.stopped ? { ...reply(v), terminated: true } : reply(v)), ...more }, late, ms }),
      };
      searches.push(search);
      return { done, stop() { search.stopped = true; } };
    },
  };
  let busy = 0;
  interface Task { priority: number; tag: string; start: () => void; reject: (e: Error) => void; stop?: () => void; stopped?: boolean }
  const queue: Task[] = [];
  const running = new Set<Task>();
  const enqueue = (task: Task) => { queue.push(task); queue.sort((a, b) => b.priority - a.priority); };
  const giveWay = () => {
    const victim = [...running].filter(t => t.stop && !t.stopped && t.priority < queue[0].priority)
      .sort((a, b) => a.priority - b.priority)[0];
    if (!victim) return;
    victim.stopped = true;
    victim.stop!();
  };
  const pool = {
    search: "test", model: { sha256: `m${++models}` }, // a network of its own: the cache's memory outlives a test
    rules: wordRules,
    run: (priority: number, tag: string, work: Work<unknown>, opts?: { cpu?: boolean }) => new Promise((resolve, reject) => {
      if (opts?.cpu) cpu.push(tag);
      const start = () => {
        busy++;
        running.add(task);
        const ended = (settle: () => void) => {
          if (!task.stopped) settle();
          else { task.stopped = false; enqueue(task); }
        };
        work(engine as never, s => { task.stop = s; }).then(value => ended(() => resolve(value)), e => ended(() => reject(e)))
          .finally(() => { running.delete(task); task.stop = undefined; busy--; queue.shift()?.start(); });
      };
      const task: Task = { priority, tag, start, reject };
      if (busy < engines) start();
      else { enqueue(task); giveWay(); }
    }),
    halt() {
      for (const t of queue.splice(0)) t.reject(new Cancelled());
      for (const t of running) if (!t.stopped) t.stop?.();
    },
    cancel(match: (tag: string) => boolean) {
      for (const t of queue.filter(t => match(t.tag))) { queue.splice(queue.indexOf(t), 1); t.reject(new Cancelled()); }
    },
    terminate() {},
    get waiting() { return queue.length; },
  };
  return { pool: pool as unknown as EnginePool, searches, cpu };
}

/** A pool whose rules trap on each line of `traps` (a trap of the module: a plain error) and refuse each of `refuses`.
 *  `reached` hears each line, and the rules wait for what it answers. */
export const rulesPool = ({ traps = [], refuses = [], reached }:
                          { traps?: string[]; refuses?: string[]; reached?: (line: string) => Promise<void> | void } = {}) => ({
  halt() {}, cancel() {},
  rules: {
    describeGame: async (q: PositionQuery) => {
      const line = q.moves.join(" ");
      await reached?.(line);
      if (traps.includes(line)) throw new Error("RuntimeError: unreachable");
      if (refuses.includes(line)) throw new EngineError({ id: "1", error: "illegal move", field: "moves" });
      return wordRules.describeGame(q);
    },
  },
}) as unknown as EnginePool;

/** Lets the promises in flight settle: the reads of the store, and the writes that it does not hold. */
export const settle = () => new Promise(resolve => setImmediate(resolve));
/** Lets the tasks in flight run too, such as a message on a channel. */
export const turns = async () => { for (let k = 0; k < 20; k++) await settle(); };

/** The rules of a game with turns as Enclosure's: the first player's turn of one move, then turns of two (positions 1
 *  and 2 the second player's). */
export const turnsOfTwo = {
  describeGame: async (q: { moves: string[] }) => ({ reply: { positions: Array.from({ length: q.moves.length + 1 }, (_, k) =>
    ({ ...wordFields(k), mover: (k === 0 || Math.floor((k - 1) / 2) % 2 === 1 ? 0 : 1) as Player })) } }),
};
