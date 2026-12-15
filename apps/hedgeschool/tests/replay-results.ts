// A review whose searches the stored results answer, one answer at a time, in place of the engine: the page's search
// workers send their searches to one worker of the page script, which answers each from a table of replies. The
// review-names spec and the measure script (apps/cyanotype/scripts/measure/review-cost.mjs) use it.
import { readAnalysisKey } from "../../../packages/analysis/src/cache.ts";

/** A stored result, as the review file and the store keep it (packages/analysis's Analysis). */
interface Stored {
  visits: number; blueWin: number; lead?: number; margin?: number; spread?: number; draw?: number;
  ownership?: number[];
  candidates: { edge: unknown; visits: number; blueWin: number; lead?: number; margin?: number; prior?: number;
                draw?: number; line: unknown[]; lineVisits?: number[]; twinOf?: unknown }[];
}
/** A site's names of its moves (null: a pass), and whether its ownership ends with the map's place (Cyanotype's hex
 *  view: its last three values). */
export interface Names { moveName: (move: never) => string; view: boolean }

/** The results that are not of a map (an analysis key with `map`): the review's own. */
export const ownResults = (analyses: [string, unknown][]) => analyses.filter(([k]) => !readAnalysisKey(k).map);

/** A stored result as the engine's reply that gave it (reply.ts, toAnalysis, the other way). */
export function replyOf(a: Stored, { moveName, view }: Names) {
  const name = (m: unknown) => (m === null ? "pass" : moveName(m as never)), n = a.ownership?.length;
  const draw = (v: { draw?: number }) => (v.draw === undefined ? {} : { drawChance: v.draw });
  return { id: "a", isDuringSearch: false,
    rootInfo: { currentPlayer: "b", visits: a.visits, winrate: a.blueWin, scoreLead: a.lead,
      scoreSelfplay: a.margin, scoreStdev: a.spread, ...draw(a) },
    moveInfos: a.candidates.map((c, order) => ({ move: name(c.edge), order, visits: c.visits,
      edgeVisits: c.visits, winrate: c.blueWin, scoreLead: c.lead, scoreSelfplay: c.margin, scoreStdev: 0,
      prior: c.prior, lcb: c.blueWin, utility: 0, pv: c.line.map(name), ...draw(c),
      ...(c.lineVisits ? { pvVisits: c.lineVisits, pvEdgeVisits: c.lineVisits } : {}),
      ...(c.twinOf !== undefined ? { isSymmetryOf: name(c.twinOf) } : {}) })),
    ...(n && view ? { ownership: a.ownership!.slice(0, n - 3).map(v => v / 100),
              view: { q: a.ownership![n - 3], r: a.ownership![n - 2], orientation: a.ownership![n - 1], radius: 33 } }
      : n ? { ownership: a.ownership!.map(v => v / 100) } : {}) };
}

/** The replies by position (its moves alone, as the search asks for them: a key's set-up start and komi are not in a
 *  search's moves), then by visits. */
export function replies(results: [string, unknown][], names: Names) {
  const out: Record<string, Record<number, ReturnType<typeof replyOf>>> = {};
  for (const [key, a] of results) {
    const { moves, visits } = readAnalysisKey(key);
    const played = moves.split(" ").filter(m => m && !m.startsWith("@") && !m.startsWith("komi="));
    (out[played.join(" ")] ??= {})[visits] = replyOf(a as Stored, names);
  }
  return out;
}

/** What the page script counts (`window.__cost`): the workers' start times, the first search's, the answers, the
 *  searches with no stored result, and the first 60 messages to the workers. */
export interface ReplayCount { workers: number[]; first: number; answers: number; unknown: number; seen: string[] }
declare global { interface Window { __cost?: ReplayCount } }

/** In the page (an init script): the search workers' searches go to one worker that answers from `table`, one answer
 *  each `pace` ms, as the engine answers (at each slice's visits, then at the search's). A search of fewer than 32
 *  visits (a rules' check) and every other message go to the engine. */
export function replay({ table, pace }: { table: ReturnType<typeof replies>; pace: number }) {
  const Real = window.Worker;
  const t: ReplayCount = window.__cost = { workers: [], first: 0, answers: 0, unknown: 0, seen: [] };
  const code = `const table = ${JSON.stringify(table)}, queue = []; let timer = null;
    const next = () => { const m = queue.shift(); if (!m) { timer = null; return; }
      postMessage(m); timer = setTimeout(next, ${pace}); };
    const put = m => { queue.push(m); timer ??= setTimeout(next, ${pace}); };
    onmessage = ({ data: { w, m } }) => {
      const q = m.request, at = table[(q.moves ?? []).join(" ")], deep = at && (at[q.maxVisits] ?? at[512] ?? at[32]);
      const of = visits => ({ ...deep, rootInfo: { ...deep.rootInfo, visits } });
      if (!deep) {
        put({ w, data: { type: "reply", id: m.id, reply: { id: "a", error: "no stored result" }, ms: 1, memory: 1 } });
        return;
      }
      if (q.slice) for (let v = q.slice.visits; v < q.maxVisits; v += q.slice.visits)
        put({ w, data: { type: "partial", id: m.id, reply: of(v), ms: 1 } });
      put({ w, data: { type: "reply", id: m.id, reply: of(q.maxVisits), ms: 1, memory: 1 } });
    };`;
  let stub: Worker | null = null;
  const all: Worker[] = [];
  window.Worker = class extends Real {
    n: number;
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      this.n = all.push(this) - 1;
      t.workers.push(performance.now());
    }
    postMessage(m: { type?: string; request?: { action?: string; maxVisits?: number } }, ...rest: never[]) {
      if (t.seen.length < 60)
        t.seen.push(`${this.n} ${m?.type} ${m?.request?.action ?? ""} ${m?.request?.maxVisits ?? ""}`);
      // The rules' checks (a search of 1 visit, such as the line's check) go to the engine, as do all but searches
      if (!((m?.request?.maxVisits ?? 0) >= 32)) { if (m?.type !== "stop") super.postMessage(m, ...rest); return; }
      t.first ||= performance.now();
      if (!stub) {
        stub = new Real(URL.createObjectURL(new Blob([code])));
        stub.onmessage = ({ data }) => {
          t.answers++;
          if (data.data.reply.error) t.unknown++;
          performance.mark("answer");
          all[data.w].dispatchEvent(new MessageEvent("message", { data: data.data }));
        };
      }
      stub.postMessage({ w: this.n, m });
    }
  };
}
