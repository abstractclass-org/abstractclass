// The engine behind a page's analysis: in Hedge School, the review's (src/routes/review) and the Analysis board's
// (src/routes/analysis), which runs with the review's engine settings (design 21). It holds the pool of workers (pool.ts) and the GPU worker's
// control for that pool (gpu.svelte.ts, design 15), and gives the engine's settings (design 09) to the page's analysis as
// they change: the engine on or off, the position on screen's depth and time limit, the review's depth, the workers,
// the GPU, and the network, which a new pool loads while the old one still answers the board's rules. It searches the
// position on screen, and looks for the Greats' confirmations as results come. A page makes one as its component
// starts: the session's effects are the page's.
import { untrack } from "svelte";
import { EnginePool } from "@abstractclass/engine/pool.ts";
import type { GameAnalysis } from "./analysis.svelte.ts";
import type { GameTypes } from "./game.ts";
import { reviewVisits, type EngineSettings } from "./settings.ts";
import { GpuControl, gpuDownloadMB, type GpuStatus, type Tracker } from "./gpu.svelte.ts";
import { EngineWorker, loadManifest, type Manifest } from "@abstractclass/engine/client.ts";
import { errorText } from "@abstractclass/engine/errors.ts";

export interface SessionOptions<G extends GameTypes> {
  /** The settings that the analysis runs with. */
  settings: () => EngineSettings;
  /** The page's analysis, once it has one. */
  game: () => GameAnalysis<G> | null;
  /** The position on screen: its path in the tree (tree.ts). */
  position: () => string[];
  /** The page holds the search of the position on screen: that search alone waits, and every other search runs, such as
   *  the threat's and a move's that the player asks to evaluate (Hedge School's Openings, at a book position: its
   *  design 32, item 5). By default the page holds none. */
  holds?: () => boolean;
  /** The analysis searches nothing, and the settings wait: a review by an earlier engine shown as it was (design 20). */
  frozen?: () => boolean;
  /** Runs when the analysis drops its results for another network: the page's own state of them starts again. */
  dropped?: () => void;
  /** Holds the page's choice of network as its settings hold it now, and answers what puts that choice back
   *  (settings.ts, reviewChoice and boardChoice). When the network chosen does not load, the analysis goes back to the
   *  network in use (#useNetwork), and the settings go back to the choice that named it: the menu, the game's mark and
   *  the results then name one network, and a reload does not load the network that failed. None by default: the
   *  settings stay. */
  choice?: () => () => void;
  /** The site's analytics (design 17), for a network that did not load and the GPU's test. None by default: no event,
   *  and a network named by its id. */
  tracker?: Tracker;
  /** Makes a pool of `size` search workers, which takes the rules worker `rules` if given: an EnginePool by default, a
   *  test's own pool in a test. */
  pool?: (size: number, rules?: EngineWorker) => EnginePool;
}

export class EngineSession<G extends GameTypes> {
  manifest = $state.raw<Manifest | null>(null);
  gpu = $state<GpuControl | null>(null); // the GPU worker's control for the pool in use
  error = $state(""); // why another network could not load
  // The analysis went back to the network that it used before, after `error`: the page shows the analysis with the line
  wentBack = $state(false);
  pool: EnginePool | null = null;
  network = ""; // the network of the pool in use, or of the pool that loads to replace it
  #poolNetwork = ""; // the network of the pool in use
  #poolState: "loading" | "loaded" | "failed" = "loading"; // the load of the pool in use's network
  #putBack = () => {}; // puts back the page's choice that named the pool in use's network (SessionOptions's `choice`)
  #gpuPool: EnginePool | null = null; // the pool that the GPU worker's control is for
  #rules?: EngineWorker; // the next pool's rules worker, started before the pool (startRules)
  #analysis: GameAnalysis<G> | null = null; // the analysis that start() made, once the page shows it
  // The analysis of start() once the page shows it, until its first sweep (sweep) or another network's pool (#useNetwork)
  #unswept: GameAnalysis<G> | null = null;
  #pageSweeps: GameAnalysis<G> | null = null; // the analysis of start() once the page shows it, until its sweep call
  #tookOver: (() => void) | null = null; // ends start()'s wait once another network's pool takes its analysis over
  // The pool of the board on screen (a review snapshot's) while start() makes its analysis: the board's moves need its
  // rules
  #before: EnginePool | null = null;
  #ended = false;
  readonly #o: Required<SessionOptions<G>>;
  // The settings that start work when they change, each a value of its own: a change of another setting starts none.
  #budget = $derived.by(() => reviewVisits(this.#o.settings()));
  #workers = $derived.by(() => this.#o.settings().workers);
  #network = $derived.by(() => this.#o.settings().network);
  #gpuMode = $derived.by(() => this.#o.settings().gpu);

  constructor(options: SessionOptions<G>) {
    this.#o = { holds: () => false, frozen: () => false, dropped: () => {}, choice: () => () => {},
                tracker: { track: () => {}, engineError: () => {}, networkName: id => id },
                pool: (size, rules) => new EnginePool(size, rules), ...options };
    const { game, settings, position, holds, frozen } = this.#o;
    // The engine's settings, given to the analysis as they change. The analysis ignores a value it already has.
    $effect(() => {
      const g = game(), s = settings(), off = !s.on, visits = s.visits, seconds = s.seconds, labels = this.#budget;
      if (!g || frozen()) return;
      untrack(() => {
        g.setPaused(off);
        g.setDepth(visits, seconds);
        g.setReview(labels);
      });
    });
    $effect(() => {
      const workers = this.#workers;
      untrack(() => { if (!frozen()) this.pool?.resize(workers); }); // a frozen analysis's pool has the rules alone
    });
    $effect(() => {
      const id = this.#network;
      untrack(() => void this.#useNetwork(id));
    });
    // The GPU's setting, given at each change to the control in use. While another network loads, that is the old
    // pool's control, which stays when the network does not load (#goBack). A new control starts with the setting as
    // it is then (#controlGpu).
    $effect(() => {
      const mode = this.#gpuMode;
      untrack(() => void this.gpu?.apply(mode));
    });
    // The position on screen is searched once the network is loaded, and again when the player moves (on the game's
    // line or in a variation), when the engine is on again, when its depth changes, or when no moment of learning from
    // mistakes is open any more. While the page holds it, it waits (SessionOptions's `holds`).
    $effect(() => {
      const g = game(), path = position(), held = holds();
      if (!g) return;
      untrack(() => g.holdFocus(held ? path : null));
      if (held || !g.engineReady || g.paused || g.learning) return;
      void g.focusVisits; void g.focusSeconds; // a new depth focuses again
      untrack(() => g.focus(path));
    });
    // The Greats' confirmations (GameAnalysis.confirmGreats), looked for again as results come: a deeper search can
    // change a position's second choice.
    $effect(() => {
      const g = game();
      if (!g || !g.engineReady || g.paused) return;
      void [g.analysis, g.branches, g.judgedMain, g.labelVisits];
      untrack(() => g.confirmGreats());
    });
  }

  /** The manifest of the engine's artifacts. Throws when the site has none. */
  async load(): Promise<Manifest> {
    const manifest = await loadManifest();
    if (!manifest) throw new Error("no /engine/manifest.json: run `npm run engine` first");
    return (this.manifest = manifest);
  }

  /** Starts the next pool's rules worker with the manifest, before the page chooses that pool: the review's (start) or
   *  a review snapshot's (design 20), which takes it (takeRules). The worker needs only the manifest, so the rules answer
   *  sooner. Once the session has ended, it starts none. */
  startRules(manifest: Manifest) {
    if (this.#ended || this.#rules) return;
    this.#rules = new EngineWorker();
    this.#rules.init(manifest).catch(() => {}); // the pool that takes it gets the failure
  }

  /** The rules worker that startRules started, for a new pool, once. Without one, the pool starts its own. */
  takeRules(): EngineWorker | undefined {
    const rules = this.#rules;
    this.#rules = undefined;
    return rules;
  }

  /** Whether the session has ended (end): it then starts no worker and no pool. */
  get ended(): boolean { return this.#ended; }

  /** What the GPU does in this analysis, and its first download (ReviewView's `gpu`). */
  get gpuView(): { status: GpuStatus; downloadMB: string } {
    return { status: this.gpu?.status ?? { state: "off" }, downloadMB: this.manifest ? gpuDownloadMB(this.manifest, this.#network) : "?" };
  }

  /** Starts a pool with the settings' network, for the analysis that `make` builds on it once the rules work. Then
   *  `onRules` runs with it and the new pool, before the network loads, and the pool in use before (a review snapshot's)
   *  ends. The board on screen keeps that earlier pool until then, also when the first network fails meanwhile with
   *  another one chosen. The earlier pool ends at once when the start fails or the session ends. A network chosen
   *  before the analysis shows waits for it, and then applies to it (#useNetwork). Answers the analysis once the
   *  network is loaded. The new pool then releases its engines when idle, and the GPU joins it, unless the rules
   *  refused the analysis. When another network was chosen meanwhile, the next pool takes over once it loads, with the
   *  GPU, and the start answers the analysis once the page shows it, whichever network loads first. When the next pool
   *  takes over first, the start answers then, though the first network's download goes on, so that the page's start
   *  work comes before the next pool's results. A failure of the first network is then no error. The page does its
   *  start work once, with the analysis that the start answers, then calls sweep(g), not g.sweep(). The new pool takes
   *  the rules worker that startRules started, if no pool took it before. Once the session has ended, it starts none.
   *  When the analysis does not show because the rules worker, `make` or `onRules` failed, the start throws that
   *  failure, also with another network chosen meanwhile. It answers null when the session ended, or when a later start
   *  took this one's place. Call after load(). */
  async start(make: (pool: EnginePool) => GameAnalysis<G> | Promise<GameAnalysis<G>>,
              onRules: (g: GameAnalysis<G>, pool: EnginePool) => Promise<void>): Promise<GameAnalysis<G> | null> {
    if (this.#ended) return null;
    this.#before = this.pool;
    const first = this.pool = this.#newPool(this.takeRules());
    const network = this.network = this.#poolNetwork = this.#network;
    this.#poolState = "loading";
    this.#putBack = this.#o.choice();
    let g = null as GameAnalysis<G> | null; // the analysis, once the page shows it
    let shown: Promise<void> | undefined; // the work up to the analysis shown, once the rules work
    this.#analysis = this.#unswept = null; // a network chosen meanwhile waits for the analysis made here
    // The first network's download goes on after the next pool ends its pool: the start does not wait for it
    let tookOver!: () => void;
    const takenOver = new Promise<void>(resolve => (tookOver = resolve));
    this.#tookOver = tookOver;
    try {
      const started = first.start(this.manifest!, network, () => (shown = (async () => {
        const s = this.#o.settings(), made = await make(first);
        made.setPaused(!s.on);
        made.setDepth(s.visits, s.seconds);
        made.setReview(this.#budget);
        await onRules(made, first);
        this.#endBefore();
        // The page's sweep, unless a pool of another network takes the analysis meanwhile (#useNetwork)
        g = this.#analysis = this.#unswept = this.#pageSweeps = made;
        if (this.#network === network) this.#putBack = this.#o.choice(); // as the page's start work left it
        if (made.rulesReady) void this.#useNetwork(this.#network); // a network chosen meanwhile, if any
      })()));
      // After a takeover, the first pool's end does not matter
      started.then(() => { if (this.pool === first) this.#poolState = "loaded"; },
                   () => { if (this.pool === first) this.#poolState = "failed"; });
      await Promise.race([started, takenOver]);
    } catch (e) {
      // Else another network took over, takes over, or waits for the analysis.
      if (this.pool === first && this.network === network && this.#network === network) {
        this.#endBefore();
        if (this.#ended) return null; // the end of its pool is no failure (Stopped)
        throw e;
      }
      // The first network failed, or the next pool ended it: the analysis still shows, unless what it needs failed.
      // Without `shown`, the rules did not work: the pool gives a network's failure only once they do (pool.ts, start).
      try {
        if (!shown) throw e;
        await shown;
      } catch (why) {
        if (!this.#ended && this.pool === first) throw why;
      } finally {
        this.#endBefore(); // where the analysis did not show
      }
    }
    if (this.#tookOver === tookOver) this.#tookOver = null;
    if (!g) return null;
    if (this.pool === first && g.rulesReady) {
      first.releaseWhenIdle(); // an idle tab keeps no engine but the rules' (pool.ts, IDLE_RELEASE_MS)
      // Else the next pool gets it (#useNetwork), or got it as the analysis went back to this pool (#goBack)
      if (this.#unswept === g) this.#controlGpu(first);
    }
    return g;
  }

  /** Ends the pool of the board that was on screen before start()'s analysis, once. */
  #endBefore() {
    this.#before?.terminate();
    this.#before = null;
  }

  /** The first sweep of the analysis that start() answered (GameAnalysis.sweep): the page calls it after its own start
   *  work. It does nothing when the pool of another network took the analysis over or loads for it, since that pool
   *  sweeps it (#useNetwork), and nothing on a second call: GameAnalysis does not merge two sweeps' searches. */
  async sweep(g: GameAnalysis<G>) {
    if (g === this.#pageSweeps) this.#pageSweeps = null;
    if (g !== this.#unswept) return;
    this.#unswept = null;
    await g.sweep();
  }

  /** Another network: a new pool loads it for the analysis that start() made, while the old pool still answers the
   *  board's rules. The analysis starts again, since every result came from the old network. The new network's results
   *  kept from earlier come from the cache, which keys them by network. Nothing changes while the analysis is frozen,
   *  or until the page shows the analysis of start(): the page's analysis is then a review snapshot's or none, and start()
   *  gives the network to its own analysis. Once the session has ended, no pool starts. When the new pool fails to load
   *  its network, the analysis goes back to the old pool (#goBack), unless a later choice or the session's end came
   *  meanwhile. */
  async #useNetwork(id: string) {
    const g = this.#analysis;
    if (this.#ended || this.#o.frozen() || !this.pool || !this.manifest || !g || id === this.network) return;
    const putBack = this.#o.choice();
    this.network = id;
    this.error = "";
    this.wentBack = false;
    this.#unswept = null; // this pool sweeps the analysis once it loads
    g.dropAnalysis();
    this.#o.dropped();
    const next = this.#newPool();
    try {
      await next.start(this.manifest, id);
    } catch (e) {
      next.terminate();
      if (this.network !== id) return; // another network was chosen: it wins
      this.error = errorText(e);
      this.#o.tracker.engineError(e, "load");
      if (!this.#ended && this.#poolState !== "failed") await this.#goBack(g);
      return;
    }
    if (this.#ended || this.network !== id) { next.terminate(); return; } // ended, or another network was chosen
    next.releaseWhenIdle();
    next.resize(this.#workers); // the settings' number can have changed as it loaded: the old pool alone took that
    this.pool = next;
    this.#poolNetwork = id;
    this.#poolState = "loaded";
    this.#putBack = putBack;
    g.usePool(next);
    this.#tookOver?.(); // start() answers now, with the first network still loading
    this.#tookOver = null;
    this.#controlGpu(next);
    await g.sweep(); // the board's: ready again (GameAnalysis.sweep)
  }

  /** Back to the network of the pool in use, after the network chosen did not load: the old pool still holds it, and
   *  the cache keys results by network, so its results kept from earlier come back quickly (design 09). The settings go
   *  back to the choice that named it (SessionOptions's `choice`), and the GPU worker's control stays with the pool, or
   *  joins it once it loads, as start() gives it. The analysis sweeps again, or the page sweeps it after its start work
   *  (sweep), or start() once the old pool's network loads. Nothing goes back when the old pool's network failed. */
  async #goBack(g: GameAnalysis<G>) {
    this.network = this.#poolNetwork;
    this.wentBack = true;
    this.#putBack();
    g.keepPool();
    if (this.#poolState === "loaded") this.#controlGpu(this.pool!);
    if (this.#pageSweeps === g) { this.#unswept = g; return; }
    await g.sweep();
  }

  /** A pool of the settings' search workers, which takes the rules worker `rules` if given. Each search worker that it
   *  loses sends the error report of kind "worker", with how its task ended when it ran again, or no `rerun` for a
   *  worker that failed as it started (EnginePool.onWorkerLost). */
  #newPool(rules?: EngineWorker): EnginePool {
    const pool = this.#o.pool(this.#workers, rules);
    pool.onWorkerLost = (error, rerun) => this.#o.tracker.engineError(error, "worker", rerun ? { rerun } : {});
    return pool;
  }

  /** The GPU worker (design 15), one control for each pool: Off, On, or Auto, which keeps the GPU where its first-use
   *  test found it faster than a worker. Nothing changes for the pool that has the control already. */
  #controlGpu(p: EnginePool) {
    if (p === this.#gpuPool) return;
    this.gpu?.end();
    this.#gpuPool = p;
    this.gpu = this.manifest ? new GpuControl(p, this.manifest, this.network, this.#o.tracker) : null;
    void this.gpu?.apply(this.#gpuMode);
  }

  /** Ends the engine: the page closed, another tab took the game, or the browser lacks the game. A GPU worker that
   *  starts later then ends (GpuControl), and no rules worker or pool starts (startRules, start). */
  end() {
    this.#ended = true;
    this.takeRules()?.terminate();
    this.gpu?.end();
    this.#endBefore();
    this.pool?.terminate();
  }
}
